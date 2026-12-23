import { doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, Unsubscribe, updateDoc, increment } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AthleteProfile, TrialActivationRecord, TrialCodeRecord } from '../types';
import { getCurrentAthlete, updateAthleteProfile } from './athleteAuth';
import { saveAthleteToFirestore } from './firebaseSync';

// Local storage key for tier override
const STORAGE_TIER_OVERRIDE_KEY = 'rpa_tier_simulation_override_v1';
const STORAGE_ACTIVE_TRIAL_CODE_KEY = 'tts_active_trial_code_v1';

export type TrialCodeConfig = TrialCodeRecord & {
  revoked?: boolean;
  expiresAt?: string;
  isRemote?: boolean;
};

/**
 * Predefined Military Free Trial Activation Codes
 */
export const DEFAULT_TRIAL_CODES: TrialCodeRecord[] = [
  {
    code: 'TACTICALSTANDARD',
    days: 14,
    tier: 'pro',
    description: 'Standard 14-Day Pro Tactical Access (Auto-Overload & Timers)',
  },
  {
    code: 'WARFIGHTER14',
    days: 14,
    tier: 'pro',
    description: '14-Day Armed Forces Operational Readiness Pass',
  },
  {
    code: 'DEPLOY30',
    days: 30,
    tier: 'pro',
    description: '30-Day Extended Deployment & Combat Conditioning Pass',
  },
  {
    code: 'SELECTION26',
    days: 30,
    tier: 'pro',
    description: '30-Day Basic Training, PT Test & Selection Preparation Pass',
  },
  {
    code: 'ARMYSTRONG',
    days: 30,
    tier: 'pro',
    description: '30-Day Unit & Garrison Tactical Fitness Pass',
  },
  {
    code: 'RANGERPRO',
    days: 60,
    tier: 'pro',
    description: '60-Day Special Operations & High-Stress Conditioning Pass',
  },
  {
    code: 'CHASSIS14',
    days: 14,
    tier: 'pro',
    description: '14-Day Combat Chassis Injury Prevention & Armor Pass',
  },
  {
    code: 'COACHAJ',
    days: 90,
    tier: 'pro',
    description: '90-Day VIP Head Coach All-Access Military Pass',
  },
];

/**
 * Normalizes code string for comparison
 */
export function normalizeTrialCode(rawCode: string): string {
  return rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

/**
 * Validates a trial code against default static codes and custom Firestore codes
 */
export async function validateTrialCode(rawCode: string): Promise<{
  valid: boolean;
  codeRecord?: TrialCodeRecord;
  message: string;
}> {
  const code = normalizeTrialCode(rawCode);
  if (!code) {
    return { valid: false, message: 'Please enter a valid activation code.' };
  }

  // 1. Check Firestore /trial_codes/{code} first (allows admin overrides, expiry, revocation, and custom codes)
  let remoteFoundRevoked = false;
  try {
    const docRef = doc(db, 'trial_codes', code);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as TrialCodeRecord & { revoked?: boolean; expiresAt?: string };
      if (data.revoked) {
        remoteFoundRevoked = true;
      } else if (data.expiresAt && Date.now() > new Date(data.expiresAt).getTime()) {
        return { valid: false, message: 'This code has expired.' };
      } else if (typeof data.maxUses === 'number' && typeof data.currentUses === 'number' && data.currentUses >= data.maxUses) {
        return { valid: false, message: 'This code has reached its maximum redemptions.' };
      } else {
        return {
          valid: true,
          codeRecord: {
            code,
            days: data.days || 14,
            tier: data.tier || 'pro',
            description: data.description || `${data.days || 14}-Day Unit Trial`,
          },
          message: `Valid unit code! Grants ${data.days || 14} days of ${(data.tier || 'pro').toUpperCase()} access.`,
        };
      }
    }
  } catch (err) {
    console.warn('[TrialCodes] Remote code check error:', err);
  }

  if (remoteFoundRevoked) {
    return { valid: false, message: 'This code is no longer active.' };
  }

  // 2. Fallback to predefined codes (unless revoked in Firestore above)
  const defaultFound = DEFAULT_TRIAL_CODES.find((c) => c.code === code);
  if (defaultFound) {
    return {
      valid: true,
      codeRecord: defaultFound,
      message: `Valid code! Grants ${defaultFound.days} days of ${defaultFound.tier.toUpperCase()} Tactical access.`,
    };
  }

  return {
    valid: false,
    message: `Code "${code}" was not recognized. Please double-check your unit or promo code and try again.`,
  };
}

/**
 * Activates a trial code for the user, updating local override and cloud athlete document
 */
export async function activateTrialCode(
  rawCode: string,
  userId: string
): Promise<{
  success: boolean;
  message: string;
  activationRecord?: TrialActivationRecord;
  daysGranted?: number;
}> {
  const validation = await validateTrialCode(rawCode);
  if (!validation.valid || !validation.codeRecord) {
    return {
      success: false,
      message: validation.message,
    };
  }

  const codeRec = validation.codeRecord;
  const days = codeRec.days;
  const trialEndMs = Date.now() + days * 24 * 60 * 60 * 1000;

  const activationRecord: TrialActivationRecord = {
    code: codeRec.code,
    activatedAt: new Date().toISOString(),
    trialEndMs,
    daysGranted: days,
    tier: codeRec.tier,
  };

  // 1. Immediately store in localStorage override so useUserTier unlocks with 0 delay
  try {
    const overridePayload = {
      tier: codeRec.tier,
      status: 'trialing',
      trialEndMs,
      trialEndOffsetDays: days,
      activatedCode: codeRec.code,
    };
    localStorage.setItem(STORAGE_TIER_OVERRIDE_KEY, JSON.stringify(overridePayload));
    localStorage.setItem(STORAGE_ACTIVE_TRIAL_CODE_KEY, JSON.stringify(activationRecord));
  } catch (err) {
    console.warn('[TrialCodes] Local storage write error:', err);
  }

  // 2. Update athlete in memory and localStorage
  try {
    const current = getCurrentAthlete();
    if (current) {
      const updatedAthlete: AthleteProfile = {
        ...current,
        trialActivation: activationRecord,
      };
      updateAthleteProfile(current.id, updatedAthlete);
    }
  } catch (err) {
    console.warn('[TrialCodes] Local athlete update note:', err);
  }

  // 3. Persist to Firestore /athletes/{userId}
  try {
    const current = getCurrentAthlete();
    const athleteToSave: AthleteProfile = {
      ...(current || {
        id: userId,
        name: 'Service Member',
        email: '',
        avatarColor: 'from-amber-600 to-slate-900',
        joinedDate: new Date().toISOString().split('T')[0],
        experienceLevel: 'Intermediate',
        primaryGoal: 'Tactical Conditioning & Pursuit',
      }),
      trialActivation: activationRecord,
    };
    await saveAthleteToFirestore(athleteToSave, userId);

    // Increment usage on Firestore trial_codes if exists
    try {
      const codeDocRef = doc(db, 'trial_codes', codeRec.code);
      const snap = await getDoc(codeDocRef);
      if (snap.exists()) {
        await updateDoc(codeDocRef, {
          currentUses: increment(1),
        });
      }
    } catch {}
  } catch (err) {
    console.warn('[TrialCodes] Cloud sync note:', err);
  }

  return {
    success: true,
    message: `Free Trial Activated! Code "${codeRec.code}" unlocked ${days} days of Pro Tactical features.`,
    activationRecord,
    daysGranted: days,
  };
}

/**
 * Subscribes to custom unit trial codes stored in Firestore (for Coach AJ)
 */
export function subscribeToCustomTrialCodes(
  onCodes: (codes: TrialCodeRecord[]) => void
): Unsubscribe {
  const path = 'trial_codes';
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const remoteCodes: (TrialCodeRecord & { revoked?: boolean; expiresAt?: string; isRemote?: boolean })[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          remoteCodes.push({
            code: d.id,
            days: data.days || 14,
            tier: data.tier || 'pro',
            description: data.description || '',
            createdAt: data.createdAt,
            createdBy: data.createdBy,
            maxUses: data.maxUses,
            currentUses: data.currentUses || 0,
            expiresAt: data.expiresAt,
            revoked: Boolean(data.revoked),
            isRemote: true,
          });
        });

        // Merge defaults with custom remote codes (remote overrides default status)
        const combinedMap = new Map<string, TrialCodeRecord & { revoked?: boolean; expiresAt?: string; isRemote?: boolean }>();
        DEFAULT_TRIAL_CODES.forEach((c) => combinedMap.set(c.code, { ...c, isRemote: false }));
        remoteCodes.forEach((c) => combinedMap.set(c.code, c));
        onCodes(Array.from(combinedMap.values()));
      },
      () => {
        onCodes(DEFAULT_TRIAL_CODES);
      }
    );
  } catch {
    onCodes(DEFAULT_TRIAL_CODES);
    return () => {};
  }
}

/**
 * Allows Coach AJ to create or update an agency trial code in Firestore
 */
export async function createAgencyTrialCode(
  codeRecord: TrialCodeRecord & { expiresAt?: string; revoked?: boolean },
  adminEmail?: string
): Promise<void> {
  const code = normalizeTrialCode(codeRecord.code);
  const path = `trial_codes/${code}`;
  try {
    const cleanDoc: Record<string, unknown> = {
      code,
      days: Math.max(1, Math.min(365, codeRecord.days || 14)),
      tier: codeRecord.tier || 'pro',
      description: (codeRecord.description || `${codeRecord.days} Days Access`).slice(0, 150),
      createdAt: codeRecord.createdAt || new Date().toISOString(),
      createdBy: adminEmail || 'risneraryan@gmail.com',
      maxUses: codeRecord.maxUses || 500,
      currentUses: codeRecord.currentUses || 0,
      revoked: Boolean(codeRecord.revoked),
    };
    if (codeRecord.expiresAt) {
      cleanDoc.expiresAt = codeRecord.expiresAt;
    }
    await setDoc(doc(db, 'trial_codes', code), cleanDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Revokes or re-activates a trial code in Firestore (also works to revoke default codes)
 */
export async function setTrialCodeRevoked(
  codeRecord: TrialCodeRecord & { expiresAt?: string },
  revoked: boolean,
  adminEmail?: string
): Promise<void> {
  const code = normalizeTrialCode(codeRecord.code);
  const path = `trial_codes/${code}`;
  try {
    await setDoc(
      doc(db, 'trial_codes', code),
      {
        code,
        days: codeRecord.days || 14,
        tier: codeRecord.tier || 'pro',
        description: codeRecord.description || '',
        maxUses: codeRecord.maxUses || 500,
        currentUses: codeRecord.currentUses || 0,
        createdAt: codeRecord.createdAt || new Date().toISOString(),
        createdBy: codeRecord.createdBy || adminEmail || 'risneraryan@gmail.com',
        ...(codeRecord.expiresAt ? { expiresAt: codeRecord.expiresAt } : {}),
        revoked,
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes a custom trial code document from Firestore
 */
export async function deleteAgencyTrialCode(rawCode: string): Promise<void> {
  const code = normalizeTrialCode(rawCode);
  const path = `trial_codes/${code}`;
  try {
    await deleteDoc(doc(db, 'trial_codes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

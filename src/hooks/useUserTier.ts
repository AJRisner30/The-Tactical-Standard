import { useState, useEffect, useCallback } from 'react';
import { onIdTokenChanged, User, IdTokenResult } from 'firebase/auth';
import { auth, db, getEffectiveCurrentUser } from '../firebase';
import { doc, getDoc, onSnapshot, collection, query, where, getDocs, setDoc } from 'firebase/firestore';
import { 
  getCurrentAthlete, 
  updateAthleteProfile, 
  isMasterExemptAccount, 
  isPaymentExemptAccount,
  getAthleteTrialState, 
  startAthleteFreeTrial,
  resetAthleteTrial,
  RESETTABLE_TEST_PROFILE_EMAIL,
  TRIAL_STORAGE_PREFIX
} from '../utils/athleteAuth';
import { activateAthleteSubscription } from '../utils/squarePayments';
import { activateTrialCode } from '../utils/trialCodes';
import { saveTrialActivationToFirestore } from '../utils/firebaseSync';

export type UserTier = 'standard' | 'pro' | 'enterprise';
export type UserAccountStatus = 'trialing' | 'active_subscriber' | 'past_due' | 'canceled' | 'unpaid' | 'not_selected';

export interface UserTierState {
  tier: UserTier;
  status: UserAccountStatus;
  trialEnd: number | null; // Milliseconds timestamp
  trialEndSeconds: number | null;
  trialDaysRemaining: number;
  trialHoursRemaining: number;
  trialMinutesRemaining: number;
  isTrialActive: boolean;
  isTrialExpired: boolean;
  isTrialExpiringSoon: boolean; // < 3 days remaining
  isActiveSubscriber: boolean;
  hasActiveAccess: boolean; // master exempt OR paying subscriber OR unexpired active trial
  hasSelectedPlan: boolean; // false if new user has not chosen free trial or subscription
  isExempt: boolean; // true ONLY for risneraryan@gmail.com
  claims: Record<string, any>;
  isPro: boolean;
  isEnterprise: boolean;
  isStandard: boolean;
  loading: boolean;
  user: User | null;
  error: string | null;
  refreshClaims: () => Promise<IdTokenResult | null>;
  setSimulatedOverride: (override: Partial<{ tier: UserTier; status: UserAccountStatus; trialEndOffsetDays: number; trialEndMs?: number }> | null) => void;
  activateSubscription: (tier: UserTier, providerDetails?: Record<string, any>) => Promise<void>;
  cancelSubscription: () => Promise<void>;
  activateTrialWithCode: (code: string) => Promise<{ success: boolean; message: string; daysGranted?: number }>;
  startFreeTrial: (days?: number) => Promise<void>;
  simulateTrialDaysRemaining: (days: number) => void;
  resetTestAccount: (email?: string) => Promise<void>;
}

const STORAGE_SIMULATION_KEY = 'rpa_tier_simulation_override_v2';

export function useUserTier(): UserTierState {
  const [user, setUser] = useState<User | null>(() => getEffectiveCurrentUser());
  const [tier, setTier] = useState<UserTier>('standard');
  const [status, setStatus] = useState<UserAccountStatus>('not_selected');
  const [trialEndMs, setTrialEndMs] = useState<number | null>(null);
  const [hasSelectedPlan, setHasSelectedPlan] = useState<boolean>(false);
  const [claims, setClaims] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => Date.now());

  const [simulatedOverride, setSimOverride] = useState<any>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_SIMULATION_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  // Active clock ticker: recalculates elapsed time every 10 seconds so the trial countdown moves live
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTimeMs(Date.now());
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const evaluateClaims = useCallback(async (currentUser: User | null, forceRefresh = false) => {
    if (!currentUser) {
      setUser(null);
      setTier('standard');
      setStatus('not_selected');
      setTrialEndMs(null);
      setHasSelectedPlan(false);
      setClaims({});
      setLoading(false);
      return null;
    }

    try {
      setLoading(true);
      setError(null);
      const tokenResult: IdTokenResult = await currentUser.getIdTokenResult(forceRefresh);
      const userClaims = tokenResult.claims || {};
      const userEmail = currentUser.email || '';
      const userUid = currentUser.uid || auth.currentUser?.uid || '';

      // 1. PAYMENT EXEMPT ACCOUNT CHECK: Coach AJ (risneraryan@gmail.com) and explicitly exempted UIDs have permanent full unrestricted access
      if (isPaymentExemptAccount(userEmail, userUid)) {
        setUser(currentUser);
        setClaims(userClaims);
        setTier('pro');
        setStatus('active_subscriber');
        setTrialEndMs(Date.now() + 365 * 24 * 60 * 60 * 1000);
        setHasSelectedPlan(true);
        setLoading(false);

        // If this is an explicitly exempted Firebase user UID (non-Coach), sync permanent active Pro status to their Firestore doc
        if (auth.currentUser && !isMasterExemptAccount(userEmail) && userUid) {
          (async () => {
            try {
              const exemptTrial = {
                startedAtMs: Date.now() - 86400000,
                trialEndMs: Date.now() + 3650 * 24 * 60 * 60 * 1000,
                hasSelectedPlan: true,
                tier: 'pro' as const,
                status: 'active_subscriber' as const,
                note: 'Permanent payment exemption granted by Coach',
              };
              const safeEmail = (auth.currentUser?.email || userEmail || '').slice(0, 150);
              const safeName = (auth.currentUser?.displayName || safeEmail.split('@')[0] || 'Service Member').slice(0, 100);
              await setDoc(doc(db, 'athletes', userUid), {
                id: userUid,
                userId: userUid,
                name: safeName,
                email: safeEmail,
                experienceLevel: 'Intermediate',
                primaryGoal: 'Hybrid Athlete',
                subscription: {
                  tier: 'pro',
                  status: 'active_subscriber',
                  activatedAt: new Date().toISOString(),
                  provider: 'exempt_grant',
                },
                trialActivation: exemptTrial,
                trialState: exemptTrial,
                updatedAt: new Date().toISOString(),
              }, { merge: true });
            } catch {}
          })();
        }

        // One-time Admin Cloud Sync: Reset test profile risnerathletics@gmail.com in Firestore (Coach AJ only)
        if (auth.currentUser && isMasterExemptAccount(userEmail)) {
          (async () => {
            try {
              const q = query(collection(db, 'athletes'), where('email', '==', RESETTABLE_TEST_PROFILE_EMAIL));
              const snap = await getDocs(q);
              for (const docSnap of snap.docs) {
                const d = docSnap.data();
                const t = d.trialActivation || d.trialState;
                if (!t || t.resetVersion !== 2 || (typeof t.trialEndMs === 'number' && t.trialEndMs <= Date.now())) {
                  const startedAtMs = Date.now();
                  const freshTrialEndMs = startedAtMs + 14 * 24 * 60 * 60 * 1000;
                  const freshTrial = {
                    startedAtMs,
                    trialEndMs: freshTrialEndMs,
                    hasSelectedPlan: true,
                    tier: 'pro' as const,
                    status: 'trialing' as const,
                    resetVersion: 2,
                    resetAt: new Date().toISOString(),
                    note: 'Admin reset test account for continuous testing',
                  };
                  await setDoc(doc(db, 'athletes', docSnap.id), {
                    trialActivation: freshTrial,
                    trialState: freshTrial,
                    updatedAt: new Date().toISOString(),
                  }, { merge: true });
                }
              }
            } catch (adminSyncErr) {
              console.warn('[useUserTier] Admin test account sync note:', adminSyncErr);
            }
          })();
        }

        return tokenResult;
      }

      // 2. Paying subscriber check (Square subscription or Custom Claim)
      const athlete = getCurrentAthlete();
      let effectiveTierRaw = (userClaims.tier as string)?.toLowerCase();
      let effectiveStatusRaw = (userClaims.status as string)?.toLowerCase() as UserAccountStatus;

      if (athlete?.subscription && athlete.subscription.status === 'active_subscriber') {
        effectiveTierRaw = athlete.subscription.tier;
        effectiveStatusRaw = 'active_subscriber';
      }

      // 3. Persistent 14-day Free Trial Check (Strict Per-User Firestore Cloud Persistence)
      let resolvedTrialEndMs: number | null = null;
      let planChosen = false;

      if (effectiveStatusRaw === 'active_subscriber') {
        planChosen = true;
      } else {
        // Query Firestore athlete document for cloud-persisted trial if Firebase Auth is active
        let cloudDocData: any = null;
        let isFetchError = false;
        if (auth.currentUser) {
          try {
            const athleteDocSnap = await getDoc(doc(db, 'athletes', currentUser.uid));
            if (athleteDocSnap.exists()) {
              cloudDocData = athleteDocSnap.data();
            }
          } catch (docErr) {
            isFetchError = true;
            console.warn('[useUserTier] Firestore athlete fetch note:', docErr);
          }
        }

        const isTestAccount = Boolean(userEmail && userEmail.trim().toLowerCase() === RESETTABLE_TEST_PROFILE_EMAIL);

        if (cloudDocData?.subscription && cloudDocData.subscription.status === 'active_subscriber') {
          effectiveTierRaw = cloudDocData.subscription.tier || 'pro';
          effectiveStatusRaw = 'active_subscriber';
          planChosen = true;
        } else {
          const cloudTrial = cloudDocData?.trialActivation || cloudDocData?.trialState;
          const localTrial = getAthleteTrialState(currentUser.uid || athlete?.id || 'officer', userEmail);
          const candidateTrial = cloudTrial || localTrial;

          if (isTestAccount) {
            if (
              candidateTrial &&
              candidateTrial.resetVersion === 2 &&
              typeof candidateTrial.trialEndMs === 'number' &&
              candidateTrial.trialEndMs > Date.now()
            ) {
              resolvedTrialEndMs = candidateTrial.trialEndMs;
              effectiveTierRaw = 'pro';
              effectiveStatusRaw = 'trialing';
              planChosen = true;
            } else {
              // Authorized test profile risnerathletics@gmail.com: initialize fresh 14-day Pro trial without recursive event
              const startedAtMs = Date.now();
              resolvedTrialEndMs = startedAtMs + 14 * 24 * 60 * 60 * 1000;
              effectiveTierRaw = 'pro';
              effectiveStatusRaw = 'trialing';
              planChosen = true;
              const freshResetTrial = {
                startedAtMs,
                trialEndMs: resolvedTrialEndMs,
                hasSelectedPlan: true,
                tier: 'pro' as const,
                status: 'trialing' as const,
                resetVersion: 2,
                resetAt: new Date().toISOString(),
                note: 'Admin reset test account for continuous testing',
              };

              saveTrialActivationToFirestore(currentUser.uid, freshResetTrial).catch(() => {});
              resetAthleteTrial(RESETTABLE_TEST_PROFILE_EMAIL, 14, false);
              try {
                localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${userEmail.toLowerCase()}`, JSON.stringify(freshResetTrial));
                localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${currentUser.uid}`, JSON.stringify(freshResetTrial));
              } catch {}
            }
          } else if (cloudTrial && typeof cloudTrial.trialEndMs === 'number') {
            // Authentic trial record found in cloud Firestore!
            resolvedTrialEndMs = cloudTrial.trialEndMs;
            effectiveTierRaw = cloudTrial.tier || 'pro';
            const isExpired = Date.now() >= resolvedTrialEndMs;
            effectiveStatusRaw = isExpired ? 'unpaid' : (cloudTrial.status === 'unpaid' ? 'unpaid' : 'trialing');
            planChosen = true;

            // Mirror to localStorage for this specific user account
            try {
              if (userEmail) {
                localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${userEmail.toLowerCase()}`, JSON.stringify(cloudTrial));
              }
              localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${currentUser.uid}`, JSON.stringify(cloudTrial));
            } catch {}
          } else {
            // Fallback: check local storage for existing trial for this user
            if (localTrial && localTrial.hasSelectedPlan && typeof localTrial.trialEndMs === 'number') {
                resolvedTrialEndMs = localTrial.trialEndMs;
                effectiveTierRaw = localTrial.tier || 'pro';
                const isExpired = Date.now() >= resolvedTrialEndMs;
                effectiveStatusRaw = isExpired ? 'unpaid' : ((localTrial.status as any) === 'unpaid' ? 'unpaid' : 'trialing');
                planChosen = true;

                // Backfill cloud Firestore so it is permanently remembered in Firestore
                saveTrialActivationToFirestore(currentUser.uid, localTrial).catch(() => {});
              } else if (athlete?.trialActivation && athlete.trialActivation.trialEndMs && (athlete.id !== 'athlete-default' || (athlete.email && athlete.email.toLowerCase() === userEmail.toLowerCase()))) {
                resolvedTrialEndMs = athlete.trialActivation.trialEndMs;
                effectiveTierRaw = athlete.trialActivation.tier || 'pro';
                const isExpired = Date.now() >= resolvedTrialEndMs;
                effectiveStatusRaw = isExpired ? 'unpaid' : ((athlete.trialActivation.status as any) === 'unpaid' ? 'unpaid' : 'trialing');
                planChosen = true;

                saveTrialActivationToFirestore(currentUser.uid, athlete.trialActivation).catch(() => {});
              } else if (userClaims.trialEnd) {
                const rawEnd = userClaims.trialEnd as number;
                resolvedTrialEndMs = rawEnd < 10000000000 ? rawEnd * 1000 : rawEnd;
                planChosen = true;
                const isExpired = Date.now() >= resolvedTrialEndMs;
                effectiveStatusRaw = isExpired ? 'unpaid' : 'trialing';
              } else if (!isFetchError) {
                // Brand new user first time ever logging in: provision authentic 14-day trial once
                const startedAtMs = Date.now();
                resolvedTrialEndMs = startedAtMs + 14 * 24 * 60 * 60 * 1000;
                effectiveTierRaw = 'pro';
                effectiveStatusRaw = 'trialing';
                planChosen = true;
                const freshTrial = {
                  startedAtMs,
                  trialEndMs: resolvedTrialEndMs,
                  hasSelectedPlan: true,
                  tier: 'pro' as const,
                  status: 'trialing' as const,
                };

                // Persist permanently to Firestore & localStorage
                saveTrialActivationToFirestore(currentUser.uid, freshTrial).catch(() => {});
                try {
                  if (userEmail) {
                    localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${userEmail.toLowerCase()}`, JSON.stringify(freshTrial));
                  }
                  localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${currentUser.uid}`, JSON.stringify(freshTrial));
                } catch {}
              }
          }
        }
      }

      // Simulated overrides for testing (STRICTLY restricted to Coach AJ / risneraryan@gmail.com)
      if (simulatedOverride && isMasterExemptAccount(userEmail)) {
        const targetEmail = simulatedOverride.targetEmail;
        const matchesUser = !targetEmail || (userEmail && targetEmail.toLowerCase() === userEmail.toLowerCase());
        if (matchesUser) {
          if (simulatedOverride.tier) effectiveTierRaw = simulatedOverride.tier;
          if (simulatedOverride.status) effectiveStatusRaw = simulatedOverride.status;
          if (typeof simulatedOverride.trialEndOffsetDays === 'number') {
            resolvedTrialEndMs = Date.now() + (simulatedOverride.trialEndOffsetDays * 86400 * 1000);
            planChosen = true;
          } else if (typeof simulatedOverride.trialEndMs === 'number') {
            resolvedTrialEndMs = simulatedOverride.trialEndMs;
            planChosen = true;
          }
          if (simulatedOverride.hasSelectedPlan !== undefined) {
            planChosen = simulatedOverride.hasSelectedPlan;
          }
        }
      }

      // Determine detected tier
      let detectedTier: UserTier = 'standard';
      if (effectiveTierRaw === 'pro') detectedTier = 'pro';
      else if (effectiveTierRaw === 'enterprise') detectedTier = 'enterprise';
      else detectedTier = 'standard';

      // Determine detected status
      const detectedStatus: UserAccountStatus = effectiveStatusRaw || (planChosen ? 'trialing' : 'not_selected');

      setUser(currentUser);
      setClaims(userClaims);
      setTier(detectedTier);
      setStatus(detectedStatus);
      setTrialEndMs(resolvedTrialEndMs);
      setHasSelectedPlan(planChosen);
      setLoading(false);
      return tokenResult;
    } catch (err: any) {
      console.error('[useUserTier] Error fetching token custom claims:', err);
      setError(err?.message || 'Failed to verify authorization claims.');
      setLoading(false);
      return null;
    }
  }, [simulatedOverride]);

  useEffect(() => {
    let unsubscribeDoc: (() => void) | null = null;

    const unsubscribeAuth = onIdTokenChanged(auth, async (currentUser) => {
      if (unsubscribeDoc) {
        unsubscribeDoc();
        unsubscribeDoc = null;
      }

      const effectiveUser = currentUser || getEffectiveCurrentUser();
      await evaluateClaims(effectiveUser, false);

      if (currentUser?.uid && !isPaymentExemptAccount(currentUser.email, currentUser.uid)) {
        try {
          unsubscribeDoc = onSnapshot(doc(db, 'athletes', currentUser.uid), () => {
            evaluateClaims(getEffectiveCurrentUser(), false);
          }, (err) => {
            console.warn('[useUserTier] Athlete doc subscription note:', err);
          });
        } catch {}
      }
    });

    const handleTrialChanged = () => {
      evaluateClaims(getEffectiveCurrentUser(), false);
    };
    window.addEventListener('trial_state_changed', handleTrialChanged);
    window.addEventListener('local_auth_state_changed', handleTrialChanged);

    return () => {
      unsubscribeAuth();
      if (unsubscribeDoc) {
        unsubscribeDoc();
      }
      window.removeEventListener('trial_state_changed', handleTrialChanged);
      window.removeEventListener('local_auth_state_changed', handleTrialChanged);
    };
  }, [evaluateClaims]);

  const refreshClaims = useCallback(async () => {
    return await evaluateClaims(getEffectiveCurrentUser(), true);
  }, [evaluateClaims]);

  const setSimulatedOverride = useCallback((override: any) => {
    try {
      if (override) {
        localStorage.setItem(STORAGE_SIMULATION_KEY, JSON.stringify(override));
      } else {
        localStorage.removeItem(STORAGE_SIMULATION_KEY);
      }
    } catch {}
    setSimOverride(override);
  }, []);

  const activateSubscription = useCallback(async (newTier: UserTier, providerDetails?: Record<string, any>) => {
    const activeUsr = getEffectiveCurrentUser();
    const userEmail = activeUsr?.email || '';
    const uid = activeUsr?.uid || getCurrentAthlete()?.id || 'local-officer';
    await activateAthleteSubscription(newTier, uid, providerDetails);
    setSimulatedOverride({ 
      tier: newTier, 
      status: 'active_subscriber', 
      hasSelectedPlan: true,
      targetEmail: userEmail,
    });
    await evaluateClaims(getEffectiveCurrentUser(), true);
  }, [evaluateClaims, setSimulatedOverride]);

  const activateTrialWithCode = useCallback(async (code: string) => {
    const activeUsr = getEffectiveCurrentUser();
    const userEmail = activeUsr?.email || '';
    const uid = activeUsr?.uid || getCurrentAthlete()?.id || 'local-officer';
    const res = await activateTrialCode(code, uid);
    if (res.success && res.daysGranted && res.activationRecord) {
      setSimulatedOverride({
        tier: res.activationRecord.tier,
        status: 'trialing',
        trialEndMs: res.activationRecord.trialEndMs,
        trialEndOffsetDays: res.daysGranted,
        hasSelectedPlan: true,
        targetEmail: userEmail,
      });
      await evaluateClaims(getEffectiveCurrentUser(), true);
    }
    return res;
  }, [evaluateClaims, setSimulatedOverride]);

  const startFreeTrial = useCallback(async (days = 14) => {
    const activeUsr = getEffectiveCurrentUser();
    const athlete = getCurrentAthlete();
    const userEmail = activeUsr?.email || athlete?.email || '';
    const athleteId = activeUsr?.uid || athlete?.id || 'default-officer';

    // Verify if Firestore already has an authentic trial activation for this user!
    let existingStartedAtMs: number | null = null;
    let existingTrialEndMs: number | null = null;
    if (auth.currentUser?.uid) {
      try {
        const snap = await getDoc(doc(db, 'athletes', auth.currentUser.uid));
        if (snap.exists()) {
          const t = snap.data().trialActivation || snap.data().trialState;
          if (t && typeof t.trialEndMs === 'number') {
            existingStartedAtMs = t.startedAtMs;
            existingTrialEndMs = t.trialEndMs;
          }
        }
      } catch {}
    }

    if (!existingTrialEndMs) {
      const local = getAthleteTrialState(athleteId, userEmail);
      if (local && typeof local.trialEndMs === 'number') {
        existingStartedAtMs = local.startedAtMs;
        existingTrialEndMs = local.trialEndMs;
      }
    }

    const startedAtMs = existingStartedAtMs || Date.now();
    const trialEndMs = existingTrialEndMs || (startedAtMs + days * 24 * 60 * 60 * 1000);
    const isExpired = Date.now() >= trialEndMs;

    const trialRecord = {
      startedAtMs,
      trialEndMs,
      hasSelectedPlan: true,
      tier: 'pro' as const,
      status: (isExpired ? 'unpaid' : 'trialing') as 'trialing' | 'unpaid',
    };

    try {
      if (typeof window !== 'undefined') {
        if (userEmail) {
          localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${userEmail.toLowerCase()}`, JSON.stringify(trialRecord));
        }
        if (athleteId && athleteId !== 'athlete-default') {
          localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${athleteId}`, JSON.stringify(trialRecord));
        }
      }
      if (auth.currentUser?.uid) {
        await saveTrialActivationToFirestore(auth.currentUser.uid, trialRecord);
      }
      window.dispatchEvent(new CustomEvent('trial_state_changed', { detail: trialRecord }));
    } catch {}

    await evaluateClaims(getEffectiveCurrentUser(), true);
  }, [evaluateClaims]);

  const simulateTrialDaysRemaining = useCallback((days: number) => {
    const activeUsr = getEffectiveCurrentUser();
    const userEmail = activeUsr?.email || '';
    if (!isMasterExemptAccount(userEmail)) {
      return;
    }
    if (days <= 0) {
      setSimulatedOverride({
        tier: 'pro',
        status: 'unpaid',
        trialEndMs: Date.now() - 1000,
        trialEndOffsetDays: 0,
        hasSelectedPlan: true,
        targetEmail: userEmail,
      });
    } else {
      setSimulatedOverride({
        tier: 'pro',
        status: 'trialing',
        trialEndMs: Date.now() + (days * 86400 * 1000),
        trialEndOffsetDays: days,
        hasSelectedPlan: true,
        targetEmail: userEmail,
      });
    }
    evaluateClaims(getEffectiveCurrentUser(), true);
  }, [evaluateClaims, setSimulatedOverride]);

  const resetTestAccount = useCallback(async (targetEmail = RESETTABLE_TEST_PROFILE_EMAIL) => {
    const startedAtMs = Date.now();
    const trialEndMs = startedAtMs + 14 * 24 * 60 * 60 * 1000;
    const freshTrial = {
      startedAtMs,
      trialEndMs,
      hasSelectedPlan: true,
      tier: 'pro' as const,
      status: 'trialing' as const,
      resetVersion: 2,
      resetAt: new Date().toISOString(),
      note: 'Admin reset test account for continuous testing',
    };

    const normEmail = targetEmail.trim().toLowerCase();
    try {
      localStorage.setItem(`${TRIAL_STORAGE_PREFIX}${normEmail}`, JSON.stringify(freshTrial));
      localStorage.removeItem(`patrol_ready_trial_${normEmail}`);
      localStorage.removeItem(`patrol_ready_user_trial_${normEmail}`);
    } catch {}

    resetAthleteTrial(normEmail, 14);

    try {
      if (auth.currentUser) {
        if (auth.currentUser.email?.toLowerCase() === normEmail) {
          await saveTrialActivationToFirestore(auth.currentUser.uid, freshTrial);
        } else if (isMasterExemptAccount(auth.currentUser.email || '')) {
          const q = query(collection(db, 'athletes'), where('email', '==', normEmail));
          const snap = await getDocs(q);
          for (const docSnap of snap.docs) {
            await setDoc(doc(db, 'athletes', docSnap.id), {
              trialActivation: freshTrial,
              trialState: freshTrial,
              updatedAt: new Date().toISOString(),
            }, { merge: true });
          }
        }
      }
    } catch (err) {
      console.warn('[useUserTier] Error resetting test account in Firestore:', err);
    }

    await evaluateClaims(getEffectiveCurrentUser(), true);
  }, [evaluateClaims]);

  const cancelSubscription = useCallback(async () => {
    const canceledAt = new Date().toISOString();
    const record = {
      tier,
      status: 'canceled' as const,
      provider: 'square' as const,
      canceledAt,
      note: 'Canceled from Account Settings — confirm recurring billing stop in your Square receipt or email risnerathletics@gmail.com.',
    };

    try {
      localStorage.removeItem(STORAGE_SIMULATION_KEY);
      setSimOverride(null);
      setStatus('canceled');
      const currentAthlete = getCurrentAthlete();
      if (currentAthlete) {
        updateAthleteProfile(currentAthlete.id, {
          subscription: {
            ...(currentAthlete.subscription || {}),
            ...record,
          } as any,
        });
      }
      if (auth.currentUser?.uid) {
        await setDoc(
          doc(db, 'athletes', auth.currentUser.uid),
          {
            subscription: record,
            updatedAt: canceledAt,
          },
          { merge: true }
        );
      }
    } catch (err) {
      console.warn('[useUserTier] Cancel subscription sync note:', err);
    }

    await evaluateClaims(getEffectiveCurrentUser(), true);
  }, [tier, evaluateClaims]);

  // Payment exempt account calculation (Coach AJ + explicitly exempted UIDs)
  const isExempt = Boolean(
    isPaymentExemptAccount(user?.email, user?.uid)
  );

  // Compute live trial time calculations based on the live clock
  const now = currentTimeMs;
  const isSubscriber = status === 'active_subscriber';
  const isTrialActive = !isExempt && !isSubscriber && hasSelectedPlan && trialEndMs !== null && now < trialEndMs;
  const isTrialExpired = !isExempt && !isSubscriber && hasSelectedPlan && trialEndMs !== null && now >= trialEndMs;

  const msRemaining = trialEndMs ? Math.max(0, trialEndMs - now) : 0;
  const trialDaysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));
  const trialHoursRemaining = Math.ceil(msRemaining / (1000 * 60 * 60));
  const trialMinutesRemaining = Math.ceil(msRemaining / (1000 * 60));
  const isTrialExpiringSoon = isTrialActive && trialDaysRemaining <= 3;

  // Access validation:
  // 1. Coach AJ Risner (risneraryan@gmail.com) -> Always true
  // 2. Active paying subscriber -> Always true
  // 3. User with active unexpired trial -> True
  // 4. Otherwise (expired or plan not selected) -> FALSE (Locked)
  const isProTier = tier === 'pro' || tier === 'enterprise';
  const hasActiveAccess = isExempt || isSubscriber || isTrialActive;

  return {
    tier: isExempt ? 'pro' : tier,
    status: isExempt ? 'active_subscriber' : status,
    trialEnd: isExempt ? Date.now() + 365 * 86400000 : trialEndMs,
    trialEndSeconds: trialEndMs ? Math.floor(trialEndMs / 1000) : null,
    trialDaysRemaining,
    trialHoursRemaining,
    trialMinutesRemaining,
    isTrialActive,
    isTrialExpired,
    isTrialExpiringSoon,
    isActiveSubscriber: isExempt ? true : isSubscriber,
    hasActiveAccess,
    hasSelectedPlan: isExempt ? true : hasSelectedPlan,
    isExempt,
    claims,
    isPro: isExempt ? true : isProTier,
    isEnterprise: tier === 'enterprise',
    isStandard: tier === 'standard',
    loading,
    user,
    error,
    refreshClaims,
    setSimulatedOverride,
    activateSubscription,
    cancelSubscription,
    activateTrialWithCode,
    startFreeTrial,
    simulateTrialDaysRemaining,
    resetTestAccount,
  };
}

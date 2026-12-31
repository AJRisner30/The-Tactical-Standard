import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AthleteMilestone,
  AthleteProfile,
  CalloutNudgeNotification,
  MonthlyChallengeConfig,
  TacticalRankTier,
  WorkoutAdaptationTag,
  WorkoutSessionLog,
} from '../types';
import { sanitizeForFirestore } from './firebaseSync';

// ============================================================================
// 1. TACTICAL RANK / OPERATOR PROGRESSION TIERS
// ============================================================================

export interface TacticalRankProgress {
  rank: TacticalRankTier;
  nextRank: TacticalRankTier | null;
  totalSessions: number;
  minSessions: number;
  nextThreshold: number | null;
  sessionsRemaining: number;
  progressPercent: number;
  tierIndex: number; // 0..3
  subtitle: string;
}

export const TACTICAL_RANK_TIERS: Array<{
  rank: TacticalRankTier;
  min: number;
  max: number | null;
  subtitle: string;
}> = [
  { rank: 'Recruit', min: 0, max: 11, subtitle: 'Building the foundation' },
  { rank: 'Operator', min: 12, max: 35, subtitle: 'Consistent field execution' },
  { rank: 'Veteran', min: 36, max: 74, subtitle: 'Proven high-tempo durability' },
  { rank: 'Standard Bearer', min: 75, max: null, subtitle: 'Setting the unit standard' },
];

export function getTacticalRankForSessions(totalSessions: number): TacticalRankTier {
  const safeCount = Math.max(0, Math.floor(Number(totalSessions) || 0));
  if (safeCount >= 75) return 'Standard Bearer';
  if (safeCount >= 36) return 'Veteran';
  if (safeCount >= 12) return 'Operator';
  return 'Recruit';
}

export function getTacticalRankProgress(totalSessions: number): TacticalRankProgress {
  const safeCount = Math.max(0, Math.floor(Number(totalSessions) || 0));

  if (safeCount >= 75) {
    return {
      rank: 'Standard Bearer',
      nextRank: null,
      totalSessions: safeCount,
      minSessions: 75,
      nextThreshold: null,
      sessionsRemaining: 0,
      progressPercent: 100,
      tierIndex: 3,
      subtitle: 'Setting the unit standard',
    };
  }

  if (safeCount >= 36) {
    const progress = ((safeCount - 36) / (75 - 36)) * 100;
    return {
      rank: 'Veteran',
      nextRank: 'Standard Bearer',
      totalSessions: safeCount,
      minSessions: 36,
      nextThreshold: 75,
      sessionsRemaining: 75 - safeCount,
      progressPercent: Math.max(4, Math.min(100, Math.round(progress))),
      tierIndex: 2,
      subtitle: 'Proven high-tempo durability',
    };
  }

  if (safeCount >= 12) {
    const progress = ((safeCount - 12) / (36 - 12)) * 100;
    return {
      rank: 'Operator',
      nextRank: 'Veteran',
      totalSessions: safeCount,
      minSessions: 12,
      nextThreshold: 36,
      sessionsRemaining: 36 - safeCount,
      progressPercent: Math.max(4, Math.min(100, Math.round(progress))),
      tierIndex: 1,
      subtitle: 'Consistent field execution',
    };
  }

  const progress = (safeCount / 12) * 100;
  return {
    rank: 'Recruit',
    nextRank: 'Operator',
    totalSessions: safeCount,
    minSessions: 0,
    nextThreshold: 12,
    sessionsRemaining: 12 - safeCount,
    progressPercent: safeCount === 0 ? 0 : Math.max(6, Math.min(100, Math.round(progress))),
    tierIndex: 0,
    subtitle: 'Building the foundation',
  };
}

/**
 * Computes effective total sessions combining logged workouts and persisted profile count
 * (including adapted Flex Block, Pain Toggle, and Field Toggle sessions).
 */
export function resolveTotalSessions(
  athlete: AthleteProfile | undefined,
  personalLogs: WorkoutSessionLog[]
): number {
  const persisted = typeof athlete?.totalSessions === 'number' && !isNaN(athlete.totalSessions)
    ? athlete.totalSessions
    : 0;
  return Math.max(persisted, personalLogs.length);
}

// ============================================================================
// 2. PR & THRESHOLD MILESTONES + CELEBRATION EVENT BUS
// ============================================================================

export const MILESTONE_BANNER_EVENT = 'tts_new_milestone_banner';
export const DIME_WARMUP_COMPLETED_EVENT = 'tts_dime_warmup_completed';

export interface MilestoneBannerPayload {
  id: string;
  headline: string;
  subtext: string;
  milestone: AthleteMilestone;
}

export function emitMilestoneCelebration(payload: MilestoneBannerPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<MilestoneBannerPayload>(MILESTONE_BANNER_EVENT, { detail: payload }));
}

export function getTopPinnedMilestones(
  athlete: AthleteProfile | undefined,
  limit = 3
): AthleteMilestone[] {
  const list = Array.isArray(athlete?.milestones) ? athlete.milestones : [];
  return [...list]
    .sort((a, b) => (b.achievedAt || '').localeCompare(a.achievedAt || ''))
    .slice(0, limit);
}

/**
 * Evaluates whether an estimated 1RM is a new personal standard for that lift.
 * Returns updated milestones array + banner payload if a new PR was set, else null.
 */
export function evaluateNew1RMMilestone(
  existingMilestones: AthleteMilestone[] = [],
  liftName: string,
  newEstimated1RMLbs: number
): { updatedMilestones: AthleteMilestone[]; banner: MilestoneBannerPayload } | null {
  const cleanedLift = liftName.trim().slice(0, 80);
  const rounded1RM = Math.round(Number(newEstimated1RMLbs) || 0);
  if (!cleanedLift || rounded1RM <= 0 || rounded1RM > 2000) return null;

  const normalized = cleanedLift.toLowerCase();
  const prevBest = existingMilestones
    .filter((m) => m.type === 'estimated_1rm' && (m.liftName || m.title).toLowerCase() === normalized)
    .reduce((max, m) => Math.max(max, Number(m.value) || 0), 0);

  if (rounded1RM <= prevBest) {
    return null;
  }

  const milestone: AthleteMilestone = {
    id: `ms-1rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'estimated_1rm',
    title: cleanedLift,
    liftName: cleanedLift,
    metricLabel: `${rounded1RM} lbs 1RM`,
    value: rounded1RM,
    achievedAt: new Date().toISOString(),
  };

  // Replace older entry for the same lift in pinned list so top 3 stays diverse, while keeping most recent at front
  const filtered = existingMilestones.filter(
    (m) => !(m.type === 'estimated_1rm' && (m.liftName || m.title).toLowerCase() === normalized)
  );
  const updatedMilestones = [milestone, ...filtered].slice(0, 25);

  const deltaText = prevBest > 0 ? `+${rounded1RM - prevBest} lbs over prior standard` : 'First recorded 1RM benchmark';
  return {
    updatedMilestones,
    banner: {
      id: milestone.id,
      headline: `NEW STANDARD SET: Estimated 1RM ${rounded1RM} lbs on ${cleanedLift}`,
      subtext: deltaText,
      milestone,
    },
  };
}

/**
 * Evaluates whether a Z1-Z5 threshold pace (in seconds per mile) is faster than previous best.
 */
export function evaluateNewThresholdPaceMilestone(
  existingMilestones: AthleteMilestone[] = [],
  paceSecondsPerMile: number,
  formattedPace: string
): { updatedMilestones: AthleteMilestone[]; banner: MilestoneBannerPayload } | null {
  const secs = Math.round(Number(paceSecondsPerMile) || 0);
  if (secs < 210 || secs > 1500) return null; // 3:30/mi to 25:00/mi sanity guard

  const prevFastest = existingMilestones
    .filter((m) => m.type === 'threshold_pace' && Number(m.value) > 0)
    .reduce((min, m) => Math.min(min, Number(m.value)), Infinity);

  if (prevFastest !== Infinity && secs >= prevFastest) {
    return null;
  }

  const cleanPace = formattedPace.trim().slice(0, 24);
  const milestone: AthleteMilestone = {
    id: `ms-pace-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'threshold_pace',
    title: 'Z1–Z5 Threshold Pace',
    metricLabel: `${cleanPace}/mi`,
    value: secs,
    achievedAt: new Date().toISOString(),
  };

  const filtered = existingMilestones.filter((m) => m.type !== 'threshold_pace');
  const updatedMilestones = [milestone, ...filtered].slice(0, 25);

  const improvementSec = prevFastest !== Infinity ? prevFastest - secs : 0;
  const subtext =
    improvementSec > 0
      ? `${improvementSec}s/mi faster than previous threshold benchmark`
      : 'Threshold pace benchmark locked into your profile';

  return {
    updatedMilestones,
    banner: {
      id: milestone.id,
      headline: `NEW STANDARD SET: Threshold Pace ${cleanPace}/mi`,
      subtext,
      milestone,
    },
  };
}

// ============================================================================
// 3. MONTHLY "STANDARD" CHALLENGE
// ============================================================================

const LOCAL_DIME_WARMUP_KEY = 'tts_monthly_dime_warmups_v1';

export function getCurrentMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getCurrentMonthDisplayLabel(date = new Date()): string {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function getDefaultMonthlyChallenge(monthKey = getCurrentMonthKey()): MonthlyChallengeConfig {
  return {
    id: monthKey,
    monthKey,
    title: 'Complete 12 Logged Sessions This Month',
    description: 'Every completed session counts — including Flex Block, Pain Toggle, and Field Toggle adaptations.',
    metricType: 'sessions',
    targetCount: 12,
    badgeLabel: 'MONTHLY STANDARD',
    secondaryTitle: 'Complete 10 DIME Warm-Ups',
    secondaryTargetCount: 10,
  };
}

export function getLocalMonthlyDimeCount(monthKey = getCurrentMonthKey()): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LOCAL_DIME_WARMUP_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, number>;
    return Math.max(0, Number(parsed[monthKey]) || 0);
  } catch {
    return 0;
  }
}

export function incrementLocalMonthlyDimeCount(monthKey = getCurrentMonthKey()): Record<string, number> {
  let map: Record<string, number> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_DIME_WARMUP_KEY);
      if (raw) map = JSON.parse(raw);
    } catch {
      map = {};
    }
    map[monthKey] = (Number(map[monthKey]) || 0) + 1;
    try {
      localStorage.setItem(LOCAL_DIME_WARMUP_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent(DIME_WARMUP_COMPLETED_EVENT, { detail: { monthKey, count: map[monthKey] } }));
  }
  return map;
}

export function getMonthlyChallengeStats(
  personalLogs: WorkoutSessionLog[],
  athlete: AthleteProfile | undefined,
  challenge: MonthlyChallengeConfig
): {
  sessionsThisMonth: number;
  sessionsTarget: number;
  sessionsPercent: number;
  sessionsCompleted: boolean;
  dimeThisMonth: number;
  dimeTarget: number;
  dimePercent: number;
  dimeCompleted: boolean;
} {
  const monthKey = challenge.monthKey || getCurrentMonthKey();
  const sessionsThisMonth = personalLogs.filter(
    (l) => typeof l.date === 'string' && l.date.startsWith(monthKey)
  ).length;
  const sessionsTarget = Math.max(1, challenge.targetCount || 12);
  const sessionsPercent = Math.min(100, Math.round((sessionsThisMonth / sessionsTarget) * 100));

  const profileDime = Number(athlete?.monthlyDimeWarmups?.[monthKey]) || 0;
  const localDime = getLocalMonthlyDimeCount(monthKey);
  const dimeThisMonth = Math.max(profileDime, localDime);
  const dimeTarget = Math.max(1, challenge.secondaryTargetCount || 10);
  const dimePercent = Math.min(100, Math.round((dimeThisMonth / dimeTarget) * 100));

  return {
    sessionsThisMonth,
    sessionsTarget,
    sessionsPercent,
    sessionsCompleted: sessionsThisMonth >= sessionsTarget,
    dimeThisMonth,
    dimeTarget,
    dimePercent,
    dimeCompleted: dimeThisMonth >= dimeTarget,
  };
}

/**
 * Subscribes to the active month's challenge definition in Firestore (`monthlyChallenges/{YYYY-MM}`),
 * automatically falling back to the default structure when offline or not yet seeded.
 */
export function subscribeToMonthlyChallenge(
  onChallenge: (challenge: MonthlyChallengeConfig) => void,
  isAdminUser = false
): Unsubscribe {
  const monthKey = getCurrentMonthKey();
  const fallback = getDefaultMonthlyChallenge(monthKey);

  if (!auth.currentUser) {
    onChallenge(fallback);
    return () => {};
  }

  const docRef = doc(db, 'monthlyChallenges', monthKey);
  try {
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          onChallenge({
            id: snap.id,
            monthKey: d.monthKey || monthKey,
            title: d.title || fallback.title,
            description: d.description || fallback.description,
            metricType: d.metricType === 'dime_warmups' ? 'dime_warmups' : 'sessions',
            targetCount: Number(d.targetCount) || fallback.targetCount,
            badgeLabel: d.badgeLabel || fallback.badgeLabel,
            secondaryTitle: d.secondaryTitle || fallback.secondaryTitle,
            secondaryTargetCount: Number(d.secondaryTargetCount) || fallback.secondaryTargetCount,
            updatedAt: d.updatedAt,
          });
        } else {
          onChallenge(fallback);
          // Admin automatically seeds the default monthly challenge document into Firestore
          if (isAdminUser) {
            setDoc(
              docRef,
              sanitizeForFirestore({
                ...fallback,
                updatedAt: new Date().toISOString(),
              })
            ).catch(() => {});
          }
        }
      },
      () => {
        onChallenge(fallback);
      }
    );
  } catch {
    onChallenge(fallback);
    return () => {};
  }
}

// ============================================================================
// 4. EFFORT-BASED KUDOS ("FIST BUMPS")
// ============================================================================

const LOCAL_KUDOS_STORAGE_KEY = 'tts_workout_kudos_map_v1';

export function getLocalKudosMap(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_KUDOS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalKudosForLog(logId: string, kudosBy: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const map = getLocalKudosMap();
    map[logId] = kudosBy;
    localStorage.setItem(LOCAL_KUDOS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function mergeKudosForLog(log: WorkoutSessionLog): string[] {
  const fromDoc = Array.isArray(log.kudosBy) ? log.kudosBy : [];
  const localMap = getLocalKudosMap();
  const fromLocal = Array.isArray(localMap[log.id]) ? localMap[log.id] : [];
  if (fromDoc.length > 0 && fromLocal.length === 0) return fromDoc;
  if (fromLocal.length > 0 && !auth.currentUser) return fromLocal;
  return Array.from(new Set([...fromDoc, ...fromLocal]));
}

export async function toggleWorkoutKudos(
  logId: string,
  actorUid: string,
  currentKudosBy: string[]
): Promise<string[]> {
  const hasAlready = currentKudosBy.includes(actorUid);
  const nextKudosBy = hasAlready
    ? currentKudosBy.filter((uid) => uid !== actorUid)
    : Array.from(new Set([...currentKudosBy, actorUid]));

  saveLocalKudosForLog(logId, nextKudosBy);

  if (auth.currentUser && logId && !logId.startsWith('local-')) {
    try {
      await updateDoc(doc(db, 'workoutLogs', logId), {
        kudosBy: hasAlready ? arrayRemove(actorUid) : arrayUnion(actorUid),
      });
    } catch (error) {
      // Gracefully keep local optimistic state if offline or log is local-only
      console.warn('[Engagement] Kudos Firestore sync note:', error);
    }
  }

  return nextKudosBy;
}

/**
 * Infers an adaptation badge if not explicitly stamped on legacy logs.
 */
export function resolveWorkoutAdaptationTag(log: WorkoutSessionLog): WorkoutAdaptationTag | undefined {
  if (log.adaptationTag) return log.adaptationTag;
  const hay = `${log.workoutTitle || ''} ${log.notes || ''} ${log.programId || ''}`.toLowerCase();
  if (hay.includes('flex block') || hay.startsWith('flex-')) return 'FLEX BLOCK ADAPTED';
  if (hay.includes('pain toggle') || hay.includes('low-impact') || hay.includes('low impact') || hay.includes('rehab')) {
    return 'PAIN TOGGLE';
  }
  if (hay.includes('field toggle') || hay.includes('austere') || hay.includes('minimal gear') || hay.includes('travel')) {
    return 'FIELD TOGGLE';
  }
  return undefined;
}

export function formatAdaptationTagForCard(tag?: WorkoutAdaptationTag): string | undefined {
  if (!tag) return undefined;
  if (tag === 'FLEX BLOCK ADAPTED') return 'Adapted via Flex Block';
  if (tag === 'PAIN TOGGLE') return 'Adapted via Pain Toggle';
  if (tag === 'FIELD TOGGLE') return 'Field Toggle';
  return undefined;
}

// ============================================================================
// 5. 1-TAP "CALLOUT" NUDGES (`notifications/{userId}/items`)
// ============================================================================

export const CALLOUT_NUDGE_PRESETS: readonly string[] = [
  'Ready to roll today?',
  "Adjust with Flex Block if you're beat up.",
  'Short on time? Knock out a DIME warm-up and keep the streak alive.',
] as const;

const LOCAL_NOTIFICATIONS_KEY = 'tts_local_nudge_notifications_v1';

function getLocalNudgesForUser(userId: string): CalloutNudgeNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CalloutNudgeNotification[];
    return parsed.filter((n) => n.recipientUserId === userId && !n.read);
  } catch {
    return [];
  }
}

function saveLocalNudge(nudge: CalloutNudgeNotification): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LOCAL_NOTIFICATIONS_KEY);
    const list: CalloutNudgeNotification[] = raw ? JSON.parse(raw) : [];
    const next = [nudge, ...list.filter((n) => n.id !== nudge.id)].slice(0, 50);
    localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function markLocalNudgeRead(notificationId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LOCAL_NOTIFICATIONS_KEY);
    if (!raw) return;
    const list: CalloutNudgeNotification[] = JSON.parse(raw);
    const next = list.map((n) => (n.id === notificationId ? { ...n, read: true } : n));
    localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export async function sendCalloutNudge(params: {
  recipientUserId: string;
  senderUserId: string;
  senderName: string;
  message: string;
}): Promise<CalloutNudgeNotification> {
  const itemId = `nudge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const payload: CalloutNudgeNotification = {
    id: itemId,
    recipientUserId: params.recipientUserId.trim().slice(0, 128),
    senderUserId: params.senderUserId.trim().slice(0, 128),
    senderName: (params.senderName || 'Squad Leader').trim().slice(0, 100),
    message: params.message.trim().slice(0, 240),
    type: 'callout_nudge',
    read: false,
    createdAt: new Date().toISOString(),
  };

  saveLocalNudge(payload);

  if (auth.currentUser) {
    const path = `notifications/${payload.recipientUserId}/items/${itemId}`;
    try {
      await setDoc(
        doc(db, 'notifications', payload.recipientUserId, 'items', itemId),
        sanitizeForFirestore(payload)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return payload;
}

export function subscribeToUserCalloutNudges(
  userId: string,
  onNudges: (nudges: CalloutNudgeNotification[]) => void
): Unsubscribe {
  const localOnly = getLocalNudgesForUser(userId);
  if (!auth.currentUser || !userId) {
    onNudges(localOnly);
    return () => {};
  }

  const colRef = collection(db, 'notifications', userId, 'items');
  const q = query(colRef, where('read', '==', false));

  try {
    return onSnapshot(
      q,
      (snap) => {
        const remote: CalloutNudgeNotification[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.read === true) return;
          remote.push({
            id: docSnap.id,
            recipientUserId: d.recipientUserId || userId,
            senderUserId: d.senderUserId || '',
            senderName: d.senderName || 'Squad Leader',
            message: d.message || 'Ready to roll today?',
            type: 'callout_nudge',
            read: false,
            createdAt: d.createdAt || '',
          });
        });

        const mergedMap = new Map<string, CalloutNudgeNotification>();
        getLocalNudgesForUser(userId).forEach((n) => mergedMap.set(n.id, n));
        remote.forEach((n) => mergedMap.set(n.id, n));

        const sorted = Array.from(mergedMap.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
        onNudges(sorted);
      },
      () => {
        onNudges(getLocalNudgesForUser(userId));
      }
    );
  } catch {
    onNudges(localOnly);
    return () => {};
  }
}

export async function dismissCalloutNudge(
  userId: string,
  notificationId: string
): Promise<void> {
  markLocalNudgeRead(notificationId);

  if (auth.currentUser && userId && notificationId) {
    try {
      await updateDoc(doc(db, 'notifications', userId, 'items', notificationId), {
        read: true,
      });
    } catch (error) {
      console.warn('[Engagement] Dismiss notification sync note:', error);
    }
  }
}

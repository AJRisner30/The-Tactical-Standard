import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  limit,
  onSnapshot,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  auth,
  handleFirestoreError,
  OperationType,
  getEffectiveCurrentUser,
} from '../firebase';
import { sanitizeForFirestore } from './firebaseSync';
import { isMasterExemptAccount } from './athleteAuth';

export interface ExerciseOrderOverride {
  id: string;
  scope: 'program_day' | 'split_workout';
  trackId: string;
  weekNumber: number;
  dayInWeek: number;
  workoutId?: string;
  exerciseOrder: string[];
  isActive: boolean;
  updatedAt: string;
}

const LOCAL_OVERRIDES_STORAGE_KEY = 'tts_coach_exercise_order_overrides_v1';
const OVERRIDES_UPDATED_EVENT = 'tts_exercise_order_overrides_updated';

function sanitizeIdSegment(raw: string, maxLen = 64): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return (cleaned || 'item').slice(0, maxLen);
}

export function buildProgramDayOverrideId(
  trackId: string,
  weekNumber: number,
  dayInWeek: number
): string {
  const safeTrack = sanitizeIdSegment(trackId, 80);
  const safeWeek = Math.max(1, Math.min(104, Math.round(weekNumber)));
  const safeDay = Math.max(1, Math.min(7, Math.round(dayInWeek)));
  return `prog__${safeTrack}__w${safeWeek}__d${safeDay}`;
}

export function buildSplitWorkoutOverrideId(workoutId: string): string {
  const safeWorkout = sanitizeIdSegment(workoutId, 100);
  return `split__${safeWorkout}`;
}

export function normalizeCanonicalExerciseName(name: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 110);
}

/**
 * Generates deterministic, disambiguated keys for each exercise in a session
 * based on its canonical/original name so reordering survives Volume Tier and
 * Constraint Mode (Low-Impact / Minimal Gear) substitutions.
 */
export function buildExerciseOrderEntries<T>(
  items: T[],
  getCanonicalName: (item: T) => string
): Array<{ item: T; orderKey: string }> {
  const seenCounts = new Map<string, number>();
  return items.map((item) => {
    const base = normalizeCanonicalExerciseName(getCanonicalName(item)) || 'exercise';
    const count = seenCounts.get(base) || 0;
    seenCounts.set(base, count + 1);
    return {
      item,
      orderKey: `${base}#${count}`,
    };
  });
}

/**
 * Applies a saved exercise order override to any list of exercises.
 * Any newly added items not in the saved order are safely appended at the end.
 */
export function applyExerciseOrderOverride<T>(
  items: T[],
  override: ExerciseOrderOverride | null | undefined,
  getCanonicalName: (item: T) => string
): T[] {
  if (!override || !override.isActive || !Array.isArray(override.exerciseOrder) || override.exerciseOrder.length === 0) {
    return items;
  }
  if (items.length <= 1) return items;

  const entries = buildExerciseOrderEntries(items, getCanonicalName);
  const entryMap = new Map<string, T>();
  for (const entry of entries) {
    entryMap.set(entry.orderKey, entry.item);
  }

  const ordered: T[] = [];
  const usedKeys = new Set<string>();

  for (const key of override.exerciseOrder) {
    const found = entryMap.get(key);
    if (found && !usedKeys.has(key)) {
      ordered.push(found);
      usedKeys.add(key);
    }
  }

  for (const entry of entries) {
    if (!usedKeys.has(entry.orderKey)) {
      ordered.push(entry.item);
    }
  }

  return ordered;
}

/**
 * Applies a draft array of orderKeys directly (used during Coach live Reorder Mode).
 */
export function applyOrderKeySequence<T>(
  items: T[],
  orderKeys: string[],
  getCanonicalName: (item: T) => string
): Array<{ item: T; orderKey: string }> {
  const entries = buildExerciseOrderEntries(items, getCanonicalName);
  const entryMap = new Map<string, { item: T; orderKey: string }>();
  for (const entry of entries) {
    entryMap.set(entry.orderKey, entry);
  }

  const ordered: Array<{ item: T; orderKey: string }> = [];
  const used = new Set<string>();

  for (const key of orderKeys) {
    const match = entryMap.get(key);
    if (match && !used.has(key)) {
      ordered.push(match);
      used.add(key);
    }
  }

  for (const entry of entries) {
    if (!used.has(entry.orderKey)) {
      ordered.push(entry);
    }
  }

  return ordered;
}

export function loadLocalExerciseOrderOverrides(): Record<string, ExerciseOrderOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalExerciseOrderOverrides(
  overrides: Record<string, ExerciseOrderOverride>
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent(OVERRIDES_UPDATED_EVENT));
  } catch (e) {
    console.warn('[ExerciseOrder] Failed to cache local overrides:', e);
  }
}

function buildSanitizedOverrideDoc(override: ExerciseOrderOverride): ExerciseOrderOverride {
  const cleanId = sanitizeIdSegment(override.id, 128);
  const cleanOrder = (override.exerciseOrder || [])
    .filter((k) => typeof k === 'string' && k.trim().length > 0)
    .slice(0, 60)
    .map((k) => k.trim().slice(0, 120));

  return {
    id: cleanId,
    scope: override.scope === 'split_workout' ? 'split_workout' : 'program_day',
    trackId: sanitizeIdSegment(override.trackId, 100),
    weekNumber: Math.max(0, Math.min(104, Math.round(Number(override.weekNumber) || 0))),
    dayInWeek: Math.max(0, Math.min(7, Math.round(Number(override.dayInWeek) || 0))),
    workoutId: override.workoutId ? sanitizeIdSegment(override.workoutId, 128) : undefined,
    exerciseOrder: cleanOrder,
    isActive: true,
    updatedAt: new Date().toISOString(),
  };
}

function assertCoachWriteAuthorization(): void {
  const effectiveUser = getEffectiveCurrentUser();
  const email = (effectiveUser?.email || auth.currentUser?.email || '').trim().toLowerCase();
  if (!isMasterExemptAccount(email)) {
    throw new Error('Unauthorized: Only Coach Aryan Risner can modify exercise ordering.');
  }
}

/**
 * Subscribes in real-time to Coach-saved exercise order overrides from Firestore
 * and keeps localStorage synchronized for instant load and offline availability.
 */
export function subscribeToExerciseOrderOverrides(
  onUpdate: (overrides: Record<string, ExerciseOrderOverride>) => void
): Unsubscribe {
  // Immediately hydrate from local cache
  onUpdate(loadLocalExerciseOrderOverrides());

  const handleLocalEvent = () => {
    onUpdate(loadLocalExerciseOrderOverrides());
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(OVERRIDES_UPDATED_EVENT, handleLocalEvent);
  }

  let unsubFirestore: Unsubscribe | null = null;

  if (auth.currentUser) {
    const path = 'exerciseOrderOverrides';
    try {
      const q = query(
        collection(db, path),
        where('isActive', '==', true),
        limit(500)
      );

      unsubFirestore = onSnapshot(
        q,
        (snapshot) => {
          const merged: Record<string, ExerciseOrderOverride> = {};
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (Array.isArray(data.exerciseOrder) && data.exerciseOrder.length > 0) {
              merged[docSnap.id] = {
                id: docSnap.id,
                scope: data.scope === 'split_workout' ? 'split_workout' : 'program_day',
                trackId: String(data.trackId || ''),
                weekNumber: Number(data.weekNumber) || 0,
                dayInWeek: Number(data.dayInWeek) || 0,
                workoutId: data.workoutId ? String(data.workoutId) : undefined,
                exerciseOrder: data.exerciseOrder.map((k: any) => String(k)),
                isActive: data.isActive !== false,
                updatedAt: String(data.updatedAt || ''),
              };
            }
          });
          try {
            if (typeof window !== 'undefined') {
              localStorage.setItem(LOCAL_OVERRIDES_STORAGE_KEY, JSON.stringify(merged));
            }
          } catch {}
          onUpdate(merged);
        },
        (error) => {
          console.warn('[ExerciseOrder] Firestore subscription notice:', error);
        }
      );
    } catch (error) {
      console.warn('[ExerciseOrder] Failed to attach Firestore listener:', error);
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(OVERRIDES_UPDATED_EVENT, handleLocalEvent);
    }
    if (unsubFirestore) {
      unsubFirestore();
    }
  };
}

/**
 * Saves one or more Coach exercise order overrides (strictly risneraryan@gmail.com only).
 */
export async function saveExerciseOrderOverrides(
  overridesToSave: ExerciseOrderOverride[]
): Promise<void> {
  assertCoachWriteAuthorization();
  if (!overridesToSave || overridesToSave.length === 0) return;

  const cleanedList = overridesToSave
    .map(buildSanitizedOverrideDoc)
    .filter((docItem) => docItem.exerciseOrder.length > 0);
  if (cleanedList.length === 0) return;

  // Update local cache immediately for instant UI responsiveness
  const currentMap = loadLocalExerciseOrderOverrides();
  for (const item of cleanedList) {
    currentMap[item.id] = item;
  }
  saveLocalExerciseOrderOverrides(currentMap);

  if (!auth.currentUser) {
    return;
  }

  const path =
    cleanedList.length === 1
      ? `exerciseOrderOverrides/${cleanedList[0].id}`
      : 'exerciseOrderOverrides';

  try {
    if (cleanedList.length === 1) {
      const payload = sanitizeForFirestore(cleanedList[0]);
      await setDoc(doc(db, 'exerciseOrderOverrides', cleanedList[0].id), payload);
    } else {
      const batch = writeBatch(db);
      for (const item of cleanedList) {
        const payload = sanitizeForFirestore(item);
        batch.set(doc(db, 'exerciseOrderOverrides', item.id), payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes a Coach exercise order override to restore default PDF/program order
 * (strictly risneraryan@gmail.com only).
 */
export async function deleteExerciseOrderOverride(overrideId: string): Promise<void> {
  assertCoachWriteAuthorization();
  const cleanId = sanitizeIdSegment(overrideId, 128);

  const currentMap = loadLocalExerciseOrderOverrides();
  delete currentMap[cleanId];
  saveLocalExerciseOrderOverrides(currentMap);

  if (!auth.currentUser) {
    return;
  }

  const path = `exerciseOrderOverrides/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'exerciseOrderOverrides', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

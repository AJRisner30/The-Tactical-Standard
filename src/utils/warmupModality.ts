export type WarmupModality =
  | 'STRENGTH'
  | 'HYPERTROPHY'
  | 'RUNNING'
  | 'RUCK'
  | 'CONDITIONING';

export type WarmupMode = 'universal' | 'dime';

export const FAST_TRACK_STORAGE_KEY = 'tts_universal_warmup_fast_track_v1';
export const WARMUP_MODE_STORAGE_KEY = 'preferredWarmupMode';
export const BODYWEIGHT_WARMUP_STORAGE_KEY = 'tts_warmup_bodyweight_fallback_v1';

export const MODALITY_DISPLAY_LABELS: Record<WarmupModality, string> = {
  STRENGTH: 'Strength',
  HYPERTROPHY: 'Hypertrophy',
  RUNNING: 'Running',
  RUCK: 'Ruck',
  CONDITIONING: 'Conditioning',
};

export function getStoredWarmupModePreference(): WarmupMode {
  if (typeof window === 'undefined') return 'dime';
  try {
    return localStorage.getItem(WARMUP_MODE_STORAGE_KEY) === 'universal'
      ? 'universal'
      : 'dime';
  } catch {
    return 'dime';
  }
}

export function saveWarmupModePreference(mode: WarmupMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(WARMUP_MODE_STORAGE_KEY, mode === 'universal' ? 'universal' : 'dime');
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredBodyweightWarmupPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(BODYWEIGHT_WARMUP_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveBodyweightWarmupPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BODYWEIGHT_WARMUP_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredFastTrackPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(FAST_TRACK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveFastTrackPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FAST_TRACK_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export interface ModalityInferenceInput {
  modality?: WarmupModality;
  title?: string;
  subtitle?: string;
  focus?: string;
  category?: string;
  description?: string;
  exercises?: Array<{
    name?: string;
    exerciseName?: string;
    type?: string;
    format?: string;
  }>;
}

/**
 * Automatically infers the best Phase 3 warm-up primer modality
 * for any workout day or program without requiring manual tagging.
 */
export function inferWorkoutModality(input: ModalityInferenceInput): WarmupModality {
  if (
    input.modality &&
    ['STRENGTH', 'HYPERTROPHY', 'RUNNING', 'RUCK', 'CONDITIONING'].includes(input.modality)
  ) {
    return input.modality;
  }

  const headerText = [input.focus, input.title, input.subtitle].filter(Boolean).join(' ').toLowerCase();
  const exerciseNames = (input.exercises || [])
    .map((e) => (e.exerciseName || e.name || '').toLowerCase())
    .filter(Boolean);
  const firstExercise = exerciseNames[0] || '';
  const allText = `${headerText} ${exerciseNames.join(' ')} ${(input.description || '').toLowerCase()}`;

  // 1. Ruck sessions
  if (
    /\b(ruck|rucking|ruck march|loaded march|weighted march|weighted incline walk)\b/i.test(headerText) ||
    /\b(ruck|rucking|ruck march)\b/i.test(firstExercise)
  ) {
    return 'RUCK';
  }

  // 2. Primary Running / Sprint / Tempo sessions
  const runExercisesCount = exerciseNames.filter((n) =>
    /\b(run|running|sprint|tempo|interval|jog|2mr|1\.5[- ]?mile|2[- ]?mile|3[- ]?mile|5k|10k|400m|800m|3,000m|4,000m|5,000m|2,400m|strides|hill sprint)\b/i.test(
      n
    )
  ).length;
  const isPrimarilyRunHeader =
    /\b(cardio base|tempo run|long run|steady run|aerobic base|interval run|hill\/cardio|pursuit\/agility|sprint speed|running stamina)\b/i.test(
      headerText
    );
  if (
    isPrimarilyRunHeader ||
    (exerciseNames.length > 0 && runExercisesCount >= Math.ceil(exerciseNames.length * 0.6))
  ) {
    return 'RUNNING';
  }

  // 3. Conditioning / Circuits / EMOM / AMRAP / Sled / Duty Circuit
  const hasCircuitFormat = (input.exercises || []).some(
    (e) => e.format === 'circuit' || e.format === 'emom' || e.format === 'amrap'
  );
  if (
    hasCircuitFormat ||
    input.category === 'Athletic Conditioning' ||
    /\b(conditioning|circuit|duty circuit|use-of-force|emom|amrap|metcon|hiit|sled|work capacity|agility|power & rsa)\b/i.test(
      headerText
    )
  ) {
    return 'CONDITIONING';
  }

  // 4. Hypertrophy / Bodybuilding / Cut & Recomp
  if (
    input.category === 'Hypertrophy' ||
    /\b(hypertrophy|bodybuilding|muscle|armor|pump|cut|recomp|density|push|pull|upper body|arms)\b/i.test(
      headerText
    ) ||
    /\b(tactical bodybuilding|hypertrophy|cutting & recomposition)\b/i.test(allText)
  ) {
    return 'HYPERTROPHY';
  }

  return 'STRENGTH';
}

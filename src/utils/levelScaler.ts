import {
  Exercise,
  Level,
  ProgramFamily,
  ProgramFamilyDay,
  ScaledExercise,
  UploadedProgram,
} from '../types/programFamilies';
import { MuscleGroup, WorkoutProgram } from '../types';

export const LEVEL_RPE_CUES: Record<Level, string> = {
  beginner: 'EASY–MOD effort: Focus on control and crisp form.',
  intermediate: 'MOD–HARD effort: Standard progression.',
  advanced: 'HARD effort: Push top sets safely.',
};

export function getLevelCue(level: Level): string {
  return LEVEL_RPE_CUES[level] || LEVEL_RPE_CUES.intermediate;
}

/**
 * Pure client-side experience level scaler (Zero API calls).
 * Never mutates the authored source exercise or programFamilies.json.
 * Always preserves exact targetType and targetValue (including timed carries, sled work, and holds).
 */
export function scaleExerciseForLevel(exercise: Exercise, level: Level): ScaledExercise {
  const baseSets = Math.max(1, Math.round(exercise.sets));
  const baseRest = Math.max(0, Math.round(exercise.restSeconds));
  const levelCue = getLevelCue(level);

  let scaledSets = baseSets;
  let scaledRestSeconds = baseRest;

  if (level === 'beginner') {
    scaledSets = baseSets <= 1 ? baseSets : Math.max(2, baseSets - 1);
    scaledRestSeconds = baseRest === 0 ? 0 : baseRest + 20;
  } else if (level === 'advanced') {
    scaledSets = exercise.isPrimary === true ? baseSets + 1 : baseSets;
    scaledRestSeconds = baseRest === 0 ? 0 : Math.max(45, baseRest - 15);
  }

  return {
    ...exercise,
    sets: scaledSets,
    targetType: exercise.targetType,
    targetValue: exercise.targetValue,
    restSeconds: scaledRestSeconds,
    originalSets: baseSets,
    originalRestSeconds: baseRest,
    levelCue,
    appliedLevel: level,
  };
}

export function scaleProgramDayExercises(
  exercises: Exercise[],
  level: Level
): ScaledExercise[] {
  return exercises.map((ex) => scaleExerciseForLevel(ex, level));
}

function mapPatternToMuscleGroup(pattern: string, name: string): MuscleGroup {
  const p = (pattern || '').toLowerCase();
  const n = (name || '').toLowerCase();
  if (p === 'hinge') return 'Hamstrings & Glutes';
  if (p === 'squat') return 'Quads';
  if (p === 'pull') return /curl|bicep/i.test(n) ? 'Arms' : 'Back';
  if (p === 'push') {
    if (/overhead|shoulder|lateral|arnold|press.*shoulder/i.test(n)) return 'Shoulders';
    if (/tricep|skull|pressdown|extension/i.test(n)) return 'Arms';
    return 'Chest';
  }
  if (p === 'core') return 'Core';
  if (p === 'carry' || p === 'conditioning') return 'Full Body';
  return 'Full Body';
}

function getDefaultTargetRpeForLevel(level: Level): number {
  if (level === 'beginner') return 6.5;
  if (level === 'advanced') return 8.5;
  return 7.5;
}

/**
 * Converts a rendered ProgramFamily day (with client-side level scaling applied)
 * into a WorkoutProgram compatible with ActiveWorkoutModal without mutating JSON.
 */
export function programFamilyDayToWorkoutProgram(
  family: ProgramFamily,
  version: UploadedProgram,
  weekNumber: number,
  day: ProgramFamilyDay,
  level: Level
): WorkoutProgram {
  const scaled = scaleProgramDayExercises(day.exercises, level);
  const targetRpe = getDefaultTargetRpeForLevel(level);

  return {
    id: `family-${family.id}-w${weekNumber}-d${day.dayNumber}`,
    title: `${family.name} · Week ${weekNumber}, Day ${day.dayNumber}: ${day.title}`,
    subtitle: `${version.versionLabel} · ${level.charAt(0).toUpperCase() + level.slice(1)} Level`,
    category: 'Hybrid',
    frequency: `${family.daysPerWeek} Days/Week`,
    estimatedDurationMinutes: Math.max(30, scaled.reduce((sum, ex) => sum + ex.sets * 3, 15)),
    description: `${family.tagline} (${getLevelCue(level)})`,
    recommendedWarmupId: 'warmup-dime-mandatory',
    exercises: scaled.map((ex) => ({
      id: `${family.id}-w${weekNumber}-d${day.dayNumber}-${ex.id}`,
      name: ex.name,
      muscleGroup: mapPatternToMuscleGroup(ex.movementPattern, ex.name),
      defaultSets: ex.sets,
      targetReps: ex.targetValue,
      targetRpe,
      restPeriodSeconds: ex.restSeconds,
      type: ex.targetType === 'time' ? 'cardio' : 'strength',
      format: 'straight',
      movementPattern: ex.movementPattern,
      targetType: ex.targetType,
      isPrimary: ex.isPrimary,
      notes: [ex.notes, ex.levelCue].filter(Boolean).join(' · '),
    })),
  };
}

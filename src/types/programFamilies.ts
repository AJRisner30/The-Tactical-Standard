export type Track = 'general' | 'law_enforcement' | 'military';

export type Level = 'beginner' | 'intermediate' | 'advanced';

export type MilitaryBranch =
  | 'army'
  | 'air_force'
  | 'navy'
  | 'marine_corps'
  | 'space_force'
  | 'coast_guard';

export type ExerciseTargetType = 'reps' | 'time';

export interface Exercise {
  id: string;
  name: string;
  movementPattern: string;
  isPrimary: boolean;
  sets: number;
  targetType: ExerciseTargetType;
  targetValue: string;
  restSeconds: number;
  notes?: string;
}

export interface ProgramFamilyDay {
  dayNumber: number;
  title: string;
  exercises: Exercise[];
}

export interface ProgramFamilyWeek {
  weekNumber: number;
  days: ProgramFamilyDay[];
}

export interface UploadedProgram {
  versionLabel: string;
  notes: string;
  weeks: ProgramFamilyWeek[];
}

export interface ProgramFamily {
  id: string;
  name: string;
  tagline: string;
  daysPerWeek: number;
  durationWeeks: number;
  versions: Partial<Record<Track, UploadedProgram>>;
}

export interface MasterUserProfile {
  track: Track;
  level: Level;
  militaryBranch: MilitaryBranch;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface ScaledExercise extends Exercise {
  originalSets: number;
  originalRestSeconds: number;
  levelCue: string;
  appliedLevel: Level;
}

export type ExerciseSwapReason =
  | 'Equipment unavailable'
  | 'Discomfort / injury'
  | 'Shorter on time';

export const TRACK_OPTIONS: Array<{
  value: Track;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'general',
    label: 'General Fitness',
    shortLabel: 'General',
    description: 'Strength, conditioning, and longevity for everyday athletes.',
  },
  {
    value: 'law_enforcement',
    label: 'Law Enforcement',
    shortLabel: 'Law Enforcement',
    description: 'Patrol readiness, physical ability prep, and shift durability.',
  },
  {
    value: 'military',
    label: 'Military',
    shortLabel: 'Military',
    description: 'Branch-specific fitness test standards, load carriage, and combat readiness.',
  },
];

export const LEVEL_OPTIONS: Array<{
  value: Level;
  label: string;
  summary: string;
  rpeCue: string;
}> = [
  {
    value: 'beginner',
    label: 'Beginner',
    summary: '-1 set (min 2), +20s rest',
    rpeCue: 'EASY–MOD effort: Focus on control and crisp form.',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    summary: 'As authored',
    rpeCue: 'MOD–HARD effort: Standard progression.',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    summary: '+1 primary set, -15s rest (min 45s)',
    rpeCue: 'HARD effort: Push top sets safely.',
  },
];

export const MILITARY_BRANCH_OPTIONS: Array<{
  value: MilitaryBranch;
  label: string;
  shortLabel: string;
  testName: string;
}> = [
  { value: 'army', label: 'U.S. Army', shortLabel: 'Army', testName: 'Army Fitness Test (AFT)' },
  { value: 'air_force', label: 'U.S. Air Force', shortLabel: 'Air Force', testName: 'Air Force PFA' },
  { value: 'navy', label: 'U.S. Navy', shortLabel: 'Navy', testName: 'Navy PRT' },
  { value: 'marine_corps', label: 'U.S. Marine Corps', shortLabel: 'Marine Corps', testName: 'Marine Corps PFT / CFT' },
  { value: 'space_force', label: 'U.S. Space Force', shortLabel: 'Space Force', testName: 'Space Force PFA' },
  { value: 'coast_guard', label: 'U.S. Coast Guard', shortLabel: 'Coast Guard', testName: 'Coast Guard PFT' },
];

export const DEFAULT_MASTER_PROFILE: MasterUserProfile = {
  track: 'general',
  level: 'intermediate',
  militaryBranch: 'army',
  onboardingCompleted: false,
  updatedAt: new Date(0).toISOString(),
};

/**
 * Infers a movement pattern string when an existing legacy exercise template
 * does not explicitly define movementPattern.
 */
export function inferMovementPattern(exerciseName: string, muscleGroup?: string): string {
  const n = (exerciseName || '').toLowerCase();
  if (/deadlift|rdl|hinge|swing|hip thrust|glute bridge|good morning|hamstring/i.test(n)) {
    return 'hinge';
  }
  if (/squat|lunge|split squat|step[- ]?up|leg press|thruster|quad/i.test(n)) {
    return 'squat';
  }
  if (/carry|farmer|suitcase|sled|drag|yoke|ruck|march/i.test(n)) {
    return 'carry';
  }
  if (/plank|crunch|dead bug|bird[- ]?dog|hollow|leg raise|twist|pallof|core|ab\b/i.test(n)) {
    return 'core';
  }
  if (/row|pull[- ]?up|chin[- ]?up|pulldown|lat|face pull|curl|rear delt|shrug/i.test(n)) {
    return 'pull';
  }
  if (/press|bench|push[- ]?up|dip|fly|raise|tricep|extension|chest/i.test(n)) {
    return 'push';
  }
  if (/run|sprint|bike|rowerg|ski|jog|shuttle|burpee|jump/i.test(n)) {
    return 'conditioning';
  }
  const mg = (muscleGroup || '').toLowerCase();
  if (mg.includes('hamstring') || mg.includes('glute')) return 'hinge';
  if (mg.includes('quad')) return 'squat';
  if (mg.includes('back')) return 'pull';
  if (mg.includes('chest') || mg.includes('shoulder')) return 'push';
  if (mg.includes('core')) return 'core';
  return 'full_body';
}

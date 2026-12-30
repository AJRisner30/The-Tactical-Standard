import {
  WorkoutProgram,
  ExerciseTemplate,
  MuscleGroup,
  ProgramKey,
  WorkoutFormat,
  SupersetMovementItem,
  BlockMovementItem,
  isExerciseTimed,
} from '../types';
import { getExerciseFormat } from './workoutFormats';
import {
  buildDynamicCalibratedPlan,
  extractBannedMovements,
  sanitizeExerciseList,
  getDistinctCircuitForDay,
  validateAndFixSplitLogic,
} from './tacticalExerciseEngine';
import {
  adaptMasterProgram,
  AdaptationSummaryStats,
} from './masterProgramAdapter';

export interface WorkoutGenerationRequest {
  baseProgramKey?: ProgramKey | string;
  customProgram?: WorkoutProgram;
  goals: string[];
  fitnessLevel: string;
  frequency: string;
  scheduleDuration: 'weekly' | 'monthly' | '8weeks' | '12weeks' | string;
  scheduleWeeks?: number; // 1 to 26 weeks
  equipment: string[];
  sessionDurationMinutes?: number;
  injuries?: string[];
  injuryNotes?: string;
  notes?: string;
  cardioPreference?: 'none' | 'running' | 'cardio_circuits' | 'hybrid';
  runningDistancePreference?: string; // e.g. "1.5 Miles (PT Benchmark)", "2.0 Miles (ACFT Benchmark)", "2-3 Miles Base", "Sprints / 400m-800m", "5K"
  cardioCircuitType?: string; // e.g. "Kettlebell & Bodyweight Conditioning", "Tactical HIIT / Sprint Intervals", "Assault Bike / Rower Flush", "Ruck Conditioning (20-45 lbs)"
  userEmail?: string;
  customApiKey?: string;
}

export interface GeneratedExercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  defaultSets: number;
  targetReps: string;
  restPeriodSeconds: number;
  targetRpe: number;
  notes: string;
  type?: 'strength' | 'cardio' | 'core' | 'circuit' | 'superset' | 'emom' | 'amrap';
  format?: WorkoutFormat;
  supersetExercises?: SupersetMovementItem[];
  emomMinutes?: number;
  emomIntervalSeconds?: number;
  emomMovements?: BlockMovementItem[];
  amrapDurationMinutes?: number;
  amrapMovements?: BlockMovementItem[];
  circuitStations?: string[];
  workSeconds?: number;
  restSeconds?: number;
  originalExerciseName?: string;
  adaptationReason?: string;
  scalingNote?: string;
}

export interface GeneratedDay {
  day: number;
  focus: string;
  isRestDay: boolean;
  warmup?: string;
  conditioning?: string;
  exercises: GeneratedExercise[];
}

export interface GeneratedWorkoutPlan {
  title: string;
  subtitle: string;
  category: 'Strength' | 'Hypertrophy' | 'Athletic Conditioning' | 'Power' | 'Hybrid';
  frequency: string;
  scheduleDuration: string;
  estimatedDurationMinutes: number;
  description: string;
  coachingPhilosophy: string;
  weeklyProgressionTips: string[];
  nutritionAdvice: string;
  schedule: GeneratedDay[];
  source?: string;
  baseProgramKey?: ProgramKey | string;
  programKind?: 'program' | 'single_workout';
  adaptationStats?: AdaptationSummaryStats;
}

/**
 * Retained for backwards compatibility; all API calls are strictly handled server-side.
 */
export function getEffectiveGeminiApiKey(_customKey?: string): string {
  return '';
}

/**
 * High-precision Master Program Adaptation Engine that directly adapts Coach Risner's
 * core programs based on Injuries, Ability Level, Equipment, and Cardio Preferences.
 */
export function generateCalibratedWorkoutPlan(params: WorkoutGenerationRequest): GeneratedWorkoutPlan {
  return adaptMasterProgram(params);
}

function _legacyUnusedWorkoutPlan(params: WorkoutGenerationRequest): GeneratedWorkoutPlan {
  const goalStr = params.goals?.join(', ') || 'Tactical Conditioning & Combat Readiness';
  const isHypertrophy = params.goals?.some(g => g.toLowerCase().includes('hypertrophy') || g.toLowerCase().includes('muscle'));
  const isStrength = params.goals?.some(g => g.toLowerCase().includes('strength') || g.toLowerCase().includes('power'));
  const isEndurance = params.goals?.some(g => g.toLowerCase().includes('endurance') || g.toLowerCase().includes('loss') || g.toLowerCase().includes('shred'));
  const isPat = params.goals?.some(g => g.toLowerCase().includes('pat') || g.toLowerCase().includes('pt test') || g.toLowerCase().includes('acft') || g.toLowerCase().includes('pft') || g.toLowerCase().includes('cft') || g.toLowerCase().includes('selection') || g.toLowerCase().includes('academy') || g.toLowerCase().includes('police'));
  const isHybrid = params.goals?.some(g => g.toLowerCase().includes('hybrid') || g.toLowerCase().includes('ruck'));

  const category = isPat 
    ? 'Athletic Conditioning' 
    : isStrength 
    ? 'Strength' 
    : isHypertrophy 
    ? 'Hypertrophy' 
    : isEndurance 
    ? 'Athletic Conditioning' 
    : isHybrid 
    ? 'Hybrid' 
    : 'Power';

  const daysPerWeek = parseInt(params.frequency, 10) || 4;
  const isMonthly = params.scheduleDuration === 'monthly';
  const targetDuration = params.sessionDurationMinutes || 60;
  const level = params.fitnessLevel || 'Intermediate';

  // Determine equipment constraints
  const eqList = params.equipment || [];
  const hasBarbell = eqList.some(e => e.toLowerCase().includes('barbell') || e.toLowerCase().includes('commercial') || e.toLowerCase().includes('home gym'));
  const hasDumbbells = eqList.some(e => e.toLowerCase().includes('dumbbell') || e.toLowerCase().includes('commercial') || e.toLowerCase().includes('home gym'));
  const isBodyweightOnly = eqList.every(e => e.toLowerCase().includes('bodyweight') || e.toLowerCase().includes('pull-up') || e.toLowerCase().includes('vest'));
  const isDumbbellOnly = !hasBarbell && hasDumbbells;
  const hasKettlebell = eqList.some(e => e.toLowerCase().includes('kettlebell') || e.toLowerCase().includes('sandbag'));
  const hasVest = eqList.some(e => e.toLowerCase().includes('vest') || e.toLowerCase().includes('ruck'));

  // Clinical Movement & Injury Adaptation Protocol
  const injuryRaw = [
    ...(params.injuries || []),
    params.injuryNotes || '',
    params.notes || '',
  ].join(' ');
  const injuryLower = injuryRaw.toLowerCase();

  const hasHipInjury = /hip|labrum|fai|impingement|groin|acetabul/i.test(injuryLower);
  const hasBackInjury = /back|lumbar|disc|herniat|sciatica|spine/i.test(injuryLower);
  const hasShoulderInjury = /shoulder|rotator|cuff|ac joint/i.test(injuryLower);
  const hasKneeInjury = /knee|patell|meniscus|acl|mcl|tendonitis/i.test(injuryLower);
  const hasAnyInjury = hasHipInjury || hasBackInjury || hasShoulderInjury || hasKneeInjury || injuryRaw.trim().length > 0;

  // Calibrate rep scheme and rest intervals based on primary goal & fitness level
  const baseRest = isStrength ? 120 : isHypertrophy ? 90 : isEndurance ? 45 : 60;
  const targetRpe = level === 'Beginner' ? 7 : level === 'Elite' ? 9 : 8;

  // Build Day Templates strictly using available equipment
  const day1: GeneratedDay = {
    day: 1,
    focus: hasShoulderInjury
      ? 'Day 1: Upper Body Armor & Scapular Plane Press/Pull (Shoulder-Sparing)'
      : isBodyweightOnly
      ? 'Day 1: Upper Body Calisthenic Power & Explosive Push/Pull'
      : isDumbbellOnly
      ? 'Day 1: Dumbbell Armor Upper Body & Chest/Back Density'
      : isPat
      ? 'Day 1: Military PT Upper Push Endurance & Trunk Power Benchmark'
      : isStrength
      ? 'Day 1: Maximum Strength Upper Body Heavy Horizontal Press/Pull'
      : 'Day 1: Combat Armor Upper Body & Horizontal Press/Pull',
    isRestDay: false,
    warmup: hasShoulderInjury
      ? 'Band pull-aparts 3x20, face pulls with external rotation, thoracic extensions, rotator cuff Y-T-Ws 2 mins.'
      : 'Band pull-aparts 2x20, shoulder dislocates, push-up to downward dog, cat-cow 2 mins.',
    conditioning: isPat
      ? '300-Meter Anaerobic Sprint Repeat: 3 rounds x 300m with 2:00 full recovery walk.'
      : 'Rowing machine or assault bike: 12 minutes steady aerobic Zone 2 flush.',
    exercises: isBodyweightOnly ? [
      {
        id: 'ex-bw-1',
        name: hasVest ? 'Weighted Vest Strict Push-Ups' : 'Strict Hand-Release Push-Ups',
        muscleGroup: 'Chest',
        defaultSets: 4,
        targetReps: isStrength ? '12 reps (controlled 3s eccentric)' : '15-25 reps',
        restPeriodSeconds: baseRest,
        targetRpe,
        notes: 'Lock out fully at top with core tightly braced. Chest touches deck each rep.',
      },
      {
        id: 'ex-bw-2',
        name: 'Strict Pull-Ups (Overhand Grip)',
        muscleGroup: 'Back',
        defaultSets: 4,
        targetReps: level === 'Beginner' ? '4-6 reps' : '8-12 reps',
        restPeriodSeconds: baseRest + 15,
        targetRpe,
        notes: 'Full dead-hang stretch at bottom. Chin clearly over bar without kipping.',
      },
      {
        id: 'ex-bw-3',
        name: hasShoulderInjury 
          ? 'Push-Ups on Neutral Handles (Shoulder-Safe)' 
          : 'Feet-Elevated Decline Push-Ups or Parallel Bar Dips',
        muscleGroup: 'Chest',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: baseRest,
        targetRpe,
        notes: hasShoulderInjury
          ? 'Neutral wrist/shoulder angle prevents impingement and eliminates front capsule strain.'
          : 'Targets upper clavicular chest and front delts. Controlled descent.',
      },
      {
        id: 'ex-bw-4',
        name: 'Inverted Bodyweight Rows (Under Bar or TRX)',
        muscleGroup: 'Back',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Squeeze shoulder blades together. Pause 1 second at full chest contact.',
      },
      {
        id: 'ex-bw-5',
        name: hasHipInjury
          ? 'RKC High-Tension Plank & Pallof Anti-Rotation Press'
          : 'Hanging Knee-to-Elbows or Hollow Body Rocks',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: hasHipInjury ? '45s hold / 12 reps' : '15-20 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: hasHipInjury
          ? 'Direct abdominal stability without repetitive hip flexor pulling on the acetabular labrum.'
          : 'Keep pelvis tucked. Prevent swinging.',
      },
    ] : isDumbbellOnly ? [
      {
        id: 'ex-db-1',
        name: hasShoulderInjury
          ? 'Neutral-Grip Dumbbell Floor Press (Shoulder Safe)'
          : 'Dumbbell Flat Bench Press (or Heavy Floor Press)',
        muscleGroup: 'Chest',
        defaultSets: 4,
        targetReps: isStrength ? '6-8 reps' : '10-12 reps',
        restPeriodSeconds: baseRest + 15,
        targetRpe,
        notes: hasShoulderInjury
          ? 'Floor stops excessive humeral extension. Neutral grip centers rotator cuff tendon.'
          : 'Control the descent for 3 seconds. Drive through elbows without clanking dumbbells.',
      },
      {
        id: 'ex-db-2',
        name: 'One-Arm Dumbbell Row (Supported on Bench)',
        muscleGroup: 'Back',
        defaultSets: 4,
        targetReps: '8-10 reps per arm',
        restPeriodSeconds: baseRest,
        targetRpe,
        notes: 'Pull towards the hip pocket. Full stretch of the lat at the bottom.',
      },
      {
        id: 'ex-db-3',
        name: 'Incline Dumbbell Chest Press',
        muscleGroup: 'Chest',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: baseRest,
        targetRpe,
        notes: 'Set bench to 30 degrees. Focus on upper chest contraction.',
      },
      {
        id: 'ex-db-4',
        name: hasShoulderInjury
          ? 'Half-Kneeling Landmine Overhead Press (Scapular Plane)'
          : 'Standing Dumbbell Arnold Press',
        muscleGroup: 'Shoulders',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: hasShoulderInjury
          ? 'Pressing in the 30° scapular plane completely avoids subacromial impingement.'
          : 'Rotate palms smoothly as you press overhead. Keep core locked.',
      },
      {
        id: 'ex-db-5',
        name: 'Dumbbell Neutral-Grip Hammer Curls',
        muscleGroup: 'Arms',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe: 7,
        notes: 'Builds brachioradialis and forearm thickness for tactical grip endurance.',
      },
    ] : [
      {
        id: 'ex-bb-1',
        name: hasShoulderInjury
          ? 'Neutral-Grip Dumbbell Floor Press (Shoulder Safe)'
          : isStrength
          ? 'Barbell Bench Press (Heavy Triples)'
          : 'Barbell Bench Press',
        muscleGroup: 'Chest',
        defaultSets: 4,
        targetReps: isStrength && !hasShoulderInjury ? '4-5 reps' : '8-10 reps',
        restPeriodSeconds: isStrength ? 150 : 90,
        targetRpe,
        notes: hasShoulderInjury
          ? 'Floor restricts hyperextension of the glenohumeral joint, completely protecting rotator cuff.'
          : 'Maintain 5 points of contact. Lower with controlled eccentric.',
      },
      {
        id: 'ex-bb-2',
        name: 'Chest-Supported Row or Barbell Pendlay Row',
        muscleGroup: 'Back',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 90,
        targetRpe,
        notes: 'Explosive pull off deck with flat back. Squeeze mid-back.',
      },
      {
        id: 'ex-bb-3',
        name: hasShoulderInjury
          ? 'Half-Kneeling Landmine Press or DB Neutral Press'
          : 'Overhead Barbell Military Press',
        muscleGroup: 'Shoulders',
        defaultSets: 3,
        targetReps: '8-10 reps',
        restPeriodSeconds: 90,
        targetRpe,
        notes: hasShoulderInjury
          ? 'Angled pressing vector eliminates subacromial pinch while building heavy anterior delt power.'
          : 'Clear the chin, push head through at top lockout. Squeeze glutes.',
      },
      {
        id: 'ex-bb-4',
        name: 'Weighted or Bodyweight Strict Pull-Ups',
        muscleGroup: 'Back',
        defaultSets: 3,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Full extension at bottom. Squeeze lats hard.',
      },
      {
        id: 'ex-bb-5',
        name: hasHipInjury
          ? 'RKC High-Tension Plank & Pallof Anti-Rotation Press'
          : 'Hanging Leg Raises / Dragon Flags',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: hasHipInjury ? '45s hold / 12 reps' : '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: hasHipInjury
          ? 'Core stabilization without hip flexor tugging on the torn hip labrum.'
          : 'Toes to bar or knee to chest. Eliminate pendulum swing.',
      },
    ],
  };

  const day2: GeneratedDay = {
    day: 2,
    focus: hasHipInjury
      ? 'Day 2: Lower Body Power & Hip-Sparing Kinetic Chain (Labrum Protected)'
      : hasBackInjury
      ? 'Day 2: Lower Body Kinetic Power (Lumbar-Protected & Axial Deload)'
      : isBodyweightOnly
      ? 'Day 2: Unilateral Leg Power, Sprint Mechanics & Posterior Chain'
      : isDumbbellOnly
      ? 'Day 2: Dumbbell Lower Body Quad Drive & Posterior Kinetic Chain'
      : isPat
      ? 'Day 2: Military PT Sprint Speed & 1.5–2 Mile Aerobic Velocity'
      : isStrength
      ? 'Day 2: Maximum Lower Body Squat Force & Heavy Posterior Chain'
      : 'Day 2: Lower Body Kinetic Power & Squat Chassis Durability',
    isRestDay: false,
    warmup: hasHipInjury
      ? 'Hip distraction band stretch, gentle 90/90 mobility (pain-free ROM only), glute bridge activations, terminal knee extensions (TKE) x 20.'
      : 'Worlds greatest stretch 5/side, 90/90 hip mobility, glute bridges x 20, bodyweight squats x 15.',
    conditioning: hasHipInjury
      ? 'Low-Impact Recumbent Cycle or Backward Sled Drag: 15 mins Zone 2. Zero femoral impingement or labrum irritation.'
      : isPat
      ? '1.5-Mile Timed Run Practice: 600m splits at target passing pace.'
      : '15-Minute Tactical Ruck or Steady Treadmill Incline Walk (12% incline, 3.2 mph).',
    exercises: hasHipInjury ? (
      isBodyweightOnly ? [
        {
          id: 'ex-bw-6',
          name: 'Bodyweight Box Squats to Bench (Strict 90° Angle)',
          muscleGroup: 'Quads',
          defaultSets: 4,
          targetReps: '12-15 reps',
          restPeriodSeconds: 75,
          targetRpe: 7,
          notes: 'CLINICAL LABRUM PROTOCOL: Touch bench lightly and drive up. Strict vertical shin angle protects hip labrum. Never drop below parallel.',
        },
        {
          id: 'ex-bw-7',
          name: 'Nordic Hamstring Curls (or Slider Leg Curls)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '6-8 reps (slow eccentric)',
          restPeriodSeconds: 90,
          targetRpe: 8,
          notes: 'Slow eccentric hamstring control without deep hip angle flexion.',
        },
        {
          id: 'ex-bw-8',
          name: 'Banded Spanish Squat Isometric Holds',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '45-second hold',
          restPeriodSeconds: 60,
          targetRpe: 7,
          notes: 'Zero impact force. Heavy quad burn with pure vertical tibia and zero hip impingement.',
        },
        {
          id: 'ex-bw-9',
          name: 'Low-Box Step-Ups (6-inch box) & Glute Bridges',
          muscleGroup: 'Full Body',
          defaultSets: 3,
          targetReps: '12 reps each leg',
          restPeriodSeconds: 60,
          targetRpe: 7,
          notes: 'Low elevation eliminates deep hip flexion shear. Focus on driving straight through lead heel.',
        },
        {
          id: 'ex-bw-10',
          name: 'Side Planks with Leg Lift Hold & Glute Bridges',
          muscleGroup: 'Core',
          defaultSets: 3,
          targetReps: '30s hold per side',
          restPeriodSeconds: 45,
          targetRpe: 7,
          notes: 'Pelvic stability strengthening lateral hip stabilizers to support the acetabulum.',
        },
      ] : isDumbbellOnly ? [
        {
          id: 'ex-db-6',
          name: 'Dumbbell Box Squats to Bench (Strict Shins - Hip Labrum Safe)',
          muscleGroup: 'Quads',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'CLINICAL LABRUM PROTOCOL: Descend to bench height without letting hips drop below parallel. Keeps femur head safely centered in socket without anterior pinch.',
        },
        {
          id: 'ex-db-7',
          name: 'Dumbbell Romanian Deadlift (Controlled Pain-Free ROM)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'Hips back to mid-shin. Protects anterior hip capsule while loading hamstrings and glutes.',
        },
        {
          id: 'ex-db-8',
          name: 'Low-Step Box Step-Ups (6-inch box) & Glute Bridges',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '10 reps each leg',
          restPeriodSeconds: 60,
          targetRpe: 7,
          notes: 'Low elevation eliminates deep hip flexion shear. Focus on driving straight through lead heel.',
        },
        {
          id: 'ex-db-9',
          name: 'Heavy Dumbbell Farmer Carries (Tall Neutral Torso)',
          muscleGroup: 'Full Body',
          defaultSets: 3,
          targetReps: '60 yards carry',
          restPeriodSeconds: 60,
          targetRpe: 8,
          notes: 'Upright posture. Core and glute stabilization with zero acute hip flexion.',
        },
        {
          id: 'ex-db-10',
          name: 'Dumbbell Standing Calf Raises & McGill Side Planks',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 3,
          targetReps: '15 reps / 30s side',
          restPeriodSeconds: 45,
          targetRpe: 7,
          notes: 'Hold at top for 2 seconds. Lateral hip and ankle support.',
        },
      ] : [
        {
          id: 'ex-bb-6',
          name: 'Box Squat to Parallel (Hip Labrum & Joint Protection)',
          muscleGroup: 'Quads',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'CLINICAL LABRUM PROTOCOL: Box height set to 90° or slightly above. Keep shins vertical and sit back into hips. Eliminates femoral head impingement against acetabular labrum. Never dive below parallel.',
        },
        {
          id: 'ex-bb-7',
          name: 'High-Handle Trap Bar RDL (Restricted Hip Hinge Depth)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'Hinge back with soft knees only to mid-shin level. Stop before any pinch or tension at anterior hip socket.',
        },
        {
          id: 'ex-bb-8',
          name: 'Banded Spanish Squats or Terminal Knee Extensions (TKE)',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '12-15 reps',
          restPeriodSeconds: 60,
          targetRpe: 7,
          notes: 'Heavy band behind knees forces vertical tibia. Delivers intense quad hypertrophy with zero hip joint irritation.',
        },
        {
          id: 'ex-bb-9',
          name: 'Barbell or Dumbbell Hip Thrusts (Neutral Pelvis)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 3,
          targetReps: '10-12 reps',
          restPeriodSeconds: 75,
          targetRpe: 8,
          notes: 'Drive through heels. Squeeze glutes at top lockout with neutral pelvis. Does not enter deep hip flexion, keeping labrum safe.',
        },
        {
          id: 'ex-bb-10',
          name: 'Standing Calf Raises & Side Planks (McGill Protocol)',
          muscleGroup: 'Core',
          defaultSets: 3,
          targetReps: '15 reps / 30s per side',
          restPeriodSeconds: 45,
          targetRpe: 7,
          notes: 'Strengthens glute medius and quadratus lumborum to stabilize pelvic tracking.',
        },
      ]
    ) : hasBackInjury ? (
      [
        {
          id: 'ex-bb-6',
          name: 'Belt Squat or Dumbbell Goblet Box Squat (Spine Deloaded)',
          muscleGroup: 'Quads',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'Completely removes spinal axial load while delivering maximum quad tension.',
        },
        {
          id: 'ex-bb-7',
          name: 'High-Handle Trap Bar RDL (Flat Spine)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 90,
          targetRpe: 7,
          notes: 'Pack lats and lock pelvis. Hinge strictly from hips with zero lumbar flexion.',
        },
        {
          id: 'ex-bb-8',
          name: 'Backward Sled Drags or Supported Step-Ups',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '50 yards or 10 reps/side',
          restPeriodSeconds: 60,
          targetRpe: 7,
          notes: 'Zero compressive spinal shear. Builds knee resilience and quad density.',
        },
        {
          id: 'ex-bb-9',
          name: 'Heavy Farmers Carries (Upright Posture)',
          muscleGroup: 'Full Body',
          defaultSets: 3,
          targetReps: '60 yards',
          restPeriodSeconds: 60,
          targetRpe: 8,
          notes: 'Anti-lateral flexion core stability. Stand tall.',
        },
        {
          id: 'ex-bb-10',
          name: 'McGill Big 3: Bird-Dogs & Side Planks',
          muscleGroup: 'Core',
          defaultSets: 3,
          targetReps: '8 holds per side',
          restPeriodSeconds: 45,
          targetRpe: 7,
          notes: 'Gold standard spinal stability protocol for disc and lumbar preservation.',
        },
      ]
    ) : isBodyweightOnly ? [
      {
        id: 'ex-bw-6',
        name: 'Bulgarian Split Squats (Elevated Rear Foot)',
        muscleGroup: 'Quads',
        defaultSets: 4,
        targetReps: '12 reps per leg',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Keep front shin vertical. Drive straight through the lead heel.',
      },
      {
        id: 'ex-bw-7',
        name: 'Nordic Hamstring Curls (or Slider Leg Curls)',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: '6-8 reps (slow eccentric)',
        restPeriodSeconds: 90,
        targetRpe,
        notes: 'Lower body as slowly as possible using hamstring tension. Push up lightly with hands.',
      },
      {
        id: 'ex-bw-8',
        name: 'Explosive Jump Squats (Soft Landing)',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '10 reps',
        restPeriodSeconds: 60,
        targetRpe: 7,
        notes: 'Maximum vertical power on drive. Absorb force into quarter squat.',
      },
      {
        id: 'ex-bw-9',
        name: 'Walking Lunge Matrix (Forward + Lateral)',
        muscleGroup: 'Full Body',
        defaultSets: 3,
        targetReps: '20 total steps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Continuous flow. Builds tactical knee stability under fatigue.',
      },
      {
        id: 'ex-bw-10',
        name: 'RKC Plank & Side Planks',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '45 seconds hold',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Maximal abdominal squeeze and glute tension.',
      },
    ] : isDumbbellOnly ? [
      {
        id: 'ex-db-6',
        name: 'Dumbbell Goblet Squat (Heavy Load)',
        muscleGroup: 'Quads',
        defaultSets: 4,
        targetReps: isStrength ? '6-8 reps' : '10-12 reps',
        restPeriodSeconds: baseRest + 15,
        targetRpe,
        notes: 'Hold DB vertical against sternum. Elbows track inside knees at bottom.',
      },
      {
        id: 'ex-db-7',
        name: 'Dumbbell Romanian Deadlift (RDL)',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: baseRest,
        targetRpe,
        notes: 'Hips back until deep hamstring stretch. Keep back flat like a tabletop.',
      },
      {
        id: 'ex-db-8',
        name: 'Dumbbell Bulgarian Split Squats',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '10 reps each leg',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Brace core, hold DBs at sides. Build unilateral hip power.',
      },
      {
        id: 'ex-db-9',
        name: 'Heavy Dumbbell Farmer Carries',
        muscleGroup: 'Full Body',
        defaultSets: 3,
        targetReps: '60 yards carry',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Shoulders down and back, chest proud. Quick, smooth footsteps.',
      },
      {
        id: 'ex-db-10',
        name: 'Dumbbell Standing Calf Raises',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 3,
        targetReps: '15-20 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Hold at top for 2 seconds. Full ankle dorsiflexion stretch at bottom.',
      },
    ] : [
      {
        id: 'ex-bb-6',
        name: isStrength ? 'Barbell Back Squat (Heavy Sets)' : 'Barbell Back Squat',
        muscleGroup: 'Quads',
        defaultSets: 4,
        targetReps: isStrength ? '4-5 reps' : '6-8 reps',
        restPeriodSeconds: isStrength ? 150 : 90,
        targetRpe,
        notes: 'Brace abdominal wall into belt line. Hit parallel or below with upright torso.',
      },
      {
        id: 'ex-bb-7',
        name: 'Barbell Romanian Deadlift (RDL)',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 90,
        targetRpe,
        notes: 'Push hips back towards the wall. Keep bar glued to quads and shins.',
      },
      {
        id: 'ex-bb-8',
        name: 'Walking Dumbbell Lunges or Front Rack Lunges',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '10 reps per leg',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Keep chest tall. Knee taps floor softly without impact.',
      },
      {
        id: 'ex-bb-9',
        name: 'Trap Bar or Heavy Dumbbell Farmer Walks',
        muscleGroup: 'Full Body',
        defaultSets: 3,
        targetReps: '75 yards',
        restPeriodSeconds: 75,
        targetRpe: 8,
        notes: 'Combat load simulation. High grip tension, upright posture.',
      },
      {
        id: 'ex-bb-10',
        name: 'Standing Calf Raises & Ab Rollouts',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Roll out under control without hyperextending lower lumbar.',
      },
    ],
  };

  const day3: GeneratedDay = {
    day: 3,
    focus: daysPerWeek === 3
      ? 'Day 3: Mid-Week Active Regeneration & Tissue Mobility Flush'
      : isPat
      ? 'Day 3: Combat PT Test Obstacle Clearance, Casualty Drag & Anaerobic Shuttle'
      : isEndurance
      ? 'Day 3: High-Density Tactical Aerobic Flush & Movement Foundation'
      : 'Day 3: Active Recovery & Joint Decompression Flush',
    isRestDay: daysPerWeek === 3 || daysPerWeek === 4,
    warmup: '10 minutes light cycle or jog, foam roll lats, quads, and hip flexors.',
    conditioning: 'Zone 2 aerobic base flush: 30 minutes light jogging or walking with 25 lb ruck.',
    exercises: daysPerWeek <= 4 ? [] : [
      {
        id: 'ex-d3-1',
        name: hasKettlebell ? 'Kettlebell Swings (Hip Snap)' : 'High-Intensity Kettlebell / DB Thrusters',
        muscleGroup: 'Full Body',
        defaultSets: 4,
        targetReps: '15 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Explosive hip hinge. Do not squat the swing; snap glutes at top.',
      },
      {
        id: 'ex-d3-2',
        name: isPat ? 'Simulated 180 lb Casualty Drag (Heavy Sled or Carries)' : 'Burpee Broad Jumps',
        muscleGroup: 'Full Body',
        defaultSets: 4,
        targetReps: isPat ? '50 feet drag' : '8 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Keep hips low, drive through the balls of feet backwards.',
      },
      {
        id: 'ex-d3-3',
        name: 'Pull-Up Hold at Top & Hanging Leg Tucks',
        muscleGroup: 'Back',
        defaultSets: 3,
        targetReps: '20-30s hold + 10 tucks',
        restPeriodSeconds: 60,
        targetRpe: 7,
        notes: 'Grip stamina endurance for tactical fence climb.',
      },
      {
        id: 'ex-d3-4',
        name: 'Side Plank Hip Dips & Bird-Dogs',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '12 per side',
        restPeriodSeconds: 45,
        targetRpe: 6,
        notes: 'Strengthens quadratus lumborum and deep spinal stabilizers.',
      },
    ],
  };

  const day4: GeneratedDay = {
    day: 4,
    focus: daysPerWeek === 3
      ? 'Day 4: Full Body Structural Balance & Tactical Durability'
      : isBodyweightOnly
      ? 'Day 4: Upper Body Calisthenics Volume & Muscle Armor'
      : isDumbbellOnly
      ? 'Day 4: Dumbbell Upper Hypertrophy, Delt Caps & Arm Volume'
      : 'Day 4: Upper Body Hypertrophy, Scapular Stability & Grip Volume',
    isRestDay: false,
    warmup: 'Arm circles, face pulls with resistance band, thoracic extensions 2x15.',
    conditioning: '10-minute incline treadmill jog or assault bike tabata (20s sprint / 10s rest x 8 rounds).',
    exercises: isBodyweightOnly ? [
      {
        id: 'ex-bw-11',
        name: 'Wide-Grip Pull-Ups (Overhand)',
        muscleGroup: 'Back',
        defaultSets: 4,
        targetReps: '6-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Focus on lat flare and wide back width. Control down.',
      },
      {
        id: 'ex-bw-12',
        name: 'Diamond Push-Ups (Tricep Focus)',
        muscleGroup: 'Arms',
        defaultSets: 3,
        targetReps: '15-20 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Thumbs and index fingers touching. Squeeze triceps at top lockout.',
      },
      {
        id: 'ex-bw-13',
        name: 'Pike Push-Ups (Shoulder Focus)',
        muscleGroup: 'Shoulders',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Hips high in the air. Lower top of forehead towards floor between hands.',
      },
      {
        id: 'ex-bw-14',
        name: 'Chin-Ups (Underhand Grip for Biceps)',
        muscleGroup: 'Arms',
        defaultSets: 3,
        targetReps: '8-10 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Strict biceps pull. Squeeze at peak contraction.',
      },
      {
        id: 'ex-bw-15',
        name: 'Hanging Windshield Wipers or Oblique Crunches',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '12 per side',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Rotational power to resist combatives and grappling forces.',
      },
    ] : isDumbbellOnly ? [
      {
        id: 'ex-db-11',
        name: 'Dumbbell Incline Bench Press',
        muscleGroup: 'Chest',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Focus on clavicular upper chest stretch and deliberate contraction.',
      },
      {
        id: 'ex-db-12',
        name: 'Dumbbell Neutral-Grip Flat Press',
        muscleGroup: 'Chest',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Joint-friendly shoulder alignment. Great tricep and pec stimulus.',
      },
      {
        id: 'ex-db-13',
        name: 'Dumbbell Standing Lateral Raises',
        muscleGroup: 'Shoulders',
        defaultSets: 4,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Lead with elbows. Build wide side delts for upper-body armor support.',
      },
      {
        id: 'ex-db-14',
        name: 'Chest-Supported Incline Rear Delt Flyes',
        muscleGroup: 'Back',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Scapular health counteracting plate carrier and ruck forward posture.',
      },
      {
        id: 'ex-db-15',
        name: 'Overhead Dumbbell Tricep Extension',
        muscleGroup: 'Arms',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Deep stretch on long head of triceps. Keep elbows tucked.',
      },
    ] : [
      {
        id: 'ex-bb-11',
        name: 'Incline Barbell or Dumbbell Press',
        muscleGroup: 'Chest',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Upper chest mass. Control descent smoothly.',
      },
      {
        id: 'ex-bb-12',
        name: 'Seated Cable Row or Barbell Yates Row',
        muscleGroup: 'Back',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Pull low towards navel. Retract scaps firmly.',
      },
      {
        id: 'ex-bb-13',
        name: 'Dumbbell Side Lateral Raises',
        muscleGroup: 'Shoulders',
        defaultSets: 4,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Slow 2-second negative. Builds wide V-taper frame.',
      },
      {
        id: 'ex-bb-14',
        name: 'Face Pulls with Rope Attachment',
        muscleGroup: 'Shoulders',
        defaultSets: 3,
        targetReps: '15-20 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'External rotation at top. Essential for heavy armor wearers.',
      },
      {
        id: 'ex-bb-15',
        name: 'Barbell or Cable Bicep Curls',
        muscleGroup: 'Arms',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'No swinging. Strict elbow flexion.',
      },
    ],
  };

  const day5: GeneratedDay = {
    day: 5,
    focus: hasHipInjury
      ? 'Day 5: Hip-Sparing Posterior Chain, High-Handle Trap Bar & Sled Drive'
      : hasBackInjury
      ? 'Day 5: Posterior Chain Resilience & Axial Deloaded Trap Bar'
      : daysPerWeek === 3
      ? 'Day 5: Tactical Regeneration & Aerobic Maintenance'
      : isBodyweightOnly
      ? 'Day 5: Single-Leg Strength, Hip Hinge & Core Stability'
      : isDumbbellOnly
      ? 'Day 5: Dumbbell Posterior Chain, Hamstrings & Heavy Carries'
      : 'Day 5: Deadlift Power, Hamstrings & Heavy Tactical Carries',
    isRestDay: daysPerWeek === 3,
    warmup: hasHipInjury
      ? 'Band glute bridges 2x20, cat-cow, gentle bird-dogs, knee hugs (pain-free ROM).'
      : 'Cat-cow, bird-dog, glute bridges, high knee pulls 2 mins.',
    conditioning: hasHipInjury
      ? 'Assault bike smooth cadence or backward sled pull: 20 mins Zone 2. Zero hip joint shear.'
      : '1.5-mile cadence run or 3-mile weighted vest ruck (conversational pace).',
    exercises: daysPerWeek === 3 ? [] : hasHipInjury ? (
      isBodyweightOnly ? [
        {
          id: 'ex-bw-16',
          name: 'Single-Leg Bodyweight Romanian Deadlifts (Controlled ROM)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '10 reps per leg',
          restPeriodSeconds: 60,
          targetRpe,
          notes: 'CLINICAL LABRUM PROTOCOL: Hinge back with soft knee only to mid-shin level. Eliminates anterior hip socket pinch.',
        },
        {
          id: 'ex-bw-17',
          name: 'Tempo Air Squats to Box/Bench (3s down, pause at 90°)',
          muscleGroup: 'Quads',
          defaultSets: 4,
          targetReps: '12-15 reps',
          restPeriodSeconds: 60,
          targetRpe,
          notes: 'Box stops descent strictly at 90°, preventing hip labrum impingement.',
        },
        {
          id: 'ex-bw-18',
          name: 'Glute Bridge Isometric Holds (Banded)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 3,
          targetReps: '12 reps with 3s hold',
          restPeriodSeconds: 60,
          targetRpe,
          notes: 'Drives pure glute extension without acute hip angle flexion.',
        },
        {
          id: 'ex-bw-19',
          name: 'Plank Shoulder Taps & Bird-Dogs',
          muscleGroup: 'Core',
          defaultSets: 3,
          targetReps: '20 total taps',
          restPeriodSeconds: 45,
          targetRpe: 7,
          notes: 'Anti-rotation core discipline without repetitive hip flexion.',
        },
      ] : isDumbbellOnly ? [
        {
          id: 'ex-db-16',
          name: 'Dumbbell Romanian Deadlift (Controlled Mid-Shin Depth)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '8-10 reps',
          restPeriodSeconds: 75,
          targetRpe,
          notes: 'CLINICAL LABRUM PROTOCOL: Hips stay high, knees soft. Reverse direction as soon as hamstrings stretch, before hip impinges.',
        },
        {
          id: 'ex-db-17',
          name: 'Low-Box Step-Ups (6-inch box) or Spanish Squats',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '10 per leg',
          restPeriodSeconds: 60,
          targetRpe,
          notes: 'Low elevation avoids deep hip flexion. Pure vastus medialis quad burn.',
        },
        {
          id: 'ex-db-18',
          name: 'Dumbbell Lying or Seated Hamstring Leg Curls',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 3,
          targetReps: '12-15 reps',
          restPeriodSeconds: 60,
          targetRpe,
          notes: 'Direct knee flexion hamstring hypertrophy with zero hip joint irritation.',
        },
        {
          id: 'ex-db-19',
          name: 'Single-Arm Dumbbell Suitcase Carries',
          muscleGroup: 'Core',
          defaultSets: 3,
          targetReps: '50 yards per side',
          restPeriodSeconds: 60,
          targetRpe: 8,
          notes: 'Resist lateral flexion. Stand completely erect while carrying.',
        },
      ] : [
        {
          id: 'ex-bb-16',
          name: 'High-Handle Trap Bar Deadlift (Hip-Sparing Stance)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 4,
          targetReps: '6-8 reps',
          restPeriodSeconds: 120,
          targetRpe: 7,
          notes: 'CLINICAL LABRUM PROTOCOL: High handles elevate starting height by 5 inches, keeping torso upright and reducing hip flexion angle to prevent labral pinch.',
        },
        {
          id: 'ex-bb-17',
          name: 'Barbell Hip Thrusts (Neutral Pelvis Lockout)',
          muscleGroup: 'Hamstrings & Glutes',
          defaultSets: 3,
          targetReps: '10-12 reps',
          restPeriodSeconds: 75,
          targetRpe: 8,
          notes: 'Full glute lockout at top. Zero anterior hip impingement throughout the entire range of motion.',
        },
        {
          id: 'ex-bb-18',
          name: 'Belt Squats or Low-Box Squats (Upright Torso, Zero Hip Pinch)',
          muscleGroup: 'Quads',
          defaultSets: 3,
          targetReps: '10-12 reps',
          restPeriodSeconds: 75,
          targetRpe: 7,
          notes: 'Loads quads without compressive spinal shear or acute deep hip flexion.',
        },
        {
          id: 'ex-bb-19',
          name: 'Heavy Farmers Walk or Trap Bar Carry',
          muscleGroup: 'Full Body',
          defaultSets: 3,
          targetReps: '60 yards',
          restPeriodSeconds: 60,
          targetRpe: 8,
          notes: 'Max grip fatigue and core brace. Short, smooth, upright steps.',
        },
      ]
    ) : isBodyweightOnly ? [
      {
        id: 'ex-bw-16',
        name: 'Single-Leg Bodyweight Romanian Deadlifts',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: '10 reps per leg',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Hinge back with straight back leg. Stabilizes ankle and hip.',
      },
      {
        id: 'ex-bw-17',
        name: 'Tempo Air Squats (3s down, 1s pause, explode up)',
        muscleGroup: 'Quads',
        defaultSets: 4,
        targetReps: '15-20 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Constant tension without locking out knees.',
      },
      {
        id: 'ex-bw-18',
        name: 'Walking Reverse Lunges',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '12 reps each side',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Front knee stays over midfoot.',
      },
      {
        id: 'ex-bw-19',
        name: 'Plank Shoulder Taps',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '20 total taps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Do not let hips sway or rotate. Anti-rotation core discipline.',
      },
    ] : isDumbbellOnly ? [
      {
        id: 'ex-db-16',
        name: 'Heavy Dumbbell Stiff-Legged Deadlift',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Hips stay high. Max stretch on hamstrings. Explode up.',
      },
      {
        id: 'ex-db-17',
        name: 'Dumbbell Step-Ups onto Bench or Box',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '10 per leg',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Step up through lead heel. Minimize push from bottom foot.',
      },
      {
        id: 'ex-db-18',
        name: 'Dumbbell Lying or Seated Hamstring Leg Curls',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe,
        notes: 'Squeeze dumbbell securely between feet if on floor/bench.',
      },
      {
        id: 'ex-db-19',
        name: 'Single-Arm Dumbbell Suitcase Carries',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '50 yards per side',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Resist lateral flexion. Stand completely erect while carrying.',
      },
    ] : [
      {
        id: 'ex-bb-16',
        name: isStrength ? 'Trap Bar or Conventional Deadlift (Heavy 5s)' : 'Conventional or Trap Bar Deadlift',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 4,
        targetReps: isStrength ? '4-5 reps' : '6-8 reps',
        restPeriodSeconds: 120,
        targetRpe,
        notes: 'Pack lats, take slack out of bar. Drive the floor away.',
      },
      {
        id: 'ex-bb-17',
        name: 'Barbell Hip Thrusts or Glute Ham Raises',
        muscleGroup: 'Hamstrings & Glutes',
        defaultSets: 3,
        targetReps: '8-10 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Full lock at top. Crucial for acceleration and sprint power.',
      },
      {
        id: 'ex-bb-18',
        name: 'Leg Press or Front Squats',
        muscleGroup: 'Quads',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 75,
        targetRpe,
        notes: 'Deep knee flexion building anterior quad armor.',
      },
      {
        id: 'ex-bb-19',
        name: 'Heavy Farmers Walk or Trap Bar Carry',
        muscleGroup: 'Full Body',
        defaultSets: 3,
        targetReps: '60 yards',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Max grip fatigue. Short quick steps.',
      },
    ],
  };

  const day6: GeneratedDay = {
    day: 6,
    focus: daysPerWeek >= 6
      ? 'Day 6: High-Velocity Sprint Intervals & Hybrid Tactical Capacity'
      : daysPerWeek === 5
      ? 'Day 6: Aerobic Base Flush & Tactical Ruck March'
      : 'Day 6: Active Recovery, Mobility & Neurological Reset',
    isRestDay: daysPerWeek < 5,
    warmup: 'Hip flow routine, ankle mobility, dynamic hamstring kicks.',
    conditioning: 'Zone 2 Ruck March: 45 minutes with 35 lb pack at conversational breathing.',
    exercises: daysPerWeek >= 6 ? [
      {
        id: 'ex-d6-1',
        name: 'Track or Hill Sprints (100% Sprint Effort)',
        muscleGroup: 'Full Body',
        defaultSets: 6,
        targetReps: '60 meters sprint',
        restPeriodSeconds: 90,
        targetRpe: 9,
        notes: 'Full sprint mechanics. Drive knees, pump arms. Walk back for rest.',
      },
      {
        id: 'ex-d6-2',
        name: 'Kettlebell or Dumbbell Clean & Press',
        muscleGroup: 'Full Body',
        defaultSets: 4,
        targetReps: '8 reps per side',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Explosive triple extension from floor to overhead.',
      },
      {
        id: 'ex-d6-3',
        name: 'Hanging Knee Raises & Plank Walks',
        muscleGroup: 'Core',
        defaultSets: 3,
        targetReps: '15 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'Maintain bracing under heart rate fatigue.',
      },
    ] : [],
  };

  const day7: GeneratedDay = {
    day: 7,
    focus: 'Day 7: Full Regeneration, Joint Decompression & Ready State',
    isRestDay: true,
    warmup: '15 minutes foam rolling, tissue hydration, and box breathing (4s in, 4s hold, 4s out, 4s hold).',
    conditioning: 'Optional 20-30 minute casual recovery walk in natural daylight.',
    exercises: [],
  };

  const sampleDays = [day1, day2, day3, day4, day5, day6, day7];

  // Append user-selected cardio preference (Running, Cardio Circuits, or Hybrid) across training days
  if (params.cardioPreference === 'running') {
    const distText = params.runningDistancePreference || '1.5-2.0 Miles';
    sampleDays.forEach((d) => {
      if (!d.isRestDay) {
        d.exercises.push({
          id: `ex-run-duty-${d.day}`,
          name: `Tactical Aerobic Run (${distText})`,
          muscleGroup: 'Full Body',
          defaultSets: 1,
          targetReps: distText,
          restPeriodSeconds: 0,
          targetRpe: 7,
          notes: 'Zone 2 steady-state run for cardiac stroke volume, warfighter aerobic endurance, and metabolic recovery.',
        });
      }
    });
  } else if (params.cardioPreference === 'cardio_circuits') {
    const circuitStyle = params.cardioCircuitType || 'Tactical Metabolic Circuit';
    sampleDays.forEach((d) => {
      if (!d.isRestDay) {
        d.exercises.push({
          id: `ex-circuit-duty-${d.day}`,
          name: `${circuitStyle} Finisher`,
          muscleGroup: 'Full Body',
          type: 'circuit',
          defaultSets: 3,
          targetReps: '3 rounds (40s work / 20s rest)',
          restPeriodSeconds: 60,
          targetRpe: 8,
          notes: 'Circuit Stations: 1. Kettlebell Swings (40s), 2. Combat Sprawls / Burpees (40s), 3. Mountain Climbers (40s), 4. Loaded Farmer Marches (40s). Complete all 4 stations back-to-back with zero delay, take 60s recovery between rounds.',
        });
      }
    });
  } else if (params.cardioPreference === 'hybrid') {
    sampleDays.forEach((d, idx) => {
      if (!d.isRestDay) {
        if (idx % 2 === 0) {
          d.exercises.push({
            id: `ex-run-duty-${d.day}`,
            name: `Tactical Aerobic Base Run (1.5 - 2.5 Miles)`,
            muscleGroup: 'Full Body',
            defaultSets: 1,
            targetReps: '1.5 - 2.5 Miles',
            restPeriodSeconds: 0,
            targetRpe: 7,
            notes: 'Continuous conversational cadence building combat aerobic reserve.',
          });
        } else {
          d.exercises.push({
            id: `ex-circuit-duty-${d.day}`,
            name: `Combat Sprint & Conditioning Circuit (Burpees, Swings & Core)`,
            muscleGroup: 'Full Body',
            type: 'circuit',
            defaultSets: 3,
            targetReps: '3 rounds (40s work / 20s rest)',
            restPeriodSeconds: 60,
            targetRpe: 8,
            notes: 'Circuit Stations: 1. Combat Burpees (40s), 2. Kettlebell Power Swings (40s), 3. Speed Mountain Climbers (40s), 4. Plank Knee Drives (40s). 60s round rest.',
          });
        }
      }
    });
  }

  // If monthly duration requested, repeat the 7-day pattern across 4 weeks with periodized progression cues
  const fullSchedule: GeneratedDay[] = [];
  if (isMonthly) {
    for (let w = 0; w < 4; w++) {
      for (const d of sampleDays) {
        const dayNumber = w * 7 + d.day;
        const weekName = w === 0 
          ? 'Week 1 (Base Overload)' 
          : w === 1 
          ? 'Week 2 (Volume Accumulation)' 
          : w === 2 
          ? 'Week 3 (Intensity Peak)' 
          : 'Week 4 (Deload & Test)';

        fullSchedule.push({
          day: dayNumber,
          focus: `${weekName}: ${d.focus.replace(/^Day \d+:\s*/, '')}`,
          isRestDay: d.isRestDay,
          warmup: d.warmup,
          conditioning: d.conditioning,
          exercises: d.exercises.map((ex) => ({
            ...ex,
            id: `${ex.id}-w${w + 1}`,
            defaultSets: w === 1 ? ex.defaultSets + 1 : w === 3 ? Math.max(2, ex.defaultSets - 1) : ex.defaultSets,
            notes: w === 1
              ? `${ex.notes} [Week 2: Add 1 extra working set or 1-2 reps per set]`
              : w === 2
              ? `${ex.notes} [Week 3: Increase weight by +2.5 to 5 lbs on upper, +5 to 10 lbs on lower]`
              : w === 3
              ? `${ex.notes} [Week 4 Deload: Drop load by 20% to consolidate nervous system adaptation]`
              : ex.notes,
          })),
        });
      }
    }
  } else {
    fullSchedule.push(...sampleDays);
  }

  // Construct tailored title & description
  const equipmentSummary = eqList.join(', ') || 'Standard Training Equipment';
  const injuryLabel = hasHipInjury 
    ? 'Hip Labrum Protected' 
    : hasBackInjury 
    ? 'Lumbar Spine Protected' 
    : hasShoulderInjury 
    ? 'Shoulder-Sparing' 
    : hasKneeInjury 
    ? 'Knee-Sparing' 
    : 'Clinically Adapted';

  const baseTitle = isPat
    ? 'Universal Military PT & Selection Protocol'
    : isBodyweightOnly
    ? `Tactical Bodyweight & Calisthenics ${category} Protocol`
    : isDumbbellOnly
    ? `Dumbbell Tactical ${category} Protocol`
    : `Personalized ${category} Protocol`;

  const title = hasAnyInjury ? `${baseTitle} [${injuryLabel}]` : baseTitle;

  const subtitle = hasAnyInjury
    ? `Clinically Adapted for ${injuryLabel} • ${level} • ${params.frequency}`
    : `Tailored for ${level} • ${params.frequency} • ${goalStr}`;

  const injuryDescriptionNote = hasAnyInjury
    ? ` CLINICAL INJURY PROTECTION ACTIVE: Prescribed movements have been modified to protect ${hasHipInjury ? 'the hip labrum (FAI)' : hasBackInjury ? 'the lumbar spine' : hasShoulderInjury ? 'the shoulder rotator cuff' : 'joint structures'}. Heavy deep squats, axial spinal compression, and contraindicated joint angles have been eliminated and replaced with joint-sparing alternatives (box squats to parallel, high-handle trap bars, and sled work).`
    : '';

  const description = `Custom-engineered tactical training plan built specifically around ${goalStr.toLowerCase()}. Designed for ${level.toLowerCase()} warfighters utilizing: ${equipmentSummary}. Programmed with strict progressive overload increments, combat load resilience, and ${targetDuration}-minute sessions.${injuryDescriptionNote}`;

  const coachingPhilosophy = hasHipInjury
    ? 'The Tactical Standard Hip Labrum Rehabilitation Protocol: Deep hip flexion past 90 degrees creates femoroacetabular impingement (FAI), pinching damaged labral tissue against the bone. Heavy deep squats and deep leg presses are strictly eliminated. By programming Box Squats to parallel with vertical shins, banded Spanish squats, high-handle trap bars, and glute thrusts, we preserve maximum lower-body strength without joint irritation.'
    : hasBackInjury
    ? 'The Tactical Standard Spinal Sparing Protocol: Back injuries require removing excessive axial spinal compression. Conventional floor deadlifts and heavy back squats are replaced with Belt Squats, Goblet Box Squats, and Chest-Supported Rows alongside the McGill Big 3 for 360-degree spinal stiffness.'
    : hasShoulderInjury
    ? 'The Tactical Standard Shoulder Impingement Protocol: Pressing is shifted into the 30-degree scapular plane using neutral-grip dumbbell floor presses, landmine presses, and high-frequency face pulls to keep the rotator cuff centered and safe.'
    : isPat
    ? 'The Tactical Standard PT Periodization: Peak test scores require simultaneous anaerobic burst capacity (300m sprint), muscular endurance density (hand-release push-ups), and high-load carriage stamina (casualty drag).'
    : isStrength
    ? 'Double Progression Strength Rule: When you can complete all prescribed sets at the upper rep target with clean technical effort, increase load by 2.5-5 lbs on upper and 5-10 lbs on lower body.'
    : isBodyweightOnly
    ? 'Calisthenic Leverage & Tension: Progressive overload with bodyweight is achieved through mechanical leverage, controlled eccentric tempos (3-second descents), and increasing density.'
    : 'The Tactical Standard Combat Chassis: Compound multi-joint lifts always precede accessory work. Rest periods are strictly timed to balance ATP restoration with metabolic conditioning.';

  const weeklyProgressionTips = [
    hasHipInjury
      ? 'Never squat below parallel or through pinching pain. If anterior groin tightness occurs, substitute with backward sled drags.'
      : 'Log every working set weight and reps accurately to trigger the automatic +2.5 to 10 lbs overload calculator.',
    'Maintain strict effort discipline: stay at HARD effort (1–2 clean reps left) on compound movements during working weeks to prevent operational overtraining.',
    'Hydrate with electrolytes before sessions, especially during sprint or tactical ruck training.',
  ];

  const nutritionAdvice = isHypertrophy
    ? 'Aim for 0.9-1.0g protein per lb of bodyweight daily with a moderate 250-350 kcal surplus from clean whole foods.'
    : isEndurance
    ? 'Prioritize complex carbohydrates around training windows and maintain minimum 0.8g protein per lb to preserve lean tissue.'
    : 'Consume 1.0g protein per lb of bodyweight with high micronutrient density and adequate hydration with sea salt/electrolytes.';

  return {
    title,
    subtitle,
    category,
    frequency: params.frequency,
    scheduleDuration: isMonthly ? '4-Week Monthly Protocol' : '7-Day Rotation',
    estimatedDurationMinutes: targetDuration,
    description,
    coachingPhilosophy,
    weeklyProgressionTips,
    nutritionAdvice,
    schedule: fullSchedule,
    source: 'tactical-engine',
  };
}

/**
 * Main AI Generation function:
 * Calls the server-side Gemini 3.8 Flash endpoint (/api/gemini/generate-workout-plan).
 * If the server responds with a generated plan, returns it.
 * If offline or during any network interruption, seamlessly falls back to the high-precision calibrated tactical engine.
 */
export async function generateWorkoutPlanClient(
  params: WorkoutGenerationRequest
): Promise<GeneratedWorkoutPlan> {
  // Always adapt directly from Coach Risner's Master Program as the authoritative schedule foundation
  const masterAdaptedPlan = adaptMasterProgram(params);

  try {
    const response = await fetch('/api/gemini/generate-workout-plan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...params,
        baseProgramKey: params.baseProgramKey || 'apex_protocol',
      }),
    });

    if (response.ok) {
      const result = await response.json();
      if (result && result.data) {
        return {
          ...masterAdaptedPlan,
          coachingPhilosophy: result.data.coachingPhilosophy || masterAdaptedPlan.coachingPhilosophy,
          weeklyProgressionTips:
            Array.isArray(result.data.weeklyProgressionTips) && result.data.weeklyProgressionTips.length > 0
              ? result.data.weeklyProgressionTips
              : masterAdaptedPlan.weeklyProgressionTips,
          nutritionAdvice: result.data.nutritionAdvice || masterAdaptedPlan.nutritionAdvice,
          source: result.source || 'master-program-adapter',
        };
      }
    }
  } catch (err) {
    console.warn('[AIWorkoutService] Using local Master Program Adaptation Engine:', err);
  }

  return masterAdaptedPlan;
}

export interface SingleDayWorkoutRequest {
  workoutType: string;
  durationMinutes: number;
  equipment: string[];
  intensity?: 'High' | 'Moderate' | 'Low / Recovery';
  fitnessLevel?: string;
  injuries?: string[];
  injuryNotes?: string;
  customPrompt?: string;
  cardioPreference?: 'none' | 'running' | 'cardio_circuits' | 'hybrid';
  runningDistancePreference?: string;
  cardioCircuitType?: string;
  userEmail?: string;
}

export type SingleWorkoutEquipmentMode = 'bw_only' | 'db_only' | 'kb_only' | 'flexible';

export function resolveSingleWorkoutEquipmentMode(params: {
  workoutType?: string;
  customPrompt?: string;
  equipment?: string[];
}): SingleWorkoutEquipmentMode {
  const typeLower = (params.workoutType || '').toLowerCase();
  const promptLower = (params.customPrompt || '').toLowerCase();
  const combinedPrompt = `${typeLower} ${promptLower}`;
  const equipStr = (params.equipment || []).join(' ').toLowerCase();

  if (
    /\b(?:bw|bodyweight|calisthenics?)\s*only\b|\b(?:only|just|strictly|purely|all)\s+(?:bw|bodyweight|calisthenics?)\b|\bzero[- ]equipment\b|\bno\s+(?:weights?|equipment|gear|gym)\b/i.test(combinedPrompt) ||
    typeLower.includes('bodyweight tactical calisthenics') ||
    typeLower.includes('bodyweight duty calisthenics')
  ) {
    return 'bw_only';
  }

  if (
    /\b(?:db|dumbbells?)\s*only\b|\b(?:only|just|strictly|purely|all)\s+(?:db|dumbbells?)\b/i.test(combinedPrompt) ||
    typeLower.includes('dumbbell only')
  ) {
    return 'db_only';
  }

  if (
    /\b(?:kb|kettlebells?)\s*only\b|\b(?:only|just|strictly|purely|all)\s+(?:kb|kettlebells?)\b/i.test(combinedPrompt) ||
    typeLower.includes('kettlebell only')
  ) {
    return 'kb_only';
  }

  const hasCommercialOrBarbell = equipStr.includes('barbell') || equipStr.includes('commercial');
  const hasDumbbell = equipStr.includes('dumbbell');
  const hasKettlebell = equipStr.includes('kettlebell');
  const hasBodyweight = equipStr.includes('bodyweight');
  const hasCables = equipStr.includes('cable');
  const hasVest = equipStr.includes('vest') || equipStr.includes('ruck');

  if (hasBodyweight && !hasCommercialOrBarbell && !hasDumbbell && !hasKettlebell && !hasCables && !hasVest) {
    return 'bw_only';
  }
  if (hasDumbbell && !hasCommercialOrBarbell && !hasKettlebell && !hasCables) {
    return 'db_only';
  }
  if (hasKettlebell && !hasCommercialOrBarbell && !hasDumbbell && !hasCables) {
    return 'kb_only';
  }

  return 'flexible';
}

const BW_FALLBACK_BY_GROUP: Record<string, { name: string; targetReps: string; notes: string }> = {
  Chest: {
    name: 'Strict Hand-Release Push-Ups (or Deficit Push-Ups)',
    targetReps: '12-18 reps',
    notes: '100% bodyweight chest pressing. Chest touches deck smoothly each rep.',
  },
  Back: {
    name: 'Strict Pull-Ups or Inverted Bodyweight Rows',
    targetReps: '8-12 reps',
    notes: '100% bodyweight pulling. Full scapular retraction at the top.',
  },
  Quads: {
    name: 'Bodyweight Bulgarian Split Squats or Tempo Air Squats',
    targetReps: '12-15 reps per leg',
    notes: '100% bodyweight lower-body drive with 3-second controlled descent.',
  },
  'Hamstrings & Glutes': {
    name: 'Single-Leg Glute Bridges or Bodyweight Single-Leg RDL',
    targetReps: '12-15 reps per side',
    notes: '100% bodyweight posterior chain activation with strong glute squeeze.',
  },
  Shoulders: {
    name: 'Pike Push-Ups & Prone Y-T-W Scapular Raises',
    targetReps: '10-12 reps',
    notes: '100% bodyweight shoulder and scapular stability work.',
  },
  Arms: {
    name: 'Diamond Push-Ups & Bench / Floor Triceps Dips',
    targetReps: '12-15 reps',
    notes: '100% bodyweight triceps and upper-arm density.',
  },
  Core: {
    name: 'Hollow Body Rocks & Plank Shoulder Taps',
    targetReps: '15-20 reps',
    notes: '100% bodyweight anti-rotation core control.',
  },
  'Full Body': {
    name: 'Burpee Broad Jumps or Squat Thrusts',
    targetReps: '10-12 reps',
    notes: '100% bodyweight full-body power and conditioning.',
  },
};

const DB_FALLBACK_BY_GROUP: Record<string, { name: string; targetReps: string; notes: string }> = {
  Chest: {
    name: 'Dumbbell Flat Bench Press (or DB Floor Press)',
    targetReps: '8-12 reps',
    notes: 'Dumbbell-only pressing. Keep elbows at a 45-degree angle.',
  },
  Back: {
    name: 'Chest-Supported Dumbbell Row (or Single-Arm DB Row)',
    targetReps: '8-12 reps',
    notes: 'Dumbbell-only pulling. Pull elbow smoothly toward hip pocket.',
  },
  Quads: {
    name: 'Dumbbell Goblet Squats or DB Bulgarian Split Squats',
    targetReps: '10-12 reps',
    notes: 'Dumbbell-only knee-dominant strength with upright torso.',
  },
  'Hamstrings & Glutes': {
    name: 'Dumbbell Romanian Deadlift (RDL)',
    targetReps: '8-12 reps',
    notes: 'Dumbbell-only posterior hinge. Keep bells tight to thighs.',
  },
  Shoulders: {
    name: 'Standing Dumbbell Overhead Press & Lateral Raises',
    targetReps: '10-12 reps',
    notes: 'Dumbbell-only deltoid pressing and shoulder stability.',
  },
  Arms: {
    name: 'Dumbbell Hammer Curls & Overhead DB Triceps Extensions',
    targetReps: '12-15 reps',
    notes: 'Dumbbell-only arm hypertrophy and grip durability.',
  },
  Core: {
    name: 'Dumbbell Suitcase Carry or Weighted DB Russian Twists',
    targetReps: '12 reps per side',
    notes: 'Dumbbell-only anti-lateral flexion trunk stability.',
  },
  'Full Body': {
    name: 'Dual Dumbbell Thrusters (Squat to Press)',
    targetReps: '10-12 reps',
    notes: 'Dumbbell-only full-body power transfer.',
  },
};

const KB_FALLBACK_BY_GROUP: Record<string, { name: string; targetReps: string; notes: string }> = {
  Chest: {
    name: 'Single-Arm Kettlebell Floor Press',
    targetReps: '8-12 reps per arm',
    notes: 'Kettlebell-only pressing with anti-rotation core lock.',
  },
  Back: {
    name: 'Single-Arm Kettlebell Gorilla Row',
    targetReps: '8-12 reps per arm',
    notes: 'Kettlebell-only upper-back and lat density.',
  },
  Quads: {
    name: 'Kettlebell Goblet Squats (3-Second Pause)',
    targetReps: '10-12 reps',
    notes: 'Kettlebell-only squat depth and quad force.',
  },
  'Hamstrings & Glutes': {
    name: 'Kettlebell Hardstyle Swings',
    targetReps: '15 reps',
    notes: 'Kettlebell-only explosive hip hinge snap.',
  },
  Shoulders: {
    name: 'Kettlebell Clean & Strict Overhead Press',
    targetReps: '8-10 reps per arm',
    notes: 'Kettlebell-only rack-to-lockout overhead stability.',
  },
  Arms: {
    name: 'Kettlebell Crush-Grip Curls & Overhead Extensions',
    targetReps: '10-12 reps',
    notes: 'Kettlebell-only forearm, bicep, and tricep work.',
  },
  Core: {
    name: 'Kettlebell Suitcase Carry or Half-Kneeling Halo',
    targetReps: '10 reps per side',
    notes: 'Kettlebell-only 360-degree trunk and shoulder armor.',
  },
  'Full Body': {
    name: 'Kettlebell Clean & Press or Snatches',
    targetReps: '8-10 reps per arm',
    notes: 'Kettlebell-only tactical power conditioning.',
  },
};

export function enforceEquipmentModeOnExercises<T extends ExerciseTemplate>(
  exercises: T[],
  mode: SingleWorkoutEquipmentMode
): T[] {
  if (mode === 'flexible') return exercises;

  const weightedInBwRegex = /\b(barbell|dumbbell|dumbbells|db|kettlebell|kettlebells|kb|cable|machine|smith|trap\s*bar|hex\s*bar|sandbag|sled|landmine|ez[-\s]?bar|plate|vest|ruck|band|banded|medicine\s*ball|med\s*ball|farmer|suitcase|assault\s*bike|rower|skierg|ergometer)\b/i;
  const nonDbRegex = /\b(barbell|kettlebell|kettlebells|kb|cable|machine|smith|trap\s*bar|hex\s*bar|sandbag|sled|landmine|ez[-\s]?bar|assault\s*bike|rower|skierg)\b/i;
  const nonKbRegex = /\b(barbell|dumbbell|dumbbells|db|cable|machine|smith|trap\s*bar|hex\s*bar|sandbag|sled|landmine|ez[-\s]?bar|assault\s*bike|rower|skierg)\b/i;

  const checkRegex =
    mode === 'bw_only' ? weightedInBwRegex : mode === 'db_only' ? nonDbRegex : nonKbRegex;
  const map =
    mode === 'bw_only'
      ? BW_FALLBACK_BY_GROUP
      : mode === 'db_only'
      ? DB_FALLBACK_BY_GROUP
      : KB_FALLBACK_BY_GROUP;

  return exercises.map((ex, idx) => {
    const text = `${ex.name || ''} ${ex.notes || ''}`;
    // Preserve pure running / sprint cardio exercises even in BW mode
    const isPureRunning =
      ex.type === 'cardio' &&
      /\b(run|sprint|jog|shuttle|interval)\b/i.test(ex.name || '') &&
      !checkRegex.test(ex.name || '');

    if (isPureRunning) return ex;

    if (ex.type === 'circuit' || ex.format === 'circuit') {
      if (mode === 'bw_only' && checkRegex.test(text)) {
        return {
          ...ex,
          name: 'Special Operations Bodyweight Armor & Calisthenics Circuit (4 Rounds)',
          type: 'circuit',
          format: 'circuit',
          defaultSets: 4,
          targetReps: '4 rounds (40s Work / 20s Rest)',
          restPeriodSeconds: 60,
          notes:
            'Circuit Stations: 1. Strict Hand-Release Push-Ups (40s), 2. Explosive Jump Squats or Air Squats (40s), 3. Inverted Bodyweight Rows or Pull-Ups (40s), 4. Hollow Body Rocks & Plank Shoulder Taps (40s). Rotate station to station with zero weighted equipment.',
        };
      }
      if (mode === 'db_only' && checkRegex.test(text)) {
        return {
          ...ex,
          name: 'Dumbbell Metabolic Velocity Circuit (4 Rounds)',
          type: 'circuit',
          format: 'circuit',
          defaultSets: 4,
          targetReps: '4 rounds (40s Work / 20s Rest)',
          restPeriodSeconds: 60,
          notes:
            'Circuit Stations: 1. Dual Dumbbell Thrusters (40s), 2. Dumbbell Suitcase Marches (40s), 3. Dumbbell RDL to Shrug (40s), 4. Dumbbell Push-Up to Hex Row (40s). Dumbbells only.',
        };
      }
      if (mode === 'kb_only' && checkRegex.test(text)) {
        return {
          ...ex,
          name: 'Tactical Kettlebell Combat Circuit (4 Rounds)',
          type: 'circuit',
          format: 'circuit',
          defaultSets: 4,
          targetReps: '4 rounds (40s Work / 20s Rest)',
          restPeriodSeconds: 60,
          notes:
            'Circuit Stations: 1. Kettlebell Hardstyle Swings (40s), 2. Kettlebell Goblet Squats (40s), 3. Single-Arm Kettlebell Renegade Rows (40s), 4. Kettlebell High Pulls / Snatches (40s). Kettlebells only.',
        };
      }
      return ex;
    }

    if (ex.type === 'superset' || ex.format === 'superset') {
      if (checkRegex.test(text) || (ex.supersetExercises || []).some((m) => checkRegex.test(m.name))) {
        if (mode === 'bw_only') {
          return {
            ...ex,
            name: 'Pike Push-Ups + Inverted Bodyweight Rows Superset',
            type: 'superset',
            format: 'superset',
            supersetExercises: [
              { name: 'Pike Push-Ups', targetReps: '10-12 reps', muscleGroup: 'Shoulders' },
              { name: 'Inverted Bodyweight Rows or Prone Y-T-Ws', targetReps: '12-15 reps', muscleGroup: 'Back' },
            ],
            targetReps: '10-12 / 12-15',
            notes: '100% bodyweight shoulder and upper-back superset.',
          };
        }
        if (mode === 'db_only') {
          return {
            ...ex,
            name: 'Dumbbell Lateral Raises + Chest-Supported DB Rear Delt Flyes Superset',
            type: 'superset',
            format: 'superset',
            supersetExercises: [
              { name: 'Standing Dumbbell Lateral Raises', targetReps: '12-15 reps', muscleGroup: 'Shoulders' },
              { name: 'Chest-Supported DB Rear Delt Flyes', targetReps: '15 reps', muscleGroup: 'Back' },
            ],
            targetReps: '12-15 / 15',
            notes: 'Dumbbell-only upper armor superset.',
          };
        }
        return {
          ...ex,
          name: 'Kettlebell Halos + Kettlebell Upright Row Superset',
          type: 'superset',
          format: 'superset',
          supersetExercises: [
            { name: 'Kettlebell Halos', targetReps: '10 reps/dir', muscleGroup: 'Shoulders' },
            { name: 'Kettlebell Gorilla Row', targetReps: '10-12 reps', muscleGroup: 'Back' },
          ],
          targetReps: '10 / 10-12',
          notes: 'Kettlebell-only shoulder & upper-back superset.',
        };
      }
      return ex;
    }

    if (checkRegex.test(ex.name || '') || (mode === 'bw_only' && checkRegex.test(ex.notes || ''))) {
      const fb = map[ex.muscleGroup] || map['Full Body'];
      const bwAlts = [
        fb,
        map.Chest,
        map.Back,
        map.Quads,
        map['Hamstrings & Glutes'],
        map.Core,
      ];
      const chosen = fb || bwAlts[idx % bwAlts.length];
      return {
        ...ex,
        name: chosen.name,
        type: 'strength',
        format: 'straight',
        targetReps: chosen.targetReps,
        notes: chosen.notes,
      };
    }

    return ex;
  });
}

function buildLocalSingleWorkout(params: SingleDayWorkoutRequest): WorkoutProgram {
  const duration = params.durationMinutes || 45;
  const typeLower = (params.workoutType || 'Full-Body Density').toLowerCase();
  const equipmentMode = resolveSingleWorkoutEquipmentMode(params);
  const equipStr = (params.equipment || []).join(' ').toLowerCase();
  const isDbOnly = equipmentMode === 'db_only';
  const isBwOnly = equipmentMode === 'bw_only';
  const isKbOnly = equipmentMode === 'kb_only';

  const injuryRaw = [
    ...(params.injuries || []),
    params.injuryNotes || '',
    params.customPrompt || '',
  ].join(' ').toLowerCase();

  const hasHipInjury = /hip|labrum|fai|impingement/i.test(injuryRaw);
  const hasBackInjury = /back|lumbar|disc|sciatica|spine/i.test(injuryRaw);
  const hasShoulderInjury = /shoulder|rotator|cuff/i.test(injuryRaw);
  const hasKneeInjury = /knee|patell|meniscus/i.test(injuryRaw);

  let title = 'AI Tactical Single-Day Session';
  let subtitle = `${duration}-Min Custom Session • ${params.intensity || 'High'} Intensity`;
  let category: 'Strength' | 'Hypertrophy' | 'Athletic Conditioning' | 'Power' | 'Hybrid' = 'Hybrid';
  let recommendedWarmupId = 'warmup-universal-tactical';

  const exercises: ExerciseTemplate[] = [];

  if (typeLower.includes('regeneration') || typeLower.includes('mobility') || typeLower.includes('recovery')) {
    category = 'Athletic Conditioning';
    title = isBwOnly ? 'Bodyweight Active Regeneration & Mobility Flush' : 'Active Regeneration, Decompression & Mobility Flush';
    subtitle = `${duration}-Min Low-Impact Joint Decompression & Core Flow`;
    recommendedWarmupId = 'warmup-dime-mandatory';

    exercises.push({
      id: 'sw-ex-1',
      name: 'World Greatest Stretch & Thoracic Spine Rotations',
      muscleGroup: 'Full Body',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '8 reps per side',
      restPeriodSeconds: 30,
      targetRpe: 6,
      notes: 'Controlled nasal breathing. Open hip flexors, hamstrings, and thoracic spine.',
    });
    exercises.push({
      id: 'sw-ex-2',
      name: '90/90 Hip Capsule Switches & Glute Bridge Hold',
      muscleGroup: 'Hamstrings & Glutes',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '10 reps per side',
      restPeriodSeconds: 30,
      targetRpe: 6,
      notes: 'Smooth internal and external hip rotation without pinching.',
    });
    exercises.push({
      id: 'sw-ex-3',
      name: 'Scapular Push-Ups & Prone Y-T-W Decompression',
      muscleGroup: 'Shoulders',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '12 reps',
      restPeriodSeconds: 30,
      targetRpe: 6,
      notes: 'Counteract tactical armor and ruck forward shoulder posture.',
    });
    exercises.push({
      id: 'sw-ex-4',
      name: 'McGill Big 3: Bird-Dogs & Dead Bugs',
      muscleGroup: 'Core',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '10 reps per side',
      restPeriodSeconds: 30,
      targetRpe: 6,
      notes: 'Low-tension spinal stabilization and lumbar decompression.',
    });
  } else if (typeLower.includes('upper') || typeLower.includes('pump') || typeLower.includes('chest') || typeLower.includes('arm')) {
    category = 'Hypertrophy';
    title = isBwOnly
      ? 'Bodyweight-Only Upper Armor & Calisthenics Burner'
      : isDbOnly
      ? 'Dumbbell-Only Upper Armor & Hypertrophy Burner'
      : isKbOnly
      ? 'Kettlebell-Only Upper Body Strength & Density'
      : 'Tactical Upper Body Power & Arm Density';
    subtitle = `${duration}-Min Upper Push/Pull Density • Chest, Back & Arms`;
    recommendedWarmupId = 'warmup-upper-primer';

    exercises.push({
      id: 'sw-ex-1',
      name: isBwOnly
        ? 'Strict Hand-Release Push-Ups (or Deficit Push-Ups)'
        : isKbOnly
        ? 'Single-Arm Kettlebell Floor Press'
        : isDbOnly
        ? 'Heavy Dumbbell Neutral-Grip Flat Bench'
        : hasShoulderInjury
        ? 'Neutral-Grip Dumbbell Floor Press'
        : 'Barbell Bench Press (or Heavy DB Press)',
      muscleGroup: 'Chest',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '15-20 reps' : '8-10 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Controlled 3-second descent. Keep scapulae pinned back to protect rotator cuff.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: isBwOnly
        ? 'Chest-to-Bar Pull-Ups or Inverted Bodyweight Rows'
        : isKbOnly
        ? 'Single-Arm Kettlebell Gorilla Row'
        : isDbOnly
        ? 'Chest-Supported Dumbbell Row'
        : 'Chest-Supported Dumbbell / Barbell Row',
      muscleGroup: 'Back',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '8-10 reps',
      restPeriodSeconds: 75,
      targetRpe: 8,
      notes: 'Full lat stretch at bottom, explosive squeeze at top with neutral spine.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: isBwOnly
        ? 'Pike Push-Ups (Feet Elevated or Floor)'
        : isKbOnly
        ? 'Kettlebell Clean & Strict Overhead Press'
        : isDbOnly
        ? 'Seated Dumbbell Overhead Strict Press'
        : hasShoulderInjury
        ? 'Landmine Shoulder Press or Half-Kneeling DB Press'
        : 'Standing Dumbbell Overhead Strict Press',
      muscleGroup: 'Shoulders',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '10-12 reps',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: 'Lock down ribcage and glutes. Avoid spinal arching.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: isBwOnly
          ? 'Diamond Push-Ups (Triceps & Inner Chest)'
          : isKbOnly
          ? 'Kettlebell Crush-Grip Curls'
          : 'Incline Dumbbell Hammer Curls',
        muscleGroup: 'Arms',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Strict elbow flexion. Control negative tempo.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: isBwOnly
          ? 'Parallel Bar / Bench Dips (Bodyweight)'
          : isKbOnly
          ? 'Kettlebell Overhead Triceps Extensions'
          : isDbOnly
          ? 'Dumbbell Overhead Triceps Extensions (or Skull Crushers)'
          : 'Overhead Rope Triceps Extensions or Skull Crushers',
        muscleGroup: 'Arms',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Target long head of triceps for structural elbow joint stabilization.',
      });
    }

    if (duration >= 45) {
      exercises.push({
        id: 'sw-ex-6',
        name: isBwOnly
          ? 'Prone Y-T-W Scapular Raises (Bodyweight)'
          : isKbOnly
          ? 'Kettlebell Halos (Scapular & Shoulder Armor)'
          : isDbOnly
          ? 'Chest-Supported Dumbbell Rear Delt Flyes'
          : 'Face Pulls with Band or Cable (Scapular Retraction)',
        muscleGroup: 'Shoulders',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '15-20 reps',
        restPeriodSeconds: 45,
        targetRpe: 7,
        notes: 'External rotation focus to balance chest pressing volume.',
      });
    }
  } else if (typeLower.includes('leg') || typeLower.includes('lower') || typeLower.includes('squat')) {
    category = 'Strength';
    title = isBwOnly
      ? 'Bodyweight-Only Lower Body Power & Unilateral Control'
      : isDbOnly
      ? 'Dumbbell-Only Lower Body Power & Posterior Chain'
      : isKbOnly
      ? 'Kettlebell-Only Lower Body Chassis & Hinge'
      : 'Lower Body Chassis Overload & Power';
    subtitle = `${duration}-Min Leg Drive & Posterior Chain Resilience`;
    recommendedWarmupId = 'warmup-lower-prep';

    exercises.push({
      id: 'sw-ex-1',
      name: isBwOnly
        ? hasHipInjury
          ? 'Bodyweight Box Squats to Parallel (Vertical Shins)'
          : 'Tempo Bodyweight Squats (3s Down) or Explosive Jump Squats'
        : isKbOnly
        ? 'Kettlebell Goblet Squats (Vertical Torso)'
        : hasHipInjury
        ? isDbOnly
          ? 'Dumbbell Box Squats to Parallel'
          : 'Box Squat to Parallel (Hip Labrum Safe • Vertical Shins)'
        : isDbOnly
        ? 'Heavy Dumbbell Goblet Squats (Elevated Heels)'
        : 'Barbell Back Squats (or Safety Bar Squat)',
      muscleGroup: 'Quads',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '15-20 reps' : '8-10 reps',
      restPeriodSeconds: isBwOnly ? 60 : 100,
      targetRpe: 8,
      notes: hasHipInjury ? 'Sit back onto box to eliminate acute hip pinch. Vertical tibia angles.' : 'Drive through full foot balance. Control descent.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: isBwOnly
        ? 'Single-Leg Bodyweight Romanian Deadlifts & Glute-Ham Bridges'
        : isKbOnly
        ? 'Kettlebell Single-Leg Romanian Deadlift'
        : isDbOnly || hasBackInjury
        ? 'Dumbbell Romanian Deadlift (RDL)'
        : 'High-Handle Trap Bar Deadlift / Dumbbell RDL',
      muscleGroup: 'Hamstrings & Glutes',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '12 reps per leg' : '8-10 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Hip hinge emphasis. Soft knees, push hips back to the wall until hamstring tension peaks.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: isBwOnly
        ? hasKneeInjury
          ? 'Low-Box Bodyweight Step-Ups & Reverse Lunges'
          : 'Bodyweight Bulgarian Split Squats or Walking Lunges'
        : isKbOnly
        ? 'Kettlebell Goblet Reverse Lunges'
        : hasKneeInjury && !isDbOnly
        ? 'Backward Sled Drags or Step-Downs'
        : isDbOnly
        ? 'Dumbbell Bulgarian Split Squats'
        : 'Bulgarian Split Squats or Walking Lunges',
      muscleGroup: 'Quads',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '10-12 reps per leg',
      restPeriodSeconds: 75,
      targetRpe: 8,
      notes: 'Unilateral quad balance and knee tendon stabilization.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: isBwOnly
          ? 'Single-Leg Glute Bridges (3-Second Peak Squeeze)'
          : isKbOnly
          ? 'Kettlebell Hardstyle Swings'
          : isDbOnly
          ? 'Dumbbell Hip Thrusts (Shoulders Elevated)'
          : 'Dumbbell / Barbell Hip Thrusts or Glute Bridges',
        muscleGroup: 'Hamstrings & Glutes',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Full glute extension at lockout with a neutral pelvis.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: isBwOnly
          ? 'Single-Leg Bodyweight Calf Raises & Wall Tibialis Raises'
          : isKbOnly
          ? 'Kettlebell-Loaded Single-Leg Calf Raises'
          : 'Standing Dumbbell Calf Raises & Tibialis Raises',
        muscleGroup: 'Quads',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '15-20 reps',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Ankle joint durability and tactical sprint propulsion.',
      });
    }
  } else if (typeLower.includes('sprint') || typeLower.includes('pursuit') || typeLower.includes('conditioning') || typeLower.includes('metabolic')) {
    category = 'Athletic Conditioning';
    title = isBwOnly
      ? 'Bodyweight-Only Combat Sprint & Conditioning Intervals'
      : 'Tactical Combat Sprint & VO2 Conditioning Engine';
    subtitle = `${duration}-Min High-Output Aerobic / Anaerobic Shifter`;
    recommendedWarmupId = 'warmup-apex-sop';

    exercises.push({
      id: 'sw-ex-1',
      name: 'Combat Bounding Sprint Repeats (100m to 200m or Shuttle Sprints)',
      muscleGroup: 'Full Body',
      type: 'cardio',
      format: 'straight',
      defaultSets: duration <= 25 ? 5 : 8,
      targetReps: '100m sprint / 45s recovery',
      restPeriodSeconds: 60,
      targetRpe: 9,
      notes: 'Simulate combat bounding acceleration: explode from zero to max velocity in first 3 strides.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: isBwOnly
        ? 'Explosive Jump Squats (Soft Landing)'
        : isKbOnly
        ? 'Kettlebell Hardstyle Swings'
        : 'Dumbbell Thrusters (Squat to Overhead Press)',
      muscleGroup: 'Full Body',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '15 reps',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: 'Continuous metabolic rhythm. Drive hard through hips.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: isBwOnly
        ? 'Lateral Skater Bounds & Broad Jumps'
        : isKbOnly
        ? 'Heavy Kettlebell Farmers Carry'
        : isDbOnly
        ? 'Heavy Dumbbell Farmers Carry'
        : 'Farmers Walk with Heavy Load (or Heavy Kettlebell Carry)',
      muscleGroup: 'Full Body',
      type: isBwOnly ? 'strength' : 'cardio',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '12 reps per side' : '60 yards',
      restPeriodSeconds: 60,
      targetRpe: 9,
      notes: isBwOnly ? 'Explosive lateral change-of-direction tactical agility.' : 'Maintain tactical upright posture under intense grip exhaustion.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: 'Burpee Broad Jumps or Sprawl to Sprint',
        muscleGroup: 'Full Body',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '10 reps',
        restPeriodSeconds: 60,
        targetRpe: 9,
        notes: 'Combat ground-recovery speed and anaerobic power transfer.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: 'Hanging Knee Raises (or Lying Leg Raises)',
        muscleGroup: 'Core',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '12-15 reps',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Anterior core brace against rotational torsional stress.',
      });
    }
  } else if (isKbOnly || typeLower.includes('kettlebell')) {
    category = 'Athletic Conditioning';
    title = 'Kettlebell-Only Tactical Functional Flow';
    subtitle = `${duration}-Min Pure Kettlebell Work Capacity (Kettlebells Only)`;
    recommendedWarmupId = 'warmup-universal-tactical';

    exercises.push({
      id: 'sw-ex-1',
      name: 'Single or Double Kettlebell Clean & Press',
      muscleGroup: 'Full Body',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '8 reps',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: 'Hips generate clean momentum. Strict lockout overhead. Kettlebells only.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: 'Kettlebell Goblet Squats with 3-Second Isometric Pause',
      muscleGroup: 'Quads',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '10 reps',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: 'Sit into deep squat, pause 3s at bottom, explode up.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: 'Single-Arm Kettlebell Gorilla Row or Renegade Row',
      muscleGroup: 'Back',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '8 reps per side',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: 'Anti-rotational core stabilization. Squeeze upper back.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: 'Kettlebell Hardstyle Swings or Snatches',
        muscleGroup: 'Hamstrings & Glutes',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '15 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Explosive hip hinge snap driving kettlebell horizontally.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: 'Kettlebell Suitcase Carry (Unilateral Offset Weight)',
        muscleGroup: 'Core',
        type: 'cardio',
        format: 'straight',
        defaultSets: 3,
        targetReps: '50 yds per side',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Resist lateral spinal bending. Keep shoulders completely level.',
      });
    }
  } else if (isDbOnly || typeLower.includes('dumbbell only')) {
    category = 'Hypertrophy';
    title = 'Dumbbell-Only Tactical Armor & Hypertrophy';
    subtitle = `${duration}-Min Pure Dumbbell Session (Dumbbells Only)`;
    recommendedWarmupId = 'warmup-upper-primer';

    exercises.push({
      id: 'sw-ex-1',
      name: hasShoulderInjury ? 'Neutral-Grip Dumbbell Floor Press' : 'Dumbbell Flat Bench Press',
      muscleGroup: 'Chest',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '8-10 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Controlled 3-second eccentric. Dumbbells only.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: 'Chest-Supported Dumbbell Row (or Single-Arm DB Row)',
      muscleGroup: 'Back',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: '8-10 reps',
      restPeriodSeconds: 75,
      targetRpe: 8,
      notes: 'Pull elbows smoothly toward hips with full scapular contraction.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: hasHipInjury ? 'Dumbbell Box Squats to Parallel' : 'Dumbbell Goblet Squats',
      muscleGroup: 'Quads',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: '10-12 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Keep torso tall and drive evenly through midfoot.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: 'Dumbbell Romanian Deadlift (RDL)',
        muscleGroup: 'Hamstrings & Glutes',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '10 reps',
        restPeriodSeconds: 75,
        targetRpe: 8,
        notes: 'Push hips back toward the wall while keeping dumbbells close to thighs.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: hasShoulderInjury ? 'Half-Kneeling Dumbbell Neutral Press' : 'Seated Dumbbell Overhead Press',
        muscleGroup: 'Shoulders',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '10-12 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Ribs locked down, press straight overhead.',
      });
    }

    if (duration >= 45) {
      exercises.push({
        id: 'sw-ex-6',
        name: 'Dumbbell Hammer Curls + Overhead DB Triceps Extension Superset',
        muscleGroup: 'Arms',
        type: 'superset',
        format: 'superset',
        supersetExercises: [
          { name: 'Dumbbell Hammer Curls', targetReps: '12 reps', muscleGroup: 'Arms' },
          { name: 'Overhead Dumbbell Triceps Extension', targetReps: '12-15 reps', muscleGroup: 'Arms' },
        ],
        defaultSets: 3,
        targetReps: '12 / 12-15',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Dumbbell-only arm armor finisher.',
      });
    }
  } else if (typeLower.includes('ruck') || typeLower.includes('carry')) {
    category = 'Hybrid';
    title = isBwOnly ? 'Bodyweight Tactical Chassis & Core Endurance' : 'Combat Chassis: Ruck, Heavy Carry & Core Overload';
    subtitle = `${duration}-Min Tactical Frame & Structural Load Endurance`;
    recommendedWarmupId = 'warmup-apex-sop';

    exercises.push({
      id: 'sw-ex-1',
      name: isBwOnly ? 'Strict Hand-Release Push-Ups' : 'Heavy Weighted Trap Bar / Dumbbell Farmers Carry',
      muscleGroup: isBwOnly ? 'Chest' : 'Full Body',
      type: isBwOnly ? 'strength' : 'cardio',
      format: 'straight',
      defaultSets: 5,
      targetReps: isBwOnly ? '15 reps' : '60 yds (Max Load)',
      restPeriodSeconds: 75,
      targetRpe: 9,
      notes: isBwOnly ? 'Zero equipment pressing stamina.' : 'Crush grip, chest proud, glutes tight, controlled strides.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: isBwOnly ? 'Inverted Bodyweight Rows or Pull-Ups' : 'Heavy Sandbag or Dumbbell Bear-Hug Carry',
      muscleGroup: isBwOnly ? 'Back' : 'Full Body',
      type: isBwOnly ? 'strength' : 'cardio',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '10-12 reps' : '50 yds',
      restPeriodSeconds: 60,
      targetRpe: 8,
      notes: isBwOnly ? 'Bodyweight pulling posture endurance.' : 'Anterior core isometric tension mimicking casualty drags and close-combat control.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: isBwOnly ? 'Single-Leg Bodyweight Romanian Deadlifts' : 'High-Handle Trap Bar Deadlift or Romanian Deadlift',
      muscleGroup: 'Hamstrings & Glutes',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '10 reps per leg' : '8 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Build posterior spinal stability.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: isBwOnly ? 'Bodyweight Walking Lunges or Step-Ups' : 'Weighted Vest / Pack Walking Lunges or Step-Ups',
        muscleGroup: 'Quads',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: '10 reps per leg',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Structural leg endurance.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: isBwOnly ? 'Side Plank & Hollow Body Hold' : 'Suitcase Hold & March (Anti-Lateral Flexion)',
        muscleGroup: 'Core',
        type: isBwOnly ? 'core' : 'cardio',
        format: 'straight',
        defaultSets: 3,
        targetReps: isBwOnly ? '45s per side' : '40s per side',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'Reinforces the lumbar spine.',
      });
    }
  } else {
    // Default: Tactical Full-Body Density OR Bodyweight Only Tactical Calisthenics
    category = 'Hybrid';
    title = isBwOnly ? 'Bodyweight-Only Tactical Calisthenics & Core' : 'Tactical Full-Body Density & Armor Protocol';
    subtitle = isBwOnly
      ? `${duration}-Min Zero-Equipment Calisthenics • Push, Pull, Squat, Core`
      : `${duration}-Min Complete Tactical Session • Push, Pull, Hinge, Carry`;
    recommendedWarmupId = 'warmup-universal-tactical';

    exercises.push({
      id: 'sw-ex-1',
      name: isBwOnly
        ? 'Strict Hand-Release Push-Ups (or Deficit Push-Ups)'
        : isDbOnly
        ? 'Heavy Dumbbell Flat Bench Press'
        : 'Barbell Bench Press or Floor Press',
      muscleGroup: 'Chest',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '15-20 reps' : '8-10 reps',
      restPeriodSeconds: 90,
      targetRpe: 8,
      notes: 'Drive through floor, maintain solid shoulder retraction.',
    });

    exercises.push({
      id: 'sw-ex-2',
      name: isBwOnly
        ? 'Strict Dead-Hang Pull-Ups or Inverted Bodyweight Rows'
        : 'Chest-Supported Row or Barbell Row',
      muscleGroup: 'Back',
      type: 'strength',
      format: 'straight',
      defaultSets: 4,
      targetReps: isBwOnly ? '6-10 reps' : '8-10 reps',
      restPeriodSeconds: 75,
      targetRpe: 8,
      notes: 'Full pull with elbows leading back toward hips.',
    });

    exercises.push({
      id: 'sw-ex-3',
      name: isBwOnly
        ? hasHipInjury
          ? 'Bodyweight Box Squats to Parallel (Vertical Shins)'
          : 'Bodyweight Bulgarian Split Squats or Tempo Air Squats'
        : hasHipInjury
        ? 'Parallel Box Squats (Vertical Shins)'
        : isDbOnly
        ? 'Dumbbell Front Squats / Goblet Squats'
        : 'Barbell Back Squats',
      muscleGroup: 'Quads',
      type: 'strength',
      format: 'straight',
      defaultSets: 3,
      targetReps: isBwOnly ? '12-15 reps' : '10 reps',
      restPeriodSeconds: isBwOnly ? 60 : 90,
      targetRpe: 8,
      notes: 'Smooth descent with zero joint bounce.',
    });

    if (duration >= 30) {
      exercises.push({
        id: 'sw-ex-4',
        name: isBwOnly
          ? 'Single-Leg Bodyweight Romanian Deadlifts or Glute Bridges'
          : hasBackInjury
          ? 'Hamstring Glute Bridges'
          : 'High-Handle Trap Bar RDL or Dumbbell RDL',
        muscleGroup: 'Hamstrings & Glutes',
        type: 'strength',
        format: 'straight',
        defaultSets: 3,
        targetReps: isBwOnly ? '12 reps per side' : '10 reps',
        restPeriodSeconds: 60,
        targetRpe: 8,
        notes: 'Peak hamstring & glute engagement.',
      });
      exercises.push({
        id: 'sw-ex-5',
        name: isBwOnly ? 'Hanging Knee Raises & Hollow Body Rocks' : 'Heavy Farmers Carry or Kettlebell March',
        muscleGroup: 'Core',
        type: isBwOnly ? 'strength' : 'cardio',
        format: 'straight',
        defaultSets: 3,
        targetReps: isBwOnly ? '15 reps' : '50 yds',
        restPeriodSeconds: 45,
        targetRpe: 8,
        notes: 'High-tension combat core brace.',
      });
    }

    if (duration >= 45) {
      exercises.push(
        isBwOnly
          ? {
              id: 'sw-ex-6',
              name: 'Pike Push-Ups + Prone Y-T-W Scapular Raises Superset',
              muscleGroup: 'Shoulders',
              type: 'superset',
              format: 'superset',
              supersetExercises: [
                { name: 'Pike Push-Ups', targetReps: '10-12 reps', muscleGroup: 'Shoulders' },
                { name: 'Prone Y-T-W Scapular Raises', targetReps: '12-15 reps', muscleGroup: 'Back' },
              ],
              defaultSets: 3,
              targetReps: '10-12 / 12-15',
              restPeriodSeconds: 45,
              targetRpe: 8,
              notes: '100% bodyweight shoulder stability and upper-back posture.',
            }
          : {
              id: 'sw-ex-6',
              name: 'Standing DB Lateral Raises + Face Pulls Superset',
              muscleGroup: 'Shoulders',
              type: 'superset',
              format: 'superset',
              supersetExercises: [
                { name: 'Standing DB Lateral Raises', targetReps: '12-15 reps', muscleGroup: 'Shoulders' },
                { name: 'Face Pulls (Band or Cable)', targetReps: '15-20 reps', muscleGroup: 'Back' },
              ],
              defaultSets: 3,
              targetReps: '12-15 / 15-20',
              restPeriodSeconds: 45,
              targetRpe: 8,
              notes: 'Shoulder stability and upper armor definition.',
            }
      );
    }
  }

  const bannedRules = extractBannedMovements(
    [params.customPrompt || '', params.injuryNotes || '', ...(params.injuries || [])].join(' '),
    params.injuries || []
  );

  // Handle explicit cardio / running preference in local fallback
  if (params.cardioPreference === 'running') {
    const distText = params.runningDistancePreference || '1.5 Miles';
    exercises.push({
      id: `sw-cardio-${Date.now()}`,
      name: `Tactical Aerobic Run (${distText})`,
      muscleGroup: 'Full Body',
      type: 'cardio',
      defaultSets: 1,
      targetReps: distText,
      restPeriodSeconds: 0,
      targetRpe: 7,
      notes: 'Zone 2 aerobic endurance run. Builds combat stamina, cardiac stroke volume, and rapid pulse recovery.',
    });
    title += ' + Tactical Run';
    category = 'Hybrid';
  } else if (params.cardioPreference === 'cardio_circuits') {
    const effectiveCircuitPref = isBwOnly
      ? 'Calisthenics'
      : isDbOnly
      ? 'Full Body Density'
      : isKbOnly
      ? 'Full Body'
      : params.cardioCircuitType;
    const circuitEx = getDistinctCircuitForDay(0, effectiveCircuitPref, bannedRules);
    exercises.push(circuitEx as any);
    title += ' + Cardio Circuit';
    category = 'Hybrid';
  } else if (params.cardioPreference === 'hybrid') {
    exercises.push({
      id: `sw-cardio-1-${Date.now()}`,
      name: `Combat Sprint Repeats (400m x 4)`,
      muscleGroup: 'Full Body',
      type: 'cardio',
      defaultSets: 4,
      targetReps: '400m @ 85% sprint',
      restPeriodSeconds: 90,
      targetRpe: 9,
      notes: 'Explosive acceleration and anaerobic threshold pacing.',
    });
    const effectiveCircuitPref = isBwOnly
      ? 'Calisthenics'
      : isDbOnly
      ? 'Full Body Density'
      : isKbOnly
      ? 'Full Body'
      : params.cardioCircuitType;
    const circuitEx = getDistinctCircuitForDay(1, effectiveCircuitPref, bannedRules);
    exercises.push(circuitEx as any);
    title += ' + Hybrid Run & Circuit';
    category = 'Hybrid';
  }

  const programId = `ai-single-${Date.now().toString(36)}`;
  const equipmentCleaned = enforceEquipmentModeOnExercises(exercises, equipmentMode);
  const sanitizedExercises = sanitizeExerciseList(equipmentCleaned, bannedRules);

  const equipmentSummaryLabel = isBwOnly
    ? 'Bodyweight Only (Zero Weighted Equipment)'
    : isDbOnly
    ? 'Dumbbells Only'
    : isKbOnly
    ? 'Kettlebells Only'
    : (params.equipment || []).join(', ') || 'Standard gear';

  return {
    id: programId,
    title,
    subtitle,
    category,
    frequency: 'Single Day Session',
    estimatedDurationMinutes: duration,
    description: `A custom-engineered on-demand single-day session designed around: ${params.workoutType}. Calibrated for ${duration} minutes with equipment: ${equipmentSummaryLabel}. Intensity targeted at ${params.intensity || 'High'}.`,
    recommendedWarmupId,
    exercises: sanitizedExercises as any,
  };
}

export async function generateSingleDayWorkoutClient(
  params: SingleDayWorkoutRequest
): Promise<WorkoutProgram> {
  const equipmentMode = resolveSingleWorkoutEquipmentMode(params);
  const lockedEquipment =
    equipmentMode === 'bw_only'
      ? ['Bodyweight & Pull-Up Bar Only']
      : equipmentMode === 'db_only'
      ? ['Dumbbells Only']
      : equipmentMode === 'kb_only'
      ? ['Kettlebells Only']
      : params.equipment;
  const effectiveParams: SingleDayWorkoutRequest = {
    ...params,
    equipment: lockedEquipment,
  };

  try {
    const response = await fetch('/api/gemini/generate-single-workout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(effectiveParams),
    });

    if (response.ok) {
      const result = await response.json();
      if (result && result.data && Array.isArray(result.data.exercises) && result.data.exercises.length > 0) {
        const sanitizedExercises = result.data.exercises.map((ex: any) => {
          const raw = parseInt(String(ex.restPeriodSeconds), 10);
          const resolvedFormat = getExerciseFormat(ex);
          const looksTimedByNameOrReps =
            resolvedFormat === 'straight' &&
            isExerciseTimed(ex.name || '', ex.type === 'cardio' ? undefined : ex.type, ex.targetReps);
          const isExplicitCardio =
            ex.type === 'cardio' &&
            (looksTimedByNameOrReps || !/\breps?\b/i.test(String(ex.targetReps || '')));
          const normalizedType =
            resolvedFormat !== 'straight'
              ? resolvedFormat
              : isExplicitCardio || looksTimedByNameOrReps
              ? 'cardio'
              : 'strength';

          return {
            ...ex,
            format: resolvedFormat,
            type: normalizedType,
            restPeriodSeconds: !isNaN(raw) && raw >= 0 ? raw : 60,
          };
        });
        const equipmentEnforced = enforceEquipmentModeOnExercises(sanitizedExercises, equipmentMode);
        return {
          ...result.data,
          exercises: equipmentEnforced,
        } as WorkoutProgram;
      }
    } else {
      console.warn('[AIWorkoutService] Server responded with status:', response.status);
    }
  } catch (err) {
    console.warn('[AIWorkoutService] Server API unreachable, building local session:', err);
  }

  // Graceful client fallback
  return buildLocalSingleWorkout(effectiveParams);
}

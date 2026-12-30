import { QuestionnaireAnswers, ProgramKey } from '../types';
import { Level, Track } from '../types/programFamilies';

export interface AbilityBenchmarkOption<T> {
  id: T;
  label: string;
  sublabel: string;
  score: number;
}

export interface GoalOptionItem {
  id: QuestionnaireAnswers['primaryGoalCategory'];
  label: string;
  badge: string;
  description: string;
  preferredProgram: ProgramKey;
  tracks: Track[];
}

export const PAT_PREPARATION_OPTIONS = [
  {
    id: 'yes_upcoming_pat' as const,
    label: 'YES — Preparing for Military PT Test (AFT / PFT / CFT) or Selection',
    badge: 'Triggers Universal Military PT Protocol',
    description:
      'Directly matches you to military PT & selection preparation (2-mile / 1.5-mile run, 300m–400m sprint shuttle, push-ups/HRP, 180 lb casualty drag, and obstacle conditioning).',
  },
  {
    id: 'no_general_tactical' as const,
    label: 'NO — General Combat Readiness, Strength Armor & Hypertrophy',
    badge: 'Comprehensive Military Track',
    description:
      'Customized based on your ability level, equipment access, and primary military performance goal.',
  },
];

export const LEO_PAT_PREPARATION_OPTIONS = [
  {
    id: 'yes_upcoming_pat' as const,
    label: 'YES — Preparing for Police Academy, POPAT / PAT, or SWAT Selection',
    badge: 'Academy & Duty Test Focus',
    description:
      'Prioritizes 1.5-mile / 2,400m pursuit run pace, obstacle/vault readiness, dummy drag strength, and timed push-up/pull-up benchmarks.',
  },
  {
    id: 'no_general_tactical' as const,
    label: 'NO — On-Duty Strength, Back Health & Shift Resilience',
    badge: 'Patrol & Shift Readiness',
    description:
      'Balances 3–4 weekly runs, lower-back core stiffness, grappling grip strength, and shift-work recovery rules.',
  },
];

export function getPatPrepOptionsForTrack(track: Track) {
  if (track === 'law_enforcement') return LEO_PAT_PREPARATION_OPTIONS;
  return PAT_PREPARATION_OPTIONS;
}

export const PUSH_UP_OPTIONS: AbilityBenchmarkOption<QuestionnaireAnswers['pushUpScore']>[] = [
  {
    id: 'under_15',
    label: 'Under 15 Reps',
    sublabel: 'Building foundational pushing mechanics and joint stability',
    score: 1,
  },
  {
    id: '15_to_30',
    label: '15 – 30 Reps',
    sublabel: 'Solid base; building reliable upper-body strength endurance',
    score: 2,
  },
  {
    id: '30_to_50',
    label: '30 – 50 Reps',
    sublabel: 'Strong pressing stamina meeting competitive fitness standards',
    score: 3,
  },
  {
    id: 'over_50',
    label: '50+ Reps Unbroken',
    sublabel: 'High-density upper-body endurance and top-tier work capacity',
    score: 4,
  },
];

export const PULL_UP_OPTIONS: AbilityBenchmarkOption<QuestionnaireAnswers['pullUpScore']>[] = [
  {
    id: 'zero',
    label: '0 Strict Reps',
    sublabel: 'Requires eccentric hangs, lat pull-downs, and inverted rows',
    score: 1,
  },
  {
    id: '1_to_5',
    label: '1 – 5 Strict Reps',
    sublabel: 'Developing relative bodyweight strength and scapular control',
    score: 2,
  },
  {
    id: '6_to_12',
    label: '6 – 12 Strict Reps',
    sublabel: 'Strong pulling strength for climbing, grappling, and obstacle clearance',
    score: 3,
  },
  {
    id: 'over_12',
    label: '12+ Strict Reps',
    sublabel: 'Advanced upper-back strength; ready for weighted pull-up progressions',
    score: 4,
  },
];

export const AEROBIC_OPTIONS: AbilityBenchmarkOption<QuestionnaireAnswers['aerobicScore']>[] = [
  {
    id: 'under_1_mile',
    label: 'Cannot run 1 continuous mile',
    sublabel: 'Aerobic base building needed; walk/jog and Zone 2 heart rate protocols',
    score: 1,
  },
  {
    id: '13_to_16_min',
    label: '1.5–2.0 Miles in Entry Passing Range (8:30–10:30/mi)',
    sublabel: 'Developing aerobic base; needs steady threshold expansion',
    score: 2,
  },
  {
    id: '10_30_to_13_min',
    label: '1.5 Mi 10:30–13:00 / 2.0 Mi 14:00–17:00',
    sublabel: 'Capable operational pace and sustainable aerobic threshold',
    score: 3,
  },
  {
    id: 'sub_10_30',
    label: '1.5 Mi Sub-10:30 / 2.0 Mi Sub-14:00 (Elite)',
    sublabel: 'High-level endurance, superior VO2 max and rapid heart-rate recovery',
    score: 4,
  },
];

export const EQUIPMENT_OPTIONS = [
  {
    id: 'single_db_cable' as const,
    label: '1 Adjustable Dumbbell (up to 20 lbs), Single-Stack Cable & Bodyweight',
    sublabel:
      'Minimalist setup: 1 adjustable DB (≤20 lbs), single-stack cable machine, and bodyweight only',
  },
  {
    id: 'bodyweight_dumbbells' as const,
    label: 'Dumbbells & Calisthenics Only',
    sublabel:
      'Home gym, barracks, patrol station, or minimal equipment (dumbbells, bench, pull-up bar)',
  },
  {
    id: 'basic_station_gym' as const,
    label: 'Basic Gym (Dumbbells + Cable Machine)',
    sublabel: 'Dumbbells, single or dual cable stack, pull-up bar, and standard treadmill',
  },
  {
    id: 'full_tactical_gym' as const,
    label: 'Full Commercial / Base / Station Gym',
    sublabel:
      'Olympic barbells, squat racks, trap bars, dumbbells, turf, sleds, and cardio equipment',
  },
];

export const EXPERIENCE_OPTIONS = [
  {
    id: 'beginner' as const,
    level: 'beginner' as Level,
    label: 'Beginner (< 6 months)',
    sublabel: 'New to progressive overload and structured strength & conditioning',
  },
  {
    id: 'intermediate' as const,
    level: 'intermediate' as Level,
    label: 'Intermediate (6 mos – 2 yrs)',
    sublabel: 'Familiar with core compound lifts (squat, bench, deadlift, overhead press)',
  },
  {
    id: 'advanced_tactical' as const,
    level: 'advanced' as Level,
    label: 'Advanced (2+ yrs)',
    sublabel: 'Consistent training history; ready for higher volume, density, and peak loads',
  },
];

export const GOAL_OPTIONS: GoalOptionItem[] = [
  // ======================== MILITARY GOALS ========================
  {
    id: 'military_prep_foundation',
    label: '8-Week Military Prep Program (Strength + Time-Based Running)',
    badge: 'Foundation • 1 DB + Cable + Progressive Runs',
    description:
      '8-week strength and time-based running progression built for developing foundational push-up stamina, lower/upper strength, carries, and progressive easy, interval, and tempo runs.',
    preferredProgram: 'military_prep',
    tracks: ['military'],
  },
  {
    id: 'military_cut_recomp',
    label: '12-Week Military Cut & Recomposition Program (Dumbbell + Cable)',
    badge: 'Fat Loss & Muscle Definition • 30s Rest',
    description:
      '12-week 3-phase cutting and recomposition split (Foundation → Density Supersets → Recomposition Drop Sets & 20m EMOM) with strict 30-second rest and mandatory 3-round Ab Finisher.',
    preferredProgram: 'military_cut',
    tracks: ['military'],
  },
  {
    id: 'tactical_duty_readiness',
    label: 'Combat Readiness & Tactical Agility',
    badge: 'Military Agility & Combat Sprints',
    description:
      'Built for service members needing high-speed bounding sprints, combat durability, and fatigue resistance across extended field operations.',
    preferredProgram: 'apex_protocol',
    tracks: ['military'],
  },
  {
    id: 'muscle_armor_hypertrophy',
    label: '12-Week Military Tactical Bodybuilding Program',
    badge: 'Strength, Hypertrophy & Field Readiness',
    description:
      '12-week 7-Day Garrison Cycle periodization (Armor & Base → Power-Building → Peak & Combat Velocity) with daily 8-min DIME warm-ups, Unit PT Adjustment Rule, and FTX Protocol.',
    preferredProgram: 'tactical_hypertrophy',
    tracks: ['military'],
  },
  {
    id: 'complete_apex_peak',
    label: 'Military 52-Week Fitness & Readiness Program',
    badge: 'Comprehensive 52-Week Annual Engine',
    description:
      'Year-round military strength, running endurance, sprint speed, and combat readiness progression across 52 structured weeks.',
    preferredProgram: 'apex_protocol',
    tracks: ['military'],
  },
  {
    id: 'aft_specific_testing',
    label: 'Army Fitness Test (AFT) 8-Week Specific Program',
    badge: '5-Event AFT Peak (MDL • HRP • SDC • PLK • 2MR)',
    description:
      'Dedicated 8-week progression for the 5-event Army Fitness Test: 3RM Deadlift, 2-Min Hand-Release Push-Ups, 250m Sprint-Drag-Carry, Forearm Plank, and 2-Mile Run.',
    preferredProgram: 'aft_protocol',
    tracks: ['military'],
  },
  {
    id: 'universal_pat_testing',
    label: 'General Military PFT & Selection Readiness (PFT / CFT / PRT)',
    badge: 'Armed Forces PFT & Selection Standard',
    description:
      'General military physical fitness test & selection course preparation: 1.5–3 mile benchmark runs, 300m–400m shuttles, cadence push-ups, pull-ups, and 180 lb casualty drags.',
    preferredProgram: 'universal_pat',
    tracks: ['military'],
  },
  {
    id: 'station_db_minimal',
    label: "12-Week Military Express 30-Minute Dumbbell Program (Coach AJ's Preferred)",
    badge: 'Busy Schedule • Strictly 30 Mins/Day',
    description:
      "Coach AJ Risner's personal preferred program for a busy schedule: build strength, lean muscle, and running/rucking endurance in strictly 30 minutes a day using dumbbells, a bench, and a pull-up bar.",
    preferredProgram: 'hybrid_db',
    tracks: ['military'],
  },

  // ======================== LAW ENFORCEMENT GOALS ========================
  {
    id: 'leo_duty_readiness',
    label: 'Complete Law Enforcement 52-Week Duty Readiness',
    badge: 'Pursuit Speed • Use-of-Force • Back Health',
    description:
      'Year-round patrol and tactical law enforcement conditioning: combines 3–4 weekly runs with back-protective strength lifting, grappling grip work, and shift-work recovery rules.',
    preferredProgram: 'law_enforcement_52',
    tracks: ['law_enforcement'],
  },
  {
    id: 'leo_pat_academy',
    label: 'Police Academy / PAT / POPAT Readiness',
    badge: '1.5-Mi Run • Vault • Dummy Drag • Push/Pull',
    description:
      'Prepares recruits and officers for academy PT tests and department physical agility tests with progressive running, sprint mechanics, core stiffness, and upper/lower strength.',
    preferredProgram: 'law_enforcement_52',
    tracks: ['law_enforcement'],
  },
  {
    id: 'leo_shift_strength_back_health',
    label: 'Shift Resilience, Lower-Back Health & Grappling Strength',
    badge: 'Cruiser Posture • Core Stiffness • Grip Power',
    description:
      'Counters patrol-car hip tightness and 20–50 lb duty-belt lower-back fatigue with McGill core bracing, hip mobility, loaded carries, and suspect-control upper/lower strength.',
    preferredProgram: 'law_enforcement_52',
    tracks: ['law_enforcement'],
  },
  {
    id: 'leo_pursuit_speed_conditioning',
    label: 'Foot Pursuit Speed, Agility & Use-of-Force Conditioning',
    badge: 'Sprints • Threshold Runs • 60–90s Struggle Stamina',
    description:
      'Develops explosive first-step pursuit speed, sharp cone/agility cuts, and sustained 60–90 second anaerobic struggle stamina while maintaining a strong aerobic recovery base.',
    preferredProgram: 'law_enforcement_52',
    tracks: ['law_enforcement'],
  },

  // ======================== GENERAL ATHLETE GOALS ========================
  {
    id: 'general_hybrid_performance',
    label: 'Hybrid Strength & Running Performance',
    badge: 'Balanced Barbell Strength + Endurance Engine',
    description:
      'Build real compound strength (squat, bench, deadlift, pull-ups) alongside structured aerobic base, tempo, and interval running without sacrificing either quality.',
    preferredProgram: 'hybrid_protocol',
    tracks: ['general'],
  },
  {
    id: 'general_strength_muscle',
    label: '12-Week Military Muscle (6-Day Smart PPL)',
    badge: '30-Min Busy-Gym PPL × 2 • Non-Consecutive Cardio',
    description:
      'Build lean athletic muscle in 30-minute single-station Push/Pull/Legs sessions (6 days/week) paired with non-consecutive running (capped at 2 miles) and low-impact Zone 2 finishers.',
    preferredProgram: 'physique_athlete_ppl',
    tracks: ['general'],
  },
  {
    id: 'general_fat_loss_conditioning',
    label: 'Fat Loss, Conditioning & Body Recomposition',
    badge: 'Metabolic Work Capacity • Strength Retention',
    description:
      'Drop body fat while preserving lean muscle using full-body compound lifts, brisk rest pacing, and progressive aerobic/interval conditioning.',
    preferredProgram: 'hybrid_protocol',
    tracks: ['general'],
  },
  {
    id: 'general_beginner_foundation',
    label: 'Foundational Strength & Aerobic Base (Start Smart)',
    badge: 'Joint-Friendly • Technique & Stamina First',
    description:
      'Build rock-solid lifting mechanics, core stability, and comfortable continuous running stamina at a sustainable beginner-friendly pace.',
    preferredProgram: 'hybrid_protocol',
    tracks: ['general'],
  },

  // ======================== SHARED CUSTOM ADAPTER ========================
  {
    id: 'custom_ai_individualized',
    label: 'Custom Individualized Protocol (AI Program Adapter)',
    badge: '100% Bespoke • Injury & Schedule Tailored',
    description:
      'Adapt a training protocol around your exact equipment access, shift or work schedule, ability level, and specific joint or injury constraints.',
    preferredProgram: 'custom_ai',
    tracks: ['military', 'law_enforcement', 'general'],
  },
];

export function getGoalOptionsForTrack(track: Track): GoalOptionItem[] {
  return GOAL_OPTIONS.filter((g) => g.tracks.includes(track));
}

export function getDefaultGoalForTrack(track: Track): QuestionnaireAnswers['primaryGoalCategory'] {
  if (track === 'law_enforcement') return 'leo_duty_readiness';
  if (track === 'general') return 'general_hybrid_performance';
  return 'tactical_duty_readiness';
}

export function mapExperienceToLevel(
  exp: QuestionnaireAnswers['liftingExperience']
): Level {
  if (exp === 'beginner') return 'beginner';
  if (exp === 'advanced_tactical') return 'advanced';
  return 'intermediate';
}

export function mapLevelToExperience(
  level: Level
): QuestionnaireAnswers['liftingExperience'] {
  if (level === 'beginner') return 'beginner';
  if (level === 'advanced') return 'advanced_tactical';
  return 'intermediate';
}

export interface RecommendationResult {
  athleteTrack: Track;
  abilityLevel: Level;
  abilityScalingSummary: string;
  programKey: ProgramKey;
  programTitle: string;
  badge: string;
  durationText: string;
  weeklySplit: string;
  fitnessTier: QuestionnaireAnswers['fitnessTier'];
  startingWeek: number;
  startingPhaseTitle: string;
  primaryRationale: string;
  keyActionPoints: string[];
  equipmentNotice?: string;
}

function resolveAbilityAndTier(
  track: Track,
  answers: {
    abilityLevel?: Level;
    liftingExperience: QuestionnaireAnswers['liftingExperience'];
    pushUpScore: QuestionnaireAnswers['pushUpScore'];
    pullUpScore: QuestionnaireAnswers['pullUpScore'];
    aerobicScore: QuestionnaireAnswers['aerobicScore'];
  }
): {
  abilityLevel: Level;
  fitnessTier: QuestionnaireAnswers['fitnessTier'];
  benchmarkScore: number;
  abilityScalingSummary: string;
} {
  const pushScore = PUSH_UP_OPTIONS.find((o) => o.id === answers.pushUpScore)?.score || 2;
  const pullScore = PULL_UP_OPTIONS.find((o) => o.id === answers.pullUpScore)?.score || 2;
  const runScore = AEROBIC_OPTIONS.find((o) => o.id === answers.aerobicScore)?.score || 2;
  const benchmarkScore = pushScore + pullScore + runScore; // 3 to 12

  const selectedLevel: Level =
    answers.abilityLevel || mapExperienceToLevel(answers.liftingExperience);

  // Blend stated ability level with physical capacity benchmarks so beginners are protected
  // and advanced athletes with high benchmarks unlock top-tier output.
  let abilityLevel: Level = selectedLevel;
  if (benchmarkScore <= 5 && selectedLevel !== 'advanced') {
    abilityLevel = 'beginner';
  } else if (benchmarkScore >= 10 && selectedLevel === 'advanced') {
    abilityLevel = 'advanced';
  } else if (selectedLevel === 'advanced' && benchmarkScore <= 5) {
    // Experienced lifter returning from layoff or low conditioning base → intermediate ramp
    abilityLevel = 'intermediate';
  }

  let fitnessTier: QuestionnaireAnswers['fitnessTier'];
  if (track === 'law_enforcement') {
    fitnessTier =
      abilityLevel === 'beginner'
        ? 'Academy Foundation'
        : abilityLevel === 'advanced'
        ? 'SWAT / Tactical Peak'
        : 'Patrol Operational';
  } else if (track === 'general') {
    fitnessTier =
      abilityLevel === 'beginner'
        ? 'Beginner Foundation'
        : abilityLevel === 'advanced'
        ? 'Advanced Performance'
        : 'Intermediate Athlete';
  } else {
    fitnessTier =
      abilityLevel === 'beginner'
        ? 'Recruit Foundation'
        : abilityLevel === 'advanced'
        ? 'Special Operations Tier'
        : 'Operational Service Member';
  }

  const abilityScalingSummary =
    abilityLevel === 'beginner'
      ? 'Beginner Scaling: Start at the bottom of prescribed set/rep ranges (EASY–MOD effort), focus on crisp form and Zone 2 aerobic base before adding load.'
      : abilityLevel === 'advanced'
      ? 'Advanced Scaling: Train toward the top of prescribed set/rep ranges (HARD effort), push progressive overload, and execute full conditioning targets.'
      : 'Intermediate Scaling: Follow standard double progression (Reps First → Weight Second → Sets Third) at MOD–HARD effort with full every-4th-week deloads.';

  return { abilityLevel, fitnessTier, benchmarkScore, abilityScalingSummary };
}

/**
 * Calculates athlete readiness tier and determines the exact recommended program
 * matching their track (Military / Law Enforcement / General Athlete),
 * ability level & physical benchmarks, equipment constraints, and primary goal.
 */
export function calculateProgramRecommendation(
  answers: Omit<
    QuestionnaireAnswers,
    | 'completedAt'
    | 'recommendedProgramKey'
    | 'recommendedProgramTitle'
    | 'recommendationReason'
    | 'recommendedStartingWeek'
    | 'fitnessTier'
  >
): RecommendationResult {
  const track: Track = answers.athleteTrack || 'military';
  const { abilityLevel, fitnessTier, benchmarkScore, abilityScalingSummary } =
    resolveAbilityAndTier(track, answers);

  const equipmentNoticeForSetup =
    answers.equipmentAccess === 'bodyweight_dumbbells'
      ? 'Engineered for dumbbells, bench, pull-up bar, and bodyweight calisthenics.'
      : answers.equipmentAccess === 'single_db_cable'
      ? 'Engineered for 1 adjustable dumbbell (≤20 lbs), single-stack cable machine, and bodyweight.'
      : answers.equipmentAccess === 'basic_station_gym'
      ? 'Engineered for dumbbells, cable stack, pull-up bar, and standard cardio equipment.'
      : 'Engineered for full commercial / base / station gym access.';

  // =========================================================================
  // 0. CUSTOM INDIVIDUALIZED AI ADAPTER (ANY TRACK)
  // =========================================================================
  if (answers.primaryGoalCategory === 'custom_ai_individualized') {
    const trackTitle =
      track === 'law_enforcement'
        ? 'Individualized Law Enforcement Protocol'
        : track === 'general'
        ? 'Individualized General Fitness Protocol'
        : 'Individualized Military Tactical Protocol';
    return {
      athleteTrack: track,
      abilityLevel,
      abilityScalingSummary,
      programKey: 'custom_ai',
      programTitle: trackTitle,
      badge: `Bespoke ${abilityLevel.toUpperCase()} Adaptation`,
      durationText: 'Custom Tailored Schedule',
      weeklySplit: `${answers.weeklyDays} Days / Week Custom Split`,
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle: `Week 1 (${abilityLevel.charAt(0).toUpperCase() + abilityLevel.slice(1)} Entry)`,
      primaryRationale: `Matched to your ${
        track === 'law_enforcement'
          ? 'Law Enforcement'
          : track === 'general'
          ? 'General Athlete'
          : 'Military'
      } track, ${abilityLevel} ability level, and request for 100% individualized programming around your schedule, equipment, and joint constraints.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Custom exercise swaps built around your exact equipment and joint limitations.',
        `Structured for ${answers.weeklyDays} training days per week with automatic rest-day spacing.`,
      ],
      equipmentNotice: equipmentNoticeForSetup,
    };
  }

  // =========================================================================
  // 1. LAW ENFORCEMENT TRACK (STRICTLY LAW ENFORCEMENT PROGRAMS ONLY)
  // =========================================================================
  if (track === 'law_enforcement') {
    const isAcademyPat =
      answers.preparingForPat === 'yes_upcoming_pat' ||
      answers.primaryGoalCategory === 'leo_pat_academy';
    const isBackHealth = answers.primaryGoalCategory === 'leo_shift_strength_back_health';
    const isPursuitSpeed = answers.primaryGoalCategory === 'leo_pursuit_speed_conditioning';

    const goalFocusLabel = isAcademyPat
      ? 'Academy & PAT Benchmark Focus'
      : isBackHealth
      ? 'Back Health, Grip & Shift Resilience Focus'
      : isPursuitSpeed
      ? 'Foot Pursuit Speed & Use-of-Force Conditioning Focus'
      : 'Full Duty Readiness & Year-Round Conditioning';

    const startingWeek = 1;
    const startingPhaseTitle =
      abilityLevel === 'beginner'
        ? 'Weeks 1–13 (Beginner Entry: 3 Sets • Bodyweight Runs • Back-Safe Core)'
        : abilityLevel === 'advanced'
        ? 'Weeks 1–13 (Advanced Output: Upper Set Range • Strong Pace Targets)'
        : 'Weeks 1–13 (Standard Duty Progression: 3–4 Sets • 4 Weekly Runs)';

    const primaryRationale = isAcademyPat
      ? `Matched to your Law Enforcement track, ${abilityLevel} ability level (${fitnessTier}), and Academy/PAT testing goal. Builds 2,400m (1.5-mile) run speed, push-up and pull-up endurance, barrier/sprint agility, and dummy-drag strength across progressive blocks with every-4th-week 40% deloads.`
      : isBackHealth
      ? `Matched to your Law Enforcement track, ${abilityLevel} ability level (${fitnessTier}), and lower-back/shift-resilience goal. Pairs McGill core bracing, hip decompression, and loaded carries with 3 strength days and 3–4 aerobic runs to counter cruiser sitting and 20–50 lb duty-gear load.`
      : isPursuitSpeed
      ? `Matched to your Law Enforcement track, ${abilityLevel} ability level (${fitnessTier}), and pursuit-speed/use-of-force goal. Combines Zone 2 aerobic base with tempo runs, 10m–40m sprint starts, hill sprints, sandbag/sled grappling work, and 4-round duty circuits.`
      : `Matched to your Law Enforcement track and ${abilityLevel} ability level (${fitnessTier}). Delivers complete year-round patrol readiness—balancing 3–4 weekly runs, back-protective compound lifting, grappling grip work, and shift-work fatigue adjustments.`;

    const keyActionPoints: string[] = [
      abilityScalingSummary,
      isAcademyPat
        ? 'Track benchmark checkpoints at Weeks 0, 13, 26, 39, and 52 (2,400m run, Back Squat/Deadlift, Bench/Push-Ups, Pull-Ups & 40m Sprint).'
        : 'Use the Shift-Work Rule after night or double shifts: cut accessory sets in half and swap hard intervals for a 20–30 min easy Zone 2 run/walk.',
      abilityLevel === 'beginner'
        ? 'Master bodyweight runs and parallel squat depth with a flat braced back before adding any 20–30 lb weighted vest.'
        : 'Follow strict progression (Reps First → Weight Second → Sets Third) and cut strength sets & run distance by 40% every 4th week (Deload).',
    ];

    return {
      athleteTrack: 'law_enforcement',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'law_enforcement_52',
      programTitle: 'Law Enforcement 52-Week Fitness & Readiness Program',
      badge: `Law Enforcement Track • ${goalFocusLabel}`,
      durationText: '52-Week Periodized Program (4%–10% Weekly Progression + Deloads)',
      weeklySplit:
        '5 Days/Wk: Lower + Run • Tempo/Cardio • Upper & Grip • Steady Run + Mobility • Speed/Use-of-Force (Days 6–7 Rest)',
      fitnessTier,
      startingWeek,
      startingPhaseTitle,
      primaryRationale,
      keyActionPoints,
      equipmentNotice:
        answers.equipmentAccess === 'single_db_cable' ||
        answers.equipmentAccess === 'bodyweight_dumbbells'
          ? 'Minimal equipment detected: use the in-workout Swap Exercise tool on barbell/sled movements to swap to Dumbbell/Bodyweight equivalents anytime.'
          : equipmentNoticeForSetup,
    };
  }

  // =========================================================================
  // 2. GENERAL ATHLETE TRACK (STRICTLY GENERAL FITNESS PROGRAMS ONLY)
  // =========================================================================
  if (track === 'general') {
    const isStrengthMuscle = answers.primaryGoalCategory === 'general_strength_muscle';
    const isFatLoss = answers.primaryGoalCategory === 'general_fat_loss_conditioning';
    const isBeginnerFoundation =
      answers.primaryGoalCategory === 'general_beginner_foundation' ||
      abilityLevel === 'beginner';

    if (isStrengthMuscle) {
      return {
        athleteTrack: 'general',
        abilityLevel,
        abilityScalingSummary,
        programKey: 'physique_athlete_ppl',
        programTitle: '12-Week Military Muscle',
        badge: 'General Fitness • Military Muscle PPL',
        durationText: '12-Week Master Program (3 Progressive Phases)',
        weeklySplit:
          '6 Days Smart PPL (Push/Pull/Legs × 2) • 30-Min Busy-Gym Sessions + Non-Consecutive Cardio',
        fitnessTier,
        startingWeek: 1,
        startingPhaseTitle:
          'Phase 1: Weeks 1–4 — Structural Accumulation (RIR 2–3 • Single-Station Supersets)',
        primaryRationale: `Matched to your General Athlete track, ${abilityLevel} ability level (${fitnessTier}), and lean muscle physique goal. Caps every lifting session at 20–22 minutes of single-station supersets plus an 8–10 minute cardio finisher (30 min total), placing runs on non-consecutive days (Days 1, 3, 5; max 2 miles) and low-impact Zone 2 bike/incline walks on Days 2, 4, and 6.`,
        keyActionPoints: [
          abilityScalingSummary,
          'Follow the 3-phase progression: Phase 1 Structural Accumulation (RIR 2–3), Phase 2 Mechanical Tension & Density (RIR 1–2), and Phase 3 Peak Refinement (RIR 0–1 + Rest-Pause on final B sets), with +LD load increases on Weeks 4, 8, and 12.',
          'Use the built-in joint-friendly Flex options (high-wide Leg Press, Step-Ups, Wall Sit/Bike, Incline Walk) whenever turf is busy or hip flexion feels tight.',
        ],
        equipmentNotice: equipmentNoticeForSetup,
      };
    }

    const goalBadge = isFatLoss
      ? 'Fat Loss & Conditioning Focus'
      : isBeginnerFoundation
      ? 'Beginner Foundation Scaling'
      : 'Hybrid Strength & Endurance';

    const startingPhaseTitle =
      abilityLevel === 'beginner'
        ? 'Phase 1 — Beginner Foundation (Technique, Lower Set Range & Zone 2 Walk/Jog)'
        : abilityLevel === 'advanced'
        ? 'Phase 1 — High-Output Hybrid Base (Full Compound Volume & Threshold Pacing)'
        : 'Phase 1 — Foundation (Aerobic Base & Progressive Compound Volume)';

    const primaryRationale = isFatLoss
      ? `Matched to your General Athlete track, ${abilityLevel} ability level (${fitnessTier}), and fat-loss & conditioning goal. Pairs full-body compound lifting to protect lean muscle with 2–3 weekly aerobic and interval sessions to drive sustainable body recomposition.`
      : isBeginnerFoundation
      ? `Matched to your General Athlete track and ${abilityLevel} ability level (${fitnessTier}). Starts with controlled compound lifting mechanics, core stability, and approachable Zone 2 aerobic progression so you build strength and stamina safely without early burnout.`
      : `Matched to your General Athlete track, ${abilityLevel} ability level (${fitnessTier}), and balanced hybrid performance goal. Develops heavy compound lifting alongside 5K/10K running stamina through structured linear overload.`;

    const keyActionPoints: string[] = [
      abilityScalingSummary,
      isFatLoss
        ? 'Keep rest periods crisp and pair your 4 strength sessions with 2–3 Zone 2 / interval cardio sessions to maximize caloric output while retaining strength.'
        : 'Build balanced strength and aerobic engine simultaneously: compound strength 4 days/week plus 2–3 structured aerobic & threshold runs.',
      answers.equipmentAccess === 'bodyweight_dumbbells' ||
      answers.equipmentAccess === 'single_db_cable'
        ? 'Minimal equipment note: use the in-workout Swap Exercise button whenever you want dumbbell or bodyweight alternatives for barbell movements.'
        : 'Also unlocks the General Strength & Conditioning Foundation starter sequence in your Program Library.',
    ];

    return {
      athleteTrack: 'general',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'hybrid_protocol',
      programTitle: 'The Tactical Standard 12-Week Hybrid Protocol',
      badge: `General Fitness • ${goalBadge}`,
      durationText: '12-Week Master Program (3 Progressive Phases)',
      weeklySplit:
        answers.weeklyDays <= 3
          ? '3–4 Days Compound Strength + 2 Aerobic Conditioning Sessions'
          : '4 Days Compound Strength + 2–3 Days Aerobic & Threshold Running',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle,
      primaryRationale,
      keyActionPoints,
      equipmentNotice: equipmentNoticeForSetup,
    };
  }

  // =========================================================================
  // 3. MILITARY TRACK (STRICTLY MILITARY PROGRAMS ONLY)
  // =========================================================================
  if (
    answers.primaryGoalCategory === 'military_prep_foundation' ||
    answers.equipmentAccess === 'single_db_cable'
  ) {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'military_prep',
      programTitle: '8-Week Military Prep Program',
      badge: `Military Track • ${abilityLevel === 'beginner' ? 'Beginner Foundation' : 'Strength + Time-Based Running'}`,
      durationText: '8-Week Progressive Program (4 Two-Week Run Blocks)',
      weeklySplit:
        '5–6 Days / Week: Lower + Push + Easy Run • Push-up Endurance + Core • Interval Run • Lower + Pull + Carry • Tempo or Long Run',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle:
        'Weeks 1–2: 15–20 Min Easy Run • 4×(1:30 Hard / 2:00 Easy) Intervals • 15m Tempo or 25–30m Long Run',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and minimalist prep goal. Combines structured lower/push/pull/carry strength and push-up density with progressive time-based running using 1 adjustable dumbbell (up to 20 lbs), a single-stack cable machine, and bodyweight.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Day 2 builds push-up stamina via a 10-minute Push-up Density block (5–8 reps every 30 sec) paired with Plank, Leg Raises, and Dead Bug.',
        'Time-based running progresses every 2 weeks across Easy Runs (15–20m → 30–35m), Intervals, and Tempo/Long Runs.',
      ],
      equipmentNotice:
        'Equipment: 1 adjustable dumbbell (up to 20 lbs), single-stack cable machine, bodyweight only.',
    };
  }

  if (answers.primaryGoalCategory === 'military_cut_recomp') {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'military_cut',
      programTitle: '12-Week Military Cut & Recomposition Program',
      badge: `Military Cut • ${abilityLevel.toUpperCase()} Recomposition`,
      durationText: '12-Week 3-Phase Program (Foundation • Density • Recomposition)',
      weeklySplit:
        '5 Days / Week: Push • Pull • Legs • Upper Hybrid • Conditioning + Core (Days 6–7 Rest)',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle:
        'Phase 1 — Foundation (Weeks 1–4): Straight Sets + 3-Round Ab Finisher Superset',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and fat-loss/recomposition goal. Progresses from Phase 1 Foundation into Phase 2 Density Supersets and Phase 3 Recomposition Drop Sets & 20-Min EMOM using Dumbbells and a Cable Machine.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Strict 30-second rest between all sets and ab rounds; maintain controlled tempo (2–3 sec eccentric, 1 sec concentric).',
        'Every training day concludes with the 3-Round Ab Finisher Superset: Cable Crunch x15 + Dumbbell Russian Twist x20 (each side).',
      ],
      equipmentNotice: 'Requires only Dumbbells and a Cable Machine.',
    };
  }

  if (answers.primaryGoalCategory === 'aft_specific_testing') {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'aft_protocol',
      programTitle: 'Army Fitness Test (AFT) 8-Week Specific Training Program',
      badge: `Official 5-Event AFT Peak • ${abilityLevel.toUpperCase()}`,
      durationText: '8-Week Periodized AFT Progression (4 Two-Week Blocks)',
      weeklySplit: '6 Days Event-Specific Strength, SDC & Run Intervals + Day 7 Rest',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle: 'Weeks 1–2: Event Technique, Base Strength & Aerobic Foundation',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and Army Fitness Test (AFT) goal. Progresses across 4 two-week blocks to peak your 3RM Deadlift, Hand-Release Push-Ups, 250m Sprint-Drag-Carry, Forearm Plank, and 2-Mile Run simultaneously.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Day 1 & Day 5 build 3RM Deadlift (MDL) and HRP stamina while protecting lower-back fatigue before runs.',
        'Week 7 Dress Rehearsal and Week 8 50% Taper guarantee peak freshness for your official Day 6 AFT Record Test.',
      ],
      equipmentNotice:
        'Hex/Trap Bar, 90-lb Sled, Pair of 40-lb Kettlebells, and 400m Running Track recommended.',
    };
  }

  if (
    answers.preparingForPat === 'yes_upcoming_pat' ||
    answers.primaryGoalCategory === 'universal_pat_testing'
  ) {
    if (
      abilityLevel === 'beginner' &&
      (benchmarkScore <= 5 ||
        answers.pushUpScore === 'under_15' ||
        answers.aerobicScore === 'under_1_mile')
    ) {
      return {
        athleteTrack: 'military',
        abilityLevel,
        abilityScalingSummary,
        programKey: 'military_prep',
        programTitle: '8-Week Military Prep Program',
        badge: 'Beginner PT Ramp • Strength + Time-Based Running',
        durationText: '8-Week Progressive Program (4 Two-Week Run Blocks)',
        weeklySplit:
          '5–6 Days / Week: Lower + Push + Easy Run • Push-up Endurance + Core • Interval Run • Lower + Pull + Carry • Tempo or Long Run',
        fitnessTier,
        startingWeek: 1,
        startingPhaseTitle:
          'Weeks 1–2: 15–20 Min Easy Run • 4×(1:30 Hard / 2:00 Easy) Intervals • 15m Tempo or 25–30m Long Run',
        primaryRationale: `Because you are preparing for a Military PT test at a Beginner baseline (${fitnessTier}), the 8-Week Military Prep Program is your smartest launch pad. It builds continuous running stamina and push-up density systematically before jumping into heavy shuttle/drag testing volume.`,
        keyActionPoints: [
          abilityScalingSummary,
          'Builds push-up volume systematically via 5×(max reps - 2) and a 10-minute Push-up Density block.',
          'Time-based running (EASY aerobic runs, MOD steady runs, HARD intervals) builds aerobic capacity safely at your current pace.',
        ],
        equipmentNotice:
          'Equipment: 1 adjustable dumbbell (up to 20 lbs), single-stack cable machine, bodyweight only.',
      };
    }

    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'universal_pat',
      programTitle: 'General Military PFT & Selection Readiness (PFT / CFT / PRT)',
      badge: `Armed Forces PFT & Selection • ${abilityLevel.toUpperCase()}`,
      durationText: '8-Week High-Stakes Military PFT & Speed Prep',
      weeklySplit:
        '5 Days Strength & Combat Conditioning + 1–2 Days 1.5–3 Mi & 300m Shuttles',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle: 'Weeks 1–8: Foundational Conditioning & PFT Benchmark Capacity',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and upcoming Military PT Test / Selection goal. Targets 1.5–3 mile run times, 300m–400m anaerobic shuttles, cadence push-ups, pull-ups, plank stamina, and 180 lb casualty drag power.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Cadence push-ups & strict pull-up progressions build unbreakable upper-body stamina under fatigue.',
        'Weekly 300m anaerobic sprint intervals and heavy casualty drags peak lactate threshold and grip drive.',
      ],
      equipmentNotice: 'Barbell, trap bar, pull-up bar, sled/turf, and running track recommended.',
    };
  }

  if (
    answers.equipmentAccess === 'bodyweight_dumbbells' ||
    answers.primaryGoalCategory === 'station_db_minimal'
  ) {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'hybrid_db',
      programTitle: "12-Week Military Express 30-Minute Dumbbell Program (Coach AJ's Preferred)",
      badge: `30-Min Express DB • ${abilityLevel.toUpperCase()}`,
      durationText: '12-Week Express Periodized Program (3 Phases • 30 Mins/Day)',
      weeklySplit:
        '6 Days / Week: 3 DB Antagonist Superset Days + 3 Cardio/Ruck Days + Day 7 Rest',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle: 'Phase 1 (Weeks 1–4): Foundation Strength, Muscle & Cardio Base',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and minimal-equipment / busy-schedule goal. Builds strength, lean muscle, and running/rucking endurance in strictly 30 minutes a day using only dumbbells, a bench, and a pull-up bar.`,
      keyActionPoints: [
        abilityScalingSummary,
        '3 Days Dumbbell Antagonist Supersets + 3 Days Running/Incline Rucking (400m/800m/Hill Sprints, Zone 2/Tempo, 20m Weighted Incline Ruck).',
        'Every 4th Week (Weeks 4, 8, and 12) cuts sets by 40%–50% to prevent burnout and peak your 2-Mile Run, Goblet Squat, DB Bench, and Pull-Ups.',
      ],
      equipmentNotice:
        'Requires only Dumbbells, a Bench, and a Pull-Up Bar (Barracks / Home / Deployment).',
    };
  }

  if (answers.primaryGoalCategory === 'muscle_armor_hypertrophy') {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'tactical_hypertrophy',
      programTitle: '12-Week Military Tactical Bodybuilding Program',
      badge: `Warfighter Hypertrophy • ${abilityLevel.toUpperCase()}`,
      durationText: '12-Week 3-Phase Tactical Mesocycle',
      weeklySplit:
        '7-Day Garrison Cycle: 4 Lift + Day 3 Speed/Bounding + Day 6 Ruck & Arm Pump + Day 7 Rest',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle:
        'Phase 1 (Weeks 1–4): Armor & Base (8–10 Main • 10–12 Acc • 3–4 Mi Ruck)',
      primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and muscle-armor hypertrophy goal. Progresses linearly from Armor & Base into Power-Building and Peak & Combat Velocity with built-in Unit PT and FTX/Range protocols.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Double Progression: +5 lbs upper / +10 lbs lower once hitting top reps with 1–2 RIR; Deloads at Weeks 4, 8, and 12.',
        'Unit PT & FTX Rules: Drop 1 lower accessory set after heavy (>3 mi) morning unit PT runs.',
      ],
      equipmentNotice: equipmentNoticeForSetup,
    };
  }

  // Beginner military fallback when general/combat readiness is chosen with low baseline
  if (
    abilityLevel === 'beginner' &&
    (answers.equipmentAccess === 'basic_station_gym' ||
      answers.pushUpScore === 'under_15' ||
      answers.aerobicScore === 'under_1_mile')
  ) {
    return {
      athleteTrack: 'military',
      abilityLevel,
      abilityScalingSummary,
      programKey: 'military_prep',
      programTitle: '8-Week Military Prep Program',
      badge: 'Recruit Foundation • Strength + Time-Based Running',
      durationText: '8-Week Progressive Program (4 Two-Week Run Blocks)',
      weeklySplit:
        '5–6 Days / Week: Lower + Push + Easy Run • Push-up Endurance + Core • Interval Run • Lower + Pull + Carry • Tempo or Long Run',
      fitnessTier,
      startingWeek: 1,
      startingPhaseTitle:
        'Weeks 1–2: 15–20 Min Easy Run • 4×(1:30 Hard / 2:00 Easy) Intervals • 15m Tempo or 25–30m Long Run',
      primaryRationale: `Recommended for your Military track and Beginner readiness tier (${fitnessTier}). Builds foundational push-up endurance, lower/upper strength, carries, and progressive time-based running over 8 weeks before advancing into higher-mileage barbell and heavy rucking protocols.`,
      keyActionPoints: [
        abilityScalingSummary,
        'Day 2 features a 10-minute Push-up Density block (5–8 reps every 30 sec) + Plank, Leg Raises, and Dead Bug.',
        'Time-based running scales progressively every 2 weeks across Easy, Interval, and Tempo/Long runs.',
      ],
      equipmentNotice:
        'Equipment: 1 adjustable dumbbell (up to 20 lbs), single-stack cable machine, bodyweight only.',
    };
  }

  // Default Military full-year readiness match (Intermediate & Advanced)
  return {
    athleteTrack: 'military',
    abilityLevel,
    abilityScalingSummary,
    programKey: 'apex_protocol',
    programTitle: 'Military 52-Week Fitness & Readiness Program',
    badge: `52-Week Armed Forces System • ${abilityLevel.toUpperCase()}`,
    durationText: '52-Week Periodized Protocol',
    weeklySplit: '7-Day Cycle: 3 Strength Days + 3–4 Runs/Progressive Rucks + Day 7 Rest',
    fitnessTier,
    startingWeek: 1,
    startingPhaseTitle:
      abilityLevel === 'advanced'
        ? 'Week 1 (Advanced Output): Aerobic Base, Barbell Strength & Progressive Rucking'
        : 'Week 1: Aerobic Base & Movement Foundation',
    primaryRationale: `Matched to your Military track, ${abilityLevel} ability level (${fitnessTier}), and comprehensive combat-readiness goal. Delivers complete 52-week military strength, running endurance, sprint speed, and progressive rucking with every-4th-week 40% deloads.`,
    keyActionPoints: [
      abilityScalingSummary,
      'Recommended 10-Minute DIME Warm-Up before every session to protect hips, knees, shoulders, and lower back.',
      'Intra-session Set 1 auto-pacing automatically recommends weights for all subsequent sets to maintain target effort.',
    ],
    equipmentNotice: equipmentNoticeForSetup,
  };
}

/**
 * Returns user-friendly summary of the questionnaire results
 */
export function formatQuestionnaireSummary(answers: QuestionnaireAnswers): string {
  const pushLabel =
    PUSH_UP_OPTIONS.find((o) => o.id === answers.pushUpScore)?.label || answers.pushUpScore;
  const pullLabel =
    PULL_UP_OPTIONS.find((o) => o.id === answers.pullUpScore)?.label || answers.pullUpScore;
  const runLabel =
    AEROBIC_OPTIONS.find((o) => o.id === answers.aerobicScore)?.label || answers.aerobicScore;
  const trackLabel =
    answers.athleteTrack === 'law_enforcement'
      ? 'Law Enforcement'
      : answers.athleteTrack === 'general'
      ? 'General Fitness'
      : 'Military';

  return `${trackLabel} • Push-ups: ${pushLabel} • Pull-ups: ${pullLabel} • Run: ${runLabel} • Tier: ${answers.fitnessTier}`;
}

import { ExerciseTemplate, OperationalCondition, WorkoutProgram, isContinuousRunOrRuckExercise, isIntervalRunExercise } from '../types';
import { ProtocolDay } from '../data/protocolData';
import { rpeToEffortTier, sanitizeEffortText } from './effortScale';

export interface OperationalConditionMeta {
  id: OperationalCondition;
  shortLabel: string;
  label: string;
  summary: string;
  ruleDetail: string;
}

export const OPERATIONAL_CONDITIONS: OperationalConditionMeta[] = [
  {
    id: 'garrison',
    shortLabel: 'Garrison (Full)',
    label: 'Standard Garrison',
    summary: 'Full prescribed volume, intensity, loads, and conditioning.',
    ruleDetail: 'Preserves exact master program prescription for both strength and cardio as written.',
  },
  {
    id: 'unit_pt_run',
    shortLabel: 'Unit PT Today',
    label: 'Unit PT Today (3+ Mi Run / Heavy PT)',
    summary: 'Trims strength sets ~25% @ MOD effort (-10% load) & scales cardio/intervals for recovery.',
    ruleDetail:
      'Unit PT Full-Day Rule: Trims working strength sets by ~25% and caps effort at MOD (~3 clean reps left, -10% load) to account for morning PT fatigue; skips redundant continuous runs or cuts sprint/track interval volume by 50% at controlled EASY–MOD effort.',
  },
  {
    id: 'ftx_low_sleep',
    shortLabel: 'FTX / Low Sleep',
    label: 'FTX / Low Sleep (<5h)',
    summary: 'Cuts strength & interval sets ~40-50%, caps effort at EASY–MOD (~3–4 clean reps left), 15-20m Zone 1-2 flush.',
    ruleDetail:
      'FTX / Low-Sleep Full-Day Protocol: Cuts strength and interval sets by 40–50%, lowers target effort to EASY–MOD (~3–4 clean reps left / -15% load) with +30s rest, and converts high-CNS cardio/runs into a 15–20 min low-impact Zone 1–2 recovery flush (<135 BPM).',
  },
  {
    id: 'austere_field',
    shortLabel: 'Austere / Field',
    label: 'Austere / Field Kit (Zero-Gym)',
    summary: 'Swaps gym lifts to ruck/sandbag/bodyweight (+density @ HARD effort) & track/treadmill cardio to field patrol.',
    ruleDetail:
      'Austere Field Full-Day Mode: Swaps barbell, dumbbell, cable, and machine lifts (including supersets) to ruck, sandbag, and bodyweight field equivalents at high density (HARD effort, 60–75s rest) and adapts track/treadmill cardio to unmarked field shuttles or outdoor patrol rucks.',
  },
];

function reduceSetsInPrescription(line: string, ratio: number, minSets = 1): string {
  // Matches patterns like "(4x8-10 each)", "(6-8x400m)", "4x8-10", "5x5", "3-4x10"
  return line.replace(/\b(\d+)(?:\s*[-–]\s*(\d+))?\s*(x|×)\s*/gi, (_match, s1, _s2, mult) => {
    const baseSets = parseInt(s1, 10);
    if (isNaN(baseSets) || baseSets <= 1) return _match;
    const reduced = Math.max(minSets, Math.round(baseSets * ratio));
    return `${reduced}${mult}`;
  });
}

function adjustIntensityTagsInStrengthLine(
  line: string,
  targetRpeLabel: string,
  extraRestNote?: string
): string {
  let updated = line
    .replace(/Challenging\s*RPE\s*[\d.]+/gi, targetRpeLabel)
    .replace(/Heavy\s*RPE\s*[\d.]+/gi, targetRpeLabel)
    .replace(/RPE\s*8(?:\.5)?(?:[-–]9(?:\.5)?)?/gi, targetRpeLabel)
    .replace(/All-Out\s*95%\s*effort/gi, `Controlled ${targetRpeLabel} effort`)
    .replace(/Hard\s*8[05]%\s*effort/gi, `Controlled ${targetRpeLabel} effort`);

  if (extraRestNote && /Rest:\s*(\d+)\s*s/i.test(updated)) {
    updated = updated.replace(/Rest:\s*(\d+)\s*s/i, (_m, secStr) => {
      const baseSec = parseInt(secStr, 10);
      if (isNaN(baseSec)) return _m;
      return `Rest: ${baseSec + 30}s`;
    });
  }
  return updated;
}

function isCardioOrIntervalLine(line: string): boolean {
  const withoutBrackets = line.replace(/\[.*?\]/g, '').trim();
  const lower = withoutBrackets.toLowerCase();
  // Never treat loaded sleds, med-ball chest passes, carries, planks, or lifts as running/cardio lines
  if (
    /\b(sled|prowler|med-?ball|medicine\s+ball|chest\s+pass|carry|farmer|suitcase|plank|deadlift|squat|press|lunge|step-up|pull-up|push-up|row\b(?!\s*erg)|curl|raise|bridge|thruster|swing)\b/i.test(
      lower
    )
  ) {
    return false;
  }
  return (
    isIntervalRunExercise(withoutBrackets, withoutBrackets) ||
    isContinuousRunOrRuckExercise(withoutBrackets, withoutBrackets) ||
    /\b(track\/treadmill repeats|track repeats|track intervals|run repeats|pace repeats|hill sprints|shuttle)\b/i.test(
      lower
    )
  );
}

function isRealRunString(runStr?: string): boolean {
  if (!runStr) return false;
  const lower = runStr.replace(/\[.*?\]/g, '').trim().toLowerCase();
  if (
    !lower ||
    lower === 'rest' ||
    lower.startsWith('rest ') ||
    lower.startsWith('rest/') ||
    lower.startsWith('rest /') ||
    lower.startsWith('rest -') ||
    lower.startsWith('rest —') ||
    lower.startsWith('rest:') ||
    lower.startsWith('none') ||
    lower.includes('complete rest') ||
    lower.includes('rest from running') ||
    lower.includes('no cardio') ||
    lower.includes('no separate run') ||
    lower.includes('included in session') ||
    lower.includes('cns recovery') ||
    lower === 'n/a'
  ) {
    return false;
  }
  return true;
}

function swapSingleMovementNameToAustere(name: string): string {
  const lower = name.toLowerCase();

  if (lower.includes('deadlift') || lower.includes('rdl') || lower.includes('sumo') || lower.includes('hip thrust')) {
    return 'Heavy Ruck / Sandbag Deadlift or Good Morning';
  }
  if (
    lower.includes('goblet squat') ||
    lower.includes('front squat') ||
    lower.includes('back squat') ||
    lower.includes('leg press') ||
    lower.includes('hack squat')
  ) {
    return 'Ruck-Loaded Tempo Squat (3-Sec Lowering)';
  }
  if (
    lower.includes('bulgarian split squat') ||
    lower.includes('reverse lunge') ||
    lower.includes('walking lunge') ||
    lower.includes('step-up')
  ) {
    return 'Ruck-Loaded Split Squat / Ammo-Can Step-Up';
  }
  if (lower.includes('glute bridge')) {
    return 'Ruck-on-Hips Glute Bridge';
  }
  if (lower.includes('box jump')) {
    return 'Explosive Ruck Squat Jumps (or Broad Jumps)';
  }
  if (
    lower.includes('bench press') ||
    (lower.includes('incline') && lower.includes('press')) ||
    lower.includes('floor press') ||
    lower.includes('chest press')
  ) {
    return 'Ruck-Weighted Deficit Hand-Release Push-Ups';
  }
  if (
    lower.includes('shoulder press') ||
    lower.includes('push press') ||
    lower.includes('overhead press') ||
    lower.includes('military press') ||
    lower.includes('thruster')
  ) {
    return 'Ruck / Sandbag Overhead Push Press (or Pike Push-Ups)';
  }
  if (lower.includes('pull-up') || lower.includes('chin-up') || lower.includes('lat pulldown')) {
    return 'Tactical Beam Pull-Ups or Heavy Ruck Bent-Over Rows';
  }
  if (
    lower.includes('row') &&
    (lower.includes('dumbbell') ||
      lower.includes('barbell') ||
      lower.includes('cable') ||
      lower.includes('chest-supported') ||
      lower.includes('seal') ||
      lower.includes('bird-dog'))
  ) {
    return 'Heavy Ruck / Sandbag Bent-Over Row';
  }
  if (lower.includes('swing')) {
    return 'Two-Hand Ruck / Sandbag Hip-Hinge Swings';
  }
  if (lower.includes('plank pull-through')) {
    return 'Ruck Plank Pull-Throughs';
  }
  if (lower.includes('weighted forearm plank')) {
    return 'Ruck-Loaded Forearm Plank (35 lb Pack)';
  }
  if (lower.includes('curl') && !lower.includes('leg curl') && !lower.includes('nordic') && !lower.includes('mcgill')) {
    return 'Ruck Top-Handle / Sandbag Biceps Curls';
  }
  if (lower.includes('tricep') || lower.includes('pushdown') || lower.includes('skullcrusher') || lower.includes('dip')) {
    return 'Ruck Overhead Triceps Extensions or Diamond Push-Ups';
  }
  if (lower.includes('lateral raise') || lower.includes('rear-delt') || lower.includes('rear delt') || lower.includes('face pull')) {
    return 'Ruck-Plate Lateral Raises & Prone Y-T-W Scapular Raises';
  }
  if (lower.includes('farmer') || lower.includes('suitcase carry') || lower.includes('front-rack carry') || lower.includes('carry')) {
    return 'Heavy Ruck / Dual Water-Can Tactical Carry (40m)';
  }
  if (lower.includes('leg curl') || lower.includes('hamstring')) {
    return 'Slick-Floor Boot Hamstring Sliders or Single-Leg Bridges';
  }
  if (lower.includes('sled')) {
    return 'Heavy Ruck Backward Drag / Buddy Drag (50m)';
  }
  return name;
}

function swapToAustereMovement(line: string): string {
  const lower = line.toLowerCase();
  if (lower.includes('complete rest')) {
    return line;
  }

  // Handle cardio/interval items inside day.strength — preserve distance/sets so interval & run logging stay intact
  if (isCardioOrIntervalLine(line)) {
    const cleanNoBrackets = line.replace(/\[.*?\]/g, '').trim();
    const setRepMatch = cleanNoBrackets.match(/\((\d+(?:\s*[-–]\s*\d+)?\s*[x×]\s*[^)]+)\)/i);
    const setRep = setRepMatch ? setRepMatch[1] : null;

    if (lower.includes('400m')) {
      return `Unmarked Field Patrol Shuttle Repeats (400m Equiv) (${setRep || '6x400m'}) [Austere Field Equivalent • HARD Effort • Rest: 60s walk]`;
    }
    if (lower.includes('800m')) {
      return `Unmarked Field Threshold Run Repeats (800m Equiv) (${setRep || '4x800m'}) [Austere Field Equivalent • HARD Effort • Rest: 90s walk]`;
    }
    if (lower.includes('1,000m') || lower.includes('1000m')) {
      return `Unmarked Field Threshold Run Repeats (1,000m Equiv) (${setRep || '3-4x1000m'}) [Austere Field Equivalent • HARD Effort • Rest: 120s walk]`;
    }
    if (
      lower.includes('hill sprints') ||
      lower.includes('100m') ||
      lower.includes('40m') ||
      lower.includes('200m') ||
      lower.includes('300m')
    ) {
      return `Field Combat Shuttle Sprints (Unmarked Flat Ground) (${setRep || '10x100m'}) [Austere Field Equivalent • HARD Effort • Rest: 50s walk]`;
    }
    if (lower.includes('incline') || lower.includes('treadmill') || lower.includes('ruck')) {
      return `Outdoor Field Patrol Ruck March (35–45 lb Field Pack) (${setRep || '1x1.5 miles'}) [Austere Field Equivalent • Brisk Patrol Pace • HARD Effort • Rest: 0s]`;
    }
    return `${cleanNoBrackets.replace(/\s*\(\d+[^)]*\)\s*$/, '').trim()} (Field Perimeter Route) (${setRep || '1x2.5 miles'}) [Austere Field Patrol Equivalent • MOD Effort • Rest: 0s]`;
  }

  // Handle 20-Minute Dumbbell Conditioning Circuit (AMRAP)
  if (lower.includes('conditioning circuit') && lower.includes('amrap')) {
    return '20-Minute Field Kit Combat Conditioning Circuit (AMRAP): 15 Ruck Hip-Hinge Swings + 10 Ruck Thrusters + 12 Hand-Release Push-Ups + 30m Heavy Ruck Front-Carry (5x1 full circuit) [Austere Field AMRAP • HARD Effort • Rest: 30s as needed]';
  }

  // Extract bracket notes and trailing set/rep parentheses if present
  const bracketMatches = line.match(/\[.*?\]/g) || [];
  const withoutBrackets = line.replace(/\[.*?\]/g, '').trim();

  // Check if this is a Superset line with " + "
  const prefixMatch = withoutBrackets.match(/^((?:.*?(?:Superset\s*\d+|Finisher\s*Pair|Core\s*Finisher|Carry\s*Finisher)[^:]*:\s*))/i);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  const bodyAfterPrefix = prefix ? withoutBrackets.slice(prefix.length).trim() : withoutBrackets;

  // Match trailing "(4x8-10 each)" etc.
  const trailingParensMatch = bodyAfterPrefix.match(/(\(\d+[^)]*\))\s*$/);
  const trailingSetRep = trailingParensMatch ? trailingParensMatch[1] : '';
  const movementCore = trailingParensMatch
    ? bodyAfterPrefix.slice(0, bodyAfterPrefix.length - trailingParensMatch[0].length).trim()
    : bodyAfterPrefix;

  if (movementCore.includes(' + ')) {
    const parts = movementCore.split(/\s+\+\s+/);
    const swappedParts = parts.map((p) => swapSingleMovementNameToAustere(p.trim()));
    const noteSuffix =
      bracketMatches.length > 0
        ? `${bracketMatches.join(' ').replace(/\]$/, ' • Austere Field Kit Swap: +2 Reps Density @ HARD]')}`
        : '[Austere Field Kit Swap: +2 Reps Density @ HARD • Rest: 60s]';
    return `${prefix}${swappedParts.join(' + ')} ${trailingSetRep} ${noteSuffix}`.replace(/\s+/g, ' ').trim();
  }

  const swappedSingle = swapSingleMovementNameToAustere(movementCore);
  if (swappedSingle !== movementCore) {
    const noteSuffix =
      bracketMatches.length > 0
        ? `${bracketMatches.join(' ').replace(/\]$/, ' • Austere Field Kit Swap: HARD]')}`
        : '[Austere Field Kit Swap: HARD • Rest: 60s]';
    return `${prefix}${swappedSingle} ${trailingSetRep} ${noteSuffix}`.replace(/\s+/g, ' ').trim();
  }

  return line;
}

function adaptCardioRunForCondition(
  runStr: string,
  paceStr: string,
  condition: OperationalCondition
): { run: string; pace: string; skipped: boolean } {
  if (!isRealRunString(runStr)) {
    return { run: runStr, pace: paceStr, skipped: false };
  }

  const isInterval = isIntervalRunExercise(runStr, paceStr);

  const cleanPaceStr = sanitizeEffortText(paceStr);
  if (condition === 'unit_pt_run') {
    return {
      run: '12–15 Min Easy Zone 1 Recovery Walk / Flush (Post-Unit PT) (1x1.0 mile)',
      pace: 'Unit PT Adjustment Active • EASY Recovery Flush (HR < 125 BPM)',
      skipped: false,
    };
  }

  if (condition === 'ftx_low_sleep') {
    return {
      run: '15–20 Min Easy Zone 1–2 Recovery Walk / Flush (1x1.25 miles)',
      pace: 'FTX Low-Sleep Effort Cap: Nasal Breathing • EASY Effort (HR < 135 BPM) to Protect CNS',
      skipped: false,
    };
  }

  if (condition === 'austere_field') {
    const lower = runStr.toLowerCase();
    if (isInterval) {
      if (lower.includes('400m')) {
        return {
          run: 'Unmarked Field Patrol Shuttle Repeats (400m Equiv) (6x400m)',
          pace: 'HARD Field Effort • 60 sec walk recovery on flat ground or dirt road',
          skipped: false,
        };
      }
      if (lower.includes('800m')) {
        return {
          run: 'Unmarked Field Threshold Run Repeats (800m Equiv) (4x800m)',
          pace: 'HARD Threshold Effort • 90 sec walk recovery',
          skipped: false,
        };
      }
      return {
        run: `${runStr} [Austere Field Shuttle / Dirt-Road Equivalent]`,
        pace: `${cleanPaceStr} • Executed on unmarked field course or perimeter road`,
        skipped: false,
      };
    }

    if (lower.includes('incline') || lower.includes('treadmill') || lower.includes('ruck')) {
      return {
        run: 'Outdoor Field Patrol Ruck March (35–45 lb Field Pack) (1x1.5 miles)',
        pace: 'Brisk Tactical Patrol Pace (15:00/mi • MOD–HARD Effort) on Field Terrain / Perimeter Route',
        skipped: false,
      };
    }

    return {
      run: `${runStr} (Field Perimeter / Unmarked Route)`,
      pace: `${cleanPaceStr} • Paced by Effort (MOD / Talk Test) on Field Terrain`,
      skipped: false,
    };
  }

  return { run: runStr, pace: cleanPaceStr, skipped: false };
}

export interface AdjustedProtocolDay extends ProtocolDay {
  operationalNote?: string;
  runSkippedByUnitPt?: boolean;
}

/**
 * Non-destructively transforms an entire ProtocolDay (both main strength program AND cardio/conditioning,
 * adjusting both volume and intensity) for display on WorkoutsTab according to the active Operational Condition.
 */
export function applyOperationalConditionToDay(
  day: ProtocolDay,
  condition: OperationalCondition
): AdjustedProtocolDay {
  if (condition === 'garrison') {
    return day;
  }

  const isRest =
    day.focus.toLowerCase().includes('rest') &&
    (!day.strength || day.strength.every((s) => s.toLowerCase().includes('rest'))) &&
    !isRealRunString(day.run);

  if (isRest) {
    return day;
  }

  if (condition === 'unit_pt_run') {
    let addedUnitPtRecoveryWalk = false;
    const adjustedStrength: string[] = [];
    for (const line of day.strength) {
      if (line.toLowerCase().includes('complete rest')) {
        adjustedStrength.push(line);
        continue;
      }

      // Replace running/interval blocks in place with a single Post-Unit PT Recovery Walk/Flush (1x1.0 mile) so old running reps are never kept or duplicated
      if (isCardioOrIntervalLine(line)) {
        if (!addedUnitPtRecoveryWalk) {
          addedUnitPtRecoveryWalk = true;
          adjustedStrength.push(
            '12–15 Min Easy Zone 1 Recovery Walk / Flush (Post-Unit PT) (1x1.0 mile) [Unit PT Adjustment: Morning PT Covered Primary Run • EASY Recovery Flush (HR < 125 BPM) • Rest: 0s]'
          );
        }
        continue;
      }

      // Strength / Superset movement: reduce volume by ~25% (e.g., 4x -> 3x, 3x -> 2x) and cap effort at MOD (-10% load)
      const reducedSets = reduceSetsInPrescription(line, 0.75, 2);
      const tonedIntensity = adjustIntensityTagsInStrengthLine(reducedSets, 'MOD Effort (~3 clean reps left)');
      adjustedStrength.push(`${tonedIntensity} [Unit PT Adjust: -25% Sets • Cap @ MOD / -10% Load]`);
    }

    const adaptedCardio = adaptCardioRunForCondition(day.run, day.pace, 'unit_pt_run');

    return {
      ...day,
      focus: `${day.focus} [Unit PT Adjusted]`,
      strength: adjustedStrength,
      run: adaptedCardio.run,
      pace: adaptedCardio.pace,
      runSkippedByUnitPt: adaptedCardio.skipped,
      operationalNote:
        'Unit PT Full-Day Adjustment Active: Strength volume trimmed ~25% and effort capped at MOD (~3 clean reps left, -10% load); programmed running replaced in place with a loggable 1.0-mile Zone 1 recovery walk/flush.',
    };
  }

  if (condition === 'ftx_low_sleep') {
    let addedFtxRecoveryWalk = false;
    const adjustedStrength: string[] = [];
    day.strength.forEach((line, index) => {
      if (line.toLowerCase().includes('complete rest')) {
        adjustedStrength.push(line);
        return;
      }

      // Replace running/interval blocks in place with a single loggable 1.25-mile Zone 1-2 Recovery Walk/Flush so old running reps are never kept or duplicated
      if (isCardioOrIntervalLine(line)) {
        if (!addedFtxRecoveryWalk) {
          addedFtxRecoveryWalk = true;
          adjustedStrength.push(
            '15–20 Min Easy Zone 1–2 Recovery Walk / Flush (1x1.25 miles) [FTX Low-Sleep Recovery Flush: Nasal Breathing • EASY Effort (HR < 135 BPM) to Protect CNS • Rest: 0s]'
          );
        }
        return;
      }

      // Cut sets by 40-50%, lower effort to EASY-MOD (~3-4 clean reps left / -15% load), and add +30s rest
      const ratio = index === 0 ? 0.6 : 0.5;
      const cappedSets = reduceSetsInPrescription(line, ratio, 2);
      const toned = adjustIntensityTagsInStrengthLine(cappedSets, 'MOD Effort (~3 clean reps left)', '+30s');
      adjustedStrength.push(`${toned} [FTX Low-Sleep: -45% Volume • EASY–MOD (~80% Load) • +30s Rest]`);
    });

    const adaptedCardio = adaptCardioRunForCondition(day.run, day.pace, 'ftx_low_sleep');

    return {
      ...day,
      focus: `${day.focus} [FTX / Low-Sleep Adjusted]`,
      strength: adjustedStrength,
      run: adaptedCardio.run,
      pace: adaptedCardio.pace,
      operationalNote:
        'FTX / Low-Sleep (<5h) Full-Day Protocol Active: Strength sets cut ~40–50%, effort capped at EASY–MOD (~3–4 clean reps left / -15% load) with +30s rest, and running replaced in place with a loggable 1.25-mile Zone 1–2 recovery flush (<135 BPM).',
    };
  }

  if (condition === 'austere_field') {
    const austereStrength = day.strength.map((line) => swapToAustereMovement(line));
    const adaptedCardio = adaptCardioRunForCondition(day.run, day.pace, 'austere_field');

    return {
      ...day,
      focus: `${day.focus} [Austere Field Kit]`,
      strength: austereStrength,
      run: adaptedCardio.run,
      pace: adaptedCardio.pace,
      operationalNote:
        'Austere / Field Kit Full-Day Mode Active: Gym lifts and supersets swapped to ruck, sandbag, and bodyweight field equivalents (+2 rep density @ HARD effort), and track/treadmill cardio converted in place to unmarked field shuttles or outdoor patrol rucks.',
    };
  }

  return day;
}

/**
 * Applies the selected Operational Condition across an array of ExerciseTemplates
 * (adjusting both strength and cardio exercises for both volume and intensity).
 * Used for both live launched workouts and Adapted Master Program schedule cards.
 */
export function applyOperationalConditionToExercises(
  exercises: ExerciseTemplate[],
  condition: OperationalCondition
): ExerciseTemplate[] {
  if (condition === 'garrison' || !exercises || exercises.length === 0) {
    return exercises;
  }

  if (condition === 'unit_pt_run') {
    return exercises.map((ex) => {
      const isCardio =
        ex.type === 'cardio' ||
        isContinuousRunOrRuckExercise(ex.name, ex.targetReps, ex.type) ||
        isIntervalRunExercise(ex.name, ex.targetReps);

      if (isCardio) {
        return {
          ...ex,
          name: '12–15 Min Easy Zone 1 Recovery Walk / Flush (Post-Unit PT)',
          type: 'cardio',
          defaultSets: 1,
          targetReps: '1.0 mile',
          distance_miles: 1.0,
          targetRpe: 3,
          restPeriodSeconds: 0,
          pace: 'Easy Zone 1 Recovery Walk (EASY • HR < 125 BPM)',
          originalExerciseName: ex.originalExerciseName || ex.name,
          scalingNote: 'Unit PT: Replaced Run with 1.0 Mi Recovery Walk',
          notes: 'Morning Unit PT covered primary running volume. Log distance & time for your 12–15 min recovery flush walk.',
        };
      }

      // Strength / Superset / Circuit exercise: reduce sets ~25% and cap effort at MOD (-10% load)
      const nextSets = ex.defaultSets > 2 ? Math.max(2, Math.round(ex.defaultSets * 0.75)) : ex.defaultSets;
      const nextWeight = ex.weight_lbs ? Math.max(5, Math.round((ex.weight_lbs * 0.9) / 2.5) * 2.5) : ex.weight_lbs;
      const nextRpe = Math.min(ex.targetRpe || 8, 7.5);
      const nextEffortLabel = rpeToEffortTier(nextRpe);

      return {
        ...ex,
        defaultSets: nextSets,
        targetRpe: nextRpe,
        weight_lbs: nextWeight,
        restPeriodSeconds: (ex.restPeriodSeconds || 60) + 15,
        scalingNote: `Unit PT: ${nextSets} sets @ ${nextEffortLabel} (-10% load)`,
        notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}Unit PT Adjustment: Volume trimmed to ${nextSets} sets & effort capped at ${nextEffortLabel} (~3 clean reps left, -10% load).`,
      };
    });
  }

  if (condition === 'ftx_low_sleep') {
    return exercises.map((ex, idx) => {
      const isCardio =
        ex.type === 'cardio' ||
        isContinuousRunOrRuckExercise(ex.name, ex.targetReps, ex.type) ||
        isIntervalRunExercise(ex.name, ex.targetReps);

      if (isCardio) {
        return {
          ...ex,
          name: '15–20 Min Easy Zone 1–2 Recovery Walk / Flush',
          type: 'cardio',
          defaultSets: 1,
          targetReps: '1.25 miles',
          distance_miles: 1.25,
          targetRpe: 3.5,
          restPeriodSeconds: 0,
          pace: 'Zone 1–2 Nasal Recovery (<135 BPM • EASY Effort)',
          originalExerciseName: ex.originalExerciseName || ex.name,
          scalingNote: 'FTX: Replaced Run with 1.25 Mi Zone 1-2 Flush',
          notes: 'FTX / Low-Sleep (<5h) Adjustment: High-CNS running replaced in place with a loggable 1.25-mile low-impact Zone 1–2 recovery flush.',
        };
      }

      const ratio = idx === 0 ? 0.6 : 0.5;
      const nextSets = ex.defaultSets > 1 ? Math.max(2, Math.round(ex.defaultSets * ratio)) : 1;
      const nextWeight = ex.weight_lbs ? Math.max(5, Math.round((ex.weight_lbs * 0.85) / 2.5) * 2.5) : ex.weight_lbs;
      const nextRpe = Math.min(ex.targetRpe || 7, 6.5);
      const nextEffortLabel = rpeToEffortTier(nextRpe);

      return {
        ...ex,
        defaultSets: nextSets,
        targetRpe: nextRpe,
        weight_lbs: nextWeight,
        restPeriodSeconds: (ex.restPeriodSeconds || 60) + 30,
        scalingNote: `FTX: ${nextSets} sets @ ${nextEffortLabel} (~3–4 reps left / -15% load)`,
        notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}FTX / Low-Sleep Cap: Volume cut to ${nextSets} sets, keep effort ${nextEffortLabel} (~80–85% load), +30s rest.`,
      };
    });
  }

  if (condition === 'austere_field') {
    return exercises.map((ex) => {
      const isCardio =
        ex.type === 'cardio' ||
        isContinuousRunOrRuckExercise(ex.name, ex.targetReps, ex.type) ||
        isIntervalRunExercise(ex.name, ex.targetReps);

      if (isCardio) {
        if (isIntervalRunExercise(ex.name, ex.targetReps)) {
          return {
            ...ex,
            name: `${ex.name.replace(/Track\/Treadmill/gi, 'Unmarked Field Shuttle')} (Field Course)`,
            type: 'cardio',
            targetRpe: 8,
            pace: `${ex.pace ? sanitizeEffortText(ex.pace) : 'HARD Field Effort'} • Unmarked Field Shuttle / Perimeter Course`,
            originalExerciseName: ex.originalExerciseName || ex.name,
            scalingNote: 'Austere Field: Unmarked Shuttle Course @ HARD',
            notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}Austere Field Cardio: Execute repeats as timed hard shuttles on flat dirt road or field perimeter; log distance & split time.`,
          };
        }

        const lower = ex.name.toLowerCase();
        if (lower.includes('incline') || lower.includes('treadmill') || lower.includes('ruck')) {
          return {
            ...ex,
            name: 'Outdoor Field Patrol Ruck March (35–45 lb Field Pack)',
            type: 'cardio',
            defaultSets: 1,
            targetReps: ex.targetReps || '1.5 miles',
            distance_miles: ex.distance_miles || 1.5,
            targetRpe: 8,
            pace: 'Brisk Patrol Pace (~15:00/mi • HARD Effort) on Field Terrain',
            originalExerciseName: ex.originalExerciseName || ex.name,
            scalingNote: 'Austere Field: Outdoor Field Patrol Ruck',
            notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}Austere Field Swap: Replaced incline treadmill with outdoor field patrol ruck march.`,
          };
        }

        return {
          ...ex,
          name: `${ex.name} (Field Perimeter Route)`,
          type: 'cardio',
          targetRpe: ex.targetRpe || 7.5,
          pace: `${ex.pace ? sanitizeEffortText(ex.pace) : 'Conversational Pace'} • Field Terrain Effort`,
          originalExerciseName: ex.originalExerciseName || ex.name,
          scalingNote: 'Austere Field: Unmarked Perimeter Route',
        };
      }

      // If it's a superset with supersetExercises, swap each sub-movement to its field equivalent
      if (ex.supersetExercises && ex.supersetExercises.length > 0) {
        const swappedSub = ex.supersetExercises.map((sub) => ({
          ...sub,
          name: swapSingleMovementNameToAustere(sub.name),
        }));
        const swappedTitle = swappedSub.map((s) => s.name).join(' + ');
        return {
          ...ex,
          name: swappedTitle,
          supersetExercises: swappedSub,
          targetRpe: Math.min(8.5, Math.max(ex.targetRpe || 8, 8)),
          restPeriodSeconds: Math.min(ex.restPeriodSeconds || 75, 75),
          originalExerciseName: ex.originalExerciseName || ex.name,
          scalingNote: 'Austere Field Kit Swap (+2 Rep Density @ HARD)',
          notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}Austere Field Kit Mode: Swapped to Ruck/Sandbag/Bodyweight pair (+2 reps/set or strict 3-sec lowering @ HARD effort).`,
        };
      }

      const swappedLine = swapToAustereMovement(ex.name);
      const cleanNewName = swappedLine.replace(/\[.*?\]/g, '').trim();
      const didChange = cleanNewName.toLowerCase() !== ex.name.toLowerCase();

      return {
        ...ex,
        name: didChange ? cleanNewName : ex.name,
        targetRpe: Math.min(8.5, Math.max(ex.targetRpe || 8, 8)),
        restPeriodSeconds: Math.min(ex.restPeriodSeconds || 75, 75),
        originalExerciseName: didChange ? ex.originalExerciseName || ex.name : ex.originalExerciseName,
        scalingNote: 'Austere Field Kit (+2 Rep Density @ HARD)',
        notes: `${ex.notes ? sanitizeEffortText(ex.notes) + ' · ' : ''}Austere Field Kit Mode: Execute with 35–45 lb Ruck, Sandbag, or strict 3s tempo bodyweight at HARD effort.`,
      };
    });
  }

  return exercises;
}

/**
 * Applies the selected Operational Condition to a launched WorkoutProgram
 * before passing it into ActiveWorkoutModal.
 */
export function applyOperationalConditionToProgram(
  program: WorkoutProgram,
  condition: OperationalCondition
): WorkoutProgram {
  if (condition === 'garrison') return program;

  const meta = OPERATIONAL_CONDITIONS.find((c) => c.id === condition);
  const badgePrefix = meta ? `[${meta.shortLabel}] ` : '';
  const adjustedExercises = applyOperationalConditionToExercises(program.exercises, condition);

  return {
    ...program,
    title: program.title.startsWith('[') ? program.title : `${badgePrefix}${program.title}`,
    description: `${program.description || ''} • ${meta?.ruleDetail || ''}`,
    exercises: adjustedExercises,
  };
}

export interface CompoundWarmupSet {
  setNumber: number;
  label: string;
  percentOfGoal: number;
  weightLbs: number;
  reps: string;
  restSeconds: number;
  plateLoadingNote?: string;
  cue: string;
}

export interface CompoundWarmupPlan {
  exerciseName: string;
  goalWeightLbs: number;
  isBarbell: boolean;
  sets: CompoundWarmupSet[];
}

const ISOLATION_OR_NON_COMPOUND_REGEX =
  /\b(bicep curl|barbell curl|db curl|dumbbell curl|hammer curl|preacher curl|concentration curl|ez[- ]?bar curl|incline curl|cable curl|tricep pushdown|triceps pushdown|rope pushdown|skullcrusher|skull crusher|tricep extension|triceps extension|overhead extension|kickback|lateral raise|side raise|front raise|rear delt|face pull|band pull[- ]?apart|calf raise|seated calf|standing calf|leg extension|hamstring curl|leg curl|nordic curl|shrug|wrist curl|crunch|sit[- ]?up|russian twist|plank|side plank|copenhagen|hollow body|hollow hold|dead bug|bird dog|pallof press|flutter kick|leg raise|hanging knee|ab wheel|rollout|wall sit|dead hang|run|jog|sprint|mile|miles|shuttle|rowerg|skierg|assault bike|echo bike|airdyne|swim|ruck march|recovery walk|incline walk|mobility|stretch|foam roll)\b/i;

const COMPOUND_MOVEMENT_REGEX =
  /\b(squat|deadlift|rdl|romanian|trap bar|hex bar|bench press|incline press|floor press|chest press|db press|dumbbell press|overhead press|military press|push press|shoulder press|landmine press|z[- ]?press|thruster|clean|snatch|high pull|hip thrust|glute bridge|good morning|rack pull|row|pull[- ]?up|chin[- ]?up|pulldown|dip|dips|lunge|split squat|step[- ]?up|leg press|hack squat|belt squat|carry|farmer|yoke|zercher|kettlebell swing|kb swing)\b/i;

const NON_BARBELL_OVERRIDE_REGEX =
  /\b(dumbbell|db\b|kettlebell|kb\b|goblet|cable|machine|lat pulldown|pull[- ]?up|chin[- ]?up|dip|dips|sandbag|sled|medicine ball|slam ball|bodyweight|push[- ]?up|inverted row|step[- ]?up|farmer|suitcase)\b/i;

const BARBELL_COMPOUND_REGEX =
  /\b(barbell|back squat|front squat|box squat|zercher|deadlift|trap bar|hex bar|rdl|romanian deadlift|rack pull|good morning|bench press|incline press|close[- ]?grip bench|floor press|overhead press|military press|push press|pendlay row|bent[- ]?over row|yates row|t[- ]?bar row|hip thrust|power clean|hang clean|push jerk|thruster)\b/i;

export function isCompoundMovement(
  name: string,
  options?: {
    blockType?: string;
    muscleGroup?: string;
    isEasyRun?: boolean;
    isIntervalRun?: boolean;
    isTimed?: boolean;
    format?: string;
  }
): boolean {
  const cleanName = (name || '').trim();
  if (!cleanName) return false;

  if (options?.isEasyRun || options?.isIntervalRun || options?.isTimed) {
    return false;
  }
  if (options?.format && ['emom', 'amrap', 'circuit'].includes(options.format)) {
    return false;
  }

  // If it's a pure isolation, core hold, or conditioning exercise, exclude unless it's a compound superset
  if (ISOLATION_OR_NON_COMPOUND_REGEX.test(cleanName) && !COMPOUND_MOVEMENT_REGEX.test(cleanName)) {
    return false;
  }

  if (COMPOUND_MOVEMENT_REGEX.test(cleanName)) {
    return true;
  }

  if (options?.blockType === 'Strength' || options?.blockType === 'Power') {
    return !ISOLATION_OR_NON_COMPOUND_REGEX.test(cleanName);
  }

  return false;
}

export function isBarbellCompound(exerciseName: string): boolean {
  const clean = (exerciseName || '').toLowerCase();
  if (NON_BARBELL_OVERRIDE_REGEX.test(clean) && !/\b(barbell|trap bar|hex bar)\b/.test(clean)) {
    return false;
  }
  return BARBELL_COMPOUND_REGEX.test(clean);
}

function roundToNearest5(weight: number): number {
  return Math.max(5, Math.round(weight / 5) * 5);
}

export function formatBarbellPlatesPerSide(totalWeightLbs: number, barWeightLbs = 45): string | undefined {
  if (totalWeightLbs < barWeightLbs) return undefined;
  if (totalWeightLbs === barWeightLbs) return 'Empty 45 lb Bar';

  let perSide = (totalWeightLbs - barWeightLbs) / 2;
  if (perSide <= 0) return 'Empty 45 lb Bar';

  const standardPlates = [45, 35, 25, 10, 5, 2.5];
  const parts: string[] = [];

  for (const plate of standardPlates) {
    const count = Math.floor((perSide + 0.01) / plate);
    if (count > 0) {
      parts.push(count > 1 ? `${count}×${plate}` : `${plate}`);
      perSide -= count * plate;
    }
  }

  if (parts.length === 0) return undefined;
  return `${parts.join(' + ')} lb/side`;
}

export function getSuggestedDefaultGoalWeight(
  exerciseName: string,
  prescribedWeightLbs?: number,
  benchmarkWeightLbs?: number
): number {
  if (prescribedWeightLbs && prescribedWeightLbs > 0) {
    return prescribedWeightLbs;
  }
  if (benchmarkWeightLbs && benchmarkWeightLbs > 0) {
    return benchmarkWeightLbs;
  }

  const lower = (exerciseName || '').toLowerCase();
  const isBarbell = isBarbellCompound(exerciseName);

  if (!isBarbell) {
    if (/\b(goblet|rdl|row|press|lunge|split squat|carry)\b/.test(lower)) return 60;
    if (/\b(pull[- ]?up|chin[- ]?up|dip)\b/.test(lower)) return 25;
    return 50;
  }

  if (/\b(deadlift|trap bar|hex bar|rack pull|hip thrust)\b/.test(lower)) return 225;
  if (/\b(squat)\b/.test(lower)) return 185;
  if (/\b(bench|incline|floor press|row)\b/.test(lower)) return 155;
  if (/\b(overhead|military|push press|shoulder|landmine|z[- ]?press)\b/.test(lower)) return 105;
  return 135;
}

export function calculateCompoundWarmupRamp(
  goalWeightLbs: number,
  exerciseName: string
): CompoundWarmupPlan {
  const safeGoal = Math.max(10, Math.round(goalWeightLbs));
  const isBarbell = isBarbellCompound(exerciseName) && safeGoal >= 65;

  const rawSets: Array<{
    label: string;
    percentOfGoal: number;
    weightLbs: number;
    reps: string;
    restSeconds: number;
    cue: string;
  }> = [];

  if (isBarbell && safeGoal >= 135) {
    rawSets.push({
      label: 'Empty Bar Groove',
      percentOfGoal: Math.round((45 / safeGoal) * 100),
      weightLbs: 45,
      reps: '8–10 reps',
      restSeconds: 45,
      cue: 'Crisp range of motion, pause at bottom, dial in bracing.',
    });
    rawSets.push({
      label: '55% Speed Prep',
      percentOfGoal: 55,
      weightLbs: Math.max(55, roundToNearest5(safeGoal * 0.55)),
      reps: '5 reps',
      restSeconds: 60,
      cue: 'Explosive concentric bar speed, zero grind.',
    });
    rawSets.push({
      label: '72% Acclimation',
      percentOfGoal: 72,
      weightLbs: Math.max(65, roundToNearest5(safeGoal * 0.72)),
      reps: '3 reps',
      restSeconds: 75,
      cue: 'Lock in full breath & abdominal brace on every rep.',
    });
    rawSets.push({
      label: '85% CNS Primer',
      percentOfGoal: 85,
      weightLbs: Math.max(75, Math.min(safeGoal - 5, roundToNearest5(safeGoal * 0.85))),
      reps: '1–2 reps',
      restSeconds: 90,
      cue: 'Potentiate nervous system without accumulating fatigue before Set 1.',
    });
  } else if (isBarbell && safeGoal >= 65) {
    rawSets.push({
      label: 'Empty Bar Groove',
      percentOfGoal: Math.round((45 / safeGoal) * 100),
      weightLbs: 45,
      reps: '8 reps',
      restSeconds: 45,
      cue: 'Smooth technique & joint prep.',
    });
    const midWeight = Math.max(50, roundToNearest5(safeGoal * 0.7));
    if (midWeight < safeGoal) {
      rawSets.push({
        label: '70% Force Prep',
        percentOfGoal: 70,
        weightLbs: midWeight,
        reps: '4 reps',
        restSeconds: 60,
        cue: 'Fast bar speed, tight setup.',
      });
    }
    const primerWeight = Math.max(55, Math.min(safeGoal - 5, roundToNearest5(safeGoal * 0.85)));
    if (primerWeight > midWeight && primerWeight < safeGoal) {
      rawSets.push({
        label: '85% CNS Primer',
        percentOfGoal: 85,
        weightLbs: primerWeight,
        reps: '2 reps',
        restSeconds: 75,
        cue: 'Prime nervous system for working weight.',
      });
    }
  } else {
    // Dumbbell / Kettlebell / Weighted Calisthenics / Lighter Load Ramp
    const w50 = roundToNearest5(safeGoal * 0.5);
    const w70 = roundToNearest5(safeGoal * 0.7);
    const w85 = Math.min(safeGoal - 5, roundToNearest5(safeGoal * 0.85));

    rawSets.push({
      label: '50% Pattern & Mobility',
      percentOfGoal: 50,
      weightLbs: w50,
      reps: '8 reps',
      restSeconds: 45,
      cue: 'Controlled tempo, full range of motion.',
    });

    if (w70 > w50 && w70 < safeGoal) {
      rawSets.push({
        label: '70% Force Prep',
        percentOfGoal: 70,
        weightLbs: w70,
        reps: '4–5 reps',
        restSeconds: 60,
        cue: 'Accelerate out of the bottom position.',
      });
    }

    if (w85 > w70 && w85 < safeGoal) {
      rawSets.push({
        label: '85% CNS Primer',
        percentOfGoal: 85,
        weightLbs: w85,
        reps: '2 reps',
        restSeconds: 75,
        cue: 'Sharp neural primer before Work Set 1.',
      });
    }
  }

  // Deduplicate any sets that resolved to the same weight
  const deduped: CompoundWarmupSet[] = [];
  for (const s of rawSets) {
    if (deduped.length > 0 && deduped[deduped.length - 1].weightLbs === s.weightLbs) {
      continue;
    }
    deduped.push({
      setNumber: deduped.length + 1,
      label: s.label,
      percentOfGoal: s.percentOfGoal,
      weightLbs: s.weightLbs,
      reps: s.reps,
      restSeconds: s.restSeconds,
      plateLoadingNote: isBarbell ? formatBarbellPlatesPerSide(s.weightLbs) : undefined,
      cue: s.cue,
    });
  }

  return {
    exerciseName,
    goalWeightLbs: safeGoal,
    isBarbell,
    sets: deduped,
  };
}

import militaryTestsData from '../data/militaryTests.json';
import { AftAgeBracket } from '../types';
import { MilitaryBranch } from '../types/programFamilies';
import {
  AFT_AGE_BRACKETS,
  calculateAftScore,
  formatSecondsToClock,
} from './aftScoringEngine';

export type MilitaryTestSex = 'male' | 'female';
export type ArmyAftStandard = 'combat' | 'general';

export interface ScoreAnchor {
  value: number;
  points: number;
}

export interface MilitaryTestEventConfig {
  id: string;
  name: string;
  unit: string;
  inputType: 'number' | 'time';
  direction: 'higher_better' | 'lower_better';
  maxPoints: number;
  minPassPoints: number;
  placeholder: string;
  defaultValue: string;
  hint: string;
  standards: Record<MilitaryTestSex, Record<string, ScoreAnchor[]>>;
}

export interface MilitaryTestTier {
  label: string;
  minScore: number;
  color: 'emerald' | 'blue' | 'amber' | 'red';
}

export interface BranchTestConfig {
  id: MilitaryBranch;
  branchName: string;
  testName: string;
  shortName: string;
  scoringMode: 'sum' | 'average';
  lookupMode?: 'interpolate_floor' | 'interpolate_round' | 'step_floor';
  roundingMode?: 'integer' | 'decimal';
  belowMinMode?: 'zero' | 'scale';
  maxTotalScore: number;
  minTotalPass: number;
  requireAllEventsPass: boolean;
  standardNote: string;
  ageGroups: string[];
  tiers: MilitaryTestTier[];
  events: MilitaryTestEventConfig[];
}

export interface MilitaryTestsDataset {
  schemaVersion: string;
  lastUpdated: string;
  notes: string;
  branches: Record<MilitaryBranch, BranchTestConfig>;
  extraTests?: Record<string, BranchTestConfig>;
}

export interface EventScoreResult {
  eventId: string;
  eventName: string;
  unit: string;
  rawInput: string;
  parsedValue: number | null;
  points: number;
  maxPoints: number;
  minPassPoints: number;
  passed: boolean;
  percentOfMax: number;
  minStandardDisplay: string;
  maxStandardDisplay: string;
}

export interface BranchTestEvaluation {
  branch: MilitaryBranch;
  branchName: string;
  testName: string;
  totalScore: number;
  maxTotalScore: number;
  minTotalPass: number;
  passed: boolean;
  allEventsPassed: boolean;
  tier: MilitaryTestTier;
  events: EventScoreResult[];
  weakestEvent: EventScoreResult | null;
}

export const MILITARY_TESTS_DATASET = militaryTestsData as unknown as MilitaryTestsDataset;

export function getBranchTestConfig(branch: MilitaryBranch): BranchTestConfig {
  return MILITARY_TESTS_DATASET.branches[branch] || MILITARY_TESTS_DATASET.branches.army;
}

export function getMarineCftConfig(): BranchTestConfig {
  return (
    MILITARY_TESTS_DATASET.extraTests?.marine_corps_cft ||
    MILITARY_TESTS_DATASET.branches.marine_corps
  );
}

/**
 * Parses a time string ("MM:SS" or raw seconds) into seconds.
 * Returns null if invalid or empty.
 */
export function parseTimeInputToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => p.trim());
    if (parts.length !== 2) return null;
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || mins < 0 || secs < 0 || secs >= 60) {
      return null;
    }
    return mins * 60 + secs;
  }
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return numeric;
}

export function formatSecondsToTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatMetricValue(value: number, inputType: 'number' | 'time', unit: string): string {
  if (inputType === 'time') {
    return formatSecondsToTime(value);
  }
  return `${Math.round(value)} ${unit}`;
}

function roundScore(val: number, roundingMode: 'integer' | 'decimal', floorMode: boolean): number {
  if (roundingMode === 'integer') {
    return floorMode ? Math.floor(val + 1e-9) : Math.round(val);
  }
  return floorMode
    ? Math.floor(val * 10 + 1e-9) / 10
    : Number(val.toFixed(1));
}

/**
 * Scores a single metric value against official anchor points using the branch's official lookup rule:
 *   - 'step_floor': Discrete category step lookup (e.g., Navy PRT 45/50/55/.../100 tiers)
 *   - 'interpolate_floor': Piecewise linear floored to threshold met (USMC PFT/CFT, USAF PFA, USCG PFT)
 *   - 'interpolate_round': Piecewise linear rounded
 */
function scoreAgainstAnchors(
  value: number,
  anchors: ScoreAnchor[],
  direction: 'higher_better' | 'lower_better',
  maxPoints: number,
  lookupMode: 'interpolate_floor' | 'interpolate_round' | 'step_floor',
  roundingMode: 'integer' | 'decimal',
  belowMinMode: 'zero' | 'scale'
): number {
  if (!anchors || anchors.length === 0) return 0;

  // Sort anchors from lowest points to highest points
  const sorted = [...anchors].sort((a, b) => a.points - b.points);
  const minAnchor = sorted[0];
  const maxAnchor = sorted[sorted.length - 1];
  const useFloor = lookupMode !== 'interpolate_round';

  if (direction === 'higher_better') {
    if (value <= 0) return 0;
    if (value >= maxAnchor.value) return maxPoints;
    if (value < minAnchor.value) {
      if (belowMinMode === 'zero') return 0;
      const ratio = Math.max(0, value / Math.max(1, minAnchor.value));
      const scaled = ratio * (minAnchor.points * 0.92);
      return Math.min(minAnchor.points - (roundingMode === 'integer' ? 1 : 0.5), roundScore(scaled, roundingMode, useFloor));
    }

    if (lookupMode === 'step_floor') {
      // Highest anchor whose value threshold is met (value >= anchor.value)
      let earned = minAnchor.points;
      for (const anchor of sorted) {
        if (value >= anchor.value) {
          earned = anchor.points;
        }
      }
      return earned;
    }

    for (let i = 0; i < sorted.length - 1; i++) {
      const lo = sorted[i];
      const hi = sorted[i + 1];
      if (value >= lo.value && value <= hi.value) {
        if (value === hi.value) return hi.points;
        const span = hi.value - lo.value;
        if (span <= 0) return hi.points;
        const pct = (value - lo.value) / span;
        return roundScore(lo.points + pct * (hi.points - lo.points), roundingMode, useFloor);
      }
    }
    return maxPoints;
  } else {
    // lower_better (timed runs / shuttles in seconds)
    if (value <= 0) return 0;
    if (value <= maxAnchor.value) return maxPoints;
    if (value > minAnchor.value) {
      if (belowMinMode === 'zero') return 0;
      const overage = value - minAnchor.value;
      const penaltySpan = Math.max(30, minAnchor.value * 0.35);
      const decay = Math.max(0, 1 - overage / penaltySpan);
      const scaled = decay * (minAnchor.points * 0.92);
      return Math.min(minAnchor.points - (roundingMode === 'integer' ? 1 : 0.5), roundScore(scaled, roundingMode, useFloor));
    }

    if (lookupMode === 'step_floor') {
      // Highest anchor whose time threshold is met (value <= anchor.value)
      let earned = minAnchor.points;
      for (const anchor of sorted) {
        if (value <= anchor.value) {
          earned = anchor.points;
        }
      }
      return earned;
    }

    for (let i = 0; i < sorted.length - 1; i++) {
      const slow = sorted[i]; // higher seconds, fewer points
      const fast = sorted[i + 1]; // lower seconds, more points
      if (value <= slow.value && value >= fast.value) {
        if (value === fast.value) return fast.points;
        const span = slow.value - fast.value;
        if (span <= 0) return fast.points;
        const pct = (slow.value - value) / span;
        return roundScore(slow.points + pct * (fast.points - slow.points), roundingMode, useFloor);
      }
    }
    return 0;
  }
}

/**
 * Delegates Army AFT evaluation directly to the official May 2025 AFT scoring engine
 * so AftScoreCalculator and MilitaryFitnessTestCalculator always produce 100% identical scores.
 */
function evaluateArmyAftUnified(
  config: BranchTestConfig,
  sex: MilitaryTestSex,
  ageGroup: string,
  inputs: Record<string, string>,
  armyStandard: ArmyAftStandard
): BranchTestEvaluation {
  const effectiveBracket: AftAgeBracket = AFT_AGE_BRACKETS.includes(ageGroup as AftAgeBracket)
    ? (ageGroup as AftAgeBracket)
    : '22-26';

  const getRaw = (id: string, fallback: string) => inputs[id] ?? fallback;
  const mdlRaw = getRaw('deadlift', config.events[0]?.defaultValue ?? '240');
  const hrpRaw = getRaw('hrp', config.events[1]?.defaultValue ?? '42');
  const sdcRaw = getRaw('sdc', config.events[2]?.defaultValue ?? '1:50');
  const plkRaw = getRaw('plank', config.events[3]?.defaultValue ?? '2:45');
  const runRaw = getRaw('two_mile_run', config.events[4]?.defaultValue ?? '15:30');

  const mdlVal = mdlRaw.trim() === '' ? null : Number.isFinite(Number(mdlRaw)) ? Number(mdlRaw) : null;
  const hrpVal = hrpRaw.trim() === '' ? null : Number.isFinite(Number(hrpRaw)) ? Number(hrpRaw) : null;
  const sdcVal = parseTimeInputToSeconds(sdcRaw);
  const plkVal = parseTimeInputToSeconds(plkRaw);
  const runVal = parseTimeInputToSeconds(runRaw);

  const aft = calculateAftScore({
    standard: armyStandard,
    sex,
    ageBracket: effectiveBracket,
    mdlLbs: mdlVal ?? 0,
    hrpReps: hrpVal ?? 0,
    sdcSeconds: sdcVal ?? 0,
    plkSeconds: plkVal ?? 0,
    twoMileSeconds: runVal ?? 0,
  });

  const parsedMap = [mdlVal, hrpVal, sdcVal, plkVal, runVal];
  const rawMap = [mdlRaw, hrpRaw, sdcRaw, plkRaw, runRaw];

  const events: EventScoreResult[] = config.events.map((ev, idx) => {
    const aftEv = aft.events[idx];
    const parsedValue = parsedMap[idx];
    const pts = parsedValue === null ? 0 : aftEv.points;
    const passed = parsedValue !== null && pts >= 60;
    return {
      eventId: ev.id,
      eventName: ev.name,
      unit: ev.unit,
      rawInput: rawMap[idx],
      parsedValue,
      points: pts,
      maxPoints: 100,
      minPassPoints: 60,
      passed,
      percentOfMax: Math.round(pts),
      minStandardDisplay: aftEv.min60Target,
      maxStandardDisplay: aftEv.max100Target,
    };
  });

  const totalScore = events.reduce((s, e) => s + e.points, 0);
  const minTotalPass = armyStandard === 'combat' ? 350 : 300;
  const allEventsPassed = events.every((e) => e.passed);
  const passed = allEventsPassed && totalScore >= minTotalPass;

  const tiers: MilitaryTestTier[] =
    armyStandard === 'combat'
      ? [
          { label: 'Elite Combat Standard (460+)', minScore: 460, color: 'emerald' },
          { label: 'High Performance (400+)', minScore: 400, color: 'blue' },
          { label: 'Combat Standard Pass (350+)', minScore: 350, color: 'amber' },
          { label: 'Below Combat Standard', minScore: 0, color: 'red' },
        ]
      : [
          { label: 'Elite Standard (460+)', minScore: 460, color: 'emerald' },
          { label: 'High Performance (400+)', minScore: 400, color: 'blue' },
          { label: 'General Standard Pass (300+)', minScore: 300, color: 'amber' },
          { label: 'Below Standard', minScore: 0, color: 'red' },
        ];

  const effectiveTier = !passed
    ? tiers[tiers.length - 1]
    : tiers.find((t) => totalScore >= t.minScore) || tiers[tiers.length - 1];

  const weakestEvent =
    events.length > 0
      ? [...events].sort((a, b) => a.points - b.points)[0]
      : null;

  return {
    branch: 'army',
    branchName: config.branchName,
    testName: config.testName,
    totalScore,
    maxTotalScore: 500,
    minTotalPass,
    passed,
    allEventsPassed,
    tier: effectiveTier,
    events,
    weakestEvent,
  };
}

export function evaluateTestConfig(
  config: BranchTestConfig,
  sex: MilitaryTestSex,
  ageGroup: string,
  inputs: Record<string, string>,
  options?: { armyStandard?: ArmyAftStandard }
): BranchTestEvaluation {
  // Always use the unified official May 2025 Army AFT engine for Army
  if (config.id === 'army') {
    return evaluateArmyAftUnified(
      config,
      sex,
      ageGroup,
      inputs,
      options?.armyStandard ?? 'general'
    );
  }

  const effectiveAgeGroup = config.ageGroups.includes(ageGroup)
    ? ageGroup
    : config.ageGroups[0];

  const lookupMode = config.lookupMode ?? 'interpolate_floor';
  const roundingMode = config.roundingMode ?? 'integer';
  const belowMinMode = config.belowMinMode ?? 'zero';

  const eventResults: EventScoreResult[] = config.events.map((event) => {
    const rawInput = inputs[event.id] ?? event.defaultValue;
    const parsedValue =
      event.inputType === 'time'
        ? parseTimeInputToSeconds(rawInput)
        : rawInput.trim() === ''
        ? null
        : Number.isFinite(Number(rawInput))
        ? Number(rawInput)
        : null;

    const anchors =
      event.standards[sex]?.[effectiveAgeGroup] ||
      event.standards.male[config.ageGroups[0]] ||
      [];

    const sorted = [...anchors].sort((a, b) => a.points - b.points);
    const minAnchor = sorted[0];
    const maxAnchor = sorted[sorted.length - 1];

    const points =
      parsedValue === null
        ? 0
        : scoreAgainstAnchors(
            parsedValue,
            anchors,
            event.direction,
            event.maxPoints,
            lookupMode,
            roundingMode,
            belowMinMode
          );

    const passed = parsedValue !== null && points >= event.minPassPoints;
    const percentOfMax = event.maxPoints > 0 ? Math.round((points / event.maxPoints) * 100) : 0;

    return {
      eventId: event.id,
      eventName: event.name,
      unit: event.unit,
      rawInput,
      parsedValue,
      points: roundingMode === 'integer' ? Math.round(points) : Number(points.toFixed(1)),
      maxPoints: event.maxPoints,
      minPassPoints: event.minPassPoints,
      passed,
      percentOfMax,
      minStandardDisplay: minAnchor
        ? formatMetricValue(minAnchor.value, event.inputType, event.unit)
        : '—',
      maxStandardDisplay: maxAnchor
        ? formatMetricValue(maxAnchor.value, event.inputType, event.unit)
        : '—',
    };
  });

  const rawTotal =
    config.scoringMode === 'average'
      ? eventResults.length > 0
        ? eventResults.reduce((sum, ev) => sum + ev.points, 0) / eventResults.length
        : 0
      : eventResults.reduce((sum, ev) => sum + ev.points, 0);

  // Navy PRT averages 3 discrete 5-pt scores (display up to 1 decimal if fractional, e.g., 78.3 or 80)
  // Sum-based integer tests (Army AFT, USMC PFT, USMC CFT) always produce exact whole integers
  const totalScore =
    config.scoringMode === 'sum' && roundingMode === 'integer'
      ? Math.round(rawTotal)
      : Number(rawTotal.toFixed(1));

  const allEventsPassed = eventResults.every((ev) => ev.passed);
  const passed =
    totalScore >= config.minTotalPass &&
    (!config.requireAllEventsPass || allEventsPassed);

  const matchedTier =
    config.tiers.find((tier) => totalScore >= tier.minScore) ||
    config.tiers[config.tiers.length - 1];

  const effectiveTier: MilitaryTestTier = !passed
    ? config.tiers[config.tiers.length - 1]
    : matchedTier;

  const weakestEvent =
    eventResults.length > 0
      ? [...eventResults].sort((a, b) => a.percentOfMax - b.percentOfMax)[0]
      : null;

  return {
    branch: config.id,
    branchName: config.branchName,
    testName: config.testName,
    totalScore,
    maxTotalScore: config.maxTotalScore,
    minTotalPass: config.minTotalPass,
    passed,
    allEventsPassed,
    tier: effectiveTier,
    events: eventResults,
    weakestEvent,
  };
}

export function evaluateBranchFitnessTest(
  branch: MilitaryBranch,
  sex: MilitaryTestSex,
  ageGroup: string,
  inputs: Record<string, string>,
  options?: { armyStandard?: ArmyAftStandard }
): BranchTestEvaluation {
  return evaluateTestConfig(getBranchTestConfig(branch), sex, ageGroup, inputs, options);
}

// Re-export clock formatter for convenience
export { formatSecondsToClock };

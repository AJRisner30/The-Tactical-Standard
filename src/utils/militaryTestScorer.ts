import militaryTestsData from '../data/militaryTests.json';
import { MilitaryBranch } from '../types/programFamilies';

export type MilitaryTestSex = 'male' | 'female';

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

function interpolateAnchorPoints(
  value: number,
  anchors: ScoreAnchor[],
  direction: 'higher_better' | 'lower_better',
  maxPoints: number
): number {
  if (!anchors || anchors.length === 0) return 0;

  // Sort anchors from lowest points to highest points
  const sorted = [...anchors].sort((a, b) => a.points - b.points);
  const minAnchor = sorted[0];
  const maxAnchor = sorted[sorted.length - 1];

  if (direction === 'higher_better') {
    if (value >= maxAnchor.value) return maxPoints;
    if (value <= 0) return 0;
    if (value < minAnchor.value) {
      // Proportional credit below minimum standard (always stays below minAnchor.points)
      const ratio = Math.max(0, value / Math.max(1, minAnchor.value));
      return Math.min(minAnchor.points - 0.5, Number((ratio * (minAnchor.points * 0.92)).toFixed(1)));
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const lo = sorted[i];
      const hi = sorted[i + 1];
      if (value >= lo.value && value <= hi.value) {
        const span = hi.value - lo.value;
        if (span <= 0) return hi.points;
        const pct = (value - lo.value) / span;
        return Number((lo.points + pct * (hi.points - lo.points)).toFixed(1));
      }
    }
    return maxPoints;
  } else {
    // lower_better (run / shuttle times in seconds)
    if (value <= maxAnchor.value) return maxPoints;
    if (value > minAnchor.value) {
      const overage = value - minAnchor.value;
      const penaltySpan = Math.max(30, minAnchor.value * 0.35);
      const decay = Math.max(0, 1 - overage / penaltySpan);
      return Math.min(minAnchor.points - 0.5, Number((decay * (minAnchor.points * 0.92)).toFixed(1)));
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const slow = sorted[i]; // higher seconds, fewer points
      const fast = sorted[i + 1]; // lower seconds, more points
      if (value <= slow.value && value >= fast.value) {
        const span = slow.value - fast.value;
        if (span <= 0) return fast.points;
        const pct = (slow.value - value) / span;
        return Number((slow.points + pct * (fast.points - slow.points)).toFixed(1));
      }
    }
    return 0;
  }
}

export function evaluateTestConfig(
  config: BranchTestConfig,
  sex: MilitaryTestSex,
  ageGroup: string,
  inputs: Record<string, string>
): BranchTestEvaluation {
  const effectiveAgeGroup = config.ageGroups.includes(ageGroup)
    ? ageGroup
    : config.ageGroups[0];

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
        : interpolateAnchorPoints(parsedValue, anchors, event.direction, event.maxPoints);

    const passed = parsedValue !== null && points >= event.minPassPoints;
    const percentOfMax = event.maxPoints > 0 ? Math.round((points / event.maxPoints) * 100) : 0;

    return {
      eventId: event.id,
      eventName: event.name,
      unit: event.unit,
      rawInput,
      parsedValue,
      points: Number(points.toFixed(1)),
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

  const totalScore = Number(rawTotal.toFixed(1));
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
  inputs: Record<string, string>
): BranchTestEvaluation {
  return evaluateTestConfig(getBranchTestConfig(branch), sex, ageGroup, inputs);
}

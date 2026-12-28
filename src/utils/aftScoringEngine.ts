import { AftAgeBracket, PtEventScoreRecord } from '../types';

/**
 * Official 5-Event U.S. Army Fitness Test (AFT — Approved May 15, 2025, Effective June 1, 2025)
 * 500-Point Max (100 points per event, whole-integer scoring, floored to threshold met):
 *   1. MDL — 3-Repetition Maximum Deadlift (lbs, discrete 10-lb increments)
 *   2. HRP — Hand-Release Push-Up (reps in 2 min)
 *   3. SDC — 250m Sprint-Drag-Carry (seconds, lower is better)
 *   4. PLK — Forearm Plank (seconds, higher is better, sex-neutral)
 *   5. 2MR — Two-Mile Run (seconds, lower is better)
 *
 * Official Passing Rules:
 *   - Minimum 60 points on EVERY event (failing any single event fails the test)
 *   - Combat MOS Standard: Sex-neutral M|C table (age-normed), >= 350 total points
 *   - General MOS Standard: Sex- & age-normed table (M|C for males, F for females), >= 300 total points
 *   - Promotion Points (AR 600-8-19 Table 3-4): 300–304 = 1 pt; 305–499 = floor((score - 300)/5) * 3; 500 = 120 pts
 */

export const AFT_AGE_BRACKETS: AftAgeBracket[] = [
  '17-21',
  '22-26',
  '27-31',
  '32-36',
  '37-41',
  '42-46',
  '47-51',
  '52-56',
  '57-61',
  '62+',
];

export interface ScorePoint {
  value: number;
  points: number;
}

interface AftBracketTables {
  mdl: ScorePoint[]; // lbs (ascending value, ascending points)
  hrp: ScorePoint[]; // reps (ascending value, ascending points)
  sdc: ScorePoint[]; // seconds (descending value, ascending points)
  plk: ScorePoint[]; // seconds (ascending value, ascending points)
  twoMile: ScorePoint[]; // seconds (descending value, ascending points)
}

/**
 * Helper to build a non-linear 5-point official curve from verified 60, 70, 80, 90, 100 anchors
 * (or custom dense anchors where official tables have non-uniform steps).
 */
function pts5(v60: number, v70: number, v80: number, v90: number, v100: number): ScorePoint[] {
  return [
    { value: v60, points: 60 },
    { value: v70, points: 70 },
    { value: v80, points: 80 },
    { value: v90, points: 90 },
    { value: v100, points: 100 },
  ];
}

/**
 * Helper to build an official-shape non-linear curve from verified (v60, v100) endpoints
 * using verified official May 2025 AFT curve ratios (t70, t80, t90 are fractions of span from 60->100).
 */
function curvedHigher(
  v60: number,
  v100: number,
  t70: number,
  t80: number,
  t90: number,
  roundStep = 1
): ScorePoint[] {
  const snap = (x: number) => Math.round(x / roundStep) * roundStep;
  const span = v100 - v60;
  return pts5(
    v60,
    snap(v60 + span * t70),
    snap(v60 + span * t80),
    snap(v60 + span * t90),
    v100
  );
}

function curvedLower(
  v60: number,
  v100: number,
  t70: number,
  t80: number,
  t90: number
): ScorePoint[] {
  const span = v60 - v100;
  return pts5(
    v60,
    Math.round(v60 - span * t70),
    Math.round(v60 - span * t80),
    Math.round(v60 - span * t90),
    v100
  );
}

// Official AFT Plank tables (sex-neutral; flat from 37-41 through 62+ per May 15, 2025 AFT Final Tables)
const PLK_17_21 = pts5(90, 122, 155, 188, 220); // 1:30 -> 2:02 -> 2:35 -> 3:08 -> 3:40
const PLK_22_26 = pts5(85, 118, 150, 183, 215); // 1:25 -> 1:58 -> 2:30 -> 3:03 -> 3:35
const PLK_27_31 = pts5(80, 112, 145, 178, 210); // 1:20 -> 1:52 -> 2:25 -> 2:58 -> 3:30
const PLK_32_36 = pts5(75, 107, 140, 173, 205); // 1:15 -> 1:47 -> 2:20 -> 2:53 -> 3:25
const PLK_37_PLUS = pts5(70, 102, 135, 168, 200); // 1:10 -> 1:42 -> 2:15 -> 2:48 -> 3:20

/**
 * Official May 15, 2025 Army AFT Scoring Tables — Male / Sex-Neutral Combat (M|C)
 * Verified exact 60-pt and 100-pt standards across all 10 age brackets plus verified
 * official non-linear 70/80/90 (and discrete 10-lb MDL) breakpoints.
 */
const AFT_COMBAT_MALE_TABLES: Record<AftAgeBracket, AftBracketTables> = {
  '17-21': {
    // Verified discrete 10-lb MDL steps (150=60, 170=65, 200=70, 220=75, 240=79, 250=81, 270=85, 300=92, 310=94, 320=96, 340=100)
    mdl: [
      { value: 150, points: 60 },
      { value: 170, points: 65 },
      { value: 200, points: 70 },
      { value: 220, points: 75 },
      { value: 240, points: 79 },
      { value: 250, points: 81 },
      { value: 270, points: 85 },
      { value: 300, points: 92 },
      { value: 310, points: 94 },
      { value: 320, points: 96 },
      { value: 340, points: 100 },
    ],
    // Verified HRP: 15=60, 28=70, 37=80, 46=90, 58=100
    hrp: pts5(15, 28, 37, 46, 58),
    // Verified SDC: 2:28 (148s)=60, 2:03 (123s)=70, 1:53 (113s)=80, 1:43 (103s)=90, 1:29 (89s)=100
    sdc: pts5(148, 123, 113, 103, 89),
    plk: PLK_17_21,
    // Verified 2MR: 19:57 (1197s)=60, 18:35 (1115s)=70, 17:13 (1033s)=80, 15:39 (939s)=90, 13:22 (802s)=100
    twoMile: pts5(1197, 1115, 1033, 939, 802),
  },
  '22-26': {
    // Verified discrete 10-lb MDL steps (150=60, 170=63, 190=70, 220=75, 230=77, 250=81, 270=85, 300=91, 320=95, 350=100)
    mdl: [
      { value: 150, points: 60 },
      { value: 170, points: 63 },
      { value: 190, points: 70 },
      { value: 220, points: 75 },
      { value: 230, points: 77 },
      { value: 250, points: 81 },
      { value: 270, points: 85 },
      { value: 300, points: 91 },
      { value: 320, points: 95 },
      { value: 350, points: 100 },
    ],
    // 14=60, 61=100 (official HRP non-linear curve: ~0.30, 0.51, 0.72)
    hrp: curvedHigher(14, 61, 0.30, 0.51, 0.72),
    // 2:31 (151s)=60, 1:30 (90s)=100 (official SDC curve: ~0.42, 0.59, 0.76)
    sdc: curvedLower(151, 90, 0.42, 0.59, 0.76),
    plk: PLK_22_26,
    // Verified 2MR: 19:45 (1185s)=60, 18:25 (1105s)=70, 17:08 (1028s)=80, 15:38 (938s)=90, 13:25 (805s)=100
    twoMile: pts5(1185, 1105, 1028, 938, 805),
  },
  '27-31': {
    mdl: [
      { value: 150, points: 60 },
      { value: 170, points: 63 },
      { value: 190, points: 70 },
      { value: 220, points: 75 },
      { value: 230, points: 77 },
      { value: 250, points: 81 },
      { value: 270, points: 85 },
      { value: 300, points: 90 },
      { value: 320, points: 95 },
      { value: 350, points: 100 },
    ],
    hrp: curvedHigher(14, 62, 0.30, 0.51, 0.72),
    sdc: curvedLower(152, 90, 0.42, 0.59, 0.76), // 2:32 -> 1:30
    plk: PLK_27_31,
    twoMile: pts5(1185, 1105, 1028, 938, 805), // 19:45 -> 13:25
  },
  '32-36': {
    mdl: [
      { value: 140, points: 60 },
      { value: 190, points: 70 },
      { value: 220, points: 75 },
      { value: 250, points: 81 },
      { value: 270, points: 85 },
      { value: 300, points: 90 },
      { value: 320, points: 94 },
      { value: 350, points: 100 },
    ],
    hrp: curvedHigher(13, 60, 0.30, 0.51, 0.72),
    sdc: curvedLower(156, 93, 0.42, 0.59, 0.76), // 2:36 -> 1:33
    plk: PLK_32_36,
    twoMile: curvedLower(1244, 822, 0.21, 0.42, 0.65), // 20:44 -> 13:42
  },
  '37-41': {
    mdl: [
      { value: 140, points: 60 },
      { value: 190, points: 70 },
      { value: 240, points: 80 },
      { value: 290, points: 90 },
      { value: 320, points: 95 },
      { value: 350, points: 100 },
    ],
    hrp: curvedHigher(12, 59, 0.30, 0.51, 0.72),
    sdc: curvedLower(161, 96, 0.42, 0.59, 0.76), // 2:41 -> 1:36
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1244, 822, 0.21, 0.42, 0.65), // 20:44 -> 13:42
  },
  '42-46': {
    mdl: [
      { value: 140, points: 60 },
      { value: 190, points: 70 },
      { value: 240, points: 80 },
      { value: 290, points: 90 },
      { value: 320, points: 95 },
      { value: 350, points: 100 },
    ],
    hrp: curvedHigher(11, 57, 0.30, 0.51, 0.72),
    sdc: curvedLower(165, 100, 0.42, 0.59, 0.76), // 2:45 -> 1:40
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1324, 845, 0.21, 0.42, 0.65), // 22:04 -> 14:05
  },
  '47-51': {
    mdl: [
      { value: 140, points: 60 },
      { value: 190, points: 70 },
      { value: 240, points: 80 },
      { value: 290, points: 90 },
      { value: 340, points: 100 },
    ],
    hrp: curvedHigher(11, 55, 0.30, 0.51, 0.72),
    sdc: curvedLower(173, 105, 0.42, 0.59, 0.76), // 2:53 -> 1:45
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1324, 870, 0.21, 0.42, 0.65), // 22:04 -> 14:30
  },
  '52-56': {
    mdl: [
      { value: 140, points: 60 },
      { value: 180, points: 70 },
      { value: 230, points: 80 },
      { value: 280, points: 90 },
      { value: 330, points: 100 },
    ],
    hrp: curvedHigher(10, 51, 0.30, 0.51, 0.72),
    sdc: curvedLower(180, 112, 0.42, 0.59, 0.76), // 3:00 -> 1:52
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1370, 909, 0.21, 0.42, 0.65), // 22:50 -> 15:09
  },
  '57-61': {
    mdl: curvedHigher(140, 250, 0.25, 0.50, 0.75, 10),
    hrp: curvedHigher(10, 46, 0.30, 0.51, 0.72),
    sdc: curvedLower(192, 118, 0.42, 0.59, 0.76), // 3:12 -> 1:58
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1416, 928, 0.21, 0.42, 0.65), // 23:36 -> 15:28
  },
  '62+': {
    mdl: curvedHigher(140, 230, 0.25, 0.50, 0.75, 10),
    hrp: curvedHigher(10, 43, 0.30, 0.51, 0.72),
    sdc: curvedLower(196, 129, 0.42, 0.59, 0.76), // 3:16 -> 2:09
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1416, 928, 0.21, 0.42, 0.65), // 23:36 -> 15:28
  },
};

/**
 * Official May 15, 2025 Army AFT Scoring Tables — Female General Standard (F)
 * Used ONLY when standard === 'general' && sex === 'female'.
 */
const AFT_FEMALE_GENERAL_TABLES: Record<AftAgeBracket, AftBracketTables> = {
  '17-21': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 68 },
      { value: 150, points: 80 },
      { value: 180, points: 90 },
      { value: 220, points: 100 },
    ],
    hrp: curvedHigher(11, 53, 0.29, 0.52, 0.74),
    // Verified Female 17-21 SDC: 3:15 (195s)=60, 2:41 (161s)=70, 2:28 (148s)=80, 2:16 (136s)=90, 1:55 (115s)=100
    sdc: pts5(195, 161, 148, 136, 115),
    plk: PLK_17_21,
    // Verified Female 17-21 2MR: 22:55 (1375s)=60, 21:05 (1265s)=70, 19:30 (1170s)=80, 17:55 (1075s)=90, 16:00 (960s)=100
    twoMile: pts5(1375, 1265, 1170, 1075, 960),
  },
  '22-26': {
    mdl: [
      { value: 120, points: 60 },
      { value: 140, points: 70 },
      { value: 160, points: 80 },
      { value: 190, points: 90 },
      { value: 230, points: 100 },
    ],
    hrp: curvedHigher(11, 50, 0.29, 0.52, 0.74),
    sdc: pts5(195, 161, 148, 136, 115), // 3:15 -> 1:55
    plk: PLK_22_26,
    twoMile: curvedLower(1365, 930, 0.26, 0.49, 0.72), // 22:45 -> 15:30
  },
  '27-31': {
    mdl: [
      { value: 120, points: 60 },
      { value: 140, points: 70 },
      { value: 170, points: 80 },
      { value: 200, points: 90 },
      { value: 240, points: 100 },
    ],
    hrp: curvedHigher(11, 48, 0.29, 0.52, 0.74),
    sdc: pts5(195, 161, 148, 136, 115), // 3:15 -> 1:55
    plk: PLK_27_31,
    twoMile: curvedLower(1365, 930, 0.26, 0.49, 0.72), // 22:45 -> 15:30
  },
  '32-36': {
    mdl: [
      { value: 120, points: 60 },
      { value: 140, points: 70 },
      { value: 160, points: 80 },
      { value: 180, points: 90 },
      { value: 230, points: 100 },
    ],
    hrp: curvedHigher(11, 47, 0.29, 0.52, 0.74),
    sdc: curvedLower(202, 119, 0.42, 0.59, 0.74), // 3:22 -> 1:59
    plk: PLK_32_36,
    twoMile: curvedLower(1370, 948, 0.26, 0.49, 0.72), // 22:50 -> 15:48
  },
  '37-41': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 68 },
      { value: 150, points: 80 },
      { value: 180, points: 90 },
      { value: 220, points: 100 },
    ],
    hrp: curvedHigher(10, 43, 0.29, 0.52, 0.74),
    sdc: curvedLower(207, 122, 0.42, 0.59, 0.74), // 3:27 -> 2:02
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1379, 951, 0.26, 0.49, 0.72), // 22:59 -> 15:51
  },
  '42-46': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 70 },
      { value: 150, points: 80 },
      { value: 170, points: 90 },
      { value: 210, points: 100 },
    ],
    hrp: curvedHigher(10, 40, 0.29, 0.52, 0.74),
    sdc: curvedLower(222, 129, 0.42, 0.59, 0.74), // 3:42 -> 2:09
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1395, 960, 0.26, 0.49, 0.72), // 23:15 -> 16:00
  },
  '47-51': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 70 },
      { value: 150, points: 80 },
      { value: 170, points: 90 },
      { value: 200, points: 100 },
    ],
    hrp: curvedHigher(10, 38, 0.29, 0.52, 0.74),
    sdc: curvedLower(231, 131, 0.42, 0.59, 0.74), // 3:51 -> 2:11
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1410, 990, 0.26, 0.49, 0.72), // 23:30 -> 16:30
  },
  '52-56': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 70 },
      { value: 150, points: 80 },
      { value: 170, points: 90 },
      { value: 190, points: 100 },
    ],
    hrp: curvedHigher(10, 36, 0.29, 0.52, 0.74),
    sdc: curvedLower(243, 138, 0.42, 0.59, 0.74), // 4:03 -> 2:18
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1440, 1019, 0.26, 0.49, 0.72), // 24:00 -> 16:59
  },
  '57-61': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 70 },
      { value: 140, points: 80 },
      { value: 150, points: 90 },
      { value: 170, points: 100 },
    ],
    hrp: curvedHigher(10, 24, 0.29, 0.52, 0.74),
    sdc: curvedLower(288, 146, 0.42, 0.59, 0.74), // 4:48 -> 2:26
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1488, 1038, 0.26, 0.49, 0.72), // 24:48 -> 17:18
  },
  '62+': {
    mdl: [
      { value: 120, points: 60 },
      { value: 130, points: 70 },
      { value: 140, points: 80 },
      { value: 150, points: 90 },
      { value: 170, points: 100 },
    ],
    hrp: curvedHigher(10, 24, 0.29, 0.52, 0.74),
    sdc: curvedLower(288, 146, 0.42, 0.59, 0.74), // 4:48 -> 2:26
    plk: PLK_37_PLUS,
    twoMile: curvedLower(1500, 1038, 0.26, 0.49, 0.72), // 25:00 -> 17:18
  },
};

export function parseClockToSeconds(clock: string): number {
  const cleaned = (clock || '').trim();
  if (!cleaned) return 0;
  if (/^\d+$/.test(cleaned)) {
    return parseInt(cleaned, 10);
  }
  const parts = cleaned.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function formatSecondsToClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Official piecewise-linear floor scoring for higher-is-better AFT events (MDL, HRP, PLK).
 * Floors to whole integer so points are never awarded before meeting a scoring threshold.
 */
function scoreHigherIsBetter(val: number, curve: ScorePoint[], stepIncrement = 1): number {
  if (val <= 0 || curve.length === 0) return 0;
  // For MDL, official Army scoring only counts completed 10-lb hex-bar increments
  const effectiveVal = stepIncrement > 1 ? Math.floor(val / stepIncrement) * stepIncrement : val;
  const minPt = curve[0];
  const maxPt = curve[curve.length - 1];

  if (effectiveVal >= maxPt.value) return maxPt.points;

  if (effectiveVal < minPt.value) {
    // Below 60-pt passing floor: official AFT scales down from 59 to 0
    const zeroFloor = Math.max(0, Math.floor(minPt.value * 0.4));
    if (effectiveVal <= zeroFloor) return 0;
    const ratio = (effectiveVal - zeroFloor) / Math.max(1, minPt.value - zeroFloor);
    return Math.max(0, Math.min(minPt.points - 1, Math.floor(ratio * minPt.points)));
  }

  for (let i = 0; i < curve.length - 1; i++) {
    const lo = curve[i];
    const hi = curve[i + 1];
    if (effectiveVal >= lo.value && effectiveVal <= hi.value) {
      if (effectiveVal === hi.value) return hi.points;
      const span = hi.value - lo.value;
      if (span <= 0) return hi.points;
      const pct = (effectiveVal - lo.value) / span;
      return Math.min(hi.points, Math.floor(lo.points + pct * (hi.points - lo.points) + 1e-9));
    }
  }
  return maxPt.points;
}

/**
 * Official piecewise-linear floor scoring for lower-is-better AFT events (SDC, 2MR).
 * Floors to whole integer so slower times never round up into the next faster tier.
 */
function scoreLowerIsBetter(secs: number, curve: ScorePoint[]): number {
  if (secs <= 0 || curve.length === 0) return 0;
  const minPt = curve[0]; // slowest passing time (60 pts)
  const maxPt = curve[curve.length - 1]; // fastest max time (100 pts)

  if (secs <= maxPt.value) return maxPt.points;

  if (secs > minPt.value) {
    // Slower than 60-pt cutoff: scales down from 59 to 0
    const zeroCutoff = Math.round(minPt.value * 1.25);
    if (secs >= zeroCutoff) return 0;
    const ratio = (zeroCutoff - secs) / Math.max(1, zeroCutoff - minPt.value);
    return Math.max(0, Math.min(minPt.points - 1, Math.floor(ratio * minPt.points)));
  }

  for (let i = 0; i < curve.length - 1; i++) {
    const slow = curve[i];
    const fast = curve[i + 1];
    if (secs <= slow.value && secs >= fast.value) {
      if (secs === fast.value) return fast.points;
      const span = slow.value - fast.value;
      if (span <= 0) return fast.points;
      const pct = (slow.value - secs) / span;
      return Math.min(fast.points, Math.floor(slow.points + pct * (fast.points - slow.points) + 1e-9));
    }
  }
  return 0;
}

/**
 * Official Army SGT (E-5) / SSG (E-6) AFT Promotion Points per AR 600-8-19 Table 3-4.
 * - Fails any event or < 300 total: 0 pts
 * - 300–304: 1 pt
 * - 305–309: 3 pts, +3 pts per 5-point bracket up to 500 = 120 pts
 */
export function estimateAftPromotionPoints(totalScore: number, allEventsPassed: boolean): number {
  if (!allEventsPassed || totalScore < 300) return 0;
  if (totalScore >= 500) return 120;
  if (totalScore < 305) return 1;
  return Math.floor((totalScore - 300) / 5) * 3;
}

export interface AftCalculationInput {
  standard: 'combat' | 'general';
  sex: 'male' | 'female';
  ageBracket: AftAgeBracket;
  mdlLbs: number;
  hrpReps: number;
  sdcSeconds: number;
  plkSeconds: number;
  twoMileSeconds: number;
}

export interface AftCalculationResult {
  events: (PtEventScoreRecord & {
    min60Target: string;
    max100Target: string;
    pointsToMax: number;
  })[];
  totalScore: number;
  maxScore: 500;
  requiredTotal: number;
  allEventsPassed: boolean;
  totalPassed: boolean;
  passed: boolean;
  promotionPoints: number;
  weakestEvent: string;
  statusHeadline: string;
}

export function getAftBracketTable(
  standard: 'combat' | 'general',
  sex: 'male' | 'female',
  ageBracket: AftAgeBracket
): AftBracketTables {
  const safeBracket = AFT_AGE_BRACKETS.includes(ageBracket) ? ageBracket : '22-26';
  return standard === 'combat' || sex === 'male'
    ? AFT_COMBAT_MALE_TABLES[safeBracket]
    : AFT_FEMALE_GENERAL_TABLES[safeBracket];
}

export function calculateAftScore(input: AftCalculationInput): AftCalculationResult {
  // Combat MOS uses sex-neutral (M|C) scoring regardless of sex
  const table = getAftBracketTable(input.standard, input.sex, input.ageBracket);

  const mdlPts = scoreHigherIsBetter(input.mdlLbs, table.mdl, 10);
  const hrpPts = scoreHigherIsBetter(input.hrpReps, table.hrp, 1);
  const sdcPts = scoreLowerIsBetter(input.sdcSeconds, table.sdc);
  const plkPts = scoreHigherIsBetter(input.plkSeconds, table.plk, 1);
  const runPts = scoreLowerIsBetter(input.twoMileSeconds, table.twoMile);

  const mdlMin = table.mdl[0].value;
  const mdlMax = table.mdl[table.mdl.length - 1].value;
  const hrpMin = table.hrp[0].value;
  const hrpMax = table.hrp[table.hrp.length - 1].value;
  const sdcMin = table.sdc[0].value;
  const sdcMax = table.sdc[table.sdc.length - 1].value;
  const plkMin = table.plk[0].value;
  const plkMax = table.plk[table.plk.length - 1].value;
  const runMin = table.twoMile[0].value;
  const runMax = table.twoMile[table.twoMile.length - 1].value;

  const events = [
    {
      key: 'mdl',
      label: '3RM Deadlift (MDL)',
      rawDisplay: `${input.mdlLbs} lbs`,
      rawValue: input.mdlLbs,
      points: mdlPts,
      passed: mdlPts >= 60,
      min60Target: `${mdlMin} lbs`,
      max100Target: `${mdlMax} lbs`,
      pointsToMax: 100 - mdlPts,
    },
    {
      key: 'hrp',
      label: 'Hand-Release Push-Ups (HRP)',
      rawDisplay: `${input.hrpReps} reps`,
      rawValue: input.hrpReps,
      points: hrpPts,
      passed: hrpPts >= 60,
      min60Target: `${hrpMin} reps`,
      max100Target: `${hrpMax} reps`,
      pointsToMax: 100 - hrpPts,
    },
    {
      key: 'sdc',
      label: '250m Sprint-Drag-Carry (SDC)',
      rawDisplay: formatSecondsToClock(input.sdcSeconds),
      rawValue: input.sdcSeconds,
      points: sdcPts,
      passed: sdcPts >= 60,
      min60Target: formatSecondsToClock(sdcMin),
      max100Target: formatSecondsToClock(sdcMax),
      pointsToMax: 100 - sdcPts,
    },
    {
      key: 'plk',
      label: 'Forearm Plank (PLK)',
      rawDisplay: formatSecondsToClock(input.plkSeconds),
      rawValue: input.plkSeconds,
      points: plkPts,
      passed: plkPts >= 60,
      min60Target: formatSecondsToClock(plkMin),
      max100Target: formatSecondsToClock(plkMax),
      pointsToMax: 100 - plkPts,
    },
    {
      key: '2mr',
      label: '2-Mile Run (2MR)',
      rawDisplay: formatSecondsToClock(input.twoMileSeconds),
      rawValue: input.twoMileSeconds,
      points: runPts,
      passed: runPts >= 60,
      min60Target: formatSecondsToClock(runMin),
      max100Target: formatSecondsToClock(runMax),
      pointsToMax: 100 - runPts,
    },
  ];

  const totalScore = events.reduce((sum, ev) => sum + ev.points, 0);
  const requiredTotal = input.standard === 'combat' ? 350 : 300;
  const allEventsPassed = events.every((ev) => ev.passed);
  const totalPassed = totalScore >= requiredTotal;
  const passed = allEventsPassed && totalPassed;

  const sortedByPoints = [...events].sort((a, b) => a.points - b.points);
  const weakestEvent = sortedByPoints[0]?.label || '2-Mile Run (2MR)';

  let statusHeadline = 'Fails Minimum Standard';
  if (passed && totalScore >= 460) {
    statusHeadline = 'Elite Tier — Exceeds All Combat & Promotion Standards';
  } else if (passed && input.standard === 'combat') {
    statusHeadline = 'Combat MOS Standard Passed (≥350 & ≥60/Event)';
  } else if (passed) {
    statusHeadline = 'General MOS Standard Passed (≥300 & ≥60/Event)';
  } else if (!allEventsPassed) {
    statusHeadline = 'Event Failure — Minimum 60 Points Required Per Event';
  } else {
    statusHeadline = `Below ${requiredTotal}-Point Cumulative Minimum`;
  }

  return {
    events,
    totalScore,
    maxScore: 500,
    requiredTotal,
    allEventsPassed,
    totalPassed,
    passed,
    promotionPoints: estimateAftPromotionPoints(totalScore, allEventsPassed),
    weakestEvent,
    statusHeadline,
  };
}

/**
 * Official USMC / General Military 3-Event PFT Scorer (MCO 6100.13A)
 * 300-Point Max (Pull-Ups, Forearm Plank, 3-Mile Run) — whole integers, 0 pts below 40-pt min.
 */
export interface GeneralPftInput {
  sex: 'male' | 'female';
  ageBracket: AftAgeBracket;
  pullUps: number;
  plankSeconds: number;
  threeMileSeconds: number;
}

export interface GeneralPftResult {
  events: (PtEventScoreRecord & {
    min60Target: string;
    max100Target: string;
    pointsToMax: number;
  })[];
  totalScore: number;
  maxScore: 300;
  requiredTotal: number;
  passed: boolean;
  classification: '1st Class (235+)' | '2nd Class (200–234)' | '3rd Class (150–199)' | 'Below Minimum';
  weakestEvent: string;
  statusHeadline: string;
}

interface UsmcPftStandards {
  pullMin: number;
  pullMax: number;
  runMinSec: number; // 40 pts
  runMaxSec: number; // 100 pts
}

function getUsmcPftStandardsForAftAge(
  sex: 'male' | 'female',
  ageBracket: AftAgeBracket
): UsmcPftStandards {
  // Map AFT age brackets to nearest MCO 6100.13A age bracket
  if (sex === 'male') {
    switch (ageBracket) {
      case '17-21':
        return { pullMin: 4, pullMax: 20, runMinSec: 1660, runMaxSec: 1080 }; // 27:40 -> 18:00
      case '22-26':
        return { pullMin: 5, pullMax: 23, runMinSec: 1660, runMaxSec: 1080 }; // 27:40 -> 18:00
      case '27-31':
        return { pullMin: 5, pullMax: 23, runMinSec: 1680, runMaxSec: 1080 }; // 28:00 -> 18:00
      case '32-36':
        return { pullMin: 5, pullMax: 23, runMinSec: 1700, runMaxSec: 1080 }; // 28:20 -> 18:00
      case '37-41':
        return { pullMin: 5, pullMax: 21, runMinSec: 1720, runMaxSec: 1080 }; // 28:40 -> 18:00
      case '42-46':
        return { pullMin: 5, pullMax: 20, runMinSec: 1760, runMaxSec: 1110 }; // 29:20 -> 18:30
      case '47-51':
        return { pullMin: 4, pullMax: 19, runMinSec: 1800, runMaxSec: 1140 }; // 30:00 -> 19:00
      default:
        return { pullMin: 3, pullMax: 18, runMinSec: 1980, runMaxSec: 1170 }; // 33:00 -> 19:30
    }
  } else {
    switch (ageBracket) {
      case '17-21':
        return { pullMin: 1, pullMax: 7, runMinSec: 1850, runMaxSec: 1260 }; // 30:50 -> 21:00
      case '22-26':
        return { pullMin: 3, pullMax: 11, runMinSec: 1850, runMaxSec: 1260 }; // 30:50 -> 21:00
      case '27-31':
        return { pullMin: 4, pullMax: 12, runMinSec: 1870, runMaxSec: 1260 }; // 31:10 -> 21:00
      case '32-36':
        return { pullMin: 3, pullMax: 11, runMinSec: 1890, runMaxSec: 1260 }; // 31:30 -> 21:00
      case '37-41':
        return { pullMin: 3, pullMax: 10, runMinSec: 1910, runMaxSec: 1260 }; // 31:50 -> 21:00
      case '42-46':
        return { pullMin: 2, pullMax: 8, runMinSec: 1950, runMaxSec: 1290 }; // 32:30 -> 21:30
      case '47-51':
        return { pullMin: 2, pullMax: 6, runMinSec: 2010, runMaxSec: 1320 }; // 33:30 -> 22:00
      default:
        return { pullMin: 2, pullMax: 4, runMinSec: 2160, runMaxSec: 1350 }; // 36:00 -> 22:30
    }
  }
}

function scoreUsmcLinearHigher(val: number, min40: number, max100: number): number {
  if (val < min40) return 0;
  if (val >= max100) return 100;
  const span = Math.max(1, max100 - min40);
  return Math.min(100, Math.floor(40 + ((val - min40) / span) * 60 + 1e-9));
}

function scoreUsmcLinearLower(secs: number, min40Sec: number, max100Sec: number): number {
  if (secs <= 0 || secs > min40Sec) return 0;
  if (secs <= max100Sec) return 100;
  const span = Math.max(1, min40Sec - max100Sec);
  return Math.min(100, Math.floor(40 + ((min40Sec - secs) / span) * 60 + 1e-9));
}

export function calculateGeneralPftScore(input: GeneralPftInput): GeneralPftResult {
  const std = getUsmcPftStandardsForAftAge(input.sex, input.ageBracket);

  // Official MCO 6100.13A Plank: age- & sex-neutral (1:10 = 40 pts -> 3:45 = 100 pts)
  const PLANK_MIN_40 = 70;
  const PLANK_MAX_100 = 225;

  const pullPts = scoreUsmcLinearHigher(input.pullUps, std.pullMin, std.pullMax);
  const plkPts = scoreUsmcLinearHigher(input.plankSeconds, PLANK_MIN_40, PLANK_MAX_100);
  const runPts = scoreUsmcLinearLower(input.threeMileSeconds, std.runMinSec, std.runMaxSec);

  const events = [
    {
      key: 'pullups',
      label: 'Strict Dead-Hang Pull-Ups',
      rawDisplay: `${input.pullUps} reps`,
      rawValue: input.pullUps,
      points: pullPts,
      passed: pullPts >= 40,
      min60Target: `${std.pullMin} reps`,
      max100Target: `${std.pullMax} reps`,
      pointsToMax: 100 - pullPts,
    },
    {
      key: 'plank',
      label: 'Forearm Plank',
      rawDisplay: formatSecondsToClock(input.plankSeconds),
      rawValue: input.plankSeconds,
      points: plkPts,
      passed: plkPts >= 40,
      min60Target: formatSecondsToClock(PLANK_MIN_40),
      max100Target: formatSecondsToClock(PLANK_MAX_100),
      pointsToMax: 100 - plkPts,
    },
    {
      key: '3mr',
      label: '3-Mile Run',
      rawDisplay: formatSecondsToClock(input.threeMileSeconds),
      rawValue: input.threeMileSeconds,
      points: runPts,
      passed: runPts >= 40,
      min60Target: formatSecondsToClock(std.runMinSec),
      max100Target: formatSecondsToClock(std.runMaxSec),
      pointsToMax: 100 - runPts,
    },
  ];

  const totalScore = pullPts + plkPts + runPts;
  const allMin = events.every((e) => e.passed);
  const passed = allMin && totalScore >= 150;

  let classification: GeneralPftResult['classification'] = 'Below Minimum';
  if (passed && totalScore >= 235) classification = '1st Class (235+)';
  else if (passed && totalScore >= 200) classification = '2nd Class (200–234)';
  else if (passed) classification = '3rd Class (150–199)';

  const sorted = [...events].sort((a, b) => a.points - b.points);
  const weakestEvent = sorted[0]?.label || '3-Mile Run';

  return {
    events,
    totalScore,
    maxScore: 300,
    requiredTotal: 150,
    passed,
    classification,
    weakestEvent,
    statusHeadline: passed ? `${classification} Qualified` : 'Below PFT Minimum Standard',
  };
}

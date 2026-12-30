/**
 * Shared 4-Tier Plain-English Effort Scale (EASY / MOD / HARD / MAX)
 *
 * Internal numeric RPE values remain stored in all workout logs, progression rules,
 * e1RM estimators, and Set 1 auto-pacing calculations. All user-facing UI renders
 * ONLY these plain-English effort tiers — never numeric RPE or the word "RPE".
 */

export type EffortTier = 'EASY' | 'MOD' | 'HARD' | 'MAX';

export const EFFORT_TIERS: EffortTier[] = ['EASY', 'MOD', 'HARD', 'MAX'];

export interface EffortTierMeta {
  tier: EffortTier;
  label: EffortTier;
  hint: string;
  legend: string;
  defaultRpe: number;
  topSetRpe: number;
  /** Subtle badge / pill styling blending with the dark tactical theme */
  pillClass: string;
  /** Stronger active/selected styling inside popovers or buttons */
  activePillClass: string;
  /** Plain text color class */
  textClass: string;
  /** Small colored dot indicator */
  dotClass: string;
}

export const EFFORT_TIER_META: Record<EffortTier, EffortTierMeta> = {
  EASY: {
    tier: 'EASY',
    label: 'EASY',
    hint: '4+ clean reps left',
    legend: '4+ clean reps still in the tank',
    defaultRpe: 6,
    topSetRpe: 6,
    pillClass: 'bg-teal-500/12 border-teal-500/35 text-teal-300 hover:bg-teal-500/20',
    activePillClass: 'bg-teal-500/25 border-teal-400 text-teal-100 shadow-sm',
    textClass: 'text-teal-300',
    dotClass: 'bg-teal-400',
  },
  MOD: {
    tier: 'MOD',
    label: 'MOD',
    hint: '~3 clean reps left',
    legend: '~3 clean reps left, smooth bar speed',
    defaultRpe: 7,
    topSetRpe: 7,
    pillClass: 'bg-sky-500/12 border-sky-500/35 text-sky-300 hover:bg-sky-500/20',
    activePillClass: 'bg-sky-500/25 border-sky-400 text-sky-100 shadow-sm',
    textClass: 'text-sky-300',
    dotClass: 'bg-sky-400',
  },
  HARD: {
    tier: 'HARD',
    label: 'HARD',
    hint: '1–2 clean reps left',
    legend: '1–2 clean reps left, bar slows down',
    defaultRpe: 8.5,
    topSetRpe: 9,
    pillClass: 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25',
    activePillClass: 'bg-amber-500/30 border-amber-400 text-amber-100 shadow-sm',
    textClass: 'text-amber-400',
    dotClass: 'bg-amber-400',
  },
  MAX: {
    tier: 'MAX',
    label: 'MAX',
    hint: '0 reps left / failure',
    legend: '0 reps left, could not complete another clean rep',
    defaultRpe: 10,
    topSetRpe: 10,
    pillClass: 'bg-rose-500/15 border-rose-500/45 text-rose-300 hover:bg-rose-500/25',
    activePillClass: 'bg-rose-500/30 border-rose-400 text-rose-100 shadow-sm',
    textClass: 'text-rose-400',
    dotClass: 'bg-rose-500',
  },
};

/**
 * Display mapping (internal numeric RPE -> plain-English tier):
 * - rpe <= 6 (and <= 6.25) -> EASY
 * - rpe === 7 (6.26..7.5)  -> MOD
 * - rpe === 8 || 9 (7.51..9.49) -> HARD
 * - rpe === 10 (>= 9.5)    -> MAX
 */
export function rpeToEffortTier(
  rpe?: number | null,
  fallback: EffortTier = 'HARD'
): EffortTier {
  if (rpe === undefined || rpe === null || Number.isNaN(rpe) || rpe <= 0) {
    return fallback;
  }
  if (rpe <= 6.25) return 'EASY';
  if (rpe <= 7.5) return 'MOD';
  if (rpe < 9.5) return 'HARD';
  return 'MAX';
}

/**
 * Reverse mapping (user selection -> stored numeric value):
 * - "EASY" -> 6
 * - "MOD"  -> 7
 * - "HARD" -> 8.5 (or 9 for top sets)
 * - "MAX"  -> 10
 */
export function effortTierToRpe(tier: EffortTier, isTopSet = false): number {
  const meta = EFFORT_TIER_META[tier];
  return isTopSet ? meta.topSetRpe : meta.defaultRpe;
}

/**
 * Returns full display metadata (label, hint, legend, colors) for either
 * an internal numeric RPE value or an EffortTier.
 */
export function getEffortMeta(
  rpeOrTier?: number | EffortTier | null,
  fallback: EffortTier = 'HARD'
): EffortTierMeta {
  if (
    rpeOrTier === 'EASY' ||
    rpeOrTier === 'MOD' ||
    rpeOrTier === 'HARD' ||
    rpeOrTier === 'MAX'
  ) {
    return EFFORT_TIER_META[rpeOrTier];
  }
  return EFFORT_TIER_META[rpeToEffortTier(rpeOrTier, fallback)];
}

/**
 * Formats an internal numeric RPE range (e.g., 7–8 or 8–8.5) cleanly into
 * tier labels without numbers (e.g., "MOD–HARD" or "HARD").
 */
export function formatEffortRange(lowRpe: number, highRpe: number): string {
  const lowTier = rpeToEffortTier(lowRpe);
  const highTier = rpeToEffortTier(highRpe);
  if (lowTier === highTier) return lowTier;
  return `${lowTier}–${highTier}`;
}

/**
 * Sanitizes any legacy note/cue string that contains numbered RPE references
 * (e.g. "RPE 8", "RPE 8–8.5", "@ RPE 7.5", "(RPE 7)", "RPE ≤ 8.5") into
 * plain-English effort tiers with zero occurrences of "RPE" or effort numbers.
 */
export function sanitizeEffortText(text?: string | null): string {
  if (!text) return '';
  let out = text;

  // Parenthetical ranges: (RPE 7–8) or (RPE 7-8.5)
  out = out.replace(
    /\(\s*RPE\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*\)/gi,
    (_m, a, b) => `(${formatEffortRange(parseFloat(a), parseFloat(b))} effort)`
  );

  // Parenthetical single value: (RPE 7) or (RPE 8.5)
  out = out.replace(
    /\(\s*RPE\s*(\d+(?:\.\d+)?)\s*\)/gi,
    (_m, a) => `(${rpeToEffortTier(parseFloat(a))} effort)`
  );

  // "@ RPE 7.5–8" or "@RPE 8-9"
  out = out.replace(
    /@\s*RPE\s*[:]?\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/gi,
    (_m, a, b) => `@ ${formatEffortRange(parseFloat(a), parseFloat(b))}`
  );

  // "@ RPE 8" or "@RPE 8.5"
  out = out.replace(
    /@\s*RPE\s*[:]?\s*(\d+(?:\.\d+)?)/gi,
    (_m, a) => `@ ${rpeToEffortTier(parseFloat(a))}`
  );

  // "RPE ≤ 8.5" or "RPE <= 8"
  out = out.replace(
    /\bRPE\s*(?:≤|<=)\s*(\d+(?:\.\d+)?)/gi,
    (_m, a) => `${rpeToEffortTier(parseFloat(a))} effort or easier`
  );

  // "Target RPE 7-8" / "Target RPE: 8"
  out = out.replace(
    /\bTarget\s+RPE\s*[:]?\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/gi,
    (_m, a, b) => `Target Effort: ${formatEffortRange(parseFloat(a), parseFloat(b))}`
  );
  out = out.replace(
    /\bTarget\s+RPE\s*[:]?\s*(\d+(?:\.\d+)?)/gi,
    (_m, a) => `Target Effort: ${rpeToEffortTier(parseFloat(a))}`
  );

  // Standalone "RPE 7-8" or "RPE 7–8.5"
  out = out.replace(
    /\bRPE\s*[:]?\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/gi,
    (_m, a, b) => `${formatEffortRange(parseFloat(a), parseFloat(b))} effort`
  );

  // Standalone "RPE 8" or "RPE: 8.5"
  out = out.replace(
    /\bRPE\s*[:]?\s*(\d+(?:\.\d+)?)/gi,
    (_m, a) => `${rpeToEffortTier(parseFloat(a))} effort`
  );

  // Any remaining standalone word "RPE"
  out = out.replace(/\bhigh-RPE\b/gi, 'high-effort');
  out = out.replace(/\bRPE-Guided\b/gi, 'Effort-Guided');
  out = out.replace(/\bRPE\b/gi, 'Effort');

  return out;
}

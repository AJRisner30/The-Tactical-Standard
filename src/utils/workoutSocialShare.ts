import {
  WorkoutSessionLog,
  WorkoutFormat,
  TacticalRankTier,
  isBodyweightExercise,
  isCarryDistanceExercise,
  isExerciseTimed,
  isIntervalRunExercise,
} from '../types';
import { OFFICIAL_LOGO_SRC } from '../components/BrandingLogos';

export type ShareCardFormat = 'story' | 'post';
export type ShareCardTheme = 'obsidian' | 'slate';

export interface WorkoutShareOptions {
  format: ShareCardFormat;
  theme: ShareCardTheme;
  showWeights: boolean;
  showAthleteName: boolean;
  showSetBySet: boolean;
}

export interface ShareableSetItem {
  setNumber: number;
  weightLbs: number;
  reps: number;
  timeSeconds?: number;
  timeFormatted?: string;
  distanceMiles?: number;
  distanceMeters?: number;
  isTimed?: boolean;
  isCarry?: boolean;
  isInterval?: boolean;
  isBodyweight?: boolean;
  rpe?: number;
  amrapRoundsCompleted?: number;
  amrapExtraReps?: number;
  emomRoundsCompleted?: number;
  supersetText?: string;
  supersetTextNoWeight?: string;
  plannedRepsText?: string;
}

export interface ShareableExercise {
  name: string;
  muscleGroup?: string;
  format?: WorkoutFormat;
  sets: ShareableSetItem[];
  plannedSetsCount?: number;
  plannedRepsText?: string;
  restSeconds?: number;
}

export interface ShareableWorkout {
  id: string;
  title: string;
  subtitle?: string;
  date: string;
  athleteName?: string;
  durationMinutes?: number;
  totalVolumeLbs: number;
  totalSets: number;
  totalReps: number;
  isPlanned?: boolean;
  notes?: string;
  readinessScore?: number;
  currentRank?: TacticalRankTier;
  totalSessions?: number;
  sessionStreak?: number;
  adaptationLabel?: string;
  exercises: ShareableExercise[];
}

function formatSecondsCompact(sec?: number): string {
  if (!sec || sec <= 0) return '';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatSingleSetLabel(set: ShareableSetItem, showWeights: boolean): string {
  if (set.plannedRepsText) {
    return set.plannedRepsText;
  }

  if (set.supersetText) {
    return showWeights ? set.supersetText : (set.supersetTextNoWeight || set.supersetText);
  }

  if (set.amrapRoundsCompleted !== undefined && set.amrapRoundsCompleted > 0) {
    return set.amrapExtraReps
      ? `${set.amrapRoundsCompleted} rds + ${set.amrapExtraReps} reps`
      : `${set.amrapRoundsCompleted} rounds`;
  }

  if (set.emomRoundsCompleted !== undefined && set.emomRoundsCompleted > 0) {
    return `${set.emomRoundsCompleted} EMOM rounds`;
  }

  if (set.isInterval) {
    const dist = set.distanceMeters || set.reps;
    const t = set.timeFormatted || formatSecondsCompact(set.timeSeconds);
    if (dist && t) return `${dist}m · ${t}`;
    if (dist) return `${dist}m`;
    return t || 'Interval';
  }

  if (set.isCarry) {
    const dist = set.distanceMeters || set.reps;
    if (showWeights && set.weightLbs > 0) {
      return `${set.weightLbs} lb × ${dist}m`;
    }
    return `${dist}m carry`;
  }

  if (set.isTimed) {
    const t = set.timeFormatted || formatSecondsCompact(set.timeSeconds) || 'Done';
    const parts = [t];
    if (set.distanceMiles && set.distanceMiles > 0) parts.push(`${set.distanceMiles} mi`);
    if (showWeights && set.weightLbs > 0) parts.push(`${set.weightLbs} lb`);
    return parts.join(' · ');
  }

  if (showWeights && set.weightLbs > 0) {
    return `${set.weightLbs} lb × ${set.reps}`;
  }

  if (set.isBodyweight || set.weightLbs <= 0) {
    return `BW × ${set.reps}`;
  }

  return `${set.reps} reps`;
}

export function formatExerciseCompactSummary(ex: ShareableExercise, showWeights: boolean): string {
  if (ex.plannedSetsCount && ex.plannedRepsText) {
    return `${ex.plannedSetsCount} × ${ex.plannedRepsText}`;
  }
  const setCount = ex.sets.length;
  if (setCount === 0) return '0 sets';

  const first = ex.sets[0];
  const allSameReps = ex.sets.every(
    (s) => s.reps === first.reps && !s.isTimed && !s.isInterval && !s.isCarry && !s.supersetText
  );
  const allSameWeight = ex.sets.every((s) => s.weightLbs === first.weightLbs);

  if (allSameReps && first.reps > 0) {
    if (showWeights && allSameWeight && first.weightLbs > 0) {
      return `${setCount} × ${first.reps} @ ${first.weightLbs} lb`;
    }
    if (showWeights && first.weightLbs > 0) {
      const topWeight = Math.max(...ex.sets.map((s) => s.weightLbs));
      return `${setCount} × ${first.reps} (top ${topWeight} lb)`;
    }
    return `${setCount} × ${first.reps}${first.isBodyweight ? ' BW' : ' reps'}`;
  }

  return `${setCount} ${setCount === 1 ? 'set' : 'sets'}`;
}

export interface ShareableWorkoutMeta {
  readinessScore?: number;
  currentRank?: TacticalRankTier;
  totalSessions?: number;
  sessionStreak?: number;
  adaptationLabel?: string;
}

export function workoutLogToShareable(
  log: WorkoutSessionLog,
  fallbackAthleteName?: string,
  meta?: ShareableWorkoutMeta
): ShareableWorkout {
  let totalReps = 0;
  let totalSets = 0;

  const exercises: ShareableExercise[] = (log.exercises || []).map((ex) => {
    const isInterval = Boolean(ex.isIntervalRun || isIntervalRunExercise(ex.exerciseName));
    const isCarry = Boolean(!isInterval && (ex.isCarryDistance || isCarryDistanceExercise(ex.exerciseName)));
    const isBw = isBodyweightExercise(ex.exerciseName);

    const sets: ShareableSetItem[] = (ex.sets || []).map((set) => {
      totalSets += 1;
      const isTimed = Boolean(
        !isInterval && !isCarry && (set.isTimed || ex.isTimed || Boolean(set.timeFormatted) || isExerciseTimed(ex.exerciseName))
      );

      if (!isTimed && !isInterval && !isCarry && set.reps > 0) {
        totalReps += set.reps;
      }

      let supersetText: string | undefined;
      let supersetTextNoWeight: string | undefined;
      if (set.supersetEntries && set.supersetEntries.length > 0) {
        supersetText = set.supersetEntries
          .map((se) => {
            if (se.isTimed && (se.timeFormatted || se.timeSeconds)) {
              return `${se.name} ${se.timeFormatted || formatSecondsCompact(se.timeSeconds)}`;
            }
            if (se.weightLbs > 0) return `${se.name} ${se.weightLbs} lb×${se.reps}`;
            return `${se.name} ×${se.reps}`;
          })
          .join(' + ');
        supersetTextNoWeight = set.supersetEntries
          .map((se) => {
            if (se.isTimed && (se.timeFormatted || se.timeSeconds)) {
              return `${se.name} ${se.timeFormatted || formatSecondsCompact(se.timeSeconds)}`;
            }
            return `${se.name} ×${se.reps}`;
          })
          .join(' + ');
      }

      return {
        setNumber: set.setNumber,
        weightLbs: set.weightLbs || 0,
        reps: set.reps || 0,
        timeSeconds: set.timeSeconds,
        timeFormatted: set.timeFormatted,
        distanceMiles: set.distanceMiles,
        distanceMeters: set.distanceMeters,
        isTimed,
        isCarry,
        isInterval,
        isBodyweight: isBw,
        rpe: set.rpe,
        amrapRoundsCompleted: set.amrapRoundsCompleted,
        amrapExtraReps: set.amrapExtraReps,
        emomRoundsCompleted: set.emomRoundsCompleted,
        supersetText,
        supersetTextNoWeight,
      };
    });

    return {
      name: ex.exerciseName,
      muscleGroup: ex.muscleGroup,
      format: ex.format,
      sets,
    };
  });

  const fallbackAdaptationLabel =
    meta?.adaptationLabel ||
    (log.adaptationTag === 'FLEX BLOCK ADAPTED'
      ? 'Adapted via Flex Block'
      : log.adaptationTag === 'PAIN TOGGLE'
        ? 'Adapted via Pain Toggle'
        : log.adaptationTag === 'FIELD TOGGLE'
          ? 'Field Toggle'
          : undefined);

  return {
    id: log.id,
    title: log.workoutTitle,
    date: log.date,
    athleteName: log.athleteName || fallbackAthleteName,
    durationMinutes: log.durationMinutes,
    totalVolumeLbs: log.totalVolumeLbs || 0,
    totalSets: log.totalSetsCompleted || totalSets,
    totalReps,
    isPlanned: false,
    notes: log.notes,
    readinessScore: meta?.readinessScore,
    currentRank: meta?.currentRank,
    totalSessions: meta?.totalSessions,
    sessionStreak: meta?.sessionStreak,
    adaptationLabel: fallbackAdaptationLabel,
    exercises,
  };
}

export function plannedSessionToShareable(params: {
  id: string;
  title: string;
  subtitle?: string;
  athleteName?: string;
  exercises: Array<{
    name: string;
    muscleGroup?: string;
    sets: number;
    reps: string;
    restSeconds?: number;
  }>;
}): ShareableWorkout {
  const totalSets = params.exercises.reduce((sum, e) => sum + Math.max(1, e.sets || 1), 0);

  return {
    id: params.id,
    title: params.title,
    subtitle: params.subtitle,
    date: new Date().toISOString().split('T')[0],
    athleteName: params.athleteName,
    totalVolumeLbs: 0,
    totalSets,
    totalReps: 0,
    isPlanned: true,
    exercises: params.exercises.map((ex) => {
      const count = Math.max(1, ex.sets || 1);
      return {
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        plannedSetsCount: count,
        plannedRepsText: ex.reps,
        restSeconds: ex.restSeconds,
        sets: Array.from({ length: count }, (_, idx) => ({
          setNumber: idx + 1,
          weightLbs: 0,
          reps: 0,
          plannedRepsText: ex.reps,
        })),
      };
    }),
  };
}

export function formatWorkoutSocialText(
  workout: ShareableWorkout,
  options: WorkoutShareOptions
): string {
  const lines: string[] = [];
  lines.push(`${workout.title.toUpperCase()}`);

  const metaParts: string[] = [workout.date];
  if (options.showAthleteName && workout.athleteName) {
    metaParts.push(workout.athleteName);
  }
  if (workout.durationMinutes && workout.durationMinutes > 0) {
    metaParts.push(`${workout.durationMinutes} min`);
  }
  metaParts.push(`${workout.totalSets} sets`);
  if (options.showWeights && workout.totalVolumeLbs > 0) {
    metaParts.push(`${workout.totalVolumeLbs.toLocaleString()} lbs volume`);
  }
  lines.push(metaParts.join(' · '));
  lines.push('');

  workout.exercises.forEach((ex, index) => {
    const num = `${index + 1}.`;
    if (ex.plannedSetsCount && ex.plannedRepsText) {
      const restPart = ex.restSeconds ? ` (${ex.restSeconds}s rest)` : '';
      lines.push(`${num} ${ex.name} — ${ex.plannedSetsCount} × ${ex.plannedRepsText}${restPart}`);
      return;
    }

    if (options.showSetBySet && ex.sets.length > 0) {
      const setTokens = ex.sets.map((s) => formatSingleSetLabel(s, options.showWeights));
      lines.push(`${num} ${ex.name} (${ex.sets.length} sets)`);
      lines.push(`   ${setTokens.join(' | ')}`);
    } else {
      lines.push(`${num} ${ex.name} — ${formatExerciseCompactSummary(ex, options.showWeights)}`);
    }
  });

  lines.push('');
  if (workout.adaptationLabel) {
    lines.push(`[${workout.adaptationLabel}]`);
  }
  lines.push("Logged today's session on The Tactical Standard. #TheTacticalStandard #BuiltForTheLongHaul");
  lines.push('thetacticalstandard.netlify.app');

  return lines.join('\n');
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function buildSetDisplayLines(
  ctx: CanvasRenderingContext2D,
  ex: ShareableExercise,
  options: WorkoutShareOptions,
  maxWidth: number
): string[] {
  if (ex.plannedSetsCount && ex.plannedRepsText) {
    const restText = ex.restSeconds ? `  ·  Rest ${ex.restSeconds}s` : '';
    const line = `${ex.plannedSetsCount} Sets × ${ex.plannedRepsText}${restText}`;
    return wrapTextLines(ctx, line, maxWidth);
  }

  if (!options.showSetBySet || ex.sets.length === 0) {
    return wrapTextLines(ctx, formatExerciseCompactSummary(ex, options.showWeights), maxWidth);
  }

  const tokens = ex.sets.map(
    (s) => `S${s.setNumber}: ${formatSingleSetLabel(s, options.showWeights)}`
  );

  // Pack tokens neatly across lines separated by "  ·  " so EVERY set is displayed cleanly
  const lines: string[] = [];
  let currentLine = '';

  for (const token of tokens) {
    const candidate = currentLine ? `${currentLine}   ·   ${token}` : token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = token;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

interface MeasuredExerciseCard {
  exercise: ShareableExercise;
  index: number;
  titleLines: string[];
  setLines: string[];
  height: number;
}

export async function renderWorkoutShareCard(
  workout: ShareableWorkout,
  options: WorkoutShareOptions
): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  // Wait briefly for web fonts if available
  try {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
  } catch {}

  const logoImg = await loadImage(OFFICIAL_LOGO_SRC);

  const width = 1080;
  const minHeight = options.format === 'story' ? 1920 : 1350;
  const padX = 64;
  const contentWidth = width - padX * 2;

  const isObsidian = options.theme === 'obsidian';
  const palette = isObsidian
    ? {
        bgTop: '#0B0E14',
        bgBottom: '#07090D',
        glow: 'rgba(245, 158, 11, 0.14)',
        surface: '#121722',
        surfaceAlt: '#151B28',
        border: '#242E42',
        borderAccent: 'rgba(245, 158, 11, 0.45)',
        textPrimary: '#FFFFFF',
        textSecondary: '#A8B3C7',
        textMuted: '#6B778D',
        accent: '#F59E0B',
        accentSoft: '#FCD34D',
        emerald: '#34D399',
      }
    : {
        bgTop: '#141B27',
        bgBottom: '#0D121B',
        glow: 'rgba(251, 191, 36, 0.10)',
        surface: '#1A2333',
        surfaceAlt: '#1E293B',
        border: '#2F3D55',
        borderAccent: 'rgba(251, 191, 36, 0.5)',
        textPrimary: '#F8FAFC',
        textSecondary: '#CBD5E1',
        textMuted: '#8B9BB4',
        accent: '#FBBF24',
        accentSoft: '#FDE68A',
        emerald: '#34D399',
      };

  // Scratch canvas for exact text measurement
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d')!;

  const useTwoColumns = options.format === 'post' && workout.exercises.length >= 6;
  const colGap = 24;
  const cardWidth = useTwoColumns ? (contentWidth - colGap) / 2 : contentWidth;

  const titleFontSize = useTwoColumns ? 26 : workout.exercises.length > 8 ? 27 : 31;
  const setFontSize = useTwoColumns ? 20 : workout.exercises.length > 8 ? 22 : 24;
  const titleLineHeight = Math.round(titleFontSize * 1.25);
  const setLineHeight = Math.round(setFontSize * 1.48);
  const cardPadX = useTwoColumns ? 24 : 30;
  const cardPadY = useTwoColumns ? 20 : 24;
  const cardGapY = useTwoColumns ? 18 : 18;

  // Measure header workout title
  mCtx.font = `800 58px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  const workoutTitleLines = wrapTextLines(mCtx, workout.title.toUpperCase(), contentWidth);

  // Measure every single exercise card so NOTHING is ever truncated
  const measuredCards: MeasuredExerciseCard[] = workout.exercises.map((ex, idx) => {
    const innerTextWidth = cardWidth - cardPadX * 2;
    const badgeSpace = 115;
    mCtx.font = `700 ${titleFontSize}px "Outfit", system-ui, sans-serif`;
    const titleLines = wrapTextLines(mCtx, `${idx + 1}. ${ex.name}`, innerTextWidth - badgeSpace);

    mCtx.font = `600 ${setFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    const setLines = buildSetDisplayLines(mCtx, ex, options, innerTextWidth);

    const height =
      cardPadY * 2 +
      titleLines.length * titleLineHeight +
      10 +
      setLines.length * setLineHeight;

    return {
      exercise: ex,
      index: idx,
      titleLines,
      setLines,
      height,
    };
  });

  // Build Operator Telemetry Chips (Readiness, Rank, Streak / Total Sessions)
  const operatorTelemetry: Array<{ label: string; value: string; tone: 'amber' | 'emerald' | 'slate' }> = [];
  if (typeof workout.readinessScore === 'number' && workout.readinessScore > 0) {
    operatorTelemetry.push({
      label: 'READINESS',
      value: `${Math.round(workout.readinessScore)}/100`,
      tone: 'emerald',
    });
  }
  if (workout.currentRank) {
    operatorTelemetry.push({
      label: 'OPERATOR RANK',
      value: workout.currentRank.toUpperCase(),
      tone: 'amber',
    });
  }
  if (
    (typeof workout.sessionStreak === 'number' && workout.sessionStreak > 0) ||
    (typeof workout.totalSessions === 'number' && workout.totalSessions > 0)
  ) {
    const parts: string[] = [];
    if (workout.sessionStreak && workout.sessionStreak > 0) {
      parts.push(`${workout.sessionStreak}D STREAK`);
    }
    if (workout.totalSessions && workout.totalSessions > 0) {
      parts.push(`${workout.totalSessions} SESSIONS`);
    }
    operatorTelemetry.push({
      label: 'CONSISTENCY',
      value: parts.join(' · '),
      tone: 'slate',
    });
  }

  const hasAdaptationBadge = Boolean(workout.adaptationLabel);
  const hasTelemetryStrip = operatorTelemetry.length > 0;

  // Compute vertical layout heights
  const topHeaderY = 64;
  const brandRowHeight = 96;
  const titleBlockTop = topHeaderY + brandRowHeight + 34;
  const subtitleExtra = workout.subtitle ? 34 : 0;
  const adaptationBadgeExtra = hasAdaptationBadge ? 54 : 0;
  const titleBlockHeight = workoutTitleLines.length * 64 + subtitleExtra + adaptationBadgeExtra + 12;
  const telemetryStripTop = titleBlockTop + titleBlockHeight + 14;
  const telemetryStripHeight = hasTelemetryStrip ? 88 : 0;
  const statsRowTop = hasTelemetryStrip
    ? telemetryStripTop + telemetryStripHeight + 18
    : titleBlockTop + titleBlockHeight + 18;
  const statsRowHeight = 118;
  const sectionLabelTop = statsRowTop + statsRowHeight + 40;
  const listTop = sectionLabelTop + 34;

  let listHeight = 0;
  const cardPositions: Array<{ card: MeasuredExerciseCard; x: number; y: number }> = [];

  if (useTwoColumns) {
    let leftY = listTop;
    let rightY = listTop;
    for (const card of measuredCards) {
      if (leftY <= rightY) {
        cardPositions.push({ card, x: padX, y: leftY });
        leftY += card.height + cardGapY;
      } else {
        cardPositions.push({ card, x: padX + cardWidth + colGap, y: rightY });
        rightY += card.height + cardGapY;
      }
    }
    listHeight = Math.max(leftY, rightY) - listTop;
  } else {
    let curY = listTop;
    for (const card of measuredCards) {
      cardPositions.push({ card, x: padX, y: curY });
      curY += card.height + cardGapY;
    }
    listHeight = curY - listTop;
  }

  const footerHeight = 136;
  const requiredHeight = listTop + listHeight + 48 + footerHeight;
  const height = Math.max(minHeight, Math.ceil(requiredHeight));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // 1. Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, palette.bgTop);
  bgGrad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top tactical amber radial aura
  const aura = ctx.createRadialGradient(width * 0.5, 120, 40, width * 0.5, 180, 620);
  aura.addColorStop(0, palette.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, width, 800);

  // Subtle outer frame border
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 28);
  ctx.stroke();

  // Top gold accent bar
  const topBarGrad = ctx.createLinearGradient(padX, 0, width - padX, 0);
  topBarGrad.addColorStop(0, '#D97706');
  topBarGrad.addColorStop(0.5, '#FBBF24');
  topBarGrad.addColorStop(1, '#D97706');
  ctx.fillStyle = topBarGrad;
  drawRoundedRect(ctx, padX, 24, contentWidth, 6, 3);
  ctx.fill();

  // 2. Brand Header (Logo + Wordmark + Date/Athlete)
  let brandTextX = padX;
  if (logoImg) {
    const logoSize = 96;
    ctx.drawImage(logoImg, padX, topHeaderY, logoSize, logoSize);
    brandTextX = padX + logoSize + 22;
  }

  ctx.textBaseline = 'top';
  ctx.font = `800 34px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText('THE TACTICAL ', brandTextX, topHeaderY + 14);
  const firstPartWidth = ctx.measureText('THE TACTICAL ').width;
  ctx.fillStyle = palette.accent;
  ctx.fillText('STANDARD', brandTextX + firstPartWidth, topHeaderY + 14);

  ctx.font = `600 20px "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textSecondary;
  const subParts = [workout.isPlanned ? 'Workout Protocol' : 'Completed Session', workout.date];
  if (options.showAthleteName && workout.athleteName) {
    subParts.push(workout.athleteName);
  }
  ctx.fillText(subParts.join('  ·  '), brandTextX, topHeaderY + 56);

  // Hairline divider under header
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, topHeaderY + brandRowHeight + 16);
  ctx.lineTo(width - padX, topHeaderY + brandRowHeight + 16);
  ctx.stroke();

  // 3. Workout Title + Optional Subtitle + Adaptation Badge
  ctx.font = `800 58px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textPrimary;
  workoutTitleLines.forEach((line, i) => {
    ctx.fillText(line, padX, titleBlockTop + i * 64);
  });

  let afterTitleY = titleBlockTop + workoutTitleLines.length * 64 + 6;
  if (workout.subtitle) {
    ctx.font = `500 22px "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(workout.subtitle, padX, afterTitleY);
    afterTitleY += 34;
  }

  if (workout.adaptationLabel) {
    const badgeText = workout.adaptationLabel.toUpperCase();
    ctx.font = `700 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const textW = ctx.measureText(badgeText).width;
    const badgeW = textW + 40;
    const badgeH = 38;
    const badgeY = afterTitleY + 4;

    drawRoundedRect(ctx, padX, badgeY, badgeW, badgeH, 10);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#6EE7B7';
    ctx.fillText(badgeText, padX + 20, badgeY + 10);
  }

  // 3b. Operator Telemetry Strip (Readiness Score, Current Rank, Streak / Total Sessions)
  if (hasTelemetryStrip) {
    const chipGap = 16;
    const chipW = (contentWidth - chipGap * (operatorTelemetry.length - 1)) / operatorTelemetry.length;
    operatorTelemetry.forEach((item, idx) => {
      const cx = padX + idx * (chipW + chipGap);
      drawRoundedRect(ctx, cx, telemetryStripTop, chipW, telemetryStripHeight, 14);
      ctx.fillStyle =
        item.tone === 'amber'
          ? 'rgba(245, 158, 11, 0.10)'
          : item.tone === 'emerald'
            ? 'rgba(16, 185, 129, 0.10)'
            : palette.surfaceAlt;
      ctx.fill();
      ctx.strokeStyle =
        item.tone === 'amber'
          ? 'rgba(245, 158, 11, 0.45)'
          : item.tone === 'emerald'
            ? 'rgba(16, 185, 129, 0.45)'
            : palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `700 15px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText(item.label, cx + 20, telemetryStripTop + 16);

      ctx.font = `800 28px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
      ctx.fillStyle =
        item.tone === 'amber'
          ? palette.accent
          : item.tone === 'emerald'
            ? palette.emerald
            : palette.textPrimary;
      ctx.fillText(item.value, cx + 20, telemetryStripTop + 42);
    });
  }

  // 4. Key Summary Metrics Row
  const metrics: Array<{ label: string; value: string; accent?: boolean }> = [
    { label: 'EXERCISES', value: String(workout.exercises.length) },
    { label: 'TOTAL SETS', value: String(workout.totalSets), accent: true },
  ];

  if (workout.totalReps > 0) {
    metrics.push({ label: 'TOTAL REPS', value: workout.totalReps.toLocaleString() });
  } else if (workout.durationMinutes && workout.durationMinutes > 0) {
    metrics.push({ label: 'DURATION', value: `${workout.durationMinutes} min` });
  }

  if (options.showWeights && workout.totalVolumeLbs > 0) {
    metrics.push({
      label: 'VOLUME',
      value: `${workout.totalVolumeLbs.toLocaleString()} lb`,
      accent: true,
    });
  } else if (workout.durationMinutes && workout.durationMinutes > 0 && workout.totalReps > 0) {
    metrics.push({ label: 'DURATION', value: `${workout.durationMinutes} min` });
  }

  const statGap = 18;
  const statW = (contentWidth - statGap * (metrics.length - 1)) / metrics.length;
  metrics.forEach((m, i) => {
    const sx = padX + i * (statW + statGap);
    drawRoundedRect(ctx, sx, statsRowTop, statW, statsRowHeight, 16);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `700 17px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = palette.textMuted;
    ctx.fillText(m.label, sx + 22, statsRowTop + 20);

    ctx.font = `800 38px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = m.accent ? palette.accent : palette.textPrimary;
    ctx.fillText(m.value, sx + 22, statsRowTop + 52);
  });

  // 5. Section Header for Exercises
  ctx.font = `700 19px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = palette.accent;
  ctx.fillText(
    options.showSetBySet ? 'COMPLETE EXERCISE, SET & REP LOG' : 'EXERCISE & SET SUMMARY',
    padX,
    sectionLabelTop
  );

  // 6. Exercise Breakdown Cards
  for (const pos of cardPositions) {
    const { card, x, y } = pos;
    drawRoundedRect(ctx, x, y, cardWidth, card.height, 16);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Exercise Title
    ctx.font = `700 ${titleFontSize}px "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = palette.textPrimary;
    card.titleLines.forEach((line, li) => {
      ctx.fillText(line, x + cardPadX, y + cardPadY + li * titleLineHeight);
    });

    // Right-aligned set count text (clean unboxed metadata)
    const setCountLabel = `${card.exercise.sets.length} ${
      card.exercise.sets.length === 1 ? 'set' : 'sets'
    }`;
    ctx.font = `700 ${Math.max(18, setFontSize - 2)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = palette.accentSoft;
    const countW = ctx.measureText(setCountLabel).width;
    ctx.fillText(setCountLabel, x + cardWidth - cardPadX - countW, y + cardPadY + 4);

    // Every single set & rep line
    const setsStartY = y + cardPadY + card.titleLines.length * titleLineHeight + 10;
    ctx.font = `600 ${setFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    ctx.fillStyle = palette.textSecondary;
    card.setLines.forEach((sLine, si) => {
      ctx.fillText(sLine, x + cardPadX, setsStartY + si * setLineHeight);
    });
  }

  // 7. Footer Bar
  const footerY = height - footerHeight;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY);
  ctx.lineTo(width - padX, footerY);
  ctx.stroke();

  ctx.font = `800 24px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText('THE TACTICAL STANDARD', padX, footerY + 32);

  ctx.font = `600 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = palette.accent;
  ctx.fillText('thetacticalstandard.netlify.app', padX, footerY + 66);

  ctx.font = `700 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = palette.textSecondary;
  const tagText = '#BuiltForTheLongHaul';
  const tagW = ctx.measureText(tagText).width;
  ctx.fillText(tagText, width - padX - tagW, footerY + 48);

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to export PNG blob'));
    }, 'image/png');
  });

  return { dataUrl, blob, width, height };
}

export function canUseNativeFileShare(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  return true;
}

export async function triggerDownloadPng(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function shareWorkoutCardNative(params: {
  blob: Blob;
  filename: string;
  title: string;
  caption: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([params.blob], params.filename, { type: 'image/png' });

  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: params.title,
          text: params.caption,
          files: [file],
        });
        return 'shared';
      }
      // Fallback: share text natively if file sharing is unsupported by desktop browser
      await navigator.share({
        title: params.title,
        text: params.caption,
      });
      return 'shared';
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
  }

  // Fallback for desktop / iframe environments where Web Share API is blocked: download PNG directly
  await triggerDownloadPng(params.blob, params.filename);
  return 'downloaded';
}

export type SelfieOverlayStyle = 'hud' | 'editorial' | 'minimal';

export interface SelfieOverlayOptions {
  format: ShareCardFormat;
  overlayStyle: SelfieOverlayStyle;
  showWeights: boolean;
  showAthleteName: boolean;
  showExercises: boolean;
  mirrorPhoto: boolean;
  customTagline?: string;
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  options: { mirror?: boolean; focusY?: number } = {}
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const targetRatio = dw / dh;
  const imgRatio = iw / ih;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  const focusY = options.focusY ?? 0.35;

  if (imgRatio > targetRatio) {
    // Source is wider than target — crop horizontally centered
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    // Source is taller than target — crop vertically biased slightly toward top/face
    sh = iw / targetRatio;
    sy = (ih - sh) * focusY;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();

  if (options.mirror) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

function getTopHighlightExercises(
  workout: ShareableWorkout,
  showWeights: boolean,
  maxCount: number
): Array<{ name: string; detail: string }> {
  const items = workout.exercises.slice(0, maxCount).map((ex) => ({
    name: ex.name,
    detail: formatExerciseCompactSummary(ex, showWeights),
  }));
  return items;
}

function buildKeyMetrics(
  workout: ShareableWorkout,
  showWeights: boolean
): Array<{ label: string; value: string; accent?: boolean }> {
  const metrics: Array<{ label: string; value: string; accent?: boolean }> = [];

  if (workout.durationMinutes && workout.durationMinutes > 0) {
    metrics.push({ label: 'DURATION', value: `${workout.durationMinutes} min` });
  }

  metrics.push({
    label: 'SETS',
    value: String(workout.totalSets),
    accent: true,
  });

  if (showWeights && workout.totalVolumeLbs > 0) {
    metrics.push({
      label: 'VOLUME',
      value: `${workout.totalVolumeLbs.toLocaleString()} lb`,
      accent: true,
    });
  } else if (workout.totalReps > 0) {
    metrics.push({
      label: 'REPS',
      value: workout.totalReps.toLocaleString(),
    });
  }

  metrics.push({
    label: 'LIFTS',
    value: String(workout.exercises.length),
  });

  return metrics.slice(0, 4);
}

/**
 * Composites a post-workout selfie photo with high-contrast tactical workout telemetry overlay.
 * Outputs 1080×1920 (Story 9:16) or 1080×1350 (Feed Post 4:5) PNG.
 */
export async function renderWorkoutSelfieOverlay(
  workout: ShareableWorkout,
  photoSrc: string,
  options: SelfieOverlayOptions
): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  try {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
  } catch {}

  const [photoImg, logoImg] = await Promise.all([
    loadImage(photoSrc),
    loadImage(OFFICIAL_LOGO_SRC),
  ]);

  if (!photoImg) {
    throw new Error('Could not load the captured photo.');
  }

  const width = 1080;
  const height = options.format === 'story' ? 1920 : 1350;
  const padX = 64;
  const contentWidth = width - padX * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base dark backdrop
  ctx.fillStyle = '#090b0d';
  ctx.fillRect(0, 0, width, height);

  const metrics = buildKeyMetrics(workout, options.showWeights);
  const maxExercises =
    options.overlayStyle === 'minimal'
      ? 3
      : options.format === 'story'
        ? 5
        : 3;
  const exerciseRows = options.showExercises
    ? getTopHighlightExercises(workout, options.showWeights, maxExercises)
    : [];
  const remainingCount = Math.max(0, workout.exercises.length - exerciseRows.length);

  if (options.overlayStyle === 'editorial') {
    // ── STYLE 2: SPLIT EDITORIAL FRAME ──────────────────────────────────────
    const panelHeight =
      options.format === 'story'
        ? options.showExercises && exerciseRows.length > 0
          ? 640
          : 440
        : options.showExercises && exerciseRows.length > 0
          ? 520
          : 370;
    const photoAreaHeight = height - panelHeight + 80;

    // Draw selfie in upper portion
    drawImageCover(ctx, photoImg, 0, 0, width, photoAreaHeight, {
      mirror: options.mirrorPhoto,
      focusY: 0.3,
    });

    // Subtle top scrim for brand header
    const topScrim = ctx.createLinearGradient(0, 0, 0, 220);
    topScrim.addColorStop(0, 'rgba(7, 9, 13, 0.72)');
    topScrim.addColorStop(1, 'rgba(7, 9, 13, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, 220);

    // Feathered transition into bottom telemetry panel
    const seamTop = height - panelHeight - 90;
    const seamGrad = ctx.createLinearGradient(0, seamTop, 0, height - panelHeight + 85);
    seamGrad.addColorStop(0, 'rgba(9, 11, 13, 0)');
    seamGrad.addColorStop(0.55, 'rgba(9, 11, 13, 0.88)');
    seamGrad.addColorStop(1, '#090b0d');
    ctx.fillStyle = seamGrad;
    ctx.fillRect(0, seamTop, width, 180);

    // Solid bottom panel
    ctx.fillStyle = '#090b0d';
    ctx.fillRect(0, height - panelHeight + 70, width, panelHeight);

    // Top-left brand crest + lockup
    ctx.textBaseline = 'top';
    let bx = padX;
    if (logoImg) {
      ctx.drawImage(logoImg, padX, 46, 62, 62);
      bx = padX + 78;
    }
    ctx.font = `800 30px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('THE TACTICAL ', bx, 54);
    const w1 = ctx.measureText('THE TACTICAL ').width;
    ctx.fillStyle = '#F59E0B';
    ctx.fillText('STANDARD', bx + w1, 54);

    ctx.font = `600 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(workout.date, bx, 88);

    // Top-right athlete name (clean unboxed text)
    if (options.showAthleteName && workout.athleteName) {
      ctx.font = `700 21px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      const nameW = ctx.measureText(workout.athleteName).width;
      ctx.fillText(workout.athleteName, width - padX - nameW, 64);
    }

    // Bottom editorial content
    let cursorY = height - panelHeight + 24;

    // Gold accent rule
    ctx.fillStyle = '#F59E0B';
    drawRoundedRect(ctx, padX, cursorY, 72, 5, 2.5);
    ctx.fill();
    cursorY += 20;

    // Workout title
    ctx.font = `800 54px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    const titleLines = wrapTextLines(ctx, workout.title.toUpperCase(), contentWidth).slice(0, 2);
    titleLines.forEach((line) => {
      ctx.fillText(line, padX, cursorY);
      cursorY += 58;
    });

    if (options.customTagline && options.customTagline.trim()) {
      ctx.font = `500 21px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#FCD34D';
      ctx.fillText(options.customTagline.trim().slice(0, 68), padX, cursorY + 2);
      cursorY += 32;
    }

    cursorY += 16;

    // KPI metric cards
    const statGap = 16;
    const statW = (contentWidth - statGap * (metrics.length - 1)) / metrics.length;
    const statH = 104;
    metrics.forEach((m, idx) => {
      const sx = padX + idx * (statW + statGap);
      drawRoundedRect(ctx, sx, cursorY, statW, statH, 14);
      ctx.fillStyle = '#121722';
      ctx.fill();
      ctx.strokeStyle = '#242E42';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `700 16px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#8B9BB4';
      ctx.fillText(m.label, sx + 20, cursorY + 18);

      ctx.font = `800 36px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = m.accent ? '#F59E0B' : '#FFFFFF';
      ctx.fillText(m.value, sx + 20, cursorY + 46);
    });
    cursorY += statH + 26;

    // Optional exercise highlight list
    if (exerciseRows.length > 0) {
      exerciseRows.forEach((row) => {
        ctx.font = `600 22px "Outfit", system-ui, sans-serif`;
        ctx.fillStyle = '#F1F5F9';
        const detailText = row.detail;
        ctx.font = `600 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const detailW = ctx.measureText(detailText).width;
        const maxNameW = contentWidth - detailW - 28;

        ctx.font = `600 22px "Outfit", system-ui, sans-serif`;
        let displayName = row.name;
        while (ctx.measureText(displayName).width > maxNameW && displayName.length > 6) {
          displayName = `${displayName.slice(0, -2)}…`;
        }
        ctx.fillText(displayName, padX, cursorY);

        ctx.font = `600 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#FCD34D';
        ctx.fillText(detailText, width - padX - detailW, cursorY + 2);

        cursorY += 36;
      });

      if (remainingCount > 0) {
        ctx.font = `500 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#6B778D';
        ctx.fillText(`+ ${remainingCount} more ${remainingCount === 1 ? 'exercise' : 'exercises'} logged`, padX, cursorY + 2);
      }
    }

    // Bottom quiet footer
    const footerY = height - 62;
    ctx.strokeStyle = '#1E2635';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, footerY - 16);
    ctx.lineTo(width - padX, footerY - 16);
    ctx.stroke();

    ctx.font = `600 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('thetacticalstandard.netlify.app', padX, footerY);

    ctx.font = `700 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#F59E0B';
    const hash = '#TheTacticalStandard';
    ctx.fillText(hash, width - padX - ctx.measureText(hash).width, footerY);
  } else if (options.overlayStyle === 'minimal') {
    // ── STYLE 3: MINIMAL CLEAN STAMP (MAX PHOTO VISIBILITY) ─────────────────
    drawImageCover(ctx, photoImg, 0, 0, width, height, {
      mirror: options.mirrorPhoto,
      focusY: 0.35,
    });

    // Subtle top vignette
    const topScrim = ctx.createLinearGradient(0, 0, 0, 210);
    topScrim.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
    topScrim.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, 210);

    // Subtle bottom-left vignette for ultra-clean legibility
    const bottomScrimStart = height - (options.format === 'story' ? 680 : 540);
    const botScrim = ctx.createLinearGradient(0, bottomScrimStart, 0, height);
    botScrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    botScrim.addColorStop(0.45, 'rgba(7, 9, 13, 0.52)');
    botScrim.addColorStop(1, 'rgba(7, 9, 13, 0.88)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, bottomScrimStart, width, height - bottomScrimStart);

    ctx.textBaseline = 'top';
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;

    // Top-left minimal logo + brand
    let bx = padX;
    if (logoImg) {
      ctx.drawImage(logoImg, padX, 48, 56, 56);
      bx = padX + 70;
    }
    ctx.font = `800 28px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('THE TACTICAL ', bx, 58);
    const tw = ctx.measureText('THE TACTICAL ').width;
    ctx.fillStyle = '#FBBF24';
    ctx.fillText('STANDARD', bx + tw, 58);

    // Hero stat calculation
    const heroMetric =
      options.showWeights && workout.totalVolumeLbs > 0
        ? { value: `${workout.totalVolumeLbs.toLocaleString()} LB`, label: 'TOTAL VOLUME' }
        : { value: `${workout.totalSets} SETS`, label: 'WORKOUT COMPLETE' };

    const extraRowsH = exerciseRows.length > 0 ? exerciseRows.length * 34 + 26 : 0;
    const taglineH = options.customTagline && options.customTagline.trim() ? 36 : 0;
    let cursorY = height - 265 - extraRowsH - taglineH;

    // Hero stat label + giant figure
    ctx.font = `700 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#FBBF24';
    ctx.fillText(heroMetric.label, padX, cursorY);
    cursorY += 28;

    ctx.font = `800 92px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(heroMetric.value, padX, cursorY);
    cursorY += 96;

    // Workout title
    ctx.font = `700 34px "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    const titleText =
      workout.title.length > 42 ? `${workout.title.slice(0, 40)}…` : workout.title;
    ctx.fillText(titleText, padX, cursorY);
    cursorY += 44;

    if (options.customTagline && options.customTagline.trim()) {
      ctx.font = `500 22px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(options.customTagline.trim().slice(0, 64), padX, cursorY);
      cursorY += 34;
    }

    // Inline stat strip with · separators
    const inlineParts: string[] = [];
    if (workout.durationMinutes && workout.durationMinutes > 0) {
      inlineParts.push(`${workout.durationMinutes} min`);
    }
    inlineParts.push(`${workout.exercises.length} exercises`);
    inlineParts.push(`${workout.totalSets} sets`);
    if (options.showAthleteName && workout.athleteName) {
      inlineParts.push(workout.athleteName);
    }
    inlineParts.push(workout.date);

    ctx.font = `600 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(inlineParts.join('  ·  '), padX, cursorY);
    cursorY += 40;

    if (exerciseRows.length > 0) {
      exerciseRows.forEach((row) => {
        ctx.font = `600 20px "Outfit", system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        const line = `${row.name}  —  ${row.detail}`;
        ctx.fillText(line.length > 56 ? `${line.slice(0, 54)}…` : line, padX, cursorY);
        cursorY += 32;
      });
    }

    ctx.restore();
  } else {
    // ── STYLE 1: TACTICAL HUD (FULL-BLEED PHOTO + MEASURED SCRIMS) ──────────
    drawImageCover(ctx, photoImg, 0, 0, width, height, {
      mirror: options.mirrorPhoto,
      focusY: 0.35,
    });

    // Top measured scrim
    const topScrim = ctx.createLinearGradient(0, 0, 0, 260);
    topScrim.addColorStop(0, 'rgba(7, 9, 13, 0.84)');
    topScrim.addColorStop(0.65, 'rgba(7, 9, 13, 0.34)');
    topScrim.addColorStop(1, 'rgba(7, 9, 13, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, 260);

    // Measure bottom HUD content height so scrim adapts cleanly without covering the face
    ctx.font = `800 56px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    const titleLines = wrapTextLines(ctx, workout.title.toUpperCase(), contentWidth).slice(0, 2);
    const titleH = titleLines.length * 60;
    const taglineH = options.customTagline && options.customTagline.trim() ? 36 : 0;
    const exercisesH =
      exerciseRows.length > 0
        ? 34 + exerciseRows.length * 38 + (remainingCount > 0 ? 28 : 0)
        : 0;
    const hudContentHeight = 24 + titleH + taglineH + 26 + 104 + exercisesH + 74;
    const hudTop = height - hudContentHeight - 44;

    // Bottom measured contrast scrim
    const scrimStart = Math.max(height * 0.36, hudTop - 200);
    const bottomScrim = ctx.createLinearGradient(0, scrimStart, 0, height);
    bottomScrim.addColorStop(0, 'rgba(7, 9, 13, 0)');
    bottomScrim.addColorStop(0.32, 'rgba(7, 9, 13, 0.68)');
    bottomScrim.addColorStop(0.68, 'rgba(7, 9, 13, 0.90)');
    bottomScrim.addColorStop(1, 'rgba(7, 9, 13, 0.97)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, scrimStart, width, height - scrimStart);

    // Subtle crisp inner framing stroke
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 26, 26, width - 52, height - 52, 24);
    ctx.stroke();

    // Top-left brand crest & wordmark
    ctx.textBaseline = 'top';
    let bx = padX;
    if (logoImg) {
      ctx.drawImage(logoImg, padX, 52, 68, 68);
      bx = padX + 84;
    }
    ctx.font = `800 32px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('THE TACTICAL ', bx, 58);
    const partW = ctx.measureText('THE TACTICAL ').width;
    ctx.fillStyle = '#F59E0B';
    ctx.fillText('STANDARD', bx + partW, 58);

    ctx.font = `600 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('POST-WORKOUT LOG', bx, 95);

    // Top-right date + athlete
    ctx.textAlign = 'right';
    ctx.font = `700 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#FBBF24';
    ctx.fillText(workout.date, width - padX, 60);
    if (options.showAthleteName && workout.athleteName) {
      ctx.font = `600 20px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(workout.athleteName, width - padX, 90);
    }
    ctx.textAlign = 'left';

    // Bottom HUD telemetry block
    let cursorY = hudTop;

    // Gold accent rule
    const barGrad = ctx.createLinearGradient(padX, 0, padX + 96, 0);
    barGrad.addColorStop(0, '#F59E0B');
    barGrad.addColorStop(1, '#FDE68A');
    ctx.fillStyle = barGrad;
    drawRoundedRect(ctx, padX, cursorY, 84, 5, 2.5);
    ctx.fill();
    cursorY += 20;

    // Workout Title
    ctx.font = `800 56px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    titleLines.forEach((line) => {
      ctx.fillText(line, padX, cursorY);
      cursorY += 60;
    });

    if (options.customTagline && options.customTagline.trim()) {
      ctx.font = `500 22px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(options.customTagline.trim().slice(0, 68), padX, cursorY + 2);
      cursorY += 36;
    }

    cursorY += 18;

    // Frosted tactical telemetry bar with hairline dividers
    drawRoundedRect(ctx, padX, cursorY, contentWidth, 102, 16);
    ctx.fillStyle = 'rgba(15, 20, 29, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const colW = contentWidth / metrics.length;
    metrics.forEach((m, idx) => {
      const mx = padX + idx * colW;
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, cursorY + 20);
        ctx.lineTo(mx, cursorY + 82);
        ctx.stroke();
      }

      ctx.font = `700 16px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(m.label, mx + 24, cursorY + 18);

      ctx.font = `800 38px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = m.accent ? '#FBBF24' : '#FFFFFF';
      ctx.fillText(m.value, mx + 24, cursorY + 46);
    });
    cursorY += 126;

    // Exercise highlights
    if (exerciseRows.length > 0) {
      ctx.font = `700 16px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('SESSION BREAKDOWN', padX, cursorY);
      cursorY += 30;

      exerciseRows.forEach((row) => {
        ctx.font = `600 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const detailW = ctx.measureText(row.detail).width;
        const maxNameW = contentWidth - detailW - 28;

        ctx.font = `600 22px "Outfit", system-ui, sans-serif`;
        ctx.fillStyle = '#F8FAFC';
        let displayName = row.name;
        while (ctx.measureText(displayName).width > maxNameW && displayName.length > 6) {
          displayName = `${displayName.slice(0, -2)}…`;
        }
        ctx.fillText(displayName, padX, cursorY);

        ctx.font = `600 20px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#FCD34D';
        ctx.fillText(row.detail, width - padX - detailW, cursorY + 2);

        cursorY += 38;
      });

      if (remainingCount > 0) {
        ctx.font = `500 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = '#94A3B8';
        ctx.fillText(
          `+ ${remainingCount} more ${remainingCount === 1 ? 'exercise' : 'exercises'} completed`,
          padX,
          cursorY + 2
        );
      }
    }

    // Bottom footer line
    const footerY = height - 66;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, footerY - 14);
    ctx.lineTo(width - padX, footerY - 14);
    ctx.stroke();

    ctx.font = `600 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('thetacticalstandard.netlify.app', padX, footerY);

    ctx.font = `700 18px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#FBBF24';
    const tag = '#TheTacticalStandard';
    ctx.fillText(tag, width - padX - ctx.measureText(tag).width, footerY);
  }

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to export selfie overlay PNG blob'));
    }, 'image/png');
  });

  return { dataUrl, blob, width, height };
}

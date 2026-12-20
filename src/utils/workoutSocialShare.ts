import {
  WorkoutSessionLog,
  WorkoutFormat,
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

export function workoutLogToShareable(
  log: WorkoutSessionLog,
  fallbackAthleteName?: string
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
  lines.push('Logged on The Tactical Standard');
  lines.push('#TheTacticalStandard #TacticalFitness #MilitaryFitness #StrengthTraining');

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

  // Compute vertical layout heights
  const topHeaderY = 64;
  const brandRowHeight = 96;
  const titleBlockTop = topHeaderY + brandRowHeight + 34;
  const titleBlockHeight = workoutTitleLines.length * 64 + 34;
  const statsRowTop = titleBlockTop + titleBlockHeight + 22;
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

  // 3. Workout Title
  ctx.font = `800 58px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textPrimary;
  workoutTitleLines.forEach((line, i) => {
    ctx.fillText(line, padX, titleBlockTop + i * 64);
  });

  if (workout.subtitle) {
    ctx.font = `500 22px "Outfit", system-ui, sans-serif`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(workout.subtitle, padX, titleBlockTop + workoutTitleLines.length * 64 + 6);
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

  ctx.font = `700 22px "Barlow Condensed", "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText('THE TACTICAL STANDARD', padX, footerY + 34);

  ctx.font = `500 18px "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = palette.textMuted;
  ctx.fillText('Tactical Readiness for the Modern Warfighter', padX, footerY + 66);

  ctx.font = `700 19px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = palette.accent;
  const tagText = '#TheTacticalStandard';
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

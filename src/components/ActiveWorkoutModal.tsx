import React, { useState, useEffect } from 'react';
import { 
  X, Check, Plus, Trash2, Clock, Dumbbell, Flame, Award, 
  ChevronRight, ChevronLeft, MessageSquare, AlertCircle, RefreshCw,
  HelpCircle, Activity, Gauge, Pause, Play, Timer, TrendingUp, Zap, RotateCcw,
  LogOut, ShieldCheck, ArrowLeftRight, BookOpen, AlertTriangle, CheckCircle2, Share2, StickyNote, Camera
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  WorkoutProgram,
  LiveExerciseSession,
  LiveSet,
  WorkoutSessionLog,
  MuscleGroup,
  isExerciseTimed,
  isTimedHoldExercise,
  parseTimedHoldSeconds,
  isBodyweightExercise,
  isIntervalRunExercise,
  isCarryDistanceExercise,
  parseDefaultDistanceMeters,
  parseDefaultIntervalTimeFormatted,
  AutoOverloadRecommendation,
  SupersetLiveEntry,
} from '../types';
import { calculate1RM, saveWorkoutLog, getStoredWorkoutLogs } from '../utils/storage';
import {
  getAutoOverloadRecommendation,
  calculateSubsequentSetsWeight,
  SubsequentSetPacingRecommendation,
  parseRepRangeBounds,
} from '../utils/autoOverload';
import { getCurrentAthlete } from '../utils/athleteAuth';
import { getLocalTodayDateStr } from '../utils/dateUtils';
import { soundManager } from '../utils/audio';
import { useAndroidHaptics } from '../hooks/useAndroidHaptics';
import { useRestTimer } from '../hooks/useRestTimer';
import {
  getExerciseFormat,
  parseSupersetDetails,
  parseEmomDetails,
  parseAmrapDetails,
  parseCircuitDetails,
} from '../utils/workoutFormats';
import {
  MILITARY_EVENT_STANDARDS,
  matchEventStandardForExercise,
  getLiveExerciseSwapOptions,
} from '../utils/inWorkoutStandardsAndSwaps';
import { isCompoundMovement } from '../utils/compoundWarmup';
import { CompoundWarmupInlinePanel } from './CompoundWarmupInlinePanel';
import {
  DimeWarmupBlock,
  DIME_WARMUP_ROUTINE,
  DimeWarmupStatus,
} from './DimeWarmupBlock';
import {
  ExerciseSwapModal,
  SwappedExerciseSuggestion,
} from './ExerciseSwapModal';
import { GuidedWarmupModal } from './GuidedWarmupModal';
import {
  inferWorkoutModality,
  MODALITY_DISPLAY_LABELS,
  getStoredFastTrackPreference,
} from '../utils/warmupModality';
import { inferMovementPattern } from '../types/programFamilies';

interface ActiveWorkoutModalProps {
  program: WorkoutProgram;
  onClose: () => void;
  onWorkoutCompleted: (
    log: WorkoutSessionLog,
    openShareAfterSave?: boolean | 'card' | 'selfie'
  ) => void;
}

export const ActiveWorkoutModal: React.FC<ActiveWorkoutModalProps> = ({
  program,
  onClose,
  onWorkoutCompleted,
}) => {
  const haptics = useAndroidHaptics();
  const currentAthlete = getCurrentAthlete();
  // Find athlete-specific past logs for progressive overload & previous exercise notes
  const allLogs = getStoredWorkoutLogs();
  const isCoachAccount =
    currentAthlete.id === 'athlete-aj-risner' ||
    (currentAthlete.email || '').trim().toLowerCase() === 'risneraryan@gmail.com';
  const pastLogs = allLogs.filter(
    (l) =>
      l.athleteId === currentAthlete.id ||
      (isCoachAccount &&
        (l.isCoachLog ||
          l.athleteId === 'athlete-aj-risner' ||
          (l.userEmail || '').trim().toLowerCase() === 'risneraryan@gmail.com')) ||
      (!l.athleteId && (currentAthlete.id === 'athlete-default' || currentAthlete.id === 'athlete-aj-risner'))
  );
  const effectiveLogs = pastLogs.length > 0 ? pastLogs : allLogs;

  // Initialize live exercise sessions based on program with Format awareness (Superset, EMOM, AMRAP, Circuit, Straight)
  const formatSecondsClock = (totalSecs: number): string => {
    const safe = Math.max(0, Math.round(totalSecs));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const [exercises, setExercises] = useState<LiveExerciseSession[]>(() => {
    const programContext = `${program.title || ''} ${program.description || ''}`;

    const findPrevStats = (movementName: string, fallbackWeight?: number) => {
      for (const log of effectiveLogs) {
        const match = log.exercises.find(
          (e) => e.exerciseName.toLowerCase() === movementName.toLowerCase()
        );
        if (match && match.sets.length > 0) {
          const lastSet = match.sets[match.sets.length - 1];
          return {
            prevWeightLbs: lastSet.weightLbs,
            prevReps: lastSet.reps,
            prevTimeFormatted: lastSet.timeFormatted,
            prevDistanceMeters: lastSet.distanceMeters,
          };
        }
      }
      return {
        prevWeightLbs: fallbackWeight,
        prevReps: undefined,
        prevTimeFormatted: undefined,
        prevDistanceMeters: undefined,
      };
    };

    const findPrevUserNote = (movementName: string, altName?: string) => {
      const targets = [movementName, altName]
        .filter((s): s is string => Boolean(s && s.trim()))
        .map((s) => s.trim().toLowerCase());
      for (const log of effectiveLogs) {
        const match = (log.exercises || []).find((e) => {
          const exLower = (e.exerciseName || '').trim().toLowerCase();
          const groupLower = (e.supersetGroupName || '').trim().toLowerCase();
          return (
            Boolean(e.userNotes && e.userNotes.trim()) &&
            targets.some((t) => exLower === t || groupLower === t)
          );
        });
        if (match && match.userNotes) {
          return {
            note: match.userNotes.trim(),
            date: log.date,
          };
        }
      }
      return undefined;
    };

    const initialized: LiveExerciseSession[] = program.exercises.map((template) => {
      const format = getExerciseFormat(template);
      const exContext = `${template.notes || ''} ${programContext}`;

      if (format === 'superset') {
        const parsedSS = parseSupersetDetails(template);
        const rounds = Math.max(1, parsedSS.rounds || template.defaultSets || 3);

        const initialSets: LiveSet[] = Array.from({ length: rounds }).map((_, roundIdx) => {
          const entries: SupersetLiveEntry[] = parsedSS.movements.map((mov) => {
            const overloadMov = getAutoOverloadRecommendation(
              mov.name,
              mov.targetReps || template.targetReps,
              template.targetRpe,
              effectiveLogs,
              rounds,
              rounds
            );
            const prev = findPrevStats(mov.name, mov.weight_lbs);
            const movTargetReps = mov.targetReps || template.targetReps || '10';
            const { min: repMin } = parseRepRangeBounds(movTargetReps);
            const isCarryMov = isCarryDistanceExercise(mov.name, movTargetReps);
            const defaultDistMeters = isCarryMov
              ? prev.prevDistanceMeters || parseDefaultDistanceMeters(movTargetReps, mov.name, 25)
              : undefined;
            const defaultReps = isCarryMov
              ? defaultDistMeters || 25
              : overloadMov.recommendedReps || repMin || 10;
            const isBodyweightMov = isCarryMov ? false : isBodyweightExercise(mov.name, exContext);
            const isTimedMov = isCarryMov ? false : isExerciseTimed(mov.name, undefined, movTargetReps);
            const holdSecs = isTimedMov ? parseTimedHoldSeconds(movTargetReps, mov.name) : undefined;

            const startWeight = isBodyweightMov
              ? 0
              : overloadMov.status === 'overload_applied' ||
                overloadMov.status === 'rep_progression' ||
                overloadMov.status === 'maintain'
              ? overloadMov.recommendedWeightLbs
              : mov.weight_lbs !== undefined
              ? mov.weight_lbs
              : prev.prevWeightLbs !== undefined
              ? prev.prevWeightLbs
              : isCarryMov
              ? 50
              : 35;

            return {
              name: mov.name,
              muscleGroup: mov.muscleGroup || template.muscleGroup,
              weightLbs: startWeight,
              reps: defaultReps,
              targetReps: movTargetReps,
              prevWeightLbs: isBodyweightMov ? undefined : (overloadMov.previousWeightLbs || prev.prevWeightLbs),
              prevReps: overloadMov.previousReps || prev.prevReps || defaultReps,
              isBodyweight: isBodyweightMov,
              isTimed: isTimedMov,
              isCarryDistance: isCarryMov,
              distanceMeters: defaultDistMeters,
              prevDistanceMeters: prev.prevDistanceMeters,
              targetHoldSeconds: holdSecs,
              timeSeconds: holdSecs || 0,
              timeFormatted: prev.prevTimeFormatted || (holdSecs ? formatSecondsClock(holdSecs) : undefined),
            };
          });

          return {
            id: `set-${template.id}-${roundIdx + 1}`,
            setNumber: roundIdx + 1,
            weightLbs: entries[0]?.weightLbs || 0,
            reps: entries[0]?.reps || 10,
            rpe: template.targetRpe || 8,
            completed: false,
            restSeconds: parsedSS.restBetweenRoundsSeconds || 75,
            isTimed: false,
            supersetEntries: entries,
          };
        });

        const allEntriesBodyweight =
          (initialSets[0]?.supersetEntries || []).length > 0 &&
          (initialSets[0]?.supersetEntries || []).every((e) => e.isBodyweight);

        return {
          exerciseId: template.id,
          exerciseName: parsedSS.title || template.name,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: parsedSS.restBetweenRoundsSeconds || 75,
          notes: template.notes,
          targetReps: template.targetReps,
          targetRpe: template.targetRpe || 8,
          progressionRules: template.progression_rules,
          isTimed: false,
          isBodyweight: allEntriesBodyweight,
          format: 'superset',
          supersetExercises: parsedSS.movements,
          sets: initialSets,
        };
      }

      if (format === 'emom') {
        const parsedEmom = parseEmomDetails(template);
        const mins = Math.max(1, parsedEmom.totalMinutes || 10);
        const roundCount = Math.max(
          1,
          Math.round((mins * 60) / Math.max(30, parsedEmom.intervalSeconds || 60))
        );
        const initialSets: LiveSet[] = Array.from({ length: roundCount }).map((_, idx) => ({
          id: `set-${template.id}-${idx + 1}`,
          setNumber: idx + 1,
          weightLbs: template.weight_lbs || 0,
          reps: 1,
          rpe: template.targetRpe || 8,
          completed: false,
          restSeconds: 0,
          isTimed: true,
          timeFormatted: `${Math.round((parsedEmom.intervalSeconds || 60) / 60)}:00`,
          emomRoundsCompleted: 0,
        }));

        return {
          exerciseId: template.id,
          exerciseName: parsedEmom.title,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: template.restPeriodSeconds || 0,
          notes: template.notes,
          targetReps: `${parsedEmom.totalMinutes} Min EMOM (Every ${parsedEmom.intervalSeconds}s)`,
          targetRpe: parsedEmom.targetRpe,
          isTimed: true,
          format: 'emom',
          emomMinutes: parsedEmom.totalMinutes,
          emomIntervalSeconds: parsedEmom.intervalSeconds,
          emomMovements: parsedEmom.movements,
          sets: initialSets,
        };
      }

      if (format === 'amrap') {
        const parsedAmrap = parseAmrapDetails(template);
        const initialSets: LiveSet[] = [
          {
            id: `set-${template.id}-1`,
            setNumber: 1,
            weightLbs: template.weight_lbs || 0,
            reps: 0,
            rpe: parsedAmrap.targetRpe || 8.5,
            completed: false,
            restSeconds: template.restPeriodSeconds || 120,
            isTimed: true,
            timeFormatted: `${parsedAmrap.durationMinutes}:00`,
            amrapRoundsCompleted: 0,
            amrapExtraReps: 0,
          },
        ];

        return {
          exerciseId: template.id,
          exerciseName: parsedAmrap.title,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: template.restPeriodSeconds || 120,
          notes: template.notes,
          targetReps: `${parsedAmrap.durationMinutes} Min AMRAP`,
          targetRpe: parsedAmrap.targetRpe,
          isTimed: true,
          format: 'amrap',
          amrapDurationMinutes: parsedAmrap.durationMinutes,
          amrapMovements: parsedAmrap.movements,
          sets: initialSets,
        };
      }

      if (format === 'circuit') {
        const circuit = parseCircuitDetails(template);
        const rounds = Math.max(1, circuit.rounds || template.defaultSets || 3);
        const initialSets: LiveSet[] = Array.from({ length: rounds }).map((_, rIdx) => ({
          id: `set-${template.id}-${rIdx + 1}`,
          setNumber: rIdx + 1,
          weightLbs: template.weight_lbs || 0,
          reps: circuit.stations.length,
          rpe: circuit.targetRpe || 8.5,
          completed: false,
          restSeconds: circuit.restBetweenRoundsSeconds || 60,
          isTimed: true,
          timeFormatted: circuit.workRestScheme || 'Round Complete',
        }));

        return {
          exerciseId: template.id,
          exerciseName: circuit.circuitName,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: circuit.restBetweenRoundsSeconds || 60,
          notes: template.notes || circuit.executionCue,
          targetReps: `${rounds} Rounds (${circuit.workRestScheme})`,
          targetRpe: circuit.targetRpe,
          isTimed: true,
          format: 'circuit',
          circuitStations: circuit.stations.map((s) => s.name),
          workSeconds: template.workSeconds,
          restSeconds: template.restSeconds,
          sets: initialSets,
        };
      }

      const timed = isExerciseTimed(template.name, template.type, template.targetReps);
      const isBodyweight = isBodyweightExercise(template.name, exContext);
      const overload = getAutoOverloadRecommendation(
        template.name,
        template.targetReps,
        template.targetRpe,
        effectiveLogs,
        template.defaultSets || 3,
        template.defaultSets || 3
      );

      if (timed) {
        const isHoldOnly = isTimedHoldExercise(template.name, template.targetReps, template.distance_miles);
        const parsedHoldSecs = parseTimedHoldSeconds(template.targetReps, template.name);

        let prevTimeFormatted: string | undefined;
        let prevDistance: number | undefined;
        let prevWeight: number | undefined = isBodyweight ? undefined : template.weight_lbs;

        for (const log of effectiveLogs) {
          const matchingEx = log.exercises.find(
            (e) => e.exerciseName.toLowerCase() === template.name.toLowerCase()
          );
          if (matchingEx && matchingEx.sets.length > 0) {
            const lastSet = matchingEx.sets[matchingEx.sets.length - 1];
            if (lastSet.timeFormatted) prevTimeFormatted = lastSet.timeFormatted;
            if (lastSet.distanceMiles && !isHoldOnly) prevDistance = lastSet.distanceMiles;
            if (lastSet.weightLbs && !isBodyweight) prevWeight = lastSet.weightLbs;
            break;
          }
        }

        const parsedMilesMatch = `${template.targetReps || ''} ${template.name || ''}`.match(
          /(\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*[-\s]*miles?\b/i
        );
        const parsedTargetMiles = parsedMilesMatch ? parseFloat(parsedMilesMatch[1]) : undefined;
        const resolvedDistanceMiles = isHoldOnly
          ? undefined
          : (template.distance_miles || parsedTargetMiles || prevDistance);

        let defaultTime = '30:00';
        if (parsedHoldSecs && parsedHoldSecs > 0) {
          defaultTime = formatSecondsClock(parsedHoldSecs);
        } else if (resolvedDistanceMiles) {
          const estMinutes = Math.round(resolvedDistanceMiles * 9);
          defaultTime = `${estMinutes}:00`;
        }

        const initialWeight = isBodyweight ? 0 : (template.weight_lbs || prevWeight || 0);
        const timedSetCount = isHoldOnly ? (template.defaultSets || 1) : 1;

        const initialSets: LiveSet[] = Array.from({ length: timedSetCount }).map((_, i) => ({
          id: `set-${template.id}-${i + 1}`,
          setNumber: i + 1,
          weightLbs: initialWeight,
          reps: 1,
          rpe: template.targetRpe || 8,
          completed: false,
          restSeconds: template.restPeriodSeconds ?? (isHoldOnly ? 45 : 0),
          isTimed: true,
          timeFormatted: prevTimeFormatted || defaultTime,
          timeSeconds: parsedHoldSecs || 0,
          distanceMiles: resolvedDistanceMiles,
          prevTimeFormatted: prevTimeFormatted,
          prevDistanceMiles: isHoldOnly ? undefined : prevDistance,
          prevWeightLbs: isBodyweight ? undefined : prevWeight,
          prevReps: 1,
        }));

        return {
          exerciseId: template.id,
          exerciseName: template.name,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: template.restPeriodSeconds ?? (isHoldOnly ? 45 : 0),
          notes: template.notes,
          targetReps: template.targetReps,
          targetRpe: template.targetRpe,
          progressionRules: template.progression_rules,
          isTimed: true,
          isBodyweight,
          hasDistance: !isHoldOnly,
          targetHoldSeconds: isHoldOnly ? (parsedHoldSecs || 45) : undefined,
          format: 'straight',
          distance_miles: isHoldOnly ? undefined : template.distance_miles,
          movementPattern: template.movementPattern || inferMovementPattern(template.name, template.muscleGroup),
          targetType: template.targetType || 'time',
          isPrimary: template.isPrimary,
          autoOverload: overload,
          sets: initialSets,
        };
      } else {
        const isInterval = isIntervalRunExercise(template.name, template.targetReps, template.notes);
        const isCarry = !isInterval && isCarryDistanceExercise(template.name, template.targetReps, template.notes);
        const effectiveIsBodyweight = isCarry ? false : isInterval ? true : isBodyweight;

        let startingWeight = 0;
        let prevWeight: number | undefined = effectiveIsBodyweight ? undefined : template.weight_lbs;
        const prevStats = findPrevStats(template.name, template.weight_lbs);

        if (effectiveIsBodyweight) {
          startingWeight = 0;
          prevWeight = undefined;
        } else if (
          overload.status === 'overload_applied' ||
          overload.status === 'rep_progression' ||
          overload.status === 'maintain'
        ) {
          startingWeight = overload.recommendedWeightLbs;
          prevWeight = overload.previousWeightLbs;
        } else if (template.weight_lbs !== undefined && template.weight_lbs > 0) {
          startingWeight = template.weight_lbs;
        } else if (prevStats.prevWeightLbs && prevStats.prevWeightLbs > 0) {
          startingWeight = prevStats.prevWeightLbs;
        } else {
          startingWeight = isCarry ? 50 : 95;
        }

        // Start at the low end of the rep range (or prescribed distance in meters for carries/intervals)
        const { min: repMin } = parseRepRangeBounds(template.targetReps);
        const defaultDistanceMeters = isInterval
          ? prevStats.prevDistanceMeters || parseDefaultDistanceMeters(template.targetReps, template.name, 400)
          : isCarry
          ? prevStats.prevDistanceMeters || parseDefaultDistanceMeters(template.targetReps, template.name, 30)
          : undefined;

        const defaultIntervalSplit = isInterval
          ? prevStats.prevTimeFormatted || parseDefaultIntervalTimeFormatted(template.targetReps, template.name, template.notes)
          : undefined;

        const startingReps = defaultDistanceMeters || overload.recommendedReps || repMin || 8;
        const startingSets = overload.recommendedSets || template.defaultSets || 3;

        const initialSets: LiveSet[] = Array.from({ length: startingSets }).map((_, i) => ({
          id: `set-${template.id}-${i + 1}`,
          setNumber: i + 1,
          weightLbs: startingWeight,
          reps: startingReps,
          distanceMeters: defaultDistanceMeters,
          timeFormatted: defaultIntervalSplit,
          rpe: template.targetRpe || 8,
          completed: false,
          restSeconds: template.restPeriodSeconds || (isInterval ? 60 : isCarry ? 60 : 90),
          prevWeightLbs: effectiveIsBodyweight ? undefined : (overload.previousWeightLbs ?? prevWeight),
          prevReps: overload.previousReps || prevStats.prevReps || startingReps,
          prevDistanceMeters: prevStats.prevDistanceMeters || defaultDistanceMeters,
          prevTimeFormatted: prevStats.prevTimeFormatted,
          isTimed: false,
        }));

        return {
          exerciseId: template.id,
          exerciseName: template.name,
          muscleGroup: template.muscleGroup,
          restPeriodSeconds: template.restPeriodSeconds || (isInterval ? 60 : isCarry ? 60 : 90),
          notes: template.notes,
          targetReps: template.targetReps,
          targetRpe: template.targetRpe,
          progressionRules: template.progression_rules,
          isTimed: false,
          isBodyweight: effectiveIsBodyweight,
          isCarryDistance: isCarry,
          isIntervalRun: isInterval,
          format: 'straight',
          movementPattern: template.movementPattern || inferMovementPattern(template.name, template.muscleGroup),
          targetType: template.targetType || 'reps',
          isPrimary: template.isPrimary,
          autoOverload: overload,
          sets: initialSets,
        };
      }
    });

    return initialized.map((ex) => {
      const firstSubName = ex.supersetExercises?.[0]?.name;
      const prevNote = findPrevUserNote(ex.exerciseName, firstSubName);
      return {
        ...ex,
        userNotes: '',
        previousUserNote: prevNote?.note,
        previousUserNoteDate: prevNote?.date,
      };
    });
  });

  const [activeStage, setActiveStage] = useState<'dime_warmup' | 'exercises'>('exercises');
  const [dimeWarmupStatus, setDimeWarmupStatus] = useState<DimeWarmupStatus>('pending');
  const [completedDimeStepIds, setCompletedDimeStepIds] = useState<string[]>([]);
  const [isGuidedWarmupOpen, setIsGuidedWarmupOpen] = useState<boolean>(false);
  const [guidedWarmupCompleted, setGuidedWarmupCompleted] = useState<boolean>(false);

  const workoutModality = inferWorkoutModality({
    title: program.title,
    subtitle: program.subtitle,
    category: program.category,
    description: program.description,
    exercises,
  });

  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number>(0);
  const [subsequentSetPacingMap, setSubsequentSetPacingMap] = useState<
    Record<string, SubsequentSetPacingRecommendation>
  >({});
  const [workoutStartTime] = useState<Date>(new Date());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [workoutNotes, setWorkoutNotes] = useState<string>('');
  const [sessionRating, setSessionRating] = useState<number>(5);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);
  const [showExitModal, setShowExitModal] = useState<boolean>(false);
  const [showRpeGuide, setShowRpeGuide] = useState<boolean>(false);
  const [showCompoundWarmup, setShowCompoundWarmup] = useState<boolean>(false);

  const handleToggleDimeStep = (stepId: string) => {
    setCompletedDimeStepIds((prev) => {
      const exists = prev.includes(stepId);
      const next = exists ? prev.filter((id) => id !== stepId) : [...prev, stepId];
      if (next.length === DIME_WARMUP_ROUTINE.steps.length) {
        setDimeWarmupStatus('completed');
      } else if (dimeWarmupStatus === 'completed') {
        setDimeWarmupStatus('pending');
      }
      return next;
    });
    soundManager.playSetLogged();
    haptics.tap();
  };

  const handleCompleteDimeWarmup = () => {
    setCompletedDimeStepIds(DIME_WARMUP_ROUTINE.steps.map((s) => s.id));
    setDimeWarmupStatus('completed');
    setActiveStage('exercises');
    setActiveExerciseIndex(0);
    soundManager.playSetLogged();
    haptics.success();
  };

  const handleSkipDimeWarmup = () => {
    if (dimeWarmupStatus !== 'completed') {
      setDimeWarmupStatus('skipped');
    }
    setActiveStage('exercises');
    setActiveExerciseIndex(0);
    haptics.tap();
  };

  // Live 1-Tap Exercise Swap & Official Event Standards Drawer
  const [isSwapDrawerOpen, setIsSwapDrawerOpen] = useState<boolean>(false);
  const [customSwapName, setCustomSwapName] = useState<string>('');
  const [swapModalExerciseIndex, setSwapModalExerciseIndex] = useState<number | null>(null);
  const [isStandardsDrawerOpen, setIsStandardsDrawerOpen] = useState<boolean>(false);
  const [selectedStandardId, setSelectedStandardId] = useState<string>(MILITARY_EVENT_STANDARDS[0].id);

  // Replace ONLY the targeted exercise in the active workout session state (never mutates programFamilies.json)
  const handleApplyAiSwap = (targetIndex: number, replacement: SwappedExerciseSuggestion) => {
    setExercises((prev) =>
      prev.map((ex, idx) => {
        if (idx !== targetIndex) return ex;
        const nextIsTimed = replacement.targetType === 'time';
        const nextIsBodyweight = isBodyweightExercise(replacement.name, replacement.coachingCue || '');
        const parsedHoldSecs = nextIsTimed
          ? parseTimedHoldSeconds(replacement.targetValue, replacement.name)
          : undefined;
        const { min: repMin } = parseRepRangeBounds(replacement.targetValue);
        const noteParts = [
          replacement.rationale ? `Swap: ${replacement.rationale}` : '',
          replacement.coachingCue ? `Cue: ${replacement.coachingCue}` : '',
        ].filter(Boolean);

        return {
          ...ex,
          exerciseName: replacement.name,
          movementPattern: replacement.movementPattern,
          targetType: replacement.targetType,
          targetReps: replacement.targetValue,
          restPeriodSeconds: replacement.restSeconds,
          isTimed: nextIsTimed,
          isBodyweight: nextIsBodyweight,
          targetHoldSeconds: nextIsTimed ? parsedHoldSecs || 45 : undefined,
          notes: noteParts.join(' • ') || ex.notes,
          sets: ex.sets.map((s) =>
            s.completed
              ? s
              : {
                  ...s,
                  restSeconds: replacement.restSeconds,
                  isTimed: nextIsTimed,
                  weightLbs: nextIsBodyweight ? 0 : s.weightLbs,
                  reps: nextIsTimed ? 1 : repMin || s.reps,
                  timeSeconds: nextIsTimed ? parsedHoldSecs || 45 : s.timeSeconds,
                  timeFormatted: nextIsTimed
                    ? formatSecondsClock(parsedHoldSecs || 45)
                    : s.timeFormatted,
                }
          ),
        };
      })
    );
    soundManager.playSetLogged();
    haptics.success();
  };

  // Close swap panel when moving between exercises
  useEffect(() => {
    setIsSwapDrawerOpen(false);
    setCustomSwapName('');
    setShowCompoundWarmup(false);
  }, [activeExerciseIndex]);

  const openStandardsForCurrentExercise = () => {
    const activeEx = exercises[activeExerciseIndex];
    const matched = activeEx ? matchEventStandardForExercise(activeEx.exerciseName) : null;
    if (matched) {
      setSelectedStandardId(matched.id);
    }
    setIsStandardsDrawerOpen(true);
  };

  const handleSwapCurrentExercise = (newName: string, reasonNote?: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setExercises((prev) =>
      prev.map((ex, idx) => {
        if (idx !== activeExerciseIndex) return ex;
        const nextIsBw = isBodyweightExercise(trimmed);
        return {
          ...ex,
          exerciseName: trimmed,
          isBodyweight: nextIsBw,
          notes: reasonNote
            ? `Swapped from ${ex.exerciseName} (${reasonNote})${ex.notes ? ` · ${ex.notes}` : ''}`
            : `Swapped from ${ex.exerciseName}${ex.notes ? ` · ${ex.notes}` : ''}`,
          sets: ex.sets.map((s) => ({
            ...s,
            weightLbs: nextIsBw && !s.completed ? 0 : s.weightLbs,
          })),
        };
      })
    );
    setIsSwapDrawerOpen(false);
    setCustomSwapName('');
    soundManager.playSetLogged();
  };

  // Live timer for individual timed sets & superset holds (supports both Countdown Hold and Stopwatch)
  const [activeSetStopwatch, setActiveSetStopwatch] = useState<{
    exerciseIdx: number;
    setIdx: number;
    entryIdx?: number;
    mode: 'countdown' | 'stopwatch';
    targetSeconds: number;
    seconds: number;
  } | null>(null);

  const workoutStartTimeRef = React.useRef<number>(Date.now());
  const setStopwatchStartTimeRef = React.useRef<number | null>(null);
  const lastBeepedSecondRef = React.useRef<number | null>(null);

  // Live set stopwatch / countdown ticker (wall-clock synchronized)
  useEffect(() => {
    if (!activeSetStopwatch) {
      setStopwatchStartTimeRef.current = null;
      lastBeepedSecondRef.current = null;
      return;
    }
    if (!setStopwatchStartTimeRef.current) {
      const initialElapsed =
        activeSetStopwatch.mode === 'countdown'
          ? Math.max(0, activeSetStopwatch.targetSeconds - activeSetStopwatch.seconds)
          : activeSetStopwatch.seconds;
      setStopwatchStartTimeRef.current = Date.now() - initialElapsed * 1000;
    }
    const interval = window.setInterval(() => {
      if (!setStopwatchStartTimeRef.current) return;
      const exactElapsed = Math.max(0, Math.floor((Date.now() - setStopwatchStartTimeRef.current) / 1000));

      setActiveSetStopwatch((prev) => {
        if (!prev) return prev;
        if (prev.mode === 'countdown') {
          const remaining = Math.max(0, prev.targetSeconds - exactElapsed);
          if (remaining <= 3 && remaining >= 1 && lastBeepedSecondRef.current !== remaining) {
            lastBeepedSecondRef.current = remaining;
            soundManager.playCountdownBeep(remaining === 1);
          }
          if (remaining === 0) {
            // Completed full target hold!
            const formatted = formatSecondsClock(prev.targetSeconds);
            if (prev.entryIdx !== undefined) {
              handleUpdateSupersetEntry(prev.exerciseIdx, prev.setIdx, prev.entryIdx, 'timeFormatted', formatted);
              handleUpdateSupersetEntry(prev.exerciseIdx, prev.setIdx, prev.entryIdx, 'timeSeconds', prev.targetSeconds);
            } else {
              handleUpdateSet(prev.exerciseIdx, prev.setIdx, 'timeFormatted', formatted);
              handleUpdateSet(prev.exerciseIdx, prev.setIdx, 'timeSeconds', prev.targetSeconds);
            }
            soundManager.playRestComplete();
            haptics.alert();
            setStopwatchStartTimeRef.current = null;
            return null;
          }
          if (prev.seconds === remaining) return prev;
          return { ...prev, seconds: remaining };
        }

        if (prev.seconds === exactElapsed) return prev;
        return { ...prev, seconds: exactElapsed };
      });
    }, 200);
    return () => clearInterval(interval);
  }, [activeSetStopwatch?.exerciseIdx, activeSetStopwatch?.setIdx, activeSetStopwatch?.entryIdx, activeSetStopwatch?.mode]);

  const handleToggleSetStopwatch = (
    exerciseIdx: number,
    setIdx: number,
    options?: { entryIdx?: number; holdSeconds?: number }
  ) => {
    const entryIdx = options?.entryIdx;
    const isSame =
      activeSetStopwatch &&
      activeSetStopwatch.exerciseIdx === exerciseIdx &&
      activeSetStopwatch.setIdx === setIdx &&
      activeSetStopwatch.entryIdx === entryIdx;

    if (isSame && activeSetStopwatch) {
      // Stop and record exact held / elapsed time
      const elapsedFromWall = setStopwatchStartTimeRef.current
        ? Math.max(1, Math.round((Date.now() - setStopwatchStartTimeRef.current) / 1000))
        : activeSetStopwatch.mode === 'countdown'
        ? Math.max(1, activeSetStopwatch.targetSeconds - activeSetStopwatch.seconds)
        : activeSetStopwatch.seconds;
      const totalSecs = Math.max(1, elapsedFromWall);
      const formatted = formatSecondsClock(totalSecs);

      if (entryIdx !== undefined) {
        handleUpdateSupersetEntry(exerciseIdx, setIdx, entryIdx, 'timeFormatted', formatted);
        handleUpdateSupersetEntry(exerciseIdx, setIdx, entryIdx, 'timeSeconds', totalSecs);
      } else {
        handleUpdateSet(exerciseIdx, setIdx, 'timeFormatted', formatted);
        handleUpdateSet(exerciseIdx, setIdx, 'timeSeconds', totalSecs);
      }
      setActiveSetStopwatch(null);
      setStopwatchStartTimeRef.current = null;
      soundManager.playRestComplete();
      haptics.tap();
    } else {
      const targetEx = exercises[exerciseIdx];
      const setItem = targetEx?.sets[setIdx];
      const isIntervalOrDistance = Boolean(targetEx?.isIntervalRun || targetEx?.hasDistance);
      const holdSeconds =
        options?.holdSeconds ??
        (entryIdx !== undefined
          ? setItem?.supersetEntries?.[entryIdx]?.targetHoldSeconds
          : !isIntervalOrDistance
          ? targetEx?.targetHoldSeconds || parseTimedHoldSeconds(setItem?.timeFormatted || targetEx?.targetReps, targetEx?.exerciseName)
          : undefined);

      const useCountdown = Boolean(holdSeconds && holdSeconds > 0 && !targetEx?.isIntervalRun);
      setStopwatchStartTimeRef.current = Date.now();
      lastBeepedSecondRef.current = null;
      setActiveSetStopwatch({
        exerciseIdx,
        setIdx,
        entryIdx,
        mode: useCountdown ? 'countdown' : 'stopwatch',
        targetSeconds: holdSeconds || 0,
        seconds: holdSeconds || 0,
      });
      soundManager.playCountdownBeep(true);
      haptics.tap();
    }
  };

  // Live workout timer (wall-clock synchronized)
  useEffect(() => {
    const updateElapsed = () => {
      const now = Date.now();
      const exactElapsed = Math.max(0, Math.floor((now - workoutStartTimeRef.current) / 1000));
      setElapsedSeconds((prev) => (prev === exactElapsed ? prev : exactElapsed));
    };
    updateElapsed();
    const timer = setInterval(updateElapsed, 500);
    return () => clearInterval(timer);
  }, []);

  // Live EMOM / AMRAP interactive countdown clock
  const [blockClock, setBlockClock] = useState<{
    exerciseId: string;
    mode: 'emom' | 'amrap';
    isRunning: boolean;
    secondsRemaining: number;
    totalSeconds: number;
    intervalSeconds: number;
    currentInterval: number;
    totalIntervals: number;
  } | null>(null);

  useEffect(() => {
    if (!blockClock || !blockClock.isRunning) return;
    const id = window.setInterval(() => {
      setBlockClock((prev) => {
        if (!prev || !prev.isRunning) return prev;
        if (prev.secondsRemaining <= 1) {
          soundManager.playRestComplete();
          haptics.alert();
          if (prev.mode === 'emom' && prev.currentInterval < prev.totalIntervals) {
            return {
              ...prev,
              currentInterval: prev.currentInterval + 1,
              secondsRemaining: prev.intervalSeconds,
            };
          }
          return { ...prev, secondsRemaining: 0, isRunning: false };
        }
        const nextSec = prev.secondsRemaining - 1;
        if (nextSec <= 3 && nextSec > 0) {
          soundManager.playCountdownBeep(nextSec === 1);
        }
        return { ...prev, secondsRemaining: nextSec };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [blockClock?.isRunning, blockClock?.exerciseId]);

  const startOrToggleBlockClock = (
    ex: LiveExerciseSession,
    mode: 'emom' | 'amrap'
  ) => {
    if (blockClock && blockClock.exerciseId === ex.exerciseId && blockClock.mode === mode) {
      if (blockClock.secondsRemaining === 0) {
        const initSec = mode === 'emom' ? ex.emomIntervalSeconds || 60 : (ex.amrapDurationMinutes || 12) * 60;
        setBlockClock({
          ...blockClock,
          isRunning: true,
          secondsRemaining: initSec,
          currentInterval: 1,
        });
      } else {
        setBlockClock({ ...blockClock, isRunning: !blockClock.isRunning });
      }
      return;
    }

    if (mode === 'emom') {
      const intervalSec = ex.emomIntervalSeconds || 60;
      const totalIntervals = ex.sets.length || Math.max(1, Math.round(((ex.emomMinutes || 10) * 60) / intervalSec));
      setBlockClock({
        exerciseId: ex.exerciseId,
        mode: 'emom',
        isRunning: true,
        secondsRemaining: intervalSec,
        totalSeconds: intervalSec,
        intervalSeconds: intervalSec,
        currentInterval: 1,
        totalIntervals,
      });
    } else {
      const totalSec = Math.max(60, (ex.amrapDurationMinutes || 12) * 60);
      setBlockClock({
        exerciseId: ex.exerciseId,
        mode: 'amrap',
        isRunning: true,
        secondsRemaining: totalSec,
        totalSeconds: totalSec,
        intervalSeconds: totalSec,
        currentInterval: 1,
        totalIntervals: 1,
      });
    }
    soundManager.playCountdownBeep(true);
    haptics.tap();
  };

  const resetBlockClock = () => {
    setBlockClock(null);
  };

  const formatElapsed = (totalSecs: number) => {
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const currentExercise = exercises[activeExerciseIndex];

  const applySet1PacingToExercise = (ex: LiveExerciseSession): {
    updatedEx: LiveExerciseSession;
    pacing: SubsequentSetPacingRecommendation | null;
  } => {
    const set1 = ex.sets[0];
    if (!set1 || ex.isTimed || ex.isBodyweight || ex.sets.length <= 1) {
      return { updatedEx: ex, pacing: null };
    }

    const targetRpe = ex.targetRpe || 8;
    const set1Rpe = set1.rpe ?? targetRpe;

    if (ex.format === 'superset' && set1.supersetEntries && set1.supersetEntries.length > 0) {
      const firstWeightedEntry = set1.supersetEntries.find(
        (entry) => !entry.isBodyweight && !entry.isTimed && entry.weightLbs > 0
      );
      if (!firstWeightedEntry) {
        return { updatedEx: ex, pacing: null };
      }

      const primaryPacing = calculateSubsequentSetsWeight(
        firstWeightedEntry.weightLbs,
        firstWeightedEntry.reps,
        set1Rpe,
        targetRpe,
        firstWeightedEntry.targetReps || ex.targetReps,
        firstWeightedEntry.name
      );

      const newSets = ex.sets.map((s, idx) => {
        if (idx === 0 || s.completed || !s.supersetEntries) return s;
        const updatedEntries = s.supersetEntries.map((entry, entryIdx) => {
          if (entry.isBodyweight || entry.isTimed) {
            return { ...entry, weightLbs: entry.isBodyweight ? 0 : entry.weightLbs };
          }
          const refEntry = set1.supersetEntries?.[entryIdx];
          if (!refEntry) return entry;
          const entryPacing = calculateSubsequentSetsWeight(
            refEntry.weightLbs,
            refEntry.reps,
            set1Rpe,
            targetRpe,
            refEntry.targetReps || ex.targetReps,
            refEntry.name
          );
          return {
            ...entry,
            weightLbs: entryPacing.recommendedSubsequentWeightLbs,
          };
        });
        return {
          ...s,
          weightLbs: updatedEntries[0]?.weightLbs ?? s.weightLbs,
          supersetEntries: updatedEntries,
        };
      });

      return {
        updatedEx: { ...ex, sets: newSets },
        pacing: primaryPacing,
      };
    }

    const pacing = calculateSubsequentSetsWeight(
      set1.weightLbs,
      set1.reps,
      set1Rpe,
      targetRpe,
      ex.targetReps,
      ex.exerciseName
    );

    const newSets = ex.sets.map((s, idx) => {
      if (idx === 0 || s.completed) return s;
      return {
        ...s,
        weightLbs: pacing.recommendedSubsequentWeightLbs,
      };
    });

    return {
      updatedEx: { ...ex, sets: newSets },
      pacing,
    };
  };

  const handleUpdateSet = (
    exerciseIdx: number,
    setIdx: number,
    field:
      | 'weightLbs'
      | 'reps'
      | 'rpe'
      | 'distanceMiles'
      | 'distanceMeters'
      | 'timeFormatted'
      | 'timeSeconds'
      | 'amrapRoundsCompleted'
      | 'amrapExtraReps'
      | 'emomRoundsCompleted',
    value: any
  ) => {
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      const setList = [...ex.sets];
      const nextSet = {
        ...setList[setIdx],
        [field]: value,
      };
      // Keep reps and distanceMeters synced for carry & interval sets
      if (field === 'distanceMeters' && typeof value === 'number') {
        nextSet.reps = value;
      }
      setList[setIdx] = nextSet;
      ex.sets = setList;

      // If Set 1 is already logged/completed and the user updates Set 1 weight, reps, or RPE,
      // automatically recalculate and update subsequent uncompleted sets!
      if (setIdx === 0 && setList[0].completed && !ex.isTimed && !ex.isBodyweight && (field === 'weightLbs' || field === 'reps' || field === 'rpe')) {
        const { updatedEx, pacing } = applySet1PacingToExercise(ex);
        copy[exerciseIdx] = updatedEx;
        if (pacing) {
          setSubsequentSetPacingMap((prevMap) => ({
            ...prevMap,
            [ex.exerciseId]: pacing,
          }));
        }
        return copy;
      }

      copy[exerciseIdx] = ex;
      return copy;
    });
  };

  const handleUpdateSupersetEntry = (
    exerciseIdx: number,
    setIdx: number,
    entryIdx: number,
    field: 'weightLbs' | 'reps' | 'distanceMeters' | 'timeFormatted' | 'timeSeconds',
    value: number | string
  ) => {
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      const setList = [...ex.sets];
      const targetSet = { ...setList[setIdx] };
      const entries = [...(targetSet.supersetEntries || [])];
      if (!entries[entryIdx]) return prev;
      const updatedEntry = {
        ...entries[entryIdx],
        [field]: value,
      };
      if (field === 'distanceMeters' && typeof value === 'number') {
        updatedEntry.reps = value;
      }
      entries[entryIdx] = updatedEntry;
      targetSet.supersetEntries = entries;
      // Keep top-level weightLbs/reps synced to primary movement for backwards compatibility
      if (entryIdx === 0) {
        if (field === 'weightLbs' && typeof value === 'number') targetSet.weightLbs = value;
        if ((field === 'reps' || field === 'distanceMeters') && typeof value === 'number') targetSet.reps = value;
      }
      setList[setIdx] = targetSet;
      ex.sets = setList;

      if (setIdx === 0 && targetSet.completed && (field === 'weightLbs' || field === 'reps')) {
        const { updatedEx, pacing } = applySet1PacingToExercise(ex);
        copy[exerciseIdx] = updatedEx;
        if (pacing) {
          setSubsequentSetPacingMap((prevMap) => ({
            ...prevMap,
            [ex.exerciseId]: pacing,
          }));
        }
        return copy;
      }

      copy[exerciseIdx] = ex;
      return copy;
    });
  };

  const handleApplyOverloadWeightToAllSets = (exerciseIdx: number, targetWeight: number) => {
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      ex.sets = ex.sets.map((s) => ({ ...s, weightLbs: targetWeight }));
      copy[exerciseIdx] = ex;
      return copy;
    });
    soundManager.playSetLogged();
  };

  const handleApplySubsequentSetsWeight = (exerciseIdx: number, targetWeight: number) => {
    const validWeight = Math.max(0, targetWeight);
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      ex.sets = ex.sets.map((s, idx) => (idx === 0 ? s : { ...s, weightLbs: validWeight }));
      copy[exerciseIdx] = ex;
      return copy;
    });
    setSubsequentSetPacingMap((prevMap) => {
      const exId = exercises[exerciseIdx]?.exerciseId;
      if (!exId || !prevMap[exId]) return prevMap;
      return {
        ...prevMap,
        [exId]: {
          ...prevMap[exId],
          recommendedSubsequentWeightLbs: validWeight,
          weightDeltaLbs: validWeight - prevMap[exId].set1WeightLbs,
          direction:
            validWeight > prevMap[exId].set1WeightLbs
              ? 'increase'
              : validWeight < prevMap[exId].set1WeightLbs
              ? 'decrease'
              : 'maintain',
        },
      };
    });
    soundManager.playSetLogged();
  };

  // Inline rest timer state for the modal (synchronized with wall clock via useRestTimer)
  const {
    activeTimer: modalRestTimer,
    startTimer: startModalRestTimer,
    togglePauseResume: toggleModalRestTimer,
    adjustRemaining: adjustModalRestTimer,
    stopTimer: stopModalRestTimer,
    updateTotalDuration: updateModalRestTimerTotal,
  } = useRestTimer({
    onComplete: () => {
      haptics.alert();
    },
  });

  const handleStartRestTimer = (seconds: number, exerciseName: string) => {
    const rawVal = parseInt(String(seconds ?? 90), 10);
    const validSecs = !isNaN(rawVal) && rawVal > 0 ? rawVal : 90;
    startModalRestTimer(exerciseName, validSecs);
    haptics.tap();
  };

  const handleToggleCompleteSet = (exerciseIdx: number, setIdx: number) => {
    const targetEx = exercises[exerciseIdx];
    const currentSet = targetEx?.sets[setIdx];
    if (!currentSet || !targetEx) return;

    const willBeComplete = !currentSet.completed;

    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      const setList = [...ex.sets];
      setList[setIdx] = { ...setList[setIdx], completed: willBeComplete };
      ex.sets = setList;

      // Once the user logs Set 1 (setIdx === 0), automatically recommend and apply
      // the target weight for all subsequent uncompleted sets to maintain target effort level!
      if (setIdx === 0 && willBeComplete && !ex.isTimed && !ex.isBodyweight && ex.sets.length > 1) {
        const { updatedEx, pacing } = applySet1PacingToExercise(ex);
        copy[exerciseIdx] = updatedEx;
        if (pacing) {
          setSubsequentSetPacingMap((prevMap) => ({
            ...prevMap,
            [ex.exerciseId]: pacing,
          }));
        }
        return copy;
      }

      copy[exerciseIdx] = ex;
      return copy;
    });

    if (willBeComplete) {
      soundManager.playSetLogged();
      haptics.success();
      // Auto-trigger inline rest countdown if this exercise prescribes rest (> 0)
      const rawSecs = currentSet.restSeconds !== undefined ? currentSet.restSeconds : targetEx.restPeriodSeconds;
      const parsedSecs = parseInt(String(rawSecs ?? 0), 10);
      if (parsedSecs > 0) {
        handleStartRestTimer(parsedSecs, targetEx.exerciseName);
      }
    } else {
      haptics.tap();
    }
  };

  const handleUpdateExerciseRestPeriod = (exerciseIdx: number, seconds: number) => {
    const validSecs = Math.max(15, parseInt(String(seconds), 10) || 15);
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      ex.restPeriodSeconds = validSecs;
      ex.sets = ex.sets.map((s) => ({ ...s, restSeconds: validSecs }));
      copy[exerciseIdx] = ex;
      return copy;
    });

    if (modalRestTimer && modalRestTimer.exerciseName === exercises[exerciseIdx]?.exerciseName) {
      updateModalRestTimerTotal(validSecs);
    }
  };

  const handleAddSet = (exerciseIdx: number) => {
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      const lastSet = ex.sets[ex.sets.length - 1];
      const newSet: LiveSet = {
        id: `set-${ex.exerciseId}-${Date.now()}`,
        setNumber: ex.sets.length + 1,
        weightLbs: ex.isBodyweight ? 0 : (lastSet ? lastSet.weightLbs : 0),
        reps: lastSet ? lastSet.reps : 8,
        rpe: lastSet?.rpe || 8,
        completed: false,
        restSeconds: ex.restPeriodSeconds,
        prevWeightLbs: ex.isBodyweight ? undefined : lastSet?.prevWeightLbs,
        prevReps: lastSet?.prevReps,
        prevTimeFormatted: lastSet?.prevTimeFormatted,
        prevDistanceMeters: lastSet?.prevDistanceMeters,
        isTimed: ex.isTimed,
        timeFormatted: lastSet?.timeFormatted,
        timeSeconds: lastSet?.timeSeconds,
        distanceMiles: lastSet?.distanceMiles,
        distanceMeters: lastSet?.distanceMeters,
        supersetEntries: lastSet?.supersetEntries
          ? lastSet.supersetEntries.map((entry) => ({ ...entry }))
          : undefined,
      };
      ex.sets = [...ex.sets, newSet];
      copy[exerciseIdx] = ex;
      return copy;
    });
  };

  const handleRemoveSet = (exerciseIdx: number, setIdx: number) => {
    setExercises((prev) => {
      const copy = [...prev];
      const ex = { ...copy[exerciseIdx] };
      if (ex.sets.length <= 1) return prev;
      ex.sets = ex.sets.filter((_, i) => i !== setIdx).map((s, idx) => ({ ...s, setNumber: idx + 1 }));
      copy[exerciseIdx] = ex;
      return copy;
    });
  };

  // Calculate live stats (supports Superset multi-movement volume accurately)
  const totalSetsCompleted = exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0
  );
  const totalPlannedSets = exercises.reduce((acc, ex) => acc + ex.sets.length, 0);

  const totalVolumeLbs = exercises.reduce((acc, ex) => {
    if (ex.format === 'superset') {
      return (
        acc +
        ex.sets.reduce((setAcc, set) => {
          if (!set.completed) return setAcc;
          const roundVol = (set.supersetEntries || []).reduce(
            (subAcc, entry) => subAcc + (entry.weightLbs || 0) * (entry.reps || 0),
            0
          );
          return setAcc + roundVol;
        }, 0)
      );
    }
    if (ex.isTimed || ex.isIntervalRun) {
      return acc;
    }
    return (
      acc +
      ex.sets.reduce((setAcc, set) => {
        return set.completed ? setAcc + (set.weightLbs || 0) * set.reps : setAcc;
      }, 0)
    );
  }, 0);

  const serializeExercisesForLog = () => {
    const exported: WorkoutSessionLog['exercises'] = [];
    exercises.forEach((ex) => {
      if (ex.format === 'superset') {
        const activeSets = ex.sets.filter(
          (s) =>
            s.completed ||
            (s.supersetEntries || []).some(
              (e) =>
                e.weightLbs > 0 ||
                e.reps > 0 ||
                (e.distanceMeters && e.distanceMeters > 0) ||
                (e.timeSeconds && e.timeSeconds > 0) ||
                Boolean(e.timeFormatted)
            )
        );
        const movCount = ex.sets[0]?.supersetEntries?.length || 0;
        for (let mIdx = 0; mIdx < movCount; mIdx++) {
          const movMeta = ex.sets[0]?.supersetEntries?.[mIdx];
          if (!movMeta) continue;
          const isSubBW = Boolean(movMeta.isBodyweight);
          const isSubTimed = Boolean(movMeta.isTimed);
          const isSubCarry = Boolean(movMeta.isCarryDistance);
          const trimmedNote = ex.userNotes?.trim() ? ex.userNotes.trim().slice(0, 500) : undefined;
          exported.push({
            exerciseName: movMeta.name,
            muscleGroup: movMeta.muscleGroup || ex.muscleGroup,
            isTimed: isSubTimed,
            isCarryDistance: isSubCarry,
            format: 'superset',
            supersetGroupName: ex.exerciseName,
            ...(trimmedNote ? { userNotes: trimmedNote } : {}),
            sets: activeSets.map((s) => {
              const entry = s.supersetEntries?.[mIdx];
              const w = isSubBW ? 0 : (entry?.weightLbs || 0);
              const distM = isSubCarry ? (entry?.distanceMeters ?? entry?.reps ?? 25) : undefined;
              const r = isSubTimed ? 1 : isSubCarry ? (distM || 25) : (entry?.reps || 0);
              return {
                setNumber: s.setNumber,
                weightLbs: w,
                reps: r,
                distanceMeters: distM,
                rpe: s.rpe,
                timeFormatted: isSubTimed ? entry?.timeFormatted : undefined,
                timeSeconds: isSubTimed ? entry?.timeSeconds : undefined,
                estimated1RM: !isSubBW && !isSubTimed && !isSubCarry ? calculate1RM(w, r) : 0,
              };
            }),
          });
        }
        return;
      }

      const trimmedNote = ex.userNotes?.trim() ? ex.userNotes.trim().slice(0, 500) : undefined;
      exported.push({
        exerciseName: ex.exerciseName,
        muscleGroup: ex.muscleGroup,
        isTimed: ex.isTimed,
        isCarryDistance: ex.isCarryDistance,
        isIntervalRun: ex.isIntervalRun,
        format: ex.format,
        ...(trimmedNote ? { userNotes: trimmedNote } : {}),
        sets: ex.sets
          .filter(
            (s) =>
              s.completed ||
              (!ex.isBodyweight && s.weightLbs > 0) ||
              (s.timeFormatted && s.timeFormatted !== '00:00') ||
              (s.distanceMiles && s.distanceMiles > 0) ||
              (s.distanceMeters && s.distanceMeters > 0) ||
              (s.amrapRoundsCompleted && s.amrapRoundsCompleted > 0)
          )
          .map((s) => ({
            setNumber: s.setNumber,
            weightLbs: ex.isBodyweight ? 0 : s.weightLbs,
            reps:
              ex.format === 'amrap'
                ? s.amrapRoundsCompleted || s.reps || 0
                : ex.isCarryDistance || ex.isIntervalRun
                ? s.distanceMeters ?? s.reps
                : ex.isTimed
                ? 1
                : s.reps,
            rpe: s.rpe,
            timeFormatted: s.timeFormatted,
            timeSeconds: s.timeSeconds,
            distanceMiles: s.distanceMiles,
            distanceMeters: s.distanceMeters,
            amrapRoundsCompleted: s.amrapRoundsCompleted,
            amrapExtraReps: s.amrapExtraReps,
            emomRoundsCompleted: s.emomRoundsCompleted,
            estimated1RM:
              !ex.isTimed && !ex.isBodyweight && !ex.isCarryDistance && !ex.isIntervalRun
                ? calculate1RM(s.weightLbs, s.reps)
                : 0,
          })),
      });
    });
    return exported;
  };

  const handleUpdateExerciseNote = (exerciseIdx: number, value: string) => {
    setExercises((prev) =>
      prev.map((ex, idx) =>
        idx === exerciseIdx ? { ...ex, userNotes: value.slice(0, 500) } : ex
      )
    );
  };

  const handleFinishWorkout = (
    openShareAfterSave: boolean | 'card' | 'selfie' = false
  ) => {
    const endTime = new Date();
    const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60));

    const sessionLog: WorkoutSessionLog = {
      id: `log-${Date.now()}`,
      athleteId: currentAthlete.id,
      programId: program.id,
      workoutTitle: program.title,
      date: getLocalTodayDateStr(),
      startTime: workoutStartTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      endTime: endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      durationMinutes,
      totalVolumeLbs,
      totalSetsCompleted,
      rating: sessionRating,
      notes: workoutNotes,
      exercises: serializeExercisesForLog(),
    };

    saveWorkoutLog(sessionLog);
    soundManager.playRestComplete();
    haptics.heavy();

    // Trigger celebration confetti
    try {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#fbbf24', '#10b981', '#ffffff'],
      });
    } catch {
      // confetti fallback
    }

    onWorkoutCompleted(sessionLog, openShareAfterSave);
  };

  const handleExitRequest = () => {
    if (totalSetsCompleted > 0) {
      setShowExitModal(true);
    } else {
      onClose();
    }
  };

  const handleExitWorkoutWithSave = () => {
    const endTime = new Date();
    const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60));

    const sessionLog: WorkoutSessionLog = {
      id: `log-${Date.now()}`,
      athleteId: currentAthlete.id,
      programId: program.id,
      workoutTitle: `${program.title} (Ended Early)`,
      date: getLocalTodayDateStr(),
      startTime: workoutStartTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      endTime: endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      durationMinutes,
      totalVolumeLbs,
      totalSetsCompleted,
      rating: sessionRating,
      notes: workoutNotes ? `${workoutNotes} (Session ended early)` : 'Session ended early by athlete.',
      exercises: serializeExercisesForLog(),
    };

    saveWorkoutLog(sessionLog);
    setShowExitModal(false);
    onWorkoutCompleted(sessionLog);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090b0d]/95 backdrop-blur-md flex flex-col overflow-hidden animate-in fade-in duration-200">
      {/* Sleek, Uncluttered Top Action Bar */}
      <div className="bg-[#0e1217] border-b border-zinc-800/80 px-3 sm:px-6 py-2.5 flex items-center justify-between shrink-0 gap-3 shadow-md z-20">
        {/* Workout Identity & Category */}
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white tracking-wide truncate max-w-[150px] sm:max-w-xs md:max-w-md font-athletic uppercase">
                {program.title}
              </h2>
              <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
                / {program.category}
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-zinc-400 font-mono tabular-nums">
              {activeStage === 'dime_warmup'
                ? `Step 00: DIME Warm-Up (${completedDimeStepIds.length}/${DIME_WARMUP_ROUTINE.steps.length} moves) · ${totalSetsCompleted}/${totalPlannedSets} sets done`
                : `Exercise ${activeExerciseIndex + 1} of ${exercises.length} · ${totalSetsCompleted}/${totalPlannedSets} sets done`}
            </p>
          </div>
        </div>

        {/* Live Rest Banner & Header Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Active Rest Countdown in Header when running */}
          {modalRestTimer && modalRestTimer.secondsRemaining > 0 && (
            <div className="flex items-center gap-2 bg-amber-500/15 border border-amber-500/50 rounded-xl px-2.5 sm:px-3 py-1 shadow-md animate-in fade-in">
              <Timer className="w-3.5 h-3.5 text-amber-400" />
              <div className="flex items-baseline gap-1">
                <span className="text-[10px] font-mono text-amber-300 uppercase hidden md:inline">Rest:</span>
                <span className="font-mono text-xs sm:text-sm font-black text-white tabular-nums">
                  {modalRestTimer.secondsRemaining}s
                </span>
              </div>
              <button
                type="button"
                onClick={() => adjustModalRestTimer(30)}
                className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 rounded transition cursor-pointer tabular-nums"
                title="Add 30s rest"
              >
                +30
              </button>
              <button
                type="button"
                onClick={() => stopModalRestTimer()}
                className="p-1 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 cursor-pointer"
                title="Skip rest"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Workout Elapsed Time */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-zinc-900/90 border border-zinc-800 rounded-xl font-mono text-xs text-zinc-200 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-bold">{formatElapsed(elapsedSeconds)}</span>
          </div>

          {/* Volume Tracker (Desktop) */}
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-zinc-900/90 border border-zinc-800 rounded-xl font-mono text-xs text-zinc-300 tabular-nums">
            <Dumbbell className="w-3.5 h-3.5 text-zinc-400" />
            <span>{totalVolumeLbs.toLocaleString()} <span className="text-zinc-500 text-[10px]">lbs</span></span>
          </div>

          {/* Event Standards Drawer Trigger */}
          <button
            type="button"
            onClick={openStandardsForCurrentExercise}
            className="px-2.5 sm:px-3 py-1.5 bg-zinc-900 hover:bg-amber-500/15 text-amber-300 hover:text-amber-200 border border-amber-500/35 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title="View official AFT & Military PFT grading standards and no-rep cues"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Standards</span>
          </button>

          {/* Exit Workout Button */}
          <button
            type="button"
            onClick={handleExitRequest}
            className="px-2.5 sm:px-3 py-1.5 bg-zinc-900 hover:bg-red-950/60 text-zinc-300 hover:text-red-300 border border-zinc-800 hover:border-red-500/50 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title="Leave workout session"
          >
            <LogOut className="w-3.5 h-3.5 text-red-400" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          {/* Complete / Finish Button */}
          <button
            type="button"
            onClick={() => setIsFinishing(true)}
            className="px-3.5 sm:px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl text-xs sm:text-sm shadow-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 uppercase tracking-wide font-athletic whitespace-nowrap shrink-0"
            title="Finish workout and save log"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>Finish</span>
          </button>
        </div>
      </div>

      {/* Main Workout Area */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Streamlined Left Navigation Sidebar */}
        <div className="w-full md:w-72 bg-[#0e1217] border-b md:border-b-0 md:border-r border-zinc-800/80 p-2 sm:p-3 overflow-y-auto shrink-0 max-h-36 md:max-h-none flex md:flex-col gap-1.5 md:gap-2">
          <div className="hidden md:flex items-center justify-between pb-2 border-b border-zinc-800/80 px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-athletic">
              Session Exercises
            </span>
            <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
              {Math.round((totalSetsCompleted / Math.max(1, totalPlannedSets)) * 100)}%
            </span>
          </div>

          <div className="flex md:flex-col gap-1.5 w-full overflow-x-auto md:overflow-x-visible">
            {/* Step 00: Mandatory 10-Minute DIME Warm-Up at the start of every workout */}
            <button
              type="button"
              onClick={() => setActiveStage('dime_warmup')}
              className={`w-full text-left p-2 rounded-xl transition-all flex items-center justify-between cursor-pointer shrink-0 md:shrink ${
                activeStage === 'dime_warmup'
                  ? 'bg-amber-500 text-black font-black shadow-md'
                  : dimeWarmupStatus === 'completed'
                  ? 'bg-emerald-950/20 text-zinc-300 border border-emerald-500/30 hover:bg-zinc-900'
                  : 'bg-zinc-900/70 hover:bg-zinc-800/80 text-zinc-300 border border-zinc-800/80'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    dimeWarmupStatus === 'completed'
                      ? 'bg-emerald-500 text-black'
                      : activeStage === 'dime_warmup'
                      ? 'bg-black text-amber-400 font-black'
                      : 'bg-zinc-800 text-amber-400'
                  }`}
                >
                  {dimeWarmupStatus === 'completed' ? (
                    <Check className="w-3 h-3 stroke-[3]" />
                  ) : (
                    <Flame className="w-3 h-3" />
                  )}
                </div>
                <div className="truncate">
                  <p className="text-xs font-bold truncate leading-tight">10-Min DIME Warm-Up</p>
                  <span
                    className={`text-[10px] font-mono tabular-nums ${
                      activeStage === 'dime_warmup' ? 'text-black/80 font-bold' : 'text-zinc-400'
                    }`}
                  >
                    {dimeWarmupStatus === 'completed'
                      ? 'Completed (9/9)'
                      : dimeWarmupStatus === 'skipped'
                      ? 'Skipped'
                      : `${completedDimeStepIds.length}/${DIME_WARMUP_ROUTINE.steps.length} moves`}
                  </span>
                </div>
              </div>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 hidden md:block ${
                  activeStage === 'dime_warmup' ? 'text-black' : 'text-zinc-600'
                }`}
              />
            </button>

            {exercises.map((ex, idx) => {
              const setsDone = ex.sets.filter((s) => s.completed).length;
              const isDone = setsDone === ex.sets.length;
              const isCurrent = activeStage === 'exercises' && idx === activeExerciseIndex;

              const selectExercise = () => {
                if (activeStage === 'dime_warmup' && dimeWarmupStatus === 'pending' && completedDimeStepIds.length === 0) {
                  setDimeWarmupStatus('skipped');
                }
                setActiveStage('exercises');
                setActiveExerciseIndex(idx);
              };

              return (
                <div
                  key={ex.exerciseId}
                  role="button"
                  tabIndex={0}
                  onClick={selectExercise}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectExercise();
                    }
                  }}
                  className={`w-full text-left p-2 rounded-xl transition-all flex items-center justify-between gap-1.5 cursor-pointer shrink-0 md:shrink ${
                    isCurrent
                      ? 'bg-amber-500 text-black font-black shadow-md'
                      : isDone
                      ? 'bg-emerald-950/20 text-zinc-300 border border-emerald-500/30 hover:bg-zinc-900'
                      : 'bg-zinc-900/70 hover:bg-zinc-800/80 text-zinc-300 border border-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${
                        isDone
                          ? 'bg-emerald-500 text-black'
                          : isCurrent
                          ? 'bg-black text-amber-400 font-black'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {isDone ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                    </div>
                    <div className="truncate">
                      <p className="text-xs font-bold truncate leading-tight">{ex.exerciseName}</p>
                      <span className={`text-[10px] font-mono tabular-nums ${isCurrent ? 'text-black/80 font-bold' : 'text-zinc-400'}`}>
                        {setsDone}/{ex.sets.length} sets
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSwapModalExerciseIndex(idx);
                      }}
                      title={`Swap ${ex.exerciseName}`}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-black/15 hover:bg-black/25 text-black'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-amber-300'
                      }`}
                    >
                      Swap
                    </button>
                    <ChevronRight
                      className={`w-3.5 h-3.5 shrink-0 hidden md:block ${
                        isCurrent ? 'text-black' : 'text-zinc-600'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Work Area: Step 00 DIME Warm-Up OR Current Exercise */}
        {activeStage === 'dime_warmup' ? (
          <div className="flex-1 p-3 sm:p-5 md:p-6 overflow-y-auto bg-[#090b0d]">
            <DimeWarmupBlock
              mode="live_session"
              status={dimeWarmupStatus}
              completedStepIds={completedDimeStepIds}
              onToggleStep={handleToggleDimeStep}
              onCompleteAll={handleCompleteDimeWarmup}
              onSkip={handleSkipDimeWarmup}
              firstExerciseName={exercises[0]?.exerciseName}
            />
          </div>
        ) : (
          currentExercise && (
          <div className="flex-1 p-3 sm:p-5 md:p-6 overflow-y-auto bg-[#090b0d]">
            <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5">
              {/* Universal Tactical Warm-Up Trigger Right Above Exercise 1 */}
              {activeExerciseIndex === 0 && (
                <div className="bg-[#0e1217] border border-zinc-800/90 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                      <span className={guidedWarmupCompleted ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                        {guidedWarmupCompleted ? 'Warm-Up Complete' : 'Universal Tactical Warm-Up'}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span>
                        {workoutModality === 'STRENGTH' || workoutModality === 'HYPERTROPHY'
                          ? 'General Prep'
                          : `${MODALITY_DISPLAY_LABELS[workoutModality]} Primer`}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span>Zero log impact</span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      One-card guided mobility &amp; primer flow before starting Exercise 1.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsGuidedWarmupOpen(true)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-athletic font-black uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 active:scale-[0.98] ${
                      guidedWarmupCompleted
                        ? 'bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-400 hover:bg-amber-300 text-[#090b0d] shadow-md'
                    }`}
                  >
                    {guidedWarmupCompleted ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Replay Guided Warm-Up</span>
                      </>
                    ) : (
                      <>
                        <Flame className="w-4 h-4 shrink-0" />
                        <span>
                          Start Guided Warm-Up ({getStoredFastTrackPreference() ? '5' : '10'} min)
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Clean, Non-Crowded Exercise Card Header */}
              <div className="bg-[#0e1217] border border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    {/* Clean unboxed exercise metadata + format badge */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono mb-1 tabular-nums">
                      {currentExercise.format && currentExercise.format !== 'straight' && (
                        <span
                          className={`px-2 py-0.5 rounded font-athletic font-bold uppercase tracking-wider text-[10px] border ${
                            currentExercise.format === 'superset'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : currentExercise.format === 'emom'
                              ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                              : currentExercise.format === 'amrap'
                              ? 'bg-red-950/70 text-red-300 border-red-500/40'
                              : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                          }`}
                        >
                          {currentExercise.format === 'superset'
                            ? 'Superset'
                            : currentExercise.format === 'emom'
                            ? 'EMOM'
                            : currentExercise.format === 'amrap'
                            ? 'AMRAP'
                            : 'Circuit'}
                        </span>
                      )}
                      <span className="text-zinc-300 font-bold">{currentExercise.muscleGroup}</span>
                      {currentExercise.restPeriodSeconds > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span className="text-amber-400 font-bold">Rest: {currentExercise.restPeriodSeconds}s</span>
                        </>
                      )}
                      {currentExercise.targetRpe && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span className="text-amber-400 font-bold">Target RPE: {currentExercise.targetRpe}</span>
                        </>
                      )}
                      {currentExercise.targetReps && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span>Target: {currentExercise.targetReps}</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-xl sm:text-2xl font-black text-white font-athletic tracking-wide">
                      {currentExercise.exerciseName}
                    </h3>

                    {/* Contextual Official AFT/PFT Standard Cue Link */}
                    {(() => {
                      const matchedStd = matchEventStandardForExercise(currentExercise.exerciseName);
                      if (!matchedStd) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStandardId(matchedStd.id);
                            setIsStandardsDrawerOpen(true);
                          }}
                          className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Official {matchedStd.shortCode} Standard &amp; No-Rep Cues →</span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* Quick Actions: 1-Tap Swap + Rest Timer */}
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto flex-wrap">
                    <button
                      type="button"
                      onClick={() => setSwapModalExerciseIndex(activeExerciseIndex)}
                      className="px-3 py-1.5 rounded-xl text-xs font-black font-athletic uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap border bg-[#090b0d] hover:bg-zinc-800 text-zinc-200 border-zinc-700 hover:border-amber-500/40"
                      title="Swap this exercise for this workout session only"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
                      <span>Swap</span>
                    </button>
                    {modalRestTimer && modalRestTimer.secondsRemaining > 0 ? (
                      <div className="flex items-center gap-1.5 bg-amber-500/15 border border-amber-500/60 rounded-xl p-1 shadow-md">
                        <button
                          type="button"
                          onClick={() => toggleModalRestTimer(currentExercise.exerciseName, currentExercise.restPeriodSeconds)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-black font-mono rounded-lg transition-all cursor-pointer shadow tabular-nums"
                        >
                          {modalRestTimer.isRunning ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                          <span>{modalRestTimer.secondsRemaining}s</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustModalRestTimer(-15)}
                          className="px-2 py-1 text-zinc-400 hover:text-white text-xs font-mono rounded bg-zinc-900 transition"
                          title="Minus 15s"
                        >
                          -15
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustModalRestTimer(30)}
                          className="px-2 py-1 text-zinc-400 hover:text-white text-xs font-mono rounded bg-zinc-900 transition"
                          title="Add 30s"
                        >
                          +30
                        </button>
                        <button
                          type="button"
                          onClick={() => stopModalRestTimer()}
                          className="p-1 text-zinc-400 hover:text-white rounded bg-zinc-900 transition"
                          title="Stop timer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : modalRestTimer && modalRestTimer.secondsRemaining === 0 ? (
                      <div className="flex items-center gap-2 bg-emerald-950/90 border border-emerald-500/50 rounded-xl px-3 py-1.5">
                        <span className="text-xs font-black text-emerald-300 uppercase tracking-wider flex items-center gap-1 font-athletic">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          Rest Complete
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartRestTimer(currentExercise.restPeriodSeconds, currentExercise.exerciseName)}
                          className="px-2 py-0.5 bg-emerald-500 text-black text-[11px] font-bold rounded cursor-pointer"
                        >
                          Repeat
                        </button>
                        <button
                          type="button"
                          onClick={() => stopModalRestTimer()}
                          className="p-0.5 text-zinc-400 hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartRestTimer(currentExercise.restPeriodSeconds || 60, currentExercise.exerciseName)}
                        className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-xl text-xs font-black font-athletic uppercase tracking-wider flex items-center gap-1.5 transition shadow-sm cursor-pointer active:scale-95 tabular-nums whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Rest ({currentExercise.restPeriodSeconds || 60}s)</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline 1-Tap Live Exercise Swap Sheet */}
                {isSwapDrawerOpen && (() => {
                  const swapOptions = getLiveExerciseSwapOptions(currentExercise.exerciseName);
                  return (
                    <div className="bg-[#090b0d] border border-amber-500/40 rounded-xl p-3.5 space-y-3 animate-in fade-in duration-150">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ArrowLeftRight className="w-4 h-4 text-amber-400" />
                          <span className="text-xs font-black uppercase tracking-wider text-white font-athletic">
                            1-Tap Live Swap · Keeps Logged Sets Intact
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsSwapDrawerOpen(false)}
                          className="p-1 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {swapOptions.map((opt, oIdx) => (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => handleSwapCurrentExercise(opt.name, opt.tier)}
                            className="text-left p-2.5 rounded-xl bg-[#0e1217] hover:bg-amber-500/10 border border-zinc-800 hover:border-amber-500/50 transition-all cursor-pointer group"
                          >
                            <span className="text-[10px] font-mono font-black uppercase tracking-wider text-amber-400 block">
                              {opt.tier}
                            </span>
                            <span className="text-xs font-bold text-white group-hover:text-amber-300 block mt-0.5 leading-snug">
                              {opt.name}
                            </span>
                            <span className="text-[10px] text-zinc-400 block mt-1 leading-relaxed">
                              {opt.reason}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-zinc-800/80">
                        <input
                          type="text"
                          value={customSwapName}
                          onChange={(e) => setCustomSwapName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && customSwapName.trim()) {
                              handleSwapCurrentExercise(customSwapName, 'Custom Swap');
                            }
                          }}
                          placeholder="Or type any custom exercise name..."
                          className="flex-1 bg-[#0e1217] border border-zinc-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none"
                        />
                        <button
                          type="button"
                          disabled={!customSwapName.trim()}
                          onClick={() => handleSwapCurrentExercise(customSwapName, 'Custom Swap')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black font-black text-xs uppercase tracking-wider font-athletic cursor-pointer transition-colors"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Inline Rest Progress Bar (When timer is running) */}
                {modalRestTimer && modalRestTimer.secondsRemaining > 0 && (
                  <div className="bg-[#090b0d] border border-amber-500/30 rounded-xl p-2.5 space-y-1.5 animate-in fade-in">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-zinc-300 font-bold flex items-center gap-1.5">
                        <Timer className="w-3.5 h-3.5 text-amber-400" />
                        Rest Countdown: {modalRestTimer.exerciseName}
                      </span>
                      <span className="font-black text-amber-400 text-sm tabular-nums">
                        {modalRestTimer.secondsRemaining}s
                      </span>
                    </div>
                    <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 transition-all duration-1000 ease-linear rounded-full"
                        style={{
                          width: `${Math.min(100, (modalRestTimer.secondsRemaining / (modalRestTimer.totalSeconds || 1)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Format Movement / Station Breakdown */}
                {currentExercise.format === 'superset' && currentExercise.supersetExercises && currentExercise.supersetExercises.length > 0 && (
                  <div className="pt-2 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {currentExercise.supersetExercises.map((subMov, subIdx) => (
                      <div
                        key={subIdx}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#090b0d] border border-amber-500/25 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px]">
                            A{subIdx + 1}
                          </span>
                          <span className="font-semibold text-white truncate">{subMov.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-amber-300 font-bold shrink-0 ml-2 tabular-nums">
                          {/^\d+(?:\s*[-–]\s*\d+)?$/.test((subMov.targetReps || '').trim())
                            ? `${subMov.targetReps} reps`
                            : subMov.targetReps || '10 reps'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {currentExercise.format === 'emom' && currentExercise.emomMovements && currentExercise.emomMovements.length > 0 && (
                  <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold tabular-nums">
                        Every {currentExercise.emomIntervalSeconds || 60}s × {currentExercise.sets.length} Intervals ({currentExercise.emomMinutes || 10} Min Total)
                      </span>
                      <div className="flex items-center gap-2">
                        {blockClock && blockClock.exerciseId === currentExercise.exerciseId && blockClock.mode === 'emom' && (
                          <>
                            <span className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 font-mono text-xs font-black text-amber-200 tabular-nums">
                              Int {blockClock.currentInterval}/{blockClock.totalIntervals} · {formatElapsed(blockClock.secondsRemaining)}
                            </span>
                            <button
                              type="button"
                              onClick={resetBlockClock}
                              className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer"
                              title="Reset EMOM clock"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => startOrToggleBlockClock(currentExercise, 'emom')}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-[11px] font-athletic uppercase tracking-wider flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {blockClock?.exerciseId === currentExercise.exerciseId && blockClock.isRunning ? (
                            <>
                              <Pause className="w-3 h-3" /> Pause Clock
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" /> Start EMOM Clock
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {currentExercise.emomMovements.map((mov, idx) => (
                        <div key={idx} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#090b0d] border border-amber-500/20 text-xs">
                          <span className="text-white font-medium">{mov.name}</span>
                          {mov.targetReps && <span className="font-mono text-amber-300 font-bold ml-2 tabular-nums">{mov.targetReps}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {currentExercise.format === 'amrap' && (
                  <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-red-300 font-bold tabular-nums">
                        {currentExercise.amrapDurationMinutes || 12}-Minute Time Cap · As Many Rounds &amp; Reps As Possible
                      </span>
                      <div className="flex items-center gap-2">
                        {blockClock && blockClock.exerciseId === currentExercise.exerciseId && blockClock.mode === 'amrap' && (
                          <>
                            <span className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/40 font-mono text-xs font-black text-red-200 tabular-nums">
                              {formatElapsed(blockClock.secondsRemaining)} left
                            </span>
                            <button
                              type="button"
                              onClick={resetBlockClock}
                              className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer"
                              title="Reset AMRAP clock"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => startOrToggleBlockClock(currentExercise, 'amrap')}
                          className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-black text-[11px] font-athletic uppercase tracking-wider flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {blockClock?.exerciseId === currentExercise.exerciseId && blockClock.isRunning ? (
                            <>
                              <Pause className="w-3 h-3" /> Pause Cap
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" /> Start AMRAP Clock
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    {currentExercise.amrapMovements && currentExercise.amrapMovements.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {currentExercise.amrapMovements.map((mov, idx) => (
                          <div key={idx} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#090b0d] border border-red-500/20 text-xs">
                            <span className="text-white font-medium">{mov.name}</span>
                            {mov.targetReps && <span className="font-mono text-red-300 font-bold ml-2 tabular-nums">{mov.targetReps}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {currentExercise.format === 'circuit' && currentExercise.circuitStations && currentExercise.circuitStations.length > 0 && (
                  <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-bold block tabular-nums">
                      Circuit Stations ({currentExercise.circuitStations.length} Stations)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {currentExercise.circuitStations.map((st, idx) => (
                        <div key={idx} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#090b0d] border border-emerald-500/20 text-xs text-zinc-200">
                          <span className="font-mono font-bold text-emerald-400 tabular-nums">{idx + 1}.</span>
                          <span className="truncate">{st}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Compact, clean coaching cue (quiet unboxed guidance) */}
                {currentExercise.notes && (
                  <div className="text-xs text-zinc-300/90 leading-relaxed border-t border-zinc-800/80 pt-2.5 flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span><strong className="text-amber-300 uppercase font-athletic text-[11px] mr-1">Cue:</strong>{currentExercise.notes}</span>
                  </div>
                )}
              </div>

              {/* Auto-Overload Progression Banner for Standard Straight Exercises */}
              {currentExercise.autoOverload && (!currentExercise.format || currentExercise.format === 'straight') && (
                <div className="px-3.5 py-2.5 rounded-xl border border-zinc-800 bg-[#0e1217] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="min-w-0 tabular-nums">
                      <span className="font-athletic font-bold text-amber-300 uppercase tracking-wide mr-1.5">
                        {currentExercise.isTimed
                          ? currentExercise.hasDistance
                            ? `Distance & Time Log Target: ${currentExercise.targetReps || (currentExercise.distance_miles ? `${currentExercise.distance_miles} miles` : 'Prescribed Distance')}`
                            : `Timed Hold Target: ${currentExercise.targetReps || '45s'}`
                          : currentExercise.isIntervalRun || isIntervalRunExercise(currentExercise.exerciseName, currentExercise.targetReps)
                          ? `Interval Distance & Time Log: ${currentExercise.sets.length} sets × ${currentExercise.targetReps || `${currentExercise.sets[0]?.distanceMeters || 400}m`}`
                          : currentExercise.isCarryDistance
                          ? `Loaded Carry Log (Weight & Distance): ${currentExercise.sets.length} sets × ${currentExercise.sets[0]?.distanceMeters || 30}m`
                          : currentExercise.isBodyweight
                          ? currentExercise.autoOverload.status === 'rep_progression'
                            ? `Bodyweight Overload: ${currentExercise.autoOverload.recommendedSets} × ${currentExercise.autoOverload.recommendedReps} reps`
                            : `Bodyweight Calibration: ${currentExercise.autoOverload.recommendedSets} sets × ${currentExercise.autoOverload.recommendedReps} reps`
                          : currentExercise.autoOverload.status === 'overload_applied'
                          ? `Auto-Overload: Target ${currentExercise.autoOverload.recommendedWeightLbs} lbs (+${currentExercise.autoOverload.incrementLbs} lbs)`
                          : currentExercise.autoOverload.status === 'rep_progression'
                          ? `Auto-Overload: Reps-First (${currentExercise.autoOverload.recommendedSets} × ${currentExercise.autoOverload.recommendedReps} @ ${currentExercise.autoOverload.recommendedWeightLbs} lbs)`
                          : currentExercise.autoOverload.status === 'baseline'
                          ? `Low-End Calibration: Starting at ${currentExercise.autoOverload.recommendedSets} sets × ${currentExercise.autoOverload.recommendedReps} reps`
                          : 'Auto-Overload: Consolidate Working Weight'}
                      </span>
                      {!(currentExercise.isTimed && currentExercise.hasDistance) && (
                        <span className="text-zinc-400 text-[11px] hidden md:inline truncate">
                          — {currentExercise.autoOverload.reason}
                        </span>
                      )}
                    </div>
                  </div>

                  {!currentExercise.isTimed &&
                    !currentExercise.isBodyweight &&
                    currentExercise.autoOverload.status === 'overload_applied' &&
                    currentExercise.autoOverload.previousWeightLbs > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleApplyOverloadWeightToAllSets(activeExerciseIndex, currentExercise.autoOverload!.recommendedWeightLbs)}
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-black font-mono transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                        title="Set all sets to recommended overload weight"
                      >
                        Apply {currentExercise.autoOverload.recommendedWeightLbs} lbs
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyOverloadWeightToAllSets(activeExerciseIndex, currentExercise.autoOverload!.previousWeightLbs!)}
                        className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs font-mono transition-colors cursor-pointer tabular-nums"
                        title="Revert all sets to previous weight"
                      >
                        Prev ({currentExercise.autoOverload.previousWeightLbs})
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Intra-Session Set 1 -> Subsequent Sets Weight Recommendation Banner (weighted exercises only) */}
              {!currentExercise.isTimed &&
                !currentExercise.isBodyweight &&
                currentExercise.sets.length > 1 &&
                currentExercise.sets[0]?.completed &&
                subsequentSetPacingMap[currentExercise.exerciseId] &&
                subsequentSetPacingMap[currentExercise.exerciseId].set1WeightLbs > 0 && (
                  <div
                    className={`px-3.5 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs animate-in fade-in ${
                      subsequentSetPacingMap[currentExercise.exerciseId].direction === 'increase'
                        ? 'bg-emerald-950/35 border-emerald-500/40'
                        : 'bg-[#141a21] border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <TrendingUp
                        className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                          subsequentSetPacingMap[currentExercise.exerciseId].direction === 'increase'
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      />
                      <div className="min-w-0 tabular-nums">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-athletic font-bold uppercase tracking-wider text-white">
                            Subsequent Sets Auto-Pacing (Sets 2–{currentExercise.sets.length}):
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                              subsequentSetPacingMap[currentExercise.exerciseId].direction === 'increase'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            {subsequentSetPacingMap[currentExercise.exerciseId].recommendedSubsequentWeightLbs} lbs
                            {subsequentSetPacingMap[currentExercise.exerciseId].weightDeltaLbs > 0
                              ? ` (+${subsequentSetPacingMap[currentExercise.exerciseId].weightDeltaLbs} lbs)`
                              : subsequentSetPacingMap[currentExercise.exerciseId].weightDeltaLbs < 0
                              ? ` (${subsequentSetPacingMap[currentExercise.exerciseId].weightDeltaLbs} lbs)`
                              : ' (Locked)'}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Target RPE {subsequentSetPacingMap[currentExercise.exerciseId].targetRpe}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                          {subsequentSetPacingMap[currentExercise.exerciseId].reason}
                        </p>
                      </div>
                    </div>

                    {subsequentSetPacingMap[currentExercise.exerciseId].set1WeightLbs > 0 && (
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() =>
                            handleApplySubsequentSetsWeight(
                              activeExerciseIndex,
                              subsequentSetPacingMap[currentExercise.exerciseId].recommendedSubsequentWeightLbs - 2.5
                            )
                          }
                          className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg text-[11px] font-mono cursor-pointer tabular-nums"
                          title="Reduce Sets 2+ by 2.5 lbs"
                        >
                          -2.5
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplySubsequentSetsWeight(
                              activeExerciseIndex,
                              subsequentSetPacingMap[currentExercise.exerciseId].recommendedSubsequentWeightLbs + 2.5
                            )
                          }
                          className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg text-[11px] font-mono cursor-pointer tabular-nums"
                          title="Increase Sets 2+ by 2.5 lbs"
                        >
                          +2.5
                        </button>
                        {subsequentSetPacingMap[currentExercise.exerciseId].recommendedSubsequentWeightLbs !==
                          subsequentSetPacingMap[currentExercise.exerciseId].set1WeightLbs && (
                          <button
                            type="button"
                            onClick={() =>
                              handleApplySubsequentSetsWeight(
                                activeExerciseIndex,
                                subsequentSetPacingMap[currentExercise.exerciseId].set1WeightLbs
                              )
                            }
                            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-[11px] font-mono cursor-pointer tabular-nums"
                            title="Reset Sets 2+ to Set 1 weight"
                          >
                            Keep {subsequentSetPacingMap[currentExercise.exerciseId].set1WeightLbs} lbs
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {/* Set-by-Set Logging Table */}
              <div className="bg-[#0e1217] border border-zinc-800 rounded-2xl p-3.5 sm:p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800/80">
                  <div className="flex items-center gap-2">
                    {currentExercise.isTimed ? (
                      <Clock className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Dumbbell className="w-4 h-4 text-amber-400" />
                    )}
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200 font-athletic">
                      {currentExercise.format === 'superset'
                        ? 'Superset Rounds (Log Paired Movements)'
                        : currentExercise.format === 'emom'
                        ? 'EMOM Interval Log'
                        : currentExercise.format === 'amrap'
                        ? 'AMRAP Scoreboard Log'
                        : currentExercise.format === 'circuit'
                        ? 'Circuit Rounds Log'
                        : currentExercise.isTimed && !currentExercise.hasDistance
                        ? 'Timed Hold Sets'
                        : currentExercise.isTimed
                        ? 'Conditioning & Time Log'
                        : currentExercise.isIntervalRun
                        ? 'Interval Repeats (Distance & Time Log)'
                        : currentExercise.isCarryDistance
                        ? 'Loaded Carry Sets (Weight & Distance)'
                        : currentExercise.isBodyweight
                        ? 'Bodyweight Sets & Reps'
                        : 'Sets & Reps'}
                    </h4>
                    {currentExercise.isBodyweight && !currentExercise.isIntervalRun && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-[10px] font-bold uppercase">
                        Bodyweight
                      </span>
                    )}
                    {currentExercise.isIntervalRun && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[10px] font-bold uppercase">
                        Distance &amp; Split Time
                      </span>
                    )}
                    {currentExercise.isCarryDistance && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-[10px] font-bold uppercase">
                        Weight &amp; Distance
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isCompoundMovement(
                      currentExercise.format === 'superset' && currentExercise.supersetExercises?.[0]
                        ? currentExercise.supersetExercises[0].name
                        : currentExercise.exerciseName,
                      {
                        muscleGroup: currentExercise.muscleGroup,
                        isTimed: currentExercise.isTimed,
                        isIntervalRun: currentExercise.isIntervalRun,
                        format: currentExercise.format,
                      }
                    ) && (
                      <button
                        type="button"
                        onClick={() => setShowCompoundWarmup((prev) => !prev)}
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                          showCompoundWarmup
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-zinc-900 text-zinc-300 hover:text-amber-300 border-zinc-800'
                        }`}
                      >
                        <Flame className="w-3.5 h-3.5 text-amber-400" />
                        <span>{showCompoundWarmup ? 'Hide Warm-Up' : 'Warm-Up Ramp'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowRpeGuide(!showRpeGuide)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                        showRpeGuide
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border-zinc-800'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                      <span>RPE Scale</span>
                    </button>
                  </div>
                </div>

                {/* Optional Compound Movement Warm-Up Ramp (Zero Clutter Until Toggled) */}
                {showCompoundWarmup && (
                  <CompoundWarmupInlinePanel
                    exerciseName={
                      currentExercise.format === 'superset' && currentExercise.supersetExercises?.[0]
                        ? currentExercise.supersetExercises[0].name
                        : currentExercise.exerciseName
                    }
                    initialGoalWeightLbs={
                      currentExercise.format === 'superset'
                        ? currentExercise.sets[0]?.supersetEntries?.[0]?.weightLbs
                        : currentExercise.sets[0]?.weightLbs
                    }
                    onClose={() => setShowCompoundWarmup(false)}
                    onApplyGoalToWorkingSets={(goalLbs) => {
                      handleApplyOverloadWeightToAllSets(activeExerciseIndex, goalLbs);
                    }}
                  />
                )}

                {/* Compact RPE Guide (when toggled) */}
                {showRpeGuide && (
                  <div className="p-3 bg-[#090b0d] border border-amber-500/30 rounded-xl text-xs space-y-2 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between pb-1.5 border-b border-zinc-800">
                      <span className="text-amber-400 font-athletic font-bold uppercase tracking-wider text-[11px]">
                        RPE (Rate of Perceived Exertion / Reps In Reserve)
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRpeGuide(false)}
                        className="text-zinc-500 hover:text-zinc-300 p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                      <div className="p-2 rounded-lg bg-red-950/40 border border-red-500/30">
                        <div className="font-bold text-red-400 font-mono">RPE 10 (0 RIR)</div>
                        <div className="text-zinc-400 text-[10px]">Max effort. 0 reps left.</div>
                      </div>
                      <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/40">
                        <div className="font-bold text-amber-300 font-mono">RPE 9 (1 RIR)</div>
                        <div className="text-zinc-400 text-[10px]">Heavy strain. 1 rep in tank.</div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#141a21] border border-amber-500/30">
                        <div className="font-bold text-amber-400 font-mono">RPE 8 (2 RIR)</div>
                        <div className="text-zinc-400 text-[10px]">Working zone. 2 solid reps left.</div>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                        <div className="font-bold text-emerald-400 font-mono">RPE 7 (3+ RIR)</div>
                        <div className="text-zinc-400 text-[10px]">Warmup / Aerobic pace.</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Table Column Headers */}
                {(!currentExercise.format || currentExercise.format === 'straight') && (
                  currentExercise.isTimed ? (
                    currentExercise.hasDistance ? (
                      <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                        <div className="col-span-1 text-center font-mono">Run</div>
                        <div className="col-span-2 hidden sm:block">Previous</div>
                        <div className="col-span-3 sm:col-span-3 text-center">Distance (mi)</div>
                        <div className="col-span-4 sm:col-span-3 text-center">Time / Stopwatch</div>
                        <div className="col-span-2 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                        <div className="col-span-2 sm:col-span-1 text-center">Done</div>
                      </div>
                    ) : currentExercise.isBodyweight ? (
                      <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                        <div className="col-span-2 sm:col-span-1 text-center font-mono">Set</div>
                        <div className="col-span-3 hidden sm:block">Previous Hold</div>
                        <div className="col-span-5 sm:col-span-4 text-center">Hold Timer</div>
                        <div className="col-span-3 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                        <div className="col-span-2 sm:col-span-2 text-center">Done</div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                        <div className="col-span-1 text-center font-mono">Set</div>
                        <div className="col-span-2 hidden sm:block">Previous</div>
                        <div className="col-span-3 sm:col-span-2 text-center">Weight (lbs)</div>
                        <div className="col-span-4 sm:col-span-4 text-center">Hold Timer</div>
                        <div className="col-span-2 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                        <div className="col-span-2 sm:col-span-1 text-center">Done</div>
                      </div>
                    )
                  ) : currentExercise.isIntervalRun ? (
                    <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                      <div className="col-span-1 text-center font-mono">Set</div>
                      <div className="col-span-2 hidden sm:block">Previous</div>
                      <div className="col-span-3 sm:col-span-3 text-center">Distance (m)</div>
                      <div className="col-span-4 sm:col-span-3 text-center">Time / Stopwatch</div>
                      <div className="col-span-2 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                      <div className="col-span-2 sm:col-span-1 text-center">Done</div>
                    </div>
                  ) : currentExercise.isCarryDistance ? (
                    <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                      <div className="col-span-1 text-center font-mono">Set</div>
                      <div className="col-span-2 hidden sm:block">Previous</div>
                      <div className="col-span-4 sm:col-span-3 text-center">Weight (lbs)</div>
                      <div className="col-span-2 sm:col-span-2 text-center">Distance (m)</div>
                      <div className="col-span-3 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                      <div className="col-span-2 sm:col-span-2 text-center">Done</div>
                    </div>
                  ) : currentExercise.isBodyweight ? (
                    <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                      <div className="col-span-2 sm:col-span-1 text-center font-mono">Set</div>
                      <div className="col-span-3 hidden sm:block">Previous</div>
                      <div className="col-span-4 sm:col-span-3 text-center">Reps</div>
                      <div className="col-span-3 sm:col-span-3 text-center text-amber-400 font-mono">RPE</div>
                      <div className="col-span-3 sm:col-span-2 text-center">Done</div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-12 gap-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 items-center">
                      <div className="col-span-1 text-center font-mono">Set</div>
                      <div className="col-span-2 hidden sm:block">Previous</div>
                      <div className="col-span-4 sm:col-span-3 text-center">Weight (lbs)</div>
                      <div className="col-span-2 sm:col-span-2 text-center">Reps</div>
                      <div className="col-span-3 sm:col-span-2 text-center text-amber-400 font-mono">RPE</div>
                      <div className="col-span-2 sm:col-span-2 text-center">Done</div>
                    </div>
                  )
                )}

                {/* Sets / Rounds List */}
                <div className="space-y-2">
                  {currentExercise.sets.map((set, setIdx) => {
                    const isStopwatchActive =
                      activeSetStopwatch?.exerciseIdx === activeExerciseIndex &&
                      activeSetStopwatch?.setIdx === setIdx &&
                      activeSetStopwatch?.entryIdx === undefined;

                    // 1. SUPERSET ROUND CARD
                    if (currentExercise.format === 'superset') {
                      const subEntries = set.supersetEntries || [];
                      return (
                        <div
                          key={set.id}
                          className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
                            <span className="text-xs font-mono font-black text-amber-300 uppercase tracking-wider tabular-nums">
                              Superset Set {set.setNumber}
                            </span>
                            <div className="flex items-center gap-2">
                              <label className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
                                <span>Round RPE</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="1"
                                  max="10"
                                  placeholder="8"
                                  value={set.rpe !== undefined ? set.rpe : ''}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                                  }}
                                  className="w-12 text-center font-mono font-bold text-xs bg-[#141a21] border border-zinc-700 rounded-lg py-1 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                                className={`px-2.5 py-1 rounded-lg flex items-center gap-1 text-xs font-bold transition-all cursor-pointer ${
                                  set.completed
                                    ? 'bg-emerald-500 text-black font-black shadow'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                                }`}
                                title={set.completed ? 'Mark round incomplete' : 'Complete superset round & start rest'}
                              >
                                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>{set.completed ? 'Logged' : 'Done'}</span>
                              </button>
                              {currentExercise.sets.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                                  className="p-1 text-zinc-600 hover:text-red-400 transition-colors cursor-pointer"
                                  title="Delete superset round"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="space-y-2">
                            {subEntries.map((entry, entryIdx) => {
                              const entryBW = entry.isBodyweight ?? isBodyweightExercise(entry.name);
                              const entryTimed = entry.isTimed ?? isExerciseTimed(entry.name, undefined, entry.targetReps);
                              const isEntryTimerActive =
                                activeSetStopwatch?.exerciseIdx === activeExerciseIndex &&
                                activeSetStopwatch?.setIdx === setIdx &&
                                activeSetStopwatch?.entryIdx === entryIdx;

                              return (
                              <div
                                key={`${set.id}-sub-${entryIdx}`}
                                className="grid grid-cols-12 gap-2 items-center bg-[#0e1217] border border-zinc-800/80 rounded-lg px-2.5 py-2"
                              >
                                <div className="col-span-12 sm:col-span-5 flex items-center gap-2 min-w-0">
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold shrink-0">
                                    A{entryIdx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">{entry.name}</div>
                                    <div className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                      Target: {entry.targetReps}
                                      {entry.isCarryDistance && entry.prevWeightLbs !== undefined && entry.prevWeightLbs > 0
                                        ? ` · Prev ${entry.prevWeightLbs} lbs × ${entry.prevDistanceMeters || entry.distanceMeters || entry.reps}m`
                                        : !entryBW && entry.prevWeightLbs !== undefined && entry.prevWeightLbs > 0
                                        ? ` · Prev ${entry.prevWeightLbs}×${entry.prevReps || entry.reps}`
                                        : entryBW && entry.prevReps && !entryTimed
                                        ? ` · Prev ${entry.prevReps} reps`
                                        : ''}
                                    </div>
                                  </div>
                                </div>

                                {entryBW ? (
                                  <div className="col-span-5 sm:col-span-3 flex items-center">
                                    <span className="px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-[10px] font-mono font-bold text-amber-300 uppercase">
                                      Bodyweight
                                    </span>
                                  </div>
                                ) : (
                                  <div className="col-span-6 sm:col-span-4 flex items-center gap-1.5">
                                    <span className="text-[10px] font-mono text-zinc-500">LBS</span>
                                    <input
                                      type="number"
                                      step="2.5"
                                      value={entry.weightLbs || ''}
                                      onChange={(e) =>
                                        handleUpdateSupersetEntry(
                                          activeExerciseIndex,
                                          setIdx,
                                          entryIdx,
                                          'weightLbs',
                                          parseFloat(e.target.value) || 0
                                        )
                                      }
                                      placeholder="0"
                                      className="w-full text-center font-mono font-bold text-xs sm:text-sm bg-[#090b0d] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                    />
                                  </div>
                                )}

                                {entryTimed ? (
                                  <div className={`${entryBW ? 'col-span-7 sm:col-span-4' : 'col-span-6 sm:col-span-3'} flex items-center justify-end sm:justify-start gap-1.5`}>
                                    <input
                                      type="text"
                                      placeholder="0:45"
                                      value={
                                        isEntryTimerActive
                                          ? formatSecondsClock(activeSetStopwatch.seconds)
                                          : entry.timeFormatted || ''
                                      }
                                      onChange={(e) =>
                                        handleUpdateSupersetEntry(
                                          activeExerciseIndex,
                                          setIdx,
                                          entryIdx,
                                          'timeFormatted',
                                          e.target.value
                                        )
                                      }
                                      className={`w-full max-w-[4.5rem] text-center font-mono font-bold text-xs sm:text-sm border rounded-lg py-1.5 text-white focus:outline-none focus:border-emerald-500 tabular-nums ${
                                        isEntryTimerActive
                                          ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                                          : 'bg-[#090b0d] border-zinc-700'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleSetStopwatch(activeExerciseIndex, setIdx, {
                                          entryIdx,
                                          holdSeconds:
                                            entry.targetHoldSeconds ||
                                            parseTimedHoldSeconds(entry.targetReps, entry.name) ||
                                            45,
                                        })
                                      }
                                      className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                                        isEntryTimerActive
                                          ? 'bg-emerald-500 text-black font-black border-emerald-400'
                                          : 'bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border-zinc-700'
                                      }`}
                                      title={isEntryTimerActive ? 'Stop hold timer' : 'Start hold timer'}
                                    >
                                      {isEntryTimerActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                    </button>
                                  </div>
                                ) : entry.isCarryDistance ? (
                                  <div className="col-span-6 sm:col-span-3 flex items-center gap-1.5">
                                    <span className="text-[10px] font-mono text-amber-400 font-bold">DIST (m)</span>
                                    <input
                                      type="number"
                                      step="5"
                                      value={entry.distanceMeters ?? entry.reps ?? ''}
                                      onChange={(e) =>
                                        handleUpdateSupersetEntry(
                                          activeExerciseIndex,
                                          setIdx,
                                          entryIdx,
                                          'distanceMeters',
                                          parseInt(e.target.value, 10) || 0
                                        )
                                      }
                                      placeholder="25"
                                      className="w-full text-center font-mono font-bold text-xs sm:text-sm bg-[#090b0d] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                    />
                                  </div>
                                ) : (
                                  <div className={`${entryBW ? 'col-span-7 sm:col-span-4' : 'col-span-6 sm:col-span-3'} flex items-center gap-1.5`}>
                                    <span className="text-[10px] font-mono text-zinc-500">REPS</span>
                                    <input
                                      type="number"
                                      value={entry.reps || ''}
                                      onChange={(e) =>
                                        handleUpdateSupersetEntry(
                                          activeExerciseIndex,
                                          setIdx,
                                          entryIdx,
                                          'reps',
                                          parseInt(e.target.value, 10) || 0
                                        )
                                      }
                                      placeholder="10"
                                      className="w-full text-center font-mono font-bold text-xs sm:text-sm bg-[#090b0d] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                    />
                                  </div>
                                )}
                              </div>
                            );})}
                          </div>
                        </div>
                      );
                    }

                    // 2. AMRAP SCOREBOARD ROW
                    if (currentExercise.format === 'amrap') {
                      return (
                        <div
                          key={set.id}
                          className={`p-3.5 rounded-xl border transition-all space-y-3 ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40'
                              : 'bg-[#090b0d] border-zinc-800'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                            <div>
                              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                                Rounds Completed
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  value={set.amrapRoundsCompleted ?? 0}
                                  onChange={(e) =>
                                    handleUpdateSet(
                                      activeExerciseIndex,
                                      setIdx,
                                      'amrapRoundsCompleted',
                                      parseInt(e.target.value, 10) || 0
                                    )
                                  }
                                  className="w-full text-center font-mono font-black text-base bg-[#141a21] border border-zinc-700 rounded-lg py-2 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleUpdateSet(
                                      activeExerciseIndex,
                                      setIdx,
                                      'amrapRoundsCompleted',
                                      (set.amrapRoundsCompleted || 0) + 1
                                    );
                                    soundManager.playSetLogged();
                                    haptics.tap();
                                  }}
                                  className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-lg shrink-0 cursor-pointer tabular-nums"
                                >
                                  +1 Rnd
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                                Extra Reps (Partial Round)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={set.amrapExtraReps ?? 0}
                                onChange={(e) =>
                                  handleUpdateSet(
                                    activeExerciseIndex,
                                    setIdx,
                                    'amrapExtraReps',
                                    parseInt(e.target.value, 10) || 0
                                  )
                                }
                                className="w-full text-center font-mono font-black text-base bg-[#141a21] border border-zinc-700 rounded-lg py-2 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                              />
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="flex-1">
                                <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                                  Session RPE
                                </label>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="1"
                                  max="10"
                                  value={set.rpe !== undefined ? set.rpe : ''}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                                  }}
                                  className="w-full text-center font-mono font-bold text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-2 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                                className={`mt-5 px-4 py-2 rounded-lg flex items-center gap-1.5 font-bold text-xs cursor-pointer ${
                                  set.completed
                                    ? 'bg-emerald-500 text-black font-black'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[2.5]" />
                                <span>{set.completed ? 'Logged' : 'Finish'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // 3. EMOM OR CIRCUIT ROUND ROW
                    if (currentExercise.format === 'emom' || currentExercise.format === 'circuit') {
                      const isEmom = currentExercise.format === 'emom';
                      return (
                        <div
                          key={set.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border transition-all ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                          }`}
                        >
                          <div className="col-span-3 sm:col-span-2 font-mono font-bold text-xs text-zinc-300 tabular-nums">
                            {isEmom ? `Min ${set.setNumber}` : `Round ${set.setNumber}`}
                          </div>
                          <div className="col-span-4 sm:col-span-5 text-xs font-mono text-zinc-400 truncate tabular-nums">
                            {isEmom
                              ? `${currentExercise.emomIntervalSeconds || 60}s Interval Work`
                              : set.timeFormatted || 'Complete All Stations'}
                          </div>
                          <div className="col-span-3 sm:col-span-3 flex items-center justify-center gap-1">
                            <span className="text-[10px] font-mono text-zinc-500">RPE</span>
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max="10"
                              value={set.rpe !== undefined ? set.rpe : ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                              }}
                              className="w-12 text-center font-mono font-bold text-xs bg-[#141a21] border border-zinc-700 rounded-lg py-1 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                          </div>
                          <div className="col-span-2 flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                              className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                set.completed
                                  ? 'bg-emerald-500 text-black font-black shadow'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                              }`}
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    if (currentExercise.isTimed) {
                      // 4A. TIMED ISOMETRIC HOLD SET ROW (Planks, Side Planks, Hollow Body Holds, Wall Sits, Dead Hangs — no Distance)
                      if (!currentExercise.hasDistance) {
                        const timerDisplay = isStopwatchActive
                          ? formatSecondsClock(activeSetStopwatch.seconds)
                          : set.timeFormatted || formatSecondsClock(currentExercise.targetHoldSeconds || 45);

                        return (
                          <div
                            key={set.id}
                            className={`p-2 sm:p-2.5 rounded-xl border transition-all ${
                              set.completed
                                ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                                : isStopwatchActive
                                ? 'bg-emerald-950/15 border-emerald-500/50 text-white'
                                : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                            }`}
                          >
                            <div className="grid grid-cols-12 gap-2 items-center">
                              <div className={`${currentExercise.isBodyweight ? 'col-span-2 sm:col-span-1' : 'col-span-1'} text-center font-bold font-mono text-sm text-zinc-400 tabular-nums`}>
                                {set.setNumber}
                              </div>

                              <div className={`${currentExercise.isBodyweight ? 'col-span-3' : 'col-span-2'} hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums`}>
                                {set.prevTimeFormatted ? (
                                  <span>{set.prevTimeFormatted} hold</span>
                                ) : (
                                  <span className="text-zinc-500">Target: {currentExercise.targetReps || '45s'}</span>
                                )}
                              </div>

                              {!currentExercise.isBodyweight && (
                                <div className="col-span-3 sm:col-span-2 flex items-center justify-center">
                                  <input
                                    type="number"
                                    step="5"
                                    value={set.weightLbs || ''}
                                    onChange={(e) =>
                                      handleUpdateSet(
                                        activeExerciseIndex,
                                        setIdx,
                                        'weightLbs',
                                        parseFloat(e.target.value) || 0
                                      )
                                    }
                                    placeholder="0"
                                    className="w-full max-w-[4.5rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                  />
                                </div>
                              )}

                              <div className={`${currentExercise.isBodyweight ? 'col-span-5 sm:col-span-4' : 'col-span-4 sm:col-span-4'} flex items-center justify-center gap-1.5`}>
                                <input
                                  type="text"
                                  placeholder="0:45"
                                  value={timerDisplay}
                                  onChange={(e) =>
                                    handleUpdateSet(activeExerciseIndex, setIdx, 'timeFormatted', e.target.value)
                                  }
                                  className={`w-full max-w-[4.8rem] text-center font-mono font-bold text-xs sm:text-sm border rounded-lg py-1.5 text-white focus:outline-none focus:border-emerald-500 tabular-nums ${
                                    isStopwatchActive
                                      ? 'bg-emerald-950/70 border-emerald-400 text-emerald-300'
                                      : 'bg-[#141a21] border-zinc-700'
                                  }`}
                                />

                                <button
                                  type="button"
                                  onClick={() => handleToggleSetStopwatch(activeExerciseIndex, setIdx)}
                                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                                    isStopwatchActive
                                      ? 'bg-emerald-500 text-black font-black border-emerald-400 shadow'
                                      : 'bg-zinc-800 hover:bg-emerald-500 text-emerald-400 hover:text-black border-zinc-700'
                                  }`}
                                  title={isStopwatchActive ? 'Stop & save hold time' : 'Start hold countdown timer'}
                                >
                                  {isStopwatchActive ? (
                                    <>
                                      <Pause className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Timer</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              <div className={`${currentExercise.isBodyweight ? 'col-span-3 sm:col-span-2' : 'col-span-2 sm:col-span-2'} flex items-center justify-center`}>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="1"
                                  max="10"
                                  placeholder="8"
                                  value={set.rpe !== undefined ? set.rpe : ''}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                                  }}
                                  className="w-full max-w-[3.4rem] text-center font-mono font-bold text-xs bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                                />
                              </div>

                              <div className={`${currentExercise.isBodyweight ? 'col-span-2 sm:col-span-2' : 'col-span-2 sm:col-span-1'} flex items-center justify-center gap-1`}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                    set.completed
                                      ? 'bg-emerald-500 text-black font-black shadow'
                                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                                  }`}
                                  title={set.completed ? 'Mark incomplete' : 'Log set & start rest'}
                                >
                                  <Check className="w-4 h-4 stroke-[2.5]" />
                                </button>
                                {currentExercise.isBodyweight && currentExercise.sets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                                    className="p-1 text-zinc-600 hover:text-red-400 transition-colors hidden sm:block cursor-pointer"
                                    title="Delete set"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      // 4B. STANDARD TIMED / CARDIO DISTANCE SET ROW (Runs, Sprints, Carries, Ergs)
                      return (
                        <div
                          key={set.id}
                          className={`p-2 sm:p-2.5 rounded-xl border transition-all ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                          }`}
                        >
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-1 text-center font-bold font-mono text-sm text-zinc-400 tabular-nums">
                              {set.setNumber}
                            </div>

                            <div className="col-span-2 hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums">
                              {set.prevTimeFormatted ? (
                                <span>
                                  {set.prevTimeFormatted}
                                  {set.prevDistanceMiles ? ` · ${set.prevDistanceMiles}mi` : ''}
                                </span>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </div>

                            <div className="col-span-3 sm:col-span-3 flex items-center justify-center">
                              <input
                                type="number"
                                step="0.1"
                                placeholder="0.0"
                                value={set.distanceMiles !== undefined ? set.distanceMiles : ''}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  handleUpdateSet(activeExerciseIndex, setIdx, 'distanceMiles', val);
                                }}
                                className="w-full max-w-[4.8rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                              />
                            </div>

                            <div className="col-span-4 sm:col-span-3 flex items-center justify-center gap-1.5">
                              <input
                                type="text"
                                placeholder="00:00"
                                value={
                                  isStopwatchActive
                                    ? formatElapsed(activeSetStopwatch.seconds)
                                    : set.timeFormatted || ''
                                }
                                onChange={(e) =>
                                  handleUpdateSet(activeExerciseIndex, setIdx, 'timeFormatted', e.target.value)
                                }
                                className={`w-full max-w-[5rem] text-center font-mono font-bold text-xs sm:text-sm border rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums ${
                                  isStopwatchActive
                                    ? 'bg-amber-950/60 border-amber-500 text-amber-300'
                                    : 'bg-[#141a21] border-zinc-700'
                                }`}
                              />

                              <button
                                type="button"
                                onClick={() => handleToggleSetStopwatch(activeExerciseIndex, setIdx)}
                                className={`p-1.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
                                  isStopwatchActive
                                    ? 'bg-amber-500 text-black font-black border-amber-400'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-amber-400 border-zinc-700'
                                }`}
                                title={isStopwatchActive ? 'Stop stopwatch' : 'Start live set stopwatch'}
                              >
                                {isStopwatchActive ? (
                                  <Pause className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>

                            <div className="col-span-2 sm:col-span-2 flex items-center justify-center">
                              <input
                                type="number"
                                step="0.5"
                                min="1"
                                max="10"
                                placeholder="8"
                                value={set.rpe !== undefined ? set.rpe : ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                                }}
                                className="w-full max-w-[3.4rem] text-center font-mono font-bold text-xs bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                              />
                            </div>

                            <div className="col-span-2 sm:col-span-1 flex items-center justify-center">
                              <button
                                type="button"
                                onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                  set.completed
                                    ? 'bg-emerald-500 text-black font-black shadow'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                                }`}
                                title={set.completed ? 'Mark incomplete' : 'Log set & start rest'}
                              >
                                <Check className="w-4 h-4 stroke-[2.5]" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // 5. INTERVAL REPEAT SET ROW (Log Distance in meters & Time It Took + Live Split Stopwatch)
                    if (currentExercise.isIntervalRun) {
                      return (
                        <div
                          key={set.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2 sm:p-2.5 rounded-xl border transition-all ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                          }`}
                        >
                          <div className="col-span-1 text-center font-bold font-mono text-sm text-zinc-400 tabular-nums">
                            {set.setNumber}
                          </div>

                          <div className="col-span-2 hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums">
                            {set.prevTimeFormatted || set.prevDistanceMeters ? (
                              <span>
                                {set.prevDistanceMeters || set.distanceMeters || set.reps}m
                                {set.prevTimeFormatted ? ` in ${set.prevTimeFormatted}` : ''}
                              </span>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </div>

                          <div className="col-span-3 sm:col-span-3 flex flex-col items-center justify-center">
                            <input
                              type="number"
                              step="50"
                              placeholder="400"
                              value={set.distanceMeters ?? set.reps ?? ''}
                              onChange={(e) =>
                                handleUpdateSet(
                                  activeExerciseIndex,
                                  setIdx,
                                  'distanceMeters',
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              className="w-full max-w-[4.8rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                          </div>

                          <div className="col-span-4 sm:col-span-3 flex items-center justify-center gap-1.5">
                            <input
                              type="text"
                              placeholder="01:25"
                              value={
                                isStopwatchActive
                                  ? formatElapsed(activeSetStopwatch.seconds)
                                  : set.timeFormatted || ''
                              }
                              onChange={(e) =>
                                handleUpdateSet(activeExerciseIndex, setIdx, 'timeFormatted', e.target.value)
                              }
                              className={`w-full max-w-[4.8rem] text-center font-mono font-bold text-xs sm:text-sm border rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums ${
                                isStopwatchActive
                                  ? 'bg-amber-950/60 border-amber-500 text-amber-300'
                                  : 'bg-[#141a21] border-zinc-700'
                              }`}
                            />

                            <button
                              type="button"
                              onClick={() => handleToggleSetStopwatch(activeExerciseIndex, setIdx)}
                              className={`p-1.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
                                isStopwatchActive
                                  ? 'bg-amber-500 text-black font-black border-amber-400'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-amber-400 border-zinc-700'
                              }`}
                              title={isStopwatchActive ? 'Stop & record interval split time' : 'Start interval repeat stopwatch'}
                            >
                              {isStopwatchActive ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          <div className="col-span-2 sm:col-span-2 flex items-center justify-center">
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max="10"
                              placeholder="8"
                              value={set.rpe !== undefined ? set.rpe : ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', raw === '' ? undefined : parseFloat(raw));
                              }}
                              className="w-full max-w-[3.4rem] text-center font-mono font-bold text-xs bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                          </div>

                          <div className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                              className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                set.completed
                                  ? 'bg-emerald-500 text-black font-black shadow'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                              }`}
                              title={set.completed ? 'Mark incomplete' : 'Log interval & start walk recovery timer'}
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </button>
                            {currentExercise.sets.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                                className="p-1 text-zinc-600 hover:text-red-400 transition-colors hidden sm:block cursor-pointer"
                                title="Delete interval set"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    // 5A-CARRY. LOADED CARRY SET ROW (Log Weight Used in lbs & Distance Gone in meters)
                    if (currentExercise.isCarryDistance) {
                      return (
                        <div
                          key={set.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2 sm:p-2.5 rounded-xl border transition-all ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                          }`}
                        >
                          <div className="col-span-1 text-center font-bold font-mono text-sm text-zinc-400 tabular-nums">
                            {set.setNumber}
                          </div>

                          <div className="col-span-2 hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums">
                            {set.prevWeightLbs ? (
                              <span>
                                {set.prevWeightLbs} <span className="text-[10px] text-zinc-500">lbs</span> × {set.prevDistanceMeters || set.distanceMeters || set.reps}m
                              </span>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </div>

                          <div className="col-span-4 sm:col-span-3 flex flex-col items-center justify-center">
                            <input
                              type="number"
                              step="5"
                              value={set.weightLbs || ''}
                              onChange={(e) =>
                                handleUpdateSet(
                                  activeExerciseIndex,
                                  setIdx,
                                  'weightLbs',
                                  parseFloat(e.target.value) || 0
                                )
                              }
                              placeholder="50"
                              className="w-full max-w-[5.2rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                            {set.prevWeightLbs ? (
                              <span className="text-[9px] font-mono text-zinc-500 sm:hidden truncate mt-0.5 tabular-nums">
                                Prev: {set.prevWeightLbs} lbs × {set.prevDistanceMeters || set.distanceMeters || set.reps}m
                              </span>
                            ) : null}
                          </div>

                          <div className="col-span-2 sm:col-span-2 flex items-center justify-center">
                            <input
                              type="number"
                              step="5"
                              value={set.distanceMeters ?? set.reps ?? ''}
                              onChange={(e) =>
                                handleUpdateSet(
                                  activeExerciseIndex,
                                  setIdx,
                                  'distanceMeters',
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              placeholder="30"
                              className="w-full max-w-[4.2rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                          </div>

                          <div className="col-span-3 sm:col-span-2 flex items-center justify-center">
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max="10"
                              placeholder="8"
                              value={set.rpe !== undefined ? set.rpe : ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const val = raw === '' ? undefined : parseFloat(raw);
                                handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', val);
                              }}
                              className="w-full max-w-[3.6rem] text-center font-mono font-bold text-xs sm:text-sm rounded-lg py-1.5 bg-[#141a21] border border-zinc-700 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                              title="Rate of Perceived Exertion (1 to 10 scale)"
                            />
                          </div>

                          <div className="col-span-2 sm:col-span-2 flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                set.completed
                                  ? 'bg-emerald-500 text-black font-black shadow'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                              }`}
                              title={set.completed ? 'Mark incomplete' : 'Log carry set & start rest timer'}
                            >
                              <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                            </button>

                            {currentExercise.sets.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                                className="p-1 text-zinc-600 hover:text-red-400 transition-colors hidden sm:block cursor-pointer"
                                title="Delete set"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    // 5A. BODYWEIGHT REP SET ROW (No Weight input column!)
                    if (currentExercise.isBodyweight) {
                      return (
                        <div
                          key={set.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2 sm:p-2.5 rounded-xl border transition-all ${
                            set.completed
                              ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                          }`}
                        >
                          <div className="col-span-2 sm:col-span-1 text-center font-bold font-mono text-sm text-zinc-400 tabular-nums">
                            {set.setNumber}
                          </div>

                          <div className="col-span-3 hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums">
                            {set.prevReps ? (
                              <span>{set.prevReps} reps</span>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </div>

                          <div className="col-span-4 sm:col-span-3 flex flex-col items-center justify-center">
                            <input
                              type="number"
                              value={set.reps || ''}
                              onChange={(e) =>
                                handleUpdateSet(
                                  activeExerciseIndex,
                                  setIdx,
                                  'reps',
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              className="w-full max-w-[4.5rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            />
                            {set.prevReps ? (
                              <span className="text-[9px] font-mono text-zinc-500 sm:hidden truncate mt-0.5 tabular-nums">
                                Prev: {set.prevReps} reps
                              </span>
                            ) : null}
                          </div>

                          <div className="col-span-3 sm:col-span-3 flex items-center justify-center">
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max="10"
                              placeholder="8"
                              value={set.rpe !== undefined ? set.rpe : ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const val = raw === '' ? undefined : parseFloat(raw);
                                handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', val);
                              }}
                              className="w-full max-w-[3.8rem] text-center font-mono font-bold text-xs sm:text-sm rounded-lg py-1.5 bg-[#141a21] border border-zinc-700 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                              title="Rate of Perceived Exertion (1 to 10 scale)"
                            />
                          </div>

                          <div className="col-span-3 sm:col-span-2 flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                                set.completed
                                  ? 'bg-emerald-500 text-black font-black shadow'
                                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                              }`}
                              title={set.completed ? 'Mark incomplete' : 'Log set & start rest timer'}
                            >
                              <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                            </button>

                            {currentExercise.sets.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                                className="p-1 text-zinc-600 hover:text-red-400 transition-colors hidden sm:block cursor-pointer"
                                title="Delete set"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    // 5B. STANDARD WEIGHTED STRENGTH EXERCISE SET ROW
                    return (
                      <div
                        key={set.id}
                        className={`grid grid-cols-12 gap-2 items-center p-2 sm:p-2.5 rounded-xl border transition-all ${
                          set.completed
                            ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                            : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-200'
                        }`}
                      >
                        <div className="col-span-1 text-center font-bold font-mono text-sm text-zinc-400 tabular-nums">
                          {set.setNumber}
                        </div>

                        <div className="col-span-2 hidden sm:block text-xs text-zinc-400 truncate font-mono tabular-nums">
                          {set.prevWeightLbs ? (
                            <span>
                              {set.prevWeightLbs} <span className="text-[10px] text-zinc-500">lbs</span> × {set.prevReps}
                            </span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </div>

                        <div className="col-span-4 sm:col-span-3 flex flex-col items-center justify-center">
                          <input
                            type="number"
                            step="5"
                            value={set.weightLbs || ''}
                            onChange={(e) =>
                              handleUpdateSet(
                                activeExerciseIndex,
                                setIdx,
                                'weightLbs',
                                parseFloat(e.target.value) || 0
                              )
                            }
                            className="w-full max-w-[5.2rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                          />
                          {set.prevWeightLbs ? (
                            <span className="text-[9px] font-mono text-zinc-500 sm:hidden truncate mt-0.5 tabular-nums">
                              Prev: {set.prevWeightLbs}×{set.prevReps}
                            </span>
                          ) : null}
                        </div>

                        <div className="col-span-2 sm:col-span-2 flex items-center justify-center">
                          <input
                            type="number"
                            value={set.reps || ''}
                            onChange={(e) =>
                              handleUpdateSet(
                                activeExerciseIndex,
                                setIdx,
                                'reps',
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-full max-w-[3.8rem] text-center font-mono font-bold text-xs sm:text-sm bg-[#141a21] border border-zinc-700 rounded-lg py-1.5 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                          />
                        </div>

                        <div className="col-span-3 sm:col-span-2 flex items-center justify-center">
                          <input
                            type="number"
                            step="0.5"
                            min="1"
                            max="10"
                            placeholder="8"
                            value={set.rpe !== undefined ? set.rpe : ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const val = raw === '' ? undefined : parseFloat(raw);
                              handleUpdateSet(activeExerciseIndex, setIdx, 'rpe', val);
                            }}
                            className="w-full max-w-[3.6rem] text-center font-mono font-bold text-xs sm:text-sm rounded-lg py-1.5 bg-[#141a21] border border-zinc-700 text-white focus:outline-none focus:border-amber-500 tabular-nums"
                            title="Rate of Perceived Exertion (1 to 10 scale)"
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-2 flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleCompleteSet(activeExerciseIndex, setIdx)}
                            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-bold transition-all cursor-pointer ${
                              set.completed
                                ? 'bg-emerald-500 text-black font-black shadow'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white border border-zinc-700'
                            }`}
                            title={set.completed ? 'Mark incomplete' : 'Log set & start rest timer'}
                          >
                            <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                          </button>

                          {currentExercise.sets.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSet(activeExerciseIndex, setIdx)}
                              className="p-1 text-zinc-600 hover:text-red-400 transition-colors hidden sm:block cursor-pointer"
                              title="Delete set"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Set Actions & Peak 1RM Summary */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2.5 border-t border-zinc-800/80">
                  {currentExercise.isTimed && currentExercise.hasDistance ? (
                    <div className="text-[11px] font-mono text-sky-400/90">
                      Distance &amp; Time Log — Record your total distance (mi) and duration above.
                    </div>
                  ) : currentExercise.format !== 'amrap' ? (
                    <button
                      type="button"
                      onClick={() => handleAddSet(activeExerciseIndex)}
                      className="w-full sm:w-auto px-3.5 py-1.5 bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 border border-zinc-700/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-400" />
                      <span>{currentExercise.format === 'superset' || currentExercise.format === 'circuit' ? 'Add Round' : 'Add Set'}</span>
                    </button>
                  ) : (
                    <div className="text-[11px] font-mono text-zinc-400">
                      Log rounds + extra reps at time cap.
                    </div>
                  )}

                  {/* Calculated 1RM / Volume and Avg RPE */}
                  {(() => {
                    const currentExCompletedSets = currentExercise.sets.filter((s) => s.completed);
                    const currentExRpeSets = currentExCompletedSets.filter(
                      (s) => s.rpe !== undefined && s.rpe > 0
                    );
                    const currentExAvgRpe =
                      currentExRpeSets.length > 0
                        ? (
                            currentExRpeSets.reduce((sum, s) => sum + (s.rpe || 0), 0) /
                            currentExRpeSets.length
                          ).toFixed(1)
                        : null;

                    const supersetPeak1RM =
                      currentExercise.format === 'superset' && currentExCompletedSets.length > 0
                        ? Math.max(
                            0,
                            ...currentExCompletedSets.flatMap((s) =>
                              (s.supersetEntries || [])
                                .filter((e) => !e.isBodyweight && e.weightLbs > 0 && e.reps > 0)
                                .map((entry) => calculate1RM(entry.weightLbs, entry.reps))
                            )
                          )
                        : 0;

                    const straightPeak1RM =
                      currentExercise.format !== 'superset' &&
                      !currentExercise.isTimed &&
                      !currentExercise.isBodyweight &&
                      currentExCompletedSets.length > 0
                        ? Math.max(
                            0,
                            ...currentExCompletedSets
                              .filter((s) => s.weightLbs > 0 && s.reps > 0)
                              .map((s) => calculate1RM(s.weightLbs, s.reps))
                          )
                        : 0;

                    const showSuperset1RM = supersetPeak1RM > 0;
                    const showStraight1RM = straightPeak1RM > 0;

                    return (
                      <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2.5 font-mono tabular-nums">
                        {showSuperset1RM && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-500">Peak 1RM (SS):</span>
                            <span className="font-bold text-amber-400">{supersetPeak1RM} lbs</span>
                          </div>
                        )}
                        {showStraight1RM && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-500">Peak 1RM:</span>
                            <span className="font-bold text-amber-400">
                              {straightPeak1RM} lbs
                            </span>
                          </div>
                        )}
                        {currentExAvgRpe && (
                          <div className="flex items-center gap-1.5">
                            {(showSuperset1RM || showStraight1RM) && <span className="text-zinc-700">·</span>}
                            <span className="text-zinc-500">Avg RPE:</span>
                            <span className="font-bold text-amber-400">
                              {currentExAvgRpe}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Per-Exercise Personal Log Notes (Saved to Logbook & Recalled Next Session) */}
                <div className="pt-3 border-t border-zinc-800/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`exercise-note-${currentExercise.exerciseId}`}
                      className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5"
                    >
                      <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                      <span>Exercise Note (Saved to Logs)</span>
                    </label>
                    {currentExercise.userNotes && currentExercise.userNotes.length > 0 && (
                      <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                        {currentExercise.userNotes.length}/500
                      </span>
                    )}
                  </div>

                  {currentExercise.previousUserNote && (
                    <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200/90 flex items-start gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 leading-relaxed">
                        <span className="font-mono text-[10px] uppercase text-amber-400 font-bold mr-1.5">
                          Last Note{currentExercise.previousUserNoteDate ? ` (${currentExercise.previousUserNoteDate})` : ''}:
                        </span>
                        <span>{currentExercise.previousUserNote}</span>
                      </div>
                    </div>
                  )}

                  <textarea
                    id={`exercise-note-${currentExercise.exerciseId}`}
                    rows={2}
                    maxLength={500}
                    value={currentExercise.userNotes || ''}
                    onChange={(e) => handleUpdateExerciseNote(activeExerciseIndex, e.target.value)}
                    placeholder="Add anything to remember for this exercise (seat/pin setting, grip, tempo, cue, or discomfort)..."
                    className="w-full bg-[#090b0d] border border-zinc-800 focus:border-amber-500/70 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none resize-none transition-colors leading-relaxed"
                  />
                </div>
              </div>

              {/* Clean Bottom Navigation Bar between Exercises */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (activeExerciseIndex === 0) {
                      setActiveStage('dime_warmup');
                    } else {
                      setActiveExerciseIndex((prev) => Math.max(0, prev - 1));
                    }
                  }}
                  className="px-3.5 sm:px-4 py-2 bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{activeExerciseIndex === 0 ? 'DIME Warm-Up' : 'Previous'}</span>
                </button>

                <div className="text-xs font-mono text-zinc-400 tabular-nums">
                  Exercise {activeExerciseIndex + 1} of {exercises.length}
                </div>

                {activeExerciseIndex < exercises.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setActiveExerciseIndex((prev) => Math.min(exercises.length - 1, prev + 1))}
                    className="px-4 sm:px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer font-athletic uppercase tracking-wider whitespace-nowrap shrink-0"
                  >
                    <span>Next Exercise</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsFinishing(true)}
                    className="px-4 sm:px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer uppercase tracking-wider font-athletic whitespace-nowrap shrink-0"
                  >
                    <span>Review & Complete</span>
                    <Check className="w-4 h-4 stroke-[3]" />
                  </button>
                )}
              </div>
            </div>
          </div>
          )
        )}
      </div>

      {/* Finishing Workout Confirmation Modal */}
      {isFinishing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-lg bg-[#0e1217] border border-amber-500/40 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={() => setIsFinishing(false)}
              className="absolute top-4 right-4 p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center pb-4 border-b border-zinc-800">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 p-1 mx-auto mb-3 flex items-center justify-center shadow-lg border border-amber-400/40">
                <Award className="w-8 h-8 text-amber-400" />
              </div>
              <h3 className="text-2xl font-black text-white font-athletic uppercase tracking-wider">
                Workout Summary & Log
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                The Tactical Standard • Warfighter Training Record
              </p>
            </div>

            {(() => {
              const completedSetsList = exercises.flatMap((ex) => ex.sets).filter((s) => s.completed);
              const rpeSetsList = completedSetsList.filter((s) => s.rpe !== undefined && s.rpe > 0);
              const avgRpeVal =
                rpeSetsList.length > 0
                  ? (rpeSetsList.reduce((acc, s) => acc + (s.rpe || 0), 0) / rpeSetsList.length).toFixed(1)
                  : null;

              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
                  <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 text-center">
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                      Duration
                    </span>
                    <span className="font-mono text-lg sm:text-xl font-black text-amber-400 tabular-nums">
                      {formatElapsed(elapsedSeconds)}
                    </span>
                  </div>

                  <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 text-center">
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                      Total Volume
                    </span>
                    <span className="font-mono text-lg sm:text-xl font-black text-amber-400 tabular-nums">
                      {totalVolumeLbs.toLocaleString()} <span className="text-[10px] font-normal">lbs</span>
                    </span>
                  </div>

                  <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 text-center">
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                      Sets Logged
                    </span>
                    <span className="font-mono text-lg sm:text-xl font-black text-emerald-400 tabular-nums">
                      {totalSetsCompleted}
                    </span>
                  </div>

                  <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 text-center">
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                      Avg Session RPE
                    </span>
                    <span className="font-mono text-lg sm:text-xl font-black text-amber-400 tabular-nums">
                      {avgRpeVal ? `${avgRpeVal}/10` : '—'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Coach Rating & Notes */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1">
                  Workout Effort / Rating (1-5 Stars):
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setSessionRating(star)}
                      className={`flex-1 py-1.5 rounded-lg font-bold text-xs border transition-colors ${
                        sessionRating >= star
                          ? 'bg-amber-500 text-black border-amber-400'
                          : 'bg-zinc-800 text-zinc-500 border-zinc-700'
                      }`}
                    >
                      ★ {star}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1">
                  Warfighter Session Notes & Cues:
                </label>
                <textarea
                  value={workoutNotes}
                  onChange={(e) => setWorkoutNotes(e.target.value)}
                  placeholder="e.g. Explosive speed on bench press; combat chassis felt stable. Rest timer kept pacing sharp."
                  rows={2}
                  className="w-full bg-[#090b0d] border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-zinc-800 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleFinishWorkout('selfie')}
                  className="min-h-[46px] py-2.5 px-3 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.99]"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>Save &amp; Post-Workout Selfie</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleFinishWorkout(false)}
                  className="min-h-[46px] py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.99]"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Save &amp; Complete</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsFinishing(false)}
                  className="min-h-[42px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  Return
                </button>

                <button
                  type="button"
                  onClick={() => handleFinishWorkout('card')}
                  className="min-h-[42px] py-2 px-3 bg-[#141a21] hover:bg-[#1c2430] border border-zinc-700 text-zinc-100 font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Save &amp; Share Card</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Exit Workout Confirmation Modal */}
      {showExitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-[#0e1217] border-2 border-red-900/80 rounded-2xl p-6 shadow-2xl relative text-center">
            <button
              type="button"
              onClick={() => setShowExitModal(false)}
              className="absolute top-4 right-4 p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-red-950/90 border border-red-700 mx-auto mb-4 flex items-center justify-center shadow-lg shadow-red-950/50">
              <LogOut className="w-7 h-7 text-red-400 stroke-[2.5]" />
            </div>

            <h3 className="text-xl font-black text-white font-athletic uppercase tracking-wider">
              Exit Active Workout?
            </h3>

            <p className="text-xs text-zinc-300 mt-2.5 leading-relaxed">
              You currently have <span className="font-bold text-amber-400 tabular-nums">{totalSetsCompleted}</span> of{' '}
              <span className="font-bold text-white tabular-nums">{totalPlannedSets}</span> sets logged{' '}
              (<span className="font-mono text-zinc-200 tabular-nums">{formatElapsed(elapsedSeconds)}</span> elapsed,{' '}
              <span className="font-bold text-amber-400 tabular-nums">{totalVolumeLbs.toLocaleString()} lbs</span> total volume).
            </p>

            <p className="text-[11px] text-zinc-400 mt-1.5">
              Would you like to save your completed sets to your training record before exiting, discard this session, or keep lifting?
            </p>

            <div className="flex flex-col gap-2.5 mt-6">
              <button
                type="button"
                onClick={handleExitWorkoutWithSave}
                className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-98"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                Save Completed Sets & Exit
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowExitModal(false);
                  onClose();
                }}
                className="w-full py-2.5 px-4 bg-red-950/80 hover:bg-red-900 text-red-200 hover:text-white border border-red-700/80 hover:border-red-500 font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-98"
              >
                <Trash2 className="w-4 h-4 text-red-400" />
                Discard Session & Exit
              </button>

              <button
                type="button"
                onClick={() => setShowExitModal(false)}
                className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer"
              >
                Keep Working Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official AFT & Military PFT Event Standards Slide-Over Drawer */}
      {isStandardsDrawerOpen && (() => {
        const activeStandard =
          MILITARY_EVENT_STANDARDS.find((s) => s.id === selectedStandardId) ||
          MILITARY_EVENT_STANDARDS[0];
        return (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="w-full max-w-lg bg-[#0e1217] border-l border-zinc-800 h-full flex flex-col shadow-2xl overflow-hidden">
              {/* Drawer Header */}
              <div className="px-5 py-4 bg-[#090b0d] border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold block">
                    In-Workout Technical Reference · Timer Keeps Running
                  </span>
                  <h3 className="text-lg font-black uppercase tracking-tight text-white font-athletic flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-400" />
                    <span>Official Event Standards &amp; Cues</span>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsStandardsDrawerOpen(false)}
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Close standards drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Event Selector Tabs */}
              <div className="px-4 py-3 bg-[#090b0d]/60 border-b border-zinc-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                {MILITARY_EVENT_STANDARDS.map((std) => {
                  const isSelected = std.id === activeStandard.id;
                  return (
                    <button
                      key={std.id}
                      type="button"
                      onClick={() => setSelectedStandardId(std.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-black uppercase tracking-wider transition-all cursor-pointer shrink-0 border ${
                        isSelected
                          ? 'bg-amber-500 text-black border-amber-400'
                          : 'bg-[#090b0d] text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                      }`}
                    >
                      {std.shortCode}
                    </button>
                  );
                })}
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                    {activeStandard.category}
                  </span>
                  <h4 className="text-xl font-black text-white font-athletic uppercase tracking-wide mt-0.5">
                    {activeStandard.eventName}
                  </h4>
                </div>

                {/* Passing vs Max Targets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-[#090b0d] border border-zinc-800 rounded-xl p-3">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">
                      Minimum Passing Standard
                    </span>
                    <span className="text-xs font-bold text-white font-mono mt-1 block leading-relaxed">
                      {activeStandard.passingTarget}
                    </span>
                  </div>
                  <div className="bg-[#090b0d] border border-amber-500/35 rounded-xl p-3">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 block">
                      100-Point Max Standard
                    </span>
                    <span className="text-xs font-bold text-amber-300 font-mono mt-1 block leading-relaxed">
                      {activeStandard.maxTarget}
                    </span>
                  </div>
                </div>

                {/* Official Execution Checklist */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-400 font-athletic">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Official Execution Standards</span>
                  </div>
                  <div className="bg-[#090b0d] border border-zinc-800 rounded-xl p-3.5 space-y-2">
                    {activeStandard.executionStandards.map((rule, rIdx) => (
                      <div key={rIdx} className="flex items-start gap-2 text-xs text-zinc-200 leading-relaxed">
                        <span className="text-emerald-400 font-mono font-bold mt-0.5">•</span>
                        <span>{rule}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Common No-Rep Disqualifiers */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-red-400 font-athletic">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Common No-Rep &amp; Termination Traps</span>
                  </div>
                  <div className="bg-red-950/20 border border-red-500/30 rounded-xl p-3.5 space-y-2">
                    {activeStandard.commonNoReps.map((trap, tIdx) => (
                      <div key={tIdx} className="flex items-start gap-2 text-xs text-zinc-200 leading-relaxed">
                        <span className="text-red-400 font-mono font-bold mt-0.5">✕</span>
                        <span>{trap}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Coach Risner's Pacing Cue */}
                <div className="bg-[#090b0d] border border-amber-500/30 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Coach Risner&apos;s Test-Day Pacing Cue</span>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {activeStandard.coachPacingCue}
                  </p>
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="p-4 bg-[#090b0d] border-t border-zinc-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsStandardsDrawerOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider font-athletic transition-colors cursor-pointer"
                >
                  Return to Active Workout
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Opt-In In-Workout Exercise Swap Modal (Session-Only) */}
      <ExerciseSwapModal
        isOpen={swapModalExerciseIndex !== null && Boolean(exercises[swapModalExerciseIndex])}
        originalExercise={
          swapModalExerciseIndex !== null && exercises[swapModalExerciseIndex]
            ? {
                name: exercises[swapModalExerciseIndex].exerciseName,
                movementPattern:
                  exercises[swapModalExerciseIndex].movementPattern ||
                  inferMovementPattern(
                    exercises[swapModalExerciseIndex].exerciseName,
                    exercises[swapModalExerciseIndex].muscleGroup
                  ),
                targetType:
                  exercises[swapModalExerciseIndex].targetType ||
                  (exercises[swapModalExerciseIndex].isTimed ? 'time' : 'reps'),
                targetValue:
                  exercises[swapModalExerciseIndex].targetReps ||
                  (exercises[swapModalExerciseIndex].isTimed ? '45s' : '8-10'),
                restSeconds: exercises[swapModalExerciseIndex].restPeriodSeconds || 60,
              }
            : null
        }
        onClose={() => setSwapModalExerciseIndex(null)}
        onApplySwap={(replacement) => {
          if (swapModalExerciseIndex !== null) {
            handleApplyAiSwap(swapModalExerciseIndex, replacement);
          }
        }}
      />

      {/* Modular Zero-Friction Universal Tactical Warm-Up Modal (Isolated from Workout Tonnage/Logs) */}
      <GuidedWarmupModal
        isOpen={isGuidedWarmupOpen}
        modality={workoutModality}
        onComplete={() => {
          setIsGuidedWarmupOpen(false);
          setGuidedWarmupCompleted(true);
          setActiveStage('exercises');
          setActiveExerciseIndex(0);
          haptics.success();
        }}
        onSkip={() => {
          setIsGuidedWarmupOpen(false);
          setActiveStage('exercises');
          setActiveExerciseIndex(0);
          haptics.tap();
        }}
      />
    </div>
  );
};

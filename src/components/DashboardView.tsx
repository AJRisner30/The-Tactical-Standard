import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Play,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ArrowRightLeft,
  Trophy,
  RotateCcw,
  Check,
  AlertTriangle,
  Loader2,
  Flame,
  Coffee,
  SlidersHorizontal,
  BookOpen,
  TrendingUp,
  Compass,
  Zap,
  MoreHorizontal,
  Pencil,
  X,
  Share2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Activity,
} from 'lucide-react';
import {
  TrackId,
  VolumeTier,
  ConstraintMode,
  UserProgramState,
  GlobalBenchmarkLog,
  FlexBlockAdaptationResult,
  TransformedExercise,
  TransformedWorkoutSession,
} from '../types/trainingTracks';
import { mergeWorkoutLogsIntoBenchmarks } from '../data/trainingTracksData';
import { useMasterProfile } from '../context/MasterProfileContext';
import { sanitizeEffortText } from '../utils/effortScale';
import { EffortBadge, EffortInfoButton, EffortSelectorPill } from './EffortControls';
import {
  buildAllProgramTracks,
  normalizeTrackId,
  transformRealProgramDay,
  transformRealProgramWeek,
  buildWorkoutProgramForLaunch,
} from '../data/programTrackAdapter';
import {
  loadLocalUserProgramState,
  loadLocalGlobalBenchmarks,
  saveLocalGlobalBenchmarks,
  saveUserActiveProgramToFirestore,
  subscribeToUserActiveProgram,
  saveGlobalBenchmarkToFirestore,
  subscribeToUserGlobalBenchmarks,
  PROGRAM_STATE_UPDATED_EVENT,
  makeDayCompletionKey,
  sanitizeCompletedDayKeys,
} from '../utils/trackStatePersistence';
import { TrackSwitcherCarousel } from './TrackSwitcherCarousel';
import { VolumeConstraintToggles } from './VolumeConstraintToggles';
import {
  ProgramKey,
  WorkoutProgram,
  WorkoutSessionLog,
  ExerciseTemplate,
  OperationalCondition,
  parseDefaultDistanceMeters,
} from '../types';
import { COACH_RULES } from '../data/protocolData';
import { auth } from '../firebase';
import { isCompoundMovement } from '../utils/compoundWarmup';
import { CompoundWarmupInlinePanel } from './CompoundWarmupInlinePanel';
import {
  DimeWarmupBlock,
  DIME_WARMUP_ROUTINE,
  DimeWarmupStatus,
} from './DimeWarmupBlock';
import { GuidedWarmupModal } from './GuidedWarmupModal';
import {
  inferWorkoutModality,
  MODALITY_DISPLAY_LABELS,
  getStoredFastTrackPreference,
} from '../utils/warmupModality';
import { WorkoutShareModal } from './WorkoutShareModal';
import { ShareableWorkout, plannedSessionToShareable } from '../utils/workoutSocialShare';
import {
  ExerciseOrderOverride,
  buildProgramDayOverrideId,
  buildExerciseOrderEntries,
  applyExerciseOrderOverride,
  applyOrderKeySequence,
  subscribeToExerciseOrderOverrides,
  saveExerciseOrderOverrides,
  deleteExerciseOrderOverride,
} from '../utils/exerciseOrderOverrides';
import { AthleteProfile } from '../types';
import {
  getAssignedProgramIdSet,
  isTrackVisibleToAthlete,
} from '../utils/programAccess';

export interface DashboardViewProps {
  userId?: string;
  currentAthlete?: AthleteProfile;
  hasOfficerProgram?: boolean;
  workoutLogs?: WorkoutSessionLog[];
  activeProgramKey?: ProgramKey | 'custom_ai';
  activeCustomProgram?: WorkoutProgram | null;
  coachPublishedPrograms?: WorkoutProgram[];
  isMasterExempt?: boolean;
  onStartWorkout?: (program: WorkoutProgram) => void;
  onSelectWarmup?: (warmupId: string) => void;
  onSyncLegacyProgramKey?: (programKey: ProgramKey | 'custom_ai') => void;
  onOpenAIGenerator?: (baseProgramKey?: ProgramKey) => void;
  onAdaptCustomProgram?: (program: WorkoutProgram) => void;
  onOpenSingleDayWorkout?: () => void;
  onOpenQuestionnaire?: () => void;
  onNavigateToFitnessTest?: () => void;
  onNavigateToOfficerPortal?: () => void;
  onOpenCoachBuilder?: (programToEdit?: WorkoutProgram | null) => void;
  onDeleteCoachProgram?: (programId: string) => Promise<void>;
  onClearCustomProgram?: () => void;
  readinessScore?: number;
  readinessTier?: string;
  onOpenDailyReadiness?: () => void;
}

const QUICK_FLEX_PRESETS = [
  'Only 30 minutes before shift starts',
  'Right knee & hip tight from ruck march',
  'Hotel gym: DBs up to 50 lbs only',
  'Post-night shift fatigue — keep CNS fresh',
];

function parseDurationToSeconds(raw: string): number {
  const clean = (raw || '').trim();
  if (!clean) return 0;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => parseFloat(p.trim()));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return Math.max(0, Math.round(parts[0] * 60 + parts[1]));
    }
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return Math.max(0, Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]));
    }
  }
  const num = parseFloat(clean);
  return !isNaN(num) && num > 0 ? Math.round(num) : 0;
}

function formatSecondsToMMSS(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatBenchmarkValue(
  bm?: GlobalBenchmarkLog,
  isBodyweight?: boolean,
  isEasyRun?: boolean,
  isIntervalRun?: boolean
): string {
  if (!bm) {
    if (isEasyRun || isIntervalRun) return 'No time logged';
    return 'No PR yet';
  }
  if (
    (isEasyRun || isIntervalRun || bm.metric_type === 'time_trial' || bm.metric_type === 'erg_split') &&
    (bm.best_time_formatted || (bm.best_time_seconds && bm.best_time_seconds > 0))
  ) {
    const timeStr = bm.best_time_formatted || formatSecondsToMMSS(bm.best_time_seconds || 0);
    if (bm.best_distance_meters && bm.best_distance_meters > 0) {
      const distLabel = isEasyRun
        ? `${parseFloat((bm.best_distance_meters / 1609.34).toFixed(2))} mi`
        : `${Math.round(bm.best_distance_meters)}m`;
      return `Best: ${timeStr} (${distLabel})`;
    }
    return `Best: ${timeStr}`;
  }
  if (bm.metric_type === 'load_pr' && bm.best_weight_lbs && bm.best_weight_lbs > 0) {
    const repPart = bm.best_reps ? ` × ${bm.best_reps}` : '';
    const rmPart = bm.estimated_1rm_lbs ? ` (1RM ${bm.estimated_1rm_lbs})` : '';
    return `PR: ${bm.best_weight_lbs} lb${repPart}${rmPart}`;
  }
  if (bm.metric_type === 'carry_load' && bm.best_weight_lbs && bm.best_weight_lbs > 0) {
    const dist = bm.best_distance_meters ? ` · ${bm.best_distance_meters}m` : '';
    const time = bm.best_time_formatted ? ` (${bm.best_time_formatted})` : '';
    return `PR: ${bm.best_weight_lbs} lb${dist}${time}`;
  }
  if (bm.metric_type === 'bodyweight_reps' && bm.best_reps && bm.best_reps > 0) {
    return `PR: ${bm.best_reps} reps`;
  }
  if (isEasyRun || isIntervalRun) return 'No time logged';
  return 'No PR yet';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userId: propUserId,
  currentAthlete,
  hasOfficerProgram = false,
  workoutLogs = [],
  activeProgramKey,
  activeCustomProgram,
  coachPublishedPrograms = [],
  isMasterExempt = false,
  onStartWorkout,
  onSelectWarmup,
  onSyncLegacyProgramKey,
  onOpenAIGenerator,
  onAdaptCustomProgram,
  onOpenSingleDayWorkout,
  onOpenQuestionnaire,
  onNavigateToFitnessTest,
  onNavigateToOfficerPortal,
  onOpenCoachBuilder,
  onDeleteCoachProgram,
  onClearCustomProgram,
  readinessScore,
  readinessTier,
  onOpenDailyReadiness,
}) => {
  const { profile } = useMasterProfile();
  const effectiveUserId = propUserId || auth.currentUser?.uid || 'local-operator';

  const allTracksRaw = useMemo(
    () =>
      buildAllProgramTracks(
        activeCustomProgram,
        coachPublishedPrograms,
        isMasterExempt,
        profile.track
      ),
    [activeCustomProgram, coachPublishedPrograms, isMasterExempt, profile.track]
  );

  const assignedProgramIds = useMemo(
    () => getAssignedProgramIdSet(currentAthlete),
    [currentAthlete]
  );

  // Strict program visibility:
  // - Admin (isMasterExempt / risneraryan@gmail.com): ALL tracks open.
  // - Non-admin: ONLY assigned programs (including Fitness Test recommended track if activated)
  //   plus always-open Coach single-day workouts and personal adapted custom program.
  const allTracks = useMemo(() => {
    if (isMasterExempt) return allTracksRaw;
    return allTracksRaw.filter((track) =>
      isTrackVisibleToAthlete(track, {
        isAdmin: false,
        assignedIds: assignedProgramIds,
        hasActiveCustomProgram: Boolean(activeCustomProgram),
      })
    );
  }, [allTracksRaw, isMasterExempt, assignedProgramIds, activeCustomProgram]);

  const [programState, setProgramState] = useState<UserProgramState>(() =>
    loadLocalUserProgramState(effectiveUserId, activeProgramKey ? normalizeTrackId(activeProgramKey) : 'hybrid_db')
  );

  const [operationalCondition, setOperationalCondition] = useState<OperationalCondition>('garrison');
  const [previewTrackId, setPreviewTrackId] = useState<TrackId>(programState.active_track_id);
  const [viewMode, setViewMode] = useState<'today' | 'week'>('today');

  // Optional drawers & contextual overflow menu
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [activeInfoDrawer, setActiveInfoDrawer] = useState<'overload' | 'cues' | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [expandedWarmupId, setExpandedWarmupId] = useState<string | null>(null);
  const [dimeStatusBySession, setDimeStatusBySession] = useState<Record<string, DimeWarmupStatus>>({});
  const [dimeStepsBySession, setDimeStepsBySession] = useState<Record<string, string[]>>({});
  const [isGuidedWarmupOpen, setIsGuidedWarmupOpen] = useState<boolean>(false);
  const [sharingPlannedWorkout, setSharingPlannedWorkout] = useState<ShareableWorkout | null>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [rawBenchmarks, setRawBenchmarks] = useState<GlobalBenchmarkLog[]>(() =>
    loadLocalGlobalBenchmarks(effectiveUserId)
  );

  // Inline quick-PR / conditioning logger state
  const [editingBenchmarkMovementId, setEditingBenchmarkMovementId] = useState<string | null>(null);
  const [quickWeightInput, setQuickWeightInput] = useState<string>('');
  const [quickRepsInput, setQuickRepsInput] = useState<string>('5');
  const [quickDistanceInput, setQuickDistanceInput] = useState<string>('');
  const [quickTimeInput, setQuickTimeInput] = useState<string>('');
  const [quickRpeInput, setQuickRpeInput] = useState<string>('8');

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Flex Block live adaptation state
  const [flexNote, setFlexNote] = useState<string>('');
  const [isFlexPanelOpen, setIsFlexPanelOpen] = useState<boolean>(false);
  const [isGeneratingFlex, setIsGeneratingFlex] = useState<boolean>(false);
  const [flexError, setFlexError] = useState<string | null>(null);
  const [activeFlexAdaptation, setActiveFlexAdaptation] = useState<FlexBlockAdaptationResult | null>(null);

  // Coach-only exercise order overrides (synced live from Firestore for all athletes; editable strictly by Coach AJ)
  const [orderOverrides, setOrderOverrides] = useState<Record<string, ExerciseOrderOverride>>({});
  const [isReorderingExercises, setIsReorderingExercises] = useState<boolean>(false);
  const [draftOrderKeys, setDraftOrderKeys] = useState<string[]>([]);
  const [applyToMatchingWeeks, setApplyToMatchingWeeks] = useState<boolean>(true);
  const [draggedOrderKey, setDraggedOrderKey] = useState<string | null>(null);
  const [dragOverOrderKey, setDragOverOrderKey] = useState<string | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState<boolean>(false);

  useEffect(() => {
    const unsub = subscribeToExerciseOrderOverrides((overrides) => {
      setOrderOverrides(overrides);
    });
    return () => unsub();
  }, [effectiveUserId]);

  // Close overflow menu on outside click or Escape
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isMoreMenuOpen]);

  useEffect(() => {
    const localState = loadLocalUserProgramState(
      effectiveUserId,
      activeProgramKey ? normalizeTrackId(activeProgramKey) : 'hybrid_db'
    );
    setProgramState(localState);
    setPreviewTrackId(localState.active_track_id);
    setRawBenchmarks(loadLocalGlobalBenchmarks(effectiveUserId));

    const unsubProgram = subscribeToUserActiveProgram(effectiveUserId, (incoming) => {
      setProgramState((prev) => {
        if (prev.active_track_id !== incoming.active_track_id) {
          setPreviewTrackId(incoming.active_track_id);
        }
        return incoming;
      });
    });

    const unsubBenchmarks = subscribeToUserGlobalBenchmarks(effectiveUserId, (incoming) => {
      setRawBenchmarks((prev) => {
        const merged = new Map<string, GlobalBenchmarkLog>();
        for (const b of prev) merged.set(b.movement_id, b);
        for (const b of incoming) merged.set(b.movement_id, b);
        const list = Array.from(merged.values());
        saveLocalGlobalBenchmarks(effectiveUserId, list);
        return list;
      });
    });

    const handleProgramStateEvent = (evt: Event) => {
      const incoming = (evt as CustomEvent<UserProgramState>).detail;
      if (!incoming || incoming.user_id !== effectiveUserId) return;
      setProgramState((prev) => {
        if (prev.active_track_id !== incoming.active_track_id) {
          setPreviewTrackId(incoming.active_track_id);
        }
        return incoming;
      });
    };
    window.addEventListener(PROGRAM_STATE_UPDATED_EVENT, handleProgramStateEvent);

    return () => {
      window.removeEventListener(PROGRAM_STATE_UPDATED_EVENT, handleProgramStateEvent);
      unsubProgram();
      unsubBenchmarks();
    };
  }, [effectiveUserId, activeProgramKey]);

  useEffect(() => {
    if (activeCustomProgram && activeProgramKey === 'custom_ai') {
      setPreviewTrackId('custom_ai');
    }
  }, [activeCustomProgram, activeProgramKey]);

  const hasVisibleAssignedTracks = allTracks.length > 0;

  const displayedTrack = useMemo(() => {
    return (
      allTracks.find((t) => t.id === previewTrackId) ||
      allTracks.find((t) => t.id === programState.active_track_id) ||
      allTracks[0] ||
      allTracksRaw[0]
    );
  }, [allTracks, allTracksRaw, previewTrackId, programState.active_track_id]);

  useEffect(() => {
    setPreviewTrackId((curr) => {
      if (allTracks.some((t) => t.id === curr)) return curr;
      if (allTracks.some((t) => t.id === programState.active_track_id)) {
        return programState.active_track_id;
      }
      return allTracks[0]?.id || curr;
    });
  }, [programState.active_track_id, allTracks]);

  const globalBenchmarks = useMemo(
    () => mergeWorkoutLogsIntoBenchmarks(rawBenchmarks, workoutLogs, effectiveUserId),
    [rawBenchmarks, workoutLogs, effectiveUserId]
  );

  const totalTrackDays = Math.max(1, displayedTrack.totalWeeks * 7);
  const wrappedSeqDay = ((Math.max(1, programState.sequential_day_index) - 1) % totalTrackDays) + 1;
  const currentWeekNumber = Math.min(displayedTrack.totalWeeks, Math.floor((wrappedSeqDay - 1) / 7) + 1);
  const currentDayInWeek = ((wrappedSeqDay - 1) % 7) + 1;

  useEffect(() => {
    if (
      activeFlexAdaptation &&
      (activeFlexAdaptation.trackId !== displayedTrack.id ||
        activeFlexAdaptation.volumeTier !== programState.volume_tier ||
        activeFlexAdaptation.constraintMode !== programState.constraint_mode ||
        activeFlexAdaptation.sequentialDayIndex !== programState.sequential_day_index)
    ) {
      setActiveFlexAdaptation(null);
    }
  }, [
    activeFlexAdaptation,
    displayedTrack.id,
    programState.volume_tier,
    programState.constraint_mode,
    programState.sequential_day_index,
  ]);

  const rawTransformed = useMemo(
    () =>
      transformRealProgramDay(
        displayedTrack,
        currentWeekNumber,
        currentDayInWeek,
        programState,
        globalBenchmarks,
        operationalCondition
      ),
    [
      displayedTrack,
      currentWeekNumber,
      currentDayInWeek,
      programState,
      globalBenchmarks,
      operationalCondition,
    ]
  );

  const currentDayOverrideId = buildProgramDayOverrideId(
    displayedTrack.id,
    currentWeekNumber,
    currentDayInWeek
  );
  const activeDayOverride = orderOverrides[currentDayOverrideId];

  const transformed = useMemo<TransformedWorkoutSession>(() => {
    const orderedExercises = applyExerciseOrderOverride<TransformedExercise>(
      rawTransformed.exercises,
      activeDayOverride,
      (ex: TransformedExercise) => ex.originalName || ex.name
    );
    return {
      ...rawTransformed,
      exercises: orderedExercises,
    };
  }, [rawTransformed, activeDayOverride]);

  const rawWeekSessions = useMemo(
    () =>
      transformRealProgramWeek(
        displayedTrack,
        currentWeekNumber,
        programState,
        globalBenchmarks,
        operationalCondition
      ),
    [displayedTrack, currentWeekNumber, programState, globalBenchmarks, operationalCondition]
  );

  const weekSessions = useMemo<TransformedWorkoutSession[]>(
    () =>
      rawWeekSessions.map((daySess) => {
        const dayOverride =
          orderOverrides[
            buildProgramDayOverrideId(displayedTrack.id, daySess.weekNumber, daySess.dayInWeek)
          ];
        if (!dayOverride) return daySess;
        return {
          ...daySess,
          exercises: applyExerciseOrderOverride<TransformedExercise>(
            daySess.exercises,
            dayOverride,
            (ex: TransformedExercise) => ex.originalName || ex.name
          ),
        };
      }),
    [rawWeekSessions, orderOverrides, displayedTrack.id]
  );

  // Exit reorder mode cleanly if track, week, day, or view mode changes
  useEffect(() => {
    setIsReorderingExercises(false);
    setDraftOrderKeys([]);
    setDraggedOrderKey(null);
    setDragOverOrderKey(null);
  }, [displayedTrack.id, currentWeekNumber, currentDayInWeek, viewMode]);

  // Identify other weeks in this track whose same day has the exact same set of canonical exercises
  const matchingDayWeeks = useMemo(() => {
    if (!isMasterExempt || !isReorderingExercises || displayedTrack.totalWeeks <= 1) {
      return [currentWeekNumber];
    }
    const baseKeySet = new Set(
      buildExerciseOrderEntries<TransformedExercise>(
        transformed.exercises,
        (ex: TransformedExercise) => ex.originalName || ex.name
      ).map((e) => e.orderKey)
    );
    if (baseKeySet.size <= 1) return [currentWeekNumber];

    const matched: number[] = [];
    for (let wk = 1; wk <= displayedTrack.totalWeeks; wk++) {
      if (wk === currentWeekNumber) {
        matched.push(wk);
        continue;
      }
      const candidate = transformRealProgramDay(
        displayedTrack,
        wk,
        currentDayInWeek,
        programState,
        globalBenchmarks,
        operationalCondition
      );
      if (candidate.isRestDay || candidate.exercises.length !== baseKeySet.size) continue;
      const candKeys = buildExerciseOrderEntries<TransformedExercise>(
        candidate.exercises,
        (ex: TransformedExercise) => ex.originalName || ex.name
      ).map((e) => e.orderKey);
      if (candKeys.every((k) => baseKeySet.has(k))) {
        matched.push(wk);
      }
    }
    return matched;
  }, [
    isMasterExempt,
    isReorderingExercises,
    displayedTrack,
    currentWeekNumber,
    currentDayInWeek,
    transformed.exercises,
    programState,
    globalBenchmarks,
    operationalCondition,
  ]);

  const orderedDisplayEntries = useMemo(() => {
    if (isMasterExempt && isReorderingExercises && draftOrderKeys.length > 0) {
      return applyOrderKeySequence<TransformedExercise>(
        transformed.exercises,
        draftOrderKeys,
        (ex: TransformedExercise) => ex.originalName || ex.name
      );
    }
    return buildExerciseOrderEntries<TransformedExercise>(
      transformed.exercises,
      (ex: TransformedExercise) => ex.originalName || ex.name
    );
  }, [isMasterExempt, isReorderingExercises, draftOrderKeys, transformed.exercises]);

  const handleEnterReorderMode = () => {
    if (!isMasterExempt || transformed.isRestDay || transformed.exercises.length <= 1) return;
    const keys = buildExerciseOrderEntries<TransformedExercise>(
      transformed.exercises,
      (ex: TransformedExercise) => ex.originalName || ex.name
    ).map((e) => e.orderKey);
    setDraftOrderKeys(keys);
    setApplyToMatchingWeeks(true);
    setIsReorderingExercises(true);
    setExpandedWarmupId(null);
    setEditingBenchmarkMovementId(null);
  };

  const handleMoveDraftExercise = (fromIdx: number, toIdx: number) => {
    if (!isMasterExempt) return;
    setDraftOrderKeys((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length || fromIdx === toIdx) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleSaveReorderedExercises = async () => {
    if (!isMasterExempt || draftOrderKeys.length === 0) return;
    setIsSavingOrder(true);
    try {
      const targetWeeks =
        applyToMatchingWeeks && matchingDayWeeks.length > 1
          ? matchingDayWeeks
          : [currentWeekNumber];
      const nowIso = new Date().toISOString();
      const payloads: ExerciseOrderOverride[] = targetWeeks.map((wk) => ({
        id: buildProgramDayOverrideId(displayedTrack.id, wk, currentDayInWeek),
        scope: 'program_day',
        trackId: displayedTrack.id,
        weekNumber: wk,
        dayInWeek: currentDayInWeek,
        exerciseOrder: [...draftOrderKeys],
        isActive: true,
        updatedAt: nowIso,
      }));
      await saveExerciseOrderOverrides(payloads);
      setIsReorderingExercises(false);
      setDraftOrderKeys([]);
      showTransientNotice(
        targetWeeks.length > 1
          ? `Saved exercise order for Day ${currentDayInWeek} across ${targetWeeks.length} matching weeks.`
          : `Saved exercise order for Week ${currentWeekNumber} Day ${currentDayInWeek}.`
      );
    } catch (err) {
      console.warn('[DashboardView] Failed to save exercise order:', err);
      showTransientNotice('Could not save exercise order to cloud. Please verify Coach sign-in.');
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleResetDayExerciseOrder = async () => {
    if (!isMasterExempt) return;
    setIsSavingOrder(true);
    try {
      await deleteExerciseOrderOverride(currentDayOverrideId);
      setIsReorderingExercises(false);
      setDraftOrderKeys([]);
      showTransientNotice(`Restored default exercise order for Week ${currentWeekNumber} Day ${currentDayInWeek}.`);
    } catch (err) {
      console.warn('[DashboardView] Failed to reset exercise order:', err);
    } finally {
      setIsSavingOrder(false);
    }
  };

  const weekOptions = useMemo(() => {
    const items: Array<{ week: number; label: string }> = [];
    for (let wk = 1; wk <= displayedTrack.totalWeeks; wk++) {
      items.push({
        week: wk,
        label: `Week ${wk} of ${displayedTrack.totalWeeks}`,
      });
    }
    return items;
  }, [displayedTrack.totalWeeks]);

  const persistProgramState = (next: UserProgramState) => {
    setProgramState(next);
    saveUserActiveProgramToFirestore(next).catch(() => {});
  };

  const showTransientNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleActivateTrack = (trackId: TrackId) => {
    const track = allTracks.find((t) => t.id === trackId) || allTracks[0];
    const isProgramChanging = track.id !== programState.active_track_id;
    const next: UserProgramState = {
      ...programState,
      active_track_id: track.id,
      sequential_day_index: isProgramChanging ? 1 : programState.sequential_day_index,
      completed_day_keys: isProgramChanging
        ? []
        : sanitizeCompletedDayKeys(programState.completed_day_keys),
      updated_at: new Date().toISOString(),
    };
    persistProgramState(next);
    setPreviewTrackId(track.id);
    setActiveFlexAdaptation(null);
    if (onSyncLegacyProgramKey && track.linkedProgramKey && track.id !== 'law_enforcement_52') {
      onSyncLegacyProgramKey(track.linkedProgramKey);
    }
    showTransientNotice(
      isProgramChanging
        ? `Activated ${track.title}. Completed workout marks reset for your new program (${globalBenchmarks.length} saved PRs preserved).`
        : `${track.title} is already active.`
    );
  };

  const handleVolumeChange = (volume_tier: VolumeTier) => {
    persistProgramState({
      ...programState,
      volume_tier,
      updated_at: new Date().toISOString(),
    });
  };

  const handleConstraintChange = (constraint_mode: ConstraintMode) => {
    persistProgramState({
      ...programState,
      constraint_mode,
      updated_at: new Date().toISOString(),
    });
  };

  const handleJumpToWeekDay = (weekNum: number, dayNum: number) => {
    const clampedWeek = Math.max(1, Math.min(displayedTrack.totalWeeks, weekNum));
    const clampedDay = Math.max(1, Math.min(7, dayNum));
    const nextSeq = (clampedWeek - 1) * 7 + clampedDay;
    persistProgramState({
      ...programState,
      sequential_day_index: nextSeq,
      updated_at: new Date().toISOString(),
    });
  };

  const handleStepSequentialDay = (delta: number) => {
    const nextDay = Math.max(1, programState.sequential_day_index + delta);
    persistProgramState({
      ...programState,
      sequential_day_index: nextDay,
      updated_at: new Date().toISOString(),
    });
  };

  const completedDayKeySet = useMemo(
    () => new Set(sanitizeCompletedDayKeys(programState.completed_day_keys)),
    [programState.completed_day_keys]
  );

  const handleToggleDayCompleted = (
    weekNum: number,
    dayNum: number,
    advanceAfterComplete = false
  ) => {
    const dayKey = makeDayCompletionKey(weekNum, dayNum);
    const existingKeys = sanitizeCompletedDayKeys(programState.completed_day_keys);
    const wasCompleted = existingKeys.includes(dayKey);
    const nextKeys = wasCompleted
      ? existingKeys.filter((k) => k !== dayKey)
      : sanitizeCompletedDayKeys([...existingKeys, dayKey]);

    const todayIso = new Date().toISOString().split('T')[0];
    const nextSeqDay =
      !wasCompleted && advanceAfterComplete
        ? programState.sequential_day_index + 1
        : programState.sequential_day_index;

    persistProgramState({
      ...programState,
      sequential_day_index: nextSeqDay,
      completed_sessions_count: wasCompleted
        ? Math.max(0, (programState.completed_sessions_count || 0) - 1)
        : (programState.completed_sessions_count || 0) + 1,
      completed_day_keys: nextKeys,
      last_completed_date: wasCompleted ? programState.last_completed_date : todayIso,
      updated_at: new Date().toISOString(),
    });

    if (!wasCompleted && advanceAfterComplete) {
      setActiveFlexAdaptation(null);
      showTransientNotice(
        `Week ${weekNum} Day ${dayNum} marked Done. Advanced to Day ${nextSeqDay}.`
      );
    } else if (wasCompleted) {
      showTransientNotice(`Undid completed mark for Week ${weekNum} Day ${dayNum}.`);
    } else {
      showTransientNotice(`Week ${weekNum} Day ${dayNum} marked Done.`);
    }
  };

  const handleCompleteSequentialDay = () => {
    handleToggleDayCompleted(currentWeekNumber, currentDayInWeek, true);
  };

  const handleOpenQuickBenchmark = (ex: TransformedExercise) => {
    setEditingBenchmarkMovementId(ex.movement_id);
    setQuickWeightInput(
      ex.benchmark?.best_weight_lbs && ex.benchmark.best_weight_lbs > 0
        ? String(ex.benchmark.best_weight_lbs)
        : ''
    );
    setQuickRepsInput(String(ex.benchmark?.best_reps || 5));
    if (ex.isEasyRun) {
      const existingMiles =
        ex.benchmark?.best_distance_meters && ex.benchmark.best_distance_meters > 0
          ? parseFloat((ex.benchmark.best_distance_meters / 1609.34).toFixed(2))
          : ex.distanceMiles || 1.5;
      setQuickDistanceInput(String(existingMiles));
      setQuickTimeInput(ex.benchmark?.best_time_formatted || '');
    } else if (ex.isIntervalRun) {
      const existingMeters =
        ex.benchmark?.best_distance_meters && ex.benchmark.best_distance_meters > 0
          ? Math.round(ex.benchmark.best_distance_meters)
          : parseDefaultDistanceMeters(ex.reps, ex.name, 400);
      setQuickDistanceInput(String(existingMeters));
      setQuickTimeInput(ex.benchmark?.best_time_formatted || '');
    } else if (ex.isCarryDistance) {
      const existingMeters =
        ex.benchmark?.best_distance_meters && ex.benchmark.best_distance_meters > 0
          ? Math.round(ex.benchmark.best_distance_meters)
          : parseDefaultDistanceMeters(ex.reps, ex.name, 40);
      setQuickDistanceInput(String(existingMeters));
      setQuickTimeInput('');
    } else {
      setQuickDistanceInput('');
      setQuickTimeInput('');
    }
    setQuickRpeInput(String(ex.benchmark?.last_rpe || ex.targetRpe || 8));
  };

  const handleSaveQuickBenchmark = (ex: TransformedExercise) => {
    const rpeNum = Math.min(10, Math.max(1, parseFloat(quickRpeInput) || 8));
    const today = new Date().toISOString().split('T')[0];
    const existing = globalBenchmarks.find((b) => b.movement_id === ex.movement_id);

    // 1. Running / Conditioning / Interval Logging (Distance + Time)
    if (ex.isEasyRun || ex.isIntervalRun) {
      const parsedDist = parseFloat(quickDistanceInput);
      const distValue = !isNaN(parsedDist) && parsedDist > 0 ? parsedDist : ex.isEasyRun ? ex.distanceMiles || 1.5 : 400;
      const distMeters = ex.isEasyRun ? Math.round(distValue * 1609.34) : Math.round(distValue);
      const timeSec = parseDurationToSeconds(quickTimeInput);
      if (!timeSec || timeSec <= 0) return;

      const formattedTime = formatSecondsToMMSS(timeSec);
      const isFasterOrFirst = !existing?.best_time_seconds || timeSec <= existing.best_time_seconds;

      const updatedRecord: GlobalBenchmarkLog = {
        id: existing?.id || `bm-${effectiveUserId}-${ex.movement_id}`,
        user_id: effectiveUserId,
        movement_id: ex.movement_id,
        movement_name: ex.name,
        metric_type: ex.isIntervalRun ? 'erg_split' : 'time_trial',
        best_time_seconds: isFasterOrFirst ? timeSec : existing?.best_time_seconds,
        best_time_formatted: isFasterOrFirst ? formattedTime : existing?.best_time_formatted,
        best_distance_meters: isFasterOrFirst ? distMeters : existing?.best_distance_meters || distMeters,
        last_rpe: rpeNum,
        last_logged_date: today,
        session_count: (existing?.session_count || 0) + 1,
        history: [
          ...(existing?.history || []).slice(-29),
          {
            date: today,
            time_seconds: timeSec,
            distance_meters: distMeters,
            rpe: rpeNum,
          },
        ],
        updated_at: new Date().toISOString(),
      };

      const nextList = [
        ...rawBenchmarks.filter((b) => b.movement_id !== ex.movement_id),
        updatedRecord,
      ];
      setRawBenchmarks(nextList);
      saveLocalGlobalBenchmarks(effectiveUserId, nextList);
      saveGlobalBenchmarkToFirestore(updatedRecord).catch(() => {});
      setEditingBenchmarkMovementId(null);
      showTransientNotice(
        `Logged ${ex.name} (${ex.isEasyRun ? `${distValue} mi` : `${distMeters}m`} in ${formattedTime}).`
      );
      return;
    }

    // 2. Strength / Carry / Bodyweight Logging
    const parsedWeight = parseFloat(quickWeightInput);
    const weightNum = !isNaN(parsedWeight) && parsedWeight > 0 ? parsedWeight : 0;
    const repsNum = Math.max(0, parseInt(quickRepsInput, 10) || 0);
    const parsedCarryDist = parseFloat(quickDistanceInput);
    const carryMeters =
      ex.isCarryDistance && !isNaN(parsedCarryDist) && parsedCarryDist > 0
        ? Math.round(parsedCarryDist)
        : undefined;

    const isBodyweightOnly = ex.isBodyweight && weightNum === 0;
    if (!isBodyweightOnly && weightNum <= 0) return;
    if (isBodyweightOnly && repsNum <= 0) return;

    const effectiveReps = Math.max(1, repsNum);
    const est1RM =
      !ex.isCarryDistance && weightNum > 0 ? Math.round(weightNum * (1 + effectiveReps / 30)) : undefined;

    const updatedRecord: GlobalBenchmarkLog = {
      id: existing?.id || `bm-${effectiveUserId}-${ex.movement_id}`,
      user_id: effectiveUserId,
      movement_id: ex.movement_id,
      movement_name: existing?.movement_name || ex.name,
      metric_type: isBodyweightOnly
        ? 'bodyweight_reps'
        : ex.isCarryDistance || ex.blockType === 'Carry'
        ? 'carry_load'
        : 'load_pr',
      best_weight_lbs: weightNum > 0 ? Math.max(weightNum, existing?.best_weight_lbs || 0) : existing?.best_weight_lbs,
      best_reps: isBodyweightOnly
        ? Math.max(effectiveReps, existing?.best_reps || 0)
        : weightNum >= (existing?.best_weight_lbs || 0)
        ? effectiveReps
        : existing?.best_reps,
      best_distance_meters: carryMeters || existing?.best_distance_meters,
      estimated_1rm_lbs:
        est1RM && est1RM > 0 ? Math.max(est1RM, existing?.estimated_1rm_lbs || 0) : existing?.estimated_1rm_lbs,
      last_rpe: rpeNum,
      last_logged_date: today,
      session_count: (existing?.session_count || 0) + 1,
      history: [
        ...(existing?.history || []).slice(-29),
        {
          date: today,
          weight_lbs: weightNum > 0 ? weightNum : undefined,
          reps: effectiveReps,
          distance_meters: carryMeters,
          rpe: rpeNum,
        },
      ],
      updated_at: new Date().toISOString(),
    };

    const nextList = [
      ...rawBenchmarks.filter((b) => b.movement_id !== ex.movement_id),
      updatedRecord,
    ];
    setRawBenchmarks(nextList);
    saveLocalGlobalBenchmarks(effectiveUserId, nextList);
    saveGlobalBenchmarkToFirestore(updatedRecord).catch(() => {});
    setEditingBenchmarkMovementId(null);
    showTransientNotice(
      isBodyweightOnly
        ? `Saved ${updatedRecord.movement_name} (${effectiveReps} reps) to your global PRs.`
        : ex.isCarryDistance && carryMeters
        ? `Saved ${updatedRecord.movement_name} (${weightNum} lb · ${carryMeters}m) to your global PRs.`
        : `Saved ${updatedRecord.movement_name} (${weightNum} lb × ${effectiveReps}) to your global PRs.`
    );
  };

  const buildClientFallbackFlexBlock = (customNoteText: string): FlexBlockAdaptationResult => {
    const noteLower = (customNoteText || '').toLowerCase();
    const minMatch = noteLower.match(/\b(\d{2})\s*(?:min|mins|minute|minutes)\b/);
    const requestedMinutes = minMatch ? Math.max(15, Math.min(75, parseInt(minMatch[1], 10))) : undefined;
    const isTimeCapped =
      Boolean(requestedMinutes && requestedMinutes <= 35) ||
      /\b(short|express|quick|before shift|time cap)\b/.test(noteLower);
    const wantsDbOnly =
      /\b(hotel|dumbbell|dumbbells|db only|dbs up to)\b/.test(noteLower) ||
      programState.constraint_mode === 'minimal_gear';
    const wantsBwOnly = /\b(bodyweight only|no gear|no equipment|calisthenics only)\b/.test(noteLower);
    const hasKneeOrHipIssue =
      /\b(knee|hip|ankle|shin|ruck march|joint|low-impact)\b/.test(noteLower) ||
      programState.constraint_mode === 'low_impact_rehab';
    const hasShoulderIssue = /\b(shoulder|rotator|overhead|ac joint)\b/.test(noteLower);
    const hasBackIssue = /\b(back|lumbar|spine|sciatica)\b/.test(noteLower);
    const isFatiguedOrNightShift = /\b(night shift|fatigue|low sleep|cns|sore|exhausted|recovery)\b/.test(
      noteLower
    );

    const adaptedExercises = transformed.exercises.map((ex, idx) => {
      let name = ex.name;
      let movementId = ex.movement_id || `flex-ex-${idx + 1}`;
      let blockType = ex.blockType;
      let sets = ex.sets;
      let reps = ex.reps;
      let targetRpe = ex.targetRpe;
      let restSeconds = ex.restSeconds;
      const reasons: string[] = [];
      const lowerName = name.toLowerCase();
      const isCardioOrRun = Boolean(ex.isEasyRun || ex.isIntervalRun);

      if (hasKneeOrHipIssue) {
        if (isCardioOrRun && !/\b(bike|rowerg|skierg|incline walk|recovery walk|zero-impact)\b/.test(lowerName)) {
          if (ex.isIntervalRun) {
            name = 'Zero-Impact SkiErg / RowErg / Bike Threshold Intervals';
            movementId = 'skierg-1000m';
            blockType = 'Engine';
            if (!/\bm\b/i.test(reps)) reps = '400m';
            reasons.push('Swapped impact running intervals for zero-impact erg repeats');
          } else {
            name = 'Zero-Impact Zone 2 Bike / RowErg / Incline Walk';
            movementId = '2-mile-run';
            blockType = 'Engine';
            sets = 1;
            if (!/\bmile/i.test(reps)) reps = '2.0 miles';
            restSeconds = 0;
            reasons.push('Replaced road-impact running/rucking with joint-safe Zone 2 aerobic work');
          }
        } else if (/\b(box jump|broad jump|jump|burpee|plyo|lunge|split squat)\b/.test(lowerName)) {
          name = 'Low-Box Controlled Step-Ups (90° Knee Cap)';
          movementId = 'controlled-step-up';
          reps = '10 reps/leg';
          reasons.push('Replaced high-impact/deep-flexion unilateral work with joint-safe step-ups');
        } else if (/\b(back squat|front squat|goblet squat)\b/.test(lowerName) && !lowerName.includes('box')) {
          name = wantsDbOnly ? 'Controlled Dumbbell Box Squat to Parallel' : 'Parallel Box Squat (Controlled Pause)';
          movementId = 'back-squat';
          reasons.push('Capped squat depth at parallel to protect knee & hip joints');
        }
      }

      if (hasShoulderIssue && /\b(overhead press|military press|push press|shoulder press|bench press|dip)\b/.test(name.toLowerCase())) {
        name = 'Neutral-Grip Dumbbell Floor Press (Scapular Safe)';
        movementId = 'incline-db-press';
        reasons.push('Swapped to neutral-grip floor press to protect shoulder capsule');
      }

      if (hasBackIssue && /\b(deadlift|rdl|romanian|good morning|back squat)\b/.test(name.toLowerCase())) {
        name = 'Chest-Supported Dumbbell Row & Glute Bridge Pair';
        movementId = 'weighted-pull-up';
        reasons.push('Eliminated axial spinal shear load');
      }

      if (wantsBwOnly) {
        if (/\b(deadlift|rdl|squat|lunge|leg press)\b/.test(name.toLowerCase())) {
          name = 'Tempo Bodyweight Split Squats & Single-Leg Glute Bridges';
          reps = '12-15 reps/side';
          reasons.push('Adapted to bodyweight-only lower-body tempo work');
        } else if (/\b(bench|press|push)\b/.test(name.toLowerCase())) {
          name = 'Deficit Hand-Release Push-Ups (3s Lowering)';
          reps = '15-20 reps';
          reasons.push('Adapted to bodyweight-only pressing');
        } else if (/\b(row|pull-up|pulldown|carry)\b/.test(name.toLowerCase())) {
          name = 'Strict Pull-Ups or Inverted Table/Beam Rows';
          reps = '8-12 reps';
          reasons.push('Adapted to bodyweight-only pulling');
        }
      } else if (wantsDbOnly) {
        if (/\b(barbell|trap bar|hex bar)\b/.test(name.toLowerCase()) && /\b(deadlift|rdl)\b/.test(name.toLowerCase())) {
          name = 'Tempo Dumbbell Romanian Deadlift (3s Eccentric)';
          movementId = 'db-rdl';
          reps = '10-12 reps';
          reasons.push('Swapped barbell pull for dumbbell tempo RDL');
        } else if (/\b(barbell|back squat|front squat|leg press|hack squat)\b/.test(name.toLowerCase()) && !name.toLowerCase().includes('dumbbell')) {
          name = 'Dual-Dumbbell Front / Goblet Squat (3s Lowering)';
          movementId = 'db-goblet-squat';
          reps = '10-12 reps';
          reasons.push('Adapted barbell/machine squat for hotel/DB setup');
        } else if (/\b(barbell bench|barbell incline|cable|machine|lat pulldown)\b/.test(name.toLowerCase())) {
          name = /\b(row|pulldown|lat)\b/.test(name.toLowerCase())
            ? 'Single-Arm Dumbbell Gorilla Row'
            : 'Incline / Floor Dumbbell Press';
          reasons.push('Adapted for dumbbell-only gym setup');
        }
      }

      if (isTimeCapped && sets >= 3 && !ex.isEasyRun) {
        sets = Math.max(2, sets - 1);
        restSeconds = Math.max(30, Math.min(restSeconds, 60));
        reasons.push('Condensed sets & rest to fit time cap');
      }

      if (isFatiguedOrNightShift) {
        targetRpe = Math.max(6, Math.min(targetRpe, 7));
        if (sets >= 4 && !ex.isEasyRun) sets = sets - 1;
        reasons.push('Capped intensity at MOD effort to protect CNS recovery');
      }

      const bm = globalBenchmarks.find((b) => b.movement_id === movementId || b.movement_id === ex.movement_id);
      let prescribedLoadNote: string | undefined;
      if (bm?.best_weight_lbs && bm.best_weight_lbs > 0 && !isCardioOrRun && !wantsBwOnly) {
        const pct = isFatiguedOrNightShift ? 0.75 : 0.82;
        const base1Rm = bm.estimated_1rm_lbs || bm.best_weight_lbs;
        const workingLoad = Math.max(5, Math.round((base1Rm * pct) / 5) * 5);
        prescribedLoadNote = `Target ~${workingLoad} lb`;
      } else if (ex.prescribedWeightLbs && !isCardioOrRun && !wantsBwOnly) {
        prescribedLoadNote = `Target ~${ex.prescribedWeightLbs} lb`;
      }

      const adaptationReason =
        reasons.length > 0 ? reasons.join(' · ') : 'Calibrated to active track & readiness profile';

      return {
        movement_id: movementId,
        name,
        blockType,
        sets,
        reps,
        targetRpe,
        restSeconds,
        prescribedLoadNote,
        notes: `${adaptationReason}${ex.notes ? ` · ${ex.notes}` : ''}`,
        adaptationReason,
      };
    });

    return {
      title: `${transformed.session.title} (Flex Adapted)`,
      rationale: customNoteText
        ? `Adapted for "${customNoteText}" while preserving your active track and logged movement benchmarks.`
        : 'Adapted for your active volume tier, readiness mode, and logged movement benchmarks.',
      estimatedMinutes: requestedMinutes || (isTimeCapped ? 30 : transformed.estimatedMinutes),
      exercises: adaptedExercises,
      volumeTier: programState.volume_tier,
      constraintMode: programState.constraint_mode,
      trackId: displayedTrack.id,
      sequentialDayIndex: programState.sequential_day_index,
      generatedAt: new Date().toISOString(),
    };
  };

  const handleGenerateFlexBlock = async () => {
    setIsGeneratingFlex(true);
    setFlexError(null);
    const combinedNote = [
      operationalCondition !== 'garrison' ? `Operational Condition: ${operationalCondition}` : '',
      flexNote.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    try {
      const response = await fetch('/api/gemini/flex-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: displayedTrack.id,
          trackTitle: displayedTrack.title,
          volumeTier: programState.volume_tier,
          constraintMode: programState.constraint_mode,
          sequentialDayIndex: programState.sequential_day_index,
          sessionTitle: `Week ${currentWeekNumber} Day ${currentDayInWeek}: ${transformed.session.title}`,
          sessionFocus: transformed.session.focus,
          exercises: transformed.exercises,
          benchmarks: globalBenchmarks,
          customNote: combinedNote,
        }),
      });

      const rawText = await response.text();
      let json: any = null;
      if (rawText && rawText.trim().length > 0) {
        const cleaned = rawText
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        json = JSON.parse(cleaned);
      }

      if (!response.ok || !json?.success || !json?.data) {
        throw new Error(json?.error || `Flex Block request failed (${response.status})`);
      }
      setActiveFlexAdaptation(json.data as FlexBlockAdaptationResult);
      showTransientNotice('Flex Block adapted today’s session using your active program, constraints, and PRs.');
    } catch {
      // Seamlessly deliver deterministic Flex Block adaptation if server/model response was interrupted or malformed
      const fallbackResult = buildClientFallbackFlexBlock(combinedNote);
      setActiveFlexAdaptation(fallbackResult);
      showTransientNotice('Flex Block adapted today’s session using your active program, constraints, and PRs.');
    } finally {
      setIsGeneratingFlex(false);
    }
  };

  const handleLaunchSession = (sessionToLaunch: TransformedWorkoutSession, useFlex = false) => {
    if (!onStartWorkout) return;

    if (useFlex && activeFlexAdaptation) {
      const exercisesToRun: ExerciseTemplate[] = activeFlexAdaptation.exercises.map((fx, idx) => ({
        id: `flex-${fx.movement_id}-${idx}`,
        name: fx.name,
        muscleGroup: 'Full Body',
        defaultSets: fx.sets,
        targetReps: fx.reps,
        targetRpe: fx.targetRpe,
        restPeriodSeconds: fx.restSeconds,
        notes: [fx.prescribedLoadNote, fx.notes, fx.adaptationReason].filter(Boolean).join(' · '),
      }));

      onStartWorkout({
        id: `flex-${displayedTrack.id}-w${sessionToLaunch.weekNumber}-d${sessionToLaunch.dayInWeek}-${Date.now()}`,
        title: `Flex Block · Wk ${sessionToLaunch.weekNumber} Day ${sessionToLaunch.dayInWeek}: ${activeFlexAdaptation.title}`,
        subtitle: `${displayedTrack.title} · ${
          programState.volume_tier === 'standard' ? 'Standard' : 'High Volume'
        }`,
        category: 'Hybrid',
        frequency: displayedTrack.frequencyLabel,
        estimatedDurationMinutes: activeFlexAdaptation.estimatedMinutes,
        recommendedWarmupId: displayedTrack.recommendedWarmupId,
        description: activeFlexAdaptation.rationale,
        exercises: exercisesToRun,
      });
      return;
    }

    const launchProgram = buildWorkoutProgramForLaunch(
      sessionToLaunch,
      displayedTrack,
      programState,
      operationalCondition
    );
    onStartWorkout(launchProgram);
  };

  const effectiveActiveTrackId = useMemo(() => {
    if (allTracks.some((t) => t.id === programState.active_track_id)) {
      return programState.active_track_id;
    }
    return allTracks[0]?.id || programState.active_track_id;
  }, [allTracks, programState.active_track_id]);

  // If non-admin user has no assigned multi-week program yet, keep all unassigned programs hidden
  // while keeping Single-Day Workouts always open and offering a direct path to their Fitness Test.
  if (!hasVisibleAssignedTracks && !isMasterExempt) {
    return (
      <div className="space-y-4">
        {/* Always-Open Single-Day Workouts Card */}
        <section
          aria-label="Single-Day Workouts"
          className="rounded-2xl bg-[#11161F] border border-amber-500/40 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400">
              <Zap className="w-3.5 h-3.5" />
              <span>Always Open · Single-Day Workouts</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase font-athletic tracking-wide">
              18-Workout Master Split Library &amp; Single-Day Builder
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Launch any standalone single-day bodypart split workout or build an on-demand session tailored to your time, gear, and recovery status.
            </p>
          </div>
          {onOpenSingleDayWorkout && (
            <button
              type="button"
              onClick={onOpenSingleDayWorkout}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B0E14] text-xs font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Zap className="w-4 h-4 fill-current shrink-0" />
              <span>Open Single-Day Workouts</span>
            </button>
          )}
        </section>

        {/* Assigned Program Status Card */}
        <section
          aria-label="Assigned Multi-Week Program Status"
          className="rounded-2xl bg-[#11161F] border border-[#222B3B] p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1.5">
            <h3 className="text-sm sm:text-base font-bold text-white">
              No Multi-Week Program Assigned Yet
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
              Full multi-week training programs remain hidden until assigned by your coach, or until you complete your Fitness Test to unlock your recommended track.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onNavigateToFitnessTest && (
              <button
                type="button"
                onClick={onNavigateToFitnessTest}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <Activity className="w-4 h-4" />
                <span>Take Fitness Test (Get Recommended Track)</span>
              </button>
            )}

            {onOpenQuestionnaire && (
              <button
                type="button"
                onClick={onOpenQuestionnaire}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#262F40] bg-[#0B0E14] hover:border-slate-500 text-slate-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                <span>Fitness Assessment</span>
              </button>
            )}

            {hasOfficerProgram && onNavigateToOfficerPortal && (
              <button
                type="button"
                onClick={onNavigateToOfficerPortal}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14] text-xs font-black uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Open Assigned Coach Protocol</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  const isPreviewMode = displayedTrack.id !== effectiveActiveTrackId;
  const currentDayKey = makeDayCompletionKey(currentWeekNumber, currentDayInWeek);
  const isCurrentDayCompleted = !isPreviewMode && completedDayKeySet.has(currentDayKey);
  const weekTrainableSessions = weekSessions.filter((s) => !s.isRestDay);
  const weekCompletedCount = isPreviewMode
    ? 0
    : weekTrainableSessions.filter((s) =>
        completedDayKeySet.has(makeDayCompletionKey(s.weekNumber, s.dayInWeek))
      ).length;

  return (
    <div className="space-y-4">
      {/* 1. Compact, Collapsible Horizontal Program Switcher */}
      <TrackSwitcherCarousel
        tracks={allTracks}
        activeTrackId={effectiveActiveTrackId}
        previewTrackId={displayedTrack.id}
        volumeTier={programState.volume_tier}
        onSelectPreview={setPreviewTrackId}
        onActivateTrack={handleActivateTrack}
        preservedBenchmarkCount={globalBenchmarks.length}
        isMasterExempt={isMasterExempt}
        onOpenCoachBuilder={onOpenCoachBuilder}
        onDeleteCoachProgram={onDeleteCoachProgram}
        onClearCustomProgram={onClearCustomProgram}
      />

      {/* 2. Single-Line Expandable Session Modifiers (Volume / Readiness / Duty Condition) */}
      <VolumeConstraintToggles
        volumeTier={programState.volume_tier}
        constraintMode={programState.constraint_mode}
        operationalCondition={operationalCondition}
        onChangeVolumeTier={handleVolumeChange}
        onChangeConstraintMode={handleConstraintChange}
        onChangeOperationalCondition={setOperationalCondition}
        volumeReductionPct={transformed.volumeReductionPct}
        swappedCount={transformed.swappedCount}
        readinessScore={readinessScore}
        readinessTier={readinessTier}
        onOpenDailyReadiness={onOpenDailyReadiness}
      />

      {/* Transient Confirmation Toast */}
      {statusNotice && (
        <div
          role="status"
          className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3. Unified Workout Workspace (Navigation + Active Day / Full Week) */}
      <section
        aria-label="Training Workspace"
        className="rounded-2xl bg-[#11161F] border border-[#222B3B] overflow-hidden"
      >
        {/* Top Workspace Control Bar: Week Selector + Day Steppers + Day/Week View Switch */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#1E2635] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {displayedTrack.totalWeeks > 1 ? (
              <select
                aria-label="Select training week"
                value={currentWeekNumber}
                onChange={(e) => handleJumpToWeekDay(Number(e.target.value), currentDayInWeek)}
                className="min-h-[38px] pl-3 pr-8 py-1.5 rounded-lg bg-[#0B0E14] border border-[#262F40] text-xs font-medium text-white focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                {weekOptions.map((opt) => (
                  <option key={opt.week} value={opt.week} className="bg-[#11161F] text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-semibold text-amber-400">{displayedTrack.title}</span>
            )}

            <div className="inline-flex items-center rounded-lg border border-[#262F40] bg-[#0B0E14]">
              <button
                type="button"
                onClick={() => handleStepSequentialDay(-1)}
                disabled={programState.sequential_day_index <= 1}
                aria-label="Previous day"
                className="w-9 h-9 flex items-center justify-center text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-mono text-slate-200 tabular-nums whitespace-nowrap">
                Day {currentDayInWeek}
              </span>
              <button
                type="button"
                onClick={() => handleStepSequentialDay(1)}
                aria-label="Next day"
                className="w-9 h-9 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {isPreviewMode && (
              <span className="text-xs font-medium text-emerald-400">Previewing</span>
            )}
          </div>

          {/* Day Focus vs Full Week Segmented Switch */}
          <div
            role="group"
            aria-label="Schedule View"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0E14] border border-[#262F40] gap-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setViewMode('today')}
              aria-pressed={viewMode === 'today'}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'today'
                  ? 'bg-amber-400 text-[#0B0E14]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Day Focus
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              aria-pressed={viewMode === 'week'}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'week'
                  ? 'bg-amber-400 text-[#0B0E14]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Week ({weekSessions.length}d)
            </button>
          </div>
        </div>

        {/* Clean Single-Line Day 1..N Tabs (Day Focus mode) */}
        {viewMode === 'today' && weekSessions.length > 1 && (
          <div className="px-4 sm:px-5 border-b border-[#1E2635] flex items-center gap-1 overflow-x-auto no-scrollbar">
            {weekSessions.map((daySess) => {
              const isSelected = daySess.dayInWeek === currentDayInWeek;
              const isDayDone =
                !isPreviewMode &&
                completedDayKeySet.has(makeDayCompletionKey(daySess.weekNumber, daySess.dayInWeek));
              return (
                <button
                  key={daySess.session.id}
                  type="button"
                  onClick={() => handleJumpToWeekDay(currentWeekNumber, daySess.dayInWeek)}
                  className={`relative py-2.5 px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'text-white font-semibold'
                      : isDayDone
                      ? 'text-emerald-300 hover:text-emerald-200'
                      : daySess.isRestDay
                      ? 'text-slate-500 hover:text-slate-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {isDayDone && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-label="Done" />
                  )}
                  <span className="font-mono tabular-nums">Day {daySess.dayInWeek}</span>
                  {daySess.isRestDay && (
                    <span className="text-[10px] text-slate-500">· Rest</span>
                  )}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-0 left-2 right-2 h-0.5 rounded-full ${
                        isDayDone ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* VIEW A: TODAY'S FOCUS */}
        {viewMode === 'today' && (
          <>
            {/* Dominant Session Header */}
            <div className="px-4 sm:px-6 py-5 border-b border-[#1E2635] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono tabular-nums">
                  <span className="text-amber-400 font-semibold">{displayedTrack.title}</span>
                  {isCurrentDayCompleted && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Done</span>
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>~{activeFlexAdaptation ? activeFlexAdaptation.estimatedMinutes : transformed.estimatedMinutes} min</span>
                  {!transformed.isRestDay && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeFlexAdaptation
                          ? `${activeFlexAdaptation.exercises.reduce((sum, e) => sum + e.sets, 0)} sets`
                          : transformed.totalSetsAdjusted > 0
                          ? `${transformed.totalSetsAdjusted} sets`
                          : 'Conditioning'}
                      </span>
                    </>
                  )}
                  {!transformed.isRestDay && onSelectWarmup && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onSelectWarmup(displayedTrack.recommendedWarmupId)}
                        className="text-amber-400 hover:text-amber-300 font-sans font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Flame className="w-3 h-3" />
                        <span>Warm-Up</span>
                      </button>
                    </>
                  )}
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  {activeFlexAdaptation
                    ? `Flex Block: ${activeFlexAdaptation.title}`
                    : transformed.session.title}
                </h3>

                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
                  {activeFlexAdaptation ? activeFlexAdaptation.rationale : transformed.session.focus}
                </p>
              </div>

              {/* Action Cluster: 1 Dominant CTA + Subtle Flex Block + Overflow Menu */}
              <div className="flex items-center gap-2 shrink-0">
                {onStartWorkout && !transformed.isRestDay && (
                  <button
                    type="button"
                    onClick={() => handleLaunchSession(transformed, Boolean(activeFlexAdaptation))}
                    className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap active:scale-[0.98] ${
                      isCurrentDayCompleted
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14]'
                        : 'bg-amber-400 hover:bg-amber-300 text-[#0B0E14]'
                    }`}
                  >
                    {isCurrentDayCompleted ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    )}
                    <span>{isCurrentDayCompleted ? 'Redo Session' : 'Start Session'}</span>
                  </button>
                )}

                {!transformed.isRestDay && (
                  <button
                    type="button"
                    onClick={() => setIsFlexPanelOpen((prev) => !prev)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      isFlexPanelOpen || activeFlexAdaptation
                        ? 'border-amber-400/70 bg-amber-400/12 text-amber-300'
                        : 'border-[#262F40] bg-[#0B0E14] hover:border-slate-500 text-slate-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Flex Block</span>
                  </button>
                )}

                {onOpenSingleDayWorkout && (
                  <button
                    type="button"
                    onClick={onOpenSingleDayWorkout}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#262F40] bg-[#0B0E14] hover:border-amber-400/60 text-slate-200 hover:text-amber-300 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    title="Browse the 18-Workout Master Bodypart Split Library or build an off-program session"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Off-Program</span>
                  </button>
                )}

                {isMasterExempt &&
                  !transformed.isRestDay &&
                  !activeFlexAdaptation &&
                  transformed.exercises.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        isReorderingExercises
                          ? setIsReorderingExercises(false)
                          : handleEnterReorderMode()
                      }
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        isReorderingExercises
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-amber-500/40 bg-[#0B0E14] hover:border-amber-400 text-amber-300'
                      }`}
                      title="Coach-only: Reorder exercises to match the PDF"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                      <span>{isReorderingExercises ? 'Done Reordering' : 'Reorder'}</span>
                    </button>
                  )}

                {/* Contextual More Menu (Adapt Program, Single-Day, Matcher, Rules, Cues) */}
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                    aria-label="More workout options"
                    aria-expanded={isMoreMenuOpen}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-[#262F40] bg-[#0B0E14] hover:border-slate-500 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {isMoreMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-60 rounded-xl bg-[#141923] border border-[#262F40] shadow-2xl py-1.5 z-40"
                    >
                      {(onOpenAIGenerator || onAdaptCustomProgram) && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            if (
                              (displayedTrack.id === 'law_enforcement_52' || displayedTrack.isCoachPublished) &&
                              displayedTrack.sourceProgram &&
                              onAdaptCustomProgram
                            ) {
                              onAdaptCustomProgram(displayedTrack.sourceProgram);
                            } else if (onOpenAIGenerator) {
                              onOpenAIGenerator(
                                displayedTrack.linkedProgramKey === 'custom_ai'
                                  ? 'hybrid_db'
                                  : displayedTrack.linkedProgramKey
                              );
                            }
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-white flex items-center gap-2.5 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Adapt Program (Injuries / Gear)</span>
                        </button>
                      )}
                      {onOpenSingleDayWorkout && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onOpenSingleDayWorkout();
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-white flex items-center gap-2.5 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Off-Program Split Library (18)</span>
                        </button>
                      )}
                      {onOpenQuestionnaire && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            onOpenQuestionnaire();
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-white flex items-center gap-2.5 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>Program Matcher</span>
                        </button>
                      )}

                      {!transformed.isRestDay && (
                        <>
                          <div className="my-1 border-t border-[#262F40]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              const sourceExercises = activeFlexAdaptation
                                ? activeFlexAdaptation.exercises.map((ex) => ({
                                    name: ex.name,
                                    muscleGroup: ex.muscleGroup,
                                    sets: ex.sets,
                                    reps: ex.reps,
                                    restSeconds: ex.restSeconds,
                                  }))
                                : transformed.exercises.map((ex) => ({
                                    name:
                                      ex.format === 'superset' && ex.supersetExercises?.length
                                        ? ex.supersetExercises.map((s) => `${s.name} (${s.targetReps})`).join(' + ')
                                        : ex.name,
                                    muscleGroup: ex.muscleGroup,
                                    sets: ex.sets,
                                    reps: ex.reps,
                                    restSeconds: ex.restSeconds,
                                  }));

                              setSharingPlannedWorkout(
                                plannedSessionToShareable({
                                  id: `${displayedTrack.id}-day-${programState.sequential_day_index}`,
                                  title: activeFlexAdaptation
                                    ? activeFlexAdaptation.title
                                    : transformed.session.title,
                                  subtitle: `${displayedTrack.title} · Week ${currentWeekNumber} Day ${currentDayInWeek}`,
                                  exercises: sourceExercises,
                                })
                              );
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-amber-300 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Share Today&apos;s Workout</span>
                          </button>
                        </>
                      )}

                      <div className="my-1 border-t border-[#262F40]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          setActiveInfoDrawer((prev) => (prev === 'overload' ? null : 'overload'));
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-white flex items-center gap-2.5 cursor-pointer"
                      >
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Auto-Overload Rules</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          setActiveInfoDrawer((prev) => (prev === 'cues' ? null : 'cues'));
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-[#1C2333] hover:text-white flex items-center gap-2.5 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Coach Execution Cues</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Operational Condition Notice (Only when non-Garrison) */}
            {transformed.session.operationalNote && !transformed.isRestDay && (
              <div className="px-4 sm:px-6 py-2.5 border-b border-[#1E2635] bg-sky-500/8 text-xs text-sky-200 flex items-center gap-2">
                <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{transformed.session.operationalNote}</span>
              </div>
            )}

            {/* Collapsible Flex Block Adaptation Drawer */}
            {isFlexPanelOpen && !transformed.isRestDay && (
              <div className="px-4 sm:px-6 py-4 border-b border-[#1E2635] bg-[#0B0E14]/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Flex Block Adaptation</h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Customize today&apos;s session for time, soreness, or available gear.
                    </p>
                  </div>
                  {activeFlexAdaptation && (
                    <button
                      type="button"
                      onClick={() => setActiveFlexAdaptation(null)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#262F40] text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Revert</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_FLEX_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFlexNote(preset)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#262F40] bg-[#11161F] hover:border-amber-400/50 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={flexNote}
                    onChange={(e) => setFlexNote(e.target.value)}
                    placeholder="e.g., 25 min cap, sore shoulder, dumbbells only..."
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#11161F] border border-[#262F40] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateFlexBlock}
                    disabled={isGeneratingFlex}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#0B0E14] text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {isGeneratingFlex ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Adapting...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5" />
                        <span>Adapt Session</span>
                      </>
                    )}
                  </button>
                </div>

                {flexError && (
                  <div className="rounded-lg bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{flexError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Rest Day vs Clean Exercise Table */}
            {transformed.isRestDay ? (
              <div className="px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <Coffee className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h4 className="text-base font-semibold text-white">
                      Rest &amp; Recovery Day
                    </h4>
                    <p className="text-xs text-slate-400 max-w-lg leading-relaxed">
                      Zero mandatory lifting today. Focus on sleep, hydration, and 10–15 minutes of light mobility work.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenSingleDayWorkout && (
                    <button
                      type="button"
                      onClick={onOpenSingleDayWorkout}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg border border-amber-400/50 bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span>Off-Program Split Library (18)</span>
                    </button>
                  )}
                  {onSelectWarmup && (
                    <button
                      type="button"
                      onClick={() => onSelectWarmup(displayedTrack.recommendedWarmupId)}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#262F40] hover:border-emerald-400/60 text-slate-200 hover:text-emerald-300 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Optional Mobility Flow
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {(() => {
                  const dayModality = inferWorkoutModality({
                    title: displayedTrack.title,
                    focus: transformed.focus,
                    category: displayedTrack.category,
                    exercises: transformed.exercises,
                  });
                  return (
                    <div className="px-4 sm:px-6 py-3 bg-[#0e1217] border-b border-[#222B3B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                          <span className="text-amber-400 font-semibold">Universal Tactical Warm-Up</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span>
                            {dayModality === 'STRENGTH' || dayModality === 'HYPERTROPHY'
                              ? 'General Prep'
                              : `${MODALITY_DISPLAY_LABELS[dayModality]} Primer`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          Guided 1-card mobility &amp; primer flow before Exercise 1.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsGuidedWarmupOpen(true)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B0E14] text-xs font-black uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Flame className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Start Guided Warm-Up ({getStoredFastTrackPreference() ? '5' : '10'} min)
                        </span>
                      </button>
                    </div>
                  );
                })()}
                {(() => {
                  const sessionKey = `${displayedTrack.id}-w${currentWeekNumber}-d${currentDayInWeek}`;
                  const sessionDimeStatus: DimeWarmupStatus = dimeStatusBySession[sessionKey] || 'pending';
                  const sessionDimeSteps: string[] = dimeStepsBySession[sessionKey] || [];

                  return (
                    <DimeWarmupBlock
                      mode="inline_row"
                      status={sessionDimeStatus}
                      completedStepIds={sessionDimeSteps}
                      onToggleStep={(stepId) => {
                        setDimeStepsBySession((prev) => {
                          const current = prev[sessionKey] || [];
                          const next = current.includes(stepId)
                            ? current.filter((id) => id !== stepId)
                            : [...current, stepId];
                          if (next.length === DIME_WARMUP_ROUTINE.steps.length) {
                            setDimeStatusBySession((sPrev) => ({ ...sPrev, [sessionKey]: 'completed' }));
                          } else if (sessionDimeStatus === 'completed') {
                            setDimeStatusBySession((sPrev) => ({ ...sPrev, [sessionKey]: 'pending' }));
                          }
                          return { ...prev, [sessionKey]: next };
                        });
                      }}
                      onCompleteAll={() => {
                        setDimeStepsBySession((prev) => ({
                          ...prev,
                          [sessionKey]: DIME_WARMUP_ROUTINE.steps.map((s) => s.id),
                        }));
                        setDimeStatusBySession((prev) => ({ ...prev, [sessionKey]: 'completed' }));
                      }}
                      onSkip={() => {
                        setDimeStatusBySession((prev) => ({ ...prev, [sessionKey]: 'skipped' }));
                      }}
                      onRestore={() => {
                        setDimeStepsBySession((prev) => ({ ...prev, [sessionKey]: [] }));
                        setDimeStatusBySession((prev) => ({ ...prev, [sessionKey]: 'pending' }));
                      }}
                    />
                  );
                })()}
                {isMasterExempt && isReorderingExercises && !activeFlexAdaptation && (
                  <div className="px-4 sm:px-6 py-3 bg-amber-500/10 border-b border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                        <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                        <span>Coach Exercise Order Editor · Drag rows or tap ↑ / ↓</span>
                      </div>
                      {matchingDayWeeks.length > 1 && (
                        <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={applyToMatchingWeeks}
                            onChange={(e) => setApplyToMatchingWeeks(e.target.checked)}
                            className="rounded border-amber-400/60 bg-[#0B0E14] text-amber-400 focus:ring-amber-400"
                          />
                          <span>
                            Apply this order to all {matchingDayWeeks.length} matching Day {currentDayInWeek} weeks (Wks {matchingDayWeeks[0]}–{matchingDayWeeks[matchingDayWeeks.length - 1]})
                          </span>
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {activeDayOverride && (
                        <button
                          type="button"
                          onClick={handleResetDayExerciseOrder}
                          disabled={isSavingOrder}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-600 hover:border-slate-400 text-slate-300 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Default</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsReorderingExercises(false);
                          setDraftOrderKeys([]);
                        }}
                        disabled={isSavingOrder}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#262F40] bg-[#0B0E14] hover:border-slate-500 text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveReorderedExercises}
                        disabled={isSavingOrder}
                        className="min-h-[36px] px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0B0E14] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isSavingOrder ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Save Order</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="divide-y divide-[#1E2635]">
                  {activeFlexAdaptation
                    ? activeFlexAdaptation.exercises.map((fx, idx) => {
                        const matchedBm = globalBenchmarks.find((b) => b.movement_id === fx.movement_id);
                        const flexRowKey = `flex-${fx.movement_id}-${idx}`;
                        const isCompound = isCompoundMovement(fx.name, { blockType: fx.blockType });
                        const isWarmupOpen = expandedWarmupId === flexRowKey;
                        const parsedLoadMatch = (fx.prescribedLoadNote || '').match(/(\d+(?:\.\d+)?)\s*lb/i);
                        const parsedGoalLbs = parsedLoadMatch ? parseFloat(parsedLoadMatch[1]) : undefined;

                        return (
                          <div
                            key={flexRowKey}
                            className="px-4 sm:px-6 py-4 flex flex-col gap-3 hover:bg-[#151B26]/60 transition-colors"
                          >
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-baseline gap-2.5">
                                  <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                                    {String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <h4 className="text-sm sm:text-base font-semibold text-white">
                                    {fx.name}
                                  </h4>
                                </div>
                                <div className="pl-6 text-xs text-slate-400 flex flex-wrap items-center gap-x-2">
                                  <span>{fx.blockType}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-400">Flex Adapted</span>
                                  {fx.notes && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-slate-400">{sanitizeEffortText(fx.notes)}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="pl-6 md:pl-0 flex flex-wrap md:flex-col md:items-end gap-1 shrink-0 font-mono tabular-nums">
                                <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                                  <span>{fx.sets} × {fx.reps}</span>
                                  <EffortBadge rpe={fx.targetRpe} />
                                </div>
                                {fx.prescribedLoadNote && (
                                  <div className="text-xs text-amber-300">{fx.prescribedLoadNote}</div>
                                )}
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span
                                    className={`inline-flex items-center gap-1 ${
                                      matchedBm ? 'text-emerald-400' : 'text-slate-500'
                                    }`}
                                  >
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>{formatBenchmarkValue(matchedBm)}</span>
                                  </span>
                                  {isCompound && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedWarmupId((prev) =>
                                          prev === flexRowKey ? null : flexRowKey
                                        )
                                      }
                                      className={`inline-flex items-center gap-0.5 font-sans transition-colors cursor-pointer ${
                                        isWarmupOpen
                                          ? 'text-amber-300 font-semibold'
                                          : 'text-slate-400 hover:text-amber-300'
                                      }`}
                                    >
                                      <Flame className="w-3 h-3 text-amber-400" />
                                      <span>{isWarmupOpen ? 'Hide Warm-Up' : 'Warm-Up'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {isCompound && isWarmupOpen && (
                              <div className="ml-0 sm:ml-6">
                                <CompoundWarmupInlinePanel
                                  exerciseName={fx.name}
                                  prescribedWeightLbs={parsedGoalLbs}
                                  benchmarkWeightLbs={matchedBm?.best_weight_lbs}
                                  onClose={() => setExpandedWarmupId(null)}
                                  compact
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    : orderedDisplayEntries.map(({ item: ex, orderKey }, idx) => {
                        const isEditing = editingBenchmarkMovementId === ex.movement_id;
                        const isSuperset =
                          ex.format === 'superset' &&
                          ex.supersetExercises &&
                          ex.supersetExercises.length > 0;
                        const supersetLetter = String.fromCharCode(65 + idx);
                        const isNoteExpanded = Boolean(expandedNotes[ex.id]);
                        const canReorderRow = isMasterExempt && isReorderingExercises;
                        const isDraggingRow = draggedOrderKey === orderKey;
                        const isDragTargetRow =
                          dragOverOrderKey === orderKey && draggedOrderKey !== orderKey;

                        const metaParts = [
                          ex.muscleGroup,
                          ex.isCarryDistance ? 'Weight + Distance' : '',
                          ex.isIntervalRun ? 'Intervals' : '',
                          ex.isEasyRun ? 'Distance & Time' : '',
                          ex.wasVolumeTrimmed ? `Trimmed ${ex.originalSets}→${ex.sets}` : '',
                        ].filter(Boolean);

                        return (
                          <div
                            key={`${ex.id}-${orderKey}`}
                            draggable={canReorderRow}
                            onDragStart={(e) => {
                              if (!canReorderRow) return;
                              setDraggedOrderKey(orderKey);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', orderKey);
                            }}
                            onDragOver={(e) => {
                              if (!canReorderRow) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverOrderKey !== orderKey) {
                                setDragOverOrderKey(orderKey);
                              }
                            }}
                            onDragLeave={() => {
                              if (dragOverOrderKey === orderKey) {
                                setDragOverOrderKey(null);
                              }
                            }}
                            onDrop={(e) => {
                              if (!canReorderRow) return;
                              e.preventDefault();
                              const sourceKey = draggedOrderKey || e.dataTransfer.getData('text/plain');
                              const fromIdx = draftOrderKeys.indexOf(sourceKey);
                              const toIdx = draftOrderKeys.indexOf(orderKey);
                              if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
                                handleMoveDraftExercise(fromIdx, toIdx);
                              }
                              setDraggedOrderKey(null);
                              setDragOverOrderKey(null);
                            }}
                            onDragEnd={() => {
                              setDraggedOrderKey(null);
                              setDragOverOrderKey(null);
                            }}
                            className={`px-4 sm:px-6 py-4 flex flex-col gap-3 transition-colors ${
                              canReorderRow ? 'cursor-grab active:cursor-grabbing' : 'hover:bg-[#151B26]/60'
                            } ${isDraggingRow ? 'opacity-50 bg-amber-400/10' : ''} ${
                              isDragTargetRow ? 'border-t-2 border-t-amber-400 bg-amber-400/5' : ''
                            }`}
                          >
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                              {/* Left: Optional Coach Reorder Controls + Index, Movement Title/Superset, Clean 1-line Meta & Expandable Note */}
                              <div className="min-w-0 flex-1 flex items-start gap-3">
                                {canReorderRow && (
                                  <div className="flex items-center gap-1 pt-0.5 shrink-0">
                                    <span
                                      className="text-amber-400/70 p-1 cursor-grab"
                                      title="Drag to reorder"
                                      aria-hidden="true"
                                    >
                                      <GripVertical className="w-4 h-4" />
                                    </span>
                                    <div className="flex flex-col gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleMoveDraftExercise(idx, idx - 1)}
                                        disabled={idx === 0}
                                        aria-label={`Move ${ex.name} up`}
                                        title="Move up"
                                        className="w-7 h-6 rounded-md bg-[#0B0E14] border border-amber-500/40 hover:bg-amber-400 hover:text-[#0B0E14] text-amber-300 disabled:opacity-25 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleMoveDraftExercise(idx, idx + 1)}
                                        disabled={idx === orderedDisplayEntries.length - 1}
                                        aria-label={`Move ${ex.name} down`}
                                        title="Move down"
                                        className="w-7 h-6 rounded-md bg-[#0B0E14] border border-amber-500/40 hover:bg-amber-400 hover:text-[#0B0E14] text-amber-300 disabled:opacity-25 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                <div className="min-w-0 flex-1 space-y-1">
                                {isSuperset && ex.supersetExercises ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-2 text-xs text-amber-400 font-mono">
                                      <span>{String(idx + 1).padStart(2, '0')}</span>
                                      <span>·</span>
                                      <span className="font-semibold">Superset {supersetLetter}</span>
                                    </div>
                                    <div className="pl-6 space-y-1">
                                      {ex.supersetExercises.map((sub, subIdx) => (
                                        <div
                                          key={`${ex.id}-sub-${subIdx}`}
                                          className="flex flex-wrap items-baseline gap-2 text-sm text-white"
                                        >
                                          <span className="font-mono text-xs text-amber-400 w-6 shrink-0">
                                            {supersetLetter}
                                            {subIdx + 1}
                                          </span>
                                          <span className="font-semibold">{sub.name}</span>
                                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                                            ({sub.targetReps})
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-baseline gap-2.5">
                                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <h4 className="text-sm sm:text-base font-semibold text-white">
                                      {ex.name}
                                    </h4>
                                  </div>
                                )}

                                <div className="pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                                  <span>{metaParts.join(' · ')}</span>
                                  {ex.wasSwapped && ex.originalName && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-emerald-400 inline-flex items-center gap-1">
                                        <ArrowRightLeft className="w-3 h-3" />
                                        <span>Replaced {ex.originalName}</span>
                                      </span>
                                    </>
                                  )}
                                </div>

                                {ex.notes && (
                                  <div className="pl-6">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedNotes((prev) => ({
                                          ...prev,
                                          [ex.id]: !prev[ex.id],
                                        }))
                                      }
                                      className={`text-left text-xs text-slate-500 hover:text-slate-300 transition-colors cursor-pointer ${
                                        isNoteExpanded ? '' : 'line-clamp-1'
                                      }`}
                                    >
                                      {sanitizeEffortText(ex.notes)}
                                    </button>
                                  </div>
                                )}
                                </div>
                              </div>

                              {/* Right: Tabular Prescription + Target Load + PR */}
                              <div className="pl-6 md:pl-0 flex flex-col md:items-end gap-1 shrink-0 font-mono tabular-nums">
                                {ex.isEasyRun ? (
                                  <div className="text-sm font-semibold text-emerald-300">
                                    {ex.distanceMiles ? `${ex.distanceMiles} mi` : ex.reps}
                                    <span className="text-xs font-normal text-slate-400 ml-1.5">
                                      · Distance &amp; Time
                                    </span>
                                  </div>
                                ) : isSuperset ? (
                                  <div className="text-sm font-semibold text-white flex items-center flex-wrap gap-1.5 md:justify-end">
                                    <span>{ex.sets} Rounds</span>
                                    <EffortBadge rpe={ex.targetRpe} />
                                    {ex.restSeconds > 0 && (
                                      <span className="text-xs font-normal text-slate-400">
                                        · {ex.restSeconds}s
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="text-sm font-semibold text-white flex items-center flex-wrap gap-1.5 md:justify-end">
                                    <span>{ex.sets} × {ex.reps}</span>
                                    <EffortBadge rpe={ex.targetRpe} />
                                    {ex.restSeconds > 0 && (
                                      <span className="text-xs font-normal text-slate-400">
                                        · {ex.restSeconds}s
                                      </span>
                                    )}
                                  </div>
                                )}

                                {ex.prescribedWeightLbs ? (
                                  <div className="text-xs text-amber-300">
                                    Target {ex.prescribedWeightLbs} lb
                                    {ex.loadPercent1RM ? ` (${Math.round(ex.loadPercent1RM * 100)}%)` : ''}
                                  </div>
                                ) : null}

                                <div className="flex items-center gap-2 text-[11px]">
                                  <span
                                    className={`inline-flex items-center gap-1 ${
                                      ex.benchmark ? 'text-emerald-400' : 'text-slate-500'
                                    }`}
                                  >
                                    <Trophy className="w-3 h-3 shrink-0" />
                                    <span>
                                      {formatBenchmarkValue(
                                        ex.benchmark,
                                        ex.isBodyweight,
                                        ex.isEasyRun,
                                        ex.isIntervalRun
                                      )}
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isEditing
                                        ? setEditingBenchmarkMovementId(null)
                                        : handleOpenQuickBenchmark(ex)
                                    }
                                    aria-label={`Log performance for ${ex.name}`}
                                    className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer inline-flex items-center gap-0.5 font-sans"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>
                                      {isEditing
                                        ? 'Close'
                                        : ex.isEasyRun || ex.isIntervalRun
                                        ? 'Log Time'
                                        : 'Log PR'}
                                    </span>
                                  </button>
                                  {isCompoundMovement(
                                    isSuperset && ex.supersetExercises?.[0]
                                      ? ex.supersetExercises[0].name
                                      : ex.name,
                                    {
                                      blockType: ex.blockType,
                                      muscleGroup: ex.muscleGroup,
                                      isEasyRun: ex.isEasyRun,
                                      isIntervalRun: ex.isIntervalRun,
                                      format: ex.format,
                                    }
                                  ) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedWarmupId((prev) =>
                                          prev === ex.id ? null : ex.id
                                        )
                                      }
                                      aria-label={`Toggle compound warm-up ramp for ${ex.name}`}
                                      className={`inline-flex items-center gap-0.5 font-sans transition-colors cursor-pointer ${
                                        expandedWarmupId === ex.id
                                          ? 'text-amber-300 font-semibold'
                                          : 'text-slate-400 hover:text-amber-300'
                                      }`}
                                    >
                                      <Flame className="w-3 h-3 text-amber-400" />
                                      <span>
                                        {expandedWarmupId === ex.id ? 'Hide Warm-Up' : 'Warm-Up'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Optional Compound Movement Warm-Up Ramp (Zero Clutter Until Toggled) */}
                            {expandedWarmupId === ex.id && (
                              <div className="ml-0 sm:ml-6">
                                <CompoundWarmupInlinePanel
                                  exerciseName={
                                    isSuperset && ex.supersetExercises?.[0]
                                      ? ex.supersetExercises[0].name
                                      : ex.name
                                  }
                                  prescribedWeightLbs={ex.prescribedWeightLbs}
                                  benchmarkWeightLbs={ex.benchmark?.best_weight_lbs}
                                  onClose={() => setExpandedWarmupId(null)}
                                  compact
                                />
                              </div>
                            )}

                            {/* Inline Quick Global PR / Conditioning Logger */}
                            {isEditing && (
                              <div className="ml-0 sm:ml-6 rounded-xl bg-[#0B0E14] border border-[#262F40] p-3 flex flex-col sm:flex-row sm:items-end gap-2.5">
                                {ex.isEasyRun || ex.isIntervalRun ? (
                                  <>
                                    <div className="flex-1 min-w-[110px]">
                                      <label className="block text-[11px] text-slate-400 mb-1">
                                        {ex.isEasyRun ? 'Distance (miles)' : 'Interval Distance (m)'}
                                      </label>
                                      <input
                                        type="number"
                                        step={ex.isEasyRun ? '0.1' : '50'}
                                        min="0"
                                        value={quickDistanceInput}
                                        onChange={(e) => setQuickDistanceInput(e.target.value)}
                                        className="w-full min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                                        placeholder={ex.isEasyRun ? 'e.g. 2.0' : 'e.g. 400'}
                                      />
                                    </div>
                                    <div className="flex-1 min-w-[110px]">
                                      <label className="block text-[11px] text-slate-400 mb-1">
                                        {ex.isEasyRun ? 'Duration (MM:SS)' : 'Best Split Time (MM:SS)'}
                                      </label>
                                      <input
                                        type="text"
                                        value={quickTimeInput}
                                        onChange={(e) => setQuickTimeInput(e.target.value)}
                                        className="w-full min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                                        placeholder={ex.isEasyRun ? 'e.g. 16:30' : 'e.g. 1:25'}
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className="flex-1 min-w-[100px]">
                                      <label className="block text-[11px] text-slate-400 mb-1">
                                        Weight (lbs){ex.isBodyweight ? ' — 0 for BW' : ''}
                                      </label>
                                      <input
                                        type="number"
                                        value={quickWeightInput}
                                        onChange={(e) => setQuickWeightInput(e.target.value)}
                                        className="w-full min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                                        placeholder={ex.isBodyweight ? '0' : 'e.g. 225'}
                                      />
                                    </div>
                                    {ex.isCarryDistance ? (
                                      <div className="w-full sm:w-28">
                                        <label className="block text-[11px] text-slate-400 mb-1">
                                          Distance (m)
                                        </label>
                                        <input
                                          type="number"
                                          value={quickDistanceInput}
                                          onChange={(e) => setQuickDistanceInput(e.target.value)}
                                          className="w-full min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                                          placeholder="e.g. 40"
                                        />
                                      </div>
                                    ) : (
                                      <div className="w-full sm:w-20">
                                        <label className="block text-[11px] text-slate-400 mb-1">Reps</label>
                                        <input
                                          type="number"
                                          value={quickRepsInput}
                                          onChange={(e) => setQuickRepsInput(e.target.value)}
                                          className="w-full min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                                        />
                                      </div>
                                    )}
                                  </>
                                )}
                                <div className="w-full sm:w-24">
                                  <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                                    <span className="uppercase tracking-wider font-mono text-[10px] font-bold">EFFORT</span>
                                    <EffortInfoButton align="right" />
                                  </div>
                                  <EffortSelectorPill
                                    value={parseFloat(quickRpeInput) || ex.targetRpe || 8}
                                    targetRpe={ex.targetRpe || 8}
                                    onChange={(mappedRpe) => setQuickRpeInput(String(mappedRpe))}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleSaveQuickBenchmark(ex)}
                                  className="min-h-[38px] px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14] text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{ex.isEasyRun || ex.isIntervalRun ? 'Save Log' : 'Save PR'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                </div>
              </>
            )}

            {/* Quiet Workspace Footer */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-[#1E2635] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
                {!isPreviewMode && weekTrainableSessions.length > 0 && (
                  <span>
                    Week {currentWeekNumber}:{' '}
                    <span className="text-emerald-400 font-semibold">
                      {weekCompletedCount}/{weekTrainableSessions.length} done
                    </span>
                  </span>
                )}
                <span>
                  Total:{' '}
                  <span className="text-white font-semibold">
                    {programState.completed_sessions_count + workoutLogs.length}
                  </span>{' '}
                  sessions
                </span>
              </div>

              {!isPreviewMode && (
                isCurrentDayCompleted ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Day {currentDayInWeek} Done</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleDayCompleted(currentWeekNumber, currentDayInWeek, false)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#262F40] hover:border-slate-500 text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span>Undo</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleCompleteSequentialDay}
                    className="min-h-[40px] px-4 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Mark Day {currentDayInWeek} Done</span>
                  </button>
                )
              )}
            </div>
          </>
        )}

        {/* VIEW B: FULL WEEK OVERVIEW */}
        {viewMode === 'week' && (
          <div className="divide-y divide-[#1E2635]">
            {!isPreviewMode && weekTrainableSessions.length > 0 && (
              <div className="px-4 sm:px-6 py-2.5 bg-[#0e131b] flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-slate-400">Week {currentWeekNumber} Progress</span>
                <span className="text-emerald-400 font-semibold">
                  {weekCompletedCount} / {weekTrainableSessions.length} workouts done
                </span>
              </div>
            )}
            {weekSessions.map((daySess) => {
              const isCurrentDay = daySess.dayInWeek === currentDayInWeek;
              const isDayDone =
                !isPreviewMode &&
                completedDayKeySet.has(makeDayCompletionKey(daySess.weekNumber, daySess.dayInWeek));
              return (
                <div
                  key={daySess.session.id}
                  className={`px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                    isDayDone
                      ? 'bg-emerald-500/[0.04]'
                      : isCurrentDay
                      ? 'bg-amber-400/[0.04]'
                      : 'hover:bg-[#151B26]/50'
                  }`}
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                      <span className={isDayDone ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                        Day {daySess.dayInWeek}
                      </span>
                      {isDayDone ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Done</span>
                        </span>
                      ) : isCurrentDay ? (
                        <span className="text-amber-300 font-semibold">· Up Next</span>
                      ) : null}
                      <span className="text-slate-500">
                        · {daySess.isRestDay ? 'Rest' : `~${daySess.estimatedMinutes}m`}
                      </span>
                    </div>
                    <h4 className={`text-sm sm:text-base font-semibold ${isDayDone ? 'text-emerald-100' : 'text-white'}`}>
                      {daySess.session.title}
                    </h4>
                    {daySess.isRestDay ? (
                      <p className="text-xs text-slate-500">Complete Rest &amp; Recovery</p>
                    ) : (
                      <p className="text-xs text-slate-400 line-clamp-1">
                        {daySess.exercises
                          .map((ex) =>
                            ex.format === 'superset' && ex.supersetExercises
                              ? ex.supersetExercises.map((s) => s.name).join(' + ')
                              : ex.name
                          )
                          .join(' · ')}
                        {daySess.cardio && !daySess.cardio.isRest ? ` · ${daySess.cardio.run}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isPreviewMode && !daySess.isRestDay && (
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleDayCompleted(daySess.weekNumber, daySess.dayInWeek, false)
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          isDayDone
                            ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-[#262F40] hover:border-emerald-500/45 text-slate-300 hover:text-emerald-300'
                        }`}
                        title={isDayDone ? 'Click to undo completed mark' : 'Mark this workout done'}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{isDayDone ? 'Done' : 'Mark Done'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleJumpToWeekDay(daySess.weekNumber, daySess.dayInWeek);
                        setViewMode('today');
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#262F40] hover:border-slate-500 text-xs font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      Details
                    </button>
                    {onStartWorkout && !daySess.isRestDay && (
                      <button
                        type="button"
                        onClick={() => handleLaunchSession(daySess, false)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0B0E14] text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isDayDone ? 'Redo' : 'Start'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Optional On-Demand Reference Drawers (Opened from More Menu) */}
      {activeInfoDrawer === 'overload' && (
        <div className="rounded-xl bg-[#11161F] border border-[#222B3B] p-4 space-y-2 text-xs text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-white">Auto-Overload Progression Rules</h4>
            <button
              type="button"
              onClick={() => setActiveInfoDrawer(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close Auto-Overload Rules"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="space-y-1.5 list-disc pl-4 text-slate-400">
            <li>
              <strong className="text-slate-200">Double Progression:</strong> Start at the low end of each rep range. When all sets reach the top of the range at HARD effort or easier, add weight next session.
            </li>
            <li>
              <strong className="text-slate-200">Load Increments:</strong> +10 lbs lower compounds, +5 lbs upper compounds and carries, +2.5–5 lbs accessories and dumbbells.
            </li>
            <li>
              <strong className="text-slate-200">Deload Weeks:</strong> Drop working volume ~40% on scheduled deload weeks while keeping bar speed sharp.
            </li>
          </ul>
        </div>
      )}

      {activeInfoDrawer === 'cues' && (
        <div className="rounded-xl bg-[#11161F] border border-[#222B3B] p-4 space-y-2 text-xs text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-white">Coach AJ&apos;s Execution Rules</h4>
            <button
              type="button"
              onClick={() => setActiveInfoDrawer(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close Coach Cues"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="space-y-1.5 list-disc pl-4 text-slate-400">
            <li>
              <strong className="text-amber-300">{COACH_RULES.orderOfOperations.title}:</strong>{' '}
              {COACH_RULES.orderOfOperations.splitSessions} {COACH_RULES.orderOfOperations.backToBack}
            </li>
            <li>
              <strong className="text-amber-300">{COACH_RULES.zone2Guidance.title}:</strong>{' '}
              {COACH_RULES.zone2Guidance.rule}
            </li>
            <li>
              <strong className="text-amber-300">{COACH_RULES.progressiveOverload.title}:</strong>{' '}
              {COACH_RULES.progressiveOverload.rule}
            </li>
          </ul>
        </div>
      )}

      <WorkoutShareModal
        workout={sharingPlannedWorkout}
        onClose={() => setSharingPlannedWorkout(null)}
      />

      <GuidedWarmupModal
        isOpen={isGuidedWarmupOpen}
        modality={inferWorkoutModality({
          title: displayedTrack.title,
          focus: transformed.focus,
          category: displayedTrack.category,
          exercises: transformed.exercises,
        })}
        onComplete={() => {
          setIsGuidedWarmupOpen(false);
          handleLaunchSession(transformed, Boolean(activeFlexAdaptation));
        }}
        onSkip={() => {
          setIsGuidedWarmupOpen(false);
        }}
      />
    </div>
  );
};

export default DashboardView;

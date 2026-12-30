import React, { useState, useEffect, useRef } from 'react';
import { 
  X, Dumbbell, ShieldCheck, Flame, 
  Target, Clock, Calendar, CheckCircle2, AlertCircle, 
  ArrowRight, RotateCcw, Copy, Check, Play, Pause, Save, 
  Zap, Heart, Award, SlidersHorizontal, ChevronRight,
  Info, Loader2, RefreshCw, Activity, Compass, CheckSquare, Square, Timer, Lock,
  ArrowUpDown, ArrowUp, ArrowDown, GripVertical
} from 'lucide-react';
import {
  WorkoutProgram,
  ExerciseTemplate,
  MuscleGroup,
  AthleteProfile,
  isBodyweightExercise,
  isExerciseTimed,
  isTimedHoldExercise,
  parseTimedHoldSeconds,
  isContinuousRunOrRuckExercise,
} from '../types';
import { soundManager } from '../utils/audio';
import { sanitizeEffortText } from '../utils/effortScale';
import { EffortBadge } from './EffortControls';
import { 
  generateSingleDayWorkoutClient, 
  SingleDayWorkoutRequest,
  resolveSingleWorkoutEquipmentMode
} from '../utils/aiWorkoutService';

import { useRestTimer } from '../hooks/useRestTimer';
import { saveSingleDayWorkout } from '../utils/storage';
import { isCircuitExercise } from '../utils/circuitParser';
import { TacticalCircuitCard } from './TacticalCircuitCard';
import {
  DimeWarmupBlock,
  DIME_WARMUP_ROUTINE,
  DimeWarmupStatus,
} from './DimeWarmupBlock';
import {
  BODYPART_SPLIT_SECTIONS,
  BodypartSectionId,
  MASTER_BODYPART_SPLIT_LIBRARY,
  SplitVariationNumber,
  buildWorkoutProgramFromBodypartSplit,
} from '../data/bodypartSplitLibrary';
import { isCompoundMovement } from '../utils/compoundWarmup';
import { CompoundWarmupInlinePanel } from './CompoundWarmupInlinePanel';
import { isMasterExemptAccount } from '../utils/athleteAuth';
import { auth } from '../firebase';
import {
  ExerciseOrderOverride,
  buildSplitWorkoutOverrideId,
  buildExerciseOrderEntries,
  applyExerciseOrderOverride,
  applyOrderKeySequence,
  subscribeToExerciseOrderOverrides,
  saveExerciseOrderOverrides,
  deleteExerciseOrderOverride,
} from '../utils/exerciseOrderOverrides';

interface AISingleDayWorkoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartWorkout: (program: WorkoutProgram) => void;
  onSaveToCloud?: (program: WorkoutProgram) => Promise<void>;
  currentAthlete?: AthleteProfile;
  userEmail?: string;
}

export const AISingleDayWorkoutModal: React.FC<AISingleDayWorkoutModalProps> = ({
  isOpen,
  onClose,
  onStartWorkout,
  onSaveToCloud,
  currentAthlete,
  userEmail,
}) => {
  // Duration state (minutes)
  const [durationMinutes, setDurationMinutes] = useState<number>(45);

  // Workout type / focus
  const [workoutType, setWorkoutType] = useState<string>('Tactical Full-Body Density');
  const [customPrompt, setCustomPrompt] = useState<string>('');
  const [showCustomInput, setShowCustomInput] = useState<boolean>(false);

  // Equipment state
  const [equipment, setEquipment] = useState<string[]>([
    'Full Commercial Gym (Barbells, DBs, Cables, Machines)',
  ]);

  // Intensity state
  const [intensity, setIntensity] = useState<'High' | 'Moderate' | 'Low / Recovery'>('High');

  // Running & Cardio Circuit Integration State
  const [cardioPreference, setCardioPreference] = useState<'none' | 'running' | 'cardio_circuits' | 'hybrid'>('running');
  const [runningDistancePreference, setRunningDistancePreference] = useState<string>('1.5 Miles (Military PT Standard)');
  const [cardioCircuitType, setCardioCircuitType] = useState<string>('Tactical HIIT & Combat Intervals');

  // Injury & joint protection state
  const [selectedInjuries, setSelectedInjuries] = useState<string[]>(() => {
    const list: string[] = [];
    const qConstraints = currentAthlete?.questionnaire?.injuryConstraints || currentAthlete?.notes || '';
    if (/hip|labrum/i.test(qConstraints)) list.push('Torn Hip Labrum / FAI (Hip-Sparing)');
    if (/back|lumbar|disc|sciatica/i.test(qConstraints)) list.push('Lower Back / Lumbar Disc (Axial Deload)');
    if (/shoulder|rotator/i.test(qConstraints)) list.push('Shoulder Impingement / Rotator Cuff');
    if (/knee|patell|meniscus/i.test(qConstraints)) list.push('Knee Pain / Patellar Tendonitis');
    return list;
  });
  const [injuryNotes, setInjuryNotes] = useState<string>(() => {
    return currentAthlete?.questionnaire?.injuryConstraints || currentAthlete?.notes || '';
  });

  // UI / generation state
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationStep, setGenerationStep] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [generatedWorkout, setGeneratedWorkout] = useState<WorkoutProgram | null>(null);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [singleDimeStatus, setSingleDimeStatus] = useState<DimeWarmupStatus>('pending');
  const [singleDimeSteps, setSingleDimeSteps] = useState<string[]>([]);

  // Master Single-Day Bodypart Split Library (18 Workouts) state
  const [activeMode, setActiveMode] = useState<'split_library' | 'custom_builder'>('split_library');
  const [selectedBodypart, setSelectedBodypart] = useState<BodypartSectionId>('Chest');
  const [selectedVariation, setSelectedVariation] = useState<SplitVariationNumber>(1);
  const [includeSplitConditioning, setIncludeSplitConditioning] = useState<boolean>(true);
  const [showOverviewMatrix, setShowOverviewMatrix] = useState<boolean>(false);
  const [expandedSplitWarmupKey, setExpandedSplitWarmupKey] = useState<string | null>(null);
  const [splitSavedId, setSplitSavedId] = useState<string | null>(null);

  // Coach-only exercise ordering overrides for the 18-Workout Bodypart Split Library
  const isCoachAdmin = Boolean(
    isMasterExemptAccount(userEmail) ||
      isMasterExemptAccount(currentAthlete?.email) ||
      isMasterExemptAccount(auth.currentUser?.email)
  );
  const [orderOverrides, setOrderOverrides] = useState<Record<string, ExerciseOrderOverride>>({});
  const [isReorderingSplit, setIsReorderingSplit] = useState<boolean>(false);
  const [draftSplitOrderKeys, setDraftSplitOrderKeys] = useState<string[]>([]);
  const [draggedSplitKey, setDraggedSplitKey] = useState<string | null>(null);
  const [dragOverSplitKey, setDragOverSplitKey] = useState<string | null>(null);
  const [isSavingSplitOrder, setIsSavingSplitOrder] = useState<boolean>(false);
  const [splitOrderNotice, setSplitOrderNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeToExerciseOrderOverrides((overrides) => {
      setOrderOverrides(overrides);
    });
    return () => unsub();
  }, [isOpen]);

  useEffect(() => {
    setIsReorderingSplit(false);
    setDraftSplitOrderKeys([]);
    setDraggedSplitKey(null);
    setDragOverSplitKey(null);
  }, [selectedBodypart, selectedVariation, activeMode, isOpen]);

  // Dedicated, wall-clock synchronized rest timer for previewing / testing rest periods in single-day workout
  const {
    activeTimer: activeSingleTimer,
    startTimer: startSingleTimer,
    togglePauseResume: toggleSingleTimer,
    adjustRemaining: adjustSingleTimer,
    stopTimer: stopSingleTimer,
    updateTotalDuration: updateSingleTimerTotal,
  } = useRestTimer();

  const handleToggleSingleTimer = (exerciseName: string, defaultSecs: number) => {
    const cleanName = exerciseName.trim();
    const rawVal = parseInt(String(defaultSecs || 60), 10);
    const targetSecs = !isNaN(rawVal) && rawVal > 0 ? rawVal : 60;

    if (activeSingleTimer && activeSingleTimer.exerciseName === cleanName) {
      toggleSingleTimer(cleanName, targetSecs);
    } else {
      startSingleTimer(cleanName, targetSecs);
    }
  };

  const handleAdjustSingleTimerRemaining = (delta: number) => {
    adjustSingleTimer(delta);
  };

  const handleUpdateExerciseRestPeriod = (exIdx: number, newSeconds: number) => {
    const validSecs = Math.max(15, Math.min(300, newSeconds));
    if (!generatedWorkout || !generatedWorkout.exercises) return;

    const updatedExercises = [...generatedWorkout.exercises];
    const prevEx = updatedExercises[exIdx];
    updatedExercises[exIdx] = {
      ...prevEx,
      restPeriodSeconds: validSecs,
    };

    setGeneratedWorkout({
      ...generatedWorkout,
      exercises: updatedExercises,
    });

    if (activeSingleTimer && activeSingleTimer.exerciseName === prevEx.name) {
      updateSingleTimerTotal(validSecs);
    }
  };

  // Detect if Step 2 Workout Type or Custom Prompt locks KB-only, DB-only, or BW-only equipment
  const lockedEquipmentMode = showCustomInput
    ? resolveSingleWorkoutEquipmentMode({
        workoutType: customPrompt,
        customPrompt,
        equipment: [],
      })
    : resolveSingleWorkoutEquipmentMode({
        workoutType,
        equipment: [],
      });
  const isEquipmentLocked = lockedEquipmentMode !== 'flexible';
  const wasAutoLockedRef = useRef(false);

  useEffect(() => {
    if (lockedEquipmentMode === 'bw_only') {
      wasAutoLockedRef.current = true;
      setEquipment(['Bodyweight & Pull-Up Bar Only']);
    } else if (lockedEquipmentMode === 'db_only') {
      wasAutoLockedRef.current = true;
      setEquipment(['Dumbbells Only']);
    } else if (lockedEquipmentMode === 'kb_only') {
      wasAutoLockedRef.current = true;
      setEquipment(['Kettlebells Only']);
    } else if (wasAutoLockedRef.current) {
      wasAutoLockedRef.current = false;
      setEquipment(['Full Commercial Gym (Barbells, DBs, Cables, Machines)']);
    }
  }, [lockedEquipmentMode]);

  const effectiveEquipmentMode = isEquipmentLocked
    ? lockedEquipmentMode
    : resolveSingleWorkoutEquipmentMode({ workoutType, equipment });

  const allowedCircuitOptions =
    effectiveEquipmentMode === 'bw_only'
      ? ['Tactical HIIT & Combat Intervals']
      : effectiveEquipmentMode === 'db_only'
      ? ['Dumbbell Metabolic Conditioning Flow', 'Tactical HIIT & Combat Intervals']
      : effectiveEquipmentMode === 'kb_only'
      ? ['Kettlebell Conditioning Flow', 'Tactical HIIT & Combat Intervals']
      : [
          'Tactical HIIT & Combat Intervals',
          'Kettlebell & Dumbbell Conditioning Flow',
          'Assault Bike / Erg & Core Burner',
        ];

  useEffect(() => {
    if (!allowedCircuitOptions.includes(cardioCircuitType)) {
      setCardioCircuitType(allowedCircuitOptions[0]);
    }
  }, [effectiveEquipmentMode]);

  if (!isOpen) return null;

  const durationOptions = [
    { mins: 20, label: '20 Min', tag: 'Rapid Express' },
    { mins: 30, label: '30 Min', tag: 'Fast Burner' },
    { mins: 45, label: '45 Min', tag: 'Recommended' },
    { mins: 60, label: '60 Min', tag: 'Full Session' },
    { mins: 75, label: '75 Min', tag: 'Heavy Volume' },
  ];

  const workoutTypeOptions = [
    {
      id: 'Tactical Full-Body Density',
      title: 'Full-Body Density & Armor',
      desc: 'Compound push, pull, squat, hinge, and operational core. Complete balanced work capacity.',
      badge: 'Combat Ready',
      icon: ShieldCheck,
      color: 'amber',
    },
    {
      id: 'Upper Body Armor & Pump (Chest, Back, Arms)',
      title: 'Upper Body Armor & Pump',
      desc: 'Horizontal & vertical press/pull with dedicated bicep, tricep, and shoulder hypertrophy.',
      badge: 'Upper Armor',
      icon: Dumbbell,
      color: 'amber',
    },
    {
      id: 'Lower Body Power & Posterior Chain Overload',
      title: 'Leg Power & Posterior Chain',
      desc: 'Heavy knee flexion, hip hinge drive, hamstrings, and explosive single-leg stability.',
      badge: 'Chassis Power',
      icon: Activity,
      color: 'emerald',
    },
    {
      id: 'Combat Sprint & Conditioning Intervals',
      title: 'Combat Sprint & Conditioning',
      desc: 'Sprint intervals, VO2 anaerobic threshold, fast recovery pacing, and agility footwork.',
      badge: 'Cardio Engine',
      icon: Flame,
      color: 'red',
    },
    {
      id: 'Kettlebell Only Functional Flow',
      title: 'Kettlebell Only Flow',
      desc: 'Pure kettlebell complexes: clean & press, goblet squats, gorilla rows, swings, and carries.',
      badge: 'KB Only',
      icon: Zap,
      color: 'orange',
    },
    {
      id: 'Dumbbell Only Armor & Hypertrophy',
      title: 'Dumbbell Only Armor',
      desc: 'Pure dumbbell pressing, chest-supported rows, goblet squats, RDLs, and arm finishers.',
      badge: 'DB Only',
      icon: Dumbbell,
      color: 'amber',
    },
    {
      id: 'Bodyweight Tactical Calisthenics & Core',
      title: 'Bodyweight Only Calisthenics',
      desc: '100% zero-equipment calisthenics: push-ups, pull-ups, lunges, and isometric core.',
      badge: 'BW Only',
      icon: Target,
      color: 'amber',
    },
    {
      id: 'Combat Chassis: Ruck, Heavy Carries & Core',
      title: 'Combat Chassis & Heavy Carries',
      desc: 'Trap bar farmers walk, sandbag bear-hugs, suitcase carries, and structural load endurance.',
      badge: 'Grip & Frame',
      icon: Award,
      color: 'amber',
    },
    {
      id: 'Active Regeneration, Decompression & Mobility Flush',
      title: 'Active Regeneration & Mobility',
      desc: 'Low-impact heart rate elevation, joint decompression, hip capsule opening, and tissue flush.',
      badge: 'Recovery',
      icon: Heart,
      color: 'emerald',
    },
  ];

  const equipmentOptions = [
    { id: 'Full Commercial Gym (Barbells, DBs, Cables, Machines)', label: 'Full Commercial Gym', desc: 'Barbells, dumbbells, cables, machines, racks' },
    { id: 'Dumbbells Only', label: 'Dumbbells Only', desc: 'Adjustable or fixed dumbbells and flat bench' },
    { id: 'Barbell & Squat Rack', label: 'Barbell & Rack', desc: 'Olympic barbell, weight plates, and squat rack' },
    { id: 'Kettlebells Only', label: 'Kettlebells Only', desc: 'Single or double kettlebells' },
    { id: 'Bodyweight & Pull-Up Bar Only', label: 'Bodyweight Only', desc: 'Zero weights, pull-up bar or floor only' },
    { id: 'Tactical Weight Vest / Ruck Pack (20-45 lbs)', label: 'Weight Vest / Ruck', desc: 'Loaded backpack or plate carrier' },
    { id: 'Cable Machine & Bands', label: 'Cables & Bands', desc: 'Functional cable crossover and resistance bands' },
    { id: 'Cardio Erg (Treadmill, Rower, Airdyne)', label: 'Cardio Ergs', desc: 'Treadmill, assault bike, concept2 rower' },
  ];

  const injuryOptions = [
    { id: 'Torn Hip Labrum / FAI (Hip-Sparing)', label: 'Hip Labrum / FAI', desc: 'Box squats to parallel, vertical shins, zero impingement.' },
    { id: 'Lower Back / Lumbar Disc (Axial Deload)', label: 'Lower Back / Disc', desc: 'Chest-supported rows, belt squats, zero axial spine compression.' },
    { id: 'Shoulder Impingement / Rotator Cuff', label: 'Shoulder Impingement', desc: 'Neutral-grip presses, floor presses, face pulls.' },
    { id: 'Knee Pain / Patellar Tendonitis', label: 'Knee / Tendon Safe', desc: 'Backward sled drags, box squats, vertical tibia angles.' },
  ];

  const EXCLUSIVE_ONLY_EQUIPMENT = new Set([
    'Bodyweight & Pull-Up Bar Only',
    'Dumbbells Only',
    'Kettlebells Only',
  ]);

  const toggleEquipment = (eqId: string) => {
    if (isEquipmentLocked) return;

    if (EXCLUSIVE_ONLY_EQUIPMENT.has(eqId)) {
      if (equipment.length === 1 && equipment[0] === eqId) {
        return;
      }
      setEquipment([eqId]);
      return;
    }

    const withoutExclusive = equipment.filter((e) => !EXCLUSIVE_ONLY_EQUIPMENT.has(e));
    if (withoutExclusive.includes(eqId)) {
      if (withoutExclusive.length > 1) {
        setEquipment(withoutExclusive.filter((e) => e !== eqId));
      }
    } else {
      setEquipment([...withoutExclusive, eqId]);
    }
  };

  const toggleInjury = (injId: string) => {
    if (selectedInjuries.includes(injId)) {
      setSelectedInjuries(selectedInjuries.filter((i) => i !== injId));
    } else {
      setSelectedInjuries([...selectedInjuries, injId]);
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    setGenerationStep(1);

    const timer1 = setTimeout(() => setGenerationStep(2), 650);
    const timer2 = setTimeout(() => setGenerationStep(3), 1300);

    try {
      const effectiveEquipment =
        lockedEquipmentMode === 'bw_only'
          ? ['Bodyweight & Pull-Up Bar Only']
          : lockedEquipmentMode === 'db_only'
          ? ['Dumbbells Only']
          : lockedEquipmentMode === 'kb_only'
          ? ['Kettlebells Only']
          : equipment;

      const workout = await generateSingleDayWorkoutClient({
        workoutType: showCustomInput && customPrompt.trim().length > 0 ? customPrompt.trim() : workoutType,
        durationMinutes,
        equipment: effectiveEquipment,
        intensity,
        fitnessLevel: currentAthlete?.experienceLevel || 'Intermediate',
        injuries: selectedInjuries,
        injuryNotes,
        customPrompt: showCustomInput ? customPrompt.trim() : undefined,
        cardioPreference,
        runningDistancePreference: cardioPreference === 'running' || cardioPreference === 'hybrid' ? runningDistancePreference : undefined,
        cardioCircuitType: cardioPreference === 'cardio_circuits' || cardioPreference === 'hybrid' ? cardioCircuitType : undefined,
        userEmail,
      });

      if (!workout || !workout.exercises || workout.exercises.length === 0) {
        throw new Error('AI engine did not return exercises for this session.');
      }

      setGeneratedWorkout(workout);
      setIsSaved(false);
    } catch (err: any) {
      console.error('[AISingleDayWorkout] Generation error:', err);
      setError(err?.message || 'Failed to generate single-day workout. Please try again.');
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      setIsGenerating(false);
    }
  };

  const handleStartWorkoutNow = () => {
    if (!generatedWorkout) return;
    // Save to user single-day session history without canceling their active multi-week plan
    saveSingleDayWorkout(generatedWorkout);
    onStartWorkout(generatedWorkout);
    if (onSaveToCloud) {
      onSaveToCloud(generatedWorkout).catch(() => {});
    }
    onClose();
  };

  const handleSaveWorkout = async () => {
    if (!generatedWorkout) return;
    saveSingleDayWorkout(generatedWorkout);
    if (onSaveToCloud) {
      setIsSaving(true);
      try {
        await onSaveToCloud(generatedWorkout);
        setIsSaved(true);
      } catch (err) {
        console.warn('[AISingleDayWorkout] Save error:', err);
      } finally {
        setIsSaving(false);
      }
    } else {
      setIsSaved(true);
    }
  };

  const selectedSplitWorkoutsForSection = MASTER_BODYPART_SPLIT_LIBRARY.filter(
    (w) => w.section === selectedBodypart
  );
  const rawActiveSplitWorkout =
    selectedSplitWorkoutsForSection.find((w) => w.variationNumber === selectedVariation) ||
    selectedSplitWorkoutsForSection[0] ||
    MASTER_BODYPART_SPLIT_LIBRARY[0];

  const activeSplitOverrideId = buildSplitWorkoutOverrideId(rawActiveSplitWorkout.id);
  const activeSplitOverride = orderOverrides[activeSplitOverrideId];
  const orderedSplitExercises = applyExerciseOrderOverride(
    rawActiveSplitWorkout.exercises,
    activeSplitOverride,
    (ex) => ex.name
  );
  const activeSplitWorkout = {
    ...rawActiveSplitWorkout,
    exercises: orderedSplitExercises,
  };

  const splitDisplayEntries =
    isCoachAdmin && isReorderingSplit && draftSplitOrderKeys.length > 0
      ? applyOrderKeySequence(orderedSplitExercises, draftSplitOrderKeys, (ex) => ex.name)
      : buildExerciseOrderEntries(orderedSplitExercises, (ex) => ex.name);

  const handleEnterSplitReorder = () => {
    if (!isCoachAdmin || orderedSplitExercises.length <= 1) return;
    setDraftSplitOrderKeys(
      buildExerciseOrderEntries(orderedSplitExercises, (ex) => ex.name).map((e) => e.orderKey)
    );
    setIsReorderingSplit(true);
    setExpandedSplitWarmupKey(null);
  };

  const handleMoveDraftSplitExercise = (fromIdx: number, toIdx: number) => {
    if (!isCoachAdmin) return;
    setDraftSplitOrderKeys((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length || fromIdx === toIdx) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleSaveSplitOrder = async () => {
    if (!isCoachAdmin || draftSplitOrderKeys.length === 0) return;
    setIsSavingSplitOrder(true);
    try {
      await saveExerciseOrderOverrides([
        {
          id: activeSplitOverrideId,
          scope: 'split_workout',
          trackId: 'split_library',
          weekNumber: 0,
          dayInWeek: 0,
          workoutId: rawActiveSplitWorkout.id,
          exerciseOrder: [...draftSplitOrderKeys],
          isActive: true,
          updatedAt: new Date().toISOString(),
        },
      ]);
      setIsReorderingSplit(false);
      setDraftSplitOrderKeys([]);
      setSplitOrderNotice('Saved exercise order for this workout.');
      setTimeout(() => setSplitOrderNotice(null), 3500);
    } catch (err) {
      console.warn('[AISingleDayWorkout] Failed to save split exercise order:', err);
    } finally {
      setIsSavingSplitOrder(false);
    }
  };

  const handleResetSplitOrder = async () => {
    if (!isCoachAdmin) return;
    setIsSavingSplitOrder(true);
    try {
      await deleteExerciseOrderOverride(activeSplitOverrideId);
      setIsReorderingSplit(false);
      setDraftSplitOrderKeys([]);
      setSplitOrderNotice('Restored default PDF order.');
      setTimeout(() => setSplitOrderNotice(null), 3500);
    } catch (err) {
      console.warn('[AISingleDayWorkout] Failed to reset split exercise order:', err);
    } finally {
      setIsSavingSplitOrder(false);
    }
  };

  const handleStartSplitWorkoutNow = () => {
    const program = buildWorkoutProgramFromBodypartSplit(activeSplitWorkout, includeSplitConditioning);
    saveSingleDayWorkout(program);
    onStartWorkout(program);
    if (onSaveToCloud) {
      onSaveToCloud(program).catch(() => {});
    }
    onClose();
  };

  const handleSaveSplitWorkout = async () => {
    const program = buildWorkoutProgramFromBodypartSplit(activeSplitWorkout, includeSplitConditioning);
    saveSingleDayWorkout(program);
    if (onSaveToCloud) {
      setIsSaving(true);
      try {
        await onSaveToCloud(program);
        setSplitSavedId(activeSplitWorkout.id);
      } catch (err) {
        console.warn('[AISingleDayWorkout] Save split error:', err);
      } finally {
        setIsSaving(false);
      }
    } else {
      setSplitSavedId(activeSplitWorkout.id);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#090b0d] border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* TOP ACCENT BAR */}
        <div className="h-1 bg-gradient-to-r from-amber-600 via-amber-400 to-amber-600" />

        {/* MODAL HEADER */}
        <div className="p-4 sm:p-5 border-b border-zinc-800 bg-[#0e1217] flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Dumbbell className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-zinc-400">
                  <span className="text-amber-400 font-bold uppercase tracking-wider">
                    Off-Program Single-Day Sessions
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline">6 Muscle Groups · 18 Bodypart Splits</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white font-athletic uppercase tracking-wide truncate mt-0.5">
                  Master Single-Day Bodypart Split Library
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition cursor-pointer shrink-0"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Segmented Mode Switcher: 18-Workout Bodypart Split Library vs Custom On-Demand Builder */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex p-1 rounded-xl bg-[#090b0d] border border-zinc-800 gap-1">
              <button
                type="button"
                onClick={() => setActiveMode('split_library')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'split_library'
                    ? 'bg-amber-400 text-[#090b0d]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Dumbbell className="w-3.5 h-3.5" />
                <span>Bodypart Split Library (18 Workouts)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('custom_builder')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'custom_builder'
                    ? 'bg-amber-400 text-[#090b0d]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Custom On-Demand Builder</span>
              </button>
            </div>

            {activeMode === 'split_library' && (
              <button
                type="button"
                onClick={() => setShowOverviewMatrix((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#090b0d] hover:border-amber-400/50 text-[11px] font-mono text-zinc-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                {showOverviewMatrix ? 'Hide 18-Session Matrix' : 'View 18-Session Matrix'}
              </button>
            )}
          </div>
        </div>

        {/* MODAL BODY */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 scrollbar-thin scrollbar-thumb-zinc-700">
          {activeMode === 'split_library' ? (
            <div className="space-y-5">
              {/* Collapsible 6x3 Master Overview Matrix */}
              {showOverviewMatrix && (
                <div className="rounded-xl border border-zinc-800 bg-[#0e1217] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-400 font-mono">
                      Complete Training Library · 6 Muscle Groups · 18 Sessions
                    </span>
                    <span className="text-[11px] text-zinc-400">Click any cell to load session</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 bg-[#090b0d] text-zinc-400 font-mono text-[11px] uppercase">
                          <th className="py-2.5 px-3">Bodypart</th>
                          <th className="py-2.5 px-3">Variation 1 (Heavy)</th>
                          <th className="py-2.5 px-3">Variation 2 (Hypertrophy)</th>
                          <th className="py-2.5 px-3">Variation 3 (Metabolic)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {BODYPART_SPLIT_SECTIONS.map((sec) => (
                          <tr key={sec.id} className="hover:bg-zinc-900/40">
                            <td className="py-2.5 px-3 font-bold text-white">{sec.label}</td>
                            {([1, 2, 3] as SplitVariationNumber[]).map((vNum) => {
                              const isCellActive =
                                selectedBodypart === sec.id && selectedVariation === vNum;
                              const summary =
                                vNum === 1
                                  ? sec.variation1Summary
                                  : vNum === 2
                                  ? sec.variation2Summary
                                  : sec.variation3Summary;
                              return (
                                <td key={vNum} className="py-1.5 px-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedBodypart(sec.id);
                                      setSelectedVariation(vNum);
                                      setShowOverviewMatrix(false);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                                      isCellActive
                                        ? 'bg-amber-400/20 border border-amber-400 text-amber-200 font-semibold'
                                        : 'hover:bg-zinc-800 text-zinc-300'
                                    }`}
                                  >
                                    {summary}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 1. Six Muscle Group Selector Tabs */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    1. Select Target Muscle Group
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    Off-program sessions log PRs without resetting your main track
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {BODYPART_SPLIT_SECTIONS.map((sec) => {
                    const isSelected = selectedBodypart === sec.id;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          setSelectedBodypart(sec.id);
                          setExpandedSplitWarmupKey(null);
                        }}
                        className={`py-2.5 px-3 rounded-xl border text-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-400 text-[#090b0d] border-amber-400 font-black shadow-md'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white font-bold'
                        }`}
                      >
                        <span className="text-xs uppercase tracking-wide block">{sec.label}</span>
                        <span
                          className={`text-[10px] font-mono block mt-0.5 ${
                            isSelected ? 'text-[#090b0d]/80 font-semibold' : 'text-zinc-500'
                          }`}
                        >
                          3 Variations
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Three Physiological Stimulus Variations for Selected Muscle Group */}
              <div className="space-y-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                  2. Choose Physiological Stimulus ({selectedBodypart} Variations 1–3)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {selectedSplitWorkoutsForSection.map((workout) => {
                    const isSelected = activeSplitWorkout.id === workout.id;
                    return (
                      <button
                        key={workout.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariation(workout.variationNumber);
                          setExpandedSplitWarmupKey(null);
                        }}
                        className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 text-white ring-1 ring-amber-400/40 shadow-md'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-bold ${
                                isSelected
                                  ? 'bg-amber-400 text-[#090b0d]'
                                  : 'bg-zinc-800 text-zinc-400'
                              }`}
                            >
                              {workout.variationBadge}
                            </span>
                            <span className="text-[11px] font-mono text-zinc-400">
                              ~{workout.estimatedMinutes}m
                            </span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-bold text-white mt-2 leading-snug">
                            {workout.title}
                          </h4>
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono flex items-center justify-between pt-1 border-t border-zinc-800/80">
                          <span>{workout.exercises.length} Blocks</span>
                          <span className="text-amber-300 truncate max-w-[150px]">
                            + {workout.conditioningCategory}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Active Bodypart Split Session Specification */}
              <div className="rounded-2xl border border-zinc-800 bg-[#0e1217] overflow-hidden">
                {/* Workout Title Banner */}
                <div className="px-4 sm:px-5 py-4 border-b border-zinc-800 bg-[#121720] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                      <span className="text-amber-400 font-bold uppercase">
                        Section: {activeSplitWorkout.section}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-300">{activeSplitWorkout.variationBadge}</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-emerald-400">
                        ~{includeSplitConditioning ? activeSplitWorkout.estimatedMinutes : Math.max(30, activeSplitWorkout.estimatedMinutes - 20)} Min
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white font-athletic uppercase tracking-wide mt-0.5">
                      {activeSplitWorkout.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCoachAdmin && activeSplitWorkout.exercises.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          isReorderingSplit
                            ? setIsReorderingSplit(false)
                            : handleEnterSplitReorder()
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                          isReorderingSplit
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-[#090b0d] border-amber-500/40 hover:border-amber-400 text-amber-300'
                        }`}
                        title="Coach-only: Reorder exercises to match the PDF"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        <span>{isReorderingSplit ? 'Done' : 'Reorder'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleStartSplitWorkoutNow}
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#090b0d] font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer shrink-0 shadow-md"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Start Session</span>
                    </button>
                  </div>
                </div>

                {splitOrderNotice && (
                  <div className="px-4 sm:px-5 py-2 bg-emerald-950/60 border-b border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{splitOrderNotice}</span>
                  </div>
                )}

                {isCoachAdmin && isReorderingSplit && (
                  <div className="px-4 sm:px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>Coach Exercise Order Editor · Drag rows or tap ↑ / ↓</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {activeSplitOverride && (
                        <button
                          type="button"
                          onClick={handleResetSplitOrder}
                          disabled={isSavingSplitOrder}
                          className="px-2.5 py-1 rounded-lg border border-zinc-600 hover:border-zinc-400 text-zinc-300 hover:text-white text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsReorderingSplit(false);
                          setDraftSplitOrderKeys([]);
                        }}
                        disabled={isSavingSplitOrder}
                        className="px-2.5 py-1 rounded-lg border border-zinc-700 bg-[#090b0d] text-zinc-300 hover:text-white text-xs font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveSplitOrder}
                        disabled={isSavingSplitOrder}
                        className="px-3.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#090b0d] text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingSplitOrder ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>Save Order</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Mandatory DIME Warm-Up (With Skip Option) */}
                <DimeWarmupBlock
                  mode="inline_row"
                  status={singleDimeStatus}
                  completedStepIds={singleDimeSteps}
                  onToggleStep={(stepId) => {
                    setSingleDimeSteps((prev) => {
                      const next = prev.includes(stepId)
                        ? prev.filter((id) => id !== stepId)
                        : [...prev, stepId];
                      if (next.length === DIME_WARMUP_ROUTINE.steps.length) {
                        setSingleDimeStatus('completed');
                      } else if (singleDimeStatus === 'completed') {
                        setSingleDimeStatus('pending');
                      }
                      return next;
                    });
                  }}
                  onCompleteAll={() => {
                    setSingleDimeSteps(DIME_WARMUP_ROUTINE.steps.map((s) => s.id));
                    setSingleDimeStatus('completed');
                  }}
                  onSkip={() => setSingleDimeStatus('skipped')}
                  onRestore={() => {
                    setSingleDimeSteps([]);
                    setSingleDimeStatus('pending');
                  }}
                />

                {/* Session-Specific Prescribed Warm-Up from PDF */}
                <div className="px-4 sm:px-5 py-3 border-b border-zinc-800/80 bg-[#0b0e13] flex items-start gap-2.5 text-xs">
                  <Flame className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-zinc-200">Session Warm-Up: </span>
                    <span className="text-zinc-300">{activeSplitWorkout.warmUp}</span>
                  </div>
                </div>

                {/* Exercise Table matching PDF Columns: Exercise & Execution | Sets | Reps | Intensity | Rest */}
                <div className="divide-y divide-zinc-800/80">
                  <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-5 py-2.5 bg-[#090b0d] text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    <div className="col-span-6">Exercise &amp; Execution</div>
                    <div className="col-span-1 text-center">Sets</div>
                    <div className="col-span-2 text-center">Reps</div>
                    <div className="col-span-1 text-center">Intensity</div>
                    <div className="col-span-2 text-right">Rest</div>
                  </div>

                  {splitDisplayEntries.map(({ item: ex, orderKey }, idx) => {
                    const warmupKey = `${activeSplitWorkout.id}-ex-${orderKey}`;
                    const showCompoundWarmup = isCompoundMovement(ex.name);
                    const isWarmupExpanded = expandedSplitWarmupKey === warmupKey;
                    const canReorderRow = isCoachAdmin && isReorderingSplit;
                    const isDraggingRow = draggedSplitKey === orderKey;
                    const isDragTargetRow =
                      dragOverSplitKey === orderKey && draggedSplitKey !== orderKey;

                    return (
                      <div
                        key={warmupKey}
                        draggable={canReorderRow}
                        onDragStart={(e) => {
                          if (!canReorderRow) return;
                          setDraggedSplitKey(orderKey);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', orderKey);
                        }}
                        onDragOver={(e) => {
                          if (!canReorderRow) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverSplitKey !== orderKey) {
                            setDragOverSplitKey(orderKey);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverSplitKey === orderKey) {
                            setDragOverSplitKey(null);
                          }
                        }}
                        onDrop={(e) => {
                          if (!canReorderRow) return;
                          e.preventDefault();
                          const sourceKey = draggedSplitKey || e.dataTransfer.getData('text/plain');
                          const fromIdx = draftSplitOrderKeys.indexOf(sourceKey);
                          const toIdx = draftSplitOrderKeys.indexOf(orderKey);
                          if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
                            handleMoveDraftSplitExercise(fromIdx, toIdx);
                          }
                          setDraggedSplitKey(null);
                          setDragOverSplitKey(null);
                        }}
                        onDragEnd={() => {
                          setDraggedSplitKey(null);
                          setDragOverSplitKey(null);
                        }}
                        className={`px-4 sm:px-5 py-3.5 transition-colors ${
                          canReorderRow ? 'cursor-grab active:cursor-grabbing' : 'hover:bg-zinc-900/30'
                        } ${isDraggingRow ? 'opacity-50 bg-amber-400/10' : ''} ${
                          isDragTargetRow ? 'border-t-2 border-t-amber-400 bg-amber-400/5' : ''
                        }`}
                      >
                        {canReorderRow && (
                          <div className="mb-2 flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/60">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300">
                              <GripVertical className="w-3.5 h-3.5 text-amber-400" />
                              <span>Position {idx + 1}</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveDraftSplitExercise(idx, idx - 1)}
                                disabled={idx === 0}
                                aria-label={`Move ${ex.name} up`}
                                className="px-2 py-1 rounded bg-[#090b0d] border border-amber-500/40 hover:bg-amber-400 hover:text-[#090b0d] text-amber-300 disabled:opacity-25 disabled:cursor-not-allowed flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                                <span>Up</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveDraftSplitExercise(idx, idx + 1)}
                                disabled={idx === splitDisplayEntries.length - 1}
                                aria-label={`Move ${ex.name} down`}
                                className="px-2 py-1 rounded bg-[#090b0d] border border-amber-500/40 hover:bg-amber-400 hover:text-[#090b0d] text-amber-300 disabled:opacity-25 disabled:cursor-not-allowed flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                                <span>Down</span>
                              </button>
                            </div>
                          </div>
                        )}
                        {ex.format === 'superset' && ex.supersetMovements ? (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-bold">
                                  {ex.supersetMovements.length === 3 ? 'Tri-Set' : 'Superset'} · {ex.setsLabel}
                                </span>
                                <span className="text-xs font-bold text-white">{ex.name}</span>
                              </div>
                              <div className="flex items-center gap-2 text-xs font-mono">
                                <span className="text-zinc-400">Rest after round:</span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSingleTimer(ex.name, ex.restSeconds)}
                                  className="px-2.5 py-1 rounded-lg bg-[#090b0d] border border-zinc-800 hover:border-amber-400 text-amber-300 flex items-center gap-1 cursor-pointer"
                                  title="Start rest timer"
                                >
                                  <Timer className="w-3.5 h-3.5" />
                                  <span>{ex.restLabel}</span>
                                </button>
                              </div>
                            </div>

                            <div className="pl-2 sm:pl-3 border-l-2 border-amber-500/40 space-y-2">
                              {ex.supersetMovements.map((sub) => (
                                <div
                                  key={sub.tag}
                                  className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-2 items-center bg-[#090b0d]/70 px-3 py-2 rounded-lg border border-zinc-800/70 text-xs"
                                >
                                  <div className="sm:col-span-6 flex items-baseline gap-2">
                                    <span className="font-mono font-bold text-amber-400 shrink-0">
                                      {sub.tag}.
                                    </span>
                                    <div>
                                      <span className="font-semibold text-white">{sub.name}</span>
                                      {sub.executionNote && (
                                        <span className="text-zinc-400 ml-1.5">
                                          ({sub.executionNote})
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="sm:col-span-1 sm:text-center font-mono text-zinc-300">
                                    <span className="sm:hidden text-zinc-500 mr-1">Sets:</span>
                                    {ex.setsLabel}
                                  </div>
                                  <div className="sm:col-span-2 sm:text-center font-mono font-semibold text-white">
                                    <span className="sm:hidden text-zinc-500 mr-1">Reps:</span>
                                    {sub.reps}
                                  </div>
                                  <div className="sm:col-span-1 sm:text-center font-mono text-amber-300">
                                    <span className="sm:hidden text-zinc-500 mr-1">Effort:</span>
                                    {sanitizeEffortText(sub.intensityLabel)}
                                  </div>
                                  <div className="sm:col-span-2 sm:text-right font-mono text-zinc-400">
                                    <span className="sm:hidden text-zinc-500 mr-1">Rest:</span>
                                    {sub.restLabel}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <div className="sm:col-span-6 flex items-start gap-2">
                                <span className="font-mono font-bold text-amber-400 text-xs mt-0.5 shrink-0">
                                  {idx + 1}.
                                </span>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-bold text-white">{ex.name}</span>
                                    {showCompoundWarmup && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSplitWarmupKey((prev) =>
                                            prev === warmupKey ? null : warmupKey
                                          )
                                        }
                                        className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                          isWarmupExpanded
                                            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                                            : 'bg-zinc-800/90 text-zinc-300 hover:text-amber-300'
                                        }`}
                                      >
                                        Warm-Up Sets
                                      </button>
                                    )}
                                  </div>
                                  {ex.executionNote && (
                                    <p className="text-xs text-zinc-400 mt-0.5">
                                      ({ex.executionNote})
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 sm:contents text-xs font-mono">
                                <div className="sm:col-span-1 sm:text-center text-zinc-200">
                                  <span className="sm:hidden text-zinc-500 mr-1">Sets:</span>
                                  {ex.setsLabel}
                                </div>
                                <div className="sm:col-span-2 sm:text-center font-bold text-white">
                                  <span className="sm:hidden text-zinc-500 mr-1">Reps:</span>
                                  {ex.reps}
                                </div>
                                <div className="sm:col-span-1 sm:text-center text-amber-300">
                                  <span className="sm:hidden text-zinc-500 mr-1">Effort:</span>
                                  {sanitizeEffortText(ex.intensityLabel)}
                                </div>
                                <div className="sm:col-span-2 flex sm:justify-end">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSingleTimer(ex.name, ex.restSeconds)}
                                    className="px-2.5 py-1 rounded-lg bg-[#090b0d] border border-zinc-800 hover:border-amber-400 text-zinc-200 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                                    title="Start rest timer"
                                  >
                                    <Timer className="w-3.5 h-3.5 text-amber-400" />
                                    <span>{ex.restLabel}</span>
                                  </button>
                                </div>
                              </div>
                            </div>

                            {showCompoundWarmup && isWarmupExpanded && (
                              <CompoundWarmupInlinePanel
                                exerciseName={ex.name}
                                onClose={() => setExpandedSplitWarmupKey(null)}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Conditioning Integration Block */}
                <div className="px-4 sm:px-5 py-4 border-t border-zinc-800 bg-[#0b0e13] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Activity className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <span className="font-bold text-emerald-300">
                        Conditioning ({activeSplitWorkout.conditioningCategory}):{' '}
                      </span>
                      <span className="text-zinc-200">
                        {activeSplitWorkout.conditioningPrescription}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIncludeSplitConditioning((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      includeSplitConditioning
                        ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {includeSplitConditioning ? (
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-zinc-500" />
                    )}
                    <span>
                      {includeSplitConditioning ? 'Conditioning Included' : 'Skip Conditioning'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : !generatedWorkout ? (
            /* CONFIGURATION / INTAKE FORM */
            <div className="space-y-6">
              {/* INTRO CALLOUT */}
              <div className="p-4 rounded-xl bg-[#0e1217] border border-amber-500/30 flex items-start gap-3">
                <Target className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Stepping outside your regular weekly track today? Select how much time you have, the session focus you want, and your equipment on hand. You&apos;ll get an executable, calibrated session ready to launch into the live tracker immediately.
                </p>
              </div>

              {/* STEP 1: TIME AVAILABLE (DURATION) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5 font-athletic">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>1. How Much Time Do You Have Today?</span>
                  </label>
                  <span className="text-xs font-mono font-bold tabular-nums text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/40">
                    {durationMinutes} Minutes
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {durationOptions.map((opt) => {
                    const isSelected = durationMinutes === opt.mins;
                    return (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={() => setDurationMinutes(opt.mins)}
                        className={`p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-400 text-white shadow-md ring-1 ring-amber-400/50'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white'
                        }`}
                      >
                        <span className="text-sm font-black font-athletic tabular-nums">{opt.label}</span>
                        <span className={`text-[10px] font-mono mt-0.5 ${isSelected ? 'text-amber-300' : 'text-zinc-400'}`}>
                          {opt.tag}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Range Slider for custom minutes */}
                <div className="pt-1 flex items-center gap-3">
                  <input
                    type="range"
                    min={15}
                    max={90}
                    step={5}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10))}
                    className="flex-1 accent-amber-500 cursor-pointer h-2 bg-zinc-800 rounded-lg"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                    Custom: 15–90 min
                  </span>
                </div>
              </div>

              {/* STEP 2: WORKOUT VIBE / TYPE */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5 font-athletic">
                    <Target className="w-4 h-4 text-amber-400" />
                    <span>2. What Type of Workout Do You Want Today?</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCustomInput(!showCustomInput)}
                    className="text-[11px] font-mono text-amber-400 hover:text-amber-300 underline cursor-pointer"
                  >
                    {showCustomInput ? 'Select from list' : '+ Custom write-in'}
                  </button>
                </div>

                {showCustomInput ? (
                  <div className="p-3.5 rounded-xl bg-[#0e1217] border border-amber-500/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-300 uppercase tracking-wide">
                        Custom Focus / Warfighter Prompt
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCustomInput(false)}
                        className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      placeholder="e.g. Focus on chest, bicep peak, and rotational core. Use only dumbbells and keep heart rate elevated."
                      className="w-full bg-[#090b0d] border border-zinc-700 focus:border-amber-400 rounded-xl p-2.5 text-xs text-white placeholder-zinc-500 outline-none resize-none"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {workoutTypeOptions.map((opt) => {
                      const isSelected = workoutType === opt.id;
                      const IconComponent = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setWorkoutType(opt.id)}
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                            isSelected
                              ? 'bg-amber-950/35 border-amber-400 shadow-md ring-1 ring-amber-400/50 text-white'
                              : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white'
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected ? 'bg-amber-500 text-black' : 'bg-zinc-800 text-zinc-400'
                          }`}>
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <h4 className="text-xs font-black uppercase tracking-wide truncate font-athletic">
                                {opt.title}
                              </h4>
                              <span className={`text-[10px] font-mono shrink-0 ${
                                isSelected ? 'text-amber-300 font-bold' : 'text-zinc-500'
                              }`}>
                                {opt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-snug">
                              {opt.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* STEP 3: EQUIPMENT ON HAND (Removed when KB-only / DB-only / BW-only is selected) */}
              {isEquipmentLocked ? (
                <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-500/40 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4 text-amber-300" />
                    </div>
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider text-amber-200 font-athletic block">
                        {lockedEquipmentMode === 'bw_only'
                          ? '3. Equipment Locked: Bodyweight Only (Zero Weighted Gear)'
                          : lockedEquipmentMode === 'db_only'
                          ? '3. Equipment Locked: Dumbbells Only'
                          : '3. Equipment Locked: Kettlebells Only'}
                      </span>
                      <p className="text-[11px] text-zinc-300 mt-0.5">
                        {lockedEquipmentMode === 'bw_only'
                          ? 'Equipment selection is removed because you selected a Bodyweight-Only session. Every movement will require zero weights or machines.'
                          : lockedEquipmentMode === 'db_only'
                          ? 'Equipment selection is removed because you selected a Dumbbell-Only session. Only dumbbells (and bodyweight) will be programmed.'
                          : 'Equipment selection is removed because you selected a Kettlebell-Only session. Only kettlebells (and bodyweight) will be programmed.'}
                      </p>
                    </div>
                  </div>
                  <span className="text-amber-300 text-[10px] font-mono font-bold uppercase shrink-0">
                    {lockedEquipmentMode === 'bw_only' ? 'BW Only' : lockedEquipmentMode === 'db_only' ? 'DB Only' : 'KB Only'}
                  </span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5 font-athletic">
                      <Dumbbell className="w-4 h-4 text-amber-400" />
                      <span>3. What Equipment Do You Have Today? (Select All That Apply)</span>
                    </label>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                      {equipment.length} Selected
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {equipmentOptions.map((opt) => {
                      const isSelected = equipment.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleEquipment(opt.id)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'bg-amber-950/35 border-amber-400 text-white shadow-sm ring-1 ring-amber-400/40'
                              : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold block truncate text-zinc-200">
                              {opt.label}
                            </span>
                            <span className="text-[10px] text-zinc-400 block font-mono truncate">
                              {opt.desc}
                            </span>
                          </div>
                          <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                            isSelected ? 'bg-amber-500 border-amber-400 text-black' : 'border-zinc-700 bg-zinc-900'
                          }`}>
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: INTENSITY & INJURY SAFETY CONTROLS */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* INTENSITY */}
                <div className="p-4 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-2">
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5 font-athletic">
                    <Flame className="w-3.5 h-3.5 text-amber-400" />
                    <span>Intensity Level</span>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['High', 'Moderate', 'Low / Recovery'] as const).map((lvl) => {
                      const isSelected = intensity === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setIntensity(lvl)}
                          className={`py-2 px-1 text-center rounded-lg text-xs font-bold border transition cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500 text-black border-amber-400 font-black shadow-md'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                          }`}
                        >
                          {lvl === 'Low / Recovery' ? 'Low' : lvl}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[10px] text-zinc-400 font-mono block">
                    {intensity === 'High' ? 'Target Effort: HARD — Maximum training stimulus & high density.' : intensity === 'Moderate' ? 'Target Effort: MOD–HARD — Steady-state volume, minimal nervous system fatigue.' : 'Target Effort: EASY — Joint-friendly recovery flush and light conditioning.'}
                  </span>
                </div>

                {/* INJURY SAFETY CHECKLIST */}
                <div className="p-4 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-2">
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5 font-athletic">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Joint Safety Restrictions</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {injuryOptions.map((opt) => {
                      const isSelected = selectedInjuries.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleInjury(opt.id)}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border text-left transition cursor-pointer flex items-center justify-between ${
                            isSelected
                              ? 'bg-red-950/60 text-red-300 border-red-500/50'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {isSelected && <Check className="w-3 h-3 text-red-400 shrink-0 ml-1" />}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[10px] text-zinc-400 font-mono block">
                    Adaptive engine strictly substitutes exercises (e.g. box squats for hip labrum, neutral grip for shoulders).
                  </span>
                </div>

                {/* CARDIO & RUNNING INTEGRATION */}
                <div className="md:col-span-2 p-4 rounded-xl bg-[#0e1217] border border-amber-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5 font-athletic">
                      <Activity className="w-3.5 h-3.5 text-amber-400" />
                      <span>Cardio &amp; Running Integration</span>
                    </label>
                    <span className="text-[10px] font-mono text-amber-300 font-bold">
                      Optional Cardio
                    </span>
                  </div>

                  {/* Cardio Option Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {[
                      { id: 'running', label: 'Add Running', desc: 'PT run or combat sprints' },
                      { id: 'cardio_circuits', label: 'Cardio Circuits', desc: 'HIIT & metabolic circuits' },
                      { id: 'hybrid', label: 'Hybrid Run + Circuit', desc: 'Running & circuit combo' },
                      { id: 'none', label: 'No Cardio', desc: 'Weights only' },
                    ].map((opt) => {
                      const isSelected = cardioPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCardioPreference(opt.id as any)}
                          className={`p-2 rounded-xl text-left border transition cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? 'bg-amber-950/50 border-amber-400 text-white ring-1 ring-amber-500/40'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-[11px] font-bold uppercase font-athletic text-white">{opt.label}</span>
                            {isSelected && <Check className="w-3 h-3 text-amber-400 shrink-0" />}
                          </div>
                          <span className="text-[9px] text-zinc-400 leading-tight block">{opt.desc}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sub-options for Running */}
                  {(cardioPreference === 'running' || cardioPreference === 'hybrid') && (
                    <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                      <label className="text-[10px] font-bold text-amber-300 uppercase font-mono block">
                        Target Run Distance / Style:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {[
                          '1.5 Miles (Military PT Standard)',
                          '2.0 Miles (AFT Standard)',
                          'Combat Sprint Intervals (400m-800m Repeats)',
                          '3.0 - 5.0 Miles (Aerobic Endurance)',
                        ].map((dist) => (
                          <button
                            key={dist}
                            type="button"
                            onClick={() => setRunningDistancePreference(dist)}
                            className={`p-1.5 rounded-lg text-[10px] font-bold border text-left transition cursor-pointer ${
                              runningDistancePreference === dist
                                ? 'bg-amber-950/70 text-white border-amber-400 ring-1 ring-amber-400/40'
                                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                            }`}
                          >
                            {dist}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sub-options for Cardio Circuits */}
                  {(cardioPreference === 'cardio_circuits' || cardioPreference === 'hybrid') && (
                    <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                      <label className="text-[10px] font-bold text-amber-300 uppercase font-mono block">
                        Preferred Cardio Circuit:
                      </label>
                      <div className={`grid grid-cols-1 ${allowedCircuitOptions.length > 1 ? 'sm:grid-cols-3' : ''} gap-1.5`}>
                        {allowedCircuitOptions.map((circ) => (
                          <button
                            key={circ}
                            type="button"
                            onClick={() => setCardioCircuitType(circ)}
                            className={`p-1.5 rounded-lg text-[10px] font-bold border text-left transition cursor-pointer ${
                              cardioCircuitType === circ
                                ? 'bg-amber-950 text-white border-amber-400 ring-1 ring-amber-400/40'
                                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                            }`}
                          >
                            {circ}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-red-950/80 border border-red-500/50 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          ) : (
            /* GENERATED WORKOUT REVIEW SCREEN */
            <div className="space-y-6 animate-tab-fade">
              {/* WORKOUT OVERVIEW BANNER */}
              <div className="p-5 sm:p-6 rounded-xl bg-[#0e1217] border border-amber-500/40 shadow-xl relative overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2 text-[11px] font-mono text-zinc-400 tabular-nums">
                      <span className="text-amber-400 font-bold uppercase tracking-wider">{generatedWorkout.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{generatedWorkout.estimatedDurationMinutes} Mins</span>
                      <span aria-hidden="true">·</span>
                      <span>{generatedWorkout.exercises.length} Exercises</span>
                      {effectiveEquipmentMode !== 'flexible' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-bold uppercase">
                            {effectiveEquipmentMode === 'bw_only'
                              ? 'Bodyweight Only'
                              : effectiveEquipmentMode === 'db_only'
                              ? 'Dumbbells Only'
                              : 'Kettlebells Only'}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-xl sm:text-2xl font-black uppercase text-white font-athletic tracking-wide">
                      {generatedWorkout.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                      {generatedWorkout.description}
                    </p>
                  </div>

                  <div className="flex sm:flex-col gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleStartWorkoutNow}
                      className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs tracking-wider font-athletic shadow-lg flex items-center justify-center gap-2 transition cursor-pointer active:scale-95 whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-black" />
                      <span>Start Workout Now</span>
                    </button>

                    {onSaveToCloud && (
                      <button
                        type="button"
                        onClick={handleSaveWorkout}
                        disabled={isSaved || isSaving}
                        className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer border whitespace-nowrap ${
                          isSaved
                            ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300 cursor-default'
                            : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-700'
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{isSaving ? 'Saving...' : 'Save Workout'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* EXERCISE LIST */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300 font-athletic flex items-center gap-2">
                    <Dumbbell className="w-4 h-4 text-amber-400" />
                    <span>Prescribed Exercise Protocol ({generatedWorkout.exercises.length} Exercises)</span>
                  </h4>
                  <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                    Target Time: ~{generatedWorkout.estimatedDurationMinutes} mins
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div className="rounded-xl overflow-hidden border border-zinc-800 bg-[#0e1217]">
                    <DimeWarmupBlock
                      mode="inline_row"
                      status={singleDimeStatus}
                      completedStepIds={singleDimeSteps}
                      onToggleStep={(stepId) => {
                        setSingleDimeSteps((prev) => {
                          const next = prev.includes(stepId)
                            ? prev.filter((id) => id !== stepId)
                            : [...prev, stepId];
                          if (next.length === DIME_WARMUP_ROUTINE.steps.length) {
                            setSingleDimeStatus('completed');
                          } else if (singleDimeStatus === 'completed') {
                            setSingleDimeStatus('pending');
                          }
                          return next;
                        });
                      }}
                      onCompleteAll={() => {
                        setSingleDimeSteps(DIME_WARMUP_ROUTINE.steps.map((s) => s.id));
                        setSingleDimeStatus('completed');
                      }}
                      onSkip={() => setSingleDimeStatus('skipped')}
                      onRestore={() => {
                        setSingleDimeSteps([]);
                        setSingleDimeStatus('pending');
                      }}
                    />
                  </div>
                  {generatedWorkout.exercises.map((ex, idx) => {
                    if (isCircuitExercise(ex)) {
                      return (
                        <TacticalCircuitCard
                          key={ex.id || idx}
                          exercise={ex}
                          index={idx}
                          activeTimer={activeSingleTimer}
                          onToggleTimer={handleToggleSingleTimer}
                          onAdjustTimer={handleAdjustSingleTimerRemaining}
                          onStopTimer={stopSingleTimer}
                        />
                      );
                    }

                    const isTimedEx = isExerciseTimed(ex.name, ex.type, ex.targetReps);
                    const isHoldEx = isTimedEx && isTimedHoldExercise(ex.name, ex.targetReps, ex.distance_miles);
                    const holdSecs = isHoldEx ? (parseTimedHoldSeconds(ex.targetReps, ex.name) || 45) : 0;
                    const isBwEx = isBodyweightExercise(
                      ex.name,
                      `${generatedWorkout.title} ${generatedWorkout.description}`
                    );
                    const holdTimerKey = `${ex.name} (Hold)`;
                    const isHoldTimerActive = Boolean(activeSingleTimer && activeSingleTimer.exerciseName === holdTimerKey);

                    return (
                    <div
                      key={ex.id || idx}
                      className="p-3.5 rounded-xl bg-[#0e1217] border border-zinc-800 hover:border-amber-500/40 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-300 font-mono text-xs font-black tabular-nums flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h5 className="font-bold text-white text-xs sm:text-sm font-athletic">
                            {ex.name}
                          </h5>
                          <span className="text-[10px] font-mono text-zinc-400">
                            · {ex.muscleGroup}
                          </span>
                          {isBwEx && (
                            <span className="text-[10px] font-mono font-bold text-amber-300 uppercase">
                              · Bodyweight
                            </span>
                          )}
                          {isHoldEx && (
                            <span className="text-[10px] font-mono font-bold text-emerald-300 uppercase">
                              · Timed Hold
                            </span>
                          )}
                        </div>
                        {ex.notes && (
                          <p className="text-[11px] text-zinc-400 mt-1.5 ml-8 italic leading-snug">
                            {ex.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0 ml-8 sm:ml-0">
                        <div className="text-left sm:text-right">
                          {isContinuousRunOrRuckExercise(ex.name, ex.targetReps, ex.type) ? (
                            <>
                              <span className="text-xs font-black font-mono tabular-nums text-sky-300 block">
                                {ex.targetReps}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-sky-400/80 block">
                                Distance &amp; Time Log
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-xs font-black font-mono tabular-nums text-white block">
                                {ex.defaultSets} sets × {ex.targetReps}
                              </span>
                              <div className="mt-0.5 flex justify-end">
                                <EffortBadge rpe={ex.targetRpe || 8} />
                              </div>
                            </>
                          )}
                        </div>

                        {isHoldEx && (
                          <button
                            type="button"
                            onClick={() => handleToggleSingleTimer(holdTimerKey, holdSecs)}
                            className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono tabular-nums font-bold flex items-center gap-1.5 transition-all cursor-pointer self-start sm:self-center ${
                              isHoldTimerActive
                                ? activeSingleTimer!.secondsRemaining === 0
                                  ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                                  : 'bg-emerald-600 text-white border-emerald-400 shadow'
                                : 'bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-300 border-emerald-500/40'
                            }`}
                            title={`Start ${holdSecs}s isometric hold timer`}
                          >
                            {isHoldTimerActive ? (
                              activeSingleTimer!.secondsRemaining === 0 ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>HOLD DONE!</span>
                                </>
                              ) : (
                                <>
                                  {activeSingleTimer!.isRunning ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                                  <span>{activeSingleTimer!.secondsRemaining}s Hold</span>
                                </>
                              )
                            ) : (
                              <>
                                <Play className="w-3 h-3 fill-current" />
                                <span>{holdSecs}s Hold Timer</span>
                              </>
                            )}
                          </button>
                        )}

                        {/* Dedicated Rest Timer Controls for Single Day Exercise */}
                        <div className="flex items-center gap-1.5 self-start sm:self-center">
                          {activeSingleTimer && activeSingleTimer.exerciseName === ex.name ? (
                            <div className="flex items-center gap-1 bg-[#141a21] border border-amber-500/60 shadow-lg rounded-xl p-1 animate-in fade-in duration-200">
                              {/* -15s */}
                              <button
                                type="button"
                                onClick={() => handleAdjustSingleTimerRemaining(-15)}
                                className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                                title="Minus 15s"
                              >
                                -15
                              </button>

                              {/* Main Toggle / Countdown Display */}
                              <button
                                type="button"
                                onClick={() => handleToggleSingleTimer(ex.name, ex.restPeriodSeconds || 60)}
                                className={`flex items-center gap-1.5 px-3 py-1 font-mono tabular-nums text-xs font-black rounded-lg transition-all cursor-pointer ${
                                  activeSingleTimer.secondsRemaining === 0
                                    ? 'bg-emerald-500 text-black'
                                    : activeSingleTimer.isRunning
                                      ? 'bg-amber-500 text-black shadow-md'
                                      : 'bg-zinc-800 text-amber-300 border border-amber-500/30'
                                }`}
                              >
                                {activeSingleTimer.secondsRemaining === 0 ? (
                                  <span className="flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>DONE!</span>
                                  </span>
                                ) : (
                                  <>
                                    {activeSingleTimer.isRunning ? (
                                      <Pause className="w-3 h-3 fill-current" />
                                    ) : (
                                      <Play className="w-3 h-3 fill-current ml-0.5" />
                                    )}
                                    <span>{activeSingleTimer.secondsRemaining}s</span>
                                  </>
                                )}
                              </button>

                              {/* +15s */}
                              <button
                                type="button"
                                onClick={() => handleAdjustSingleTimerRemaining(15)}
                                className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                                title="Plus 15s"
                              >
                                +15
                              </button>

                              {/* Dismiss */}
                              <button
                                type="button"
                                onClick={() => stopSingleTimer()}
                                className="p-1 text-zinc-400 hover:text-amber-400 hover:bg-zinc-800 rounded transition-colors cursor-pointer ml-0.5"
                                title="Dismiss timer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center bg-[#090b0d] border border-zinc-800 rounded-lg p-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateExerciseRestPeriod(idx, (parseInt(String(ex.restPeriodSeconds), 10) || 60) - 15)}
                                  className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                                  title="Decrease rest by 15s"
                                >
                                  -15
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleSingleTimer(ex.name, ex.restPeriodSeconds || 60)}
                                  className="flex items-center gap-1 px-2.5 py-1 bg-zinc-800 hover:bg-amber-500 hover:text-black text-amber-300 font-mono tabular-nums text-xs font-bold rounded transition-all cursor-pointer"
                                  title={`Click to start ${ex.restPeriodSeconds || 60}s rest countdown`}
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>{ex.restPeriodSeconds || 60}s</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleUpdateExerciseRestPeriod(idx, (parseInt(String(ex.restPeriodSeconds), 10) || 60) + 15)}
                                  className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                                  title="Increase rest by 15s"
                                >
                                  +15
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleToggleSingleTimer(ex.name, ex.restPeriodSeconds || 60)}
                                className="p-1.5 bg-[#090b0d] hover:bg-amber-500/20 text-zinc-400 hover:text-amber-400 border border-zinc-800 hover:border-amber-500/40 rounded-lg transition-colors cursor-pointer"
                                title="Start rest timer now"
                              >
                                <Timer className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="p-4 sm:p-5 border-t border-zinc-800 bg-[#090b0d] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          {activeMode === 'split_library' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white text-xs font-bold uppercase transition cursor-pointer whitespace-nowrap"
              >
                Close
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleSaveSplitWorkout}
                  disabled={isSaving || splitSavedId === activeSplitWorkout.id}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-amber-400/50 text-zinc-200 text-xs font-bold uppercase transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {splitSavedId === activeSplitWorkout.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Saved to History</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5 text-amber-400" />
                      <span>Save Session</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleStartSplitWorkoutNow}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#090b0d] font-black uppercase text-xs tracking-wider font-athletic shadow-lg transition cursor-pointer active:scale-95 flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start {activeSplitWorkout.shortTitle} Session</span>
                </button>
              </div>
            </>
          ) : !generatedWorkout ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white text-xs font-bold uppercase transition cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs tracking-wider font-athletic shadow-lg flex items-center justify-center gap-2 transition cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>
                      {generationStep === 1
                        ? 'Analyzing Time & Equipment...'
                        : generationStep === 2
                        ? 'Formulating Tactical Protocol...'
                        : 'Finalizing Sets & Overload...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 text-black fill-black" />
                    <span>Generate Single-Day Workout</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setGeneratedWorkout(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white text-xs font-bold uppercase transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Change Settings</span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 text-xs font-bold uppercase transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                  <span>Generate Another Variation</span>
                </button>

                <button
                  type="button"
                  onClick={handleStartWorkoutNow}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs tracking-wider font-athletic shadow-lg transition cursor-pointer active:scale-95 flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-black" />
                  <span>Start Workout</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

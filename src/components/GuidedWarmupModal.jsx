import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  Zap,
  X,
  CheckCircle2,
  Flame,
  ArrowRight,
  Timer,
} from 'lucide-react';
import universalWarmupData from '../data/universalWarmup.json';
import { DIME_WARMUP_ROUTINE } from './DimeWarmupBlock';
import { soundManager } from '../utils/audio';
import {
  getStoredFastTrackPreference,
  saveFastTrackPreference,
  getStoredWarmupModePreference,
  saveWarmupModePreference,
  MODALITY_DISPLAY_LABELS,
} from '../utils/warmupModality';

const VALID_MODALITIES = ['STRENGTH', 'HYPERTROPHY', 'RUNNING', 'RUCK', 'CONDITIONING'];

/**
 * Formats seconds as M:SS (tabular numerals).
 * @param {number} totalSeconds
 */
function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Modular, zero-friction Universal Tactical Warm-Up modal.
 * Keeps warm-up state strictly local so workout tonnage/volume logs are never polluted.
 *
 * @param {{
 *   isOpen: boolean;
 *   modality?: 'STRENGTH' | 'HYPERTROPHY' | 'RUNNING' | 'RUCK' | 'CONDITIONING';
 *   onComplete: () => void;
 *   onSkip: () => void;
 * }} props
 */
export function GuidedWarmupModal({
  isOpen,
  modality = 'STRENGTH',
  onComplete,
  onSkip,
}) {
  const safeModality = VALID_MODALITIES.includes(modality) ? modality : 'STRENGTH';
  const modalityLabel = MODALITY_DISPLAY_LABELS[safeModality] || 'Strength';

  // Persist user's Warm-Up Style ('universal' | 'dime') & 5-Min Fast Track preference in localStorage
  const [warmupMode, setWarmupMode] = useState(() => getStoredWarmupModePreference());
  const [fastTrack, setFastTrack] = useState(() => getStoredFastTrackPreference());
  const effectiveFastTrack = warmupMode === 'universal' && fastTrack;

  // Build Universal ordered movement list: Phase 1 -> Phase 2 -> Phase 3 (for Running/Ruck/Conditioning)
  const universalSteps = useMemo(() => {
    const list = [];
    for (const phase of universalWarmupData.basePhases) {
      for (const ex of phase.exercises) {
        list.push({
          ...ex,
          phaseId: phase.id,
          phaseLabel: phase.shortTitle || phase.title,
          phaseFullTitle: phase.title,
        });
      }
    }
    const primers = universalWarmupData.phase3Primers[safeModality] || [];
    for (const primer of primers) {
      list.push({
        ...primer,
        phaseId: 'phase_3',
        phaseLabel: `Phase 3: ${modalityLabel} Primer`,
        phaseFullTitle: `Phase 3: ${modalityLabel} Primer`,
      });
    }
    return list;
  }, [safeModality, modalityLabel]);

  // Build Classic Military DIME movement list directly from existing DIME_WARMUP_ROUTINE data
  const dimeSteps = useMemo(() => {
    const rawSteps = DIME_WARMUP_ROUTINE?.steps || [];
    return rawSteps.map((step) => {
      const cleanName = step.name.replace(/^\d+\.\s*/, '');
      const secMatch = step.repsText?.match(/(\d+)\s*sec/i);
      const isTimed = Boolean(secMatch);
      const durationSec = secMatch ? parseInt(secMatch[1], 10) : 0;
      const perSide = /\/\s*side/i.test(step.repsText || '');

      return {
        id: step.id,
        name: cleanName,
        type: isTimed ? 'time' : 'reps',
        ...(isTimed
          ? { durationSec, rounds: 1, perSide }
          : { reps: step.repsText }),
        cue: Array.isArray(step.cues)
          ? step.cues.join(' ')
          : step.coachingPoint || '',
        phaseId: 'classic_dime',
        phaseLabel: step.targetArea
          ? `Classic DIME · ${step.targetArea}`
          : 'Classic Military DIME',
        phaseFullTitle: 'Classic Military DIME Circuit',
      };
    });
  }, []);

  const steps = warmupMode === 'dime' ? dimeSteps : universalSteps;

  const [stepIndex, setStepIndex] = useState(0);
  const [transitionState, setTransitionState] = useState('idle'); // 'idle' | 'entering'
  const [slideDir, setSlideDir] = useState('next'); // 'next' | 'prev'

  // Timer state (used only when activeStep.type === 'time')
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [timerCompleted, setTimerCompleted] = useState(false);
  const autoAdvanceTimerRef = useRef(null);

  const activeStep = steps[stepIndex] || steps[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === steps.length - 1;
  const isStrengthOrHypertrophy =
    safeModality === 'STRENGTH' || safeModality === 'HYPERTROPHY';

  // Compute active target duration / rounds / segments for timed movements
  const activeTimeConfig = useMemo(() => {
    if (!activeStep || activeStep.type !== 'time') {
      return { durationSec: 0, totalRounds: 1, perSide: false, segments: [] };
    }
    const durationSec =
      effectiveFastTrack && activeStep.fastTrackDurationSec
        ? activeStep.fastTrackDurationSec
        : activeStep.durationSec || 30;
    const totalRounds =
      effectiveFastTrack && activeStep.fastTrackRounds
        ? activeStep.fastTrackRounds
        : activeStep.rounds || 1;
    const perSide = Boolean(activeStep.perSide);

    const segments = [];
    for (let r = 1; r <= totalRounds; r += 1) {
      if (perSide) {
        segments.push({ round: r, totalRounds, side: 'Left Side' });
        segments.push({ round: r, totalRounds, side: 'Right Side' });
      } else {
        segments.push({ round: r, totalRounds, side: null });
      }
    }
    return { durationSec, totalRounds, perSide, segments };
  }, [activeStep, effectiveFastTrack]);

  // Reset flow when opened
  useEffect(() => {
    if (!isOpen) {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      setIsRunning(false);
      return;
    }
    setWarmupMode(getStoredWarmupModePreference());
    setFastTrack(getStoredFastTrackPreference());
    setStepIndex(0);
    setSegmentIndex(0);
    setIsRunning(false);
    setTimerCompleted(false);
  }, [isOpen, safeModality]);

  // Reset timer cleanly whenever step, mode, or Fast Track changes
  useEffect(() => {
    if (!isOpen) return;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setSegmentIndex(0);
    setIsRunning(false);
    setTimerCompleted(false);
    setSecondsLeft(activeTimeConfig.durationSec);
  }, [isOpen, stepIndex, warmupMode, effectiveFastTrack, activeTimeConfig.durationSec]);

  // Clean up any pending auto-advance timeout on unmount
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, []);

  const triggerStepTransition = useCallback((nextIdx, direction) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setSlideDir(direction);
    setTransitionState('entering');
    setStepIndex(nextIdx);
    requestAnimationFrame(() => {
      setTransitionState('idle');
    });
  }, []);

  const handleSelectWarmupMode = (nextMode) => {
    if (nextMode === warmupMode) return;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setWarmupMode(nextMode);
    saveWarmupModePreference(nextMode);
    setStepIndex(0);
    setSegmentIndex(0);
    setIsRunning(false);
    setTimerCompleted(false);
    setTransitionState('idle');
  };

  const handleToggleFastTrack = () => {
    setFastTrack((prev) => {
      const next = !prev;
      saveFastTrackPreference(next);
      return next;
    });
  };

  const handleNext = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (isLastStep) {
      soundManager.playRestComplete();
      onComplete();
      return;
    }
    soundManager.playSetLogged();
    triggerStepTransition(stepIndex + 1, 'next');
  }, [isLastStep, onComplete, stepIndex, triggerStepTransition]);

  const handleBack = useCallback(() => {
    if (isFirstStep) return;
    triggerStepTransition(stepIndex - 1, 'prev');
  }, [isFirstStep, stepIndex, triggerStepTransition]);

  const handleResetTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsRunning(false);
    setTimerCompleted(false);
    setSegmentIndex(0);
    setSecondsLeft(activeTimeConfig.durationSec);
  }, [activeTimeConfig.durationSec]);

  const handleToggleTimer = useCallback(() => {
    if (activeStep?.type !== 'time') return;
    if (timerCompleted) {
      // Restart from Segment 1
      setSegmentIndex(0);
      setSecondsLeft(activeTimeConfig.durationSec);
      setTimerCompleted(false);
      setIsRunning(true);
      soundManager.playCountdownBeep(true);
      return;
    }
    setIsRunning((prev) => {
      if (!prev) {
        soundManager.playCountdownBeep(false);
      }
      return !prev;
    });
  }, [activeStep?.type, activeTimeConfig.durationSec, timerCompleted]);

  // Countdown tick effect
  useEffect(() => {
    if (!isOpen || !isRunning || activeStep?.type !== 'time') return undefined;

    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) {
          const next = prev - 1;
          if (next <= 3 && next > 0) {
            soundManager.playCountdownBeep(false);
          }
          return next;
        }

        // Segment reached 0
        const totalSegments = activeTimeConfig.segments.length;
        if (segmentIndex + 1 < totalSegments) {
          // Advance smoothly to next side or round
          soundManager.playCountdownBeep(true);
          setSegmentIndex((s) => s + 1);
          return activeTimeConfig.durationSec;
        }

        // All rounds/sides for this movement finished
        setIsRunning(false);
        setTimerCompleted(true);
        soundManager.playRestComplete();

        if (!isLastStep) {
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            triggerStepTransition(stepIndex + 1, 'next');
          }, 950);
        }
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [
    isOpen,
    isRunning,
    activeStep?.type,
    activeTimeConfig.segments.length,
    activeTimeConfig.durationSec,
    segmentIndex,
    isLastStep,
    stepIndex,
    triggerStepTransition,
  ]);

  // Keyboard shortcuts (Esc to skip, Arrows to navigate, Space to toggle timer)
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onSkip();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handleBack();
      } else if (e.key === ' ' && activeStep?.type === 'time') {
        e.preventDefault();
        handleToggleTimer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onSkip, handleNext, handleBack, handleToggleTimer, activeStep?.type]);

  if (!isOpen || !activeStep) return null;

  const progressPct = ((stepIndex + 1) / steps.length) * 100;
  const estMinutes =
    warmupMode === 'dime'
      ? DIME_WARMUP_ROUTINE?.durationMinutes || 10
      : effectiveFastTrack
      ? universalWarmupData.fastTrackEstimatedMinutes || 5
      : universalWarmupData.estimatedMinutes || 10;

  // Displayed target values
  const displayedReps =
    effectiveFastTrack && activeStep.fastTrackReps
      ? activeStep.fastTrackReps
      : activeStep.reps;
  const displayedPrescription =
    effectiveFastTrack && activeStep.fastTrackPrescription
      ? activeStep.fastTrackPrescription
      : activeStep.prescription;
  const rampSteps = displayedPrescription
    ? displayedPrescription.split('→').map((part) => part.trim())
    : [];

  // Circular SVG timer math
  const svgRadius = 74;
  const svgCircumference = 2 * Math.PI * svgRadius;
  const durationBase = Math.max(1, activeTimeConfig.durationSec);
  const timerRatio = Math.max(0, Math.min(1, secondsLeft / durationBase));
  const strokeDashoffset = svgCircumference * (1 - timerRatio);
  const currentSegment = activeTimeConfig.segments[segmentIndex] || {
    round: 1,
    totalRounds: 1,
    side: null,
  };

  const cardMotionClass =
    transitionState === 'entering'
      ? slideDir === 'next'
        ? 'opacity-0 translate-x-3'
        : 'opacity-0 -translate-x-3'
      : 'opacity-100 translate-x-0';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        warmupMode === 'dime'
          ? 'Classic Military DIME Warm-Up'
          : 'Universal Tactical Warm-Up'
      }
      className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-md flex items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-xl bg-[#090b0d] sm:border sm:border-zinc-800 sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* TOP HEADER BAR */}
        <header className="px-4 sm:px-6 pt-4 pb-3.5 bg-[#0e1217] border-b border-zinc-800/90 space-y-3 shrink-0">
          {/* Row 1: Step Counter + Skip */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Flame className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs sm:text-sm font-mono font-bold text-white tabular-nums whitespace-nowrap">
                Step {stepIndex + 1} of {steps.length}
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                ~{estMinutes} min
              </span>
            </div>

            <button
              type="button"
              onClick={onSkip}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
              title="Skip warm-up and go straight to main workout"
            >
              <span>Skip</span>
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Row 2: Warm-Up Style Segmented Pill Toggle + Conditional 5-Min Fast Track */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Warm-Up Style"
              className="inline-flex items-center p-0.5 rounded-full bg-[#090b0d] border border-zinc-800 shrink-0"
            >
              <button
                type="button"
                aria-pressed={warmupMode === 'universal'}
                onClick={() => handleSelectWarmupMode('universal')}
                className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  warmupMode === 'universal'
                    ? 'bg-amber-400 text-[#090b0d] shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Universal
              </button>
              <button
                type="button"
                aria-pressed={warmupMode === 'dime'}
                onClick={() => handleSelectWarmupMode('dime')}
                className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  warmupMode === 'dime'
                    ? 'bg-amber-400 text-[#090b0d] shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Classic DIME
              </button>
            </div>

            {warmupMode === 'universal' && (
              <button
                type="button"
                aria-pressed={fastTrack}
                onClick={handleToggleFastTrack}
                className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  fastTrack
                    ? 'bg-amber-400 text-[#090b0d] border-amber-300 shadow-sm'
                    : 'bg-[#090b0d] text-zinc-300 border-zinc-700 hover:border-amber-400/60 hover:text-amber-300'
                }`}
                title="Cut warm-up durations and reps in half for a quick 5-minute ramp"
              >
                <Zap className={`w-3.5 h-3.5 shrink-0 ${fastTrack ? 'fill-current' : 'text-amber-400'}`} />
                <span>5-Min Fast Track</span>
              </button>
            )}
          </div>

          {/* Row 3: Progress Bar */}
          <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                isLastStep
                  ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                  : 'bg-amber-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Row 4: Clean Phase Indicator */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-amber-300 tracking-wide truncate">
              {activeStep.phaseLabel}
            </span>
            <span className="text-[11px] text-zinc-500 font-mono whitespace-nowrap">
              {modalityLabel} Session
            </span>
          </div>
        </header>

        {/* CENTER SINGLE-CARD FOCUS VIEW */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col justify-center">
          <div
            key={`${warmupMode}-${activeStep.id}-${effectiveFastTrack ? 'fast' : 'std'}`}
            className={`w-full bg-[#0e1217] border border-zinc-800/90 rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center space-y-6 transition-all duration-200 ${cardMotionClass}`}
          >
            {/* Movement Title + Optional Fallback Chip */}
            <div className="space-y-2.5 max-w-md">
              <h2 className="text-2xl sm:text-3xl font-black text-white font-athletic tracking-wide leading-tight text-balance">
                {activeStep.name}
              </h2>

              {activeStep.fallbackName && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-900/90 border border-zinc-700/80 text-xs text-zinc-300">
                  <span className="text-zinc-400">No band?</span>
                  <span className="font-semibold text-amber-300">
                    Use {activeStep.fallbackName}
                  </span>
                </div>
              )}
            </div>

            {/* DYNAMIC CENTER METRIC: CIRCULAR TIMER | REPS | RAMP-UP SETS */}
            {activeStep.type === 'time' && (
              <div className="flex flex-col items-center space-y-4 w-full">
                {/* Multi-round / Per-side context indicator */}
                {(activeTimeConfig.totalRounds > 1 || activeTimeConfig.perSide) && (
                  <div className="flex items-center justify-center gap-2 text-xs font-mono font-semibold text-zinc-300 tabular-nums">
                    {activeTimeConfig.totalRounds > 1 && (
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-amber-300">
                        Round {currentSegment.round} / {currentSegment.totalRounds}
                      </span>
                    )}
                    {currentSegment.side && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                        {currentSegment.side}
                      </span>
                    )}
                  </div>
                )}

                {/* Circular SVG Countdown Ring */}
                <div className="relative w-44 h-44 flex items-center justify-center">
                  <svg
                    className="w-44 h-44 -rotate-90"
                    viewBox="0 0 176 176"
                    aria-hidden="true"
                  >
                    <circle
                      cx="88"
                      cy="88"
                      r={svgRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="8"
                      className="text-zinc-800"
                    />
                    <circle
                      cx="88"
                      cy="88"
                      r={svgRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={svgCircumference}
                      strokeDashoffset={strokeDashoffset}
                      className={`transition-all duration-300 ${
                        timerCompleted
                          ? 'text-emerald-400'
                          : isRunning
                          ? 'text-amber-400'
                          : 'text-amber-500/75'
                      }`}
                    />
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    {timerCompleted ? (
                      <div className="flex flex-col items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-9 h-9" />
                        <span className="text-xs font-mono font-bold uppercase tracking-wider">
                          Complete
                        </span>
                      </div>
                    ) : (
                      <>
                        <span className="text-4xl font-black font-mono text-white tabular-nums tracking-tight">
                          {formatClock(secondsLeft)}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400 mt-1 tabular-nums">
                          {activeTimeConfig.perSide
                            ? `${activeTimeConfig.durationSec}s / side`
                            : `${activeTimeConfig.durationSec}s target`}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Start/Pause & Reset Timer Controls */}
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className={`min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-[0.98] ${
                      isRunning
                        ? 'bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-[#090b0d]'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <Pause className="w-4 h-4 fill-current" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>{timerCompleted ? 'Restart Timer' : 'Start Timer'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetTimer}
                    className="min-h-[44px] min-w-[44px] px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                    title="Reset countdown"
                    aria-label="Reset timer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            )}

            {activeStep.type === 'reps' && (
              <div className="py-4 px-6 w-full max-w-sm rounded-2xl bg-[#090b0d] border border-zinc-800/90 space-y-1.5">
                <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                  Target Reps
                </div>
                <div className="text-4xl sm:text-5xl font-black font-mono text-amber-400 tabular-nums tracking-tight">
                  {displayedReps}
                </div>
              </div>
            )}

            {activeStep.type === 'sets' && (
              <div className="py-4 px-4 sm:px-5 w-full rounded-2xl bg-[#090b0d] border border-zinc-800/90 space-y-3">
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                  <Timer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ramp-Up Scheme (No Logging Required)</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 font-mono tabular-nums">
                  {rampSteps.map((stepText, idx) => (
                    <React.Fragment key={stepText}>
                      <span className="px-3 py-2 rounded-xl bg-[#141a21] border border-amber-500/35 text-sm sm:text-base font-bold text-white">
                        {stepText}
                      </span>
                      {idx < rampSteps.length - 1 && (
                        <ArrowRight
                          aria-hidden="true"
                          className="w-4 h-4 text-amber-400 shrink-0"
                        />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* Single-Line Coaching Cue */}
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-md pt-2 border-t border-zinc-800/80">
              {activeStep.cue}
            </p>

            {/* Seamless handoff to existing optional ramp-up sets on Exercise 1 */}
            {isLastStep && isStrengthOrHypertrophy && (
              <p className="text-xs sm:text-sm font-medium text-emerald-300 max-w-md pt-1">
                General prep complete — next up: your optional ramp-up sets for Exercise 1.
              </p>
            )}
          </div>
        </main>

        {/* THUMB-FRIENDLY BOTTOM ACTION BAR */}
        <footer className="px-4 sm:px-6 py-4 bg-[#0e1217] border-t border-zinc-800/90 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              disabled={isFirstStep}
              aria-label="Previous movement"
              className="min-h-[52px] min-w-[52px] rounded-xl bg-[#090b0d] border border-zinc-800 hover:border-zinc-600 text-zinc-200 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleNext}
              className={`flex-1 min-h-[52px] px-5 rounded-xl font-athletic font-black text-sm sm:text-base uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 ${
                isLastStep
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-[#090b0d] focus-visible:ring-emerald-300 shadow-lg shadow-emerald-950/50'
                  : 'bg-amber-400 hover:bg-amber-300 text-[#090b0d] focus-visible:ring-amber-300'
              }`}
            >
              {isLastStep ? (
                <>
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>{isStrengthOrHypertrophy ? 'Go to Exercise 1' : 'Start Main Workout'}</span>
                </>
              ) : (
                <>
                  <span>Next Movement</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </>
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default GuidedWarmupModal;

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FastForward,
  Flame,
  Luggage,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react';
import { soundManager } from '../utils/audio';
import {
  WarmupModality,
  WarmupMode,
  MODALITY_DISPLAY_LABELS,
  getStoredWarmupModePreference,
  saveWarmupModePreference,
  getStoredBodyweightWarmupPreference,
  saveBodyweightWarmupPreference,
} from '../utils/warmupModality';

export interface GuidedWarmupMovement {
  id: string;
  name: string;
  prescription: string;
  cue: string;
  /** Default timer duration in seconds (undefined if rep-based only) */
  defaultTimerSec?: number;
  /** Quick duration presets shown inline (e.g. [20, 30]) */
  timerPresets?: number[];
  /** Equipment-free / travel alternative swapped in when Bodyweight / Travel mode is ON */
  bodyweightFallback?: {
    name: string;
    prescription?: string;
    cue: string;
    defaultTimerSec?: number;
    timerPresets?: number[];
  };
}

export interface GuidedWarmupSection {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  movements: GuidedWarmupMovement[];
}

/**
 * DIME Track (Dynamic, Isometric, Mobility, Explosive)
 * Strict exclusions enforced: zero burpees, zero jump rope.
 */
export const DIME_TRACK_SECTIONS: GuidedWarmupSection[] = [
  {
    id: 'dime-dynamic',
    badge: 'D',
    title: 'Dynamic',
    subtitle: '20–30s each · elevate pulse & joint range',
    movements: [
      {
        id: 'dime-arm-circles',
        name: 'Arm Circles',
        prescription: '20–30s',
        cue: 'Start tight, expand wide — switch forward to backward halfway.',
        defaultTimerSec: 20,
        timerPresets: [20, 30],
      },
      {
        id: 'dime-leg-swings',
        name: 'Leg Swings',
        prescription: '20–30s',
        cue: 'Front-to-back & side-to-side with tall posture; switch legs halfway.',
        defaultTimerSec: 20,
        timerPresets: [20, 30],
      },
      {
        id: 'dime-walking-lunges-twist',
        name: 'Walking Lunges w/ Twist',
        prescription: '20–30s',
        cue: 'Step long, drop back knee softly, rotate torso toward the lead knee.',
        defaultTimerSec: 30,
        timerPresets: [20, 30],
      },
      {
        id: 'dime-high-knees',
        name: 'High Knees',
        prescription: '20–30s',
        cue: 'Crisp knee drive with athletic arm swing and quiet foot strikes.',
        defaultTimerSec: 20,
        timerPresets: [20, 30],
      },
      {
        id: 'dime-butt-kicks',
        name: 'Butt Kicks',
        prescription: '20–30s',
        cue: 'Quick heel recovery under hips; stay tall and light on mid-foot.',
        defaultTimerSec: 20,
        timerPresets: [20, 30],
      },
    ],
  },
  {
    id: 'dime-isometric',
    badge: 'I',
    title: 'Isometric',
    subtitle: '20–30s each · lock in tendon & trunk stiffness',
    movements: [
      {
        id: 'dime-dead-hang',
        name: 'Dead Hang',
        prescription: '20–30s',
        cue: 'Pack shoulders slightly, decompress spine, grip hard through fingers.',
        defaultTimerSec: 25,
        timerPresets: [20, 30],
        bodyweightFallback: {
          name: 'Active Forearm Plank Hold',
          prescription: '20–30s',
          cue: 'Brace ribs down, squeeze glutes & quads hard, pull elbows toward toes.',
          defaultTimerSec: 25,
          timerPresets: [20, 30],
        },
      },
      {
        id: 'dime-wall-sit',
        name: 'Wall Sit',
        prescription: '20–30s',
        cue: 'Thighs parallel, flat back against wall, press evenly through whole foot.',
        defaultTimerSec: 30,
        timerPresets: [20, 30],
      },
      {
        id: 'dime-glute-bridge-hold',
        name: 'Glute Bridge Hold',
        prescription: '20–30s',
        cue: 'Drive through heels, lock ribs down, hold full glute squeeze at top.',
        defaultTimerSec: 25,
        timerPresets: [20, 30],
      },
    ],
  },
  {
    id: 'dime-mobility',
    badge: 'M',
    title: 'Mobility',
    subtitle: '5–8 reps/side · open hips, T-spine & ankles',
    movements: [
      {
        id: 'dime-wgs',
        name: "World's Greatest Stretch",
        prescription: '5–8 reps/side',
        cue: 'Deep lunge, drop inside elbow toward floor, rotate chest open to ceiling.',
      },
      {
        id: 'dime-thoracic-rotations',
        name: 'Thoracic Rotations',
        prescription: '5–8 reps/side',
        cue: 'Keep hips locked square; follow top hand with eyes through full rotation.',
      },
      {
        id: 'dime-90-90-hip-switches',
        name: '90/90 Hip Switches',
        prescription: '5–8 reps/side',
        cue: 'Sit tall and rotate both knees smoothly side-to-side under control.',
      },
      {
        id: 'dime-ankle-rocks',
        name: 'Ankle Rocks',
        prescription: '5–8 reps/side',
        cue: 'Keep heel glued flat while driving knee smoothly over middle toes.',
      },
    ],
  },
  {
    id: 'dime-explosive',
    badge: 'E',
    title: 'Explosive',
    subtitle: '2 × 5 crisp reps · full reset between reps',
    movements: [
      {
        id: 'dime-broad-jumps',
        name: 'Broad Jumps or Quick Step-Ups',
        prescription: '2 × 5 crisp reps',
        cue: 'Full reset each rep; stick soft athletic landings or snap up crisply onto a step.',
      },
      {
        id: 'dime-plyo-pushups',
        name: 'Plyo / Explosive Push-Ups',
        prescription: '2 × 5 crisp reps',
        cue: 'Controlled descent, explosive press off floor (or incline bench/wall); full reset.',
      },
    ],
  },
];

/**
 * UNIVERSAL Track (general readiness flow for any lifting/hybrid session)
 * Strict exclusions enforced: zero burpees, zero jump rope.
 */
export const UNIVERSAL_TRACK_SECTIONS: GuidedWarmupSection[] = [
  {
    id: 'univ-pulse-core',
    badge: '1',
    title: 'Pulse & Core',
    subtitle: '2 min · smooth core temp elevation',
    movements: [
      {
        id: 'univ-pulse-flow',
        name: 'Brisk March / Light Cardio',
        prescription: '2 min',
        cue: 'Easy nasal-breathing pace on bike/rower/incline walk or jumping-free dynamic flow (arm sweeps, torso twists, high-knee march).',
        defaultTimerSec: 120,
        timerPresets: [60, 120],
        bodyweightFallback: {
          name: 'Jumping-Free Dynamic Flow (Arm Sweeps, Torso Twists, High-Knee March)',
          prescription: '2 min',
          cue: 'Zero equipment, zero jumping: cycle 30s arm sweeps, 30s torso twists, and 60s brisk high-knee march.',
          defaultTimerSec: 120,
          timerPresets: [60, 120],
        },
      },
    ],
  },
  {
    id: 'univ-joint-prep',
    badge: '2',
    title: 'Joint Prep',
    subtitle: 'Controlled spine, hip & ankle prep',
    movements: [
      {
        id: 'univ-cat-cow',
        name: 'Cat-Cow',
        prescription: '6 reps',
        cue: 'Slow exhale rounding spine up; smooth inhale opening chest through.',
      },
      {
        id: 'univ-open-books',
        name: 'Thoracic Open-Books',
        prescription: '6/side',
        cue: 'Side-lying with knees pinned together; open top arm wide across chest.',
      },
      {
        id: 'univ-90-90-switches',
        name: '90/90 Hip Switches',
        prescription: '6/side',
        cue: 'Stay tall through trunk as both hips rotate cleanly side to side.',
      },
      {
        id: 'univ-ankle-rocks',
        name: 'Ankle Rocks',
        prescription: '8/side',
        cue: 'Heel stays planted flat while knee tracks smoothly past mid-toes.',
      },
    ],
  },
  {
    id: 'univ-activation',
    badge: '3',
    title: 'Activation',
    subtitle: 'Glutes, deep core & scapular control',
    movements: [
      {
        id: 'univ-glute-bridge',
        name: 'Glute Bridge Hold',
        prescription: '25s',
        cue: 'Drive heels into floor, tuck ribs down, squeeze glutes hard without arching lower back.',
        defaultTimerSec: 25,
        timerPresets: [20, 25, 30],
      },
      {
        id: 'univ-dead-bug',
        name: 'Dead Bug',
        prescription: '8/side',
        cue: 'Press low back gently into floor as opposite arm and leg extend long.',
      },
      {
        id: 'univ-scap-pushups',
        name: 'Band Pull-Aparts or Scapular Push-Ups',
        prescription: '10 reps',
        cue: 'Glide shoulder blades smoothly around ribcage with straight elbows; no shrugging.',
        bodyweightFallback: {
          name: 'Scapular Push-Ups',
          prescription: '10 reps',
          cue: 'High plank with locked elbows: protract & retract shoulder blades cleanly for 10 reps.',
        },
      },
    ],
  },
  {
    id: 'univ-pattern-primer',
    badge: '4',
    title: 'Pattern Primer',
    subtitle: '2 sets × 5 · groove crisp lifting mechanics',
    movements: [
      {
        id: 'univ-squat-hinge',
        name: 'Slow Tempo Bodyweight Squats or Hip Hinges',
        prescription: '2 × 5 reps',
        cue: '3-second controlled lowering, brief pause, crisp drive up to match your first lift.',
      },
      {
        id: 'univ-step-ups',
        name: 'Crisp Step-Ups',
        prescription: '2 × 5 reps/side',
        cue: 'Drive smoothly through lead heel to full hip lock; control the step down.',
      },
    ],
  },
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function getAllMovementIds(mode: WarmupMode): string[] {
  const sections = mode === 'dime' ? DIME_TRACK_SECTIONS : UNIVERSAL_TRACK_SECTIONS;
  return sections.flatMap((s) => s.movements.map((m) => m.id));
}

// ============================================================================
// SHARED INTERACTIVE BODY (Used by both GuidedWarmupCard and GuidedWarmupModal)
// ============================================================================

interface GuidedWarmupBodyProps {
  mode: WarmupMode;
  onModeChange: (next: WarmupMode) => void;
  bodyweightMode: boolean;
  onBodyweightModeChange: (next: boolean) => void;
  checkedIds: string[];
  onToggleChecked: (id: string) => void;
  onMarkAllDone: () => void;
  onResetChecks: () => void;
  compact?: boolean;
}

const GuidedWarmupBody: React.FC<GuidedWarmupBodyProps> = ({
  mode,
  onModeChange,
  bodyweightMode,
  onBodyweightModeChange,
  checkedIds,
  onToggleChecked,
  onMarkAllDone,
  onResetChecks,
  compact = false,
}) => {
  const sections = mode === 'dime' ? DIME_TRACK_SECTIONS : UNIVERSAL_TRACK_SECTIONS;
  const allIds = useMemo(() => getAllMovementIds(mode), [mode]);
  const doneCount = useMemo(
    () => allIds.filter((id) => checkedIds.includes(id)).length,
    [allIds, checkedIds]
  );
  const progressPct = allIds.length > 0 ? Math.round((doneCount / allIds.length) * 100) : 0;

  // Single active inline timer across rows so timers never collide
  const [activeTimerId, setActiveTimerId] = useState<string | null>(null);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [customDurationById, setCustomDurationById] = useState<Record<string, number>>({});

  // Pause timer cleanly when switching modes
  useEffect(() => {
    setIsTimerRunning(false);
    setActiveTimerId(null);
  }, [mode]);

  // Countdown tick
  useEffect(() => {
    if (!isTimerRunning || !activeTimerId) return undefined;
    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) {
          const next = prev - 1;
          if (next <= 3 && next > 0) {
            soundManager.playCountdownBeep(false);
          }
          return next;
        }
        setIsTimerRunning(false);
        soundManager.playRestComplete();
        // Auto-check the movement once its hold timer finishes
        if (!checkedIds.includes(activeTimerId)) {
          onToggleChecked(activeTimerId);
        }
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isTimerRunning, activeTimerId, checkedIds, onToggleChecked]);

  const handleSelectDuration = useCallback(
    (movementId: string, sec: number) => {
      setCustomDurationById((prev) => ({ ...prev, [movementId]: sec }));
      if (activeTimerId === movementId) {
        setSecondsLeft(sec);
        setIsTimerRunning(false);
      }
    },
    [activeTimerId]
  );

  const handleToggleRowTimer = useCallback(
    (movementId: string, targetSec: number) => {
      if (activeTimerId === movementId) {
        if (secondsLeft <= 0) {
          setSecondsLeft(targetSec);
          setIsTimerRunning(true);
          soundManager.playCountdownBeep(true);
          return;
        }
        setIsTimerRunning((running) => {
          if (!running) soundManager.playCountdownBeep(false);
          return !running;
        });
        return;
      }
      setActiveTimerId(movementId);
      setSecondsLeft(targetSec);
      setIsTimerRunning(true);
      soundManager.playCountdownBeep(true);
    },
    [activeTimerId, secondsLeft]
  );

  const handleResetRowTimer = useCallback((movementId: string, targetSec: number) => {
    setActiveTimerId(movementId);
    setSecondsLeft(targetSec);
    setIsTimerRunning(false);
  }, []);

  return (
    <div className="space-y-3.5">
      {/* Top Controls: Segmented Mode Pill (DIME | UNIVERSAL) + Bodyweight / Travel Fallback Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Warm-Up Mode"
          className="inline-flex items-center p-0.5 rounded-full bg-[#090b0d] border border-zinc-800 shrink-0"
        >
          <button
            type="button"
            aria-pressed={mode === 'dime'}
            onClick={() => onModeChange('dime')}
            className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-athletic font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              mode === 'dime'
                ? 'bg-amber-400 text-[#090b0d] shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            DIME
          </button>
          <button
            type="button"
            aria-pressed={mode === 'universal'}
            onClick={() => onModeChange('universal')}
            className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-athletic font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              mode === 'universal'
                ? 'bg-amber-400 text-[#090b0d] shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            UNIVERSAL
          </button>
        </div>

        {/* Instant Bodyweight / Travel Fallback Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={bodyweightMode}
          onClick={() => onBodyweightModeChange(!bodyweightMode)}
          className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 border whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            bodyweightMode
              ? 'bg-sky-500/15 text-sky-300 border-sky-400/50 shadow-sm'
              : 'bg-[#090b0d] text-zinc-300 border-zinc-700 hover:border-zinc-500 hover:text-white'
          }`}
          title="Swap equipment-based movements (dead hang, bands, cardio machines) for zero-equipment alternatives"
        >
          <Luggage className={`w-3.5 h-3.5 shrink-0 ${bodyweightMode ? 'text-sky-300' : 'text-zinc-400'}`} />
          <span>Bodyweight / Travel</span>
          <span
            className={`w-6 h-3.5 rounded-full relative transition-colors inline-flex items-center ${
              bodyweightMode ? 'bg-sky-400' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full bg-[#090b0d] transition-transform ${
                bodyweightMode ? 'translate-x-3' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Mode summary & progress bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-400">
            {mode === 'dime'
              ? 'Dynamic · Isometric · Mobility · Explosive'
              : 'General readiness flow for any lifting or hybrid session'}
            {bodyweightMode && (
              <span className="ml-1.5 text-sky-300 font-semibold">· Equipment-Free Active</span>
            )}
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono font-bold text-amber-400 tabular-nums">
              {doneCount}/{allIds.length} done
            </span>
            {doneCount < allIds.length ? (
              <button
                type="button"
                onClick={onMarkAllDone}
                className="text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer transition-colors"
              >
                Check all
              </button>
            ) : (
              <button
                type="button"
                onClick={onResetChecks}
                className="text-zinc-400 hover:text-zinc-200 font-semibold cursor-pointer transition-colors"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              doneCount === allIds.length && allIds.length > 0
                ? 'bg-emerald-400'
                : 'bg-amber-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Grouped Sections with Checkable Movements & Inline Countdown Timers */}
      <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
        {sections.map((section) => {
          const sectionDone = section.movements.filter((m) => checkedIds.includes(m.id)).length;
          const sectionComplete = sectionDone === section.movements.length;

          return (
            <div
              key={section.id}
              className="rounded-xl bg-[#090b0d] border border-zinc-800/90 overflow-hidden"
            >
              {/* Section Header */}
              <div className="px-3 py-2 bg-[#0e1217]/90 border-b border-zinc-800/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded text-[11px] font-mono font-black flex items-center justify-center shrink-0 ${
                      sectionComplete
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                    }`}
                  >
                    {section.badge}
                  </span>
                  <span className="text-xs font-athletic font-black uppercase tracking-wider text-white">
                    {section.title}
                  </span>
                  <span className="text-[11px] text-zinc-500 truncate hidden sm:inline">
                    · {section.subtitle}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                  {sectionDone}/{section.movements.length}
                </span>
              </div>

              {/* Section Movements */}
              <div className="divide-y divide-zinc-800/70">
                {section.movements.map((movement) => {
                  const isSwapped = Boolean(bodyweightMode && movement.bodyweightFallback);
                  const displayName = isSwapped
                    ? movement.bodyweightFallback!.name
                    : movement.name;
                  const displayPrescription = isSwapped
                    ? movement.bodyweightFallback!.prescription || movement.prescription
                    : movement.prescription;
                  const displayCue = isSwapped
                    ? movement.bodyweightFallback!.cue
                    : movement.cue;
                  const baseTimerSec = isSwapped
                    ? movement.bodyweightFallback!.defaultTimerSec ?? movement.defaultTimerSec
                    : movement.defaultTimerSec;
                  const presets = isSwapped
                    ? movement.bodyweightFallback!.timerPresets ?? movement.timerPresets
                    : movement.timerPresets;

                  const hasTimer = typeof baseTimerSec === 'number' && baseTimerSec > 0;
                  const selectedSec = hasTimer
                    ? customDurationById[movement.id] ?? baseTimerSec!
                    : 0;
                  const isThisActive = activeTimerId === movement.id;
                  const isThisRunning = isThisActive && isTimerRunning;
                  const shownSec = isThisActive ? secondsLeft : selectedSec;
                  const isChecked = checkedIds.includes(movement.id);

                  return (
                    <div
                      key={movement.id}
                      className={`px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                        isChecked ? 'bg-emerald-950/15' : 'hover:bg-zinc-900/40'
                      }`}
                    >
                      {/* Tap-friendly checkbox + movement details */}
                      <button
                        type="button"
                        onClick={() => onToggleChecked(movement.id)}
                        className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer group focus-visible:outline-none"
                        aria-pressed={isChecked}
                      >
                        <span
                          className={`w-5 h-5 rounded-md mt-0.5 flex items-center justify-center shrink-0 border transition-all ${
                            isChecked
                              ? 'bg-emerald-500 border-emerald-400 text-[#090b0d]'
                              : 'bg-[#0e1217] border-zinc-600 group-hover:border-amber-400 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs sm:text-sm font-semibold leading-snug ${
                                isChecked ? 'text-emerald-300 line-through opacity-80' : 'text-white'
                              }`}
                            >
                              {displayName}
                            </span>
                            {isSwapped && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-[10px] font-mono font-bold text-sky-300 uppercase tracking-wide whitespace-nowrap">
                                Travel Swap
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {displayCue}
                          </p>
                        </div>
                      </button>

                      {/* Right side: Target Prescription & Inline Countdown Timer */}
                      <div className="pl-7 sm:pl-0 flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        {!hasTimer ? (
                          <span className="px-2.5 py-1 rounded-lg bg-[#0e1217] border border-zinc-800 font-mono text-[11px] font-bold text-amber-400 tabular-nums whitespace-nowrap">
                            {displayPrescription}
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 bg-[#0e1217] border border-zinc-800 rounded-lg p-1">
                            {/* Preset duration pills (e.g. 20s / 30s) */}
                            {presets && presets.length > 1 && (
                              <div className="inline-flex items-center gap-0.5 pr-1 border-r border-zinc-800">
                                {presets.map((sec) => {
                                  const isSelected = selectedSec === sec;
                                  return (
                                    <button
                                      key={sec}
                                      type="button"
                                      onClick={() => handleSelectDuration(movement.id, sec)}
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-zinc-800 text-amber-300'
                                          : 'text-zinc-500 hover:text-zinc-300'
                                      }`}
                                      title={`Set timer to ${sec >= 60 ? `${sec / 60}m` : `${sec}s`}`}
                                    >
                                      {sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Countdown display + Start/Pause button */}
                            <button
                              type="button"
                              onClick={() => handleToggleRowTimer(movement.id, selectedSec)}
                              className={`min-h-[28px] px-2.5 py-1 rounded-md text-[11px] font-mono font-bold tabular-nums transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                                isThisRunning
                                  ? 'bg-amber-400 text-[#090b0d]'
                                  : isThisActive && shownSec === 0
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-zinc-700/80'
                              }`}
                              title={isThisRunning ? 'Pause hold timer' : 'Start hold timer'}
                            >
                              {isThisRunning ? (
                                <Pause className="w-3 h-3 fill-current shrink-0" />
                              ) : (
                                <Play className="w-3 h-3 fill-current shrink-0" />
                              )}
                              <span>{formatClock(shownSec)}</span>
                            </button>

                            {/* Reset timer icon when started */}
                            {isThisActive && shownSec !== selectedSec && (
                              <button
                                type="button"
                                onClick={() => handleResetRowTimer(movement.id, selectedSec)}
                                className="p-1 rounded text-zinc-400 hover:text-white transition-colors cursor-pointer"
                                aria-label={`Reset timer for ${displayName}`}
                                title="Reset timer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 1. COLLAPSIBLE INLINE CARD (Active Workout Preview & Before Exercise 01)
// ============================================================================

export interface GuidedWarmupCardProps {
  /** 'preview' renders seamlessly inside DashboardView schedule cards; 'session' renders right above Exercise 01 in ActiveWorkoutModal */
  variant?: 'preview' | 'session';
  modality?: WarmupModality;
  defaultExpanded?: boolean;
  /** Set false when rendered as a dedicated full stage (e.g. Step 00) */
  collapsible?: boolean;
  firstExerciseName?: string;
  completed?: boolean;
  skipped?: boolean;
  onComplete?: () => void;
  onSkip?: () => void;
  onRestore?: () => void;
  onOpenModal?: () => void;
}

export const GuidedWarmupCard: React.FC<GuidedWarmupCardProps> = ({
  variant = 'preview',
  modality = 'STRENGTH',
  defaultExpanded = false,
  collapsible = true,
  firstExerciseName,
  completed = false,
  skipped = false,
  onComplete,
  onSkip,
  onRestore,
  onOpenModal,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(collapsible ? defaultExpanded : true);
  const [mode, setMode] = useState<WarmupMode>(() => getStoredWarmupModePreference());
  const [bodyweightMode, setBodyweightMode] = useState<boolean>(() =>
    getStoredBodyweightWarmupPreference()
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [localSkipped, setLocalSkipped] = useState<boolean>(skipped);

  useEffect(() => {
    setLocalSkipped(skipped);
  }, [skipped]);

  const allModeIds = useMemo(() => getAllMovementIds(mode), [mode]);
  const doneCount = useMemo(
    () => allModeIds.filter((id) => checkedIds.includes(id)).length,
    [allModeIds, checkedIds]
  );
  const isCompleted = completed || (allModeIds.length > 0 && doneCount === allModeIds.length);
  const isSkipped = skipped || localSkipped;

  const handleModeChange = useCallback((next: WarmupMode) => {
    setMode(next);
    saveWarmupModePreference(next);
  }, []);

  const handleBodyweightChange = useCallback((next: boolean) => {
    setBodyweightMode(next);
    saveBodyweightWarmupPreference(next);
  }, []);

  const handleToggleChecked = useCallback(
    (id: string) => {
      setCheckedIds((prev) => {
        const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
        const nextDone = allModeIds.filter((mId) => next.includes(mId)).length;
        if (nextDone === allModeIds.length && allModeIds.length > 0) {
          onComplete?.();
        }
        return next;
      });
    },
    [allModeIds, onComplete]
  );

  const handleMarkAllDone = useCallback(() => {
    setCheckedIds((prev) => Array.from(new Set([...prev, ...allModeIds])));
    soundManager.playRestComplete();
    onComplete?.();
    if (collapsible && variant === 'session') {
      setIsExpanded(false);
    }
  }, [allModeIds, collapsible, onComplete, variant]);

  const handleResetChecks = useCallback(() => {
    setCheckedIds((prev) => prev.filter((id) => !allModeIds.includes(id)));
    onRestore?.();
  }, [allModeIds, onRestore]);

  const handleSkip = useCallback(() => {
    setLocalSkipped(true);
    setIsExpanded(false);
    onSkip?.();
  }, [onSkip]);

  const handleRestore = useCallback(() => {
    setLocalSkipped(false);
    onRestore?.();
  }, [onRestore]);

  const containerClass =
    variant === 'preview'
      ? 'px-4 sm:px-6 py-3.5 bg-[#0e1217] border-b border-[#222B3B]'
      : 'bg-[#0e1217] border border-zinc-800/90 rounded-2xl p-4 shadow-lg';

  if (isSkipped && collapsible) {
    return (
      <div
        className={
          variant === 'preview'
            ? 'px-4 sm:px-6 py-2.5 bg-[#0B0E14]/80 border-b border-[#1E2635] flex items-center justify-between gap-3'
            : 'bg-[#0e1217] border border-zinc-800/80 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3'
        }
      >
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="font-mono text-zinc-500 tabular-nums">00</span>
          <FastForward className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <span>Guided Warm-Up ({mode.toUpperCase()}) skipped for this session</span>
        </div>
        <button
          type="button"
          onClick={handleRestore}
          className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
        >
          Show Warm-Up
        </button>
      </div>
    );
  }

  return (
    <div className={containerClass}>
      {/* Collapsible Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            if (collapsible) setIsExpanded((prev) => !prev);
          }}
          className={`flex items-start gap-2.5 text-left min-w-0 flex-1 ${
            collapsible ? 'cursor-pointer group' : 'cursor-default'
          }`}
          aria-expanded={isExpanded}
        >
          <span className="font-mono text-xs text-amber-400 font-bold tabular-nums mt-0.5 shrink-0">
            00
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-athletic font-black uppercase tracking-wide text-white">
                <Flame
                  className={`w-4 h-4 shrink-0 ${
                    isCompleted ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                />
                <span>Guided Warm-Up</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300 uppercase tracking-wider">
                {mode === 'dime' ? 'DIME' : 'UNIVERSAL'}
              </span>
              {bodyweightMode && (
                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[10px] font-mono font-bold text-sky-300 uppercase tracking-wider">
                  Travel
                </span>
              )}
              {isCompleted && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Done</span>
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {doneCount}/{allModeIds.length} moves checked · {MODALITY_DISPLAY_LABELS[modality]} prep with inline hold timers
            </p>
          </div>
        </button>

        {/* Compact Action Controls */}
        <div className="flex flex-wrap items-center gap-2 pl-6 sm:pl-0 shrink-0">
          {collapsible && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-700/90 bg-[#090b0d] hover:border-amber-400/60 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>{isExpanded ? 'Collapse' : 'Expand Warm-Up'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
              )}
            </button>
          )}

          {onOpenModal && (
            <button
              type="button"
              onClick={onOpenModal}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#090b0d] text-xs font-athletic font-black uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Open full-screen Guided Warm-Up modal"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              <span>Modal View</span>
            </button>
          )}

          {collapsible && !isCompleted && (
            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:border-zinc-600 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              title="Skip warm-up for this session"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Interactive Body */}
      {isExpanded && (
        <div className="mt-3.5 pt-3.5 border-t border-zinc-800/90 space-y-3.5">
          <GuidedWarmupBody
            mode={mode}
            onModeChange={handleModeChange}
            bodyweightMode={bodyweightMode}
            onBodyweightModeChange={handleBodyweightChange}
            checkedIds={checkedIds}
            onToggleChecked={handleToggleChecked}
            onMarkAllDone={handleMarkAllDone}
            onResetChecks={handleResetChecks}
            compact
          />

          {/* Footer CTA inside live session */}
          {variant === 'session' && (
            <div className="pt-2 border-t border-zinc-800/80 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleSkip}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white text-xs font-bold uppercase tracking-wider font-athletic transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <FastForward className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  Skip {firstExerciseName ? `→ ${firstExerciseName}` : '→ Exercise 01'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleMarkAllDone}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090b0d] text-xs font-black uppercase tracking-wider font-athletic transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-md"
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>
                  Complete Warm-Up {firstExerciseName ? `→ ${firstExerciseName}` : '→ Exercise 01'}
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. FULL MODAL VERSION (GuidedWarmupModal)
// ============================================================================

export interface GuidedWarmupModalProps {
  isOpen: boolean;
  modality?: WarmupModality;
  firstExerciseName?: string;
  onComplete: () => void;
  onSkip: () => void;
}

export const GuidedWarmupModal: React.FC<GuidedWarmupModalProps> = ({
  isOpen,
  modality = 'STRENGTH',
  firstExerciseName,
  onComplete,
  onSkip,
}) => {
  const [mode, setMode] = useState<WarmupMode>(() => getStoredWarmupModePreference());
  const [bodyweightMode, setBodyweightMode] = useState<boolean>(() =>
    getStoredBodyweightWarmupPreference()
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setMode(getStoredWarmupModePreference());
    setBodyweightMode(getStoredBodyweightWarmupPreference());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onSkip]);

  const allModeIds = useMemo(() => getAllMovementIds(mode), [mode]);
  const doneCount = useMemo(
    () => allModeIds.filter((id) => checkedIds.includes(id)).length,
    [allModeIds, checkedIds]
  );

  const handleModeChange = useCallback((next: WarmupMode) => {
    setMode(next);
    saveWarmupModePreference(next);
  }, []);

  const handleBodyweightChange = useCallback((next: boolean) => {
    setBodyweightMode(next);
    saveBodyweightWarmupPreference(next);
  }, []);

  const handleToggleChecked = useCallback((id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleMarkAllDone = useCallback(() => {
    setCheckedIds((prev) => Array.from(new Set([...prev, ...allModeIds])));
    soundManager.playRestComplete();
  }, [allModeIds]);

  const handleResetChecks = useCallback(() => {
    setCheckedIds((prev) => prev.filter((id) => !allModeIds.includes(id)));
  }, [allModeIds]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guided Warm-Up"
      className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-md flex items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-2xl bg-[#090b0d] sm:border sm:border-zinc-800 sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <header className="px-4 sm:px-6 py-4 bg-[#0e1217] border-b border-zinc-800/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black font-athletic uppercase tracking-wide text-white truncate">
                Guided Warm-Up
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate">
                {MODALITY_DISPLAY_LABELS[modality]} Session · {doneCount}/{allModeIds.length} checked · Zero log impact
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkip}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
            title="Close warm-up"
          >
            <span>Close</span>
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable Interactive Warm-Up Body */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5">
          <GuidedWarmupBody
            mode={mode}
            onModeChange={handleModeChange}
            bodyweightMode={bodyweightMode}
            onBodyweightModeChange={handleBodyweightChange}
            checkedIds={checkedIds}
            onToggleChecked={handleToggleChecked}
            onMarkAllDone={handleMarkAllDone}
            onResetChecks={handleResetChecks}
          />
        </main>

        {/* Modal Footer */}
        <footer className="px-4 sm:px-6 py-4 bg-[#0e1217] border-t border-zinc-800/90 flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onSkip}
            className="w-full sm:w-auto min-h-[46px] px-4 rounded-xl bg-[#090b0d] border border-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white text-xs font-athletic font-bold uppercase tracking-wider transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <FastForward className="w-4 h-4 text-amber-400" />
            <span>Skip Warm-Up</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playRestComplete();
              onComplete();
            }}
            className="w-full sm:flex-1 min-h-[46px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090b0d] font-athletic font-black text-sm uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {firstExerciseName
                ? `Start Exercise 01: ${firstExerciseName}`
                : 'Complete Warm-Up & Start Workout'}
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
};

export default GuidedWarmupModal;

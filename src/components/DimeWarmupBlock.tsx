import React, { useState, useEffect } from 'react';
import {
  Flame,
  Check,
  CheckCircle2,
  FastForward,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Timer,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { INITIAL_WARMUPS } from '../data/initialData';
import { soundManager } from '../utils/audio';

export type DimeWarmupStatus = 'pending' | 'completed' | 'skipped';

interface DimeWarmupBlockProps {
  mode: 'live_session' | 'inline_row';
  status: DimeWarmupStatus;
  completedStepIds: string[];
  onToggleStep: (stepId: string) => void;
  onCompleteAll: () => void;
  onSkip: () => void;
  onRestore?: () => void;
  firstExerciseName?: string;
}

export const DIME_WARMUP_ROUTINE =
  INITIAL_WARMUPS.find((w) => w.id === 'warmup-dime-mandatory') || INITIAL_WARMUPS[0];

export const DimeWarmupBlock: React.FC<DimeWarmupBlockProps> = ({
  mode,
  status,
  completedStepIds,
  onToggleStep,
  onCompleteAll,
  onSkip,
  onRestore,
  firstExerciseName,
}) => {
  const steps = DIME_WARMUP_ROUTINE.steps;
  const totalSteps = steps.length;
  const doneCount = completedStepIds.length;

  // Inline checklist expansion state (for inline_row mode)
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // Built-in countdown timer (supports 10-min full warmup clock or 20s Side Plank timer)
  const [timerSeconds, setTimerSeconds] = useState<number>(600);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerLabel, setTimerLabel] = useState<string>('10:00 DIME Clock');

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          soundManager.playRestComplete();
          return 0;
        }
        if (prev <= 4) {
          soundManager.playCountdownBeep(prev === 2);
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const startPresetTimer = (seconds: number, label: string) => {
    setTimerSeconds(seconds);
    setTimerLabel(label);
    setTimerRunning(true);
    soundManager.playCountdownBeep(true);
  };

  // ============================================================================
  // MODE 1: INLINE ROW (Used at the start of every workout in DashboardView & Single-Day)
  // ============================================================================
  if (mode === 'inline_row') {
    if (status === 'skipped') {
      return (
        <div className="px-4 sm:px-6 py-2.5 bg-[#0B0E14]/80 border-b border-[#1E2635] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-400">
            <span className="font-mono text-xs text-slate-500 tabular-nums">00</span>
            <FastForward className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>10-Minute DIME Warm-Up skipped for this session</span>
          </div>
          {onRestore && (
            <button
              type="button"
              onClick={onRestore}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Include Warm-Up
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="px-4 sm:px-6 py-4 bg-amber-500/[0.03] border-b border-[#1E2635] flex flex-col gap-3 transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-xs text-amber-400 font-bold tabular-nums shrink-0">
                00
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Pre-Session Protocol</span>
              </span>
              {status === 'completed' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Completed</span>
                </span>
              )}
            </div>

            <div className="pl-6">
              <h4 className="text-sm sm:text-base font-semibold text-white">
                Recommended 10-Minute DIME Warm-Up
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                9 dynamic movements ({doneCount}/{totalSteps} checked) · Primes hips, knees, core &amp; CNS before Exercise 01
              </p>
            </div>
          </div>

          <div className="pl-6 md:pl-0 flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#262F40] bg-[#0B0E14] hover:border-amber-400/50 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <span>{isExpanded ? 'Hide 9 Moves' : `View 9 Moves (${doneCount}/${totalSteps})`}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-amber-400" />
              )}
            </button>

            {status !== 'completed' ? (
              <button
                type="button"
                onClick={onCompleteAll}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Mark Done</span>
              </button>
            ) : (
              onRestore && (
                <button
                  type="button"
                  onClick={onRestore}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#262F40] text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  Reset
                </button>
              )
            )}

            <button
              type="button"
              onClick={onSkip}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#262F40] hover:border-slate-500 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer flex items-center gap-1.5"
              title="Skip DIME warm-up for this workout"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip Warm-Up</span>
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="ml-0 sm:ml-6 mt-1 rounded-xl bg-[#0B0E14] border border-[#262F40] p-3.5 space-y-3">
            {/* Compact Timer Bar inside Expanded Inline Checklist */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1E2635]">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-mono font-bold text-white tabular-nums">
                  {formatClock(timerSeconds)}
                </span>
                <span className="text-[11px] text-slate-400">({timerLabel})</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-[#0B0E14] text-xs font-bold cursor-pointer flex items-center gap-1"
                >
                  {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{timerRunning ? 'Pause' : 'Start'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startPresetTimer(20, '20s Side Plank Hold')}
                  className="px-2.5 py-1 rounded-md border border-[#262F40] hover:border-amber-400/50 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  20s Plank Timer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSeconds(600);
                    setTimerLabel('10:00 DIME Clock');
                  }}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  title="Reset 10:00 timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {steps.map((step) => {
                const isChecked = completedStepIds.includes(step.id);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => onToggleStep(step.id)}
                    className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-start gap-2.5 ${
                      isChecked
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#11161F] border-[#222B3B] hover:border-amber-400/40 text-slate-200'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                        isChecked
                          ? 'bg-emerald-500 border-emerald-400 text-[#0B0E14]'
                          : 'border-slate-600 bg-[#0B0E14]'
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {step.name}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-amber-400 shrink-0 tabular-nums">
                          {step.repsText}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {step.cues[0]}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MODE 2: LIVE SESSION STAGE (Used inside ActiveWorkoutModal as Step 0)
  // ============================================================================
  return (
    <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5">
      {/* Header Card with 1-Tap Skip & Complete Actions */}
      <div className="bg-[#0e1217] border border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 font-athletic font-bold uppercase tracking-wider text-[10px]">
                Step 00 · Pre-Workout Warm-Up
              </span>
              <span className="text-zinc-300 font-bold">10 Mins</span>
              <span className="text-zinc-600">·</span>
              <span className="text-amber-400 font-bold tabular-nums">
                {doneCount}/{totalSteps} Movements Completed
              </span>
            </div>

            <h3 className="text-xl sm:text-2xl font-black text-white font-athletic tracking-wide uppercase">
              Recommended 10-Minute DIME Warm-Up
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
              Complete 1 crisp circuit of these 9 Dynamic Integrated Movement Enhancement (DIME) drills to lubricate joints and prime your CNS before lifting or running—or skip straight to Exercise 1 anytime.
            </p>
          </div>

          {/* 1-Tap Skip or Complete Buttons in Header */}
          <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
            <button
              type="button"
              onClick={onSkip}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 hover:border-amber-500/50 text-xs font-bold uppercase tracking-wider font-athletic transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
              title="Skip the DIME warm-up and start Exercise 1 immediately"
            >
              <FastForward className="w-3.5 h-3.5 text-amber-400" />
              <span>Skip Warm-Up</span>
            </button>

            <button
              type="button"
              onClick={onCompleteAll}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-wider font-athletic transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>Complete &amp; Start Workout</span>
            </button>
          </div>
        </div>

        {/* Built-in 10:00 Warm-Up Clock & 20s Side Plank Timer */}
        <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="px-3 py-1.5 rounded-xl bg-[#090b0d] border border-zinc-800 flex items-center gap-2">
              <Timer className="w-4 h-4 text-amber-400" />
              <span className="font-mono text-base font-black text-white tabular-nums">
                {formatClock(timerSeconds)}
              </span>
              <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
                ({timerLabel})
              </span>
            </div>

            <button
              type="button"
              onClick={() => setTimerRunning((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider font-athletic cursor-pointer flex items-center gap-1.5"
            >
              {timerRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Clock</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => startPresetTimer(20, '20s Side Plank')}
              className="px-2.5 py-1.5 rounded-xl bg-[#090b0d] hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-amber-300 cursor-pointer"
            >
              20s Side Plank Timer
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setTimerSeconds(600);
                setTimerLabel('10:00 DIME Clock');
              }}
              className="p-1.5 rounded-xl bg-[#090b0d] hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              title="Reset 10:00 clock"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 9-Movement Interactive DIME Checklist */}
      <div className="bg-[#0e1217] border border-zinc-800 rounded-2xl divide-y divide-zinc-800/80 overflow-hidden shadow-lg">
        {steps.map((step) => {
          const isDone = completedStepIds.includes(step.id);
          return (
            <div
              key={step.id}
              onClick={() => onToggleStep(step.id)}
              className={`p-3.5 sm:p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                isDone ? 'bg-emerald-950/20' : 'hover:bg-zinc-900/60'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  aria-label={`Mark ${step.name} complete`}
                  className={`w-6 h-6 rounded-lg mt-0.5 flex items-center justify-center shrink-0 border transition-all cursor-pointer ${
                    isDone
                      ? 'bg-emerald-500 border-emerald-400 text-black'
                      : 'bg-[#090b0d] border-zinc-700 text-transparent hover:border-amber-400'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4
                      className={`text-sm sm:text-base font-bold font-athletic ${
                        isDone ? 'text-emerald-300 line-through' : 'text-white'
                      }`}
                    >
                      {step.name}
                    </h4>
                    <span className="text-[11px] font-mono text-zinc-400">
                      · {step.targetArea}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {step.cues.join(' ')}
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-end gap-1.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#090b0d] border border-zinc-800 font-mono text-xs font-bold text-amber-400 tabular-nums whitespace-nowrap">
                  {step.repsText}
                </span>
                {step.id.includes('plank') && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startPresetTimer(20, '20s Side Plank');
                    }}
                    className="text-[11px] font-mono text-amber-300 hover:text-amber-200 underline cursor-pointer"
                  >
                    Start 20s Timer
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Action Bar: Skip Warm-Up or Complete & Proceed to Exercise 1 */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onSkip}
          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 text-xs font-bold uppercase tracking-wider font-athletic transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <FastForward className="w-4 h-4 text-amber-400" />
          <span>
            Skip Warm-Up {firstExerciseName ? `→ ${firstExerciseName}` : '→ Start Exercise 1'}
          </span>
        </button>

        <button
          type="button"
          onClick={onCompleteAll}
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider font-athletic shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4 stroke-[3]" />
          <span>
            Complete Warm-Up {firstExerciseName ? `→ ${firstExerciseName}` : '→ Start Exercise 1'}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default DimeWarmupBlock;

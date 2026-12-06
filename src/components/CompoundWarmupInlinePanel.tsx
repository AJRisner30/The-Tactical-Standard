import React, { useState, useEffect, useMemo } from 'react';
import { Flame, Check, Minus, Plus, X } from 'lucide-react';
import {
  calculateCompoundWarmupRamp,
  getSuggestedDefaultGoalWeight,
} from '../utils/compoundWarmup';

interface CompoundWarmupInlinePanelProps {
  exerciseName: string;
  initialGoalWeightLbs?: number;
  prescribedWeightLbs?: number;
  benchmarkWeightLbs?: number;
  onClose?: () => void;
  onApplyGoalToWorkingSets?: (goalWeightLbs: number) => void;
  compact?: boolean;
}

export const CompoundWarmupInlinePanel: React.FC<CompoundWarmupInlinePanelProps> = ({
  exerciseName,
  initialGoalWeightLbs,
  prescribedWeightLbs,
  benchmarkWeightLbs,
  onClose,
  onApplyGoalToWorkingSets,
  compact = false,
}) => {
  const defaultGoal = useMemo(
    () =>
      initialGoalWeightLbs && initialGoalWeightLbs > 0
        ? initialGoalWeightLbs
        : getSuggestedDefaultGoalWeight(exerciseName, prescribedWeightLbs, benchmarkWeightLbs),
    [exerciseName, initialGoalWeightLbs, prescribedWeightLbs, benchmarkWeightLbs]
  );

  const [goalWeightInput, setGoalWeightInput] = useState<string>(String(defaultGoal));
  const [completedWarmupSets, setCompletedWarmupSets] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (initialGoalWeightLbs && initialGoalWeightLbs > 0) {
      setGoalWeightInput(String(initialGoalWeightLbs));
    }
  }, [initialGoalWeightLbs]);

  const numericGoal = useMemo(() => {
    const parsed = parseFloat(goalWeightInput);
    if (!isNaN(parsed) && parsed >= 10) return Math.round(parsed);
    return defaultGoal;
  }, [goalWeightInput, defaultGoal]);

  const warmupPlan = useMemo(
    () => calculateCompoundWarmupRamp(numericGoal, exerciseName),
    [numericGoal, exerciseName]
  );

  const adjustGoalWeight = (delta: number) => {
    const next = Math.max(10, numericGoal + delta);
    setGoalWeightInput(String(next));
  };

  const toggleWarmupSetDone = (setNum: number) => {
    setCompletedWarmupSets((prev) => ({
      ...prev,
      [setNum]: !prev[setNum],
    }));
  };

  return (
    <div
      className={`rounded-xl bg-[#0B0E14] border border-amber-500/30 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-2.5`}
    >
      {/* Top Bar: Title + Editable Goal Working Weight Input + Optional Apply / Close */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-amber-300 tracking-wide uppercase">
            Optional Compound Warm-Up Ramp
          </span>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            · CNS Potentiation (Zero Pre-Exhaustion)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="text-[11px] text-slate-400 font-medium mr-0.5">
            Goal Weight:
          </label>
          <div className="inline-flex items-center rounded-lg bg-[#11161F] border border-[#262F40] p-0.5">
            <button
              type="button"
              onClick={() => adjustGoalWeight(-5)}
              aria-label="Decrease goal weight by 5 lbs"
              className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#1C2333] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="number"
              min="10"
              step="5"
              value={goalWeightInput}
              onChange={(e) => setGoalWeightInput(e.target.value)}
              aria-label={`Goal working weight in lbs for ${exerciseName}`}
              className="w-14 text-center bg-transparent text-xs font-mono font-bold text-white tabular-nums focus:outline-none"
            />
            <span className="text-[10px] font-mono text-slate-400 pr-1">lb</span>
            <button
              type="button"
              onClick={() => adjustGoalWeight(5)}
              aria-label="Increase goal weight by 5 lbs"
              className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#1C2333] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {onApplyGoalToWorkingSets && (
            <button
              type="button"
              onClick={() => onApplyGoalToWorkingSets(numericGoal)}
              className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Apply this goal weight to your working sets"
            >
              Use {numericGoal} lb for Work Sets
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close warm-up ramp"
              className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Ramp Sets Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {warmupPlan.sets.map((wSet) => {
          const isDone = Boolean(completedWarmupSets[wSet.setNumber]);
          return (
            <button
              key={wSet.setNumber}
              type="button"
              onClick={() => toggleWarmupSetDone(wSet.setNumber)}
              className={`text-left rounded-lg border px-3 py-2 transition-all cursor-pointer flex items-center justify-between gap-2 ${
                isDone
                  ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                  : 'bg-[#11161F] border-[#222B3B] hover:border-amber-400/40 text-slate-200'
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 tabular-nums">
                    W{wSet.setNumber}
                  </span>
                  <span className="text-[11px] font-medium text-slate-400 truncate">
                    {wSet.label}
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-mono font-bold text-white tabular-nums">
                  {wSet.weightLbs} lb{' '}
                  <span className="text-amber-300 font-semibold">× {wSet.reps}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums truncate">
                  {wSet.plateLoadingNote ? `${wSet.plateLoadingNote} · ` : ''}
                  {wSet.restSeconds}s rest
                </div>
              </div>

              <div
                className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  isDone
                    ? 'bg-emerald-500 border-emerald-400 text-[#0B0E14]'
                    : 'border-slate-700 bg-[#0B0E14] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

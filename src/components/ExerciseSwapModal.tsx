import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useMasterProfile } from '../context/MasterProfileContext';
import { ExerciseSwapReason, ExerciseTargetType } from '../types/programFamilies';

export interface OriginalExerciseForSwap {
  name: string;
  movementPattern: string;
  targetType: ExerciseTargetType;
  targetValue: string;
  restSeconds: number;
}

export interface SwappedExerciseSuggestion {
  name: string;
  movementPattern: string;
  targetType: ExerciseTargetType;
  targetValue: string;
  restSeconds: number;
  rationale: string;
  coachingCue: string;
}

interface ExerciseSwapModalProps {
  isOpen: boolean;
  originalExercise: OriginalExerciseForSwap | null;
  onClose: () => void;
  onApplySwap: (replacement: SwappedExerciseSuggestion) => void;
}

const SWAP_REASONS: Array<{ value: ExerciseSwapReason; description: string }> = [
  {
    value: 'Equipment unavailable',
    description: 'Gym station taken or missing dumbbells, cables, or rack',
  },
  {
    value: 'Discomfort / injury',
    description: 'Joint irritation or soreness requiring a safer variation',
  },
  {
    value: 'Shorter on time',
    description: 'Need a faster-setup or more time-efficient alternative',
  },
];

export const ExerciseSwapModal: React.FC<ExerciseSwapModalProps> = ({
  isOpen,
  originalExercise,
  onClose,
  onApplySwap,
}) => {
  const { profile } = useMasterProfile();
  const [reason, setReason] = useState<ExerciseSwapReason>('Equipment unavailable');
  const [optionalNote, setOptionalNote] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<SwappedExerciseSuggestion | null>(null);

  if (!isOpen || !originalExercise) return null;

  const handleRequestSwap = async () => {
    setIsLoading(true);
    setError(null);
    setSuggestion(null);

    const payload = JSON.stringify({
      track: profile.track,
      level: profile.level,
      militaryBranch: profile.track === 'military' ? profile.militaryBranch : undefined,
      originalExercise: {
        name: originalExercise.name,
        movementPattern: originalExercise.movementPattern,
        targetType: originalExercise.targetType,
        targetValue: originalExercise.targetValue,
        restSeconds: originalExercise.restSeconds,
      },
      reason,
      optionalNote: optionalNote.trim() || undefined,
    });

    const endpoints = ['/api/exercise-swap', '/api/gemini/exercise-swap'];

    try {
      let lastErrorMessage = 'Failed to fetch an exercise swap.';

      for (const endpoint of endpoints) {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: payload,
        });

        const rawText = await response.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }

        if (response.ok && data?.replacement) {
          setSuggestion(data.replacement as SwappedExerciseSuggestion);
          return;
        }

        if (data?.error) {
          lastErrorMessage = data.error;
          break;
        }

        const isHtmlFallback =
          rawText.trim().startsWith('<') ||
          (response.headers.get('content-type') || '').includes('text/html');
        if (isHtmlFallback) {
          lastErrorMessage =
            'The exercise swap API is temporarily unavailable on this host. Refresh the page and try again.';
          continue;
        }

        lastErrorMessage = `Swap request failed (HTTP ${response.status}). Please try again.`;
        break;
      }

      throw new Error(lastErrorMessage);
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the swap service right now.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmApply = () => {
    if (!suggestion) return;
    onApplySwap(suggestion);
    setSuggestion(null);
    setOptionalNote('');
    setError(null);
    onClose();
  };

  const handleDismiss = () => {
    setSuggestion(null);
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Swap Exercise"
    >
      <div className="w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3 bg-zinc-900/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Swap Exercise (This Session Only)
              </h3>
              <p className="text-xs text-zinc-400 truncate">
                Replacing: <span className="text-zinc-200 font-semibold">{originalExercise.name}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Close swap modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Original Exercise Context */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-300">
            <span className="uppercase text-amber-400 font-bold">{originalExercise.movementPattern}</span>
            <span className="text-zinc-600">•</span>
            <span>
              Target: {originalExercise.targetValue} ({originalExercise.targetType})
            </span>
            <span className="text-zinc-600">•</span>
            <span>Rest: {originalExercise.restSeconds}s</span>
          </div>

          {/* Reason Picker */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Why are you swapping?
            </p>
            <div className="space-y-2">
              {SWAP_REASONS.map((option) => {
                const active = reason === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setReason(option.value)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{option.value}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">{option.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="exercise-swap-note"
              className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5"
            >
              Optional Note (Equipment available or area to avoid)
            </label>
            <textarea
              id="exercise-swap-note"
              rows={2}
              value={optionalNote}
              onChange={(e) => setOptionalNote(e.target.value)}
              placeholder='e.g. "Only have 35 lb dumbbells" or "Left shoulder clicks overhead"'
              className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none resize-none"
            />
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Suggested Replacement Preview */}
          {suggestion && (
            <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                  Recommended Replacement
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                  {suggestion.movementPattern}
                </span>
              </div>
              <div className="text-base font-black text-white">{suggestion.name}</div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-300">
                <span>Target: {suggestion.targetValue}</span>
                <span className="text-zinc-600">•</span>
                <span>Rest: {suggestion.restSeconds}s</span>
              </div>
              {suggestion.rationale && (
                <p className="text-xs text-zinc-300 leading-relaxed">{suggestion.rationale}</p>
              )}
              {suggestion.coachingCue && (
                <p className="text-[11px] text-emerald-300 bg-zinc-950/60 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                  <span className="font-bold">Cue:</span> {suggestion.coachingCue}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-zinc-800 bg-zinc-900/50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <p className="text-[10px] text-zinc-500">
            Session-only change — saved program templates are never modified.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {!suggestion ? (
              <button
                type="button"
                disabled={isLoading}
                onClick={handleRequestSwap}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-zinc-950 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Finding Swap...
                  </>
                ) : (
                  <>
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Find Replacement
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleRequestSwap}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  Another
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  Apply to Workout
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

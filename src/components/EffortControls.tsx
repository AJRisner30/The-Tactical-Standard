import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import {
  EFFORT_TIERS,
  EFFORT_TIER_META,
  EffortTier,
  effortTierToRpe,
  getEffortMeta,
  rpeToEffortTier,
} from '../utils/effortScale';

interface EffortBadgeProps {
  rpe?: number | null;
  tier?: EffortTier;
  fallback?: EffortTier;
  prefix?: string;
  size?: 'xs' | 'sm';
  className?: string;
}

/**
 * Read-only tier-colored pill displaying ONLY EASY / MOD / HARD / MAX.
 */
export const EffortBadge: React.FC<EffortBadgeProps> = ({
  rpe,
  tier,
  fallback = 'HARD' as EffortTier,
  prefix,
  size = 'xs',
  className = '',
}) => {
  const meta = getEffortMeta(tier ?? rpe, fallback);
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[11px] font-bold tracking-wider'
      : 'px-1.5 py-0.5 text-[10px] font-bold tracking-wider';

  return (
    <span
      title={`${meta.label} — ${meta.hint}`}
      className={`inline-flex items-center gap-1 rounded border font-mono uppercase whitespace-nowrap ${sizeClass} ${meta.pillClass} ${className}`}
    >
      {prefix ? <span className="opacity-80 font-semibold">{prefix}</span> : null}
      <span>{meta.label}</span>
    </span>
  );
};

interface EffortInfoButtonProps {
  /** Align popover relative to button */
  align?: 'left' | 'right' | 'center';
  className?: string;
  label?: string;
}

/**
 * Small "?" info button that opens a slim plain-English 4-tier effort legend popup.
 */
export const EffortInfoButton: React.FC<EffortInfoButtonProps> = ({
  align = 'right',
  className = '',
  label,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'center'
      ? 'left-1/2 -translate-x-1/2'
      : 'right-0';

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label="Effort scale guide"
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-full text-zinc-400 hover:text-amber-300 transition-colors focus:outline-none focus:ring-1 focus:ring-amber-500/60"
      >
        {label ? <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span> : null}
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-50 w-64 sm:w-72 rounded-xl border border-zinc-700 bg-zinc-950/98 backdrop-blur-md p-3 shadow-2xl text-left normal-case tracking-normal ${alignClass}`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-zinc-800">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-300">
              Effort Scale Guide
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close effort guide"
              className="text-zinc-500 hover:text-zinc-200 p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {EFFORT_TIERS.map((tier) => {
              const meta = EFFORT_TIER_META[tier];
              return (
                <div key={tier} className="flex items-start gap-2 text-[11px] leading-snug">
                  <span
                    className={`shrink-0 w-12 text-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${meta.pillClass}`}
                  >
                    {meta.label}
                  </span>
                  <span className="text-zinc-300 pt-0.5">{meta.legend}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface EffortSelectorPillProps {
  /** Current internal numeric RPE value for this set */
  value?: number | null;
  /** Fallback target numeric RPE if set hasn't been overridden yet */
  targetRpe?: number | null;
  /** When true, selecting HARD stores 9 instead of 8.5 for top-set load calculations */
  isTopSet?: boolean;
  /** Callback receives the mapped numeric RPE (and selected tier) */
  onChange: (mappedRpe: number, tier: EffortTier) => void;
  disabled?: boolean;
  compact?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

/**
 * Compact, thumb-friendly per-set effort pill.
 * Displays the current tier (EASY / MOD / HARD / MAX) and opens a slim
 * inline horizontal popover with the 4 options on tap.
 */
export const EffortSelectorPill: React.FC<EffortSelectorPillProps> = ({
  value,
  targetRpe = 8,
  isTopSet = false,
  onChange,
  disabled = false,
  compact = false,
  align = 'right',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const effectiveRpe = value && value > 0 ? value : targetRpe ?? 8;
  const currentTier = rpeToEffortTier(effectiveRpe);
  const currentMeta = EFFORT_TIER_META[currentTier];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = (tier: EffortTier) => {
    const numericRpe = effortTierToRpe(tier, isTopSet);
    onChange(numericRpe, tier);
    setOpen(false);
  };

  const popoverAlign =
    align === 'left'
      ? 'left-0'
      : align === 'center'
      ? 'left-1/2 -translate-x-1/2'
      : 'right-0';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        aria-label={`Set effort: ${currentMeta.label}`}
        aria-expanded={open}
        title={`${currentMeta.label} — ${currentMeta.hint}`}
        className={`w-full inline-flex items-center justify-center rounded-lg border font-mono font-bold uppercase tracking-wider transition-all select-none ${
          compact ? 'px-1.5 py-1.5 text-[10px]' : 'px-2 py-2 text-[11px]'
        } ${currentMeta.pillClass} ${
          open ? 'ring-1 ring-amber-400/70' : ''
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-[0.98]'}`}
      >
        {currentMeta.label}
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          role="listbox"
          aria-label="Select set effort"
          className={`absolute bottom-full mb-1.5 z-50 rounded-xl border border-zinc-700 bg-zinc-950/98 backdrop-blur-md p-1.5 shadow-2xl ${popoverAlign}`}
        >
          <div className="flex items-center gap-1">
            {EFFORT_TIERS.map((tier) => {
              const meta = EFFORT_TIER_META[tier];
              const isSelected = tier === currentTier;
              return (
                <button
                  key={tier}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(tier)}
                  title={`${meta.label} — ${meta.hint}`}
                  className={`px-2.5 py-1.5 rounded-lg border font-mono text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer active:scale-95 ${
                    isSelected ? meta.activePillClass : meta.pillClass
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          <div className="mt-1 px-1 text-[10px] text-zinc-400 text-center whitespace-nowrap">
            {currentMeta.label}: {currentMeta.hint}
          </div>
        </div>
      )}
    </div>
  );
};

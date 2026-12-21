import React from 'react';
import { Shield, Dumbbell, Award, Check, ChevronDown } from 'lucide-react';
import {
  LEVEL_OPTIONS,
  Level,
  MILITARY_BRANCH_OPTIONS,
  MilitaryBranch,
  TRACK_OPTIONS,
  Track,
} from '../types/programFamilies';
import { getLevelCue } from '../utils/levelScaler';
import { useMasterProfile } from '../context/MasterProfileContext';

interface MasterProfileSelectorsProps {
  track?: Track;
  level?: Level;
  militaryBranch?: MilitaryBranch;
  onChangeTrack?: (track: Track) => void;
  onChangeLevel?: (level: Level) => void;
  onChangeMilitaryBranch?: (branch: MilitaryBranch) => void;
  compact?: boolean;
}

export const MasterProfileSelectors: React.FC<MasterProfileSelectorsProps> = ({
  track: propTrack,
  level: propLevel,
  militaryBranch: propMilitaryBranch,
  onChangeTrack: propOnChangeTrack,
  onChangeLevel: propOnChangeLevel,
  onChangeMilitaryBranch: propOnChangeMilitaryBranch,
  compact = false,
}) => {
  const { profile, setTrack, setLevel, setMilitaryBranch } = useMasterProfile();

  const track = propTrack ?? profile.track;
  const level = propLevel ?? profile.level;
  const militaryBranch = propMilitaryBranch ?? profile.militaryBranch;
  const onChangeTrack = propOnChangeTrack ?? setTrack;
  const onChangeLevel = propOnChangeLevel ?? setLevel;
  const onChangeMilitaryBranch = propOnChangeMilitaryBranch ?? setMilitaryBranch;

  const getTrackIcon = (t: Track) => {
    if (t === 'law_enforcement') return Shield;
    if (t === 'military') return Award;
    return Dumbbell;
  };

  return (
    <div className={compact ? 'space-y-3.5' : 'space-y-5'}>
      {/* 1. Training Track */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
            Training Track
          </label>
          <span className="text-[10px] font-mono text-zinc-500">
            Swaps program versions &amp; track tools
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {TRACK_OPTIONS.map((opt) => {
            const Icon = getTrackIcon(opt.value);
            const active = track === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeTrack(opt.value)}
                aria-pressed={active}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'bg-amber-500/15 border-amber-400 text-white shadow-sm'
                    : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-600 text-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-amber-400' : 'text-zinc-400'
                      }`}
                    />
                    <span>{opt.label}</span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </div>
                {!compact && (
                  <p className="text-[11px] text-zinc-400 leading-snug">{opt.description}</p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Military Branch (Shown and used ONLY when track === "military") */}
      {track === 'military' && (
        <div className="space-y-2 rounded-xl bg-[#090b0d] border border-amber-500/35 p-3.5 animate-in fade-in duration-150">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="master-military-branch-select"
              className="text-[11px] font-bold uppercase tracking-wider text-amber-300"
            >
              Military Branch
            </label>
            <span className="text-[10px] font-mono text-zinc-400">
              Defaults Fitness Test Calculator
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {MILITARY_BRANCH_OPTIONS.map((b) => {
              const active = militaryBranch === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => onChangeMilitaryBranch(b.value)}
                  aria-pressed={active}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-black border-amber-400 font-black'
                      : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-600 text-zinc-200 font-semibold'
                  }`}
                >
                  <div className="text-xs leading-tight">{b.shortLabel}</div>
                  <div
                    className={`text-[10px] truncate mt-0.5 ${
                      active ? 'text-black/75 font-semibold' : 'text-zinc-500'
                    }`}
                  >
                    {b.testName.replace(/^(Army|Air Force|Navy|Marine Corps|Space Force|Coast Guard)\s*/i, '')}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="relative sm:hidden pt-1">
            <select
              id="master-military-branch-select"
              value={militaryBranch}
              onChange={(e) => onChangeMilitaryBranch(e.target.value as MilitaryBranch)}
              className="w-full appearance-none bg-[#0e1217] border border-zinc-700 rounded-lg px-3 py-2 pr-8 text-xs font-semibold text-white focus:outline-none focus:border-amber-400"
            >
              {MILITARY_BRANCH_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label} — {b.testName}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      )}

      {/* 3. Experience Level (Drives pure client-side levelScaler) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
            Experience Level
          </label>
          <span className="text-[10px] font-mono text-amber-300 truncate">
            {getLevelCue(level)}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {LEVEL_OPTIONS.map((opt) => {
            const active = level === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeLevel(opt.value)}
                aria-pressed={active}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500/15 border-amber-400 text-white shadow-sm'
                    : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-600 text-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold">{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </div>
                <div className="text-[11px] text-zinc-400 font-mono mt-1">{opt.summary}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

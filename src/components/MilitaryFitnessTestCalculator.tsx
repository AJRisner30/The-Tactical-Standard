import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Shield,
  Target,
} from 'lucide-react';
import { useMasterProfile } from '../context/MasterProfileContext';
import { useFirebase } from '../context/FirebaseContext';
import { MILITARY_BRANCH_OPTIONS, MilitaryBranch } from '../types/programFamilies';
import {
  ArmyAftStandard,
  evaluateTestConfig,
  getBranchTestConfig,
  getMarineCftConfig,
  MILITARY_TESTS_DATASET,
  MilitaryTestSex,
} from '../utils/militaryTestScorer';

interface MilitaryFitnessTestCalculatorProps {
  compactHeader?: boolean;
}

const TIER_STYLES: Record<'emerald' | 'blue' | 'amber' | 'red', string> = {
  emerald: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
  blue: 'bg-blue-500/15 border-blue-500/40 text-blue-300',
  amber: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  red: 'bg-red-500/15 border-red-500/40 text-red-300',
};

export const MilitaryFitnessTestCalculator: React.FC<MilitaryFitnessTestCalculatorProps> = ({
  compactHeader = false,
}) => {
  const { user } = useFirebase();
  const isOwnerAdmin = Boolean(
    user?.email && user.email.trim().toLowerCase() === 'risneraryan@gmail.com'
  );
  const { profile, updateProfile } = useMasterProfile();
  const [selectedBranch, setSelectedBranch] = useState<MilitaryBranch>(profile.militaryBranch);
  const [armyStandard, setArmyStandard] = useState<ArmyAftStandard>('combat');
  const [marineTestVariant, setMarineTestVariant] = useState<'pft' | 'cft'>('pft');
  const [sex, setSex] = useState<MilitaryTestSex>('male');
  const [ageGroup, setAgeGroup] = useState<string>(() => {
    const cfg = getBranchTestConfig(profile.militaryBranch);
    return cfg.ageGroups[1] || cfg.ageGroups[0];
  });
  const [inputsByBranch, setInputsByBranch] = useState<Record<string, Record<string, string>>>({});
  const [showStandardsTable, setShowStandardsTable] = useState(false);

  // Sync default selected branch when user changes their profile branch
  useEffect(() => {
    setSelectedBranch(profile.militaryBranch);
  }, [profile.militaryBranch]);

  const activeStorageKey =
    selectedBranch === 'marine_corps' && marineTestVariant === 'cft'
      ? 'marine_corps_cft'
      : selectedBranch;

  const branchConfig = useMemo(() => {
    if (selectedBranch === 'marine_corps' && marineTestVariant === 'cft') {
      return getMarineCftConfig();
    }
    return getBranchTestConfig(selectedBranch);
  }, [selectedBranch, marineTestVariant]);

  // Keep ageGroup valid whenever branch switches
  useEffect(() => {
    if (!branchConfig.ageGroups.includes(ageGroup)) {
      setAgeGroup(branchConfig.ageGroups[1] || branchConfig.ageGroups[0]);
    }
  }, [branchConfig, ageGroup]);

  const currentInputs = useMemo(() => {
    const defaults: Record<string, string> = {};
    branchConfig.events.forEach((ev) => {
      defaults[ev.id] = ev.defaultValue;
    });
    return { ...defaults, ...(inputsByBranch[activeStorageKey] || {}) };
  }, [branchConfig, inputsByBranch, activeStorageKey]);

  const evaluation = useMemo(
    () => evaluateTestConfig(branchConfig, sex, ageGroup, currentInputs, { armyStandard }),
    [branchConfig, sex, ageGroup, currentInputs, armyStandard]
  );

  const handleInputChange = (eventId: string, value: string) => {
    setInputsByBranch((prev) => ({
      ...prev,
      [activeStorageKey]: {
        ...(prev[activeStorageKey] || {}),
        [eventId]: value,
      },
    }));
  };

  const handleResetBranch = () => {
    setInputsByBranch((prev) => {
      const next = { ...prev };
      delete next[activeStorageKey];
      return next;
    });
  };

  const isPreviewingOtherBranch = selectedBranch !== profile.militaryBranch;

  return (
    <div className="space-y-6">
      {/* Header + Quick Branch Switcher */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-400">
              <Shield className="w-4 h-4" />
              All-Branch Military Fitness Test Calculator
            </div>
            <h2 className={`${compactHeader ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'} font-black text-white tracking-tight mt-1`}>
              {branchConfig.testName}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
              {branchConfig.standardNote}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <div className="flex flex-col">
              <label
                htmlFor="branch-preview-select"
                className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1"
              >
                Preview Branch
              </label>
              <select
                id="branch-preview-select"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value as MilitaryBranch)}
                className="bg-zinc-950 border border-zinc-700 text-white text-sm font-bold rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-amber-500"
              >
                {MILITARY_BRANCH_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label} {b.value === profile.militaryBranch ? '(Your Branch)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {isPreviewingOtherBranch && (
              <button
                type="button"
                onClick={() => updateProfile({ militaryBranch: selectedBranch })}
                className="sm:mt-4 px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold transition-colors whitespace-nowrap"
              >
                Set as Default Branch
              </button>
            )}
          </div>
        </div>

        {/* Sex + Age Bracket Bar (+ Army Combat/General or Marine Corps PFT/CFT Toggle) */}
        <div className="mt-5 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {selectedBranch === 'army' && (
              <div className="inline-flex bg-zinc-950 border border-amber-500/40 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setArmyStandard('combat')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    armyStandard === 'combat'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Combat (≥350)
                </button>
                <button
                  type="button"
                  onClick={() => setArmyStandard('general')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    armyStandard === 'general'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  General (≥300)
                </button>
              </div>
            )}

            {selectedBranch === 'marine_corps' && (
              <div className="inline-flex bg-zinc-950 border border-amber-500/40 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setMarineTestVariant('pft')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    marineTestVariant === 'pft'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  USMC PFT
                </button>
                <button
                  type="button"
                  onClick={() => setMarineTestVariant('cft')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    marineTestVariant === 'cft'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  USMC CFT
                </button>
              </div>
            )}

            <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-xl p-1">
              {selectedBranch === 'army' && armyStandard === 'combat' ? (
                <span className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-800 text-zinc-300">
                  Sex-Neutral (M|C)
                </span>
              ) : (
                (['male', 'female'] as MilitaryTestSex[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSex(option)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      sex === option
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {option}
                  </button>
                ))
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="age-bracket-select" className="text-xs font-bold text-zinc-400">
                Age Bracket:
              </label>
              <select
                id="age-bracket-select"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 text-white text-xs font-bold rounded-xl px-3 py-2 focus:outline-none focus:border-amber-500"
              >
                {branchConfig.ageGroups.map((bracket) => (
                  <option key={bracket} value={bracket}>
                    {bracket}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetBranch}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-300 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Inputs
          </button>
        </div>
      </div>

      {/* Main Split: Event Inputs + Score Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Event Inputs */}
        <div className="lg:col-span-7 space-y-3">
          {branchConfig.events.map((event) => {
            const result = evaluation.events.find((e) => e.eventId === event.id);
            const passed = result?.passed ?? false;
            const points = result?.points ?? 0;
            const pct = result?.percentOfMax ?? 0;

            return (
              <div
                key={event.id}
                className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 transition-colors hover:border-zinc-700"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-white">{event.name}</h3>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          passed
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : 'bg-red-500/10 border-red-500/30 text-red-400'
                        }`}
                      >
                        {passed ? 'Pass' : `Min ${event.minPassPoints} pts`}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">{event.hint}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      Min Pass: <span className="text-zinc-300 font-semibold">{result?.minStandardDisplay}</span>
                      {' • '}
                      Max ({event.maxPoints} pts): <span className="text-zinc-300 font-semibold">{result?.maxStandardDisplay}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="relative">
                      <input
                        type="text"
                        inputMode={event.inputType === 'number' ? 'numeric' : 'text'}
                        value={currentInputs[event.id] ?? ''}
                        onChange={(e) => handleInputChange(event.id, e.target.value)}
                        placeholder={event.placeholder}
                        aria-label={event.name}
                        className="w-28 sm:w-32 bg-zinc-950 border border-zinc-700 focus:border-amber-500 rounded-xl px-3 py-2.5 text-white font-mono text-base font-bold text-right focus:outline-none"
                      />
                      <span className="block text-[10px] text-zinc-500 text-right mt-0.5 uppercase tracking-wider">
                        {event.unit}
                      </span>
                    </div>

                    <div className="w-20 text-right">
                      <div className="text-lg font-black text-white font-mono">
                        {points}
                        <span className="text-xs text-zinc-500 font-normal">/{event.maxPoints}</span>
                      </div>
                      <div className="text-[10px] text-zinc-400 font-semibold">{pct}%</div>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-3 h-1.5 bg-zinc-950 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      passed ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Composite Score Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 sticky top-24">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {branchConfig.shortName} Composite
              </span>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                  TIER_STYLES[evaluation.tier.color]
                }`}
              >
                {evaluation.tier.label}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-5xl font-black text-white font-mono tracking-tight">
                {evaluation.totalScore}
              </span>
              <span className="text-lg font-bold text-zinc-500 font-mono">
                / {evaluation.maxTotalScore}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-2 text-sm">
              {evaluation.passed ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300 font-semibold">
                    Passing standard achieved (min {evaluation.minTotalPass})
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="text-red-300 font-semibold">
                    {!evaluation.allEventsPassed
                      ? 'One or more events are below component minimum'
                      : `Needs ${
                          branchConfig.roundingMode === 'integer' && branchConfig.scoringMode === 'sum'
                            ? Math.ceil(evaluation.minTotalPass - evaluation.totalScore)
                            : (evaluation.minTotalPass - evaluation.totalScore).toFixed(1)
                        } more points to pass`}
                  </span>
                </>
              )}
            </div>

            {/* Event Breakdown Summary */}
            <div className="mt-5 pt-4 border-t border-zinc-800 space-y-2">
              {evaluation.events.map((ev) => (
                <div key={ev.eventId} className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 truncate pr-2">{ev.eventName}</span>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      ev.passed ? 'text-white' : 'text-red-400'
                    }`}
                  >
                    {ev.points} / {ev.maxPoints}
                  </span>
                </div>
              ))}
            </div>

            {/* Weakest Event Callout */}
            {evaluation.weakestEvent && (
              <div className="mt-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Target className="w-4 h-4 shrink-0" />
                  Priority Training Focus: {evaluation.weakestEvent.eventName}
                </div>
                <p className="text-xs text-zinc-300 mt-1">
                  Currently at {evaluation.weakestEvent.percentOfMax}% of max ({evaluation.weakestEvent.points}/{evaluation.weakestEvent.maxPoints} pts). Improving this event delivers the fastest composite gain.
                </p>
              </div>
            )}

            {/* Toggle Standards Reference */}
            <button
              type="button"
              onClick={() => setShowStandardsTable((v) => !v)}
              className="mt-4 w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                View {branchConfig.shortName} Standards (
                {selectedBranch === 'army' && armyStandard === 'combat' ? 'Combat M|C' : sex}, {ageGroup})
              </span>
              {showStandardsTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showStandardsTable && (
              <div className="mt-3 p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5">
                {evaluation.events.map((ev) => (
                  <div key={ev.eventId} className="flex items-center justify-between text-xs border-b border-zinc-900 pb-2 last:border-b-0 last:pb-0">
                    <span className="text-zinc-300 font-medium">{ev.eventName}</span>
                    <div className="text-right font-mono text-[11px]">
                      <div className="text-zinc-400">Min: <span className="text-zinc-200">{ev.minStandardDisplay}</span></div>
                      <div className="text-amber-400">Max: <span className="font-bold">{ev.maxStandardDisplay}</span></div>
                    </div>
                  </div>
                ))}
                {isOwnerAdmin && (
                  <p className="text-[10px] text-zinc-500 pt-1">
                    Admin table v{MILITARY_TESTS_DATASET.schemaVersion} (updated {MILITARY_TESTS_DATASET.lastUpdated}) ·{' '}
                    <code className="text-zinc-400">src/data/militaryTests.json</code>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

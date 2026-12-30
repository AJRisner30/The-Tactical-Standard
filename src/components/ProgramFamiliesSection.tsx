import React, { useState, useMemo, useEffect } from 'react';
import {
  Play,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Layers,
  Award,
  Shield,
  CheckCircle2,
} from 'lucide-react';
import rawProgramFamilies from '../data/programFamilies.json';
import {
  MILITARY_BRANCH_OPTIONS,
  ProgramFamily,
  TRACK_OPTIONS,
} from '../types/programFamilies';
import { WorkoutProgram, AthleteProfile } from '../types';
import { useMasterProfile } from '../context/MasterProfileContext';
import { useTrackConfig } from '../hooks/useTrackConfig';
import { useFirebase } from '../context/FirebaseContext';
import { sanitizeEffortText } from '../utils/effortScale';
import {
  getLevelCue,
  programFamilyDayToWorkoutProgram,
  scaleProgramDayExercises,
} from '../utils/levelScaler';
import {
  OWNER_ADMIN_EMAIL,
  getAssignedProgramIdSet,
  isProgramFamilyVisibleToAthlete,
} from '../utils/programAccess';
import {
  PROGRAM_STATE_UPDATED_EVENT,
  loadLocalUserProgramState,
  makeFamilyDayCompletionKey,
  sanitizeCompletedDayKeys,
  saveUserActiveProgramToFirestore,
  subscribeToUserActiveProgram,
} from '../utils/trackStatePersistence';
import { UserProgramState } from '../types/trainingTracks';
import { getLocalTodayDateStr } from '../utils/dateUtils';
import { MasterProfileSelectors } from './MasterProfileSelectors';

interface ProgramFamiliesSectionProps {
  onStartWorkout: (program: WorkoutProgram) => void;
  onOpenProfileSettings: () => void;
  currentAthlete?: AthleteProfile;
}

const PROGRAM_FAMILIES: ProgramFamily[] = rawProgramFamilies as ProgramFamily[];

export const ProgramFamiliesSection: React.FC<ProgramFamiliesSectionProps> = ({
  onStartWorkout,
  onOpenProfileSettings,
  currentAthlete,
}) => {
  const { user } = useFirebase();
  const { profile } = useMasterProfile();
  const trackConfig = useTrackConfig();
  const isOwnerAdmin = Boolean(
    user?.email && user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL
  );

  const assignedIds = useMemo(
    () => getAssignedProgramIdSet(currentAthlete),
    [currentAthlete]
  );

  const visibleFamilies = useMemo(
    () =>
      PROGRAM_FAMILIES.filter(
        (family) =>
          Boolean(family.versions[profile.track]) &&
          isProgramFamilyVisibleToAthlete(family.id, profile.track, {
            isAdmin: isOwnerAdmin,
            assignedIds,
          })
      ),
    [profile.track, isOwnerAdmin, assignedIds]
  );

  const [expandedFamilyId, setExpandedFamilyId] = useState<string | null>(
    visibleFamilies[0]?.id || null
  );
  const [selectedWeekByFamily, setSelectedWeekByFamily] = useState<Record<string, number>>({});
  const [selectedDayByFamily, setSelectedDayByFamily] = useState<Record<string, number>>({});
  const [showInlineTrackSwitcher, setShowInlineTrackSwitcher] = useState<boolean>(false);

  const effectiveUserId = user?.uid || 'local-operator';
  const [completedDayKeys, setCompletedDayKeys] = useState<string[]>(() =>
    sanitizeCompletedDayKeys(loadLocalUserProgramState(effectiveUserId).completed_day_keys)
  );

  useEffect(() => {
    setCompletedDayKeys(
      sanitizeCompletedDayKeys(loadLocalUserProgramState(effectiveUserId).completed_day_keys)
    );

    const unsub = subscribeToUserActiveProgram(effectiveUserId, (incoming) => {
      setCompletedDayKeys(sanitizeCompletedDayKeys(incoming.completed_day_keys));
    });

    const onUpdate = (evt: Event) => {
      const incoming = (evt as CustomEvent<UserProgramState>).detail;
      if (incoming && incoming.user_id === effectiveUserId) {
        setCompletedDayKeys(sanitizeCompletedDayKeys(incoming.completed_day_keys));
      }
    };
    window.addEventListener(PROGRAM_STATE_UPDATED_EVENT, onUpdate);

    return () => {
      window.removeEventListener(PROGRAM_STATE_UPDATED_EVENT, onUpdate);
      unsub();
    };
  }, [effectiveUserId]);

  const completedDayKeySet = useMemo(() => new Set(completedDayKeys), [completedDayKeys]);

  const handleToggleFamilyDayDone = (familyId: string, weekNumber: number, dayNumber: number) => {
    const dayKey = makeFamilyDayCompletionKey(familyId, weekNumber, dayNumber);
    const current = loadLocalUserProgramState(effectiveUserId);
    const existing = sanitizeCompletedDayKeys(current.completed_day_keys);
    const wasDone = existing.includes(dayKey);
    const nextKeys = wasDone
      ? existing.filter((k) => k !== dayKey)
      : sanitizeCompletedDayKeys([...existing, dayKey]);

    const nextState: UserProgramState = {
      ...current,
      user_id: effectiveUserId,
      completed_day_keys: nextKeys,
      completed_sessions_count: wasDone
        ? Math.max(0, (current.completed_sessions_count || 0) - 1)
        : (current.completed_sessions_count || 0) + 1,
      last_completed_date: wasDone
        ? current.last_completed_date
        : getLocalTodayDateStr(),
      updated_at: new Date().toISOString(),
    };
    setCompletedDayKeys(nextKeys);
    saveUserActiveProgramToFirestore(nextState).catch(() => {});
  };

  useEffect(() => {
    setExpandedFamilyId(visibleFamilies[0]?.id || null);
  }, [profile.track, visibleFamilies]);

  const levelCue = useMemo(() => getLevelCue(profile.level), [profile.level]);
  const trackLabel =
    TRACK_OPTIONS.find((t) => t.value === profile.track)?.label || 'General Fitness';
  const branchLabel =
    profile.track === 'military'
      ? MILITARY_BRANCH_OPTIONS.find((b) => b.value === profile.militaryBranch)?.shortLabel || 'Army'
      : null;

  return (
    <section
      aria-label="Program Families"
      className="rounded-2xl bg-[#11161F] border border-[#222B3B] overflow-hidden"
    >
      {/* Top Profile & Track Status Strip */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#1E2635] flex flex-wrap items-center justify-between gap-3 bg-[#0e131b]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
            {profile.track === 'law_enforcement' ? (
              <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : profile.track === 'military' ? (
              <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Dumbbell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span>{trackLabel}</span>
          </span>
          {branchLabel && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-xs font-mono font-semibold text-amber-300">
                {branchLabel}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-xs font-mono text-slate-300 capitalize">
            {profile.level}
          </span>
          <span aria-hidden="true" className="text-slate-600 hidden md:inline">·</span>
          <span className="text-[11px] font-mono text-amber-300/90 hidden md:inline">
            {levelCue}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowInlineTrackSwitcher((prev) => !prev)}
          aria-expanded={showInlineTrackSwitcher}
          className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
            showInlineTrackSwitcher
              ? 'border-amber-400 bg-amber-500/15 text-amber-300'
              : 'border-[#262F40] bg-[#0B0E14] hover:border-amber-400/60 text-slate-200 hover:text-amber-300'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
          <span>{showInlineTrackSwitcher ? 'Close Track Switcher' : 'Switch Track / Level'}</span>
        </button>
      </div>

      {/* Inline Track / Branch / Ability Level Switcher */}
      {showInlineTrackSwitcher && (
        <div className="px-4 sm:px-5 py-4 border-b border-[#1E2635] bg-[#0B0E14] space-y-3 animate-in fade-in duration-150">
          <MasterProfileSelectors compact />
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E2635]">
            <span className="text-[11px] text-slate-400">
              Changes apply immediately across your programs and calculators.
            </span>
            <button
              type="button"
              onClick={() => {
                setShowInlineTrackSwitcher(false);
                onOpenProfileSettings();
              }}
              className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline cursor-pointer whitespace-nowrap"
            >
              Open Full Account Settings
            </button>
          </div>
        </div>
      )}

      {/* Program Family Cards (Shown only when admin OR assigned to user) */}
      {(isOwnerAdmin || visibleFamilies.length > 0) && (
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-sm font-bold text-white tracking-wide uppercase font-athletic">
              {isOwnerAdmin ? `Program Library (${visibleFamilies.length})` : `Assigned Program (${visibleFamilies.length})`}
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            {trackConfig.tagline}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {visibleFamilies.map((family) => {
            const activeVersion = family.versions[profile.track];
            const isExpanded = expandedFamilyId === family.id;
            const availableWeeks = activeVersion?.weeks || [];
            const selectedWeekNumber =
              selectedWeekByFamily[family.id] || availableWeeks[0]?.weekNumber || 1;
            const currentWeek =
              availableWeeks.find((w) => w.weekNumber === selectedWeekNumber) || availableWeeks[0];
            const availableDays = currentWeek?.days || [];
            const selectedDayNumber =
              selectedDayByFamily[family.id] || availableDays[0]?.dayNumber || 1;
            const currentDay =
              availableDays.find((d) => d.dayNumber === selectedDayNumber) || availableDays[0];

            const scaledExercises = currentDay
              ? scaleProgramDayExercises(currentDay.exercises, profile.level)
              : [];

            return (
              <div
                key={family.id}
                className="rounded-xl bg-[#0B0E14] border border-[#262F40] overflow-hidden"
              >
                {/* Family Card Header */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-white">
                        {activeVersion?.versionLabel && activeVersion.versionLabel !== 'General Fitness'
                          ? activeVersion.versionLabel
                          : family.name}
                      </h3>
                      {activeVersion ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                          {trackLabel}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                          Coming Soon
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{family.tagline}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 pt-0.5">
                      <span>
                        {currentWeek?.days
                          ? currentWeek.days.filter(
                              (d) => d.exercises.length > 0 && !/rest/i.test(d.title)
                            ).length || family.daysPerWeek
                          : family.daysPerWeek}{' '}
                        days / week
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{family.durationWeeks} weeks</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300 capitalize">{profile.level} scaling</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeVersion && currentWeek && currentDay && (() => {
                      const isCurrentFamilyDayDone = completedDayKeySet.has(
                        makeFamilyDayCompletionKey(family.id, currentWeek.weekNumber, currentDay.dayNumber)
                      );
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const launchProgram = programFamilyDayToWorkoutProgram(
                              family,
                              activeVersion,
                              currentWeek.weekNumber,
                              currentDay,
                              profile.level
                            );
                            onStartWorkout(launchProgram);
                          }}
                          className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                            isCurrentFamilyDayDone
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-[#0B0E14]'
                              : 'bg-amber-400 hover:bg-amber-300 text-[#0B0E14]'
                          }`}
                        >
                          {isCurrentFamilyDayDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                          <span>
                            {isCurrentFamilyDayDone
                              ? `Day ${currentDay.dayNumber} Done`
                              : `Start Day ${currentDay.dayNumber}`}
                          </span>
                        </button>
                      );
                    })()}

                    {activeVersion && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedFamilyId((prev) => (prev === family.id ? null : family.id))
                        }
                        className="min-h-[38px] px-3 py-2 rounded-lg border border-[#262F40] hover:border-slate-500 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>{isExpanded ? 'Hide' : 'Preview'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Missing Track Version Notice */}
                {!activeVersion && (
                  <div className="px-4 py-3 border-t border-[#1E2635] bg-[#101520] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      The <strong className="text-slate-200">{trackLabel}</strong> version for{' '}
                      <strong className="text-slate-200">{family.name}</strong> is{' '}
                      <span className="text-amber-300 font-semibold">Coming Soon</span>.{' '}
                      {isOwnerAdmin ? (
                        <>
                          Switch tracks or paste this track&apos;s version into{' '}
                          <code className="text-[11px] font-mono text-amber-300/90">
                            src/data/programFamilies.json
                          </code>
                          .
                        </>
                      ) : (
                        <>Switch tracks in Settings to explore available programs.</>
                      )}
                    </span>
                  </div>
                )}

                {/* Expanded Day & Scaled Exercises Preview */}
                {activeVersion && isExpanded && currentWeek && currentDay && (
                  <div className="border-t border-[#1E2635] p-4 space-y-3 bg-[#0e1219]">
                    {/* Week & Numbered Day Controls (Never calendar days of the week) */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {availableWeeks.length > 1 && (
                          <select
                            aria-label="Select Week"
                            value={currentWeek.weekNumber}
                            onChange={(e) => {
                              const nextWk = Number(e.target.value);
                              setSelectedWeekByFamily((prev) => ({ ...prev, [family.id]: nextWk }));
                              setSelectedDayByFamily((prev) => ({ ...prev, [family.id]: 1 }));
                            }}
                            className="bg-[#0B0E14] border border-[#262F40] rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                          >
                            {availableWeeks.map((w) => (
                              <option key={w.weekNumber} value={w.weekNumber}>
                                Week {w.weekNumber}
                              </option>
                            ))}
                          </select>
                        )}

                        {availableDays.map((d) => {
                          const isDayActive = d.dayNumber === currentDay.dayNumber;
                          const isDayDone = completedDayKeySet.has(
                            makeFamilyDayCompletionKey(family.id, currentWeek.weekNumber, d.dayNumber)
                          );
                          return (
                            <button
                              key={d.dayNumber}
                              type="button"
                              onClick={() =>
                                setSelectedDayByFamily((prev) => ({
                                  ...prev,
                                  [family.id]: d.dayNumber,
                                }))
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                                isDayActive
                                  ? isDayDone
                                    ? 'bg-emerald-500 text-[#0B0E14] font-bold'
                                    : 'bg-amber-400 text-[#0B0E14] font-bold'
                                  : isDayDone
                                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:text-emerald-200'
                                  : 'bg-[#0B0E14] border border-[#262F40] text-slate-300 hover:text-white'
                              }`}
                            >
                              {isDayDone && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                              <span>Day {d.dayNumber}</span>
                            </button>
                          );
                        })}
                      </div>

                      <span className="text-[11px] font-mono text-amber-300">{levelCue}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <span>
                          Week {currentWeek.weekNumber} · Day {currentDay.dayNumber}: {currentDay.title}
                        </span>
                        {completedDayKeySet.has(
                          makeFamilyDayCompletionKey(family.id, currentWeek.weekNumber, currentDay.dayNumber)
                        ) && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Done</span>
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleFamilyDayDone(family.id, currentWeek.weekNumber, currentDay.dayNumber)
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 transition-colors ${
                          completedDayKeySet.has(
                            makeFamilyDayCompletionKey(family.id, currentWeek.weekNumber, currentDay.dayNumber)
                          )
                            ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-[#262F40] hover:border-emerald-500/45 text-slate-300 hover:text-emerald-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>
                          {completedDayKeySet.has(
                            makeFamilyDayCompletionKey(family.id, currentWeek.weekNumber, currentDay.dayNumber)
                          )
                            ? 'Undo Done'
                            : 'Mark Done'}
                        </span>
                      </button>
                    </div>

                    {/* Scaled Exercises List */}
                    <div className="divide-y divide-[#1E2635] rounded-xl border border-[#222B3B] bg-[#0B0E14] overflow-hidden">
                      {scaledExercises.map((ex, idx) => (
                        <div
                          key={ex.id}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono text-slate-500">
                                {idx + 1}.
                              </span>
                              <span className="text-xs font-semibold text-white">{ex.name}</span>
                              {ex.isPrimary && (
                                <span className="text-[10px] font-mono uppercase text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                  Primary
                                </span>
                              )}
                              <span className="text-[10px] font-mono uppercase text-slate-400">
                                {ex.movementPattern}
                              </span>
                            </div>
                            {ex.notes && (
                              <p className="text-[11px] text-slate-400 mt-0.5 pl-4">{sanitizeEffortText(ex.notes)}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-200 pl-4 sm:pl-0 shrink-0">
                            <span className="font-bold text-white">
                              {ex.sets} × {ex.targetValue}
                            </span>
                            {ex.targetType === 'time' && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                                <Clock className="w-3 h-3" />
                                Timed
                              </span>
                            )}
                            <span className="text-slate-400">Rest {ex.restSeconds}s</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Admin-Only Backend Authoring Hint */}
        {isOwnerAdmin && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#0B0E14] border border-dashed border-amber-500/35 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-amber-300 font-mono uppercase">Admin Only:</strong> Add or edit
              track-specific authored programs directly in{' '}
              <code className="text-amber-200 font-mono">src/data/programFamilies.json</code>.
            </span>
          </div>
        )}
      </div>
      )}
    </section>
  );
};

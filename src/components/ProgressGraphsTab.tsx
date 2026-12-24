import React, { useState, useMemo, useEffect } from 'react';
import { 
  LineChart, Line, BarChart, Bar, ComposedChart, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend, AreaChart, Area 
} from 'recharts';
import { 
  TrendingUp, Award, Dumbbell, Calendar, Flame, 
  Zap, Trophy, ShieldCheck, ChevronDown, History, Compass 
} from 'lucide-react';
import { WorkoutSessionLog, PersonalRecord, AthleteProfile, RuckSessionLog } from '../types';
import { extractPersonalRecords, calculate1RM, getStoredRuckLogs, saveStoredRuckLogs } from '../utils/storage';
import { subscribeToUserRuckLogs } from '../utils/firebaseSync';
import { formatSecondsToClock } from '../utils/aftScoringEngine';
import { useFirebase } from '../context/FirebaseContext';
import { isCoachSession } from '../utils/athleteAuth';

import { COACH_AJ_EMAIL, COACH_AJ_NAME } from '../data/coachLogsData';

interface ProgressGraphsTabProps {
  logs: WorkoutSessionLog[];
  coachLogs?: WorkoutSessionLog[];
  currentAthlete?: AthleteProfile;
  onNavigateToLogs?: () => void;
}

export const ProgressGraphsTab: React.FC<ProgressGraphsTabProps> = ({ 
  logs,
  coachLogs = [],
  currentAthlete,
  onNavigateToLogs,
}) => {
  const { user } = useFirebase();
  const isCoach = Boolean(
    (user?.email && user.email.trim().toLowerCase() === 'risneraryan@gmail.com') ||
    isCoachSession()
  );

  const [athleteFilter, setAthleteFilter] = useState<'current' | 'all'>('current');
  const [viewSource, setViewSource] = useState<'personal' | 'coach'>('personal');
  const [ruckLogs, setRuckLogs] = useState<RuckSessionLog[]>(() => getStoredRuckLogs());

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = subscribeToUserRuckLogs(user.uid, (cloudLogs) => {
      if (cloudLogs.length > 0) {
        setRuckLogs(cloudLogs);
        saveStoredRuckLogs(cloudLogs);
      }
    });
    return () => unsub();
  }, [user?.uid]);

  const ruckProgressionData = useMemo(() => {
    const sorted = [...ruckLogs].sort((a, b) => a.date.localeCompare(b.date));
    return sorted.slice(-15).map((r) => ({
      date: r.date.slice(5),
      fullDate: r.date,
      title: r.title,
      workload: r.workloadIndex,
      pace: Number(r.paceMinPerMile.toFixed(2)),
      distance: r.distanceMiles,
      weight: r.weightLbs,
    }));
  }, [ruckLogs]);

  const ruckSummary = useMemo(() => {
    if (ruckLogs.length === 0) return null;
    const totalMiles = ruckLogs.reduce((acc, r) => acc + (r.distanceMiles || 0), 0);
    const avgPace = ruckLogs.reduce((acc, r) => acc + (r.paceMinPerMile || 0), 0) / ruckLogs.length;
    const peakWorkload = Math.max(...ruckLogs.map((r) => r.workloadIndex || 0));
    return { totalMiles, avgPace, peakWorkload };
  }, [ruckLogs]);

  const effectiveCoachLogs = useMemo(() => {
    return (coachLogs || []).filter(
      (l) => !l.id.startsWith('coach-log-') && l.userEmail?.toLowerCase() === COACH_AJ_EMAIL.toLowerCase()
    );
  }, [coachLogs]);

  // Scope logs to active athlete or Coach AJ benchmark
  const activeLogs = useMemo(() => {
    if (viewSource === 'coach') {
      return effectiveCoachLogs;
    }
    if (!currentAthlete || !isCoach || athleteFilter !== 'all') {
      return logs.filter(
        (l) =>
          l.athleteId === currentAthlete?.id ||
          (isCoach &&
            (l.isCoachLog ||
              l.athleteId === 'athlete-aj-risner' ||
              l.userEmail?.trim().toLowerCase() === COACH_AJ_EMAIL.toLowerCase())) ||
          (!l.athleteId && (currentAthlete?.id === 'athlete-default' || currentAthlete?.id === 'athlete-aj-risner'))
      );
    }
    return logs;
  }, [logs, currentAthlete, athleteFilter, isCoach, viewSource, effectiveCoachLogs]);

  // Extract all unique exercise names from logs
  const allExercises = useMemo(() => {
    const set = new Set<string>();
    activeLogs.forEach((session) => {
      session.exercises.forEach((ex) => set.add(ex.exerciseName));
    });
    return Array.from(set).sort();
  }, [activeLogs]);

  // Selected exercise for progression graph (defaults to Bench Press or Squat or first)
  const [selectedExercise, setSelectedExercise] = useState<string>('Barbell Flat Bench Press');

  // Keep selectedExercise in sync with available exercises
  const activeSelectedExercise = useMemo(() => {
    if (allExercises.includes(selectedExercise)) return selectedExercise;
    return allExercises.find((e) => e.toLowerCase().includes('bench')) || allExercises[0] || 'Barbell Flat Bench Press';
  }, [allExercises, selectedExercise]);

  // Calculate PRs
  const personalRecords = useMemo(() => {
    return extractPersonalRecords(activeLogs);
  }, [activeLogs]);

  // Build progression data for the selected exercise across sessions
  const exerciseProgressionData = useMemo(() => {
    // Sort logs chronologically (oldest to newest)
    const sortedLogs = [...activeLogs].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    return sortedLogs
      .map((session) => {
        const foundEx = session.exercises.find(
          (e) => e.exerciseName.toLowerCase() === activeSelectedExercise.toLowerCase()
        );
        if (!foundEx || foundEx.sets.length === 0) return null;

        // Peak weight and peak estimated 1RM for this session
        const peakWeight = Math.max(...foundEx.sets.map((s) => s.weightLbs));
        const peak1RM = Math.max(...foundEx.sets.map((s) => s.estimated1RM || calculate1RM(s.weightLbs, s.reps)));
        const totalExVolume = foundEx.sets.reduce((acc, s) => acc + s.weightLbs * s.reps, 0);

        return {
          date: session.date.substring(5), // MM-DD
          fullDate: session.date,
          workout: session.workoutTitle,
          peakWeight,
          estimated1RM: peak1RM,
          volume: totalExVolume,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [activeLogs, activeSelectedExercise]);

  // Build total session volume over time data
  const sessionVolumeData = useMemo(() => {
    const sortedLogs = [...activeLogs].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    return sortedLogs.map((s) => ({
      date: s.date.substring(5),
      fullDate: s.date,
      title: s.workoutTitle,
      volume: s.totalVolumeLbs,
      duration: s.durationMinutes,
      sets: s.totalSetsCompleted,
    }));
  }, [activeLogs]);

  // Calculate total volume all-time
  const totalAllTimeVolume = useMemo(() => {
    return activeLogs.reduce((acc, l) => acc + l.totalVolumeLbs, 0);
  }, [activeLogs]);

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Switcher between Logs and Progress */}
      {onNavigateToLogs && (
        <div className="flex justify-center">
          <div className="inline-flex p-1 bg-[#0e1217] border border-zinc-800 rounded-2xl shadow-lg">
            <button
              type="button"
              onClick={onNavigateToLogs}
              className="px-3.5 sm:px-4 py-2 text-zinc-400 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-amber-400" />
              <span>Workout Logs</span>
            </button>
            <button
              type="button"
              className="px-3.5 sm:px-4 py-2 bg-amber-500 text-black font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md"
            >
              <TrendingUp className="w-3.5 h-3.5 text-black" />
              <span>Progress Graphs</span>
            </button>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#0e1217] via-[#141a21] to-[#0e1217] border border-amber-500/30 rounded-3xl p-6 sm:p-8 shadow-xl">
        <div className="relative z-10 max-w-2xl">
          <div className="flex items-center gap-2 mb-2 text-xs">
            <span className="font-black tracking-wider uppercase text-amber-400 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              Biomechanical Analytics
            </span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span className="text-zinc-400 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              Progressive Overload Tracking
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-white font-athletic uppercase tracking-wide leading-tight">
            Progress Visualization Graphs
          </h1>
          <p className="text-sm text-zinc-300 mt-2 leading-relaxed">
            The Tactical Standard analytical dashboards tracking service member weight progression curves,
            estimated 1-rep maximums (1RM), and total tonnage density across military tactical training mesocycles.
          </p>

          {/* High Level Metrics & Athlete Scope Switcher */}
          <div className="mt-5 flex items-center justify-between gap-3 flex-wrap">
            <div className="grid grid-cols-3 gap-3 flex-1 min-w-[280px] tabular-nums">
              <div className="p-3 bg-zinc-950/80 rounded-2xl border border-zinc-800">
                <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                  Total Lifted Volume
                </span>
                <span className="font-mono text-xl sm:text-2xl font-black text-amber-400">
                  {(totalAllTimeVolume / 1000).toFixed(1)}k <span className="text-xs font-normal text-zinc-400">lbs</span>
                </span>
              </div>

              <div className="p-3 bg-zinc-950/80 rounded-2xl border border-zinc-800">
                <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                  Logged Sessions
                </span>
                <span className="font-mono text-xl sm:text-2xl font-black text-amber-400">
                  {activeLogs.length} <span className="text-xs font-normal text-zinc-400">logs</span>
                </span>
              </div>

              <div className="p-3 bg-zinc-950/80 rounded-2xl border border-zinc-800">
                <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
                  Personal Records
                </span>
                <span className="font-mono text-xl sm:text-2xl font-black text-emerald-400">
                  {personalRecords.length} <span className="text-xs font-normal text-zinc-400">PRs</span>
                </span>
              </div>
            </div>

            {/* View Source Toggle: Personal Analytics vs Coach AJ Verified Protocol */}
            <div className="inline-flex p-1 bg-zinc-950/80 border border-zinc-800 rounded-xl self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewSource('personal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewSource === 'personal'
                    ? 'bg-amber-500 text-black font-black shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {isCoach ? 'My Logs' : `${currentAthlete?.name?.split(' ')[0] || 'My'} Progress`}
              </button>

              <button
                type="button"
                onClick={() => setViewSource('coach')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewSource === 'coach'
                    ? 'bg-amber-500 text-black font-black shadow-sm'
                    : 'text-amber-400/80 hover:text-amber-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Coach AJ Benchmark ({effectiveCoachLogs.length})</span>
              </button>
            </div>

            {/* Athlete Scope Toggle - strictly restricted to Coach AJ only */}
            {isCoach && currentAthlete && viewSource === 'personal' && (
              <div className="inline-flex p-1 bg-zinc-950/80 border border-zinc-800 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setAthleteFilter('current')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    athleteFilter === 'current'
                      ? 'bg-amber-500 text-black font-black shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {currentAthlete.name} ({activeLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAthleteFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    athleteFilter === 'all'
                      ? 'bg-amber-500 text-black font-black shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All Warfighters ({logs.length})
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {activeLogs.length === 0 ? (
        <div className="text-center py-12 px-6 bg-zinc-900 border border-zinc-800 rounded-3xl shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto mb-4 text-amber-400">
            <TrendingUp className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-black text-white uppercase tracking-wide font-athletic">
            New Training Logbook for {currentAthlete?.name || 'Warfighter'}
          </h3>
          <p className="text-sm text-zinc-400 max-w-md mx-auto mt-2 mb-6 leading-relaxed">
            Every warfighter starts fresh with new logs until they create their own. Complete a workout session or record your sets to populate and view your 1RM strength curves.
          </p>
          {onNavigateToLogs && (
            <button
              type="button"
              onClick={onNavigateToLogs}
              className="px-5 py-3 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-lg inline-flex items-center gap-2 cursor-pointer transition-all active:scale-95"
            >
              <History className="w-4 h-4 text-black" />
              <span>Go to Workout Logs</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Main Chart 1: Exercise Strength & 1RM Progression Curve */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  Strength &amp; 1RM Trajectory
                </span>
                <h2 className="text-2xl font-black text-white font-athletic tracking-wide mt-0.5">
                  {activeSelectedExercise}
                </h2>
              </div>

              {/* Exercise Picker */}
              <div className="flex items-center gap-2">
                <label className="text-xs text-zinc-400 font-semibold">Select Exercise:</label>
                <select
                  value={activeSelectedExercise}
                  onChange={(e) => setSelectedExercise(e.target.value)}
                  className="bg-zinc-950 border border-zinc-700 text-white text-xs font-semibold rounded-xl px-3 py-2 focus:outline-none focus:border-amber-500 max-w-xs truncate"
                >
                  {allExercises.map((ex) => (
                    <option key={ex} value={ex}>
                      {ex}
                    </option>
                  ))}
                </select>
              </div>
            </div>

        {/* Chart Canvas */}
        <div className="mt-6 h-72 sm:h-84 w-full">
          {exerciseProgressionData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={exerciseProgressionData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="color1RM" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="date" stroke="#71717a" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                <YAxis stroke="#71717a" tick={{ fill: '#a1a1aa', fontSize: 11 }} domain={['dataMin - 15', 'dataMax + 20']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#3f3f46',
                    borderRadius: '0.75rem',
                    color: '#f4f4f5',
                    fontSize: '12px',
                  }}
                  formatter={(value: number, name: string) => [
                    `${value} lbs`,
                    name === 'estimated1RM' ? 'Estimated 1RM' : 'Peak Weight Lifted',
                  ]}
                  labelFormatter={(label, payload) => {
                    const item = payload[0]?.payload;
                    return item ? `${item.fullDate} • ${item.workout}` : label;
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
                  formatter={(val) => (val === 'estimated1RM' ? 'Estimated 1RM (lbs)' : 'Peak Weight Lifted (lbs)')}
                />
                <Area
                  type="monotone"
                  dataKey="estimated1RM"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#color1RM)"
                  name="estimated1RM"
                />
                <Area
                  type="monotone"
                  dataKey="peakWeight"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorWeight)"
                  name="peakWeight"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs">
              <Dumbbell className="w-8 h-8 mb-2 opacity-40 text-amber-400" />
              <span>No recorded session logs found for {selectedExercise} yet.</span>
              <span className="text-[11px] text-zinc-600 mt-1">
                Log a workout containing this exercise to see the curve generate!
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Chart 2: Total Session Volume Progression (Tonnage) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl">
        <div className="pb-4 border-b border-zinc-800">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Zap className="w-4 h-4" />
            Training Tonnage &amp; Density Over Time
          </span>
          <h2 className="text-2xl font-black text-white font-athletic tracking-wide mt-0.5">
            Total Workout Volume (lbs per Session)
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Calculated as total poundage: Σ (weight × reps) across all completed working sets.
          </p>
        </div>

        <div className="mt-6 h-72 sm:h-80 w-full">
          {sessionVolumeData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sessionVolumeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="date" stroke="#71717a" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                <YAxis stroke="#71717a" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#3f3f46',
                    borderRadius: '0.75rem',
                    color: '#f4f4f5',
                    fontSize: '12px',
                  }}
                  formatter={(val: number) => [`${val.toLocaleString()} lbs`, 'Total Volume']}
                  labelFormatter={(label, payload) => {
                    const item = payload[0]?.payload;
                    return item ? `${item.fullDate} • ${item.title}` : label;
                  }}
                />
                <Bar
                  dataKey="volume"
                  fill="#f59e0b"
                  radius={[8, 8, 0, 0]}
                  name="Total Volume (lbs)"
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-zinc-500 text-xs">
              No volume data recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Main Chart 3: Ruck March Progression (Workload Index & Pace) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <Compass className="w-4 h-4" />
              Loaded March Progression
            </span>
            <h2 className="text-2xl font-black text-white font-athletic tracking-wide mt-0.5">
              Ruck Workload &amp; Mile Pace
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Tracks distance × pack weight (Workload Index) alongside min/mi pace across logged rucks.
            </p>
          </div>
          {ruckSummary && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-zinc-300">
              <div className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800">
                <span className="text-zinc-500 text-[10px] block uppercase">Total Miles</span>
                <strong className="text-white">{ruckSummary.totalMiles.toFixed(1)} mi</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800">
                <span className="text-zinc-500 text-[10px] block uppercase">Avg Pace</span>
                <strong className="text-emerald-400">{formatSecondsToClock(ruckSummary.avgPace * 60)}/mi</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800">
                <span className="text-zinc-500 text-[10px] block uppercase">Peak Load</span>
                <strong className="text-amber-400">{ruckSummary.peakWorkload}</strong>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 h-64 sm:h-72 w-full">
          {ruckProgressionData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ruckProgressionData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="date" stroke="#71717a" tick={{ fill: '#a1a1aa', fontSize: 11 }} />
                <YAxis yAxisId="left" stroke="#f59e0b" tick={{ fill: '#f59e0b', fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" stroke="#10b981" tick={{ fill: '#10b981', fontSize: 11 }} unit="m" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#3f3f46',
                    borderRadius: '0.75rem',
                    color: '#f4f4f5',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown, name: string) => {
                    const num = Number(val);
                    if (name === 'pace') return [`${formatSecondsToClock(num * 60)}/mi`, 'Pace'];
                    return [`${num} mi·lb`, 'Workload Index'];
                  }}
                  labelFormatter={(label, payload) => {
                    const item = payload[0]?.payload;
                    return item ? `${item.fullDate} • ${item.title} (${item.distance} mi @ ${item.weight} lb)` : label;
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  formatter={(val) => (val === 'workload' ? 'Workload Index (mi × lb)' : 'Pace (min/mi)')}
                />
                <Bar yAxisId="left" dataKey="workload" fill="#f59e0b" fillOpacity={0.8} radius={[6, 6, 0, 0]} maxBarSize={42} name="workload" />
                <Line yAxisId="right" type="monotone" dataKey="pace" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4, fill: '#10b981' }} name="pace" />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs text-center">
              <Compass className="w-8 h-8 mb-2 opacity-40 text-amber-400" />
              <span>No ruck marches logged yet.</span>
              <span className="text-[11px] text-zinc-600 mt-1">
                Log marches in Calculators → Ruck Pacer to track load &amp; pace progression here.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* PR Hall of Fame */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              ISSA Milestone Board
            </span>
            <h2 className="text-2xl font-black text-white font-athletic tracking-wide mt-0.5">
              Personal Records (PR) Hall of Fame
            </h2>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {personalRecords.length} All-Time Bests
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5 tabular-nums">
          {personalRecords.slice(0, 6).map((pr) => (
            <div
              key={pr.exerciseName}
              className="p-4 bg-zinc-950/80 rounded-2xl border border-zinc-800/80 hover:border-amber-500/40 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] font-mono">
                  <span className="font-bold uppercase tracking-wider text-amber-400">
                    PR Record
                  </span>
                  <span className="text-zinc-500">{pr.date}</span>
                </div>
                <h4 className="text-base font-bold text-white tracking-wide truncate">
                  {pr.exerciseName}
                </h4>
              </div>

              <div className="mt-4 pt-3 border-t border-zinc-800 flex items-baseline justify-between">
                <div>
                  <span className="text-[10px] text-zinc-400 uppercase font-semibold block">
                    Weight Lifted
                  </span>
                  <span className="font-mono text-lg font-black text-white">
                    {pr.maxWeightLbs} <span className="text-xs font-normal text-zinc-400">lbs × {pr.repsAtMax}</span>
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-zinc-400 uppercase font-semibold block">
                    Est. 1RM
                  </span>
                  <span className="font-mono text-lg font-black text-amber-400">
                    {pr.estimated1RM} <span className="text-xs font-normal">lbs</span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      </>
      )}
    </div>
  );
};

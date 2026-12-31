import React, { useState, useEffect, useMemo } from 'react';
import { 
  History, Calendar, Clock, Dumbbell, Trash2, ChevronDown, 
  ChevronUp, Search, Download, Plus, Award, CheckCircle2, 
  Flame, TrendingUp, Pause, Play, Timer, X,
  AlertTriangle, RotateCcw, Filter, Check, ShieldAlert,
  ShieldCheck, Eye, Zap, ArrowRight, User, Share2, StickyNote, Pencil, Camera
} from 'lucide-react';
import { WorkoutSessionLog, MuscleGroup, WorkoutProgram, isBodyweightExercise, isExerciseTimed, isCarryDistanceExercise, isIntervalRunExercise } from '../types';
import { WorkoutShareModal, WorkoutShareMode } from './WorkoutShareModal';
import { ShareableWorkout, workoutLogToShareable } from '../utils/workoutSocialShare';
import { 
  deleteWorkoutLog, 
  calculate1RM, 
  saveWorkoutLog,
  clearAllWorkoutLogs,
  clearAthleteWorkoutLogs,
  clearHybridStrengthLogs
} from '../utils/storage';
import { soundManager } from '../utils/audio';
import { useRestTimer } from '../hooks/useRestTimer';
import { TEMPLATE_EXERCISES, HybridStrengthLogItem, getDefaultRestPeriod } from '../data/protocolData';
import { getCurrentAthlete, getAthletes, AthleteProfile, isCoachSession } from '../utils/athleteAuth';
import { useFirebase } from '../context/FirebaseContext';
import { saveWorkoutLogToFirestore, deleteWorkoutLogFromFirestore } from '../utils/firebaseSync';
import { getLocalTodayDateStr } from '../utils/dateUtils';
import { COACH_AJ_EMAIL, COACH_AJ_NAME } from '../data/coachLogsData';
import { EffortBadge } from './EffortControls';
import { AdaptationTagBadge, FistBumpButton } from './EngagementWidgets';
import {
  formatAdaptationTagForCard,
  getTacticalRankForSessions,
  mergeKudosForLog,
  resolveTotalSessions,
  resolveWorkoutAdaptationTag,
  toggleWorkoutKudos,
} from '../utils/engagementService';

interface WorkoutLogsTabProps {
  logs: WorkoutSessionLog[];
  coachLogs?: WorkoutSessionLog[];
  squadLogs?: WorkoutSessionLog[];
  currentAthlete?: AthleteProfile;
  readinessScore?: number;
  sessionStreak?: number;
  onUpdateLogs: (logs: WorkoutSessionLog[]) => void;
  onOpenLiveWorkout?: () => void;
  onStartWorkout?: (program: WorkoutProgram) => void;
  onNavigateToGraphs?: () => void;
}

export const WorkoutLogsTab: React.FC<WorkoutLogsTabProps> = ({
  logs,
  coachLogs = [],
  squadLogs = [],
  currentAthlete: propAthlete,
  readinessScore,
  sessionStreak,
  onUpdateLogs,
  onOpenLiveWorkout,
  onStartWorkout,
  onNavigateToGraphs,
}) => {
  const { user } = useFirebase();
  const isCoach = Boolean(
    (user?.email && user.email.trim().toLowerCase() === 'risneraryan@gmail.com') ||
    isCoachSession()
  );

  // Current active athlete & filter
  const [currentAthleteState, setCurrentAthleteState] = useState<AthleteProfile>(() => propAthlete || getCurrentAthlete());
  const currentAthlete = propAthlete || currentAthleteState;

  useEffect(() => {
    if (propAthlete) {
      setCurrentAthleteState(propAthlete);
    }
  }, [propAthlete]);

  const [athleteFilter, setAthleteFilter] = useState<'current' | 'all'>('current');
  const athletes = getAthletes();

  // Lift Tracker form state (exact fields from user's template)
  const [exercise, setExercise] = useState<string>('Back Squat');
  const [weight, setWeight] = useState<string>('');
  const [reps, setReps] = useState<string>('');
  const [quickNote, setQuickNote] = useState<string>('');
  const [restSeconds, setRestSeconds] = useState<number>(() => getDefaultRestPeriod('Back Squat'));
  const [hybridLogs, setHybridLogs] = useState<HybridStrengthLogItem[]>([]);

  // Inline exercise note editor state inside expanded session logs
  const [editingExerciseNoteKey, setEditingExerciseNoteKey] = useState<string | null>(null);
  const [draftExerciseNote, setDraftExerciseNote] = useState<string>('');

  // Clear modal and toast notifications
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState<'all' | 'current'>('all');
  const [clearLiftsToo, setClearLiftsToo] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Search & Accordion view
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(logs[0]?.id || null);
  const [sharingWorkout, setSharingWorkout] = useState<ShareableWorkout | null>(null);
  const [sharingInitialMode, setSharingInitialMode] = useState<WorkoutShareMode>('card');
  const [kudosOverrides, setKudosOverrides] = useState<Record<string, string[]>>({});

  // Dedicated inline rest timer state (synchronized with wall clock via useRestTimer)
  const {
    activeTimer: activeRestTimer,
    startTimer: startRestTimer,
    togglePauseResume: toggleRestTimer,
    adjustRemaining: adjustRestTimer,
    stopTimer: stopRestTimer,
  } = useRestTimer();

  // Listen for athlete profile changes or global clear events
  useEffect(() => {
    const handleAthleteChanged = (e: Event) => {
      const customEvent = e as CustomEvent<AthleteProfile>;
      if (customEvent.detail) {
        setCurrentAthleteState(customEvent.detail);
      }
    };

    const handleLogsCleared = () => {
      setHybridLogs([]);
    };

    window.addEventListener('athlete_changed', handleAthleteChanged);
    window.addEventListener('logs_cleared', handleLogsCleared);
    return () => {
      window.removeEventListener('athlete_changed', handleAthleteChanged);
      window.removeEventListener('logs_cleared', handleLogsCleared);
    };
  }, []);

  const handleStartRest = (secs: number, exName: string) => {
    startRestTimer(exName, secs);
  };

  // Load hybridStrengthLogs from localStorage on mount - start fresh with [] by default
  useEffect(() => {
    try {
      const saved = localStorage.getItem('hybridStrengthLogs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setHybridLogs(parsed);
          return;
        }
      }
      setHybridLogs([]);
    } catch (error) {
      console.error('Failed to parse hybridStrengthLogs:', error);
      setHybridLogs([]);
    }
  }, []);

  const handleSaveSet = () => {
    const weightNum = parseFloat(weight);
    const repsNum = parseInt(reps, 10);
    if (!weight || isNaN(weightNum) || !reps || isNaN(repsNum) || weightNum <= 0 || repsNum <= 0) {
      return;
    }

    const estimated1RM = calculate1RM(weightNum, repsNum);
    const todayStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const trimmedQuickNote = quickNote.trim().slice(0, 500);
    const newLogItem: HybridStrengthLogItem = {
      id: Date.now(),
      date: todayStr,
      exercise,
      weight: weightNum.toFixed(1),
      reps: repsNum,
      estimated1RM,
      ...(trimmedQuickNote ? { note: trimmedQuickNote } : {}),
    };

    const updatedHybrid = [newLogItem, ...hybridLogs];
    setHybridLogs(updatedHybrid);
    localStorage.setItem('hybridStrengthLogs', JSON.stringify(updatedHybrid));

    // Play sound and trigger inline rest timer for this exercise
    soundManager.playSetLogged();
    handleStartRest(restSeconds, exercise);

    // Also synchronize this lift as a session log to feed the progress graphs and PR board!
    const muscleGroup: MuscleGroup = exercise.includes('Squat') || exercise.includes('Lunge')
      ? 'Quads'
      : exercise.includes('Deadlift') || exercise.includes('RDL') || exercise.includes('Hip Thrust')
      ? 'Hamstrings & Glutes'
      : exercise.includes('Bench')
      ? 'Chest'
      : exercise.includes('Row') || exercise.includes('Pull-Up')
      ? 'Back'
      : exercise.includes('Press')
      ? 'Shoulders'
      : 'Full Body';

    const newSessionLog: WorkoutSessionLog = {
      id: `session-${Date.now()}`,
      userId: user?.uid,
      athleteId: isCoach ? 'athlete-aj-risner' : currentAthlete.id,
      athleteName: isCoach ? COACH_AJ_NAME : currentAthlete.name,
      userEmail: isCoach ? COACH_AJ_EMAIL : (user?.email || undefined),
      isCoachLog: isCoach,
      workoutTitle: `${exercise} Quick Set`,
      date: getLocalTodayDateStr(),
      startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      endTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      durationMinutes: 15,
      totalVolumeLbs: weightNum * repsNum,
      totalSetsCompleted: 1,
      notes: `Logged via The Tactical Standard Lift Tracker for ${isCoach ? COACH_AJ_NAME : currentAthlete.name}: ${weightNum} lbs × ${repsNum} reps (Est 1RM: ${estimated1RM} lbs).`,
      exercises: [
        {
          exerciseName: exercise,
          muscleGroup,
          ...(trimmedQuickNote ? { userNotes: trimmedQuickNote } : {}),
          sets: [
            {
              setNumber: 1,
              weightLbs: weightNum,
              reps: repsNum,
              rpe: 8,
              estimated1RM,
            },
          ],
        },
      ],
    };

    const updatedSessionLogs = saveWorkoutLog(newSessionLog);
    onUpdateLogs(updatedSessionLogs);

    if (user) {
      saveWorkoutLogToFirestore(newSessionLog, user.uid, user.email || undefined).catch((err) => {
        console.warn('[Firebase] Lift set Firestore sync note:', err);
      });
    }

    setWeight('');
    setReps('');
    setQuickNote('');
  };

  const handleDeleteSet = (id: number) => {
    const updated = hybridLogs.filter((log) => log.id !== id);
    setHybridLogs(updated);
    localStorage.setItem('hybridStrengthLogs', JSON.stringify(updated));
  };

  const handleClearHybridSets = () => {
    if (window.confirm('Clear all recent quick lift sets?')) {
      clearHybridStrengthLogs();
      setHybridLogs([]);
      setToastMessage('Recent lift sets cleared.');
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const [logStreamFilter, setLogStreamFilter] = useState<'all' | 'coach' | 'personal'>('all');

  // Merged logs: Squad Feed + Coach AJ's authentic logs + Current user's logs
  const combinedLogs = useMemo(() => {
    const map = new Map<string, WorkoutSessionLog>();
    (squadLogs || []).forEach((l) => {
      if (l.id.startsWith('coach-log-')) return;
      map.set(l.id, l);
    });
    const validCoachLogs = (coachLogs || []).filter(
      (l) => !l.id.startsWith('coach-log-') && (l.userEmail?.toLowerCase() === COACH_AJ_EMAIL.toLowerCase() || l.isCoachLog)
    );
    validCoachLogs.forEach((l) => {
      const prev = map.get(l.id);
      map.set(l.id, {
        ...prev,
        ...l,
        isCoachLog: true,
        userEmail: COACH_AJ_EMAIL,
        athleteName: COACH_AJ_NAME,
        kudosBy: Array.from(new Set([...(prev?.kudosBy || []), ...(l.kudosBy || [])])),
      });
    });
    (logs || []).forEach((l) => {
      if (l.id.startsWith('coach-log-')) return;
      const existing = map.get(l.id);
      const isLogCoach = Boolean(
        l.isCoachLog ||
          existing?.isCoachLog ||
          (l.userEmail && l.userEmail.trim().toLowerCase() === COACH_AJ_EMAIL.toLowerCase()) ||
          (existing?.userEmail && existing.userEmail.trim().toLowerCase() === COACH_AJ_EMAIL.toLowerCase()) ||
          l.athleteId === 'athlete-aj-risner' ||
          (isCoach && (!l.userId || l.userId === user?.uid))
      );
      map.set(l.id, {
        ...existing,
        ...l,
        isCoachLog: isLogCoach ? true : existing?.isCoachLog,
        userEmail: isLogCoach ? COACH_AJ_EMAIL : (l.userEmail || existing?.userEmail),
        athleteName: isLogCoach ? COACH_AJ_NAME : (l.athleteName || existing?.athleteName),
        kudosBy: Array.from(new Set([...(existing?.kudosBy || []), ...(l.kudosBy || [])])),
      });
    });
    return Array.from(map.values()).sort(
      (a, b) => (b.date + (b.startTime || '')).localeCompare(a.date + (a.startTime || ''))
    );
  }, [logs, coachLogs, squadLogs, isCoach, user?.uid]);

  const actorUid = user?.uid || currentAthlete.id || 'local-operator';

  const getEffectiveKudos = (log: WorkoutSessionLog): string[] => {
    if (kudosOverrides[log.id]) return kudosOverrides[log.id];
    return mergeKudosForLog(log);
  };

  const handleToggleFistBump = async (log: WorkoutSessionLog, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentList = getEffectiveKudos(log);
    const hasAlready = currentList.includes(actorUid);
    const optimisticNext = hasAlready
      ? currentList.filter((uid) => uid !== actorUid)
      : Array.from(new Set([...currentList, actorUid]));

    setKudosOverrides((prev) => ({ ...prev, [log.id]: optimisticNext }));
    soundManager.playSetLogged();

    const persisted = await toggleWorkoutKudos(log.id, actorUid, currentList);
    setKudosOverrides((prev) => ({ ...prev, [log.id]: persisted }));
  };

  const buildEnrichedShareable = (log: WorkoutSessionLog, athleteLabel: string): ShareableWorkout => {
    const resolvedTag = resolveWorkoutAdaptationTag(log);
    const totalSessions = resolveTotalSessions(currentAthlete, personalLogsList);
    const currentRank = currentAthlete.currentRank || getTacticalRankForSessions(totalSessions);
    return workoutLogToShareable(log, athleteLabel, {
      readinessScore,
      currentRank,
      totalSessions,
      sessionStreak,
      adaptationLabel: formatAdaptationTagForCard(resolvedTag),
    });
  };

  const isCoachLogItem = (log: WorkoutSessionLog): boolean => {
    if (log.id.startsWith('coach-log-')) return false;
    return Boolean(
      (log.userEmail && log.userEmail.trim().toLowerCase() === COACH_AJ_EMAIL.toLowerCase()) ||
      log.isCoachLog === true ||
      log.athleteId === 'athlete-aj-risner' ||
      (isCoach && user?.uid && log.userId === user.uid)
    );
  };

  const isCurrentUserOwnLog = (log: WorkoutSessionLog): boolean => {
    if (isCoach) {
      return Boolean(
        isCoachLogItem(log) ||
        (user?.uid && log.userId === user.uid) ||
        log.athleteId === currentAthlete.id ||
        log.athleteId === 'athlete-aj-risner' ||
        !log.athleteId
      );
    }
    return Boolean(
      !isCoachLogItem(log) &&
      ((user?.uid && log.userId === user.uid) ||
        log.athleteId === currentAthlete.id ||
        !log.athleteId)
    );
  };

  const coachLogsList = useMemo(() => {
    return combinedLogs.filter(isCoachLogItem);
  }, [combinedLogs, isCoach, user?.uid]);

  const personalLogsList = useMemo(() => {
    return combinedLogs.filter(isCurrentUserOwnLog);
  }, [combinedLogs, currentAthlete.id, isCoach, user?.uid]);

  const handleSaveExerciseNoteOnLog = (log: WorkoutSessionLog, exIndex: number) => {
    const cleanedNote = draftExerciseNote.trim().slice(0, 500);
    const updatedExercises = (log.exercises || []).map((ex, idx) =>
      idx === exIndex
        ? { ...ex, userNotes: cleanedNote || undefined }
        : ex
    );
    const updatedLog: WorkoutSessionLog = {
      ...log,
      userId: log.userId || user?.uid,
      exercises: updatedExercises,
    };
    const updatedLocal = saveWorkoutLog(updatedLog);
    onUpdateLogs(updatedLocal);
    if (user) {
      saveWorkoutLogToFirestore(updatedLog, user.uid, user.email || undefined).catch((err) => {
        console.warn('[Firebase] Exercise note update sync note:', err);
      });
    }
    setEditingExerciseNoteKey(null);
    setDraftExerciseNote('');
    setToastMessage(cleanedNote ? 'Exercise note saved to log.' : 'Exercise note cleared.');
    setTimeout(() => setToastMessage(null), 2500);
  };

  const latestCoachLog = coachLogsList[0] || null;

  const handleAdoptCoachSession = (log: WorkoutSessionLog) => {
    const adoptedProgram: WorkoutProgram = {
      id: `coach-session-${log.id}`,
      title: log.workoutTitle.startsWith("Coach AJ's") ? log.workoutTitle : `Coach AJ's: ${log.workoutTitle}`,
      subtitle: 'Coach AJ Risner Verified Tactical Session',
      category: 'Hybrid',
      frequency: 'Tactical Session',
      estimatedDurationMinutes: log.durationMinutes || 60,
      description: `Adopted directly from Coach AJ Risner's verified tactical session (${log.date}). Total volume: ${log.totalVolumeLbs.toLocaleString()} lbs across ${log.totalSetsCompleted} sets. Notes: ${log.notes || 'Tactical protocol followed.'}`,
      exercises: log.exercises.map((ex, idx) => {
        const isBw = isBodyweightExercise(ex.exerciseName);
        const isTimedEx = Boolean(ex.isTimed || isExerciseTimed(ex.exerciseName));
        return {
          id: `adopted-ex-${idx}-${Date.now()}`,
          name: ex.exerciseName,
          muscleGroup: ex.muscleGroup,
          type: isTimedEx ? 'cardio' : undefined,
          defaultSets: Math.max(1, ex.sets.length),
          targetReps: isTimedEx
            ? ex.sets.map((s) => s.timeFormatted).filter(Boolean).join('/') || '45s'
            : ex.sets.map((s) => s.reps).filter(Boolean).join('/') || '8-10',
          targetRpe: ex.sets[0]?.rpe || 8.5,
          weight_lbs: isBw ? 0 : (ex.sets[0]?.weightLbs ?? 0),
          restPeriodSeconds: 90,
          notes: `Coach AJ Logged: ${ex.sets
            .map((s) =>
              s.timeFormatted
                ? s.timeFormatted
                : !isBw && s.weightLbs > 0
                ? `${s.weightLbs} lbs × ${s.reps}`
                : `${s.reps} reps`
            )
            .join(', ')}.`,
        };
      })
    };

    if (onStartWorkout) {
      onStartWorkout(adoptedProgram);
    } else if (onOpenLiveWorkout) {
      onOpenLiveWorkout();
    }
  };

  const handleDeleteSession = (logId: string) => {
    const target = combinedLogs.find((l) => l.id === logId);
    if (target && isCoachLogItem(target) && !isCoach) {
      setToastMessage("Coach AJ's workout logs are verified and protected.");
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    if (window.confirm('Delete this workout log entry?')) {
      const updated = deleteWorkoutLog(logId);
      onUpdateLogs(updated);
      if (user) {
        deleteWorkoutLogFromFirestore(logId).catch((err) => {
          console.warn('[Firebase] Delete Firestore log note:', err);
        });
      }
    }
  };

  const handleExecuteClear = () => {
    if (clearScope === 'all') {
      if (!isCoach) {
        const updated = clearAthleteWorkoutLogs(currentAthlete.id);
        onUpdateLogs(updated);
        if (clearLiftsToo) {
          clearHybridStrengthLogs();
          setHybridLogs([]);
        }
        setToastMessage(`Cleared personal workout history.`);
      } else {
        const updated = clearAllWorkoutLogs();
        onUpdateLogs(updated);
        if (clearLiftsToo) {
          clearHybridStrengthLogs();
          setHybridLogs([]);
        }
        setToastMessage('All workout logs & lift records cleared across all athletes.');
      }
    } else {
      const updated = clearAthleteWorkoutLogs(currentAthlete.id);
      onUpdateLogs(updated);
      if (clearLiftsToo) {
        clearHybridStrengthLogs();
        setHybridLogs([]);
      }
      setToastMessage(`Cleared all workout history for ${currentAthlete.name}.`);
    }

    setIsClearModalOpen(false);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Filter logs based on chosen stream: 'all' | 'coach' | 'personal'
  const athleteScopedLogs = useMemo(() => {
    if (logStreamFilter === 'coach') {
      return coachLogsList;
    }
    if (logStreamFilter === 'personal') {
      return personalLogsList;
    }
    // 'all' stream:
    if (isCoach) {
      if (athleteFilter === 'current') {
        return combinedLogs.filter(isCurrentUserOwnLog);
      }
      return combinedLogs;
    }
    // For non-coach athletes: show Coach AJ's logs + their personal logs!
    return combinedLogs;
  }, [logStreamFilter, coachLogsList, personalLogsList, combinedLogs, isCoach, athleteFilter, currentAthlete.id, user?.uid]);

  const filteredSessionLogs = athleteScopedLogs.filter((log) => {
    const q = searchQuery.toLowerCase();
    return (
      log.workoutTitle.toLowerCase().includes(q) ||
      log.date.includes(q) ||
      (log.notes && log.notes.toLowerCase().includes(q)) ||
      log.exercises.some(
        (e) =>
          e.exerciseName.toLowerCase().includes(q) ||
          (e.userNotes && e.userNotes.toLowerCase().includes(q))
      )
    );
  });

  const exportData = () => {
    const exportPayload = {
      quickLiftLogs: hybridLogs,
      sessionLogs: logs,
      exportedAt: new Date().toISOString(),
    };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportPayload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `The_Tactical_Standard_Lifts_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Switcher between Logs and Progress */}
      {onNavigateToGraphs && (
        <div className="flex justify-center">
          <div className="inline-flex p-1 bg-[#0e1217] border border-zinc-800 rounded-2xl shadow-lg">
            <button
              type="button"
              className="px-3.5 sm:px-4 py-2 bg-amber-500 text-black font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-black" />
              <span>Workout Logs &amp; Sets</span>
            </button>
            <button
              type="button"
              onClick={onNavigateToGraphs}
              className="px-3.5 sm:px-4 py-2 text-zinc-400 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
              <span>Progress Graphs</span>
            </button>
          </div>
        </div>
      )}

      {/* COACH AJ RISNER LIVE TACTICAL LOGBOOK HERO BANNER */}
      <div className="bg-[#0e1217] border border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <ShieldCheck className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                <span className="uppercase tracking-wider text-amber-400 font-black">
                  Head Coach Protocol · Live Broadcast
                </span>
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <span className="text-zinc-400 font-bold">
                  {COACH_AJ_EMAIL}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white font-athletic uppercase tracking-wide mt-1">
                Coach AJ Risner's Real-Time Tactical Logbook
              </h2>
              <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed max-w-2xl">
                Every tactical workout, heavy compound set, and conditioning split completed by Coach AJ is broadcast live to every warfighter. Review the weights, reps, effort, and notes below, or run his exact workout.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start md:self-auto flex-wrap">
            {latestCoachLog && (
              <button
                type="button"
                onClick={() => handleAdoptCoachSession(latestCoachLog)}
                className="px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs tracking-wider shadow-lg flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                <Zap className="w-3.5 h-3.5 fill-black" />
                <span>Run Coach AJ's Latest</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLogStreamFilter('coach');
                const el = document.getElementById('comprehensive-session-history');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3 py-2.5 rounded-xl border border-amber-500/40 bg-zinc-900 hover:bg-zinc-800 text-amber-300 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Coach Logs ({coachLogsList.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Branded Header Banner */}
      <div className="text-center mb-6">
        <div className="inline-flex items-center justify-center p-4 bg-amber-500/10 rounded-2xl mb-4 border border-amber-500/25">
          <div className="text-amber-400">
            <Dumbbell className="w-8 h-8" />
          </div>
        </div>
        <h1 className="text-3xl sm:text-4xl font-black uppercase text-white tracking-wide font-athletic">
          Lift <span className="text-amber-400">Tracker</span>
        </h1>
        <p className="text-zinc-400 text-sm mt-1">
          Log your main lifts to drive progressive overload across The Tactical Standard protocols.
        </p>
      </div>

      {/* QUICK SET LOGGER */}
      <div className="bg-[#0e1217] p-5 sm:p-6 rounded-2xl border border-zinc-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Flame className="w-4 h-4" />
            Quick Set Logging
          </span>
          <span className="text-[11px] text-zinc-500 font-mono">
            Auto-calculates 1RM &amp; updates graphs
          </span>
        </div>

        {/* Exercise Dropdown */}
        <div>
          <select 
            value={exercise}
            onChange={(e) => {
              const nextEx = e.target.value;
              setExercise(nextEx);
              setRestSeconds(getDefaultRestPeriod(nextEx));
            }}
            className="w-full bg-[#090b0d] border border-zinc-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-amber-500 transition-colors font-medium"
          >
            {TEMPLATE_EXERCISES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
        </div>

        {/* Weight & Reps inputs */}
        <div className="flex gap-3">
          <input 
            type="number" 
            step="0.5"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder="Weight (lbs)"
            className="flex-1 bg-[#090b0d] border border-zinc-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-amber-500 transition-colors placeholder:text-zinc-600 font-mono tabular-nums"
          />
          <input 
            type="number" 
            value={reps}
            onChange={(e) => setReps(e.target.value)}
            placeholder="Reps"
            className="w-28 bg-[#090b0d] border border-zinc-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-amber-500 transition-colors placeholder:text-zinc-600 font-mono tabular-nums"
          />
        </div>

        {/* Optional Exercise Note */}
        <div>
          <input
            type="text"
            maxLength={500}
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            placeholder="Optional note for this exercise (belt/wraps, bar height, cue, or feel)..."
            className="w-full bg-[#090b0d] border border-zinc-800 text-zinc-100 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-amber-500 transition-colors placeholder:text-zinc-500"
          />
        </div>

        {/* Rest Period Customizer for this Lift */}
        <div className="pt-2 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Rest Interval ({exercise}):
            </span>
            <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30 tabular-nums">
              {restSeconds}s
            </span>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {[
              { label: '45s', val: 45 },
              { label: '60s', val: 60 },
              { label: '90s', val: 90 },
              { label: '2m', val: 120 },
              { label: '3m', val: 180 },
              { label: '4m', val: 240 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => setRestSeconds(p.val)}
                className={`px-2 py-1 text-xs font-mono rounded transition-all cursor-pointer tabular-nums ${
                  restSeconds === p.val
                    ? 'bg-amber-500 text-black font-black'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
            <div className="flex items-center border-l border-zinc-800 pl-1 ml-1">
              <button
                type="button"
                onClick={() => setRestSeconds((prev) => Math.max(15, prev - 15))}
                className="px-1.5 py-0.5 text-xs font-mono bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded cursor-pointer tabular-nums"
                title="Minus 15 seconds"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => setRestSeconds((prev) => Math.max(15, prev + 15))}
                className="px-1.5 py-0.5 text-xs font-mono bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded ml-1 cursor-pointer tabular-nums"
                title="Plus 15 seconds"
              >
                +15s
              </button>
            </div>
          </div>
        </div>

        {/* Action Buttons: Log Set + Manual Start Timer */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button 
            onClick={handleSaveSet}
            className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-black px-6 py-3.5 rounded-xl transition-all text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 tabular-nums"
          >
            <Plus className="w-4 h-4" />
            Log Set &amp; Start Rest ({restSeconds}s)
          </button>

          <button
            type="button"
            onClick={() => handleStartRest(restSeconds, exercise)}
            className="px-5 py-3.5 bg-zinc-900 hover:bg-zinc-800 text-amber-300 hover:text-white border border-amber-500/30 rounded-xl transition-all text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 tabular-nums"
            title="Start Rest Timer now"
          >
            <Clock className="w-4 h-4" />
            Timer Only ({restSeconds}s)
          </button>
        </div>

        {/* Inline Active Rest Countdown Banner */}
        {activeRestTimer && (
          <div className="mt-3 bg-[#090b0d] border border-amber-500/40 rounded-xl p-3 animate-in fade-in duration-200">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`w-2 h-2 rounded-full shrink-0 ${activeRestTimer.secondsRemaining === 0 ? 'bg-emerald-500' : activeRestTimer.isRunning ? 'bg-amber-400' : 'bg-zinc-500'}`} />
                <span className="text-xs font-bold text-zinc-300 truncate">
                  {activeRestTimer.secondsRemaining === 0 ? 'Rest Finished!' : `Resting: ${activeRestTimer.exerciseName}`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeRestTimer.secondsRemaining > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleRestTimer(exercise, restSeconds)}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-mono font-black flex items-center gap-1 cursor-pointer shadow-sm tabular-nums"
                    >
                      {activeRestTimer.isRunning ? (
                        <Pause className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current ml-0.5" />
                      )}
                      <span>{activeRestTimer.secondsRemaining}s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => adjustRestTimer(30)}
                      className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-mono rounded-lg transition-colors cursor-pointer tabular-nums"
                      title="Add 30s"
                    >
                      +30s
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartRest(restSeconds, exercise)}
                    className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-black rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    Restart
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => stopRestTimer()}
                  className="p-1 text-zinc-400 hover:text-amber-400 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Dismiss timer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            {activeRestTimer.secondsRemaining > 0 && (
              <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-1000 ease-linear rounded-full"
                  style={{
                    width: `${Math.min(100, (activeRestTimer.secondsRemaining / (activeRestTimer.totalSeconds || 1)) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* RECENT SETS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-zinc-400 text-xs font-bold uppercase tracking-wider">
            Recent Sets
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-zinc-500 font-mono text-xs tabular-nums">
              {hybridLogs.length} sets logged
            </span>
            {hybridLogs.length > 0 && (
              <button
                type="button"
                onClick={handleClearHybridSets}
                className="text-[11px] text-zinc-500 hover:text-amber-400 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
              >
                Clear Sets
              </button>
            )}
          </div>
        </div>

        {hybridLogs.length === 0 ? (
          <p className="text-zinc-600 text-sm italic text-center py-6 bg-[#0e1217]/60 rounded-xl border border-zinc-800 border-dashed">
            No lifts logged yet. Start tracking your PRs.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {hybridLogs.slice(0, 9).map((log) => {
              const defaultRest = getDefaultRestPeriod(log.exercise);
              return (
                <div 
                  key={log.id} 
                  className="flex flex-col justify-between bg-[#0e1217] hover:bg-[#141a21] p-4 rounded-xl border border-zinc-800 hover:border-zinc-700 transition-all gap-3"
                >
                  <div className="flex justify-between items-start">
                    <div className="flex flex-col min-w-0 pr-2">
                      <span className="text-white font-bold text-sm mb-1 truncate">
                        {log.exercise}
                      </span>
                      <span className="text-zinc-300 font-mono text-xs tabular-nums">
                        <strong className="text-white text-sm">{log.weight}</strong>{' '}
                        <span className="text-zinc-500 font-normal">lbs</span> ×{' '}
                        <strong className="text-white text-sm">{log.reps}</strong>{' '}
                        <span className="text-zinc-500 font-normal">reps</span>
                      </span>
                      {log.estimated1RM && (
                        <span className="text-[11px] font-mono text-amber-400 mt-1 font-semibold tabular-nums">
                          Est. 1RM: {log.estimated1RM} lbs
                        </span>
                      )}
                      {log.note && (
                        <span className="text-[11px] text-amber-200/85 mt-1.5 flex items-start gap-1 leading-snug">
                          <StickyNote className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                          <span>{log.note}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <span className="text-zinc-500 text-[10px] font-mono mb-2 tabular-nums">
                        {log.date}
                      </span>
                      <button 
                        onClick={() => handleDeleteSet(log.id)} 
                        className="text-zinc-600 hover:text-red-500 transition-colors p-1 cursor-pointer"
                        title="Delete set"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Rest Timer Trigger for this lift */}
                  <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                      Rest: {defaultRest}s
                    </span>
                    <button
                      onClick={() => handleStartRest(defaultRest, log.exercise)}
                      className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-amber-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer border border-zinc-700/60"
                      title={`Start ${defaultRest}s rest timer for ${log.exercise}`}
                    >
                      <Clock className="w-3 h-3 text-amber-400" />
                      Rest Timer
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FULL WORKOUT SESSION LOGS SECTION */}
      <div id="comprehensive-session-history" className="pt-6 border-t border-zinc-800 space-y-4 scroll-mt-20">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg font-black text-white uppercase tracking-wide font-athletic">
                Comprehensive Session History
              </h3>
              <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                {athleteScopedLogs.length} {athleteScopedLogs.length === 1 ? 'Session' : 'Sessions'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Full multi-exercise workouts logged through the Live Workout Tracker.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Athlete Scope Toggle - strictly restricted to Coach AJ only */}
            {isCoach && (
              <div className="flex items-center bg-[#090b0d] border border-zinc-800 rounded-xl p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAthleteFilter('current')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    athleteFilter === 'current'
                      ? 'bg-amber-500 text-black font-black shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {currentAthlete.name.split(' ')[0]}'s Logs
                </button>
                <button
                  type="button"
                  onClick={() => setAthleteFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    athleteFilter === 'all'
                      ? 'bg-amber-500 text-black font-black shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  All Warfighters ({logs.length})
                </button>
              </div>
            )}

            {/* Clear All Logs Button */}
            <button
              type="button"
              onClick={() => setIsClearModalOpen(true)}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-bold rounded-xl border border-zinc-700 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="Clear workout history"
            >
              <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
              Clear Logs
            </button>

            <button
              onClick={exportData}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl border border-zinc-700 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>
        </div>

        {/* 3-Way Log Stream Selector: All / Coach AJ Protocol / My Workouts */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-1.5 bg-[#0e1217] border border-zinc-800 rounded-2xl">
          <div className="flex items-center gap-1 bg-[#090b0d] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setLogStreamFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                logStreamFilter === 'all'
                  ? 'bg-amber-500 text-black font-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>Squad Feed</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${logStreamFilter === 'all' ? 'bg-black/20 text-black' : 'bg-zinc-800 text-zinc-300'}`}>
                {combinedLogs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLogStreamFilter('coach')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                logStreamFilter === 'coach'
                  ? 'bg-amber-500 text-black font-black shadow-md'
                  : 'text-amber-400 hover:text-amber-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Coach AJ's Logs</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${logStreamFilter === 'coach' ? 'bg-black/20 text-black' : 'bg-amber-500/20 text-amber-300'}`}>
                {coachLogsList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLogStreamFilter('personal')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                logStreamFilter === 'personal'
                  ? 'bg-zinc-700 text-white font-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>My Workouts</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-black/40 font-mono">
                {personalLogsList.length}
              </span>
            </button>
          </div>

          <div className="text-[11px] font-mono text-zinc-400 px-2 sm:px-3">
            {logStreamFilter === 'coach' ? (
              <span className="text-amber-300 font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-amber-400" />
                Coach AJ Protocol · risneraryan@gmail.com
              </span>
            ) : logStreamFilter === 'personal' ? (
              <span>Your personal training logs</span>
            ) : (
              <span>Showing all verified coach &amp; warfighter sessions</span>
            )}
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative w-full">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search workout sessions by exercise, date, or notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#0e1217] border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Sessions Accordion or Empty State */}
        {filteredSessionLogs.length === 0 ? (
          <div className="p-8 sm:p-12 text-center rounded-2xl border border-zinc-800 bg-[#0e1217]/60 flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-[#090b0d] border border-zinc-800 flex items-center justify-center text-zinc-500 mb-3">
              <History className="w-7 h-7 text-amber-400" />
            </div>
            <h4 className="text-lg font-black text-white font-athletic uppercase tracking-wider">
              {logStreamFilter === 'coach'
                ? 'No Tactical Workouts Logged by Coach AJ Yet'
                : logs.length === 0 
                ? 'Workout Logbook Fresh & Cleared'
                : athleteFilter === 'current'
                ? `No Logged Sessions for ${currentAthlete.name}`
                : 'No Matching Workout Sessions Found'}
            </h4>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-md mt-1 mb-5 leading-relaxed">
              {logStreamFilter === 'coach'
                ? 'Coach AJ (risneraryan@gmail.com) has not completed a workout yet. The moment Coach AJ completes and logs a session, it will appear here in real time.'
                : logs.length === 0
                ? "All warfighters start with a clean slate. Launch an active workout session to log sets, timed runs, and track your progressive overload."
                : athleteFilter === 'current'
                ? `${currentAthlete.name} has no recorded workouts yet. Start a session to track progress for this profile.`
                : 'Try adjusting your search query or clear your filter to view logged sessions.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {onOpenLiveWorkout && (
                <button
                  type="button"
                  onClick={onOpenLiveWorkout}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-lg flex items-center gap-2 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
                >
                  <Dumbbell className="w-4 h-4" />
                  Start Live Workout Session
                </button>
              )}
              {athleteFilter === 'current' && logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAthleteFilter('all')}
                  className="px-3.5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                >
                  View All Warfighters ({logs.length} total)
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSessionLogs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const isCoachItem = isCoachLogItem(log);
              const adaptationTag = resolveWorkoutAdaptationTag(log);
              const kudosList = getEffectiveKudos(log);
              const hasFistBumped = kudosList.includes(actorUid);
              const canDeleteLog = isCoach || isCurrentUserOwnLog(log);

              return (
                <div
                  key={log.id}
                  className={`rounded-2xl border transition-all overflow-hidden ${
                    isCoachItem
                      ? isExpanded
                        ? 'bg-[#0e1217] border-amber-500/50 shadow-2xl'
                        : 'bg-[#0e1217]/80 hover:bg-[#141a21] border-amber-500/30 hover:border-amber-500/50'
                      : isExpanded
                      ? 'bg-[#141a21] border-zinc-700 shadow-xl'
                      : 'bg-[#0e1217] hover:bg-[#141a21] border-zinc-800'
                  }`}
                >
                  <div
                    onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between cursor-pointer gap-3 sm:gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isCoachItem
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                          : 'bg-zinc-900 border-zinc-700 text-amber-400'
                      }`}>
                        {isCoachItem ? (
                          <ShieldCheck className="w-5 h-5 text-amber-400" />
                        ) : (
                          <Calendar className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-base font-bold text-white tracking-wide truncate max-w-full">
                            {log.workoutTitle}
                          </h4>
                          <AdaptationTagBadge tag={adaptationTag} />
                          {isCoachItem ? (
                            <span className="text-[10px] font-mono font-bold text-amber-300 flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-amber-400" />
                              Coach AJ · {COACH_AJ_EMAIL}
                            </span>
                          ) : (
                            (log.athleteName || log.athleteId) && (
                              <span className="text-[10px] font-mono text-zinc-400">
                                {athletes.find((a) => a.id === log.athleteId)?.name || log.athleteName || 'Warfighter'}
                              </span>
                            )
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-zinc-400 mt-0.5 font-mono tabular-nums flex-wrap">
                          <span>{log.date}</span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-zinc-500" />
                            {log.durationMinutes}m
                          </span>
                          <span>·</span>
                          <span className="text-amber-400 font-bold">
                            {log.totalVolumeLbs.toLocaleString()} lbs
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                      {/* 1-Tap Effort-Based Kudos ("Fist Bump") */}
                      <FistBumpButton
                        count={kudosList.length}
                        isActive={hasFistBumped}
                        onToggle={(e) => handleToggleFistBump(log, e)}
                      />

                      {/* Share Card CTA button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const athleteLabel = isCoachItem
                            ? COACH_AJ_NAME
                            : athletes.find((a) => a.id === log.athleteId)?.name ||
                              log.athleteName ||
                              currentAthlete.name;
                          setSharingInitialMode('card');
                          setSharingWorkout(buildEnrichedShareable(log, athleteLabel));
                        }}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-amber-300 border border-zinc-700/80 hover:border-amber-500/40 whitespace-nowrap shrink-0"
                        title="Open 9:16 Shareable Post-Workout Story Card"
                      >
                        <Share2 className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Share Card</span>
                      </button>

                      {/* Adopt / Run Session CTA button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAdoptCoachSession(log);
                        }}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 whitespace-nowrap shrink-0"
                        title="Load this session into live workout tracker"
                      >
                        <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        <span className="hidden sm:inline">Run Session</span>
                      </button>

                      {/* Deletion protection: Only owners or Coach AJ can delete */}
                      {canDeleteLog && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSession(log.id);
                          }}
                          className="p-1.5 text-zinc-500 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                          title="Delete workout entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}

                      <div className="text-zinc-400">
                        {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="px-4 pb-5 pt-2 border-t border-zinc-800 space-y-3 bg-[#090b0d]/60">
                      {log.notes && (
                        <div className={`p-3 rounded-xl border text-xs italic ${
                          isCoachItem
                            ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                            : 'bg-[#090b0d] border-zinc-800 text-zinc-300'
                        }`}>
                          <div className="flex items-center gap-1.5 mb-1 not-italic font-bold text-[10px] uppercase font-mono tracking-wider text-amber-400">
                            {isCoachItem && <ShieldCheck className="w-3.5 h-3.5" />}
                            <span>{isCoachItem ? "Coach AJ's Tactical Protocol Notes" : "Warfighter Session Notes"}</span>
                          </div>
                          "{log.notes}"
                        </div>
                      )}

                      <div className="space-y-2.5">
                        {log.exercises.map((ex, idx) => {
                          const noteKey = `${log.id}::${idx}`;
                          const isEditingNote = editingExerciseNoteKey === noteKey;
                          const canEditExerciseNote = !isCoachItem || isCoach;

                          return (
                          <div
                            key={idx}
                            className="bg-[#090b0d] rounded-xl border border-zinc-800/80 p-3"
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-xs font-bold text-white tracking-wide">
                                {ex.exerciseName}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {canEditExerciseNote && !isEditingNote && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingExerciseNoteKey(noteKey);
                                      setDraftExerciseNote(ex.userNotes || '');
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[10px] font-semibold text-zinc-300 hover:text-amber-300 flex items-center gap-1 transition-colors cursor-pointer"
                                    title={ex.userNotes ? 'Edit exercise note' : 'Add exercise note'}
                                  >
                                    {ex.userNotes ? (
                                      <>
                                        <Pencil className="w-2.5 h-2.5 text-amber-400" />
                                        <span>Edit Note</span>
                                      </>
                                    ) : (
                                      <>
                                        <StickyNote className="w-2.5 h-2.5 text-amber-400" />
                                        <span>+ Note</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                  {ex.sets.length} sets
                                </span>
                              </div>
                            </div>

                            {isEditingNote ? (
                              <div className="mb-2.5 space-y-2">
                                <textarea
                                  rows={2}
                                  maxLength={500}
                                  value={draftExerciseNote}
                                  onChange={(e) => setDraftExerciseNote(e.target.value)}
                                  placeholder="Note anything to remember for this exercise..."
                                  className="w-full bg-[#0e1217] border border-amber-500/50 rounded-lg px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none resize-none"
                                  autoFocus
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingExerciseNoteKey(null);
                                      setDraftExerciseNote('');
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveExerciseNoteOnLog(log, idx)}
                                    className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-black cursor-pointer"
                                  >
                                    Save Note
                                  </button>
                                </div>
                              </div>
                            ) : ex.userNotes ? (
                              <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200/95 flex items-start gap-1.5 leading-relaxed">
                                <StickyNote className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                <span>{ex.userNotes}</span>
                              </div>
                            ) : null}

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {ex.sets.map((set) => {
                                const isInterval = Boolean(ex.isIntervalRun || isIntervalRunExercise(ex.exerciseName));
                                const isCarry = Boolean(!isInterval && (ex.isCarryDistance || isCarryDistanceExercise(ex.exerciseName)));
                                const isTimed = Boolean(!isInterval && !isCarry && (set.isTimed || ex.isTimed || Boolean(set.timeFormatted)));
                                return (
                                  <div
                                    key={set.setNumber}
                                    className={`p-2 rounded-lg border text-xs flex flex-col justify-between tabular-nums ${
                                      isTimed || isInterval
                                        ? 'bg-emerald-950/20 border-emerald-500/30' 
                                        : 'bg-[#0e1217] border-zinc-800'
                                    }`}
                                  >
                                    <div className="text-[10px] text-zinc-500 font-mono flex items-center justify-between">
                                      <span>SET {set.setNumber}</span>
                                      {set.rpe && <EffortBadge rpe={set.rpe} />}
                                    </div>
                                    {isInterval ? (
                                      <div className="font-mono font-bold text-sm text-emerald-400 my-0.5">
                                        {set.distanceMeters || set.reps}m
                                        {set.timeFormatted
                                          ? ` · ${set.timeFormatted}`
                                          : set.timeSeconds
                                          ? ` · ${Math.floor(set.timeSeconds / 60)}:${set.timeSeconds % 60 < 10 ? '0' : ''}${set.timeSeconds % 60}`
                                          : ''}
                                      </div>
                                    ) : isCarry ? (
                                      <div className="font-mono font-bold text-sm text-white my-0.5">
                                        {set.weightLbs} lbs × {set.distanceMeters || set.reps}m
                                      </div>
                                    ) : isTimed ? (
                                      <div className="font-mono font-bold text-sm text-emerald-400 my-0.5">
                                        {set.timeFormatted || (set.timeSeconds ? `${Math.floor(set.timeSeconds / 60)}:${set.timeSeconds % 60 < 10 ? '0' : ''}${set.timeSeconds % 60}` : 'Done')}
                                        {set.distanceMiles ? ` · ${set.distanceMiles} mi` : ''}
                                        {set.weightLbs > 0 ? ` · ${set.weightLbs} lbs` : ''}
                                      </div>
                                    ) : (
                                      <div className="font-mono font-bold text-sm text-white my-0.5">
                                        {set.weightLbs} lbs × {set.reps}
                                      </div>
                                    )}
                                    <div className="text-[10px] font-mono text-amber-400">
                                      {isInterval
                                        ? 'Interval Split'
                                        : isCarry
                                        ? 'Loaded Carry'
                                        : !isTimed && set.estimated1RM
                                        ? `1RM: ${set.estimated1RM} lbs`
                                        : isTimed
                                        ? set.distanceMiles && set.timeSeconds
                                          ? `${((set.timeSeconds / 60) / set.distanceMiles).toFixed(1)} min/mi`
                                          : 'Timed Effort'
                                        : ''}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          );
                        })}
                      </div>

                      {/* Coach AJ Protocol Action Bar */}
                      <div className="pt-3 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                          {isCoachItem ? (
                            <>
                              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                              <span className="text-amber-300/90">
                                Verified protocol log by Coach AJ Risner ({COACH_AJ_EMAIL})
                              </span>
                            </>
                          ) : (
                            <span>Session logged for {athletes.find((a) => a.id === log.athleteId)?.name || currentAthlete.name}</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const athleteLabel = isCoachItem
                                ? COACH_AJ_NAME
                                : athletes.find((a) => a.id === log.athleteId)?.name ||
                                  log.athleteName ||
                                  currentAthlete.name;
                              setSharingInitialMode('selfie');
                              setSharingWorkout(buildEnrichedShareable(log, athleteLabel));
                            }}
                            className="px-4 py-2 bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 font-bold text-xs rounded-xl border border-amber-500/40 transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 whitespace-nowrap"
                          >
                            <Camera className="w-3.5 h-3.5 text-amber-400" />
                            <span>Selfie Overlay</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const athleteLabel = isCoachItem
                                ? COACH_AJ_NAME
                                : athletes.find((a) => a.id === log.athleteId)?.name ||
                                  log.athleteName ||
                                  currentAthlete.name;
                              setSharingInitialMode('card');
                              setSharingWorkout(buildEnrichedShareable(log, athleteLabel));
                            }}
                            className="px-4 py-2 bg-[#141a21] hover:bg-[#1b2330] text-zinc-100 hover:text-amber-300 font-bold text-xs rounded-xl border border-zinc-700 hover:border-amber-500/50 transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 whitespace-nowrap"
                          >
                            <Share2 className="w-3.5 h-3.5 text-amber-400" />
                            <span>Share Card</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAdoptCoachSession(log)}
                            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black uppercase text-xs tracking-wider rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-amber-950/40 active:scale-95 whitespace-nowrap"
                          >
                            <Zap className="w-3.5 h-3.5 fill-black" />
                            <span>Run This Workout Live</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-zinc-900 border border-emerald-500/40 text-emerald-300 text-xs font-semibold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-zinc-500 hover:text-zinc-300 ml-2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clear Logs Confirmation Modal */}
      {isClearModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0e1217] border border-zinc-800 rounded-3xl max-w-md w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-zinc-800/80">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white font-athletic uppercase tracking-wide">
                      Clear Workout Logs
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Reset history for a fresh start
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsClearModalOpen(false)}
                  className="text-zinc-500 hover:text-zinc-300 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-zinc-300 leading-relaxed">
                Choose whether to reset workout history across all profiles or only clear logs for the active warfighter ({currentAthlete.name}):
              </p>

              <div className="space-y-2.5">
                <label
                  onClick={() => setClearScope('all')}
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    clearScope === 'all'
                      ? 'bg-amber-950/30 border-amber-500/70 text-white'
                      : 'bg-[#090b0d] border-zinc-800 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <input
                    type="radio"
                    name="clearScope"
                    checked={clearScope === 'all'}
                    onChange={() => setClearScope('all')}
                    className="mt-0.5 accent-amber-500"
                  />
                  <div className="text-xs">
                    <div className="font-bold text-white flex items-center gap-2">
                      Clear All Warfighters&apos; Logs
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        Global Fresh Start
                      </span>
                    </div>
                    <p className="text-zinc-400 mt-0.5 text-[11px] leading-relaxed tabular-nums">
                      Wipes all workout history across all profiles ({logs.length} total logged sessions).
                    </p>
                  </div>
                </label>

                <label
                  onClick={() => setClearScope('current')}
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    clearScope === 'current'
                      ? 'bg-amber-950/30 border-amber-500/70 text-white'
                      : 'bg-[#090b0d] border-zinc-800 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <input
                    type="radio"
                    name="clearScope"
                    checked={clearScope === 'current'}
                    onChange={() => setClearScope('current')}
                    className="mt-0.5 accent-amber-500"
                  />
                  <div className="text-xs">
                    <div className="font-bold text-white">
                      Clear Only {currentAthlete.name}&apos;s Logs
                    </div>
                    <p className="text-zinc-400 mt-0.5 text-[11px] leading-relaxed">
                      Wipes only sessions logged by {currentAthlete.name}. Other profiles&apos; progress remains preserved.
                    </p>
                  </div>
                </label>
              </div>

              <div className="pt-2 border-t border-zinc-800/80">
                <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearLiftsToo}
                    onChange={(e) => setClearLiftsToo(e.target.checked)}
                    className="rounded border-zinc-700 accent-amber-500"
                  />
                  <span className="tabular-nums">Also clear recent Quick Lift Tracker sets ({hybridLogs.length} sets)</span>
                </label>
              </div>

              <div className="p-3 bg-amber-950/20 border border-amber-700/40 rounded-xl flex items-start gap-2.5 text-[11px] text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>This action cannot be undone. Cleared workout logs and PR graph data will be reset.</span>
              </div>
            </div>

            <div className="p-4 bg-[#090b0d] border-t border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsClearModalOpen(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteClear}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-black text-xs rounded-xl shadow-lg flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {clearScope === 'all' ? 'Clear All Logs (Total Reset)' : `Clear ${currentAthlete.name}'s Logs`}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Social Media Workout Share & Selfie Overlay Modal */}
      <WorkoutShareModal
        workout={sharingWorkout}
        initialMode={sharingInitialMode}
        onClose={() => setSharingWorkout(null)}
      />
    </div>
  );
};

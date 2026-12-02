import React, { useState, useEffect, useMemo } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Heart,
  Moon,
  Scale,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  X,
} from 'lucide-react';
import { AthleteProfile, BodyweightEntry, RecoveryCheckIn, WorkoutSessionLog } from '../types';
import {
  calculateReadinessScore,
  getLocalTodayDateStr,
  markDailyReadinessCompletedToday,
} from '../utils/readinessEngine';

interface DailyReadinessModalProps {
  isOpen: boolean;
  athlete: AthleteProfile;
  logs: WorkoutSessionLog[];
  userId?: string | null;
  userEmail?: string | null;
  onComplete: (updatedAthlete: AthleteProfile) => void;
  onClose?: () => void;
  allowDismiss?: boolean;
}

export const DailyReadinessModal: React.FC<DailyReadinessModalProps> = ({
  isOpen,
  athlete,
  logs,
  userId,
  userEmail,
  onComplete,
  onClose,
  allowDismiss = true,
}) => {
  const todayStr = getLocalTodayDateStr();
  const formattedToday = useMemo(() => {
    try {
      return new Date().toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return todayStr;
    }
  }, [todayStr]);

  const [sleepHours, setSleepHours] = useState<number>(
    athlete.lastRecoveryCheckIn?.sleepHours ?? 7.5
  );
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5>(
    athlete.lastRecoveryCheckIn?.sleepQuality ?? 4
  );
  const [muscleSoreness, setMuscleSoreness] = useState<1 | 2 | 3 | 4 | 5>(
    athlete.lastRecoveryCheckIn?.muscleSoreness ?? 2
  );
  const [shiftStress, setShiftStress] = useState<1 | 2 | 3 | 4 | 5>(
    athlete.lastRecoveryCheckIn?.shiftStress ?? 2
  );
  const [logWeightToday, setLogWeightToday] = useState<boolean>(true);
  const [weightInput, setWeightInput] = useState<string>(
    athlete.weightLbs ? String(athlete.weightLbs) : '185'
  );
  const [restingHrInput, setRestingHrInput] = useState<string>(
    athlete.restingHr ? String(athlete.restingHr) : '54'
  );
  const [savedBanner, setSavedBanner] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setSleepHours(athlete.lastRecoveryCheckIn?.sleepHours ?? 7.5);
      setSleepQuality(athlete.lastRecoveryCheckIn?.sleepQuality ?? 4);
      setMuscleSoreness(athlete.lastRecoveryCheckIn?.muscleSoreness ?? 2);
      setShiftStress(athlete.lastRecoveryCheckIn?.shiftStress ?? 2);
      setWeightInput(athlete.weightLbs ? String(athlete.weightLbs) : '185');
      setRestingHrInput(athlete.restingHr ? String(athlete.restingHr) : '54');
      setSavedBanner(false);
    }
  }, [isOpen, athlete]);

  // Real-time preview of the athlete's Readiness Score based on current form answers
  const previewReadiness = useMemo(() => {
    const parsedWeight = parseFloat(weightInput);
    const validWeight =
      logWeightToday && !isNaN(parsedWeight) && parsedWeight > 50 && parsedWeight < 500
        ? Math.round(parsedWeight * 10) / 10
        : athlete.weightLbs;

    const previewCheckIn: RecoveryCheckIn = {
      id: 'preview-checkin',
      date: todayStr,
      sleepHours,
      sleepQuality,
      muscleSoreness,
      shiftStress,
      createdAt: new Date().toISOString(),
    };

    const previewWeightHistory: BodyweightEntry[] =
      logWeightToday && validWeight
        ? [
            { id: 'preview-bw', date: todayStr, weightLbs: validWeight },
            ...(athlete.weightHistory || []).filter((w) => w.date !== todayStr),
          ]
        : athlete.weightHistory || [];

    const previewAthlete: AthleteProfile = {
      ...athlete,
      weightLbs: validWeight || athlete.weightLbs,
      weightHistory: previewWeightHistory,
      lastRecoveryCheckIn: previewCheckIn,
    };

    return calculateReadinessScore(previewAthlete, logs);
  }, [
    athlete,
    logs,
    todayStr,
    sleepHours,
    sleepQuality,
    muscleSoreness,
    shiftStress,
    logWeightToday,
    weightInput,
  ]);

  const handleDismiss = () => {
    markDailyReadinessCompletedToday(athlete, userId, userEmail);
    if (onClose) {
      onClose();
    } else {
      onComplete(athlete);
    }
  };

  useEffect(() => {
    if (!isOpen || !allowDismiss) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, allowDismiss, athlete, userId, userEmail]);

  if (!isOpen) return null;

  const isHighFatigue = sleepHours <= 5.5 || shiftStress >= 4 || muscleSoreness >= 4;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const parsedHr = restingHrInput ? parseInt(restingHrInput, 10) : undefined;
    const parsedWeight = parseFloat(weightInput);
    const validWeight =
      logWeightToday && !isNaN(parsedWeight) && parsedWeight > 50 && parsedWeight < 500
        ? Math.round(parsedWeight * 10) / 10
        : undefined;

    const newCheckIn: RecoveryCheckIn = {
      id: `rec-${Date.now()}`,
      date: todayStr,
      sleepHours,
      sleepQuality,
      muscleSoreness,
      shiftStress,
      restingHr: !isNaN(parsedHr || NaN) ? parsedHr : undefined,
      createdAt: new Date().toISOString(),
    };

    const currentRecoveryHistory = athlete.recoveryHistory || [];
    const updatedRecoveryHistory = [
      newCheckIn,
      ...currentRecoveryHistory.filter((r) => r.date !== todayStr),
    ];

    let updatedWeightHistory = athlete.weightHistory || [];
    if (validWeight !== undefined) {
      const newWeightEntry: BodyweightEntry = {
        id: `bw-${Date.now()}`,
        date: todayStr,
        weightLbs: validWeight,
      };
      updatedWeightHistory = [
        newWeightEntry,
        ...updatedWeightHistory.filter((w) => w.date !== todayStr),
      ];
    }

    const updatedAthlete: AthleteProfile = {
      ...athlete,
      weightLbs: validWeight !== undefined ? validWeight : athlete.weightLbs,
      weightHistory: updatedWeightHistory,
      lastRecoveryCheckIn: newCheckIn,
      recoveryHistory: updatedRecoveryHistory,
      restingHr: newCheckIn.restingHr || athlete.restingHr,
    };

    markDailyReadinessCompletedToday(updatedAthlete, userId, userEmail);
    setSavedBanner(true);

    setTimeout(() => {
      onComplete(updatedAthlete);
    }, 350);
  };

  return (
    <div
      onClick={allowDismiss ? handleDismiss : undefined}
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg bg-gradient-to-b from-[#141a21] via-[#0e1217] to-[#090b0d] border-2 border-amber-500/45 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 my-auto max-h-[94vh] overflow-y-auto"
      >
        {/* Top Accent Line */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-600 via-amber-400 to-emerald-500 rounded-t-3xl" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800/90 pb-3.5 pt-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/45 flex items-center justify-center text-amber-400 shrink-0 shadow-md">
              <BatteryCharging className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                  Daily First-Login Check-In
                </span>
                <span className="text-[10px] font-mono text-zinc-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-amber-400" />
                  {formattedToday}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white font-athletic uppercase tracking-wide mt-0.5">
                Daily Combat Readiness Questionnaire
              </h2>
            </div>
          </div>

          {allowDismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Exit readiness check-in"
              className="min-h-[36px] text-xs font-mono text-zinc-300 hover:text-white px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 hover:border-zinc-500 cursor-pointer shrink-0 inline-flex items-center gap-1.5 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          )}
        </div>

        {/* Live Readiness Preview Banner */}
        <div className="p-3.5 rounded-2xl bg-[#090b0d] border border-amber-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex flex-col items-center justify-center font-mono tabular-nums font-black border shrink-0 ${
                previewReadiness.overallScore >= 85
                  ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                  : previewReadiness.overallScore >= 70
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                  : 'bg-orange-950/80 border-orange-500/50 text-orange-300'
              }`}
            >
              <span className="text-lg leading-none">{previewReadiness.overallScore}</span>
              <span className="text-[8px] uppercase opacity-75">Index</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-mono uppercase text-zinc-400">
                  Service Member: <strong className="text-white">{athlete.name}</strong>
                </span>
                <span
                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${previewReadiness.statusBadgeColor}`}
                >
                  {previewReadiness.tier}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug tabular-nums">
                Recovery: <strong className="text-amber-400">{previewReadiness.recoveryScore}%</strong> • Weight Consistency:{' '}
                <strong className="text-emerald-400">{previewReadiness.weightConsistencyScore}%</strong> • 7d Lifts:{' '}
                <strong className="text-amber-300">
                  {previewReadiness.workoutsCompleted7d}/{previewReadiness.targetWorkoutsPerWeek}
                </strong>
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Question 1: Sleep Hours */}
          <div className="space-y-2 bg-[#090b0d] p-3.5 rounded-2xl border border-zinc-800/90">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-amber-400" />
                <span>1. Hours of Sleep Last Night</span>
              </span>
              <span className="font-mono tabular-nums font-black text-sm text-amber-400">
                {sleepHours} hrs
              </span>
            </div>

            <input
              type="range"
              min="3.5"
              max="10"
              step="0.5"
              value={sleepHours}
              onChange={(e) => setSleepHours(parseFloat(e.target.value))}
              className="w-full accent-amber-500 h-2 bg-zinc-800 rounded-lg cursor-pointer"
            />

            <div className="grid grid-cols-5 gap-1.5 pt-0.5">
              {[4.5, 5.5, 6.5, 7.5, 8.5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSleepHours(preset)}
                  className={`py-1 rounded-lg text-[10px] font-mono tabular-nums font-bold border transition cursor-pointer ${
                    sleepHours === preset
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#0e1217] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {preset}h
                </button>
              ))}
            </div>
          </div>

          {/* Question 2: Sleep Restfulness / Quality */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-200 block">
              2. Sleep Quality &amp; Restfulness
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { val: 1, label: 'Poor' },
                { val: 2, label: 'Restless' },
                { val: 3, label: 'Normal' },
                { val: 4, label: 'Good' },
                { val: 5, label: 'Deep' },
              ].map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => setSleepQuality(item.val as 1 | 2 | 3 | 4 | 5)}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    sleepQuality === item.val
                      ? 'bg-amber-500 border-amber-400 text-black font-bold shadow-md shadow-amber-500/20'
                      : 'bg-[#090b0d] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-mono font-black block">{item.val}</span>
                  <span className="text-[9px] block leading-tight">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Question 3: Muscle & Joint Soreness */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-200 block">
              3. Muscle &amp; Joint Soreness (DOMS)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { val: 1, label: 'Fresh' },
                { val: 2, label: 'Mild' },
                { val: 3, label: 'Moderate' },
                { val: 4, label: 'Heavy' },
                { val: 5, label: 'Extreme' },
              ].map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => setMuscleSoreness(item.val as 1 | 2 | 3 | 4 | 5)}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    muscleSoreness === item.val
                      ? 'bg-amber-500 border-amber-400 text-black font-bold shadow-md shadow-amber-500/20'
                      : 'bg-[#090b0d] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-mono font-black block">{item.val}</span>
                  <span className="text-[9px] block leading-tight">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Question 4: Operational Tempo & CNS Stress */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-200 block">
              4. Duty Tempo Strain &amp; CNS Stress
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { val: 1, label: 'Calm' },
                { val: 2, label: 'Routine' },
                { val: 3, label: 'Active' },
                { val: 4, label: 'Heavy' },
                { val: 5, label: 'Critical' },
              ].map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => setShiftStress(item.val as 1 | 2 | 3 | 4 | 5)}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    shiftStress === item.val
                      ? 'bg-amber-500 border-amber-400 text-black font-bold shadow-md shadow-amber-500/20'
                      : 'bg-[#090b0d] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-mono font-black block">{item.val}</span>
                  <span className="text-[9px] block leading-tight">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Question 5: Bodyweight & Resting HR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#090b0d] p-3.5 rounded-2xl border border-zinc-800/90">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-emerald-400" />
                  <span>5. Scale Weight (lbs)</span>
                </label>
                <label className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logWeightToday}
                    onChange={(e) => setLogWeightToday(e.target.checked)}
                    className="accent-emerald-500 rounded cursor-pointer"
                  />
                  <span>Log Today</span>
                </label>
              </div>
              <input
                type="number"
                step="0.1"
                disabled={!logWeightToday}
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder="e.g. 185"
                className="w-full bg-[#0e1217] border border-zinc-700 focus:border-emerald-500 disabled:opacity-50 rounded-xl px-3 py-2 text-white text-xs font-mono tabular-nums font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5 mb-1">
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                <span>Resting HR (Optional)</span>
              </label>
              <input
                type="number"
                value={restingHrInput}
                onChange={(e) => setRestingHrInput(e.target.value)}
                placeholder="e.g. 54 bpm"
                className="w-full bg-[#0e1217] border border-zinc-700 focus:border-amber-500 rounded-xl px-3 py-2 text-white text-xs font-mono tabular-nums font-bold focus:outline-none"
              />
            </div>
          </div>

          {/* Operational Fatigue Auto-Regulation Advisory if High Fatigue */}
          {isHighFatigue && (
            <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-500/40 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-amber-200/90 leading-relaxed">
                <strong className="text-amber-300 uppercase font-mono block">
                  Operational Fatigue Calibration Active
                </strong>
                High duty stress, soreness, or restricted sleep (&le;5.5h) detected. Mandate the{' '}
                <strong>DIME Warm-Up Protocol</strong> before training and utilize the Program Adaptation
                Engine&apos;s Bad Shift / High-Tempo Protocol if needed.
              </div>
            </div>
          )}

          {savedBanner && (
            <div className="p-2.5 rounded-xl bg-emerald-950/90 border border-emerald-500/60 text-emerald-200 text-xs font-bold text-center flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Daily Readiness Calibrated! Syncing profile...</span>
            </div>
          )}

          {/* Submit & Exit CTAs */}
          <div className="pt-1 space-y-2">
            <button
              type="submit"
              className="w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-black text-xs sm:text-sm font-black font-athletic uppercase tracking-wider shadow-lg shadow-amber-500/25 transition cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Log Today&apos;s Readiness &amp; Continue</span>
            </button>

            {allowDismiss && (
              <button
                type="button"
                onClick={handleDismiss}
                className="w-full py-2.5 px-4 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 hover:border-zinc-600 text-zinc-300 hover:text-white text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>Skip for Today &amp; Exit Check-In</span>
              </button>
            )}

            <p className="text-[10px] font-mono text-zinc-400 text-center mt-1">
              Optional daily check-in • Log to calibrate your Combat Readiness Index or exit anytime
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};

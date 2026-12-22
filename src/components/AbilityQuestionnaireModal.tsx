import React, { useState, useMemo, useEffect } from 'react';
import {
  X, ShieldCheck, Dumbbell, Activity, CheckCircle2,
  ArrowRight, ArrowLeft, Award, Zap,
  RefreshCw, Check, Target, AlertTriangle
} from 'lucide-react';
import { AftAgeBracket, AthleteProfile, ProgramKey, QuestionnaireAnswers } from '../types';
import {
  PUSH_UP_OPTIONS,
  PULL_UP_OPTIONS,
  AEROBIC_OPTIONS,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  getGoalOptionsForTrack,
  getDefaultGoalForTrack,
  getPatPrepOptionsForTrack,
  mapExperienceToLevel,
  mapLevelToExperience,
  calculateProgramRecommendation,
  RecommendationResult
} from '../utils/questionnaireEngine';
import {
  AFT_AGE_BRACKETS,
  calculateAftScore,
  formatSecondsToClock,
  parseClockToSeconds,
} from '../utils/aftScoringEngine';
import { recommendProgramFromAftResult } from '../utils/aftWeaknessRecommender';
import { getStoredPtTestLogs } from '../utils/storage';
import { TacticalStandardCompanyEmblem } from './BrandingLogos';
import { MasterProfileSelectors } from './MasterProfileSelectors';
import { useFirebase } from '../context/FirebaseContext';
import { useMasterProfile } from '../context/MasterProfileContext';
import { isOwnerAdminEmail } from '../utils/programAccess';

interface AbilityQuestionnaireModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentAthlete: AthleteProfile;
  onSaveQuestionnaire: (answers: QuestionnaireAnswers, recommendedProgram: ProgramKey) => void;
  onOpenAIGenerator?: () => void;
}

export const AbilityQuestionnaireModal: React.FC<AbilityQuestionnaireModalProps> = ({
  isOpen,
  onClose,
  currentAthlete,
  onSaveQuestionnaire,
  onOpenAIGenerator,
}) => {
  const { user } = useFirebase();
  const { profile, setLevel } = useMasterProfile();
  const isAdmin = isOwnerAdminEmail(user?.email || currentAthlete?.email);
  const existing = currentAthlete.questionnaire;

  const activeTrack = profile.track;
  const trackLabel =
    activeTrack === 'law_enforcement'
      ? 'Law Enforcement'
      : activeTrack === 'general'
      ? 'General Athlete'
      : 'Military';
  const trackGoalOptions = useMemo(() => getGoalOptionsForTrack(activeTrack), [activeTrack]);
  const patPrepOptions = useMemo(() => getPatPrepOptionsForTrack(activeTrack), [activeTrack]);

  // Step 1: PT/PAT Test Trigger & Physical Capacity Benchmarks
  const [preparingForPat, setPreparingForPat] = useState<QuestionnaireAnswers['preparingForPat']>(
    existing?.preparingForPat || 'no_general_tactical'
  );
  const [pushUpScore, setPushUpScore] = useState<QuestionnaireAnswers['pushUpScore']>(
    existing?.pushUpScore || '15_to_30'
  );
  const [pullUpScore, setPullUpScore] = useState<QuestionnaireAnswers['pullUpScore']>(
    existing?.pullUpScore || '1_to_5'
  );
  const [aerobicScore, setAerobicScore] = useState<QuestionnaireAnswers['aerobicScore']>(
    existing?.aerobicScore || '10_30_to_13_min'
  );

  // Step 2: Training logistics & ability level (synced with MasterProfile level)
  const [equipmentAccess, setEquipmentAccess] = useState<QuestionnaireAnswers['equipmentAccess']>(
    existing?.equipmentAccess || 'full_tactical_gym'
  );
  const [liftingExperience, setLiftingExperience] = useState<QuestionnaireAnswers['liftingExperience']>(
    () => mapLevelToExperience(profile.level)
  );
  const [weeklyDays, setWeeklyDays] = useState<QuestionnaireAnswers['weeklyDays']>(
    existing?.weeklyDays || 4
  );
  const [injuryConstraints, setInjuryConstraints] = useState<string>(
    existing?.injuryConstraints || ''
  );

  // Step 3: Track-specific Goals
  const [primaryGoalCategory, setPrimaryGoalCategory] = useState<QuestionnaireAnswers['primaryGoalCategory']>(() => {
    const validIds = getGoalOptionsForTrack(profile.track).map((g) => g.id);
    if (existing?.primaryGoalCategory && validIds.includes(existing.primaryGoalCategory)) {
      return existing.primaryGoalCategory;
    }
    return getDefaultGoalForTrack(profile.track);
  });

  // Wizard state: 1, 2, 3, 4 (Result)
  const [currentStep, setCurrentStep] = useState<number>(existing ? 4 : 1);
  const [recommendation, setRecommendation] = useState<RecommendationResult | null>(() => {
    if (existing) {
      const validIds = getGoalOptionsForTrack(profile.track).map((g) => g.id);
      const goalForTrack =
        existing.primaryGoalCategory && validIds.includes(existing.primaryGoalCategory)
          ? existing.primaryGoalCategory
          : getDefaultGoalForTrack(profile.track);
      return calculateProgramRecommendation({
        athleteTrack: profile.track,
        abilityLevel: profile.level,
        preparingForPat: existing.preparingForPat,
        pushUpScore: existing.pushUpScore,
        pullUpScore: existing.pullUpScore,
        aerobicScore: existing.aerobicScore,
        equipmentAccess: existing.equipmentAccess,
        liftingExperience: mapLevelToExperience(profile.level),
        weeklyDays: existing.weeklyDays,
        primaryGoalCategory: goalForTrack,
        injuryConstraints: existing.injuryConstraints,
      });
    }
    return null;
  });

  const [appliedProgramMsg, setAppliedProgramMsg] = useState<string | null>(null);

  // Matcher mode: Standard 3-step Ability Assessment vs Direct AFT Score Weakness Matcher (Military only)
  const [matcherMode, setMatcherMode] = useState<'questionnaire' | 'aft_weakness'>('questionnaire');

  // Keep liftingExperience synced whenever user changes Experience Level in MasterProfileSelectors
  useEffect(() => {
    setLiftingExperience(mapLevelToExperience(profile.level));
  }, [profile.level]);

  // Keep matcherMode & primaryGoalCategory valid whenever user switches Military / Law Enforcement / General
  useEffect(() => {
    if (activeTrack !== 'military' && matcherMode === 'aft_weakness') {
      setMatcherMode('questionnaire');
    }
    const validIds = trackGoalOptions.map((g) => g.id);
    if (!validIds.includes(primaryGoalCategory)) {
      setPrimaryGoalCategory(getDefaultGoalForTrack(activeTrack));
    }
  }, [activeTrack, trackGoalOptions, primaryGoalCategory, matcherMode]);

  // If user is already viewing Step 4 Results and changes Track or Ability Level, recalculate live
  useEffect(() => {
    if (currentStep !== 4) return;
    const validIds = trackGoalOptions.map((g) => g.id);
    const effectiveGoal = validIds.includes(primaryGoalCategory)
      ? primaryGoalCategory
      : getDefaultGoalForTrack(activeTrack);
    setRecommendation(
      calculateProgramRecommendation({
        athleteTrack: activeTrack,
        abilityLevel: profile.level,
        preparingForPat: activeTrack === 'general' ? 'no_general_tactical' : preparingForPat,
        pushUpScore,
        pullUpScore,
        aerobicScore,
        equipmentAccess,
        liftingExperience: mapLevelToExperience(profile.level),
        weeklyDays,
        primaryGoalCategory: effectiveGoal,
        injuryConstraints,
      })
    );
  }, [
    currentStep,
    activeTrack,
    profile.level,
    trackGoalOptions,
    preparingForPat,
    pushUpScore,
    pullUpScore,
    aerobicScore,
    equipmentAccess,
    weeklyDays,
    primaryGoalCategory,
    injuryConstraints,
  ]);

  const latestSavedAft = useMemo(() => {
    const logs = getStoredPtTestLogs().filter((r) => r.testType === 'aft');
    if (logs.length === 0) return null;
    return [...logs].sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))[0];
  }, [isOpen]);

  const [aftStandard, setAftStandard] = useState<'combat' | 'general'>(() => latestSavedAft?.standard || 'combat');
  const [aftSex, setAftSex] = useState<'male' | 'female'>(() => latestSavedAft?.sex || 'male');
  const [aftAgeBracket, setAftAgeBracket] = useState<AftAgeBracket>(() => latestSavedAft?.ageBracket || '22-26');
  const [aftMdlLbs, setAftMdlLbs] = useState<number>(() => {
    const ev = latestSavedAft?.events.find((e) => e.key === 'mdl');
    return ev?.rawValue ?? 240;
  });
  const [aftHrpReps, setAftHrpReps] = useState<number>(() => {
    const ev = latestSavedAft?.events.find((e) => e.key === 'hrp');
    return ev?.rawValue ?? 38;
  });
  const [aftSdcClock, setAftSdcClock] = useState<string>(() => {
    const ev = latestSavedAft?.events.find((e) => e.key === 'sdc');
    return ev ? formatSecondsToClock(ev.rawValue) : '1:50';
  });
  const [aftPlkClock, setAftPlkClock] = useState<string>(() => {
    const ev = latestSavedAft?.events.find((e) => e.key === 'plk');
    return ev ? formatSecondsToClock(ev.rawValue) : '2:45';
  });
  const [aftTwoMileClock, setAftTwoMileClock] = useState<string>(() => {
    const ev = latestSavedAft?.events.find((e) => e.key === '2mr');
    return ev ? formatSecondsToClock(ev.rawValue) : '16:15';
  });

  const liveAftResult = useMemo(
    () =>
      calculateAftScore({
        standard: aftStandard,
        sex: aftSex,
        ageBracket: aftAgeBracket,
        mdlLbs: Math.max(0, Number(aftMdlLbs) || 0),
        hrpReps: Math.max(0, Number(aftHrpReps) || 0),
        sdcSeconds: parseClockToSeconds(aftSdcClock),
        plkSeconds: parseClockToSeconds(aftPlkClock),
        twoMileSeconds: parseClockToSeconds(aftTwoMileClock),
      }),
    [aftStandard, aftSex, aftAgeBracket, aftMdlLbs, aftHrpReps, aftSdcClock, aftPlkClock, aftTwoMileClock]
  );

  const liveAftRecommendation = useMemo(
    () => recommendProgramFromAftResult(liveAftResult),
    [liveAftResult]
  );

  if (!isOpen) return null;

  const handleApplyAftRecommendedProgram = (programKey: ProgramKey, programTitle: string) => {
    const tier: QuestionnaireAnswers['fitnessTier'] =
      liveAftResult.totalScore >= 445
        ? 'Special Operations Tier'
        : liveAftResult.totalScore >= 340
        ? 'Operational Service Member'
        : 'Recruit Foundation';

    const finalAnswers: QuestionnaireAnswers = {
      completedAt: new Date().toISOString(),
      athleteTrack: 'military',
      abilityLevel: profile.level,
      preparingForPat: 'yes_upcoming_pat',
      pushUpScore: aftHrpReps >= 50 ? 'over_50' : aftHrpReps >= 30 ? '30_to_50' : aftHrpReps >= 15 ? '15_to_30' : 'under_15',
      pullUpScore,
      aerobicScore:
        parseClockToSeconds(aftTwoMileClock) <= 840
          ? 'sub_10_30'
          : parseClockToSeconds(aftTwoMileClock) <= 1020
          ? '10_30_to_13_min'
          : parseClockToSeconds(aftTwoMileClock) <= 1200
          ? '13_to_16_min'
          : 'under_1_mile',
      equipmentAccess,
      liftingExperience,
      weeklyDays,
      primaryGoalCategory:
        programKey === 'aft_protocol'
          ? 'aft_specific_testing'
          : programKey === 'tactical_hypertrophy'
          ? 'muscle_armor_hypertrophy'
          : programKey === 'hybrid_protocol'
          ? 'hybrid_strength_running'
          : programKey === 'military_prep'
          ? 'military_prep_foundation'
          : programKey === 'military_cut'
          ? 'military_cut_recomp'
          : programKey === 'universal_pat'
          ? 'universal_pat_testing'
          : 'complete_apex_peak',
      ...(injuryConstraints.trim() ? { injuryConstraints: injuryConstraints.trim() } : {}),
      recommendedProgramKey: programKey,
      recommendedProgramTitle: programTitle,
      recommendationReason: `AFT Score (${liveAftResult.totalScore}/500) · Primary Weakness: ${liveAftRecommendation.primaryWeakness.label} (${liveAftRecommendation.primaryWeakness.points} pts). ${liveAftRecommendation.primaryProgram.rationale}`,
      recommendedStartingWeek: 1,
      fitnessTier: tier,
    };

    onSaveQuestionnaire(finalAnswers, programKey);
    setAppliedProgramMsg(`Enrolled in ${programTitle} (targeting ${liveAftRecommendation.primaryWeakness.shortCode})!`);
    setTimeout(() => {
      setAppliedProgramMsg(null);
      onClose();
    }, 800);
  };

  const handleCalculateRecommendation = () => {
    const validIds = trackGoalOptions.map((g) => g.id);
    const effectiveGoal = validIds.includes(primaryGoalCategory)
      ? primaryGoalCategory
      : getDefaultGoalForTrack(activeTrack);

    const result = calculateProgramRecommendation({
      athleteTrack: activeTrack,
      abilityLevel: profile.level,
      preparingForPat: activeTrack === 'general' ? 'no_general_tactical' : preparingForPat,
      pushUpScore,
      pullUpScore,
      aerobicScore,
      equipmentAccess,
      liftingExperience,
      weeklyDays,
      primaryGoalCategory: effectiveGoal,
      injuryConstraints,
    });
    setRecommendation(result);
    setCurrentStep(4);
  };

  const handleApplyProgram = (overrideProgramKey?: ProgramKey) => {
    if (!recommendation) return;

    const chosenKey = overrideProgramKey || recommendation.programKey;
    const validIds = trackGoalOptions.map((g) => g.id);
    const effectiveGoal = validIds.includes(primaryGoalCategory)
      ? primaryGoalCategory
      : getDefaultGoalForTrack(activeTrack);

    // Sync MasterProfile ability level to the recommendation's resolved level
    if (recommendation.abilityLevel !== profile.level) {
      setLevel(recommendation.abilityLevel).catch(() => {});
    }

    const finalAnswers: QuestionnaireAnswers = {
      completedAt: new Date().toISOString(),
      athleteTrack: recommendation.athleteTrack,
      abilityLevel: recommendation.abilityLevel,
      preparingForPat: activeTrack === 'general' ? 'no_general_tactical' : preparingForPat,
      pushUpScore,
      pullUpScore,
      aerobicScore,
      equipmentAccess,
      liftingExperience: mapLevelToExperience(recommendation.abilityLevel),
      weeklyDays,
      primaryGoalCategory: effectiveGoal,
      ...(injuryConstraints.trim() ? { injuryConstraints: injuryConstraints.trim() } : {}),
      recommendedProgramKey: chosenKey,
      recommendedProgramTitle: recommendation.programTitle,
      recommendationReason: recommendation.primaryRationale,
      recommendedStartingWeek: recommendation.startingWeek,
      fitnessTier: recommendation.fitnessTier,
    };

    onSaveQuestionnaire(finalAnswers, chosenKey);
    setAppliedProgramMsg(
      chosenKey === 'custom_ai'
        ? 'Launching Adaptive Program Engine...'
        : `Enrolled in ${recommendation.programTitle}!`
    );
    setTimeout(() => {
      setAppliedProgramMsg(null);
      onClose();
      if (chosenKey === 'custom_ai') {
        onOpenAIGenerator?.();
      }
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#090b0d] border border-amber-500/35 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Top Tactical Brass Accent Bar */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-600 via-amber-400 to-emerald-500" />

        {/* Modal Top Rail */}
        <div className="p-4 sm:p-5 border-b border-zinc-800 bg-[#0e1217] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <TacticalStandardCompanyEmblem size="sm" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-400 font-athletic">
                    Combat Readiness Assessment
                  </span>
                  <span className="text-[10px] bg-amber-500/15 border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded font-mono tabular-nums">
                    {matcherMode === 'aft_weakness'
                      ? 'AFT Weakness Match'
                      : currentStep <= 3
                      ? `Step ${currentStep} of 3`
                      : 'Diagnostic Match'}
                  </span>
                </div>
                <h2 className="text-sm sm:text-base font-black text-white font-athletic tracking-wide uppercase">
                  Physical Ability &amp; Program Matcher
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer"
              title="Close Assessment"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Segmented Switcher: Ability Questionnaire (and AFT Score Matcher for Military track) */}
          <div className="inline-flex p-1 rounded-xl bg-[#090b0d] border border-zinc-800 gap-1">
            <button
              type="button"
              onClick={() => setMatcherMode('questionnaire')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                matcherMode === 'questionnaire'
                  ? 'bg-amber-400 text-[#090b0d]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Ability Questionnaire</span>
            </button>
            {activeTrack === 'military' && (
              <button
                type="button"
                onClick={() => setMatcherMode('aft_weakness')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  matcherMode === 'aft_weakness'
                    ? 'bg-amber-400 text-[#090b0d]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Match by AFT Score</span>
              </button>
            )}
          </div>
        </div>

        {/* Step Progress Bar */}
        {matcherMode === 'questionnaire' && (
          <div className="w-full bg-zinc-900 h-1 shrink-0">
            <div
              className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${(Math.min(currentStep, 3) / 3) * 100}%` }}
            />
          </div>
        )}

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">
          {/* Master Profile Track (Military / Law Enforcement / General) & Ability Level Selector */}
          <div className="bg-[#0e1217] border border-amber-500/30 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Athlete Profile: Track &amp; Ability Level
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                Directly shapes your goal options &amp; recommended program
              </span>
            </div>
            <MasterProfileSelectors compact />
          </div>

          {/* ============================================================ */}
          {/* MODE B: MATCH BY AFT SCORE (WEAKNESS-TARGETED RECOMMENDER)  */}
          {/* ============================================================ */}
          {matcherMode === 'aft_weakness' && (
            <div className="space-y-5 animate-tab-fade">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <Target className="w-4 h-4 text-amber-400" />
                    <span>Enter Your 5-Event AFT Score</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    We rank all 5 events to pinpoint your #1 point bottleneck and match you to the program built to fix it.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="px-3 py-1.5 rounded-xl bg-[#0e1217] border border-zinc-800 text-right">
                    <span className="text-[10px] font-mono uppercase text-zinc-400 block">Composite</span>
                    <span className="text-base font-black font-mono tabular-nums text-white">
                      {liveAftResult.totalScore}
                      <span className="text-xs font-normal text-zinc-500">/500</span>
                    </span>
                  </div>
                  <div
                    className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 ${
                      liveAftResult.passed
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                        : 'bg-red-950/40 border-red-500/40 text-red-300'
                    }`}
                  >
                    {liveAftResult.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-400" />
                    )}
                    <span>{liveAftResult.passed ? 'PASS' : 'FAIL'}</span>
                  </div>
                </div>
              </div>

              {/* Compact Standard / Sex / Age Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-[#0e1217] p-1 rounded-xl border border-zinc-800 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setAftStandard('combat')}
                    className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      aftStandard === 'combat' ? 'bg-amber-400 text-[#090b0d]' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Combat (≥350)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAftStandard('general')}
                    className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      aftStandard === 'general' ? 'bg-amber-400 text-[#090b0d]' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    General (≥300)
                  </button>
                </div>

                <div className="bg-[#0e1217] p-1 rounded-xl border border-zinc-800 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={aftStandard === 'combat'}
                    onClick={() => setAftSex('male')}
                    className={`py-1.5 rounded-lg text-xs font-bold ${
                      aftStandard === 'combat'
                        ? 'bg-zinc-800 text-zinc-400 cursor-not-allowed'
                        : aftSex === 'male'
                        ? 'bg-amber-400 text-[#090b0d] cursor-pointer'
                        : 'text-zinc-400 hover:text-white cursor-pointer'
                    }`}
                  >
                    {aftStandard === 'combat' ? 'Sex-Neutral' : 'Male'}
                  </button>
                  <button
                    type="button"
                    disabled={aftStandard === 'combat'}
                    onClick={() => setAftSex('female')}
                    className={`py-1.5 rounded-lg text-xs font-bold ${
                      aftStandard === 'combat'
                        ? 'text-zinc-600 cursor-not-allowed'
                        : aftSex === 'female'
                        ? 'bg-amber-400 text-[#090b0d] cursor-pointer'
                        : 'text-zinc-400 hover:text-white cursor-pointer'
                    }`}
                  >
                    Female
                  </button>
                </div>

                <select
                  aria-label="AFT Age Bracket"
                  value={aftAgeBracket}
                  onChange={(e) => setAftAgeBracket(e.target.value as AftAgeBracket)}
                  className="px-3 py-2 rounded-xl bg-[#0e1217] border border-zinc-800 text-xs font-mono font-bold text-white focus:outline-none focus:border-amber-400"
                >
                  {AFT_AGE_BRACKETS.map((b) => (
                    <option key={b} value={b}>
                      Age {b}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5 Event Compact Input Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="p-3 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold text-zinc-300">MDL (lbs)</span>
                    <span className={liveAftResult.events[0].passed ? 'text-amber-400 font-bold' : 'text-red-400 font-bold'}>
                      {liveAftResult.events[0].points}pt
                    </span>
                  </div>
                  <input
                    type="number"
                    min={60}
                    max={500}
                    step={10}
                    value={aftMdlLbs}
                    onChange={(e) => setAftMdlLbs(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#090b0d] border border-zinc-700 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold text-zinc-300">HRP (reps)</span>
                    <span className={liveAftResult.events[1].passed ? 'text-amber-400 font-bold' : 'text-red-400 font-bold'}>
                      {liveAftResult.events[1].points}pt
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={aftHrpReps}
                    onChange={(e) => setAftHrpReps(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#090b0d] border border-zinc-700 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold text-zinc-300">SDC (m:ss)</span>
                    <span className={liveAftResult.events[2].passed ? 'text-amber-400 font-bold' : 'text-red-400 font-bold'}>
                      {liveAftResult.events[2].points}pt
                    </span>
                  </div>
                  <input
                    type="text"
                    value={aftSdcClock}
                    onChange={(e) => setAftSdcClock(e.target.value)}
                    placeholder="1:50"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#090b0d] border border-zinc-700 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold text-zinc-300">PLK (m:ss)</span>
                    <span className={liveAftResult.events[3].passed ? 'text-amber-400 font-bold' : 'text-red-400 font-bold'}>
                      {liveAftResult.events[3].points}pt
                    </span>
                  </div>
                  <input
                    type="text"
                    value={aftPlkClock}
                    onChange={(e) => setAftPlkClock(e.target.value)}
                    placeholder="2:45"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#090b0d] border border-zinc-700 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#0e1217] border border-zinc-800 space-y-1.5 col-span-2 sm:col-span-1">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="font-bold text-zinc-300">2MR (m:ss)</span>
                    <span className={liveAftResult.events[4].passed ? 'text-amber-400 font-bold' : 'text-red-400 font-bold'}>
                      {liveAftResult.events[4].points}pt
                    </span>
                  </div>
                  <input
                    type="text"
                    value={aftTwoMileClock}
                    onChange={(e) => setAftTwoMileClock(e.target.value)}
                    placeholder="16:15"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#090b0d] border border-zinc-700 text-sm font-mono font-bold text-white tabular-nums focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Weakness-Matched Recommendation Card */}
              <div className="p-5 rounded-2xl bg-[#0e1217] border-2 border-amber-400 shadow-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 block">
                      #1 Weakness: {liveAftRecommendation.primaryWeakness.label} ({liveAftRecommendation.primaryWeakness.points} pts · +{liveAftRecommendation.primaryWeakness.pointsToMax} pts available)
                    </span>
                    <h4 className="text-lg sm:text-xl font-black text-white font-athletic uppercase tracking-wide mt-0.5">
                      {liveAftRecommendation.primaryProgram.title}
                    </h4>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold">
                    {liveAftRecommendation.primaryProgram.durationLabel}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed border-t border-zinc-800 pt-3">
                  {liveAftRecommendation.primaryProgram.rationale}
                </p>

                <div className="space-y-1.5">
                  {liveAftRecommendation.primaryProgram.actionPoints.map((pt, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-zinc-300">
                      <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-zinc-800 flex flex-col sm:flex-row items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyAftRecommendedProgram(
                        liveAftRecommendation.primaryProgram.programKey,
                        liveAftRecommendation.primaryProgram.title
                      )
                    }
                    className="w-full sm:flex-1 py-3 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#090b0d] font-athletic font-black uppercase text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Activate {liveAftRecommendation.primaryProgram.title}</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyAftRecommendedProgram(
                          liveAftRecommendation.alternativeProgram.programKey,
                          liveAftRecommendation.alternativeProgram.title
                        )
                      }
                      className="w-full sm:w-auto py-3 px-4 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-amber-400/60 text-zinc-200 hover:text-amber-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Alt: {liveAftRecommendation.alternativeProgram.title.split('(')[0].trim()}
                    </button>
                  )}
                </div>

                {appliedProgramMsg && (
                  <div className="p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-xs font-bold text-center flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{appliedProgramMsg}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 1: PHYSICAL ABILITY BENCHMARKS                         */}
          {/* ============================================================ */}
          {matcherMode === 'questionnaire' && currentStep === 1 && (
            <div className="space-y-6 animate-tab-fade">
              <div className="border-b border-zinc-800/80 pb-3">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  Step 1: Your Baseline Physical Capacity
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Be honest with your current numbers. This ensures you start at an overload intensity that builds combat durability without early burnout or injury.
                </p>
              </div>

              {/* HIGH PRIORITY: Track-Aware PT / Academy Test Preparation Question (Military & Law Enforcement only) */}
              {activeTrack !== 'general' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#141a21] to-[#0e1217] border-2 border-amber-500/50 shadow-lg space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2 font-athletic">
                      <Award className="w-4 h-4 text-amber-400" />
                      <span>
                        {activeTrack === 'law_enforcement'
                          ? 'Police Academy / PAT / Duty Test Prep'
                          : 'Military PT Test (ACFT / PFT / CFT) & Selection Prep'}
                      </span>
                    </label>
                    <span className="text-[10px] font-mono font-black uppercase px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      {trackLabel} Filter
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300 leading-snug">
                    {activeTrack === 'law_enforcement'
                      ? 'Are you currently preparing for a Police Academy PT test, POPAT/PAT agility course, or tactical unit selection?'
                      : 'Are you currently preparing for an upcoming Military PT Test (ACFT, Marine PFT/CFT, Navy PRT, Air Force PT) or Selection Course?'}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {patPrepOptions.map((opt) => {
                      const isSelected = preparingForPat === opt.id;
                      const isYes = opt.id === 'yes_upcoming_pat';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPreparingForPat(opt.id);
                            if (isYes) {
                              if (activeTrack === 'law_enforcement') {
                                setPrimaryGoalCategory('leo_pat_academy');
                              } else if (primaryGoalCategory !== 'aft_specific_testing') {
                                setPrimaryGoalCategory('universal_pat_testing');
                              }
                            }
                          }}
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? isYes
                                ? 'bg-amber-950/70 border-amber-400 shadow-md ring-2 ring-amber-400/40 text-white'
                                : 'bg-zinc-900 border-amber-400 shadow-md ring-2 ring-amber-400/30 text-white'
                              : 'bg-[#090b0d] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs sm:text-sm font-bold font-athletic uppercase">
                              {opt.label}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="w-5 h-5 shrink-0 text-amber-400" />
                            )}
                          </div>
                          <span className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
                            {opt.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {preparingForPat === 'yes_upcoming_pat' && (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2 animate-in fade-in duration-200">
                      <Award className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white block font-athletic uppercase tracking-wide">
                          {activeTrack === 'law_enforcement'
                            ? 'Law Enforcement Academy & PAT Focus Activated'
                            : 'Military PT & Selection Focus Activated'}
                        </strong>
                        <span className="text-amber-200/90 text-[11px]">
                          {activeTrack === 'law_enforcement'
                            ? 'Prioritizes your Law Enforcement 52-Week Readiness track with 2,400m run pace, sprint/agility drills, upper-body push/pull stamina, and dummy-drag strength scaled to your ability level.'
                            : 'Calibrates your match for timed 1.5–3 mile runs, anaerobic shuttle sprints, push-up/plank/pull-up volume, and combat drag/carry power scaled to your ability level.'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 1. Push-ups */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center justify-between">
                  <span>1. Max Unbroken Push-ups (Chest-to-Floor)</span>
                  <span className="text-[10px] text-amber-400 font-mono">Upper Body Pushing Endurance</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PUSH_UP_OPTIONS.map((opt) => {
                    const isSelected = pushUpScore === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPushUpScore(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs sm:text-sm font-bold font-athletic uppercase">{opt.label}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[11px] text-zinc-400 mt-1 leading-snug">{opt.sublabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Pull-ups */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center justify-between">
                  <span>2. Strict Pull-ups (Dead-Hang, No Kipping)</span>
                  <span className="text-[10px] text-amber-400 font-mono">Posterior Chain &amp; Pulling Strength</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PULL_UP_OPTIONS.map((opt) => {
                    const isSelected = pullUpScore === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPullUpScore(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs sm:text-sm font-bold font-athletic uppercase">{opt.label}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[11px] text-zinc-400 mt-1 leading-snug">{opt.sublabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Aerobic Run Pace */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center justify-between">
                  <span>3. Timed 1.5–2.0 Mile Run or Aerobic Base</span>
                  <span className="text-[10px] text-amber-400 font-mono">
                    {activeTrack === 'general'
                      ? 'Aerobic Endurance Base'
                      : activeTrack === 'law_enforcement'
                      ? 'Duty Pursuit Stamina'
                      : 'Military PT Standard'}
                  </span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {AEROBIC_OPTIONS.map((opt) => {
                    const isSelected = aerobicScore === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAerobicScore(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs sm:text-sm font-bold font-athletic uppercase">{opt.label}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[11px] text-zinc-400 mt-1 leading-snug">{opt.sublabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 2: EQUIPMENT ACCESS & SCHEDULE                         */}
          {/* ============================================================ */}
          {matcherMode === 'questionnaire' && currentStep === 2 && (
            <div className="space-y-6 animate-tab-fade">
              <div className="border-b border-zinc-800/80 pb-3">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Dumbbell className="w-4 h-4 text-amber-400" />
                  Step 2: Training Environment &amp; Schedule
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  We match your protocol to what gear you actually have available on base, deployed, or at home.
                </p>
              </div>

              {/* Equipment */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Equipment Available
                </label>
                <div className="space-y-2">
                  {EQUIPMENT_OPTIONS.map((opt) => {
                    const isSelected = equipmentAccess === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEquipmentAccess(opt.id)}
                        className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div>
                          <span className="text-xs sm:text-sm font-bold block">{opt.label}</span>
                          <span className="text-[11px] text-zinc-400 block mt-0.5">{opt.sublabel}</span>
                        </div>
                        {isSelected && <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lifting History & Ability Level (Synced with Master Profile Level) */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Ability Level &amp; Strength Training Experience
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {EXPERIENCE_OPTIONS.map((opt) => {
                    const isSelected = liftingExperience === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLiftingExperience(opt.id);
                          setLevel(mapExperienceToLevel(opt.id)).catch(() => {});
                        }}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                            : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-bold">{opt.label}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[10px] text-zinc-400">{opt.sublabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Weekly Days */}
              <div className="space-y-2.5">
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center justify-between">
                  <span>Target Training Days Per Week</span>
                  <span className="text-[10px] text-amber-400 font-mono">Resistance + Conditioning</span>
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[3, 4, 5, 6].map((days) => {
                    const isSelected = weeklyDays === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setWeeklyDays(days as 3 | 4 | 5 | 6)}
                        className={`py-2.5 px-2 rounded-xl border text-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500 text-black border-amber-400 shadow-md font-black'
                            : 'bg-[#0e1217] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-sm font-black font-mono tabular-nums block">{days} Days</span>
                        <span className="text-[9px] opacity-80 block font-athletic uppercase">
                          {days === 3 ? 'Minimal' : days === 4 ? 'Optimal' : days === 5 ? 'High Volume' : 'Elite Split'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Injury Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  Deployment Schedule or Joint Limitations <span className="text-zinc-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={injuryConstraints}
                  onChange={(e) => setInjuryConstraints(e.target.value)}
                  placeholder="e.g., 24-hr CQ/Staff Duty shifts, lower back caution with heavy deadlifts"
                  className="w-full bg-[#0e1217] border border-zinc-800 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none transition-colors"
                />
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 3: MISSION GOALS                                       */}
          {/* ============================================================ */}
          {matcherMode === 'questionnaire' && currentStep === 3 && (
            <div className="space-y-6 animate-tab-fade">
              <div className="border-b border-zinc-800/80 pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    Step 3: Your Primary Training Goal ({trackLabel})
                  </h3>
                  <span className="text-[11px] font-mono text-amber-400 capitalize">
                    {profile.level} Level
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Showing goals tailored specifically to your {trackLabel} profile. What is your highest priority outcome?
                </p>
              </div>

              <div className="space-y-2.5">
                {trackGoalOptions.map((g) => {
                  const isSelected = primaryGoalCategory === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setPrimaryGoalCategory(g.id)}
                      className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-400 shadow-md ring-1 ring-amber-400/40 text-white'
                          : 'bg-[#0e1217] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-black font-athletic uppercase text-white">
                            {g.label}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {g.badge}
                          </span>
                        </div>
                        {isSelected && <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {g.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* STEP 4: RECOMMENDATION & DIAGNOSTIC REPORT                   */}
          {/* ============================================================ */}
          {matcherMode === 'questionnaire' && currentStep === 4 && recommendation && (
            <div className="space-y-6 animate-tab-fade">
              {/* Tactical Tier Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-[#141a21] via-[#0e1217] to-[#141a21] border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/45 flex items-center justify-center text-amber-400">
                    <Award className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold block">
                      Calculated Readiness Classification
                    </span>
                    <span className="text-base sm:text-lg font-black text-white font-athletic uppercase">
                      {recommendation.fitnessTier}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:self-center">
                  <span className="text-xs font-mono font-bold text-emerald-300">
                    {trackLabel}
                  </span>
                  <span className="text-zinc-600">•</span>
                  <span className="text-xs font-mono font-bold text-amber-300 capitalize">
                    {recommendation.abilityLevel} Level
                  </span>
                  <span className="text-zinc-600">•</span>
                  <span className="text-xs text-zinc-300 font-mono tabular-nums">
                    {weeklyDays} Days/Wk
                  </span>
                  <span className="text-zinc-600">•</span>
                  <span className="text-xs text-amber-400 font-mono font-bold">
                    {equipmentAccess === 'single_db_cable'
                      ? '1 DB (≤20 lb) + Cable'
                      : equipmentAccess === 'bodyweight_dumbbells'
                      ? 'DB & BW'
                      : equipmentAccess === 'basic_station_gym'
                      ? 'DB + Cable Gym'
                      : 'Full Gym'}
                  </span>
                </div>
              </div>

              {/* Recommended Program Showcase Card */}
              <div className="p-5 sm:p-6 rounded-3xl bg-[#0e1217] border-2 border-amber-400 shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 bg-amber-500 text-black text-[10px] font-black uppercase px-3 py-1 rounded-bl-xl font-athletic tracking-wider shadow">
                  Top Tactical Match
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wide">
                      Recommended Beginning Track
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-white font-athletic tracking-wide uppercase">
                    {recommendation.programTitle}
                  </h3>

                  <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold">
                      {recommendation.durationText}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
                      {recommendation.weeklySplit}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-bold">
                      Start: {recommendation.startingPhaseTitle}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pt-2 border-t border-zinc-800">
                    {recommendation.primaryRationale}
                  </p>

                  {recommendation.equipmentNotice && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{recommendation.equipmentNotice}</span>
                    </div>
                  )}

                  {/* Key Action Points */}
                  <div className="pt-2 space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 font-athletic block">
                      Program Directives &amp; Overload Focus:
                    </span>
                    <div className="space-y-1">
                      {recommendation.keyActionPoints.map((point, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs text-zinc-300">
                          <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>{point}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Primary Action Button */}
                <div className="mt-6 pt-4 border-t border-zinc-800 flex flex-col sm:flex-row items-center gap-3">
                  {recommendation.programKey === 'custom_ai' ? (
                    <button
                      type="button"
                      onClick={() => handleApplyProgram()}
                      className="w-full sm:flex-1 py-3.5 px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-athletic font-black uppercase text-sm tracking-wider shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
                    >
                      <Zap className="w-5 h-5 text-black fill-black" />
                      <span>Launch Adaptive Program Engine</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApplyProgram()}
                      className="w-full sm:flex-1 py-3.5 px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-athletic font-black uppercase text-sm tracking-wider shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
                    >
                      <ShieldCheck className="w-5 h-5" />
                      <span>Apply &amp; Launch {recommendation.programTitle.split('(')[0].trim()}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="w-full sm:w-auto py-3 px-4 rounded-xl border border-zinc-800 hover:border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retake</span>
                  </button>
                </div>

                {appliedProgramMsg && (
                  <div className="mt-3 p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-xs font-bold text-center flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{appliedProgramMsg}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Action Rail (Steps 1 to 3) */}
        {matcherMode === 'questionnaire' && currentStep <= 3 && (
          <div className="p-4 border-t border-zinc-800 bg-[#0e1217] flex items-center justify-between gap-3 shrink-0">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={() => setCurrentStep((prev) => prev - 1)}
                className="py-2.5 px-4 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <div />
            )}

            {currentStep < 3 ? (
              <button
                type="button"
                onClick={() => setCurrentStep((prev) => prev + 1)}
                className="py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black font-athletic uppercase tracking-wider shadow-md transition-all cursor-pointer flex items-center gap-2 ml-auto"
              >
                <span>Continue to Step {currentStep + 1}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCalculateRecommendation}
                className="py-2.5 px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black font-athletic uppercase tracking-wider shadow-lg shadow-amber-500/20 transition-all cursor-pointer flex items-center gap-2 ml-auto active:scale-[0.98]"
              >
                <Award className="w-4 h-4 text-black" />
                <span>Analyze Ability &amp; Recommend Program</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  Award,
  Bell,
  Check,
  CheckCircle2,
  Flame,
  Hand,
  Medal,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import {
  AthleteProfile,
  CalloutNudgeNotification,
  MonthlyChallengeConfig,
  TacticalRankTier,
  WorkoutAdaptationTag,
  WorkoutSessionLog,
} from '../types';
import {
  CALLOUT_NUDGE_PRESETS,
  getCurrentMonthDisplayLabel,
  getMonthlyChallengeStats,
  getTacticalRankProgress,
  getTopPinnedMilestones,
  MilestoneBannerPayload,
  resolveTotalSessions,
  sendCalloutNudge,
} from '../utils/engagementService';

// ============================================================================
// 1. TACTICAL RANK / OPERATOR PROGRESSION CARD
// ============================================================================

interface TacticalRankCardProps {
  athlete?: AthleteProfile;
  personalLogs: WorkoutSessionLog[];
  compact?: boolean;
  onOpenProfile?: () => void;
}

const RANK_STYLE_MAP: Record<
  TacticalRankTier,
  { badgeClass: string; iconBg: string; tierTag: string }
> = {
  Recruit: {
    badgeClass: 'bg-slate-800/90 text-slate-200 border-slate-600/70',
    iconBg: 'bg-slate-800 text-slate-200 border-slate-600/60',
    tierTag: 'TIER I',
  },
  Operator: {
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    iconBg: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
    tierTag: 'TIER II',
  },
  Veteran: {
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
    iconBg: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    tierTag: 'TIER III',
  },
  'Standard Bearer': {
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
    iconBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
    tierTag: 'TIER IV',
  },
};

export const TacticalRankBadge: React.FC<{
  rank: TacticalRankTier;
  size?: 'xs' | 'sm';
}> = ({ rank, size = 'xs' }) => {
  const styles = RANK_STYLE_MAP[rank] || RANK_STYLE_MAP.Recruit;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-mono font-bold uppercase tracking-wider whitespace-nowrap ${
        size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${styles.badgeClass}`}
    >
      <Shield className={size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      <span>{rank}</span>
    </span>
  );
};

export const TacticalRankCard: React.FC<TacticalRankCardProps> = ({
  athlete,
  personalLogs,
  compact = false,
  onOpenProfile,
}) => {
  const totalSessions = resolveTotalSessions(athlete, personalLogs);
  const progress = getTacticalRankProgress(totalSessions);
  const rankStyles = RANK_STYLE_MAP[progress.rank];
  const pinnedMilestones = getTopPinnedMilestones(athlete, 3);

  return (
    <section
      aria-label="Operator Rank Progression"
      className={`rounded-2xl bg-[#111827] border border-slate-800/90 shadow-lg ${
        compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
      } flex flex-col justify-between gap-3`}
    >
      {/* Top Row: Rank Identity + Session Count */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${rankStyles.iconBg}`}
          >
            {progress.rank === 'Standard Bearer' ? (
              <Trophy className="w-5 h-5" />
            ) : progress.rank === 'Veteran' ? (
              <Medal className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400">
                Operator Rank · {rankStyles.tierTag}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white font-athletic truncate">
                {progress.rank}
              </h3>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {progress.subtitle}
              </span>
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-lg sm:text-xl font-black font-mono text-white tabular-nums leading-none">
            {progress.totalSessions}
          </div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
            {progress.totalSessions === 1 ? 'Session' : 'Sessions'}
          </div>
        </div>
      </div>

      {/* Thin Amber Progress Bar Toward Next Rank */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono">
          {progress.nextRank ? (
            <>
              <span className="text-slate-300">
                Next: <strong className="text-amber-400">{progress.nextRank}</strong>
              </span>
              <span className="text-slate-400 tabular-nums">
                {progress.sessionsRemaining} {progress.sessionsRemaining === 1 ? 'session' : 'sessions'} to go ({progress.totalSessions}/{progress.nextThreshold})
              </span>
            </>
          ) : (
            <>
              <span className="text-emerald-400 font-bold">Top Tier Achieved</span>
              <span className="text-slate-400 tabular-nums">75+ Logged Sessions</span>
            </>
          )}
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-900/90 border border-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              progress.rank === 'Standard Bearer'
                ? 'bg-gradient-to-r from-amber-500 to-emerald-400'
                : 'bg-amber-500'
            }`}
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>
      </div>

      {/* Pinned Top 3 PRs & Threshold Milestones */}
      {pinnedMilestones.length > 0 ? (
        <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Award className="w-3 h-3 text-amber-400" />
              <span>Pinned Standards (Top 3)</span>
            </span>
            {onOpenProfile && compact && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="text-[10px] font-mono font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                Profile &rarr;
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pinnedMilestones.map((m) => (
              <span
                key={m.id}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-mono ${
                  m.type === 'threshold_pace'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                }`}
              >
                {m.type === 'threshold_pace' ? (
                  <Timer className="w-3 h-3 text-emerald-400 shrink-0" />
                ) : (
                  <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
                )}
                <span className="font-bold truncate max-w-[130px]">{m.title}:</span>
                <span className="text-white font-black tabular-nums">{m.metricLabel}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="pt-1.5 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>Adapted Flex Block, Pain Toggle &amp; Field Toggle sessions all count toward rank.</span>
          {onOpenProfile && compact && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="text-[10px] font-mono font-bold text-amber-400 hover:text-amber-300 shrink-0 cursor-pointer"
            >
              Profile &rarr;
            </button>
          )}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 2. MONTHLY "STANDARD" CHALLENGE WIDGET
// ============================================================================

interface MonthlyChallengeCardProps {
  challenge: MonthlyChallengeConfig;
  personalLogs: WorkoutSessionLog[];
  athlete?: AthleteProfile;
}

export const MonthlyChallengeCard: React.FC<MonthlyChallengeCardProps> = ({
  challenge,
  personalLogs,
  athlete,
}) => {
  const stats = getMonthlyChallengeStats(personalLogs, athlete, challenge);
  const monthLabel = getCurrentMonthDisplayLabel();

  return (
    <section
      aria-label="Monthly Standard Challenge"
      className={`rounded-2xl bg-[#111827] border shadow-lg p-3.5 sm:p-4 flex flex-col justify-between gap-3 ${
        stats.sessionsCompleted ? 'border-emerald-500/50' : 'border-slate-800/90'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              stats.sessionsCompleted
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
            }`}
          >
            {stats.sessionsCompleted ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Target className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400">
                Monthly Standard Challenge
              </span>
              <span className="text-[10px] font-mono text-slate-500">· {monthLabel}</span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-white tracking-tight truncate mt-0.5">
              {challenge.title}
            </h3>
          </div>
        </div>

        {stats.sessionsCompleted ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[10px] font-mono font-black uppercase tracking-wider shrink-0">
            <Check className="w-3 h-3" />
            <span>Standard Met</span>
          </span>
        ) : (
          <span className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 text-[11px] font-mono font-black tabular-nums shrink-0">
            {stats.sessionsThisMonth}/{stats.sessionsTarget}
          </span>
        )}
      </div>

      {/* Primary Progress Bar */}
      <div className="space-y-1.5">
        <div className="w-full h-2 rounded-full bg-slate-900/90 border border-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              stats.sessionsCompleted ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            style={{ width: `${stats.sessionsPercent}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
          <span>
            {stats.sessionsCompleted
              ? 'Monthly standard locked in — keep stacking reps.'
              : `${Math.max(0, stats.sessionsTarget - stats.sessionsThisMonth)} more logged sessions to earn badge`}
          </span>
          <span className="text-slate-300 font-bold tabular-nums">{stats.sessionsPercent}%</span>
        </div>
      </div>

      {/* Secondary DIME Warm-Up Tracker */}
      <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] text-slate-300 truncate">
            {challenge.secondaryTitle || 'Complete 10 DIME Warm-Ups'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-16 h-1.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${stats.dimePercent}%` }}
            />
          </div>
          <span
            className={`text-[11px] font-mono font-bold tabular-nums ${
              stats.dimeCompleted ? 'text-emerald-400' : 'text-slate-300'
            }`}
          >
            {stats.dimeThisMonth}/{stats.dimeTarget}
          </span>
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// 3. TOP CELEBRATION & CALLOUT NUDGE BANNERS
// ============================================================================

interface EngagementTopBannersProps {
  milestoneBanner: MilestoneBannerPayload | null;
  onDismissMilestone: () => void;
  nudges: CalloutNudgeNotification[];
  onDismissNudge: (notificationId: string) => void;
}

export const EngagementTopBanners: React.FC<EngagementTopBannersProps> = ({
  milestoneBanner,
  onDismissMilestone,
  nudges,
  onDismissNudge,
}) => {
  if (!milestoneBanner && nudges.length === 0) return null;

  return (
    <div className="space-y-2.5 mb-4">
      {/* PR / Threshold Pace Amber Celebration Banner */}
      {milestoneBanner && (
        <div
          role="status"
          className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-[#1b160c] to-amber-500/15 border border-amber-500/60 px-4 py-3 shadow-lg flex items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-black flex items-center justify-center shrink-0 shadow">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-amber-300 font-athletic">
                {milestoneBanner.headline}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-200 mt-0.5">
                {milestoneBanner.subtext} · Pinned to your operator profile.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismissMilestone}
            aria-label="Dismiss new standard banner"
            className="p-1.5 rounded-lg text-amber-300 hover:text-white hover:bg-amber-500/20 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Squad Callout Nudge Notification Banners (show up to 2 most recent) */}
      {nudges.slice(0, 2).map((nudge) => (
        <div
          key={nudge.id}
          role="status"
          className="rounded-2xl bg-[#111827] border border-emerald-500/40 px-4 py-3 shadow-md flex items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Squad Check-In
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  from {nudge.senderName}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-white mt-0.5">
                &ldquo;{nudge.message}&rdquo;
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismissNudge(nudge.id)}
            aria-label="Dismiss squad check-in"
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1"
          >
            <Check className="w-3 h-3 text-emerald-400" />
            <span>Got it</span>
          </button>
        </div>
      ))}
    </div>
  );
};

// ============================================================================
// 4. EFFORT-BASED KUDOS ("FIST BUMP") & ADAPTATION BADGE
// ============================================================================

export const AdaptationTagBadge: React.FC<{
  tag?: WorkoutAdaptationTag;
}> = ({ tag }) => {
  if (!tag) return null;
  const colorMap: Record<WorkoutAdaptationTag, string> = {
    'FLEX BLOCK ADAPTED': 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    'PAIN TOGGLE': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    'FIELD TOGGLE': 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-black uppercase tracking-wider whitespace-nowrap ${colorMap[tag]}`}
      title="Adapted session — showing up counts"
    >
      <ShieldCheck className="w-3 h-3 shrink-0" />
      <span>{tag}</span>
    </span>
  );
};

interface FistBumpButtonProps {
  count: number;
  isActive: boolean;
  onToggle: (e: React.MouseEvent) => void;
  disabled?: boolean;
}

export const FistBumpButton: React.FC<FistBumpButtonProps> = ({
  count,
  isActive,
  onToggle,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={isActive}
      title={isActive ? 'Remove Fist Bump' : 'Give Fist Bump kudos'}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
        isActive
          ? 'bg-amber-500/20 border-amber-500/70 text-amber-300 shadow-sm shadow-amber-950/40'
          : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-300 hover:text-amber-300 hover:border-amber-500/40'
      }`}
    >
      <Hand className={`w-3.5 h-3.5 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
      <span>Fist Bump</span>
      <span
        className={`px-1.5 py-0.2 rounded font-mono text-[11px] font-black tabular-nums ${
          isActive ? 'bg-amber-500 text-black' : 'bg-slate-800 text-slate-200'
        }`}
      >
        {count}
      </span>
    </button>
  );
};

// ============================================================================
// 5. 1-TAP "CALLOUT" NUDGE POPOVER (Squad Leader Accountability)
// ============================================================================

interface CalloutNudgePopoverProps {
  recipientUserId: string;
  recipientName: string;
  senderUserId: string;
  senderName: string;
  onNudgeSent?: (recipientUserId: string, message: string) => void;
}

export const CalloutNudgePopover: React.FC<CalloutNudgePopoverProps> = ({
  recipientUserId,
  recipientName,
  senderUserId,
  senderName,
  onNudgeSent,
}) => {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleSendPreset = async (message: string) => {
    setSending(true);
    try {
      await sendCalloutNudge({
        recipientUserId,
        senderUserId,
        senderName,
        message,
      });
      setSentMessage(message);
      setOpen(false);
      onNudgeSent?.(recipientUserId, message);
      setTimeout(() => setSentMessage(null), 4000);
    } finally {
      setSending(false);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      {sentMessage ? (
        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-bold whitespace-nowrap">
          <Check className="w-3.5 h-3.5" />
          <span>Nudge Sent</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-300 hover:text-amber-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Nudge</span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={`Send supportive nudge to ${recipientName}`}
          className="absolute right-0 mt-2 w-72 sm:w-80 z-40 rounded-2xl bg-[#0e1217] border border-amber-500/50 shadow-2xl p-3 space-y-2 animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400">
              1-Tap Check-In · {recipientName.split(' ')[0]}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close nudge menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            {CALLOUT_NUDGE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={sending}
                onClick={() => handleSendPreset(preset)}
                className="w-full text-left px-3 py-2 rounded-xl bg-[#111827] hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/50 text-xs text-slate-200 hover:text-white transition-all cursor-pointer disabled:opacity-50 flex items-center justify-between gap-2"
              >
                <span className="leading-snug">&ldquo;{preset}&rdquo;</span>
                <Send className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

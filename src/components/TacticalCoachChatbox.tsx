import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Send,
  X,
  RotateCcw,
  Loader2,
  ShieldCheck,
  ChevronDown,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  isError?: boolean;
  retryPrompt?: string;
}

export interface TacticalCoachChatContext {
  activeProgramTitle?: string;
  activeProgramWeek?: number;
  activeProgramDay?: number;
  volumeTier?: string;
  constraintMode?: string;
  operationalCondition?: string;
  sessionTitle?: string;
  exercises?: string[];
  readinessScore?: number;
  athlete?: {
    name?: string;
    experienceLevel?: string;
    primaryGoal?: string;
    weightLbs?: number;
    restingHr?: number;
    maxHr?: number;
    notes?: string;
  };
  questionnaire?: {
    fitnessTier?: string;
    liftingExperience?: string;
    weeklyDays?: number;
    equipmentAccess?: string;
    pushUpScore?: string;
    pullUpScore?: string;
    aerobicScore?: string;
    injuryConstraints?: string;
    primaryGoalCategory?: string;
  };
  readiness?: {
    overallScore: number;
    tier?: string;
    recoveryScore?: number;
    workoutCompletionScore?: number;
    workoutsCompleted7d?: number;
    targetWorkoutsPerWeek?: number;
    workoutStreak?: number;
    hoursOfSleep?: number;
    muscleSoreness?: number;
    shiftStress?: number;
    coachAdvisory?: string;
  };
  personalRecords?: Array<{
    exerciseName: string;
    maxWeightLbs: number;
    repsAtMax: number;
    estimated1RM: number;
    date: string;
  }>;
  recentWorkouts?: Array<{
    date: string;
    title: string;
    durationMinutes: number;
    totalVolumeLbs: number;
    totalSetsCompleted: number;
    notes?: string;
    topExercises: string[];
  }>;
  latestPtTest?: {
    testType: string;
    standard: string;
    date: string;
    totalScore: number;
    maxScore: number;
    passed: boolean;
    weakestEvent?: string;
    events: Array<{
      label: string;
      rawDisplay: string;
      points: number;
      passed: boolean;
    }>;
  };
  recentRucks?: Array<{
    date: string;
    distanceMiles: number;
    weightLbs: number;
    paceMinPerMile: number;
  }>;
}

interface TacticalCoachChatboxProps {
  context?: TacticalCoachChatContext;
}

const STORAGE_KEY = 'rpa_tactical_coach_chat_v3';

function buildWelcomeMessage(context?: TacticalCoachChatContext): CoachChatMessage {
  const firstName =
    context?.athlete?.name && context.athlete.name !== 'Tactical Athlete'
      ? context.athlete.name.split(' ')[0]
      : '';
  const greeting = firstName ? `Hey ${firstName} — ` : '';

  const syncedItems: string[] = [];
  if (context?.activeProgramTitle) syncedItems.push(context.activeProgramTitle);
  if (typeof context?.readiness?.overallScore === 'number') {
    syncedItems.push(`readiness (${context.readiness.overallScore}/100)`);
  }
  if (context?.recentWorkouts && context.recentWorkouts.length > 0) {
    syncedItems.push(`${context.recentWorkouts.length} recent sessions`);
  }
  if (context?.latestPtTest) {
    syncedItems.push(`your latest ${context.latestPtTest.testType.toUpperCase()} score`);
  }

  const syncLine =
    syncedItems.length > 0
      ? `I have your live profile synced (${syncedItems.join(', ')}), so ask me anything—custom adjustments, lift weights, nutrition/macros, AFT strategy, injury swaps, or any question on your mind.`
      : 'Ask me any custom question—program tweaks, lift technique, warm-up ramps, nutrition & macros, running/rucking pacing, injury swaps, recovery, or anything else you need answered right now.';

  return {
    id: 'welcome-msg',
    role: 'model',
    text: `${greeting}${syncLine}`,
    timestamp: new Date().toISOString(),
  };
}

function buildQuickPrompts(context?: TacticalCoachChatContext): string[] {
  const prompts: string[] = [];
  if (context?.recentWorkouts && context.recentWorkouts.length > 0) {
    prompts.push('Review my recent workouts & readiness — what should I adjust this week?');
  } else {
    prompts.push('How should I set my starting weights and effort targets for my active program?');
  }

  if (context?.latestPtTest?.weakestEvent) {
    prompts.push(`How do I bring up my ${context.latestPtTest.weakestEvent} score?`);
  } else {
    prompts.push('Calculate my daily protein and calories for my goal');
  }

  if (context?.questionnaire?.injuryConstraints) {
    prompts.push('What movement swaps fit my current limitations?');
  } else {
    prompts.push('Build a warm-up ramp for my next heavy compound lift');
  }

  prompts.push('How do I improve my 2-mile run without losing strength?');
  return prompts;
}

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, pIdx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={pIdx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={pIdx}>{part}</React.Fragment>;
  });
}

function renderFormattedText(rawText: string) {
  const lines = (rawText || '').split('\n');
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={lineIdx} className="h-1.5" />;
    }

    // Markdown horizontal rules (---)
    if (/^-{3,}$/.test(trimmed)) {
      return <hr key={lineIdx} className="border-[#1E2635] my-1.5" />;
    }

    // Markdown headings (### Heading)
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      return (
        <p key={lineIdx} className="font-bold text-amber-300 text-[12px] pt-1">
          {renderInlineBold(headingMatch[1])}
        </p>
      );
    }

    // Bullet lists
    const isBullet = /^[-*•]\s+/.test(trimmed);
    if (isBullet) {
      const content = trimmed.replace(/^[-*•]\s+/, '');
      return (
        <div key={lineIdx} className="flex items-start gap-1.5 pl-1">
          <span className="text-amber-400 font-bold select-none">•</span>
          <span className="flex-1">{renderInlineBold(content)}</span>
        </div>
      );
    }

    // Numbered lists
    const numMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numMatch) {
      return (
        <div key={lineIdx} className="flex items-start gap-1.5 pl-1">
          <span className="text-amber-400 font-semibold select-none shrink-0">{numMatch[1]}</span>
          <span className="flex-1">{renderInlineBold(numMatch[2])}</span>
        </div>
      );
    }

    return <p key={lineIdx}>{renderInlineBold(line)}</p>;
  });
}

export const TacticalCoachChatbox: React.FC<TacticalCoachChatboxProps> = ({ context }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [messages, setMessages] = useState<CoachChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return [buildWelcomeMessage(context)];
  });
  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Keep welcome message fresh if user hasn't sent any questions yet
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-msg') {
        return [buildWelcomeMessage(context)];
      }
      return prev;
    });
  }, [
    context?.athlete?.name,
    context?.activeProgramTitle,
    context?.readiness?.overallScore,
    context?.recentWorkouts?.length,
    context?.latestPtTest?.date,
  ]);

  useEffect(() => {
    try {
      const persistable = messages.filter((m) => !m.isError).slice(-30);
      if (persistable.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
      }
    } catch {}
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending]);

  const handleSendMessage = async (textToSend?: string, isRetry = false) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || isSending) return;

    const cleanExisting = messages.filter((m) => !m.isError);

    if (!isRetry) {
      const userMsg: CoachChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: clean,
        timestamp: new Date().toISOString(),
      };
      setMessages([...cleanExisting, userMsg]);
      if (!textToSend) {
        setInput('');
      }
    } else {
      // Remove the error bubble when retrying the previous user turn
      setMessages(cleanExisting);
    }

    setIsSending(true);

    try {
      // Build prior conversation turns excluding the welcome message and any trailing duplicate of current prompt
      const baseHistory = cleanExisting
        .filter((m) => m.id !== 'welcome-msg')
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      if (
        isRetry &&
        baseHistory.length > 0 &&
        baseHistory[baseHistory.length - 1].role === 'user' &&
        baseHistory[baseHistory.length - 1].text === clean
      ) {
        baseHistory.pop();
      }

      const apiHistory = baseHistory.slice(-14);

      const response = await fetch('/api/coach-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: apiHistory,
          context,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data?.reply) {
        const errorText =
          data?.error ||
          'Unable to get a coaching response right now. Please tap Retry to try again.';
        const errMsg: CoachChatMessage = {
          id: `err-${Date.now()}`,
          role: 'model',
          text: errorText,
          timestamp: new Date().toISOString(),
          isError: true,
          retryPrompt: clean,
        };
        setMessages((prev) => [...prev, errMsg]);
        return;
      }

      const modelMsg: CoachChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: String(data.reply).trim(),
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch {
      const errMsg: CoachChatMessage = {
        id: `err-${Date.now()}`,
        role: 'model',
        text: 'Connection issue reaching the coaching desk. Check your connection and tap Retry.',
        timestamp: new Date().toISOString(),
        isError: true,
        retryPrompt: clean,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const handleResetChat = () => {
    setMessages([buildWelcomeMessage(context)]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  const quickPrompts = buildQuickPrompts(context);
  const subtitleText = context?.activeProgramTitle
    ? `Personalized · ${context.activeProgramTitle}`
    : 'Personalized Coaching · Ask Any Question';

  return (
    <div className="fixed bottom-24 md:bottom-5 right-4 sm:right-6 z-40 flex flex-col items-end">
      {/* Expanded Multi-Turn Coaching Chat Window */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Tactical Coaching Desk Chat"
          className="mb-2.5 w-[calc(100vw-2rem)] sm:w-[420px] max-h-[78vh] rounded-2xl bg-[#11161F] border border-[#262F40] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Chat Header */}
          <div className="px-4 py-3 bg-[#0B0E14] border-b border-[#1E2635] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-white tracking-wide uppercase truncate">
                  24/7 Tactical Coaching Desk
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  {subtitleText}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetChat}
                title="Reset conversation"
                aria-label="Reset conversation"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1C2333] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Minimize coaching chat"
                aria-label="Close coaching chat"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1C2333] transition-colors cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 max-h-[420px]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              if (msg.isError) {
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[90%] rounded-xl rounded-bl-sm bg-red-950/50 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">{msg.text}</p>
                      </div>
                      {msg.retryPrompt && (
                        <button
                          type="button"
                          onClick={() => handleSendMessage(msg.retryPrompt, true)}
                          disabled={isSending}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-[11px] font-semibold text-red-100 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry Question</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed space-y-1 ${
                      isUser
                        ? 'bg-amber-400 text-[#0B0E14] font-medium rounded-br-sm whitespace-pre-wrap'
                        : 'bg-[#0B0E14] border border-[#222B3B] text-slate-200 rounded-bl-sm'
                    }`}
                  >
                    {isUser ? <p>{msg.text}</p> : renderFormattedText(msg.text)}
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="flex justify-start">
                <div className="rounded-xl rounded-bl-sm bg-[#0B0E14] border border-[#222B3B] px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span>Coach is analyzing your profile & question...</span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Prompt Suggestions (Shown when conversation is fresh) */}
          {messages.length <= 2 && !isSending && (
            <div className="px-3.5 py-2 border-t border-[#1E2635] bg-[#0B0E14]/60 flex gap-1.5 overflow-x-auto no-scrollbar">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSendMessage(prompt)}
                  className="px-2.5 py-1 rounded-lg bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] hover:border-amber-400/50 text-[11px] text-slate-300 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-2.5 bg-[#0B0E14] border-t border-[#1E2635] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask any custom question about your training, stats, diet..."
              className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#11161F] border border-[#262F40] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send coaching question"
              className="min-w-[38px] min-h-[38px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#0B0E14] font-bold text-xs flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Compact Floating Toggle Button (Zero Screen Clutter) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close Tactical Coach Chat' : 'Open Tactical Coach Chat'}
        aria-expanded={isOpen}
        className={`min-h-[44px] px-4 py-2.5 rounded-full shadow-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-2 active:scale-95 ${
          isOpen
            ? 'bg-[#141923] border-[#262F40] text-slate-200 hover:text-white'
            : 'bg-amber-400 hover:bg-amber-300 border-amber-300 text-[#0B0E14]'
        }`}
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" />
            <span>Close Coach</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4 fill-current" />
            <span>Ask Coach</span>
          </>
        )}
      </button>
    </div>
  );
};

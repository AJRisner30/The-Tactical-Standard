import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Send,
  X,
  RotateCcw,
  Loader2,
  ShieldCheck,
  ChevronDown,
} from 'lucide-react';

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export interface TacticalCoachChatContext {
  activeProgramTitle?: string;
  volumeTier?: string;
  constraintMode?: string;
  operationalCondition?: string;
  sessionTitle?: string;
  exercises?: string[];
  readinessScore?: number;
}

interface TacticalCoachChatboxProps {
  context?: TacticalCoachChatContext;
}

const STORAGE_KEY = 'rpa_tactical_coach_chat_v2';

const INITIAL_WELCOME_MESSAGE: CoachChatMessage = {
  id: 'welcome-msg',
  role: 'model',
  text: 'Welcome to the 24/7 Coaching Desk. Ask me any question—whether it is about nutrition & macros, lifting technique, running & rucking, sleep & recovery, warm-up ramps, volume & RPE, or anything else you need answered right now.',
  timestamp: new Date().toISOString(),
};

const QUICK_COACH_PROMPTS = [
  'How much protein and calories should I eat daily?',
  'How do I warm up for a 225 lb compound lift?',
  'How do I improve my 2-mile run and ruck pace?',
  'What can I swap if my knee or shoulder is sore?',
  'How does RPE 8 and progressive overload work?',
];

function renderFormattedText(rawText: string) {
  const lines = (rawText || '').split('\n');
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={lineIdx} className="h-1.5" />;
    }
    const isBullet = /^[-*•]\s+/.test(trimmed);
    const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : line;

    // Parse **bold** segments safely without innerHTML
    const parts = content.split(/(\*\*[^*]+\*\*)/g);
    const renderedParts = parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={pIdx} className="font-semibold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={pIdx}>{part}</React.Fragment>;
    });

    if (isBullet) {
      return (
        <div key={lineIdx} className="flex items-start gap-1.5 pl-1">
          <span className="text-amber-400 font-bold select-none">•</span>
          <span className="flex-1">{renderedParts}</span>
        </div>
      );
    }

    return <p key={lineIdx}>{renderedParts}</p>;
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
    return [INITIAL_WELCOME_MESSAGE];
  });
  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {}
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending]);

  const handleSendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || isSending) return;

    const userMsg: CoachChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };

    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    if (!textToSend) {
      setInput('');
    }
    setIsSending(true);

    try {
      const apiHistory = messages
        .filter((m) => m.id !== 'welcome-msg')
        .slice(-14)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      const response = await fetch('/api/coach-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: apiHistory,
          context,
        }),
      });

      const data = await response.json();
      const replyText =
        data?.reply ||
        'Stay locked in on RPE 8 (2 Reps in Reserve). Let me know which specific movement, volume tier, or goal weight you want to dial in.';

      const modelMsg: CoachChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: replyText,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch {
      const fallbackMsg: CoachChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: 'For compound lifts, tap "Warm-Up" on the exercise row and enter your goal weight for a 4-step progressive ramp (Empty Bar → 55% → 72% → 85% primer). Aim for RPE 8 (2 reps in reserve) on working sets, and use the Modifiers bar above your workout to toggle Standard vs. High Volume or Low-Impact mode.',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const handleResetChat = () => {
    setMessages([INITIAL_WELCOME_MESSAGE]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  return (
    <div className="fixed bottom-20 sm:bottom-5 right-4 sm:right-6 z-40 flex flex-col items-end">
      {/* Expanded Multi-Turn Coaching Chat Window */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Tactical Coaching Desk Chat"
          className="mb-2.5 w-[calc(100vw-2rem)] sm:w-[390px] max-h-[74vh] rounded-2xl bg-[#11161F] border border-[#262F40] shadow-2xl flex flex-col overflow-hidden"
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
                  Ask Any Question · Training · Nutrition · Recovery · Form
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
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 max-h-[370px]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed space-y-1 ${
                      isUser
                        ? 'bg-amber-400 text-[#0B0E14] font-medium rounded-br-sm'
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
                  <span>Coach is reviewing your question...</span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Prompt Suggestions (Shown when conversation is fresh) */}
          {messages.length <= 2 && !isSending && (
            <div className="px-3.5 py-2 border-t border-[#1E2635] bg-[#0B0E14]/60 flex gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_COACH_PROMPTS.map((prompt) => (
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
              placeholder="Ask any question (training, nutrition, form, recovery...)"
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

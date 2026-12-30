import React, { useState } from 'react';
import {
  ShieldCheck,
  ArrowRight,
  Check,
  Calculator,
  Compass,
  TrendingUp,
  Activity,
  Dumbbell,
  SlidersHorizontal,
  ChevronDown,
  Ticket,
  ExternalLink,
  Mail,
  Lock,
  Flame,
} from 'lucide-react';
import {
  TacticalStandardCompanyEmblem,
  IssaCertifiedBadge,
  IssaCertifiedSeal,
} from './BrandingLogos';
import { LegalDocTab } from './LegalModal';

interface LandingPageProps {
  onOpenAuthModal: (mode: 'signup' | 'signin' | 'reset') => void;
  onOpenPricingModal: () => void;
  onOpenCodeModal: () => void;
  onOpenLegalModal: (tab: LegalDocTab) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How does the 14-day free trial work?',
    a: 'Create an account with your email to start a 14-day free trial at $0 today—no credit card is required. When your 14 days end, you are directed to the subscription page to pick Standard ($15/month) or Pro ($30/month). If you choose not to subscribe, access simply ends with no automatic charge.',
  },
  {
    q: 'How are subscriptions billed, and how do I cancel?',
    a: 'Paid memberships are billed monthly via Square: Standard at $15/month and Pro at $30/month. You can cancel anytime from Account & Profile → Membership & Billing inside the app and through the "Manage Subscription" link in your Square billing receipt email, or by emailing risnerathletics@gmail.com.',
  },
  {
    q: 'Which military and tactical fitness tests are built in?',
    a: 'The Calculators suite includes the U.S. Army AFT (Combat & General MOS standards), U.S. Marine Corps PFT and CFT, U.S. Navy PRT, Air Force & Space Force PFA, Coast Guard PFT, a 12-Mile Ruck March Pacer with progression charts, a Run Pace & Heart Rate Zone calculator, and a 1RM load percentage calculator.',
  },
  {
    q: 'Can I train around an injury or limited deployment gear?',
    a: 'Yes. Every workout includes Session Modifiers (Standard vs. High Volume, Low-Impact, Minimal Gear, and Duty Condition), in-workout Exercise Swaps, a Flex Block adapter for tight shifts or hotel gyms, and the Adaptive AI generator that adjusts sessions around saved injury constraints.',
  },
  {
    q: 'Can I export my training logs or delete my account?',
    a: 'Yes. Inside Account & Profile you can download a complete JSON backup of your profile, workout sessions, PRs, PT tests, ruck marches, and readiness history at any time—or permanently delete your account and cloud records.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenAuthModal,
  onOpenPricingModal,
  onOpenCodeModal,
  onOpenLegalModal,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#090b0d] text-zinc-100 flex flex-col font-sans selection:bg-amber-500 selection:text-black">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#090b0d]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 min-w-0">
            <TacticalStandardCompanyEmblem size="xs" className="h-7 w-auto shrink-0" />
            <span className="font-athletic font-black uppercase tracking-wider text-white text-sm sm:text-base truncate">
              The Tactical Standard
            </span>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-xs font-semibold text-zinc-400">
            <a href="#capabilities" className="hover:text-white transition-colors">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <a href="#faq" className="hover:text-white transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuthModal('signin')}
              className="px-3.5 py-2 rounded-xl border border-zinc-700 hover:border-zinc-500 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuthModal('signup')}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider font-athletic transition-colors cursor-pointer whitespace-nowrap shadow-md"
            >
              Start Free Trial
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* HERO SECTION */}
        <section className="border-b border-zinc-800/80 bg-gradient-to-b from-[#0e1217] to-[#090b0d]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Copy */}
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-amber-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Built by Coach AJ Risner · Military, Law Enforcement &amp; Hybrid</span>
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-athletic font-black uppercase tracking-tight text-white leading-[1.02]">
                  Train for the Test, the Ruck, and the Shift.
                </h1>

                <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-2xl">
                  Structured strength, running, and loaded-carry training with official all-branch PT test calculators, automated progressive overload, and daily readiness adjustments—built for service members, first responders, and hybrid athletes who cannot afford guesswork.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signup')}
                    className="px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase tracking-wider text-sm font-athletic transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-amber-950/40 active:scale-[0.98]"
                  >
                    <span>Start 14-Day Free Trial</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signin')}
                    className="px-6 py-3.5 rounded-xl bg-[#141a21] hover:bg-zinc-800 border border-zinc-700 text-white font-bold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>Member Sign In</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs font-mono text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    $0 today · No card required
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    No automatic charge after trial
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Monthly plans via Square ($15 / $30)
                  </span>
                </div>
              </div>

              {/* Right Live System Preview Panel */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 shadow-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-zinc-800 bg-[#0b0f14] flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                      Inside The Training System
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      Live Telemetry &amp; Calculators
                    </span>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* Sample Metric Grid */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-[#090b0d] border border-zinc-800">
                        <div className="text-[10px] font-mono uppercase text-zinc-500">Army AFT</div>
                        <div className="text-xl font-black font-mono text-white tabular-nums mt-0.5">
                          5-Event
                        </div>
                        <div className="text-[11px] text-emerald-400 mt-0.5">
                          Combat &amp; General MOS
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#090b0d] border border-zinc-800">
                        <div className="text-[10px] font-mono uppercase text-zinc-500">USMC &amp; Joint</div>
                        <div className="text-xl font-black font-mono text-white tabular-nums mt-0.5">
                          6 Branches
                        </div>
                        <div className="text-[11px] text-amber-400 mt-0.5">
                          PFT · CFT · PRT · PFA
                        </div>
                      </div>
                    </div>

                    {/* Active Session Feature Preview */}
                    <div className="p-4 rounded-xl bg-[#141a21] border border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                          Set 1 Auto-Pacing &amp; Overload
                        </span>
                        <span className="font-mono text-[10px] text-emerald-400">Effort-Guided</span>
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Log Set 1 weight, reps, and effort (EASY / MOD / HARD / MAX)—the live workout tracker computes working loads for remaining sets, tracks estimated 1RM, and runs your rest clock automatically.
                      </p>
                    </div>

                    {/* Readiness & Modifiers Preview */}
                    <div className="p-4 rounded-xl bg-[#090b0d] border border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-emerald-400" />
                          Daily Readiness &amp; Modifiers
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">1-Tap Adjust</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] font-mono">
                        <span className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                          Standard (-25% Sets)
                        </span>
                        <span className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                          Low-Impact Swaps
                        </span>
                        <span className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                          Minimal Gear
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TRACKS / WHO IT'S BUILT FOR */}
        <section className="py-16 sm:py-20 border-b border-zinc-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                Three Tracks · One Standard
              </span>
              <h2 className="text-2xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
                Programming Built Around Your Operational Reality
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                Select your track and ability level during onboarding—every workout, warm-up, and calculator adapts to what you actually train for.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                  01 · Military Track
                </div>
                <h3 className="text-lg font-athletic font-black uppercase text-white">
                  Combat Readiness &amp; PT Scores
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Prepare for the Army AFT, Marine Corps PFT &amp; CFT, Navy PRT, Air Force/Space Force PFA, and Coast Guard PFT alongside 12-mile ruck pacing and heavy barbell durability.
                </p>
              </div>

              <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                  02 · Law Enforcement Track
                </div>
                <h3 className="text-lg font-athletic font-black uppercase text-white">
                  Shift-Ready Strength &amp; Pursuit
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Built for rotating shifts, patrol kit load, and academy PAT preparation—with 1-tap sleep-debt and low-impact modifiers when a rough shift hits.
                </p>
              </div>

              <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                  03 · General &amp; Hybrid Athlete
                </div>
                <h3 className="text-lg font-athletic font-black uppercase text-white">
                  Strength + Aerobic Engine
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Build lean muscle, compound barbell strength, and Zone 2 / threshold running capacity without military jargon—backed by the same structured overload engine.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* VERIFIED CAPABILITIES GRID */}
        <section id="capabilities" className="py-16 sm:py-20 border-b border-zinc-800/80 bg-[#0b0e13]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                Built &amp; Ready Inside The App
              </span>
              <h2 className="text-2xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
                Every Tool You Need on the Gym Floor and the Track
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                {
                  icon: Dumbbell,
                  title: 'Live Workout Tracker & Rest Clock',
                  desc: 'Log weight, reps, effort tier, and timed intervals with automatic 1RM estimates, an audible rest timer, and an always-available 18-workout off-program split library.',
                },
                {
                  icon: Calculator,
                  title: 'All-Branch PT & Load Calculators',
                  desc: 'Score Army AFT (Combat & General), USMC PFT & CFT, Navy PRT, USAF/USSF PFA, and USCG PFT—plus 1RM load percentages and Karvonen heart-rate zones.',
                },
                {
                  icon: Compass,
                  title: 'Ruck March Pacer & Progression',
                  desc: 'Plan mile-by-mile checkpoint splits for 12-mile standards (35–55 lb packs), log completed marches, and chart workload index and pace trends over time.',
                },
                {
                  icon: Flame,
                  title: 'Guided Universal & DIME Warm-Ups',
                  desc: 'Launch a zero-friction pre-session warm-up before any lift or run—toggle between the Universal Tactical Warm-Up (with 5-Min Fast Track) and Classic Military DIME.',
                },
                {
                  icon: Activity,
                  title: 'Daily Readiness & Session Modifiers',
                  desc: 'Check in on sleep, soreness, and shift stress to generate your daily readiness score, and dial back set volume or impact in one tap when fatigue is high.',
                },
                {
                  icon: SlidersHorizontal,
                  title: 'In-Session Swaps & Injury Scaling',
                  desc: 'Swap exercises mid-workout when equipment is taken or a joint is flared up, or use the Adaptive AI engine to modify workouts around your gear and limitations.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 space-y-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-athletic font-black uppercase tracking-wide text-white">
                      {item.title}
                    </h3>
                    <p className="text-sm text-zinc-400 leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="py-16 sm:py-20 border-b border-zinc-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                Zero Friction Onboarding
              </span>
              <h2 className="text-2xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
                From Sign-Up to Session 1 in Under Two Minutes
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Create Your Free Trial Account',
                  body: 'Sign up with email in seconds. Your 14-day free trial starts at $0 today with no credit card required and zero automatic billing when it ends.',
                },
                {
                  step: '02',
                  title: 'Choose Track, Branch & Level',
                  body: 'Select Military, Law Enforcement, or General Fitness, set your military branch and experience level, or take the diagnostic Fitness Test to get a recommended track.',
                },
                {
                  step: '03',
                  title: 'Execute, Log & Progress',
                  body: 'Run the guided warm-up, log your working sets with automated overload pacing, and track PRs, PT scores, and ruck progression across every cycle.',
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 space-y-3"
                >
                  <div className="text-2xl font-mono font-black text-amber-400 tabular-nums">
                    {s.step}
                  </div>
                  <h3 className="text-base font-athletic font-black uppercase text-white">
                    {s.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* COACH AJ RISNER SECTION */}
        <section className="py-16 sm:py-20 border-b border-zinc-800/80 bg-[#0b0e13]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-8 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="shrink-0 flex items-center gap-4">
                    <IssaCertifiedSeal size="lg" />
                    <div className="sm:hidden">
                      <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold block">
                        Built By Coach AJ Risner · @ajrisner
                      </span>
                      <span className="text-[11px] text-zinc-400 font-medium">
                        Official ISSA Certified Trainer
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span className="hidden sm:block text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                      Built By Coach AJ Risner · @ajrisner
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-athletic font-black uppercase text-white">
                      Practical Tactical Conditioning—Without the Fluff
                    </h2>
                  </div>
                </div>
                <div className="space-y-3 text-sm sm:text-base text-zinc-300 leading-relaxed">
                  <p>
                    The Tactical Standard was built by <strong className="text-white">Coach AJ Risner</strong>—an <strong className="text-white">Active Duty U.S. Army Soldier</strong>, <strong className="text-white">Former Police Officer</strong>, and <strong className="text-white">Former Commercial Truck Driver</strong> who understands firsthand what shift work, long hours on the road, heavy kit, and high-tempo duty demands do to the body. Backed by an <strong className="text-white">Associate of Science in Exercise Science</strong>, years of <strong className="text-white">ultramarathon running</strong>, and <strong className="text-white">ISSA Elite Trainer</strong> credentials, he builds practical, repeatable strength and endurance training that holds up under real-world stress.
                  </p>
                  <p className="text-zinc-400 text-sm">
                    His coaching centers on <strong className="text-zinc-200">prehab, injury prevention, and tactical athlete longevity</strong>—pairing genetics-informed programming, bodybuilding durability, and smart running progression so warfighters, officers, and everyday athletes stay strong, fast, and resilient for the long haul.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <IssaCertifiedBadge />
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                    <a
                      href="https://www.instagram.com/ajrisner"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 font-bold"
                    >
                      <span>Instagram @ajrisner</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <span className="text-zinc-700">·</span>
                    <a
                      href="mailto:risnerathletics@gmail.com"
                      className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white"
                    >
                      <Mail className="w-3.5 h-3.5 text-amber-400" />
                      <span>risnerathletics@gmail.com</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 rounded-xl bg-[#090b0d] border border-zinc-800 p-5 space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                  Credentials &amp; Background
                </div>
                <ul className="space-y-2 text-xs text-zinc-300">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Active Duty U.S. Army Soldier · Former Police Officer · Former Commercial Truck Driver</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Associate of Science in Exercise Science</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>ISSA Elite Trainer · CPT · Running Coach · Bodybuilding Specialist · Genetics-Based Programmer</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Years of ultramarathon running experience</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Coaching Focus: Prehab, injury prevention &amp; tactical athlete longevity</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING SECTION */}
        <section id="pricing" className="py-16 sm:py-20 border-b border-zinc-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                Simple Monthly Membership · Billed via Square
              </span>
              <h2 className="text-2xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
                Start Free for 14 Days. Subscribe Only If It Earns Its Keep.
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                $0 today, no card required to start your 14-day trial. When your trial ends, choose Standard or Pro via Square—if you don&apos;t subscribe, access ends with zero automatic charges.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
              {/* Standard Plan */}
              <div className="rounded-2xl bg-[#0e1217] border border-zinc-800 p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-bold">
                        Standard
                      </span>
                      <h3 className="text-xl font-athletic font-black uppercase text-white mt-0.5">
                        Core Tactical System
                      </h3>
                    </div>
                    <div className="text-right">
                      <span className="text-3xl font-black font-mono text-white tabular-nums">$15</span>
                      <span className="text-xs font-mono text-zinc-400">/mo</span>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Full access to assigned &amp; recommended tactical programs, off-program split library, all-branch PT &amp; ruck calculators, and complete workout logging.
                  </p>

                  <ul className="space-y-2.5 text-xs text-zinc-300 pt-2 border-t border-zinc-800">
                    {[
                      '14-day free trial ($0 today, no card required)',
                      'Assigned & Fitness-Test-recommended training tracks',
                      '18-Workout Off-Program Split Library',
                      'All-Branch PT Calculators (AFT, USMC PFT & CFT, PRT, PFA)',
                      'Ruck March Pacer, Run Pace/HR & 1RM calculators',
                      'Live Workout Tracker, Rest Timer & JSON Data Export',
                    ].map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signup')}
                    className="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-black uppercase tracking-wider text-xs font-athletic transition-colors cursor-pointer"
                  >
                    Start 14-Day Free Trial
                  </button>
                  <p className="text-[11px] font-mono text-zinc-500 text-center">
                    Then $15/mo via Square if you choose to subscribe
                  </p>
                </div>
              </div>

              {/* Pro Plan */}
              <div className="rounded-2xl bg-[#11161F] border-2 border-amber-500/60 p-6 sm:p-8 flex flex-col justify-between space-y-6 shadow-xl">
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                        Pro
                      </span>
                      <h3 className="text-xl font-athletic font-black uppercase text-white mt-0.5">
                        Full Performance &amp; Adaptive Suite
                      </h3>
                    </div>
                    <div className="text-right">
                      <span className="text-3xl font-black font-mono text-amber-400 tabular-nums">$30</span>
                      <span className="text-xs font-mono text-zinc-400">/mo</span>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Everything in Standard, built for athletes who want the full adaptive performance toolkit and priority access to new periodized blocks and analytics tools.
                  </p>

                  <ul className="space-y-2.5 text-xs text-zinc-200 pt-2 border-t border-zinc-800">
                    {[
                      '14-day free trial ($0 today, no card required)',
                      'Everything included in Standard',
                      'Adaptive AI Injury & Equipment Workout Generator',
                      'In-workout Exercise Swap & Flex Block adjustments',
                      'Daily Readiness Check-In & Session Modifier integration',
                      'Progress analytics: 1RM curves, tonnage & ruck progression',
                    ].map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signup')}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase tracking-wider text-xs font-athletic transition-colors cursor-pointer shadow-lg"
                  >
                    Start 14-Day Free Trial
                  </button>
                  <p className="text-[11px] font-mono text-zinc-400 text-center">
                    Then $30/mo via Square · Cancel anytime
                  </p>
                </div>
              </div>
            </div>

            {/* Secondary Pricing Utilities: Promo Code & Plan Details */}
            <div className="flex flex-wrap items-center gap-4 text-xs pt-2">
              <button
                type="button"
                onClick={onOpenCodeModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0e1217] border border-zinc-800 hover:border-amber-500/50 text-amber-300 font-bold cursor-pointer transition-colors"
              >
                <Ticket className="w-4 h-4" />
                <span>Have a Unit or Promo Code?</span>
              </button>

              <button
                type="button"
                onClick={onOpenPricingModal}
                className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-white underline cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-emerald-400" />
                <span>View Full Square Checkout &amp; Unit Options</span>
              </button>
            </div>
          </div>
        </section>

        {/* FAQ SECTION */}
        <section id="faq" className="py-16 sm:py-20 border-b border-zinc-800/80 bg-[#0b0e13]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-bold">
                Straight Answers
              </span>
              <h2 className="text-2xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className="rounded-xl bg-[#0e1217] border border-zinc-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-zinc-900/50 transition-colors"
                    >
                      <span className="text-sm font-bold text-white">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-amber-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-zinc-400 leading-relaxed border-t border-zinc-800/70 pt-3">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="py-16 sm:py-20">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
            <h2 className="text-3xl sm:text-4xl font-athletic font-black uppercase tracking-tight text-white">
              Ready to Train to Standard?
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 max-w-xl mx-auto">
              Start your 14-day free trial today—$0 upfront, no credit card required, and no automatic charges when your trial ends.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuthModal('signup')}
                className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black uppercase tracking-wider text-sm font-athletic transition-colors cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg"
              >
                <span>Start 14-Day Free Trial</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthModal('signin')}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#0e1217] hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-sm transition-colors cursor-pointer"
              >
                Already a Member? Sign In
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* QUIET FOOTER */}
      <footer className="border-t border-zinc-800/80 bg-[#0b0e14] py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex items-center gap-2.5">
            <TacticalStandardCompanyEmblem size="xs" className="h-5 w-auto opacity-90" />
            <span className="font-semibold text-zinc-200">The Tactical Standard</span>
            <span className="text-zinc-600">·</span>
            <span>Coach AJ Risner</span>
            <IssaCertifiedSeal size="xs" className="w-6 h-6 ring-1 ring-amber-500/40" />
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => onOpenLegalModal('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <span aria-hidden="true" className="text-zinc-700">·</span>
            <button
              type="button"
              onClick={() => onOpenLegalModal('terms')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
            <span aria-hidden="true" className="text-zinc-700">·</span>
            <a
              href="mailto:risnerathletics@gmail.com"
              className="hover:text-white transition-colors"
            >
              risnerathletics@gmail.com
            </a>
            <span aria-hidden="true" className="text-zinc-700">·</span>
            <a
              href="https://www.instagram.com/ajrisner"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors"
            >
              @ajrisner
            </a>
            <span aria-hidden="true" className="text-zinc-700">·</span>
            <a
              href="https://50callabz.com/risner55"
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:text-amber-300 transition-colors"
            >
              50 Cal Labz (Code: PATROLREADY)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

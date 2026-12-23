import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, FileText, Mail, AlertCircle } from 'lucide-react';

export type LegalDocTab = 'privacy' | 'terms';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: LegalDocTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalDocTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={activeTab === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
    >
      <div className="bg-[#0e1217] border border-zinc-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 bg-[#090b0d] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            {activeTab === 'privacy' ? (
              <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
            ) : (
              <FileText className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div>
              <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-white font-athletic">
                The Tactical Standard · Legal
              </h2>
              <p className="text-[11px] text-zinc-400 font-mono">
                Effective December 2026 · risnerathletics@gmail.com
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal document"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Document Switcher */}
        <div className="px-5 pt-3 pb-2 border-b border-zinc-800/80 bg-[#0b0f14] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'privacy'
                ? 'bg-amber-500 text-black font-black'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'terms'
                ? 'bg-amber-500 text-black font-black'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
            }`}
          >
            Terms of Service
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200/90 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>Policy Notice:</strong> This document states how The Tactical Standard currently handles accounts, training data, and Square subscriptions. Contact{' '}
              <a href="mailto:risnerathletics@gmail.com" className="underline text-amber-300">
                risnerathletics@gmail.com
              </a>{' '}
              with any privacy or billing questions.
            </span>
          </div>

          {activeTab === 'privacy' ? (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  1. Information We Collect
                </h3>
                <p>
                  When you create an account on The Tactical Standard, we store the information you voluntarily provide: your name, email address, selected training track (Military, Law Enforcement, or General Fitness), ability level, optional physical metrics (such as bodyweight, heart rate, and injury constraints), workout logs, personal records, military/PT test scores, ruck march logs, and daily readiness check-ins.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  2. How We Store &amp; Protect Your Data
                </h3>
                <p>
                  Account authentication and cloud syncing are provided by Google Firebase Authentication and Cloud Firestore. Your browser also caches training state in local storage so you can view and log workouts while offline. Account passwords are managed exclusively by Firebase Authentication and are never stored in plaintext in the application.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  3. Payments &amp; Third-Party Processors
                </h3>
                <p>
                  Paid subscriptions (Standard $15/month and Pro $30/month) are processed externally through Square. The Tactical Standard does not collect, process, or store your credit card or bank account numbers. Your payment information is governed by Square&apos;s privacy and security policies.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  4. AI-Assisted Features
                </h3>
                <p>
                  When you use optional features such as in-workout exercise swaps, Flex Block adjustments, or the Adaptive Workout Generator, only the relevant workout context (exercise names, equipment, and optional injury constraints you enter) is sent to our backend API to generate training recommendations. We do not sell your personal data to third parties.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  5. Exporting &amp; Deleting Your Data
                </h3>
                <p>
                  You can export a complete JSON copy of your account profile, workout history, PRs, PT test records, ruck logs, and readiness check-ins at any time from <strong>Account &amp; Profile → Data Backup &amp; Export</strong>. You can also permanently delete your account and associated cloud records directly from <strong>Account &amp; Profile → Delete Account</strong>, or by emailing{' '}
                  <a href="mailto:risnerathletics@gmail.com" className="text-amber-400 underline">
                    risnerathletics@gmail.com
                  </a>.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  1. Acceptance &amp; Service Scope
                </h3>
                <p>
                  By accessing or using The Tactical Standard (&quot;the Service&quot;), operated by Coach AJ Risner, you agree to these Terms of Service. The Service provides structured strength, conditioning, and military/tactical fitness programs, calculators, and training log tools for individual use.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  2. 14-Day Free Trial (No Card Required)
                </h3>
                <p>
                  New accounts receive a 14-day free trial at $0 today with no credit card required to start. When your 14-day trial expires, your account will be directed to the subscription page to choose either Standard ($15/month) or Pro ($30/month). If you do not subscribe, access simply ends—there is no automatic charge.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  3. Subscriptions, Billing &amp; Cancellation
                </h3>
                <p>
                  Paid plans are billed monthly via Square: <strong>Standard ($15/month)</strong> and <strong>Pro ($30/month)</strong>. You may cancel your membership at any time using the cancellation controls in <strong>Account &amp; Profile → Membership &amp; Billing</strong> and the &quot;Manage Subscription&quot; link in your Square billing receipt email, or by emailing{' '}
                  <a href="mailto:risnerathletics@gmail.com" className="text-amber-400 underline">
                    risnerathletics@gmail.com
                  </a>{' '}
                  before your next renewal date.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  4. Health, Fitness &amp; Assumption of Risk Disclaimer
                </h3>
                <p>
                  Physical training—including heavy resistance training, sprinting, and loaded ruck marches—carries inherent risk of injury. The Tactical Standard provides general strength and conditioning guidance and is not medical advice, physical therapy, or a substitute for clearance by a qualified physician. Consult a healthcare professional before starting any training program, especially if you have pre-existing injuries or medical conditions. You assume full responsibility for your training decisions and execution.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-white font-athletic">
                  5. Account Security &amp; Acceptable Use
                </h3>
                <p>
                  You are responsible for maintaining the confidentiality of your account credentials. You agree not to share paid account credentials across multiple individuals, attempt to bypass access controls, or scrape/redistribute proprietary training programs without written permission.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-[#090b0d] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <a
            href="mailto:risnerathletics@gmail.com"
            className="text-xs text-zinc-400 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-amber-400" />
            <span>risnerathletics@gmail.com</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider font-athletic cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

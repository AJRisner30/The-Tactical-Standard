import React, { useState, useEffect } from 'react';
import { ShieldCheck, X, Mail, Instagram, ExternalLink } from 'lucide-react';

export const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_cc4d6aa13841777c_9bb6981d.png';

export const ISSA_CERT_LOGO_SRC =
  '/assets/aistudio/Cert_Logo_new__1__cbaba697.gif';

/**
 * Official International Sports Sciences Association (ISSA) Certified Seal
 */
export const IssaCertifiedSeal: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ size = 'md', className = '' }) => {
  const sizeClasses = {
    xs: 'w-7 h-7',
    sm: 'w-10 h-10',
    md: 'w-16 h-16',
    lg: 'w-20 h-20 sm:w-24 sm:h-24',
  }[size];

  return (
    <img
      src={ISSA_CERT_LOGO_SRC}
      alt="Official ISSA Certified — International Sports Sciences Association Seal"
      className={`${sizeClasses} ${className} rounded-full bg-white p-0.5 ring-2 ring-amber-500/40 shadow-md object-contain select-none shrink-0`}
      loading="lazy"
      decoding="async"
    />
  );
};

/**
 * Official The Tactical Standard Emblem Logo Component
 */
export const TacticalStandardCompanyEmblem: React.FC<{
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
}> = ({ className = '', size = 'md' }) => {
  const sizeClasses = {
    xs: 'h-8 w-auto',
    sm: 'h-10 sm:h-11 w-auto',
    md: 'h-12 sm:h-14 w-auto',
    lg: 'h-20 sm:h-24 w-auto',
    xl: 'h-28 sm:h-32 w-auto',
    hero: 'h-40 sm:h-48 w-auto',
  }[size];

  return (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt="The Tactical Standard Logo — Tactical Readiness for the Modern Warfighter."
      className={`${sizeClasses} ${className} object-contain select-none drop-shadow-md shrink-0`}
      loading="eager"
      decoding="async"
    />
  );
};

// Aliases for backwards-compatibility across the app
export const PatrolReadyCompanyEmblem = TacticalStandardCompanyEmblem;
export const OverlandCompanyEmblem = TacticalStandardCompanyEmblem;
export const RpaCompanyEmblem = TacticalStandardCompanyEmblem;

/**
 * Official The Tactical Standard Horizontal Logo Lockup
 */
export const TacticalStandardLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' | 'hero' }> = ({ size = 'md' }) => {
  return (
    <div className="flex items-center gap-2 sm:gap-3 select-none">
      {/* Official Military Crest Emblem */}
      <div className="relative shrink-0 flex items-center justify-center">
        <TacticalStandardCompanyEmblem size={size} />
      </div>

      {/* Brand Text Lockup */}
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5">
          <span className="font-athletic font-black uppercase tracking-wider text-white text-lg sm:text-xl leading-none">
            The Tactical
          </span>
          <span className="font-athletic font-black uppercase tracking-wider text-amber-400 text-lg sm:text-xl leading-none">
            Standard
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
          <span className="tracking-widest uppercase font-extrabold text-amber-300/90 text-[10px] sm:text-xs whitespace-nowrap">
            Tactical Readiness For The Modern Warfighter
          </span>
        </div>
      </div>
    </div>
  );
};

// Aliases for backwards-compatibility
export const PatrolReadyLogo = TacticalStandardLogo;
export const OverlandLogo = TacticalStandardLogo;
export const RisnerLogo = TacticalStandardLogo;

export const IssaCertifiedBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showModal) {
        setShowModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal]);

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className="group relative inline-flex items-center gap-2.5 px-3 py-1.5 bg-[#0e1217] hover:bg-[#141a21] border border-amber-500/40 hover:border-amber-400 rounded-xl shadow-md transition-all cursor-pointer text-left"
        title="View Official ISSA Certified Credential"
      >
        <IssaCertifiedSeal
          size="sm"
          className="group-hover:scale-105 transition-transform ring-1 ring-amber-400/50"
        />

        <div className="flex flex-col">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-black tracking-widest text-amber-400 font-athletic uppercase">
              ISSA CERTIFIED
            </span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          {!compact && (
            <span className="text-[10px] text-zinc-400 tracking-tight font-medium">
              Coach AJ Risner · View Credential
            </span>
          )}
        </div>
      </button>

      {/* ISSA Credential Verification Modal */}
      {showModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#0e1217] border border-amber-500/40 rounded-2xl p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 flex items-center gap-1.5 px-3 py-1.5 bg-[#141a21] hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-xl text-xs font-bold transition-all border border-zinc-700 cursor-pointer shadow-sm"
              title="Exit Verification Modal"
            >
              <X className="w-4 h-4 text-amber-400" />
              <span>Exit</span>
            </button>

            <div className="flex flex-col items-center text-center pb-5 border-b border-zinc-800 pt-2 sm:pt-0">
              <div className="flex items-center justify-center gap-4 mb-4">
                <TacticalStandardCompanyEmblem size="md" />
                <div className="h-10 w-px bg-zinc-800" aria-hidden="true" />
                <IssaCertifiedSeal size="lg" />
              </div>

              <h3 className="text-xl font-bold text-white tracking-wide">
                Coach AJ Risner · ISSA Elite Trainer
              </h3>
              <p className="text-xs text-amber-400 font-semibold tracking-wider uppercase mt-0.5">
                Active Duty U.S. Army Soldier · A.S. Exercise Science
              </p>
            </div>

            <div className="mt-5 space-y-3 text-sm">
              <p className="p-3.5 bg-[#090b0d] rounded-xl border border-zinc-800 text-xs text-zinc-300 leading-relaxed">
                Active Duty U.S. Army soldier, former police officer, and former commercial truck driver with an <strong className="text-white">Associate of Science in Exercise Science</strong> and years of <strong className="text-white">ultramarathon running</strong>. Coaching focus centered on <strong className="text-white">prehab, injury prevention, and tactical athlete longevity</strong>.
              </p>

              <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 flex justify-between items-center gap-2">
                <span className="text-zinc-400 shrink-0 text-xs">Service &amp; Background:</span>
                <span className="text-zinc-200 font-medium text-xs text-right">
                  Active Duty U.S. Army · Former Police Officer · Former Commercial Truck Driver
                </span>
              </div>

              <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 flex justify-between items-center gap-2">
                <span className="text-zinc-400 shrink-0 text-xs">Education &amp; Endurance:</span>
                <span className="text-zinc-200 font-medium text-xs text-right">
                  A.S. Exercise Science · Years of Ultramarathon Running
                </span>
              </div>

              <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 flex justify-between items-center">
                <span className="text-zinc-400 flex items-center gap-1.5 text-xs">
                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                  Contact Email:
                </span>
                <a
                  href="mailto:risnerathletics@gmail.com"
                  className="text-amber-400 hover:text-amber-300 font-mono text-xs font-bold underline"
                >
                  risnerathletics@gmail.com
                </a>
              </div>

              <div className="p-3 bg-[#090b0d] rounded-xl border border-zinc-800 flex justify-between items-center">
                <span className="text-zinc-400 flex items-center gap-1.5 text-xs">
                  <Instagram className="w-3.5 h-3.5 text-amber-400" />
                  Instagram:
                </span>
                <a
                  href="https://www.instagram.com/ajrisner"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-400 hover:text-amber-300 font-bold text-xs flex items-center gap-1"
                >
                  <span>@ajrisner</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="pt-1">
                <span className="text-xs text-zinc-400 font-semibold block mb-2">
                  ISSA Certifications &amp; Coaching Focus:
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                  <div className="flex items-center gap-1.5 bg-[#090b0d] p-2 rounded-lg border border-zinc-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>ISSA CPT &amp; Elite Trainer</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#090b0d] p-2 rounded-lg border border-zinc-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Running Coach</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#090b0d] p-2 rounded-lg border border-zinc-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Genetics-Based Programmer</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#090b0d] p-2 rounded-lg border border-zinc-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Bodybuilding Specialist</span>
                  </div>
                  <div className="col-span-2 flex items-center gap-1.5 bg-[#090b0d] p-2 rounded-lg border border-emerald-500/30 text-emerald-200">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Prehab, Injury Prevention &amp; Tactical Athlete Longevity</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-black font-athletic font-black tracking-wider uppercase text-sm rounded-xl transition-all shadow-lg active:scale-[0.99] cursor-pointer"
              >
                Close Verification
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

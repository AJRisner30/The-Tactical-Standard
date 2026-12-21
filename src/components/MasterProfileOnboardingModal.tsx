import React, { useState, useEffect } from 'react';
import { ShieldCheck, ArrowRight, X } from 'lucide-react';
import { Level, MilitaryBranch, Track } from '../types/programFamilies';
import { useMasterProfile } from '../context/MasterProfileContext';
import { MasterProfileSelectors } from './MasterProfileSelectors';

interface MasterProfileOnboardingModalProps {
  isOpen: boolean;
  onClose?: () => void;
}

export const MasterProfileOnboardingModal: React.FC<MasterProfileOnboardingModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { profile, completeOnboarding } = useMasterProfile();
  const [track, setTrack] = useState<Track>(profile.track);
  const [level, setLevel] = useState<Level>(profile.level);
  const [militaryBranch, setMilitaryBranch] = useState<MilitaryBranch>(profile.militaryBranch);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTrack(profile.track);
      setLevel(profile.level);
      setMilitaryBranch(profile.militaryBranch);
    }
  }, [isOpen, profile.track, profile.level, profile.militaryBranch]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setIsSaving(true);
    try {
      await completeOnboarding({ track, level, militaryBranch });
      onClose?.();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-onboarding-title"
    >
      <div className="bg-[#0e1217] border border-amber-500/40 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#141a21] to-[#0e1217] border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="master-onboarding-title"
                className="text-base sm:text-lg font-black text-white font-athletic uppercase tracking-wide"
              >
                Configure Your Training Profile
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Select your track and experience level — switch anytime in Settings.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="p-1.5 text-zinc-400 hover:text-white rounded-xl hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Close setup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          <MasterProfileSelectors
            track={track}
            level={level}
            militaryBranch={militaryBranch}
            onChangeTrack={setTrack}
            onChangeLevel={setLevel}
            onChangeMilitaryBranch={setMilitaryBranch}
          />
        </div>

        <div className="px-5 sm:px-6 py-4 bg-[#090b0d] border-t border-zinc-800 flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-400">
            Saved automatically to your profile &amp; synced across devices.
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#0B0E14] font-black text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap"
          >
            <span>{isSaving ? 'Saving...' : 'Save & Continue'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

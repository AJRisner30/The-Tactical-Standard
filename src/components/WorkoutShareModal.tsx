import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Share2,
  Download,
  Copy,
  Check,
  Loader2,
  Smartphone,
  Square,
  ExternalLink,
  MessageCircle,
} from 'lucide-react';
import {
  ShareableWorkout,
  WorkoutShareOptions,
  formatWorkoutSocialText,
  renderWorkoutShareCard,
  shareWorkoutCardNative,
  triggerDownloadPng,
  copyTextSafely,
} from '../utils/workoutSocialShare';

interface WorkoutShareModalProps {
  workout: ShareableWorkout | null;
  onClose: () => void;
}

export const WorkoutShareModal: React.FC<WorkoutShareModalProps> = ({
  workout,
  onClose,
}) => {
  const [options, setOptions] = useState<WorkoutShareOptions>({
    format: 'story',
    theme: 'obsidian',
    showWeights: true,
    showAthleteName: true,
    showSetBySet: true,
  });

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [showCaptionPreview, setShowCaptionPreview] = useState<boolean>(false);

  const captionText = useMemo(() => {
    if (!workout) return '';
    return formatWorkoutSocialText(workout, options);
  }, [workout, options]);

  useEffect(() => {
    if (!workout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workout, onClose]);

  useEffect(() => {
    if (!workout) {
      setPreviewUrl(null);
      setRenderedBlob(null);
      return;
    }

    let cancelled = false;
    setIsRendering(true);

    renderWorkoutShareCard(workout, options)
      .then((res) => {
        if (cancelled) return;
        setPreviewUrl(res.dataUrl);
        setRenderedBlob(res.blob);
        setDimensions({ width: res.width, height: res.height });
      })
      .catch((err) => {
        console.error('[WorkoutShare] Failed to render card:', err);
      })
      .finally(() => {
        if (!cancelled) setIsRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workout, options]);

  if (!workout) return null;

  const safeSlug = workout.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const filename = `tactical-standard-${safeSlug || 'workout'}-${workout.date}.png`;

  const flashNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 3200);
  };

  const handleNativeShare = async () => {
    if (!renderedBlob) return;
    const result = await shareWorkoutCardNative({
      blob: renderedBlob,
      filename,
      title: `${workout.title} — The Tactical Standard`,
      caption: captionText,
    });
    if (result === 'shared') {
      flashNotice('Shared workout card!');
    } else if (result === 'downloaded') {
      flashNotice('Image saved! Upload directly to Instagram, X, TikTok, or Facebook.');
    }
  };

  const handleDownloadPng = async () => {
    if (!renderedBlob) return;
    await triggerDownloadPng(renderedBlob, filename);
    flashNotice('Workout graphic saved as PNG.');
  };

  const handleCopyCaption = async () => {
    const ok = await copyTextSafely(captionText);
    if (ok) {
      setCopiedText(true);
      flashNotice('Full exercise, set, and rep breakdown copied.');
      setTimeout(() => setCopiedText(false), 2400);
    }
  };

  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    captionText.length > 275 ? `${captionText.slice(0, 272)}...` : captionText
  )}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(captionText)}`;
  const appOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://thetacticalstandard.com';
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    appOrigin
  )}&quote=${encodeURIComponent(captionText)}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share Workout on Social Media"
    >
      <div
        className="relative w-full max-w-5xl bg-[#0e1217] border border-[#242E42] rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#1E2635] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              Share Workout
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
              <span className="truncate max-w-[220px] sm:max-w-xs text-slate-300 font-medium">
                {workout.title}
              </span>
              <span aria-hidden="true">·</span>
              <span>{workout.exercises.length} exercises</span>
              <span aria-hidden="true">·</span>
              <span>{workout.totalSets} sets</span>
              {dimensions && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {dimensions.width}×{dimensions.height}px
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-[#182030] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Live Card Preview + Controls */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left: High-Res Graphic Preview */}
          <div className="lg:col-span-7 bg-[#090b0d] p-4 sm:p-6 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-[#1E2635]">
            <div className="w-full max-w-[360px] sm:max-w-[420px] flex flex-col items-center">
              {isRendering && !previewUrl ? (
                <div className="w-full aspect-[9/16] max-h-[540px] rounded-xl border border-[#1E2635] bg-[#0e1217] flex flex-col items-center justify-center gap-3 text-slate-400">
                  <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                  <span className="text-xs font-medium">Generating workout card...</span>
                </div>
              ) : previewUrl ? (
                <div className="relative w-full flex justify-center">
                  <img
                    src={previewUrl}
                    alt={`${workout.title} social workout graphic showing all exercises, sets, and reps`}
                    className={`w-auto max-w-full rounded-xl border border-[#242E42] shadow-2xl object-contain transition-opacity duration-150 ${
                      isRendering ? 'opacity-70' : 'opacity-100'
                    } max-h-[54vh] lg:max-h-[66vh]`}
                  />
                  {isRendering && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="px-3 py-1.5 rounded-lg bg-[#090b0d]/90 border border-[#262F40] text-xs text-amber-300 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Updating...</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-full py-16 text-center text-xs text-slate-400">
                  Unable to render preview. Use Copy Full Breakdown below.
                </div>
              )}

              <p className="text-[11px] text-slate-500 mt-3 text-center">
                Includes all {workout.exercises.length} exercises and every logged set &amp; rep.
              </p>
            </div>
          </div>

          {/* Right: Format Controls & Social Share Actions */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Aspect Ratio Selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Card Format
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#090b0d] border border-[#1E2635] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, format: 'story' }))}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      options.format === 'story'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Story (9:16)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, format: 'post' }))}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      options.format === 'post'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Feed Post (4:5)</span>
                  </button>
                </div>
              </div>

              {/* Theme Selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Card Style
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#090b0d] border border-[#1E2635] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, theme: 'obsidian' }))}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      options.theme === 'obsidian'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Obsidian Gold
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, theme: 'slate' }))}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      options.theme === 'slate'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Tactical Slate
                  </button>
                </div>
              </div>

              {/* Display Detail Toggles */}
              <div className="space-y-2 pt-1">
                <label className="text-xs font-semibold text-slate-300 block">
                  Card Details
                </label>
                <div className="divide-y divide-[#1E2635] border border-[#1E2635] rounded-xl bg-[#090b0d]">
                  <label className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] cursor-pointer">
                    <span className="text-xs text-slate-200">Show every set &amp; rep</span>
                    <input
                      type="checkbox"
                      checked={options.showSetBySet}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, showSetBySet: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-400 cursor-pointer"
                    />
                  </label>

                  {!workout.isPlanned && (
                    <label className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] cursor-pointer">
                      <span className="text-xs text-slate-200">Show weights (lbs) &amp; volume</span>
                      <input
                        type="checkbox"
                        checked={options.showWeights}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, showWeights: e.target.checked }))
                        }
                        className="w-4 h-4 accent-amber-400 cursor-pointer"
                      />
                    </label>
                  )}

                  {workout.athleteName && (
                    <label className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] cursor-pointer">
                      <span className="text-xs text-slate-200">Show athlete name</span>
                      <input
                        type="checkbox"
                        checked={options.showAthleteName}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, showAthleteName: e.target.checked }))
                        }
                        className="w-4 h-4 accent-amber-400 cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Primary Share Actions */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleNativeShare}
                  disabled={!renderedBlob || isRendering}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#0B0E14] font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Share Image to Social</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    disabled={!renderedBlob || isRendering}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] disabled:opacity-50 border border-[#262F40] text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Save PNG</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Copy Caption</span>
                      </>
                    )}
                  </button>
                </div>

                {actionNotice && (
                  <p className="text-xs text-emerald-300 font-medium pt-0.5">
                    {actionNotice}
                  </p>
                )}
              </div>

              {/* Direct Platform Links */}
              <div className="space-y-2 pt-2 border-t border-[#1E2635]">
                <div className="text-xs text-slate-400">
                  Post text directly or save PNG for Instagram &amp; TikTok
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={xShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#090b0d] hover:bg-[#182030] border border-[#242E42] text-xs font-semibold text-slate-200 hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>X / Twitter</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                  <a
                    href={facebookShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#090b0d] hover:bg-[#182030] border border-[#242E42] text-xs font-semibold text-slate-200 hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Facebook</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#090b0d] hover:bg-[#182030] border border-[#242E42] text-xs font-semibold text-slate-200 hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Optional Expandable Text Caption Preview */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowCaptionPreview((prev) => !prev)}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  {showCaptionPreview ? 'Hide caption text' : 'Preview caption text'}
                </button>
                {showCaptionPreview && (
                  <pre className="mt-2 p-3 rounded-xl bg-[#090b0d] border border-[#1E2635] text-[11px] font-mono text-slate-300 whitespace-pre-wrap max-h-44 overflow-y-auto leading-relaxed">
                    {captionText}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

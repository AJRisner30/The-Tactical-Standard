import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Camera,
  ImagePlus,
  RefreshCw,
  FlipHorizontal2,
  Timer,
  LayoutGrid,
  RotateCcw,
} from 'lucide-react';
import {
  ShareableWorkout,
  WorkoutShareOptions,
  SelfieOverlayOptions,
  SelfieOverlayStyle,
  formatWorkoutSocialText,
  renderWorkoutShareCard,
  renderWorkoutSelfieOverlay,
  shareWorkoutCardNative,
  triggerDownloadPng,
  copyTextSafely,
} from '../utils/workoutSocialShare';

export type WorkoutShareMode = 'card' | 'selfie';

interface WorkoutShareModalProps {
  workout: ShareableWorkout | null;
  initialMode?: WorkoutShareMode;
  onClose: () => void;
}

export const WorkoutShareModal: React.FC<WorkoutShareModalProps> = ({
  workout,
  initialMode = 'card',
  onClose,
}) => {
  const [mode, setMode] = useState<WorkoutShareMode>(initialMode);

  const [options, setOptions] = useState<WorkoutShareOptions>({
    format: 'story',
    theme: 'obsidian',
    showWeights: true,
    showAthleteName: true,
    showSetBySet: true,
  });

  const [selfieOptions, setSelfieOptions] = useState<SelfieOverlayOptions>({
    format: 'story',
    overlayStyle: 'hud',
    showWeights: true,
    showAthleteName: true,
    showExercises: true,
    mirrorPhoto: true,
    customTagline: '',
  });

  // Live camera & captured selfie state
  const [selfiePhotoSrc, setSelfiePhotoSrc] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraLoading, setCameraLoading] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [timerEnabled, setTimerEnabled] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);

  // Rendered output state (shared across Card and Selfie modes)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [showCaptionPreview, setShowCaptionPreview] = useState<boolean>(false);

  const stopCameraStream = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track cleanup errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraLoading(false);
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'user' | 'environment' = facingMode) => {
      stopCameraStream();
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(
          'Live camera is not supported in this browser. Use "Take / Choose Photo" below.'
        );
        return;
      }

      setCameraLoading(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1080 },
              height: { ideal: 1920 },
            },
            audio: false,
          });
        } catch {
          // Fallback to generic video constraint if specific facing/resolution fails
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        setFacingMode(requestedFacing);
        setSelfieOptions((prev) => ({
          ...prev,
          mirrorPhoto: requestedFacing === 'user',
        }));
        setCameraActive(true);
      } catch (err: unknown) {
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission was blocked. Allow camera access or tap "Take / Choose Photo" below.'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            'No camera detected on this device. Choose a photo from your library below.'
          );
        } else {
          setCameraError(
            'Could not open live camera. Use "Take / Choose Photo" to snap or upload your selfie.'
          );
        }
      } finally {
        setCameraLoading(false);
      }
    },
    [facingMode, stopCameraStream]
  );

  // Attach active MediaStream whenever video element mounts
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {
        // autoplay handled by playsInline + muted
      });
    }
  }, [cameraActive]);

  // Reset modal mode & photo when workout opens or changes
  useEffect(() => {
    if (!workout) {
      stopCameraStream();
      setSelfiePhotoSrc(null);
      setPreviewUrl(null);
      setRenderedBlob(null);
      setCameraError(null);
      return;
    }
    setMode(initialMode);
    setSelfiePhotoSrc(null);
    setCameraError(null);
    setSelfieOptions((prev) => ({ ...prev, customTagline: '' }));
  }, [workout?.id, initialMode, stopCameraStream]);

  // Stop camera cleanly if switching back to summary card mode or unmounting
  useEffect(() => {
    if (mode !== 'selfie') {
      stopCameraStream();
    }
  }, [mode, stopCameraStream]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Close on Escape
  useEffect(() => {
    if (!workout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCameraStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workout, onClose, stopCameraStream]);

  const captionText = useMemo(() => {
    if (!workout) return '';
    const effectiveOptions: WorkoutShareOptions =
      mode === 'selfie'
        ? {
            ...options,
            format: selfieOptions.format,
            showWeights: selfieOptions.showWeights,
            showAthleteName: selfieOptions.showAthleteName,
          }
        : options;
    return formatWorkoutSocialText(workout, effectiveOptions);
  }, [workout, mode, options, selfieOptions]);

  // Render Canvas Preview (Card Mode OR Selfie Overlay Mode)
  useEffect(() => {
    if (!workout) {
      setPreviewUrl(null);
      setRenderedBlob(null);
      return;
    }

    if (mode === 'selfie' && !selfiePhotoSrc) {
      setPreviewUrl(null);
      setRenderedBlob(null);
      setDimensions(null);
      setIsRendering(false);
      return;
    }

    let cancelled = false;
    setIsRendering(true);

    const renderPromise =
      mode === 'selfie' && selfiePhotoSrc
        ? renderWorkoutSelfieOverlay(workout, selfiePhotoSrc, selfieOptions)
        : renderWorkoutShareCard(workout, options);

    renderPromise
      .then((res) => {
        if (cancelled) return;
        setPreviewUrl(res.dataUrl);
        setRenderedBlob(res.blob);
        setDimensions({ width: res.width, height: res.height });
      })
      .catch((err) => {
        console.error('[WorkoutShare] Failed to render graphic:', err);
      })
      .finally(() => {
        if (!cancelled) setIsRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workout, mode, options, selfiePhotoSrc, selfieOptions]);

  const captureFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = video.videoWidth;
    snapCanvas.height = video.videoHeight;
    const sCtx = snapCanvas.getContext('2d');
    if (!sCtx) return;

    sCtx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);
    const dataUrl = snapCanvas.toDataURL('image/jpeg', 0.94);

    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);

    stopCameraStream();
    setSelfiePhotoSrc(dataUrl);
  }, [stopCameraStream]);

  const handleShutterClick = () => {
    if (countdown !== null) return;
    if (!timerEnabled) {
      captureFromVideo();
      return;
    }

    let remaining = 3;
    setCountdown(remaining);
    countdownIntervalRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownIntervalRef.current !== null) {
          window.clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setCountdown(null);
        captureFromVideo();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    startCamera(nextFacing);
  };

  const handlePhotoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stopCameraStream();
        setCameraError(null);
        setSelfieOptions((prev) => ({ ...prev, mirrorPhoto: false }));
        setSelfiePhotoSrc(reader.result);
      }
    };
    reader.onerror = () => {
      setCameraError('Could not read the selected photo. Please try a JPG or PNG image.');
    };
    reader.readAsDataURL(file);
  };

  const handleRetakeSelfie = () => {
    setSelfiePhotoSrc(null);
    startCamera(facingMode);
  };

  const handleCloseModal = () => {
    stopCameraStream();
    onClose();
  };

  if (!workout) return null;

  const safeSlug = workout.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const filename =
    mode === 'selfie'
      ? `tactical-standard-selfie-${safeSlug || 'workout'}-${workout.date}.png`
      : `tactical-standard-${safeSlug || 'workout'}-${workout.date}.png`;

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
      flashNotice(mode === 'selfie' ? 'Shared workout selfie!' : 'Shared workout card!');
    } else if (result === 'downloaded') {
      flashNotice('Image saved! Upload directly to Instagram, X, TikTok, or Facebook.');
    }
  };

  const handleDownloadPng = async () => {
    if (!renderedBlob) return;
    await triggerDownloadPng(renderedBlob, filename);
    flashNotice(
      mode === 'selfie'
        ? 'Selfie with workout overlay saved as PNG.'
        : 'Workout graphic saved as PNG.'
    );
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

  const activeFormat = mode === 'selfie' ? selfieOptions.format : options.format;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Share Workout & Post-Workout Selfie Overlay"
    >
      <div
        className="relative w-full max-w-5xl bg-[#0e1217] border border-[#242E42] rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Photo pickers kept inside dialog so click events never bubble to backdrop */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onClick={(e) => e.stopPropagation()}
          onChange={handlePhotoFileSelected}
          className="sr-only"
          tabIndex={-1}
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onClick={(e) => e.stopPropagation()}
          onChange={handlePhotoFileSelected}
          className="sr-only"
          tabIndex={-1}
        />
        {/* Modal Header with Mode Switcher */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#1E2635] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl font-bold text-white tracking-tight truncate">
              {mode === 'selfie' ? 'Post-Workout Selfie Overlay' : 'Share Workout'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
              <span className="truncate max-w-[200px] sm:max-w-xs text-slate-300 font-medium">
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

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {/* Segmented Mode Switcher: Selfie Overlay vs Summary Card */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#090b0d] border border-[#1E2635] rounded-xl">
              <button
                type="button"
                onClick={() => setMode('selfie')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  mode === 'selfie'
                    ? 'bg-amber-400 text-[#0B0E14] font-bold shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>Selfie Overlay</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('card')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  mode === 'card'
                    ? 'bg-[#182030] text-white border border-amber-400/50'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <span>Summary Card</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Close share dialog"
              className="min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-[#182030] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Live Stage / Preview + Controls */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Camera Viewfinder OR High-Res Graphic Preview */}
          <div className="lg:col-span-7 bg-[#090b0d] p-4 sm:p-6 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-[#1E2635]">
            <div className="w-full max-w-[360px] sm:max-w-[420px] flex flex-col items-center">
              {mode === 'selfie' && !selfiePhotoSrc ? (
                /* ── SELFIE CAPTURE STAGE ── */
                cameraActive ? (
                  <div className="w-full flex flex-col items-center gap-3">
                    <div
                      className={`relative w-full ${
                        activeFormat === 'story' ? 'aspect-[9/16] max-h-[56vh]' : 'aspect-[4/5] max-h-[56vh]'
                      } rounded-2xl overflow-hidden border border-amber-500/40 bg-black shadow-2xl`}
                    >
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full object-cover ${
                          selfieOptions.mirrorPhoto ? '-scale-x-100' : ''
                        }`}
                      />

                      {/* Live HUD Framing Guide Over Viewfinder */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 p-3.5 bg-gradient-to-b from-black/75 via-black/30 to-transparent flex items-center justify-between text-[10px] font-mono">
                        <span className="font-athletic font-black tracking-wider text-white uppercase text-xs">
                          THE TACTICAL <span className="text-amber-400">STANDARD</span>
                        </span>
                        <span className="text-amber-300 tabular-nums">{workout.date}</span>
                      </div>

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                        <div className="w-8 h-0.5 bg-amber-400 rounded-full mb-1.5" />
                        <p className="font-athletic font-black uppercase text-white text-base leading-tight truncate">
                          {workout.title}
                        </p>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-amber-300 mt-1 tabular-nums">
                          <span>{workout.totalSets} sets</span>
                          {selfieOptions.showWeights && workout.totalVolumeLbs > 0 && (
                            <>
                              <span className="text-slate-500">·</span>
                              <span>{workout.totalVolumeLbs.toLocaleString()} lb</span>
                            </>
                          )}
                          {workout.durationMinutes && workout.durationMinutes > 0 && (
                            <>
                              <span className="text-slate-500">·</span>
                              <span>{workout.durationMinutes} min</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Countdown Display */}
                      {countdown !== null && (
                        <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                          <span className="font-athletic font-black text-8xl text-amber-400 drop-shadow-2xl tabular-nums animate-pulse">
                            {countdown}
                          </span>
                        </div>
                      )}

                      {/* Shutter Flash Feedback */}
                      {shutterFlash && (
                        <div className="absolute inset-0 bg-white/80 pointer-events-none" />
                      )}
                    </div>

                    {/* Camera Ergonomic Thumb-Zone Controls */}
                    <div className="w-full flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleFlipCamera}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        title="Switch front or rear camera"
                      >
                        <RefreshCw className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Flip</span>
                      </button>

                      {/* Primary Shutter Button */}
                      <button
                        type="button"
                        onClick={handleShutterClick}
                        disabled={countdown !== null}
                        aria-label="Take post-workout selfie"
                        className="w-16 h-16 rounded-full border-4 border-amber-400 bg-white/10 hover:bg-white/20 active:scale-95 transition-transform flex items-center justify-center cursor-pointer shadow-xl disabled:opacity-60"
                      >
                        <span className="w-12 h-12 rounded-full bg-white block shadow-inner" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTimerEnabled((prev) => !prev)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          timerEnabled
                            ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                            : 'bg-[#141923] hover:bg-[#1C2333] border-[#262F40] text-slate-200'
                        }`}
                        title="Toggle 3-second hands-free timer"
                      >
                        <Timer className="w-4 h-4 shrink-0" />
                        <span>{timerEnabled ? '3s On' : 'Timer'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="hover:text-amber-300 transition-colors cursor-pointer underline-offset-2 hover:underline"
                      >
                        Choose from library instead
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={stopCameraStream}
                        className="hover:text-white transition-colors cursor-pointer"
                      >
                        Stop camera
                      </button>
                    </div>
                  </div>
                ) : (
                  /* ── INITIAL CAPTURE LAUNCHPAD ── */
                  <div
                    className={`w-full ${
                      activeFormat === 'story' ? 'aspect-[9/16] max-h-[54vh]' : 'aspect-[4/5] max-h-[54vh]'
                    } rounded-2xl border border-dashed border-[#2F3D55] bg-[#0e1217] p-6 flex flex-col items-center justify-center text-center gap-5`}
                  >
                    <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center">
                      <Camera className="w-8 h-8 text-amber-400" />
                    </div>

                    <div className="space-y-1.5 max-w-[260px]">
                      <h3 className="text-base font-bold text-white">
                        Snap Your Post-Workout Selfie
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Take a live photo or pick one from your camera roll. Your sets, volume, and lifts will be stamped right onto the image.
                      </p>
                    </div>

                    <div className="w-full max-w-[260px] space-y-2.5">
                      <button
                        type="button"
                        onClick={() => startCamera('user')}
                        disabled={cameraLoading}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#0B0E14] font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                      >
                        {cameraLoading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            <span>Starting Camera...</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-4 h-4 shrink-0" />
                            <span>Open Live Camera</span>
                          </>
                        )}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => nativeCameraInputRef.current?.click()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Phone Camera</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Upload Photo</span>
                        </button>
                      </div>
                    </div>

                    {cameraError && (
                      <p className="text-[11px] text-amber-300/90 max-w-[260px] leading-relaxed">
                        {cameraError}
                      </p>
                    )}
                  </div>
                )
              ) : isRendering && !previewUrl ? (
                <div className="w-full aspect-[9/16] max-h-[540px] rounded-xl border border-[#1E2635] bg-[#0e1217] flex flex-col items-center justify-center gap-3 text-slate-400">
                  <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                  <span className="text-xs font-medium">
                    {mode === 'selfie'
                      ? 'Applying workout data overlay...'
                      : 'Generating workout card...'}
                  </span>
                </div>
              ) : previewUrl ? (
                <div className="w-full flex flex-col items-center">
                  <div className="relative w-full flex justify-center">
                    <img
                      src={previewUrl}
                      alt={
                        mode === 'selfie'
                          ? `${workout.title} post-workout selfie with workout telemetry overlay`
                          : `${workout.title} social workout graphic showing all exercises, sets, and reps`
                      }
                      className={`w-auto max-w-full rounded-xl border border-[#242E42] shadow-2xl object-contain transition-opacity duration-150 ${
                        isRendering ? 'opacity-70' : 'opacity-100'
                      } max-h-[54vh] lg:max-h-[62vh]`}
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

                  {mode === 'selfie' ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-3.5">
                      <button
                        type="button"
                        onClick={handleRetakeSelfie}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Retake Selfie</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141923] hover:bg-[#1C2333] border border-[#262F40] text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Replace Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelfieOptions((prev) => ({
                            ...prev,
                            mirrorPhoto: !prev.mirrorPhoto,
                          }))
                        }
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          selfieOptions.mirrorPhoto
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                            : 'bg-[#141923] hover:bg-[#1C2333] border-[#262F40] text-slate-200'
                        }`}
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Mirror</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 mt-3 text-center">
                      Includes all {workout.exercises.length} exercises and every logged set &amp; rep.
                    </p>
                  )}
                </div>
              ) : (
                <div className="w-full py-16 text-center text-xs text-slate-400">
                  Unable to render preview. Use Copy Caption below.
                </div>
              )}
            </div>
          </div>

          {/* Right: Format & Overlay Controls + Social Share Actions */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Aspect Ratio Selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  {mode === 'selfie' ? 'Photo Format' : 'Card Format'}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#090b0d] border border-[#1E2635] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setOptions((prev) => ({ ...prev, format: 'story' }));
                      setSelfieOptions((prev) => ({ ...prev, format: 'story' }));
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeFormat === 'story'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Story (9:16)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOptions((prev) => ({ ...prev, format: 'post' }));
                      setSelfieOptions((prev) => ({ ...prev, format: 'post' }));
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeFormat === 'post'
                        ? 'bg-[#182030] text-white border border-amber-400/50'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Feed Post (4:5)</span>
                  </button>
                </div>
              </div>

              {mode === 'selfie' ? (
                <>
                  {/* Selfie Overlay Style Selector */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Overlay Style
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#090b0d] border border-[#1E2635] rounded-xl">
                      {(
                        [
                          { id: 'hud', label: 'Tactical HUD' },
                          { id: 'editorial', label: 'Split Frame' },
                          { id: 'minimal', label: 'Clean Stamp' },
                        ] as Array<{ id: SelfieOverlayStyle; label: string }>
                      ).map((styleOpt) => (
                        <button
                          key={styleOpt.id}
                          type="button"
                          onClick={() =>
                            setSelfieOptions((prev) => ({
                              ...prev,
                              overlayStyle: styleOpt.id,
                            }))
                          }
                          className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            selfieOptions.overlayStyle === styleOpt.id
                              ? 'bg-[#182030] text-white border border-amber-400/50'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {styleOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Optional Stamp Line */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="selfie-overlay-tagline"
                      className="text-xs font-semibold text-slate-300 block"
                    >
                      Photo Note (Optional)
                    </label>
                    <input
                      id="selfie-overlay-tagline"
                      type="text"
                      maxLength={64}
                      value={selfieOptions.customTagline || ''}
                      onChange={(e) =>
                        setSelfieOptions((prev) => ({
                          ...prev,
                          customTagline: e.target.value,
                        }))
                      }
                      placeholder="e.g. 0500 grind — new PR on deadlift"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#090b0d] border border-[#1E2635] focus:border-amber-400/60 focus:outline-none text-xs text-white placeholder-slate-500"
                    />
                  </div>

                  {/* Selfie Data Toggles */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Overlay Data
                    </label>
                    <div className="divide-y divide-[#1E2635] border border-[#1E2635] rounded-xl bg-[#090b0d]">
                      <label className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] cursor-pointer">
                        <span className="text-xs text-slate-200">Show exercise breakdown</span>
                        <input
                          type="checkbox"
                          checked={selfieOptions.showExercises}
                          onChange={(e) =>
                            setSelfieOptions((prev) => ({
                              ...prev,
                              showExercises: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-amber-400 cursor-pointer"
                        />
                      </label>

                      {!workout.isPlanned && (
                        <label className="flex items-center justify-between px-3.5 py-2.5 min-h-[44px] cursor-pointer">
                          <span className="text-xs text-slate-200">Show weights (lbs) &amp; volume</span>
                          <input
                            type="checkbox"
                            checked={selfieOptions.showWeights}
                            onChange={(e) =>
                              setSelfieOptions((prev) => ({
                                ...prev,
                                showWeights: e.target.checked,
                              }))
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
                            checked={selfieOptions.showAthleteName}
                            onChange={(e) =>
                              setSelfieOptions((prev) => ({
                                ...prev,
                                showAthleteName: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-amber-400 cursor-pointer"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Card Theme Selector */}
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
                </>
              )}

              {/* Primary Share Actions */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleNativeShare}
                  disabled={!renderedBlob || isRendering}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#0B0E14] font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>
                    {mode === 'selfie'
                      ? selfiePhotoSrc
                        ? 'Share Selfie Overlay'
                        : 'Take or Upload a Selfie First'
                      : 'Share Image to Social'}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    disabled={!renderedBlob || isRendering}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141923] hover:bg-[#1C2333] disabled:opacity-50 border border-[#262F40] text-slate-100 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{mode === 'selfie' ? 'Save Photo' : 'Save PNG'}</span>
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

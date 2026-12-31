import React, { useState, useEffect } from 'react';
import { 
  X, User, ShieldCheck, Dumbbell, Award, Plus, LogIn, 
  Check, ChevronRight, Lock, Mail, Activity, Download, ArrowRight,
  Trash2, AlertTriangle, Cloud, LogOut, CheckCircle2, RefreshCw, Copy, ExternalLink, KeyRound,
  Compass, CreditCard, Calendar
} from 'lucide-react';
import { AthleteProfile, WorkoutSessionLog } from '../types';
import { ReadinessScoreCard } from './ReadinessScoreCard';
import { TacticalRankCard } from './EngagementWidgets';
import { 
  getAthletes, 
  getSelectableAthletes,
  getCurrentAthlete, 
  setCurrentAthlete, 
  registerAthlete, 
  loginAthlete,
  updateAthleteProfile,
  isCoachSession
} from '../utils/athleteAuth';
import { 
  getStoredWorkoutLogs, 
  getStoredPtTestLogs,
  getStoredRuckLogs,
  extractPersonalRecords,
  clearAllWorkoutLogs, 
  clearAthleteWorkoutLogs, 
  clearHybridStrengthLogs
} from '../utils/storage';
import { useFirebase } from '../context/FirebaseContext';
import { useUserTier } from '../hooks/useUserTier';
import { saveAthleteToFirestore, deleteAllUserDataFromFirestore } from '../utils/firebaseSync';
import { MasterProfileSelectors } from './MasterProfileSelectors';

interface AthleteLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAthleteChanged: (athlete: AthleteProfile) => void;
  onOpenQuestionnaire?: () => void;
  onOpenGuidedTour?: () => void;
  onOpenPricingModal?: () => void;
  workoutLogs?: WorkoutSessionLog[];
}

export const AthleteLoginModal: React.FC<AthleteLoginModalProps> = ({
  isOpen,
  onClose,
  onAthleteChanged,
  onOpenQuestionnaire,
  onOpenGuidedTour,
  onOpenPricingModal,
  workoutLogs,
}) => {
  const { 
    user, 
    isCloudConnected, 
    isAuthenticating, 
    authError, 
    clearAuthError, 
    signInWithEmail,
    signUpWithEmail,
    sendPasswordSetupEmail,
    setUserPassword,
    deleteUserAccount,
    signOutUser 
  } = useFirebase();
  const {
    tier,
    status: subStatus,
    trialEnd,
    trialDaysRemaining,
    isTrialActive,
    isTrialExpired,
    isActiveSubscriber,
    isExempt,
    cancelSubscription,
  } = useUserTier();
  const isCoach = Boolean(
    user?.email && user.email.trim().toLowerCase() === 'risneraryan@gmail.com'
  );

  // Cloud Sync & Auth States
  const [showCloudAuth, setShowCloudAuth] = useState(false);
  const [cloudAuthMode, setCloudAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudName, setCloudName] = useState('');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSuccessMsg, setCloudSuccessMsg] = useState<string | null>(null);

  // Set/Update Password for authenticated user (requires current password when password auth is enabled)
  const [showSetPasswordForm, setShowSetPasswordForm] = useState(false);
  const [currentPasswordVal, setCurrentPasswordVal] = useState('');
  const [newPasswordVal, setNewPasswordVal] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const [athletes, setAthletes] = useState<AthleteProfile[]>(() => getSelectableAthletes(isCoach));
  const [currentAthlete, setCurrentAthleteState] = useState<AthleteProfile>(() => getCurrentAthlete());
  const [viewMode, setViewMode] = useState<'switch' | 'register' | 'login' | 'profile'>(() => isCoach ? 'switch' : 'profile');

  // Edit Profile / Registration Form State
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPin, setRegPin] = useState('');
  const [regGoal, setRegGoal] = useState<AthleteProfile['primaryGoal']>('Hybrid Athlete');
  const [regLevel, setRegLevel] = useState<AthleteProfile['experienceLevel']>('Intermediate');
  const [regWeight, setRegWeight] = useState('185');
  const [formError, setFormError] = useState('');
  const [profileSaveSuccess, setProfileSaveSuccess] = useState<string | null>(null);

  // Subscription Cancel Confirmation State
  const [confirmCancelSub, setConfirmCancelSub] = useState(false);
  const [cancelSubMsg, setCancelSubMsg] = useState<string | null>(null);
  const [isCancelingSub, setIsCancelingSub] = useState(false);

  // Account Deletion State
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Login Query State
  const [loginQuery, setLoginQuery] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState('');

  // Clear Logs State
  const [confirmClearAction, setConfirmClearAction] = useState<'none' | 'current' | 'all'>('none');
  const [clearSuccessMsg, setClearSuccessMsg] = useState<string | null>(null);

  // Keep local state synchronized with active athlete whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const latest = getCurrentAthlete();
    setCurrentAthleteState(latest);
    setAthletes(getSelectableAthletes(isCoach));
    setProfileSaveSuccess(null);
    setFormError('');
    setConfirmCancelSub(false);
    setShowDeleteAccount(false);
    setDeleteConfirmText('');
    setDeletePassword('');
    setDeleteError(null);
    if (!isCoach) {
      setRegName(latest.name || user?.displayName || '');
      setRegEmail(latest.email || user?.email || '');
      setRegGoal(latest.primaryGoal || 'Hybrid Athlete');
      setRegLevel(latest.experienceLevel || 'Intermediate');
      setRegWeight(String(latest.weightLbs || 185));
    }
  }, [isOpen, isCoach, user?.displayName, user?.email]);

  if (!isOpen) return null;

  const allLogs: WorkoutSessionLog[] = workoutLogs && workoutLogs.length > 0 ? workoutLogs : getStoredWorkoutLogs();
  const athleteLogs = !isCoach
    ? allLogs
    : allLogs.filter(
        (l) =>
          l.athleteId === currentAthlete.id ||
          (user?.uid && l.userId === user.uid) ||
          l.isCoachLog ||
          l.athleteId === 'athlete-aj-risner' ||
          l.userEmail?.trim().toLowerCase() === 'risneraryan@gmail.com' ||
          (!l.athleteId && (currentAthlete.id === 'athlete-default' || currentAthlete.id === 'athlete-aj-risner'))
      );
  const totalVolume = athleteLogs.reduce((acc, l) => acc + (l.totalVolumeLbs || 0), 0);
  const totalSessions = athleteLogs.length;
  const personalRecords = extractPersonalRecords(athleteLogs);

  const handleExecuteAthleteClear = (scope: 'current' | 'all') => {
    if (scope === 'all') {
      if (!isCoach) {
        setConfirmClearAction('none');
        return;
      }
      clearAllWorkoutLogs();
      clearHybridStrengthLogs();
      setClearSuccessMsg('All workout logs cleared successfully across all athletes.');
    } else {
      clearAthleteWorkoutLogs(currentAthlete.id);
      setClearSuccessMsg(`${currentAthlete.name}'s logs cleared successfully.`);
    }
    setConfirmClearAction('none');
    setTimeout(() => setClearSuccessMsg(null), 3500);
  };

  const handleSelectAthlete = (athlete: AthleteProfile) => {
    const updated = setCurrentAthlete(athlete.id);
    setCurrentAthleteState(updated);
    onAthleteChanged(updated);
    onClose();
  };

  const handleUpdateCurrentAthlete = (updated: AthleteProfile) => {
    setCurrentAthleteState(updated);
    updateAthleteProfile(updated.id, updated);
    onAthleteChanged(updated);
    if (user) {
      saveAthleteToFirestore(updated, user.uid).catch((err) => {
        console.warn('[Firebase] Save athlete note:', err);
      });
    }
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setProfileSaveSuccess(null);

    if (!regName.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }

    // For signed-in standard users, "Edit Profile" updates their existing profile in place instead of creating a duplicate
    if (!isCoach) {
      const updatedProfile: AthleteProfile = {
        ...currentAthlete,
        name: regName.trim(),
        email: regEmail.trim(),
        experienceLevel: regLevel,
        primaryGoal: regGoal,
        weightLbs: parseFloat(regWeight) || currentAthlete.weightLbs || 185,
      };
      handleUpdateCurrentAthlete(updatedProfile);
      setProfileSaveSuccess('Profile updated and synced to your account.');
      setTimeout(() => {
        setViewMode('profile');
      }, 900);
      return;
    }

    try {
      const newAthlete = registerAthlete({
        name: regName,
        email: regEmail,
        pin: regPin,
        experienceLevel: regLevel,
        primaryGoal: regGoal,
        weightLbs: parseFloat(regWeight) || 180,
      });

      setAthletes(getSelectableAthletes(isCoach));
      setCurrentAthleteState(newAthlete);
      onAthleteChanged(newAthlete);
      onClose();
    } catch {
      setFormError('Registration failed. Please try again.');
    }
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!loginQuery.trim()) {
      setLoginError('Enter your athlete email or name.');
      return;
    }

    const found = loginAthlete(loginQuery, loginPin);
    if (found) {
      setAthletes(getSelectableAthletes());
      setCurrentAthleteState(found);
      onAthleteChanged(found);
      onClose();
    } else {
      setLoginError('No matching athlete profile found, or incorrect PIN.');
    }
  };

  const handleCloudSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudError(null);
    setCloudSuccessMsg(null);
    clearAuthError();
    try {
      const signedInUser = await signInWithEmail(cloudEmail.trim(), cloudPassword);
      if (signedInUser) {
        const email = signedInUser.email || cloudEmail.trim();
        let athlete = athletes.find((a) => (a.email || '').toLowerCase() === email.toLowerCase());
        if (!athlete) {
          athlete = registerAthlete({
            name: signedInUser.displayName || email.split('@')[0],
            email,
            experienceLevel: 'Intermediate',
            primaryGoal: 'Hybrid Athlete',
            weightLbs: 185,
          });
        }
        setAthletes(getSelectableAthletes());
        setCurrentAthleteState(athlete);
        onAthleteChanged(athlete);
        saveAthleteToFirestore(athlete, signedInUser.uid).catch(() => {});
        setShowCloudAuth(false);
        setCloudPassword('');
      }
    } catch (err: any) {
      setCloudError(authError?.message || 'Failed to sign in. Please check your credentials or set a password.');
    }
  };

  const handleCloudSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudError(null);
    setCloudSuccessMsg(null);
    clearAuthError();
    if (cloudPassword.length < 6) {
      setCloudError('Password must be at least 6 characters long.');
      return;
    }
    try {
      const signedUpUser = await signUpWithEmail(cloudEmail.trim(), cloudPassword, cloudName.trim() || undefined);
      if (signedUpUser) {
        const email = signedUpUser.email || cloudEmail.trim();
        const athlete = registerAthlete({
          name: cloudName.trim() || email.split('@')[0],
          email,
          experienceLevel: 'Intermediate',
          primaryGoal: 'Hybrid Athlete',
          weightLbs: 185,
        });
        setAthletes(getSelectableAthletes());
        setCurrentAthleteState(athlete);
        onAthleteChanged(athlete);
        saveAthleteToFirestore(athlete, signedUpUser.uid).catch(() => {});
        setShowCloudAuth(false);
        setCloudPassword('');
      }
    } catch (err: any) {
      setCloudError(authError?.message || 'Registration failed. If you already have an account, please Sign In or Set Password.');
    }
  };

  const handleCloudPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudError(null);
    setCloudSuccessMsg(null);
    clearAuthError();
    if (!cloudEmail.trim() || !cloudEmail.includes('@')) {
      setCloudError('Please enter a valid email address.');
      return;
    }
    try {
      await sendPasswordSetupEmail(cloudEmail.trim());
      setCloudSuccessMsg(`If an account exists for ${cloudEmail.trim()}, a verified password reset link has been sent to your email.`);
    } catch (err: any) {
      setCloudError(authError?.message || 'Could not send password reset email.');
    }
  };

  const handleUpdateUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    const hasPasswordProvider = user?.providerData?.some((p) => p.providerId === 'password');
    if (hasPasswordProvider && !currentPasswordVal) {
      setPasswordMsg({ type: 'error', text: 'Please enter your current password to verify your identity.' });
      return;
    }
    if (newPasswordVal.length < 6) {
      setPasswordMsg({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPasswordVal !== newPasswordConfirm) {
      setPasswordMsg({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setIsUpdatingPassword(true);
    try {
      await setUserPassword(newPasswordVal, currentPasswordVal || undefined);
      setPasswordMsg({ type: 'success', text: 'Password updated successfully.' });
      setCurrentPasswordVal('');
      setNewPasswordVal('');
      setNewPasswordConfirm('');
      setTimeout(() => setShowSetPasswordForm(false), 3000);
    } catch (err: any) {
      setPasswordMsg({ type: 'error', text: err?.message || 'Failed to update password. Verify your current password and try again.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSignOut = async () => {
    clearAuthError();
    await signOutUser();
    setShowSetPasswordForm(false);
  };

  const handleCancelSubscriptionConfirm = async () => {
    setIsCancelingSub(true);
    setCancelSubMsg(null);
    try {
      await cancelSubscription();
      setConfirmCancelSub(false);
      setCancelSubMsg(
        'Your in-app membership has been marked canceled. To stop recurring Square billing immediately, use the Manage Subscription link on your Square receipt email or email risnerathletics@gmail.com.'
      );
    } catch {
      setCancelSubMsg('Could not update subscription status. Please email risnerathletics@gmail.com.');
    } finally {
      setIsCancelingSub(false);
    }
  };

  const handleDeleteAccountConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE in all caps to confirm permanent account deletion.');
      return;
    }
    if (isCoach) {
      setDeleteError('The primary administrator account cannot be deleted from inside the app.');
      return;
    }
    setIsDeletingAccount(true);
    try {
      const uid = user?.uid;
      if (uid) {
        await deleteAllUserDataFromFirestore(uid);
      }
      await deleteUserAccount(deletePassword || undefined);
      try {
        clearAthleteWorkoutLogs(currentAthlete.id);
      } catch {}
      onClose();
    } catch (err: any) {
      setDeleteError(
        err?.code === 'auth/requires-recent-login'
          ? 'Please enter your current password below to verify your identity before deleting your account.'
          : err?.message || 'Could not delete account. Verify your current password and try again.'
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const exportAthleteData = () => {
    const ptTests = getStoredPtTestLogs();
    const ruckLogs = getStoredRuckLogs();
    const data = {
      platform: 'The Tactical Standard',
      exportedAt: new Date().toISOString(),
      accountEmail: user?.email || currentAthlete.email,
      profile: currentAthlete,
      summary: {
        totalWorkouts: athleteLogs.length,
        totalVolumeLbs: totalVolume,
        personalRecordsCount: personalRecords.length,
        ptTestsCount: ptTests.length,
        ruckLogsCount: ruckLogs.length,
      },
      personalRecords,
      workoutSessions: athleteLogs,
      ptTestLogs: ptTests,
      ruckLogs,
      recoveryHistory: currentAthlete.recoveryHistory || [],
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tactical_standard_${currentAthlete.name.toLowerCase().replace(/\s+/g, '_')}_export.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-[#090b0d] border border-zinc-800 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0e1217] via-[#141a21] to-[#0e1217] px-5 sm:px-6 py-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${currentAthlete.avatarColor} flex items-center justify-center text-white font-athletic font-black text-base shadow-lg border border-white/15`}>
              {currentAthlete.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-white font-athletic tracking-wide">
                  Account, Profile &amp; Membership
                </h3>
                {user && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 uppercase tracking-wider">
                    Synced
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                {user
                  ? `Signed in as ${user.email} · Manage profile, membership, and training data.`
                  : 'Sign in to save workouts, auto-overload progression, and personal records.'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-xl hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* View Switcher Tabs */}
        <div className={`grid ${isCoach ? 'grid-cols-3' : 'grid-cols-2'} bg-[#0e1217] p-1.5 border-b border-zinc-800 text-xs font-bold shrink-0`}>
          {isCoach && (
            <button
              onClick={() => setViewMode('switch')}
              className={`py-2 px-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                viewMode === 'switch'
                  ? 'bg-amber-500 text-black font-black shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Unit Roster</span>
            </button>
          )}

          <button
            onClick={() => setViewMode('profile')}
            className={`py-2 px-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              viewMode === 'profile'
                ? 'bg-amber-500 text-black font-black shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>My Stats &amp; Readiness</span>
          </button>

          <button
            onClick={() => setViewMode('register')}
            className={`py-2 px-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              viewMode === 'register'
                ? 'bg-amber-500 text-black font-black shadow-md'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isCoach ? 'Create Profile' : 'Edit Profile'}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
          {/* Firebase Cloud Sync Card */}
          <div className="bg-[#141a21] border border-amber-500/30 rounded-2xl p-3.5 sm:p-4 shadow-md space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  user ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                }`}>
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-xs sm:text-sm">
                      {user ? 'Firebase Cloud Sync Active' : 'Firebase Cloud Backup & Sync'}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                      user ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                    }`}>
                      {user ? 'Synced' : isCloudConnected ? 'Cloud Ready' : 'Local'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {user ? (
                      <span>Signed in as <strong className="text-zinc-200">{user.email}</strong>. Workouts &amp; biometrics auto-persist to Firestore.</span>
                    ) : (
                      <span>Sign in with Email &amp; Password to backup and sync your workout logs across devices.</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="shrink-0 w-full sm:w-auto flex flex-wrap items-center gap-2">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowSetPasswordForm(!showSetPasswordForm)}
                      className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-white border border-amber-500/40 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{showSetPasswordForm ? 'Close Password Form' : 'Set / Update Password'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCloudAuth(!showCloudAuth);
                      setCloudError(null);
                      setCloudSuccessMsg(null);
                    }}
                    className="w-full sm:w-auto px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{showCloudAuth ? 'Hide Sign In' : 'Sign In / Connect Account'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Change Password Form for Currently Logged-in User */}
            {user && showSetPasswordForm && (
              <form onSubmit={handleUpdateUserPassword} className="p-3 bg-[#090b0d] border border-amber-500/30 rounded-xl space-y-2.5 animate-in fade-in duration-150">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  <span>Change Account Password</span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Verify your current password before setting a new password for <strong className="text-white">{user.email}</strong>.
                </p>

                {passwordMsg && (
                  <div className={`p-2.5 rounded-lg text-xs font-semibold ${
                    passwordMsg.type === 'success' 
                      ? 'bg-emerald-950/60 border border-emerald-500/50 text-emerald-300' 
                      : 'bg-red-950/60 border border-red-500/50 text-red-300'
                  }`}>
                    {passwordMsg.text}
                  </div>
                )}

                {user.providerData?.some((p) => p.providerId === 'password') && (
                  <input
                    type="password"
                    required
                    placeholder="Current password"
                    value={currentPasswordVal}
                    onChange={(e) => setCurrentPasswordVal(e.target.value)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="New password (min 6 chars)"
                    value={newPasswordVal}
                    onChange={(e) => setNewPasswordVal(e.target.value)}
                    className="bg-[#090b0d] border border-zinc-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Confirm new password"
                    value={newPasswordConfirm}
                    onChange={(e) => setNewPasswordConfirm(e.target.value)}
                    className="bg-[#090b0d] border border-zinc-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSetPasswordForm(false)}
                    className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingPassword}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-black rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {isUpdatingPassword ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Update Password</span>
                  </button>
                </div>
              </form>
            )}

            {/* Inline Cloud Auth Form when not logged in */}
            {!user && showCloudAuth && (
              <div className="p-3 bg-[#090b0d] border border-zinc-800 rounded-xl space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-lg border border-zinc-800 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => { setCloudAuthMode('signin'); setCloudError(null); }}
                    className={`flex-1 py-1.5 rounded-md text-center transition-all cursor-pointer whitespace-nowrap ${
                      cloudAuthMode === 'signin' ? 'bg-amber-500 text-black font-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCloudAuthMode('signup'); setCloudError(null); }}
                    className={`flex-1 py-1.5 rounded-md text-center transition-all cursor-pointer whitespace-nowrap ${
                      cloudAuthMode === 'signup' ? 'bg-amber-500 text-black font-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCloudAuthMode('reset'); setCloudError(null); }}
                    className={`flex-1 py-1.5 rounded-md text-center transition-all cursor-pointer whitespace-nowrap ${
                      cloudAuthMode === 'reset' ? 'bg-amber-500 text-black font-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Reset Password
                  </button>
                </div>

                {cloudError && (
                  <div className="p-2.5 bg-red-950/60 border border-red-500/50 rounded-lg text-red-300 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{cloudError}</span>
                  </div>
                )}

                {cloudSuccessMsg && (
                  <div className="p-2.5 bg-emerald-950/60 border border-emerald-500/50 rounded-lg text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{cloudSuccessMsg}</span>
                  </div>
                )}

                {cloudAuthMode === 'signin' && (
                  <form onSubmit={handleCloudSignIn} className="space-y-2.5">
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={cloudEmail}
                      onChange={(e) => setCloudEmail(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="password"
                      required
                      placeholder="Password"
                      value={cloudPassword}
                      onChange={(e) => setCloudPassword(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setCloudAuthMode('reset')}
                        className="text-[11px] text-amber-400 hover:text-amber-300 underline font-semibold cursor-pointer"
                      >
                        Forgot password? &rarr;
                      </button>
                      <button
                        type="submit"
                        disabled={isAuthenticating}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-black rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {isAuthenticating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
                        <span>Sign In</span>
                      </button>
                    </div>
                  </form>
                )}

                {cloudAuthMode === 'signup' && (
                  <form onSubmit={handleCloudSignUp} className="space-y-2.5">
                    <input
                      type="text"
                      placeholder="Full Name (optional)"
                      value={cloudName}
                      onChange={(e) => setCloudName(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={cloudEmail}
                      onChange={(e) => setCloudEmail(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="password"
                      required
                      placeholder="Password (minimum 6 characters)"
                      value={cloudPassword}
                      onChange={(e) => setCloudPassword(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="submit"
                        disabled={isAuthenticating}
                        className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {isAuthenticating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Create Account</span>
                      </button>
                    </div>
                  </form>
                )}

                {cloudAuthMode === 'reset' && (
                  <form onSubmit={handleCloudPasswordReset} className="space-y-2.5">
                    <p className="text-[11px] text-zinc-400">
                      Enter your account email and we will send a verified password reset link to your inbox.
                    </p>
                    <input
                      type="email"
                      required
                      placeholder="Enter your account email"
                      value={cloudEmail}
                      onChange={(e) => setCloudEmail(e.target.value)}
                      className="w-full bg-[#090b0d] border border-zinc-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="submit"
                        disabled={isAuthenticating}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-black rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {isAuthenticating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                        <span>Send Reset Email</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Master Training Profile Settings (Track, Level, Military Branch) */}
          <div className="bg-[#141a21] border border-zinc-800 rounded-2xl p-4 shadow-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  Training Profile &amp; Track Settings
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Switch your track, experience level, or military branch anytime. Program cards and calculators update automatically.
                </p>
              </div>
            </div>
            <MasterProfileSelectors compact />
          </div>

          {/* Guided Tour & Promotional Showcase Card */}
          <div className="bg-[#141a21] border border-amber-500/35 rounded-2xl p-3.5 sm:p-4 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0 shadow">
                <Compass className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-xs sm:text-sm font-athletic uppercase tracking-wider">
                    Guided App Tour &amp; Feature Walkthrough
                  </span>
                  {isCoach && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase font-mono bg-amber-500/15 text-amber-300 border border-amber-500/35">
                      Demo Mode
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                  {isCoach
                    ? 'Explore all app capabilities, feature locations, or run promotional demos and screen recordings.'
                    : 'Take a quick walkthrough of workouts, calculators, and progress tracking.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenGuidedTour) onOpenGuidedTour();
              }}
              className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2 active:scale-95 shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-black" />
              <span>Launch App Tour</span>
            </button>
          </div>

          {/* VIEW: SWITCH MEMBER */}
          {viewMode === 'switch' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400 font-bold uppercase tracking-wider text-[11px] tabular-nums">
                  Registered Service Members ({athletes.length})
                </span>
                <button
                  onClick={() => setViewMode('login')}
                  className="text-amber-400 hover:text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In with PIN / Email
                </button>
              </div>

              <div className="space-y-2.5">
                {athletes.map((athlete) => {
                  const isActive = athlete.id === currentAthlete.id;
                  const count = allLogs.filter(
                    (l) => l.athleteId === athlete.id || (!l.athleteId && athlete.id === 'athlete-default')
                  ).length;

                  return (
                    <div
                      key={athlete.id}
                      onClick={() => handleSelectAthlete(athlete)}
                      className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between cursor-pointer ${
                        isActive
                          ? 'bg-amber-950/25 border-amber-500/60 shadow-md'
                          : 'bg-[#141a21] border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${athlete.avatarColor} flex items-center justify-center text-white font-black font-athletic text-sm shrink-0 shadow-md`}>
                          {athlete.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white text-sm truncate">
                              {athlete.name}
                            </span>
                            {isActive && (
                              <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wider">
                                · Active
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400 flex items-center gap-2 mt-0.5 flex-wrap">
                            <span>{athlete.primaryGoal}</span>
                            <span>·</span>
                            <span>{athlete.experienceLevel}</span>
                            <span>·</span>
                            <span className="text-zinc-300 font-mono tabular-nums">{count} workouts saved</span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        {isActive ? (
                          <div className="w-8 h-8 rounded-xl bg-amber-500 text-black font-black flex items-center justify-center shadow-md">
                            <Check className="w-4 h-4" />
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl font-bold text-xs transition-colors whitespace-nowrap shrink-0"
                          >
                            Switch
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                <p className="text-zinc-500 text-[11px]">
                  All workouts, PRs, and auto-overload weights are saved automatically to the active service member.
                </p>
                <button
                  onClick={() => setViewMode('register')}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  New Member
                </button>
              </div>
            </div>
          )}

          {/* VIEW: EDIT PROFILE (members) / CREATE MEMBER (admin) */}
          {viewMode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="bg-[#090b0d] p-3.5 rounded-2xl border border-zinc-800">
                <div className="flex items-center gap-2 text-amber-400 font-bold uppercase tracking-wider text-[11px] mb-1">
                  <User className="w-3.5 h-3.5" />
                  {isCoach ? 'Create New Roster Profile' : 'Edit Your Athlete Profile'}
                </div>
                <p className="text-zinc-400 text-xs">
                  {isCoach
                    ? 'Create an additional roster profile for tracking or coaching.'
                    : 'Update your display name, training goal, experience level, and bodyweight. Changes sync automatically to your account.'}
                </p>
              </div>

              {formError && (
                <div className="p-3 bg-red-950/40 border border-red-500/50 rounded-xl text-red-300 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {profileSaveSuccess && (
                <div className="p-3 bg-emerald-950/40 border border-emerald-500/50 rounded-xl text-emerald-300 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{profileSaveSuccess}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alex Morgan"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={!isCoach && Boolean(user?.email)}
                    placeholder="you@email.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                    Primary Goal
                  </label>
                  <select
                    value={regGoal}
                    onChange={(e) => setRegGoal(e.target.value as any)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-2.5 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="Hybrid Athlete">Hybrid Combat Athlete</option>
                    <option value="Strength & Power">Strength &amp; Power</option>
                    <option value="Hypertrophy">Hypertrophy</option>
                    <option value="Tactical Conditioning & Pursuit">Tactical Conditioning &amp; Combat Ops</option>
                    <option value="Endurance & Running">Endurance &amp; Rucking</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                    Experience Level
                  </label>
                  <select
                    value={regLevel}
                    onChange={(e) => setRegLevel(e.target.value as any)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-2.5 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                  >
                    <option value="Beginner">Beginner (0-1 yr)</option>
                    <option value="Intermediate">Intermediate (1-3 yrs)</option>
                    <option value="Advanced">Advanced (3-5 yrs)</option>
                    <option value="Elite">Elite (5+ yrs)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                    Bodyweight (lbs)
                  </label>
                  <input
                    type="number"
                    value={regWeight}
                    onChange={(e) => setRegWeight(e.target.value)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs font-mono tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {isCoach && (
                <div>
                  <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider flex items-center justify-between">
                    <span>Quick Access PIN (Optional, Local Roster Only)</span>
                    <span className="text-[10px] text-zinc-500">4 digits</span>
                  </label>
                  <input
                    type="password"
                    maxLength={4}
                    placeholder="e.g. 1234"
                    value={regPin}
                    onChange={(e) => setRegPin(e.target.value)}
                    className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs font-mono tracking-widest focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode(isCoach ? 'switch' : 'profile')}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl text-xs shadow-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Check className="w-4 h-4" />
                  {isCoach ? 'Save & Activate Member' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          )}

          {/* VIEW: LOGIN */}
          {viewMode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="bg-[#090b0d] p-3.5 rounded-2xl border border-zinc-800">
                <div className="text-amber-400 font-bold uppercase tracking-wider text-[11px] mb-1">
                  Warfighter Quick Sign-In
                </div>
                <p className="text-zinc-400 text-xs">
                  Enter your registered email address or name to load your workout logs and progressive overload history.
                </p>
              </div>

              {loginError && (
                <div className="p-3 bg-red-950/40 border border-red-500/50 rounded-xl text-red-300 text-xs font-semibold">
                  {loginError}
                </div>
              )}

              <div>
                <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                  Name or Email
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. member@tacticalstandard.com or name"
                  value={loginQuery}
                  onChange={(e) => setLoginQuery(e.target.value)}
                  className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-zinc-400 text-xs font-bold mb-1 uppercase tracking-wider">
                  PIN (If configured)
                </label>
                <input
                  type="password"
                  placeholder="4 digits"
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs font-mono tracking-widest focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('switch')}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl text-xs shadow-lg transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In
                </button>
              </div>
            </form>
          )}

          {/* VIEW: ATHLETE STATS / PROFILE */}
          {viewMode === 'profile' && (
            <div className="space-y-4">
              <div className="p-4 bg-[#141a21] rounded-2xl border border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${currentAthlete.avatarColor} flex items-center justify-center text-white font-black font-athletic text-lg shadow-md`}>
                    {currentAthlete.name.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white font-athletic">
                      {currentAthlete.name}
                    </h4>
                    <p className="text-zinc-400 text-xs">
                      {currentAthlete.email} · {currentAthlete.primaryGoal}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="px-2 py-1 bg-amber-500/15 border border-amber-500/35 text-amber-300 rounded-lg text-xs font-bold uppercase">
                    {currentAthlete.experienceLevel}
                  </span>
                </div>
              </div>

              {/* OPERATOR RANK & PINNED TOP 3 PR STANDARDS */}
              <TacticalRankCard
                athlete={currentAthlete}
                personalLogs={athleteLogs}
              />

              {/* COMBAT READINESS SCORE SUMMARY */}
              <ReadinessScoreCard
                athlete={currentAthlete}
                logs={allLogs}
                onUpdateAthlete={handleUpdateCurrentAthlete}
              />

              {/* Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 bg-[#0e1217] border border-zinc-800 rounded-xl">
                  <div className="text-[10px] text-zinc-400 font-bold uppercase">Workouts Logged</div>
                  <div className="text-lg font-black text-white font-mono tabular-nums mt-0.5">{totalSessions}</div>
                </div>

                <div className="p-3 bg-[#0e1217] border border-zinc-800 rounded-xl">
                  <div className="text-[10px] text-zinc-400 font-bold uppercase">Total Volume</div>
                  <div className="text-lg font-black text-amber-400 font-mono tabular-nums mt-0.5">
                    {totalVolume > 1000 ? `${(totalVolume / 1000).toFixed(1)}k` : totalVolume} <span className="text-xs">lbs</span>
                  </div>
                </div>

                <div className="p-3 bg-[#0e1217] border border-zinc-800 rounded-xl">
                  <div className="text-[10px] text-zinc-400 font-bold uppercase">Logged PRs</div>
                  <div className="text-lg font-black text-emerald-400 font-mono tabular-nums mt-0.5">
                    {personalRecords.length}
                  </div>
                </div>

                <div className="p-3 bg-[#0e1217] border border-zinc-800 rounded-xl">
                  <div className="text-[10px] text-zinc-400 font-bold uppercase">Bodyweight</div>
                  <div className="text-lg font-black text-white font-mono tabular-nums mt-0.5">
                    {currentAthlete.weightLbs || 185} <span className="text-xs">lbs</span>
                  </div>
                </div>
              </div>

              {/* MEMBERSHIP & BILLING MANAGEMENT (Square) */}
              {user && (
                <div className="p-4 bg-[#0e1217] border border-zinc-800 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                      <CreditCard className="w-4 h-4 text-amber-400" />
                      <span>Membership &amp; Billing</span>
                    </div>
                    <span className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded-full border ${
                      isExempt
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : isActiveSubscriber
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : isTrialActive
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                        : 'bg-red-500/15 text-red-300 border-red-500/40'
                    }`}>
                      {isExempt
                        ? 'Owner / Admin Access'
                        : isActiveSubscriber
                        ? `${tier.toUpperCase()} · Active`
                        : isTrialActive
                        ? `14-Day Free Trial (${trialDaysRemaining}d left)`
                        : subStatus === 'canceled'
                        ? 'Canceled'
                        : 'Trial Expired'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#141a21] border border-zinc-800/80">
                      <div className="text-[10px] text-zinc-500 uppercase font-bold">Current Plan</div>
                      <div className="text-zinc-100 font-semibold mt-0.5">
                        {isExempt
                          ? 'Full Admin Access'
                          : isActiveSubscriber
                          ? tier === 'standard'
                            ? 'Standard — $15/month'
                            : tier === 'enterprise'
                            ? 'Unit / Command Plan'
                            : 'Pro — $30/month'
                          : isTrialActive
                          ? '14-Day Free Trial ($0 today)'
                          : 'No Active Paid Plan'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#141a21] border border-zinc-800/80">
                      <div className="text-[10px] text-zinc-500 uppercase font-bold">Billing &amp; Renewal</div>
                      <div className="text-zinc-100 font-semibold mt-0.5">
                        {isExempt
                          ? 'No recurring charge'
                          : isActiveSubscriber
                          ? 'Billed monthly via Square'
                          : trialEnd
                          ? `Trial ${isTrialExpired ? 'ended' : 'ends'} ${new Date(trialEnd).toLocaleDateString()} · No auto-charge`
                          : 'No card on file'}
                      </div>
                    </div>
                  </div>

                  {cancelSubMsg && (
                    <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-[11px] leading-relaxed">
                      {cancelSubMsg}
                    </div>
                  )}

                  {!isExempt && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {onOpenPricingModal && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPricingModal();
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs transition cursor-pointer"
                        >
                          {isActiveSubscriber ? 'Switch Plan' : 'Choose Standard ($15) or Pro ($30)'}
                        </button>
                      )}

                      {isActiveSubscriber && !confirmCancelSub && (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelSub(true)}
                          className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-red-950/50 text-zinc-300 hover:text-red-300 border border-zinc-700 hover:border-red-500/40 font-bold text-xs transition cursor-pointer"
                        >
                          Cancel Subscription
                        </button>
                      )}
                    </div>
                  )}

                  {confirmCancelSub && (
                    <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/40 space-y-2 text-xs">
                      <p className="text-red-200 leading-relaxed">
                        Cancel your monthly membership? This updates your in-app status immediately. Because payments are processed via Square Hosted Checkout, please also click <strong>Manage Subscription</strong> in your Square receipt email (or email <a href="mailto:risnerathletics@gmail.com" className="underline text-amber-300">risnerathletics@gmail.com</a>) to ensure recurring Square billing stops.
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelSub(false)}
                          className="px-3 py-1 rounded-lg bg-zinc-800 text-zinc-300 font-bold text-xs cursor-pointer"
                        >
                          Keep Plan
                        </button>
                        <button
                          type="button"
                          disabled={isCancelingSub}
                          onClick={handleCancelSubscriptionConfirm}
                          className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                        >
                          {isCancelingSub ? 'Updating...' : 'Confirm Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Physical Ability Assessment & Recommended Track */}
              <div className="p-3.5 bg-[#0e1217] border border-zinc-800 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span>Physical Ability &amp; Recommended Track</span>
                  </div>
                  {currentAthlete.questionnaire && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold">
                      {currentAthlete.questionnaire.fitnessTier}
                    </span>
                  )}
                </div>

                {currentAthlete.questionnaire ? (
                  <div className="space-y-1.5">
                    <div className="text-xs text-zinc-200">
                      Recommended Track: <span className="font-bold text-white font-athletic uppercase">{currentAthlete.questionnaire.recommendedProgramTitle}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">
                      {currentAthlete.questionnaire.recommendationReason}
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenQuestionnaire?.();
                        }}
                        className="px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                        <span>Retake Ability Questionnaire</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-zinc-400">
                      No initial assessment recorded yet. Complete the 2-minute questionnaire to diagnose your current readiness tier and receive a recommended beginning program.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenQuestionnaire?.();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black font-athletic uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 shadow-md"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>Take Ability Assessment</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Log History Management */}
              <div className="p-3.5 bg-[#0e1217] border border-zinc-800 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Trash2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>Workout Log Management</span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {athleteLogs.length} saved sessions
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Start fresh at any time by clearing this member&apos;s workout log or wiping all historical logs in the app.
                </p>

                {confirmClearAction === 'none' ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmClearAction('current')}
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-amber-500/15 text-zinc-300 hover:text-amber-300 border border-zinc-700 hover:border-amber-500/40 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      Clear {currentAthlete.name.split(' ')[0]}&apos;s Logs
                    </button>
                    {isCoach && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearAction('all')}
                        className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        Clear All Members (Admin Reset)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl space-y-2">
                    <div className="flex items-start gap-2 text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {confirmClearAction === 'all'
                          ? 'Are you sure you want to clear ALL workout logs across all service members? This cannot be undone.'
                          : `Are you sure you want to clear all workout logs for ${currentAthlete.name}?`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => setConfirmClearAction('none')}
                        className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExecuteAthleteClear(confirmClearAction)}
                        className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-lg text-xs transition-colors cursor-pointer"
                      >
                        Confirm Clear
                      </button>
                    </div>
                  </div>
                )}

                {clearSuccessMsg && (
                  <div className="p-2 bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs rounded-xl flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{clearSuccessMsg}</span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={exportAthleteData}
                  className="w-full sm:w-auto px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                  Export All Account Data (JSON)
                </button>

                {isCoach ? (
                  <button
                    type="button"
                    onClick={() => setViewMode('switch')}
                    className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl text-xs transition-colors cursor-pointer text-center shadow-md"
                  >
                    Switch / Change Member
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setViewMode('register')}
                    className="w-full sm:w-auto px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-colors cursor-pointer text-center border border-zinc-700"
                  >
                    Edit Profile
                  </button>
                )}
              </div>

              {/* Account Deletion (Non-Admin Members) */}
              {user && !isCoach && (
                <div className="p-3.5 bg-[#0e1217] border border-red-900/40 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-red-300">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                      <span>Delete Account</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteAccount(!showDeleteAccount);
                        setDeleteError(null);
                      }}
                      className="text-[11px] font-bold text-red-400 hover:text-red-300 underline cursor-pointer"
                    >
                      {showDeleteAccount ? 'Hide' : 'Request Permanent Deletion'}
                    </button>
                  </div>

                  {showDeleteAccount && (
                    <form onSubmit={handleDeleteAccountConfirm} className="space-y-2.5 pt-1">
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        This permanently deletes your account, workout logs, PR history, PT test records, and ruck logs. Export your JSON data above first if you want a copy. If you have an active Square subscription, cancel it in your Square receipt email first.
                      </p>

                      {deleteError && (
                        <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-500/50 text-red-200 text-[11px]">
                          {deleteError}
                        </div>
                      )}

                      <input
                        type="password"
                        placeholder="Current password (required for security verification)"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-red-500"
                      />

                      <input
                        type="text"
                        placeholder='Type DELETE to confirm'
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        className="w-full bg-[#090b0d] border border-zinc-700 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-red-500"
                      />

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowDeleteAccount(false);
                            setDeleteConfirmText('');
                            setDeletePassword('');
                            setDeleteError(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
                        >
                          {isDeletingAccount ? 'Deleting Account...' : 'Permanently Delete Account'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

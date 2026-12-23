import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebase } from './FirebaseContext';
import {
  DEFAULT_MASTER_PROFILE,
  Level,
  MasterUserProfile,
  MilitaryBranch,
  Track,
} from '../types/programFamilies';
import { resetCompletedMarksForCurrentProgram } from '../utils/trackStatePersistence';

const STORAGE_KEY_PREFIX = 'tts_master_user_profile_v1';

const VALID_TRACKS: Track[] = ['general', 'law_enforcement', 'military'];
const VALID_LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
const VALID_BRANCHES: MilitaryBranch[] = [
  'army',
  'air_force',
  'navy',
  'marine_corps',
  'space_force',
  'coast_guard',
];

function getStorageKey(uid?: string | null): string {
  return uid ? `${STORAGE_KEY_PREFIX}_${uid}` : STORAGE_KEY_PREFIX;
}

export function sanitizeMasterProfile(raw: Partial<MasterUserProfile> | null | undefined): MasterUserProfile {
  const track: Track =
    raw?.track && VALID_TRACKS.includes(raw.track) ? raw.track : DEFAULT_MASTER_PROFILE.track;
  const level: Level =
    raw?.level && VALID_LEVELS.includes(raw.level) ? raw.level : DEFAULT_MASTER_PROFILE.level;
  const militaryBranch: MilitaryBranch =
    raw?.militaryBranch && VALID_BRANCHES.includes(raw.militaryBranch)
      ? raw.militaryBranch
      : DEFAULT_MASTER_PROFILE.militaryBranch;

  return {
    track,
    level,
    militaryBranch,
    onboardingCompleted: Boolean(raw?.onboardingCompleted),
    updatedAt:
      typeof raw?.updatedAt === 'string' && raw.updatedAt.trim().length > 0
        ? raw.updatedAt.slice(0, 100)
        : new Date().toISOString(),
  };
}

export function loadLocalMasterProfile(uid?: string | null): MasterUserProfile {
  if (typeof window === 'undefined') return DEFAULT_MASTER_PROFILE;
  try {
    const specific = uid ? localStorage.getItem(getStorageKey(uid)) : null;
    const raw = specific || localStorage.getItem(STORAGE_KEY_PREFIX);
    if (!raw) return DEFAULT_MASTER_PROFILE;
    return sanitizeMasterProfile(JSON.parse(raw));
  } catch {
    return DEFAULT_MASTER_PROFILE;
  }
}

export function saveLocalMasterProfile(profile: MasterUserProfile, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(profile);
    localStorage.setItem(STORAGE_KEY_PREFIX, serialized);
    if (uid) {
      localStorage.setItem(getStorageKey(uid), serialized);
    }
  } catch (err) {
    console.warn('[MasterProfile] Local storage save warning:', err);
  }
}

interface MasterProfileContextValue {
  profile: MasterUserProfile;
  isLoaded: boolean;
  updateProfile: (patch: Partial<MasterUserProfile>) => Promise<void>;
  setTrack: (track: Track) => Promise<void>;
  setLevel: (level: Level) => Promise<void>;
  setMilitaryBranch: (branch: MilitaryBranch) => Promise<void>;
  completeOnboarding: (selection: {
    track: Track;
    level: Level;
    militaryBranch?: MilitaryBranch;
  }) => Promise<void>;
}

const MasterProfileContext = createContext<MasterProfileContextValue | undefined>(undefined);

export const MasterProfileProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useFirebase();
  const uid = user?.uid || null;

  const [profile, setProfile] = useState<MasterUserProfile>(() => loadLocalMasterProfile(uid));
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const profileRef = useRef<MasterUserProfile>(profile);
  profileRef.current = profile;

  const persistToFirestore = useCallback(
    async (next: MasterUserProfile, targetUid: string) => {
      const path = `user_master_profiles/${targetUid}`;
      try {
        await setDoc(doc(db, 'user_master_profiles', targetUid), {
          userId: targetUid,
          track: next.track,
          level: next.level,
          militaryBranch: next.militaryBranch,
          onboardingCompleted: next.onboardingCompleted,
          updatedAt: next.updatedAt,
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch (wrapped) {
          console.warn('[MasterProfile] Firestore sync notice:', wrapped);
        }
      }
    },
    []
  );

  // Sync from localStorage & Firestore whenever user changes
  useEffect(() => {
    const localInitial = loadLocalMasterProfile(uid);
    setProfile(localInitial);

    if (!uid) {
      setIsLoaded(true);
      return;
    }

    let settled = false;
    const fallbackTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        setIsLoaded(true);
      }
    }, 1000);

    const path = `user_master_profiles/${uid}`;
    const docRef = doc(db, 'user_master_profiles', uid);

    const unsubscribe = onSnapshot(
      docRef,
      (snap) => {
        settled = true;
        clearTimeout(fallbackTimer);
        if (snap.exists()) {
          const cloudData = sanitizeMasterProfile(snap.data() as Partial<MasterUserProfile>);
          setProfile(cloudData);
          saveLocalMasterProfile(cloudData, uid);
        } else if (localInitial.onboardingCompleted) {
          // Backfill local selection to cloud on first sign-in
          persistToFirestore(localInitial, uid).catch(() => {});
        }
        setIsLoaded(true);
      },
      (err) => {
        settled = true;
        clearTimeout(fallbackTimer);
        console.warn(`[MasterProfile] Firestore subscription notice (${path}):`, err);
        setIsLoaded(true);
      }
    );

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, [uid, persistToFirestore]);

  const updateProfile = useCallback(
    async (patch: Partial<MasterUserProfile>) => {
      const prevTrack = profileRef.current.track;
      const next = sanitizeMasterProfile({
        ...profileRef.current,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      setProfile(next);
      saveLocalMasterProfile(next, uid);
      if (patch.track && next.track !== prevTrack) {
        resetCompletedMarksForCurrentProgram(uid || 'local-operator').catch(() => {});
      }
      if (uid) {
        await persistToFirestore(next, uid);
      }
    },
    [uid, persistToFirestore]
  );

  const setTrack = useCallback(
    async (track: Track) => {
      await updateProfile({ track });
    },
    [updateProfile]
  );

  const setLevel = useCallback(
    async (level: Level) => {
      await updateProfile({ level });
    },
    [updateProfile]
  );

  const setMilitaryBranch = useCallback(
    async (militaryBranch: MilitaryBranch) => {
      await updateProfile({ militaryBranch });
    },
    [updateProfile]
  );

  const completeOnboarding = useCallback(
    async (selection: { track: Track; level: Level; militaryBranch?: MilitaryBranch }) => {
      await updateProfile({
        track: selection.track,
        level: selection.level,
        militaryBranch: selection.militaryBranch || profileRef.current.militaryBranch,
        onboardingCompleted: true,
      });
    },
    [updateProfile]
  );

  return (
    <MasterProfileContext.Provider
      value={{
        profile,
        isLoaded,
        updateProfile,
        setTrack,
        setLevel,
        setMilitaryBranch,
        completeOnboarding,
      }}
    >
      {children}
    </MasterProfileContext.Provider>
  );
};

export function useMasterProfile(): MasterProfileContextValue {
  const ctx = useContext(MasterProfileContext);
  if (!ctx) {
    throw new Error('useMasterProfile must be used within a MasterProfileProvider');
  }
  return ctx;
}

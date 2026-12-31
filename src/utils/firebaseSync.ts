import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  getDocs,
  query, 
  where, 
  onSnapshot, 
  Unsubscribe 
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType, getEffectiveCurrentUser } from '../firebase';
import { AthleteProfile, WorkoutSessionLog, OfficerAssignedProgram, WorkoutProgram, PtTestRecord, RuckSessionLog } from '../types';
import { COACH_AJ_DEFAULT_LOGS } from '../data/coachLogsData';

/**
 * Recursively strips undefined values from an object or array.
 * Firestore strictly rejects documents containing 'undefined' with:
 * "Function setDoc() called with invalid data. Unsupported field value: undefined"
 */
export function sanitizeForFirestore<T>(val: T): T {
  if (val === null || val === undefined) {
    return null as any;
  }
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as any;
  }
  if (typeof val === 'object' && !(val instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, v] of Object.entries(val)) {
      if (v !== undefined) {
        cleaned[key] = sanitizeForFirestore(v);
      }
    }
    return cleaned as T;
  }
  return val;
}

/**
 * Subscribes to real-time workout logs for the authenticated user from Firestore
 */
export function subscribeToUserWorkoutLogs(
  userId: string,
  onLogs: (logs: WorkoutSessionLog[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    return () => {};
  }
  const path = 'workoutLogs';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const logs: WorkoutSessionLog[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          logs.push({
            id: docSnap.id,
            userId: data.userId,
            athleteId: data.athleteId || data.userId,
            athleteName: data.athleteName,
            userEmail: data.userEmail,
            isCoachLog: Boolean(data.isCoachLog),
            programId: data.programId,
            workoutTitle: data.workoutTitle || 'Workout Session',
            date: data.date,
            startTime: data.startTime || '',
            endTime: data.endTime || '',
            durationMinutes: data.durationMinutes || 0,
            totalVolumeLbs: data.totalVolumeLbs || 0,
            totalSetsCompleted: data.totalSetsCompleted || 0,
            rating: data.rating,
            notes: data.notes || '',
            exercises: data.exercises || [],
            kudosBy: Array.isArray(data.kudosBy)
              ? data.kudosBy.filter((uid: unknown): uid is string => typeof uid === 'string')
              : [],
            adaptationTag: data.adaptationTag || undefined,
            shareToSquad: data.shareToSquad !== false,
          } as WorkoutSessionLog);
        });

        // Sort descending by date and startTime
        logs.sort((a, b) => (b.date + (b.startTime || '')).localeCompare(a.date + (a.startTime || '')));
        onLogs(logs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

/**
 * Persists a workout session log to Firestore with Coach AJ verification stamping
 */
export async function saveWorkoutLogToFirestore(
  log: WorkoutSessionLog,
  userId: string,
  userEmail?: string
): Promise<void> {
  if (!auth.currentUser) {
    return;
  }
  const cleanId = (log.id && typeof log.id === 'string' && log.id.trim().length > 0)
    ? log.id.trim()
    : `log-${Date.now()}`;
  const path = `workoutLogs/${cleanId}`;

  try {
    const currentAuthEmail = (auth.currentUser?.email || userEmail || '').trim().toLowerCase();
    const isCoachUser = Boolean(currentAuthEmail === 'risneraryan@gmail.com');

    // Date normalization: Ensure strict YYYY-MM-DD format
    const rawDate = typeof log.date === 'string' && log.date.trim().length > 0
      ? log.date.trim()
      : new Date().toISOString().split('T')[0];
    const normalizedDate = rawDate.includes('T')
      ? rawDate.split('T')[0]
      : (rawDate.match(/^\d{4}-\d{2}-\d{2}$/) ? rawDate : new Date().toISOString().split('T')[0]);

    const workoutTitle = (typeof log.workoutTitle === 'string' && log.workoutTitle.trim().length > 0
      ? log.workoutTitle.trim()
      : 'Tactical Workout Session'
    ).slice(0, 150);

    const cleanLog = {
      id: cleanId,
      userId,
      athleteId: isCoachUser
        ? 'athlete-aj-risner'
        : ((typeof log.athleteId === 'string' && log.athleteId.trim().length > 0 && log.athleteId !== 'athlete-aj-risner')
            ? log.athleteId.trim().slice(0, 128)
            : userId),
      athleteName: isCoachUser
        ? 'Aryan "AJ" Risner'
        : ((typeof log.athleteName === 'string' && log.athleteName.trim().length > 0 && log.athleteName !== 'Aryan "AJ" Risner')
            ? log.athleteName.trim().slice(0, 100)
            : 'Tactical Athlete'),
      userEmail: isCoachUser
        ? 'risneraryan@gmail.com'
        : (currentAuthEmail || (typeof log.userEmail === 'string' && log.userEmail.toLowerCase() !== 'risneraryan@gmail.com' ? log.userEmail : '')),
      isCoachLog: isCoachUser,
      programId: typeof log.programId === 'string' ? log.programId.slice(0, 128) : '',
      workoutTitle,
      date: normalizedDate,
      startTime: typeof log.startTime === 'string' ? log.startTime.slice(0, 50) : '',
      endTime: typeof log.endTime === 'string' ? log.endTime.slice(0, 50) : '',
      durationMinutes: Math.max(0, Math.min(1440, Math.round(Number(log.durationMinutes) || 0))),
      totalVolumeLbs: Math.max(0, Math.min(2000000, Math.round(Number(log.totalVolumeLbs) || 0))),
      totalSetsCompleted: Math.max(0, Math.min(300, Math.round(Number(log.totalSetsCompleted) || 0))),
      rating: typeof log.rating === 'number' && !isNaN(log.rating)
        ? Math.max(1, Math.min(5, Math.round(log.rating)))
        : 5,
      notes: typeof log.notes === 'string' ? log.notes.slice(0, 1000) : '',
      exercises: Array.isArray(log.exercises)
        ? log.exercises.slice(0, 50).map((ex) => ({
            ...ex,
            userNotes:
              typeof ex.userNotes === 'string' && ex.userNotes.trim().length > 0
                ? ex.userNotes.trim().slice(0, 500)
                : undefined,
          }))
        : [],
      kudosBy: Array.isArray(log.kudosBy)
        ? Array.from(new Set(log.kudosBy.filter((u): u is string => typeof u === 'string' && u.length > 0))).slice(0, 500)
        : [],
      ...(log.adaptationTag ? { adaptationTag: log.adaptationTag } : {}),
      shareToSquad: log.shareToSquad !== false,
      createdAt: (log as any).createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sanitizedLog = sanitizeForFirestore(cleanLog);
    await setDoc(doc(db, 'workoutLogs', cleanId), sanitizedLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes in real-time to all workout logs performed by Coach AJ Risner (risneraryan@gmail.com).
 * Open to every user so everyone can inspect, review, and train along with Coach AJ's verified protocols.
 */
export function subscribeToCoachWorkoutLogs(
  onLogs: (logs: WorkoutSessionLog[]) => void
): Unsubscribe {
  const path = 'workoutLogs';
  try {
    const q = query(
      collection(db, path),
      where('isCoachLog', '==', true)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const logs: WorkoutSessionLog[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          // Filter out legacy mock logs: only authentic workouts completed by Coach AJ are shown
          if (docSnap.id.startsWith('coach-log-') || data.workoutTitle === 'Coach AJ Duty Workout') {
            return;
          }
          // Only show workouts where userEmail is verified risneraryan@gmail.com
          const logEmail = (data.userEmail || '').trim().toLowerCase();
          if (logEmail !== 'risneraryan@gmail.com') {
            return;
          }

          logs.push({
            id: docSnap.id,
            userId: data.userId,
            athleteId: data.athleteId || 'athlete-aj-risner',
            athleteName: data.athleteName || 'Aryan "AJ" Risner',
            userEmail: 'risneraryan@gmail.com',
            isCoachLog: true,
            programId: data.programId,
            workoutTitle: data.workoutTitle || 'Coach AJ Tactical Session',
            date: data.date,
            startTime: data.startTime || '',
            endTime: data.endTime || '',
            durationMinutes: data.durationMinutes || 0,
            totalVolumeLbs: data.totalVolumeLbs || 0,
            totalSetsCompleted: data.totalSetsCompleted || 0,
            rating: data.rating,
            notes: data.notes || '',
            exercises: data.exercises || [],
            kudosBy: Array.isArray(data.kudosBy)
              ? data.kudosBy.filter((uid: unknown): uid is string => typeof uid === 'string')
              : [],
            adaptationTag: data.adaptationTag || undefined,
            shareToSquad: data.shareToSquad !== false,
          } as WorkoutSessionLog);
        });

        // Sort descending by date and startTime
        logs.sort((a, b) => (b.date + (b.startTime || '')).localeCompare(a.date + (a.startTime || '')));
        onLogs(logs);
      },
      (error) => {
        console.warn('[Firebase] Coach workout logs subscription notice:', error);
        onLogs([]);
      }
    );
  } catch (error) {
    console.warn('[Firebase] Error creating coach workout logs subscription:', error);
    onLogs([]);
    return () => {};
  }
}

/**
 * Subscribes in real-time to shared Squad Feed workout logs across members (`shareToSquad == true`).
 */
export function subscribeToSquadWorkoutLogs(
  onLogs: (logs: WorkoutSessionLog[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onLogs([]);
    return () => {};
  }
  const path = 'workoutLogs';
  try {
    const q = query(
      collection(db, path),
      where('shareToSquad', '==', true)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const logs: WorkoutSessionLog[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (docSnap.id.startsWith('coach-log-') || data.workoutTitle === 'Coach AJ Duty Workout') {
            return;
          }
          logs.push({
            id: docSnap.id,
            userId: data.userId,
            athleteId: data.athleteId || data.userId,
            athleteName: data.athleteName || 'Tactical Athlete',
            userEmail: data.userEmail || '',
            isCoachLog: Boolean(data.isCoachLog),
            programId: data.programId,
            workoutTitle: data.workoutTitle || 'Workout Session',
            date: data.date,
            startTime: data.startTime || '',
            endTime: data.endTime || '',
            durationMinutes: data.durationMinutes || 0,
            totalVolumeLbs: data.totalVolumeLbs || 0,
            totalSetsCompleted: data.totalSetsCompleted || 0,
            rating: data.rating,
            notes: data.notes || '',
            exercises: data.exercises || [],
            kudosBy: Array.isArray(data.kudosBy)
              ? data.kudosBy.filter((uid: unknown): uid is string => typeof uid === 'string')
              : [],
            adaptationTag: data.adaptationTag || undefined,
            shareToSquad: true,
          } as WorkoutSessionLog);
        });

        logs.sort((a, b) => (b.date + (b.startTime || '')).localeCompare(a.date + (a.startTime || '')));
        onLogs(logs.slice(0, 80));
      },
      (error) => {
        console.warn('[Firebase] Squad workout logs subscription notice:', error);
        onLogs([]);
      }
    );
  } catch (error) {
    console.warn('[Firebase] Error creating squad workout logs subscription:', error);
    onLogs([]);
    return () => {};
  }
}

/**
 * Removes legacy fictitious mock coach logs from Firestore
 */
export async function cleanUpLegacyMockCoachLogs(): Promise<void> {
  if (!auth.currentUser || auth.currentUser.email?.trim().toLowerCase() !== 'risneraryan@gmail.com') return;
  const legacyIds = [
    'coach-log-combat-chassis-lower',
    'coach-log-vest-conditioning',
    'coach-log-tactical-press-arms',
  ];
  for (const id of legacyIds) {
    try {
      await deleteDoc(doc(db, 'workoutLogs', id));
    } catch {
      // document may not exist
    }
  }
}

/**
 * Deletes a workout session log from Firestore
 */
export async function deleteWorkoutLogFromFirestore(logId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `workoutLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'workoutLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes to real-time athlete profile updates for the user
 */
export function subscribeToUserAthlete(
  userId: string,
  onAthlete: (athlete: AthleteProfile | null) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onAthlete(null);
    return () => {};
  }
  const path = `athletes/${userId}`;
  try {
    const docRef = doc(db, 'athletes', userId);
    return onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          onAthlete({
            id: docSnap.id,
            name: data.name || 'Tactical Athlete',
            email: data.email || '',
            avatarColor: data.avatarColor || 'from-amber-600 to-slate-900',
            joinedDate: data.joinedDate || 'Jan 2026',
            experienceLevel: data.experienceLevel || 'Intermediate',
            primaryGoal: data.primaryGoal || 'Hybrid Athlete',
            weightLbs: data.weightLbs || 185,
            restingHr: data.restingHr || 55,
            maxHr: data.maxHr || 190,
            notes: data.notes || '',
            questionnaire: data.questionnaire || undefined,
            weightHistory: data.weightHistory || [],
            recoveryHistory: data.recoveryHistory || [],
            lastRecoveryCheckIn: data.lastRecoveryCheckIn || undefined,
            subscription: data.subscription || undefined,
            trialActivation: data.trialActivation || undefined,
            trialState: data.trialState || undefined,
            assignedTrackIds: Array.isArray(data.assignedTrackIds)
              ? data.assignedTrackIds.filter((id: unknown): id is string => typeof id === 'string')
              : [],
            fitnessTestRecommendedTrackId:
              typeof data.fitnessTestRecommendedTrackId === 'string' && data.fitnessTestRecommendedTrackId.trim()
                ? data.fitnessTestRecommendedTrackId.trim()
                : undefined,
            totalSessions: typeof data.totalSessions === 'number' ? data.totalSessions : undefined,
            currentRank: data.currentRank || undefined,
            milestones: Array.isArray(data.milestones) ? data.milestones : [],
            monthlyDimeWarmups:
              data.monthlyDimeWarmups && typeof data.monthlyDimeWarmups === 'object'
                ? data.monthlyDimeWarmups
                : undefined,
            lastWorkoutDate: typeof data.lastWorkoutDate === 'string' ? data.lastWorkoutDate : undefined,
          });
        } else {
          onAthlete(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

/**
 * Saves or updates athlete profile in Firestore
 */
export async function saveAthleteToFirestore(
  athlete: AthleteProfile,
  userId: string
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `athletes/${userId}`;
  try {
    const cleanAthlete: any = {
      id: userId,
      userId,
      name: (athlete.name || 'Service Member').slice(0, 100),
      email: (athlete.email || auth.currentUser.email || '').slice(0, 150),
      avatarColor: (athlete.avatarColor || 'from-amber-600 to-slate-900').slice(0, 80),
      joinedDate: (athlete.joinedDate || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })).slice(0, 40),
      experienceLevel: athlete.experienceLevel || 'Intermediate',
      primaryGoal: athlete.primaryGoal || 'Hybrid Athlete',
      weightLbs: athlete.weightLbs || 185,
      restingHr: athlete.restingHr || 55,
      maxHr: athlete.maxHr || 190,
      notes: (athlete.notes || '').slice(0, 1000),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (athlete.questionnaire) {
      cleanAthlete.questionnaire = athlete.questionnaire;
    }
    if (athlete.weightHistory && athlete.weightHistory.length > 0) {
      cleanAthlete.weightHistory = athlete.weightHistory.slice(0, 60);
    }
    if (athlete.recoveryHistory && athlete.recoveryHistory.length > 0) {
      cleanAthlete.recoveryHistory = athlete.recoveryHistory.slice(0, 60);
    }
    if (athlete.lastRecoveryCheckIn) {
      cleanAthlete.lastRecoveryCheckIn = athlete.lastRecoveryCheckIn;
    }
    if (athlete.subscription) {
      cleanAthlete.subscription = athlete.subscription;
    }
    if (athlete.trialActivation) {
      cleanAthlete.trialActivation = athlete.trialActivation;
    }
    if (athlete.trialState) {
      cleanAthlete.trialState = athlete.trialState;
    }
    if (Array.isArray(athlete.assignedTrackIds)) {
      cleanAthlete.assignedTrackIds = athlete.assignedTrackIds.slice(0, 50);
    }
    if (athlete.fitnessTestRecommendedTrackId) {
      cleanAthlete.fitnessTestRecommendedTrackId = athlete.fitnessTestRecommendedTrackId.slice(0, 100);
    }
    if (typeof athlete.totalSessions === 'number' && !isNaN(athlete.totalSessions)) {
      cleanAthlete.totalSessions = Math.max(0, Math.min(100000, Math.round(athlete.totalSessions)));
    }
    if (athlete.currentRank) {
      cleanAthlete.currentRank = athlete.currentRank;
    }
    if (Array.isArray(athlete.milestones)) {
      cleanAthlete.milestones = athlete.milestones.slice(0, 25);
    }
    if (athlete.monthlyDimeWarmups && typeof athlete.monthlyDimeWarmups === 'object') {
      cleanAthlete.monthlyDimeWarmups = athlete.monthlyDimeWarmups;
    }
    if (typeof athlete.lastWorkoutDate === 'string' && athlete.lastWorkoutDate.trim()) {
      cleanAthlete.lastWorkoutDate = athlete.lastWorkoutDate.trim().slice(0, 30);
    }

    const sanitizedAthlete = sanitizeForFirestore(cleanAthlete);
    await setDoc(doc(db, 'athletes', userId), sanitizedAthlete, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Admin-only helper: Updates the list of assigned training track/program IDs for a target member.
 * Includes required athlete fields so Firestore security rules (`isValidAthlete`) validate cleanly.
 */
export async function saveAthleteAssignedTracksToFirestore(
  targetAthlete: AthleteProfile,
  assignedTrackIds: string[]
): Promise<void> {
  if (!auth.currentUser) return;
  const email = (auth.currentUser.email || '').trim().toLowerCase();
  if (email !== 'risneraryan@gmail.com') {
    throw new Error('Only the administrator can assign programs to members.');
  }
  const targetUserId = targetAthlete.id;
  const path = `athletes/${targetUserId}`;
  try {
    const cleanIds = Array.from(
      new Set(
        assignedTrackIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim().slice(0, 100))
      )
    ).slice(0, 50);

    const payload = sanitizeForFirestore({
      id: targetUserId,
      userId: targetUserId,
      name: (targetAthlete.name || 'Service Member').slice(0, 100),
      email: (targetAthlete.email || '').slice(0, 150),
      experienceLevel: targetAthlete.experienceLevel || 'Intermediate',
      primaryGoal: targetAthlete.primaryGoal || 'Hybrid Athlete',
      assignedTrackIds: cleanIds,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'athletes', targetUserId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

/**
 * Saves or updates trial activation record in Firestore with merge protection
 * Includes required athlete fields so creating a new athlete doc satisfies isValidAthlete rules.
 */
export async function saveTrialActivationToFirestore(
  userId: string,
  trialActivation: any
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `athletes/${userId}`;
  try {
    const cleanTrial = sanitizeForFirestore(trialActivation);
    const email = (auth.currentUser.email || '').slice(0, 150);
    const defaultName = (auth.currentUser.displayName || email.split('@')[0] || 'Service Member').slice(0, 100);
    await setDoc(doc(db, 'athletes', userId), {
      id: userId,
      userId,
      name: defaultName,
      email,
      experienceLevel: 'Intermediate',
      primaryGoal: 'Hybrid Athlete',
      trialActivation: cleanTrial,
      trialState: cleanTrial,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes in real-time to the individual officer program uploaded specifically for this officer.
 * Ensures an officer sees ONLY their own program, and no other officer's data.
 */
export function subscribeToOfficerProgram(
  officerUserId: string,
  onProgram: (program: OfficerAssignedProgram | null) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onProgram(null);
    return () => {};
  }
  const path = 'officerPrograms';
  try {
    const q = query(
      collection(db, path),
      where('officerUserId', '==', officerUserId)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) {
          // Take the latest assigned program for this officer
          const docs = snapshot.docs.map((docSnap) => {
            const data = docSnap.data();
            return {
              id: docSnap.id,
              officerUserId: data.officerUserId,
              officerEmail: data.officerEmail || '',
              officerName: data.officerName || '',
              badgeNumber: data.badgeNumber || '',
              department: data.department || '',
              programTitle: data.programTitle || 'Individualized Mission Program',
              programSubtitle: data.programSubtitle || '',
              category: data.category || 'Tactical & Rucking',
              coachNotes: data.coachNotes || '',
              frequency: data.frequency || '4-5 Days / Week',
              estimatedDurationMinutes: data.estimatedDurationMinutes || 60,
              scheduleDays: data.scheduleDays || [],
              exercises: data.exercises || [],
              assignedByEmail: data.assignedByEmail || 'risnerathletics@gmail.com',
              assignedAt: data.assignedAt || '',
              createdAt: data.createdAt || '',
              updatedAt: data.updatedAt || '',
            } as OfficerAssignedProgram;
          });

          // Sort by assignedAt / createdAt descending
          docs.sort((a, b) => (b.assignedAt || b.createdAt || '').localeCompare(a.assignedAt || a.createdAt || ''));
          onProgram(docs[0]);
        } else {
          onProgram(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Subscribes to all assigned officer programs (for Coach AJ / Admin portal view)
 */
export function subscribeToAllOfficerPrograms(
  onPrograms: (programs: OfficerAssignedProgram[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onPrograms([]);
    return () => {};
  }
  const path = 'officerPrograms';
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const list: OfficerAssignedProgram[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            officerUserId: data.officerUserId,
            officerEmail: data.officerEmail || '',
            officerName: data.officerName || '',
            badgeNumber: data.badgeNumber || '',
            department: data.department || '',
            programTitle: data.programTitle || 'Assigned Mission Program',
            programSubtitle: data.programSubtitle || '',
            category: data.category || 'Tactical & Rucking',
            coachNotes: data.coachNotes || '',
            frequency: data.frequency || '',
            estimatedDurationMinutes: data.estimatedDurationMinutes || 60,
            scheduleDays: data.scheduleDays || [],
            exercises: data.exercises || [],
            assignedByEmail: data.assignedByEmail || '',
            assignedAt: data.assignedAt || '',
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          } as OfficerAssignedProgram);
        });

        list.sort((a, b) => (b.assignedAt || b.createdAt || '').localeCompare(a.assignedAt || a.createdAt || ''));
        onPrograms(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

/**
 * Subscribes to all registered athletes across the department (for Coach AJ / Admin to select an officer)
 */
export function subscribeToAllAthletes(
  onAthletes: (athletes: AthleteProfile[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onAthletes([]);
    return () => {};
  }
  const path = 'athletes';
  try {
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const list: AthleteProfile[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            name: data.name || 'Service Member',
            email: data.email || '',
            avatarColor: data.avatarColor || 'from-amber-600 to-slate-900',
            joinedDate: data.joinedDate || '',
            experienceLevel: data.experienceLevel || 'Intermediate',
            primaryGoal: data.primaryGoal || 'Tactical Conditioning & Pursuit',
            weightLbs: data.weightLbs || 185,
            restingHr: data.restingHr || 55,
            maxHr: data.maxHr || 190,
            notes: data.notes || '',
            questionnaire: data.questionnaire,
            weightHistory: data.weightHistory || [],
            recoveryHistory: data.recoveryHistory || [],
            lastRecoveryCheckIn: data.lastRecoveryCheckIn,
            assignedTrackIds: Array.isArray(data.assignedTrackIds)
              ? data.assignedTrackIds.filter((id: unknown): id is string => typeof id === 'string')
              : [],
            fitnessTestRecommendedTrackId:
              typeof data.fitnessTestRecommendedTrackId === 'string' && data.fitnessTestRecommendedTrackId.trim()
                ? data.fitnessTestRecommendedTrackId.trim()
                : undefined,
            totalSessions: typeof data.totalSessions === 'number' ? data.totalSessions : 0,
            currentRank: data.currentRank || 'Recruit',
            milestones: Array.isArray(data.milestones) ? data.milestones : [],
            monthlyDimeWarmups:
              data.monthlyDimeWarmups && typeof data.monthlyDimeWarmups === 'object'
                ? data.monthlyDimeWarmups
                : undefined,
            lastWorkoutDate: typeof data.lastWorkoutDate === 'string' ? data.lastWorkoutDate : undefined,
          });
        });
        onAthletes(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

/**
 * Uploads/saves an individualized officer program to Firestore specifically for that officer
 */
export async function saveOfficerProgramToFirestore(
  program: OfficerAssignedProgram
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `officerPrograms/${program.id}`;
  try {
    const cleanProgram: any = {
      id: program.id,
      officerUserId: program.officerUserId,
      officerEmail: (program.officerEmail || '').slice(0, 150),
      officerName: (program.officerName || '').slice(0, 100),
      badgeNumber: (program.badgeNumber || '').slice(0, 40),
      department: (program.department || '').slice(0, 120),
      programTitle: program.programTitle.slice(0, 150),
      programSubtitle: (program.programSubtitle || '').slice(0, 250),
      category: program.category || 'Tactical & Rucking',
      coachNotes: (program.coachNotes || '').slice(0, 3000),
      frequency: (program.frequency || '4 Days / Week').slice(0, 80),
      estimatedDurationMinutes: Math.max(0, Math.min(360, program.estimatedDurationMinutes || 60)),
      scheduleDays: program.scheduleDays || [],
      exercises: program.exercises || [],
      assignedByEmail: (program.assignedByEmail || 'risnerathletics@gmail.com').slice(0, 150),
      assignedAt: program.assignedAt || new Date().toISOString(),
      createdAt: program.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sanitized = sanitizeForFirestore(cleanProgram);
    await setDoc(doc(db, 'officerPrograms', program.id), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes an officer's assigned program from Firestore
 */
export async function deleteOfficerProgramFromFirestore(programId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `officerPrograms/${programId}`;
  try {
    await deleteDoc(doc(db, 'officerPrograms', programId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Persists a user's custom or AI-generated workout program to Firestore
 */
export async function saveCustomProgramToFirestore(
  program: WorkoutProgram,
  userId: string
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `customPrograms/${program.id}`;
  try {
    const cleanProgram = {
      id: program.id,
      userId,
      title: program.title.slice(0, 120),
      subtitle: (program.subtitle || '').slice(0, 200),
      category: program.category || 'Hybrid',
      frequency: (program.frequency || '4 Days / Week').slice(0, 80),
      estimatedDurationMinutes: Math.max(0, Math.min(360, program.estimatedDurationMinutes || 55)),
      description: (program.description || '').slice(0, 2000),
      exercises: (program.exercises || []).slice(0, 50),
      schedule: program.schedule || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sanitized = sanitizeForFirestore(cleanProgram);
    await setDoc(doc(db, 'customPrograms', program.id), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes to custom programs created by or saved for the authenticated user
 */
export function subscribeToUserCustomPrograms(
  userId: string,
  onPrograms: (programs: WorkoutProgram[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onPrograms([]);
    return () => {};
  }
  const path = 'customPrograms';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const list: WorkoutProgram[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            title: data.title,
            subtitle: data.subtitle || '',
            category: data.category || 'Hybrid',
            frequency: data.frequency || '4 Days / Week',
            estimatedDurationMinutes: data.estimatedDurationMinutes || 55,
            description: data.description || '',
            exercises: data.exercises || [],
            schedule: data.schedule || [],
          });
        });
        onPrograms(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

/**
 * Deletes a custom program from Firestore
 */
export async function deleteCustomProgramFromFirestore(programId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `customPrograms/${programId}`;
  try {
    await deleteDoc(doc(db, 'customPrograms', programId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes in real-time to custom programs & single workouts created by Coach Aryan Risner.
 * Regular signed-in users receive published items only (matching Firestore list rules).
 * Coach admin (risneraryan@gmail.com) receives both published and draft items.
 */
export function subscribeToCoachPublishedPrograms(
  isAdminUser: boolean,
  onPrograms: (programs: WorkoutProgram[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    onPrograms([]);
    return () => {};
  }
  const path = 'coachPrograms';
  try {
    const q = isAdminUser
      ? collection(db, path)
      : query(collection(db, path), where('isPublished', '==', true));

    return onSnapshot(
      q,
      (snapshot) => {
        const list: WorkoutProgram[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            title: data.title || 'Coach Custom Program',
            subtitle: data.subtitle || '',
            category: data.category || 'Hybrid',
            frequency: data.frequency || '4 Days / Week',
            estimatedDurationMinutes: data.estimatedDurationMinutes || 60,
            description: data.description || '',
            exercises: data.exercises || [],
            schedule: data.schedule || [],
            programKind: data.programKind || 'program',
            isCoachPublished: data.isCoachPublished !== false,
            isPublished: data.isPublished !== false,
            allowAiAdaptation: data.allowAiAdaptation !== false,
            createdByEmail: data.createdByEmail || 'risneraryan@gmail.com',
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          });
        });

        list.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
        onPrograms(list);
      },
      (error) => {
        console.warn('[Firebase] coachPrograms subscription notice:', error);
        onPrograms([]);
      }
    );
  } catch (error) {
    console.warn('[Firebase] Error creating coachPrograms subscription:', error);
    onPrograms([]);
    return () => {};
  }
}

/**
 * Saves or updates a Coach-authored shared custom program or single workout in Firestore.
 * Restricted strictly to risneraryan@gmail.com by security rules and client check.
 */
export async function saveCoachProgramToFirestore(
  program: WorkoutProgram
): Promise<void> {
  const effectiveUser = getEffectiveCurrentUser();
  const currentEmail = (effectiveUser?.email || '').trim().toLowerCase();
  if (currentEmail !== 'risneraryan@gmail.com') {
    throw new Error('Unauthorized: Only Coach AJ Risner may publish shared custom programs.');
  }
  if (!auth.currentUser) {
    return;
  }

  const cleanId = (program.id && program.id.trim().length > 0)
    ? program.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
    : `coach_prog_${Date.now()}`;
  const path = `coachPrograms/${cleanId}`;

  try {
    const cleanDoc = {
      id: cleanId,
      title: program.title.slice(0, 150),
      subtitle: (program.subtitle || '').slice(0, 300),
      category: program.category || 'Hybrid',
      programKind: program.programKind === 'single_workout' ? 'single_workout' : 'program',
      frequency: (program.frequency || '4 Days / Week').slice(0, 100),
      estimatedDurationMinutes: Math.max(5, Math.min(360, Number(program.estimatedDurationMinutes) || 60)),
      description: (program.description || '').slice(0, 5000),
      exercises: (program.exercises || []).slice(0, 100),
      schedule: (program.schedule || []).slice(0, 100),
      isPublished: program.isPublished !== false,
      isCoachPublished: true,
      allowAiAdaptation: program.allowAiAdaptation !== false,
      createdByEmail: 'risneraryan@gmail.com',
      createdAt: program.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sanitized = sanitizeForFirestore(cleanDoc);
    await setDoc(doc(db, 'coachPrograms', cleanId), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes a Coach-authored shared custom program or single workout from Firestore.
 */
export async function deleteCoachProgramFromFirestore(programId: string): Promise<void> {
  const effectiveUser = getEffectiveCurrentUser();
  const currentEmail = (effectiveUser?.email || '').trim().toLowerCase();
  if (currentEmail !== 'risneraryan@gmail.com') {
    throw new Error('Unauthorized: Only Coach AJ Risner may delete shared custom programs.');
  }
  if (!auth.currentUser) {
    return;
  }
  const path = `coachPrograms/${programId}`;
  try {
    await deleteDoc(doc(db, 'coachPrograms', programId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes in real-time to the authenticated user's PT Test Score records (AFT & General PFT).
 */
export function subscribeToUserPtTestLogs(
  userId: string,
  onRecords: (records: PtTestRecord[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    return () => {};
  }
  const path = 'ptTestLogs';
  try {
    const q = query(collection(db, path), where('userId', '==', userId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: PtTestRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            userId: data.userId,
            athleteId: data.athleteId || data.userId,
            testType: data.testType === 'general_pft' ? 'general_pft' : 'aft',
            standard: data.standard === 'general' ? 'general' : 'combat',
            sex: data.sex === 'female' ? 'female' : 'male',
            ageBracket: data.ageBracket || '22-26',
            date: data.date || new Date().toISOString().split('T')[0],
            tag: data.tag || 'mock',
            events: Array.isArray(data.events) ? data.events : [],
            totalScore: Number(data.totalScore) || 0,
            maxScore: Number(data.maxScore) || 500,
            passed: Boolean(data.passed),
            promotionPoints: data.promotionPoints !== undefined ? Number(data.promotionPoints) : undefined,
            notes: data.notes || '',
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          });
        });
        list.sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
        onRecords(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

export async function savePtTestLogToFirestore(
  record: PtTestRecord,
  userId: string
): Promise<void> {
  if (!auth.currentUser) return;
  const cleanId = (record.id && record.id.trim().length > 0)
    ? record.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
    : `pt_${Date.now()}`;
  const path = `ptTestLogs/${cleanId}`;

  try {
    const cleanDoc = {
      id: cleanId,
      userId,
      athleteId: (record.athleteId || userId).slice(0, 128),
      testType: record.testType === 'general_pft' ? 'general_pft' : 'aft',
      standard: record.standard === 'general' ? 'general' : 'combat',
      sex: record.sex === 'female' ? 'female' : 'male',
      ageBracket: (record.ageBracket || '22-26').slice(0, 20),
      date: (record.date || new Date().toISOString().split('T')[0]).slice(0, 20),
      tag: record.tag || 'mock',
      events: (record.events || []).slice(0, 10),
      totalScore: Math.max(0, Math.min(600, Math.round(Number(record.totalScore) || 0))),
      maxScore: Math.max(100, Math.min(600, Math.round(Number(record.maxScore) || 500))),
      passed: Boolean(record.passed),
      promotionPoints: record.promotionPoints !== undefined
        ? Math.max(0, Math.min(200, Math.round(Number(record.promotionPoints) || 0)))
        : 0,
      notes: (record.notes || '').slice(0, 1500),
      createdAt: record.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'ptTestLogs', cleanId), sanitizeForFirestore(cleanDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePtTestLogFromFirestore(testId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `ptTestLogs/${testId}`;
  try {
    await deleteDoc(doc(db, 'ptTestLogs', testId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes in real-time to the authenticated user's Ruck March logs in Firestore.
 */
export function subscribeToUserRuckLogs(
  userId: string,
  onLogs: (logs: RuckSessionLog[]) => void
): Unsubscribe {
  if (!auth.currentUser) {
    return () => {};
  }
  const path = 'ruckLogs';
  try {
    const q = query(collection(db, path), where('userId', '==', userId));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: RuckSessionLog[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            userId: data.userId,
            athleteId: data.athleteId || data.userId,
            title: data.title || 'Tactical Ruck March',
            date: data.date || new Date().toISOString().split('T')[0],
            distanceMiles: Number(data.distanceMiles) || 0,
            weightLbs: Number(data.weightLbs) || 0,
            durationMinutes: Number(data.durationMinutes) || 0,
            paceMinPerMile: Number(data.paceMinPerMile) || 0,
            workloadIndex: Number(data.workloadIndex) || 0,
            terrain: data.terrain || '',
            heartRateAvg: data.heartRateAvg !== undefined ? Number(data.heartRateAvg) : undefined,
            rpe: data.rpe !== undefined ? Number(data.rpe) : undefined,
            notes: data.notes || '',
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          });
        });
        list.sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
        onLogs(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return () => {};
  }
}

export async function saveRuckLogToFirestore(
  log: RuckSessionLog,
  userId: string
): Promise<void> {
  if (!auth.currentUser) return;
  const cleanId = (log.id && log.id.trim().length > 0)
    ? log.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
    : `ruck_${Date.now()}`;
  const path = `ruckLogs/${cleanId}`;

  try {
    const cleanDoc = {
      id: cleanId,
      userId,
      athleteId: (log.athleteId || userId).slice(0, 128),
      title: (log.title || 'Tactical Ruck March').slice(0, 200),
      date: (log.date || new Date().toISOString().split('T')[0]).slice(0, 20),
      distanceMiles: Math.max(0, Math.min(500, Number(log.distanceMiles) || 0)),
      weightLbs: Math.max(0, Math.min(500, Number(log.weightLbs) || 0)),
      durationMinutes: Math.max(0, Math.min(5000, Number(log.durationMinutes) || 0)),
      paceMinPerMile: Math.max(0, Math.min(300, Number(log.paceMinPerMile) || 0)),
      workloadIndex: Math.max(0, Math.min(100000, Math.round(Number(log.workloadIndex) || 0))),
      terrain: (log.terrain || 'Road / Garrison').slice(0, 100),
      rpe: Math.max(1, Math.min(10, Number(log.rpe) || 7)),
      notes: (log.notes || '').slice(0, 3000),
      createdAt: log.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'ruckLogs', cleanId), sanitizeForFirestore(cleanDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRuckLogFromFirestore(ruckId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `ruckLogs/${ruckId}`;
  try {
    await deleteDoc(doc(db, 'ruckLogs', ruckId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Deletes all user-owned Firestore documents when a member chooses to delete their account.
 * Strictly scoped to the authenticated user's own UID.
 */
export async function deleteAllUserDataFromFirestore(userId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== userId) return;

  const userScopedCollections: Array<{ name: string; field: 'userId' | 'user_id' }> = [
    { name: 'workoutLogs', field: 'userId' },
    { name: 'customPrograms', field: 'userId' },
    { name: 'ruckLogs', field: 'userId' },
    { name: 'ptTestLogs', field: 'userId' },
    { name: 'user_benchmarks_and_logs', field: 'user_id' },
  ];

  for (const col of userScopedCollections) {
    try {
      const snap = await getDocs(query(collection(db, col.name), where(col.field, '==', userId)));
      for (const d of snap.docs) {
        await deleteDoc(doc(db, col.name, d.id)).catch(() => {});
      }
    } catch (err) {
      console.warn(`[AccountDeletion] Cleanup note for ${col.name}:`, err);
    }
  }

  const directDocs: Array<[string, string]> = [
    ['athletes', userId],
    ['user_active_program', userId],
    ['user_master_profiles', userId],
  ];

  for (const [colName, docId] of directDocs) {
    try {
      await deleteDoc(doc(db, colName, docId));
    } catch (err) {
      console.warn(`[AccountDeletion] Cleanup note for ${colName}/${docId}:`, err);
    }
  }
}





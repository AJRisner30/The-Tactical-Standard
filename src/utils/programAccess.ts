import { AthleteProfile, ProgramKey } from '../types';
import { Track } from '../types/programFamilies';
import { TrainingTrack } from '../types/trainingTracks';
import { normalizeTrackId } from '../data/programTrackAdapter';

export const OWNER_ADMIN_EMAIL = 'risneraryan@gmail.com';

export function isOwnerAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_ADMIN_EMAIL;
}

export interface AssignableProgramOption {
  id: string;
  title: string;
  trackGroup: 'Military' | 'Law Enforcement' | 'General Fitness';
  subtitle: string;
}

export const ASSIGNABLE_BUILTIN_PROGRAMS: AssignableProgramOption[] = [
  {
    id: 'apex_protocol',
    title: '52-Week Tactical Readiness (Apex Protocol)',
    trackGroup: 'Military',
    subtitle: 'Full 52-week military strength, ruck & run protocol',
  },
  {
    id: 'tactical_hypertrophy',
    title: 'Tactical Hypertrophy (12-Week)',
    trackGroup: 'Military',
    subtitle: 'Combat armor muscle & strength build',
  },
  {
    id: 'hybrid_db',
    title: '12-Week Dumbbell Hybrid',
    trackGroup: 'Military',
    subtitle: 'Minimal-equipment 30-min hybrid conditioning',
  },
  {
    id: 'aft_protocol',
    title: 'AFT Combat Readiness (8-Week)',
    trackGroup: 'Military',
    subtitle: 'Army Fitness Test peaking & event mastery',
  },
  {
    id: 'universal_pat',
    title: 'Universal Military PT (8-Week)',
    trackGroup: 'Military',
    subtitle: 'AFT / PFT / CFT broad readiness protocol',
  },
  {
    id: 'military_prep',
    title: '8-Week Military Prep Strength',
    trackGroup: 'Military',
    subtitle: 'Foundational strength & aerobic base',
  },
  {
    id: 'military_cut',
    title: '12-Week Military Cut & Recomposition',
    trackGroup: 'Military',
    subtitle: 'Fat-loss conditioning with strength retention',
  },
  {
    id: 'law_enforcement_52',
    title: 'Law Enforcement 52-Week Readiness',
    trackGroup: 'Law Enforcement',
    subtitle: 'Pursuit speed, back health & shift resilience',
  },
  {
    id: 'hybrid_protocol',
    title: 'Hybrid Performance (General Fitness)',
    trackGroup: 'General Fitness',
    subtitle: 'Balanced strength & aerobic conditioning',
  },
  {
    id: 'physique_athlete_ppl',
    title: '12-Week Military Muscle',
    trackGroup: 'General Fitness',
    subtitle: '30-min busy-gym Push/Pull/Legs × 2 + non-consecutive cardio',
  },
];

/**
 * Returns the set of track/program IDs explicitly assigned to this athlete
 * (either assigned by Coach AJ or unlocked via completing their Fitness Test).
 * Never returns any unassigned default fallback.
 */
export function getAssignedProgramIdSet(athlete?: AthleteProfile | null): Set<string> {
  const ids = new Set<string>();
  if (!athlete) return ids;

  if (Array.isArray(athlete.assignedTrackIds)) {
    for (const raw of athlete.assignedTrackIds) {
      if (typeof raw === 'string' && raw.trim()) {
        const clean = raw.trim();
        ids.add(clean);
        if (!clean.startsWith('coach:') && clean !== 'tactical-readiness-52') {
          ids.add(normalizeTrackId(clean));
        }
      }
    }
  }

  if (
    typeof athlete.fitnessTestRecommendedTrackId === 'string' &&
    athlete.fitnessTestRecommendedTrackId.trim()
  ) {
    const clean = athlete.fitnessTestRecommendedTrackId.trim();
    ids.add(clean);
    if (!clean.startsWith('coach:')) {
      ids.add(normalizeTrackId(clean));
    }
  }

  const qRec = athlete.questionnaire?.recommendedProgramKey;
  if (typeof qRec === 'string' && qRec.trim() && qRec !== 'custom_ai') {
    const clean = qRec.trim();
    ids.add(clean);
    ids.add(normalizeTrackId(clean));
  }

  return ids;
}

/**
 * Determines whether a TrainingTrack in DashboardView / TrackSwitcherCarousel
 * is visible to the current user.
 * - Admin (risneraryan@gmail.com): ALL tracks open.
 * - Single-day Coach workouts (programKind === 'single_workout'): ALWAYS open to everyone.
 * - Non-admin users: ONLY tracks explicitly assigned to them (or activated from their Fitness Test),
 *   plus their own adapted custom program if derived from an assigned program.
 */
export function isTrackVisibleToAthlete(
  track: TrainingTrack,
  opts: {
    isAdmin: boolean;
    assignedIds: Set<string>;
    hasActiveCustomProgram?: boolean;
  }
): boolean {
  if (opts.isAdmin) return true;

  // Always show single-day workouts to everyone
  if (track.isCoachPublished && track.sourceProgram?.programKind === 'single_workout') {
    return true;
  }

  // Personal adapted program (only if active)
  if (track.id === 'custom_ai') {
    return Boolean(opts.hasActiveCustomProgram);
  }

  if (opts.assignedIds.has(track.id)) {
    return true;
  }

  if (track.linkedProgramKey && track.linkedProgramKey !== 'custom_ai') {
    if (
      opts.assignedIds.has(track.linkedProgramKey) ||
      opts.assignedIds.has(normalizeTrackId(track.linkedProgramKey))
    ) {
      // Do not leak law_enforcement_52 if only apex_protocol is assigned or vice versa
      if (track.id !== 'law_enforcement_52') {
        return true;
      }
    }
  }

  if (
    track.id === 'law_enforcement_52' &&
    (opts.assignedIds.has('law_enforcement_52') || opts.assignedIds.has('tactical-readiness-52'))
  ) {
    return true;
  }

  return false;
}

/**
 * Determines whether a ProgramFamily from programFamilies.json is visible.
 * - Admin: ALL families open.
 * - Non-admin: ONLY if explicitly assigned to them.
 */
export function isProgramFamilyVisibleToAthlete(
  familyId: string,
  masterTrack: Track,
  opts: {
    isAdmin: boolean;
    assignedIds: Set<string>;
  }
): boolean {
  if (opts.isAdmin) return true;
  if (opts.assignedIds.has(familyId)) return true;

  if (familyId === '52-week-readiness' || familyId === 'tactical-readiness-52') {
    if (masterTrack === 'law_enforcement' && opts.assignedIds.has('law_enforcement_52')) {
      return true;
    }
    if (masterTrack === 'military' && opts.assignedIds.has('apex_protocol')) {
      return true;
    }
    if (masterTrack === 'general' && opts.assignedIds.has('hybrid_protocol')) {
      return true;
    }
  }

  if (
    familyId === 'starter-strength-foundation' &&
    masterTrack === 'general' &&
    (opts.assignedIds.has('hybrid_protocol') || opts.assignedIds.has('physique_athlete_ppl'))
  ) {
    return true;
  }

  return false;
}

/**
 * Determines whether a built-in ProgramKey is visible inside the Adapt Program modal.
 */
export function isMasterProgramKeyVisibleToAthlete(
  programKey: ProgramKey,
  opts: {
    isAdmin: boolean;
    assignedIds: Set<string>;
  }
): boolean {
  if (opts.isAdmin) return true;
  return (
    opts.assignedIds.has(programKey) ||
    opts.assignedIds.has(normalizeTrackId(programKey))
  );
}

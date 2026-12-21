import { useMemo } from 'react';
import { useMasterProfile } from '../context/MasterProfileContext';
import {
  MILITARY_BRANCH_OPTIONS,
  MilitaryBranch,
  Track,
} from '../types/programFamilies';

export interface TrackSponsorConfig {
  id: string;
  name: string;
  code: string;
  url: string;
  tagline: string;
  ctaLabel: string;
  tracks: Track[];
}

export interface TrackBrandConfig {
  track: Track;
  trackLabel: string;
  memberLabel: string;
  tagline: string;
  badgeText: string;
  showMilitaryFitnessTestTab: boolean;
  showLawEnforcementSponsors: boolean;
  activeSponsors: TrackSponsorConfig[];
  branchLabel: string | null;
  branchShortLabel: string | null;
  branchTestName: string | null;
}

const ALL_SPONSORS: TrackSponsorConfig[] = [
  {
    id: '50-cal-labz-leo',
    name: '50 Cal Labz',
    code: 'PATROLREADY',
    url: 'https://50callabz.com/risner55',
    tagline: 'Official Law Enforcement Supplement Partner',
    ctaLabel: '50 Cal Labz · PATROLREADY',
    tracks: ['law_enforcement'],
  },
];

export function getTrackConfig(
  track: Track,
  militaryBranch?: MilitaryBranch
): TrackBrandConfig {
  const activeSponsors = ALL_SPONSORS.filter((s) => s.tracks.includes(track));
  const branchMeta =
    track === 'military'
      ? MILITARY_BRANCH_OPTIONS.find((b) => b.value === militaryBranch) ||
        MILITARY_BRANCH_OPTIONS[0]
      : null;

  if (track === 'law_enforcement') {
    return {
      track,
      trackLabel: 'Law Enforcement',
      memberLabel: 'Officer',
      tagline: 'Patrol Readiness, Shift Durability & Tactical Strength',
      badgeText: 'Law Enforcement Track',
      showMilitaryFitnessTestTab: false,
      showLawEnforcementSponsors: true,
      activeSponsors,
      branchLabel: null,
      branchShortLabel: null,
      branchTestName: null,
    };
  }

  if (track === 'military') {
    return {
      track,
      trackLabel: 'Military',
      memberLabel: 'Service Member',
      tagline: branchMeta
        ? `${branchMeta.label} Fitness Test Readiness & Operational Strength`
        : 'Combat Readiness, Load Carriage & Branch PT Standards',
      badgeText: branchMeta ? `${branchMeta.shortLabel} · Military Track` : 'Military Track',
      showMilitaryFitnessTestTab: true,
      showLawEnforcementSponsors: false,
      activeSponsors,
      branchLabel: branchMeta?.label || 'U.S. Army',
      branchShortLabel: branchMeta?.shortLabel || 'Army',
      branchTestName: branchMeta?.testName || 'Army Fitness Test (AFT / ACFT)',
    };
  }

  return {
    track: 'general',
    trackLabel: 'General Fitness',
    memberLabel: 'Athlete',
    tagline: 'Structured Strength, Work Capacity & Everyday Performance',
    badgeText: 'General Fitness Track',
    showMilitaryFitnessTestTab: false,
    showLawEnforcementSponsors: false,
    activeSponsors,
    branchLabel: null,
    branchShortLabel: null,
    branchTestName: null,
  };
}

/**
 * Lightweight config hook gating track-specific branding, sponsor blocks,
 * and military fitness test tab visibility strictly by active track.
 */
export function useTrackConfig(): TrackBrandConfig {
  const { profile } = useMasterProfile();
  return useMemo(
    () => getTrackConfig(profile.track, profile.militaryBranch),
    [profile.track, profile.militaryBranch]
  );
}

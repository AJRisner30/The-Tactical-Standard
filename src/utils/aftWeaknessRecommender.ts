import { ProgramKey } from '../types';
import { AftCalculationResult, GeneralPftResult } from './aftScoringEngine';

export type AftEventKey = 'mdl' | 'hrp' | 'sdc' | 'plk' | '2mr';

export type WeaknessSeverity = 'failing' | 'priority_gap' | 'moderate_gap' | 'polish';

export interface RankedAftEvent {
  key: AftEventKey;
  shortCode: string;
  label: string;
  rawDisplay: string;
  points: number;
  passed: boolean;
  pointsToMax: number;
  min60Target: string;
  max100Target: string;
  severity: WeaknessSeverity;
}

export interface AftWeaknessRecommendation {
  primaryWeakness: RankedAftEvent;
  secondaryWeakness: RankedAftEvent;
  strongestEvent: RankedAftEvent;
  rankedEvents: RankedAftEvent[];
  failingEvents: RankedAftEvent[];
  weaknessArchetype: string;
  archetypeSummary: string;
  primaryProgram: {
    programKey: ProgramKey;
    title: string;
    badge: string;
    durationLabel: string;
    rationale: string;
    actionPoints: string[];
  };
  alternativeProgram: {
    programKey: ProgramKey;
    title: string;
    badge: string;
    reason: string;
  };
  supplementarySplitSuggestion: {
    section: 'Chest' | 'Back' | 'Shoulders' | 'Legs' | 'Arms' | 'Core';
    workoutTitle: string;
    reason: string;
  };
}

const SHORT_CODES: Record<AftEventKey, string> = {
  mdl: 'MDL',
  hrp: 'HRP',
  sdc: 'SDC',
  plk: 'PLK',
  '2mr': '2MR',
};

function classifySeverity(points: number, passed: boolean): WeaknessSeverity {
  if (!passed || points < 60) return 'failing';
  if (points < 75) return 'priority_gap';
  if (points < 88) return 'moderate_gap';
  return 'polish';
}

function getSplitSuggestionForWeakness(
  weakKey: AftEventKey
): AftWeaknessRecommendation['supplementarySplitSuggestion'] {
  switch (weakKey) {
    case 'mdl':
      return {
        section: 'Back',
        workoutTitle: 'Back 1: Heavy Posterior Chain & Vertical Pull',
        reason: 'Features Trap Bar Deadlift (4×5 @ HARD effort) plus posterior chain reinforcement.',
      };
    case 'hrp':
      return {
        section: 'Chest',
        workoutTitle: 'Chest 2: Hypertrophy & TUT (or Chest 3: Metabolic Density)',
        reason: 'Builds pressing stamina, lockout durability, and Deficit/Close-Grip Push-Up capacity.',
      };
    case 'sdc':
      return {
        section: 'Legs',
        workoutTitle: 'Legs 3: Sled Power & Lower-Body Muscular Endurance',
        reason: 'Directly targets Heavy Sled Pushes (6×30s), Walking DB Lunges, and anaerobic leg clearance.',
      };
    case 'plk':
      return {
        section: 'Core',
        workoutTitle: 'Core 1: Heavy Anterior Bracing & Anti-Extension Strength',
        reason: 'Combines Ab Wheel Rollouts, Heavy RKC Front Planks, Weighted Dead Bugs, and Cable Crunches.',
      };
    case '2mr':
    default:
      return {
        section: 'Shoulders',
        workoutTitle: 'Shoulders 3 (includes 6×400m VO2 Max Repeats)',
        reason: 'Pairs upper-body trunk integration with 6×400m race-pace intervals to raise aerobic ceiling.',
      };
  }
}

/**
 * Analyzes a soldier's 5-event AFT breakdown and recommends the highest-leverage
 * training program from the Tactical Standard catalog specifically built around their weakness.
 */
export function recommendProgramFromAftResult(
  result: AftCalculationResult
): AftWeaknessRecommendation {
  const rankedEvents: RankedAftEvent[] = result.events
    .map((ev) => {
      const key = ev.key as AftEventKey;
      return {
        key,
        shortCode: SHORT_CODES[key] || ev.key.toUpperCase(),
        label: ev.label,
        rawDisplay: ev.rawDisplay,
        points: ev.points,
        passed: ev.passed,
        pointsToMax: ev.pointsToMax,
        min60Target: ev.min60Target,
        max100Target: ev.max100Target,
        severity: classifySeverity(ev.points, ev.passed),
      };
    })
    .sort((a, b) => a.points - b.points);

  const primaryWeakness = rankedEvents[0];
  const secondaryWeakness = rankedEvents[1];
  const strongestEvent = rankedEvents[rankedEvents.length - 1];
  const failingEvents = rankedEvents.filter((e) => !e.passed);
  const sub75Count = rankedEvents.filter((e) => e.points < 75).length;

  const byKey = new Map<AftEventKey, RankedAftEvent>();
  rankedEvents.forEach((e) => byKey.set(e.key, e));

  const mdlPts = byKey.get('mdl')?.points ?? 0;
  const hrpPts = byKey.get('hrp')?.points ?? 0;
  const sdcPts = byKey.get('sdc')?.points ?? 0;
  const plkPts = byKey.get('plk')?.points ?? 0;
  const runPts = byKey.get('2mr')?.points ?? 0;

  const spread = strongestEvent.points - primaryWeakness.points;
  const supplementarySplitSuggestion = getSplitSuggestionForWeakness(primaryWeakness.key);

  // Case 1: Multiple failing events (2+ events under 60 pts) or broad foundational deficit (<325 total)
  if (failingEvents.length >= 2 || result.totalScore < 325) {
    const isFoundationalCalisthenicsAndRun =
      (hrpPts < 65 || plkPts < 65) && runPts < 68 && result.totalScore < 310;

    if (isFoundationalCalisthenicsAndRun) {
      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Foundational Endurance & Pushing Deficit',
        archetypeSummary: `Multiple baseline bottlenecks (${failingEvents.length > 0 ? failingEvents.map((e) => e.shortCode).join(', ') : `${primaryWeakness.shortCode} & ${secondaryWeakness.shortCode}`}) point to needing structured aerobic base and push-up/core density before heavy peaking.`,
        primaryProgram: {
          programKey: 'military_prep',
          title: '8-Week Military Prep Program',
          badge: 'Foundation Rebuild · Push-Up Density + Time-Based Runs',
          durationLabel: '8 Weeks · 5–6 d/wk',
          rationale: `With ${primaryWeakness.label} at ${primaryWeakness.points} pts and a ${result.totalScore}/500 composite, your fastest score jump comes from rebuilding push-up volume, plank endurance, and continuous time-based running without early joint burnout.`,
          actionPoints: [
            'Day 2 Push-up Density (10 min: 5–8 reps every 30s) + Plank 3×60s rapidly raises HRP and PLK minimums.',
            'Progressive Easy (15–35 min), Interval (4–8 rounds), and Tempo/Long runs systematically pull your 2-Mile Run below passing and into the 80+ zone.',
            'Short 45–90s rest periods on lower/upper lifts build baseline military work capacity for the SDC.',
          ],
        },
        alternativeProgram: {
          programKey: 'aft_protocol',
          title: 'Army Fitness Test (AFT) 8-Week Program',
          badge: 'Direct 5-Event Peak',
          reason: 'Choose this instead if your official record AFT is within 8 weeks and you have full trap bar + sled access.',
        },
        supplementarySplitSuggestion,
      };
    }

    return {
      primaryWeakness,
      secondaryWeakness,
      strongestEvent,
      rankedEvents,
      failingEvents,
      weaknessArchetype: 'Multi-Event AFT Remediation',
      archetypeSummary: `${failingEvents.length} event${failingEvents.length === 1 ? '' : 's'} below the 60-pt cutoff (led by ${primaryWeakness.shortCode} at ${primaryWeakness.points} pts). You need direct event-specific rehearsal across all 5 AFT standards.`,
      primaryProgram: {
        programKey: 'aft_protocol',
        title: 'Army Fitness Test (AFT) 8-Week Program',
        badge: 'Direct 5-Event Remediation & Peak',
        durationLabel: '8 Weeks · 4 Two-Week Blocks',
        rationale: `With multiple events below benchmark—starting with ${primaryWeakness.label} (${primaryWeakness.points} pts) and ${secondaryWeakness.label} (${secondaryWeakness.points} pts)—the 8-Week AFT Program directly trains all five official events in sequence so no single event causes a test failure.`,
        actionPoints: [
          `Immediate priority: bring ${primaryWeakness.shortCode} (${primaryWeakness.rawDisplay}) above the ${primaryWeakness.min60Target} passing cutoff (+${Math.max(0, 60 - primaryWeakness.points)} pts minimum).`,
          'Structured 3RM Trap Bar Deadlift, HRP density, 250m Sprint-Drag-Carry legs, Plank holds, and 2-Mile pacing intervals.',
          'Includes Week 7 Dress Rehearsal and Week 8 50% Taper to maximize record-day score.',
        ],
      },
      alternativeProgram: {
        programKey: 'military_prep',
        title: '8-Week Military Prep Program',
        badge: 'Minimal-Equipment Foundation',
        reason: 'Best alternative if you only have a dumbbell/cable setup or need an accessible time-based run ramp.',
      },
      supplementarySplitSuggestion,
    };
  }

  // Case 2: Elite / Balanced High Performer (445+ total and all events >= 82 pts)
  if (result.totalScore >= 445 && primaryWeakness.points >= 82 && spread <= 16) {
    return {
      primaryWeakness,
      secondaryWeakness,
      strongestEvent,
      rankedEvents,
      failingEvents,
      weaknessArchetype: 'Elite Balanced Profile — Ceiling Expansion',
      archetypeSummary: `All 5 events are at ${primaryWeakness.points}+ pts (${result.totalScore}/500 total). Your highest point-gain leverage is tightening ${primaryWeakness.shortCode} (+${primaryWeakness.pointsToMax} pts available) while building year-round combat capacity.`,
      primaryProgram: {
        programKey: 'apex_protocol',
        title: '52-Week Military Combat Fitness',
        badge: 'Annual Peak · All-Domain Combat Engine',
        durationLabel: '52 Weeks · 4 Quarters',
        rationale: `You already exceed Combat MOS standards across the board. The 52-Week Military Combat Fitness system layers heavy compound strength, track sprints, tempo runs, and progressive tactical rucks to close the final ${primaryWeakness.pointsToMax}-point gap on ${primaryWeakness.label} without peaking too early.`,
        actionPoints: [
          `Target ${primaryWeakness.shortCode} (${primaryWeakness.rawDisplay} → ${primaryWeakness.max100Target}) as your primary progression benchmark this quarter.`,
          'Built-in 4th-week 40% deloads keep your CNS fresh while pushing strength and 2-mile speed simultaneously.',
          'Add 1 targeted Off-Program split session only on high-readiness weeks if extra event volume is needed.',
        ],
      },
      alternativeProgram: {
        programKey: 'aft_protocol',
        title: 'Army Fitness Test (AFT) 8-Week Program',
        badge: '8-Week 500-Pt Peaking Block',
        reason: 'Switch to this 8 weeks before your promotion board or record test to chase a 480–500 peak.',
      },
      supplementarySplitSuggestion,
    };
  }

  // Case 3: Body-weight relative strength drag (MDL is strong >= 82, while HRP, PLK, and 2MR are all trailing)
  if (
    mdlPts >= 82 &&
    hrpPts <= mdlPts - 14 &&
    runPts <= mdlPts - 14 &&
    (primaryWeakness.key === 'hrp' || primaryWeakness.key === '2mr' || primaryWeakness.key === 'plk') &&
    result.totalScore >= 340 &&
    sub75Count >= 2 &&
    hrpPts < 75 &&
    runPts < 75
  ) {
    return {
      primaryWeakness,
      secondaryWeakness,
      strongestEvent,
      rankedEvents,
      failingEvents,
      weaknessArchetype: 'Power-to-Weight & Engine Bottleneck',
      archetypeSummary: `Your 3RM Deadlift (${mdlPts} pts) is a major strength, while relative-bodyweight events (${primaryWeakness.shortCode} ${primaryWeakness.points} pts, ${secondaryWeakness.shortCode} ${secondaryWeakness.points} pts) are holding back your total.`,
      primaryProgram: {
        programKey: 'hybrid_protocol',
        title: '12-Week Hybrid Protocol',
        badge: 'Dual-Engine · 2MR & Work Capacity Expansion',
        durationLabel: '12 Weeks · 3 Phases',
        rationale: `Because your raw hinge strength (${mdlPts} pts) is already ahead of your aerobic engine (${runPts} pts) and muscular stamina (${hrpPts} pts), the 12-Week Hybrid Protocol preserves your deadlift while dramatically expanding Zone 2 base, tempo thresholds, and anaerobic run repeats.`,
        actionPoints: [
          `Prioritize every Zone 2, tempo, and interval run to drive your 2MR (${byKey.get('2mr')?.rawDisplay}) toward ${byKey.get('2mr')?.max100Target}.`,
          'Maintain heavy barbell compounds at MOD–HARD effort so MDL stays locked above 85+ pts without stealing leg recovery from runs.',
          'Track weekly body composition and push-up density to improve strength-to-bodyweight ratio.',
        ],
      },
      alternativeProgram: {
        programKey: 'military_cut',
        title: '12-Week Military Cut & Recomposition (DB + Cable)',
        badge: 'Lean Mass & Power-to-Weight Cut',
        reason: 'Strong alternative if dropping excess bodyweight (300–500 kcal deficit + 30s rest + daily 3-rd Ab Finisher) will immediately boost HRP, Plank, and 2MR.',
      },
      supplementarySplitSuggestion,
    };
  }

  // Case 4: Event-Specific Primary Weakness Routing
  switch (primaryWeakness.key) {
    case 'mdl': {
      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Posterior Chain & Maximal Strength Bottleneck (MDL)',
        archetypeSummary: `3RM Deadlift (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is your lowest event—leaving ${primaryWeakness.pointsToMax} pts on the table compared to ${strongestEvent.shortCode} (${strongestEvent.points} pts).`,
        primaryProgram: {
          programKey: 'tactical_hypertrophy',
          title: '12-Week Tactical Bodybuilding',
          badge: 'Heavy Hinge Strength & Armor Hypertrophy',
          durationLabel: '12 Weeks · 3 Phases',
          rationale: `Your 3RM Deadlift (${primaryWeakness.rawDisplay}, ${primaryWeakness.points} pts) is your biggest point-gain opportunity. Tactical Bodybuilding progresses from Armor & Base (8–10 reps) into Power-Building (5–6 heavy reps) and Peak Velocity (3–5 reps), directly adding leg drive, hip-hinge strength, and back armor needed to jump your MDL by 40–80+ lbs.`,
          actionPoints: [
            `Build toward the ${primaryWeakness.points < 60 ? `60-pt passing target (${primaryWeakness.min60Target})` : `100-pt ceiling (${primaryWeakness.max100Target})`} via Phase 2 & 3 heavy lower/hinge progressions.`,
            'Double progression (+10 lbs lower / +5 lbs upper) and scheduled Weeks 4, 8, and 12 deloads prevent lower-back burnout.',
            'Day 3 IMT speed/agility and Day 6 rucking keep your SDC and 2MR sharp while your deadlift climbs.',
          ],
        },
        alternativeProgram: {
          programKey: 'aft_protocol',
          title: 'Army Fitness Test (AFT) 8-Week Program',
          badge: '8-Week 3RM Trap Bar Peak',
          reason: 'Choose this instead if your record AFT is within 8 weeks and you want dedicated 80–90% 3RM Hex Bar peaking blocks.',
        },
        supplementarySplitSuggestion,
      };
    }

    case '2mr': {
      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Aerobic Engine & Threshold Bottleneck (2MR)',
        archetypeSummary: `2-Mile Run (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is your lowest event—leaving ${primaryWeakness.pointsToMax} pts on the table while your strength events average ${Math.round((mdlPts + hrpPts) / 2)} pts.`,
        primaryProgram: {
          programKey: 'hybrid_protocol',
          title: '12-Week Hybrid Protocol',
          badge: 'Strength + Aerobic & Threshold Run Engine',
          durationLabel: '12 Weeks · 3 Phases',
          rationale: `Your 2-Mile Run (${primaryWeakness.rawDisplay}, ${primaryWeakness.points} pts) is the primary drag on your composite score. The 12-Week Hybrid Protocol pairs structured Zone 2 base runs, threshold tempo blocks, and track intervals with barbell strength so you drop 1:30–3:00+ off your 2MR without sacrificing your deadlift.`,
          actionPoints: [
            `Close the ${primaryWeakness.pointsToMax}-point gap toward ${primaryWeakness.max100Target} by hitting both Zone 2 aerobic volume and weekly threshold intervals.`,
            'Keep easy runs genuinely conversational (EASY / Zone 2) so your legs recover for heavy lower-body strength days.',
            'Track 400m/800m repeat splits each phase to lock in your target 2-mile race pace.',
          ],
        },
        alternativeProgram: {
          programKey: 'military_prep',
          title: '8-Week Military Prep Program',
          badge: 'Time-Based Run Ramp (Easy · Interval · Tempo)',
          reason: 'Best alternative if you prefer time-based effort running progressions (15–55 min) or have minimal gym equipment.',
        },
        supplementarySplitSuggestion,
      };
    }

    case 'sdc': {
      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Anaerobic Work Capacity & Carry Speed Bottleneck (SDC)',
        archetypeSummary: `250m Sprint-Drag-Carry (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is your lowest event—indicating a gap in lactic tolerance, sled drive, grip-under-fatigue, or transition speed.`,
        primaryProgram: {
          programKey: 'aft_protocol',
          title: 'Army Fitness Test (AFT) 8-Week Program',
          badge: 'Direct 250m SDC Mechanics & Lactic Peak',
          durationLabel: '8 Weeks · 4 Two-Week Blocks',
          rationale: `The Sprint-Drag-Carry (${primaryWeakness.rawDisplay}, ${primaryWeakness.points} pts) is a highly specific anaerobic event combining 90-lb backward sled drags, lateral shuffles, 40-lb kettlebell carries, and 50m shuttles. The 8-Week AFT Program dedicates Day 3 every week to exact SDC mechanics and lactic clearance while peaking all 4 other events.`,
          actionPoints: [
            `Shave seconds off ${primaryWeakness.rawDisplay} toward ${primaryWeakness.max100Target} by drilling low-hip sled drives and crisp 180° shuttle turns.`,
            'Builds forearm grip endurance and quad lactate tolerance so your legs stay alive heading into the Plank and 2MR.',
            'Week 7 full-sequence Dress Rehearsal lets you dial in exact pacing before Record Day.',
          ],
        },
        alternativeProgram: {
          programKey: 'apex_protocol',
          title: '52-Week Military Combat Fitness',
          badge: 'Long-Term Sprint, Carry & Combat Conditioning',
          reason: 'Best alternative if your test is >8 weeks out and you want year-round track sprints, heavy carries, and combat conditioning.',
        },
        supplementarySplitSuggestion,
      };
    }

    case 'hrp': {
      const preferPrep = hrpPts < 68 || runPts < 75;
      if (preferPrep) {
        return {
          primaryWeakness,
          secondaryWeakness,
          strongestEvent,
          rankedEvents,
          failingEvents,
          weaknessArchetype: 'Upper-Body Pushing Endurance Bottleneck (HRP)',
          archetypeSummary: `Hand-Release Push-Ups (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is your weakest event—leaving ${primaryWeakness.pointsToMax} pts available via structured push-up density and pressing stamina.`,
          primaryProgram: {
            programKey: 'military_prep',
            title: '8-Week Military Prep Program',
            badge: 'Push-Up Density + Time-Based Running',
            durationLabel: '8 Weeks · 5–6 d/wk',
            rationale: `At ${primaryWeakness.rawDisplay} (${primaryWeakness.points} pts), your highest-leverage fix is structured high-frequency push-up volume. The 8-Week Military Prep Program hits push-up stamina twice weekly with Day 1 5×(max reps - 2) plus Day 2's dedicated 10-minute Push-up Density block (5–8 reps every 30s) alongside progressive running.`,
            actionPoints: [
              `Drive HRP reps from ${primaryWeakness.rawDisplay} toward ${primaryWeakness.max100Target} using strict chest-to-deck resets and controlled tempo.`,
              'Day 1 Cable Chest Press + Fly and Day 4 Pull/Carry strengthen your shoulder stabilizers so form holds through minute 2.',
              'Progressive Easy, Interval, and Tempo/Long runs keep your 2-Mile Run climbing alongside upper-body volume.',
            ],
          },
          alternativeProgram: {
            programKey: 'universal_pat',
            title: 'General Military PFT & Selection (8-Week)',
            badge: 'High-Volume Calisthenics & Upper Endurance',
            reason: 'Great alternative if you have a full gym and want cadence push-ups paired with strict pull-ups and shuttle runs.',
          },
          supplementarySplitSuggestion,
        };
      }

      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Upper-Body Muscular Endurance Bottleneck (HRP)',
        archetypeSummary: `Hand-Release Push-Ups (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is trailing your other events (${strongestEvent.shortCode} at ${strongestEvent.points} pts). You need high-rep pressing stamina and shoulder-girdle endurance.`,
        primaryProgram: {
          programKey: 'universal_pat',
          title: 'General Military PFT & Selection (8-Week)',
          badge: 'Calisthenics Stamina · Cadence Push-Ups & Pull-Ups',
          durationLabel: '8 Weeks · 5 d/wk',
          rationale: `Your other events are already solid, making Hand-Release Push-Ups (${primaryWeakness.rawDisplay}, ${primaryWeakness.points} pts) the fastest way to add 15–30+ points. The 8-Week PFT & Selection protocol specializes in cadence push-ups, upper-body muscular endurance, core stability, and timed run pacing.`,
          actionPoints: [
            `Build repeatable 2-minute pressing cadence from ${primaryWeakness.rawDisplay} toward ${primaryWeakness.max100Target} without early triceps failure.`,
            'Balances pressing density with pull-ups and upper-back work to protect anterior shoulders during high-rep phases.',
            'Maintains strong 1.5–3 mile running speed and carry work capacity.',
          ],
        },
        alternativeProgram: {
          programKey: 'military_prep',
          title: '8-Week Military Prep Program',
          badge: 'Dedicated 10-Min Push-Up Density Block',
          reason: 'Choose this if you want twice-weekly dedicated push-up density work with minimal dumbbell/cable equipment.',
        },
        supplementarySplitSuggestion,
      };
    }

    case 'plk':
    default: {
      return {
        primaryWeakness,
        secondaryWeakness,
        strongestEvent,
        rankedEvents,
        failingEvents,
        weaknessArchetype: 'Anterior Core Bracing & Isometric Stamina Bottleneck (PLK)',
        archetypeSummary: `Forearm Plank (${primaryWeakness.rawDisplay} · ${primaryWeakness.points} pts) is your lowest event—leaving ${primaryWeakness.pointsToMax} easy, high-ROI points on the table.`,
        primaryProgram: {
          programKey: 'universal_pat',
          title: 'General Military PFT & Selection (8-Week)',
          badge: 'Core Isometric Endurance & Calisthenics Stamina',
          durationLabel: '8 Weeks · 5 d/wk',
          rationale: `Forearm Plank (${primaryWeakness.rawDisplay}, ${primaryWeakness.points} pts) is one of the fastest AFT events to raise—often +20 to +30 points in 6–8 weeks. The 8-Week PFT & Selection program integrates progressive isometric core stability, anti-extension bracing, calisthenics stamina, and timed runs.`,
          actionPoints: [
            `Progress your isometric brace from ${primaryWeakness.rawDisplay} toward the ${primaryWeakness.max100Target} max by practicing posterior pelvic tilt and steady nasal breathing.`,
            'Pair core endurance sessions with heavy suitcase carries and anti-extension rollouts so your trunk stays rigid after the SDC.',
            'Use the Off-Program Core 1 split (Heavy Anterior Bracing) once a week for accelerated plank gains.',
          ],
        },
        alternativeProgram: {
          programKey: 'military_cut',
          title: '12-Week Military Cut & Recomposition (DB + Cable)',
          badge: 'Mandatory 3-Rd Ab Finisher Every Session',
          reason: 'Great alternative if you want high-frequency core conditioning (3-round Ab Finisher after all 5 weekly workouts) while leaning out.',
        },
        supplementarySplitSuggestion,
      };
    }
  }
}

export interface GeneralPftWeaknessRecommendation {
  primaryWeaknessLabel: string;
  primaryWeaknessPoints: number;
  pointsToMax: number;
  programKey: ProgramKey;
  programTitle: string;
  badge: string;
  rationale: string;
  actionPoints: string[];
}

export function recommendProgramFromGeneralPft(
  result: GeneralPftResult
): GeneralPftWeaknessRecommendation {
  const sorted = [...result.events].sort((a, b) => a.points - b.points);
  const weakest = sorted[0];

  if (weakest.key === '3mr') {
    return {
      primaryWeaknessLabel: weakest.label,
      primaryWeaknessPoints: weakest.points,
      pointsToMax: weakest.pointsToMax,
      programKey: 'hybrid_protocol',
      programTitle: '12-Week Hybrid Protocol',
      badge: 'Aerobic Base & 3-Mile Threshold Engine',
      rationale: `Your 3-Mile Run (${weakest.rawDisplay}, ${weakest.points} pts) is your biggest point bottleneck. The 12-Week Hybrid Protocol combines Zone 2 base mileage, tempo runs, and anaerobic repeats while maintaining upper-body pulling strength.`,
      actionPoints: [
        `Target ${weakest.max100Target} via progressive Zone 2 + threshold pacing.`,
        'Preserve strict pull-up strength with 2–3 weekly vertical pulling blocks.',
      ],
    };
  }

  return {
    primaryWeaknessLabel: weakest.label,
    primaryWeaknessPoints: weakest.points,
    pointsToMax: weakest.pointsToMax,
    programKey: 'universal_pat',
    programTitle: 'General Military PFT & Selection (8-Week)',
    badge: 'Pull-Ups, Plank & 3-Mile PFT Peak',
    rationale: `${weakest.label} (${weakest.rawDisplay}, ${weakest.points} pts) is your highest-leverage event. The 8-Week PFT & Selection program directly targets strict dead-hang pull-ups, isometric plank stamina, and 1.5–3 mile pacing.`,
    actionPoints: [
      `Attack ${weakest.label} (${weakest.rawDisplay} → ${weakest.max100Target}) with dedicated weekly calisthenics and core density blocks.`,
      'Pair with progressive tempo and shuttle sessions to lock in a 1st Class (235+) score.',
    ],
  };
}

export type LessonModule =
  | 'Aircraft Fundamentals'
  | 'Engine Systems'
  | 'Flight Instruments'
  | 'Navigation'
  | 'Radar & Airspace'
  | 'Stealth Systems'
  | 'Landing Operations'
  | 'Advanced Flight';

export type TutorialActionType =
  | 'MANUAL_NEXT'
  | 'THROTTLE_UP'
  | 'PITCH_INPUT'
  | 'OPEN_RADAR_MFD'
  | 'DETECT_CONTACT'
  | 'TOGGLE_STEALTH'
  | 'REACH_ALTITUDE'
  | 'SAFE_LANDING';

export interface TutorialStepDef {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly hint: string;
  readonly action: TutorialActionType;
  readonly targetAltitudeFt?: number;
  readonly highlightSelector?: string;
}

export interface LessonDefinition {
  readonly id: string;
  readonly number: number;
  readonly module: LessonModule;
  readonly title: string;
  readonly difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  readonly description: string;
  readonly steps: readonly TutorialStepDef[];
}

export const FLIGHT_SCHOOL_LESSONS: readonly LessonDefinition[] = [
  {
    id: 'lesson-01-intro',
    number: 1,
    module: 'Aircraft Fundamentals',
    title: 'Introduction to FX-01 Wraith',
    difficulty: 'BEGINNER',
    description: 'Overview of cockpit HUD, MFD pages, and simulation controls.',
    steps: [
      { id: 'l1-s1', title: 'Meet the FX-01 Wraith', body: 'Welcome to Flight School 2.0. The Glass Cockpit HUD shows airspeed, attitude, altitude, heading, and propulsion status live.', hint: 'Press Next to inspect controls.', action: 'MANUAL_NEXT', highlightSelector: '.hud-pfd' },
      { id: 'l1-s2', title: 'Multifunction Display', body: 'Use keys 1–5 (or M) to switch between Flight Director, Navigation, Engine, Radar, and Aircraft Status.', hint: 'Press Next to complete Lesson 01.', action: 'MANUAL_NEXT', highlightSelector: '.flyby-mfd' },
    ],
  },
  {
    id: 'lesson-02-controls',
    number: 2,
    module: 'Aircraft Fundamentals',
    title: 'Basic Flight Controls',
    difficulty: 'BEGINNER',
    description: 'Hands-on check of pitch (W/S), roll (A/D), and yaw (Q/E).',
    steps: [
      { id: 'l2-s1', title: 'Primary axes', body: 'W/S controls pitch, A/D controls roll, and Q/E controls yaw. Hold a pitch input briefly to continue.', hint: 'Press W or S.', action: 'PITCH_INPUT' },
      { id: 'l2-s2', title: 'Smooth control inputs', body: 'The FX-01 responds continuously while keys are held. Small, smooth inputs keep the jet stable.', hint: 'Press Next to finish.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-03-throttle',
    number: 3,
    module: 'Engine Systems',
    title: 'Throttle and Engine Spool',
    difficulty: 'BEGINNER',
    description: 'Understand throttle demand vs. gradual engine spool.',
    steps: [
      { id: 'l3-s1', title: 'Increase throttle', body: 'Throttle changes engine demand; the spool bar lags slightly behind like a turbine.', hint: 'Hold Shift or ↑ until throttle exceeds 25%.', action: 'THROTTLE_UP', highlightSelector: '.sys-propulsion' },
    ],
  },
  {
    id: 'lesson-04-afterburner',
    number: 4,
    module: 'Engine Systems',
    title: 'Afterburner',
    difficulty: 'INTERMEDIATE',
    description: 'Manual hold-to-use afterburner activation and fuel trade-offs.',
    steps: [
      { id: 'l4-s1', title: 'Manual AB engagement', body: 'Hold B while throttle is at or above 92% and fuel remains. Releasing B shuts the afterburner down immediately.', hint: 'Press Next when ready.', action: 'MANUAL_NEXT', highlightSelector: '.sys-ab-row' },
    ],
  },
  {
    id: 'lesson-05-pfd',
    number: 5,
    module: 'Flight Instruments',
    title: 'Understanding the PFD',
    difficulty: 'BEGINNER',
    description: 'Read airspeed, Mach, altitude, VSI, heading, and artificial horizon.',
    steps: [
      { id: 'l5-s1', title: 'Speed, altitude & attitude', body: 'Left tape: airspeed (KT) and Mach. Center: artificial horizon. Right tape: altitude (FT), AGL, and vertical speed (FPM).', hint: 'Press Next to finish.', action: 'MANUAL_NEXT', highlightSelector: '.hud-pfd' },
    ],
  },
  {
    id: 'lesson-06-stability',
    number: 6,
    module: 'Flight Instruments',
    title: 'Flight Stability',
    difficulty: 'INTERMEDIATE',
    description: 'Climb and stabilize smoothly at target altitude.',
    steps: [
      { id: 'l6-s1', title: 'Climb to 800 ft', body: 'Accelerate smoothly, rotate gently, and climb above 800 ft MSL.', hint: 'Climb above 800 ft.', action: 'REACH_ALTITUDE', targetAltitudeFt: 800 },
    ],
  },
  {
    id: 'lesson-07-nav-display',
    number: 7,
    module: 'Navigation',
    title: 'Navigation Display',
    difficulty: 'INTERMEDIATE',
    description: 'Read heading, waypoints, bearing, distance, and ETA.',
    steps: [
      { id: 'l7-s1', title: 'Moving map orientation', body: 'Press 2 to open the NAV page on the MFD. It plots your sortie route, active waypoint bearing, distance in NM, and ETA.', hint: 'Press Next after viewing NAV.', action: 'MANUAL_NEXT', highlightSelector: '.flyby-mfd' },
    ],
  },
  {
    id: 'lesson-08-wp-nav',
    number: 8,
    module: 'Navigation',
    title: 'Waypoint Navigation',
    difficulty: 'INTERMEDIATE',
    description: 'Cycle and follow active route waypoints with the N key.',
    steps: [
      { id: 'l8-s1', title: 'Waypoint sequencing', body: 'Press N to cycle the active waypoint. Follow the Flight Director cues on the FLT page to intercept the bearing.', hint: 'Press Next to complete.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-09-radar-fund',
    number: 9,
    module: 'Radar & Airspace',
    title: 'Radar Fundamentals',
    difficulty: 'INTERMEDIATE',
    description: 'Open the tactical radar display and learn HDG-UP / NORTH-UP.',
    steps: [
      { id: 'l9-s1', title: 'Open Radar MFD', body: 'Press 4 to view the tactical radar scope. Use R to cycle range (2/5/10/20 NM) and H to switch HDG-UP / NORTH-UP.', hint: 'Select Radar page (key 4).', action: 'OPEN_RADAR_MFD', highlightSelector: '.flyby-radar' },
    ],
  },
  {
    id: 'lesson-10-tracking-ai',
    number: 10,
    module: 'Radar & Airspace',
    title: 'Tracking AI Aircraft',
    difficulty: 'INTERMEDIATE',
    description: 'Acquire a real live AI aircraft contact on the radar display.',
    steps: [
      { id: 'l10-s1', title: 'Detect live traffic', body: 'Wait for a live AI aircraft contact to enter your ownship radar envelope (green dot = strong, amber diamond = weak).', hint: 'Open Radar (4) and adjust range (R) until 1+ contact is detected.', action: 'DETECT_CONTACT', highlightSelector: '.flyby-radar' },
    ],
  },
  {
    id: 'lesson-11-traffic-aware',
    number: 11,
    module: 'Radar & Airspace',
    title: 'Traffic Awareness',
    difficulty: 'INTERMEDIATE',
    description: 'Understand proximity alerts vs. ownship radar detection.',
    steps: [
      { id: 'l11-s1', title: 'Separate systems', body: 'Ownship radar detects contacts by range and signature. Traffic Awareness independently triggers ADVISORY/CAUTION/WARNING alerts when aircraft pass close.', hint: 'Press Next to finish.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-12-stealth',
    number: 12,
    module: 'Stealth Systems',
    title: 'Stealth Fundamentals',
    difficulty: 'INTERMEDIATE',
    description: 'Toggle fictional stealth mode and observe opposing sensor impact.',
    steps: [
      { id: 'l12-s1', title: 'Activate stealth mode', body: 'Press G to toggle STEALTH mode. Notice your signature drops while your own radar range stays unchanged; opposing sensors detect you at shorter range, though never zero.', hint: 'Press G to toggle stealth.', action: 'TOGGLE_STEALTH', highlightSelector: '[data-el="stealth-pill"]' },
    ],
  },
  {
    id: 'lesson-13-runway-landing',
    number: 13,
    module: 'Landing Operations',
    title: 'Runway Landing',
    difficulty: 'INTERMEDIATE',
    description: 'Align, flare, and land smoothly on a land-based airfield runway.',
    steps: [
      { id: 'l13-s1', title: 'Approach & touchdown', body: 'AUREL Main Airbase (8000, -4000) offers a 2,200 m runway. Aim for gentle descent rate (< 3.5 m/s) for a SMOOTH or FIRM grading.', hint: 'Press Next after review.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-14-carrier-landing',
    number: 14,
    module: 'Landing Operations',
    title: 'Carrier Landing',
    difficulty: 'ADVANCED',
    description: 'Recover safely onto the CVX-01 ATLAS flight deck.',
    steps: [
      { id: 'l14-s1', title: 'Deck recovery', body: 'Align along the CVX-01 deck centerline at (0, 0), maintain upright attitude, and touch down softly to engage rollout braking.', hint: 'Press Next after review.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-15-formation',
    number: 15,
    module: 'Advanced Flight',
    title: 'Formation Flying',
    difficulty: 'ADVANCED',
    description: 'Observe AI PAIR and VIC3 flights holding local-frame offsets.',
    steps: [
      { id: 'l15-s1', title: 'Lead & wingman slots', body: 'ATLAS-1/2 fly a PAIR formation and ORION-1/2/3 fly a VIC3 formation. Wingmen hold offsets in the leader’s local heading frame.', hint: 'Press Next to complete.', action: 'MANUAL_NEXT' },
    ],
  },
  {
    id: 'lesson-16-weather-prep',
    number: 16,
    module: 'Advanced Flight',
    title: 'Weather & Turbulence (Roadmap)',
    difficulty: 'ADVANCED',
    description: 'Placeholder lesson prepared for the future dynamic weather system.',
    steps: [
      { id: 'l16-s1', title: 'Upcoming feature', body: 'Dynamic wind shear and turbulence physics are planned for a future update. Current flights operate in calm standard atmosphere.', hint: 'Press Next to close.', action: 'MANUAL_NEXT' },
    ],
  },
];

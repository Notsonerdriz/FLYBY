import type { MfdPage } from '../avionics/DisplayState';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { RadarFrame } from '../radar/RadarModel';
import type { StealthState } from '../stealth/StealthSystem';
import { METERS_TO_FEET } from '../ui/hudModel';
import {
  FLIGHT_SCHOOL_LESSONS,
  type LessonDefinition,
  type TutorialStepDef,
} from './LessonDefinition';

export interface TutorialInputSnapshot {
  readonly telemetry: QaTelemetrySnapshot;
  readonly radarFrame: RadarFrame | null;
  readonly stealth: StealthState;
  readonly activeMfdPage: MfdPage;
  readonly pitchPressed: boolean;
}

/**
 * Reusable action-driven tutorial engine.
 * Advances only when the required player action or telemetry condition is met
 * (or when the user explicitly clicks Next/Skip).
 */
export class TutorialController {
  private readonly lessons: readonly LessonDefinition[];
  private activeLesson: LessonDefinition | null = null;
  private stepIndex = 0;
  private paused = false;
  private completed = false;
  private initialStealthMode: StealthState['mode'] | null = null;

  constructor(lessons: readonly LessonDefinition[] = FLIGHT_SCHOOL_LESSONS) {
    this.lessons = lessons;
  }

  getLessons(): readonly LessonDefinition[] {
    return this.lessons;
  }

  getActiveLesson(): LessonDefinition | null {
    return this.activeLesson;
  }

  getStepIndex(): number {
    return this.stepIndex;
  }

  getCurrentStep(): TutorialStepDef | null {
    if (!this.activeLesson) return null;
    return this.activeLesson.steps[this.stepIndex] ?? null;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isCompleted(): boolean {
    return this.completed;
  }

  startLesson(lessonId: string, stealthMode?: StealthState['mode']): boolean {
    const found = this.lessons.find((l) => l.id === lessonId);
    if (!found) return false;
    this.activeLesson = found;
    this.stepIndex = 0;
    this.paused = false;
    this.completed = false;
    this.initialStealthMode = stealthMode ?? null;
    return true;
  }

  togglePause(): void {
    this.paused = !this.paused;
  }

  retryLesson(stealthMode?: StealthState['mode']): void {
    if (!this.activeLesson) return;
    this.stepIndex = 0;
    this.paused = false;
    this.completed = false;
    this.initialStealthMode = stealthMode ?? null;
  }

  exitLesson(): void {
    this.activeLesson = null;
    this.stepIndex = 0;
    this.paused = false;
    this.completed = false;
  }

  nextStep(): boolean {
    if (!this.activeLesson) return false;
    if (this.stepIndex + 1 >= this.activeLesson.steps.length) {
      this.completed = true;
      return true;
    }
    this.stepIndex += 1;
    return false;
  }

  /**
   * Evaluates live player actions & telemetry against the current step.
   * Returns `true` when the lesson finishes on this update.
   */
  evaluate(input: TutorialInputSnapshot): boolean {
    if (!this.activeLesson || this.paused || this.completed) return false;
    const step = this.getCurrentStep();
    if (!step) return false;

    if (this.initialStealthMode === null) {
      this.initialStealthMode = input.stealth.mode;
    }

    let satisfied = false;
    switch (step.action) {
      case 'MANUAL_NEXT':
        satisfied = false;
        break;
      case 'THROTTLE_UP':
        satisfied = input.telemetry.throttle >= 0.25;
        break;
      case 'PITCH_INPUT':
        satisfied = input.pitchPressed;
        break;
      case 'OPEN_RADAR_MFD':
        satisfied = input.activeMfdPage === 'RADAR';
        break;
      case 'DETECT_CONTACT':
        satisfied = (input.radarFrame?.detectedCount ?? 0) >= 1;
        break;
      case 'TOGGLE_STEALTH':
        satisfied =
          this.initialStealthMode !== null &&
          input.stealth.mode !== this.initialStealthMode;
        break;
      case 'REACH_ALTITUDE':
        satisfied = input.telemetry.altitude * METERS_TO_FEET >= (step.targetAltitudeFt ?? 800);
        break;
      case 'SAFE_LANDING':
        satisfied = input.telemetry.grounded && !input.telemetry.waterContact;
        break;
    }

    if (satisfied) {
      return this.nextStep();
    }
    return false;
  }
}

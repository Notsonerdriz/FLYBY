import type {
  MissionDebriefData,
  MissionDefinition,
  MissionObjectiveProgress,
  MissionState,
} from '../missions/MissionDefinition';
import {
  renderDebriefTelemetryChartSvg,
  type FlightSample,
} from '../missions/FlightRecorder';
import type { LessonDefinition, TutorialStepDef } from '../flight-school/LessonDefinition';
import type { PilotProfileData, PilotRank } from '../progression/PilotProfile';

export interface MissionPanelCallbacks {
  readonly onSelectAndStartMission: (missionId: string) => void;
  readonly onRetryMission: () => void;
  readonly onAbortMission: () => void;
  readonly onStartLesson: (lessonId: string) => void;
  readonly onNextStep: () => void;
  readonly onRetryLesson: () => void;
  readonly onTogglePauseLesson: () => void;
  readonly onExitLesson: () => void;
}

export class MissionPanel {
  private readonly root: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly trackerEl: HTMLElement;
  private readonly lessonBannerEl: HTMLElement;
  private readonly profileEl: HTMLElement;
  private readonly tabMissions: HTMLButtonElement;
  private readonly tabSchool: HTMLButtonElement;

  private activeTab: 'MISSIONS' | 'SCHOOL' = 'MISSIONS';
  private open = false;
  private missions: readonly MissionDefinition[] = [];
  private lessons: readonly LessonDefinition[] = [];
  private profile: PilotProfileData | null = null;
  private rank: PilotRank = 'CADET';
  private debrief: MissionDebriefData | null = null;
  private debriefSamples: readonly FlightSample[] = [];
  private highlightedEl: Element | null = null;

  constructor(
    container: HTMLElement,
    private readonly callbacks: MissionPanelCallbacks,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'flyby-mission-root';
    this.root.innerHTML = `
      <div class="mission-quick-btns" aria-label="Operations shortcuts">
        <button type="button" data-open-tab="MISSIONS">MISSIONS</button>
        <button type="button" data-open-tab="SCHOOL">SCHOOL</button>
      </div>
      <div class="mission-tracker" data-tracker hidden></div>
      <div class="lesson-banner" data-lesson-banner hidden></div>
      <section class="mission-overlay" data-overlay hidden aria-label="Mission and Flight School Terminal">
        <header class="mission-header">
          <div>
            <span class="mission-eyebrow">FLYBY / OPERATIONS TERMINAL</span>
            <h2 data-profile>CADET · 0 XP</h2>
          </div>
          <div class="mission-tabs">
            <button type="button" data-tab="MISSIONS" class="is-active">MISSIONS (F2)</button>
            <button type="button" data-tab="SCHOOL">FLIGHT SCHOOL (F3)</button>
            <button type="button" data-close aria-label="Close">×</button>
          </div>
        </header>
        <div class="mission-body" data-body></div>
      </section>
    `;

    container.appendChild(this.root);

    this.overlay = this.root.querySelector('[data-overlay]')!;
    this.bodyEl = this.root.querySelector('[data-body]')!;
    this.trackerEl = this.root.querySelector('[data-tracker]')!;
    this.lessonBannerEl = this.root.querySelector('[data-lesson-banner]')!;
    this.profileEl = this.root.querySelector('[data-profile]')!;
    this.tabMissions = this.root.querySelector('[data-tab="MISSIONS"]')!;
    this.tabSchool = this.root.querySelector('[data-tab="SCHOOL"]')!;

    this.root.addEventListener('click', this.handleClick);
  }

  setCatalog(
    missions: readonly MissionDefinition[],
    lessons: readonly LessonDefinition[],
  ): void {
    this.missions = missions;
    this.lessons = lessons;
  }

  setProfile(profile: PilotProfileData, rank: PilotRank): void {
    this.profile = profile;
    this.rank = rank;
    this.profileEl.textContent = `${rank} · ${profile.xp} XP · ${profile.completedMissions.length}M / ${profile.completedLessons.length}L`;
  }

  isOpen(): boolean {
    return this.open;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) {
      this.close();
    }
  }

  openTab(tab: 'MISSIONS' | 'SCHOOL'): void {
    this.debrief = null;
    this.activeTab = tab;
    this.open = true;
    this.overlay.hidden = false;
    this.tabMissions.classList.toggle('is-active', tab === 'MISSIONS');
    this.tabSchool.classList.toggle('is-active', tab === 'SCHOOL');
    this.renderBody();
  }

  toggle(tab: 'MISSIONS' | 'SCHOOL'): void {
    if (this.open && this.activeTab === tab) {
      this.close();
      return;
    }
    this.openTab(tab);
  }

  showDebrief(
    debrief: MissionDebriefData,
    samples: readonly FlightSample[] = [],
  ): void {
    this.debrief = debrief;
    this.debriefSamples = samples;
    this.activeTab = 'MISSIONS';
    this.open = true;
    this.overlay.hidden = false;
    this.tabMissions.classList.add('is-active');
    this.tabSchool.classList.remove('is-active');
    this.renderDebrief(debrief);
  }

  close(): void {
    this.open = false;
    this.overlay.hidden = true;
  }

  updateActiveMission(
    state: MissionState,
    title: string | null,
    objectives: readonly MissionObjectiveProgress[],
  ): void {
    if (state !== 'ACTIVE' || !title) {
      this.trackerEl.hidden = true;
      return;
    }
    this.trackerEl.hidden = false;
    const activeIndex = objectives.findIndex((o) => !o.completed);
    const doneCount = objectives.filter((o) => o.completed).length;

    const rows = objectives
      .map((obj, idx) => {
        const isCurrent = idx === activeIndex;
        const icon = obj.completed ? '✓' : isCurrent ? '▸' : '○';
        const cls = obj.completed
          ? 'is-done'
          : isCurrent
            ? 'is-current'
            : 'is-pending';
        const badge = obj.completed
          ? 'DONE'
          : isCurrent
            ? obj.progressText
            : '';
        return `<li class="${cls}"><i>${icon}</i><span>${obj.def.description}</span><b>${badge}</b></li>`;
      })
      .join('');

    const html = `
      <div class="tracker-head">
        <strong>${title}</strong>
        <span>${doneCount}/${objectives.length}</span>
      </div>
      <ul class="tracker-list">${rows}</ul>
      <div class="tracker-actions">
        <button type="button" data-tracker-action="retry">RETRY</button>
        <button type="button" data-tracker-action="abort">ABORT</button>
      </div>
    `;
    if (this.trackerEl.innerHTML !== html) {
      this.trackerEl.innerHTML = html;
    }
  }

  updateActiveLesson(
    lesson: LessonDefinition | null,
    step: TutorialStepDef | null,
    stepIndex: number,
    paused: boolean,
  ): void {
    if (!lesson || !step) {
      this.lessonBannerEl.hidden = true;
      this.setHighlight(null);
      return;
    }
    this.setHighlight(step.highlightSelector ?? null);
    this.lessonBannerEl.hidden = false;
    const html = `
      <div class="lesson-banner-head">
        <strong>L${String(lesson.number).padStart(2, '0')} · ${step.title}</strong>
        <span>${stepIndex + 1}/${lesson.steps.length}${paused ? ' · PAUSED' : ''}</span>
      </div>
      <p>${step.body}</p>
      <small>HINT: ${step.hint}</small>
      <div class="lesson-banner-actions">
        <button type="button" data-lesson-action="next">Next</button>
        <button type="button" data-lesson-action="pause">${paused ? 'Resume' : 'Pause'}</button>
        <button type="button" data-lesson-action="retry">Retry</button>
        <button type="button" data-lesson-action="exit">Exit</button>
      </div>
    `;
    if (this.lessonBannerEl.innerHTML !== html) {
      this.lessonBannerEl.innerHTML = html;
    }
  }

  dispose(): void {
    this.setHighlight(null);
    this.root.removeEventListener('click', this.handleClick);
    this.root.remove();
  }

  private setHighlight(selector: string | null): void {
    if (this.highlightedEl) {
      this.highlightedEl.classList.remove('flyby-tutorial-highlight');
      this.highlightedEl = null;
    }
    if (!selector) return;
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add('flyby-tutorial-highlight');
      this.highlightedEl = el;
    }
  }

  private renderBody(): void {
    if (this.activeTab === 'MISSIONS') {
      if (this.debrief) {
        this.renderDebrief(this.debrief);
        return;
      }
      this.bodyEl.innerHTML = this.missions
        .map((m) => {
          const done = this.profile?.completedMissions.includes(m.id) ?? false;
          const spawnLoc = m.startLocation ?? m.startAirfieldId ?? 'carrier';
          const spawnLabel =
            spawnLoc === 'carrier'
              ? 'START: CVX-01 CARRIER DECK'
              : `START: ${spawnLoc.toUpperCase()} RWY 36`;
          const checklist = m.objectives
            .map((o, i) => `<li>${i + 1}. ${o.description}</li>`)
            .join('');
          return `
            <div class="mission-card${done ? ' is-done' : ''}">
              <div class="mission-card-top">
                <span>${m.code} · ${m.difficulty} · ${spawnLabel}</span>
                <b>${done ? 'COMPLETED' : 'READY'}</b>
              </div>
              <h3>${m.title}</h3>
              <p>${m.briefing}</p>
              <ol class="mission-preview-list">${checklist}</ol>
              <button type="button" data-start-mission="${m.id}">START MISSION</button>
            </div>
          `;
        })
        .join('');
    } else {
      this.bodyEl.innerHTML = this.lessons
        .map((l) => {
          const done = this.profile?.completedLessons.includes(l.id) ?? false;
          return `
            <div class="lesson-row${done ? ' is-done' : ''}">
              <div>
                <span>L${String(l.number).padStart(2, '0')} · ${l.module} · ${l.difficulty}</span>
                <strong>${l.title}</strong>
                <small>${l.description}</small>
              </div>
              <button type="button" data-start-lesson="${l.id}">${done ? 'REPLAY' : 'START'}</button>
            </div>
          `;
        })
        .join('');
    }
  }

  private renderDebrief(d: MissionDebriefData): void {
    this.bodyEl.innerHTML = `
      <div class="debrief-card">
        <div class="mission-card-top">
          <span>DEBRIEF · ${d.result}</span>
          <b>GRADE ${d.grade} · ${d.score} PTS</b>
        </div>
        <h3>${d.missionTitle}</h3>
        <div class="debrief-grid">
          <div><span>TIME</span><b>${Math.round(d.flightTimeS)} s</b></div>
          <div><span>MAX ALT</span><b>${Math.round(d.maxAltitudeFt).toLocaleString('en-US')} FT</b></div>
          <div><span>MAX SPD</span><b>${Math.round(d.maxSpeedKt)} KT</b></div>
          <div><span>MAX MACH</span><b>M ${d.maxMach.toFixed(2)}</b></div>
          <div><span>FUEL USED</span><b>${Math.round(d.fuelConsumedKg)} KG</b></div>
          <div><span>LANDING</span><b>${d.landingQuality}</b></div>
          <div><span>OBJECTIVES</span><b>${d.objectivesCompleted} / ${d.objectivesTotal}</b></div>
          <div><span>RANK</span><b>${this.rank}</b></div>
        </div>
        ${renderDebriefTelemetryChartSvg(this.debriefSamples)}
        <div class="debrief-actions">
          <button type="button" data-debrief-retry>RETRY</button>
          <button type="button" data-debrief-back>MISSIONS</button>
        </div>
      </div>
    `;
  }

  private handleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const openBtn = target.closest<HTMLElement>('[data-open-tab]');
    if (openBtn?.dataset.openTab) {
      this.toggle(openBtn.dataset.openTab as 'MISSIONS' | 'SCHOOL');
      return;
    }
    if (target.closest('[data-close]')) {
      this.close();
      return;
    }
    const tabBtn = target.closest<HTMLElement>('[data-tab]');
    if (tabBtn) {
      this.debrief = null;
      this.activeTab = tabBtn.dataset.tab as 'MISSIONS' | 'SCHOOL';
      this.tabMissions.classList.toggle('is-active', this.activeTab === 'MISSIONS');
      this.tabSchool.classList.toggle('is-active', this.activeTab === 'SCHOOL');
      this.renderBody();
      return;
    }
    const startM = target.closest<HTMLElement>('[data-start-mission]');
    if (startM?.dataset.startMission) {
      this.debrief = null;
      this.callbacks.onSelectAndStartMission(startM.dataset.startMission);
      this.close();
      return;
    }
    const startL = target.closest<HTMLElement>('[data-start-lesson]');
    if (startL?.dataset.startLesson) {
      this.callbacks.onStartLesson(startL.dataset.startLesson);
      this.close();
      return;
    }
    const tAction = target.closest<HTMLElement>('[data-tracker-action]')?.dataset.trackerAction;
    if (tAction === 'retry') {
      this.callbacks.onRetryMission();
      return;
    }
    if (tAction === 'abort') {
      this.callbacks.onAbortMission();
      return;
    }
    if (target.closest('[data-debrief-retry]')) {
      this.debrief = null;
      this.callbacks.onRetryMission();
      this.close();
      return;
    }
    if (target.closest('[data-debrief-back]')) {
      this.debrief = null;
      this.callbacks.onAbortMission();
      this.renderBody();
      return;
    }
    const lAction = target.closest<HTMLElement>('[data-lesson-action]')?.dataset.lessonAction;
    if (lAction === 'next') this.callbacks.onNextStep();
    else if (lAction === 'pause') this.callbacks.onTogglePauseLesson();
    else if (lAction === 'retry') this.callbacks.onRetryLesson();
    else if (lAction === 'exit') this.callbacks.onExitLesson();
  };
}

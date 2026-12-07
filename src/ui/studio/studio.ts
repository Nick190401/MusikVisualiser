import type { AudioFrame } from '../../audio/analysis';
import { History } from '../../scene/history';
import { serializeScene, snapshotScene, type Scene } from '../../scene/scene';
import type { AppContext } from '../context';
import { button, h, icon, iconButton, uid } from '../dom';
import { AdvancedPanel } from '../panel';
import { AdjustStep } from './adjustStep';
import { ExportStep, type ExportHooks } from './exportStep';
import { goalInfo, nextLabel, nextStep, STEPS, stepLabel, type Goal, type StepId } from './goals';
import { HelpDialog } from './help';
import { LookStep } from './lookStep';
import { StartStep } from './startStep';

/** One state of the undo history: the scene and the background picture that went with it. */
interface Moment {
  readonly scene: Scene;
  readonly background: ImageBitmap | null;
  readonly backgroundName: string | null;
  readonly look: string | null;
}

/** Edits within this time (a slider being dragged) become one step of the history. */
const SETTLE_MS = 500;

function intro(step: StepId, goal: Goal, advanced: boolean): string {
  switch (step) {
    case 'start':
      return 'Wähle, was du erstellen möchtest, und woher der Ton kommt.';
    case 'look':
      return 'Such dir einen fertigen Look aus. Anpassen kannst du ihn danach.';
    case 'adjust':
      return advanced ? 'Jeder Regler: Ebenen, Szene und Audio-Analyse.' : 'Farben, Hintergrund und Bewegung. Jede Änderung zeigt die Vorschau sofort.';
    case 'finish': {
      const finish = goalInfo(goal).finish;
      if (finish === 'live') return 'Starte die Show im Vollbild.';
      if (finish === 'canvas') return 'Länge und Stelle wählen, dann wird die Schleife berechnet.';
      return 'Qualität und Bereich wählen, dann wird das Video berechnet.';
    }
  }
}

/**
 * The studio around the preview: the step bar with undo, redo and help on top, and the panel
 * of the current step with "Zurück" and "Weiter" at its foot.
 */
export class Studio {
  readonly header: HTMLElement;
  readonly panel: HTMLElement;
  readonly start: StartStep;
  readonly look: LookStep;
  readonly adjust: AdjustStep;
  readonly finish: ExportStep;
  private readonly advanced: AdvancedPanel;
  private readonly help = new HelpDialog();
  private current: StepId = 'start';
  private readonly visited = new Set<StepId>(['start']);
  /** Whether something was made for this goal (the last step's mark). */
  private exported = false;
  private goal: Goal;
  private busy = false;

  private readonly nav = new Map<StepId, HTMLButtonElement>();
  private readonly count = h('p', { class: 'step-count' });
  private readonly heading: HTMLHeadingElement;
  private readonly intro = h('p', { class: 'step-intro' });
  private readonly body = h('div', { class: 'step-body' });
  private readonly footer: HTMLElement;
  private readonly back: HTMLButtonElement;
  private readonly forward: HTMLButtonElement;
  private readonly forwardLabel = h('span', {});
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly announcer = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });

  private readonly history: History<Moment>;
  private recordTimer = 0;
  private restoring = false;

  constructor(
    private readonly app: AppContext,
    hooks: ExportHooks,
  ) {
    this.goal = app.settings.goal;
    this.start = new StartStep(app);
    this.look = new LookStep(app);
    this.adjust = new AdjustStep(app, () => this.showAdvanced(true));
    this.advanced = new AdvancedPanel(app, () => this.showAdvanced(false));
    this.finish = new ExportStep(app, {
      ...hooks,
      onStart: () => {
        this.setBusy(true);
        hooks.onStart();
      },
      onEnd: (finished) => {
        this.setBusy(false);
        if (finished) this.exported = true;
        this.updateNav();
        hooks.onEnd(finished);
      },
    });

    const list = h('ol', {});
    for (const step of STEPS) {
      const item = button([], () => this.goTo(step), { class: 'step-link' });
      this.nav.set(step, item);
      list.append(h('li', {}, item));
    }
    this.undoButton = iconButton('undo', 'Rückgängig (Strg+Z)', () => this.undo());
    this.redoButton = iconButton('redo', 'Wiederholen (Strg+Umschalt+Z)', () => this.redo());
    this.header = h(
      'header',
      { class: 'studio-head' },
      h('h1', { class: 'brand' }, 'Musik-Visualizer'),
      h('nav', { class: 'step-nav', 'aria-label': 'Schritte' }, list),
      h('div', { class: 'head-actions' }, this.undoButton, this.redoButton, iconButton('help', 'Hilfe und Tastenkürzel', () => this.help.open())),
      this.announcer,
    );

    const headingId = uid('step-heading');
    this.heading = h('h2', { class: 'step-heading', id: headingId, tabindex: -1 });
    this.back = button([icon('arrowLeft'), 'Zurück'], () => this.goBy(-1), { class: 'btn step-back' });
    this.forward = button([this.forwardLabel, icon('arrowRight')], () => this.goBy(1), { class: 'btn btn-primary step-forward' });
    this.footer = h('div', { class: 'step-footer' }, this.back, this.forward);
    this.panel = h(
      'aside',
      { class: 'step-panel', 'aria-labelledby': headingId },
      h('div', { class: 'step-head' }, this.count, this.heading, this.intro),
      this.body,
      this.footer,
    );

    this.history = new History(this.moment());
    app.store.addEventListener('change', (event) => {
      const kind = (event as CustomEvent).detail;
      if (kind !== 'view' && !this.restoring) {
        clearTimeout(this.recordTimer);
        this.recordTimer = window.setTimeout(() => this.record(), SETTLE_MS);
        this.syncHistory();
      }
      if (kind === 'structure') this.updateNav();
    });
    const refreshFinish = () => {
      this.updateNav();
      if (this.current === 'finish' && !this.finish.busy) void this.finish.render();
    };
    app.engine.addEventListener('change', refreshFinish);
    app.cover.addEventListener('change', refreshFinish);
    this.syncHistory();
    this.render();
  }

  get step(): StepId {
    return this.current;
  }

  /** Shows a step; the heading takes the focus so screen readers announce it. */
  goTo(step: StepId, focus = true): void {
    if (this.busy) return;
    const { settings } = this.app;
    if (!settings.panel) {
      settings.panel = true;
      this.app.settingsChanged();
    }
    this.current = step;
    this.visited.add(step);
    this.render();
    if (focus) this.heading.focus({ preventScroll: true });
  }

  private goBy(direction: 1 | -1): void {
    const next = direction > 0 ? nextStep(this.current) : (STEPS[STEPS.indexOf(this.current) - 1] ?? null);
    if (next) this.goTo(next);
  }

  /** Call after settings changed (goal, panel): labels follow without rebuilding the step. */
  update(): void {
    if (this.app.settings.goal !== this.goal) {
      this.goal = this.app.settings.goal;
      this.exported = false;
    }
    this.updateNav();
    this.updateHead();
  }

  updateMeters(frame: AudioFrame): void {
    if (this.current === 'adjust' && this.app.settings.advanced) this.advanced.updateMeters(frame);
  }

  private showAdvanced(on: boolean): void {
    this.app.settings.advanced = on;
    this.app.settingsChanged();
    this.render();
    const target = on ? this.panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') : this.panel.querySelector<HTMLElement>('.advanced-button');
    target?.focus();
  }

  private render(): void {
    const { settings } = this.app;
    let content: HTMLElement;
    switch (this.current) {
      case 'start':
        this.start.render();
        content = this.start.element;
        break;
      case 'look':
        this.look.onShow();
        content = this.look.element;
        break;
      case 'adjust':
        if (settings.advanced) {
          // The editors only rebuild on 'view' or 'structure'; the simple controls changed values meanwhile.
          this.app.store.changed('view');
          content = this.advanced.element;
        } else {
          this.adjust.render();
          content = this.adjust.element;
        }
        break;
      case 'finish':
        void this.finish.render();
        content = this.finish.element;
        break;
    }
    if (this.body.firstElementChild !== content) this.body.replaceChildren(content);
    this.body.scrollTop = 0;
    this.updateHead();
    this.updateNav();
  }

  private updateHead(): void {
    const { goal, advanced } = this.app.settings;
    const index = STEPS.indexOf(this.current);
    const name = stepLabel(this.current, goal);
    this.count.textContent = `Schritt ${index + 1} von ${STEPS.length}`;
    this.heading.textContent = this.current === 'adjust' && advanced ? 'Alle Einstellungen' : name;
    this.intro.textContent = intro(this.current, goal, advanced);
    this.back.hidden = index === 0;
    const next = nextLabel(this.current, goal);
    this.forward.hidden = next === null;
    this.forwardLabel.textContent = next ?? '';
    this.footer.hidden = index === 0 && next === null;
    document.title = `${name} · Musik-Visualizer`;
  }

  private done(step: StepId): boolean {
    switch (step) {
      case 'start':
        return this.start.done;
      case 'look':
        return this.look.done;
      case 'adjust':
        // Seen, and moved on to the end at least once.
        return this.visited.has('adjust') && this.visited.has('finish');
      case 'finish':
        return this.exported;
    }
  }

  private updateNav(): void {
    const { goal } = this.app.settings;
    STEPS.forEach((step, index) => {
      const item = this.nav.get(step);
      if (!item) return;
      const done = this.done(step);
      const name = stepLabel(step, goal);
      item.replaceChildren(
        h('span', { class: 'step-num', 'aria-hidden': 'true' }, done ? icon('check') : String(index + 1)),
        h('span', { class: 'step-name' }, name, done ? h('span', { class: 'sr-only' }, ' (erledigt)') : null),
      );
      item.classList.toggle('done', done);
      if (step === this.current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      item.title = `Schritt ${index + 1}: ${name}`;
    });
  }

  /** While a video is made, everything but the export itself rests. */
  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.header.inert = busy;
    this.footer.inert = busy;
  }

  // ---------- Undo history ----------

  private moment(): Moment {
    const { store, assets } = this.app;
    return { scene: snapshotScene(store.scene), background: assets.background, backgroundName: assets.backgroundName, look: this.look.current };
  }

  private same(a: Moment, b: Moment): boolean {
    return a.background === b.background && JSON.stringify(serializeScene(a.scene)) === JSON.stringify(serializeScene(b.scene));
  }

  private record(): void {
    clearTimeout(this.recordTimer);
    this.recordTimer = 0;
    const next = this.moment();
    if (!this.same(this.history.present, next)) this.history.record(next);
    this.syncHistory();
  }

  undo(): void {
    if (this.busy) return;
    // A change still settling is recorded first, so undo takes it back.
    if (this.recordTimer) this.record();
    const moment = this.history.undo();
    if (moment) this.restore(moment, 'Rückgängig gemacht.');
  }

  redo(): void {
    if (this.busy) return;
    if (this.recordTimer) this.record();
    const moment = this.history.redo();
    if (moment) this.restore(moment, 'Wiederhergestellt.');
  }

  private restore(moment: Moment, message: string): void {
    const { store, assets } = this.app;
    this.restoring = true;
    try {
      assets.background = moment.background;
      assets.backgroundName = moment.backgroundName;
      this.look.current = moment.look;
      // A copy, so later edits in place leave the recorded state alone.
      store.replace(snapshotScene(moment.scene));
    } finally {
      this.restoring = false;
    }
    if (this.current === 'look') this.look.render();
    this.syncHistory();
    this.announcer.textContent = message;
  }

  private syncHistory(): void {
    this.undoButton.disabled = !this.history.canUndo && this.recordTimer === 0;
    this.redoButton.disabled = !this.history.canRedo || this.recordTimer !== 0;
  }
}

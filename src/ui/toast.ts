import { h, icon } from './dom';

export interface ToastOptions {
  readonly kind?: 'info' | 'error';
  readonly action?: { readonly label: string; readonly run: () => void };
  readonly duration?: number;
}

const MAX_TOASTS = 3;

/** Status messages in a polite live region; errors say "Fehler" in text, not only in color. */
export class Toaster {
  readonly element = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });

  show(message: string, options: ToastOptions = {}): void {
    const kind = options.kind ?? 'info';
    const toast = h(
      'div',
      { class: `toast toast-${kind}` },
      kind === 'error' ? h('strong', {}, 'Fehler: ') : null,
      h('span', { class: 'toast-text' }, message),
    );
    let timer = 0;
    let remaining = options.duration ?? (options.action || kind === 'error' ? 9000 : 5000);
    let since = 0;
    let running = false;
    let hovered = false;
    let focused = false;
    const dismiss = () => {
      clearTimeout(timer);
      toast.remove();
    };
    // The message waits while it is pointed at or focused, so there is time to read and act.
    const sync = () => {
      const hold = hovered || focused;
      if (hold && running) {
        clearTimeout(timer);
        remaining = Math.max(2000, remaining - (performance.now() - since));
        running = false;
      } else if (!hold && !running) {
        since = performance.now();
        timer = window.setTimeout(dismiss, remaining);
        running = true;
      }
    };
    toast.addEventListener('pointerenter', () => {
      hovered = true;
      sync();
    });
    toast.addEventListener('pointerleave', () => {
      hovered = false;
      sync();
    });
    toast.addEventListener('focusin', () => {
      focused = true;
      sync();
    });
    toast.addEventListener('focusout', (event) => {
      focused = toast.contains(event.relatedTarget as Node | null);
      sync();
    });
    if (options.action) {
      const { label, run } = options.action;
      const action = h('button', { type: 'button', class: 'toast-action' }, label);
      action.addEventListener('click', () => {
        dismiss();
        run();
      });
      toast.append(action);
    }
    const close = h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Meldung schließen' }, icon('close'));
    close.addEventListener('click', dismiss);
    toast.append(close);

    this.element.append(toast);
    while (this.element.children.length > MAX_TOASTS) this.element.firstElementChild?.remove();
    sync();
  }

  error(message: string): void {
    this.show(message, { kind: 'error' });
  }
}

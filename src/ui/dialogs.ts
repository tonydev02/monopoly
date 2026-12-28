// The one modal dialog on screen. It is a native <dialog>, so focus stays inside it and Escape closes it. A dialog
// that must be answered (a trade answer, the end of the game) refuses Escape. The dialog is not animated on purpose:
// a backdrop blur over the WebGL canvas flickers in Chromium (threejs-game-ui-designer, overlay traps).
import { el, fill, type Child } from './dom.ts';
import { t } from './i18n.ts';

export interface DialogSpec {
  /** Identity: a new spec with the same key refreshes the content of the open dialog. */
  readonly key: string;
  /** What the dialog is, for tests and the page (`data-dialog`); defaults to the key. */
  readonly kind?: string;
  readonly title: string;
  /** False when the dialog must be answered: Escape and the close button do nothing. */
  readonly dismissible: boolean;
  /** Builds the content. Called on every refresh, so it reads the current state. */
  readonly content: () => Child[];
}

export class DialogHost {
  private readonly dialog: HTMLDialogElement;
  private readonly titleNode: HTMLElement;
  private readonly bodyNode: HTMLElement;
  private readonly closeButton: HTMLButtonElement;
  private spec: DialogSpec | null = null;
  private returnFocus: HTMLElement | null = null;
  /** Set while the code closes the dialog, so the close event is not reported as the user's choice. */
  private silent = false;
  private readonly onClosed: (key: string, byUser: boolean) => void;

  constructor(parent: HTMLElement, onClosed: (key: string, byUser: boolean) => void) {
    this.onClosed = onClosed;
    this.titleNode = el('h2', { className: 'dialog-title', attrs: { id: 'dialog-title' } });
    this.bodyNode = el('div', { className: 'dialog-body' });
    this.closeButton = el('button', {
      className: 'dialog-close',
      text: '×',
      attrs: { type: 'button', 'aria-label': t('actClose'), 'data-focus-key': 'close' },
      on: { click: () => this.dialog.close() },
    });
    this.dialog = el(
      'dialog',
      { className: 'dialog', attrs: { 'aria-labelledby': 'dialog-title' } },
      el('header', { className: 'dialog-head' }, this.titleNode, this.closeButton),
      this.bodyNode,
    );
    this.dialog.addEventListener('cancel', (event) => {
      if (this.spec && !this.spec.dismissible) event.preventDefault();
    });
    this.dialog.addEventListener('close', () => this.handleClose());
    parent.append(this.dialog);
  }

  /** The key of the dialog on screen, or null when none is open. */
  get key(): string | null {
    return this.dialog.open ? (this.spec?.key ?? null) : null;
  }

  /** Shows the dialog with this content, or swaps the content when a dialog is already open. */
  show(spec: DialogSpec): void {
    if (this.dialog.open) {
      this.swap(spec);
      return;
    }
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.silent = false;
    this.spec = spec;
    this.dialog.dataset['dialog'] = spec.kind ?? spec.key;
    this.titleNode.textContent = spec.title;
    this.closeButton.hidden = !spec.dismissible;
    fill(this.bodyNode, ...spec.content());
    this.dialog.showModal();
    const first = this.bodyNode.querySelector<HTMLElement>('button:not([disabled]), input, select');
    (first ?? this.closeButton).focus();
  }

  /** Closes the dialog from the code. The owner is not told: it asked for the close. */
  close(): void {
    if (!this.dialog.open) return;
    this.silent = true;
    this.dialog.close();
  }

  private swap(spec: DialogSpec): void {
    this.spec = spec;
    this.dialog.dataset['dialog'] = spec.kind ?? spec.key;
    this.titleNode.textContent = spec.title;
    this.closeButton.hidden = !spec.dismissible;
    const focused = document.activeElement;
    const focusKey = focused instanceof HTMLElement && this.bodyNode.contains(focused) ? focused.dataset['focusKey'] : undefined;
    fill(this.bodyNode, ...spec.content());
    if (focusKey) {
      const match = this.bodyNode.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(focusKey)}"]:not([disabled])`);
      match?.focus();
    }
  }

  private handleClose(): void {
    // A close event can arrive after the dialog was shown again; that close belongs to nothing on screen now.
    if (this.dialog.open) return;
    const spec = this.spec;
    const silent = this.silent;
    const target = this.returnFocus;
    this.spec = null;
    this.silent = false;
    this.returnFocus = null;
    if (target?.isConnected) target.focus();
    if (spec && !silent) this.onClosed(spec.key, true);
  }
}

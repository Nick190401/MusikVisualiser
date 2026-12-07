import { h, iconButton, uid } from '../dom';

/** Each shortcut: its alternatives (each a key combination) and what it does. */
const SHORTCUTS: readonly (readonly [readonly (readonly string[])[], string])[] = [
  [[['Leertaste']], 'Abspielen oder anhalten'],
  [[['←'], ['→']], '5 Sekunden zurück oder vor'],
  [[['N'], ['Umschalt', 'N']], 'Nächster oder voriger Look'],
  [[['Strg', 'Z']], 'Rückgängig'],
  [[['Strg', 'Umschalt', 'Z'], ['Strg', 'Y']], 'Wiederholen'],
  [[['E']], 'Zum Export'],
  [[['F']], 'Vollbild ein und aus'],
  [[['H']], 'Bedienung aus- und einblenden'],
  [[['Esc']], 'Vollbild beenden, ausgeblendete Bedienung zurückholen'],
  [[['P']], 'Schritte aus- und einblenden'],
];

/** "?": the four steps in a sentence each, the shortcuts and where the files stay. */
export class HelpDialog {
  private readonly dialog: HTMLDialogElement;

  constructor() {
    const titleId = uid('help-title');
    this.dialog = h('dialog', { class: 'sheet-dialog help-dialog', 'aria-labelledby': titleId });
    const keys = h('dl', { class: 'shortcut-list' });
    for (const [alternatives, meaning] of SHORTCUTS) {
      const term = h('dt', {});
      alternatives.forEach((combo, index) => {
        if (index > 0) term.append(' / ');
        combo.forEach((key, position) => {
          if (position > 0) term.append(' + ');
          term.append(h('kbd', {}, key));
        });
      });
      keys.append(h('div', { class: 'shortcut' }, term, h('dd', {}, meaning)));
    }
    this.dialog.append(
      h(
        'div',
        { class: 'dialog-inner help-inner' },
        h('div', { class: 'dialog-head' }, h('h2', { id: titleId }, 'So geht’s'), iconButton('close', 'Schließen', () => this.dialog.close())),
        h(
          'ol',
          { class: 'help-steps' },
          h('li', {}, h('strong', {}, 'Start: '), 'Wähle, was du machen möchtest, und öffne deinen Song (oder Mikrofon, System-Audio, Cover).'),
          h('li', {}, h('strong', {}, 'Look: '), 'Klick einen fertigen Look an. Die Vorschau zeigt ihn sofort.'),
          h('li', {}, h('strong', {}, 'Anpassen: '), 'Farben, Hintergrund, Bewegung, Titel und Songtext. „Alle Einstellungen“ zeigt jeden Regler.'),
          h('li', {}, h('strong', {}, 'Export: '), 'Video oder Canvas erstellen, oder die Live-Show im Vollbild starten.'),
        ),
        h('p', { class: 'hint' }, 'Jeder Schritt lässt sich oben jederzeit anwählen. ↶ nimmt die letzte Änderung zurück.'),
        h('h3', { class: 'section-title' }, 'Tastenkürzel'),
        keys,
        h('p', { class: 'hint' }, 'Auf dem Mac gilt ⌘ statt Strg.'),
        h('h3', { class: 'section-title' }, 'Deine Dateien'),
        h('p', {}, 'Songs, Bilder und Videos bleiben auf deinem Gerät. Die Seite lädt nichts davon hoch, auch die KI für Songtext und Objekte läuft in deinem Browser.'),
      ),
    );
    // A click on the backdrop closes the dialog like Esc.
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.dialog.close();
    });
    document.body.append(this.dialog);
  }

  open(): void {
    if (!this.dialog.open) this.dialog.showModal();
  }
}

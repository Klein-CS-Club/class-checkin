import { icon } from '../icons.js';
import { getState, keepStorage, preUpdateBackup, backupReminder, demoClass, setPin, setRestroomRules, openDemo, loadDemo, resetAll, readBackup, restoreBackup } from '../store.js';
import { confirmDialog } from '../modal.js';
import { downloadBackup, downloadPreUpdateBackup } from './notices.js';
import { UPDATES } from '../updates.js';
import { dayLabel, escapeHtml } from '../format.js';

// Who to email for help: the person who maintains the app first, then the club. A contact with
// two addresses gets both on one email, so it reaches whichever inbox they check.
const CONTACTS = [
  { id: 'maintainer', title: 'Maintained by Nam Tran!', sub: 'Email me if something breaks, looks wrong or you have an idea.',
    emails: ['xnamatran@gmail.com', 'ntra0050@students.kleinisd.net'], button: 'Email Nam' },
  { id: 'club', title: 'Klein High Computer Science Club', sub: 'The club can help too.',
    emails: ['kleinhscompsciclub@gmail.com'], button: 'Email the club' },
];
const mailto = (emails) => `mailto:${emails.join(',')}?subject=${encodeURIComponent('Class check-in help')}`;

// "Last backup: 9 days ago", and what to do when it has been too long.
function backupLine() {
  const at = getState().settings.lastBackupAt;
  const days = at == null ? null : Math.floor((Date.now() - at) / 86400000);
  const when = at == null ? 'No backup downloaded yet.' : `Last backup: ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.`;
  return backupReminder() ? `${when} It’s time for a new one.` : when;
}

// Chrome can be asked to save a password on purpose, with its own "Save password?" prompt. It needs a secure
// page (https or localhost) and a browser that has PasswordCredential; others just skip the button.
const canStoreCredential = () => window.isSecureContext && 'PasswordCredential' in window && !!navigator.credentials?.store;

export function renderSettings(el) {
  const { settings } = getState();
  el.innerHTML = `
    <div class="page">
      <header class="page-head"><h1>Settings</h1></header>
      <div class="page-body settings">
        <section class="settings-section">
          <h2 class="settings-label">Teacher PIN</h2>
          <form class="settings-main" id="pin-form" method="post" action="#" novalidate>
            <input type="text" name="username" class="sr-only" value="Class Check-in teacher" autocomplete="username" readonly tabindex="-1" aria-hidden="true">
            <label class="setting-row">
              <span class="setting-text">
                <span class="setting-title">New 4-digit PIN</span>
                <span class="setting-sub">Students can’t leave the check-in screen without it. It only stops casual tapping;
                  anyone with the device can still clear its data. Your browser can offer to save the PIN when you press
                  Save PIN. If you forget it, look it up in your saved passwords (passwords.google.com).</span>
              </span>
              <input name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="••••">
            </label>
            <label class="setting-row setting-stack">
              <span class="setting-text">
                <span class="setting-title">Hint (optional)</span>
                <span class="setting-sub">Shown on the check-in screen after a wrong PIN, so students can read it too.
                  Make it something only you understand.</span>
              </span>
              <textarea name="hint" rows="3" maxlength="120" autocomplete="off">${escapeHtml(settings.pinHint ?? '')}</textarea>
            </label>
            <div class="settings-foot">
              <p class="field-error" hidden></p>
              <span class="saved-note" id="saved" hidden>${icon('check')}Saved</span>
              <span class="saved-note" id="browser-saved" hidden></span>
              ${canStoreCredential() ? `<button type="button" class="btn-secondary" id="save-in-browser">Save PIN in my browser</button>` : ''}
              <button type="submit" class="btn-primary">Save PIN</button>
            </div>
          </form>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">Restroom</h2>
          <form class="settings-main" id="rules-form" novalidate>
            <label class="setting-row">
              <span class="setting-text">
                <span class="setting-title">Students out at once</span>
                <span class="setting-sub">Anyone who can’t go yet joins the waitlist, and the first in line goes when it’s their turn.</span>
              </span>
              <input name="capacity" type="number" min="1" max="50" step="1" inputmode="numeric" value="${settings.capacity}">
            </label>
            <label class="setting-row">
              <span class="setting-text">
                <span class="setting-title">No trips at the start and end of class</span>
                <span class="setting-sub">With 10 minutes, no one goes in the first or last 10 minutes of class. The end only applies
                  to classes that have an end time. Use 0 to allow trips from the start.</span>
              </span>
              <span class="setting-control">
                <input name="minutes" type="number" min="0" max="120" step="1" inputmode="numeric" value="${settings.restrictionMinutes}">
                <span class="setting-unit">min</span>
              </span>
            </label>
            <div class="settings-foot">
              <p class="field-error" hidden></p>
              <span class="saved-note" id="rules-saved" hidden>${icon('check')}Saved</span>
              <button type="submit" class="btn-primary">Save</button>
            </div>
          </form>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">Data</h2>
          <div class="settings-main">
            <div class="setting-row">
              <span class="setting-text">
                <span class="setting-title">Stored on this device only</span>
                <span class="setting-sub">A backup saves your classes, rosters, attendance, restroom trips and settings to a file.
                  Clearing this browser’s data erases them, so download a new backup after you change rosters.</span>
                <span class="setting-sub" id="backup-line">${backupLine()}</span>
                <span class="setting-sub" id="keep-note"></span>
              </span>
            </div>
            <div class="settings-foot settings-foot-start">
              <button class="btn-secondary" id="backup">${icon('download')}Download backup</button>
              ${preUpdateBackup() ? `<button class="btn-secondary" id="before-update">${icon('download')}Backup from before the last update</button>` : ''}
              <label class="btn-secondary file-btn">${icon('upload')}Restore backup<input type="file" accept=".json,application/json" hidden></label>
              <span id="restore-msg" hidden></span>
            </div>
          </div>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">Demo</h2>
          <div class="settings-main">
            <div class="setting-row">
              <span class="setting-text">
                <span class="setting-title">Load demo classes</span>
                <span class="setting-sub">Replaces your classes and attendance with three made-up classes and a week of history. Keeps the PIN.</span>
              </span>
              <button class="btn-secondary" data-reset="demo">Load demo</button>
            </div>
            <div class="setting-row">
              <span class="setting-text">
                <span class="setting-title">Period 7 demo</span>
                <span class="setting-sub">Adds a made-up Period 7 with a clock you set yourself, to try the restroom rules without waiting
                  for the bell. Your classes and records are not touched.</span>
              </span>
              <button class="btn-secondary" data-p7>Open demo</button>
            </div>
          </div>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">What’s new</h2>
          <div class="settings-main">
            <div class="setting-row">
              <span class="setting-text update-latest">
                <span class="setting-title">${escapeHtml(dayLabel(UPDATES[0].version))}</span>
                ${UPDATES[0].notes.map((n) => `<span class="update-note">${escapeHtml(n)}</span>`).join('')}
              </span>
            </div>
            ${UPDATES.length > 1 ? `
            <details class="update">
              <summary>
                <span class="update-chevron" aria-hidden="true">${icon('chevronRight')}</span>
                <span class="setting-title">Earlier updates</span>
              </summary>
              <div class="update-notes">${UPDATES.slice(1).map((u) => `
                <p class="update-day">${escapeHtml(dayLabel(u.version))}</p>
                ${u.notes.map((n) => `<p>${escapeHtml(n)}</p>`).join('')}`).join('')}
              </div>
            </details>` : ''}
            <div class="settings-foot settings-foot-start">
              <button class="btn-secondary" id="reload">Check for a newer version</button>
              <span class="setting-sub">Reloads the page. Your classes and attendance stay.</span>
            </div>
          </div>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">Help</h2>
          <div class="settings-main">
            ${CONTACTS.map((c) => `
            <div class="setting-row">
              <span class="setting-text">
                <span class="setting-title">${c.title}</span>
                <span class="setting-sub">${c.sub}</span>
                ${c.emails.map((e) => `<span class="setting-sub support-email">${e}</span>`).join('')}
              </span>
              <span class="contact-actions">
                <a class="btn-secondary" href="${mailto(c.emails)}">${icon('mail')}${c.button}</a>
                <button class="btn-secondary" data-copy="${c.emails.join(', ')}">${icon('copy')}Copy</button>
                <span class="saved-note" data-copy-msg hidden>Copied</span>
              </span>
            </div>`).join('')}
          </div>
        </section>
        <section class="settings-section">
          <h2 class="settings-label">Erase data</h2>
          <div class="settings-main settings-plain">
            <p class="setting-sub">Removes every class, student and check-in, and sets the PIN back to 1234.</p>
            <button class="btn-danger" data-reset="all">${icon('trash')}Erase all data</button>
          </div>
        </section>
      </div>
    </div>`;

  const form = el.querySelector('#pin-form');
  const errorEl = form.querySelector('.field-error');
  const savedEl = el.querySelector('#saved');

  const browserSavedEl = el.querySelector('#browser-saved');
  form.addEventListener('input', () => { savedEl.hidden = true; browserSavedEl.hidden = true; });

  // Saves the PIN typed in the box, or the current one when the box is empty.
  el.querySelector('#save-in-browser')?.addEventListener('click', async () => {
    const typed = form.pin.value.trim();
    const pin = typed || getState().settings.pin;
    if (typed && !/^\d{4}$/.test(typed)) {
      errorEl.textContent = 'The PIN must be exactly 4 digits.';
      errorEl.hidden = false;
      return;
    }
    errorEl.hidden = true;
    if (typed) { setPin(typed, form.hint.value); form.pin.value = ''; } // keep the app and the browser on the same PIN
    try {
      await navigator.credentials.store(new PasswordCredential({ id: 'Class Check-in teacher', name: 'Class Check-in teacher', password: pin }));
      browserSavedEl.textContent = 'Your browser was asked to save it. Allow it if a prompt appears.';
    } catch {
      browserSavedEl.textContent = 'Your browser would not save it. Write the PIN down instead.';
    }
    browserSavedEl.hidden = false;
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pin = form.pin.value.trim();
    const error = pin === '' || /^\d{4}$/.test(pin) ? '' : 'The PIN must be exactly 4 digits.';
    errorEl.textContent = error;
    errorEl.hidden = !error;
    if (error) return;
    setPin(pin, form.hint.value);
    form.pin.value = '';
    savedEl.hidden = false;
  });

  const rulesForm = el.querySelector('#rules-form');
  const rulesError = rulesForm.querySelector('.field-error');
  const rulesSaved = el.querySelector('#rules-saved');

  rulesForm.addEventListener('input', () => { rulesSaved.hidden = true; });

  rulesForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const capacity = Number(rulesForm.capacity.value);
    const minutes = Number(rulesForm.minutes.value);
    const error = !Number.isInteger(capacity) || capacity < 1 || capacity > 50 ? 'Students out at once must be 1 to 50.'
      : !Number.isInteger(minutes) || minutes < 0 || minutes > 120 ? 'The first minutes must be 0 to 120. Use 0 to allow trips from the start.' : '';
    rulesError.textContent = error;
    rulesError.hidden = !error;
    if (error) return;
    setRestroomRules(capacity, minutes);
    rulesSaved.hidden = false;
  });

  el.querySelector('#backup').addEventListener('click', () => {
    downloadBackup();
    el.querySelector('#backup-line').textContent = backupLine();
  });

  keepStorage().then((kept) => {
    el.querySelector('#keep-note').textContent = kept === true
      ? 'This browser has agreed to keep this data unless you clear it yourself.'
      : kept === false ? 'This browser may clear this data when it is short on space. Download backups.' : '';
  });
  el.querySelector('#before-update')?.addEventListener('click', downloadPreUpdateBackup);
  el.querySelector('#reload').addEventListener('click', () => location.reload());

  const restoreMsg = el.querySelector('#restore-msg');
  el.querySelector('input[type=file]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let data;
    try {
      data = readBackup(await file.text());
    } catch (err) {
      showRestoreMsg('field-error', err.message);
      return;
    }
    restoreMsg.hidden = true;
    const ok = !getState().classes.length || await confirmDialog({
      title: 'Restore from backup?',
      message: 'Your classes, rosters and attendance on this device will be replaced with the backup. This can’t be undone.',
      confirmLabel: 'Restore',
      danger: true,
    });
    if (!ok) return;
    restoreBackup(data);
    const count = data.classes.length;
    showRestoreMsg('saved-note', `Restored ${count} ${count === 1 ? 'class' : 'classes'}.`);
  });

  function showRestoreMsg(className, text) {
    restoreMsg.className = className;
    restoreMsg.textContent = text;
    restoreMsg.hidden = false;
  }

  el.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', async () => {
    const msg = btn.parentElement.querySelector('[data-copy-msg]');
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      msg.className = 'saved-note';
      msg.textContent = 'Copied';
    } catch {
      msg.className = 'field-error';
      msg.textContent = 'Couldn’t copy. Select the address above instead.';
    }
    msg.hidden = false;
  }));

  el.querySelector('.settings').addEventListener('click', async (e) => {
    if (e.target.closest('[data-p7]')) {
      // Opening it again just goes back to the class that is already there; only the first time adds a class.
      const ok = demoClass() || await confirmDialog({
        title: 'Open the Period 7 demo?',
        message: 'This adds a made-up Period 7 with a clock you set yourself. Your classes and records are not touched.',
        confirmLabel: 'Open demo',
      });
      if (!ok) return;
      openDemo();
      location.hash = '#/restroom';
      return;
    }
    const kind = e.target.closest('[data-reset]')?.dataset.reset;
    if (!kind) return;
    const demo = kind === 'demo';
    const hasData = getState().classes.length > 0;
    const ok = !hasData || await confirmDialog({
      title: demo ? 'Load demo classes?' : 'Erase everything?',
      message: demo
        ? 'Your classes, rosters and attendance on this device will be replaced with made-up demo classes. This can’t be undone, so download a backup first. Restore backup in Settings puts it back.'
        : 'Every class, student and check-in on this device will be erased. This can’t be undone.',
      confirmLabel: demo ? 'Load demo' : 'Erase everything',
      danger: true,
      extra: { label: 'Download backup first', doneLabel: 'Backup downloaded', onClick: downloadBackup },
    });
    if (!ok) return;
    if (demo) loadDemo();
    else resetAll();
  });
}

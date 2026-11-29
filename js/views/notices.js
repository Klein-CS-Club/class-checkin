import { getState, backupText, preUpdateBackup, markBackedUp, markUpdateSeen } from '../store.js';
import { UPDATES, LATEST_UPDATE } from '../updates.js';
import { downloadFile } from '../csv.js';
import { todayKey, escapeHtml } from '../format.js';

// Saves the backup file and starts the reminder's week over.
export function downloadBackup() {
  downloadFile(`class-checkin-backup-${todayKey()}.json`, backupText(), 'application/json');
  markBackedUp();
}

// The copy of the data from just before the last update, as an ordinary backup file.
export function downloadPreUpdateBackup() {
  const text = preUpdateBackup();
  if (text) downloadFile(`class-checkin-before-update-${todayKey()}.json`, text, 'application/json');
}

// A plain note at the top of Attendance (never on the kiosk): the newest update-log entry until it is dismissed.
// The backup reminder lives in Settings.
export function noticesHtml() {
  const out = [];
  if (getState().settings.seenUpdate !== LATEST_UPDATE) {
    out.push(`
      <div class="notice" role="status">
        <span><strong>What’s new.</strong> ${UPDATES[0].notes.map(escapeHtml).join(' ')}
          ${preUpdateBackup() ? 'A copy of your data from just before this update is saved on this device.' : ''}</span>
        ${preUpdateBackup() ? '<button class="btn-secondary" data-notice="before">Download that copy</button>' : ''}
        <button class="btn-secondary" data-notice="seen">Got it</button>
      </div>`);
  }
  return out.join('');
}

// Returns true when the click was one of the notice buttons.
export function handleNoticeClick(button) {
  const kind = button.dataset.notice;
  if (kind === 'before') downloadPreUpdateBackup();
  else if (kind === 'seen') markUpdateSeen();
  return !!kind;
}

import { getState, backupText, backupReminder, markBackedUp, markUpdateSeen } from '../store.js';
import { UPDATES, LATEST_UPDATE } from '../updates.js';
import { downloadFile } from '../csv.js';
import { todayKey, escapeHtml } from '../format.js';

// Saves the backup file and starts the reminder's week over.
export function downloadBackup() {
  downloadFile(`class-checkin-backup-${todayKey()}.json`, backupText(), 'application/json');
  markBackedUp();
}

// Two plain notes at the top of Attendance (never on the kiosk): a backup reminder after a week, and the
// newest update-log entry until it is dismissed.
export function noticesHtml() {
  const out = [];
  const reminder = backupReminder();
  if (reminder) {
    out.push(`
      <div class="notice" role="status">
        <span>${reminder.never ? 'You haven’t downloaded a backup yet.' : `Your last backup was ${reminder.days} days ago.`}
          Clearing this browser’s data erases your classes and attendance.</span>
        <button class="btn-secondary" data-notice="backup">Download backup</button>
      </div>`);
  }
  if (getState().settings.seenUpdate !== LATEST_UPDATE) {
    out.push(`
      <div class="notice" role="status">
        <span><strong>What’s new.</strong> ${UPDATES[0].notes.map(escapeHtml).join(' ')}</span>
        <button class="btn-secondary" data-notice="seen">Got it</button>
      </div>`);
  }
  return out.join('');
}

// Returns true when the click was one of the notice buttons.
export function handleNoticeClick(button) {
  const kind = button.dataset.notice;
  if (kind === 'backup') downloadBackup();
  else if (kind === 'seen') markUpdateSeen();
  return !!kind;
}

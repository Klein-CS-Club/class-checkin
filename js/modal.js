import { icon } from './icons.js';
import { escapeHtml } from './format.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Opens a modal. `render(body, close)` fills it; returns close().
export function openModal({ title, className = '', dismissible = true, render }) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${className}" tabindex="-1" role="dialog" aria-modal="true" ${title ? 'aria-labelledby="modal-title"' : ''}>
      ${title ? `<div class="modal-head"><h2 id="modal-title">${escapeHtml(title)}</h2>${dismissible ? `<button class="modal-close" aria-label="Close">${icon('close')}</button>` : ''}</div>` : ''}
      <div class="modal-body"></div>
    </div>`;
  root.appendChild(backdrop);
  const previousFocus = document.activeElement;

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.classList.add('closing');
    const done = () => backdrop.remove();
    if (getComputedStyle(backdrop).animationName === 'none') done();
    else {
      backdrop.addEventListener('animationend', done, { once: true });
      // Animations don't run in background tabs, so animationend may never fire.
      setTimeout(done, 300);
    }
    previousFocus?.focus?.();
  }
  function onKey(e) {
    if (e.key === 'Escape' && dismissible) close();
    if (e.key === 'Tab') trapTab(e);
  }
  // Keep Tab and Shift+Tab inside this modal. Only the top modal does it,
  // so a confirm dialog opened over another modal gets the focus.
  function trapTab(e) {
    if (root.lastElementChild !== backdrop) return;
    const box = backdrop.querySelector('.modal');
    const items = [...box.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) { e.preventDefault(); box.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!box.contains(active) || active === box) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (e) => {
    if (dismissible && (e.target === backdrop || e.target.closest('.modal-close'))) close();
  });

  render(backdrop.querySelector('.modal-body'), close);
  (backdrop.querySelector('[autofocus]') || backdrop.querySelector('.modal'))?.focus?.();
  return close;
}

// `extra` adds a third button that runs `onClick` and leaves the dialog open, e.g. { label: 'Download backup', doneLabel:
// 'Backup downloaded', onClick }. Once it has run, its label changes to doneLabel.
export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, extra = null }) {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title,
      className: 'modal-sm',
      render(body, close) {
        // A dangerous action starts on Cancel, so a stray Enter can't erase anything.
        body.innerHTML = `
          <p class="modal-text">${escapeHtml(message)}</p>
          <div class="modal-actions">
            ${extra ? `<button class="btn-link" data-a="extra">${escapeHtml(extra.label)}</button><span class="spacer"></span>` : ''}
            <button class="btn-secondary" data-a="no" ${danger ? 'autofocus' : ''}>Cancel</button>
            <button class="${danger ? 'btn-danger' : 'btn-primary'}" data-a="yes" ${danger ? '' : 'autofocus'}>${escapeHtml(confirmLabel)}</button>
          </div>`;
        body.addEventListener('click', (e) => {
          const a = e.target.closest('[data-a]')?.dataset.a;
          if (!a) return;
          if (a === 'extra') {
            extra.onClick();
            const button = body.querySelector('[data-a="extra"]');
            button.textContent = extra.doneLabel ?? extra.label;
            return;
          }
          answered = true;
          resolve(a === 'yes');
          close();
        });
        // Resolve false if dismissed by Escape/backdrop.
        new MutationObserver((_, obs) => {
          if (!body.isConnected) { obs.disconnect(); if (!answered) resolve(false); }
        }).observe(document.getElementById('modal-root'), { childList: true });
      },
    });
  });
}

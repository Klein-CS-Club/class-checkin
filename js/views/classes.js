import { icon } from '../icons.js';
import { getState, subscribe, applyRoster, classById, sortedStudents, bellProblem, addClass, selectClass, updateClass, deleteClass, addStudents, renameStudent, removeStudents, applyRosterEdit, moveClass } from '../store.js';
import { escapeHtml, timeLabel, parseTime } from '../format.js';
import { showTimeHint } from './timeinput.js';
import { namesFromCsv, downloadCsv } from '../csv.js';
import { rosterRows, rosterRowsFrom, planRoster, ROSTER_TEMPLATE } from '../roster.js';
import { rowsFromXlsx } from '../xlsx.js';
import { openModal, confirmDialog } from '../modal.js';
import { openStudentHistory } from './history.js';
import { KLEIN_PERIODS, periodById, periodMatching } from '../bell.js';
import { planListEdit, hasChanges } from '../rosterEdit.js';

export function renderClasses(el) {
  el.innerHTML = `
    <div class="page">
      <header class="page-head">
        <h1>Classes</h1>
        <span class="spacer"></span>
        <button class="btn-secondary" id="import-roster">${icon('upload')}Import roster</button>
        <button class="btn-primary" id="add-class">${icon('plus')}Add class</button>
      </header>
      <div class="page-body" id="body"></div>
    </div>`;

  const bodyEl = el.querySelector('#body');

  // The students ticked in each class, kept here (not saved): { classId: Set of student ids }.
  const selected = new Map();
  const picked = (classId) => selected.get(classId) ?? new Set();

  function render() {
    const { classes } = getState();
    // The re-draw would otherwise jump each roster back to the top and drop the keyboard focus.
    const scrolls = new Map([...bodyEl.querySelectorAll('.roster')].map((r) => [r.dataset.class, r.scrollTop]));
    const focused = document.activeElement?.closest?.('input[data-select], input[data-select-all]');
    const focusKey = focused ? [focused.dataset.class, focused.dataset.student ?? ''] : null;

    // Students who are no longer on a roster can't stay selected.
    for (const c of classes) {
      const ids = new Set(c.students.map((s) => s.id));
      const keep = new Set([...picked(c.id)].filter((id) => ids.has(id)));
      if (keep.size) selected.set(c.id, keep); else selected.delete(c.id);
    }

    bodyEl.innerHTML = classes.length
      ? `<div class="panels">${classes.map((c, i) => `
          <section class="panel">
            <div class="panel-head">
              <div>
                <h2>${escapeHtml(c.name)}</h2>
                <div class="stat-sub">${c.students.length} student${c.students.length === 1 ? '' : 's'} · ${escapeHtml(timeLabel(c.startTime))}${c.endTime ? `–${escapeHtml(timeLabel(c.endTime))}` : ''} · Late after ${c.lateMinutes} min${c.absentMinutes ? ` · Absent after ${c.absentMinutes} min` : ''}</div>
              </div>
              <span class="spacer"></span>
              <button class="icon-btn" data-a="move-up" data-class="${c.id}" aria-label="Move ${escapeHtml(c.name)} up"${i === 0 ? ' disabled' : ''}>${icon('chevronUp')}</button>
              <button class="icon-btn" data-a="move-down" data-class="${c.id}" aria-label="Move ${escapeHtml(c.name)} down"${i === classes.length - 1 ? ' disabled' : ''}>${icon('chevronDown')}</button>
              <button class="btn-link" data-a="edit-class" data-class="${c.id}">${icon('edit')}Edit</button>
              <button class="btn-link" data-a="add-students" data-class="${c.id}">${icon('plus')}Add students</button>
            </div>
            ${c.students.length ? rosterBar(c, picked(c.id).size) : ''}
            <div class="roster" data-class="${c.id}">
              ${c.students.length
                ? sortedStudents(c).map((s) => `
                  <div class="list-row${picked(c.id).has(s.id) ? ' selected' : ''}">
                    <input type="checkbox" class="row-check" data-select data-class="${c.id}" data-student="${s.id}" aria-label="Select ${escapeHtml(s.name)}"${picked(c.id).has(s.id) ? ' checked' : ''}>
                    <span class="list-text"><span class="list-title"><button class="name-link" data-a="history" data-class="${c.id}" data-student="${s.id}">${escapeHtml(s.name)}</button></span></span>
                    <button class="icon-btn" data-a="rename" data-class="${c.id}" data-student="${s.id}" aria-label="Rename ${escapeHtml(s.name)}">${icon('edit')}</button>
                    <button class="icon-btn danger" data-a="remove" data-class="${c.id}" data-student="${s.id}" aria-label="Remove ${escapeHtml(s.name)}">${icon('trash')}</button>
                  </div>`).join('')
                : '<div class="panel-empty">No students yet.</div>'}
            </div>
          </section>`).join('')}</div>`
      : '<section class="panel"><div class="panel-empty">No classes yet. Add one to get started.</div></section>';

    for (const roster of bodyEl.querySelectorAll('.roster')) roster.scrollTop = scrolls.get(roster.dataset.class) ?? 0;
    for (const c of classes) {
      const all = bodyEl.querySelector(`input[data-select-all][data-class="${c.id}"]`);
      if (all) all.indeterminate = picked(c.id).size > 0 && picked(c.id).size < c.students.length;
    }
    if (focusKey) {
      const [classId, studentId] = focusKey;
      bodyEl.querySelector(studentId ? `input[data-select][data-class="${classId}"][data-student="${studentId}"]` : `input[data-select-all][data-class="${classId}"]`)?.focus();
    }
  }

  // Tick boxes: one student, or everyone in a class.
  el.querySelector('.page').addEventListener('change', (e) => {
    const box = e.target;
    const cls = classById(box.dataset?.class);
    if (!cls) return;
    if (box.matches('input[data-select-all]')) selected.set(cls.id, box.checked ? new Set(cls.students.map((s) => s.id)) : new Set());
    else if (box.matches('input[data-select]')) {
      const ids = new Set(picked(cls.id));
      if (box.checked) ids.add(box.dataset.student); else ids.delete(box.dataset.student);
      selected.set(cls.id, ids);
    } else return;
    render();
  });

  el.querySelector('.page').addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'add-class') return classDialog();
    if (t.id === 'import-roster') return rosterDialog();
    const cls = classById(t.dataset.class);
    if (!cls) return;
    const student = cls.students.find((s) => s.id === t.dataset.student);
    if (t.dataset.a === 'edit-class') classDialog(cls);
    else if (t.dataset.a === 'add-students') addStudentsDialog(cls);
    else if (t.dataset.a === 'move-up' || t.dataset.a === 'move-down') {
      moveClass(cls.id, t.dataset.a === 'move-up' ? -1 : 1);
      // The page was redrawn: keep the keyboard on this class, on the other arrow if this one has reached the end.
      const mine = (a) => bodyEl.querySelector(`button[data-a="${a}"][data-class="${cls.id}"]`);
      const same = mine(t.dataset.a);
      (same && !same.disabled ? same : mine(t.dataset.a === 'move-up' ? 'move-down' : 'move-up'))?.focus();
    }
    else if (t.dataset.a === 'edit-list') editListDialog(cls);
    else if (t.dataset.a === 'clear-selection') { selected.delete(cls.id); render(); }
    else if (t.dataset.a === 'delete-selected') {
      const ids = [...picked(cls.id)];
      if (!ids.length) return;
      const ok = await confirmDialog({
        title: `Remove ${ids.length} student${ids.length === 1 ? '' : 's'}?`,
        message: `They’ll be taken off ${cls.name}, along with their attendance in this class.`,
        confirmLabel: 'Remove',
        danger: true,
      });
      if (ok) { selected.delete(cls.id); removeStudents(cls.id, ids); }
    }
    else if (t.dataset.a === 'history' && student) openStudentHistory(cls.id, student.id);
    else if (t.dataset.a === 'rename' && student) renameDialog(cls, student);
    else if (t.dataset.a === 'remove' && student) {
      const ok = await confirmDialog({
        title: `Remove ${student.name}?`,
        message: `They’ll be taken off ${cls.name}, along with their attendance in this class.`,
        confirmLabel: 'Remove',
        danger: true,
      });
      if (ok) removeStudents(cls.id, [student.id]);
    }
  });

  render();
  return subscribe(render);
}

// The line above a roster: a Select all box, and while anyone is ticked, how many and the buttons for them.
function rosterBar(cls, count) {
  const all = count === cls.students.length;
  return `
    <div class="roster-bar">
      <label class="select-all"><input type="checkbox" data-select-all data-class="${cls.id}"${all ? ' checked' : ''} aria-label="Select all students in ${escapeHtml(cls.name)}"><span>${count ? `${count} selected` : 'Select all'}</span></label>
      <span class="spacer"></span>
      ${count
        ? `<button class="btn-link danger-link" data-a="delete-selected" data-class="${cls.id}">${icon('trash')}Delete selected</button>
           <button class="btn-link" data-a="clear-selection" data-class="${cls.id}">Clear</button>`
        : `<button class="btn-link" data-a="edit-list" data-class="${cls.id}">${icon('edit')}Edit list</button>`}
    </div>`;
}

// Add a class, or edit one (with a Delete button) when `cls` is given.
export function classDialog(cls) {
  // Adding a class starts on the first Klein period that has no class yet, so the usual case is just Add.
  // Editing starts on the period the class already runs on, or "Other" when it has its own times.
  const nextPeriod = cls ? periodMatching(cls.startTime, cls.endTime) : nextUnusedPeriod(getState().classes);
  const endValue = cls ? cls.endTime : nextPeriod?.endTime;
  openModal({
    title: cls ? 'Edit class' : 'Add class',
    className: 'modal-sm',
    render(body, close) {
      body.innerHTML = `
        <form class="form" novalidate>
          <label class="field">
            <span>Klein High period</span>
            <select name="period">
              ${KLEIN_PERIODS.map((p) => `<option value="${p.id}"${p.id === nextPeriod?.id ? ' selected' : ''}>${escapeHtml(p.name)} · ${timeLabel(p.startTime)}–${timeLabel(p.endTime)}</option>`).join('')}
              <option value=""${nextPeriod ? '' : ' selected'}>Other (type the times)</option>
            </select>
          </label>
          <label class="field">
            <span>Class name</span>
            <input name="name" type="text" maxlength="60" autocomplete="off" placeholder="Period 1 - English 9" value="${escapeHtml(cls?.name ?? nextPeriod?.name ?? '')}" autofocus>
          </label>
          <label class="field">
            <span>Start time</span>
            <input name="startTime" type="text" autocomplete="off" placeholder="8:00 AM" value="${timeLabel(cls?.startTime ?? nextPeriod?.startTime ?? '08:00')}">
          </label>
          <p class="hint" id="start-hint"></p>
          <label class="field">
            <span>End time (optional)</span>
            <input name="endTime" type="text" autocomplete="off" placeholder="8:50 AM" value="${endValue ? escapeHtml(timeLabel(endValue)) : ''}">
          </label>
          <p class="hint" id="end-hint"></p>
          <label class="field">
            <span>Late after (minutes)</span>
            <input name="lateMinutes" type="number" min="0" max="60" step="1" inputmode="numeric" value="${cls?.lateMinutes ?? 5}">
          </label>
          <label class="field">
            <span>Absent after (minutes, optional)</span>
            <input name="absentMinutes" type="number" min="1" max="240" step="1" inputmode="numeric" placeholder="Never" value="${cls?.absentMinutes ?? ''}">
          </label>
          <p class="hint">Arrivals more than “late after” minutes past the start time count as late. If you set “absent after”,
            arrivals past that count as absent instead. You can change any of these for a single day on the Attendance page.</p>
          <p class="field-error" hidden></p>
          <div class="modal-actions">
            ${cls ? '<button type="button" class="btn-link danger-link" data-a="delete">Delete class</button><span class="spacer"></span>' : ''}
            <button type="button" class="btn-secondary" data-a="cancel">Cancel</button>
            <button type="submit" class="btn-primary">${cls ? 'Save' : 'Add class'}</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      const errorEl = form.querySelector('.field-error');
      // Picking a period fills the times (still editable). When adding, it also fills the name, but only while the
      // name is empty or still the last period's default, so a name she typed stays. "Other" leaves everything alone.
      let shown = nextPeriod;
      form.period.addEventListener('change', () => {
        const p = periodById(form.period.value);
        if (!p) return;
        if (!cls && (!form.name.value.trim() || form.name.value === shown?.name)) form.name.value = p.name;
        shown = p;
        form.startTime.value = timeLabel(p.startTime);
        form.endTime.value = timeLabel(p.endTime);
        form.startTime.dispatchEvent(new Event('input'));
        form.endTime.dispatchEvent(new Event('input'));
      });
      // Typing different times moves the picker to the period they match, or to "Other".
      const syncPicker = () => {
        const end = form.endTime.value.trim();
        form.period.value = periodMatching(parseTime(form.startTime.value), end === '' ? null : parseTime(end))?.id ?? '';
      };
      form.startTime.addEventListener('input', syncPicker);
      form.endTime.addEventListener('input', syncPicker);
      showTimeHint(form.startTime, form.querySelector('#start-hint'));
      showTimeHint(form.endTime, form.querySelector('#end-hint'), { label: 'Ends at', optional: true });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = form.name.value.trim();
        const startTime = parseTime(form.startTime.value);
        const lateMinutes = Number(form.lateMinutes.value);
        const absentText = form.absentMinutes.value.trim();
        const absentMinutes = absentText === '' ? null : Number(absentText);
        const endText = form.endTime.value.trim();
        const endTime = endText === '' ? null : parseTime(endText);
        const error = !name ? 'Give the class a name.'
          : !startTime ? 'Type a start time like 8:00 AM.'
          : endText !== '' && !endTime ? 'Type an end time like 8:50 AM, or leave it empty.'
          : bellProblem({ startTime, endTime, lateMinutes, absentMinutes });
        errorEl.textContent = error;
        errorEl.hidden = !error;
        if (error) return;
        if (cls) updateClass(cls.id, { name, startTime, endTime, lateMinutes, absentMinutes });
        else selectClass(addClass(name, startTime, lateMinutes, absentMinutes, endTime)); // a new class opens as the current period
        close();
      });

      body.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'cancel') close();
        if (a !== 'delete') return;
        close();
        const ok = await confirmDialog({
          title: `Delete ${cls.name}?`,
          message: 'The class, its roster and all of its attendance will be erased from this device. This can’t be undone.',
          confirmLabel: 'Delete class',
          danger: true,
        });
        if (ok) deleteClass(cls.id);
      });
    },
  });
}

// The first Klein period no class is named after. All three lunches count as used once any "Period 5" exists.
export function nextUnusedPeriod(classes) {
  const names = classes.map((c) => c.name.toLowerCase());
  const used = (p) => names.some((n) => n === p.name.toLowerCase() || n.startsWith(`${p.name.toLowerCase()} `) || (p.id.startsWith('5') && n.startsWith('period 5')));
  return KLEIN_PERIODS.find((p) => !used(p)) ?? null;
}

// The roster as text, one name per line. A live list under the box says what saving would do, and removing
// anyone asks first because it erases their attendance in this class.
function editListDialog(cls) {
  openModal({
    title: `Edit list · ${cls.name}`,
    render(body, close) {
      const students = sortedStudents(cls);
      body.innerHTML = `
        <form class="form" novalidate>
          <label class="field">
            <span>Names, one per line</span>
            <textarea name="names" rows="12" autofocus>${escapeHtml(students.map((s) => s.name).join('\n'))}</textarea>
          </label>
          <p class="hint">Change a name to rename that student; their attendance stays. Delete a line to remove a student
            and their attendance in this class. Add a line to add a student.</p>
          <ul class="plan-list" id="preview" aria-live="polite"></ul>
          <div class="modal-actions">
            <span class="spacer"></span>
            <button type="button" class="btn-secondary" data-a="cancel">Cancel</button>
            <button type="submit" class="btn-primary" disabled>Save changes</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      const previewEl = form.querySelector('#preview');
      const save = form.querySelector('button[type=submit]');
      let plan = planListEdit(students, form.names.value);

      const update = () => {
        plan = planListEdit(students, form.names.value);
        const items = [
          ...plan.renames.map((r) => `<li>Rename: ${escapeHtml(r.from)} → <strong>${escapeHtml(r.to)}</strong></li>`),
          ...plan.adds.map((n) => `<li>Add: <strong>${escapeHtml(n)}</strong></li>`),
          ...plan.removes.map((r) => `<li class="removal">Remove: ${escapeHtml(r.name)} and their attendance in this class</li>`),
          ...plan.duplicates.map((n) => `<li>Written twice, counted once: ${escapeHtml(n)}</li>`),
        ];
        previewEl.innerHTML = hasChanges(plan) ? items.join('') : '<li class="muted">No changes yet.</li>';
        save.disabled = !hasChanges(plan);
      };
      form.names.addEventListener('input', update);
      update();

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!hasChanges(plan)) return;
        if (plan.removes.length) {
          const n = plan.removes.length;
          const ok = await confirmDialog({
            title: `Remove ${n} student${n === 1 ? '' : 's'}?`,
            message: `They’ll be taken off ${cls.name}, along with their attendance in this class.`,
            confirmLabel: 'Remove',
            danger: true,
          });
          if (!ok) return;
        }
        applyRosterEdit(cls.id, {
          renames: plan.renames.map((r) => ({ id: r.id, to: r.to })),
          adds: plan.adds,
          removeIds: plan.removes.map((r) => r.id),
        });
        close();
      });

      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-a="cancel"]')) close();
      });
    },
  });
}

// Paste names (one per line) or import a CSV, which fills the box for review first.
function addStudentsDialog(cls) {
  openModal({
    title: `Add students to ${cls.name}`,
    render(body, close) {
      body.innerHTML = `
        <form class="form" novalidate>
          <label class="field">
            <span>Names, one per line</span>
            <textarea name="names" rows="9" placeholder="Maya Johnson&#10;Liam Carter&#10;Sofía Ramírez" autofocus></textarea>
          </label>
          <p class="hint">Paste from a spreadsheet or your school system, or type a single name.
            “Last, First” is flipped to “First Last”. Names already on the roster are skipped.</p>
          <p class="field-error" hidden></p>
          <div class="modal-actions">
            <label class="btn-link file-btn">${icon('upload')}Import CSV<input type="file" accept=".csv,text/csv" hidden></label>
            <span class="spacer"></span>
            <button type="button" class="btn-secondary" data-a="cancel">Cancel</button>
            <button type="submit" class="btn-primary">Add students</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      const errorEl = form.querySelector('.field-error');
      const showError = (msg) => { errorEl.textContent = msg; errorEl.hidden = !msg; };

      form.querySelector('input[type=file]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const names = namesFromCsv(await file.text()).map((n) => n.trim()).filter(Boolean);
        if (!names.length) return showError('No names found in that file.');
        showError('');
        const current = form.names.value.trim();
        form.names.value = (current ? `${current}\n` : '') + names.join('\n');
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const names = form.names.value.split(/\r?\n/).map((n) => n.trim()).filter(Boolean);
        if (!names.length) return showError('Type or paste at least one name.');
        const added = addStudents(cls.id, names);
        if (!added) return showError('Those names are already on the roster.');
        close();
      });

      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-a="cancel"]')) close();
      });
    },
  });
}

function renameDialog(cls, student) {
  openModal({
    title: 'Rename student',
    className: 'modal-sm',
    render(body, close) {
      body.innerHTML = `
        <form class="form" novalidate>
          <label class="field">
            <span>Name</span>
            <input name="name" type="text" maxlength="80" autocomplete="off" value="${escapeHtml(student.name)}" autofocus>
          </label>
          <div class="modal-actions">
            <button type="button" class="btn-secondary" data-a="cancel">Cancel</button>
            <button type="submit" class="btn-primary">Save</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = form.name.value.replace(/\s+/g, ' ').trim();
        if (name) renameStudent(cls.id, student.id, name);
        close();
      });
      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-a="cancel"]')) close();
      });
    },
  });
}

// One CSV for every period, typed on a computer and opened here. Shows what it will do before it does it.
export function rosterDialog() {
  openModal({
    title: 'Import roster',
    render(body, close) {
      body.innerHTML = `
        <form class="form" novalidate>
          <p class="hint">One file for every period, with a Period column (1, 2, 3, 4, Advisory, 5A, 5B, 5C, 6, 7), an optional Course
            column and a Name column (or First and Last). A list from the school with Last Name, First Name and Shared Classes
            (such as “6 ROBOTICS 1111 / 01”) works as it is. New classes get Klein High’s times for that period. Names
            already on a roster are skipped. Make the file in Sheets or Excel and use it as it is (.xlsx) or save it as CSV; only the first sheet is read.</p>
          <div class="roster-plan" id="plan" hidden></div>
          <p class="field-error" hidden></p>
          <div class="modal-actions">
            <label class="btn-link file-btn">${icon('upload')}Choose file<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
            <button type="button" class="btn-link" data-a="template">${icon('download')}Download template</button>
            <span class="spacer"></span>
            <button type="button" class="btn-secondary" data-a="cancel">Cancel</button>
            <button type="submit" class="btn-primary" disabled>Import</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      const errorEl = form.querySelector('.field-error');
      const planEl = form.querySelector('#plan');
      const importBtn = form.querySelector('button[type=submit]');
      let plan = null;
      const showError = (msg) => { errorEl.textContent = msg; errorEl.hidden = !msg; };

      form.querySelector('input[type=file]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        plan = null;
        importBtn.disabled = true;
        planEl.hidden = true;
        let parsed;
        try {
          parsed = /\.xlsx$/i.test(file.name) ? rosterRowsFrom(await rowsFromXlsx(await file.arrayBuffer())) : rosterRows(await file.text());
        } catch (err) {
          return showError(err.message || 'Couldn’t read that file.');
        }
        const { rows, error } = parsed;
        if (error) return showError(error);
        const { groups, skipped } = planRoster(rows, getState().classes);
        if (!groups.length) return showError(skipped[0] ?? 'No students found in that file.');
        showError('');
        plan = groups;
        const count = (n) => `${n} student${n === 1 ? '' : 's'}`;
        planEl.innerHTML = `<ul class="plan-list">${groups.map((g) => `
          <li><strong>${escapeHtml(g.name)}</strong> · ${count(g.names.length)}
            · ${g.existingId ? 'adds to the class you have' : `new class, ${escapeHtml(timeLabel(g.startTime))}–${escapeHtml(timeLabel(g.endTime))}`}</li>`).join('')}</ul>
          ${skipped.length ? `<p class="field-error">Skipped: ${skipped.map(escapeHtml).join(' ')}</p>` : ''}`;
        planEl.hidden = false;
        importBtn.disabled = false;
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!plan) return;
        applyRoster(plan);
        close();
      });

      body.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'cancel') close();
        if (a === 'template') downloadCsv('class-checkin-roster-template.csv', ROSTER_TEMPLATE);
      });
    },
  });
}

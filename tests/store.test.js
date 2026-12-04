// Run with: node --test   (Node 22 or newer; the app itself has no dependencies.)
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// The store reads localStorage when it loads, so a stand-in has to exist before it is imported.
const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
};
globalThis.localStorage = memoryStorage();

const store = await import('../js/store.js');
const { atTime, dateKey, addDays } = await import('../js/format.js');
const { LATEST_UPDATE } = await import('../js/updates.js');

const realNow = Date.now;
const day = dateKey(new Date());
const clock = (hm) => { Date.now = () => atTime(day, hm); };

// A class starting at 8:00 with 5 minutes to be on time, and three students.
let classId, ann, bob, cy;
beforeEach(() => {
  store.resetAll();
  classId = store.addClass('Period 1', '08:00', 5);
  Date.now = () => atTime(addDays(day, -30), '07:00'); // on the roster well before any test's days
  store.addStudents(classId, ['Ann Adams', 'Bob Brown', 'Cy Clark']);
  Date.now = realNow;
  [ann, bob, cy] = store.sortedStudents(store.classById(classId)).map((s) => s.id);
});
afterEach(() => { Date.now = realNow; });

const status = (id) => store.statusFor(store.classById(classId), day, id);

// ---------- Bell schedule and late minutes ----------
test('arriving at the cutoff is present, a minute later is late', () => {
  clock('08:05');
  store.checkIn(classId, ann);
  clock('08:06');
  store.checkIn(classId, bob);
  assert.equal(status(ann), 'present');
  assert.equal(status(bob), 'late');
});

test('minutes late count from the start time, rounded up', () => {
  const cls = store.classById(classId);
  clock('08:05');
  store.checkIn(classId, ann);
  clock('08:07');
  store.checkIn(classId, bob);
  assert.equal(store.minutesLate(cls, day, ann), null);
  assert.equal(store.minutesLate(cls, day, bob), 7);
});

test('a manual status edit clears minutes late', () => {
  clock('08:09');
  store.checkIn(classId, ann);
  store.setOverride(classId, day, ann, 'present');
  assert.equal(store.minutesLate(store.classById(classId), day, ann), null);
});

test('changing one day moves the cutoff for that day only', () => {
  store.setDaySchedule(classId, day, { startTime: '09:00', lateMinutes: 5, absentMinutes: null });
  clock('08:30');
  store.checkIn(classId, ann);
  assert.equal(status(ann), 'present');
  store.setDaySchedule(classId, day, null);
  assert.equal(status(ann), 'late');
});

test('one day can have its own late minutes', () => {
  store.setDaySchedule(classId, day, { startTime: '08:00', lateMinutes: 20, absentMinutes: null });
  clock('08:15');
  store.checkIn(classId, ann);
  assert.equal(status(ann), 'present');
  assert.equal(store.classById(classId).lateMinutes, 5); // the usual number is untouched
});

test('arriving after the absent cutoff counts as absent, and the check-in is kept', () => {
  store.updateClass(classId, { absentMinutes: 15 });
  clock('08:15');
  store.checkIn(classId, ann);
  clock('08:16');
  store.checkIn(classId, bob);
  assert.equal(status(ann), 'late');
  assert.equal(status(bob), 'absent');
  assert.equal(store.minutesLate(store.classById(classId), day, bob), 16);
  assert.ok(store.dayRows(classId, day).find((r) => r.student.id === bob).checkIn);
});

test('with no absent cutoff, a late arrival stays late however late it is', () => {
  clock('11:00');
  store.checkIn(classId, ann);
  assert.equal(status(ann), 'late');
});

test('late, absent and end times are checked', () => {
  const ok = { startTime: '08:00', lateMinutes: 5 };
  assert.equal(store.bellProblem({ ...ok, absentMinutes: null }), '');
  assert.equal(store.bellProblem({ ...ok, absentMinutes: 15, endTime: '08:50' }), '');
  assert.match(store.bellProblem({ ...ok, lateMinutes: 61 }), /0 to 60/);
  assert.match(store.bellProblem({ ...ok, absentMinutes: 5 }), /more than Late after/);
  assert.match(store.bellProblem({ ...ok, absentMinutes: 2.5 }), /whole number/);
  assert.match(store.bellProblem({ ...ok, endTime: '07:59' }), /end time must be after/);
});

// ---------- Finalizing ----------
test('students stay not-yet until finalized, and finalizing can be undone', () => {
  assert.equal(status(ann), 'notyet');
  store.finalizeAttendance(classId, day);
  assert.equal(status(ann), 'absent');
  store.undoFinalize(classId, day);
  assert.equal(status(ann), 'notyet');
});

test('a day that is over counts as absent without finalizing', () => {
  assert.equal(store.statusFor(store.classById(classId), daysAgo(1), ann), 'absent');
});

// ---------- Restroom ----------
test('the first minutes allow a request but not a trip, and open exactly on time', () => {
  clock('08:09');
  assert.match(store.departureEligibility(classId, day, ann), /Trips open at 8:10/);
  assert.equal(store.requestRestroom(classId, day, ann).kind, 'waiting');
  clock('08:10');
  assert.equal(store.departureEligibility(classId, day, ann), '');
});

test('nobody leaves before class starts', () => {
  clock('07:55');
  assert.match(store.departureEligibility(classId, day, ann), /Class starts at 8:00/);
});

// ---------- The 10:10 rule: no trips in the first or last minutes of class ----------
test('with an end time, trips close in the last minutes of class', () => {
  store.updateClass(classId, { endTime: '08:50' });
  clock('08:39');
  assert.equal(store.departureEligibility(classId, day, ann), '');
  clock('08:40');
  assert.match(store.departureEligibility(classId, day, ann), /last 10 minutes of class \(after 8:40/);
  clock('08:50');
  assert.match(store.departureEligibility(classId, day, ann), /Class is over/);
});

test('nobody joins the waitlist once trips have closed for the day', () => {
  store.updateClass(classId, { endTime: '08:50' });
  clock('08:45');
  assert.equal(store.requestRestroom(classId, day, ann).kind, 'error');
  assert.equal(store.restroomSummary(classId, day).queue.length, 0);
});

test('a student who is out can come back after trips close, and an override can still send one out', () => {
  store.updateClass(classId, { endTime: '08:50' });
  clock('08:30');
  store.markOut(classId, day, ann);
  clock('08:45');
  assert.equal(store.markReturned(classId, day, ann).kind, 'returned');
  assert.equal(store.markOut(classId, day, bob, 'emergency').kind, 'out');
});

test('a class with no end time has no last-minutes block', () => {
  clock('08:59');
  assert.equal(store.departureEligibility(classId, day, ann), '');
});

test('one day can have its own end time', () => {
  store.updateClass(classId, { endTime: '08:50' });
  store.setDaySchedule(classId, day, { startTime: '08:00', endTime: '09:30', lateMinutes: 5, absentMinutes: null });
  clock('08:45');
  assert.equal(store.departureEligibility(classId, day, ann), '');
});

test('with a free slot, a request sends the student out right away', () => {
  clock('08:20');
  assert.equal(store.requestRestroom(classId, day, ann).kind, 'out');
  assert.equal(store.restroomSummary(classId, day).active.length, 1);
});

test('the waitlist is first come first served and respects capacity', () => {
  clock('08:05');
  store.requestRestroom(classId, day, bob);
  store.requestRestroom(classId, day, ann);
  clock('08:10');
  assert.match(store.departureEligibility(classId, day, ann), /ahead/);
  assert.equal(store.markOut(classId, day, bob).kind, 'out');
  assert.match(store.departureEligibility(classId, day, ann), /full/);
  assert.equal(store.markOut(classId, day, ann).kind, 'error');
  clock('08:15');
  store.markReturned(classId, day, bob);
  assert.equal(store.departureEligibility(classId, day, ann), '');
});

test('capacity comes from Settings', () => {
  store.setRestroomRules(2, 0);
  clock('08:01');
  assert.equal(store.requestRestroom(classId, day, ann).kind, 'out');
  assert.equal(store.requestRestroom(classId, day, bob).kind, 'out');
  assert.equal(store.requestRestroom(classId, day, cy).kind, 'waiting');
});

test('a teacher override needs a reason, skips the limits, and keeps the reason', () => {
  clock('08:02');
  assert.equal(store.markOut(classId, day, ann).kind, 'error');
  assert.equal(store.markOut(classId, day, ann, 'asked to go').kind, 'out');
  assert.equal(store.restroomSummary(classId, day).active[0].overrideReason, 'asked to go');
});

test('returns total up trips, students and time out', () => {
  clock('08:10');
  store.markOut(classId, day, ann);
  clock('08:20');
  store.markReturned(classId, day, ann);
  store.markOut(classId, day, ann);
  clock('08:25');
  const sum = store.restroomSummary(classId, day);
  assert.equal(sum.trips.length, 2);
  assert.equal(sum.unique, 1);
  assert.equal(sum.completedMs, 10 * 60000);
  assert.equal(sum.totalMs, 15 * 60000);
  assert.equal(store.markReturned(classId, day, bob).kind, 'error');
});

test('trips can only start on today’s date', () => {
  clock('08:20');
  assert.equal(store.requestRestroom(classId, '2020-01-01', ann).kind, 'error');
});

test('removing a student or a class removes their trips and waitlist spots', () => {
  clock('08:05');
  store.requestRestroom(classId, day, ann);
  clock('08:15');
  store.markOut(classId, day, bob);
  store.removeStudent(classId, ann);
  assert.equal(store.getState().queue.length, 0);
  store.deleteClass(classId);
  assert.equal(store.getState().trips.length, 0);
});

// ---------- Student history ----------
const clockOn = (date, hm) => { Date.now = () => atTime(date, hm); };
const daysAgo = (n) => addDays(day, -n);

test('student history lists class days newest first with status, check-in and minutes late', () => {
  clockOn(daysAgo(2), '08:03');
  store.checkIn(classId, ann);
  clockOn(daysAgo(1), '08:09');
  store.checkIn(classId, ann);
  clock('08:02');
  store.checkIn(classId, bob);
  const { days } = store.studentHistory(classId, ann);
  assert.deepEqual(days.map((d) => d.date), [day, daysAgo(1), daysAgo(2)]);
  assert.deepEqual(days.map((d) => d.status), ['notyet', 'late', 'present']);
  assert.deepEqual(days.map((d) => d.minutesLate), [null, 9, null]);
  assert.equal(days[0].checkIn, null);
  assert.equal(days[2].checkIn.at, atTime(daysAgo(2), '08:03'));
});

test('student history counts present, late, absent and not yet', () => {
  clockOn(daysAgo(3), '08:01');
  store.checkIn(classId, bob); // Ann has no check-in that day, which is over: absent
  clockOn(daysAgo(2), '08:03');
  store.checkIn(classId, ann);
  clockOn(daysAgo(1), '08:09');
  store.checkIn(classId, ann);
  clock('08:02');
  store.checkIn(classId, bob);
  assert.deepEqual(store.studentHistory(classId, ann).counts, { present: 1, late: 1, absent: 1, notyet: 1 });
});

test('an edited day shows as overridden with no minutes late', () => {
  clockOn(daysAgo(1), '08:09');
  store.checkIn(classId, ann);
  clock('08:00');
  store.setOverride(classId, daysAgo(1), ann, 'present');
  const [edited] = store.studentHistory(classId, ann).days;
  assert.deepEqual([edited.status, edited.overridden, edited.minutesLate], ['present', true, null]);
});

test('student history lists only that student’s trips in that class, with the override reason', () => {
  clockOn(daysAgo(1), '08:20');
  store.markOut(classId, daysAgo(1), ann);
  clockOn(daysAgo(1), '08:25');
  store.markReturned(classId, daysAgo(1), ann);
  clock('08:15');
  store.markOut(classId, day, ann);
  clock('08:20');
  store.markReturned(classId, day, ann);
  store.markOut(classId, day, bob);
  clock('08:25');
  store.markReturned(classId, day, bob);
  clock('08:32');
  store.markOut(classId, day, ann, 'Nurse pass');
  const { trips, days } = store.studentHistory(classId, ann);
  assert.deepEqual(trips.map((t) => [t.date, t.departedAt, t.returnedAt, t.overrideReason]), [
    [day, atTime(day, '08:32'), null, 'Nurse pass'],
    [day, atTime(day, '08:15'), atTime(day, '08:20'), ''],
    [daysAgo(1), atTime(daysAgo(1), '08:20'), atTime(daysAgo(1), '08:25'), ''],
  ]);
  assert.deepEqual(days.map((d) => d.date), [day, daysAgo(1)]); // a trip makes it a class day
});

test('days with no records for the class are skipped', () => {
  const other = store.addClass('Period 2', '09:00', 5);
  store.addStudents(other, ['Dee Dunn']);
  clockOn(daysAgo(2), '08:03');
  store.checkIn(classId, ann);
  clockOn(daysAgo(1), '09:01');
  store.checkIn(other, store.classById(other).students[0].id); // another class's day doesn't count here
  clock('08:00');
  assert.deepEqual(store.studentHistory(classId, bob).days.map((d) => [d.date, d.status]), [[daysAgo(2), 'absent']]);
  assert.equal(store.studentHistory(classId, 'gone'), null);
});

test('a student added later has history only from the day they joined, and the date survives a backup', () => {
  clockOn(daysAgo(2), '08:01');
  store.checkIn(classId, ann);
  clockOn(daysAgo(1), '07:30');
  store.addStudents(classId, ['Eve Evans']);
  const eve = store.classById(classId).students.find((s) => s.name === 'Eve Evans').id;
  clockOn(daysAgo(1), '08:02');
  store.checkIn(classId, ann);
  clock('08:00');
  assert.deepEqual(store.studentHistory(classId, eve).days.map((d) => [d.date, d.status]), [[daysAgo(1), 'absent']]);
  assert.equal(store.studentHistory(classId, bob).days.length, 2);
  store.restoreBackup(store.readBackup(store.backupText()));
  assert.equal(store.classById(classId).students.find((s) => s.id === eve).addedOn, daysAgo(1));
});

test('before a student was added they show as not added yet, and an edit still counts', () => {
  clockOn(daysAgo(2), '08:01');
  store.checkIn(classId, ann);
  clockOn(daysAgo(1), '07:30');
  store.addStudents(classId, ['Eve Evans']);
  const eve = store.classById(classId).students.find((s) => s.name === 'Eve Evans').id;
  clock('08:00');
  const cls = store.classById(classId);
  assert.deepEqual(
    [daysAgo(2), daysAgo(1), day].map((d) => store.statusFor(cls, d, eve)), ['notadded', 'absent', 'notyet']);
  assert.equal(store.STATUSES.notadded, 'Not added yet');
  assert.equal(store.dayRows(classId, daysAgo(2)).find((r) => r.student.id === eve).status, 'notadded');
  store.markRestPresent(classId, daysAgo(2)); // marks Bob and Cy present, leaves Eve alone
  assert.deepEqual([bob, cy, eve].map((id) => store.statusFor(cls, daysAgo(2), id)), ['present', 'present', 'notadded']);
  store.setOverride(classId, daysAgo(2), eve, 'late');
  assert.equal(store.statusFor(cls, daysAgo(2), eve), 'late');
  const history = store.studentHistory(classId, eve);
  assert.deepEqual(history.days.map((d) => [d.date, d.status, d.overridden]), [[daysAgo(2), 'late', true]]);
  assert.equal(history.counts.late, 1);
  store.setOverride(classId, daysAgo(2), eve, null);
  assert.equal(store.statusFor(cls, daysAgo(2), eve), 'notadded');
});

test('students from an old backup, with no added date, stay absent on past days', () => {
  store.restoreBackup(store.readBackup(JSON.stringify({
    app: 'class-checkin-v1',
    classes: [{ id: 'o', name: 'Old', lateAfter: '08:00', students: [{ id: 'p', name: 'Pat Old' }, { id: 'q', name: 'Quinn Old' }] }],
    checkIns: [{ id: 'z', classId: 'o', studentId: 'p', date: daysAgo(3), at: atTime(daysAgo(3), '07:59') }],
  })));
  const cls = store.classById('o');
  assert.equal(store.statusFor(cls, daysAgo(3), 'q'), 'absent');
  assert.equal(store.getState().checkIns.length, 1);
  assert.equal(cls.students.length, 2);
});

// ---------- Period 7 demo ----------
test('the demo has its own clock, its own records, and resets without touching real classes', () => {
  store.openDemo();
  const demo = store.demoClass();
  clock('08:20'); // the real time when the demo clock is set
  assert.equal(store.setDemoClock(atTime(day, '14:10')), '');
  assert.equal(store.nowFor(demo.id), atTime(day, '14:10'));
  clock('08:21'); // a real minute later, the demo clock has moved a minute too
  assert.equal(store.nowFor(demo.id), atTime(day, '14:11'));
  store.requestRestroom(demo.id, store.todayFor(demo), demo.students[0].id);
  assert.match(store.setDemoClock(atTime(day, '14:00')), /before a trip/);
  store.resetDemo();
  assert.equal(store.getState().trips.length, 0);
  assert.equal(store.getState().classes.length, 2); // the real class and the demo
});

test('demo data includes past restroom trips that show in a student’s history', () => {
  store.loadDemo();
  const { trips, checkIns, classes } = store.getState();
  assert.equal(checkIns.length, 218); // the demo check-ins are the same as before trips were added
  assert.ok(trips.length >= 2 * 5 * classes.length);
  assert.ok(trips.every((t) => t.returnedAt > t.departedAt && t.date === undefined && t.sessionId === `${t.classId}|${dateKey(new Date(t.departedAt))}`));
  const nurse = trips.find((t) => t.overrideReason === 'Nurse pass');
  const history = store.studentHistory(nurse.classId, nurse.studentId);
  assert.ok(history.trips.some((t) => t.id === nurse.id && t.overrideReason === 'Nurse pass'));
  const twice = trips.find((t) => trips.some((o) => o !== t && o.studentId === t.studentId && o.sessionId === t.sessionId));
  assert.ok(twice, 'one student goes twice on one day');
});

// ---------- Saving ----------
test('a backup brings back trips, finalized days and the restroom rules', () => {
  store.setRestroomRules(3, 7);
  clock('08:20');
  store.requestRestroom(classId, day, ann);
  store.finalizeAttendance(classId, day);
  const text = store.backupText();
  store.resetAll();
  store.restoreBackup(store.readBackup(text));
  assert.equal(store.restroomSummary(classId, day).active.length, 1);
  assert.equal(status(bob), 'absent');
  assert.deepEqual(
    [store.getState().settings.capacity, store.getState().settings.restrictionMinutes], [3, 7]);
});

test('a backup from before start times and trips still restores', () => {
  const old = JSON.stringify({
    app: 'class-checkin-v1',
    pin: '4321',
    classes: [{ id: 'c', name: 'Old', lateAfter: '09:05', students: [{ id: 's', name: 'Sam Old' }] }],
    checkIns: [],
    overrides: {},
  });
  store.restoreBackup(store.readBackup(old));
  const cls = store.classById('c');
  assert.deepEqual([cls.startTime, cls.lateMinutes, cls.lateAfter], ['09:05', 0, undefined]);
  assert.equal(store.getState().trips.length, 0);
  assert.equal(store.getState().settings.pin, '4321');
});

test('setPin with no PIN changes only the hint, and the hint survives a backup', () => {
  store.setPin('2468', 'my lucky number');
  store.setPin('', '  the other one  ');
  assert.deepEqual([store.getState().settings.pin, store.getState().settings.pinHint], ['2468', 'the other one']);
  store.setPin('', 'x'.repeat(200));
  assert.equal(store.getState().settings.pinHint.length, 120);
  store.setPin('', 'kept');
  const backup = store.readBackup(store.backupText());
  assert.equal(backup.pinHint, 'kept');
  store.resetAll();
  store.restoreBackup(backup);
  assert.deepEqual([store.getState().settings.pin, store.getState().settings.pinHint], ['2468', 'kept']);
});

test('a backup with no hint restores with an empty hint', () => {
  store.restoreBackup(store.readBackup(JSON.stringify({ app: 'class-checkin-v1', pin: '4321', classes: [], checkIns: [] })));
  assert.equal(store.getState().settings.pinHint, '');
});

test('a backup with start-time-only day changes keeps those days, with the class’s other numbers', () => {
  const earlier = JSON.stringify({
    app: 'class-checkin-v1',
    classes: [{
      id: 'c', name: 'Earlier', startTime: '08:00', lateMinutes: 5, dayStarts: { '2026-11-02': '09:30' },
      students: [{ id: 's', name: 'Sam Earlier' }],
    }],
    checkIns: [],
  });
  store.restoreBackup(store.readBackup(earlier));
  const cls = store.classById('c');
  assert.deepEqual(
    store.scheduleFor(cls, '2026-11-02'), { startTime: '09:30', endTime: null, lateMinutes: 5, absentMinutes: null });
  assert.equal(cls.dayStarts, undefined);
  assert.equal(cls.absentMinutes, null);
});

test('an old save upgrades on load and keeps a copy of the original', async () => {
  const saved = JSON.stringify({
    classes: [{ id: 'c', name: 'Old', lateAfter: '09:05', students: [{ id: 's', name: 'Sam Old' }] }],
    checkIns: [{ id: 'x', classId: 'c', studentId: 's', date: day, at: atTime(day, '09:07') }],
    overrides: {},
  });
  globalThis.localStorage = memoryStorage({ 'class-checkin-v1': saved });
  const fresh = await import('../js/store.js?old-save'); // a second copy of the module that reads the new storage
  const cls = fresh.classById('c');
  assert.deepEqual([cls.startTime, cls.lateMinutes], ['09:05', 0]);
  assert.equal(fresh.statusFor(cls, day, 's'), 'late');
  assert.equal(globalThis.localStorage.getItem('class-checkin-v1-backup'), saved);
});

test('student history works on an old save and a pre-trips backup, and nothing is lost', async () => {
  const saved = JSON.stringify({
    classes: [{ id: 'c', name: 'Old', lateAfter: '09:05', students: [{ id: 's', name: 'Sam Old' }, { id: 't', name: 'Tia Old' }] }],
    checkIns: [
      { id: 'x', classId: 'c', studentId: 's', date: daysAgo(1), at: atTime(daysAgo(1), '09:07') },
      { id: 'y', classId: 'c', studentId: 't', date: day, at: atTime(day, '09:00') },
    ],
    overrides: {},
  });
  globalThis.localStorage = memoryStorage({ 'class-checkin-v1': saved });
  const fresh = await import('../js/store.js?old-history');
  const history = fresh.studentHistory('c', 's');
  assert.deepEqual(history.days.map((d) => [d.date, d.status]), [[day, 'notyet'], [daysAgo(1), 'late']]);
  assert.deepEqual(history.trips, []);
  assert.equal(fresh.getState().checkIns.length, 2);
  assert.equal(fresh.classById('c').students.length, 2);
  assert.equal(globalThis.localStorage.getItem('class-checkin-v1-backup'), saved);

  // A backup from before start times and trips restores, and history reads it.
  const backup = JSON.stringify({
    app: 'class-checkin-v1',
    classes: [{ id: 'b', name: 'Backup', lateAfter: '08:00', students: [{ id: 'u', name: 'Uma Backup' }] }],
    checkIns: [{ id: 'z', classId: 'b', studentId: 'u', date: daysAgo(2), at: atTime(daysAgo(2), '07:58') }],
    overrides: {},
  });
  fresh.restoreBackup(fresh.readBackup(backup));
  assert.deepEqual(fresh.studentHistory('b', 'u').days.map((d) => [d.date, d.status]), [[daysAgo(2), 'present']]);
  assert.equal(fresh.getState().checkIns.length, 1);
  assert.equal(fresh.getState().trips.length, 0);
});

// ---------- Backup reminder and update log ----------
const DAY_MS = 86400000;

test('no backup reminder on a new device, or after a week with nothing checked in', () => {
  const start = store.getState().settings.startedAt;
  assert.equal(store.backupReminder(start + 30 * DAY_MS), null);
});

test('a week after the device started, with a check-in since, the teacher is reminded', () => {
  const start = store.getState().settings.startedAt;
  Date.now = () => start + 60000;
  store.checkIn(classId, ann);
  Date.now = realNow;
  assert.equal(store.backupReminder(start + 6 * DAY_MS), null);
  assert.deepEqual(store.backupReminder(start + 8 * DAY_MS), { days: 8, never: true });
});

test('downloading a backup starts the week over, and only newer check-ins bring the reminder back', () => {
  const start = store.getState().settings.startedAt;
  Date.now = () => start + 60000;
  store.checkIn(classId, ann);
  Date.now = realNow;
  store.markBackedUp(start + 8 * DAY_MS);
  assert.equal(store.backupReminder(start + 20 * DAY_MS), null); // nothing new since the backup
  Date.now = () => start + 9 * DAY_MS;
  store.checkIn(classId, bob);
  Date.now = realNow;
  assert.equal(store.backupReminder(start + 14 * DAY_MS), null);
  assert.deepEqual(store.backupReminder(start + 16 * DAY_MS), { days: 8, never: false });
});

test('the update log shows once: a new save has seen it, an older one has not, dismissing marks it seen', () => {
  assert.equal(store.getState().settings.seenUpdate, LATEST_UPDATE);
  store.markUpdateSeen('older');
  assert.equal(store.getState().settings.seenUpdate, 'older');
  store.markUpdateSeen();
  assert.equal(store.getState().settings.seenUpdate, LATEST_UPDATE);
});

// ---------- Roster import ----------
test('applyRoster makes new classes with their times and skips names already there', () => {
  const result = store.applyRoster([
    { name: 'Period 1', existingId: classId, names: ['Ann Adams', 'Dee Davis'], startTime: '07:15', endTime: '08:03' },
    { name: 'Period 3 - Art', existingId: null, names: ['Eli Evans', 'Fay Ford'], startTime: '09:03', endTime: '09:51' },
  ]);
  assert.deepEqual(result, { classesAdded: 1, studentsAdded: 3 });
  const art = store.getState().classes.find((c) => c.name === 'Period 3 - Art');
  assert.equal(art.startTime, '09:03');
  assert.equal(art.endTime, '09:51');
  assert.equal(art.lateMinutes, 5);
  assert.equal(art.students.length, 2);
  assert.equal(store.classById(classId).students.length, 4);
});

// ---------- A copy of the data from before an update ----------
test('a new version keeps the data it found as a backup, once, and the backup restores', async () => {
  const saved = JSON.stringify({
    settings: { pin: '4321' },
    classes: [{ id: 'c1', name: 'Period 1', lateAfter: '08:05', students: [{ id: 's1', name: 'Ann Adams' }] }], // an old-format class
    checkIns: [{ id: 'x1', classId: 'c1', studentId: 's1', date: '2026-11-02', at: 1 }],
  });
  const real = globalThis.localStorage;
  const disk = memoryStorage({ 'class-checkin-v1': saved, 'class-checkin-v1-version': 'an-older-version' });
  globalThis.localStorage = disk;
  let text;
  try { text = (await import('../js/store.js?upgrade-test')).preUpdateBackup(); } finally { globalThis.localStorage = real; }

  const backup = JSON.parse(text);
  assert.equal(backup.app, 'class-checkin-v1');
  assert.equal(backup.pin, '4321');
  assert.equal(backup.classes[0].students[0].name, 'Ann Adams');
  assert.equal(backup.checkIns.length, 1);
  assert.doesNotThrow(() => store.readBackup(text));

  // The same version opening the data again leaves the copy alone.
  disk.setItem('class-checkin-v1', JSON.stringify({ ...JSON.parse(saved), checkIns: [] }));
  globalThis.localStorage = disk;
  let again;
  try { again = (await import('../js/store.js?upgrade-test-2')).preUpdateBackup(); } finally { globalThis.localStorage = real; }
  assert.equal(JSON.parse(again).checkIns.length, 1);
});

test('with no copy, there is no pre-update backup', () => {
  localStorage.removeItem('class-checkin-v1-before-update');
  assert.equal(store.preUpdateBackup(), null);
});

// ---------- First run ----------
test('a device with nothing saved starts with no classes; the demo is only loaded on request', async () => {
  const real = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  let fresh;
  try { fresh = await import('../js/store.js?first-run'); } finally { globalThis.localStorage = real; }
  assert.deepEqual(fresh.getState().classes, []);
  assert.deepEqual(fresh.getState().checkIns, []);
  assert.equal(fresh.getState().currentClassId, null);
});

// ---------- Removing and editing several students ----------
test('removeStudents erases each student and their attendance in one save', () => {
  clock('08:00'); store.checkIn(classId, ann); store.checkIn(classId, bob); store.checkIn(classId, cy);
  store.setOverride(classId, day, bob, 'late');
  store.markOut(classId, day, ann);
  let saves = 0;
  const stop = store.subscribe(() => { saves += 1; });
  store.removeStudents(classId, [ann, bob]);
  stop();
  assert.equal(saves, 1);
  const cls = store.classById(classId);
  assert.deepEqual(cls.students.map((s) => s.id), [cy]);
  const state = store.getState();
  assert.deepEqual(state.checkIns.map((x) => x.studentId), [cy]);
  assert.equal(state.trips.length, 0);
  assert.deepEqual(Object.keys(state.overrides), []);
});

test('applyRosterEdit renames keep attendance, adds join today, removals erase', () => {
  clock('08:00'); store.checkIn(classId, bob); store.checkIn(classId, cy);
  store.applyRosterEdit(classId, {
    renames: [{ id: bob, to: 'Bob Browne' }],
    adds: ['Dee Davis', 'ann adams'], // the second is already on the roster
    removeIds: [cy],
  });
  const cls = store.classById(classId);
  assert.deepEqual(cls.students.map((s) => s.name).sort(), ['Ann Adams', 'Bob Browne', 'Dee Davis']);
  assert.equal(cls.students.find((s) => s.name === 'Dee Davis').addedOn, day);
  assert.equal(store.getState().checkIns.filter((x) => x.studentId === bob).length, 1);
  assert.equal(store.getState().checkIns.some((x) => x.studentId === cy), false);
});

// ---------- Class order ----------
test('moveClass swaps a class with its neighbour and stops at the ends', () => {
  const second = store.addClass('Period 2', '08:09', 5);
  const third = store.addClass('Period 3', '09:03', 5);
  const order = () => store.getState().classes.map((c) => c.name);
  assert.deepEqual(order(), ['Period 1', 'Period 2', 'Period 3']);
  store.moveClass(third, -1);
  assert.deepEqual(order(), ['Period 1', 'Period 3', 'Period 2']);
  store.moveClass(classId, -1); // already first
  store.moveClass(second, 1); // already last
  assert.deepEqual(order(), ['Period 1', 'Period 3', 'Period 2']);
  store.moveClass(classId, 1);
  assert.deepEqual(order(), ['Period 3', 'Period 1', 'Period 2']);
  assert.equal(store.classById(classId).students.length, 3); // nothing else about the class changed
});

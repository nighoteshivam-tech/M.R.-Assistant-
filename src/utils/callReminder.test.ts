import assert from 'node:assert/strict';
import test from 'node:test';
import type { BaseDoctor, DoctorSchedule, SnoozedReminderEntry } from '../types';
import {
  buildCalendarMonthGrid,
  evaluateDueReminders,
  formatLiveClock,
  getDayOfWeekFromDate,
  getReminderTriggerPreview,
  getScheduledCallsForDate,
  getWeekOfMonthIndex,
  matchesDateSchedule,
  parseISODateLocal,
  resolveScheduleStartTime,
  toLocalISODate,
} from './callReminder';

const sampleDoctors: BaseDoctor[] = [
  { sr: 1, name: 'AAESHAN SHAIKH', location: 'SHAHGANJ' },
  { sr: 2, name: 'ABDUL JABBER', location: 'SHAHGANJ' },
  { sr: 3, name: 'ABHAY POHEKAR', location: 'CIDCO' },
];

test('toLocalISODate and parseISODateLocal preserve local calendar dates', () => {
  const d = new Date(2026, 11, 14, 23, 45, 0); // Dec 14, 2026 11:45 PM
  assert.equal(toLocalISODate(d), '2026-12-14');
  const parsed = parseISODateLocal('2026-12-14');
  assert.ok(parsed);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 11);
  assert.equal(parsed.getDate(), 14);
  assert.equal(parseISODateLocal('2026-02-31'), null);
});

test('getDayOfWeekFromDate and getWeekOfMonthIndex map Monday-Saturday and Weeks 1-4', () => {
  const dec14Mon = new Date(2026, 11, 14, 10, 0, 0); // Mon Dec 14 2026 -> Week 2
  assert.equal(getDayOfWeekFromDate(dec14Mon), 'Mon');
  assert.equal(getWeekOfMonthIndex(dec14Mon), 2);

  const dec1Tue = new Date(2026, 11, 1, 9, 0, 0); // Tue Dec 1 -> Week 1
  assert.equal(getDayOfWeekFromDate(dec1Tue), 'Tue');
  assert.equal(getWeekOfMonthIndex(dec1Tue), 1);

  const dec29Tue = new Date(2026, 11, 29, 9, 0, 0); // Day 29 caps at Week 4
  assert.equal(getWeekOfMonthIndex(dec29Tue), 4);

  const dec13Sun = new Date(2026, 11, 13, 9, 0, 0);
  assert.equal(getDayOfWeekFromDate(dec13Sun), 'Sun');
});

test('matchesDateSchedule handles exact callDate, recurring weekday+cycle, and Sundays', () => {
  const dec14Mon = new Date(2026, 11, 14, 10, 0, 0); // Mon Week 2
  const dec21Mon = new Date(2026, 11, 21, 10, 0, 0); // Mon Week 3
  const dec13Sun = new Date(2026, 11, 13, 10, 0, 0); // Sun

  const datedOnly: DoctorSchedule = {
    days: [],
    daily: false,
    weekCycle: 'all_weeks',
    slot: 'morning',
    startTime: '10:30',
    endTime: '',
    priority: 'A',
    callDate: '2026-12-14',
    reminderEnabled: true,
    reminderMinutesBefore: 10,
  };
  assert.equal(matchesDateSchedule(datedOnly, dec14Mon), true);
  assert.equal(matchesDateSchedule(datedOnly, dec21Mon), false);

  const w2w4Mon: DoctorSchedule = {
    days: ['Mon'],
    daily: false,
    weekCycle: 'w2_w4',
    slot: 'evening',
    startTime: '18:00',
    endTime: '',
    priority: 'B',
  };
  assert.equal(matchesDateSchedule(w2w4Mon, dec14Mon), true);
  assert.equal(matchesDateSchedule(w2w4Mon, dec21Mon), false);
  assert.equal(matchesDateSchedule(w2w4Mon, dec13Sun), false);
});

test('resolveScheduleStartTime falls back to OPD slot defaults when exact time omitted', () => {
  assert.equal(
    resolveScheduleStartTime({
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'morning',
      startTime: '',
      endTime: '',
      priority: '',
    }),
    '10:00'
  );
  assert.equal(
    resolveScheduleStartTime({
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'evening',
      startTime: '19:15',
      endTime: '',
      priority: '',
    }),
    '19:15'
  );
});

test('getScheduledCallsForDate sorts chronologically and calculates statuses', () => {
  const now = new Date(2026, 11, 14, 10, 25, 0); // Mon Dec 14, 10:25 AM
  const schedulesMap: Record<number, DoctorSchedule> = {
    1: {
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'evening',
      startTime: '18:00',
      endTime: '',
      priority: 'A',
      reminderEnabled: true,
      reminderMinutesBefore: 15,
    },
    2: {
      days: [],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'morning',
      startTime: '10:30',
      endTime: '',
      priority: 'B',
      callDate: '2026-12-14',
      reminderEnabled: true,
      reminderMinutesBefore: 5,
    },
    3: {
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'morning',
      startTime: '09:30',
      endTime: '',
      priority: '',
    },
  };

  const agenda = getScheduledCallsForDate(sampleDoctors, schedulesMap, new Set([3]), now, now);
  assert.deepEqual(
    agenda.map((i) => i.doctor.sr),
    [3, 2, 1]
  );
  assert.equal(agenda[0].status, 'visited');
  assert.equal(agenda[1].status, 'due_soon');
  assert.equal(agenda[1].minutesUntilCall, 5);
  assert.equal(agenda[2].status, 'upcoming');
});

test('evaluateDueReminders triggers at lead time, avoids duplicates, and respects visited/snooze', () => {
  const now = new Date(2026, 11, 14, 10, 20, 15); // 10:20:15 AM
  const schedulesMap: Record<number, DoctorSchedule> = {
    1: {
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'morning',
      startTime: '10:30',
      endTime: '',
      priority: 'A',
      reminderEnabled: true,
      reminderMinutesBefore: 10, // triggers at 10:20
    },
    2: {
      days: ['Mon'],
      daily: false,
      weekCycle: 'all_weeks',
      slot: 'morning',
      startTime: '10:30',
      endTime: '',
      priority: 'B',
      reminderEnabled: true,
      reminderMinutesBefore: 0, // triggers at 10:30 -> not due yet
    },
  };

  const firedKeys = new Set<string>();
  const firstPass = evaluateDueReminders({
    doctors: sampleDoctors,
    schedulesMap,
    notesMap: { 1: 'Carry samples' },
    visitedSet: new Set(),
    now,
    firedKeys,
    snoozedMap: {},
  });

  assert.equal(firstPass.length, 1);
  assert.equal(firstPass[0].doctorSr, 1);
  assert.equal(firstPass[0].note, 'Carry samples');

  firedKeys.add(firstPass[0].reminderKey);
  const secondPass = evaluateDueReminders({
    doctors: sampleDoctors,
    schedulesMap,
    notesMap: {},
    visitedSet: new Set(),
    now,
    firedKeys,
    snoozedMap: {},
  });
  assert.equal(secondPass.length, 0);

  // Snooze check: becomes due once now >= snoozeUntilMs
  const snoozedMap: Record<number, SnoozedReminderEntry> = {
    2: {
      doctorSr: 2,
      snoozeUntilMs: now.getTime() - 1000,
      callDate: '2026-12-14',
      callTimeLabel: '10:30 AM',
    },
  };
  const snoozePass = evaluateDueReminders({
    doctors: sampleDoctors,
    schedulesMap,
    notesMap: {},
    visitedSet: new Set(),
    now,
    firedKeys,
    snoozedMap,
  });
  assert.equal(snoozePass.length, 1);
  assert.equal(snoozePass[0].doctorSr, 2);
  assert.equal(snoozePass[0].isSnoozed, true);

  // Visited doctor should not trigger
  const visitedPass = evaluateDueReminders({
    doctors: sampleDoctors,
    schedulesMap,
    notesMap: {},
    visitedSet: new Set([2]),
    now,
    firedKeys,
    snoozedMap,
  });
  assert.equal(visitedPass.length, 0);
});

test('formatLiveClock, getReminderTriggerPreview, and buildCalendarMonthGrid format accurately', () => {
  const d = new Date(2026, 11, 14, 16, 5, 9);
  assert.equal(formatLiveClock(d), '4:05:09 PM');
  assert.equal(
    getReminderTriggerPreview('16:30', 15, '2026-12-14'),
    'Reminder alerts at 4:15 PM on Mon, Dec 14'
  );

  const cells = buildCalendarMonthGrid(2026, 11, d);
  assert.equal(cells.length, 42);
  const todayCell = cells.find((c) => c.isoDate === '2026-12-14');
  assert.ok(todayCell);
  assert.equal(todayCell.isToday, true);
  assert.equal(todayCell.inCurrentMonth, true);
});

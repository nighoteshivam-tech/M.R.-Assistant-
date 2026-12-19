import { FULL_DAY_NAMES, TIME_SLOTS } from '../data/doctors';
import type {
  ActiveCallAlert,
  BaseDoctor,
  DayOfWeek,
  DoctorCallAgendaItem,
  DoctorSchedule,
  ReminderLeadMinutes,
  SnoozedReminderEntry,
  WeekCycleId,
} from '../types';
import { format12Hour, hasSchedule } from './schedule';

const JS_DAY_TO_APP_DAY: (DayOfWeek | 'Sun')[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

export function toLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseISODateLocal(isoDate?: string): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const parsed = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function getDayOfWeekFromDate(date: Date): DayOfWeek | 'Sun' {
  return JS_DAY_TO_APP_DAY[date.getDay()];
}

export function getWeekOfMonthIndex(date: Date): 1 | 2 | 3 | 4 {
  const week = Math.floor((date.getDate() - 1) / 7) + 1;
  return Math.min(4, Math.max(1, week)) as 1 | 2 | 3 | 4;
}

export function matchesWeekCycle(
  weekCycle: WeekCycleId | undefined,
  weekOfMonth: 1 | 2 | 3 | 4
): boolean {
  const cycle = weekCycle || 'all_weeks';
  if (cycle === 'all_weeks') return true;
  if (cycle === 'w1_w3') return weekOfMonth === 1 || weekOfMonth === 3;
  if (cycle === 'w2_w4') return weekOfMonth === 2 || weekOfMonth === 4;
  if (cycle === 'w1_only') return weekOfMonth === 1;
  return true;
}

export function matchesDateSchedule(
  schedule: DoctorSchedule | undefined,
  date: Date
): boolean {
  if (!schedule || !hasSchedule(schedule)) return false;

  const targetIso = toLocalISODate(date);
  if (schedule.callDate && schedule.callDate === targetIso) {
    return true;
  }

  const dayOfWeek = getDayOfWeekFromDate(date);
  if (dayOfWeek === 'Sun') {
    return false;
  }

  const hasRecurringDays =
    Boolean(schedule.daily) || (Array.isArray(schedule.days) && schedule.days.length > 0);
  if (!hasRecurringDays) {
    return false;
  }

  const matchesDayOfWeek = Boolean(schedule.daily) || schedule.days.includes(dayOfWeek);
  if (!matchesDayOfWeek) {
    return false;
  }

  return matchesWeekCycle(schedule.weekCycle, getWeekOfMonthIndex(date));
}

export function resolveScheduleStartTime(schedule?: DoctorSchedule): string {
  if (!schedule) return '';
  if (schedule.startTime && /^\d{2}:\d{2}$/.test(schedule.startTime)) {
    return schedule.startTime;
  }
  if (schedule.slot) {
    const slotObj = TIME_SLOTS.find((s) => s.id === schedule.slot);
    if (slotObj) return slotObj.defaultStart;
  }
  return '';
}

export function getTimeMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatHHMMFromDate(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function addMinutesToDateHHMM(date: Date, deltaMinutes: number): string {
  const shifted = new Date(date.getTime() + deltaMinutes * 60_000);
  return formatHHMMFromDate(shifted);
}

export function formatLiveClock(date: Date): string {
  let hours = date.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${mins}:${secs} ${ampm}`;
}

export function formatFullCalendarDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortCalendarDate(isoDate?: string): string {
  const parsed = parseISODateLocal(isoDate);
  if (!parsed) return isoDate || '';
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatCountdownMinutes(minutesDiff: number): string {
  if (minutesDiff <= 0) return 'Now';
  if (minutesDiff < 60) return `In ${minutesDiff}m`;
  const hrs = Math.floor(minutesDiff / 60);
  const rem = minutesDiff % 60;
  return rem === 0 ? `In ${hrs}h` : `In ${hrs}h ${rem}m`;
}

export function getReminderLeadLabel(minutes?: ReminderLeadMinutes): string {
  const mins = minutes ?? 0;
  if (mins === 0) return 'At call time';
  return `${mins}m before`;
}

export function getReminderTriggerPreview(
  startTime: string,
  leadMinutes: ReminderLeadMinutes,
  callDate?: string
): string {
  const startMins = getTimeMinutes(startTime);
  if (startMins === null) return 'Pick a call time or OPD slot to arm alert';
  const triggerMins = Math.max(0, startMins - leadMinutes);
  const hh = String(Math.floor(triggerMins / 60)).padStart(2, '0');
  const mm = String(triggerMins % 60).padStart(2, '0');
  const time12 = format12Hour(`${hh}:${mm}`);
  const datePart = callDate ? ` on ${formatShortCalendarDate(callDate)}` : ' on scheduled day';
  return `Reminder alerts at ${time12}${datePart}`;
}

export function getScheduledCallsForDate(
  doctors: BaseDoctor[],
  schedulesMap: Record<number, DoctorSchedule>,
  visitedSet: Set<number>,
  targetDate: Date,
  now: Date = new Date()
): DoctorCallAgendaItem[] {
  const targetIso = toLocalISODate(targetDate);
  const nowIso = toLocalISODate(now);
  const isToday = targetIso === nowIso;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const items: DoctorCallAgendaItem[] = [];

  for (const doctor of doctors) {
    const schedule = schedulesMap[doctor.sr];
    if (!matchesDateSchedule(schedule, targetDate)) continue;

    const isVisited = visitedSet.has(doctor.sr);
    const resolvedStartTime = resolveScheduleStartTime(schedule);
    const callStartMinutes = getTimeMinutes(resolvedStartTime);
    const lead: ReminderLeadMinutes = schedule.reminderMinutesBefore ?? 0;
    const triggerMinutes =
      callStartMinutes !== null ? Math.max(0, callStartMinutes - lead) : null;
    const minutesUntilCall =
      isToday && callStartMinutes !== null ? callStartMinutes - nowMinutes : null;

    let status: DoctorCallAgendaItem['status'] = 'flexible';
    if (isVisited) {
      status = 'visited';
    } else if (callStartMinutes === null) {
      status = 'flexible';
    } else if (!isToday) {
      status = targetIso > nowIso ? 'upcoming' : 'overdue';
    } else if (minutesUntilCall !== null) {
      if (minutesUntilCall < -15) {
        status = 'overdue';
      } else if (minutesUntilCall <= 0) {
        status = 'due_now';
      } else if (minutesUntilCall <= Math.max(lead, 15)) {
        status = 'due_soon';
      } else {
        status = 'upcoming';
      }
    }

    items.push({
      doctor,
      schedule,
      isVisited,
      resolvedStartTime,
      callStartMinutes,
      triggerMinutes,
      reminderEnabled: Boolean(schedule.reminderEnabled),
      reminderMinutesBefore: lead,
      minutesUntilCall,
      status,
      isSpecificDateMatch: Boolean(schedule.callDate && schedule.callDate === targetIso),
    });
  }

  return items.sort((a, b) => {
    const tA = a.callStartMinutes ?? 9999;
    const tB = b.callStartMinutes ?? 9999;
    if (tA !== tB) return tA - tB;
    return a.doctor.sr - b.doctor.sr;
  });
}

export function evaluateDueReminders(params: {
  doctors: BaseDoctor[];
  schedulesMap: Record<number, DoctorSchedule>;
  notesMap: Record<number, string>;
  visitedSet: Set<number>;
  now: Date;
  firedKeys: Set<string>;
  snoozedMap: Record<number, SnoozedReminderEntry>;
}): ActiveCallAlert[] {
  const { doctors, schedulesMap, notesMap, visitedSet, now, firedKeys, snoozedMap } = params;
  const alerts: ActiveCallAlert[] = [];
  const todayIso = toLocalISODate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowMs = now.getTime();
  const doctorBySr = new Map(doctors.map((d) => [d.sr, d]));

  // 1. Check snoozed alerts first
  for (const [srKey, snoozeEntry] of Object.entries(snoozedMap)) {
    const sr = Number(srKey);
    const doc = doctorBySr.get(sr);
    if (!doc || visitedSet.has(sr)) continue;
    if (snoozeEntry.snoozeUntilMs > nowMs) continue;

    const reminderKey = `snooze|${sr}|${snoozeEntry.snoozeUntilMs}`;
    if (firedKeys.has(reminderKey)) continue;

    alerts.push({
      alertId: reminderKey,
      reminderKey,
      doctorSr: doc.sr,
      doctorName: doc.name,
      location: doc.location,
      callDate: snoozeEntry.callDate || todayIso,
      callTimeLabel: snoozeEntry.callTimeLabel || 'Scheduled Call',
      reminderMinutesBefore: 0,
      note: notesMap[doc.sr] || '',
      isSnoozed: true,
      triggeredAtIso: now.toISOString(),
    });
  }

  // 2. Check scheduled reminders due right now
  for (const doc of doctors) {
    if (visitedSet.has(doc.sr)) continue;
    const sched = schedulesMap[doc.sr];
    if (!sched || !sched.reminderEnabled) continue;
    if (!matchesDateSchedule(sched, now)) continue;

    const startTimeStr = resolveScheduleStartTime(sched);
    const callStartMinutes = getTimeMinutes(startTimeStr);
    if (callStartMinutes === null) continue;

    const lead: ReminderLeadMinutes = sched.reminderMinutesBefore ?? 0;
    const triggerMinutes = Math.max(0, callStartMinutes - lead);

    // Fire from triggerMinutes up to 30 minutes after call start if missed while app was closed
    if (nowMinutes < triggerMinutes || nowMinutes > callStartMinutes + 30) {
      continue;
    }

    const reminderKey = `${doc.sr}|${todayIso}|${triggerMinutes}`;
    if (firedKeys.has(reminderKey)) continue;

    alerts.push({
      alertId: reminderKey,
      reminderKey,
      doctorSr: doc.sr,
      doctorName: doc.name,
      location: doc.location,
      callDate: todayIso,
      callTimeLabel: format12Hour(startTimeStr),
      reminderMinutesBefore: lead,
      note: notesMap[doc.sr] || '',
      isSnoozed: false,
      triggeredAtIso: now.toISOString(),
    });
  }

  return alerts;
}

export interface CalendarGridCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSunday: boolean;
  date: Date;
}

export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number,
  now: Date = new Date()
): CalendarGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Monday = 0 ... Sunday = 6
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - mondayOffset);
  const todayIso = toLocalISODate(now);

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i,
      0,
      0,
      0,
      0
    );
    const isoDate = toLocalISODate(cellDate);
    cells.push({
      isoDate,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: isoDate === todayIso,
      isSunday: cellDate.getDay() === 0,
      date: cellDate,
    });
  }

  return cells;
}

export function getDayLabelForDate(date: Date): string {
  const d = getDayOfWeekFromDate(date);
  if (d === 'Sun') return 'Sunday';
  return FULL_DAY_NAMES[d];
}

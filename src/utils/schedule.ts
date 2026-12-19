import {
  BASE_DOCTORS_DATA,
  TIME_SLOTS,
  WEEK_CYCLES,
} from '../data/doctors';
import type { BaseDoctor, DayOfWeek, DoctorSchedule } from '../types';

export function hasSchedule(schedule?: DoctorSchedule): boolean {
  if (!schedule) return false;
  return Boolean(
    schedule.daily ||
      (Array.isArray(schedule.days) && schedule.days.length > 0) ||
      schedule.slot ||
      schedule.startTime ||
      schedule.endTime ||
      schedule.priority ||
      schedule.callDate ||
      schedule.reminderEnabled
  );
}

export function matchesDay(schedule: DoctorSchedule | undefined, dayName: DayOfWeek): boolean {
  if (!schedule) return false;
  if (schedule.daily) return true;
  return Array.isArray(schedule.days) && schedule.days.includes(dayName);
}

export function format12Hour(time24?: string): string {
  if (!time24) return '';
  if (/^\d{2}:\d{2}$/.test(time24)) {
    const [hStr, mStr] = time24.split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
  }
  return time24;
}

export function getFormattedTimeDisplay(sched?: DoctorSchedule): string {
  if (!sched) return '';
  const slotObj = TIME_SLOTS.find((s) => s.id === sched.slot);
  const startStr = format12Hour(sched.startTime);
  const endStr = format12Hour(sched.endTime);

  if (startStr && endStr) {
    return slotObj ? `${slotObj.label} (${startStr} – ${endStr})` : `${startStr} – ${endStr}`;
  }
  if (startStr) {
    return slotObj ? `${slotObj.label} (${startStr})` : startStr;
  }
  if (slotObj) {
    return `${slotObj.label} (${slotObj.range})`;
  }
  return '';
}

export function getSortMinutesForSched(sched?: DoctorSchedule): number {
  if (!sched) return 9999;
  if (sched.startTime && /^\d{2}:\d{2}$/.test(sched.startTime)) {
    const [h, m] = sched.startTime.split(':').map(Number);
    return h * 60 + m;
  }
  if (sched.slot === 'morning') return 10 * 60;
  if (sched.slot === 'afternoon') return 14 * 60;
  if (sched.slot === 'evening') return 18 * 60;
  return 9999;
}

export function getDoctorsWithLocations(
  customLocationMap: Record<number, string>,
  customDoctors: BaseDoctor[] = []
): BaseDoctor[] {
  const base = BASE_DOCTORS_DATA.map((d) => ({
    ...d,
    location: customLocationMap[d.sr] || d.location,
    isCustom: false,
  }));
  const custom = customDoctors.map((d) => ({
    ...d,
    location: customLocationMap[d.sr] || d.location,
    isCustom: true,
  }));
  return [...base, ...custom].sort((a, b) => a.sr - b.sr);
}

export function getNextAvailableSr(doctors: BaseDoctor[]): number {
  if (doctors.length === 0) return 1;
  const maxSr = doctors.reduce((max, d) => (d.sr > max ? d.sr : max), 0);
  return maxSr + 1;
}

export function normalizeDoctorName(raw: string): string {
  return raw
    .trim()
    .replace(/^(dr\.?\s+)/i, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function getLocationCounts(doctors: BaseDoctor[]): [string, number][] {
  const counts: Record<string, number> = {};
  for (const doc of doctors) {
    counts[doc.location] = (counts[doc.location] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

export function getMapsUrl(doc: BaseDoctor): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `Dr ${doc.name} ${doc.location} Chhatrapati Sambhajinagar`
  )}`;
}

export function getDayBadgeText(sched?: DoctorSchedule): string {
  if (!sched) return '';
  if (sched.daily) return 'Mon–Sat (Daily)';
  if (Array.isArray(sched.days) && sched.days.length > 0) {
    return sched.days.join(', ');
  }
  return '';
}

export function getWeekCycleShort(sched?: DoctorSchedule): string {
  if (!sched || !sched.weekCycle || sched.weekCycle === 'all_weeks') return '';
  const cycleObj = WEEK_CYCLES.find((c) => c.id === sched.weekCycle);
  return cycleObj ? cycleObj.short : '';
}

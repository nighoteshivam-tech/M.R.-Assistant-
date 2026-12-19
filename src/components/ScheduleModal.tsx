import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Clock,
  CloudSun,
  Moon,
  PenLine,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  BASE_DOCTORS_DATA,
  DAYS_OF_WEEK,
  PRIORITY_CLASSES,
  QUICK_NOTE_TAGS,
  REMINDER_LEAD_OPTIONS,
  TIME_SLOTS,
  WEEK_CYCLES,
} from '../data/doctors';
import type {
  BaseDoctor,
  DayOfWeek,
  DoctorSchedule,
  PriorityClassId,
  ReminderLeadMinutes,
  TimeSlotId,
  WeekCycleId,
} from '../types';
import {
  addMinutesToDateHHMM,
  formatFullCalendarDate,
  formatHHMMFromDate,
  formatLiveClock,
  getReminderTriggerPreview,
  toLocalISODate,
} from '../utils/callReminder';
import { normalizeDoctorName } from '../utils/schedule';

interface ScheduleModalProps {
  doctor: BaseDoctor | null;
  existingSchedule?: DoctorSchedule;
  existingNote: string;
  availableLocations: string[];
  now?: Date;
  onClose: () => void;
  onSave: (
    sr: number,
    resolvedLocation: string,
    schedule: DoctorSchedule | null,
    note: string,
    updatedName?: string
  ) => void;
  onClearSchedule: (sr: number) => void;
  onDeleteCustomDoctor?: (sr: number) => void;
}

const SLOT_ICONS = {
  morning: Sun,
  afternoon: CloudSun,
  evening: Moon,
};

export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  doctor,
  existingSchedule,
  existingNote,
  availableLocations,
  now,
  onClose,
  onSave,
  onClearSchedule,
  onDeleteCustomDoctor,
}) => {
  const [doctorName, setDoctorName] = useState<string>('');
  const [selectedLoc, setSelectedLoc] = useState<string>('');
  const [customLoc, setCustomLoc] = useState<string>('');
  const [days, setDays] = useState<DayOfWeek[]>([]);
  const [daily, setDaily] = useState<boolean>(false);
  const [weekCycle, setWeekCycle] = useState<WeekCycleId>('all_weeks');
  const [slot, setSlot] = useState<TimeSlotId>('');
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [callDate, setCallDate] = useState<string>('');
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(false);
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState<ReminderLeadMinutes>(0);
  const [priority, setPriority] = useState<PriorityClassId>('');
  const [note, setNote] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const customInputRef = useRef<HTMLInputElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!doctor) return;
    setDoctorName(doctor.name);
    setSelectedLoc(doctor.location);
    setCustomLoc('');
    setDays(existingSchedule?.days ? [...existingSchedule.days] : []);
    setDaily(Boolean(existingSchedule?.daily));
    setWeekCycle(existingSchedule?.weekCycle || 'all_weeks');
    setSlot(existingSchedule?.slot || '');
    setStartTime(existingSchedule?.startTime || '');
    setEndTime(existingSchedule?.endTime || '');
    setCallDate(existingSchedule?.callDate || '');
    setReminderEnabled(Boolean(existingSchedule?.reminderEnabled));
    setReminderMinutesBefore(existingSchedule?.reminderMinutesBefore ?? 0);
    setPriority(existingSchedule?.priority || '');
    setNote(existingNote || '');
    setConfirmDelete(false);
  }, [doctor, existingSchedule, existingNote]);

  if (!doctor) return null;

  const liveNow = now || new Date();
  const todayIso = toLocalISODate(liveNow);
  const uniqueLocs = [...new Set([...availableLocations, doctor.location])];

  const handleToggleDay = (day: DayOfWeek) => {
    if (daily) {
      setDaily(false);
      setDays(DAYS_OF_WEEK.filter((d) => d !== day));
    } else {
      const exists = days.includes(day);
      const nextDays = exists
        ? days.filter((d) => d !== day)
        : [...days, day].sort((a, b) => DAYS_OF_WEEK.indexOf(a) - DAYS_OF_WEEK.indexOf(b));
      setDays(nextDays);
      if (nextDays.length === DAYS_OF_WEEK.length) {
        setDaily(true);
      }
    }
  };

  const handleToggleDaily = () => {
    if (daily) {
      setDaily(false);
      setDays([]);
    } else {
      setDaily(true);
      setDays([...DAYS_OF_WEEK]);
    }
  };

  const handleQuickTime = (deltaMinutes: number) => {
    const currentNow = now || new Date();
    setStartTime(addMinutesToDateHHMM(currentNow, deltaMinutes));
    if (!callDate && !daily && days.length === 0) {
      setCallDate(toLocalISODate(currentNow));
    }
  };

  const handleToggleReminder = () => {
    const next = !reminderEnabled;
    setReminderEnabled(next);
    if (next) {
      const currentNow = now || new Date();
      if (!startTime) {
        const slotDefault = TIME_SLOTS.find((s) => s.id === slot)?.defaultStart;
        setStartTime(slotDefault || formatHHMMFromDate(currentNow));
      }
      if (!callDate && !daily && days.length === 0) {
        setCallDate(toLocalISODate(currentNow));
      }
    }
  };

  const handleAppendTag = (tag: string) => {
    const trimmed = note.trim();
    if (!trimmed.includes(tag)) {
      setNote(trimmed ? `${trimmed} | ${tag}` : tag);
    }
    noteTextareaRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const baseDoc = BASE_DOCTORS_DATA.find((d) => d.sr === doctor.sr);
    const customTrimmed = customLoc.trim().toUpperCase();
    const resolvedLocation =
      customTrimmed ||
      (selectedLoc !== '__CUSTOM__' ? selectedLoc : baseDoc?.location || doctor.location);

    const startTrimmed = startTime.trim();
    const endTrimmed = endTime.trim();
    const dateTrimmed = callDate.trim();
    const isScheduleEmpty =
      !daily &&
      days.length === 0 &&
      !slot &&
      !startTrimmed &&
      !endTrimmed &&
      !priority &&
      !dateTrimmed &&
      !reminderEnabled;

    const normalizedName = doctor.isCustom
      ? normalizeDoctorName(doctorName) || doctor.name
      : undefined;

    onSave(
      doctor.sr,
      resolvedLocation,
      isScheduleEmpty
        ? null
        : {
            days: [...days],
            daily,
            weekCycle: weekCycle || 'all_weeks',
            slot,
            startTime: startTrimmed,
            endTime: endTrimmed,
            priority,
            ...(dateTrimmed ? { callDate: dateTrimmed } : {}),
            ...(reminderEnabled
              ? { reminderEnabled: true, reminderMinutesBefore }
              : {}),
          },
      note.trim(),
      normalizedName
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scheduleModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <PenLine size={16} className="text-teal-400 shrink-0" />
            <h3 id="scheduleModalTitle" className="text-sm sm:text-base font-bold truncate">
              <span className="font-mono tabular-nums">#{doctor.sr}</span> DR. {doctor.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Editable Name for custom-added doctors */}
          {doctor.isCustom && (
            <div>
              <label
                htmlFor="editCustomDoctorNameInput"
                className="block text-xs font-bold text-slate-900 mb-1.5"
              >
                Doctor Name (Added Doctor)
              </label>
              <input
                id="editCustomDoctorNameInput"
                type="text"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                className="w-full h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
          )}

          {/* 1. Location */}
          <div>
            <label
              htmlFor="editLocationSelect"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              1. Doctor Location / Area Patch
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                id="editLocationSelect"
                value={selectedLoc}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedLoc(val);
                  if (val === '__CUSTOM__') {
                    setTimeout(() => customInputRef.current?.focus(), 0);
                  } else {
                    setCustomLoc('');
                  }
                }}
                className="h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {uniqueLocs.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Add New / Custom Area...</option>
              </select>

              <input
                ref={customInputRef}
                type="text"
                value={customLoc}
                onChange={(e) => setCustomLoc(e.target.value)}
                placeholder="Or type new area / clinic landmark..."
                className="h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
          </div>

          {/* 2. Call Day(s) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-slate-900">2. Call Day(s) of Week</span>
              <button
                type="button"
                onClick={handleToggleDaily}
                className="text-xs font-semibold text-teal-800 hover:text-teal-900 bg-teal-50 px-2.5 py-1 rounded-md border border-teal-200 transition-colors"
              >
                Toggle Mon–Sat (All Days)
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const isSelected = daily || days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleToggleDay(day)}
                    className={`h-9 rounded-lg text-xs font-bold border transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Monthly Week Cycle */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              3. Monthly Week Cycle
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {WEEK_CYCLES.map((cyc) => {
                const isSelected = weekCycle === cyc.id;
                return (
                  <button
                    key={cyc.id}
                    type="button"
                    onClick={() => setWeekCycle(cyc.id)}
                    className={`h-9 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {cyc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Call Time, Date & Reminder */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-900">
                4. Call Time, Date &amp; Reminder
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                <Clock size={11} className="text-teal-700" />
                {formatLiveClock(liveNow)} · {formatFullCalendarDate(liveNow)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {TIME_SLOTS.map((s) => {
                const IconComp = SLOT_ICONS[s.id];
                const isSelected = slot === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlot(isSelected ? '' : s.id)}
                    className={`p-2 rounded-lg border text-left transition-colors flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <IconComp
                      size={14}
                      className={isSelected ? 'text-amber-200 shrink-0' : 'text-teal-700 shrink-0'}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate">{s.shortLabel}</div>
                      <div
                        className={`text-[10px] truncate ${
                          isSelected ? 'text-teal-100' : 'text-slate-500'
                        }`}
                      >
                        {s.compactRange}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="exactCallDateInput"
                    className="text-[11px] font-medium text-slate-500 flex items-center gap-1"
                  >
                    <Calendar size={11} className="text-teal-700" />
                    <span>Call Date (Optional)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCallDate(callDate === todayIso ? '' : todayIso)}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    {callDate === todayIso ? 'Clear' : 'Today'}
                  </button>
                </div>
                <input
                  id="exactCallDateInput"
                  type="date"
                  value={callDate}
                  onChange={(e) => setCallDate(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="exactStartTimeInput"
                    className="text-[11px] font-medium text-slate-500"
                  >
                    Start Time
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickTime(0)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                      title="Set call start to current live clock time"
                    >
                      Now
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickTime(5)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                      title="Set call start 5 minutes from now"
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickTime(15)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                      title="Set call start 15 minutes from now"
                    >
                      +15m
                    </button>
                  </div>
                </div>
                <input
                  id="exactStartTimeInput"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="exactEndTimeInput"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  End Time (Optional)
                </label>
                <input
                  id="exactEndTimeInput"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>
            </div>

            {/* Call Reminder Control */}
            <div
              className={`rounded-lg border p-3 transition-colors ${
                reminderEnabled
                  ? 'bg-indigo-50/70 border-indigo-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="scheduleReminderToggle"
                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-900"
                >
                  <input
                    id="scheduleReminderToggle"
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={handleToggleReminder}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                  />
                  <Bell
                    size={14}
                    className={reminderEnabled ? 'text-indigo-700' : 'text-slate-400'}
                  />
                  <span>Remind me with notification for this doctor call</span>
                </label>
              </div>

              {reminderEnabled && (
                <div className="mt-2.5 space-y-2">
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {REMINDER_LEAD_OPTIONS.map((opt) => {
                      const active = reminderMinutesBefore === opt.minutes;
                      return (
                        <button
                          key={opt.minutes}
                          type="button"
                          onClick={() => setReminderMinutesBefore(opt.minutes)}
                          className={`h-8 px-2 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-indigo-700 text-white border-indigo-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] font-medium text-indigo-900">
                    {getReminderTriggerPreview(
                      startTime ||
                        TIME_SLOTS.find((s) => s.id === slot)?.defaultStart ||
                        '',
                      reminderMinutesBefore,
                      callDate || undefined
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* 5. Priority & Monthly Frequency */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              5. Doctor Priority &amp; Monthly Frequency
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PRIORITY_CLASSES.map((p) => {
                const isSelected = priority === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPriority(isSelected ? '' : p.id)}
                    className={`p-2 rounded-lg border text-center transition-colors ${
                      isSelected
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold">{p.label}</div>
                    <div
                      className={`text-[10px] leading-tight mt-0.5 ${
                        isSelected ? 'text-amber-50' : 'text-slate-500'
                      }`}
                    >
                      {p.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Field Notes */}
          <div>
            <label
              htmlFor="modalNoteTextarea"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              6. Clinic / Field Notes
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_NOTE_TAGS.map((tag) => (
                <button
                  key={tag.label}
                  type="button"
                  onClick={() => handleAppendTag(tag.value)}
                  className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-md hover:bg-slate-200 transition-colors"
                >
                  + {tag.label}
                </button>
              ))}
            </div>
            <textarea
              ref={noteTextareaRef}
              id="modalNoteTextarea"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add compounder name, preferred products, call instructions..."
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onClearSchedule(doctor.sr)}
                className="h-9 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
              >
                Clear Schedule
              </button>

              {doctor.isCustom && onDeleteCustomDoctor && (
                confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomDoctor(doctor.sr)}
                    className="h-9 px-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Trash2 size={13} />
                    <span>Confirm Remove</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-9 px-2.5 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Trash2 size={13} />
                    <span>Remove Doctor</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
              >
                Save Doctor Plan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

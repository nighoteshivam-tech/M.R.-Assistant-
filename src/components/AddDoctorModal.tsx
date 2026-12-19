import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Clock,
  CloudSun,
  Moon,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import {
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
import { getNextAvailableSr, normalizeDoctorName } from '../utils/schedule';

interface AddDoctorModalProps {
  isOpen: boolean;
  allDoctors: BaseDoctor[];
  availableLocations: string[];
  defaultLocation?: string;
  initialName?: string;
  now?: Date;
  onClose: () => void;
  onAddDoctor: (
    doctor: BaseDoctor,
    schedule: DoctorSchedule | null,
    note: string,
    keepOpen: boolean
  ) => void;
}

const SLOT_ICONS = {
  morning: Sun,
  afternoon: CloudSun,
  evening: Moon,
};

export const AddDoctorModal: React.FC<AddDoctorModalProps> = ({
  isOpen,
  allDoctors,
  availableLocations,
  defaultLocation,
  initialName = '',
  now,
  onClose,
  onAddDoctor,
}) => {
  const [nameInput, setNameInput] = useState<string>('');
  const [srInput, setSrInput] = useState<string>('');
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
  const [errorMsg, setErrorMsg] = useState<string>('');

  const wasOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const customLocInputRef = useRef<HTMLInputElement>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

  const nextSuggestedSr = getNextAvailableSr(allDoctors);
  const isSr77Available = !allDoctors.some((d) => d.sr === 77);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setNameInput(initialName);
    setSrInput(String(getNextAvailableSr(allDoctors)));
    const fallbackLoc = defaultLocation || availableLocations[0] || 'CIDCO';
    setSelectedLoc(fallbackLoc);
    setCustomLoc('');
    setDays([]);
    setDaily(false);
    setWeekCycle('all_weeks');
    setSlot('');
    setStartTime('');
    setEndTime('');
    setCallDate('');
    setReminderEnabled(false);
    setReminderMinutesBefore(0);
    setPriority('');
    setNote('');
    setErrorMsg('');
    setTimeout(() => nameInputRef.current?.focus(), 0);
  }, [isOpen, initialName, defaultLocation, availableLocations, allDoctors]);

  if (!isOpen) return null;

  const liveNow = now || new Date();
  const todayIso = toLocalISODate(liveNow);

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

  const submitDoctor = (keepOpen: boolean) => {
    const normalizedName = normalizeDoctorName(nameInput);
    if (!normalizedName) {
      setErrorMsg('Please enter the doctor name.');
      nameInputRef.current?.focus();
      return;
    }

    const parsedSr = Number(srInput.trim());
    if (!Number.isInteger(parsedSr) || parsedSr <= 0) {
      setErrorMsg('Sr. No. must be a positive whole number.');
      return;
    }

    if (allDoctors.some((d) => d.sr === parsedSr)) {
      setErrorMsg(`Sr. No. #${parsedSr} is already assigned. Use #${nextSuggestedSr} or another unused number.`);
      return;
    }

    const customLocTrimmed = customLoc.trim().toUpperCase();
    const resolvedLocation =
      customLocTrimmed || (selectedLoc !== '__CUSTOM__' ? selectedLoc : '');

    if (!resolvedLocation) {
      setErrorMsg('Please select or enter an area / location.');
      return;
    }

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

    const newDoctor: BaseDoctor = {
      sr: parsedSr,
      name: normalizedName,
      location: resolvedLocation,
      isCustom: true,
    };

    const schedule: DoctorSchedule | null = isScheduleEmpty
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
        };

    setErrorMsg('');
    onAddDoctor(newDoctor, schedule, note.trim(), keepOpen);

    if (keepOpen) {
      setNameInput('');
      setSrInput(String(parsedSr + 1));
      setNote('');
      setTimeout(() => nameInputRef.current?.focus(), 0);
    }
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
        aria-labelledby="addDoctorModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <UserPlus size={17} className="text-teal-400 shrink-0" />
            <h3 id="addDoctorModalTitle" className="text-sm sm:text-base font-bold truncate">
              Add New Doctor to Directory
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitDoctor(false);
          }}
          className="p-4 sm:p-5 space-y-4 overflow-y-auto"
        >
          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {/* 1. Doctor Name & Sr. No. */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label
                htmlFor="newDoctorNameInput"
                className="block text-xs font-bold text-slate-900 mb-1.5"
              >
                1. Doctor Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="newDoctorNameInput"
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="e.g. Rajesh Patil (DR. added automatically)"
                className="w-full h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>

            <div className="sm:col-span-4">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="newDoctorSrInput"
                  className="text-xs font-bold text-slate-900"
                >
                  Sr. No. <span className="text-rose-600">*</span>
                </label>
                {isSr77Available && srInput !== '77' && (
                  <button
                    type="button"
                    onClick={() => setSrInput('77')}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                    title="Sr. No. 77 is missing in the original list"
                  >
                    Use #77
                  </button>
                )}
              </div>
              <input
                id="newDoctorSrInput"
                type="number"
                min={1}
                value={srInput}
                onChange={(e) => {
                  setSrInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                className="w-full h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
          </div>

          {/* 2. Location / Area Patch */}
          <div>
            <label
              htmlFor="newDoctorLocationSelect"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              2. Location / Area Patch <span className="text-rose-600">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                id="newDoctorLocationSelect"
                value={selectedLoc}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedLoc(val);
                  if (val === '__CUSTOM__') {
                    setTimeout(() => customLocInputRef.current?.focus(), 0);
                  } else {
                    setCustomLoc('');
                  }
                }}
                className="h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {availableLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Add New / Custom Area...</option>
              </select>

              <input
                ref={customLocInputRef}
                type="text"
                value={customLoc}
                onChange={(e) => {
                  setCustomLoc(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Or type new area / clinic landmark..."
                className="h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
          </div>

          {/* 3. Optional Call Day(s) */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-slate-900">
                3. Call Day(s) (Optional)
              </span>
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

          {/* 4. Monthly Week Cycle */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              4. Monthly Week Cycle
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

          {/* 5. Call Time, Date & Reminder */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-900">
                5. Call Time, Date &amp; Reminder (Optional)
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
                    htmlFor="newDocCallDate"
                    className="text-[11px] font-medium text-slate-500 flex items-center gap-1"
                  >
                    <Calendar size={11} className="text-teal-700" />
                    <span>Call Date</span>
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
                  id="newDocCallDate"
                  type="date"
                  value={callDate}
                  onChange={(e) => setCallDate(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="newDocStartTime"
                    className="text-[11px] font-medium text-slate-500"
                  >
                    Start Time
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickTime(0)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      Now
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickTime(5)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickTime(15)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      +15m
                    </button>
                  </div>
                </div>
                <input
                  id="newDocStartTime"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="newDocEndTime"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  End Time (Optional)
                </label>
                <input
                  id="newDocEndTime"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>
            </div>

            <div
              className={`rounded-lg border p-3 transition-colors ${
                reminderEnabled
                  ? 'bg-indigo-50/70 border-indigo-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                htmlFor="newDocReminderToggle"
                className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-900"
              >
                <input
                  id="newDocReminderToggle"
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

          {/* 6. Priority Class */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              6. Priority &amp; Monthly Frequency (Optional)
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

          {/* 7. Field Notes */}
          <div>
            <label
              htmlFor="newDocNoteTextarea"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              7. Clinic / Field Notes (Optional)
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
              id="newDocNoteTextarea"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add compounder name, preferred products, call instructions..."
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => submitDoctor(true)}
              className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Save &amp; Add Another
            </button>
            <button
              type="submit"
              className="h-9 px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Add Doctor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

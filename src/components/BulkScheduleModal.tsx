import React, { useEffect, useState } from 'react';
import { CloudSun, Moon, Sun, Wand2, X } from 'lucide-react';
import {
  DAYS_OF_WEEK,
  PRIORITY_CLASSES,
  TIME_SLOTS,
  WEEK_CYCLES,
} from '../data/doctors';
import type {
  BaseDoctor,
  DayOfWeek,
  DoctorSchedule,
  PriorityClassId,
  TimeSlotId,
  WeekCycleId,
} from '../types';

export type BulkMode = 'filtered' | 'area' | null;

interface BulkScheduleModalProps {
  mode: BulkMode;
  preselectedArea?: string;
  locationCounts: [string, number][];
  allDoctors: BaseDoctor[];
  filteredDoctors: BaseDoctor[];
  selectedLocations: Set<string>;
  onClose: () => void;
  onApply: (targetDoctors: BaseDoctor[], patch: Partial<DoctorSchedule>) => void;
  onValidationError: (msg: string) => void;
}

const SLOT_ICONS = {
  morning: Sun,
  afternoon: CloudSun,
  evening: Moon,
};

export const BulkScheduleModal: React.FC<BulkScheduleModalProps> = ({
  mode,
  preselectedArea,
  locationCounts,
  allDoctors,
  filteredDoctors,
  selectedLocations,
  onClose,
  onApply,
  onValidationError,
}) => {
  const [chosenArea, setChosenArea] = useState<string>('');
  const [days, setDays] = useState<DayOfWeek[]>([]);
  const [daily, setDaily] = useState<boolean>(false);
  const [weekCycle, setWeekCycle] = useState<WeekCycleId>('all_weeks');
  const [slot, setSlot] = useState<TimeSlotId>('');
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [priority, setPriority] = useState<PriorityClassId>('');

  useEffect(() => {
    if (!mode) return;
    setDays([]);
    setDaily(false);
    setWeekCycle('all_weeks');
    setSlot('');
    setStartTime('');
    setEndTime('');
    setPriority('');
    if (mode === 'area') {
      const initialArea =
        preselectedArea && locationCounts.some(([loc]) => loc === preselectedArea)
          ? preselectedArea
          : locationCounts[0]?.[0] || '';
      setChosenArea(initialArea);
    }
  }, [mode, preselectedArea, locationCounts]);

  if (!mode) return null;

  const targetDoctors =
    mode === 'area'
      ? allDoctors.filter((d) => d.location === chosenArea)
      : filteredDoctors;

  const contextLabel =
    mode === 'area'
      ? `in ${chosenArea}`
      : selectedLocations.size > 0
      ? `in ${[...selectedLocations].join(', ')}`
      : 'in current view';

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const startTrimmed = startTime.trim();
    const endTrimmed = endTime.trim();
    const hasAnyField =
      daily || days.length > 0 || slot || startTrimmed || endTrimmed || priority;

    if (!hasAnyField) {
      onValidationError('Select at least one Day, Time Slot, or Priority Class');
      return;
    }

    onApply(targetDoctors, {
      days: [...days],
      daily,
      weekCycle,
      slot,
      startTime: startTrimmed,
      endTime: endTrimmed,
      priority,
    });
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
        aria-labelledby="bulkModalHeading"
        className="bg-white rounded-xl border border-slate-200 max-w-md w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Wand2 size={16} className="text-teal-400" />
            <h3 id="bulkModalHeading" className="text-sm sm:text-base font-bold">
              {mode === 'area'
                ? 'Bulk Assign Call Day & Time by Area'
                : 'Bulk Edit Filtered Doctors'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {mode === 'area' && (
            <div>
              <label
                htmlFor="bulkAreaSelect"
                className="block text-xs font-bold text-slate-900 mb-1.5"
              >
                Target Area / Patch
              </label>
              <select
                id="bulkAreaSelect"
                value={chosenArea}
                onChange={(e) => setChosenArea(e.target.value)}
                className="w-full h-10 bg-slate-50 border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {locationCounts.map(([loc, count]) => (
                  <option key={loc} value={loc}>
                    {loc} ({count} doctors)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
            Applying schedule to{' '}
            <strong className="font-mono tabular-nums">{targetDoctors.length}</strong> doctors{' '}
            <span className="text-teal-800 font-medium">{contextLabel}</span>.
          </div>

          {/* 1. Call Days */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-slate-900">1. Select Call Day(s)</span>
              <button
                type="button"
                onClick={handleToggleDaily}
                className="text-xs font-semibold text-teal-800 hover:text-teal-900 bg-teal-50 px-2.5 py-1 rounded-md border border-teal-200 transition-colors"
              >
                Toggle Mon–Sat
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

          {/* 2. Week Cycle */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              2. Monthly Week Cycle
            </span>
            <div className="grid grid-cols-2 gap-1.5">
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

          {/* 3. OPD Slot & Exact Time */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              3. Call Time / OPD Slot
            </span>
            <div className="grid grid-cols-3 gap-2 mb-2.5">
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

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="bulkStartTimeInput"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Start Time (Optional)
                </label>
                <input
                  id="bulkStartTimeInput"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-mono tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="bulkEndTimeInput"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  End Time (Optional)
                </label>
                <input
                  id="bulkEndTimeInput"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* 4. Priority */}
          <div>
            <span className="block text-xs font-bold text-slate-900 mb-1.5">
              4. Priority &amp; Monthly Frequency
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

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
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
              Apply to <span className="font-mono tabular-nums">{targetDoctors.length}</span> Doctors
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

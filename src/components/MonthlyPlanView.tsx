import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Boxes,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eraser,
  FolderOpen,
  Layers,
  MapPin,
  PenLine,
  StickyNote,
  Wand2,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  FULL_DAY_NAMES,
  PRIORITY_CLASSES,
  WEEK_CYCLES,
} from '../data/doctors';
import type {
  BaseDoctor,
  DayOfWeek,
  DoctorPharmacyStock,
  DoctorSchedule,
  PlanCycleFilterValue,
  ProductItem,
  WeeklyPlanSet,
} from '../types';
import {
  buildCalendarMonthGrid,
  formatCountdownMinutes,
  formatFullCalendarDate,
  formatShortCalendarDate,
  getDayOfWeekFromDate,
  getReminderLeadLabel,
  getScheduledCallsForDate,
  getWeekOfMonthIndex,
  matchesDateSchedule,
  parseISODateLocal,
  toLocalISODate,
} from '../utils/callReminder';
import { getDoctorStockSummary } from '../utils/pharmacyStock';
import {
  format12Hour,
  getFormattedTimeDisplay,
  getSortMinutesForSched,
  hasSchedule,
  matchesDay,
} from '../utils/schedule';
import type { WeeklyPlanModalTab } from './WeeklyPlanSetModal';

interface MonthlyPlanViewProps {
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  visitedSet: Set<number>;
  notesMap: Record<number, string>;
  schedulesMap: Record<number, DoctorSchedule>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  savedPlanSets: WeeklyPlanSet[];
  activePlanSetId: string | null;
  now: Date;
  selectedCalendarDate: string;
  onSelectCalendarDate: (isoDate: string) => void;
  selectedPlanCycle: PlanCycleFilterValue;
  onPlanCycleChange: (cycle: PlanCycleFilterValue) => void;
  selectedPlanArea: string;
  onPlanAreaChange: (area: string) => void;
  onOpenBulkAreaModal: () => void;
  onOpenWeeklyPlanModal: (tab: WeeklyPlanModalTab) => void;
  onQuickLoadPlanSet: (planSetId: string) => void;
  onCopyPlan: () => void;
  onCopyDay: (dayKey: DayOfWeek, dayDocs: BaseDoctor[]) => void;
  onClearDay: (dayKey: DayOfWeek) => void;
  onOpenScheduleModal: (sr: number) => void;
  onOpenStockModal: (sr: number) => void;
  onToggleVisited: (sr: number) => void;
  onFilterUnscheduled: () => void;
}

const WEEK_OPTIONS: { id: PlanCycleFilterValue; label: string }[] = [
  { id: 'all', label: 'All Scheduled' },
  { id: 'week1', label: 'Week 1' },
  { id: 'week2', label: 'Week 2' },
  { id: 'week3', label: 'Week 3' },
  { id: 'week4', label: 'Week 4' },
];

const CYCLE_OPTIONS: { id: PlanCycleFilterValue; label: string }[] = [
  { id: 'all_weeks', label: 'Every Week' },
  { id: 'w1_w3', label: 'Week 1 & 3' },
  { id: 'w2_w4', label: 'Week 2 & 4' },
  { id: 'w1_only', label: 'Week 1 Only' },
];

function matchesPlanCycleFilter(
  docCycle: string | undefined,
  filter: PlanCycleFilterValue
): boolean {
  const cycle = docCycle || 'all_weeks';
  if (filter === 'all') return true;
  if (filter === 'week1') {
    return cycle === 'all_weeks' || cycle === 'w1_w3' || cycle === 'w1_only';
  }
  if (filter === 'week2') {
    return cycle === 'all_weeks' || cycle === 'w2_w4';
  }
  if (filter === 'week3') {
    return cycle === 'all_weeks' || cycle === 'w1_w3';
  }
  if (filter === 'week4') {
    return cycle === 'all_weeks' || cycle === 'w2_w4';
  }
  return cycle === filter || cycle === 'all_weeks';
}

export const MonthlyPlanView: React.FC<MonthlyPlanViewProps> = ({
  allDoctors,
  locationCounts,
  visitedSet,
  notesMap,
  schedulesMap,
  products,
  pharmacyStocks,
  savedPlanSets,
  activePlanSetId,
  now,
  selectedCalendarDate,
  onSelectCalendarDate,
  selectedPlanCycle,
  onPlanCycleChange,
  selectedPlanArea,
  onPlanAreaChange,
  onOpenBulkAreaModal,
  onOpenWeeklyPlanModal,
  onQuickLoadPlanSet,
  onCopyPlan,
  onCopyDay,
  onClearDay,
  onOpenScheduleModal,
  onOpenStockModal,
  onToggleVisited,
  onFilterUnscheduled,
}) => {
  const todayIso = toLocalISODate(now);
  const todayDayKey = getDayOfWeekFromDate(now);
  const selectedDateObj = parseISODateLocal(selectedCalendarDate) || now;

  const [calendarCursor, setCalendarCursor] = useState<{ year: number; month: number }>(() => ({
    year: selectedDateObj.getFullYear(),
    month: selectedDateObj.getMonth(),
  }));

  const calendarCells = useMemo(
    () => buildCalendarMonthGrid(calendarCursor.year, calendarCursor.month, now),
    [calendarCursor.year, calendarCursor.month, now]
  );

  const areaScopedDoctors = useMemo(
    () =>
      selectedPlanArea === 'all'
        ? allDoctors
        : allDoctors.filter((d) => d.location === selectedPlanArea),
    [allDoctors, selectedPlanArea]
  );

  const calendarCallCounts = useMemo(() => {
    const counts: Record<string, { total: number; reminders: number }> = {};
    for (const cell of calendarCells) {
      let total = 0;
      let reminders = 0;
      for (const doc of areaScopedDoctors) {
        const sched = schedulesMap[doc.sr];
        if (matchesDateSchedule(sched, cell.date)) {
          total += 1;
          if (sched?.reminderEnabled) reminders += 1;
        }
      }
      counts[cell.isoDate] = { total, reminders };
    }
    return counts;
  }, [areaScopedDoctors, calendarCells, schedulesMap]);

  const selectedDateAgenda = useMemo(
    () => getScheduledCallsForDate(areaScopedDoctors, schedulesMap, visitedSet, selectedDateObj, now),
    [areaScopedDoctors, now, schedulesMap, selectedDateObj, visitedSet]
  );

  const monthTitle = new Date(calendarCursor.year, calendarCursor.month, 1).toLocaleDateString(
    'en-US',
    { month: 'long', year: 'numeric' }
  );

  const shiftMonth = (delta: number) => {
    setCalendarCursor((prev) => {
      const nextDate = new Date(prev.year, prev.month + delta, 1);
      return { year: nextDate.getFullYear(), month: nextDate.getMonth() };
    });
  };

  const handleJumpToday = () => {
    setCalendarCursor({ year: now.getFullYear(), month: now.getMonth() });
    onSelectCalendarDate(todayIso);
  };

  const matchingDoctors = allDoctors.filter((doc) => {
    if (selectedPlanArea !== 'all' && doc.location !== selectedPlanArea) return false;
    const s = schedulesMap[doc.sr];
    if (!s || !hasSchedule(s)) return false;
    return matchesPlanCycleFilter(s.weekCycle, selectedPlanCycle);
  });

  const unscheduledDoctors = allDoctors.filter(
    (d) =>
      !hasSchedule(schedulesMap[d.sr]) &&
      (selectedPlanArea === 'all' || d.location === selectedPlanArea)
  );

  return (
    <div className="space-y-4">
      {/* Interactive Calendar & Selected Date Call Agenda */}
      <section className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Calendar Month Grid */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <Calendar size={16} className="text-teal-700 shrink-0" />
                <h2 className="text-base sm:text-sm font-bold text-slate-900">{monthTitle}</h2>
                <span className="text-xs tabular-nums text-slate-500 whitespace-nowrap">
                  (Wk {getWeekOfMonthIndex(selectedDateObj)})
                </span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-1 shrink-0 ml-auto">
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="h-9 sm:h-7 px-3 sm:px-2 rounded-lg sm:rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs sm:text-[11px] font-semibold text-teal-800 whitespace-nowrap"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded-md border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded-md border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((wd) => (
                <div
                  key={wd}
                  className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 py-1"
                >
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell) => {
                const isSelected = cell.isoDate === selectedCalendarDate;
                const info = calendarCallCounts[cell.isoDate] || { total: 0, reminders: 0 };
                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    onClick={() => {
                      onSelectCalendarDate(cell.isoDate);
                      if (!cell.inCurrentMonth) {
                        setCalendarCursor({
                          year: cell.date.getFullYear(),
                          month: cell.date.getMonth(),
                        });
                      }
                    }}
                    aria-label={`${formatFullCalendarDate(cell.date)} — ${info.total} scheduled calls`}
                    className={`min-h-[44px] h-11 sm:min-h-0 sm:h-10 rounded-lg border text-sm sm:text-xs font-medium flex flex-col items-center justify-center transition-colors tabular-nums ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : cell.isToday
                        ? 'bg-teal-50 text-teal-900 border-teal-400 font-bold'
                        : cell.inCurrentMonth
                        ? 'bg-white text-slate-800 border-slate-200 hover:border-teal-500'
                        : 'bg-slate-50/70 text-slate-400 border-slate-100 hover:border-slate-300'
                    }`}
                  >
                    <span className="leading-none">{cell.dayNumber}</span>
                    {info.total > 0 && (
                      <span
                        className={`text-[10px] leading-none mt-1 font-semibold inline-flex items-center gap-0.5 ${
                          isSelected
                            ? 'text-teal-300'
                            : info.reminders > 0
                            ? 'text-indigo-700'
                            : 'text-teal-700'
                        }`}
                      >
                        <span>{info.total}</span>
                        {info.reminders > 0 && <Bell size={9} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Date Agenda */}
          <div className="lg:col-span-7 lg:border-l lg:border-slate-100 lg:pl-4 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {selectedCalendarDate === todayIso
                    ? `Today's Calls · ${formatFullCalendarDate(selectedDateObj)}`
                    : `Agenda · ${formatFullCalendarDate(selectedDateObj)}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {selectedDateAgenda.length} call{selectedDateAgenda.length === 1 ? '' : 's'}{' '}
                  scheduled ·{' '}
                  {selectedDateAgenda.filter((item) => item.reminderEnabled).length} reminder
                  {selectedDateAgenda.filter((item) => item.reminderEnabled).length === 1
                    ? ''
                    : 's'}{' '}
                  armed
                </p>
              </div>
              {selectedCalendarDate !== todayIso && (
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Back to Today
                </button>
              )}
            </div>

            {selectedDateAgenda.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-500">
                <p>No doctor calls scheduled for {formatShortCalendarDate(selectedCalendarDate)}.</p>
                <p className="mt-1 text-slate-400">
                  Pick any doctor in Doctor List and set Call Date or recurring weekdays to see
                  reminders here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1 mt-2">
                {selectedDateAgenda.map((item) => {
                  const doc = item.doctor;
                  return (
                    <div
                      key={doc.sr}
                      className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500">
                            #{doc.sr}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            DR. {doc.name}
                          </span>
                          {item.isSpecificDateMatch && (
                            <span className="text-[10px] font-semibold text-teal-700">
                              Date Pinned
                            </span>
                          )}
                          {item.status === 'due_now' && (
                            <span className="text-[11px] font-semibold text-rose-700">
                              Due Now
                            </span>
                          )}
                          {item.status === 'due_soon' && item.minutesUntilCall !== null && (
                            <span className="text-[11px] font-semibold text-amber-700 font-mono tabular-nums">
                              {formatCountdownMinutes(item.minutesUntilCall)}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600 tabular-nums">
                          <span className="font-medium text-teal-800 inline-flex items-center gap-1">
                            <Clock size={11} />
                            {item.resolvedStartTime
                              ? format12Hour(item.resolvedStartTime)
                              : getFormattedTimeDisplay(item.schedule) || 'Flexible Time'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{doc.location}</span>
                          {item.reminderEnabled && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                                <BellRing size={11} />
                                {getReminderLeadLabel(item.reminderMinutesBefore)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenScheduleModal(doc.sr)}
                          aria-label={`Edit schedule for #${doc.sr} DR. ${doc.name}`}
                          className="w-7 h-7 rounded-md bg-slate-50 border border-slate-200 hover:border-teal-500 text-slate-600 flex items-center justify-center"
                        >
                          <PenLine size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleVisited(doc.sr)}
                          aria-label={
                            item.isVisited
                              ? `Mark #${doc.sr} as pending`
                              : `Mark #${doc.sr} as visited`
                          }
                          className={`w-7 h-7 rounded-md border flex items-center justify-center ${
                            item.isVisited
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-emerald-700'
                          }`}
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Weekly Plan Set & Monthly Call Plan Controls */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Weekly &amp; Monthly Doctor Call Plan (Mon – Sat)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sorted chronologically by OPD call time within each day. Switch weeks or load a saved
              Weekly Plan Set to organize city patches.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenWeeklyPlanModal('builder')}
              className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Layers size={14} />
              <span>Weekly Plan Builder</span>
            </button>
            <button
              type="button"
              onClick={onOpenBulkAreaModal}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 hover:border-teal-600 text-slate-800 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Wand2 size={14} className="text-teal-700" />
              <span>Bulk Area</span>
            </button>
            <button
              type="button"
              onClick={onCopyPlan}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Copy size={14} />
              <span>Copy Plan</span>
            </button>
          </div>
        </div>

        {/* Saved Weekly Plan Set Switcher */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Weekly Plan Set:</span>
            {savedPlanSets.length > 0 ? (
              <select
                aria-label="Select saved weekly plan set"
                value={activePlanSetId || ''}
                onChange={(e) => {
                  if (e.target.value) onQuickLoadPlanSet(e.target.value);
                }}
                className="h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">Custom / Unsaved Schedule</option>
                {savedPlanSets.map((setItem) => (
                  <option key={setItem.id} value={setItem.id}>
                    {setItem.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-slate-400">No saved sets yet</span>
            )}
            <button
              type="button"
              onClick={() => onOpenWeeklyPlanModal('saved')}
              className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderOpen size={13} />
              <span>
                Save / Manage Sets (
                <span className="font-mono tabular-nums">{savedPlanSets.length}</span>)
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 shrink-0">
            <label htmlFor="planAreaSelect" className="font-medium">
              Area Filter:
            </label>
            <select
              id="planAreaSelect"
              value={selectedPlanArea}
              onChange={(e) => onPlanAreaChange(e.target.value)}
              className="h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="all">All Areas ({allDoctors.length})</option>
              {locationCounts.map(([loc]) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Week of Month & Cycle Filter Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
          {WEEK_OPTIONS.map((opt) => {
            const isActive = selectedPlanCycle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPlanCycleChange(opt.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          <span aria-hidden="true" className="text-slate-300 px-1">
            |
          </span>

          {CYCLE_OPTIONS.map((opt) => {
            const isActive = selectedPlanCycle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPlanCycleChange(opt.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Mon - Sat Schedule Sections */}
      <div className="space-y-3.5">
        {DAYS_OF_WEEK.map((dayKey) => {
          const dayDocs = matchingDoctors
            .filter((doc) => {
              const sched = schedulesMap[doc.sr];
              if (matchesDay(sched, dayKey)) return true;
              if (sched?.callDate) {
                const pinnedDate = parseISODateLocal(sched.callDate);
                if (pinnedDate && getDayOfWeekFromDate(pinnedDate) === dayKey) {
                  if (selectedPlanCycle === 'all') return true;
                  const pinnedWeek = getWeekOfMonthIndex(pinnedDate);
                  if (selectedPlanCycle === `week${pinnedWeek}`) return true;
                }
              }
              return false;
            })
            .sort((a, b) => {
              const tA = getSortMinutesForSched(schedulesMap[a.sr]);
              const tB = getSortMinutesForSched(schedulesMap[b.sr]);
              if (tA !== tB) return tA - tB;
              return a.sr - b.sr;
            });

          const areaClusters = [...new Set(dayDocs.map((d) => d.location))];
          const isTodayWeekday = todayDayKey === dayKey;

          return (
            <section
              key={dayKey}
              className={`bg-white rounded-xl border overflow-hidden ${
                isTodayWeekday ? 'border-teal-400' : 'border-slate-200'
              }`}
            >
              <div
                className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                  isTodayWeekday ? 'bg-teal-50/70 border-teal-200' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
                  <h3 className="font-bold text-slate-900">
                    {FULL_DAY_NAMES[dayKey]}
                    {isTodayWeekday && (
                      <span className="ml-2 text-xs font-semibold text-teal-800">(Today)</span>
                    )}
                  </h3>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-teal-800 text-xs">
                    {dayDocs.length} Doctor{dayDocs.length === 1 ? '' : 's'}
                  </span>
                  {areaClusters.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-xs text-slate-600">
                        Patches:{' '}
                        <strong className="font-medium text-slate-800">
                          {areaClusters.join(', ')}
                        </strong>
                      </span>
                    </>
                  )}
                </div>

                {dayDocs.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopyDay(dayKey, dayDocs)}
                      title={`Copy ${FULL_DAY_NAMES[dayKey]} route`}
                      className="h-7 px-2.5 rounded-md bg-white border border-slate-200 hover:border-teal-600 text-slate-700 hover:text-teal-800 text-[11px] font-semibold transition-colors flex items-center gap-1 whitespace-nowrap"
                    >
                      <Copy size={11} />
                      <span>Copy Day</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onClearDay(dayKey)}
                      title={`Remove ${FULL_DAY_NAMES[dayKey]} from scheduled doctors`}
                      className="h-7 px-2.5 rounded-md bg-white border border-slate-200 hover:border-rose-300 text-slate-600 hover:text-rose-700 text-[11px] font-medium transition-colors flex items-center gap-1 whitespace-nowrap"
                    >
                      <Eraser size={11} />
                      <span>Clear Day</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="p-3.5">
                {dayDocs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">
                    No doctors assigned to {FULL_DAY_NAMES[dayKey]} for this filter. Use{' '}
                    <strong>Weekly Plan Builder</strong> or edit a doctor card to schedule calls.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {dayDocs.map((doc) => {
                      const s = schedulesMap[doc.sr];
                      const isVisited = visitedSet.has(doc.sr);
                      const timeStr = getFormattedTimeDisplay(s) || 'Time Flexible';
                      const cycleObj = WEEK_CYCLES.find((c) => c.id === s?.weekCycle);
                      const priorityObj = PRIORITY_CLASSES.find((p) => p.id === s?.priority);
                      const stockSummary = getDoctorStockSummary(pharmacyStocks[doc.sr], products);

                      return (
                        <div
                          key={doc.sr}
                          className={`py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 ${
                            isVisited ? 'opacity-80' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                                #{doc.sr}
                              </span>
                              <span className="text-xs sm:text-sm font-bold text-slate-900">
                                DR. {doc.name}
                              </span>
                              {priorityObj && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className={`text-xs font-semibold ${priorityObj.textClass}`}>
                                    {priorityObj.label}
                                  </span>
                                </>
                              )}
                              {isVisited && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                                    <Check size={12} /> Visited
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                              <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                                <Clock size={12} className="text-teal-700" />
                                {timeStr}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                <MapPin size={12} className="text-slate-400" />
                                {doc.location}
                              </span>
                              {cycleObj && cycleObj.id !== 'all_weeks' && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="font-mono text-[11px] font-semibold text-indigo-700">
                                    {cycleObj.short}
                                  </span>
                                </>
                              )}
                            </div>

                            {notesMap[doc.sr] && (
                              <div className="mt-1 text-xs text-amber-800 flex items-center gap-1.5 truncate">
                                <StickyNote size={12} className="text-amber-600 shrink-0" />
                                <span className="truncate">{notesMap[doc.sr]}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenStockModal(doc.sr)}
                              aria-label={`Manage pharmacy stock for #${doc.sr} DR. ${doc.name}`}
                              title={
                                stockSummary.hasRecord
                                  ? `Pharmacy Stock: ${stockSummary.totalUnits} units`
                                  : 'Update Pharmacy Stock'
                              }
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                                stockSummary.needsRestock
                                  ? 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                                  : stockSummary.hasRecord
                                  ? 'bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-800'
                              }`}
                            >
                              <Boxes size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenScheduleModal(doc.sr)}
                              aria-label={`Edit schedule for #${doc.sr} DR. ${doc.name}`}
                              title="Edit Day, Time or Location"
                              className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 hover:border-teal-500 text-slate-600 hover:text-teal-800 flex items-center justify-center transition-colors"
                            >
                              <PenLine size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleVisited(doc.sr)}
                              aria-label={
                                isVisited
                                  ? `Mark #${doc.sr} as pending`
                                  : `Mark #${doc.sr} as visited`
                              }
                              title={isVisited ? 'Mark as Pending' : 'Mark as Visited'}
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                                isVisited
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-emerald-700 hover:border-emerald-300'
                              }`}
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Unscheduled Summary Banner */}
      <section className="bg-amber-50/80 rounded-xl border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-amber-950">
            <span className="font-mono tabular-nums">{unscheduledDoctors.length}</span> Doctors Still
            Unscheduled
          </h3>
          <p className="text-xs text-amber-800 mt-0.5">
            Assign call days and OPD timings so every doctor appears in your weekly tour plan.
          </p>
        </div>
        <button
          type="button"
          onClick={onFilterUnscheduled}
          className="self-start sm:self-center h-9 px-4 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors shrink-0 whitespace-nowrap"
        >
          Filter Unscheduled Doctors
        </button>
      </section>
    </div>
  );
};

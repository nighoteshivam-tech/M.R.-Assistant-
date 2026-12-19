import React, { useRef } from 'react';
import {
  BellRing,
  Boxes,
  Calendar,
  CalendarPlus,
  Check,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  MapPin,
  PenLine,
  RotateCcw,
  Search,
  StickyNote,
  Store,
  Upload,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  PRIORITY_CLASSES,
  TIME_SLOTS,
} from '../data/doctors';
import type {
  BaseDoctor,
  DayFilterValue,
  DoctorPharmacyStock,
  DoctorSchedule,
  ProductItem,
  RcpaAuditRecord,
  TimeFilterValue,
  VisitFilterValue,
} from '../types';
import {
  formatShortCalendarDate,
  getReminderLeadLabel,
  toLocalISODate,
} from '../utils/callReminder';
import { formatCurrencyINR, getDoctorStockSummary } from '../utils/pharmacyStock';
import { calculateRcpaAuditMetrics } from '../utils/rcpa';
import {
  getDayBadgeText,
  getFormattedTimeDisplay,
  getMapsUrl,
  getWeekCycleShort,
  hasSchedule,
  matchesDay,
} from '../utils/schedule';

interface DoctorListViewProps {
  allDoctors: BaseDoctor[];
  filteredDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  visitedSet: Set<number>;
  notesMap: Record<number, string>;
  customLocationMap: Record<number, string>;
  schedulesMap: Record<number, DoctorSchedule>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits?: RcpaAuditRecord[];
  now: Date;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  visitFilter: VisitFilterValue;
  onVisitFilterChange: (val: VisitFilterValue) => void;
  isMultiSelectMode: boolean;
  onToggleMultiSelectMode: () => void;
  selectedLocations: Set<string>;
  onSelectAllLocations: () => void;
  onToggleLocation: (loc: string) => void;
  selectedDayFilter: DayFilterValue;
  onDayFilterChange: (day: DayFilterValue) => void;
  selectedTimeFilter: TimeFilterValue;
  onTimeFilterChange: (time: TimeFilterValue) => void;
  onClearAllFilters: () => void;
  onToggleVisited: (sr: number) => void;
  onOpenScheduleModal: (sr: number) => void;
  onOpenStockModal: (sr: number) => void;
  onOpenRcpaModal?: (sr: number) => void;
  onOpenDoctorOnMap?: (sr: number) => void;
  onOpenAddDoctorModal: (prefillName?: string) => void;
  onOpenBulkFilteredModal: () => void;
  onExportCSV: () => void;
  onExportJSON: () => void;
  onImportJSON: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRequestResetAll: () => void;
}

export const DoctorListView: React.FC<DoctorListViewProps> = ({
  allDoctors,
  filteredDoctors,
  locationCounts,
  visitedSet,
  notesMap,
  customLocationMap,
  schedulesMap,
  products,
  pharmacyStocks,
  rcpaAudits = [],
  now,
  searchQuery,
  onSearchChange,
  visitFilter,
  onVisitFilterChange,
  isMultiSelectMode,
  onToggleMultiSelectMode,
  selectedLocations,
  onSelectAllLocations,
  onToggleLocation,
  selectedDayFilter,
  onDayFilterChange,
  selectedTimeFilter,
  onTimeFilterChange,
  onClearAllFilters,
  onToggleVisited,
  onOpenScheduleModal,
  onOpenStockModal,
  onOpenRcpaModal,
  onOpenDoctorOnMap,
  onOpenAddDoctorModal,
  onOpenBulkFilteredModal,
  onExportCSV,
  onExportJSON,
  onImportJSON,
  onRequestResetAll,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const todayIso = toLocalISODate(now);

  const unscheduledCount = allDoctors.filter((d) => !hasSchedule(schedulesMap[d.sr])).length;

  const contextParts: string[] = [];
  if (selectedLocations.size > 0) {
    contextParts.push(`in ${[...selectedLocations].join(', ')}`);
  }
  if (selectedDayFilter !== 'all') {
    contextParts.push(`on ${selectedDayFilter === 'unscheduled' ? 'Unscheduled' : selectedDayFilter}`);
  }
  if (selectedTimeFilter !== 'all') {
    const slotObj = TIME_SLOTS.find((s) => s.id === selectedTimeFilter);
    contextParts.push(`during ${slotObj ? slotObj.label : selectedTimeFilter}`);
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Panel */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search doctor, area, call day, or Sr. No..."
              className="w-full h-11 sm:h-10 pl-10 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 focus:bg-white transition-colors"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 rounded transition-colors"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Status Filter & Multi-Area Toggle */}
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <select
              value={visitFilter}
              onChange={(e) => onVisitFilterChange(e.target.value as VisitFilterValue)}
              aria-label="Filter by visit or schedule status"
              className="h-11 sm:h-10 bg-slate-50 border border-slate-300 text-slate-800 text-base sm:text-sm font-medium rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-teal-600 min-w-0"
            >
              <option value="all">All Status</option>
              <option value="scheduled">Scheduled Only</option>
              <option value="unscheduled">Unscheduled Only</option>
              <option value="unvisited">Pending Visit</option>
              <option value="visited">Visited Only</option>
              <option value="notes">Has Notes</option>
            </select>

            <button
              type="button"
              onClick={onToggleMultiSelectMode}
              title="Toggle multi-area selection"
              className={`h-11 sm:h-10 px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                isMultiSelectMode
                  ? 'bg-teal-50 text-teal-800 border-teal-400'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Layers size={15} className="text-teal-700 shrink-0" />
              <span>Multi-Area: {isMultiSelectMode ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Area / Location Filter Bar */}
        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              <MapPin size={14} className="text-teal-700" />
              Filter by Area / Location
            </span>
            {selectedLocations.size > 0 && (
              <button
                type="button"
                onClick={onSelectAllLocations}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline"
              >
                Reset Areas
              </button>
            )}
          </div>
          <div className="flex sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={onSelectAllLocations}
                className={`shrink-0 h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  selectedLocations.size === 0
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>All Areas</span>
                <span
                  className={`tabular-nums text-xs ${
                    selectedLocations.size === 0 ? 'text-teal-300' : 'text-slate-500'
                  }`}
                >
                  {allDoctors.length}
                </span>
              </button>

            {locationCounts.map(([loc, count]) => {
              const isSelected = selectedLocations.has(loc);
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onToggleLocation(loc)}
                  className={`shrink-0 h-9 sm:h-8 px-3 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    isSelected
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500 hover:bg-teal-50/40'
                  }`}
                >
                  <span>{loc}</span>
                  <span
                    className={`tabular-nums text-xs ${
                      isSelected ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Call Day & Call Time Filters */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-600">Filter by Call Day</span>
              {selectedDayFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onDayFilterChange('all')}
                  className="text-xs font-semibold text-slate-800 hover:underline"
                >
                  Reset Day
                </button>
              )}
            </div>
            <div className="flex sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => onDayFilterChange('all')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  selectedDayFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All Days
              </button>

              {DAYS_OF_WEEK.map((day) => {
                const count = allDoctors.filter((d) => matchesDay(schedulesMap[d.sr], day)).length;
                const isSelected = selectedDayFilter === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => onDayFilterChange(isSelected ? 'all' : day)}
                    className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <span>{day}</span>
                    <span
                      className={`tabular-nums text-xs ${
                        isSelected ? 'text-teal-300' : 'text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  onDayFilterChange(selectedDayFilter === 'unscheduled' ? 'all' : 'unscheduled')
                }
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  selectedDayFilter === 'unscheduled'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>Unscheduled</span>
                <span
                  className={`tabular-nums text-xs ${
                    selectedDayFilter === 'unscheduled' ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {unscheduledCount}
                </span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 lg:border-l lg:border-slate-100 lg:pl-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-600">Call Time / OPD Slot</span>
              {selectedTimeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onTimeFilterChange('all')}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Reset Time
                </button>
              )}
            </div>
            <div className="flex sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => onTimeFilterChange('all')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  selectedTimeFilter === 'all'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All Times
              </button>

              {TIME_SLOTS.map((slot) => {
                const count = allDoctors.filter(
                  (d) => schedulesMap[d.sr]?.slot === slot.id
                ).length;
                const isSelected = selectedTimeFilter === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    title={slot.range}
                    onClick={() => onTimeFilterChange(isSelected ? 'all' : slot.id)}
                    className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
                    }`}
                  >
                    <span>{slot.shortLabel}</span>
                    <span
                      className={`tabular-nums text-xs ${
                        isSelected ? 'text-teal-100' : 'text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Results & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div className="text-sm text-slate-600">
          Showing{' '}
          <strong className="font-mono tabular-nums text-slate-900 font-semibold">
            {filteredDoctors.length}
          </strong>{' '}
          doctors{' '}
          <span className="text-xs text-slate-500">
            {contextParts.length > 0 ? contextParts.join(' · ') : 'across all areas'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAddDoctorModal()}
            className="h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus size={14} />
            <span>Add Doctor</span>
          </button>

          <button
            type="button"
            onClick={onOpenBulkFilteredModal}
            title="Assign Call Day, Time & Priority to all currently visible doctors"
            className="h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <CalendarPlus size={14} />
            <span>
              Bulk Edit Filtered (
              <span className="tabular-nums">{filteredDoctors.length}</span>)
            </span>
          </button>

          <button
            type="button"
            onClick={onExportCSV}
            className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet size={14} className="text-emerald-700" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onExportJSON}
            title="Download JSON backup of your monthly plan, edited locations & notes"
            className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download size={14} className="text-sky-700" />
            <span>Backup</span>
          </button>

          <label
            title="Restore monthly plan & notes from JSON backup"
            className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload size={14} className="text-amber-700" />
            <span>Restore</span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={onImportJSON}
            />
          </label>

          <button
            type="button"
            onClick={onRequestResetAll}
            title="Reset locations, visited checkmarks, schedules, and notes"
            className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 bg-white border border-slate-200 hover:border-rose-300 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Doctor Cards Grid or Empty State */}
      {filteredDoctors.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            <UserRound size={20} />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            No doctors matched your search
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Try adjusting your search keywords, call day, time filter, or resetting selected area
            filters.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onClearAllFilters}
              className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors"
            >
              Reset All Filters
            </button>
            <button
              type="button"
              onClick={() => onOpenAddDoctorModal(searchQuery.trim() || undefined)}
              className="h-9 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5"
            >
              <UserPlus size={14} />
              <span>
                {searchQuery.trim() ? `Add "${searchQuery.trim()}"` : 'Add New Doctor'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredDoctors.map((doc) => {
            const isVisited = visitedSet.has(doc.sr);
            const noteText = notesMap[doc.sr] || '';
            const sched = schedulesMap[doc.sr];
            const docHasSched = hasSchedule(sched);
            const isCustomLoc = Boolean(customLocationMap[doc.sr]);
            const dayBadgeText = getDayBadgeText(sched);
            const cycleText = getWeekCycleShort(sched);
            const timeBadgeText = getFormattedTimeDisplay(sched);
            const priorityObj = PRIORITY_CLASSES.find((p) => p.id === sched?.priority);
            const stockRecord = pharmacyStocks[doc.sr];
            const stockSummary = getDoctorStockSummary(stockRecord, products);

            return (
              <article
                key={doc.sr}
                className={`rounded-xl border p-4 flex flex-col justify-between transition-colors ${
                  isVisited
                    ? 'bg-emerald-50/35 border-emerald-300'
                    : docHasSched
                    ? 'bg-white border-teal-300/80'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row: Sr. No., Doctor Name & Visited Action */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-500 shrink-0">
                          #{doc.sr}
                        </span>
                        <h2 className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug break-words">
                          DR. {doc.name}
                        </h2>
                      </div>

                      {/* Unboxed Metadata Row with typographic separators */}
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                        <button
                          type="button"
                          onClick={() => onOpenScheduleModal(doc.sr)}
                          title="Edit location area or call schedule"
                          className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:text-teal-700 transition-colors"
                        >
                          <MapPin size={12} className="text-teal-700 shrink-0" />
                          <span>{doc.location}</span>
                          {isCustomLoc && <PenLine size={10} className="text-slate-400" />}
                        </button>

                        {priorityObj && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span
                              className={`font-semibold ${priorityObj.textClass}`}
                              title={priorityObj.desc}
                            >
                              {priorityObj.label}
                            </span>
                          </>
                        )}

                        {isVisited && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <Check size={12} />
                              Visited
                            </span>
                          </>
                        )}

                        {doc.isCustom && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-medium text-indigo-700">Added</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleVisited(doc.sr)}
                      aria-label={isVisited ? `Mark #${doc.sr} as pending` : `Mark #${doc.sr} as visited`}
                      title={isVisited ? 'Mark as Pending' : 'Mark as Visited'}
                      className={`shrink-0 w-11 h-11 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-colors ${
                        isVisited
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-emerald-700 hover:border-emerald-300'
                      }`}
                    >
                      <Check size={18} />
                    </button>
                  </div>

                  {/* Schedule Summary or Empty Action */}
                  <div className="pt-2.5 border-t border-slate-100">
                    {docHasSched ? (
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(doc.sr)}
                        className="w-full text-left group space-y-1 py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {dayBadgeText ||
                              (sched?.callDate
                                ? sched.callDate === todayIso
                                  ? 'Today (Specific Date)'
                                  : formatShortCalendarDate(sched.callDate)
                                : 'Day Not Set')}
                            {cycleText && (
                              <span className="ml-1.5 font-mono text-[11px] font-medium text-indigo-700">
                                ({cycleText})
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] font-medium text-teal-700 opacity-80 group-hover:opacity-100">
                            Edit
                          </span>
                        </div>
                        {timeBadgeText && (
                          <div className="text-xs text-slate-600 flex items-center gap-1.5 tabular-nums">
                            <Clock size={12} className="text-teal-700 shrink-0" />
                            <span>{timeBadgeText}</span>
                          </div>
                        )}
                        {(sched?.callDate || sched?.reminderEnabled) && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] pt-0.5">
                            {sched?.callDate && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-slate-700">
                                <Calendar size={11} className="text-teal-700 shrink-0" />
                                {sched.callDate === todayIso
                                  ? 'Today'
                                  : formatShortCalendarDate(sched.callDate)}
                              </span>
                            )}
                            {sched?.reminderEnabled && (
                              <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                                <BellRing size={11} className="shrink-0" />
                                Alert {getReminderLeadLabel(sched.reminderMinutesBefore)}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(doc.sr)}
                        className="w-full h-10 sm:h-auto sm:py-1.5 px-2.5 rounded-lg border border-dashed border-slate-300 hover:border-teal-600 text-xs font-medium text-slate-600 hover:text-teal-800 transition-colors flex items-center justify-center gap-1.5"
                      >
                        <CalendarPlus size={14} />
                        <span>Set Call Day, Time &amp; Reminder</span>
                      </button>
                    )}
                  </div>

                  {/* Field Notes */}
                  {noteText && (
                    <button
                      type="button"
                      onClick={() => onOpenScheduleModal(doc.sr)}
                      className="w-full text-left pt-2 border-t border-slate-100 text-xs text-amber-900 flex items-start gap-2 hover:text-amber-950 transition-colors"
                    >
                      <StickyNote size={13} className="text-amber-600 mt-0.5 shrink-0" />
                      <span className="leading-relaxed break-words flex-1">{noteText}</span>
                    </button>
                  )}

                  {/* Pharmacy Product Stock & RCPA Summary */}
                  {stockSummary.hasRecord && (
                    <button
                      type="button"
                      onClick={() => onOpenStockModal(doc.sr)}
                      className="w-full text-left pt-2 border-t border-slate-100 text-xs flex items-center justify-between gap-2 hover:text-teal-800 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 text-slate-700 min-w-0 truncate">
                        <Store size={13} className="text-teal-700 shrink-0" />
                        <span className="font-semibold truncate">
                          {stockRecord?.pharmacyName || 'Pharmacy Stock'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                          {stockSummary.totalUnits} units
                        </span>
                        {stockSummary.totalPurchaseValue > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-teal-800 font-semibold shrink-0">
                              {formatCurrencyINR(stockSummary.totalPurchaseValue)}
                            </span>
                          </>
                        )}
                      </span>
                      {stockSummary.needsRestock ? (
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700 shrink-0">
                          {stockSummary.outOfStockCount > 0 &&
                            `${stockSummary.outOfStockCount} Out`}
                          {stockSummary.outOfStockCount > 0 &&
                            stockSummary.lowStockCount > 0 &&
                            ' · '}
                          {stockSummary.lowStockCount > 0 && `${stockSummary.lowStockCount} Low`}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                          In Stock
                        </span>
                      )}
                    </button>
                  )}

                  {(() => {
                    const docAudits = rcpaAudits.filter((a) => a.doctorSr === doc.sr);
                    if (docAudits.length === 0) return null;
                    const latestAudit = [...docAudits].sort((a, b) =>
                      b.auditDate.localeCompare(a.auditDate)
                    )[0];
                    const metrics = calculateRcpaAuditMetrics(latestAudit);
                    return (
                      <button
                        type="button"
                        onClick={() => onOpenRcpaModal?.(doc.sr)}
                        className="w-full text-left pt-2 border-t border-slate-100 text-xs flex items-center justify-between gap-2 hover:text-indigo-800 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5 text-slate-700 min-w-0 truncate">
                          <ClipboardList size={13} className="text-indigo-700 shrink-0" />
                          <span className="font-semibold">RCPA</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-semibold">
                            {metrics.totalOwnUnits} vs {metrics.totalCompetitorUnits} Rx
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-indigo-700 shrink-0">
                          {metrics.ownSharePercent.toFixed(1)}% Share
                        </span>
                      </button>
                    );
                  })()}
                </div>

                {/* Card Footer Actions */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenScheduleModal(doc.sr)}
                    className={`flex-1 min-w-0 h-10 sm:h-8 px-2 rounded-lg text-xs sm:text-[11px] font-semibold border transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                      docHasSched
                        ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <PenLine size={13} className="shrink-0" />
                    <span>Schedule</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStockModal(doc.sr)}
                    aria-label={`Manage pharmacy stock for #${doc.sr} DR. ${doc.name}`}
                    title="Update product stock, rates, schemes & MRP at this doctor's pharmacy"
                    className={`h-10 sm:h-8 px-2 rounded-lg text-xs sm:text-[11px] font-semibold border transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                      stockSummary.hasRecord
                        ? 'bg-teal-50 text-teal-900 border-teal-300 hover:bg-teal-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-teal-600 hover:text-teal-800'
                    }`}
                  >
                    <Boxes size={13} className="shrink-0" />
                    <span>Stock</span>
                  </button>

                  {onOpenRcpaModal && (
                    <button
                      type="button"
                      onClick={() => onOpenRcpaModal(doc.sr)}
                      aria-label={`Take RCPA audit for #${doc.sr} DR. ${doc.name}`}
                      title="Record Retail Chemist Prescription Audit (RCPA)"
                      className={`h-10 sm:h-8 px-2 rounded-lg text-xs sm:text-[11px] font-semibold border transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                        rcpaAudits.some((a) => a.doctorSr === doc.sr)
                          ? 'bg-indigo-50 text-indigo-900 border-indigo-300 hover:bg-indigo-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-500 hover:text-indigo-800'
                      }`}
                    >
                      <ClipboardList size={13} className="shrink-0" />
                      <span>RCPA</span>
                    </button>
                  )}

                  {onOpenDoctorOnMap && (
                    <button
                      type="button"
                      onClick={() => onOpenDoctorOnMap(doc.sr)}
                      aria-label={`View or pin #${doc.sr} DR. ${doc.name} on Territory Map`}
                      title="View or pin clinic on interactive Territory Map"
                      className="h-10 w-10 sm:h-8 sm:w-8 rounded-lg font-semibold border transition-colors flex items-center justify-center shrink-0 bg-white text-teal-800 border-teal-200 hover:bg-teal-50 hover:border-teal-500"
                    >
                      <MapPin size={15} className="sm:w-[13px] sm:h-[13px]" />
                    </button>
                  )}

                  <a
                    href={getMapsUrl(doc)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open Google Maps for #${doc.sr} DR. ${doc.name}`}
                    title="Open clinic search in Google Maps"
                    className="h-10 w-10 sm:h-8 sm:w-8 rounded-lg font-semibold border transition-colors flex items-center justify-center shrink-0 bg-white text-teal-800 border-teal-200 hover:bg-teal-700 hover:text-white hover:border-teal-700"
                  >
                    <ExternalLink size={15} className="sm:w-[13px] sm:h-[13px]" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

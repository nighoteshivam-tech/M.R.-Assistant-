import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Boxes,
  CalendarDays,
  Check,
  ClipboardCheck,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  PenLine,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { DAYS_OF_WEEK, FULL_DAY_NAMES } from '../data/doctors';
import type {
  BaseDoctor,
  DayFilterValue,
  DayOfWeek,
  DoctorCallAgendaItem,
  DoctorPharmacyStock,
  DoctorSchedule,
  ProductItem,
  RcpaAuditRecord,
  SavedDocAnalysis,
  ViewTab,
} from '../types';
import { getDoctorStockSummary, getTerritoryStockSummary } from '../utils/pharmacyStock';
import { getTerritoryRcpaSummary } from '../utils/rcpa';
import { getFormattedTimeDisplay, hasSchedule, matchesDay } from '../utils/schedule';

export type DashboardWidgetId =
  | 'kpis'
  | 'today_queue'
  | 'weekly_load'
  | 'area_coverage'
  | 'stock_rcpa'
  | 'quick_actions';

interface DashboardPreferences {
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
}

const DASHBOARD_PREFS_KEY = 'csn_mtp_dashboard_prefs_v1';

const WIDGET_META: Record<
  DashboardWidgetId,
  { title: string; description: string; defaultSpan: 'full' | 'half' }
> = {
  kpis: {
    title: 'Territory KPIs',
    description: 'Visited progress, due calls, restock alerts, and Rx share',
    defaultSpan: 'full',
  },
  today_queue: {
    title: "Today's Priority Queue",
    description: 'Scheduled calls for today or top doctors needing attention',
    defaultSpan: 'full',
  },
  weekly_load: {
    title: 'Weekly Call Load',
    description: 'Doctor call distribution across Monday to Saturday',
    defaultSpan: 'half',
  },
  area_coverage: {
    title: 'Area Coverage',
    description: 'Visited and scheduled progress across key territory areas',
    defaultSpan: 'half',
  },
  stock_rcpa: {
    title: 'Stock & RCPA Health',
    description: 'Pharmacy stock alerts, inventory value, and own Rx share',
    defaultSpan: 'half',
  },
  quick_actions: {
    title: 'Quick Tools & Notes',
    description: 'Field shortcuts and latest saved doctor notes',
    defaultSpan: 'half',
  },
};

const DEFAULT_PREFS: DashboardPreferences = {
  order: ['kpis', 'today_queue', 'weekly_load', 'area_coverage', 'stock_rcpa', 'quick_actions'],
  hidden: [],
};

function loadDashboardPrefs(): DashboardPreferences {
  try {
    const raw = localStorage.getItem(DASHBOARD_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<DashboardPreferences>;
    const validIds = new Set<DashboardWidgetId>(DEFAULT_PREFS.order);
    const savedOrder = Array.isArray(parsed.order)
      ? parsed.order.filter((id): id is DashboardWidgetId => validIds.has(id as DashboardWidgetId))
      : [];
    const mergedOrder = [
      ...new Set([...savedOrder, ...DEFAULT_PREFS.order]),
    ];
    const hidden = Array.isArray(parsed.hidden)
      ? parsed.hidden.filter((id): id is DashboardWidgetId => validIds.has(id as DashboardWidgetId))
      : [];
    return { order: mergedOrder, hidden };
  } catch {
    return DEFAULT_PREFS;
  }
}

function formatInr(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '₹0';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

interface HomeDashboardViewProps {
  now: Date;
  territoryName: string;
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  visitedSet: Set<number>;
  schedulesMap: Record<number, DoctorSchedule>;
  notesMap: Record<number, string>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits: RcpaAuditRecord[];
  docAnalyses: SavedDocAnalysis[];
  todayAgenda: DoctorCallAgendaItem[];
  savedPlanSetsCount: number;
  onNavigateTab: (tab: ViewTab) => void;
  onFilterDoctorsByDay: (day: DayFilterValue) => void;
  onFilterDoctorsByArea: (area: string) => void;
  onToggleVisited: (sr: number) => void;
  onOpenScheduleModal: (sr: number) => void;
  onOpenDoctorOnMap: (sr: number) => void;
  onOpenAddDoctor: () => void;
  onOpenBulkAssign: () => void;
  onOpenWeeklyPlanSets: () => void;
  onOpenRxGuide: () => void;
  onCopyPlan: () => void;
}

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  now,
  territoryName,
  allDoctors,
  locationCounts,
  visitedSet,
  schedulesMap,
  notesMap,
  products,
  pharmacyStocks,
  rcpaAudits,
  docAnalyses,
  todayAgenda,
  savedPlanSetsCount,
  onNavigateTab,
  onFilterDoctorsByDay,
  onFilterDoctorsByArea,
  onToggleVisited,
  onOpenScheduleModal,
  onOpenDoctorOnMap,
  onOpenAddDoctor,
  onOpenBulkAssign,
  onOpenWeeklyPlanSets,
  onOpenRxGuide,
  onCopyPlan,
}) => {
  const [prefs, setPrefs] = useState<DashboardPreferences>(loadDashboardPrefs);
  const [customizing, setCustomizing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(DASHBOARD_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const totalDoctors = allDoctors.length;
  const visitedCount = visitedSet.size;
  const visitedPct = totalDoctors > 0 ? Math.round((visitedCount / totalDoctors) * 100) : 0;

  const scheduledCount = useMemo(
    () => allDoctors.filter((d) => hasSchedule(schedulesMap[d.sr])).length,
    [allDoctors, schedulesMap]
  );
  const unscheduledCount = Math.max(0, totalDoctors - scheduledCount);
  const scheduledPct = totalDoctors > 0 ? Math.round((scheduledCount / totalDoctors) * 100) : 0;

  const classADoctors = useMemo(
    () => allDoctors.filter((d) => schedulesMap[d.sr]?.priority === 'A'),
    [allDoctors, schedulesMap]
  );
  const classAVisited = useMemo(
    () => classADoctors.filter((d) => visitedSet.has(d.sr)).length,
    [classADoctors, visitedSet]
  );

  const stockSummary = useMemo(
    () => getTerritoryStockSummary(allDoctors, pharmacyStocks, products),
    [allDoctors, pharmacyStocks, products]
  );

  const rcpaSummary = useMemo(
    () => getTerritoryRcpaSummary(rcpaAudits, allDoctors),
    [rcpaAudits, allDoctors]
  );

  const dayCounts = useMemo(() => {
    const counts: Record<DayOfWeek, number> = {
      Mon: 0,
      Tue: 0,
      Wed: 0,
      Thu: 0,
      Fri: 0,
      Sat: 0,
    };
    for (const day of DAYS_OF_WEEK) {
      counts[day] = allDoctors.filter((d) => matchesDay(schedulesMap[d.sr], day)).length;
    }
    return counts;
  }, [allDoctors, schedulesMap]);

  const maxDayCount = useMemo(
    () => Math.max(1, ...DAYS_OF_WEEK.map((d) => dayCounts[d])),
    [dayCounts]
  );

  const areaRows = useMemo(() => {
    return locationCounts.slice(0, 7).map(([area]) => {
      const docs = allDoctors.filter((d) => d.location === area);
      const vis = docs.filter((d) => visitedSet.has(d.sr)).length;
      const sched = docs.filter((d) => hasSchedule(schedulesMap[d.sr])).length;
      return {
        area,
        total: docs.length,
        visited: vis,
        scheduled: sched,
        visitedPct: docs.length > 0 ? Math.round((vis / docs.length) * 100) : 0,
      };
    });
  }, [allDoctors, locationCounts, schedulesMap, visitedSet]);

  const fallbackPriorityDoctors = useMemo(() => {
    if (todayAgenda.length > 0) return [];
    return allDoctors
      .map((doc) => {
        const sched = schedulesMap[doc.sr];
        const stock = getDoctorStockSummary(pharmacyStocks[doc.sr], products);
        const note = (notesMap[doc.sr] || '').trim();
        const isVisited = visitedSet.has(doc.sr);
        let weight = 0;
        let reason = 'Ready to schedule';
        if (stock.outOfStockCount > 0) {
          weight += 10;
          reason = `${stock.outOfStockCount} out of stock`;
        } else if (stock.lowStockCount > 0) {
          weight += 6;
          reason = `${stock.lowStockCount} low stock`;
        } else if (sched?.priority === 'A' && !isVisited) {
          weight += 5;
          reason = 'Class A pending';
        } else if (note.length > 0 && !isVisited) {
          weight += 3;
          reason = 'Has follow-up note';
        } else if (!hasSchedule(sched)) {
          weight += 1;
          reason = 'Needs call schedule';
        }
        return { doc, sched, stock, isVisited, weight, reason };
      })
      .filter((item) => !item.isVisited || item.stock.needsRestock)
      .sort((a, b) => b.weight - a.weight || a.doc.sr - b.doc.sr)
      .slice(0, 6);
  }, [allDoctors, notesMap, pharmacyStocks, products, schedulesMap, todayAgenda.length, visitedSet]);

  const recentNotes = useMemo(() => {
    const bySr = new Map(allDoctors.map((d) => [d.sr, d]));
    return Object.entries(notesMap)
      .filter(([, text]) => text.trim().length > 0)
      .map(([srStr, text]) => {
        const sr = Number(srStr);
        return { sr, doc: bySr.get(sr), text: text.trim() };
      })
      .filter((entry): entry is { sr: number; doc: BaseDoctor; text: string } => Boolean(entry.doc))
      .slice(0, 3);
  }, [allDoctors, notesMap]);

  const todayPendingCount = todayAgenda.filter((item) => !item.isVisited).length;
  const restockAlertsTotal = stockSummary.totalLowAlerts + stockSummary.totalOutAlerts;

  const toggleWidget = (id: DashboardWidgetId) => {
    setPrefs((prev) => {
      const isHidden = prev.hidden.includes(id);
      return {
        ...prev,
        hidden: isHidden ? prev.hidden.filter((h) => h !== id) : [...prev.hidden, id],
      };
    });
  };

  const moveWidget = (id: DashboardWidgetId, direction: -1 | 1) => {
    setPrefs((prev) => {
      const idx = prev.order.indexOf(id);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= prev.order.length) return prev;
      const next = [...prev.order];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, order: next };
    });
  };

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
  };

  const formattedDate = now.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const renderWidget = (id: DashboardWidgetId) => {
    switch (id) {
      case 'kpis':
        return (
          <div key={id} className="lg:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('list')}
              className="bg-white rounded-xl border border-slate-200 hover:border-teal-500 p-4 text-left transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Doctors Visited</span>
                <span className="text-xs font-semibold tabular-nums text-emerald-700">
                  {visitedPct}%
                </span>
              </div>
              <div className="space-y-2">
                <div className="text-2xl font-bold tabular-nums text-slate-900 leading-none">
                  {visitedCount}
                  <span className="text-sm font-medium text-slate-400"> / {totalDoctors}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{ width: `${Math.min(100, visitedPct)}%` }}
                  />
                </div>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {scheduledCount} scheduled · {scheduledPct}% planned
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('plan')}
              className="bg-white rounded-xl border border-slate-200 hover:border-teal-500 p-4 text-left transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Today&apos;s Calls</span>
                <CalendarDays size={15} className="text-teal-700 shrink-0" />
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 leading-none">
                  {todayPendingCount}
                  <span className="text-sm font-medium text-slate-400"> pending</span>
                </div>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {todayAgenda.length} due today · {classAVisited}/{classADoctors.length} Class A done
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('stock')}
              className="bg-white rounded-xl border border-slate-200 hover:border-teal-500 p-4 text-left transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Restock Alerts</span>
                <Boxes size={15} className={restockAlertsTotal > 0 ? 'text-amber-600' : 'text-slate-400'} />
              </div>
              <div>
                <div
                  className={`text-2xl font-bold tabular-nums leading-none ${
                    stockSummary.totalOutAlerts > 0
                      ? 'text-rose-700'
                      : stockSummary.totalLowAlerts > 0
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  }`}
                >
                  {restockAlertsTotal}
                </div>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {stockSummary.totalOutAlerts} out · {stockSummary.totalLowAlerts} low ·{' '}
                {stockSummary.totalPharmaciesTracked} tracked
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('stock')}
              className="bg-white rounded-xl border border-slate-200 hover:border-teal-500 p-4 text-left transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 truncate">
                  <span className="sm:hidden">Rx Share</span>
                  <span className="hidden sm:inline">RCPA Own Share</span>
                </span>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {rcpaSummary.totalAudits} audits
                </span>
              </div>
              <div className="space-y-2">
                <div className="text-2xl font-bold tabular-nums text-slate-900 leading-none">
                  {rcpaSummary.totalMarketUnits > 0
                    ? `${rcpaSummary.overallOwnSharePercent.toFixed(1)}%`
                    : '—'}
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-teal-600 rounded-full transition-all"
                    style={{
                      width: `${
                        rcpaSummary.totalMarketUnits > 0
                          ? Math.min(100, rcpaSummary.overallOwnSharePercent)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {rcpaSummary.totalOwnUnits} own · {rcpaSummary.totalCompetitorUnits} competitor Rx
              </span>
            </button>
          </div>
        );

      case 'today_queue':
        return (
          <div
            key={id}
            className="lg:col-span-12 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {todayAgenda.length > 0 ? "Today's Call Queue" : 'Suggested Priority Calls'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {todayAgenda.length > 0
                    ? `${todayPendingCount} pending of ${todayAgenda.length} doctors scheduled for today`
                    : 'No calls assigned to today yet — showing doctors ready for scheduling or follow-up'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('ai')}
                  className="h-9 sm:h-8 px-3 rounded-lg border border-slate-200 hover:border-teal-600 text-xs font-semibold text-teal-800 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Sparkles size={13} />
                  <span>Smart Triage</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('plan')}
                  className="h-9 sm:h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Call Plan</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>

            {todayAgenda.length > 0 ? (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {todayAgenda.slice(0, 6).map((item) => {
                  const timeLabel = getFormattedTimeDisplay(item.schedule);
                  return (
                    <div
                      key={item.doctor.sr}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-xs font-mono tabular-nums text-slate-400">
                            #{item.doctor.sr}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            DR. {item.doctor.name}
                          </span>
                          <span className="text-xs text-slate-500">
                            {item.doctor.location}
                            {item.schedule.priority ? ` · Class ${item.schedule.priority}` : ''}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {timeLabel || 'Flexible time'}
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              item.isVisited
                                ? 'text-emerald-700 font-medium'
                                : item.status === 'overdue'
                                ? 'text-rose-700 font-medium'
                                : item.status === 'due_now' || item.status === 'due_soon'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-600'
                            }
                          >
                            {item.isVisited
                              ? 'Visited'
                              : item.status === 'overdue'
                              ? 'Overdue'
                              : item.status === 'due_now'
                              ? 'Due now'
                              : item.status === 'due_soon'
                              ? 'Due soon'
                              : 'Upcoming'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleVisited(item.doctor.sr)}
                          className={`h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                            item.isVisited
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-teal-700 hover:bg-teal-800 text-white'
                          }`}
                        >
                          <Check size={13} />
                          <span>{item.isVisited ? 'Visited' : 'Mark Visited'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenScheduleModal(item.doctor.sr)}
                          className="h-9 sm:h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <PenLine size={12} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDoctorOnMap(item.doctor.sr)}
                          aria-label={`View DR. ${item.doctor.name} on map`}
                          className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-teal-800 inline-flex items-center justify-center"
                        >
                          <MapPin size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {fallbackPriorityDoctors.map(({ doc, stock, isVisited, reason }) => (
                  <div
                    key={doc.sr}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          #{doc.sr}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          DR. {doc.name}
                        </span>
                        <span className="text-xs text-slate-500">{doc.location}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span
                          className={
                            stock.outOfStockCount > 0
                              ? 'text-rose-700 font-medium'
                              : stock.lowStockCount > 0
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {reason}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleVisited(doc.sr)}
                        className={`h-9 sm:h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                          isVisited
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-white border border-slate-200 hover:border-teal-600 text-slate-800'
                        }`}
                      >
                        <Check size={13} />
                        <span>{isVisited ? 'Visited' : 'Mark Visited'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(doc.sr)}
                        className="h-9 sm:h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CalendarDays size={12} />
                        <span>Schedule</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDoctorOnMap(doc.sr)}
                        aria-label={`View DR. ${doc.name} on map`}
                        className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-teal-800 inline-flex items-center justify-center"
                      >
                        <MapPin size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'weekly_load':
        return (
          <div
            key={id}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Weekly Call Load</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {scheduledCount} scheduled · {unscheduledCount} unscheduled
                </p>
              </div>
              <button
                type="button"
                onClick={() => onFilterDoctorsByDay('unscheduled')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                View Unscheduled
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-36 pt-2">
              {DAYS_OF_WEEK.map((day) => {
                const count = dayCounts[day];
                const barHeightPct = count > 0 ? Math.max(12, Math.round((count / maxDayCount) * 100)) : 4;
                const isToday =
                  DAYS_OF_WEEK[(now.getDay() + 6) % 7] === day && now.getDay() !== 0;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => onFilterDoctorsByDay(day)}
                    title={`Filter doctors scheduled on ${FULL_DAY_NAMES[day]}`}
                    className="group flex flex-col items-center gap-1.5 h-full justify-end focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-md"
                  >
                    <span className="text-xs font-semibold tabular-nums text-slate-700 group-hover:text-teal-800">
                      {count}
                    </span>
                    <div className="w-full flex-1 flex items-end bg-slate-50 rounded-md overflow-hidden p-0.5">
                      <div
                        className={`w-full rounded-sm transition-all ${
                          count === 0
                            ? 'bg-slate-200'
                            : isToday
                            ? 'bg-teal-700 group-hover:bg-teal-800'
                            : 'bg-slate-800 group-hover:bg-teal-700'
                        }`}
                        style={{ height: `${barHeightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        isToday ? 'text-teal-700' : 'text-slate-500 group-hover:text-slate-900'
                      }`}
                    >
                      {day}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

      case 'area_coverage':
        return (
          <div
            key={id}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Area Coverage</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Top territories by doctor count — click an area to open list
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('summary')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                All Areas
              </button>
            </div>

            <div className="space-y-2.5">
              {areaRows.map((row) => (
                <button
                  key={row.area}
                  type="button"
                  onClick={() => onFilterDoctorsByArea(row.area)}
                  className="w-full text-left group space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 group-hover:text-teal-800 truncate">
                      {row.area}
                    </span>
                    <span className="tabular-nums text-slate-500 shrink-0">
                      {row.visited}/{row.total} visited · {row.scheduled} planned
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-teal-600 rounded-full transition-all"
                      style={{ width: `${row.visitedPct}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>
        );

      case 'stock_rcpa': {
        const tracked = stockSummary.totalPharmaciesTracked;
        const needingRestock = stockSummary.totalPharmaciesNeedingRestock;
        const healthy = Math.max(0, tracked - needingRestock);
        const healthyPct = tracked > 0 ? Math.round((healthy / tracked) * 100) : 0;
        const restockPct = tracked > 0 ? Math.round((needingRestock / tracked) * 100) : 0;

        return (
          <div
            key={id}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Pharmacy Stock &amp; RCPA</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {products.length} catalog SKUs · {stockSummary.totalUnitsAcrossTerritory} units logged
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('stock')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                Open Stock
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-left pt-1 border-t border-slate-100">
              <div className="pt-2">
                <div className="text-[11px] text-slate-500">Tracked Stores</div>
                <div className="text-lg font-bold tabular-nums text-slate-900">
                  {tracked}
                  <span className="text-xs font-normal text-slate-400">/{totalDoctors}</span>
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[11px] text-slate-500">Purchase Value</div>
                <div className="text-lg font-bold tabular-nums text-slate-900">
                  {formatInr(stockSummary.totalPurchaseValueAcrossTerritory)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[11px] text-slate-500">MRP Value</div>
                <div className="text-lg font-bold tabular-nums text-slate-900">
                  {formatInr(stockSummary.totalMrpValueAcrossTerritory)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Stock Health</span>
                <span className="tabular-nums text-slate-500">
                  {healthy} healthy · {needingRestock} need restock
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                {tracked > 0 ? (
                  <>
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${healthyPct}%` }}
                    />
                    <div
                      className="h-full bg-amber-500 transition-all"
                      style={{ width: `${restockPct}%` }}
                    />
                  </>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">RCPA Market Share</span>
                <span className="tabular-nums text-slate-500">
                  {rcpaSummary.totalMarketUnits > 0
                    ? `${rcpaSummary.overallOwnSharePercent.toFixed(1)}% own (${rcpaSummary.auditedDoctorsCount} doctors)`
                    : 'No audits recorded yet'}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                {rcpaSummary.totalMarketUnits > 0 && (
                  <>
                    <div
                      className="h-full bg-teal-600 transition-all"
                      style={{ width: `${rcpaSummary.overallOwnSharePercent}%` }}
                    />
                    <div
                      className="h-full bg-slate-300 transition-all"
                      style={{
                        width: `${Math.max(0, 100 - rcpaSummary.overallOwnSharePercent)}%`,
                      }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        );
      }

      case 'quick_actions':
        return (
          <div
            key={id}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Quick Tools &amp; Recent Notes</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {savedPlanSetsCount} saved plan sets · {docAnalyses.length} analyzed docs
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onOpenAddDoctor}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <UserPlus size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Add Doctor</span>
              </button>
              <button
                type="button"
                onClick={onOpenBulkAssign}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <Wand2 size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Bulk Assign</span>
              </button>
              <button
                type="button"
                onClick={onOpenWeeklyPlanSets}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <Layers size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Plan Sets</span>
              </button>
              <button
                type="button"
                onClick={onOpenRxGuide}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <BookOpen size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Rx Guide</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('map')}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <MapPin size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Territory Map</span>
              </button>
              <button
                type="button"
                onClick={onCopyPlan}
                className="h-10 px-3 rounded-lg border border-slate-200 hover:border-teal-600 bg-slate-50/50 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
              >
                <ClipboardCheck size={14} className="text-teal-700 shrink-0" />
                <span className="truncate">Copy Plan</span>
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Recent Doctor Notes</div>
              {recentNotes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No field notes saved yet. Add a note while scheduling any doctor call.
                </p>
              ) : (
                <ul className="space-y-2">
                  {recentNotes.map((entry) => (
                    <li key={entry.sr}>
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(entry.sr)}
                        className="w-full text-left rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-slate-50 transition-colors"
                      >
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          #{entry.sr} DR. {entry.doc.name}
                          <span className="font-normal text-slate-500"> · {entry.doc.location}</span>
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{entry.text}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );
    }
  };

  const visibleWidgets = prefs.order.filter((id) => !prefs.hidden.includes(id));

  return (
    <section className="space-y-4">
      {/* Dashboard Hero Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            {getGreeting(now)}, Territory Home
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
            {formattedDate} · {territoryName}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            aria-expanded={customizing}
            className={`h-10 sm:h-9 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              customizing
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-800 border-slate-300 hover:border-teal-600'
            }`}
          >
            <SlidersHorizontal size={14} />
            <span>Customize</span>
          </button>
          <button
            type="button"
            onClick={onOpenAddDoctor}
            className="h-10 sm:h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <UserPlus size={14} />
            <span>Add Doctor</span>
          </button>
        </div>
      </div>

      {/* Inline Dashboard Customization Drawer */}
      {customizing && (
        <div className="bg-white rounded-xl border border-teal-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Customize Dashboard Layout</h2>
              <p className="text-xs text-slate-500">
                Show, hide, or reorder widgets. Your layout is saved automatically on this device.
              </p>
            </div>
            <button
              type="button"
              onClick={resetPrefs}
              className="h-8 px-3 rounded-lg border border-slate-200 hover:border-slate-400 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <RotateCcw size={12} />
              <span>Reset Layout</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {prefs.order.map((id, idx) => {
              const meta = WIDGET_META[id];
              const isHidden = prefs.hidden.includes(id);
              return (
                <div
                  key={id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div
                      className={`text-xs sm:text-sm font-semibold ${
                        isHidden ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      {meta.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{meta.description}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveWidget(id, -1)}
                      aria-label={`Move ${meta.title} up`}
                      className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:border-teal-600 hover:text-teal-800 disabled:opacity-35 inline-flex items-center justify-center"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === prefs.order.length - 1}
                      onClick={() => moveWidget(id, 1)}
                      aria-label={`Move ${meta.title} down`}
                      className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:border-teal-600 hover:text-teal-800 disabled:opacity-35 inline-flex items-center justify-center"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidget(id)}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                        isHidden
                          ? 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                          : 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
                      }`}
                    >
                      {isHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{isHidden ? 'Hidden' : 'Visible'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Widgets Grid */}
      {visibleWidgets.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">All dashboard widgets are hidden</p>
          <p className="text-xs text-slate-500">
            Open Customize above to turn widgets back on or reset to default layout.
          </p>
          <button
            type="button"
            onClick={resetPrefs}
            className="mt-2 h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RotateCcw size={13} />
            <span>Reset Layout</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {visibleWidgets.map((id) => renderWidget(id))}
        </div>
      )}
    </section>
  );
};

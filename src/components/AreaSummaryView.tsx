import React from 'react';
import { CalendarPlus, MapPin } from 'lucide-react';
import { DAYS_OF_WEEK } from '../data/doctors';
import type { BaseDoctor, DayOfWeek, DoctorSchedule } from '../types';
import { hasSchedule } from '../utils/schedule';

interface AreaSummaryViewProps {
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  visitedSet: Set<number>;
  schedulesMap: Record<number, DoctorSchedule>;
  onViewAreaDoctors: (area: string) => void;
  onAssignAreaSchedule: (area?: string) => void;
}

export const AreaSummaryView: React.FC<AreaSummaryViewProps> = ({
  allDoctors,
  locationCounts,
  visitedSet,
  schedulesMap,
  onViewAreaDoctors,
  onAssignAreaSchedule,
}) => {
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Area Patch Summary &amp; Coverage
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Select any area patch to view its doctors or assign call days and timings for the entire
            patch.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onAssignAreaSchedule()}
          className="w-full sm:w-auto sm:self-start h-10 sm:h-9 px-3.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <CalendarPlus size={14} />
          <span>Bulk Assign Patch</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {locationCounts.map(([loc, totalCount]) => {
          const docsInLoc = allDoctors.filter((d) => d.location === loc);
          const visitedCount = docsInLoc.filter((d) => visitedSet.has(d.sr)).length;
          const scheduledCount = docsInLoc.filter((d) => hasSchedule(schedulesMap[d.sr])).length;
          const schedPct = Math.round((scheduledCount / totalCount) * 100);

          const patchDays = new Set<DayOfWeek>();
          docsInLoc.forEach((d) => {
            const s = schedulesMap[d.sr];
            if (s?.daily) {
              DAYS_OF_WEEK.forEach((day) => patchDays.add(day));
            } else if (Array.isArray(s?.days)) {
              s.days.forEach((day) => patchDays.add(day));
            }
          });
          const orderedPatchDays = DAYS_OF_WEEK.filter((day) => patchDays.has(day));

          return (
            <div
              key={loc}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                    <MapPin size={14} className="text-teal-700 shrink-0" />
                    <span className="truncate">{loc}</span>
                  </h3>
                  <span className="tabular-nums text-xs font-semibold text-slate-700 shrink-0">
                    {totalCount} Doctors
                  </span>
                </div>

                {/* Flat metric split with hairline divider */}
                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-slate-200/80 text-xs">
                  <div>
                    <span className="text-slate-500 block">Scheduled</span>
                    <strong className="font-mono tabular-nums text-teal-800 text-sm font-bold">
                      {scheduledCount} / {totalCount}
                    </strong>
                  </div>
                  <div className="border-l border-slate-200/80 pl-3">
                    <span className="text-slate-500 block">Visited</span>
                    <strong className="font-mono tabular-nums text-emerald-700 text-sm font-bold">
                      {visitedCount} / {totalCount}
                    </strong>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>Schedule Coverage</span>
                    <span className="tabular-nums font-semibold text-slate-800">
                      {schedPct}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-teal-700 h-full rounded-full transition-all duration-200"
                      style={{ width: `${schedPct}%` }}
                    />
                  </div>
                </div>

                {orderedPatchDays.length > 0 && (
                  <div className="text-xs text-slate-600">
                    <span className="text-slate-500">Call Days: </span>
                    <span className="font-semibold text-indigo-800">
                      {orderedPatchDays.join(', ')}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200/80 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onViewAreaDoctors(loc)}
                  className="flex-1 h-10 sm:h-9 px-3 rounded-lg bg-white border border-slate-300 hover:border-slate-900 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap"
                >
                  View Doctors
                </button>
                <button
                  type="button"
                  onClick={() => onAssignAreaSchedule(loc)}
                  className="flex-1 h-10 sm:h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  Assign Day/Time
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

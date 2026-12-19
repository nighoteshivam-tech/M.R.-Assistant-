import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  FolderOpen,
  Layers,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  TIME_SLOTS,
  WEEK_CYCLES,
} from '../data/doctors';
import type {
  BaseDoctor,
  DayOfWeek,
  DoctorSchedule,
  PatchPlanMapping,
  TimeSlotId,
  WeekCycleId,
  WeeklyPlanSet,
} from '../types';
import { hasSchedule } from '../utils/schedule';

export type WeeklyPlanModalTab = 'builder' | 'saved';

interface WeeklyPlanSetModalProps {
  isOpen: boolean;
  initialTab?: WeeklyPlanModalTab;
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  currentSchedules: Record<number, DoctorSchedule>;
  savedPlanSets: WeeklyPlanSet[];
  activePlanSetId: string | null;
  onClose: () => void;
  onApplyPatchBuilder: (
    mappings: Record<string, PatchPlanMapping>,
    saveAsName?: string
  ) => void;
  onSaveNewPlanSet: (name: string) => void;
  onLoadPlanSet: (planSet: WeeklyPlanSet) => void;
  onUpdatePlanSet: (planSetId: string) => void;
  onDeletePlanSet: (planSetId: string) => void;
  onValidationError: (msg: string) => void;
}

const RECOMMENDED_PATCH_MAP: Record<string, PatchPlanMapping> = {
  CIDCO: { days: ['Mon'], weekCycle: 'all_weeks', slot: 'morning' },
  'TV CENTER': { days: ['Mon'], weekCycle: 'all_weeks', slot: 'evening' },
  HEDGEWAR: { days: ['Tue'], weekCycle: 'all_weeks', slot: 'morning' },
  'KRANTI CHAUK': { days: ['Wed'], weekCycle: 'all_weeks', slot: 'morning' },
  'SAMARTH NAGAR': { days: ['Wed'], weekCycle: 'all_weeks', slot: 'evening' },
  SHAHGANJ: { days: ['Thu'], weekCycle: 'all_weeks', slot: 'morning' },
  KHADKESHWAR: { days: ['Thu'], weekCycle: 'all_weeks', slot: 'evening' },
  'BEED STAND': { days: ['Fri'], weekCycle: 'all_weeks', slot: 'morning' },
  'BEED STATION': { days: ['Fri'], weekCycle: 'all_weeks', slot: 'afternoon' },
  'SHIVAJI NAGAR': { days: ['Fri'], weekCycle: 'all_weeks', slot: 'evening' },
  PAITHAN: { days: ['Sat'], weekCycle: 'w1_w3', slot: 'morning' },
  'JALNA CITY': { days: ['Sat'], weekCycle: 'w2_w4', slot: 'morning' },
  'JALNA STATION': { days: ['Sat'], weekCycle: 'w2_w4', slot: 'afternoon' },
  'MAJALGAON CITY': { days: ['Sat'], weekCycle: 'w1_only', slot: 'afternoon' },
};

export const WeeklyPlanSetModal: React.FC<WeeklyPlanSetModalProps> = ({
  isOpen,
  initialTab = 'builder',
  allDoctors,
  locationCounts,
  currentSchedules,
  savedPlanSets,
  activePlanSetId,
  onClose,
  onApplyPatchBuilder,
  onSaveNewPlanSet,
  onLoadPlanSet,
  onUpdatePlanSet,
  onDeletePlanSet,
  onValidationError,
}) => {
  const [activeTab, setActiveTab] = useState<WeeklyPlanModalTab>(initialTab);
  const [patchMappings, setPatchMappings] = useState<Record<string, PatchPlanMapping>>({});
  const [builderSetName, setBuilderSetName] = useState<string>('');
  const [newSetName, setNewSetName] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setBuilderSetName('');
    setNewSetName('');

    // Initialize builder rows from existing schedules per area patch
    const initial: Record<string, PatchPlanMapping> = {};
    locationCounts.forEach(([loc]) => {
      const docsInLoc = allDoctors.filter((d) => d.location === loc);
      const firstSchedDoc = docsInLoc.find((d) => hasSchedule(currentSchedules[d.sr]));
      if (firstSchedDoc) {
        const s = currentSchedules[firstSchedDoc.sr];
        initial[loc] = {
          days: s.daily ? [...DAYS_OF_WEEK] : [...(s.days || [])],
          weekCycle: s.weekCycle || 'all_weeks',
          slot: s.slot || '',
        };
      } else {
        initial[loc] = { days: [], weekCycle: 'all_weeks', slot: '' };
      }
    });
    setPatchMappings(initial);
  }, [isOpen, initialTab, locationCounts, allDoctors, currentSchedules]);

  if (!isOpen) return null;

  const currentScheduledCount = allDoctors.filter((d) =>
    hasSchedule(currentSchedules[d.sr])
  ).length;

  const mappedPatchCount = Object.values(patchMappings).filter(
    (m) => m.days.length > 0
  ).length;

  const mappedDoctorCount = locationCounts.reduce((acc, [loc, count]) => {
    const m = patchMappings[loc];
    return m && m.days.length > 0 ? acc + count : acc;
  }, 0);

  const togglePatchDay = (loc: string, day: DayOfWeek) => {
    setPatchMappings((prev) => {
      const cur = prev[loc] || { days: [], weekCycle: 'all_weeks', slot: '' };
      const exists = cur.days.includes(day);
      const nextDays = exists
        ? cur.days.filter((d) => d !== day)
        : [...cur.days, day].sort((a, b) => DAYS_OF_WEEK.indexOf(a) - DAYS_OF_WEEK.indexOf(b));
      return {
        ...prev,
        [loc]: { ...cur, days: nextDays },
      };
    });
  };

  const setPatchCycle = (loc: string, weekCycle: WeekCycleId) => {
    setPatchMappings((prev) => {
      const cur = prev[loc] || { days: [], weekCycle: 'all_weeks', slot: '' };
      return { ...prev, [loc]: { ...cur, weekCycle } };
    });
  };

  const setPatchSlot = (loc: string, slot: TimeSlotId) => {
    setPatchMappings((prev) => {
      const cur = prev[loc] || { days: [], weekCycle: 'all_weeks', slot: '' };
      return { ...prev, [loc]: { ...cur, slot } };
    });
  };

  const handleLoadRecommended = () => {
    const next: Record<string, PatchPlanMapping> = {};
    locationCounts.forEach(([loc]) => {
      const rec = RECOMMENDED_PATCH_MAP[loc];
      next[loc] = rec
        ? { days: [...rec.days], weekCycle: rec.weekCycle, slot: rec.slot }
        : { days: [], weekCycle: 'all_weeks', slot: '' };
    });
    setPatchMappings(next);
    if (!builderSetName.trim()) {
      setBuilderSetName('Standard 6-Day Patch Rotation');
    }
  };

  const handleClearBuilder = () => {
    const next: Record<string, PatchPlanMapping> = {};
    locationCounts.forEach(([loc]) => {
      next[loc] = { days: [], weekCycle: 'all_weeks', slot: '' };
    });
    setPatchMappings(next);
  };

  const handleApplyBuilder = () => {
    if (mappedPatchCount === 0) {
      onValidationError('Select at least one call day for any area patch to apply');
      return;
    }
    onApplyPatchBuilder(patchMappings, builderSetName.trim() || undefined);
  };

  const handleCreateSet = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSetName.trim();
    if (!trimmed) {
      onValidationError('Enter a name for this Weekly Plan Set');
      return;
    }
    if (currentScheduledCount === 0) {
      onValidationError('Schedule at least one doctor before saving a Weekly Plan Set');
      return;
    }
    onSaveNewPlanSet(trimmed);
    setNewSetName('');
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
        aria-labelledby="weeklyPlanSetModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Layers size={17} className="text-teal-400" />
            <h3 id="weeklyPlanSetModalTitle" className="text-sm sm:text-base font-bold">
              Weekly Plan Sets &amp; Patch Rotation Builder
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Segmented Tab Bar */}
        <div className="px-4 sm:px-5 pt-3 pb-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 ${
              activeTab === 'builder'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Sparkles size={14} />
            <span>Patch-to-Day Builder</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 ${
              activeTab === 'saved'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <FolderOpen size={14} />
            <span>
              Saved Plan Sets (
              <span className="font-mono tabular-nums">{savedPlanSets.length}</span>)
            </span>
          </button>
        </div>

        {/* Modal Body */}
        {activeTab === 'builder' ? (
          <>
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
                <p className="text-xs text-slate-600">
                  Assign each area patch to call days, week cycles, and OPD slots across Mon–Sat.
                  Leave days blank for patches you want to skip or keep unchanged.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleLoadRecommended}
                    className="h-8 px-3 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Sparkles size={13} />
                    <span>Load Recommended Rotation</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearBuilder}
                    className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Area Patch Mapping List */}
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {locationCounts.map(([loc, count]) => {
                  const mapping = patchMappings[loc] || {
                    days: [],
                    weekCycle: 'all_weeks',
                    slot: '',
                  };
                  return (
                    <div
                      key={loc}
                      className="p-3 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-[165px]">
                        <div className="text-xs sm:text-sm font-bold text-slate-900">{loc}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {count} doctors
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Day toggles */}
                        <div className="flex items-center gap-1">
                          {DAYS_OF_WEEK.map((day) => {
                            const selected = mapping.days.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => togglePatchDay(loc, day)}
                                className={`w-9 h-8 rounded-md text-[11px] font-bold border transition-colors ${
                                  selected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>

                        {/* Week Cycle select */}
                        <select
                          aria-label={`${loc} week cycle`}
                          value={mapping.weekCycle}
                          onChange={(e) => setPatchCycle(loc, e.target.value as WeekCycleId)}
                          className="h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          {WEEK_CYCLES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>

                        {/* OPD Slot select */}
                        <select
                          aria-label={`${loc} OPD slot`}
                          value={mapping.slot}
                          onChange={(e) => setPatchSlot(loc, e.target.value as TimeSlotId)}
                          className="h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="">Any OPD Slot</option>
                          {TIME_SLOTS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.shortLabel} ({s.compactRange})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Builder Footer */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
              <div className="flex-1">
                <input
                  type="text"
                  value={builderSetName}
                  onChange={(e) => setBuilderSetName(e.target.value)}
                  placeholder="Optional: Save as Plan Set name (e.g. Week 1-4 Rotation)..."
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyBuilder}
                  className="h-9 px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Apply to <span className="font-mono tabular-nums">{mappedDoctorCount}</span>{' '}
                  Doctors
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
            {/* Save Current Schedule as New Plan Set */}
            <form
              onSubmit={handleCreateSet}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">Save Current Schedule as a Plan Set</span>
                <span className="font-mono tabular-nums text-slate-600">
                  {currentScheduledCount} / {allDoctors.length} doctors scheduled
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="Plan Set name (e.g. Standard Monthly Plan, Outstation Focus)..."
                  className="flex-1 h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="submit"
                  className="h-9 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <BookmarkPlus size={14} />
                  <span>Save Current Plan Set</span>
                </button>
              </div>
            </form>

            {/* Saved Plan Sets List */}
            {savedPlanSets.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">No saved Weekly Plan Sets yet</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Save your current schedule above or use the Patch-to-Day Builder to generate and
                  save reusable weekly call plans.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('builder')}
                  className="mt-2 h-8 px-3.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Open Patch-to-Day Builder
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {savedPlanSets.map((setItem) => {
                  const isActive = activePlanSetId === setItem.id;
                  const count = Object.values(setItem.schedules || {}).filter((s) =>
                    hasSchedule(s)
                  ).length;
                  const dateLabel = new Date(setItem.createdAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  });

                  return (
                    <div
                      key={setItem.id}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isActive ? 'bg-teal-50/50' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {setItem.name}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                              <Check size={12} /> Active
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                          {count} / {allDoctors.length} doctors scheduled{' '}
                          <span className="font-sans text-slate-300">·</span>{' '}
                          <span className="font-sans">Saved {dateLabel}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLoadPlanSet(setItem)}
                          className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Load Set
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdatePlanSet(setItem.id)}
                          title="Overwrite this set with your current active schedule"
                          className="h-8 px-2.5 rounded-lg bg-white border border-slate-300 hover:border-teal-600 text-slate-700 hover:text-teal-800 text-xs font-medium transition-colors flex items-center gap-1 whitespace-nowrap"
                        >
                          <RefreshCw size={12} />
                          <span>Update</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePlanSet(setItem.id)}
                          aria-label={`Delete ${setItem.name}`}
                          className="h-8 w-8 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-slate-500 hover:text-rose-700 flex items-center justify-center transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

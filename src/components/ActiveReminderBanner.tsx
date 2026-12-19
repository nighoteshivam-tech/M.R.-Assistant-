import React from 'react';
import { BellRing, Check, Clock, MapPin, PenLine, StickyNote, X } from 'lucide-react';
import type { ActiveCallAlert } from '../types';
import { getReminderLeadLabel } from '../utils/callReminder';

interface ActiveReminderBannerProps {
  alerts: ActiveCallAlert[];
  onMarkVisited: (alert: ActiveCallAlert) => void;
  onSnooze: (alert: ActiveCallAlert, minutes: number) => void;
  onOpenSchedule: (alert: ActiveCallAlert) => void;
  onDismiss: (alertId: string) => void;
}

export const ActiveReminderBanner: React.FC<ActiveReminderBannerProps> = ({
  alerts,
  onMarkVisited,
  onSnooze,
  onOpenSchedule,
  onDismiss,
}) => {
  if (alerts.length === 0) return null;

  return (
    <div
      aria-live="assertive"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 right-3 sm:right-5 z-50 w-[calc(100vw-1.5rem)] sm:w-96 space-y-2.5"
    >
      {alerts.map((alert) => (
        <div
          key={alert.alertId}
          role="alert"
          data-testid={`call-reminder-alert-${alert.doctorSr}`}
          className="bg-white rounded-xl border border-indigo-300 shadow-xl overflow-hidden"
        >
          <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing size={15} className="text-amber-300 shrink-0" />
              <span className="text-xs font-bold truncate">
                Doctor Call Reminder
                {alert.isSnoozed
                  ? ' · Snoozed'
                  : ` · ${getReminderLeadLabel(alert.reminderMinutesBefore)}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(alert.alertId)}
              aria-label={`Dismiss reminder for DR. ${alert.doctorName}`}
              className="text-slate-300 hover:text-white p-0.5 rounded transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          <div className="p-3.5 space-y-2.5">
            <div>
              <div className="flex items-baseline gap-1.5">
                {alert.doctorSr > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                    #{alert.doctorSr}
                  </span>
                )}
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {alert.doctorSr > 0 ? `DR. ${alert.doctorName}` : alert.doctorName}
                </h4>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                  <Clock size={12} />
                  {alert.callTimeLabel}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <MapPin size={12} className="text-slate-400" />
                  {alert.location}
                </span>
              </div>
            </div>

            {alert.note && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                <StickyNote size={12} className="text-amber-600 mt-0.5 shrink-0" />
                <span className="leading-snug break-words">{alert.note}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {alert.doctorSr > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onMarkVisited(alert)}
                    className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check size={13} />
                    <span>Mark Visited</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSnooze(alert, 5)}
                    className="h-8 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Snooze 5m
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSchedule(alert)}
                    className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap"
                  >
                    <PenLine size={12} />
                    <span>Edit</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onDismiss(alert.alertId)}
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium transition-colors ml-auto whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

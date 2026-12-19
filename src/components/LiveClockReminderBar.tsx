import React from 'react';
import { Bell, BellOff, BellRing, Calendar, Clock } from 'lucide-react';
import type { DoctorCallAgendaItem } from '../types';
import {
  formatCountdownMinutes,
  formatFullCalendarDate,
  formatLiveClock,
  getWeekOfMonthIndex,
} from '../utils/callReminder';
import { format12Hour } from '../utils/schedule';

export type BrowserNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';

interface LiveClockReminderBarProps {
  now: Date;
  todayAgenda: DoctorCallAgendaItem[];
  notificationPermission: BrowserNotificationPermission;
  onRequestNotificationPermission: () => void;
  onTriggerTestAlert: () => void;
  onOpenCalendarView: () => void;
  onOpenScheduleModal: (sr: number) => void;
}

export const LiveClockReminderBar: React.FC<LiveClockReminderBarProps> = ({
  now,
  todayAgenda,
  notificationPermission,
  onRequestNotificationPermission,
  onTriggerTestAlert,
  onOpenCalendarView,
  onOpenScheduleModal,
}) => {
  const pendingToday = todayAgenda.filter((item) => !item.isVisited);
  const armedRemindersCount = pendingToday.filter((item) => item.reminderEnabled).length;
  const nextUpcomingCall =
    pendingToday.find(
      (item) =>
        item.callStartMinutes !== null &&
        item.minutesUntilCall !== null &&
        item.minutesUntilCall >= -15
    ) || pendingToday[0];

  return (
    <section
      aria-label="Live Clock, Today's Calendar & Call Reminders"
      className="bg-white rounded-xl border border-slate-200 px-3.5 py-3 sm:px-4 sm:py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5"
    >
      {/* Left: Live Clock + Calendar Date */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <Clock size={16} className="text-teal-700 shrink-0" />
          <span
            data-testid="live-clock-time"
            className="font-mono tabular-nums text-base sm:text-base font-bold text-slate-900"
          >
            {formatLiveClock(now)}
          </span>
        </div>

        <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
          ·
        </span>

        <button
          type="button"
          onClick={onOpenCalendarView}
          className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 py-1 sm:py-0 text-xs sm:text-xs font-semibold text-slate-700 hover:text-teal-800 transition-colors"
          title="Open Calendar & Today's Call Agenda"
        >
          <Calendar size={14} className="text-teal-700 shrink-0" />
          <span data-testid="live-calendar-date">{formatFullCalendarDate(now)}</span>
          <span className="tabular-nums text-xs text-slate-500 font-normal">
            (Wk {getWeekOfMonthIndex(now)})
          </span>
        </button>

        <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
          ·
        </span>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 w-full sm:w-auto">
          <span className="tabular-nums">
            <strong className="text-slate-900">{pendingToday.length}</strong> pending today
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="tabular-nums text-indigo-700 font-medium">
            {armedRemindersCount} alert{armedRemindersCount === 1 ? '' : 's'} armed
          </span>
        </div>
      </div>

      {/* Right: Next Call + Notification Permission Controls */}
      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
        {nextUpcomingCall && (
          <button
            type="button"
            onClick={() => onOpenScheduleModal(nextUpcomingCall.doctor.sr)}
            className="text-left text-xs text-slate-700 hover:text-teal-900 bg-slate-50 hover:bg-teal-50/60 border border-slate-200 rounded-lg px-3 py-2 sm:px-2.5 sm:py-1.5 transition-colors flex items-center gap-1.5 w-full sm:w-auto sm:max-w-xs"
            title="Edit next scheduled doctor call"
          >
            <BellRing size={14} className="text-teal-700 shrink-0" />
            <span className="truncate font-semibold text-slate-900">
              Next: DR. {nextUpcomingCall.doctor.name}
            </span>
            {nextUpcomingCall.resolvedStartTime && (
              <span className="tabular-nums text-xs text-teal-800 shrink-0">
                {format12Hour(nextUpcomingCall.resolvedStartTime)}
              </span>
            )}
            {nextUpcomingCall.minutesUntilCall !== null && (
              <span
                className={`tabular-nums text-xs font-semibold shrink-0 ${
                  nextUpcomingCall.minutesUntilCall <= 0
                    ? 'text-rose-700'
                    : 'text-amber-700'
                }`}
              >
                ({formatCountdownMinutes(nextUpcomingCall.minutesUntilCall)})
              </span>
            )}
          </button>
        )}

        <div className="flex items-center gap-2 sm:gap-1.5 shrink-0 w-full sm:w-auto">
          {notificationPermission === 'default' && (
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              className="flex-1 sm:flex-initial h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Bell size={14} />
              <span>Enable Browser Alerts</span>
            </button>
          )}

          {notificationPermission === 'granted' && (
            <span className="flex-1 sm:flex-initial h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap">
              <BellRing size={14} />
              <span>Alerts On</span>
            </span>
          )}

          {notificationPermission === 'denied' && (
            <span
              title="Browser notifications are blocked in site settings; in-app alerts remain active"
              className="flex-1 sm:flex-initial h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <BellOff size={14} />
              <span>In-App Alerts Only</span>
            </span>
          )}

          <button
            type="button"
            onClick={onTriggerTestAlert}
            className="flex-1 sm:flex-initial h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-white border border-slate-300 hover:border-indigo-500 text-slate-700 hover:text-indigo-800 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            title="Preview call reminder sound and notification"
          >
            <Bell size={14} />
            <span>Test Alert</span>
          </button>
        </div>
      </div>
    </section>
  );
};

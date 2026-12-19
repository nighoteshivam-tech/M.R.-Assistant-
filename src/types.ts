export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export type WeekCycleId = 'all_weeks' | 'w1_w3' | 'w2_w4' | 'w1_only';

export type TimeSlotId = 'morning' | 'afternoon' | 'evening' | '';

export type PriorityClassId = 'A' | 'B' | 'C' | '';

export type ViewTab = 'home' | 'list' | 'plan' | 'summary' | 'stock' | 'map' | 'ai';

export type VisitFilterValue =
  | 'all'
  | 'scheduled'
  | 'unscheduled'
  | 'unvisited'
  | 'visited'
  | 'notes';

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export type StockFilterValue = 'all' | 'tracked' | 'needs_restock' | 'untracked';

export type ProductBrandFamily =
  | 'Vildapride'
  | 'Empapro'
  | 'Diapride-MS'
  | 'Diapride-M'
  | 'Meconerv'
  | 'Other';

export interface ProductItem {
  id: string;
  name: string;
  pack: string;
  lowStockThreshold: number;
  brandFamily?: ProductBrandFamily;
  composition?: string;
  clinicalTrigger?: string;
  competitors?: string[];
  defaultPurchaseRate?: number;
  defaultMrp?: number;
  defaultScheme?: string;
}

export interface DoctorPharmacyStock {
  pharmacyName: string;
  quantities: Record<string, number>;
  purchaseRates?: Record<string, number>;
  schemes?: Record<string, string>;
  mrps?: Record<string, number>;
  updatedAt: string;
  note?: string;
}

export interface DoctorMapPin {
  doctorSr: number;
  placeId: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  coordsUpdatedAt: string;
}

export interface SavedDocAnalysis {
  id: string;
  fileName: string;
  mimeType: string;
  title: string;
  docType: string;
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  entities: string[];
  analyzedAt: string;
}

export type RcpaPeriod = 'weekly' | 'monthly';

export interface RcpaAuditItem {
  id: string;
  productId?: string;
  ownBrandName: string;
  ownRxUnits: number;
  competitorBrandName: string;
  competitorRxUnits: number;
  competitorMrp?: number;
}

export interface RcpaAuditRecord {
  id: string;
  doctorSr: number;
  pharmacyName: string;
  auditDate: string;
  period: RcpaPeriod;
  items: RcpaAuditItem[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type DayFilterValue = 'all' | DayOfWeek | 'unscheduled';

export type TimeFilterValue = 'all' | 'morning' | 'afternoon' | 'evening';

export type PlanCycleFilterValue =
  | 'all'
  | 'week1'
  | 'week2'
  | 'week3'
  | 'week4'
  | WeekCycleId;

export interface BaseDoctor {
  sr: number;
  name: string;
  location: string;
  isCustom?: boolean;
}

export type ReminderLeadMinutes = 0 | 5 | 10 | 15 | 30;

export interface DoctorSchedule {
  days: DayOfWeek[];
  daily: boolean;
  weekCycle: WeekCycleId;
  slot: TimeSlotId;
  startTime: string;
  endTime: string;
  priority: PriorityClassId;
  callDate?: string;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: ReminderLeadMinutes;
}

export interface DoctorCallAgendaItem {
  doctor: BaseDoctor;
  schedule: DoctorSchedule;
  isVisited: boolean;
  resolvedStartTime: string;
  callStartMinutes: number | null;
  triggerMinutes: number | null;
  reminderEnabled: boolean;
  reminderMinutesBefore: ReminderLeadMinutes;
  minutesUntilCall: number | null;
  status: 'visited' | 'due_now' | 'due_soon' | 'upcoming' | 'overdue' | 'flexible';
  isSpecificDateMatch: boolean;
}

export interface ActiveCallAlert {
  alertId: string;
  reminderKey: string;
  doctorSr: number;
  doctorName: string;
  location: string;
  callDate: string;
  callTimeLabel: string;
  reminderMinutesBefore: ReminderLeadMinutes;
  note: string;
  isSnoozed?: boolean;
  triggeredAtIso: string;
}

export interface SnoozedReminderEntry {
  doctorSr: number;
  snoozeUntilMs: number;
  callDate: string;
  callTimeLabel: string;
}

export interface WeeklyPlanSet {
  id: string;
  name: string;
  createdAt: string;
  schedules: Record<number, DoctorSchedule>;
}

export interface PatchPlanMapping {
  days: DayOfWeek[];
  weekCycle: WeekCycleId;
  slot: TimeSlotId;
}

export interface BackupPayload {
  territory?: string;
  exportedAt?: string;
  visited?: number[];
  notes?: Record<number, string>;
  locations?: Record<number, string>;
  schedules?: Record<number, DoctorSchedule>;
  planSets?: WeeklyPlanSet[];
  customDoctors?: BaseDoctor[];
  products?: ProductItem[];
  pharmacyStocks?: Record<number, DoctorPharmacyStock>;
  rcpaAudits?: RcpaAuditRecord[];
  mapPins?: Record<number, DoctorMapPin>;
  docAnalyses?: SavedDocAnalysis[];
}

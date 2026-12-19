import type {
  BaseDoctor,
  DayOfWeek,
  PriorityClassId,
  ReminderLeadMinutes,
  TimeSlotId,
  WeekCycleId,
} from '../types';
import { DTF1_DEFAULT_PRODUCTS } from './dtf1Portfolio';

export const TERRITORY_NAME = 'Vacant - Chhatrapati Sambhajinagar-T-(T14187)';
export const TERRITORY_SHORT_NAME = 'Chhatrapati Sambhajinagar MTP';

export const STORAGE_KEY_VISITED = 'sambhajinagar_diab_visited_v1';
export const STORAGE_KEY_NOTES = 'sambhajinagar_diab_notes_v1';
export const STORAGE_KEY_SCHEDULES = 'sambhajinagar_diab_schedules_v3';
export const STORAGE_KEY_LOCATIONS = 'sambhajinagar_diab_locations_v1';
export const STORAGE_KEY_PLAN_SETS = 'sambhajinagar_diab_plan_sets_v1';
export const STORAGE_KEY_ACTIVE_PLAN_SET = 'sambhajinagar_diab_active_plan_set_v1';
export const STORAGE_KEY_CUSTOM_DOCTORS = 'sambhajinagar_diab_custom_doctors_v1';
export const STORAGE_KEY_PRODUCTS = 'sambhajinagar_diab_products_v1';
export const STORAGE_KEY_PHARMACY_STOCKS = 'sambhajinagar_diab_pharmacy_stocks_v1';
export const STORAGE_KEY_RCPA_AUDITS = 'sambhajinagar_diab_rcpa_audits_v1';
export const STORAGE_KEY_FIRED_REMINDERS = 'sambhajinagar_diab_fired_reminders_v1';
export const STORAGE_KEY_SNOOZED_REMINDERS = 'sambhajinagar_diab_snoozed_reminders_v1';
export const STORAGE_KEY_MAP_PINS = 'sambhajinagar_diab_map_pins_v1';
export const STORAGE_KEY_DOC_ANALYSES = 'sambhajinagar_diab_doc_analyses_v1';

export const QUICK_SCHEME_PRESETS: string[] = [
  '10+1',
  '10+2',
  '20+3',
  '5% Off',
  '10% Off',
];

export const REMINDER_LEAD_OPTIONS: {
  minutes: ReminderLeadMinutes;
  label: string;
  shortLabel: string;
}[] = [
  { minutes: 0, label: 'At call time', shortLabel: 'At time' },
  { minutes: 5, label: '5 min before', shortLabel: '5m before' },
  { minutes: 10, label: '10 min before', shortLabel: '10m before' },
  { minutes: 15, label: '15 min before', shortLabel: '15m before' },
  { minutes: 30, label: '30 min before', shortLabel: '30m before' },
];

export const DEFAULT_PRODUCTS = DTF1_DEFAULT_PRODUCTS;

export const LEGACY_STORAGE_KEYS = {
  visited: 'aurangabad_diab_visited_v1',
  notes: 'aurangabad_diab_notes_v1',
  schedules: 'aurangabad_diab_schedules_v3',
  schedulesV2: 'aurangabad_diab_schedules_v2',
  locations: 'aurangabad_diab_locations_v1',
};

export const DAYS_OF_WEEK: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const FULL_DAY_NAMES: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
};

export const WEEK_CYCLES: { id: WeekCycleId; label: string; short: string }[] = [
  { id: 'all_weeks', label: 'All Weeks', short: 'Every Wk' },
  { id: 'w1_w3', label: 'Week 1 & 3', short: 'W1 & W3' },
  { id: 'w2_w4', label: 'Week 2 & 4', short: 'W2 & W4' },
  { id: 'w1_only', label: 'Week 1 Only', short: 'W1 Only' },
];

export const TIME_SLOTS: {
  id: Exclude<TimeSlotId, ''>;
  label: string;
  shortLabel: string;
  range: string;
  compactRange: string;
  order: number;
  defaultStart: string;
  defaultEnd: string;
}[] = [
  {
    id: 'morning',
    label: 'Morning OPD',
    shortLabel: 'Morning',
    range: '10:00 AM–1:00 PM',
    compactRange: '10 AM–1 PM',
    order: 1,
    defaultStart: '10:00',
    defaultEnd: '13:00',
  },
  {
    id: 'afternoon',
    label: 'Afternoon',
    shortLabel: 'Afternoon',
    range: '2:00 PM–5:00 PM',
    compactRange: '2 PM–5 PM',
    order: 2,
    defaultStart: '14:00',
    defaultEnd: '17:00',
  },
  {
    id: 'evening',
    label: 'Evening OPD',
    shortLabel: 'Evening',
    range: '6:00 PM–9:00 PM',
    compactRange: '6 PM–9 PM',
    order: 3,
    defaultStart: '18:00',
    defaultEnd: '21:00',
  },
];

export const PRIORITY_CLASSES: {
  id: Exclude<PriorityClassId, ''>;
  label: string;
  desc: string;
  textClass: string;
}[] = [
  {
    id: 'A',
    label: 'Class A',
    desc: '2x / Month (Biweekly)',
    textClass: 'text-rose-700',
  },
  {
    id: 'B',
    label: 'Class B',
    desc: '1x / Month',
    textClass: 'text-amber-700',
  },
  {
    id: 'C',
    label: 'Class C',
    desc: 'Once / 2 Months',
    textClass: 'text-slate-600',
  },
];

export const QUICK_NOTE_TAGS = [
  { label: 'High Potential', value: 'High Potential' },
  { label: 'Token Required', value: 'Token Required' },
  { label: 'Samples Requested', value: 'Samples Requested' },
  { label: 'Call Compounder', value: 'Call Compounder First' },
  { label: 'Focus: Vildapride', value: 'Focus: Vildapride Range' },
  { label: 'Focus: Empapro', value: 'Focus: Empapro Range' },
  { label: 'Focus: Diapride-MS', value: 'Focus: Diapride-MS' },
  { label: 'Focus: Diapride-M', value: 'Focus: Diapride-M' },
  { label: 'Co-Rx: Meconerv OD', value: 'Co-Rx: Meconerv Plus OD' },
];

export const BASE_DOCTORS_DATA: BaseDoctor[] = [
  { sr: 1, name: 'AAESHAN SHAIKH', location: 'SHAHGANJ' },
  { sr: 2, name: 'ABDUL JABBER', location: 'SHAHGANJ' },
  { sr: 3, name: 'ABHAY POHEKAR', location: 'CIDCO' },
  { sr: 4, name: 'AG NIRANTAR', location: 'BEED STAND' },
  { sr: 5, name: 'AJAY ROTE', location: 'HEDGEWAR' },
  { sr: 6, name: 'AJIT BHALE', location: 'HEDGEWAR' },
  { sr: 7, name: 'AKAHAY NARAWAD', location: 'HEDGEWAR' },
  { sr: 8, name: 'ALIYA TAZEEN', location: 'SHAHGANJ' },
  { sr: 9, name: 'AMAR BUDUKH', location: 'SHAHGANJ' },
  { sr: 10, name: 'AMIT NAGHATE', location: 'CIDCO' },
  { sr: 11, name: 'AMIT TAAK', location: 'TV CENTER' },
  { sr: 12, name: 'AMOL BUKAN', location: 'HEDGEWAR' },
  { sr: 13, name: 'ANAND NIKALGE', location: 'CIDCO' },
  { sr: 14, name: 'ANAND PATHAK', location: 'HEDGEWAR' },
  { sr: 15, name: 'ANANDDEEP AGRAWAL', location: 'SAMARTH NAGAR' },
  { sr: 16, name: 'ANANT KADETHANKAR', location: 'HEDGEWAR' },
  { sr: 17, name: 'ANANT MULE', location: 'BEED STAND' },
  { sr: 18, name: 'ANIL BORALKAR', location: 'KRANTI CHAUK' },
  { sr: 19, name: 'ANIL BURKUL', location: 'BEED STAND' },
  { sr: 20, name: 'ANIL SASANE', location: 'PAITHAN' },
  { sr: 21, name: 'ANIRUDHA LONDHE', location: 'PAITHAN' },
  { sr: 22, name: 'ARCHANA SARDA', location: 'CIDCO' },
  { sr: 23, name: 'ARCHNA KABRA', location: 'JALNA CITY' },
  { sr: 24, name: 'ARVIND SONI', location: 'JALNA CITY' },
  { sr: 25, name: 'ASHISH BHATTACHARYA', location: 'KRANTI CHAUK' },
  { sr: 26, name: 'ASHISH DESHPANDE', location: 'CIDCO' },
  { sr: 27, name: 'DEEPAK BHOSALE', location: 'KRANTI CHAUK' },
  { sr: 28, name: 'DHANAJAY MANE', location: 'MAJALGAON CITY' },
  { sr: 29, name: 'DIVAKAR GULAJKAR', location: 'BEED STATION' },
  { sr: 30, name: 'DYANESHWAR GAJBHARE', location: 'CIDCO' },
  { sr: 31, name: 'GAJANAN DESHPANDE', location: 'MAJALGAON CITY' },
  { sr: 32, name: 'GAJANAN RUDRAWAR', location: 'MAJALGAON CITY' },
  { sr: 33, name: 'GANESH DAHIWAL', location: 'CIDCO' },
  { sr: 34, name: 'GANESH A MULE', location: 'TV CENTER' },
  { sr: 35, name: 'GANNGADHAR MUNDHE', location: 'BEED STAND' },
  { sr: 36, name: 'GAURAV BAHETI', location: 'TV CENTER' },
  { sr: 37, name: 'GIRISH WARKAD', location: 'CIDCO' },
  { sr: 38, name: 'GITESH DALWI', location: 'HEDGEWAR' },
  { sr: 39, name: 'HEMANT PHATALE', location: 'KRANTI CHAUK' },
  { sr: 40, name: 'HITESH RAITHATHA', location: 'JALNA CITY' },
  { sr: 41, name: 'JAISHREE PRABHU', location: 'JALNA CITY' },
  { sr: 42, name: 'JAYANT JOSHI', location: 'PAITHAN' },
  { sr: 43, name: 'JEETSINGH SINGH', location: 'TV CENTER' },
  { sr: 44, name: 'JYOTI GAYAL', location: 'HEDGEWAR' },
  { sr: 45, name: 'KALYAN JOSHI', location: 'JALNA CITY' },
  { sr: 46, name: 'KAUSTUP SODANI', location: 'CIDCO' },
  { sr: 47, name: 'KG PARGAWNKAR', location: 'CIDCO' },
  { sr: 48, name: 'KISHOR KHARCHE', location: 'SHIVAJI NAGAR' },
  { sr: 49, name: 'L LOHIYA', location: 'PAITHAN' },
  { sr: 50, name: 'MADHUKAR DHONDOJI', location: 'CIDCO' },
  { sr: 51, name: 'MANAV PAGARE', location: 'HEDGEWAR' },
  { sr: 52, name: 'MAYAURA KALE', location: 'CIDCO' },
  { sr: 53, name: 'MD SOHAIL', location: 'SHAHGANJ' },
  { sr: 54, name: 'MILIND VAISHNAV', location: 'KRANTI CHAUK' },
  { sr: 55, name: 'MILLIND KULKARNI', location: 'SHIVAJI NAGAR' },
  { sr: 56, name: 'MISHIN ABEDI', location: 'SHAHGANJ' },
  { sr: 57, name: 'MOHAMMAD SAMI', location: 'SHAHGANJ' },
  { sr: 58, name: 'MUKUND SATSURKAR', location: 'HEDGEWAR' },
  { sr: 59, name: 'NAUSH PATEL', location: 'JALNA STATION' },
  { sr: 60, name: 'NILESH LOMTE', location: 'KRANTI CHAUK' },
  { sr: 61, name: 'NITIN RAYMULE', location: 'BEED STAND' },
  { sr: 62, name: 'P KASLIWAL', location: 'PAITHAN' },
  { sr: 63, name: 'PADMAKAR SABNIS', location: 'JALNA STATION' },
  { sr: 64, name: 'PANDURANG WATTAMWAR', location: 'CIDCO' },
  { sr: 65, name: 'PARITOSH JAISWAL', location: 'TV CENTER' },
  { sr: 66, name: 'PRADIP HUSEY', location: 'JALNA STATION' },
  { sr: 67, name: 'PRADIP JOSHI', location: 'MAJALGAON CITY' },
  { sr: 68, name: 'PRAKASH KANADE', location: 'KRANTI CHAUK' },
  { sr: 69, name: 'PRAMESHVAR RATHOD', location: 'MAJALGAON CITY' },
  { sr: 70, name: 'PRAMOD DHUTADE', location: 'KHADKESHWAR' },
  { sr: 71, name: 'PRASANNA DESHMUKH', location: 'SAMARTH NAGAR' },
  { sr: 72, name: 'PRASHANT CHAUDHARI', location: 'TV CENTER' },
  { sr: 73, name: 'PRASHANT KULKARNI', location: 'BEED STAND' },
  { sr: 74, name: 'PRATIBHA PAWAL', location: 'CIDCO' },
  { sr: 75, name: 'PRAVIN RATHOD', location: 'MAJALGAON CITY' },
  { sr: 76, name: 'PRUTHVIRAJ CHAVHAN', location: 'BEED STAND' },
  { sr: 78, name: 'RAHUL JAVALAE', location: 'HEDGEWAR' },
  { sr: 79, name: 'RAHUL KULKARNI', location: 'SHIVAJI NAGAR' },
  { sr: 80, name: 'RAJENDRA DHANVAI', location: 'TV CENTER' },
  { sr: 81, name: 'RAJESH SETHIYA', location: 'JALNA STATION' },
  { sr: 82, name: 'RAJIK NAIK', location: 'CIDCO' },
  { sr: 83, name: 'RAMESH KHOBARE', location: 'PAITHAN' },
  { sr: 84, name: 'RAMESH SHARMA', location: 'SHIVAJI NAGAR' },
  { sr: 85, name: 'RAMESHWAR PALASKAR', location: 'SHIVAJI NAGAR' },
  { sr: 86, name: 'RANJANA DESHMUKH', location: 'HEDGEWAR' },
  { sr: 87, name: 'RANJEET PALKAR', location: 'CIDCO' },
  { sr: 88, name: 'RAVI MUNDHE', location: 'KRANTI CHAUK' },
  { sr: 89, name: 'RH GIRI', location: 'BEED STAND' },
  { sr: 90, name: 'ROHIT TOSHNIWAL', location: 'MAJALGAON CITY' },
  { sr: 91, name: 'S R JAISWAL', location: 'TV CENTER' },
  { sr: 92, name: 'SACHIN SURYAWANSHI', location: 'HEDGEWAR' },
  { sr: 93, name: 'SANDIP SANAP', location: 'SHIVAJI NAGAR' },
  { sr: 94, name: 'SANJEEV INDURKAR', location: 'KRANTI CHAUK' },
  { sr: 95, name: 'SATISH SHELKE', location: 'SAMARTH NAGAR' },
  { sr: 96, name: 'SATISH M ROPLEKAR', location: 'HEDGEWAR' },
  { sr: 97, name: 'SHARAD BIRADAR', location: 'HEDGEWAR' },
  { sr: 98, name: 'SHIRISH DESHMUKH', location: 'HEDGEWAR' },
  { sr: 99, name: 'SHREYAS DESHPANDE', location: 'MAJALGAON CITY' },
  { sr: 100, name: 'SRI RAAM LONDHE', location: 'PAITHAN' },
  { sr: 101, name: 'SUNI DHULE', location: 'SAMARTH NAGAR' },
  { sr: 102, name: 'SUNIL GAIKWAD', location: 'PAITHAN' },
  { sr: 103, name: 'SUNIL SHIRSEKAR', location: 'TV CENTER' },
  { sr: 104, name: 'TUKARAM AUTE', location: 'CIDCO' },
  { sr: 105, name: 'TUSHAR CHUDIWAL', location: 'SAMARTH NAGAR' },
  { sr: 106, name: 'UJWALA ZAWAR', location: 'KHADKESHWAR' },
  { sr: 107, name: 'UMAR QADREE', location: 'SHAHGANJ' },
  { sr: 108, name: 'VAIBHAV KULKARNI', location: 'PAITHAN' },
  { sr: 109, name: 'VARSHA APTE', location: 'HEDGEWAR' },
  { sr: 110, name: 'VARSHA MANE', location: 'BEED STAND' },
  { sr: 111, name: 'VARUN GAVLI', location: 'CIDCO' },
  { sr: 112, name: 'VENKATESH DESHPANDE', location: 'KHADKESHWAR' },
  { sr: 113, name: 'VIJAY SARODE', location: 'KRANTI CHAUK' },
  { sr: 114, name: 'VIJAY WALTURE', location: 'HEDGEWAR' },
  { sr: 115, name: 'VIKAS RATNAPARKHI', location: 'HEDGEWAR' },
  { sr: 116, name: 'VILAS MAGARKAR', location: 'CIDCO' },
];

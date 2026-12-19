import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Home,
  Layers,
  List,
  Loader2,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  RefreshCw,
  Sparkles,
  Stethoscope,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { AddDoctorModal } from './components/AddDoctorModal';
import {
  ActiveReminderBanner,
} from './components/ActiveReminderBanner';
import { AiDocsSearchView } from './components/AiDocsSearchView';
import { AreaSummaryView } from './components/AreaSummaryView';
import { BulkScheduleModal, type BulkMode } from './components/BulkScheduleModal';
import { ConfirmResetModal } from './components/ConfirmResetModal';
import { DoctorListView } from './components/DoctorListView';
import { Dtf1RxGuideModal } from './components/Dtf1RxGuideModal';
import { HomeDashboardView } from './components/HomeDashboardView';
import {
  LiveClockReminderBar,
  type BrowserNotificationPermission,
} from './components/LiveClockReminderBar';
import { MonthlyPlanView } from './components/MonthlyPlanView';
import { PharmacyStockModal } from './components/PharmacyStockModal';
import { PharmacyStockView } from './components/PharmacyStockView';
import { ProductCatalogModal } from './components/ProductCatalogModal';
import { RcpaAuditModal } from './components/RcpaAuditModal';
import { ScheduleModal } from './components/ScheduleModal';
import { TerritoryMapView } from './components/TerritoryMapView';
import {
  WeeklyPlanSetModal,
  type WeeklyPlanModalTab,
} from './components/WeeklyPlanSetModal';
import { useFirebase } from './contexts/FirebaseContext';
import { isQuotaExceededError } from './lib/firebaseErrors';
import {
  emptyKnownIds,
  loadCloudWorkspace,
  syncWorkspaceToCloud,
  type CloudKnownIds,
  type WorkspaceSnapshot,
} from './services/cloudSync';
import {
  BASE_DOCTORS_DATA,
  DAYS_OF_WEEK,
  DEFAULT_PRODUCTS,
  FULL_DAY_NAMES,
  LEGACY_STORAGE_KEYS,
  PRIORITY_CLASSES,
  STORAGE_KEY_ACTIVE_PLAN_SET,
  STORAGE_KEY_CUSTOM_DOCTORS,
  STORAGE_KEY_DOC_ANALYSES,
  STORAGE_KEY_FIRED_REMINDERS,
  STORAGE_KEY_LOCATIONS,
  STORAGE_KEY_MAP_PINS,
  STORAGE_KEY_NOTES,
  STORAGE_KEY_PHARMACY_STOCKS,
  STORAGE_KEY_PLAN_SETS,
  STORAGE_KEY_PRODUCTS,
  STORAGE_KEY_RCPA_AUDITS,
  STORAGE_KEY_SCHEDULES,
  STORAGE_KEY_SNOOZED_REMINDERS,
  STORAGE_KEY_VISITED,
  TERRITORY_NAME,
  TERRITORY_SHORT_NAME,
  WEEK_CYCLES,
} from './data/doctors';
import type {
  ActiveCallAlert,
  BackupPayload,
  BaseDoctor,
  DayFilterValue,
  DayOfWeek,
  DoctorMapPin,
  DoctorPharmacyStock,
  DoctorSchedule,
  PatchPlanMapping,
  PlanCycleFilterValue,
  ProductItem,
  RcpaAuditRecord,
  SavedDocAnalysis,
  SnoozedReminderEntry,
  TimeFilterValue,
  ViewTab,
  VisitFilterValue,
  WeeklyPlanSet,
} from './types';
import {
  evaluateDueReminders,
  formatLiveClock,
  getReminderLeadLabel,
  getScheduledCallsForDate,
  toLocalISODate,
} from './utils/callReminder';
import {
  isUntouchedLegacyGenericCatalog,
  mergeMissingDtf1Products,
} from './utils/dtf1Logic';
import {
  buildPharmacyStockCSV,
  hasPharmacyStockRecord,
} from './utils/pharmacyStock';
import { buildRcpaAuditCSV } from './utils/rcpa';
import {
  getDoctorsWithLocations,
  getFormattedTimeDisplay,
  getLocationCounts,
  getSortMinutesForSched,
  hasSchedule,
  matchesDay,
} from './utils/schedule';

function loadInitialVisited(): Set<number> {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY_VISITED) ||
      localStorage.getItem(LEGACY_STORAGE_KEYS.visited);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch (err) {
    console.error('Failed to read visited state:', err);
  }
  return new Set();
}

function loadInitialRecord<T>(key: string, ...fallbackKeys: string[]): Record<number, T> {
  try {
    let raw = localStorage.getItem(key);
    if (!raw) {
      for (const fk of fallbackKeys) {
        raw = localStorage.getItem(fk);
        if (raw) break;
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (err) {
    console.error(`Failed to read ${key}:`, err);
  }
  return {};
}

function loadInitialPlanSets(): WeeklyPlanSet[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PLAN_SETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to read weekly plan sets:', err);
  }
  return [];
}

function loadInitialActivePlanSetId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_PLAN_SET) || null;
  } catch {
    return null;
  }
}

function loadInitialCustomDoctors(): BaseDoctor[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_DOCTORS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to read custom doctors:', err);
  }
  return [];
}

function loadInitialProducts(): ProductItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRODUCTS);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        if (isUntouchedLegacyGenericCatalog(parsed)) {
          return DEFAULT_PRODUCTS;
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read products:', err);
  }
  return DEFAULT_PRODUCTS;
}

function loadInitialFiredReminders(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FIRED_REMINDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch (err) {
    console.error('Failed to read fired reminders:', err);
  }
  return new Set();
}

function loadInitialSnoozedReminders(): Record<number, SnoozedReminderEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SNOOZED_REMINDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (err) {
    console.error('Failed to read snoozed reminders:', err);
  }
  return {};
}

function loadInitialRcpaAudits(): RcpaAuditRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RCPA_AUDITS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to read RCPA audits:', err);
  }
  return [];
}

function loadInitialDocAnalyses(): SavedDocAnalysis[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DOC_ANALYSES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to read saved doc analyses:', err);
  }
  return [];
}

function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

function playReminderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const nowTime = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, nowTime);
    osc.frequency.setValueAtTime(880, nowTime + 0.14);
    gain.gain.setValueAtTime(0.08, nowTime);
    gain.gain.exponentialRampToValueAtTime(0.001, nowTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(nowTime);
    osc.stop(nowTime + 0.46);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio playback may require prior user gesture
  }
}

export default function App() {
  const {
    user,
    authReady,
    profileReady,
    authLoading,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();

  // Persistent domain state
  const [visitedSet, setVisitedSet] = useState<Set<number>>(loadInitialVisited);
  const [notesMap, setNotesMap] = useState<Record<number, string>>(() =>
    loadInitialRecord<string>(STORAGE_KEY_NOTES, LEGACY_STORAGE_KEYS.notes)
  );
  const [customLocationMap, setCustomLocationMap] = useState<Record<number, string>>(() =>
    loadInitialRecord<string>(STORAGE_KEY_LOCATIONS, LEGACY_STORAGE_KEYS.locations)
  );
  const [schedulesMap, setSchedulesMap] = useState<Record<number, DoctorSchedule>>(() =>
    loadInitialRecord<DoctorSchedule>(
      STORAGE_KEY_SCHEDULES,
      LEGACY_STORAGE_KEYS.schedules,
      LEGACY_STORAGE_KEYS.schedulesV2
    )
  );
  const [savedPlanSets, setSavedPlanSets] = useState<WeeklyPlanSet[]>(loadInitialPlanSets);
  const [activePlanSetId, setActivePlanSetId] = useState<string | null>(
    loadInitialActivePlanSetId
  );
  const [customDoctors, setCustomDoctors] = useState<BaseDoctor[]>(loadInitialCustomDoctors);
  const [products, setProducts] = useState<ProductItem[]>(loadInitialProducts);
  const [pharmacyStocks, setPharmacyStocks] = useState<Record<number, DoctorPharmacyStock>>(() =>
    loadInitialRecord<DoctorPharmacyStock>(STORAGE_KEY_PHARMACY_STOCKS)
  );
  const [rcpaAudits, setRcpaAudits] = useState<RcpaAuditRecord[]>(loadInitialRcpaAudits);
  const [mapPins, setMapPins] = useState<Record<number, DoctorMapPin>>(() =>
    loadInitialRecord<DoctorMapPin>(STORAGE_KEY_MAP_PINS)
  );
  const [docAnalyses, setDocAnalyses] = useState<SavedDocAnalysis[]>(loadInitialDocAnalyses);
  const [firedReminderKeys, setFiredReminderKeys] = useState<Set<string>>(
    loadInitialFiredReminders
  );
  const [snoozedReminders, setSnoozedReminders] = useState<
    Record<number, SnoozedReminderEntry>
  >(loadInitialSnoozedReminders);

  // Cloud sync state
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'loading' | 'syncing' | 'synced' | 'error' | 'quota'
  >('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const knownCloudIdsRef = useRef<CloudKnownIds>(emptyKnownIds());
  const cloudHydratedForUidRef = useRef<string | null>(null);
  const suppressNextAutoSyncRef = useRef<boolean>(false);
  const lastSyncedHashRef = useRef<string>('');
  const syncDebounceTimerRef = useRef<number | null>(null);

  // Google Maps quota banner (Case A Demo Key)
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const [gmpBannerDismissed, setGmpBannerDismissed] = useState<boolean>(false);
  const [initialMapFocusDoctorSr, setInitialMapFocusDoctorSr] = useState<number | null>(null);

  // Live clock, calendar & reminder state
  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() =>
    toLocalISODate(new Date())
  );
  const [activeAlerts, setActiveAlerts] = useState<ActiveCallAlert[]>([]);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>(getBrowserNotificationPermission);

  // View & filter state
  const [activeViewTab, setActiveViewTab] = useState<ViewTab>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('csn_mtp_sidebar_collapsed_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('csn_mtp_sidebar_collapsed_v1', String(sidebarCollapsed));
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    setMobileMenuOpen(false);
  }, [activeViewTab]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visitFilter, setVisitFilter] = useState<VisitFilterValue>('all');
  const [selectedLocations, setSelectedLocations] = useState<Set<string>>(() => new Set());
  const [selectedDayFilter, setSelectedDayFilter] = useState<DayFilterValue>('all');
  const [selectedTimeFilter, setSelectedTimeFilter] = useState<TimeFilterValue>('all');
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);

  // Plan tab filter state
  const [selectedPlanCycle, setSelectedPlanCycle] = useState<PlanCycleFilterValue>('all');
  const [selectedPlanArea, setSelectedPlanArea] = useState<string>('all');

  // Modals state
  const [editingDoctorSr, setEditingDoctorSr] = useState<number | null>(null);
  const [editingStockDoctorSr, setEditingStockDoctorSr] = useState<number | null>(null);
  const [rcpaModalState, setRcpaModalState] = useState<{
    isOpen: boolean;
    preselectedDoctorSr: number | null;
    existingAudit: RcpaAuditRecord | null;
  }>({
    isOpen: false,
    preselectedDoctorSr: null,
    existingAudit: null,
  });
  const [productCatalogOpen, setProductCatalogOpen] = useState<boolean>(false);
  const [rxGuideOpen, setRxGuideOpen] = useState<boolean>(false);
  const [addDoctorModalOpen, setAddDoctorModalOpen] = useState<boolean>(false);
  const [addDoctorPrefillName, setAddDoctorPrefillName] = useState<string>('');
  const [bulkMode, setBulkMode] = useState<BulkMode>(null);
  const [bulkPreselectedArea, setBulkPreselectedArea] = useState<string | undefined>(undefined);
  const [weeklyPlanModalOpen, setWeeklyPlanModalOpen] = useState<boolean>(false);
  const [weeklyPlanModalTab, setWeeklyPlanModalTab] = useState<WeeklyPlanModalTab>('builder');
  const [isResetModalOpen, setIsResetModalOpen] = useState<boolean>(false);

  // Toast state
  const [toast, setToast] = useState<{ message: string; isWarning: boolean; visible: boolean }>({
    message: '',
    isWarning: false,
    visible: false,
  });
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isWarning = false) => {
    setToast({ message, isWarning, visible: true });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 2600);
  }, []);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_VISITED, JSON.stringify([...visitedSet]));
    } catch (err) {
      console.error('Failed to save visitedSet:', err);
    }
  }, [visitedSet]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(notesMap));
    } catch (err) {
      console.error('Failed to save notesMap:', err);
    }
  }, [notesMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LOCATIONS, JSON.stringify(customLocationMap));
    } catch (err) {
      console.error('Failed to save customLocationMap:', err);
    }
  }, [customLocationMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SCHEDULES, JSON.stringify(schedulesMap));
    } catch (err) {
      console.error('Failed to save schedulesMap:', err);
    }
  }, [schedulesMap]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PLAN_SETS, JSON.stringify(savedPlanSets));
    } catch (err) {
      console.error('Failed to save plan sets:', err);
    }
  }, [savedPlanSets]);

  useEffect(() => {
    try {
      if (activePlanSetId) {
        localStorage.setItem(STORAGE_KEY_ACTIVE_PLAN_SET, activePlanSetId);
      } else {
        localStorage.removeItem(STORAGE_KEY_ACTIVE_PLAN_SET);
      }
    } catch (err) {
      console.error('Failed to save activePlanSetId:', err);
    }
  }, [activePlanSetId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM_DOCTORS, JSON.stringify(customDoctors));
    } catch (err) {
      console.error('Failed to save customDoctors:', err);
    }
  }, [customDoctors]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(products));
    } catch (err) {
      console.error('Failed to save products:', err);
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PHARMACY_STOCKS, JSON.stringify(pharmacyStocks));
    } catch (err) {
      console.error('Failed to save pharmacyStocks:', err);
    }
  }, [pharmacyStocks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RCPA_AUDITS, JSON.stringify(rcpaAudits));
    } catch (err) {
      console.error('Failed to save rcpaAudits:', err);
    }
  }, [rcpaAudits]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FIRED_REMINDERS, JSON.stringify([...firedReminderKeys]));
    } catch (err) {
      console.error('Failed to save firedReminderKeys:', err);
    }
  }, [firedReminderKeys]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SNOOZED_REMINDERS, JSON.stringify(snoozedReminders));
    } catch (err) {
      console.error('Failed to save snoozedReminders:', err);
    }
  }, [snoozedReminders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MAP_PINS, JSON.stringify(mapPins));
    } catch (err) {
      console.error('Failed to save mapPins:', err);
    }
  }, [mapPins]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DOC_ANALYSES, JSON.stringify(docAnalyses));
    } catch (err) {
      console.error('Failed to save docAnalyses:', err);
    }
  }, [docAnalyses]);

  // Listen for Google Maps Platform Demo Key quota errors
  useEffect(() => {
    const onQuotaExceeded = () => {
      setGmpQuotaExceeded(true);
      setGmpBannerDismissed(false);
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Build snapshot helper for Firestore cloud sync
  const currentWorkspaceSnapshot = useMemo<WorkspaceSnapshot>(
    () => ({
      visited: [...visitedSet].sort((a, b) => a - b),
      notes: notesMap,
      customLocations: customLocationMap,
      schedules: schedulesMap,
      customDoctors,
      mapPins,
      products,
      pharmacyStocks,
      rcpaAudits,
      planSets: savedPlanSets,
      activePlanSetId,
      docAnalyses,
    }),
    [
      visitedSet,
      notesMap,
      customLocationMap,
      schedulesMap,
      customDoctors,
      mapPins,
      products,
      pharmacyStocks,
      rcpaAudits,
      savedPlanSets,
      activePlanSetId,
      docAnalyses,
    ]
  );

  const snapshotRef = useRef<WorkspaceSnapshot>(currentWorkspaceSnapshot);
  snapshotRef.current = currentWorkspaceSnapshot;

  // Initial pull-or-seed when user signs in with Google
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      cloudHydratedForUidRef.current = null;
      knownCloudIdsRef.current = emptyKnownIds();
      lastSyncedHashRef.current = '';
      setSyncStatus('idle');
      setSyncErrorMessage(null);
      return;
    }
    if (!user.emailVerified) {
      setSyncStatus('error');
      setSyncErrorMessage('Verify your Google email to enable cloud sync.');
      return;
    }
    if (!profileReady) return;
    if (cloudHydratedForUidRef.current === user.uid) return;

    let cancelled = false;
    setSyncStatus('loading');
    setSyncErrorMessage(null);

    loadCloudWorkspace(user.uid)
      .then(async (res) => {
        if (cancelled) return;
        knownCloudIdsRef.current = res.knownIds;

        if (res.hasCloudData) {
          suppressNextAutoSyncRef.current = true;
          setVisitedSet(new Set(res.snapshot.visited));
          setNotesMap(res.snapshot.notes);
          setCustomLocationMap(res.snapshot.customLocations);
          setSchedulesMap(res.snapshot.schedules);
          setCustomDoctors(res.snapshot.customDoctors);
          setMapPins(res.snapshot.mapPins);
          if (res.snapshot.products.length > 0) {
            setProducts(res.snapshot.products);
          }
          setPharmacyStocks(res.snapshot.pharmacyStocks);
          setRcpaAudits(res.snapshot.rcpaAudits);
          setSavedPlanSets(res.snapshot.planSets);
          setActivePlanSetId(res.snapshot.activePlanSetId);
          setDocAnalyses(res.snapshot.docAnalyses);
          lastSyncedHashRef.current = JSON.stringify({
            ...res.snapshot,
            products:
              res.snapshot.products.length > 0
                ? res.snapshot.products
                : snapshotRef.current.products,
          });
          cloudHydratedForUidRef.current = user.uid;
          setSyncStatus('synced');
          setLastSyncedAt(new Date());
          showToast('Cloud workspace synced from Firebase!');
        } else {
          // First sign-in: seed cloud with existing local data
          const localSnap = snapshotRef.current;
          const nextKnown = await syncWorkspaceToCloud(
            user.uid,
            localSnap,
            knownCloudIdsRef.current
          );
          if (cancelled) return;
          knownCloudIdsRef.current = nextKnown;
          lastSyncedHashRef.current = JSON.stringify(localSnap);
          cloudHydratedForUidRef.current = user.uid;
          setSyncStatus('synced');
          setLastSyncedAt(new Date());
          showToast('Local workspace backed up to Firebase!');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (isQuotaExceededError(err)) {
          setSyncStatus('quota');
          setSyncErrorMessage('Daily cloud sync quota reached. Changes stay saved locally.');
        } else {
          setSyncStatus('error');
          setSyncErrorMessage('Could not sync with cloud right now. Local mode active.');
          console.error('Cloud workspace load failed:', err);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, profileReady, user, showToast]);

  // Debounced auto-sync when local workspace changes while signed in
  useEffect(() => {
    if (!user || !user.emailVerified || cloudHydratedForUidRef.current !== user.uid) {
      return;
    }
    if (suppressNextAutoSyncRef.current) {
      suppressNextAutoSyncRef.current = false;
      return;
    }

    const nextHash = JSON.stringify(currentWorkspaceSnapshot);
    if (nextHash === lastSyncedHashRef.current) {
      return;
    }

    if (syncDebounceTimerRef.current) {
      window.clearTimeout(syncDebounceTimerRef.current);
    }

    syncDebounceTimerRef.current = window.setTimeout(() => {
      setSyncStatus('syncing');
      setSyncErrorMessage(null);
      syncWorkspaceToCloud(user.uid, currentWorkspaceSnapshot, knownCloudIdsRef.current)
        .then((nextKnown) => {
          knownCloudIdsRef.current = nextKnown;
          lastSyncedHashRef.current = nextHash;
          setSyncStatus('synced');
          setLastSyncedAt(new Date());
        })
        .catch((err) => {
          if (isQuotaExceededError(err)) {
            setSyncStatus('quota');
            setSyncErrorMessage('Daily cloud sync quota reached. Changes stay saved locally.');
          } else {
            setSyncStatus('error');
            setSyncErrorMessage('Cloud sync failed. Changes remain saved on this device.');
            console.error('Debounced cloud sync failed:', err);
          }
        });
    }, 1800);

    return () => {
      if (syncDebounceTimerRef.current) {
        window.clearTimeout(syncDebounceTimerRef.current);
      }
    };
  }, [user, currentWorkspaceSnapshot]);

  const handleManualCloudSync = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    setSyncStatus('syncing');
    setSyncErrorMessage(null);
    try {
      const snap = snapshotRef.current;
      const nextKnown = await syncWorkspaceToCloud(user.uid, snap, knownCloudIdsRef.current);
      knownCloudIdsRef.current = nextKnown;
      lastSyncedHashRef.current = JSON.stringify(snap);
      setSyncStatus('synced');
      setLastSyncedAt(new Date());
      showToast('Synced workspace to Firebase!');
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setSyncStatus('quota');
        setSyncErrorMessage('Daily cloud sync quota reached. Changes stay saved locally.');
      } else {
        setSyncStatus('error');
        setSyncErrorMessage('Could not sync right now. Local data is safe.');
        showToast('Cloud sync failed — local copy preserved', true);
      }
    }
  }, [user, showToast]);

  // Live 1-second system clock ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Escape key handler for modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingDoctorSr(null);
        setEditingStockDoctorSr(null);
        setProductCatalogOpen(false);
        setRxGuideOpen(false);
        setAddDoctorModalOpen(false);
        setBulkMode(null);
        setWeeklyPlanModalOpen(false);
        setIsResetModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Derived data
  const allDoctors = useMemo(
    () => getDoctorsWithLocations(customLocationMap, customDoctors),
    [customLocationMap, customDoctors]
  );

  const locationCounts = useMemo(() => getLocationCounts(allDoctors), [allDoctors]);

  const availableLocations = useMemo(
    () => locationCounts.map(([loc]) => loc),
    [locationCounts]
  );

  const scheduledTotal = useMemo(
    () => allDoctors.filter((d) => hasSchedule(schedulesMap[d.sr])).length,
    [allDoctors, schedulesMap]
  );

  const pharmaciesTrackedTotal = useMemo(
    () => allDoctors.filter((d) => hasPharmacyStockRecord(pharmacyStocks[d.sr], products)).length,
    [allDoctors, pharmacyStocks, products]
  );

  const todayAgenda = useMemo(
    () => getScheduledCallsForDate(allDoctors, schedulesMap, visitedSet, now, now),
    [allDoctors, now, schedulesMap, visitedSet]
  );

  // Dispatch Browser Notification helper
  const sendBrowserNotification = useCallback((alert: ActiveCallAlert) => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    try {
      const title =
        alert.doctorSr > 0
          ? `Doctor Call Reminder: DR. ${alert.doctorName}`
          : alert.doctorName;
      const bodyParts = [
        `${alert.callTimeLabel} · ${alert.location}`,
        alert.isSnoozed ? 'Snoozed reminder' : getReminderLeadLabel(alert.reminderMinutesBefore),
        alert.note ? `Note: ${alert.note}` : '',
      ].filter(Boolean);
      const notif = new Notification(title, {
        body: bodyParts.join(' — '),
        tag: alert.alertId,
      });
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
    } catch {
      // Ignore Notification constructor errors in restricted environments
    }
  }, []);

  // Live reminder evaluation loop tied to live clock
  useEffect(() => {
    const dueAlerts = evaluateDueReminders({
      doctors: allDoctors,
      schedulesMap,
      notesMap,
      visitedSet,
      now,
      firedKeys: firedReminderKeys,
      snoozedMap: snoozedReminders,
    });

    if (dueAlerts.length === 0) return;

    setFiredReminderKeys((prev) => {
      const next = new Set(prev);
      dueAlerts.forEach((a) => next.add(a.reminderKey));
      return next;
    });

    const firedSnoozedSrs = dueAlerts.filter((a) => a.isSnoozed).map((a) => a.doctorSr);
    if (firedSnoozedSrs.length > 0) {
      setSnoozedReminders((prev) => {
        const next = { ...prev };
        firedSnoozedSrs.forEach((sr) => delete next[sr]);
        return next;
      });
    }

    setActiveAlerts((prev) => {
      const existingIds = new Set(prev.map((a) => a.alertId));
      const added = dueAlerts.filter((a) => !existingIds.has(a.alertId));
      if (added.length === 0) return prev;
      return [...added, ...prev].slice(0, 5);
    });

    playReminderChime();
    dueAlerts.forEach((a) => sendBrowserNotification(a));
  }, [
    allDoctors,
    firedReminderKeys,
    notesMap,
    now,
    schedulesMap,
    sendBrowserNotification,
    snoozedReminders,
    visitedSet,
  ]);

  const filteredDoctors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = allDoctors.filter((doc) => {
      if (selectedLocations.size > 0 && !selectedLocations.has(doc.location)) {
        return false;
      }

      if (selectedDayFilter !== 'all') {
        if (selectedDayFilter === 'unscheduled') {
          if (hasSchedule(schedulesMap[doc.sr])) return false;
        } else {
          if (!matchesDay(schedulesMap[doc.sr], selectedDayFilter)) return false;
        }
      }

      if (selectedTimeFilter !== 'all') {
        const sched = schedulesMap[doc.sr];
        if (!sched || sched.slot !== selectedTimeFilter) return false;
      }

      const isVisited = visitedSet.has(doc.sr);
      const isScheduled = hasSchedule(schedulesMap[doc.sr]);
      const hasNote = Boolean(notesMap[doc.sr] && notesMap[doc.sr].trim().length > 0);

      if (visitFilter === 'scheduled' && !isScheduled) return false;
      if (visitFilter === 'unscheduled' && isScheduled) return false;
      if (visitFilter === 'visited' && !isVisited) return false;
      if (visitFilter === 'unvisited' && isVisited) return false;
      if (visitFilter === 'notes' && !hasNote) return false;

      if (query.length > 0) {
        const sched = schedulesMap[doc.sr];
        const cycleObj = WEEK_CYCLES.find((c) => c.id === sched?.weekCycle);
        const schedText = sched
          ? `${sched.daily ? 'mon tue wed thu fri sat daily' : ''} ${(sched.days || []).join(' ')} ${
              cycleObj ? cycleObj.label : ''
            } ${getFormattedTimeDisplay(sched)} ${sched.priority ? `class ${sched.priority}` : ''}`.toLowerCase()
          : '';
        const matchName = doc.name.toLowerCase().includes(query);
        const matchLoc = doc.location.toLowerCase().includes(query);
        const matchSched = schedText.includes(query);
        const matchSr = String(doc.sr) === query || `#${doc.sr}` === query;
        return matchName || matchLoc || matchSched || matchSr;
      }

      return true;
    });

    if (selectedDayFilter !== 'all' && selectedDayFilter !== 'unscheduled') {
      list.sort((a, b) => {
        const tA = getSortMinutesForSched(schedulesMap[a.sr]);
        const tB = getSortMinutesForSched(schedulesMap[b.sr]);
        if (tA !== tB) return tA - tB;
        return a.sr - b.sr;
      });
    }

    return list;
  }, [
    allDoctors,
    notesMap,
    schedulesMap,
    searchQuery,
    selectedDayFilter,
    selectedLocations,
    selectedTimeFilter,
    visitFilter,
    visitedSet,
  ]);

  const editingDoctor = useMemo(
    () => (editingDoctorSr !== null ? allDoctors.find((d) => d.sr === editingDoctorSr) || null : null),
    [allDoctors, editingDoctorSr]
  );

  const editingStockDoctor = useMemo(
    () =>
      editingStockDoctorSr !== null
        ? allDoctors.find((d) => d.sr === editingStockDoctorSr) || null
        : null,
    [allDoctors, editingStockDoctorSr]
  );

  // Handlers
  const clearDoctorReminderState = useCallback((sr: number) => {
    setFiredReminderKeys((prev) => {
      const prefix = `${sr}|`;
      const snoozePrefix = `snooze|${sr}|`;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((key) => {
        if (key.startsWith(prefix) || key.startsWith(snoozePrefix)) {
          changed = true;
        } else {
          next.add(key);
        }
      });
      return changed ? next : prev;
    });
    setSnoozedReminders((prev) => {
      if (!(sr in prev)) return prev;
      const next = { ...prev };
      delete next[sr];
      return next;
    });
    setActiveAlerts((prev) => prev.filter((a) => a.doctorSr !== sr));
  }, []);

  const handleRequestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      showToast('Browser notifications unavailable; in-app alerts remain active', true);
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        showToast('Browser call notifications enabled!');
      } else if (perm === 'denied') {
        showToast('Browser notifications blocked; in-app alerts remain active', true);
      }
    } catch {
      showToast('Unable to request notification permission', true);
    }
  }, [showToast]);

  const handleTriggerTestAlert = useCallback(() => {
    const nextPending = todayAgenda.find((i) => !i.isVisited);
    const sampleAlert: ActiveCallAlert = nextPending
      ? {
          alertId: `preview|${nextPending.doctor.sr}|${Date.now()}`,
          reminderKey: `preview|${nextPending.doctor.sr}|${Date.now()}`,
          doctorSr: nextPending.doctor.sr,
          doctorName: nextPending.doctor.name,
          location: nextPending.doctor.location,
          callDate: toLocalISODate(now),
          callTimeLabel: nextPending.resolvedStartTime
            ? formatLiveClock(now)
            : 'Scheduled Today',
          reminderMinutesBefore: nextPending.reminderMinutesBefore,
          note: notesMap[nextPending.doctor.sr] || '',
          triggeredAtIso: now.toISOString(),
        }
      : {
          alertId: `preview|0|${Date.now()}`,
          reminderKey: `preview|0|${Date.now()}`,
          doctorSr: 0,
          doctorName: 'Sample Doctor Call Reminder',
          location: 'Chhatrapati Sambhajinagar',
          callDate: toLocalISODate(now),
          callTimeLabel: formatLiveClock(now),
          reminderMinutesBefore: 0,
          note: 'Enable reminders on any doctor card to receive timely alerts.',
          triggeredAtIso: now.toISOString(),
        };

    setActiveAlerts((prev) => [sampleAlert, ...prev].slice(0, 5));
    playReminderChime();
    sendBrowserNotification(sampleAlert);
  }, [notesMap, now, sendBrowserNotification, todayAgenda]);

  const handleAlertMarkVisited = useCallback(
    (alert: ActiveCallAlert) => {
      if (alert.doctorSr > 0) {
        setVisitedSet((prev) => {
          const next = new Set(prev);
          next.add(alert.doctorSr);
          return next;
        });
        clearDoctorReminderState(alert.doctorSr);
        showToast(`Marked #${alert.doctorSr} DR. ${alert.doctorName} as Visited!`);
      } else {
        setActiveAlerts((prev) => prev.filter((a) => a.alertId !== alert.alertId));
      }
    },
    [clearDoctorReminderState, showToast]
  );

  const handleAlertSnooze = useCallback(
    (alert: ActiveCallAlert, minutes: number) => {
      if (alert.doctorSr <= 0) return;
      const snoozeUntilMs = Date.now() + minutes * 60_000;
      setSnoozedReminders((prev) => ({
        ...prev,
        [alert.doctorSr]: {
          doctorSr: alert.doctorSr,
          snoozeUntilMs,
          callDate: alert.callDate,
          callTimeLabel: alert.callTimeLabel,
        },
      }));
      setActiveAlerts((prev) => prev.filter((a) => a.alertId !== alert.alertId));
      showToast(`Snoozed #${alert.doctorSr} reminder for ${minutes} min`);
    },
    [showToast]
  );

  const handleDismissAlert = useCallback((alertId: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.alertId !== alertId));
  }, []);

  const handleToggleVisited = useCallback(
    (sr: number) => {
      setVisitedSet((prev) => {
        const next = new Set(prev);
        if (next.has(sr)) {
          next.delete(sr);
          showToast(`Marked #${sr} as pending`);
        } else {
          next.add(sr);
          clearDoctorReminderState(sr);
          showToast(`Marked #${sr} as Visited!`);
        }
        return next;
      });
    },
    [clearDoctorReminderState, showToast]
  );

  const handleToggleLocation = useCallback(
    (loc: string) => {
      setSelectedLocations((prev) => {
        const next = new Set(prev);
        if (isMultiSelectMode) {
          if (next.has(loc)) next.delete(loc);
          else next.add(loc);
        } else {
          if (next.has(loc) && next.size === 1) {
            next.clear();
          } else {
            next.clear();
            next.add(loc);
          }
        }
        return next;
      });
    },
    [isMultiSelectMode]
  );

  const handleToggleMultiSelectMode = useCallback(() => {
    setIsMultiSelectMode((prev) => {
      const nextMode = !prev;
      if (nextMode) {
        showToast('Multi-area filter enabled: Tap multiple locations');
      } else {
        setSelectedLocations((prevLocs) => {
          if (prevLocs.size > 1) {
            const first = [...prevLocs][0];
            return new Set([first]);
          }
          return prevLocs;
        });
      }
      return nextMode;
    });
  }, [showToast]);

  const handleClearAllFilters = useCallback(() => {
    setSearchQuery('');
    setVisitFilter('all');
    setSelectedLocations(new Set());
    setSelectedDayFilter('all');
    setSelectedTimeFilter('all');
  }, []);

  const applyDoctorLocationUpdate = useCallback(
    (sr: number, resolvedLocation: string, updatedName?: string) => {
      const baseDoc = BASE_DOCTORS_DATA.find((d) => d.sr === sr);
      const customDoc = customDoctors.find((d) => d.sr === sr);
      if (!baseDoc && !customDoc) return;

      if (customDoc) {
        setCustomDoctors((prev) =>
          prev.map((d) =>
            d.sr === sr
              ? {
                  ...d,
                  name: updatedName || d.name,
                  location: resolvedLocation,
                }
              : d
          )
        );
        setCustomLocationMap((prev) => {
          if (!(sr in prev)) return prev;
          const next = { ...prev };
          delete next[sr];
          return next;
        });
      } else if (baseDoc) {
        setCustomLocationMap((prev) => {
          const next = { ...prev };
          if (resolvedLocation === baseDoc.location) {
            delete next[sr];
          } else {
            next[sr] = resolvedLocation;
          }
          return next;
        });
      }
    },
    [customDoctors]
  );

  const handleSaveDoctorSchedule = useCallback(
    (
      sr: number,
      resolvedLocation: string,
      schedule: DoctorSchedule | null,
      note: string,
      updatedName?: string
    ) => {
      const baseDoc = BASE_DOCTORS_DATA.find((d) => d.sr === sr);
      const customDoc = customDoctors.find((d) => d.sr === sr);
      const targetDoc = baseDoc || customDoc;
      if (!targetDoc) return;

      applyDoctorLocationUpdate(sr, resolvedLocation, updatedName);

      setSchedulesMap((prev) => {
        const next = { ...prev };
        if (schedule === null) {
          delete next[sr];
        } else {
          next[sr] = schedule;
        }
        return next;
      });

      setNotesMap((prev) => {
        const next = { ...prev };
        if (note) {
          next[sr] = note;
        } else {
          delete next[sr];
        }
        return next;
      });

      clearDoctorReminderState(sr);

      const finalName = updatedName || targetDoc.name;
      setEditingDoctorSr(null);
      showToast(`Saved plan for #${sr} DR. ${finalName}`);
    },
    [applyDoctorLocationUpdate, clearDoctorReminderState, customDoctors, showToast]
  );

  const handleAddDoctor = useCallback(
    (
      newDoctor: BaseDoctor,
      schedule: DoctorSchedule | null,
      note: string,
      keepOpen: boolean
    ) => {
      setCustomDoctors((prev) => [...prev, { ...newDoctor, isCustom: true }]);

      if (schedule) {
        setSchedulesMap((prev) => ({
          ...prev,
          [newDoctor.sr]: schedule,
        }));
      }

      if (note) {
        setNotesMap((prev) => ({
          ...prev,
          [newDoctor.sr]: note,
        }));
      }

      if (!keepOpen) {
        setAddDoctorModalOpen(false);
        setAddDoctorPrefillName('');
      }
      showToast(`Added #${newDoctor.sr} DR. ${newDoctor.name} (${newDoctor.location})`);
    },
    [showToast]
  );

  const handleDeleteCustomDoctor = useCallback(
    (sr: number) => {
      const target = customDoctors.find((d) => d.sr === sr);
      setCustomDoctors((prev) => prev.filter((d) => d.sr !== sr));
      setVisitedSet((prev) => {
        if (!prev.has(sr)) return prev;
        const next = new Set(prev);
        next.delete(sr);
        return next;
      });
      setSchedulesMap((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setNotesMap((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setCustomLocationMap((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setPharmacyStocks((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setMapPins((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setRcpaAudits((prev) => prev.filter((a) => a.doctorSr !== sr));
      clearDoctorReminderState(sr);
      setEditingDoctorSr(null);
      setEditingStockDoctorSr((prev) => (prev === sr ? null : prev));
      showToast(target ? `Removed #${sr} DR. ${target.name}` : `Removed doctor #${sr}`);
    },
    [clearDoctorReminderState, customDoctors, showToast]
  );

  // Map pin handlers
  const handleSaveMapPin = useCallback(
    (pin: DoctorMapPin) => {
      setMapPins((prev) => ({ ...prev, [pin.doctorSr]: pin }));
      showToast(`Pinned clinic location for #${pin.doctorSr}`);
    },
    [showToast]
  );

  const handleDeleteMapPin = useCallback(
    (doctorSr: number) => {
      setMapPins((prev) => {
        if (!(doctorSr in prev)) return prev;
        const next = { ...prev };
        delete next[doctorSr];
        return next;
      });
      showToast(`Removed map pin for #${doctorSr}`);
    },
    [showToast]
  );

  const handleOpenDoctorOnMap = useCallback((sr: number) => {
    setInitialMapFocusDoctorSr(sr);
    setActiveViewTab('map');
  }, []);

  // Saved Document Analysis handlers
  const handleSaveDocAnalysis = useCallback(
    (entry: SavedDocAnalysis) => {
      setDocAnalyses((prev) => {
        const exists = prev.some((d) => d.id === entry.id);
        if (exists) {
          return prev.map((d) => (d.id === entry.id ? entry : d));
        }
        return [entry, ...prev];
      });
      showToast(`Saved summary for "${entry.title}"`);
    },
    [showToast]
  );

  const handleDeleteDocAnalysis = useCallback(
    (id: string) => {
      setDocAnalyses((prev) => prev.filter((d) => d.id !== id));
      showToast('Removed saved document summary');
    },
    [showToast]
  );

  // Pharmacy Stock & Product Catalog handlers
  const handleAddProduct = useCallback(
    (productInput: Omit<ProductItem, 'id'>): ProductItem => {
      const newProduct: ProductItem = {
        ...productInput,
        id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      setProducts((prev) => [...prev, newProduct]);
      showToast(`Added product "${newProduct.name}"`);
      return newProduct;
    },
    [showToast]
  );

  const handleUpdateProduct = useCallback(
    (updated: ProductItem) => {
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(`Updated product "${updated.name}"`);
    },
    [showToast]
  );

  const handleSyncDtf1Catalog = useCallback(() => {
    const result = mergeMissingDtf1Products(products);
    setProducts(result.products);
    if (result.addedCount > 0 || result.enrichedCount > 0) {
      showToast(
        `Synced Micro Labs DTF 1 catalog (+${result.addedCount} added, ${result.enrichedCount} updated)`
      );
    } else {
      showToast('Micro Labs DTF 1 catalog is already up to date');
    }
  }, [products, showToast]);

  const handleDeleteProduct = useCallback(
    (productId: string) => {
      const target = products.find((p) => p.id === productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setPharmacyStocks((prev) => {
        const next: Record<number, DoctorPharmacyStock> = {};
        Object.entries(prev).forEach(([srKey, record]) => {
          const sr = Number(srKey);
          if (!record) return;
          const nextQuantities = { ...(record.quantities || {}) };
          delete nextQuantities[productId];

          let nextRates = record.purchaseRates;
          if (nextRates && productId in nextRates) {
            nextRates = { ...nextRates };
            delete nextRates[productId];
          }
          let nextSchemes = record.schemes;
          if (nextSchemes && productId in nextSchemes) {
            nextSchemes = { ...nextSchemes };
            delete nextSchemes[productId];
          }
          let nextMrps = record.mrps;
          if (nextMrps && productId in nextMrps) {
            nextMrps = { ...nextMrps };
            delete nextMrps[productId];
          }

          next[sr] = {
            ...record,
            quantities: nextQuantities,
            ...(nextRates ? { purchaseRates: nextRates } : {}),
            ...(nextSchemes ? { schemes: nextSchemes } : {}),
            ...(nextMrps ? { mrps: nextMrps } : {}),
          };
        });
        return next;
      });
      showToast(target ? `Removed product "${target.name}"` : 'Product removed');
    },
    [products, showToast]
  );

  const handleSaveDoctorStock = useCallback(
    (sr: number, record: DoctorPharmacyStock) => {
      setPharmacyStocks((prev) => ({
        ...prev,
        [sr]: record,
      }));
      const doc = allDoctors.find((d) => d.sr === sr);
      setEditingStockDoctorSr(null);
      showToast(
        doc
          ? `Saved pharmacy stock & rates for #${sr} DR. ${doc.name}`
          : `Saved pharmacy stock & rates for #${sr}`
      );
    },
    [allDoctors, showToast]
  );

  const handleClearDoctorStock = useCallback(
    (sr: number) => {
      setPharmacyStocks((prev) => {
        if (!(sr in prev)) return prev;
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      setEditingStockDoctorSr(null);
      showToast(`Cleared pharmacy stock record for #${sr}`);
    },
    [showToast]
  );

  const handleExportStockCSV = useCallback(() => {
    const csvContent = buildPharmacyStockCSV(allDoctors, pharmacyStocks, products);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Chhatrapati_Sambhajinagar_Pharmacy_Stock_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Pharmacy Stock & Rates CSV downloaded!');
  }, [allDoctors, pharmacyStocks, products, showToast]);

  // RCPA Audit handlers
  const handleOpenRcpaModal = useCallback(
    (sr: number | null, existingAudit: RcpaAuditRecord | null = null) => {
      setRcpaModalState({
        isOpen: true,
        preselectedDoctorSr: sr,
        existingAudit,
      });
    },
    []
  );

  const handleSaveRcpaAudit = useCallback(
    (audit: RcpaAuditRecord) => {
      setRcpaAudits((prev) => {
        const exists = prev.some((a) => a.id === audit.id);
        if (exists) {
          return prev.map((a) => (a.id === audit.id ? audit : a));
        }
        return [audit, ...prev];
      });
      const doc = allDoctors.find((d) => d.sr === audit.doctorSr);
      setRcpaModalState({
        isOpen: false,
        preselectedDoctorSr: null,
        existingAudit: null,
      });
      showToast(
        doc
          ? `Saved RCPA audit for #${doc.sr} DR. ${doc.name}`
          : `Saved RCPA audit for #${audit.doctorSr}`
      );
    },
    [allDoctors, showToast]
  );

  const handleDeleteRcpaAudit = useCallback(
    (auditId: string) => {
      setRcpaAudits((prev) => prev.filter((a) => a.id !== auditId));
      setRcpaModalState((prev) =>
        prev.existingAudit?.id === auditId
          ? { isOpen: false, preselectedDoctorSr: null, existingAudit: null }
          : prev
      );
      showToast('Deleted RCPA audit record');
    },
    [showToast]
  );

  const handleExportRcpaCSV = useCallback(() => {
    const doctorsBySr: Record<number, BaseDoctor> = {};
    allDoctors.forEach((d) => {
      doctorsBySr[d.sr] = d;
    });
    const csvContent = buildRcpaAuditCSV(rcpaAudits, doctorsBySr);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Chhatrapati_Sambhajinagar_RCPA_Audits_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('RCPA Audits CSV downloaded!');
  }, [allDoctors, rcpaAudits, showToast]);

  const handleClearDoctorSchedule = useCallback(
    (sr: number) => {
      setSchedulesMap((prev) => {
        const next = { ...prev };
        delete next[sr];
        return next;
      });
      clearDoctorReminderState(sr);
      setEditingDoctorSr(null);
      showToast('Doctor schedule cleared');
    },
    [clearDoctorReminderState, showToast]
  );

  const handleApplyBulkSchedule = useCallback(
    (targetDoctors: BaseDoctor[], patch: Partial<DoctorSchedule>) => {
      setSchedulesMap((prev) => {
        const next = { ...prev };
        const hasDaysChange = Boolean(patch.daily || (patch.days && patch.days.length > 0));
        targetDoctors.forEach((doc) => {
          const existing = next[doc.sr] || {
            days: [],
            daily: false,
            weekCycle: 'all_weeks',
            slot: '',
            startTime: '',
            endTime: '',
            priority: '',
          };
          next[doc.sr] = {
            ...existing,
            days: hasDaysChange ? [...(patch.days || [])] : existing.days,
            daily: hasDaysChange ? Boolean(patch.daily) : existing.daily,
            weekCycle: patch.weekCycle || existing.weekCycle || 'all_weeks',
            slot: patch.slot || existing.slot,
            startTime: patch.startTime || existing.startTime,
            endTime: patch.endTime || existing.endTime,
            priority: patch.priority || existing.priority,
          };
        });
        return next;
      });
      setBulkMode(null);
      showToast(`Updated call schedule for ${targetDoctors.length} doctors!`);
    },
    [showToast]
  );

  // Weekly Plan Set handlers
  const handleApplyPatchBuilder = useCallback(
    (mappings: Record<string, PatchPlanMapping>, saveAsName?: string) => {
      const nextSchedules: Record<number, DoctorSchedule> = { ...schedulesMap };
      let updatedCount = 0;

      allDoctors.forEach((doc) => {
        const m = mappings[doc.location];
        if (!m || m.days.length === 0) return;
        const existing = nextSchedules[doc.sr] || {
          days: [],
          daily: false,
          weekCycle: 'all_weeks',
          slot: '',
          startTime: '',
          endTime: '',
          priority: '',
        };
        nextSchedules[doc.sr] = {
          ...existing,
          days: [...m.days],
          daily: m.days.length === DAYS_OF_WEEK.length,
          weekCycle: m.weekCycle || 'all_weeks',
          slot: m.slot || existing.slot,
        };
        updatedCount += 1;
      });

      setSchedulesMap(nextSchedules);

      if (saveAsName) {
        const newSet: WeeklyPlanSet = {
          id: `pset_${Date.now()}`,
          name: saveAsName,
          createdAt: new Date().toISOString(),
          schedules: JSON.parse(JSON.stringify(nextSchedules)),
        };
        setSavedPlanSets((prev) => [newSet, ...prev]);
        setActivePlanSetId(newSet.id);
        showToast(`Applied & saved "${saveAsName}" (${updatedCount} doctors)`);
      } else {
        showToast(`Updated weekly plan for ${updatedCount} doctors!`);
      }

      setWeeklyPlanModalOpen(false);
      setActiveViewTab('plan');
    },
    [allDoctors, schedulesMap, showToast]
  );

  const handleSaveNewPlanSet = useCallback(
    (name: string) => {
      const newSet: WeeklyPlanSet = {
        id: `pset_${Date.now()}`,
        name,
        createdAt: new Date().toISOString(),
        schedules: JSON.parse(JSON.stringify(schedulesMap)),
      };
      setSavedPlanSets((prev) => [newSet, ...prev]);
      setActivePlanSetId(newSet.id);
      showToast(`Saved Weekly Plan Set "${name}"`);
    },
    [schedulesMap, showToast]
  );

  const handleLoadPlanSet = useCallback(
    (planSet: WeeklyPlanSet) => {
      setSchedulesMap(JSON.parse(JSON.stringify(planSet.schedules || {})));
      setActivePlanSetId(planSet.id);
      setWeeklyPlanModalOpen(false);
      showToast(`Loaded Weekly Plan Set "${planSet.name}"`);
    },
    [showToast]
  );

  const handleQuickLoadPlanSet = useCallback(
    (planSetId: string) => {
      const found = savedPlanSets.find((s) => s.id === planSetId);
      if (!found) return;
      handleLoadPlanSet(found);
    },
    [handleLoadPlanSet, savedPlanSets]
  );

  const handleUpdatePlanSet = useCallback(
    (planSetId: string) => {
      setSavedPlanSets((prev) =>
        prev.map((s) =>
          s.id === planSetId
            ? {
                ...s,
                createdAt: new Date().toISOString(),
                schedules: JSON.parse(JSON.stringify(schedulesMap)),
              }
            : s
        )
      );
      setActivePlanSetId(planSetId);
      showToast('Updated saved Weekly Plan Set with current schedule');
    },
    [schedulesMap, showToast]
  );

  const handleDeletePlanSet = useCallback(
    (planSetId: string) => {
      setSavedPlanSets((prev) => prev.filter((s) => s.id !== planSetId));
      setActivePlanSetId((prevId) => (prevId === planSetId ? null : prevId));
      showToast('Deleted Weekly Plan Set');
    },
    [showToast]
  );

  const copyTextToClipboard = useCallback(
    async (text: string, successMessage: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        showToast(successMessage);
      } catch {
        showToast('Unable to copy automatically', true);
      }
    },
    [showToast]
  );

  const formatDoctorLine = useCallback(
    (doc: BaseDoctor) => {
      const status = visitedSet.has(doc.sr) ? '[VISITED]' : '[ ]';
      const sched = schedulesMap[doc.sr];
      let schedStr = '';
      if (sched && hasSchedule(sched)) {
        const dStr = sched.daily ? 'Mon-Sat' : (sched.days || []).join('/');
        const tStr = getFormattedTimeDisplay(sched);
        const cycObj = WEEK_CYCLES.find((c) => c.id === sched.weekCycle);
        const cycStr = cycObj && cycObj.id !== 'all_weeks' ? cycObj.short : '';
        const prioStr = sched.priority ? `Class ${sched.priority}` : '';
        const combined = [dStr, cycStr, tStr, prioStr].filter(Boolean).join(' · ');
        if (combined) schedStr = ` [${combined}]`;
      }
      const note = notesMap[doc.sr] ? ` (Note: ${notesMap[doc.sr]})` : '';
      return `${status} #${doc.sr} DR. ${doc.name} - ${doc.location}${schedStr}${note}`;
    },
    [notesMap, schedulesMap, visitedSet]
  );

  const handleCopyPlan = useCallback(() => {
    const docsToCopy =
      activeViewTab === 'list' && filteredDoctors.length > 0
        ? filteredDoctors
        : allDoctors.filter((d) => hasSchedule(schedulesMap[d.sr]));

    if (docsToCopy.length === 0) {
      showToast('No scheduled doctors to copy yet', true);
      return;
    }

    const header = `MONTHLY DOCTOR CALL PLAN - ${TERRITORY_NAME}\nDoctors Listed: ${docsToCopy.length}\n----------------------------------------\n`;
    const lines = docsToCopy.map(formatDoctorLine);
    copyTextToClipboard(
      header + lines.join('\n'),
      `Copied ${docsToCopy.length} doctors to clipboard!`
    );
  }, [
    activeViewTab,
    allDoctors,
    copyTextToClipboard,
    filteredDoctors,
    formatDoctorLine,
    schedulesMap,
    showToast,
  ]);

  const handleCopyDay = useCallback(
    (dayKey: DayOfWeek, dayDocs: BaseDoctor[]) => {
      if (dayDocs.length === 0) return;
      const header = `${FULL_DAY_NAMES[dayKey].toUpperCase()} CALL ROUTE - ${TERRITORY_NAME}\nDoctors: ${dayDocs.length}\n----------------------------------------\n`;
      const lines = dayDocs.map(formatDoctorLine);
      copyTextToClipboard(
        header + lines.join('\n'),
        `Copied ${FULL_DAY_NAMES[dayKey]} route (${dayDocs.length} doctors)`
      );
    },
    [copyTextToClipboard, formatDoctorLine]
  );

  const handleClearDay = useCallback(
    (dayKey: DayOfWeek) => {
      setSchedulesMap((prev) => {
        const next: Record<number, DoctorSchedule> = { ...prev };
        Object.entries(next).forEach(([srStr, sched]) => {
          const sr = Number(srStr);
          if (!sched) return;
          if (sched.daily) {
            next[sr] = {
              ...sched,
              daily: false,
              days: DAYS_OF_WEEK.filter((d) => d !== dayKey),
            };
          } else if (Array.isArray(sched.days) && sched.days.includes(dayKey)) {
            const remainingDays = sched.days.filter((d) => d !== dayKey);
            const stillHasFields =
              remainingDays.length > 0 ||
              sched.slot ||
              sched.startTime ||
              sched.endTime ||
              sched.priority ||
              sched.callDate ||
              sched.reminderEnabled;
            if (stillHasFields) {
              next[sr] = { ...sched, days: remainingDays };
            } else {
              delete next[sr];
            }
          }
        });
        return next;
      });
      showToast(`Cleared ${FULL_DAY_NAMES[dayKey]} schedule assignments`);
    },
    [showToast]
  );

  const handleExportCSV = useCallback(() => {
    const docsToExport = filteredDoctors.length > 0 ? filteredDoctors : allDoctors;
    const headers = [
      'Sr No',
      'Doctor Name',
      'Location / Area',
      'Priority Class',
      'Call Day(s)',
      'Week Cycle',
      'Call Time / OPD Slot',
      'Visited Status',
      'Field Notes',
    ];
    const rows = docsToExport.map((doc) => {
      const sched = schedulesMap[doc.sr];
      const dayCol = sched?.daily ? 'Mon-Sat (Daily)' : (sched?.days || []).join(', ');
      const cycleObj = WEEK_CYCLES.find((c) => c.id === sched?.weekCycle);
      const cycleCol = cycleObj ? cycleObj.label : '';
      const timeCol = getFormattedTimeDisplay(sched);
      const prioObj = PRIORITY_CLASSES.find((p) => p.id === sched?.priority);
      const prioCol = prioObj ? `${prioObj.label} (${prioObj.desc})` : '';
      return [
        doc.sr,
        `"DR. ${doc.name.replace(/"/g, '""')}"`,
        `"${doc.location.replace(/"/g, '""')}"`,
        `"${prioCol}"`,
        `"${dayCol}"`,
        `"${cycleCol}"`,
        `"${timeCol}"`,
        visitedSet.has(doc.sr) ? 'Visited' : 'Pending',
        `"${(notesMap[doc.sr] || '').replace(/"/g, '""')}"`,
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Chhatrapati_Sambhajinagar_Monthly_Call_Plan_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Monthly Call Plan CSV downloaded!');
  }, [allDoctors, filteredDoctors, notesMap, schedulesMap, showToast, visitedSet]);

  const handleExportJSON = useCallback(() => {
    const payload: BackupPayload = {
      territory: TERRITORY_NAME,
      exportedAt: new Date().toISOString(),
      visited: [...visitedSet],
      notes: notesMap,
      locations: customLocationMap,
      schedules: schedulesMap,
      planSets: savedPlanSets,
      customDoctors,
      products,
      pharmacyStocks,
      rcpaAudits,
      mapPins,
      docAnalyses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Chhatrapati_Sambhajinagar_MTP_Backup_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('JSON backup saved!');
  }, [
    customDoctors,
    customLocationMap,
    docAnalyses,
    mapPins,
    notesMap,
    pharmacyStocks,
    products,
    rcpaAudits,
    savedPlanSets,
    schedulesMap,
    showToast,
    visitedSet,
  ]);

  const handleImportJSON = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const inputEl = e.target;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.target?.result || '{}')) as BackupPayload;
          if (Array.isArray(parsed.visited)) setVisitedSet(new Set(parsed.visited));
          if (parsed.notes && typeof parsed.notes === 'object') setNotesMap(parsed.notes);
          if (parsed.locations && typeof parsed.locations === 'object') {
            setCustomLocationMap(parsed.locations);
          }
          if (parsed.schedules && typeof parsed.schedules === 'object') {
            setSchedulesMap(parsed.schedules);
          }
          if (Array.isArray(parsed.planSets)) {
            setSavedPlanSets(parsed.planSets);
          }
          if (Array.isArray(parsed.customDoctors)) {
            setCustomDoctors(parsed.customDoctors);
          }
          if (Array.isArray(parsed.products)) {
            setProducts(parsed.products);
          }
          if (parsed.pharmacyStocks && typeof parsed.pharmacyStocks === 'object') {
            setPharmacyStocks(parsed.pharmacyStocks);
          }
          if (Array.isArray(parsed.rcpaAudits)) {
            setRcpaAudits(parsed.rcpaAudits);
          }
          if (parsed.mapPins && typeof parsed.mapPins === 'object') {
            setMapPins(parsed.mapPins);
          }
          if (Array.isArray(parsed.docAnalyses)) {
            setDocAnalyses(parsed.docAnalyses);
          }
          showToast('Backup restored successfully!');
        } catch {
          showToast('Invalid JSON backup file', true);
        }
        inputEl.value = '';
      };
      reader.readAsText(file);
    },
    [showToast]
  );

  const handleExecuteResetAll = useCallback(() => {
    setVisitedSet(new Set());
    setNotesMap({});
    setCustomLocationMap({});
    setSchedulesMap({});
    setCustomDoctors([]);
    setPharmacyStocks({});
    setRcpaAudits([]);
    setMapPins({});
    setDocAnalyses([]);
    setFiredReminderKeys(new Set());
    setSnoozedReminders({});
    setActiveAlerts([]);
    setActivePlanSetId(null);
    setIsResetModalOpen(false);
    showToast('All progress, doctors, schedules, pharmacy stocks, RCPA, pins & notes reset');
  }, [showToast]);

  const navItems: {
    id: ViewTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
    { id: 'list', label: 'Doctor List', shortLabel: 'Doctors', icon: List },
    { id: 'plan', label: 'Monthly Call Plan', shortLabel: 'Plan', icon: CalendarDays },
    { id: 'summary', label: 'Area Summary', shortLabel: 'Areas', icon: PieChart },
    { id: 'stock', label: 'Stock & RCPA', shortLabel: 'Stock', icon: Boxes },
    { id: 'map', label: 'Territory Map', shortLabel: 'Map', icon: MapIcon },
    { id: 'ai', label: 'Docs & Search', shortLabel: 'Docs', icon: Sparkles },
  ];

  // Keep mobile bottom bar cleanly at 6 roomy slots; Area Summary lives in the left drawer & Home
  const mobileBottomNavItems = navItems.filter((item) => item.id !== 'summary');

  return (
    <div className="fixed inset-0 bg-slate-50 text-slate-900 flex flex-col overflow-hidden lg:static lg:min-h-screen lg:flex-row lg:overflow-visible">
      {/* Mobile Left Slide-Over Menu Drawer (< lg) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace Menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 shadow-xl">
            <div className="px-4 h-14 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Stethoscope size={19} className="text-teal-400 shrink-0" />
                <span className="text-sm font-bold tracking-tight text-white truncate">
                  {TERRITORY_SHORT_NAME}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <nav
              className="p-3 space-y-1 flex-1 overflow-y-auto"
              aria-label="Mobile Left Navigation Menu"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeViewTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveViewTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 rounded-lg text-sm font-semibold transition-colors flex items-center gap-3 whitespace-nowrap ${
                      isActive
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-3 mt-3 border-t border-slate-800 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAddDoctorPrefillName('');
                    setAddDoctorModalOpen(true);
                  }}
                  className="w-full h-11 px-3 rounded-lg text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 transition-colors flex items-center gap-3 whitespace-nowrap"
                >
                  <UserPlus size={17} className="text-teal-400" />
                  <span>Add New Doctor</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setBulkPreselectedArea(undefined);
                    setBulkMode('area');
                  }}
                  className="w-full h-11 px-3 rounded-lg text-sm font-semibold text-slate-200 hover:text-white hover:bg-slate-800 transition-colors flex items-center gap-3 whitespace-nowrap"
                >
                  <Wand2 size={17} className="text-teal-400" />
                  <span>Bulk Assign Area</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setWeeklyPlanModalTab('builder');
                    setWeeklyPlanModalOpen(true);
                  }}
                  className="w-full h-11 px-3 rounded-lg text-sm font-semibold text-teal-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center justify-between whitespace-nowrap"
                >
                  <span className="flex items-center gap-3">
                    <Layers size={17} />
                    <span>Weekly Plan Sets</span>
                  </span>
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    {savedPlanSets.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setRxGuideOpen(true);
                  }}
                  className="w-full h-11 px-3 rounded-lg text-sm font-semibold text-sky-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center gap-3 whitespace-nowrap"
                >
                  <BookOpen size={17} />
                  <span>DTF 1 Rx Guide</span>
                </button>
              </div>
            </nav>

            <div className="p-4 border-t border-slate-800 space-y-2 text-xs shrink-0">
              <div className="text-slate-400 font-medium">Territory Coverage</div>
              <div className="grid grid-cols-2 gap-2 tabular-nums">
                <div className="bg-slate-800/70 rounded-lg px-2.5 py-1.5">
                  <div className="text-[11px] text-slate-400">Visited</div>
                  <div className="font-bold text-emerald-400">
                    {visitedSet.size} / {allDoctors.length}
                  </div>
                </div>
                <div className="bg-slate-800/70 rounded-lg px-2.5 py-1.5">
                  <div className="text-[11px] text-slate-400">Scheduled</div>
                  <div className="font-bold text-teal-300">
                    {scheduledTotal} / {allDoctors.length}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Left Menu Bar (Collapsible 256px <-> 72px) */}
      <aside
        className={`hidden lg:flex ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        } lg:shrink-0 lg:flex-col bg-slate-900 text-slate-100 border-r border-slate-800 sticky top-0 h-screen transition-[width] duration-200`}
      >
        <div
          className={`h-14 border-b border-slate-800 flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          } gap-2 shrink-0`}
        >
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setActiveViewTab('home')}
              className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none"
            >
              <Stethoscope size={20} className="text-teal-400 shrink-0" />
              <span className="text-sm font-bold tracking-tight text-white truncate">
                {TERRITORY_SHORT_NAME}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand left menu bar' : 'Collapse left menu bar'}
            title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center shrink-0 transition-colors"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <nav className="p-2.5 space-y-1 flex-1 overflow-y-auto" aria-label="Primary Workspace Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeViewTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => setActiveViewTab(item.id)}
                className={`w-full h-10 ${
                  sidebarCollapsed ? 'justify-center px-0' : 'px-3 gap-2.5'
                } rounded-lg text-sm font-semibold transition-colors flex items-center whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon size={17} className="shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-800 space-y-1">
            <button
              type="button"
              title={sidebarCollapsed ? 'Add New Doctor' : undefined}
              onClick={() => {
                setAddDoctorPrefillName('');
                setAddDoctorModalOpen(true);
              }}
              className={`w-full h-10 ${
                sidebarCollapsed ? 'justify-center px-0' : 'px-3 gap-2.5'
              } rounded-lg text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 transition-colors flex items-center whitespace-nowrap`}
            >
              <UserPlus size={16} className="text-teal-400 shrink-0" />
              {!sidebarCollapsed && <span>Add New Doctor</span>}
            </button>

            <button
              type="button"
              title={sidebarCollapsed ? 'Weekly Plan Sets' : undefined}
              onClick={() => {
                setWeeklyPlanModalTab('builder');
                setWeeklyPlanModalOpen(true);
              }}
              className={`w-full h-10 ${
                sidebarCollapsed ? 'justify-center px-0' : 'px-3 justify-between'
              } rounded-lg text-sm font-semibold text-teal-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center whitespace-nowrap`}
            >
              <span className="flex items-center gap-2.5">
                <Layers size={16} className="shrink-0" />
                {!sidebarCollapsed && <span>Weekly Plan Sets</span>}
              </span>
              {!sidebarCollapsed && (
                <span className="font-mono tabular-nums text-xs text-slate-400">
                  {savedPlanSets.length}
                </span>
              )}
            </button>

            <button
              type="button"
              title={sidebarCollapsed ? 'DTF 1 Rx Guide' : undefined}
              onClick={() => setRxGuideOpen(true)}
              className={`w-full h-10 ${
                sidebarCollapsed ? 'justify-center px-0' : 'px-3 gap-2.5'
              } rounded-lg text-sm font-semibold text-sky-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center whitespace-nowrap`}
            >
              <BookOpen size={16} className="shrink-0" />
              {!sidebarCollapsed && <span>DTF 1 Rx Guide</span>}
            </button>
          </div>
        </nav>

        {/* Google Sign-In & Cloud Sync Panel in Sidebar */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-800 space-y-2">
            {!user ? (
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void signInWithGoogle()}
                className="w-full h-9 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {authLoading ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                <span>Sign in with Google</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      className="w-7 h-7 rounded-full border border-slate-600 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-teal-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">
                      {user.displayName || 'Signed In'}
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                      {syncStatus === 'syncing' || syncStatus === 'loading' ? (
                        <>
                          <Loader2 size={10} className="animate-spin text-teal-400 shrink-0" />
                          <span>Syncing…</span>
                        </>
                      ) : syncStatus === 'synced' ? (
                        <>
                          <Cloud size={10} className="text-emerald-400 shrink-0" />
                          <span>
                            Synced{' '}
                            {lastSyncedAt
                              ? lastSyncedAt.toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </>
                      ) : syncStatus === 'quota' || syncStatus === 'error' ? (
                        <>
                          <CloudOff size={10} className="text-amber-400 shrink-0" />
                          <span>Local mode</span>
                        </>
                      ) : (
                        <>
                          <Cloud size={10} className="text-slate-400 shrink-0" />
                          <span>Cloud ready</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={syncStatus === 'syncing' || syncStatus === 'loading'}
                    onClick={() => void handleManualCloudSync()}
                    className="h-8 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw size={11} />
                    <span>Sync Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void signOutUser()}
                    className="h-8 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
                  >
                    <LogOut size={11} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
            {(authError || syncErrorMessage) && (
              <p className="text-[11px] text-amber-300 leading-snug">
                {authError || syncErrorMessage}
              </p>
            )}
          </div>
        )}

        {/* Territory Coverage Summary in Sidebar */}
        {!sidebarCollapsed && (
          <div className="p-4 border-t border-slate-800 space-y-3 text-xs">
            <div className="text-slate-400 font-medium">Territory Coverage</div>
            <div className="space-y-2 font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-300">Total Doctors</span>
                <span className="font-semibold text-white">{allDoctors.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-300">Visited</span>
                <span className="font-semibold text-emerald-400">
                  {visitedSet.size} / {allDoctors.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-300">Scheduled</span>
                <span className="font-semibold text-teal-300">
                  {scheduledTotal} / {allDoctors.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-300">Pharmacies Stocked</span>
                <span className="font-semibold text-amber-300">
                  {pharmaciesTrackedTotal} / {allDoctors.length}
                </span>
              </div>
            </div>
            <p className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 leading-relaxed">
              Sr. No. 1–76 &amp; 78–116 (Sr. No. 77 &amp; 117–120 missing in source)
            </p>
          </div>
        )}
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Google Maps Platform Demo Key Quota Banner (Case A) */}
        {gmpQuotaExceeded && !gmpBannerDismissed && (
          <div
            role="alert"
            className="shrink-0 lg:sticky lg:top-0 z-50 bg-amber-100 border-b border-amber-300 text-amber-950 px-4 py-2 text-xs sm:text-sm flex items-center justify-between gap-3"
          >
            <p className="leading-snug">
              <strong>Google Maps Demo Key quota reached.</strong> Interactive map features may be
              temporarily limited.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold hover:text-amber-900"
              >
                Learn how to resolve quota errors
              </a>
              .
            </p>
            <button
              type="button"
              onClick={() => setGmpBannerDismissed(true)}
              aria-label="Dismiss Google Maps quota notice"
              className="p-1 rounded hover:bg-amber-200/80 text-amber-900 shrink-0"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Compact Top Header Bar */}
        <header className="shrink-0 lg:sticky lg:top-0 z-30 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden h-9 w-9 -ml-1 rounded-lg border border-slate-200 hover:border-teal-600 text-slate-700 inline-flex items-center justify-center shrink-0 transition-colors"
              >
                <Menu size={18} />
              </button>
              <Stethoscope size={18} className="text-teal-700 shrink-0 hidden sm:inline lg:hidden" />
              <span className="text-sm sm:text-base font-bold text-slate-900 truncate">
                <span className="sm:hidden">M.R. Assistant</span>
                <span className="hidden sm:inline">{TERRITORY_NAME}</span>
              </span>
              <span className="hidden md:inline text-xs text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="hidden md:inline text-xs font-medium text-slate-500 whitespace-nowrap">
                {navItems.find((i) => i.id === activeViewTab)?.label ?? 'Dashboard'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRxGuideOpen(true)}
                className="h-9 px-2.5 sm:px-3 rounded-lg bg-white border border-slate-300 hover:border-teal-600 text-slate-800 text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                title="Open Micro Labs DTF 1 Rx Selector & Clinical Guide"
              >
                <BookOpen size={14} className="text-teal-700" />
                <span className="hidden sm:inline">DTF 1 Rx Guide</span>
                <span className="sm:hidden">Rx</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWeeklyPlanModalTab('builder');
                  setWeeklyPlanModalOpen(true);
                }}
                className="h-9 px-3 rounded-lg bg-white border border-slate-300 hover:border-teal-600 text-slate-800 text-xs font-semibold transition-colors hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Layers size={14} className="text-teal-700" />
                <span>Weekly Plan Sets</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkPreselectedArea(undefined);
                  setBulkMode('area');
                }}
                className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Wand2 size={14} />
                <span>Bulk Assign Area</span>
              </button>
              <button
                type="button"
                onClick={handleCopyPlan}
                className="h-9 px-2.5 sm:px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ClipboardCheck size={14} />
                <span className="hidden sm:inline">Copy Plan</span>
                <span className="sm:hidden">Copy</span>
              </button>
              {!user ? (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void signInWithGoogle()}
                  className="lg:hidden h-9 px-2.5 rounded-lg bg-white border border-slate-300 hover:border-teal-600 text-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-60"
                  title="Sign in with Google for cloud sync"
                >
                  <LogIn size={14} />
                  <span>Sign In</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleManualCloudSync()}
                  className="lg:hidden h-9 px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                  title="Sync workspace to Firebase"
                >
                  {syncStatus === 'syncing' || syncStatus === 'loading' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Cloud size={14} />
                  )}
                  <span className="hidden sm:inline">Synced</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content Viewport (independently scrollable on mobile so header & bottom bar never hide) */}
        <div
          ref={scrollContainerRef}
          className="mobile-scroll-pane flex-1 min-h-0 overflow-y-auto overscroll-y-contain lg:flex-none lg:overflow-visible"
        >
          <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-3.5 sm:py-5 pb-6 lg:pb-12 space-y-3.5 sm:space-y-4">
          {/* Live Clock, Calendar Date & Call Reminder Strip */}
          <LiveClockReminderBar
            now={now}
            todayAgenda={todayAgenda}
            notificationPermission={notificationPermission}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            onTriggerTestAlert={handleTriggerTestAlert}
            onOpenCalendarView={() => {
              setSelectedCalendarDate(toLocalISODate(now));
              setActiveViewTab('plan');
            }}
            onOpenScheduleModal={(sr) => setEditingDoctorSr(sr)}
          />

          {/* Compact Mobile 4-Col Metrics Row (hidden on Home since Home renders rich KPIs) */}
          {activeViewTab !== 'home' && (
          <div className="sm:hidden bg-white border border-slate-200 rounded-xl px-2 py-2.5 grid grid-cols-4 divide-x divide-slate-100 text-center">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Total</div>
              <div className="text-sm font-bold tabular-nums text-slate-900">
                {allDoctors.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Visited</div>
              <div className="text-sm font-bold tabular-nums text-emerald-700">
                {visitedSet.size}/{allDoctors.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Plan</div>
              <div className="text-sm font-bold tabular-nums text-teal-800">
                {scheduledTotal}/{allDoctors.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Stock</div>
              <div className="text-sm font-bold tabular-nums text-amber-700">
                {pharmaciesTrackedTotal}/{allDoctors.length}
              </div>
            </div>
          </div>
          )}

          {/* Desktop/Tablet Inline Metrics Strip (hidden on Home since Home renders rich KPIs) */}
          {activeViewTab !== 'home' && (
          <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span>
                <span className="text-slate-500">Total: </span>
                <strong className="text-slate-900">{allDoctors.length}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                <span className="text-slate-500">Visited: </span>
                <strong className="text-emerald-700">
                  {visitedSet.size}/{allDoctors.length}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                <span className="text-slate-500">Scheduled: </span>
                <strong className="text-teal-800">
                  {scheduledTotal}/{allDoctors.length}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                <span className="text-slate-500">Stocked: </span>
                <strong className="text-amber-700">
                  {pharmaciesTrackedTotal}/{allDoctors.length}
                </strong>
              </span>
            </div>
            <span className="lg:hidden text-xs text-slate-500">
              Sr. No. 1–76 &amp; 78–116 (77 &amp; 117–120 missing in source)
            </span>
          </div>
          )}

          {activeViewTab === 'home' && (
            <HomeDashboardView
              now={now}
              territoryName={TERRITORY_NAME}
              allDoctors={allDoctors}
              locationCounts={locationCounts}
              visitedSet={visitedSet}
              schedulesMap={schedulesMap}
              notesMap={notesMap}
              products={products}
              pharmacyStocks={pharmacyStocks}
              rcpaAudits={rcpaAudits}
              docAnalyses={docAnalyses}
              todayAgenda={todayAgenda}
              savedPlanSetsCount={savedPlanSets.length}
              onNavigateTab={(tab) => setActiveViewTab(tab)}
              onFilterDoctorsByDay={(day) => {
                setSelectedDayFilter(day);
                setSelectedLocations(new Set());
                setActiveViewTab('list');
              }}
              onFilterDoctorsByArea={(area) => {
                setSelectedLocations(new Set([area]));
                setSelectedDayFilter('all');
                setActiveViewTab('list');
              }}
              onToggleVisited={handleToggleVisited}
              onOpenScheduleModal={(sr) => setEditingDoctorSr(sr)}
              onOpenDoctorOnMap={handleOpenDoctorOnMap}
              onOpenAddDoctor={() => {
                setAddDoctorPrefillName('');
                setAddDoctorModalOpen(true);
              }}
              onOpenBulkAssign={() => {
                setBulkPreselectedArea(undefined);
                setBulkMode('area');
              }}
              onOpenWeeklyPlanSets={() => {
                setWeeklyPlanModalTab('builder');
                setWeeklyPlanModalOpen(true);
              }}
              onOpenRxGuide={() => setRxGuideOpen(true)}
              onCopyPlan={handleCopyPlan}
            />
          )}

          {activeViewTab === 'list' && (
            <DoctorListView
              allDoctors={allDoctors}
              filteredDoctors={filteredDoctors}
              locationCounts={locationCounts}
              visitedSet={visitedSet}
              notesMap={notesMap}
              customLocationMap={customLocationMap}
              schedulesMap={schedulesMap}
              products={products}
              pharmacyStocks={pharmacyStocks}
              rcpaAudits={rcpaAudits}
              now={now}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              visitFilter={visitFilter}
              onVisitFilterChange={setVisitFilter}
              isMultiSelectMode={isMultiSelectMode}
              onToggleMultiSelectMode={handleToggleMultiSelectMode}
              selectedLocations={selectedLocations}
              onSelectAllLocations={() => setSelectedLocations(new Set())}
              onToggleLocation={handleToggleLocation}
              selectedDayFilter={selectedDayFilter}
              onDayFilterChange={setSelectedDayFilter}
              selectedTimeFilter={selectedTimeFilter}
              onTimeFilterChange={setSelectedTimeFilter}
              onClearAllFilters={handleClearAllFilters}
              onToggleVisited={handleToggleVisited}
              onOpenScheduleModal={(sr) => setEditingDoctorSr(sr)}
              onOpenStockModal={(sr) => setEditingStockDoctorSr(sr)}
              onOpenRcpaModal={(sr) => handleOpenRcpaModal(sr, null)}
              onOpenDoctorOnMap={handleOpenDoctorOnMap}
              onOpenAddDoctorModal={(prefillName) => {
                setAddDoctorPrefillName(prefillName || '');
                setAddDoctorModalOpen(true);
              }}
              onOpenBulkFilteredModal={() => {
                if (filteredDoctors.length === 0) {
                  showToast('No filtered doctors to assign', true);
                  return;
                }
                setBulkMode('filtered');
              }}
              onExportCSV={handleExportCSV}
              onExportJSON={handleExportJSON}
              onImportJSON={handleImportJSON}
              onRequestResetAll={() => setIsResetModalOpen(true)}
            />
          )}

          {activeViewTab === 'plan' && (
            <MonthlyPlanView
              allDoctors={allDoctors}
              locationCounts={locationCounts}
              visitedSet={visitedSet}
              notesMap={notesMap}
              schedulesMap={schedulesMap}
              products={products}
              pharmacyStocks={pharmacyStocks}
              savedPlanSets={savedPlanSets}
              activePlanSetId={activePlanSetId}
              now={now}
              selectedCalendarDate={selectedCalendarDate}
              onSelectCalendarDate={setSelectedCalendarDate}
              selectedPlanCycle={selectedPlanCycle}
              onPlanCycleChange={setSelectedPlanCycle}
              selectedPlanArea={selectedPlanArea}
              onPlanAreaChange={setSelectedPlanArea}
              onOpenBulkAreaModal={() => {
                setBulkPreselectedArea(undefined);
                setBulkMode('area');
              }}
              onOpenWeeklyPlanModal={(tab) => {
                setWeeklyPlanModalTab(tab);
                setWeeklyPlanModalOpen(true);
              }}
              onQuickLoadPlanSet={handleQuickLoadPlanSet}
              onCopyPlan={handleCopyPlan}
              onCopyDay={handleCopyDay}
              onClearDay={handleClearDay}
              onOpenScheduleModal={(sr) => setEditingDoctorSr(sr)}
              onOpenStockModal={(sr) => setEditingStockDoctorSr(sr)}
              onToggleVisited={handleToggleVisited}
              onFilterUnscheduled={() => {
                setSelectedDayFilter('unscheduled');
                setActiveViewTab('list');
              }}
            />
          )}

          {activeViewTab === 'summary' && (
            <AreaSummaryView
              allDoctors={allDoctors}
              locationCounts={locationCounts}
              visitedSet={visitedSet}
              schedulesMap={schedulesMap}
              onViewAreaDoctors={(area) => {
                setSelectedLocations(new Set([area]));
                setActiveViewTab('list');
              }}
              onAssignAreaSchedule={(area) => {
                setBulkPreselectedArea(area);
                setBulkMode('area');
              }}
            />
          )}

          {activeViewTab === 'stock' && (
            <PharmacyStockView
              allDoctors={allDoctors}
              locationCounts={locationCounts}
              products={products}
              pharmacyStocks={pharmacyStocks}
              rcpaAudits={rcpaAudits}
              onOpenStockModal={(sr) => setEditingStockDoctorSr(sr)}
              onOpenProductCatalog={() => setProductCatalogOpen(true)}
              onOpenRxGuide={() => setRxGuideOpen(true)}
              onExportStockCSV={handleExportStockCSV}
              onOpenRcpaModal={handleOpenRcpaModal}
              onDeleteRcpaAudit={handleDeleteRcpaAudit}
              onExportRcpaCSV={handleExportRcpaCSV}
            />
          )}

          {activeViewTab === 'map' && (
            <TerritoryMapView
              allDoctors={allDoctors}
              locationCounts={locationCounts}
              visitedSet={visitedSet}
              schedulesMap={schedulesMap}
              mapPins={mapPins}
              initialFocusDoctorSr={initialMapFocusDoctorSr}
              onSaveMapPin={handleSaveMapPin}
              onDeleteMapPin={handleDeleteMapPin}
              onToggleVisited={handleToggleVisited}
              onOpenScheduleModal={(sr) => setEditingDoctorSr(sr)}
              onClearInitialFocus={() => setInitialMapFocusDoctorSr(null)}
            />
          )}

          {activeViewTab === 'ai' && (
            <AiDocsSearchView
              allDoctors={allDoctors}
              visitedSet={visitedSet}
              notesMap={notesMap}
              schedulesMap={schedulesMap}
              products={products}
              pharmacyStocks={pharmacyStocks}
              rcpaAudits={rcpaAudits}
              savedDocAnalyses={docAnalyses}
              onSaveDocAnalysis={handleSaveDocAnalysis}
              onDeleteDocAnalysis={handleDeleteDocAnalysis}
              onOpenDoctorSchedule={(sr) => setEditingDoctorSr(sr)}
              onOpenDoctorOnMap={handleOpenDoctorOnMap}
              onOpenTerritoryMap={() => setActiveViewTab('map')}
              onNavigateToStock={() => setActiveViewTab('stock')}
            />
          )}
          </main>
        </div>

        {/* Mobile Bottom Thumb-Zone Navigation (permanently anchored flex footer < lg) */}
        <nav
          aria-label="Mobile View Switcher"
          className="lg:hidden shrink-0 z-40 bg-white border-t border-slate-200 pb-safe shadow-[0_-2px_10px_rgba(15,23,42,0.06)]"
        >
          <div className="grid grid-cols-6 h-[60px] max-w-2xl mx-auto">
            {mobileBottomNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeViewTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveViewTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold leading-tight transition-colors ${
                    isActive
                      ? 'text-teal-700'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`px-2.5 py-0.5 rounded-full transition-colors ${
                      isActive ? 'bg-teal-50 text-teal-700' : ''
                    }`}
                  >
                    <Icon size={18} />
                  </span>
                  <span className="truncate max-w-full">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Modals */}
      <AddDoctorModal
        isOpen={addDoctorModalOpen}
        allDoctors={allDoctors}
        availableLocations={availableLocations}
        defaultLocation={
          selectedLocations.size === 1 ? [...selectedLocations][0] : undefined
        }
        initialName={addDoctorPrefillName}
        now={now}
        onClose={() => {
          setAddDoctorModalOpen(false);
          setAddDoctorPrefillName('');
        }}
        onAddDoctor={handleAddDoctor}
      />

      <ScheduleModal
        doctor={editingDoctor}
        existingSchedule={editingDoctor ? schedulesMap[editingDoctor.sr] : undefined}
        existingNote={editingDoctor ? notesMap[editingDoctor.sr] || '' : ''}
        availableLocations={availableLocations}
        now={now}
        onClose={() => setEditingDoctorSr(null)}
        onSave={handleSaveDoctorSchedule}
        onClearSchedule={handleClearDoctorSchedule}
        onDeleteCustomDoctor={handleDeleteCustomDoctor}
      />

      <BulkScheduleModal
        mode={bulkMode}
        preselectedArea={bulkPreselectedArea}
        locationCounts={locationCounts}
        allDoctors={allDoctors}
        filteredDoctors={filteredDoctors}
        selectedLocations={selectedLocations}
        onClose={() => setBulkMode(null)}
        onApply={handleApplyBulkSchedule}
        onValidationError={(msg) => showToast(msg, true)}
      />

      <WeeklyPlanSetModal
        isOpen={weeklyPlanModalOpen}
        initialTab={weeklyPlanModalTab}
        allDoctors={allDoctors}
        locationCounts={locationCounts}
        currentSchedules={schedulesMap}
        savedPlanSets={savedPlanSets}
        activePlanSetId={activePlanSetId}
        onClose={() => setWeeklyPlanModalOpen(false)}
        onApplyPatchBuilder={handleApplyPatchBuilder}
        onSaveNewPlanSet={handleSaveNewPlanSet}
        onLoadPlanSet={handleLoadPlanSet}
        onUpdatePlanSet={handleUpdatePlanSet}
        onDeletePlanSet={handleDeletePlanSet}
        onValidationError={(msg) => showToast(msg, true)}
      />

      <ConfirmResetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={handleExecuteResetAll}
      />

      <PharmacyStockModal
        doctor={editingStockDoctor}
        products={products}
        existingStock={editingStockDoctor ? pharmacyStocks[editingStockDoctor.sr] : undefined}
        onClose={() => setEditingStockDoctorSr(null)}
        onSaveStock={handleSaveDoctorStock}
        onClearStock={handleClearDoctorStock}
        onAddProduct={handleAddProduct}
        onUpdateProduct={handleUpdateProduct}
        onDeleteProduct={handleDeleteProduct}
        onOpenRcpaModal={(sr) => handleOpenRcpaModal(sr, null)}
      />

      <ProductCatalogModal
        isOpen={productCatalogOpen}
        products={products}
        onClose={() => setProductCatalogOpen(false)}
        onAddProduct={handleAddProduct}
        onUpdateProduct={handleUpdateProduct}
        onDeleteProduct={handleDeleteProduct}
        onSyncDtf1Catalog={handleSyncDtf1Catalog}
      />

      <Dtf1RxGuideModal
        isOpen={rxGuideOpen}
        products={products}
        onClose={() => setRxGuideOpen(false)}
        onOpenStockTab={() => setActiveViewTab('stock')}
        onOpenRcpaModal={() => handleOpenRcpaModal(null, null)}
      />

      <RcpaAuditModal
        isOpen={rcpaModalState.isOpen}
        doctors={allDoctors}
        preselectedDoctorSr={rcpaModalState.preselectedDoctorSr}
        existingAudit={rcpaModalState.existingAudit}
        products={products}
        pharmacyStocks={pharmacyStocks}
        todayIso={toLocalISODate(now)}
        onClose={() =>
          setRcpaModalState({
            isOpen: false,
            preselectedDoctorSr: null,
            existingAudit: null,
          })
        }
        onSaveAudit={handleSaveRcpaAudit}
        onDeleteAudit={handleDeleteRcpaAudit}
      />

      {/* Active Call Reminder Alerts */}
      <ActiveReminderBanner
        alerts={activeAlerts}
        onMarkVisited={handleAlertMarkVisited}
        onSnooze={handleAlertSnooze}
        onOpenSchedule={(alert) => {
          setEditingDoctorSr(alert.doctorSr);
          handleDismissAlert(alert.alertId);
        }}
        onDismiss={handleDismissAlert}
      />

      {/* Toast Notification */}
      <div
        role="status"
        aria-live="polite"
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs sm:text-sm font-medium px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2 transition-all duration-150 pointer-events-none ${
          toast.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
        }`}
      >
        {toast.isWarning ? (
          <AlertCircle size={15} className="text-amber-400 shrink-0" />
        ) : (
          <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
        )}
        <span>{toast.message}</span>
      </div>
    </div>
  );
}

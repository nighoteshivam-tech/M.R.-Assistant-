import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firebaseErrors';
import { BASE_DOCTORS_DATA, TERRITORY_NAME } from '../data/doctors';
import type {
  BaseDoctor,
  DoctorMapPin,
  DoctorPharmacyStock,
  DoctorSchedule,
  ProductItem,
  RcpaAuditRecord,
  SavedDocAnalysis,
  WeeklyPlanSet,
} from '../types';

export interface WorkspaceSnapshot {
  visited: number[];
  notes: Record<number, string>;
  customLocations: Record<number, string>;
  schedules: Record<number, DoctorSchedule>;
  customDoctors: BaseDoctor[];
  mapPins: Record<number, DoctorMapPin>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits: RcpaAuditRecord[];
  planSets: WeeklyPlanSet[];
  activePlanSetId: string | null;
  docAnalyses: SavedDocAnalysis[];
}

export interface CloudKnownIds {
  workspaceExists: boolean;
  doctorIds: Set<string>;
  stockIds: Set<string>;
  rcpaIds: Set<string>;
  productIds: Set<string>;
  planSetIds: Set<string>;
  docAnalysisIds: Set<string>;
}

export interface CloudLoadResult {
  hasCloudData: boolean;
  snapshot: WorkspaceSnapshot;
  knownIds: CloudKnownIds;
}

export function emptyKnownIds(): CloudKnownIds {
  return {
    workspaceExists: false,
    doctorIds: new Set(),
    stockIds: new Set(),
    rcpaIds: new Set(),
    productIds: new Set(),
    planSetIds: new Set(),
    docAnalysisIds: new Set(),
  };
}

function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeSchedule(sched: DoctorSchedule): Record<string, unknown> {
  return stripUndefinedDeep({
    days: Array.isArray(sched.days) ? sched.days : [],
    daily: Boolean(sched.daily),
    weekCycle: sched.weekCycle || 'all_weeks',
    slot: sched.slot || '',
    startTime: clampStr(sched.startTime, 20),
    endTime: clampStr(sched.endTime, 20),
    priority: sched.priority || '',
    ...(sched.callDate ? { callDate: clampStr(sched.callDate, 20) } : {}),
    ...(sched.reminderEnabled !== undefined ? { reminderEnabled: Boolean(sched.reminderEnabled) } : {}),
    ...(sched.reminderMinutesBefore !== undefined
      ? { reminderMinutesBefore: sched.reminderMinutesBefore }
      : {}),
  });
}

function buildWorkspacePayload(
  uid: string,
  visited: number[],
  activePlanSetId: string | null,
  isCreate: boolean
): Record<string, unknown> {
  const cleanVisited = visited
    .filter((sr) => Number.isInteger(sr) && sr >= 1 && sr <= 100000)
    .slice(0, 250);
  const base: Record<string, unknown> = {
    territory: clampStr(TERRITORY_NAME, 120),
    visitedSrs: cleanVisited,
    activePlanSetId: clampStr(activePlanSetId || '', 128),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.ownerId = uid;
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildDoctorPayload(
  uid: string,
  docInfo: BaseDoctor,
  opts: {
    note?: string;
    schedule?: DoctorSchedule;
    pin?: DoctorMapPin;
  },
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    sr: Math.max(1, Math.min(100000, Math.round(docInfo.sr))),
    name: clampStr(docInfo.name || `Doctor ${docInfo.sr}`, 140),
    location: clampStr(docInfo.location || 'Chhatrapati Sambhajinagar', 120),
    isCustom: Boolean(docInfo.isCustom),
    updatedAt: serverTimestamp(),
  };

  if (typeof opts.note === 'string' && opts.note.length > 0) {
    payload.note = clampStr(opts.note, 1500);
  } else if (!isCreate) {
    payload.note = deleteField();
  }
  if (opts.schedule) {
    payload.schedule = sanitizeSchedule(opts.schedule);
  } else if (!isCreate) {
    payload.schedule = deleteField();
  }
  if (opts.pin && Number.isFinite(opts.pin.lat) && Number.isFinite(opts.pin.lng)) {
    payload.placeId = clampStr(opts.pin.placeId, 200);
    payload.pinnedLabel = clampStr(opts.pin.label, 160);
    payload.pinnedAddress = clampStr(opts.pin.address, 300);
    payload.lat = opts.pin.lat;
    payload.lng = opts.pin.lng;
    payload.coordsUpdatedAt = clampStr(opts.pin.coordsUpdatedAt, 40);
  } else if (!isCreate) {
    payload.placeId = deleteField();
    payload.pinnedLabel = deleteField();
    payload.pinnedAddress = deleteField();
    payload.lat = deleteField();
    payload.lng = deleteField();
    payload.coordsUpdatedAt = deleteField();
  }

  if (isCreate) {
    payload.ownerId = uid;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildStockPayload(
  uid: string,
  doctorSr: number,
  stock: DoctorPharmacyStock,
  isCreate: boolean
): Record<string, unknown> {
  const quantitiesEntries = Object.entries(stock.quantities || {})
    .slice(0, 150)
    .map(([k, v]) => [k, Number.isFinite(Number(v)) ? Number(v) : 0]);
  const payload: Record<string, unknown> = {
    doctorSr: Math.max(1, Math.min(100000, Math.round(doctorSr))),
    pharmacyName: clampStr(stock.pharmacyName || '', 160),
    quantities: Object.fromEntries(quantitiesEntries),
    updatedAt: serverTimestamp(),
  };
  if (stock.purchaseRates) {
    payload.purchaseRates = stripUndefinedDeep(stock.purchaseRates);
  }
  if (stock.schemes) {
    payload.schemes = stripUndefinedDeep(stock.schemes);
  }
  if (stock.mrps) {
    payload.mrps = stripUndefinedDeep(stock.mrps);
  }
  if (typeof stock.note === 'string' && stock.note.length > 0) {
    payload.note = clampStr(stock.note, 1000);
  } else if (!isCreate) {
    payload.note = deleteField();
  }
  if (isCreate) {
    payload.ownerId = uid;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildRcpaPayload(
  uid: string,
  auditId: string,
  audit: RcpaAuditRecord,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    doctorSr: Math.max(1, Math.min(100000, Math.round(audit.doctorSr))),
    pharmacyName: clampStr(audit.pharmacyName || '', 160),
    auditDate: clampStr(audit.auditDate || '', 20),
    period: audit.period === 'weekly' ? 'weekly' : 'monthly',
    items: (Array.isArray(audit.items) ? audit.items : [])
      .slice(0, 50)
      .map((item) =>
        stripUndefinedDeep({
          id: clampStr(item.id, 128),
          ...(item.productId ? { productId: clampStr(item.productId, 128) } : {}),
          ownBrandName: clampStr(item.ownBrandName, 120),
          ownRxUnits: Number.isFinite(Number(item.ownRxUnits)) ? Number(item.ownRxUnits) : 0,
          competitorBrandName: clampStr(item.competitorBrandName, 120),
          competitorRxUnits: Number.isFinite(Number(item.competitorRxUnits))
            ? Number(item.competitorRxUnits)
            : 0,
          ...(item.competitorMrp !== undefined && Number.isFinite(Number(item.competitorMrp))
            ? { competitorMrp: Number(item.competitorMrp) }
            : {}),
        })
      ),
    updatedAt: serverTimestamp(),
  };
  if (typeof audit.notes === 'string' && audit.notes.length > 0) {
    payload.notes = clampStr(audit.notes, 1000);
  }
  if (isCreate) {
    payload.ownerId = uid;
    payload.id = auditId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildProductPayload(
  uid: string,
  productId: string,
  product: ProductItem,
  isCreate: boolean
): Record<string, unknown> {
  const threshold = Number.isFinite(Number(product.lowStockThreshold))
    ? Math.max(0, Math.min(10000, Number(product.lowStockThreshold)))
    : 5;
  const payload: Record<string, unknown> = {
    name: clampStr(product.name || 'Product', 120),
    pack: clampStr(product.pack || '', 60),
    lowStockThreshold: threshold,
    updatedAt: serverTimestamp(),
  };
  if (product.brandFamily) {
    payload.brandFamily = clampStr(product.brandFamily, 40);
  }
  if (product.composition) {
    payload.composition = clampStr(product.composition, 300);
  }
  if (product.clinicalTrigger) {
    payload.clinicalTrigger = clampStr(product.clinicalTrigger, 300);
  }
  if (Array.isArray(product.competitors) && product.competitors.length > 0) {
    payload.competitors = product.competitors
      .filter((c) => typeof c === 'string' && c.trim().length > 0)
      .slice(0, 20)
      .map((c) => clampStr(c, 80));
  }
  if (product.defaultPurchaseRate !== undefined && Number.isFinite(Number(product.defaultPurchaseRate))) {
    payload.defaultPurchaseRate = Number(product.defaultPurchaseRate);
  }
  if (product.defaultMrp !== undefined && Number.isFinite(Number(product.defaultMrp))) {
    payload.defaultMrp = Number(product.defaultMrp);
  }
  if (product.defaultScheme) {
    payload.defaultScheme = clampStr(product.defaultScheme, 80);
  }
  if (isCreate) {
    payload.ownerId = uid;
    payload.id = productId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildPlanSetPayload(
  uid: string,
  planSetId: string,
  planSet: WeeklyPlanSet,
  isCreate: boolean
): Record<string, unknown> {
  const cleanSchedules: Record<string, Record<string, unknown>> = {};
  Object.entries(planSet.schedules || {})
    .slice(0, 250)
    .forEach(([srKey, sched]) => {
      if (sched) {
        cleanSchedules[srKey] = sanitizeSchedule(sched);
      }
    });
  const payload: Record<string, unknown> = {
    name: clampStr(planSet.name || 'Saved Plan', 120),
    schedules: cleanSchedules,
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.ownerId = uid;
    payload.id = planSetId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildDocAnalysisPayload(
  uid: string,
  docId: string,
  entry: SavedDocAnalysis,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    fileName: clampStr(entry.fileName || 'document', 180),
    mimeType: clampStr(entry.mimeType || 'application/octet-stream', 120),
    title: clampStr(entry.title || entry.fileName || 'Document Analysis', 180),
    docType: clampStr(entry.docType || 'Document', 80),
    summary: clampStr(entry.summary || '', 3000),
    keyPoints: (Array.isArray(entry.keyPoints) ? entry.keyPoints : [])
      .filter((k) => typeof k === 'string')
      .slice(0, 20)
      .map((k) => clampStr(k, 400)),
    updatedAt: serverTimestamp(),
  };
  if (Array.isArray(entry.actionItems) && entry.actionItems.length > 0) {
    payload.actionItems = entry.actionItems
      .filter((a) => typeof a === 'string')
      .slice(0, 15)
      .map((a) => clampStr(a, 300));
  }
  if (Array.isArray(entry.entities) && entry.entities.length > 0) {
    payload.entities = entry.entities
      .filter((e) => typeof e === 'string')
      .slice(0, 25)
      .map((e) => clampStr(e, 120));
  }
  if (isCreate) {
    payload.ownerId = uid;
    payload.id = docId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

export async function loadCloudWorkspace(uid: string): Promise<CloudLoadResult> {
  const knownIds = emptyKnownIds();
  const baseDoctorsBySr = new Map<number, BaseDoctor>(
    BASE_DOCTORS_DATA.map((d) => [d.sr, d])
  );

  const snapshot: WorkspaceSnapshot = {
    visited: [],
    notes: {},
    customLocations: {},
    schedules: {},
    customDoctors: [],
    mapPins: {},
    products: [],
    pharmacyStocks: {},
    rcpaAudits: [],
    planSets: [],
    activePlanSetId: null,
    docAnalyses: [],
  };

  let hasCloudData = false;

  const workspacePath = `users/${uid}/workspaces/default`;
  try {
    const wsSnap = await getDoc(doc(db, 'users', uid, 'workspaces', 'default'));
    if (wsSnap.exists()) {
      hasCloudData = true;
      knownIds.workspaceExists = true;
      const data = wsSnap.data();
      if (Array.isArray(data.visitedSrs)) {
        snapshot.visited = data.visitedSrs.filter((v): v is number => typeof v === 'number');
      }
      if (typeof data.activePlanSetId === 'string' && data.activePlanSetId.length > 0) {
        snapshot.activePlanSetId = data.activePlanSetId;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, workspacePath);
  }

  const doctorsPath = `users/${uid}/doctors`;
  try {
    const docsSnap = await getDocs(
      query(collection(db, 'users', uid, 'doctors'), where('ownerId', '==', uid), limit(250))
    );
    if (!docsSnap.empty) hasCloudData = true;
    docsSnap.forEach((docSnap) => {
      knownIds.doctorIds.add(docSnap.id);
      const data = docSnap.data();
      const sr = Number(data.sr);
      if (!Number.isInteger(sr) || sr < 1) return;

      if (data.isCustom) {
        snapshot.customDoctors.push({
          sr,
          name: String(data.name || ''),
          location: String(data.location || ''),
          isCustom: true,
        });
      } else {
        const base = baseDoctorsBySr.get(sr);
        if (base && typeof data.location === 'string' && data.location !== base.location) {
          snapshot.customLocations[sr] = data.location;
        }
      }

      if (typeof data.note === 'string' && data.note.trim().length > 0) {
        snapshot.notes[sr] = data.note;
      }
      if (data.schedule && typeof data.schedule === 'object') {
        snapshot.schedules[sr] = data.schedule as DoctorSchedule;
      }
      if (
        typeof data.lat === 'number' &&
        typeof data.lng === 'number' &&
        typeof data.placeId === 'string'
      ) {
        snapshot.mapPins[sr] = {
          doctorSr: sr,
          placeId: data.placeId,
          label: String(data.pinnedLabel || data.name || ''),
          address: String(data.pinnedAddress || data.location || ''),
          lat: data.lat,
          lng: data.lng,
          coordsUpdatedAt: String(data.coordsUpdatedAt || new Date().toISOString()),
        };
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, doctorsPath);
  }

  const stocksPath = `users/${uid}/stocks`;
  try {
    const stocksSnap = await getDocs(
      query(collection(db, 'users', uid, 'stocks'), where('ownerId', '==', uid), limit(250))
    );
    if (!stocksSnap.empty) hasCloudData = true;
    stocksSnap.forEach((docSnap) => {
      knownIds.stockIds.add(docSnap.id);
      const data = docSnap.data();
      const sr = Number(data.doctorSr);
      if (!Number.isInteger(sr) || sr < 1) return;
      const updatedIso =
        data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString();
      snapshot.pharmacyStocks[sr] = {
        pharmacyName: String(data.pharmacyName || ''),
        quantities: (data.quantities as Record<string, number>) || {},
        ...(data.purchaseRates ? { purchaseRates: data.purchaseRates as Record<string, number> } : {}),
        ...(data.schemes ? { schemes: data.schemes as Record<string, string> } : {}),
        ...(data.mrps ? { mrps: data.mrps as Record<string, number> } : {}),
        ...(typeof data.note === 'string' ? { note: data.note } : {}),
        updatedAt: updatedIso,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, stocksPath);
  }

  const rcpaPath = `users/${uid}/rcpaAudits`;
  try {
    const rcpaSnap = await getDocs(
      query(collection(db, 'users', uid, 'rcpaAudits'), where('ownerId', '==', uid), limit(250))
    );
    if (!rcpaSnap.empty) hasCloudData = true;
    rcpaSnap.forEach((docSnap) => {
      knownIds.rcpaIds.add(docSnap.id);
      const data = docSnap.data();
      const createdIso =
        data.createdAt && typeof data.createdAt.toDate === 'function'
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString();
      const updatedIso =
        data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : createdIso;
      snapshot.rcpaAudits.push({
        id: String(data.id || docSnap.id),
        doctorSr: Number(data.doctorSr),
        pharmacyName: String(data.pharmacyName || ''),
        auditDate: String(data.auditDate || ''),
        period: data.period === 'weekly' ? 'weekly' : 'monthly',
        items: Array.isArray(data.items) ? (data.items as RcpaAuditRecord['items']) : [],
        ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
        createdAt: createdIso,
        updatedAt: updatedIso,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, rcpaPath);
  }

  const productsPath = `users/${uid}/products`;
  try {
    const prodSnap = await getDocs(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid), limit(150))
    );
    if (!prodSnap.empty) hasCloudData = true;
    prodSnap.forEach((docSnap) => {
      knownIds.productIds.add(docSnap.id);
      const data = docSnap.data();
      snapshot.products.push({
        id: String(data.id || docSnap.id),
        name: String(data.name || ''),
        pack: String(data.pack || ''),
        lowStockThreshold: Number(data.lowStockThreshold ?? 5),
        ...(data.brandFamily ? { brandFamily: data.brandFamily as ProductItem['brandFamily'] } : {}),
        ...(data.composition ? { composition: String(data.composition) } : {}),
        ...(data.clinicalTrigger ? { clinicalTrigger: String(data.clinicalTrigger) } : {}),
        ...(Array.isArray(data.competitors) ? { competitors: data.competitors as string[] } : {}),
        ...(typeof data.defaultPurchaseRate === 'number'
          ? { defaultPurchaseRate: data.defaultPurchaseRate }
          : {}),
        ...(typeof data.defaultMrp === 'number' ? { defaultMrp: data.defaultMrp } : {}),
        ...(data.defaultScheme ? { defaultScheme: String(data.defaultScheme) } : {}),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, productsPath);
  }

  const planSetsPath = `users/${uid}/planSets`;
  try {
    const planSnap = await getDocs(
      query(collection(db, 'users', uid, 'planSets'), where('ownerId', '==', uid), limit(100))
    );
    if (!planSnap.empty) hasCloudData = true;
    planSnap.forEach((docSnap) => {
      knownIds.planSetIds.add(docSnap.id);
      const data = docSnap.data();
      const createdIso =
        data.createdAt && typeof data.createdAt.toDate === 'function'
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString();
      snapshot.planSets.push({
        id: String(data.id || docSnap.id),
        name: String(data.name || 'Saved Plan'),
        createdAt: createdIso,
        schedules: (data.schedules as Record<number, DoctorSchedule>) || {},
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, planSetsPath);
  }

  const docAnalysesPath = `users/${uid}/docAnalyses`;
  try {
    const daSnap = await getDocs(
      query(collection(db, 'users', uid, 'docAnalyses'), where('ownerId', '==', uid), limit(100))
    );
    if (!daSnap.empty) hasCloudData = true;
    daSnap.forEach((docSnap) => {
      knownIds.docAnalysisIds.add(docSnap.id);
      const data = docSnap.data();
      const analyzedIso =
        data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString();
      snapshot.docAnalyses.push({
        id: String(data.id || docSnap.id),
        fileName: String(data.fileName || ''),
        mimeType: String(data.mimeType || ''),
        title: String(data.title || ''),
        docType: String(data.docType || 'Document'),
        summary: String(data.summary || ''),
        keyPoints: Array.isArray(data.keyPoints) ? (data.keyPoints as string[]) : [],
        actionItems: Array.isArray(data.actionItems) ? (data.actionItems as string[]) : [],
        entities: Array.isArray(data.entities) ? (data.entities as string[]) : [],
        analyzedAt: analyzedIso,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, docAnalysesPath);
  }

  return { hasCloudData, snapshot, knownIds };
}

interface PendingBatchOp {
  type: 'set' | 'update' | 'delete';
  ref: ReturnType<typeof doc>;
  data?: Record<string, unknown>;
}

async function commitInChunks(ops: PendingBatchOp[], pathLabel: string): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set' && op.data) {
        batch.set(op.ref, op.data);
      } else if (op.type === 'update' && op.data) {
        batch.update(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathLabel);
    }
  }
}

export async function syncWorkspaceToCloud(
  uid: string,
  state: WorkspaceSnapshot,
  knownIds: CloudKnownIds
): Promise<CloudKnownIds> {
  const nextKnown: CloudKnownIds = {
    workspaceExists: knownIds.workspaceExists,
    doctorIds: new Set(knownIds.doctorIds),
    stockIds: new Set(knownIds.stockIds),
    rcpaIds: new Set(knownIds.rcpaIds),
    productIds: new Set(knownIds.productIds),
    planSetIds: new Set(knownIds.planSetIds),
    docAnalysisIds: new Set(knownIds.docAnalysisIds),
  };

  const ops: PendingBatchOp[] = [];

  // 1. Workspace summary
  const wsRef = doc(db, 'users', uid, 'workspaces', 'default');
  if (!nextKnown.workspaceExists) {
    ops.push({
      type: 'set',
      ref: wsRef,
      data: buildWorkspacePayload(uid, state.visited, state.activePlanSetId, true),
    });
    nextKnown.workspaceExists = true;
  } else {
    ops.push({
      type: 'update',
      ref: wsRef,
      data: buildWorkspacePayload(uid, state.visited, state.activePlanSetId, false),
    });
  }

  // 2. Modified/custom/noted/scheduled/pinned doctors
  const allDocsMap = new Map<number, BaseDoctor>();
  BASE_DOCTORS_DATA.forEach((d) => {
    const customLoc = state.customLocations[d.sr];
    allDocsMap.set(d.sr, customLoc ? { ...d, location: customLoc } : d);
  });
  state.customDoctors.forEach((d) => allDocsMap.set(d.sr, { ...d, isCustom: true }));

  const activeDoctorSrs = new Set<number>();
  state.customDoctors.forEach((d) => activeDoctorSrs.add(d.sr));
  Object.keys(state.customLocations).forEach((k) => activeDoctorSrs.add(Number(k)));
  Object.keys(state.notes).forEach((k) => {
    if (state.notes[Number(k)]?.trim()) activeDoctorSrs.add(Number(k));
  });
  Object.keys(state.schedules).forEach((k) => activeDoctorSrs.add(Number(k)));
  Object.keys(state.mapPins).forEach((k) => activeDoctorSrs.add(Number(k)));

  const currentDoctorIds = new Set<string>();
  activeDoctorSrs.forEach((sr) => {
    const docInfo = allDocsMap.get(sr);
    if (!docInfo || !Number.isInteger(sr) || sr < 1) return;
    const id = String(sr);
    currentDoctorIds.add(id);
    const ref = doc(db, 'users', uid, 'doctors', id);
    const isNew = !nextKnown.doctorIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildDoctorPayload(
        uid,
        docInfo,
        {
          note: state.notes[sr],
          schedule: state.schedules[sr],
          pin: state.mapPins[sr],
        },
        isNew
      ),
    });
    nextKnown.doctorIds.add(id);
  });
  knownIds.doctorIds.forEach((oldId) => {
    if (!currentDoctorIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'doctors', oldId) });
      nextKnown.doctorIds.delete(oldId);
    }
  });

  // 3. Pharmacy stocks
  const currentStockIds = new Set<string>();
  Object.entries(state.pharmacyStocks).forEach(([srStr, stock]) => {
    const sr = Number(srStr);
    if (!Number.isInteger(sr) || sr < 1 || !stock) return;
    const id = String(sr);
    currentStockIds.add(id);
    const ref = doc(db, 'users', uid, 'stocks', id);
    const isNew = !nextKnown.stockIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildStockPayload(uid, sr, stock, isNew),
    });
    nextKnown.stockIds.add(id);
  });
  knownIds.stockIds.forEach((oldId) => {
    if (!currentStockIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'stocks', oldId) });
      nextKnown.stockIds.delete(oldId);
    }
  });

  // 4. RCPA audits
  const currentRcpaIds = new Set<string>();
  state.rcpaAudits.forEach((audit) => {
    const id = sanitizeDocId(audit.id);
    currentRcpaIds.add(id);
    const ref = doc(db, 'users', uid, 'rcpaAudits', id);
    const isNew = !nextKnown.rcpaIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildRcpaPayload(uid, id, audit, isNew),
    });
    nextKnown.rcpaIds.add(id);
  });
  knownIds.rcpaIds.forEach((oldId) => {
    if (!currentRcpaIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'rcpaAudits', oldId) });
      nextKnown.rcpaIds.delete(oldId);
    }
  });

  // 5. Products
  const currentProductIds = new Set<string>();
  state.products.forEach((product) => {
    const id = sanitizeDocId(product.id);
    currentProductIds.add(id);
    const ref = doc(db, 'users', uid, 'products', id);
    const isNew = !nextKnown.productIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildProductPayload(uid, id, product, isNew),
    });
    nextKnown.productIds.add(id);
  });
  knownIds.productIds.forEach((oldId) => {
    if (!currentProductIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'products', oldId) });
      nextKnown.productIds.delete(oldId);
    }
  });

  // 6. Plan sets
  const currentPlanSetIds = new Set<string>();
  state.planSets.forEach((ps) => {
    const id = sanitizeDocId(ps.id);
    currentPlanSetIds.add(id);
    const ref = doc(db, 'users', uid, 'planSets', id);
    const isNew = !nextKnown.planSetIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildPlanSetPayload(uid, id, ps, isNew),
    });
    nextKnown.planSetIds.add(id);
  });
  knownIds.planSetIds.forEach((oldId) => {
    if (!currentPlanSetIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'planSets', oldId) });
      nextKnown.planSetIds.delete(oldId);
    }
  });

  // 7. Doc analyses
  const currentDocAnalysisIds = new Set<string>();
  state.docAnalyses.forEach((entry) => {
    const id = sanitizeDocId(entry.id);
    currentDocAnalysisIds.add(id);
    const ref = doc(db, 'users', uid, 'docAnalyses', id);
    const isNew = !nextKnown.docAnalysisIds.has(id);
    ops.push({
      type: isNew ? 'set' : 'update',
      ref,
      data: buildDocAnalysisPayload(uid, id, entry, isNew),
    });
    nextKnown.docAnalysisIds.add(id);
  });
  knownIds.docAnalysisIds.forEach((oldId) => {
    if (!currentDocAnalysisIds.has(oldId)) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'docAnalyses', oldId) });
      nextKnown.docAnalysisIds.delete(oldId);
    }
  });

  await commitInChunks(ops, `users/${uid}`);
  return nextKnown;
}

export async function deleteSingleDocAnalysisCloud(uid: string, id: string): Promise<void> {
  const safeId = sanitizeDocId(id);
  const path = `users/${uid}/docAnalyses/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'docAnalyses', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveSingleWorkspaceSummaryCloud(
  uid: string,
  visited: number[],
  activePlanSetId: string | null,
  exists: boolean
): Promise<void> {
  const path = `users/${uid}/workspaces/default`;
  const ref = doc(db, 'users', uid, 'workspaces', 'default');
  try {
    if (!exists) {
      await setDoc(ref, buildWorkspacePayload(uid, visited, activePlanSetId, true));
    } else {
      await updateDoc(ref, buildWorkspacePayload(uid, visited, activePlanSetId, false));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

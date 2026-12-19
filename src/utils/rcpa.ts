import type {
  BaseDoctor,
  DoctorPharmacyStock,
  ProductBrandFamily,
  ProductItem,
  RcpaAuditItem,
  RcpaAuditRecord,
  RcpaPeriod,
} from '../types';
import { inferProductBrandFamily } from './dtf1Logic';
import { parseOptionalPrice, roundCurrency } from './pharmacyStock';

export interface RcpaAuditMetrics {
  totalOwnUnits: number;
  totalCompetitorUnits: number;
  totalMarketUnits: number;
  ownSharePercent: number;
  uniqueCompetitors: string[];
}

export interface TerritoryRcpaSummary {
  totalAudits: number;
  auditedDoctorsCount: number;
  totalOwnUnits: number;
  totalCompetitorUnits: number;
  totalMarketUnits: number;
  overallOwnSharePercent: number;
  latestAuditByDoctor: Record<number, RcpaAuditRecord>;
}

export interface RcpaItemDraft {
  id: string;
  productId?: string;
  ownBrandName: string;
  ownRxUnits: number | string;
  competitorBrandName: string;
  competitorRxUnits: number | string;
  competitorMrp?: number | string;
}

export type ValidateRcpaAuditResult =
  | {
      valid: true;
      doctorSr: number;
      pharmacyName: string;
      auditDate: string;
      period: RcpaPeriod;
      items: RcpaAuditItem[];
      notes?: string;
    }
  | {
      valid: false;
      error: string;
    };

export function validateRcpaAuditInput(input: {
  doctorSr: number | string;
  pharmacyName: string;
  auditDate: string;
  period: RcpaPeriod;
  items: RcpaItemDraft[];
  notes?: string;
}): ValidateRcpaAuditResult {
  const doctorSr = Number(input.doctorSr);
  if (!Number.isInteger(doctorSr) || doctorSr <= 0) {
    return { valid: false, error: 'Please select a valid doctor for the RCPA audit.' };
  }

  const pharmacyName = input.pharmacyName.trim();
  if (!pharmacyName) {
    return { valid: false, error: 'Please enter the attached pharmacy / chemist name.' };
  }

  const auditDate = input.auditDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(auditDate)) {
    return { valid: false, error: 'Please choose a valid RCPA audit date.' };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { valid: false, error: 'Add at least one Own vs Competitor brand comparison row.' };
  }

  const sanitizedItems: RcpaAuditItem[] = [];
  for (let idx = 0; idx < input.items.length; idx += 1) {
    const raw = input.items[idx];
    const ownBrandName = raw.ownBrandName.trim();
    const competitorBrandName = raw.competitorBrandName.trim();

    if (!ownBrandName) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Please select or enter your Own Brand name.`,
      };
    }

    const parsedOwn = Number(raw.ownRxUnits === '' ? 0 : raw.ownRxUnits);
    const parsedComp = Number(raw.competitorRxUnits === '' ? 0 : raw.competitorRxUnits);

    if (!Number.isFinite(parsedOwn) || parsedOwn < 0) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Own Rx units must be 0 or greater.`,
      };
    }
    if (!Number.isFinite(parsedComp) || parsedComp < 0) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Competitor Rx units must be 0 or greater.`,
      };
    }

    const ownRxUnits = Math.floor(parsedOwn);
    const competitorRxUnits = Math.floor(parsedComp);

    if (ownRxUnits === 0 && competitorRxUnits === 0) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Enter Own Rx or Competitor Rx units (greater than 0).`,
      };
    }

    if (competitorRxUnits > 0 && !competitorBrandName) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Enter the Competitor Brand name when Competitor Rx units > 0.`,
      };
    }

    const parsedCompMrp = parseOptionalPrice(raw.competitorMrp);
    if (!parsedCompMrp.valid) {
      return {
        valid: false,
        error: `Row ${idx + 1}: Competitor M.R.P. must be a valid non-negative number.`,
      };
    }

    const cleanItem: RcpaAuditItem = {
      id: raw.id || `rcpa_item_${idx + 1}`,
      ownBrandName,
      ownRxUnits,
      competitorBrandName: competitorBrandName || 'None observed',
      competitorRxUnits,
    };
    if (raw.productId) cleanItem.productId = raw.productId;
    if (parsedCompMrp.value !== undefined) cleanItem.competitorMrp = parsedCompMrp.value;

    sanitizedItems.push(cleanItem);
  }

  const trimmedNotes = input.notes?.trim() || undefined;

  return {
    valid: true,
    doctorSr,
    pharmacyName,
    auditDate,
    period: input.period === 'weekly' ? 'weekly' : 'monthly',
    items: sanitizedItems,
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
  };
}

export function calculateRcpaAuditMetrics(audit: RcpaAuditRecord): RcpaAuditMetrics {
  let totalOwnUnits = 0;
  let totalCompetitorUnits = 0;
  const competitorSet = new Set<string>();

  for (const item of audit.items || []) {
    const own = Math.max(0, Math.floor(Number(item.ownRxUnits) || 0));
    const comp = Math.max(0, Math.floor(Number(item.competitorRxUnits) || 0));
    totalOwnUnits += own;
    totalCompetitorUnits += comp;
    if (comp > 0 && item.competitorBrandName?.trim()) {
      competitorSet.add(item.competitorBrandName.trim());
    }
  }

  const totalMarketUnits = totalOwnUnits + totalCompetitorUnits;
  const ownSharePercent =
    totalMarketUnits > 0
      ? Math.round((totalOwnUnits / totalMarketUnits) * 1000) / 10
      : 0;

  return {
    totalOwnUnits,
    totalCompetitorUnits,
    totalMarketUnits,
    ownSharePercent,
    uniqueCompetitors: [...competitorSet],
  };
}

export function sortRcpaAuditsNewest(audits: RcpaAuditRecord[]): RcpaAuditRecord[] {
  return [...audits].sort((a, b) => {
    const dateDiff = b.auditDate.localeCompare(a.auditDate);
    if (dateDiff !== 0) return dateDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function getTerritoryRcpaSummary(
  audits: RcpaAuditRecord[],
  doctors: BaseDoctor[]
): TerritoryRcpaSummary {
  const validDoctorSrs = new Set(doctors.map((d) => d.sr));
  const sorted = sortRcpaAuditsNewest(audits);
  const latestAuditByDoctor: Record<number, RcpaAuditRecord> = {};

  let totalOwnUnits = 0;
  let totalCompetitorUnits = 0;

  for (const audit of sorted) {
    if (!validDoctorSrs.has(audit.doctorSr)) continue;
    if (!latestAuditByDoctor[audit.doctorSr]) {
      latestAuditByDoctor[audit.doctorSr] = audit;
    }
    const metrics = calculateRcpaAuditMetrics(audit);
    totalOwnUnits += metrics.totalOwnUnits;
    totalCompetitorUnits += metrics.totalCompetitorUnits;
  }

  const totalMarketUnits = totalOwnUnits + totalCompetitorUnits;
  const overallOwnSharePercent =
    totalMarketUnits > 0
      ? Math.round((totalOwnUnits / totalMarketUnits) * 1000) / 10
      : 0;

  return {
    totalAudits: sorted.filter((a) => validDoctorSrs.has(a.doctorSr)).length,
    auditedDoctorsCount: Object.keys(latestAuditByDoctor).length,
    totalOwnUnits,
    totalCompetitorUnits,
    totalMarketUnits,
    overallOwnSharePercent,
    latestAuditByDoctor,
  };
}

export interface RcpaFilterOptions {
  searchQuery: string;
  areaFilter: string;
  periodFilter: 'all' | RcpaPeriod;
}

export function filterRcpaAudits(
  audits: RcpaAuditRecord[],
  doctorsBySr: Record<number, BaseDoctor>,
  options: RcpaFilterOptions
): RcpaAuditRecord[] {
  const query = options.searchQuery.trim().toLowerCase();
  const sorted = sortRcpaAuditsNewest(audits);

  return sorted.filter((audit) => {
    const doc = doctorsBySr[audit.doctorSr];
    if (options.areaFilter !== 'all' && doc?.location !== options.areaFilter) {
      return false;
    }
    if (options.periodFilter !== 'all' && audit.period !== options.periodFilter) {
      return false;
    }
    if (query.length > 0) {
      const matchDoc = doc ? doc.name.toLowerCase().includes(query) : false;
      const matchLoc = doc ? doc.location.toLowerCase().includes(query) : false;
      const matchSr = String(audit.doctorSr) === query || `#${audit.doctorSr}` === query;
      const matchPharm = audit.pharmacyName.toLowerCase().includes(query);
      const matchNotes = (audit.notes || '').toLowerCase().includes(query);
      const matchItems = audit.items.some(
        (it) =>
          it.ownBrandName.toLowerCase().includes(query) ||
          it.competitorBrandName.toLowerCase().includes(query)
      );
      if (!matchDoc && !matchLoc && !matchSr && !matchPharm && !matchNotes && !matchItems) {
        return false;
      }
    }
    return true;
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
}

export function buildRcpaAuditCSV(
  audits: RcpaAuditRecord[],
  doctorsBySr: Record<number, BaseDoctor>
): string {
  const headers = [
    'Audit Date',
    'Sr No',
    'Doctor Name',
    'Location / Area',
    'Pharmacy Name',
    'Audit Period',
    'Own Brand',
    'Own Rx Units',
    'Competitor Brand',
    'Competitor Rx Units',
    'Competitor MRP (INR)',
    'Line Own Share (%)',
    'Audit Notes',
  ];

  const rows: string[] = [];
  for (const audit of sortRcpaAuditsNewest(audits)) {
    const doc = doctorsBySr[audit.doctorSr];
    for (const item of audit.items) {
      const totalLine = item.ownRxUnits + item.competitorRxUnits;
      const share = totalLine > 0 ? Math.round((item.ownRxUnits / totalLine) * 1000) / 10 : 0;
      rows.push(
        [
          escapeCsvCell(audit.auditDate),
          audit.doctorSr,
          escapeCsvCell(doc ? `DR. ${doc.name}` : `Doctor #${audit.doctorSr}`),
          escapeCsvCell(doc?.location || ''),
          escapeCsvCell(audit.pharmacyName),
          escapeCsvCell(audit.period === 'weekly' ? 'Weekly' : 'Monthly'),
          escapeCsvCell(item.ownBrandName),
          item.ownRxUnits,
          escapeCsvCell(item.competitorBrandName),
          item.competitorRxUnits,
          typeof item.competitorMrp === 'number' ? roundCurrency(item.competitorMrp) : '',
          share,
          escapeCsvCell(audit.notes || ''),
        ].join(',')
      );
    }
  }

  return [headers.map((h) => escapeCsvCell(h)).join(','), ...rows].join('\n');
}

export interface RcpaBrandFamilySummary {
  family: ProductBrandFamily;
  lineCount: number;
  totalOwnUnits: number;
  totalCompetitorUnits: number;
  ownSharePercent: number;
}

export function getRcpaBrandFamilySummary(
  audits: RcpaAuditRecord[],
  products: ProductItem[]
): RcpaBrandFamilySummary[] {
  const productById = new Map<string, ProductItem>();
  for (const p of products) productById.set(p.id, p);

  const buckets: Record<ProductBrandFamily, RcpaBrandFamilySummary> = {
    Vildapride: { family: 'Vildapride', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
    Empapro: { family: 'Empapro', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
    'Diapride-MS': { family: 'Diapride-MS', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
    'Diapride-M': { family: 'Diapride-M', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
    Meconerv: { family: 'Meconerv', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
    Other: { family: 'Other', lineCount: 0, totalOwnUnits: 0, totalCompetitorUnits: 0, ownSharePercent: 0 },
  };

  for (const audit of audits) {
    for (const item of audit.items || []) {
      const matchedProduct = item.productId ? productById.get(item.productId) : undefined;
      const family = inferProductBrandFamily(matchedProduct || item.ownBrandName);
      const bucket = buckets[family];
      bucket.lineCount += 1;
      bucket.totalOwnUnits += Math.max(0, Math.floor(Number(item.ownRxUnits) || 0));
      bucket.totalCompetitorUnits += Math.max(
        0,
        Math.floor(Number(item.competitorRxUnits) || 0)
      );
    }
  }

  const order: ProductBrandFamily[] = [
    'Vildapride',
    'Empapro',
    'Diapride-MS',
    'Diapride-M',
    'Meconerv',
    'Other',
  ];

  return order
    .map((fam) => {
      const b = buckets[fam];
      const total = b.totalOwnUnits + b.totalCompetitorUnits;
      return {
        ...b,
        ownSharePercent: total > 0 ? Math.round((b.totalOwnUnits / total) * 1000) / 10 : 0,
      };
    })
    .filter((b) => b.lineCount > 0);
}

export function buildRcpaQuickDraftFromStock(
  stockRecord: DoctorPharmacyStock | undefined,
  products: ProductItem[]
): RcpaItemDraft[] {
  if (!stockRecord) return [];
  const stockedProducts = products.filter((p) => {
    const qty = stockRecord.quantities?.[p.id];
    const rate = stockRecord.purchaseRates?.[p.id];
    const scheme = stockRecord.schemes?.[p.id];
    const mrp = stockRecord.mrps?.[p.id];
    return (
      (typeof qty === 'number' && Number.isFinite(qty)) ||
      (typeof rate === 'number' && Number.isFinite(rate)) ||
      (typeof mrp === 'number' && Number.isFinite(mrp)) ||
      Boolean(scheme?.trim())
    );
  });

  return stockedProducts.map((p, idx) => ({
    id: `rcpa_stock_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    productId: p.id,
    ownBrandName: p.name,
    ownRxUnits:
      typeof stockRecord.quantities?.[p.id] === 'number'
        ? String(Math.max(0, Math.floor(stockRecord.quantities[p.id])))
        : '',
    competitorBrandName: p.competitors?.[0] || '',
    competitorRxUnits: '',
    competitorMrp: '',
  }));
}

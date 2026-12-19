import type {
  BaseDoctor,
  DoctorPharmacyStock,
  ProductBrandFamily,
  ProductItem,
  StockFilterValue,
  StockStatus,
} from '../types';
import { inferProductBrandFamily } from './dtf1Logic';

export interface DoctorStockSummary {
  hasRecord: boolean;
  totalUnits: number;
  trackedProductsCount: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  needsRestock: boolean;
  totalPurchaseValue: number;
  totalMrpValue: number;
  pricedProductsCount: number;
  schemedProductsCount: number;
}

export interface ProductTerritoryStat {
  productId: string;
  totalUnits: number;
  pharmaciesStocked: number;
  lowCount: number;
  outCount: number;
  totalPurchaseValue: number;
}

export interface TerritoryStockSummary {
  totalPharmaciesTracked: number;
  totalPharmaciesNeedingRestock: number;
  totalLowAlerts: number;
  totalOutAlerts: number;
  totalUnitsAcrossTerritory: number;
  totalPurchaseValueAcrossTerritory: number;
  totalMrpValueAcrossTerritory: number;
  productStats: Record<string, ProductTerritoryStat>;
}

export function normalizeProductName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatCurrencyINR(value: number): string {
  const safe = roundCurrency(Math.max(0, value));
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function parseOptionalPrice(
  raw: number | string | undefined
): { valid: true; value?: number } | { valid: false } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: undefined };
  }
  const str = String(raw).trim();
  if (str === '') {
    return { valid: true, value: undefined };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false };
  }
  return { valid: true, value: roundCurrency(num) };
}

export type ValidateProductResult =
  | {
      valid: true;
      normalizedName: string;
      pack: string;
      lowStockThreshold: number;
      brandFamily?: ProductBrandFamily;
      composition?: string;
      clinicalTrigger?: string;
      defaultPurchaseRate?: number;
      defaultMrp?: number;
      defaultScheme?: string;
    }
  | {
      valid: false;
      error: string;
    };

export function validateProductInput(
  existingProducts: ProductItem[],
  input: {
    name: string;
    pack: string;
    lowStockThreshold: number | string;
    brandFamily?: ProductBrandFamily;
    composition?: string;
    clinicalTrigger?: string;
    defaultPurchaseRate?: number | string;
    defaultMrp?: number | string;
    defaultScheme?: string;
  },
  excludeProductId?: string
): ValidateProductResult {
  const normalizedName = normalizeProductName(input.name);
  if (!normalizedName) {
    return { valid: false, error: 'Please enter a product name.' };
  }

  const hasDuplicate = existingProducts.some(
    (p) => p.id !== excludeProductId && normalizeProductName(p.name) === normalizedName
  );
  if (hasDuplicate) {
    return {
      valid: false,
      error: `"${normalizedName}" already exists in your product catalog.`,
    };
  }

  const parsedThreshold = Number(input.lowStockThreshold);
  const lowStockThreshold = Number.isFinite(parsedThreshold)
    ? Math.max(0, Math.floor(parsedThreshold))
    : 0;

  const parsedRate = parseOptionalPrice(input.defaultPurchaseRate);
  if (!parsedRate.valid) {
    return { valid: false, error: 'Default Purchase Rate must be a valid non-negative number.' };
  }

  const parsedMrp = parseOptionalPrice(input.defaultMrp);
  if (!parsedMrp.valid) {
    return { valid: false, error: 'Default M.R.P. must be a valid non-negative number.' };
  }

  const trimmedScheme = input.defaultScheme?.trim() || undefined;
  const trimmedComposition = input.composition?.trim() || undefined;
  const trimmedTrigger = input.clinicalTrigger?.trim() || undefined;

  const result: ValidateProductResult = {
    valid: true,
    normalizedName,
    pack: input.pack.trim() || 'Unit',
    lowStockThreshold,
  };

  if (input.brandFamily) result.brandFamily = input.brandFamily;
  if (trimmedComposition) result.composition = trimmedComposition;
  if (trimmedTrigger) result.clinicalTrigger = trimmedTrigger;
  if (parsedRate.value !== undefined) result.defaultPurchaseRate = parsedRate.value;
  if (parsedMrp.value !== undefined) result.defaultMrp = parsedMrp.value;
  if (trimmedScheme) result.defaultScheme = trimmedScheme;

  return result;
}

export function getProductStockStatus(qty: number, threshold: number): StockStatus {
  const safeQty = Math.max(0, Number.isFinite(qty) ? qty : 0);
  const safeThreshold = Math.max(0, Number.isFinite(threshold) ? threshold : 0);
  if (safeQty <= 0) return 'out_of_stock';
  if (safeQty <= safeThreshold) return 'low_stock';
  return 'in_stock';
}

export function getStockStatusLabel(status: StockStatus): string {
  if (status === 'out_of_stock') return 'Out of Stock';
  if (status === 'low_stock') return 'Low Stock';
  return 'In Stock';
}

export function hasPharmacyStockRecord(
  record: DoctorPharmacyStock | undefined,
  products: ProductItem[]
): boolean {
  if (!record) return false;
  if (record.pharmacyName && record.pharmacyName.trim().length > 0) return true;
  if (record.note && record.note.trim().length > 0) return true;
  for (const p of products) {
    const qty = record.quantities?.[p.id];
    if (typeof qty === 'number' && Number.isFinite(qty)) {
      return true;
    }
    const rate = record.purchaseRates?.[p.id];
    if (typeof rate === 'number' && Number.isFinite(rate)) {
      return true;
    }
    const mrp = record.mrps?.[p.id];
    if (typeof mrp === 'number' && Number.isFinite(mrp)) {
      return true;
    }
    const scheme = record.schemes?.[p.id];
    if (typeof scheme === 'string' && scheme.trim().length > 0) {
      return true;
    }
  }
  return false;
}

export function getDoctorStockSummary(
  record: DoctorPharmacyStock | undefined,
  products: ProductItem[]
): DoctorStockSummary {
  if (!record) {
    return {
      hasRecord: false,
      totalUnits: 0,
      trackedProductsCount: 0,
      inStockCount: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
      needsRestock: false,
      totalPurchaseValue: 0,
      totalMrpValue: 0,
      pricedProductsCount: 0,
      schemedProductsCount: 0,
    };
  }

  let totalUnits = 0;
  let trackedProductsCount = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let totalPurchaseValue = 0;
  let totalMrpValue = 0;
  let pricedProductsCount = 0;
  let schemedProductsCount = 0;

  for (const product of products) {
    const rawRate = record.purchaseRates?.[product.id];
    const hasCustomRate = typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0;
    const rawMrp = record.mrps?.[product.id];
    const hasCustomMrp = typeof rawMrp === 'number' && Number.isFinite(rawMrp) && rawMrp >= 0;
    const rawScheme = record.schemes?.[product.id];
    const hasCustomScheme = typeof rawScheme === 'string' && rawScheme.trim().length > 0;

    if (hasCustomRate || hasCustomMrp) {
      pricedProductsCount += 1;
    }
    if (hasCustomScheme) {
      schemedProductsCount += 1;
    }

    const rawQty = record.quantities?.[product.id];
    if (typeof rawQty !== 'number' || !Number.isFinite(rawQty)) continue;
    const qty = Math.max(0, Math.floor(rawQty));
    trackedProductsCount += 1;
    totalUnits += qty;

    const effectiveRate = hasCustomRate ? rawRate : product.defaultPurchaseRate;
    if (typeof effectiveRate === 'number' && Number.isFinite(effectiveRate) && effectiveRate >= 0) {
      totalPurchaseValue += qty * effectiveRate;
    }

    const effectiveMrp = hasCustomMrp ? rawMrp : product.defaultMrp;
    if (typeof effectiveMrp === 'number' && Number.isFinite(effectiveMrp) && effectiveMrp >= 0) {
      totalMrpValue += qty * effectiveMrp;
    }

    const status = getProductStockStatus(qty, product.lowStockThreshold);
    if (status === 'out_of_stock') {
      outOfStockCount += 1;
    } else if (status === 'low_stock') {
      lowStockCount += 1;
    } else {
      inStockCount += 1;
    }
  }

  const hasRecord =
    trackedProductsCount > 0 ||
    pricedProductsCount > 0 ||
    schemedProductsCount > 0 ||
    Boolean(record.pharmacyName?.trim()) ||
    Boolean(record.note?.trim());

  return {
    hasRecord,
    totalUnits,
    trackedProductsCount,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    needsRestock: lowStockCount > 0 || outOfStockCount > 0,
    totalPurchaseValue: roundCurrency(totalPurchaseValue),
    totalMrpValue: roundCurrency(totalMrpValue),
    pricedProductsCount,
    schemedProductsCount,
  };
}

export function getTerritoryStockSummary(
  doctors: BaseDoctor[],
  pharmacyStocks: Record<number, DoctorPharmacyStock>,
  products: ProductItem[]
): TerritoryStockSummary {
  const productStats: Record<string, ProductTerritoryStat> = {};
  for (const p of products) {
    productStats[p.id] = {
      productId: p.id,
      totalUnits: 0,
      pharmaciesStocked: 0,
      lowCount: 0,
      outCount: 0,
      totalPurchaseValue: 0,
    };
  }

  let totalPharmaciesTracked = 0;
  let totalPharmaciesNeedingRestock = 0;
  let totalLowAlerts = 0;
  let totalOutAlerts = 0;
  let totalUnitsAcrossTerritory = 0;
  let totalPurchaseValueAcrossTerritory = 0;
  let totalMrpValueAcrossTerritory = 0;

  for (const doc of doctors) {
    const record = pharmacyStocks[doc.sr];
    const summary = getDoctorStockSummary(record, products);
    if (!summary.hasRecord) continue;

    totalPharmaciesTracked += 1;
    totalUnitsAcrossTerritory += summary.totalUnits;
    totalPurchaseValueAcrossTerritory += summary.totalPurchaseValue;
    totalMrpValueAcrossTerritory += summary.totalMrpValue;
    totalLowAlerts += summary.lowStockCount;
    totalOutAlerts += summary.outOfStockCount;
    if (summary.needsRestock) {
      totalPharmaciesNeedingRestock += 1;
    }

    for (const p of products) {
      const rawQty = record?.quantities?.[p.id];
      if (typeof rawQty !== 'number' || !Number.isFinite(rawQty)) continue;
      const qty = Math.max(0, Math.floor(rawQty));
      const stat = productStats[p.id];
      stat.totalUnits += qty;
      if (qty > 0) {
        stat.pharmaciesStocked += 1;
      }
      const rawRate = record?.purchaseRates?.[p.id];
      const effectiveRate =
        typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate >= 0
          ? rawRate
          : p.defaultPurchaseRate;
      if (typeof effectiveRate === 'number' && Number.isFinite(effectiveRate) && effectiveRate >= 0) {
        stat.totalPurchaseValue = roundCurrency(stat.totalPurchaseValue + qty * effectiveRate);
      }
      const status = getProductStockStatus(qty, p.lowStockThreshold);
      if (status === 'low_stock') stat.lowCount += 1;
      if (status === 'out_of_stock') stat.outCount += 1;
    }
  }

  return {
    totalPharmaciesTracked,
    totalPharmaciesNeedingRestock,
    totalLowAlerts,
    totalOutAlerts,
    totalUnitsAcrossTerritory,
    totalPurchaseValueAcrossTerritory: roundCurrency(totalPurchaseValueAcrossTerritory),
    totalMrpValueAcrossTerritory: roundCurrency(totalMrpValueAcrossTerritory),
    productStats,
  };
}

export interface BrandFamilyTerritoryStat {
  family: ProductBrandFamily;
  skuCount: number;
  totalUnits: number;
  totalPurchaseValue: number;
  alertCount: number;
}

export function getTerritoryBrandFamilyStats(
  doctors: BaseDoctor[],
  pharmacyStocks: Record<number, DoctorPharmacyStock>,
  products: ProductItem[]
): BrandFamilyTerritoryStat[] {
  const summary = getTerritoryStockSummary(doctors, pharmacyStocks, products);
  const order: ProductBrandFamily[] = [
    'Vildapride',
    'Empapro',
    'Diapride-MS',
    'Diapride-M',
    'Meconerv',
    'Other',
  ];

  const buckets: Record<ProductBrandFamily, BrandFamilyTerritoryStat> = {
    Vildapride: { family: 'Vildapride', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
    Empapro: { family: 'Empapro', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
    'Diapride-MS': { family: 'Diapride-MS', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
    'Diapride-M': { family: 'Diapride-M', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
    Meconerv: { family: 'Meconerv', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
    Other: { family: 'Other', skuCount: 0, totalUnits: 0, totalPurchaseValue: 0, alertCount: 0 },
  };

  for (const prod of products) {
    const family = inferProductBrandFamily(prod);
    const stat = summary.productStats[prod.id];
    const bucket = buckets[family];
    bucket.skuCount += 1;
    if (stat) {
      bucket.totalUnits += stat.totalUnits;
      bucket.totalPurchaseValue = roundCurrency(bucket.totalPurchaseValue + stat.totalPurchaseValue);
      bucket.alertCount += stat.lowCount + stat.outCount;
    }
  }

  return order
    .map((fam) => buckets[fam])
    .filter((b) => b.skuCount > 0);
}

export interface StockFilterOptions {
  searchQuery: string;
  areaFilter: string;
  stockFilter: StockFilterValue;
  productFilter: string;
}

export function filterDoctorsForStockView(
  doctors: BaseDoctor[],
  pharmacyStocks: Record<number, DoctorPharmacyStock>,
  products: ProductItem[],
  options: StockFilterOptions
): BaseDoctor[] {
  const query = options.searchQuery.trim().toLowerCase();

  return doctors.filter((doc) => {
    if (options.areaFilter !== 'all' && doc.location !== options.areaFilter) {
      return false;
    }

    const record = pharmacyStocks[doc.sr];
    const summary = getDoctorStockSummary(record, products);

    if (options.stockFilter === 'tracked' && !summary.hasRecord) return false;
    if (options.stockFilter === 'untracked' && summary.hasRecord) return false;
    if (options.stockFilter === 'needs_restock' && !summary.needsRestock) return false;

    if (options.productFilter !== 'all') {
      const qty = record?.quantities?.[options.productFilter];
      const rate = record?.purchaseRates?.[options.productFilter];
      const mrp = record?.mrps?.[options.productFilter];
      const scheme = record?.schemes?.[options.productFilter];
      const hasProductEntry =
        (typeof qty === 'number' && Number.isFinite(qty)) ||
        (typeof rate === 'number' && Number.isFinite(rate)) ||
        (typeof mrp === 'number' && Number.isFinite(mrp)) ||
        (typeof scheme === 'string' && scheme.trim().length > 0);
      if (!hasProductEntry) {
        return false;
      }
    }

    if (query.length > 0) {
      const matchName = doc.name.toLowerCase().includes(query);
      const matchLoc = doc.location.toLowerCase().includes(query);
      const matchSr = String(doc.sr) === query || `#${doc.sr}` === query;
      const matchPharmacy = (record?.pharmacyName || '').toLowerCase().includes(query);
      const matchNote = (record?.note || '').toLowerCase().includes(query);
      const matchScheme = products.some((p) =>
        (record?.schemes?.[p.id] || '').toLowerCase().includes(query)
      );
      if (!matchName && !matchLoc && !matchSr && !matchPharmacy && !matchNote && !matchScheme) {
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

export function buildPharmacyStockCSV(
  doctors: BaseDoctor[],
  pharmacyStocks: Record<number, DoctorPharmacyStock>,
  products: ProductItem[]
): string {
  const productHeaders: string[] = [];
  for (const p of products) {
    const label = p.pack ? `${p.name} (${p.pack})` : p.name;
    productHeaders.push(label);
    productHeaders.push(`${p.name} Purchase Rate (INR)`);
    productHeaders.push(`${p.name} Scheme`);
    productHeaders.push(`${p.name} MRP (INR)`);
  }

  const headers = [
    'Sr No',
    'Doctor Name',
    'Location / Area',
    'Pharmacy Name',
    ...productHeaders,
    'Total Units',
    'Total Purchase Value (INR)',
    'Total MRP Value (INR)',
    'Low / Out Alerts',
    'Last Updated',
    'Pharmacy Note',
  ];

  const rows = doctors.map((doc) => {
    const record = pharmacyStocks[doc.sr];
    const summary = getDoctorStockSummary(record, products);
    const productCells: (string | number)[] = [];
    for (const p of products) {
      const qty = record?.quantities?.[p.id];
      const rate = record?.purchaseRates?.[p.id] ?? p.defaultPurchaseRate;
      const scheme = record?.schemes?.[p.id] ?? p.defaultScheme ?? '';
      const mrp = record?.mrps?.[p.id] ?? p.defaultMrp;
      productCells.push(
        typeof qty === 'number' && Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : ''
      );
      productCells.push(
        typeof rate === 'number' && Number.isFinite(rate) ? roundCurrency(rate) : ''
      );
      productCells.push(escapeCsvCell(scheme));
      productCells.push(
        typeof mrp === 'number' && Number.isFinite(mrp) ? roundCurrency(mrp) : ''
      );
    }

    const alertsCount = summary.lowStockCount + summary.outOfStockCount;
    const updatedLabel = record?.updatedAt
      ? new Date(record.updatedAt).toLocaleDateString('en-IN')
      : '';

    return [
      doc.sr,
      escapeCsvCell(`DR. ${doc.name}`),
      escapeCsvCell(doc.location),
      escapeCsvCell(record?.pharmacyName || ''),
      ...productCells,
      summary.hasRecord ? summary.totalUnits : '',
      summary.totalPurchaseValue > 0 ? summary.totalPurchaseValue : '',
      summary.totalMrpValue > 0 ? summary.totalMrpValue : '',
      summary.hasRecord ? alertsCount : '',
      escapeCsvCell(updatedLabel),
      escapeCsvCell(record?.note || ''),
    ].join(',');
  });

  return [headers.map((h) => escapeCsvCell(h)).join(','), ...rows].join('\n');
}

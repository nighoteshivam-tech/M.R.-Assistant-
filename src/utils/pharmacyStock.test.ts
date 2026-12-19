import test from 'node:test';
import assert from 'node:assert/strict';
import type { BaseDoctor, DoctorPharmacyStock, ProductItem } from '../types';
import {
  buildPharmacyStockCSV,
  filterDoctorsForStockView,
  formatCurrencyINR,
  getDoctorStockSummary,
  getProductStockStatus,
  getStockStatusLabel,
  getTerritoryStockSummary,
  hasPharmacyStockRecord,
  normalizeProductName,
  validateProductInput,
} from './pharmacyStock';

const SAMPLE_PRODUCTS: ProductItem[] = [
  { id: 'p1', name: 'DAPA 10', pack: '10s Strip', lowStockThreshold: 5, defaultPurchaseRate: 110, defaultMrp: 150, defaultScheme: '10+1' },
  { id: 'p2', name: 'SITA MET', pack: '10s Strip', lowStockThreshold: 3 },
  { id: 'p3', name: 'GLIM 2', pack: '15s Strip', lowStockThreshold: 4 },
];

const SAMPLE_DOCTORS: BaseDoctor[] = [
  { sr: 1, name: 'AAESHAN SHAIKH', location: 'SHAHGANJ' },
  { sr: 2, name: 'ABHAY POHEKAR', location: 'CIDCO' },
  { sr: 3, name: 'AJAY ROTE', location: 'HEDGEWAR' },
];

test('normalizeProductName trims, collapses spaces, and uppercases', () => {
  assert.equal(normalizeProductName('  glimepiride   2mg '), 'GLIMEPIRIDE 2MG');
});

test('formatCurrencyINR formats integer and decimal rupees cleanly', () => {
  assert.equal(formatCurrencyINR(1250), '₹1,250');
  assert.equal(formatCurrencyINR(112.5), '₹112.50');
});

test('getProductStockStatus classifies out_of_stock, low_stock, and in_stock', () => {
  assert.equal(getProductStockStatus(0, 5), 'out_of_stock');
  assert.equal(getProductStockStatus(-2, 5), 'out_of_stock');
  assert.equal(getProductStockStatus(5, 5), 'low_stock');
  assert.equal(getProductStockStatus(1, 5), 'low_stock');
  assert.equal(getProductStockStatus(6, 5), 'in_stock');

  assert.equal(getStockStatusLabel('out_of_stock'), 'Out of Stock');
  assert.equal(getStockStatusLabel('low_stock'), 'Low Stock');
  assert.equal(getStockStatusLabel('in_stock'), 'In Stock');
});

test('getDoctorStockSummary calculates totals, alerts, pricing, schemes, and ignores deleted products', () => {
  const stocks: DoctorPharmacyStock = {
    pharmacyName: 'Al-Shifa Medical',
    quantities: {
      p1: 0, // out_of_stock
      p2: 3, // low_stock (<= 3)
      p3: 12, // in_stock (> 4)
      deleted_prod: 99,
    },
    purchaseRates: {
      p2: 100.5,
      p3: 50,
    },
    mrps: {
      p2: 140,
      p3: 75,
    },
    schemes: {
      p2: '10+1',
      p3: '10% Off',
      deleted_prod: '10+2',
    },
    updatedAt: '2026-12-13T10:00:00.000Z',
    note: 'Order placed',
  };

  assert.equal(hasPharmacyStockRecord(stocks, SAMPLE_PRODUCTS), true);
  assert.equal(hasPharmacyStockRecord(undefined, SAMPLE_PRODUCTS), false);

  const summary = getDoctorStockSummary(stocks, SAMPLE_PRODUCTS);
  assert.deepEqual(summary, {
    hasRecord: true,
    totalUnits: 15,
    trackedProductsCount: 3,
    inStockCount: 1,
    lowStockCount: 1,
    outOfStockCount: 1,
    needsRestock: true,
    totalPurchaseValue: 901.5, // 0*110 + 3*100.5 + 12*50
    totalMrpValue: 1320, // 0*150 + 3*140 + 12*75
    pricedProductsCount: 2,
    schemedProductsCount: 2,
  });
});

test('hasPharmacyStockRecord detects rates, schemes, or MRPs even without quantities or pharmacy name', () => {
  const rateOnlyRecord: DoctorPharmacyStock = {
    pharmacyName: '',
    quantities: {},
    purchaseRates: { p2: 118.25 },
    updatedAt: '2026-12-13T10:00:00.000Z',
  };
  assert.equal(hasPharmacyStockRecord(rateOnlyRecord, SAMPLE_PRODUCTS), true);

  const schemeOnlyRecord: DoctorPharmacyStock = {
    pharmacyName: '',
    quantities: {},
    schemes: { p1: '10+2' },
    updatedAt: '2026-12-13T10:00:00.000Z',
  };
  assert.equal(hasPharmacyStockRecord(schemeOnlyRecord, SAMPLE_PRODUCTS), true);
});

test('getTerritoryStockSummary aggregates territory units, alerts, and purchase/MRP values', () => {
  const stocksMap: Record<number, DoctorPharmacyStock> = {
    1: {
      pharmacyName: 'Al-Shifa Medical',
      quantities: { p1: 0, p2: 10 },
      purchaseRates: { p2: 95 },
      mrps: { p2: 130 },
      updatedAt: '2026-12-13T10:00:00.000Z',
    },
    2: {
      pharmacyName: 'Cidco Medico',
      quantities: { p1: 12, p2: 2, p3: 8 },
      purchaseRates: { p1: 112.5, p2: 95, p3: 40 },
      mrps: { p1: 150, p2: 130, p3: 60 },
      updatedAt: '2026-12-13T11:00:00.000Z',
    },
  };

  const territory = getTerritoryStockSummary(SAMPLE_DOCTORS, stocksMap, SAMPLE_PRODUCTS);
  assert.equal(territory.totalPharmaciesTracked, 2);
  assert.equal(territory.totalPharmaciesNeedingRestock, 2);
  assert.equal(territory.totalLowAlerts, 1);
  assert.equal(territory.totalOutAlerts, 1);
  assert.equal(territory.totalUnitsAcrossTerritory, 32);
  // Doc1: 10*95 = 950; Doc2: 12*112.5 + 2*95 + 8*40 = 1350 + 190 + 320 = 1860; total = 2810
  assert.equal(territory.totalPurchaseValueAcrossTerritory, 2810);

  assert.equal(territory.productStats.p1.totalUnits, 12);
  assert.equal(territory.productStats.p1.totalPurchaseValue, 1350);
  assert.equal(territory.productStats.p1.pharmaciesStocked, 1);
  assert.equal(territory.productStats.p1.outCount, 1);
  assert.equal(territory.productStats.p2.lowCount, 1);
  assert.equal(territory.productStats.p3.totalUnits, 8);
});

test('filterDoctorsForStockView supports search by scheme, pharmacy, area, and stock status', () => {
  const stocksMap: Record<number, DoctorPharmacyStock> = {
    1: {
      pharmacyName: 'Al-Shifa Medical',
      quantities: { p1: 0, p2: 10 },
      schemes: { p2: '10+2' },
      updatedAt: '2026-12-13T10:00:00.000Z',
    },
    2: {
      pharmacyName: 'Cidco Medico',
      quantities: { p1: 12, p2: 8 },
      schemes: { p1: '5% Off' },
      updatedAt: '2026-12-13T11:00:00.000Z',
    },
  };

  const restockOnly = filterDoctorsForStockView(SAMPLE_DOCTORS, stocksMap, SAMPLE_PRODUCTS, {
    searchQuery: '',
    areaFilter: 'all',
    stockFilter: 'needs_restock',
    productFilter: 'all',
  });
  assert.deepEqual(
    restockOnly.map((d) => d.sr),
    [1]
  );

  const byScheme = filterDoctorsForStockView(SAMPLE_DOCTORS, stocksMap, SAMPLE_PRODUCTS, {
    searchQuery: '10+2',
    areaFilter: 'all',
    stockFilter: 'all',
    productFilter: 'all',
  });
  assert.deepEqual(
    byScheme.map((d) => d.sr),
    [1]
  );

  const byPharmacyName = filterDoctorsForStockView(SAMPLE_DOCTORS, stocksMap, SAMPLE_PRODUCTS, {
    searchQuery: 'medico',
    areaFilter: 'all',
    stockFilter: 'all',
    productFilter: 'all',
  });
  assert.deepEqual(
    byPharmacyName.map((d) => d.sr),
    [2]
  );
});

test('buildPharmacyStockCSV includes quantities, purchase rates, schemes, MRP, and stock totals', () => {
  const stocksMap: Record<number, DoctorPharmacyStock> = {
    1: {
      pharmacyName: 'Al-Shifa Medical',
      quantities: { p1: 4, p2: 10 },
      purchaseRates: { p1: 112.5, p2: 95 },
      schemes: { p1: '10+1', p2: '10+2' },
      mrps: { p1: 150, p2: 130 },
      updatedAt: '2026-12-13T10:00:00.000Z',
      note: 'Restock Monday',
    },
  };

  const csv = buildPharmacyStockCSV(SAMPLE_DOCTORS.slice(0, 2), stocksMap, SAMPLE_PRODUCTS);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /"DAPA 10 \(10s Strip\)"/);
  assert.match(lines[0], /"DAPA 10 Purchase Rate \(INR\)"/);
  assert.match(lines[0], /"DAPA 10 Scheme"/);
  assert.match(lines[0], /"DAPA 10 MRP \(INR\)"/);
  assert.match(lines[1], /"DR\. AAESHAN SHAIKH"/);
  assert.match(lines[1], /"Al-Shifa Medical"/);
  assert.match(lines[1], /112\.5/);
  assert.match(lines[1], /"10\+1"/);
  assert.match(lines[1], /1400/); // 4*112.5 + 10*95 = 450 + 950 = 1400
});

test('validateProductInput validates names, thresholds, and optional default rates/MRP/scheme', () => {
  const emptyRes = validateProductInput(SAMPLE_PRODUCTS, {
    name: '   ',
    pack: '10s Strip',
    lowStockThreshold: 5,
  });
  assert.equal(emptyRes.valid, false);

  const badRateRes = validateProductInput(SAMPLE_PRODUCTS, {
    name: 'GLIMETAB M2',
    pack: '10s Strip',
    lowStockThreshold: 5,
    defaultPurchaseRate: '-10',
  });
  assert.equal(badRateRes.valid, false);

  const validCreate = validateProductInput(SAMPLE_PRODUCTS, {
    name: '  glimetab   m2 ',
    pack: '',
    lowStockThreshold: '7',
    defaultPurchaseRate: '115.5',
    defaultMrp: '160',
    defaultScheme: ' 10+1 ',
  });
  assert.deepEqual(validCreate, {
    valid: true,
    normalizedName: 'GLIMETAB M2',
    pack: 'Unit',
    lowStockThreshold: 7,
    defaultPurchaseRate: 115.5,
    defaultMrp: 160,
    defaultScheme: '10+1',
  });

  const validSelfEdit = validateProductInput(
    SAMPLE_PRODUCTS,
    {
      name: 'dapa 10',
      pack: '15s Strip',
      lowStockThreshold: 8,
    },
    'p1'
  );
  assert.deepEqual(validSelfEdit, {
    valid: true,
    normalizedName: 'DAPA 10',
    pack: '15s Strip',
    lowStockThreshold: 8,
  });
});

test('getTerritoryBrandFamilyStats groups stock units and alerts by DTF 1 brand family', async () => {
  const { getTerritoryBrandFamilyStats } = await import('./pharmacyStock');
  const dtfProducts: ProductItem[] = [
    {
      id: 'v1',
      name: 'VILDAPRIDE-M 500',
      pack: '15s Strip',
      lowStockThreshold: 5,
      brandFamily: 'Vildapride',
      defaultPurchaseRate: 100,
    },
    {
      id: 'e1',
      name: 'EMPAPRO-L 10/5',
      pack: '10s Strip',
      lowStockThreshold: 5,
      brandFamily: 'Empapro',
      defaultPurchaseRate: 200,
    },
  ];
  const stocksMap: Record<number, DoctorPharmacyStock> = {
    1: {
      pharmacyName: 'Al-Shifa Medical',
      quantities: { v1: 10, e1: 2 },
      updatedAt: '2026-12-15T09:00:00.000Z',
    },
  };
  const stats = getTerritoryBrandFamilyStats(SAMPLE_DOCTORS, stocksMap, dtfProducts);
  assert.equal(stats.length, 2);
  assert.deepEqual(
    stats.map((s) => ({ family: s.family, units: s.totalUnits, alerts: s.alertCount })),
    [
      { family: 'Vildapride', units: 10, alerts: 0 },
      { family: 'Empapro', units: 2, alerts: 1 },
    ]
  );
});

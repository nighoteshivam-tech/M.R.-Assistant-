import test from 'node:test';
import assert from 'node:assert/strict';
import { DTF1_DEFAULT_PRODUCTS, LEGACY_GENERIC_PRODUCT_IDS } from '../data/dtf1Portfolio';
import type { ProductItem } from '../types';
import {
  getCompetitorSuggestionsForProduct,
  inferProductBrandFamily,
  isUntouchedLegacyGenericCatalog,
  mergeMissingDtf1Products,
  recommendDtf1Brands,
} from './dtf1Logic';

test('DTF1_DEFAULT_PRODUCTS covers all 30 Micro Labs DTF 1 SKUs across 5 ranges', () => {
  assert.equal(DTF1_DEFAULT_PRODUCTS.length, 30);

  const countsByFamily = DTF1_DEFAULT_PRODUCTS.reduce<Record<string, number>>((acc, item) => {
    const fam = item.brandFamily || 'Other';
    acc[fam] = (acc[fam] || 0) + 1;
    return acc;
  }, {});

  assert.deepEqual(countsByFamily, {
    Vildapride: 7,
    Empapro: 8,
    'Diapride-MS': 4,
    'Diapride-M': 9,
    Meconerv: 2,
  });
});

test('inferProductBrandFamily identifies all 5 ranges and falls back to Other', () => {
  assert.equal(inferProductBrandFamily('VILDAPRIDE-D'), 'Vildapride');
  assert.equal(inferProductBrandFamily('empapro-l 10/5'), 'Empapro');
  assert.equal(inferProductBrandFamily('DIAPRIDE-MS 2 FORTE'), 'Diapride-MS');
  assert.equal(inferProductBrandFamily('DIAPRIDE-M 0.5'), 'Diapride-M');
  assert.equal(inferProductBrandFamily('MECONERV PLUS OD'), 'Meconerv');
  assert.equal(inferProductBrandFamily('CUSTOM BRAND X'), 'Other');
});

test('isUntouchedLegacyGenericCatalog detects old 4-item default list only', () => {
  const legacy: ProductItem[] = LEGACY_GENERIC_PRODUCT_IDS.map((id, idx) => ({
    id,
    name: `LEGACY ${idx}`,
    pack: '10s Strip',
    lowStockThreshold: 5,
  }));
  assert.equal(isUntouchedLegacyGenericCatalog(legacy), true);

  const edited = [
    ...legacy,
    { id: 'custom_1', name: 'MY CUSTOM', pack: '10s', lowStockThreshold: 5 },
  ];
  assert.equal(isUntouchedLegacyGenericCatalog(edited), false);
});

test('mergeMissingDtf1Products appends missing SKUs without wiping custom products or rates', () => {
  const existing: ProductItem[] = [
    {
      id: 'custom_vilda',
      name: 'VILDAPRIDE-M 500',
      pack: '15s Strip',
      lowStockThreshold: 8,
      defaultPurchaseRate: 92,
      defaultMrp: 135,
    },
    {
      id: 'custom_local',
      name: 'LOCAL TELEMETRY BRAND',
      pack: '10s',
      lowStockThreshold: 4,
    },
  ];

  const merged = mergeMissingDtf1Products(existing);
  assert.equal(merged.addedCount, 29);
  assert.equal(merged.enrichedCount, 1);
  assert.equal(merged.products.length, 31);

  const keptVilda = merged.products.find((p) => p.id === 'custom_vilda');
  assert.equal(keptVilda?.defaultPurchaseRate, 92);
  assert.equal(keptVilda?.brandFamily, 'Vildapride');
  assert.match(keptVilda?.composition || '', /Vildagliptin 50 mg/);
});

test('recommendDtf1Brands matches clinical phenotypes to correct Micro Labs DTF 1 range', () => {
  const cardioRenal = recommendDtf1Brands({
    hba1cBand: 'uncontrolled_8_11',
    renalProfile: 'severe_ckd_20_45',
    priorityGoal: 'cardio_renal',
  });
  assert.equal(cardioRenal.brandFamily, 'Empapro');
  assert.equal(cardioRenal.primaryBrand, 'EMPAPRO-L 10/5');
  assert.equal(cardioRenal.coRxBrand, 'MECONERV PLUS OD');

  const uncontrolled = recommendDtf1Brands({
    hba1cBand: 'uncontrolled_8_11',
    renalProfile: 'normal_egfr',
    priorityGoal: 'fast_hba1c_drop',
  });
  assert.equal(uncontrolled.brandFamily, 'Diapride-MS');
  assert.equal(uncontrolled.primaryBrand, 'DIAPRIDE-MS 2');

  const metIntolerant = recommendDtf1Brands({
    hba1cBand: 'early_7_8',
    renalProfile: 'metformin_intolerant_ckd',
    priorityGoal: 'weight_neutral',
  });
  assert.equal(metIntolerant.brandFamily, 'Vildapride');
  assert.equal(metIntolerant.primaryBrand, 'VILDAPRIDE-D');

  const titration = recommendDtf1Brands({
    hba1cBand: 'titration_gt7',
    renalProfile: 'normal_egfr',
    priorityGoal: 'precision_titration',
  });
  assert.equal(titration.brandFamily, 'Diapride-M');
  assert.equal(titration.primaryBrand, 'DIAPRIDE-M 2');

  const neuro = recommendDtf1Brands({
    hba1cBand: 'early_7_8',
    renalProfile: 'normal_egfr',
    priorityGoal: 'neuropathy_support',
  });
  assert.equal(neuro.brandFamily, 'Meconerv');
  assert.equal(neuro.primaryBrand, 'MECONERV PLUS OD');
});

test('getCompetitorSuggestionsForProduct returns molecule-matched competitors', () => {
  const empaproL = DTF1_DEFAULT_PRODUCTS.find((p) => p.id === 'ml_empapro_l_10_5');
  const suggestions = getCompetitorSuggestionsForProduct(empaproL);
  assert.ok(suggestions.some((c) => c.includes('Glyxambi')));
});

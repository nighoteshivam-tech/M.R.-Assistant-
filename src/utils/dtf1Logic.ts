import {
  DTF1_BRAND_FAMILIES,
  DTF1_DEFAULT_PRODUCTS,
  LEGACY_GENERIC_PRODUCT_IDS,
  type Dtf1BrandFamilyMeta,
} from '../data/dtf1Portfolio';
import type { ProductBrandFamily, ProductItem } from '../types';
import { normalizeProductName } from './pharmacyStock';

export type ClinicalHba1cBand = 'early_7_8' | 'uncontrolled_8_11' | 'titration_gt7';
export type ClinicalRenalProfile = 'normal_egfr' | 'metformin_intolerant_ckd' | 'severe_ckd_20_45';
export type ClinicalPriorityGoal =
  | 'weight_neutral'
  | 'cardio_renal'
  | 'fast_hba1c_drop'
  | 'precision_titration'
  | 'neuropathy_support';

export interface Dtf1ClinicalRecommendation {
  primaryBrand: string;
  alternativeBrand: string;
  brandFamily: Exclude<ProductBrandFamily, 'Other'>;
  coRxBrand: string;
  headline: string;
  hookCue: string;
  proofCue: string;
  askCue: string;
  rcpaCompetitors: string[];
  recommendedProductIds: string[];
}

export function inferProductBrandFamily(
  productOrName: Pick<ProductItem, 'name' | 'brandFamily'> | string
): ProductBrandFamily {
  if (typeof productOrName !== 'string' && productOrName.brandFamily) {
    return productOrName.brandFamily;
  }
  const upper = normalizeProductName(
    typeof productOrName === 'string' ? productOrName : productOrName.name
  );
  if (upper.includes('VILDAPRIDE')) return 'Vildapride';
  if (upper.includes('EMPAPRO')) return 'Empapro';
  if (upper.includes('DIAPRIDE-MS') || upper.includes('DIAPRIDE MS')) return 'Diapride-MS';
  if (upper.includes('DIAPRIDE-M') || upper.includes('DIAPRIDE M')) return 'Diapride-M';
  if (upper.includes('MECONERV')) return 'Meconerv';
  return 'Other';
}

export function getBrandFamilyMeta(
  family: ProductBrandFamily
): Dtf1BrandFamilyMeta | undefined {
  if (family === 'Other') return undefined;
  return DTF1_BRAND_FAMILIES.find((f) => f.id === family);
}

export function isUntouchedLegacyGenericCatalog(products: ProductItem[]): boolean {
  if (products.length !== LEGACY_GENERIC_PRODUCT_IDS.length) return false;
  const legacySet = new Set(LEGACY_GENERIC_PRODUCT_IDS);
  return products.every((p) => legacySet.has(p.id));
}

export function mergeMissingDtf1Products(existingProducts: ProductItem[]): {
  products: ProductItem[];
  addedCount: number;
  enrichedCount: number;
} {
  const catalogByName = new Map<string, ProductItem>();
  for (const dtfProd of DTF1_DEFAULT_PRODUCTS) {
    catalogByName.set(normalizeProductName(dtfProd.name), dtfProd);
  }

  let enrichedCount = 0;
  const existingNames = new Set<string>();

  const updatedExisting = existingProducts.map((item) => {
    const norm = normalizeProductName(item.name);
    existingNames.add(norm);
    const match = catalogByName.get(norm);
    if (!match) return item;

    const needsEnrich =
      item.brandFamily !== match.brandFamily ||
      item.composition !== match.composition ||
      item.clinicalTrigger !== match.clinicalTrigger ||
      !item.competitors?.length;

    if (!needsEnrich) return item;
    enrichedCount += 1;
    return {
      ...item,
      brandFamily: match.brandFamily,
      composition: match.composition,
      clinicalTrigger: match.clinicalTrigger,
      competitors: match.competitors,
    };
  });

  const missingDtf1 = DTF1_DEFAULT_PRODUCTS.filter(
    (dtfProd) => !existingNames.has(normalizeProductName(dtfProd.name))
  );

  return {
    products: [...updatedExisting, ...missingDtf1],
    addedCount: missingDtf1.length,
    enrichedCount,
  };
}

export function getCompetitorSuggestionsForProduct(
  product?: ProductItem | null,
  ownBrandName?: string
): string[] {
  if (product?.competitors && product.competitors.length > 0) {
    return product.competitors;
  }
  const family = inferProductBrandFamily(product || ownBrandName || '');
  const meta = getBrandFamilyMeta(family);
  if (meta) return meta.competitors;
  return ['Galvus Met', 'Jardiance', 'Janumet', 'Amaryl-M', 'Neurobion Forte'];
}

export function recommendDtf1Brands(input: {
  hba1cBand: ClinicalHba1cBand;
  renalProfile: ClinicalRenalProfile;
  priorityGoal: ClinicalPriorityGoal;
}): Dtf1ClinicalRecommendation {
  const { hba1cBand, renalProfile, priorityGoal } = input;

  if (priorityGoal === 'neuropathy_support') {
    return {
      primaryBrand: 'MECONERV PLUS OD',
      alternativeBrand: 'MECONERV PLUS',
      brandFamily: 'Meconerv',
      coRxBrand: 'Pair alongside Vildapride / Empapro / Diapride-M',
      headline: 'Neuro-Metabolic Co-Rx Protection',
      hookCue:
        'Chronic Metformin & hyperglycemic oxidative stress deplete Vitamin B12/B6 and impair nerve conduction.',
      proofCue:
        'Meconerv Plus OD combines 1500 mcg Methylcobalamin + 200 mg ALA + Pyridoxine 3 mg + Folic Acid 1.5 mg in one OD capsule.',
      askCue:
        'Co-prescribe Meconerv Plus OD across all Metformin & long-standing T2DM OPD prescriptions.',
      rcpaCompetitors: ['Nurokind-OD', 'Rejunex CD3', 'Methycobal 1500', 'Neurobion Forte'],
      recommendedProductIds: ['ml_meconerv_plus_od', 'ml_meconerv_plus'],
    };
  }

  if (renalProfile === 'severe_ckd_20_45' || priorityGoal === 'cardio_renal') {
    const useMetCombo = renalProfile === 'normal_egfr' && hba1cBand !== 'early_7_8';
    return {
      primaryBrand: useMetCombo ? 'EMPAPRO-LM 25/5/1000 ER' : 'EMPAPRO-L 10/5',
      alternativeBrand: useMetCombo ? 'EMPAPRO-M 25/1000 ER' : 'EMPAPRO 10 / EMPAPRO-L 25/5',
      brandFamily: 'Empapro',
      coRxBrand: 'MECONERV PLUS OD',
      headline: 'Cardio-Renal-Metabolic Protection Beyond HbA1c',
      hookCue:
        'Diabetic CKD and heart failure risk start early—avoid Metformin stress when eGFR drops below 45.',
      proofCue:
        'Empapro (Empagliflozin down to eGFR ≥20) + Linagliptin (Empapro-L) delivers CV/HHF protection with zero renal dose adjustment.',
      askCue:
        useMetCombo
          ? 'Step up high-CV-risk T2DM patients to single-pill Empapro-LM 25/5/1000 ER OD.'
          : 'Switch Metformin-restricted or CKD patients to Empapro-L 10/5 or Empapro 10 OD.',
      rcpaCompetitors: ['Glyxambi 10/5', 'Jardiance 10', 'Jardiance Met XR', 'Trijardy XR'],
      recommendedProductIds: useMetCombo
        ? ['ml_empapro_lm_25_5_1000_er', 'ml_empapro_m_25_1000_er']
        : ['ml_empapro_l_10_5', 'ml_empapro_10', 'ml_empapro_l_25_5'],
    };
  }

  if (renalProfile === 'metformin_intolerant_ckd') {
    return {
      primaryBrand: 'VILDAPRIDE-D',
      alternativeBrand: 'EMPAPRO-L 10/5',
      brandFamily: 'Vildapride',
      coRxBrand: 'MECONERV PLUS OD',
      headline: 'Metformin-Free Dual Mechanism Intensification',
      hookCue:
        'Patients with Metformin GI intolerance or eGFR 30–45 still need durable 24-hr glycemic control without weight gain.',
      proofCue:
        'Vildapride-D unites 100 mg SR Vildagliptin + 10 mg Dapagliflozin OD—complementary incretin + SGLT2 synergy.',
      askCue:
        'Prescribe Vildapride-D OD for Metformin-intolerant early intensification (or Empapro-L 10/5 for high CV/CKD).',
      rcpaCompetitors: ['Zomelis D', 'Jalra-D', 'Glyxambi 10/5'],
      recommendedProductIds: ['ml_vildapride_d', 'ml_empapro_l_10_5', 'ml_vildapride_od_100_sr'],
    };
  }

  if (hba1cBand === 'uncontrolled_8_11' || priorityGoal === 'fast_hba1c_drop') {
    return {
      primaryBrand: 'DIAPRIDE-MS 2',
      alternativeBrand: 'DIAPRIDE-MS 1 / DIAPRIDE-MS 2 FORTE',
      brandFamily: 'Diapride-MS',
      coRxBrand: 'MECONERV PLUS OD',
      headline: 'Uncontrolled T2DM (HbA1c 8%–11%): Swift, Strong, Sustained',
      hookCue:
        'Dual therapy leaves high-HbA1c patients short of <7% target—especially younger Indian T2DM (<40 yrs) with rapid beta-cell stress.',
      proofCue:
        'Diapride-MS triple FDC delivers >1% HbA1c drop and ~2X patients reaching <7% target in a single convenient pill.',
      askCue:
        'Initiate or consolidate HbA1c 8%–11% cases onto Diapride-MS 1 / MS 2 (or MS 2 Forte) + Meconerv Plus OD.',
      rcpaCompetitors: ['Janumet + Amaryl 2', 'Istamet + Glimestar 2', 'Tribet 2'],
      recommendedProductIds: [
        'ml_diapride_ms_2',
        'ml_diapride_ms_1',
        'ml_diapride_ms_1_forte',
        'ml_diapride_ms_2_forte',
      ],
    };
  }

  if (hba1cBand === 'titration_gt7' || priorityGoal === 'precision_titration') {
    return {
      primaryBrand: 'DIAPRIDE-M 2',
      alternativeBrand: 'DIAPRIDE-M 0.5 / M 1 / M 2 FORTE',
      brandFamily: 'Diapride-M',
      coRxBrand: 'MECONERV PLUS OD',
      headline: 'Precision Titration Across Age, BMI & Complications',
      hookCue:
        'Fixed 2-strength SU combinations force compromises in elderly or poorly controlled patients.',
      proofCue:
        'Diapride-M offers 9 precision strengths from 0.5 mg ultra-low start up to 4 mg Forte SR—matching every patient’s exact HbA1c <7% need.',
      askCue:
        'Use Diapride-M 0.5 for cautious starts and titrate smoothly across Diapride-M 1/2/3/4 & Forte SR.',
      rcpaCompetitors: ['Amaryl-M 2', 'Glimestar-M 2', 'Gemeryl-M 2', 'Amaryl-M Forte 2'],
      recommendedProductIds: [
        'ml_diapride_m_0_5',
        'ml_diapride_m_1',
        'ml_diapride_m_2',
        'ml_diapride_m_2_forte',
      ],
    };
  }

  // Default: early_7_8 + weight_neutral
  return {
    primaryBrand: 'VILDAPRIDE-M 500',
    alternativeBrand: 'VILDAPRIDE-M 1000 / VILDAPRIDE-DM 500',
    brandFamily: 'Vildapride',
    coRxBrand: 'MECONERV PLUS OD',
    headline: 'Early Initiation: 24-Hr Weight-Neutral Glycemic Stability',
    hookCue:
      'Preserving beta-cell function early requires blunting PPG excursions without hypoglycemia or weight gain.',
    proofCue:
      'Vildapride-M delivers dependable 24-hr DPP-4 + Metformin control, scaling cleanly to Vildapride-OD 100 SR or Vildapride-DM triple FDC.',
    askCue:
      'Make Vildapride-M 500 / 1000 your primary Rx for newly diagnosed T2DM alongside Meconerv Plus OD.',
    rcpaCompetitors: ['Galvus Met 50/500', 'Zomelis Met 50/500', 'Jalra-M 50/500'],
    recommendedProductIds: [
      'ml_vildapride_m_500',
      'ml_vildapride_m_1000',
      'ml_vildapride_od_100_sr',
      'ml_vildapride_dm_500',
    ],
  };
}

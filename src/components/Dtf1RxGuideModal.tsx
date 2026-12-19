import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  ClipboardList,
  HeartPulse,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DTF1_BRAND_FAMILIES } from '../data/dtf1Portfolio';
import type { ProductBrandFamily, ProductItem } from '../types';
import {
  type ClinicalHba1cBand,
  type ClinicalPriorityGoal,
  type ClinicalRenalProfile,
  inferProductBrandFamily,
  recommendDtf1Brands,
} from '../utils/dtf1Logic';

interface Dtf1RxGuideModalProps {
  isOpen: boolean;
  products: ProductItem[];
  onClose: () => void;
  onOpenStockTab?: () => void;
  onOpenRcpaModal?: () => void;
}

const HBA1C_OPTIONS: { id: ClinicalHba1cBand; label: string; sub: string }[] = [
  { id: 'early_7_8', label: 'Early T2DM (HbA1c 7%–8%)', sub: 'Initiation / early intensification' },
  { id: 'uncontrolled_8_11', label: 'Uncontrolled (HbA1c 8%–11%)', sub: 'Need >1% drop & <7% goal' },
  { id: 'titration_gt7', label: 'Stepwise Titration', sub: 'Adjusting SU + Metformin SR' },
];

const RENAL_OPTIONS: { id: ClinicalRenalProfile; label: string; sub: string }[] = [
  { id: 'normal_egfr', label: 'Standard / eGFR >45', sub: 'Metformin eligible' },
  { id: 'metformin_intolerant_ckd', label: 'Met GI Intolerant / eGFR 30–45', sub: 'Metformin-free dual Rx' },
  { id: 'severe_ckd_20_45', label: 'CKD / High CV Risk (eGFR ≥20)', sub: 'Organ protection priority' },
];

const GOAL_OPTIONS: { id: ClinicalPriorityGoal; label: string }[] = [
  { id: 'weight_neutral', label: 'Weight-Neutral & Low Hypo' },
  { id: 'fast_hba1c_drop', label: 'Fast >1% HbA1c Drop' },
  { id: 'cardio_renal', label: 'CV / HHF & Renal Safety' },
  { id: 'precision_titration', label: 'Precision 0.5–4 mg Titration' },
  { id: 'neuropathy_support', label: 'B12 / Neuropathy Co-Rx' },
];

export const Dtf1RxGuideModal: React.FC<Dtf1RxGuideModalProps> = ({
  isOpen,
  products,
  onClose,
  onOpenStockTab,
  onOpenRcpaModal,
}) => {
  const [hba1cBand, setHba1cBand] = useState<ClinicalHba1cBand>('early_7_8');
  const [renalProfile, setRenalProfile] = useState<ClinicalRenalProfile>('normal_egfr');
  const [priorityGoal, setPriorityGoal] = useState<ClinicalPriorityGoal>('weight_neutral');
  const [activePortfolioFamily, setActivePortfolioFamily] = useState<
    Exclude<ProductBrandFamily, 'Other'>
  >('Vildapride');

  const recommendation = useMemo(
    () => recommendDtf1Brands({ hba1cBand, renalProfile, priorityGoal }),
    [hba1cBand, renalProfile, priorityGoal]
  );

  const familySkus = useMemo(
    () => products.filter((p) => inferProductBrandFamily(p) === activePortfolioFamily),
    [products, activePortfolioFamily]
  );

  const activeFamilyMeta = useMemo(
    () => DTF1_BRAND_FAMILIES.find((f) => f.id === activePortfolioFamily)!,
    [activePortfolioFamily]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dtf1RxGuideTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0 gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={17} className="text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h3 id="dtf1RxGuideTitle" className="text-sm sm:text-base font-bold truncate">
                Micro Labs DTF 1 · Daily Rx Selector &amp; Detailing Guide
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Quick clinical positioning, 30-sec Hook-Proof-Ask cue, and RCPA competitor targets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close DTF 1 Rx Guide"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1">
          {/* Interactive Patient Phenotype to Brand Selector */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity size={16} className="text-teal-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  In-Clinic Patient Phenotype → Brand Selector
                </h4>
              </div>
              <span className="text-[11px] text-slate-500">
                Select patient profile to get call pitch &amp; RCPA target
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Step 1: HbA1c */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  1. Glycemic Profile
                </div>
                <div className="space-y-1.5">
                  {HBA1C_OPTIONS.map((opt) => {
                    const active = hba1cBand === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setHba1cBand(opt.id);
                          if (opt.id === 'uncontrolled_8_11' && priorityGoal === 'weight_neutral') {
                            setPriorityGoal('fast_hba1c_drop');
                          } else if (opt.id === 'titration_gt7') {
                            setPriorityGoal('precision_titration');
                          }
                        }}
                        className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-teal-500'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div
                          className={`text-[11px] ${
                            active ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Renal & Metformin */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  2. Renal / Metformin Status
                </div>
                <div className="space-y-1.5">
                  {RENAL_OPTIONS.map((opt) => {
                    const active = renalProfile === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRenalProfile(opt.id)}
                        className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-teal-500'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div
                          className={`text-[11px] ${
                            active ? 'text-teal-100' : 'text-slate-500'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Priority Goal */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  3. Clinical Priority
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_OPTIONS.map((opt) => {
                    const active = priorityGoal === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPriorityGoal(opt.id)}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold text-left transition-colors w-full ${
                          active
                            ? 'bg-indigo-700 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recommendation Output */}
            <div className="rounded-xl border border-teal-300 bg-white p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800">
                    Recommended Micro Labs DTF 1 Rx
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
                    {recommendation.primaryBrand}
                  </div>
                  <div className="text-xs text-slate-600">
                    Step-up / Alt: <strong className="text-slate-800">{recommendation.alternativeBrand}</strong>
                  </div>
                </div>

                <div className="sm:text-right">
                  <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wide">
                    Co-Prescription Anchor
                  </div>
                  <div className="text-sm font-bold text-slate-900 flex sm:justify-end items-center gap-1">
                    <HeartPulse size={14} className="text-rose-600 shrink-0" />
                    <span>{recommendation.coRxBrand}</span>
                  </div>
                </div>
              </div>

              {/* 30s Hook - Proof - Ask Detailing Cue */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-900 mb-1">1. Clinical Hook</div>
                  <p className="text-slate-700 leading-relaxed">{recommendation.hookCue}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-teal-50/70 border border-teal-200">
                  <div className="font-bold text-teal-950 mb-1">2. Evidence Proof</div>
                  <p className="text-teal-900 leading-relaxed">{recommendation.proofCue}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200">
                  <div className="font-bold text-indigo-950 mb-1">3. Call Ask</div>
                  <p className="text-indigo-900 leading-relaxed">{recommendation.askCue}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-600">RCPA Competitor Targets:</span>
                  {recommendation.rcpaCompetitors.map((comp) => (
                    <span
                      key={comp}
                      className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-medium"
                    >
                      {comp}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onOpenStockTab && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenStockTab();
                      }}
                      className="h-8 px-2.5 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold transition-colors"
                    >
                      Check Pharmacy Stock
                    </button>
                  )}
                  {onOpenRcpaModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRcpaModal();
                      }}
                      className="h-8 px-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <ClipboardList size={13} />
                      <span>Audit in RCPA</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Complete 5-Range Molecule Reference */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers size={15} className="text-teal-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  Complete Micro Labs DTF 1 SKU Reference ({products.length} SKUs)
                </h4>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DTF1_BRAND_FAMILIES.map((meta) => {
                  const active = activePortfolioFamily === meta.id;
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      onClick={() => setActivePortfolioFamily(meta.id)}
                      className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
                      }`}
                    >
                      {meta.id}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`rounded-xl border border-slate-200 border-l-4 ${activeFamilyMeta.accentBorderClass} p-3.5 bg-white space-y-2.5`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {activeFamilyMeta.title} — {activeFamilyMeta.tagline}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{activeFamilyMeta.clinicalFocus}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 shrink-0">
                  <ShieldCheck size={13} />
                  {activeFamilyMeta.specialtyFit.join(' · ')}
                </span>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {familySkus.map((sku) => (
                  <div
                    key={sku.id}
                    className="px-3 py-2 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900">{sku.name}</span>
                      {sku.composition && (
                        <span className="text-slate-600 ml-2">{sku.composition}</span>
                      )}
                      {sku.clinicalTrigger && (
                        <div className="text-[11px] text-teal-800 mt-0.5">
                          {sku.clinicalTrigger}
                        </div>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {sku.pack}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};

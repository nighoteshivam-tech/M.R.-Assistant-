import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  ClipboardList,
  Plus,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { DTF1_BRAND_FAMILIES } from '../data/dtf1Portfolio';
import type {
  BaseDoctor,
  DoctorPharmacyStock,
  ProductBrandFamily,
  ProductItem,
  RcpaAuditRecord,
  RcpaPeriod,
} from '../types';
import {
  getBrandFamilyMeta,
  getCompetitorSuggestionsForProduct,
  inferProductBrandFamily,
} from '../utils/dtf1Logic';
import {
  buildRcpaQuickDraftFromStock,
  type RcpaItemDraft,
  validateRcpaAuditInput,
} from '../utils/rcpa';

interface RcpaAuditModalProps {
  isOpen: boolean;
  doctors: BaseDoctor[];
  preselectedDoctorSr: number | null;
  existingAudit?: RcpaAuditRecord | null;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  todayIso: string;
  onClose: () => void;
  onSaveAudit: (audit: RcpaAuditRecord) => void;
  onDeleteAudit?: (auditId: string) => void;
}

const QUICK_RCPA_TAGS = [
  'Needs 10+1 Scheme',
  'Competitor Strong',
  'Rx Converted',
  'Stockist Follow-up',
  'Co-Rx Meconerv OD',
];

function createBlankLineItem(products: ProductItem[], index: number): RcpaItemDraft {
  const firstProd = products[0];
  return {
    id: `rcpa_line_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    productId: firstProd?.id,
    ownBrandName: firstProd?.name || '',
    ownRxUnits: '',
    competitorBrandName: '',
    competitorRxUnits: '',
    competitorMrp: '',
  };
}

export const RcpaAuditModal: React.FC<RcpaAuditModalProps> = ({
  isOpen,
  doctors,
  preselectedDoctorSr,
  existingAudit,
  products,
  pharmacyStocks,
  todayIso,
  onClose,
  onSaveAudit,
  onDeleteAudit,
}) => {
  const [doctorSr, setDoctorSr] = useState<string>('');
  const [pharmacyName, setPharmacyName] = useState<string>('');
  const [auditDate, setAuditDate] = useState<string>(todayIso);
  const [period, setPeriod] = useState<RcpaPeriod>('monthly');
  const [items, setItems] = useState<RcpaItemDraft[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const notesRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    if (existingAudit) {
      setDoctorSr(String(existingAudit.doctorSr));
      setPharmacyName(existingAudit.pharmacyName);
      setAuditDate(existingAudit.auditDate);
      setPeriod(existingAudit.period);
      setItems(
        existingAudit.items.map((it) => ({
          id: it.id,
          productId: it.productId,
          ownBrandName: it.ownBrandName,
          ownRxUnits: String(it.ownRxUnits),
          competitorBrandName: it.competitorBrandName,
          competitorRxUnits: String(it.competitorRxUnits),
          competitorMrp: it.competitorMrp !== undefined ? String(it.competitorMrp) : '',
        }))
      );
      setNotes(existingAudit.notes || '');
    } else {
      const initialSr =
        preselectedDoctorSr !== null
          ? preselectedDoctorSr
          : doctors[0]?.sr ?? 1;
      setDoctorSr(String(initialSr));
      setPharmacyName(pharmacyStocks[initialSr]?.pharmacyName || '');
      setAuditDate(todayIso);
      setPeriod('monthly');
      setItems([createBlankLineItem(products, 1)]);
      setNotes('');
    }
    setErrorMsg('');
    setConfirmDelete(false);
  }, [isOpen, existingAudit, preselectedDoctorSr, doctors, pharmacyStocks, products, todayIso]);

  const groupedProducts = useMemo(() => {
    const groups: { family: ProductBrandFamily; label: string; items: ProductItem[] }[] = [];
    const byFam: Record<ProductBrandFamily, ProductItem[]> = {
      Vildapride: [],
      Empapro: [],
      'Diapride-MS': [],
      'Diapride-M': [],
      Meconerv: [],
      Other: [],
    };
    for (const p of products) {
      byFam[inferProductBrandFamily(p)].push(p);
    }
    for (const meta of DTF1_BRAND_FAMILIES) {
      if (byFam[meta.id].length > 0) {
        groups.push({ family: meta.id, label: meta.title, items: byFam[meta.id] });
      }
    }
    if (byFam.Other.length > 0) {
      groups.push({ family: 'Other', label: 'Other Products', items: byFam.Other });
    }
    return groups;
  }, [products]);

  const currentDoctorStock = useMemo(() => {
    const srNum = Number(doctorSr);
    if (!Number.isInteger(srNum)) return undefined;
    return pharmacyStocks[srNum];
  }, [doctorSr, pharmacyStocks]);

  const stockedDraftPreviewCount = useMemo(
    () => buildRcpaQuickDraftFromStock(currentDoctorStock, products).length,
    [currentDoctorStock, products]
  );

  const liveTotals = useMemo(() => {
    let totalOwn = 0;
    let totalComp = 0;
    for (const item of items) {
      const own = Number(item.ownRxUnits);
      const comp = Number(item.competitorRxUnits);
      if (Number.isFinite(own) && own > 0) totalOwn += Math.floor(own);
      if (Number.isFinite(comp) && comp > 0) totalComp += Math.floor(comp);
    }
    const totalMarket = totalOwn + totalComp;
    const share = totalMarket > 0 ? Math.round((totalOwn / totalMarket) * 1000) / 10 : 0;
    return { totalOwn, totalComp, totalMarket, share };
  }, [items]);

  if (!isOpen) return null;

  const handleDoctorChange = (newSrStr: string) => {
    const prevSr = Number(doctorSr);
    const prevDefaultPharm = pharmacyStocks[prevSr]?.pharmacyName || '';
    const nextSr = Number(newSrStr);
    const nextDefaultPharm = pharmacyStocks[nextSr]?.pharmacyName || '';

    setDoctorSr(newSrStr);
    if (!pharmacyName.trim() || pharmacyName.trim() === prevDefaultPharm.trim()) {
      setPharmacyName(nextDefaultPharm);
    }
    if (errorMsg) setErrorMsg('');
  };

  const handleSelectOwnProduct = (index: number, selectedValue: string) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (selectedValue === '__custom__') {
          return {
            ...row,
            productId: undefined,
            ownBrandName: '',
          };
        }
        const prod = products.find((p) => p.id === selectedValue);
        return {
          ...row,
          productId: prod?.id,
          ownBrandName: prod ? prod.name : row.ownBrandName,
        };
      })
    );
    if (errorMsg) setErrorMsg('');
  };

  const handleLoadFromPharmacyStock = () => {
    const quickDrafts = buildRcpaQuickDraftFromStock(currentDoctorStock, products);
    if (quickDrafts.length === 0) return;
    setItems(quickDrafts);
    if (currentDoctorStock?.pharmacyName && !pharmacyName.trim()) {
      setPharmacyName(currentDoctorStock.pharmacyName);
    }
    if (errorMsg) setErrorMsg('');
  };

  const updateItemField = (
    index: number,
    field: keyof RcpaItemDraft,
    value: string
  ) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
    if (errorMsg) setErrorMsg('');
  };

  const handleAddLine = () => {
    setItems((prev) => [...prev, createBlankLineItem(products, prev.length + 1)]);
  };

  const handleRemoveLine = (index: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleAppendTag = (tag: string) => {
    const trimmed = notes.trim();
    if (!trimmed.includes(tag)) {
      setNotes(trimmed ? `${trimmed} | ${tag}` : tag);
    }
    notesRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateRcpaAuditInput({
      doctorSr,
      pharmacyName,
      auditDate,
      period,
      items,
      notes,
    });

    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }

    const nowIso = new Date().toISOString();
    const record: RcpaAuditRecord = {
      id: existingAudit?.id || `rcpa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      doctorSr: validation.doctorSr,
      pharmacyName: validation.pharmacyName,
      auditDate: validation.auditDate,
      period: validation.period,
      items: validation.items,
      ...(validation.notes ? { notes: validation.notes } : {}),
      createdAt: existingAudit?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSaveAudit(record);
  };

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
        aria-labelledby="rcpaAuditModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ClipboardList size={17} className="text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h3 id="rcpaAuditModalTitle" className="text-sm sm:text-base font-bold truncate">
                {existingAudit ? 'Edit RCPA Audit' : 'Take RCPA Audit (Retail Chemist Prescription Audit)'}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Compare Micro Labs DTF 1 brands vs molecule competitors at doctor&apos;s pharmacy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close RCPA audit modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {/* Doctor, Pharmacy, Date & Period */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label
                htmlFor="rcpaDoctorSelect"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                Doctor <span className="text-rose-600">*</span>
              </label>
              <select
                id="rcpaDoctorSelect"
                value={doctorSr}
                onChange={(e) => handleDoctorChange(e.target.value)}
                className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
              >
                {doctors.map((doc) => (
                  <option key={doc.sr} value={doc.sr}>
                    #{doc.sr} DR. {doc.name} ({doc.location})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-6">
              <label
                htmlFor="rcpaPharmacyInput"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                Pharmacy / Chemist Name <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Store
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="rcpaPharmacyInput"
                  type="text"
                  value={pharmacyName}
                  onChange={(e) => {
                    setPharmacyName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="e.g. Al-Shifa Medical or Clinic Counter"
                  className="w-full h-10 pl-9 pr-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                />
              </div>
            </div>

            <div className="sm:col-span-6">
              <label
                htmlFor="rcpaDateInput"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                Audit Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="rcpaDateInput"
                type="date"
                value={auditDate}
                onChange={(e) => {
                  setAuditDate(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
              />
            </div>

            <div className="sm:col-span-6">
              <span className="block text-xs font-bold text-slate-900 mb-1">
                Prescription Audit Window
              </span>
              <div className="grid grid-cols-2 gap-1.5 h-10">
                <button
                  type="button"
                  onClick={() => setPeriod('monthly')}
                  className={`rounded-lg text-xs font-semibold border transition-colors ${
                    period === 'monthly'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Monthly Rx
                </button>
                <button
                  type="button"
                  onClick={() => setPeriod('weekly')}
                  className={`rounded-lg text-xs font-semibold border transition-colors ${
                    period === 'weekly'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Weekly Rx
                </button>
              </div>
            </div>
          </div>

          {/* Own vs Competitor Rows */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                Own Brand vs Competitor Rx Comparison
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {!existingAudit && stockedDraftPreviewCount > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadFromPharmacyStock}
                    className="h-8 px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <Boxes size={13} />
                    <span>Load Stocked SKUs ({stockedDraftPreviewCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Plus size={13} />
                  <span>Add Brand Row</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {items.map((item, idx) => {
                const selectedProd = item.productId
                  ? products.find((p) => p.id === item.productId)
                  : undefined;
                const isCustomBrand = !item.productId || !selectedProd;
                const ownNum = Math.max(0, Math.floor(Number(item.ownRxUnits) || 0));
                const compNum = Math.max(0, Math.floor(Number(item.competitorRxUnits) || 0));
                const lineTotal = ownNum + compNum;
                const lineShare = lineTotal > 0 ? Math.round((ownNum / lineTotal) * 1000) / 10 : 0;
                const fam = inferProductBrandFamily(selectedProd || item.ownBrandName);
                const famMeta = getBrandFamilyMeta(fam);
                const competitorSuggestions = getCompetitorSuggestionsForProduct(
                  selectedProd,
                  item.ownBrandName
                );

                return (
                  <div key={item.id} className="p-3 bg-white space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-700">
                          Comparison #{idx + 1}
                        </span>
                        {famMeta && (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${famMeta.badgeClass}`}
                          >
                            {fam}
                          </span>
                        )}
                        {lineTotal > 0 && (
                          <span className="font-mono tabular-nums text-indigo-700 font-semibold">
                            · {lineShare.toFixed(1)}% Own Share
                          </span>
                        )}
                      </div>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          aria-label={`Remove comparison row ${idx + 1}`}
                          className="text-rose-600 hover:text-rose-800 font-medium inline-flex items-center gap-1 shrink-0"
                        >
                          <Trash2 size={12} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    {selectedProd?.composition && (
                      <div className="text-[11px] text-slate-600 leading-snug">
                        {selectedProd.composition}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`rcpaOwnBrandSelect-${idx}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Own Brand <span className="text-rose-600">*</span>
                        </label>
                        {products.length > 0 && !isCustomBrand ? (
                          <select
                            id={`rcpaOwnBrandSelect-${idx}`}
                            value={item.productId || ''}
                            onChange={(e) => handleSelectOwnProduct(idx, e.target.value)}
                            className="w-full h-9 px-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                          >
                            {groupedProducts.map((grp) => (
                              <optgroup key={grp.family} label={grp.label}>
                                {grp.items.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                            <option value="__custom__">Other / Custom Brand...</option>
                          </select>
                        ) : (
                          <div className="flex gap-1">
                            <input
                              id={`rcpaOwnBrandSelect-${idx}`}
                              type="text"
                              value={item.ownBrandName}
                              onChange={(e) =>
                                updateItemField(idx, 'ownBrandName', e.target.value)
                              }
                              placeholder="Enter your brand name"
                              className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                            />
                            {products.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleSelectOwnProduct(idx, products[0].id)}
                                className="h-9 px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-600 hover:text-slate-900 shrink-0"
                                title="Switch back to product catalog"
                              >
                                List
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`rcpaOwnUnits-${idx}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Own Rx (Strips)
                        </label>
                        <input
                          id={`rcpaOwnUnits-${idx}`}
                          type="number"
                          min={0}
                          value={item.ownRxUnits}
                          onChange={(e) => updateItemField(idx, 'ownRxUnits', e.target.value)}
                          placeholder="0"
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`rcpaCompBrand-${idx}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Competitor Brand
                        </label>
                        <input
                          id={`rcpaCompBrand-${idx}`}
                          type="text"
                          value={item.competitorBrandName}
                          onChange={(e) =>
                            updateItemField(idx, 'competitorBrandName', e.target.value)
                          }
                          placeholder={competitorSuggestions[0] || 'e.g. Galvus Met'}
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`rcpaCompUnits-${idx}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Comp. Rx
                        </label>
                        <input
                          id={`rcpaCompUnits-${idx}`}
                          type="number"
                          min={0}
                          value={item.competitorRxUnits}
                          onChange={(e) =>
                            updateItemField(idx, 'competitorRxUnits', e.target.value)
                          }
                          placeholder="0"
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`rcpaCompMrp-${idx}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Comp. MRP (₹)
                        </label>
                        <input
                          id={`rcpaCompMrp-${idx}`}
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.competitorMrp ?? ''}
                          onChange={(e) =>
                            updateItemField(idx, 'competitorMrp', e.target.value)
                          }
                          placeholder="—"
                          className="w-full h-9 px-2 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                        />
                      </div>
                    </div>

                    {/* Molecule-Matched Competitor Quick Chips */}
                    {competitorSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
                        <span className="text-slate-400">Competitor cue:</span>
                        {competitorSuggestions.map((comp) => {
                          const isSelected =
                            item.competitorBrandName.trim().toLowerCase() === comp.toLowerCase();
                          return (
                            <button
                              key={comp}
                              type="button"
                              onClick={() => updateItemField(idx, 'competitorBrandName', comp)}
                              className={`px-2 py-0.5 rounded border transition-colors ${
                                isSelected
                                  ? 'bg-indigo-700 text-white border-indigo-700 font-semibold'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-400 hover:text-indigo-800'
                              }`}
                            >
                              {comp}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live RCPA Summary Bar */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span className="font-sans text-slate-600">
                  Own Rx: <strong className="font-mono text-teal-800">{liveTotals.totalOwn}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-sans text-slate-600">
                  Competitor Rx:{' '}
                  <strong className="font-mono text-amber-700">{liveTotals.totalComp}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-sans text-slate-600">
                  Total Market:{' '}
                  <strong className="font-mono text-slate-900">{liveTotals.totalMarket}</strong>
                </span>
              </div>
              <div className="font-mono tabular-nums font-bold text-indigo-800">
                Own Share: {liveTotals.share.toFixed(1)}%
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(0, liveTotals.share))}%` }}
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="rcpaNotesTextarea"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              Chemist Feedback / Rx Conversion Plan (Optional)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_RCPA_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleAppendTag(tag)}
                  className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-md hover:bg-slate-200 transition-colors"
                >
                  + {tag}
                </button>
              ))}
            </div>
            <textarea
              ref={notesRef}
              id="rcpaNotesTextarea"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Chemist keeps 20 strips competitor; requested 10+1 scheme on initial order..."
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              {existingAudit && onDeleteAudit && (
                confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDeleteAudit(existingAudit.id)}
                      className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-9 px-2.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-9 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors inline-flex items-center gap-1"
                  >
                    <Trash2 size={13} />
                    <span>Delete Audit</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 text-xs sm:text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors"
              >
                {existingAudit ? 'Update RCPA Audit' : 'Save RCPA Audit'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

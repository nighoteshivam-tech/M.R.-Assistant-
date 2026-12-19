import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  ClipboardList,
  Minus,
  PackagePlus,
  PenLine,
  Plus,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { DTF1_BRAND_FAMILIES } from '../data/dtf1Portfolio';
import { QUICK_SCHEME_PRESETS } from '../data/doctors';
import type {
  BaseDoctor,
  DoctorPharmacyStock,
  ProductBrandFamily,
  ProductItem,
} from '../types';
import { getBrandFamilyMeta, inferProductBrandFamily } from '../utils/dtf1Logic';
import {
  formatCurrencyINR,
  getProductStockStatus,
  getStockStatusLabel,
  parseOptionalPrice,
  roundCurrency,
  validateProductInput,
} from '../utils/pharmacyStock';

interface PharmacyStockModalProps {
  doctor: BaseDoctor | null;
  products: ProductItem[];
  existingStock?: DoctorPharmacyStock;
  onClose: () => void;
  onSaveStock: (sr: number, record: DoctorPharmacyStock) => void;
  onClearStock: (sr: number) => void;
  onAddProduct: (product: Omit<ProductItem, 'id'>) => ProductItem;
  onUpdateProduct: (product: ProductItem) => void;
  onDeleteProduct: (productId: string) => void;
  onOpenRcpaModal?: (sr: number) => void;
}

const QUICK_PHARMACY_TAGS = [
  'Order Placed',
  'Needs Restock',
  'Full Stock',
  'Stockist Follow-up',
];

type ModalBrandFilter = 'all' | 'tracked' | ProductBrandFamily;

export const PharmacyStockModal: React.FC<PharmacyStockModalProps> = ({
  doctor,
  products,
  existingStock,
  onClose,
  onSaveStock,
  onClearStock,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onOpenRcpaModal,
}) => {
  const [pharmacyName, setPharmacyName] = useState('');
  const [quantitiesDraft, setQuantitiesDraft] = useState<Record<string, string>>({});
  const [purchaseRatesDraft, setPurchaseRatesDraft] = useState<Record<string, string>>({});
  const [schemesDraft, setSchemesDraft] = useState<Record<string, string>>({});
  const [mrpsDraft, setMrpsDraft] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');

  // Systematic brand-range filter & search inside modal
  const [brandFilter, setBrandFilter] = useState<ModalBrandFilter>('all');
  const [skuSearch, setSkuSearch] = useState('');

  // Inline quick product creation
  const [showQuickAddProduct, setShowQuickAddProduct] = useState(false);
  const [quickProdName, setQuickProdName] = useState('');
  const [quickProdFamily, setQuickProdFamily] = useState<ProductBrandFamily>('Other');
  const [quickProdPack, setQuickProdPack] = useState('');
  const [quickProdThreshold, setQuickProdThreshold] = useState('5');
  const [quickProdQty, setQuickProdQty] = useState('0');
  const [quickProdRate, setQuickProdRate] = useState('');
  const [quickProdScheme, setQuickProdScheme] = useState('');
  const [quickProdMrp, setQuickProdMrp] = useState('');
  const [quickProdError, setQuickProdError] = useState('');

  // Inline edit & delete per product inside section 2
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdPack, setEditProdPack] = useState('');
  const [editProdThreshold, setEditProdThreshold] = useState('5');
  const [editProdQty, setEditProdQty] = useState('');
  const [editProdError, setEditProdError] = useState('');
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);

  const noteRef = useRef<HTMLTextAreaElement>(null);
  const quickNameRef = useRef<HTMLInputElement>(null);
  const editNameRef = useRef<HTMLInputElement>(null);
  const activeDoctorSrRef = useRef<number | null>(null);

  useEffect(() => {
    if (!doctor) {
      activeDoctorSrRef.current = null;
      return;
    }

    if (activeDoctorSrRef.current !== doctor.sr) {
      activeDoctorSrRef.current = doctor.sr;
      setPharmacyName(existingStock?.pharmacyName || '');
      const qtyDraft: Record<string, string> = {};
      const rateDraft: Record<string, string> = {};
      const schemeDraft: Record<string, string> = {};
      const mrpDraft: Record<string, string> = {};

      products.forEach((p) => {
        const val = existingStock?.quantities?.[p.id];
        qtyDraft[p.id] = typeof val === 'number' && Number.isFinite(val) ? String(val) : '';

        const rateVal = existingStock?.purchaseRates?.[p.id];
        rateDraft[p.id] =
          typeof rateVal === 'number' && Number.isFinite(rateVal) ? String(rateVal) : '';

        schemeDraft[p.id] = existingStock?.schemes?.[p.id] || '';

        const mrpVal = existingStock?.mrps?.[p.id];
        mrpDraft[p.id] =
          typeof mrpVal === 'number' && Number.isFinite(mrpVal) ? String(mrpVal) : '';
      });

      setQuantitiesDraft(qtyDraft);
      setPurchaseRatesDraft(rateDraft);
      setSchemesDraft(schemeDraft);
      setMrpsDraft(mrpDraft);
      setNote(existingStock?.note || '');
      setFormError('');
      setBrandFilter('all');
      setSkuSearch('');
      setShowQuickAddProduct(false);
      setQuickProdName('');
      setQuickProdFamily('Other');
      setQuickProdPack('');
      setQuickProdThreshold('5');
      setQuickProdQty('0');
      setQuickProdRate('');
      setQuickProdScheme('');
      setQuickProdMrp('');
      setQuickProdError('');
      setEditingProductId(null);
      setEditProdError('');
      setConfirmDeleteProductId(null);
    }
  }, [doctor, existingStock, products]);

  const isProductEnteredInDraft = (productId: string) =>
    (quantitiesDraft[productId] ?? '').trim() !== '' ||
    (purchaseRatesDraft[productId] ?? '').trim() !== '' ||
    (schemesDraft[productId] ?? '').trim() !== '' ||
    (mrpsDraft[productId] ?? '').trim() !== '';

  const trackedDraftCount = useMemo(
    () => products.filter((p) => isProductEnteredInDraft(p.id)).length,
    [products, quantitiesDraft, purchaseRatesDraft, schemesDraft, mrpsDraft]
  );

  const familyCounts = useMemo(() => {
    const counts: Record<ProductBrandFamily, number> = {
      Vildapride: 0,
      Empapro: 0,
      'Diapride-MS': 0,
      'Diapride-M': 0,
      Meconerv: 0,
      Other: 0,
    };
    for (const p of products) {
      counts[inferProductBrandFamily(p)] += 1;
    }
    return counts;
  }, [products]);

  const visibleProducts = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return products.filter((p) => {
      const fam = inferProductBrandFamily(p);
      if (brandFilter === 'tracked') {
        if (!isProductEnteredInDraft(p.id)) return false;
      } else if (brandFilter !== 'all' && fam !== brandFilter) {
        return false;
      }

      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchComp = (p.composition || '').toLowerCase().includes(q);
        const matchFam = fam.toLowerCase().includes(q);
        return matchName || matchComp || matchFam;
      }
      return true;
    });
  }, [products, brandFilter, skuSearch, quantitiesDraft, purchaseRatesDraft, schemesDraft, mrpsDraft]);

  if (!doctor) return null;

  const setQtyValue = (productId: string, value: string) => {
    setQuantitiesDraft((prev) => ({
      ...prev,
      [productId]: value,
    }));
  };

  const adjustQty = (productId: string, delta: number) => {
    setQuantitiesDraft((prev) => {
      const raw = prev[productId];
      const current =
        raw === '' || raw === undefined ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
      const next = Math.max(0, current + delta);
      return {
        ...prev,
        [productId]: String(next),
      };
    });
  };

  const hasCatalogDefaults = products.some(
    (p) =>
      p.defaultPurchaseRate !== undefined ||
      p.defaultMrp !== undefined ||
      Boolean(p.defaultScheme)
  );

  const handleApplyCatalogDefaults = () => {
    setPurchaseRatesDraft((prev) => {
      const next = { ...prev };
      visibleProducts.forEach((p) => {
        if ((next[p.id] ?? '').trim() === '' && p.defaultPurchaseRate !== undefined) {
          next[p.id] = String(p.defaultPurchaseRate);
        }
      });
      return next;
    });
    setMrpsDraft((prev) => {
      const next = { ...prev };
      visibleProducts.forEach((p) => {
        if ((next[p.id] ?? '').trim() === '' && p.defaultMrp !== undefined) {
          next[p.id] = String(p.defaultMrp);
        }
      });
      return next;
    });
    setSchemesDraft((prev) => {
      const next = { ...prev };
      visibleProducts.forEach((p) => {
        if ((next[p.id] ?? '').trim() === '' && p.defaultScheme) {
          next[p.id] = p.defaultScheme;
        }
      });
      return next;
    });
  };

  const handleQuickAddProduct = () => {
    const validation = validateProductInput(products, {
      name: quickProdName,
      pack: quickProdPack,
      lowStockThreshold: quickProdThreshold,
      brandFamily: quickProdFamily,
      defaultPurchaseRate: quickProdRate,
      defaultMrp: quickProdMrp,
      defaultScheme: quickProdScheme,
    });

    if (!validation.valid) {
      setQuickProdError(validation.error);
      quickNameRef.current?.focus();
      return;
    }

    const created = onAddProduct({
      name: validation.normalizedName,
      pack: validation.pack,
      lowStockThreshold: validation.lowStockThreshold,
      ...(validation.brandFamily ? { brandFamily: validation.brandFamily } : {}),
      ...(validation.defaultPurchaseRate !== undefined
        ? { defaultPurchaseRate: validation.defaultPurchaseRate }
        : {}),
      ...(validation.defaultMrp !== undefined ? { defaultMrp: validation.defaultMrp } : {}),
      ...(validation.defaultScheme ? { defaultScheme: validation.defaultScheme } : {}),
    });

    const trimmedQty = quickProdQty.trim();
    const initialQtyStr =
      trimmedQty === ''
        ? '0'
        : String(Math.max(0, Math.floor(Number(trimmedQty) || 0)));

    setQuantitiesDraft((prev) => ({
      ...prev,
      [created.id]: initialQtyStr,
    }));
    if (validation.defaultPurchaseRate !== undefined) {
      setPurchaseRatesDraft((prev) => ({
        ...prev,
        [created.id]: String(validation.defaultPurchaseRate),
      }));
    }
    if (validation.defaultScheme) {
      setSchemesDraft((prev) => ({
        ...prev,
        [created.id]: validation.defaultScheme!,
      }));
    }
    if (validation.defaultMrp !== undefined) {
      setMrpsDraft((prev) => ({
        ...prev,
        [created.id]: String(validation.defaultMrp),
      }));
    }

    setQuickProdName('');
    setQuickProdFamily('Other');
    setQuickProdPack('');
    setQuickProdThreshold('5');
    setQuickProdQty('0');
    setQuickProdRate('');
    setQuickProdScheme('');
    setQuickProdMrp('');
    setQuickProdError('');
    setShowQuickAddProduct(false);
  };

  const startEditProduct = (product: ProductItem) => {
    setEditingProductId(product.id);
    setEditProdName(product.name);
    setEditProdPack(product.pack);
    setEditProdThreshold(String(product.lowStockThreshold));
    setEditProdQty(quantitiesDraft[product.id] ?? '');
    setEditProdError('');
    setConfirmDeleteProductId(null);
    setShowQuickAddProduct(false);
    window.setTimeout(() => editNameRef.current?.focus(), 0);
  };

  const cancelEditProduct = () => {
    setEditingProductId(null);
    setEditProdError('');
  };

  const saveEditProduct = (productId: string) => {
    const existingProduct = products.find((p) => p.id === productId);
    const validation = validateProductInput(
      products,
      {
        name: editProdName,
        pack: editProdPack,
        lowStockThreshold: editProdThreshold,
      },
      productId
    );

    if (!validation.valid) {
      setEditProdError(validation.error);
      editNameRef.current?.focus();
      return;
    }

    onUpdateProduct({
      ...(existingProduct || {}),
      id: productId,
      name: validation.normalizedName,
      pack: validation.pack,
      lowStockThreshold: validation.lowStockThreshold,
    });

    const trimmedEditQty = editProdQty.trim();
    setQuantitiesDraft((prev) => ({
      ...prev,
      [productId]:
        trimmedEditQty === ''
          ? ''
          : String(Math.max(0, Math.floor(Number(trimmedEditQty) || 0))),
    }));

    setEditingProductId(null);
    setEditProdError('');
  };

  const handleConfirmDeleteProduct = (productId: string) => {
    onDeleteProduct(productId);
    setQuantitiesDraft((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setPurchaseRatesDraft((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setSchemesDraft((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setMrpsDraft((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    if (editingProductId === productId) {
      setEditingProductId(null);
      setEditProdError('');
    }
    setConfirmDeleteProductId(null);
  };

  const handleAppendNoteTag = (tag: string) => {
    const trimmed = note.trim();
    if (!trimmed.includes(tag)) {
      setNote(trimmed ? `${trimmed} | ${tag}` : tag);
    }
    noteRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const resolvedQuantities: Record<string, number> = {};
    const resolvedRates: Record<string, number> = {};
    const resolvedSchemes: Record<string, string> = {};
    const resolvedMrps: Record<string, number> = {};

    for (const p of products) {
      const rawQty = (quantitiesDraft[p.id] ?? '').trim();
      if (rawQty !== '') {
        const num = Number(rawQty);
        if (!Number.isFinite(num) || num < 0) {
          setFormError(`Stock quantity for ${p.name} must be 0 or greater.`);
          return;
        }
        resolvedQuantities[p.id] = Math.max(0, Math.floor(num));
      }

      const parsedRate = parseOptionalPrice(purchaseRatesDraft[p.id]);
      if (!parsedRate.valid) {
        setFormError(`Purchase Rate (₹) for ${p.name} must be a valid non-negative amount.`);
        return;
      }
      if (parsedRate.value !== undefined) {
        resolvedRates[p.id] = parsedRate.value;
      }

      const parsedMrp = parseOptionalPrice(mrpsDraft[p.id]);
      if (!parsedMrp.valid) {
        setFormError(`M.R.P. (₹) for ${p.name} must be a valid non-negative amount.`);
        return;
      }
      if (parsedMrp.value !== undefined) {
        resolvedMrps[p.id] = parsedMrp.value;
      }

      const trimmedScheme = (schemesDraft[p.id] ?? '').trim();
      if (trimmedScheme) {
        resolvedSchemes[p.id] = trimmedScheme;
      }
    }

    const trimmedPharmacy = pharmacyName.trim();
    const trimmedNote = note.trim();
    const hasAnything =
      Boolean(trimmedPharmacy) ||
      Boolean(trimmedNote) ||
      Object.keys(resolvedQuantities).length > 0 ||
      Object.keys(resolvedRates).length > 0 ||
      Object.keys(resolvedSchemes).length > 0 ||
      Object.keys(resolvedMrps).length > 0;

    if (!hasAnything) {
      onClearStock(doctor.sr);
      return;
    }

    onSaveStock(doctor.sr, {
      pharmacyName: trimmedPharmacy,
      quantities: resolvedQuantities,
      ...(Object.keys(resolvedRates).length > 0 ? { purchaseRates: resolvedRates } : {}),
      ...(Object.keys(resolvedSchemes).length > 0 ? { schemes: resolvedSchemes } : {}),
      ...(Object.keys(resolvedMrps).length > 0 ? { mrps: resolvedMrps } : {}),
      updatedAt: new Date().toISOString(),
      note: trimmedNote || undefined,
    });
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
        aria-labelledby="pharmacyStockModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Boxes size={17} className="text-teal-400 shrink-0" />
              <h3 id="pharmacyStockModalTitle" className="text-sm sm:text-base font-bold truncate">
                Pharmacy Stock &amp; Rates ·{' '}
                <span className="font-mono tabular-nums">#{doctor.sr}</span> DR. {doctor.name}
              </h3>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">{doctor.location}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pharmacy stock modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {formError && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {formError}
            </div>
          )}

          {/* Attached Pharmacy Name */}
          <div>
            <label
              htmlFor="pharmacyNameInput"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              1. Attached Pharmacy / Medical Store Name
            </label>
            <div className="relative">
              <Store
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="pharmacyNameInput"
                type="text"
                value={pharmacyName}
                onChange={(e) => setPharmacyName(e.target.value)}
                placeholder="e.g. Clinic Counter Pharmacy or Shree Ganesh Medicals"
                className="w-full h-10 pl-9 pr-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
          </div>

          {/* Product Stock Quantities, Purchase Rate, Scheme & MRP */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                2. Available Product Stock, Purchase Rate, Scheme &amp; M.R.P.
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasCatalogDefaults && (
                  <button
                    type="button"
                    onClick={handleApplyCatalogDefaults}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-md border border-slate-200 transition-colors whitespace-nowrap"
                  >
                    Fill Catalog Defaults
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickAddProduct((v) => !v);
                    setQuickProdError('');
                    setEditingProductId(null);
                    setConfirmDeleteProductId(null);
                  }}
                  className="text-xs font-semibold text-teal-800 hover:text-teal-900 bg-teal-50 px-2.5 py-1 rounded-md border border-teal-200 transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <PackagePlus size={13} />
                  <span>{showQuickAddProduct ? 'Hide Add Product' : 'Add Product'}</span>
                </button>
              </div>
            </div>

            {showQuickAddProduct && (
              <div className="p-3 rounded-xl border border-teal-200 bg-teal-50/50 space-y-2.5">
                <div className="text-xs font-semibold text-teal-950">
                  Add Product Directly to Catalog &amp; Pharmacy Stock
                </div>
                {quickProdError && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {quickProdError}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="quickProdNameInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Product Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      ref={quickNameRef}
                      id="quickProdNameInput"
                      type="text"
                      value={quickProdName}
                      onChange={(e) => {
                        setQuickProdName(e.target.value);
                        if (quickProdError) setQuickProdError('');
                      }}
                      placeholder="e.g. DIAPRIDE-M 0.5 FORTE"
                      className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="quickProdFamilySelect"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Brand Range
                    </label>
                    <select
                      id="quickProdFamilySelect"
                      value={quickProdFamily}
                      onChange={(e) => setQuickProdFamily(e.target.value as ProductBrandFamily)}
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="Vildapride">Vildapride</option>
                      <option value="Empapro">Empapro</option>
                      <option value="Diapride-MS">Diapride-MS</option>
                      <option value="Diapride-M">Diapride-M</option>
                      <option value="Meconerv">Meconerv</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="quickProdPackInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Pack / Unit
                    </label>
                    <input
                      id="quickProdPackInput"
                      type="text"
                      value={quickProdPack}
                      onChange={(e) => setQuickProdPack(e.target.value)}
                      placeholder="10s Strip"
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label
                      htmlFor="quickProdThresholdInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Low
                    </label>
                    <input
                      id="quickProdThresholdInput"
                      type="number"
                      min={0}
                      value={quickProdThreshold}
                      onChange={(e) => setQuickProdThreshold(e.target.value)}
                      className="w-full h-8 px-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="quickProdQtyInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Qty
                    </label>
                    <input
                      id="quickProdQtyInput"
                      type="number"
                      min={0}
                      value={quickProdQty}
                      onChange={(e) => setQuickProdQty(e.target.value)}
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="quickProdRateInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Purchase Rate (₹)
                    </label>
                    <input
                      id="quickProdRateInput"
                      type="number"
                      min={0}
                      step="0.01"
                      value={quickProdRate}
                      onChange={(e) => setQuickProdRate(e.target.value)}
                      placeholder="e.g. 110"
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="quickProdSchemeInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Scheme
                    </label>
                    <input
                      id="quickProdSchemeInput"
                      type="text"
                      value={quickProdScheme}
                      onChange={(e) => setQuickProdScheme(e.target.value)}
                      placeholder="e.g. 10+1"
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="quickProdMrpInput"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      M.R.P. (₹)
                    </label>
                    <input
                      id="quickProdMrpInput"
                      type="number"
                      min={0}
                      step="0.01"
                      value={quickProdMrp}
                      onChange={(e) => setQuickProdMrp(e.target.value)}
                      placeholder="e.g. 150"
                      className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleQuickAddProduct}
                      className="w-full h-8 px-3 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Brand Range Filter Bar & Quick SKU Search */}
            {products.length > 0 && (
              <div className="space-y-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setBrandFilter('all')}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors ${
                        brandFilter === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      All ({products.length})
                    </button>
                    {trackedDraftCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBrandFilter(brandFilter === 'tracked' ? 'all' : 'tracked')
                        }
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors ${
                          brandFilter === 'tracked'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        Entered ({trackedDraftCount})
                      </button>
                    )}
                    {DTF1_BRAND_FAMILIES.map((meta) => {
                      const count = familyCounts[meta.id];
                      if (count === 0) return null;
                      const active = brandFilter === meta.id;
                      return (
                        <button
                          key={meta.id}
                          type="button"
                          onClick={() => setBrandFilter(active ? 'all' : meta.id)}
                          className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
                          }`}
                        >
                          {meta.id} ({count})
                        </button>
                      );
                    })}
                    {familyCounts.Other > 0 && (
                      <button
                        type="button"
                        onClick={() => setBrandFilter(brandFilter === 'Other' ? 'all' : 'Other')}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors ${
                          brandFilter === 'Other'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
                        }`}
                      >
                        Other ({familyCounts.Other})
                      </button>
                    )}
                  </div>

                  <div className="relative w-full sm:w-52 shrink-0">
                    <Search
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={skuSearch}
                      onChange={(e) => setSkuSearch(e.target.value)}
                      placeholder="Filter SKU / molecule..."
                      aria-label="Filter product SKUs in stock modal"
                      className="w-full h-7 pl-7 pr-6 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    {skuSearch && (
                      <button
                        type="button"
                        onClick={() => setSkuSearch('')}
                        aria-label="Clear SKU search"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {products.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                No products in catalog. Click <strong>Add Product</strong> above to add one.
              </div>
            ) : visibleProducts.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500 space-y-2">
                <div>No SKUs matched your brand range filter or search.</div>
                <button
                  type="button"
                  onClick={() => {
                    setBrandFilter('all');
                    setSkuSearch('');
                  }}
                  className="text-teal-700 font-semibold hover:underline"
                >
                  Show all {products.length} products
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {visibleProducts.map((product) => {
                  const raw = (quantitiesDraft[product.id] ?? '').trim();
                  const hasValue = raw !== '';
                  const numericQty = hasValue ? Math.max(0, Math.floor(Number(raw) || 0)) : 0;
                  const status = hasValue
                    ? getProductStockStatus(numericQty, product.lowStockThreshold)
                    : null;

                  const rateNum = Number((purchaseRatesDraft[product.id] ?? '').trim());
                  const hasValidRate =
                    (purchaseRatesDraft[product.id] ?? '').trim() !== '' &&
                    Number.isFinite(rateNum) &&
                    rateNum >= 0;
                  const linePurchaseTotal =
                    hasValue && hasValidRate ? roundCurrency(numericQty * rateNum) : null;

                  const isEditing = editingProductId === product.id;
                  const isConfirmingDelete = confirmDeleteProductId === product.id;
                  const fam = inferProductBrandFamily(product);
                  const famMeta = getBrandFamilyMeta(fam);

                  if (isEditing) {
                    return (
                      <div key={product.id} className="p-3 bg-slate-50/90 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Edit Product &amp; Stock Settings
                          </span>
                          <span className="text-[11px] text-slate-500 truncate">
                            {product.name}
                          </span>
                        </div>

                        {editProdError && (
                          <p role="alert" className="text-xs font-medium text-rose-700">
                            {editProdError}
                          </p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                          <div className="sm:col-span-5">
                            <label
                              htmlFor={`editProdName-${product.id}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Product Name
                            </label>
                            <input
                              ref={editNameRef}
                              id={`editProdName-${product.id}`}
                              type="text"
                              value={editProdName}
                              onChange={(e) => {
                                setEditProdName(e.target.value);
                                if (editProdError) setEditProdError('');
                              }}
                              aria-label={`Edit name for ${product.name}`}
                              className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <label
                              htmlFor={`editProdPack-${product.id}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Pack / Unit
                            </label>
                            <input
                              id={`editProdPack-${product.id}`}
                              type="text"
                              value={editProdPack}
                              onChange={(e) => setEditProdPack(e.target.value)}
                              aria-label={`Edit pack for ${product.name}`}
                              className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label
                              htmlFor={`editProdThreshold-${product.id}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Low Alert (&le;)
                            </label>
                            <input
                              id={`editProdThreshold-${product.id}`}
                              type="number"
                              min={0}
                              value={editProdThreshold}
                              onChange={(e) => setEditProdThreshold(e.target.value)}
                              aria-label={`Edit low threshold for ${product.name}`}
                              className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label
                              htmlFor={`editProdQty-${product.id}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Stock Qty
                            </label>
                            <input
                              id={`editProdQty-${product.id}`}
                              type="number"
                              min={0}
                              value={editProdQty}
                              onChange={(e) => setEditProdQty(e.target.value)}
                              placeholder="—"
                              aria-label={`Edit stock quantity for ${product.name}`}
                              className="w-full h-8 px-2 bg-white border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={cancelEditProduct}
                            aria-label={`Cancel editing ${product.name}`}
                            className="h-8 px-2.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditProduct(product.id)}
                            aria-label={`Save product changes for ${product.name}`}
                            className="h-8 px-3 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <Check size={13} />
                            <span>Save Changes</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={product.id} className="p-3 bg-white space-y-2.5">
                      {/* Top header: Product name, range badge, composition, Edit & Delete */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-bold text-slate-900">
                              {product.name}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                famMeta?.badgeClass ||
                                'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {fam}
                            </span>
                          </div>
                          {product.composition && (
                            <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                              {product.composition}
                            </div>
                          )}
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            <span>{product.pack}</span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-mono tabular-nums">
                              Low &le; {product.lowStockThreshold}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            {status === null ? (
                              <span className="text-slate-400 font-medium">Not Recorded</span>
                            ) : status === 'out_of_stock' ? (
                              <span className="text-rose-700 font-semibold">
                                {getStockStatusLabel(status)}
                              </span>
                            ) : status === 'low_stock' ? (
                              <span className="text-amber-700 font-semibold">
                                {getStockStatusLabel(status)}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">
                                {getStockStatusLabel(status)}
                              </span>
                            )}
                            {linePurchaseTotal !== null && linePurchaseTotal > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-teal-800">
                                  Value {formatCurrencyINR(linePurchaseTotal)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditProduct(product)}
                            aria-label={`Edit ${product.name}`}
                            title="Edit product & stock settings"
                            className="h-8 px-2 rounded-md border border-slate-200 bg-slate-50 hover:border-teal-600 text-slate-700 hover:text-teal-800 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                          >
                            <PenLine size={12} />
                            <span>Edit</span>
                          </button>
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteProduct(product.id)}
                                aria-label={`Confirm delete ${product.name}`}
                                className="h-8 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProductId(null)}
                                aria-label={`Cancel delete ${product.name}`}
                                className="h-8 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteProductId(product.id)}
                              aria-label={`Delete ${product.name}`}
                              title="Delete product from catalog"
                              className="h-8 w-8 rounded-md border border-slate-200 bg-white hover:border-rose-300 text-slate-500 hover:text-rose-700 flex items-center justify-center transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Controls grid: Qty, Purchase Rate, Scheme, M.R.P. */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-4">
                          <span className="block text-[11px] font-medium text-slate-600 mb-1">
                            Stock Qty
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => adjustQty(product.id, -1)}
                              aria-label={`Decrease quantity for ${product.name}`}
                              className="w-8 h-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors shrink-0"
                            >
                              <Minus size={13} />
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={quantitiesDraft[product.id] ?? ''}
                              onChange={(e) => setQtyValue(product.id, e.target.value)}
                              placeholder="—"
                              aria-label={`Quantity for ${product.name}`}
                              className="w-full min-w-0 h-9 px-2 text-center bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => adjustQty(product.id, 1)}
                              aria-label={`Increase quantity for ${product.name}`}
                              className="w-8 h-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors shrink-0"
                            >
                              <Plus size={13} />
                            </button>
                            {hasValue && (
                              <button
                                type="button"
                                onClick={() => setQtyValue(product.id, '')}
                                aria-label={`Clear quantity for ${product.name}`}
                                title="Clear count"
                                className="h-9 px-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 shrink-0"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <label
                            htmlFor={`purchaseRate-${product.id}`}
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Purchase Rate (₹)
                          </label>
                          <input
                            id={`purchaseRate-${product.id}`}
                            type="number"
                            min={0}
                            step="0.01"
                            value={purchaseRatesDraft[product.id] ?? ''}
                            onChange={(e) =>
                              setPurchaseRatesDraft((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              product.defaultPurchaseRate !== undefined
                                ? String(product.defaultPurchaseRate)
                                : '0.00'
                            }
                            aria-label={`Purchase rate for ${product.name}`}
                            className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label
                            htmlFor={`scheme-${product.id}`}
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Scheme
                          </label>
                          <input
                            id={`scheme-${product.id}`}
                            type="text"
                            value={schemesDraft[product.id] ?? ''}
                            onChange={(e) =>
                              setSchemesDraft((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            placeholder={product.defaultScheme || 'e.g. 10+1'}
                            aria-label={`Scheme for ${product.name}`}
                            className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`mrp-${product.id}`}
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            M.R.P. (₹)
                          </label>
                          <input
                            id={`mrp-${product.id}`}
                            type="number"
                            min={0}
                            step="0.01"
                            value={mrpsDraft[product.id] ?? ''}
                            onChange={(e) =>
                              setMrpsDraft((prev) => ({
                                ...prev,
                                [product.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              product.defaultMrp !== undefined ? String(product.defaultMrp) : '0.00'
                            }
                            aria-label={`M.R.P. for ${product.name}`}
                            className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                          />
                        </div>
                      </div>

                      {/* Quick scheme preset buttons */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-400">Quick scheme:</span>
                        {QUICK_SCHEME_PRESETS.map((preset) => {
                          const isSelected = (schemesDraft[product.id] ?? '').trim() === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                setSchemesDraft((prev) => ({
                                  ...prev,
                                  [product.id]: isSelected ? '' : preset,
                                }))
                              }
                              className={`px-2 py-0.5 rounded border transition-colors ${
                                isSelected
                                  ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-teal-500 hover:text-teal-800'
                              }`}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pharmacy Note */}
          <div>
            <label
              htmlFor="pharmacyNoteTextarea"
              className="block text-xs font-bold text-slate-900 mb-1.5"
            >
              3. Pharmacy / Replenishment Note (Optional)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_PHARMACY_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleAppendNoteTag(tag)}
                  className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-md hover:bg-slate-200 transition-colors"
                >
                  + {tag}
                </button>
              ))}
            </div>
            <textarea
              ref={noteRef}
              id="pharmacyNoteTextarea"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. POB collected for 10 strips, stockist delivery tomorrow..."
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {existingStock && (
                <button
                  type="button"
                  onClick={() => onClearStock(doctor.sr)}
                  className="h-9 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Trash2 size={13} />
                  <span>Clear Record</span>
                </button>
              )}
              {onOpenRcpaModal && (
                <button
                  type="button"
                  onClick={() => {
                    const targetSr = doctor.sr;
                    onClose();
                    onOpenRcpaModal(targetSr);
                  }}
                  className="h-9 px-3 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ClipboardList size={13} />
                  <span>Take RCPA Audit</span>
                </button>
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
                className="h-9 px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
              >
                Save Stock &amp; Rates
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, Package, PenLine, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { DTF1_BRAND_FAMILIES, DTF1_DEFAULT_PRODUCTS } from '../data/dtf1Portfolio';
import { QUICK_SCHEME_PRESETS } from '../data/doctors';
import type { ProductBrandFamily, ProductItem } from '../types';
import { getBrandFamilyMeta, inferProductBrandFamily } from '../utils/dtf1Logic';
import { formatCurrencyINR, normalizeProductName, validateProductInput } from '../utils/pharmacyStock';

interface ProductCatalogModalProps {
  isOpen: boolean;
  products: ProductItem[];
  onClose: () => void;
  onAddProduct: (product: Omit<ProductItem, 'id'>) => void;
  onUpdateProduct: (product: ProductItem) => void;
  onDeleteProduct: (productId: string) => void;
  onSyncDtf1Catalog?: () => void;
}

const BRAND_FAMILY_OPTIONS: ProductBrandFamily[] = [
  'Vildapride',
  'Empapro',
  'Diapride-MS',
  'Diapride-M',
  'Meconerv',
  'Other',
];

export const ProductCatalogModal: React.FC<ProductCatalogModalProps> = ({
  isOpen,
  products,
  onClose,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onSyncDtf1Catalog,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [brandFamilyInput, setBrandFamilyInput] = useState<ProductBrandFamily>('Other');
  const [compositionInput, setCompositionInput] = useState('');
  const [packInput, setPackInput] = useState('');
  const [thresholdInput, setThresholdInput] = useState('5');
  const [defaultRateInput, setDefaultRateInput] = useState('');
  const [defaultMrpInput, setDefaultMrpInput] = useState('');
  const [defaultSchemeInput, setDefaultSchemeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [familyFilter, setFamilyFilter] = useState<'all' | ProductBrandFamily>('all');
  const [catalogSearch, setCatalogSearch] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editBrandFamily, setEditBrandFamily] = useState<ProductBrandFamily>('Other');
  const [editComposition, setEditComposition] = useState('');
  const [editPack, setEditPack] = useState('');
  const [editThreshold, setEditThreshold] = useState('5');
  const [editRate, setEditRate] = useState('');
  const [editMrp, setEditMrp] = useState('');
  const [editScheme, setEditScheme] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNameInput('');
    setBrandFamilyInput('Other');
    setCompositionInput('');
    setPackInput('');
    setThresholdInput('5');
    setDefaultRateInput('');
    setDefaultMrpInput('');
    setDefaultSchemeInput('');
    setErrorMsg('');
    setFamilyFilter('all');
    setCatalogSearch('');
    setEditingId(null);
    setConfirmDeleteId(null);
  }, [isOpen]);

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

  const missingDtf1Count = useMemo(() => {
    const existingNames = new Set(products.map((p) => normalizeProductName(p.name)));
    return DTF1_DEFAULT_PRODUCTS.filter((d) => !existingNames.has(normalizeProductName(d.name))).length;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      const fam = inferProductBrandFamily(p);
      if (familyFilter !== 'all' && fam !== familyFilter) return false;
      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchComp = (p.composition || '').toLowerCase().includes(q);
        const matchFam = fam.toLowerCase().includes(q);
        return matchName || matchComp || matchFam;
      }
      return true;
    });
  }, [products, familyFilter, catalogSearch]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateProductInput(products, {
      name: nameInput,
      pack: packInput,
      lowStockThreshold: thresholdInput,
      brandFamily: brandFamilyInput,
      composition: compositionInput,
      defaultPurchaseRate: defaultRateInput,
      defaultMrp: defaultMrpInput,
      defaultScheme: defaultSchemeInput,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error);
      nameInputRef.current?.focus();
      return;
    }

    onAddProduct({
      name: validation.normalizedName,
      pack: validation.pack,
      lowStockThreshold: validation.lowStockThreshold,
      ...(validation.brandFamily ? { brandFamily: validation.brandFamily } : {}),
      ...(validation.composition ? { composition: validation.composition } : {}),
      ...(validation.defaultPurchaseRate !== undefined
        ? { defaultPurchaseRate: validation.defaultPurchaseRate }
        : {}),
      ...(validation.defaultMrp !== undefined ? { defaultMrp: validation.defaultMrp } : {}),
      ...(validation.defaultScheme ? { defaultScheme: validation.defaultScheme } : {}),
    });

    setNameInput('');
    setBrandFamilyInput('Other');
    setCompositionInput('');
    setPackInput('');
    setThresholdInput('5');
    setDefaultRateInput('');
    setDefaultMrpInput('');
    setDefaultSchemeInput('');
    setErrorMsg('');
    nameInputRef.current?.focus();
  };

  const startEdit = (product: ProductItem) => {
    setEditingId(product.id);
    setEditName(product.name);
    setEditBrandFamily(inferProductBrandFamily(product));
    setEditComposition(product.composition || '');
    setEditPack(product.pack);
    setEditThreshold(String(product.lowStockThreshold));
    setEditRate(
      product.defaultPurchaseRate !== undefined ? String(product.defaultPurchaseRate) : ''
    );
    setEditMrp(product.defaultMrp !== undefined ? String(product.defaultMrp) : '');
    setEditScheme(product.defaultScheme || '');
    setConfirmDeleteId(null);
    setErrorMsg('');
  };

  const saveEdit = (product: ProductItem) => {
    const validation = validateProductInput(
      products,
      {
        name: editName,
        pack: editPack,
        lowStockThreshold: editThreshold,
        brandFamily: editBrandFamily,
        composition: editComposition,
        defaultPurchaseRate: editRate,
        defaultMrp: editMrp,
        defaultScheme: editScheme,
      },
      product.id
    );
    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }

    onUpdateProduct({
      ...product,
      name: validation.normalizedName,
      pack: validation.pack,
      lowStockThreshold: validation.lowStockThreshold,
      brandFamily: validation.brandFamily,
      composition: validation.composition,
      defaultPurchaseRate: validation.defaultPurchaseRate,
      defaultMrp: validation.defaultMrp,
      defaultScheme: validation.defaultScheme,
    });
    setEditingId(null);
    setErrorMsg('');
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
        aria-labelledby="productCatalogModalTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0 gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Package size={17} className="text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h3 id="productCatalogModalTitle" className="text-sm sm:text-base font-bold truncate">
                Micro Labs DTF 1 Product Catalog &amp; Default Rates
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Organized by Brand Range with molecule compositions, PTR, schemes &amp; M.R.P.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product catalog modal"
            className="text-slate-300 hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <datalist id="catalog-scheme-presets">
            {QUICK_SCHEME_PRESETS.map((preset) => (
              <option key={preset} value={preset} />
            ))}
          </datalist>

          {onSyncDtf1Catalog && missingDtf1Count > 0 && (
            <div className="p-3 rounded-xl border border-sky-200 bg-sky-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs text-sky-950">
                <strong className="font-bold">
                  {missingDtf1Count} Micro Labs DTF 1 SKU{missingDtf1Count === 1 ? '' : 's'}
                </strong>{' '}
                available to merge into your catalog without overwriting existing stock or rates.
              </div>
              <button
                type="button"
                onClick={onSyncDtf1Catalog}
                className="h-8 px-3 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw size={13} />
                <span>Sync DTF 1 Catalog</span>
              </button>
            </div>
          )}

          {/* Add New Product Form */}
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
          >
            <div className="text-xs font-bold text-slate-900">Add New Product SKU</div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label
                  htmlFor="newProductNameInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Product / Brand Name <span className="text-rose-600">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id="newProductNameInput"
                  type="text"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="e.g. DIAPRIDE-M 0.5 FORTE"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="newProductFamilySelect"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Brand Range
                </label>
                <select
                  id="newProductFamilySelect"
                  value={brandFamilyInput}
                  onChange={(e) => setBrandFamilyInput(e.target.value as ProductBrandFamily)}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {BRAND_FAMILY_OPTIONS.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="newProductPackInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Pack / Unit
                </label>
                <input
                  id="newProductPackInput"
                  type="text"
                  value={packInput}
                  onChange={(e) => setPackInput(e.target.value)}
                  placeholder="10s Strip"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="newProductThresholdInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Low Alert (&le;)
                </label>
                <input
                  id="newProductThresholdInput"
                  type="number"
                  min={0}
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-12">
                <label
                  htmlFor="newProductCompositionInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Molecule Composition (Optional)
                </label>
                <input
                  id="newProductCompositionInput"
                  type="text"
                  value={compositionInput}
                  onChange={(e) => setCompositionInput(e.target.value)}
                  placeholder="e.g. Glimepiride 0.5 mg + Metformin 1000 mg SR Tablets"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="newProductRateInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Default Purchase Rate (₹)
                </label>
                <input
                  id="newProductRateInput"
                  type="number"
                  min={0}
                  step="0.01"
                  value={defaultRateInput}
                  onChange={(e) => setDefaultRateInput(e.target.value)}
                  placeholder="Optional PTR"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="newProductSchemeInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Default Scheme
                </label>
                <input
                  id="newProductSchemeInput"
                  type="text"
                  list="catalog-scheme-presets"
                  value={defaultSchemeInput}
                  onChange={(e) => setDefaultSchemeInput(e.target.value)}
                  placeholder="e.g. 10+1"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="newProductMrpInput"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Default M.R.P. (₹)
                </label>
                <input
                  id="newProductMrpInput"
                  type="number"
                  min={0}
                  step="0.01"
                  value={defaultMrpInput}
                  onChange={(e) => setDefaultMrpInput(e.target.value)}
                  placeholder="Optional MRP"
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus size={14} />
                <span>Add Product</span>
              </button>
            </div>
          </form>

          {/* Brand Range Filter & Search */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Layers size={14} className="text-teal-700" />
                <span className="font-bold text-slate-900">Active Product Catalog</span>
                <span className="font-mono tabular-nums text-slate-500">
                  ({filteredProducts.length} / {products.length} SKUs)
                </span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search brand or molecule..."
                  aria-label="Search product catalog"
                  className="w-full h-8 pl-8 pr-7 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
                {catalogSearch && (
                  <button
                    type="button"
                    onClick={() => setCatalogSearch('')}
                    aria-label="Clear catalog search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFamilyFilter('all')}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                  familyFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All ({products.length})
              </button>
              {DTF1_BRAND_FAMILIES.map((meta) => {
                const count = familyCounts[meta.id];
                if (count === 0) return null;
                const active = familyFilter === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setFamilyFilter(active ? 'all' : meta.id)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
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
                  onClick={() => setFamilyFilter(familyFilter === 'Other' ? 'all' : 'Other')}
                  className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                    familyFilter === 'Other'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
                  }`}
                >
                  Other ({familyCounts.Other})
                </button>
              )}
            </div>

            {filteredProducts.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                {products.length === 0
                  ? 'No products in catalog yet. Add your first product above to begin tracking pharmacy stocks.'
                  : 'No SKUs matched your brand range or molecule search.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {filteredProducts.map((product) => {
                  const isEditing = editingId === product.id;
                  const isConfirmingDelete = confirmDeleteId === product.id;
                  const fam = inferProductBrandFamily(product);
                  const famMeta = getBrandFamilyMeta(fam);

                  return (
                    <div key={product.id} className="p-3 bg-white">
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Product Name
                              </label>
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                aria-label={`Edit name for ${product.name}`}
                                className="w-full h-8 px-2.5 bg-slate-50 border border-slate-300 rounded-md text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Brand Range
                              </label>
                              <select
                                value={editBrandFamily}
                                onChange={(e) =>
                                  setEditBrandFamily(e.target.value as ProductBrandFamily)
                                }
                                aria-label={`Edit brand range for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              >
                                {BRAND_FAMILY_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Pack / Unit
                              </label>
                              <input
                                type="text"
                                value={editPack}
                                onChange={(e) => setEditPack(e.target.value)}
                                aria-label={`Edit pack for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Low (&le;)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={editThreshold}
                                onChange={(e) => setEditThreshold(e.target.value)}
                                aria-label={`Edit low threshold for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-12">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Composition
                              </label>
                              <input
                                type="text"
                                value={editComposition}
                                onChange={(e) => setEditComposition(e.target.value)}
                                aria-label={`Edit composition for ${product.name}`}
                                className="w-full h-8 px-2.5 bg-slate-50 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Default Rate (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={editRate}
                                onChange={(e) => setEditRate(e.target.value)}
                                placeholder="—"
                                aria-label={`Edit default purchase rate for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Default Scheme
                              </label>
                              <input
                                type="text"
                                list="catalog-scheme-presets"
                                value={editScheme}
                                onChange={(e) => setEditScheme(e.target.value)}
                                placeholder="e.g. 10+1"
                                aria-label={`Edit default scheme for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Default M.R.P. (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={editMrp}
                                onChange={(e) => setEditMrp(e.target.value)}
                                placeholder="—"
                                aria-label={`Edit default MRP for ${product.name}`}
                                className="w-full h-8 px-2 bg-slate-50 border border-slate-300 rounded-md text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel editing product"
                              className="h-8 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEdit(product)}
                              aria-label={`Save changes for ${product.name}`}
                              className="h-8 px-3 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1"
                            >
                              <Check size={13} />
                              <span>Save</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                              <div className="mt-0.5 text-[11px] text-slate-600 leading-snug">
                                {product.composition}
                              </div>
                            )}
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                              <span>{product.pack}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-mono tabular-nums">
                                Low alert &le; {product.lowStockThreshold}
                              </span>
                              {product.defaultPurchaseRate !== undefined && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700">
                                    Rate {formatCurrencyINR(product.defaultPurchaseRate)}
                                  </span>
                                </>
                              )}
                              {product.defaultScheme && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="font-medium text-teal-800">
                                    Scheme {product.defaultScheme}
                                  </span>
                                </>
                              )}
                              {product.defaultMrp !== undefined && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700">
                                    MRP {formatCurrencyINR(product.defaultMrp)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEdit(product)}
                              aria-label={`Edit ${product.name}`}
                              className="h-8 px-2.5 rounded-md bg-slate-50 border border-slate-200 hover:border-teal-600 text-slate-700 hover:text-teal-800 text-xs font-medium flex items-center gap-1 transition-colors"
                            >
                              <PenLine size={12} />
                              <span>Edit</span>
                            </button>

                            {isConfirmingDelete ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProduct(product.id);
                                  setConfirmDeleteId(null);
                                }}
                                aria-label={`Confirm delete ${product.name}`}
                                className="h-8 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                              >
                                <Trash2 size={12} />
                                <span>Confirm</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(product.id)}
                                aria-label={`Delete ${product.name}`}
                                className="h-8 w-8 rounded-md bg-white border border-slate-200 hover:border-rose-300 text-slate-500 hover:text-rose-700 flex items-center justify-center transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

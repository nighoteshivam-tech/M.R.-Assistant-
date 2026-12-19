import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  MapPin,
  Package,
  PenLine,
  Plus,
  Search,
  StickyNote,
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
  StockFilterValue,
} from '../types';
import { getBrandFamilyMeta, inferProductBrandFamily } from '../utils/dtf1Logic';
import {
  filterDoctorsForStockView,
  formatCurrencyINR,
  getDoctorStockSummary,
  getProductStockStatus,
  getStockStatusLabel,
  getTerritoryBrandFamilyStats,
  getTerritoryStockSummary,
} from '../utils/pharmacyStock';
import {
  calculateRcpaAuditMetrics,
  filterRcpaAudits,
  getRcpaBrandFamilySummary,
  getTerritoryRcpaSummary,
} from '../utils/rcpa';

interface PharmacyStockViewProps {
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits: RcpaAuditRecord[];
  onOpenStockModal: (sr: number) => void;
  onOpenProductCatalog: () => void;
  onOpenRxGuide?: () => void;
  onExportStockCSV: () => void;
  onOpenRcpaModal: (sr: number | null, existingAudit?: RcpaAuditRecord | null) => void;
  onDeleteRcpaAudit: (auditId: string) => void;
  onExportRcpaCSV: () => void;
}

type StockViewSubTab = 'stock' | 'rcpa';

const STOCK_FILTER_TABS: { id: StockFilterValue; label: string }[] = [
  { id: 'all', label: 'All Doctors' },
  { id: 'tracked', label: 'Updated Only' },
  { id: 'needs_restock', label: 'Needs Restock' },
  { id: 'untracked', label: 'Not Recorded' },
];

function formatUpdatedDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatAuditDateLabel(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const PharmacyStockView: React.FC<PharmacyStockViewProps> = ({
  allDoctors,
  locationCounts,
  products,
  pharmacyStocks,
  rcpaAudits,
  onOpenStockModal,
  onOpenProductCatalog,
  onOpenRxGuide,
  onExportStockCSV,
  onOpenRcpaModal,
  onDeleteRcpaAudit,
  onExportRcpaCSV,
}) => {
  const [subTab, setSubTab] = useState<StockViewSubTab>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilterValue>('all');
  const [productFilter, setProductFilter] = useState('all');
  const [expandedBrandFamily, setExpandedBrandFamily] = useState<ProductBrandFamily | null>(null);

  // RCPA filters
  const [rcpaSearch, setRcpaSearch] = useState('');
  const [rcpaAreaFilter, setRcpaAreaFilter] = useState('all');
  const [rcpaPeriodFilter, setRcpaPeriodFilter] = useState<'all' | RcpaPeriod>('all');
  const [confirmDeleteAuditId, setConfirmDeleteAuditId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const rcpaSearchRef = useRef<HTMLInputElement>(null);

  const doctorsBySr = useMemo(() => {
    const map: Record<number, BaseDoctor> = {};
    for (const d of allDoctors) map[d.sr] = d;
    return map;
  }, [allDoctors]);

  const territorySummary = useMemo(
    () => getTerritoryStockSummary(allDoctors, pharmacyStocks, products),
    [allDoctors, pharmacyStocks, products]
  );

  const brandFamilyStats = useMemo(
    () => getTerritoryBrandFamilyStats(allDoctors, pharmacyStocks, products),
    [allDoctors, pharmacyStocks, products]
  );

  const groupedProducts = useMemo(() => {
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
    const groups: { family: ProductBrandFamily; label: string; items: ProductItem[] }[] = [];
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

  const rcpaSummary = useMemo(
    () => getTerritoryRcpaSummary(rcpaAudits, allDoctors),
    [rcpaAudits, allDoctors]
  );

  const rcpaBrandFamilySummary = useMemo(
    () => getRcpaBrandFamilySummary(rcpaAudits, products),
    [rcpaAudits, products]
  );

  const filteredDoctors = useMemo(
    () =>
      filterDoctorsForStockView(allDoctors, pharmacyStocks, products, {
        searchQuery,
        areaFilter,
        stockFilter,
        productFilter,
      }),
    [allDoctors, pharmacyStocks, products, searchQuery, areaFilter, stockFilter, productFilter]
  );

  const filteredAudits = useMemo(
    () =>
      filterRcpaAudits(rcpaAudits, doctorsBySr, {
        searchQuery: rcpaSearch,
        areaFilter: rcpaAreaFilter,
        periodFilter: rcpaPeriodFilter,
      }),
    [rcpaAudits, doctorsBySr, rcpaSearch, rcpaAreaFilter, rcpaPeriodFilter]
  );

  const clearFilters = () => {
    setSearchQuery('');
    setAreaFilter('all');
    setStockFilter('all');
    setProductFilter('all');
  };

  return (
    <div className="space-y-4">
      {/* Header & Sub-view Switcher */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Pharmacy Stock, Rates, Schemes &amp; RCPA Audit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Track stock quantities, purchase rates, schemes, M.R.P., and Retail Chemist
              Prescription Audits at each doctor&apos;s pharmacy.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
            {onOpenRxGuide && (
              <button
                type="button"
                onClick={onOpenRxGuide}
                className="h-10 sm:h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen size={14} className="text-teal-400 shrink-0" />
                <span>DTF 1 Rx Guide</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenRcpaModal(null, null)}
              className="h-10 sm:h-9 px-3.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus size={14} className="shrink-0" />
              <span>Take RCPA Audit</span>
            </button>

            <button
              type="button"
              onClick={onOpenProductCatalog}
              className="h-10 sm:h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Package size={14} className="shrink-0" />
              <span>
                Manage Products (<span className="tabular-nums">{products.length}</span>)
              </span>
            </button>

            <button
              type="button"
              onClick={subTab === 'stock' ? onExportStockCSV : onExportRcpaCSV}
              className="h-10 sm:h-9 px-3 rounded-lg bg-white border border-slate-300 hover:border-slate-400 text-slate-800 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet size={14} className="text-emerald-700 shrink-0" />
              <span>{subTab === 'stock' ? 'Export Stock CSV' : 'Export RCPA CSV'}</span>
            </button>
          </div>
        </div>

        {/* Sub-view Tabs */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          <div className="grid grid-cols-2 sm:inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 gap-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setSubTab('stock')}
              className={`h-10 sm:h-8 px-2.5 sm:px-3 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                subTab === 'stock'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Boxes size={14} className="shrink-0" />
              <span className="truncate">Stock &amp; Rates</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('rcpa')}
              className={`h-10 sm:h-8 px-2.5 sm:px-3 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                subTab === 'rcpa'
                  ? 'bg-indigo-700 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <ClipboardList size={14} className="shrink-0" />
              <span className="truncate">
                RCPA Audits (<span className="tabular-nums">{rcpaAudits.length}</span>)
              </span>
            </button>
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            {subTab === 'stock'
              ? `${territorySummary.totalPharmaciesTracked} pharmacies tracked`
              : `${rcpaSummary.auditedDoctorsCount} doctors audited · ${rcpaSummary.overallOwnSharePercent.toFixed(1)}% Own Share`}
          </span>
        </div>

        {subTab === 'stock' ? (
          <>
            {/* Flat 4-Column Stock Metrics Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 pt-3 border-t border-slate-100">
              <div>
                <span className="text-xs text-slate-500 block">Pharmacies Updated</span>
                <strong className="tabular-nums text-lg font-bold text-slate-900">
                  {territorySummary.totalPharmaciesTracked}{' '}
                  <span className="text-xs font-medium text-slate-400">
                    / {allDoctors.length}
                  </span>
                </strong>
              </div>

              <div className="lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Total Units &amp; Value</span>
                <strong className="tabular-nums text-lg font-bold text-teal-800 whitespace-nowrap">
                  {territorySummary.totalUnitsAcrossTerritory} units
                </strong>
                <span className="block text-xs tabular-nums text-slate-500 mt-0.5 leading-snug">
                  {territorySummary.totalPurchaseValueAcrossTerritory > 0
                    ? `Purchase Value ${formatCurrencyINR(territorySummary.totalPurchaseValueAcrossTerritory)}`
                    : 'Add rates to value stock'}
                </span>
              </div>

              <div className="border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Active Product SKUs</span>
                <strong className="tabular-nums text-lg font-bold text-slate-900">
                  {products.length}
                </strong>
              </div>

              <div className="border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Restock Alerts</span>
                <button
                  type="button"
                  onClick={() =>
                    setStockFilter((prev) =>
                      prev === 'needs_restock' ? 'all' : 'needs_restock'
                    )
                  }
                  className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
                >
                  <strong
                    className={`tabular-nums text-base sm:text-lg font-bold whitespace-nowrap ${
                      territorySummary.totalPharmaciesNeedingRestock > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {territorySummary.totalPharmaciesNeedingRestock} Pharmacies
                  </strong>
                  <span className="block text-xs tabular-nums text-slate-500 group-hover:text-teal-800 mt-0.5">
                    {territorySummary.totalLowAlerts} Low · {territorySummary.totalOutAlerts} Out
                  </span>
                </button>
              </div>
            </div>

            {/* Brand-Range Territory Totals (Expandable to Individual SKUs) */}
            {brandFamilyStats.length > 0 && (
              <div className="pt-3.5 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">
                    DTF 1 Brand Range Stock (Click a range to inspect &amp; filter SKUs)
                  </span>
                  {productFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setProductFilter('all')}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Clear SKU filter
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {brandFamilyStats.map((stat) => {
                    const isExpanded = expandedBrandFamily === stat.family;
                    const meta = getBrandFamilyMeta(stat.family);
                    return (
                      <button
                        key={stat.family}
                        type="button"
                        onClick={() =>
                          setExpandedBrandFamily(isExpanded ? null : stat.family)
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs transition-colors flex items-center gap-2 text-left ${
                          isExpanded
                            ? 'bg-slate-900 text-white border-slate-900'
                            : meta?.badgeClass || 'bg-slate-50 text-slate-800 border-slate-200'
                        }`}
                      >
                        <span className="font-bold">{stat.family}</span>
                        <span
                          className={`tabular-nums text-xs ${
                            isExpanded ? 'text-slate-300' : 'opacity-75'
                          }`}
                        >
                          {stat.skuCount} SKUs
                        </span>
                        <span
                          className={`tabular-nums font-semibold ${
                            isExpanded ? 'text-teal-300' : 'text-teal-800'
                          }`}
                        >
                          {stat.totalUnits} u
                        </span>
                        {stat.alertCount > 0 && (
                          <span
                            className={`tabular-nums text-xs font-semibold ${
                              isExpanded ? 'text-amber-300' : 'text-amber-700'
                            }`}
                          >
                            ({stat.alertCount} Alert{stat.alertCount === 1 ? '' : 's'})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {expandedBrandFamily && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap gap-1.5">
                    {products
                      .filter((p) => inferProductBrandFamily(p) === expandedBrandFamily)
                      .map((product) => {
                        const stat = territorySummary.productStats[product.id];
                        const isSelected = productFilter === product.id;
                        const alertCount = (stat?.lowCount || 0) + (stat?.outCount || 0);
                        return (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() =>
                              setProductFilter(isSelected ? 'all' : product.id)
                            }
                            className={`max-w-full px-2.5 py-1 rounded-md border text-xs transition-colors flex flex-wrap items-center gap-x-1.5 text-left ${
                              isSelected
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-teal-600'
                            }`}
                          >
                            <span className="font-semibold">{product.name}</span>
                            <span
                              className={`font-mono tabular-nums ${
                                isSelected ? 'text-teal-100' : 'text-teal-800 font-semibold'
                              }`}
                            >
                              {stat?.totalUnits || 0} {product.pack}
                            </span>
                            {alertCount > 0 && (
                              <span
                                className={`font-mono tabular-nums text-[11px] font-semibold ${
                                  isSelected ? 'text-amber-200' : 'text-amber-700'
                                }`}
                              >
                                ({alertCount})
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* Flat 4-Column RCPA Metrics Row + Brand-Family Share Breakdown */
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <span className="text-xs text-slate-500 block">RCPA Audits Recorded</span>
                <strong className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {rcpaSummary.totalAudits}
                </strong>
              </div>

              <div className="lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Pharmacies Audited</span>
                <strong className="font-mono tabular-nums text-lg font-bold text-slate-900">
                  {rcpaSummary.auditedDoctorsCount}{' '}
                  <span className="text-xs font-medium text-slate-400">/ {allDoctors.length}</span>
                </strong>
              </div>

              <div className="border-t pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Own vs Competitor Rx</span>
                <strong className="font-mono tabular-nums text-lg font-bold text-teal-800">
                  {rcpaSummary.totalOwnUnits}{' '}
                  <span className="text-xs font-medium text-slate-400">vs</span>{' '}
                  <span className="text-amber-700">{rcpaSummary.totalCompetitorUnits}</span>
                </strong>
                <span className="block text-[11px] font-mono tabular-nums text-slate-500">
                  {rcpaSummary.totalMarketUnits} total market Rx units
                </span>
              </div>

              <div className="border-t pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:border-slate-200 lg:pl-4">
                <span className="text-xs text-slate-500 block">Territory Own Rx Share</span>
                <strong className="font-mono tabular-nums text-lg font-bold text-indigo-800">
                  {rcpaSummary.overallOwnSharePercent.toFixed(1)}%
                </strong>
              </div>
            </div>

            {rcpaBrandFamilySummary.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-600 mb-2">
                  RCPA Rx Share by DTF 1 Brand Range
                </div>
                <div className="flex flex-wrap gap-2">
                  {rcpaBrandFamilySummary.map((item) => {
                    const meta = getBrandFamilyMeta(item.family);
                    return (
                      <div
                        key={item.family}
                        className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-2 ${
                          meta?.badgeClass || 'bg-slate-50 text-slate-800 border-slate-200'
                        }`}
                      >
                        <span className="font-bold">{item.family}</span>
                        <span className="font-mono tabular-nums text-[11px]">
                          {item.totalOwnUnits} vs {item.totalCompetitorUnits} Rx
                        </span>
                        <span className="font-mono tabular-nums font-bold text-indigo-800">
                          {item.ownSharePercent.toFixed(1)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {subTab === 'stock' ? (
        <>
          {/* Search & Filter Controls */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor, Sr. No., area, pharmacy, scheme (e.g. 10+1), or note..."
                  aria-label="Search doctor pharmacy stock"
                  className="w-full h-10 pl-10 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchRef.current?.focus();
                    }}
                    aria-label="Clear stock search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <select
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                aria-label="Filter pharmacy stock by area"
                className="h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="all">All Areas ({allDoctors.length})</option>
                {locationCounts.map(([loc, count]) => (
                  <option key={loc} value={loc}>
                    {loc} ({count})
                  </option>
                ))}
              </select>

              <select
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
                aria-label="Filter by product SKU"
                className="h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="all">All Products ({products.length})</option>
                {groupedProducts.map((grp) => (
                  <optgroup key={grp.family} label={grp.label}>
                    {grp.items.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Segmented Stock Status Filter */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                {STOCK_FILTER_TABS.map((tab) => {
                  const isActive = stockFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStockFilter(tab.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-slate-600">
                Showing{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {filteredDoctors.length}
                </strong>{' '}
                doctors
              </span>
            </div>
          </section>

          {/* Stock List / Table */}
          {filteredDoctors.length === 0 ? (
            <section className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <Boxes size={20} />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                No pharmacy stock records matched your filter
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Adjust your search query, product selection, or stock status filter to see doctors.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                Reset Stock Filters
              </button>
            </section>
          ) : (
            <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 w-60">Doctor &amp; Pharmacy</th>
                      <th className="py-3 px-4">Product Stock, Rate, Scheme &amp; M.R.P.</th>
                      <th className="py-3 px-4 w-44 text-right">Units &amp; Value</th>
                      <th className="py-3 px-4 w-24">Updated</th>
                      <th className="py-3 px-4 w-48 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredDoctors.map((doc) => {
                      const record = pharmacyStocks[doc.sr];
                      const summary = getDoctorStockSummary(record, products);
                      const latestAudit = rcpaSummary.latestAuditByDoctor[doc.sr];
                      const latestMetrics = latestAudit
                        ? calculateRcpaAuditMetrics(latestAudit)
                        : null;

                      return (
                        <tr
                          key={doc.sr}
                          className="hover:bg-slate-50/70 transition-colors align-top"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-baseline gap-1.5">
                              <span className="font-mono tabular-nums text-slate-500 font-semibold">
                                #{doc.sr}
                              </span>
                              <span className="font-bold text-slate-900 text-sm">
                                DR. {doc.name}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={11} className="text-teal-700" />
                                {doc.location}
                              </span>
                              {record?.pharmacyName && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                                    <Store size={11} className="text-slate-500" />
                                    {record.pharmacyName}
                                  </span>
                                </>
                              )}
                            </div>
                            {record?.note && (
                              <div className="mt-1 text-[11px] text-amber-800 flex items-center gap-1">
                                <StickyNote size={11} className="text-amber-600 shrink-0" />
                                <span className="truncate max-w-[220px]">{record.note}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            {!summary.hasRecord ? (
                              <span className="text-slate-400">No stock or pricing record yet</span>
                            ) : (
                              <div className="space-y-1.5">
                                {products.map((p) => {
                                  const qty = record?.quantities?.[p.id];
                                  const hasQty = typeof qty === 'number' && Number.isFinite(qty);
                                  const rate = record?.purchaseRates?.[p.id];
                                  const hasRate = typeof rate === 'number' && Number.isFinite(rate);
                                  const scheme = record?.schemes?.[p.id]?.trim();
                                  const mrp = record?.mrps?.[p.id];
                                  const hasMrp = typeof mrp === 'number' && Number.isFinite(mrp);

                                  if (!hasQty && !hasRate && !scheme && !hasMrp) return null;

                                  const safeQty = hasQty ? Math.max(0, Math.floor(qty!)) : null;
                                  const status =
                                    safeQty !== null
                                      ? getProductStockStatus(safeQty, p.lowStockThreshold)
                                      : null;

                                  return (
                                    <div
                                      key={p.id}
                                      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug"
                                    >
                                      <span className="font-semibold text-slate-800">{p.name}</span>
                                      {safeQty !== null && status !== null && (
                                        <>
                                          <span aria-hidden="true" className="text-slate-300">
                                            ·
                                          </span>
                                          <span className="font-mono tabular-nums font-bold text-slate-900">
                                            {safeQty} {p.pack}
                                          </span>
                                          <span
                                            className={`font-semibold ${
                                              status === 'out_of_stock'
                                                ? 'text-rose-700'
                                                : status === 'low_stock'
                                                ? 'text-amber-700'
                                                : 'text-emerald-700'
                                            }`}
                                          >
                                            ({getStockStatusLabel(status)})
                                          </span>
                                        </>
                                      )}
                                      {hasRate && (
                                        <>
                                          <span aria-hidden="true" className="text-slate-300">
                                            ·
                                          </span>
                                          <span className="font-mono tabular-nums text-slate-700">
                                            Rate {formatCurrencyINR(rate!)}
                                          </span>
                                        </>
                                      )}
                                      {scheme && (
                                        <>
                                          <span aria-hidden="true" className="text-slate-300">
                                            ·
                                          </span>
                                          <span className="font-semibold text-teal-800">
                                            Scheme {scheme}
                                          </span>
                                        </>
                                      )}
                                      {hasMrp && (
                                        <>
                                          <span aria-hidden="true" className="text-slate-300">
                                            ·
                                          </span>
                                          <span className="font-mono tabular-nums text-slate-600">
                                            MRP {formatCurrencyINR(mrp!)}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                                {summary.trackedProductsCount === 0 &&
                                  summary.pricedProductsCount === 0 &&
                                  summary.schemedProductsCount === 0 && (
                                    <span className="text-slate-400">
                                      Pharmacy named · No product quantities or rates entered yet
                                    </span>
                                  )}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {summary.hasRecord ? (
                              <div>
                                <div className="font-bold text-slate-900 text-sm">
                                  {summary.totalUnits} units
                                </div>
                                {summary.totalPurchaseValue > 0 && (
                                  <div className="text-[11px] font-semibold text-teal-800">
                                    {formatCurrencyINR(summary.totalPurchaseValue)}
                                  </div>
                                )}
                                {summary.needsRestock ? (
                                  <div className="mt-0.5 text-[11px] font-semibold text-amber-700 inline-flex items-center justify-end gap-1">
                                    <AlertTriangle size={11} />
                                    <span>
                                      {summary.outOfStockCount > 0 &&
                                        `${summary.outOfStockCount} Out`}
                                      {summary.outOfStockCount > 0 &&
                                        summary.lowStockCount > 0 &&
                                        ' · '}
                                      {summary.lowStockCount > 0 && `${summary.lowStockCount} Low`}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
                                    All Healthy
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                            {formatUpdatedDate(record?.updatedAt)}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenStockModal(doc.sr)}
                                aria-label={`Update pharmacy stock for #${doc.sr} DR. ${doc.name}`}
                                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                                  summary.hasRecord
                                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                                    : 'bg-white text-teal-800 border-teal-300 hover:bg-teal-700 hover:text-white hover:border-teal-700'
                                }`}
                              >
                                {summary.hasRecord ? 'Update Stock' : 'Add Stock'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenRcpaModal(doc.sr, null)}
                                aria-label={`Take RCPA audit for #${doc.sr} DR. ${doc.name}`}
                                title="Take RCPA Audit"
                                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                                  latestMetrics
                                    ? 'bg-indigo-50 text-indigo-900 border-indigo-300 hover:bg-indigo-100'
                                    : 'bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-700 hover:text-white hover:border-indigo-700'
                                }`}
                              >
                                {latestMetrics
                                  ? `RCPA ${latestMetrics.ownSharePercent.toFixed(0)}%`
                                  : 'RCPA'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="lg:hidden divide-y divide-slate-200">
                {filteredDoctors.map((doc) => {
                  const record = pharmacyStocks[doc.sr];
                  const summary = getDoctorStockSummary(record, products);
                  const latestAudit = rcpaSummary.latestAuditByDoctor[doc.sr];
                  const latestMetrics = latestAudit
                    ? calculateRcpaAuditMetrics(latestAudit)
                    : null;

                  return (
                    <div key={doc.sr} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                              #{doc.sr}
                            </span>
                            <h3 className="text-sm font-bold text-slate-900 break-words">
                              DR. {doc.name}
                            </h3>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                            <span>{doc.location}</span>
                            {record?.pharmacyName && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="font-semibold text-slate-800">
                                  {record.pharmacyName}
                                </span>
                              </>
                            )}
                            {summary.totalPurchaseValue > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-teal-800">
                                  {formatCurrencyINR(summary.totalPurchaseValue)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenStockModal(doc.sr)}
                            aria-label={`Update pharmacy stock for #${doc.sr} DR. ${doc.name}`}
                            className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                              summary.hasRecord
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-teal-800 border-teal-300'
                            }`}
                          >
                            {summary.hasRecord ? 'Update' : 'Add Stock'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenRcpaModal(doc.sr, null)}
                            aria-label={`Take RCPA audit for #${doc.sr} DR. ${doc.name}`}
                            className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                              latestMetrics
                                ? 'bg-indigo-50 text-indigo-900 border-indigo-300'
                                : 'bg-white text-indigo-800 border-indigo-200'
                            }`}
                          >
                            {latestMetrics
                              ? `RCPA ${latestMetrics.ownSharePercent.toFixed(0)}%`
                              : 'RCPA'}
                          </button>
                        </div>
                      </div>

                      {summary.hasRecord && (
                        <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                          {products.map((p) => {
                            const qty = record?.quantities?.[p.id];
                            const hasQty = typeof qty === 'number' && Number.isFinite(qty);
                            const rate = record?.purchaseRates?.[p.id];
                            const hasRate = typeof rate === 'number' && Number.isFinite(rate);
                            const scheme = record?.schemes?.[p.id]?.trim();
                            const mrp = record?.mrps?.[p.id];
                            const hasMrp = typeof mrp === 'number' && Number.isFinite(mrp);
                            if (!hasQty && !hasRate && !scheme && !hasMrp) return null;

                            const safeQty = hasQty ? Math.max(0, Math.floor(qty!)) : null;
                            const status =
                              safeQty !== null
                                ? getProductStockStatus(safeQty, p.lowStockThreshold)
                                : null;

                            return (
                              <div key={p.id} className="space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-slate-800 font-medium truncate">
                                    {p.name}
                                  </span>
                                  {safeQty !== null && status !== null && (
                                    <span className="font-mono tabular-nums shrink-0">
                                      <strong className="text-slate-900">{safeQty}</strong>{' '}
                                      <span
                                        className={`font-sans font-semibold ml-1 ${
                                          status === 'out_of_stock'
                                            ? 'text-rose-700'
                                            : status === 'low_stock'
                                            ? 'text-amber-700'
                                            : 'text-emerald-700'
                                        }`}
                                      >
                                        {getStockStatusLabel(status)}
                                      </span>
                                    </span>
                                  )}
                                </div>
                                {(hasRate || scheme || hasMrp) && (
                                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600 font-mono tabular-nums">
                                    {hasRate && <span>Rate {formatCurrencyINR(rate!)}</span>}
                                    {scheme && (
                                      <span className="font-sans font-semibold text-teal-800">
                                        Scheme: {scheme}
                                      </span>
                                    )}
                                    {hasMrp && <span>MRP {formatCurrencyINR(mrp!)}</span>}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {record?.note && (
                            <div className="pt-1 text-[11px] text-amber-800 flex items-center gap-1">
                              <StickyNote size={11} className="text-amber-600 shrink-0" />
                              <span>{record.note}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        /* RCPA Audits Sub-view */
        <>
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={rcpaSearchRef}
                  type="text"
                  value={rcpaSearch}
                  onChange={(e) => setRcpaSearch(e.target.value)}
                  placeholder="Search doctor, pharmacy, own brand, competitor brand, or RCPA notes..."
                  aria-label="Search RCPA audits"
                  className="w-full h-10 pl-10 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                />
                {rcpaSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setRcpaSearch('');
                      rcpaSearchRef.current?.focus();
                    }}
                    aria-label="Clear RCPA search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <select
                value={rcpaAreaFilter}
                onChange={(e) => setRcpaAreaFilter(e.target.value)}
                aria-label="Filter RCPA audits by area"
                className="h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">All Areas</option>
                {locationCounts.map(([loc]) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                value={rcpaPeriodFilter}
                onChange={(e) => setRcpaPeriodFilter(e.target.value as 'all' | RcpaPeriod)}
                aria-label="Filter RCPA audits by period"
                className="h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="all">All Windows</option>
                <option value="monthly">Monthly Rx</option>
                <option value="weekly">Weekly Rx</option>
              </select>
            </div>
          </section>

          {filteredAudits.length === 0 ? (
            <section className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <ClipboardList size={20} />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                {rcpaAudits.length === 0
                  ? 'No RCPA audits recorded yet'
                  : 'No RCPA audits matched your filter'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                {rcpaAudits.length === 0
                  ? 'Capture Retail Chemist Prescription Audits to compare your brand movement against competitors at each attached pharmacy.'
                  : 'Clear your search query or change the area/period filters to view saved RCPA audits.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (rcpaAudits.length === 0) {
                    onOpenRcpaModal(null, null);
                  } else {
                    setRcpaSearch('');
                    setRcpaAreaFilter('all');
                    setRcpaPeriodFilter('all');
                  }
                }}
                className="h-9 px-4 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                {rcpaAudits.length === 0 ? 'Take First RCPA Audit' : 'Reset RCPA Filters'}
              </button>
            </section>
          ) : (
            <div className="space-y-3">
              {filteredAudits.map((audit) => {
                const doc = doctorsBySr[audit.doctorSr];
                const metrics = calculateRcpaAuditMetrics(audit);
                const isConfirming = confirmDeleteAuditId === audit.id;

                return (
                  <article
                    key={audit.id}
                    className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                            #{audit.doctorSr}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900">
                            {doc ? `DR. ${doc.name}` : `Doctor #${audit.doctorSr}`}
                          </h3>
                          {doc?.location && (
                            <span className="text-xs text-slate-500">· {doc.location}</span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                            <Store size={12} className="text-teal-700" />
                            {audit.pharmacyName}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatAuditDateLabel(audit.auditDate)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{audit.period === 'weekly' ? 'Weekly Rx' : 'Monthly Rx'}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="text-right font-mono tabular-nums mr-1">
                          <div
                            className={`text-sm font-bold ${
                              metrics.ownSharePercent >= 50
                                ? 'text-emerald-700'
                                : metrics.ownSharePercent >= 25
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {metrics.ownSharePercent.toFixed(1)}% Own Share
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {metrics.totalOwnUnits} vs {metrics.totalCompetitorUnits} Rx
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenRcpaModal(audit.doctorSr, audit)}
                          aria-label={`Edit RCPA audit for #${audit.doctorSr}`}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-indigo-500 text-slate-700 hover:text-indigo-800 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                        >
                          <PenLine size={12} />
                          <span>Edit</span>
                        </button>

                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRcpaAudit(audit.id);
                                setConfirmDeleteAuditId(null);
                              }}
                              className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAuditId(null)}
                              className="h-8 px-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAuditId(audit.id)}
                            aria-label={`Delete RCPA audit for #${audit.doctorSr}`}
                            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:border-rose-300 text-slate-500 hover:text-rose-700 flex items-center justify-center transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Own vs Competitor Breakdown Lines */}
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
                      {audit.items.map((item) => {
                        const lineTotal = item.ownRxUnits + item.competitorRxUnits;
                        const share =
                          lineTotal > 0 ? Math.round((item.ownRxUnits / lineTotal) * 1000) / 10 : 0;
                        return (
                          <div
                            key={item.id}
                            className="px-3 py-2 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-bold text-slate-900">{item.ownBrandName}</span>
                              <span className="font-mono tabular-nums font-semibold text-teal-800">
                                {item.ownRxUnits} Rx
                              </span>
                              <span className="text-slate-400">vs</span>
                              <span className="font-semibold text-slate-800">
                                {item.competitorBrandName}
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-amber-700">
                                {item.competitorRxUnits} Rx
                              </span>
                              {item.competitorMrp !== undefined && (
                                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                  (Comp. MRP {formatCurrencyINR(item.competitorMrp)})
                                </span>
                              )}
                            </div>

                            <div className="font-mono tabular-nums font-semibold text-indigo-800 shrink-0">
                              {share.toFixed(1)}% Own
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {audit.notes && (
                      <div className="text-xs text-slate-700 flex items-start gap-1.5 pt-0.5">
                        <StickyNote size={13} className="text-amber-600 mt-0.5 shrink-0" />
                        <span>{audit.notes}</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

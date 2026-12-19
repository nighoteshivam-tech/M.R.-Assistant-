import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  ListChecks,
  Loader2,
  LocateFixed,
  MapPin,
  MessageSquareQuote,
  PenLine,
  Search,
} from 'lucide-react';
import type {
  BaseDoctor,
  DoctorPharmacyStock,
  DoctorSchedule,
  ProductItem,
  RcpaAuditRecord,
} from '../types';
import { getDoctorStockSummary } from '../utils/pharmacyStock';
import { calculateRcpaAuditMetrics } from '../utils/rcpa';
import { hasSchedule } from '../utils/schedule';

const DEFAULT_CITY_COORDS = { latitude: 19.8762, longitude: 75.3433 };

interface MapsSearchPlace {
  name: string;
  url: string;
  reviewSnippets: string[];
}

interface MapsSearchResponse {
  answer: string;
  places: MapsSearchPlace[];
  usedCoords: { latitude: number; longitude: number } | null;
}

type CallActionCategory =
  | 'restock_pitch'
  | 'rcpa_defense'
  | 'clinical_detailing'
  | 'schedule_setup'
  | 'relationship_call'
  | 'other';

interface ScoredDecisionItem {
  id: string;
  label: string;
  subtitle?: string;
  doctorSr?: number;
  urgentFollowup: {
    probability: number;
    confidence: number;
    isUrgent: boolean;
  };
  actionCategory: {
    choice: CallActionCategory;
    confidence: number;
    probabilities: Record<string, number>;
  };
  priorityScore: {
    score: number;
    maxScore: number;
    normalized: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
}

const CATEGORY_META: Record<
  CallActionCategory,
  { label: string; badgeClass: string }
> = {
  restock_pitch: {
    label: 'Restock Pitch',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  rcpa_defense: {
    label: 'RCPA Defense',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  clinical_detailing: {
    label: 'Clinical Detailing',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  schedule_setup: {
    label: 'Schedule Setup',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
  },
  relationship_call: {
    label: 'Relationship Call',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  other: {
    label: 'General Follow-up',
    badgeClass: 'bg-slate-50 text-slate-700 border-slate-200',
  },
};

function safeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export const MapsSearchPanel: React.FC<{
  renderMarkdown: (content: string) => React.ReactNode;
  onOpenTerritoryMap?: () => void;
}> = ({ renderMarkdown, onOpenTerritoryMap }) => {
  const [query, setQuery] = useState('');
  const [useGps, setUseGps] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MapsSearchResponse | null>(null);
  const [lastQuery, setLastQuery] = useState('');

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is unavailable in this browser. Using city center.');
      return;
    }
    setGpsStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        });
        setUseGps(true);
        setGpsStatus('Using live GPS coordinates');
      },
      () => {
        setUseGps(false);
        setGpsCoords(null);
        setGpsStatus('Location denied. Using Chhatrapati Sambhajinagar center.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    e?.preventDefault();
    const q = (presetQuery ?? query).trim();
    if (!q) {
      setError('Enter a pharmacy, hospital, clinic, or area name to search.');
      return;
    }
    if (presetQuery) {
      setQuery(presetQuery);
    }
    setLoading(true);
    setError(null);
    setResult(null);

    const coords = useGps && gpsCoords ? gpsCoords : DEFAULT_CITY_COORDS;

    try {
      const res = await fetch('/api/search/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Maps search failed (${res.status})`);
      }
      setResult({
        answer: typeof data.answer === 'string' ? data.answer : '',
        places: Array.isArray(data.places) ? data.places : [],
        usedCoords: data.usedCoords ?? null,
      });
      setLastQuery(q);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Maps search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => void handleSearch(e)}
        className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MapPin size={15} className="text-teal-700 shrink-0" />
              <span>Find Clinics, Pharmacies &amp; Hospitals</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time local results grounded in Google Maps with verified place links.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRequestGps}
              className={`h-9 sm:h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                useGps
                  ? 'bg-teal-50 text-teal-800 border-teal-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-teal-500'
              }`}
            >
              <LocateFixed size={13} className="shrink-0" />
              <span>{useGps ? 'GPS Active' : 'Use My GPS'}</span>
            </button>
            {onOpenTerritoryMap && (
              <button
                type="button"
                onClick={onOpenTerritoryMap}
                className="h-9 sm:h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <MapPin size={13} className="shrink-0" />
                <span>Open Map</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pharmacy, clinic, or area…"
              className="w-full h-11 sm:h-10 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="h-11 sm:h-10 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <MapPin size={14} />}
            <span>Search Maps</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Try:</span>
            {[
              'Medical stores near CIDCO Chhatrapati Sambhajinagar',
              'Diabetes specialty hospitals near Hedgewar Hospital',
              'Pathology labs near Kranti Chowk Aurangabad',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void handleSearch(undefined, preset)}
                className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-900 transition-colors text-left"
              >
                {preset}
              </button>
            ))}
          </div>
          {gpsStatus && <span className="text-[11px] text-slate-500">{gpsStatus}</span>}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <Loader2 size={22} className="animate-spin text-teal-700 mx-auto" />
          <div className="text-xs font-semibold text-slate-700">
            Searching live Google Maps places…
          </div>
          <p className="text-[11px] text-slate-500">
            Gathering nearby clinics, pharmacies, and verified Maps links.
          </p>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <MapPin size={24} className="mx-auto text-slate-300" />
          <h4 className="text-sm font-semibold text-slate-800">
            Search live places around your territory
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Discover nearby chemists, diabetes hospitals, or diagnostic centers around Chhatrapati Sambhajinagar with direct Google Maps links and review snippets.
          </p>
        </div>
      )}

      {result && !loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">{lastQuery}</h4>
                <p className="text-[11px] text-teal-700 font-medium">
                  Grounded in live Google Maps data
                  {result.usedCoords
                    ? ` · ${result.usedCoords.latitude.toFixed(3)}, ${result.usedCoords.longitude.toFixed(3)}`
                    : ''}
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 shrink-0 tabular-nums">
                {result.places.length} place{result.places.length === 1 ? '' : 's'}
              </span>
            </div>

            {renderMarkdown(result.answer)}
          </div>

          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Verified Google Maps Places
            </h4>
            {result.places.length === 0 ? (
              <p className="text-xs text-slate-500">
                No direct Google Maps place links were returned for this query.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {result.places.map((place) => {
                  const safeUrl = safeExternalUrl(place.url);
                  if (!safeUrl) return null;
                  return (
                    <li
                      key={safeUrl}
                      className="rounded-lg border border-slate-200 hover:border-teal-500 bg-slate-50/40 p-3 space-y-2 transition-colors"
                    >
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-2 group"
                      >
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 group-hover:text-teal-800 leading-snug">
                          {place.name}
                        </span>
                        <ExternalLink size={13} className="text-teal-700 shrink-0 mt-0.5" />
                      </a>
                      {place.reviewSnippets.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-slate-100">
                          {place.reviewSnippets.map((snippet, idx) => (
                            <p
                              key={idx}
                              className="text-[11px] text-slate-600 flex items-start gap-1.5 leading-relaxed"
                            >
                              <MessageSquareQuote
                                size={12}
                                className="text-slate-400 shrink-0 mt-0.5"
                              />
                              <span>&ldquo;{snippet}&rdquo;</span>
                            </p>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface CallTriagePanelProps {
  allDoctors: BaseDoctor[];
  visitedSet: Set<number>;
  notesMap: Record<number, string>;
  schedulesMap: Record<number, DoctorSchedule>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits: RcpaAuditRecord[];
  onOpenDoctorSchedule: (sr: number) => void;
  onOpenDoctorOnMap?: (sr: number) => void;
}

export const CallTriagePanel: React.FC<CallTriagePanelProps> = ({
  allDoctors,
  visitedSet,
  notesMap,
  schedulesMap,
  products,
  pharmacyStocks,
  rcpaAudits,
  onOpenDoctorSchedule,
  onOpenDoctorOnMap,
}) => {
  const [mode, setMode] = useState<'batch' | 'note'>('batch');
  const [areaFilter, setAreaFilter] = useState<string>('priority_signals');
  const [batchSize, setBatchSize] = useState<number>(8);
  const [customNoteLabel, setCustomNoteLabel] = useState('');
  const [customNoteText, setCustomNoteText] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ScoredDecisionItem[] | null>(null);

  const uniqueAreas = useMemo(
    () => Array.from(new Set(allDoctors.map((d) => d.location))).sort((a, b) => a.localeCompare(b)),
    [allDoctors]
  );

  const candidateDoctors = useMemo(() => {
    const withSignals = allDoctors.map((doc) => {
      const stockRecord = pharmacyStocks[doc.sr];
      const stock = getDoctorStockSummary(stockRecord, products);
      const docAudits = rcpaAudits.filter((a) => a.doctorSr === doc.sr);
      const latestAudit = [...docAudits].sort((a, b) => b.auditDate.localeCompare(a.auditDate))[0];
      const rcpaMetrics = latestAudit ? calculateRcpaAuditMetrics(latestAudit) : null;
      const sched = schedulesMap[doc.sr];
      const note = (notesMap[doc.sr] || '').trim();
      const isVisited = visitedSet.has(doc.sr);
      const scheduled = hasSchedule(sched);

      let signalRank = 0;
      if (stock.outOfStockCount > 0) signalRank += 5;
      if (stock.lowStockCount > 0) signalRank += 3;
      if (note.length > 0) signalRank += 2;
      if (rcpaMetrics && rcpaMetrics.ownSharePercent < 50) signalRank += 2;
      if (sched?.priority === 'A') signalRank += 2;
      if (!isVisited) signalRank += 1;

      return {
        doc,
        stock,
        stockRecord,
        rcpaMetrics,
        sched,
        note,
        isVisited,
        scheduled,
        signalRank,
      };
    });

    const filtered =
      areaFilter === 'priority_signals'
        ? withSignals.sort((a, b) => b.signalRank - a.signalRank || a.doc.sr - b.doc.sr)
        : withSignals.filter((entry) => entry.doc.location === areaFilter);

    return filtered.slice(0, batchSize);
  }, [allDoctors, areaFilter, batchSize, notesMap, pharmacyStocks, products, rcpaAudits, schedulesMap, visitedSet]);

  const handleScoreBatch = async () => {
    if (candidateDoctors.length === 0) {
      setError('No doctors found in this filter to score.');
      return;
    }
    setLoading(true);
    setError(null);
    setResults(null);

    const items = candidateDoctors.map(
      ({ doc, stock, stockRecord, rcpaMetrics, sched, note, isVisited, scheduled }) => ({
        id: `doctor_${doc.sr}`,
        label: `#${doc.sr} DR. ${doc.name}`,
        subtitle: `${doc.location}${sched?.priority ? ` · Class ${sched.priority}` : ''}`,
        doctorSr: doc.sr,
        payload: {
          area: doc.location,
          visited_this_cycle: isVisited,
          has_schedule: scheduled,
          call_days: sched?.daily ? 'Daily Mon-Sat' : sched?.days.join(', ') || 'None',
          opd_slot: sched?.slot || 'Not set',
          priority_class: sched?.priority || 'Unassigned',
          pharmacy_tracked: stock.hasRecord,
          pharmacy_name: stockRecord?.pharmacyName || null,
          total_units: stock.totalUnits,
          out_of_stock_skus: stock.outOfStockCount,
          low_stock_skus: stock.lowStockCount,
          rcpa_own_share_percent: rcpaMetrics ? Number(rcpaMetrics.ownSharePercent.toFixed(1)) : null,
          rcpa_own_rx: rcpaMetrics?.totalOwnUnits ?? null,
          rcpa_competitor_rx: rcpaMetrics?.totalCompetitorUnits ?? null,
          field_note: note || 'None',
        },
      })
    );

    try {
      const res = await fetch('/api/decisions/score-calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Scoring failed (${res.status})`);
      }
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to score doctor calls right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleScoreNote = async (e?: React.FormEvent, preset?: { label: string; text: string }) => {
    e?.preventDefault();
    const text = (preset?.text ?? customNoteText).trim();
    const label = (preset?.label ?? customNoteLabel).trim() || 'Field Call Note';
    if (!text) {
      setError('Enter a call note, pharmacy message, or RCPA observation to evaluate.');
      return;
    }
    if (preset) {
      setCustomNoteLabel(preset.label);
      setCustomNoteText(preset.text);
    }
    setLoading(true);
    setError(null);
    setResults(null);

    try {
      const res = await fetch('/api/decisions/score-calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              id: 'custom_note',
              label,
              subtitle: 'Manual field update',
              payload: { field_note: text },
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Evaluation failed (${res.status})`);
      }
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to classify this note.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ListChecks size={15} className="text-teal-700 shrink-0" />
              <span>Smart Call Scoring &amp; Triage</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Calibrated urgency checks, next-action categorization, and 0–4 priority rubric scoring to sort calls fast.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200 gap-1 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setMode('batch');
                setResults(null);
                setError(null);
              }}
              className={`h-9 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                mode === 'batch' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sort Doctor Calls
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('note');
                setResults(null);
                setError(null);
              }}
              className={`h-9 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                mode === 'note' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Classify Note
            </button>
          </div>
        </div>

        {mode === 'batch' ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
            <div className="sm:col-span-6">
              <label
                htmlFor="triageAreaFilter"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Doctors to Evaluate
              </label>
              <select
                id="triageAreaFilter"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="w-full h-11 sm:h-10 px-3 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500/30"
              >
                <option value="priority_signals">
                  Top Signals (Stock alerts, notes, RCPA &amp; unvisited)
                </option>
                {uniqueAreas.map((area) => (
                  <option key={area} value={area}>
                    Area: {area}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="triageBatchSize"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Batch Size
              </label>
              <select
                id="triageBatchSize"
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                className="w-full h-11 sm:h-10 px-3 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500/30"
              >
                <option value={5}>Top 5 doctors</option>
                <option value={8}>Top 8 doctors</option>
                <option value={12}>Top 12 doctors</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <button
                type="button"
                disabled={loading || candidateDoctors.length === 0}
                onClick={() => void handleScoreBatch()}
                className="w-full h-11 sm:h-10 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
              >
                {loading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ClipboardCheck size={14} />
                )}
                <span>{loading ? 'Scoring…' : 'Score & Sort'}</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleScoreNote(e)} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <label
                  htmlFor="triageNoteLabel"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Doctor / Chemist Label
                </label>
                <input
                  id="triageNoteLabel"
                  type="text"
                  value={customNoteLabel}
                  onChange={(e) => setCustomNoteLabel(e.target.value)}
                  placeholder="e.g., Shree Medical · CIDCO"
                  className="w-full h-11 sm:h-10 px-3 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500/30"
                />
              </div>
              <div className="sm:col-span-8">
                <label
                  htmlFor="triageNoteText"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Call Note / Chemist Update
                </label>
                <input
                  id="triageNoteText"
                  type="text"
                  value={customNoteText}
                  onChange={(e) => setCustomNoteText(e.target.value)}
                  placeholder="e.g., Out of stock on Empapro 25mg; competitor pushing discount scheme"
                  className="w-full h-11 sm:h-10 px-3 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500/30"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400">Try:</span>
                {[
                  {
                    label: 'Chemist Stock Alert',
                    text: 'Empapro 10mg completely out of stock since yesterday; chemist asked for 10+1 scheme urgently.',
                  },
                  {
                    label: 'Competitor RCPA Shift',
                    text: 'Doctor started writing competitor glimepiride combination more often; own Rx share dropped below 40%.',
                  },
                  {
                    label: 'Routine Check-in',
                    text: 'Met doctor briefly after OPD; happy with samples, adequate stock available at attached medical store.',
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => void handleScoreNote(undefined, preset)}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-900"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={loading || !customNoteText.trim()}
                className="h-10 sm:h-9 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0"
              >
                {loading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ClipboardCheck size={14} />
                )}
                <span>Evaluate Note</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <Loader2 size={22} className="animate-spin text-teal-700 mx-auto" />
          <div className="text-xs font-semibold text-slate-700">
            Calculating calibrated priority scores…
          </div>
          <p className="text-[11px] text-slate-500">
            Running yes/no urgency, category routing, and 0–4 rubric checks.
          </p>
        </div>
      )}

      {!loading && !results && !error && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <ListChecks size={24} className="mx-auto text-slate-300" />
          <h4 className="text-sm font-semibold text-slate-800">
            Prioritize your next doctor calls
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {mode === 'batch'
              ? `Ready to evaluate ${candidateDoctors.length} doctors from your current selection and rank them by urgency and recommended action.`
              : 'Paste any call note or chemist message to immediately get calibrated urgency probability, rubric priority, and next-step category.'}
          </p>
        </div>
      )}

      {results && !loading && (
        <div className="space-y-2.5">
          {results.map((item, idx) => {
            const catMeta = CATEGORY_META[item.actionCategory.choice] ?? CATEGORY_META.other;
            const urgentPct = Math.round(item.urgentFollowup.probability * 100);
            const scorePct = Math.round(item.priorityScore.normalized * 100);
            const topProbs = Object.entries(item.actionCategory.probabilities)
              .sort(([, a], [, b]) => b - a)
              .slice(0, 3);

            return (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-slate-400">
                        #{idx + 1}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 truncate">{item.label}</h4>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${catMeta.badgeClass}`}
                      >
                        {catMeta.label}
                      </span>
                    </div>
                    {item.subtitle && (
                      <p className="text-xs text-slate-500">{item.subtitle}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-left sm:text-right">
                      <div className="text-xs font-bold tabular-nums text-slate-900">
                        {item.priorityScore.score.toFixed(2)} / {item.priorityScore.maxScore}
                      </div>
                      <div className="text-[11px] text-slate-500">Priority Rubric</div>
                    </div>
                    {item.urgentFollowup.isUrgent ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-semibold tabular-nums">
                        <AlertCircle size={12} />
                        Urgent {urgentPct}%
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold tabular-nums">
                        <CheckCircle2 size={12} />
                        Urgent {urgentPct}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Priority Bar & Rubric Explanation */}
                <div className="space-y-1">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        item.priorityScore.score >= 3
                          ? 'bg-rose-600'
                          : item.priorityScore.score >= 2
                          ? 'bg-amber-500'
                          : 'bg-teal-600'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, scorePct))}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.priorityScore.topLevelLabel}
                  </p>
                </div>

                {/* Category Probability Breakdown + Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                    {topProbs.map(([catKey, prob]) => {
                      const label =
                        CATEGORY_META[catKey as CallActionCategory]?.label ?? catKey;
                      return (
                        <span key={catKey}>
                          <span className="text-slate-500">{label}: </span>
                          <strong className="text-slate-800">{Math.round(prob * 100)}%</strong>
                        </span>
                      );
                    })}
                  </div>

                  {typeof item.doctorSr === 'number' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenDoctorSchedule(item.doctorSr as number)}
                        className="h-9 sm:h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <PenLine size={12} />
                        <span>Edit Call</span>
                      </button>
                      {onOpenDoctorOnMap && (
                        <button
                          type="button"
                          onClick={() => onOpenDoctorOnMap(item.doctorSr as number)}
                          className="h-9 sm:h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-teal-800 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <MapPin size={12} />
                          <span>Map</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

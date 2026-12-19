import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  MapPin,
  Mic,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BaseDoctor,
  DoctorPharmacyStock,
  DoctorSchedule,
  ProductItem,
  RcpaAuditRecord,
  SavedDocAnalysis,
} from '../types';
import type { RankedMatch, SimilarityCandidate } from '../utils/similarity';
import { CallTriagePanel, MapsSearchPanel } from './AiMapsTriagePanels';

interface AiDocsSearchViewProps {
  allDoctors: BaseDoctor[];
  visitedSet: Set<number>;
  notesMap: Record<number, string>;
  schedulesMap: Record<number, DoctorSchedule>;
  products: ProductItem[];
  pharmacyStocks: Record<number, DoctorPharmacyStock>;
  rcpaAudits: RcpaAuditRecord[];
  savedDocAnalyses: SavedDocAnalysis[];
  onSaveDocAnalysis: (entry: SavedDocAnalysis) => void;
  onDeleteDocAnalysis: (id: string) => void;
  onOpenDoctorSchedule: (sr: number) => void;
  onOpenDoctorOnMap?: (sr: number) => void;
  onOpenTerritoryMap?: () => void;
  onNavigateToStock: () => void;
}

interface DocSummaryResponse {
  title: string;
  docType: string;
  summary: string;
  keyPoints: string[];
  structuredData: Array<{ label: string; value: string; category: string }>;
  actionItems: string[];
  entities: string[];
}

interface DocQaEntry {
  question: string;
  answer: string;
  citations: string[];
  confidence: 'high' | 'medium' | 'low';
  followUps: string[];
}

interface WebSearchSource {
  url: string;
  title: string;
}

interface WebSearchResponse {
  answer: string;
  sources: WebSearchSource[];
  queries: string[];
}

type WebSearchFocus = 'clinical' | 'brands' | 'local' | 'general';

type AiSubTab = 'docs' | 'search' | 'web' | 'maps' | 'triage';

function safeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getDisplayHost(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw;
  }
}

function renderBoldInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderSafeMarkdownBlocks(content: string): React.ReactNode {
  const lines = content.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keySuffix: number) => {
    if (listItems.length === 0) return;
    nodes.push(
      <ul key={`ul_${keySuffix}`} className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
        {listItems.map((item, i) => (
          <li key={i}>{renderBoldInline(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    const bulletMatch = line.match(/^[-*]\s+(.+)$/) || line.match(/^\d+\.\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }
    flushList(idx);
    if (line.startsWith('### ')) {
      nodes.push(
        <h4 key={`h4_${idx}`} className="text-xs sm:text-sm font-bold text-slate-900 pt-2">
          {renderBoldInline(line.slice(4))}
        </h4>
      );
    } else if (line.startsWith('## ')) {
      nodes.push(
        <h3 key={`h3_${idx}`} className="text-sm sm:text-base font-bold text-slate-900 pt-2.5">
          {renderBoldInline(line.slice(3))}
        </h3>
      );
    } else if (line.startsWith('# ')) {
      nodes.push(
        <h3 key={`h2_${idx}`} className="text-sm sm:text-base font-bold text-slate-900 pt-2">
          {renderBoldInline(line.slice(2))}
        </h3>
      );
    } else {
      nodes.push(
        <p key={`p_${idx}`} className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          {renderBoldInline(line)}
        </p>
      );
    }
  });
  flushList(lines.length);
  return <div className="space-y-2">{nodes}</div>;
}

const ALLOWED_DOC_ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';

const ALLOWED_MEDIA_ACCEPT =
  'image/png,image/jpeg,image/webp,audio/mpeg,audio/mp3,audio/wav,audio/webm,audio/mp4,audio/ogg';

export const AiDocsSearchView: React.FC<AiDocsSearchViewProps> = ({
  allDoctors,
  visitedSet,
  notesMap,
  schedulesMap,
  products,
  pharmacyStocks,
  rcpaAudits,
  savedDocAnalyses,
  onSaveDocAnalysis,
  onDeleteDocAnalysis,
  onOpenDoctorSchedule,
  onOpenDoctorOnMap,
  onOpenTerritoryMap,
  onNavigateToStock,
}) => {
  const [subTab, setSubTab] = useState<AiSubTab>('docs');

  // ---------- Document Analysis State ----------
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSummary, setDocSummary] = useState<DocSummaryResponse | null>(null);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaHistory, setQaHistory] = useState<DocQaEntry[]>([]);
  const docInputRef = useRef<HTMLInputElement>(null);

  // ---------- Smart Search & Match State ----------
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMediaFile, setSearchMediaFile] = useState<File | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'doctor' | 'product' | 'doc'>('all');
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<RankedMatch[] | null>(null);
  const [matchStats, setMatchStats] = useState<{
    cachedCount: number;
    embeddedTotal: number;
    usedModality: string;
  } | null>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  // ---------- Live Google Web Search State ----------
  const [webQuery, setWebQuery] = useState('');
  const [webFocus, setWebFocus] = useState<WebSearchFocus>('clinical');
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);
  const [webResult, setWebResult] = useState<WebSearchResponse | null>(null);
  const [lastWebQuery, setLastWebQuery] = useState<string>('');

  const candidates = useMemo<SimilarityCandidate[]>(() => {
    const doctorItems: SimilarityCandidate[] = allDoctors.map((doc) => {
      const sched = schedulesMap[doc.sr];
      const note = notesMap[doc.sr] || '';
      const schedParts = sched
        ? [
            sched.daily ? 'Daily Mon-Sat' : sched.days.join(' '),
            sched.slot ? `${sched.slot} OPD` : '',
            sched.priority ? `Class ${sched.priority}` : '',
          ]
            .filter(Boolean)
            .join(', ')
        : 'Unscheduled';
      return {
        id: `doctor_${doc.sr}`,
        type: 'doctor',
        title: `#${doc.sr} DR. ${doc.name}`,
        subtitle: `${doc.location} · ${schedParts}`,
        text: `Diabetologist ${doc.name} in ${doc.location} Chhatrapati Sambhajinagar. Schedule: ${schedParts}. ${note}`.trim(),
        meta: { sr: doc.sr, area: doc.location },
      };
    });

    const productItems: SimilarityCandidate[] = products.map((p) => ({
      id: `product_${p.id}`,
      type: 'product',
      title: p.name,
      subtitle: `${p.brandFamily ?? 'Other'} · ${p.pack}`,
      text: `${p.composition ?? ''} ${p.clinicalTrigger ?? ''} Competitors: ${(p.competitors ?? []).join(', ')}`.trim(),
      meta: { brandFamily: p.brandFamily ?? 'Other', pack: p.pack },
    }));

    const docItems: SimilarityCandidate[] = savedDocAnalyses.map((d) => ({
      id: `doc_${d.id}`,
      type: 'doc',
      title: d.title,
      subtitle: `${d.docType} · ${d.fileName}`,
      text: `${d.summary} ${d.keyPoints.join(' ')} ${d.entities.join(' ')}`.trim(),
      meta: { fileName: d.fileName },
    }));

    return [...productItems, ...doctorItems, ...docItems];
  }, [allDoctors, notesMap, schedulesMap, products, savedDocAnalyses]);

  const handleAnalyzeDocument = async () => {
    if (!selectedFile) return;
    setDocLoading(true);
    setDocError(null);
    setDocSummary(null);
    setQaHistory([]);
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('mode', 'summarize');
      const res = await fetch('/api/docs/analyze', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      const summary = data.result as DocSummaryResponse;
      setDocSummary(summary);
      onSaveDocAnalysis({
        id: `doc_${Date.now().toString(36)}`,
        fileName: selectedFile.name,
        mimeType: data.mimeType || selectedFile.type || 'application/octet-stream',
        title: (summary.title || selectedFile.name).slice(0, 180),
        docType: (summary.docType || 'Document').slice(0, 80),
        summary: (summary.summary || '').slice(0, 3000),
        keyPoints: (summary.keyPoints || []).slice(0, 20),
        actionItems: (summary.actionItems || []).slice(0, 15),
        entities: (summary.entities || []).slice(0, 25),
        analyzedAt: new Date().toISOString(),
      });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Failed to analyze file.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleAskDocument = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? qaInput).trim();
    if (!selectedFile || !q) return;
    setQaLoading(true);
    setDocError(null);
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('mode', 'qa');
      form.append('question', q);
      const historyPayload = qaHistory.flatMap((entry) => [
        { role: 'user', text: entry.question },
        { role: 'assistant', text: entry.answer },
      ]);
      form.append('history', JSON.stringify(historyPayload.slice(-6)));

      const res = await fetch('/api/docs/analyze', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      const result = data.result as Omit<DocQaEntry, 'question'>;
      setQaHistory((prev) => [...prev, { question: q, ...result }]);
      if (!overrideQuestion) setQaInput('');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Failed to answer question.');
    } finally {
      setQaLoading(false);
    }
  };

  const handleRunSmartMatch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!searchQuery.trim() && !searchMediaFile) {
      setMatchError('Enter a search phrase or attach an image or audio clip.');
      return;
    }
    setMatchLoading(true);
    setMatchError(null);
    try {
      let res: Response;
      if (searchMediaFile) {
        const form = new FormData();
        form.append('query', searchQuery.trim());
        form.append('typeFilter', typeFilter);
        form.append('topK', '15');
        form.append('candidates', JSON.stringify(candidates));
        form.append('media', searchMediaFile);
        res = await fetch('/api/search/match', { method: 'POST', body: form });
      } else {
        res = await fetch('/api/search/match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: searchQuery.trim(),
            typeFilter,
            topK: 15,
            candidates,
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Search failed (${res.status})`);
      }
      setMatchResults(data.matches ?? []);
      setMatchStats({
        cachedCount: data.cachedCount ?? 0,
        embeddedTotal: data.embeddedTotal ?? candidates.length,
        usedModality: data.usedModality ?? 'text',
      });
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Semantic matching failed.');
    } finally {
      setMatchLoading(false);
    }
  };

  const handleRunWebSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    e?.preventDefault();
    const q = (presetQuery ?? webQuery).trim();
    if (!q) {
      setWebError('Enter a question or topic to search the live web.');
      return;
    }
    if (presetQuery) {
      setWebQuery(presetQuery);
    }
    setWebLoading(true);
    setWebError(null);
    setWebResult(null);
    try {
      const res = await fetch('/api/search/web', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, focus: webFocus }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Web search failed (${res.status})`);
      }
      setWebResult({
        answer: typeof data.answer === 'string' ? data.answer : '',
        sources: Array.isArray(data.sources) ? data.sources : [],
        queries: Array.isArray(data.queries) ? data.queries : [],
      });
      setLastWebQuery(q);
    } catch (err) {
      setWebError(err instanceof Error ? err.message : 'Live web search failed.');
    } finally {
      setWebLoading(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles size={18} className="text-teal-700 shrink-0" />
              <span>Document Intelligence &amp; Smart Search</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Analyze files, run semantic search, look up live Google Search &amp; Maps data, or score and sort doctor calls.
            </p>
          </div>
          <div className="grid grid-cols-5 sm:flex sm:flex-nowrap p-1 rounded-lg bg-slate-100 border border-slate-200 w-full md:w-auto gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('docs')}
              className={`min-h-[44px] sm:min-h-0 sm:shrink-0 px-1 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                subTab === 'docs' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText size={14} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
              <span>Docs</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('search')}
              className={`min-h-[44px] sm:min-h-0 sm:shrink-0 px-1 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                subTab === 'search' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search size={14} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('web')}
              className={`min-h-[44px] sm:min-h-0 sm:shrink-0 px-1 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                subTab === 'web' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe size={14} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
              <span>Web</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('maps')}
              className={`min-h-[44px] sm:min-h-0 sm:shrink-0 px-1 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                subTab === 'maps' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapPin size={14} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
              <span>Maps</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('triage')}
              className={`min-h-[44px] sm:min-h-0 sm:shrink-0 px-1 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${
                subTab === 'triage' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks size={14} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
              <span>Triage</span>
            </button>
          </div>
        </div>
      </div>

      {/* ---------- SUB-TAB 1: ANALYZE DOCS & FILES ---------- */}
      {subTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Upload + Recent History */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Upload Document
              </h3>
              <label
                htmlFor="docAnalysisFileInput"
                className="block border-2 border-dashed border-slate-200 hover:border-teal-500 rounded-xl p-5 text-center cursor-pointer transition-colors bg-slate-50/50"
              >
                <Upload size={22} className="mx-auto text-teal-700 mb-2" />
                <div className="text-xs font-semibold text-slate-800">
                  {selectedFile ? selectedFile.name : 'Choose PDF, DOCX, XLSX, or PPTX'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(0)} KB · Ready to analyze`
                    : 'Clinical decks, stock sheets, RCPA audits, or PDF reports (up to 25 MB)'}
                </div>
                <input
                  id="docAnalysisFileInput"
                  ref={docInputRef}
                  type="file"
                  accept={ALLOWED_DOC_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setSelectedFile(file);
                    setDocSummary(null);
                    setQaHistory([]);
                    setDocError(null);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!selectedFile || docLoading}
                  onClick={() => void handleAnalyzeDocument()}
                  className="flex-1 h-9 px-3 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {docLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{docLoading ? 'Analyzing File...' : 'Summarize & Extract'}</span>
                </button>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setDocSummary(null);
                      setQaHistory([]);
                      setDocError(null);
                      if (docInputRef.current) docInputRef.current.value = '';
                    }}
                    aria-label="Clear uploaded file"
                    className="h-9 px-2.5 border border-slate-200 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-medium text-slate-500">
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">.pdf</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">.docx</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">.xlsx</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">.pptx</span>
              </div>
            </div>

            {/* Saved Document Summaries */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <History size={13} className="text-slate-500" />
                <span>Saved Summaries ({savedDocAnalyses.length})</span>
              </h3>
              {savedDocAnalyses.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Analyzed files are saved here as lightweight summaries and automatically indexed for Smart Search.
                </p>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {savedDocAnalyses.map((item) => (
                    <li
                      key={item.id}
                      className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDocSummary({
                              title: item.title,
                              docType: item.docType,
                              summary: item.summary,
                              keyPoints: item.keyPoints,
                              structuredData: [],
                              actionItems: item.actionItems,
                              entities: item.entities,
                            })
                          }
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {item.docType} · {item.fileName}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDocAnalysis(item.id)}
                          aria-label={`Delete summary for ${item.fileName}`}
                          className="text-slate-400 hover:text-rose-700 shrink-0"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Analysis Results & Grounded Q&A */}
          <div className="lg:col-span-8 space-y-4">
            {docError && (
              <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{docError}</span>
              </div>
            )}

            {!docSummary && !docLoading && (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
                <FileSpreadsheet size={32} className="mx-auto text-slate-300" />
                <h3 className="text-sm font-bold text-slate-800">Upload a file to extract insights</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Get a structured summary, key clinical or commercial figures, follow-up actions, and ask grounded questions directly against your uploaded PDF, Word, Excel, or PowerPoint file.
                </p>
              </div>
            )}

            {docSummary && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                      {docSummary.docType}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{docSummary.title}</h3>
                  </div>
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                </div>

                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{docSummary.summary}</p>

                {docSummary.keyPoints.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Key Points</h4>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {docSummary.keyPoints.map((pt, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-teal-600 mt-1.5 shrink-0" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {docSummary.structuredData && docSummary.structuredData.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Extracted Structured Data
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-semibold">Category</th>
                            <th className="py-2 px-3 font-semibold">Field / Label</th>
                            <th className="py-2 px-3 font-semibold">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {docSummary.structuredData.map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{row.category}</td>
                              <td className="py-2 px-3 font-semibold text-slate-800">{row.label}</td>
                              <td className="py-2 px-3 text-slate-700 font-mono">{row.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {docSummary.actionItems.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Suggested Follow-Up Actions
                    </h4>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {docSummary.actionItems.map((act, i) => (
                        <li
                          key={i}
                          className="p-2.5 rounded-lg border border-teal-100 bg-teal-50/50 text-teal-950"
                        >
                          {act}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {docSummary.entities.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-500 mr-2">Entities found:</span>
                    <span className="text-xs text-slate-700">{docSummary.entities.join(' · ')}</span>
                  </div>
                )}
              </div>
            )}

            {/* Grounded Q&A Box */}
            {selectedFile && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Ask Questions Grounded in {selectedFile.name}
                </h3>

                {qaHistory.length > 0 && (
                  <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                    {qaHistory.map((item, idx) => (
                      <div key={idx} className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-900 bg-slate-100 rounded-lg px-3 py-2">
                          Q: {item.question}
                        </div>
                        <div className="text-xs text-slate-700 bg-teal-50/40 border border-teal-100 rounded-lg px-3 py-2.5 space-y-1.5">
                          <p className="leading-relaxed">{item.answer}</p>
                          {item.citations.length > 0 && (
                            <div className="text-[11px] text-teal-800 font-medium">
                              Source clues: {item.citations.join(' · ')}
                            </div>
                          )}
                          {item.followUps.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {item.followUps.map((fq, fIdx) => (
                                <button
                                  key={fIdx}
                                  type="button"
                                  disabled={qaLoading}
                                  onClick={() => void handleAskDocument(fq)}
                                  className="text-[10px] font-semibold px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                >
                                  {fq}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAskDocument();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    placeholder="Ask about a SKU, doctor, scheme, slide, or table in this file..."
                    className="flex-1 h-9 px-3 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                  />
                  <button
                    type="submit"
                    disabled={qaLoading || !qaInput.trim()}
                    className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0"
                  >
                    {qaLoading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Ask</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- SUB-TAB 2: SMART SEARCH & MATCH ---------- */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleRunSmartMatch(e)}
            className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7 relative">
                <label htmlFor="smartSearchInput" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Semantic Query
                </label>
                <input
                  id="smartSearchInput"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder='e.g. "CKD patient zero renal adjustment", "high-potency triple therapy HbA1c >9%"'
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="smartSearchFilter" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Match Scope
                </label>
                <select
                  id="smartSearchFilter"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'all' | 'doctor' | 'product' | 'doc')}
                  className="w-full h-10 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                >
                  <option value="all">All ({candidates.length} items)</option>
                  <option value="product">DTF 1 Products ({products.length})</option>
                  <option value="doctor">Doctors ({allDoctors.length})</option>
                  <option value="doc">Saved Docs ({savedDocAnalyses.length})</option>
                </select>
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={matchLoading}
                  className="w-full h-10 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {matchLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                  <span>Match</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="smartSearchMediaInput"
                  className="h-8 px-3 border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <ImageIcon size={13} className="text-teal-700" />
                  <Mic size={13} className="text-indigo-700" />
                  <span>{searchMediaFile ? searchMediaFile.name : 'Attach Image / Audio Query'}</span>
                  <input
                    id="smartSearchMediaInput"
                    ref={mediaInputRef}
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    className="sr-only"
                    onChange={(e) => setSearchMediaFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                {searchMediaFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMediaFile(null);
                      if (mediaInputRef.current) mediaInputRef.current.value = '';
                    }}
                    className="text-[11px] text-rose-700 font-semibold hover:underline"
                  >
                    Remove media
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Cardio-renal protection eGFR 25',
                  'Weight-neutral elderly T2DM',
                  'Diabetic neuropathy B12 depletion',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSearchQuery(preset)}
                    className="text-[10px] font-medium px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-900"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {matchError && (
            <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{matchError}</span>
            </div>
          )}

          {matchResults && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  Top Semantic Matches ({matchResults.length})
                </h3>
                {matchStats && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    {matchStats.usedModality} · {matchStats.embeddedTotal} indexed ({matchStats.cachedCount} cached)
                  </span>
                )}
              </div>

              {matchResults.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No matching items found for this filter.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {matchResults.map((match) => (
                    <li key={match.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">{match.title}</span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              match.type === 'product'
                                ? 'bg-teal-50 text-teal-800 border-teal-200'
                                : match.type === 'doctor'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {match.type === 'product' ? 'DTF 1 SKU' : match.type === 'doctor' ? 'Doctor' : 'Doc'}
                          </span>
                        </div>
                        <div className="text-[11px] font-medium text-slate-600">{match.subtitle}</div>
                        <p className="text-[11px] text-slate-500 line-clamp-2">{match.snippet}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-teal-800">{match.scorePercent}%</div>
                          <div className="text-[10px] text-slate-400">similarity</div>
                        </div>
                        {match.type === 'doctor' && typeof match.meta?.sr === 'number' && (
                          <button
                            type="button"
                            onClick={() => onOpenDoctorSchedule(match.meta!.sr as number)}
                            className="h-8 px-2.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-lg"
                          >
                            Open
                          </button>
                        )}
                        {match.type === 'product' && (
                          <button
                            type="button"
                            onClick={onNavigateToStock}
                            className="h-8 px-2.5 border border-slate-200 hover:bg-slate-50 text-slate-800 text-[11px] font-semibold rounded-lg"
                          >
                            Stock
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------- SUB-TAB 3: LIVE GOOGLE WEB SEARCH ---------- */}
      {subTab === 'web' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleRunWebSearch(e)}
            className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7">
                <label
                  htmlFor="webSearchInput"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Live Google Search Query
                </label>
                <input
                  id="webSearchInput"
                  type="text"
                  value={webQuery}
                  onChange={(e) => setWebQuery(e.target.value)}
                  maxLength={600}
                  placeholder='e.g. "Latest RSSDI guidelines for SGLT2 inhibitors in CKD"'
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="webSearchFocus"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Research Focus
                </label>
                <select
                  id="webSearchFocus"
                  value={webFocus}
                  onChange={(e) => setWebFocus(e.target.value as WebSearchFocus)}
                  className="w-full h-10 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                >
                  <option value="clinical">Clinical &amp; Guidelines</option>
                  <option value="brands">Indian Brands &amp; Pricing</option>
                  <option value="local">Chhatrapati Sambhajinagar</option>
                  <option value="general">General Pharma Updates</option>
                </select>
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={webLoading || !webQuery.trim()}
                  className="w-full h-10 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {webLoading ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
                  <span>Search</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mr-1">
                Try:
              </span>
              {[
                {
                  label: 'Empagliflozin CKD dosing update',
                  focus: 'clinical' as WebSearchFocus,
                },
                {
                  label: 'Vildagliptin + Glimepiride + Metformin brands India',
                  focus: 'brands' as WebSearchFocus,
                },
                {
                  label: 'Major diabetes hospitals in Chhatrapati Sambhajinagar',
                  focus: 'local' as WebSearchFocus,
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setWebFocus(preset.focus);
                    void handleRunWebSearch(undefined, preset.label);
                  }}
                  className="text-[10px] font-medium px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-900"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </form>

          {webError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{webError}</span>
            </div>
          )}

          {webLoading && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
              <Loader2 size={22} className="animate-spin text-teal-700 mx-auto" />
              <div className="text-xs font-semibold text-slate-700">
                Searching live web sources…
              </div>
              <p className="text-[11px] text-slate-500">
                Verifying recent facts and gathering source links.
              </p>
            </div>
          )}

          {!webLoading && !webResult && !webError && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
              <Globe size={24} className="mx-auto text-slate-300" />
              <h3 className="text-sm font-semibold text-slate-800">
                Search live Google data
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Check recent diabetology guidelines, Indian brand updates, NPPA notices, or local clinic info with clickable source citations.
              </p>
            </div>
          )}

          {webResult && !webLoading && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {lastWebQuery}
                    </h3>
                    <p className="text-[11px] text-teal-700 font-medium">
                      Grounded in live Google Search results
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                    {webResult.sources.length} source{webResult.sources.length === 1 ? '' : 's'}
                  </span>
                </div>

                {renderSafeMarkdownBlocks(webResult.answer)}

                {webResult.queries.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mr-1">
                      Searched:
                    </span>
                    {webResult.queries.map((q) => (
                      <span
                        key={q}
                        className="text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-0.5"
                      >
                        {q}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Verified Web Sources
                </h4>
                {webResult.sources.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    No direct source links were attached to this response.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {webResult.sources.map((src) => {
                      const safeUrl = safeExternalUrl(src.url);
                      if (!safeUrl) return null;
                      return (
                        <li key={safeUrl}>
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block p-2.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2">
                                {src.title}
                              </span>
                              <ExternalLink size={12} className="text-teal-700 shrink-0 mt-0.5" />
                            </div>
                            <span className="block text-[10px] text-slate-500 mt-1 truncate">
                              {getDisplayHost(safeUrl)}
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- SUB-TAB 4: LIVE GOOGLE MAPS GROUNDING ---------- */}
      {subTab === 'maps' && (
        <MapsSearchPanel
          renderMarkdown={renderSafeMarkdownBlocks}
          onOpenTerritoryMap={onOpenTerritoryMap}
        />
      )}

      {/* ---------- SUB-TAB 5: SMART CALL SCORING & TRIAGE (DECISIONS API) ---------- */}
      {subTab === 'triage' && (
        <CallTriagePanel
          allDoctors={allDoctors}
          visitedSet={visitedSet}
          notesMap={notesMap}
          schedulesMap={schedulesMap}
          products={products}
          pharmacyStocks={pharmacyStocks}
          rcpaAudits={rcpaAudits}
          onOpenDoctorSchedule={onOpenDoctorSchedule}
          onOpenDoctorOnMap={onOpenDoctorOnMap}
        />
      )}
    </section>
  );
};

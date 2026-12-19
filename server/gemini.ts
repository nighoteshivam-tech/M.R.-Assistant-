import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface GeminiApiError extends Error {
  status?: number;
}

const MAX_INLINE_BYTES = 10 * 1024 * 1024; // 10 MB inlineData threshold; larger uses Files API

export const ALLOWED_DOC_EXTENSIONS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export const ALLOWED_DOC_MIMES = new Set<string>(Object.values(ALLOWED_DOC_EXTENSIONS));

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please attach your API key in Settings > Secrets.'
    ) as GeminiApiError;
    err.status = 500;
    throw err;
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export function resolveAllowedDocMime(fileName: string, reportedMime: string): string | null {
  const normalizedMime = (reportedMime || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_DOC_MIMES.has(normalizedMime)) {
    return normalizedMime;
  }
  const ext = path.extname(fileName || '').toLowerCase();
  return ALLOWED_DOC_EXTENSIONS[ext] ?? null;
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusFromErr =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(rawMessage)) {
    return {
      status: 403,
      message: 'API key was rejected or lacks permission. Please verify your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your billing quota in Settings > Secrets.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(rawMessage)) {
    return { status: 500, message: rawMessage };
  }
  return {
    status: statusFromErr && statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage || 'Upstream AI request failed.',
  };
}

export interface DocumentSummaryResult {
  title: string;
  docType: string;
  summary: string;
  keyPoints: string[];
  structuredData: Array<{ label: string; value: string; category: string }>;
  actionItems: string[];
  entities: string[];
}

export interface DocumentQaResult {
  answer: string;
  citations: string[];
  confidence: 'high' | 'medium' | 'low';
  followUps: string[];
}

interface QaTurn {
  role: 'user' | 'assistant';
  text: string;
}

async function prepareDocumentBlock(
  ai: GoogleGenAI,
  buffer: Buffer,
  mimeType: string,
  originalName: string
): Promise<{
  block:
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'document'; uri: string; mime_type: string };
  cleanup: () => Promise<void>;
}> {
  if (buffer.byteLength <= MAX_INLINE_BYTES) {
    return {
      block: {
        type: 'document',
        mime_type: mimeType,
        data: buffer.toString('base64'),
      },
      cleanup: async () => {},
    };
  }

  // Use Files API for large documents (>10 MB)
  const ext = path.extname(originalName).toLowerCase() || '.bin';
  const safeExt = Object.keys(ALLOWED_DOC_EXTENSIONS).includes(ext) ? ext : '.bin';
  const tmpPath = path.join(os.tmpdir(), `csn-doc-${crypto.randomUUID()}${safeExt}`);
  await fs.writeFile(tmpPath, buffer);

  let uploadedName: string | undefined;
  try {
    const uploaded = await ai.files.upload({
      file: tmpPath,
      config: { mimeType, displayName: path.basename(originalName).slice(0, 80) },
    });
    uploadedName = uploaded.name;

    // Wait briefly if processing
    let current = uploaded;
    let attempts = 0;
    while (current.state === 'PROCESSING' && attempts < 10 && current.name) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      current = await ai.files.get({ name: current.name });
      attempts++;
    }
    if (!current.uri) {
      throw new Error('Files API upload did not return a file URI.');
    }

    return {
      block: {
        type: 'document',
        uri: current.uri,
        mime_type: current.mimeType || mimeType,
      },
      cleanup: async () => {
        await fs.unlink(tmpPath).catch(() => {});
        if (uploadedName) {
          await ai.files.delete({ name: uploadedName }).catch(() => {});
        }
      },
    };
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    if (uploadedName) {
      await ai.files.delete({ name: uploadedName }).catch(() => {});
    }
    throw err;
  }
}

export async function analyzeDocumentWithHelium(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  mode: 'summarize' | 'qa';
  question?: string;
  history?: QaTurn[];
}): Promise<{ mode: 'summarize'; result: DocumentSummaryResult } | { mode: 'qa'; result: DocumentQaResult }> {
  const ai = getGeminiClient();
  const { block, cleanup } = await prepareDocumentBlock(
    ai,
    params.buffer,
    params.mimeType,
    params.fileName
  );

  try {
    if (params.mode === 'summarize') {
      const prompt = [
        `Analyze the attached file ("${path.basename(params.fileName)}") completely and accurately.`,
        'Extract strictly grounded facts from the file only—never invent numbers, dates, names, or clinical claims.',
        'For pharma/medical rep territory sheets, RCPA audits, stock tables, doctor lists, or clinical presentations, capture brands, SKUs, doctors, areas, rates, schemes, MRPs, Rx counts, and key takeaways cleanly in structuredData.',
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a precise document intelligence analyst for a pharmaceutical territory MR manager. Respond strictly in JSON matching the requested schema, grounded exclusively in the uploaded document.',
        input: [block, { type: 'text', text: prompt }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Concise descriptive document title' },
              docType: { type: 'string', description: 'Category such as Clinical Deck, Stock Sheet, RCPA Report, Doctor List, or PDF Report' },
              summary: { type: 'string', description: 'Clear 2-4 sentence executive summary grounded in the file' },
              keyPoints: {
                type: 'array',
                items: { type: 'string' },
                description: '5 to 10 concrete key takeaways from the document',
              },
              structuredData: {
                type: 'array',
                description: 'Up to 18 extracted key-value rows (metrics, SKUs, rates, doctors, dates, totals)',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    value: { type: 'string' },
                    category: { type: 'string' },
                  },
                  required: ['label', 'value', 'category'],
                },
              },
              actionItems: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 6 practical MR follow-up actions implied by the file',
              },
              entities: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 12 notable brand names, doctors, molecules, pharmacies, or areas found',
              },
            },
            required: ['title', 'docType', 'summary', 'keyPoints', 'structuredData', 'actionItems', 'entities'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        throw new Error('Model returned an empty analysis response.');
      }
      const parsed = JSON.parse(raw) as DocumentSummaryResult;
      return { mode: 'summarize', result: parsed };
    }

    const question = (params.question || '').trim();
    if (!question) {
      const err = new Error('Please enter a question to ask about the uploaded file.') as GeminiApiError;
      err.status = 400;
      throw err;
    }

    const historyText = (params.history || [])
      .slice(-6)
      .map((turn) => `${turn.role === 'user' ? 'User' : 'Analyst'}: ${turn.text}`)
      .join('\n');

    const qaPrompt = [
      historyText ? `Previous conversation context:\n${historyText}\n` : '',
      `Question grounded in "${path.basename(params.fileName)}": ${question}`,
      'If the file does not contain the answer, state that clearly and set confidence to "low". Cite specific sections, slide numbers, sheet names, rows, or page clues in citations.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'Answer user questions strictly using the attached file. Never hallucinate unsupported facts. Respond in JSON matching the requested schema.',
      input: [block, { type: 'text', text: qaPrompt }],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            answer: { type: 'string', description: 'Direct, grounded answer referencing the document' },
            citations: {
              type: 'array',
              items: { type: 'string' },
              description: 'Specific page, slide, table, sheet, or snippet citations from the file',
            },
            confidence: {
              type: 'string',
              enum: ['high', 'medium', 'low'],
              description: 'How completely the document answers the question',
            },
            followUps: {
              type: 'array',
              items: { type: 'string' },
              description: '2 to 3 suggested follow-up questions about this file',
            },
          },
          required: ['answer', 'citations', 'confidence', 'followUps'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Model returned an empty answer.');
    }
    const parsed = JSON.parse(raw) as DocumentQaResult;
    return { mode: 'qa', result: parsed };
  } finally {
    await cleanup();
  }
}

export interface WebSearchSource {
  url: string;
  title: string;
}

export interface WebSearchResult {
  answer: string;
  sources: WebSearchSource[];
  queries: string[];
}

function sanitizeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function searchWebWithHelium(params: {
  query: string;
  focus?: string;
}): Promise<WebSearchResult> {
  const queryText = params.query.trim();
  if (!queryText) {
    const err = new Error('Please enter a search query.') as GeminiApiError;
    err.status = 400;
    throw err;
  }

  const ai = getGeminiClient();

  const focusInstructions: Record<string, string> = {
    clinical:
      'Focus on recent clinical trial findings, ADA/RSSDI/ESC guidelines, indications, renal dosing, and safety notes relevant to diabetology.',
    brands:
      'Focus on current Indian pharmaceutical brand names, compositions, MRP/packaging details where publicly available, and regulatory updates (CDSCO/NPPA).',
    local:
      'Focus on hospitals, diabetes clinics, medical associations, or healthcare updates around Chhatrapati Sambhajinagar (Aurangabad) and Maharashtra.',
    general:
      'Provide an accurate, up-to-date, concise briefing citing verifiable web sources.',
  };

  const focusHint = focusInstructions[params.focus || 'general'] || focusInstructions.general;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: [
      'You are an up-to-date pharmaceutical and diabetology web research assistant supporting a territory representative in Chhatrapati Sambhajinagar, Maharashtra, India.',
      focusHint,
      'Answer concisely in clean Markdown using short headings and bullet points. Ground every factual claim in the Google Search results. If something cannot be verified, state so clearly.',
    ].join(' '),
    input: queryText,
    tools: [{ type: 'google_search' }],
  });

  const answerParts: string[] = [];
  const sourcesByUrl = new Map<string, WebSearchSource>();
  const searchQueries = new Set<string>();

  for (const step of interaction.steps ?? []) {
    if (step.type === 'google_search_call') {
      const args = (step as { arguments?: { queries?: unknown } }).arguments;
      if (Array.isArray(args?.queries)) {
        for (const q of args.queries) {
          if (typeof q === 'string' && q.trim()) {
            searchQueries.add(q.trim());
          }
        }
      }
    } else if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          if (block.text) {
            answerParts.push(block.text);
          }
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safeUrl = sanitizeHttpUrl(ann.url);
              if (safeUrl && !sourcesByUrl.has(safeUrl)) {
                let fallbackTitle = safeUrl;
                try {
                  fallbackTitle = new URL(safeUrl).hostname.replace(/^www\./, '');
                } catch {
                  // ignore
                }
                sourcesByUrl.set(safeUrl, {
                  url: safeUrl,
                  title: (ann.title || fallbackTitle).trim().slice(0, 140),
                });
              }
            }
          }
        }
      }
    }
  }

  const answer = (interaction.output_text || answerParts.join('\n')).trim();
  if (!answer) {
    throw new Error('Web search returned an empty response. Please try rephrasing your query.');
  }

  return {
    answer,
    sources: Array.from(sourcesByUrl.values()).slice(0, 12),
    queries: Array.from(searchQueries).slice(0, 6),
  };
}

export interface MapsSearchPlace {
  name: string;
  url: string;
  reviewSnippets: string[];
}

export interface MapsSearchResult {
  answer: string;
  places: MapsSearchPlace[];
  usedCoords: { latitude: number; longitude: number } | null;
}

function extractReviewSnippetStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, 3)) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim().slice(0, 260));
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const txt =
        typeof obj.text === 'string'
          ? obj.text
          : typeof obj.snippet === 'string'
          ? obj.snippet
          : typeof obj.title === 'string'
          ? obj.title
          : '';
      if (txt.trim()) {
        out.push(txt.trim().slice(0, 260));
      }
    }
  }
  return out;
}

export async function searchMapsWithHelium(params: {
  query: string;
  latitude?: number;
  longitude?: number;
}): Promise<MapsSearchResult> {
  const queryText = params.query.trim();
  if (!queryText) {
    const err = new Error('Please enter a location or place query.') as GeminiApiError;
    err.status = 400;
    throw err;
  }

  const ai = getGeminiClient();

  const hasValidCoords =
    typeof params.latitude === 'number' &&
    Number.isFinite(params.latitude) &&
    params.latitude >= -90 &&
    params.latitude <= 90 &&
    typeof params.longitude === 'number' &&
    Number.isFinite(params.longitude) &&
    params.longitude >= -180 &&
    params.longitude <= 180;

  const usedCoords = hasValidCoords
    ? { latitude: params.latitude as number, longitude: params.longitude as number }
    : null;

  const mapsTool = usedCoords
    ? {
        type: 'google_maps' as const,
        latitude: usedCoords.latitude,
        longitude: usedCoords.longitude,
      }
    : { type: 'google_maps' as const };

  // Never pass JSON response_format alongside google_maps — render Markdown instead.
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: [
      'You are a field territory location assistant for a medical representative covering Chhatrapati Sambhajinagar (Aurangabad), Maharashtra, India.',
      'Help locate pharmacies, chemists, hospitals, diabetes clinics, pathology labs, and landmarks using Google Maps data.',
      'Reply concisely in clean Markdown with short headings and bullet points. Do not invent addresses, hours, ratings, or phone numbers—only report facts grounded in Google Maps results.',
    ].join(' '),
    input: queryText,
    tools: [mapsTool],
  });

  const answerParts: string[] = [];
  const placesByUrl = new Map<string, MapsSearchPlace>();

  const registerPlace = (rawUrl: unknown, rawName: unknown, rawSnippets: unknown) => {
    if (typeof rawUrl !== 'string') return;
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!safeUrl) return;
    const snippets = extractReviewSnippetStrings(rawSnippets);
    const existing = placesByUrl.get(safeUrl);
    if (existing) {
      if (existing.reviewSnippets.length === 0 && snippets.length > 0) {
        existing.reviewSnippets = snippets;
      }
      return;
    }
    let fallbackTitle = 'Google Maps Place';
    try {
      fallbackTitle = new URL(safeUrl).hostname.replace(/^www\./, '');
    } catch {
      // ignore
    }
    placesByUrl.set(safeUrl, {
      name: (typeof rawName === 'string' && rawName.trim() ? rawName.trim() : fallbackTitle).slice(0, 140),
      url: safeUrl,
      reviewSnippets: snippets,
    });
  };

  for (const step of interaction.steps ?? []) {
    if (step.type === 'google_maps_result') {
      const results = (step as { result?: unknown }).result;
      if (Array.isArray(results)) {
        for (const res of results) {
          const places = (res as { places?: unknown }).places;
          if (Array.isArray(places)) {
            for (const place of places) {
              const p = place as { url?: unknown; name?: unknown; review_snippets?: unknown };
              registerPlace(p.url, p.name, p.review_snippets);
            }
          }
        }
      }
    } else if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          if (block.text) answerParts.push(block.text);
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'place_citation') {
              const pAnn = ann as { url?: unknown; name?: unknown; review_snippets?: unknown };
              registerPlace(pAnn.url, pAnn.name, pAnn.review_snippets);
            } else if (ann.type === 'url_citation') {
              const uAnn = ann as { url?: unknown; title?: unknown };
              registerPlace(uAnn.url, uAnn.title, undefined);
            }
          }
        }
      }
    }
  }

  const answer = (interaction.output_text || answerParts.join('\n')).trim();
  if (!answer) {
    throw new Error('Google Maps search returned an empty response. Please try a different query.');
  }

  return {
    answer,
    places: Array.from(placesByUrl.values()).slice(0, 15),
    usedCoords,
  };
}

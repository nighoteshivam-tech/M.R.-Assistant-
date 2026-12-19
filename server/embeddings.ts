import crypto from 'node:crypto';
import { getGeminiClient } from './gemini';
import { rankBySimilarity, type RankedMatch, type SimilarityCandidate } from '../src/utils/similarity';

export const ALLOWED_SEARCH_MEDIA_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
]);

const embeddingCache = new Map<string, number[]>();
const MAX_CACHE_ENTRIES = 600;
const BATCH_SIZE = 32;

function cacheKey(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function setCached(key: string, vector: number[]): void {
  if (embeddingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, vector);
}

async function embedTextsWithCache(texts: string[]): Promise<number[][]> {
  const ai = getGeminiClient();
  const keys = texts.map(cacheKey);
  const results: Array<number[] | null> = keys.map((k) => embeddingCache.get(k) ?? null);

  const missingIndices: number[] = [];
  for (let i = 0; i < results.length; i++) {
    if (!results[i]) missingIndices.push(i);
  }

  for (let start = 0; start < missingIndices.length; start += BATCH_SIZE) {
    const slice = missingIndices.slice(start, start + BATCH_SIZE);
    const batchTexts = slice.map((idx) => texts[idx].slice(0, 2000));

    const response = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: batchTexts,
    });

    const vectors = response.embeddings ?? [];
    for (let j = 0; j < slice.length; j++) {
      const idx = slice[j];
      const values = vectors[j]?.values;
      if (!Array.isArray(values) || values.length === 0) {
        throw new Error('Embedding service returned an empty vector for candidate content.');
      }
      setCached(keys[idx], values);
      results[idx] = values;
    }
  }

  return results as number[][];
}

export async function smartSearchAndMatch(params: {
  queryText: string;
  mediaBuffer?: Buffer;
  mediaMimeType?: string;
  candidates: SimilarityCandidate[];
  topK?: number;
  typeFilter?: 'all' | 'doctor' | 'product' | 'doc';
}): Promise<{ matches: RankedMatch[]; cachedCount: number; embeddedTotal: number; usedModality: string }> {
  const ai = getGeminiClient();
  const queryTrim = params.queryText.trim();
  const hasMedia = Boolean(params.mediaBuffer && params.mediaMimeType);

  if (!queryTrim && !hasMedia) {
    throw new Error('Provide a search query, image, or audio clip to match.');
  }

  const queryParts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
  const modalityTags: string[] = [];
  if (queryTrim) {
    queryParts.push(queryTrim.slice(0, 2000));
    modalityTags.push('text');
  }
  if (hasMedia && params.mediaBuffer && params.mediaMimeType) {
    const normalizedMime = params.mediaMimeType === 'audio/mp3' ? 'audio/mpeg' : params.mediaMimeType;
    queryParts.push({
      inlineData: {
        data: params.mediaBuffer.toString('base64'),
        mimeType: normalizedMime,
      },
    });
    modalityTags.push(normalizedMime.startsWith('image/') ? 'image' : 'audio');
  }

  // Embed query using gemini-embedding-2
  const queryRes = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: queryParts.length === 1 ? queryParts[0] : queryParts,
  });

  const queryVectors = (queryRes.embeddings ?? []).map((e) => e.values ?? []).filter((v) => v.length > 0);
  if (queryVectors.length === 0) {
    throw new Error('Embedding service returned no vector for the query.');
  }

  // If multimodal (text + media), average-pool normalized vectors cleanly
  let queryVector = queryVectors[0];
  if (queryVectors.length > 1 && queryVectors.every((v) => v.length === queryVectors[0].length)) {
    const dim = queryVectors[0].length;
    const sum = new Array<number>(dim).fill(0);
    for (const vec of queryVectors) {
      let norm = 0;
      for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
      const inv = norm > 0 ? 1 / Math.sqrt(norm) : 0;
      for (let i = 0; i < dim; i++) sum[i] += vec[i] * inv;
    }
    queryVector = sum.map((v) => v / queryVectors.length);
  }

  const candidateTexts = params.candidates.map((c) => `${c.title}. ${c.subtitle}. ${c.text}`.trim());
  const cachedCount = candidateTexts.filter((t) => embeddingCache.has(cacheKey(t))).length;
  const candidateVectors = await embedTextsWithCache(candidateTexts);

  const pairs = params.candidates.map((candidate, idx) => ({
    candidate,
    embedding: candidateVectors[idx],
  }));

  const matches = rankBySimilarity(queryVector, pairs, params.topK ?? 12, params.typeFilter ?? 'all');

  return {
    matches,
    cachedCount,
    embeddedTotal: params.candidates.length,
    usedModality: modalityTags.join(' + '),
  };
}

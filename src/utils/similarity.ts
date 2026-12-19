export interface SimilarityCandidate {
  id: string;
  type: 'doctor' | 'product' | 'doc';
  title: string;
  subtitle: string;
  text: string;
  meta?: Record<string, string | number | boolean>;
}

export interface RankedMatch {
  id: string;
  type: 'doctor' | 'product' | 'doc';
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  scorePercent: number;
  meta?: Record<string, string | number | boolean>;
}

/**
 * Computes cosine similarity in [-1, 1] between two equal-length numeric vectors.
 * Returns 0 for empty, mismatched, or zero-magnitude vectors.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  const raw = dot / denom;
  if (raw > 1) return 1;
  if (raw < -1) return -1;
  return raw;
}

/**
 * Ranks candidate embeddings against a query embedding by descending cosine similarity.
 */
export function rankBySimilarity(
  queryEmbedding: readonly number[],
  items: ReadonlyArray<{ candidate: SimilarityCandidate; embedding: readonly number[] }>,
  topK = 12,
  typeFilter: 'all' | 'doctor' | 'product' | 'doc' = 'all'
): RankedMatch[] {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(topK)));
  const scored: RankedMatch[] = [];
  for (const item of items) {
    if (typeFilter !== 'all' && item.candidate.type !== typeFilter) continue;
    const score = cosineSimilarity(queryEmbedding, item.embedding);
    const clamped = Math.max(0, Math.min(1, score));
    const textTrim = item.candidate.text.trim();
    scored.push({
      id: item.candidate.id,
      type: item.candidate.type,
      title: item.candidate.title,
      subtitle: item.candidate.subtitle,
      snippet: textTrim.length > 220 ? `${textTrim.slice(0, 217)}...` : textTrim,
      score: Number(score.toFixed(4)),
      scorePercent: Math.round(clamped * 100),
      meta: item.candidate.meta,
    });
  }
  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return scored.slice(0, safeLimit);
}

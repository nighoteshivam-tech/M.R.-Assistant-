import test from 'node:test';
import assert from 'node:assert/strict';
import { cosineSimilarity, rankBySimilarity, type SimilarityCandidate } from './similarity';

test('cosineSimilarity returns 1 for identical positive vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-12);
  assert.ok(Math.abs(cosineSimilarity([2, 4], [1, 2]) - 1) < 1e-12);
});

test('cosineSimilarity returns 0 for orthogonal or empty vectors', () => {
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0);
});

test('cosineSimilarity returns -1 for opposite vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, -2], [-1, 2]) - -1) < 1e-12);
});

test('rankBySimilarity sorts descending and respects typeFilter and topK', () => {
  const candidates: Array<{ candidate: SimilarityCandidate; embedding: number[] }> = [
    {
      candidate: { id: 'p1', type: 'product', title: 'EMPAPRO 10', subtitle: 'Empapro', text: 'CV renal SGLT2' },
      embedding: [0.9, 0.1, 0],
    },
    {
      candidate: { id: 'd1', type: 'doctor', title: 'DR. A', subtitle: 'CIDCO', text: 'Evening OPD' },
      embedding: [0.95, 0.05, 0],
    },
    {
      candidate: { id: 'p2', type: 'product', title: 'MECONERV PLUS', subtitle: 'Meconerv', text: 'B12 nerve care' },
      embedding: [0, 1, 0],
    },
  ];

  const allRanked = rankBySimilarity([1, 0, 0], candidates, 2, 'all');
  assert.equal(allRanked.length, 2);
  assert.equal(allRanked[0].id, 'd1');
  assert.equal(allRanked[1].id, 'p1');
  assert.ok(allRanked[0].scorePercent >= allRanked[1].scorePercent);

  const productsOnly = rankBySimilarity([1, 0, 0], candidates, 5, 'product');
  assert.equal(productsOnly.length, 2);
  assert.equal(productsOnly[0].id, 'p1');
  assert.equal(productsOnly[1].id, 'p2');
});

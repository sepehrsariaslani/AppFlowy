import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const stopwords = new Set(('و در به از که با برای را این آن یک یا تا است هست شد شود می شود ' +
  'the a an and or to of in is on for with').split(' '));

function tokens(text) {
  return String(text).normalize('NFKC').toLowerCase().replace(/ي|ى/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d]/g, ' ').match(/[\p{L}\p{N}]+/gu)?.filter((word) => word.length > 1 && !stopwords.has(word)) ?? [];
}

// Extract only text in the document tree. Do not follow links or include orphaned text.
export function documentSearchText(state, maxCharacters = 25000) {
  const seen = new Set([state.rootId]), parts = [];
  let length = 0, truncated = false;
  function visit(parent, children, depth) {
    if (!(children instanceof Y.Array) || depth > 50) throw new ToolError('VERSION_CONFLICT', 'ساختار سند معتبر نیست.');
    for (const id of children.toArray()) {
      if (length >= maxCharacters || seen.size >= 5000) { truncated = true; return; }
      const block = state.blocks.get(id);
      if (typeof id !== 'string' || seen.has(id) || !(block instanceof Y.Map) || block.get('parent') !== parent) {
        throw new ToolError('VERSION_CONFLICT', 'ساختار سند معتبر نیست.');
      }
      seen.add(id);
      const text = state.texts.get(block.get('external_id'));
      if (text instanceof Y.Text) {
        const value = text.toString();
        const part = value.slice(0, maxCharacters - length);
        parts.push(part); length += part.length + 1;
        if (part.length < value.length) truncated = true;
      }
      const childId = block.get('children');
      if (childId) visit(id, state.children.get(childId), depth + 1);
    }
  }
  visit(state.rootId, state.rootChildren, 0);
  return { text: parts.join('\n'), truncated };
}

function dot(a, b) { return a.reduce((sum, value, i) => sum + value * b[i], 0); }
function normalize(a) {
  const norm = Math.sqrt(dot(a, a));
  return norm > 1e-12 ? a.map((v) => v / norm) : null;
}
function orthogonalize(vector, basis) {
  let next = vector.slice();
  for (const b of basis) {
    const projection = dot(next, b);
    next = next.map((v, i) => v - projection * b[i]);
  }
  return next;
}
function sparseDot(a, b) {
  let sum = 0;
  for (const [term, weight] of a) sum += weight * (b.get(term) ?? 0);
  return sum;
}

function gramMatrix(vectors) {
  if (vectors.length < 8) return vectors.map((a) => vectors.map((b) => sparseDot(a, b)));
  const postings = new Map();
  for (let i = 0; i < vectors.length; i++) {
    for (const [term, weight] of vectors[i]) {
      let entries = postings.get(term);
      if (!entries) postings.set(term, entries = []);
      entries.push(i, weight);
    }
  }
  return vectors.map((vector) => {
    const row = Array(vectors.length).fill(0);
    // Visit terms in the vector's original order to preserve summation order.
    for (const [term, weight] of vector) {
      const entries = postings.get(term);
      for (let j = 0; j < entries.length; j += 2) row[entries[j]] += weight * entries[j + 1];
    }
    return row;
  });
}

// Local latent semantic analysis on a small, permission-filtered corpus.
// TF-IDF vectors and a low-rank projection capture terms that co-occur in documents.
export function rankLocalSemantic(query, documents) {
  const n = documents.length;
  if (!n) return [];
  const counts = documents.map(({ text, title }) => {
    const map = new Map();
    for (const term of tokens((title ?? '') + '\n' + text).slice(0, 5000)) map.set(term, (map.get(term) ?? 0) + 1);
    return map;
  });
  const df = new Map();
  for (const count of counts) for (const term of count.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  function vector(count) {
    const weighted = new Map();
    let square = 0;
    for (const [term, countValue] of count) {
      if (!df.has(term)) continue;
      const weight = (1 + Math.log(countValue)) * (1 + Math.log((n + 1) / (df.get(term) + 1)));
      weighted.set(term, weight); square += weight * weight;
    }
    const length = Math.sqrt(square);
    if (length) for (const [term, weight] of weighted) weighted.set(term, weight / length);
    return weighted;
  }
  const vectors = counts.map(vector), queryCounts = new Map();
  for (const term of tokens(query)) queryCounts.set(term, (queryCounts.get(term) ?? 0) + 1);
  const q = vector(queryCounts);
  if (!q.size) return [];
  const gram = gramMatrix(vectors);
  const qd = vectors.map((v) => sparseDot(v, q));
  const basis = [], eigenvalues = [];
  const dimensions = Math.min(8, Math.max(0, n - 1));
  for (let k = 0; k < dimensions; k++) {
    let v = normalize(orthogonalize(Array.from({ length: n }, (_, i) => Math.sin((i + 1) * (k + 1.37))), basis));
    if (!v) break;
    for (let step = 0; step < 60; step++) {
      const next = normalize(orthogonalize(gram.map((row) => dot(row, v)), basis));
      if (!next) { v = null; break; }
      const change = Math.abs(Math.abs(dot(next, v)) - 1);
      v = next;
      if (change < 1e-9) break;
    }
    if (!v) break;
    const eigenvalue = dot(v, gram.map((row) => dot(row, v)));
    if (eigenvalue < 1e-8) break;
    basis.push(v); eigenvalues.push(eigenvalue);
  }
  const queryProjection = basis.map((v, k) => dot(v, qd) / Math.sqrt(eigenvalues[k]));
  const qNorm = Math.sqrt(dot(queryProjection, queryProjection));
  return documents.map((doc, i) => {
    const lexical = qd[i];
    const projection = basis.map((v, k) => v[i] * Math.sqrt(eigenvalues[k]));
    const norm = Math.sqrt(dot(projection, projection));
    const semantic = norm && qNorm ? Math.max(0, Math.min(1, dot(projection, queryProjection) / (norm * qNorm))) : lexical;
    const score = basis.length ? 0.7 * semantic + 0.3 * lexical : lexical;
    return { page_id: doc.page_id, title: doc.title, score: Math.round(score * 10000) / 10000,
      lexical_score: Math.round(lexical * 10000) / 10000, preview: doc.text.slice(0, 300), truncated: doc.truncated };
  }).filter((item) => item.score > 0.02).sort((a, b) => b.score - a.score || a.page_id.localeCompare(b.page_id));
}

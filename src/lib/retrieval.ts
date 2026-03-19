/**
 * Lexical retrieval engine for grounded Run responses.
 *
 * Uses TF-IDF-inspired term-overlap scoring to rank prepared chunks
 * against a user query. No external dependencies — pure TypeScript.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RetrievalChunk {
  sourceId: string;
  sourceName: string;
  chunkIndex: number;
  chunkText: string;
  score: number;
}

export interface RetrievalOptions {
  /** Maximum number of chunks to return (default 5) */
  topK?: number;
  /** Minimum relevance score to include (default 0.05) */
  minScore?: number;
}

export interface SourceChunks {
  sourceId: string;
  sourceName: string;
  chunks: string[];
}

// ---------------------------------------------------------------------------
// Tokenization helpers
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'may', 'might', 'shall', 'can', 'to', 'of', 'in', 'for',
  'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during',
  'before', 'after', 'above', 'below', 'between', 'under', 'and', 'but',
  'or', 'nor', 'not', 'so', 'yet', 'both', 'either', 'neither', 'each',
  'every', 'all', 'any', 'few', 'more', 'most', 'other', 'some', 'such',
  'no', 'only', 'own', 'same', 'than', 'too', 'very', 'just', 'if',
  'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how', 'what',
  'which', 'who', 'whom', 'this', 'that', 'these', 'those', 'i', 'me',
  'my', 'we', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her',
  'it', 'its', 'they', 'them', 'their', 'about', 'up', 'out', 'off',
]);

/**
 * Tokenize text into lowercase terms, stripping punctuation and stop words.
 */
const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ''))
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/**
 * Score a single chunk against the query using weighted term overlap.
 *
 * The score is computed as:
 *   (matched unique query terms × IDF-like weight) / total unique query terms
 *
 * IDF-like weight: terms that appear less frequently in the chunk get a slight
 * bonus, rewarding focused/dense matches over noisy long text.
 */
export const scoreChunk = (queryTokens: string[], chunkText: string): number => {
  if (!queryTokens.length) return 0;

  const chunkTokens = tokenize(chunkText);
  if (!chunkTokens.length) return 0;

  const chunkTermFreq = new Map<string, number>();
  for (const token of chunkTokens) {
    chunkTermFreq.set(token, (chunkTermFreq.get(token) ?? 0) + 1);
  }

  let matchScore = 0;
  const uniqueQueryTerms = new Set(queryTokens);

  for (const term of uniqueQueryTerms) {
    const freq = chunkTermFreq.get(term);
    if (freq !== undefined) {
      // IDF-like weight: rarer terms in chunk score higher
      const idfWeight = 1 + Math.log(chunkTokens.length / (1 + freq));
      matchScore += idfWeight;
    }
  }

  // Normalize by number of unique query terms
  const rawScore = matchScore / uniqueQueryTerms.size;

  // Bonus for consecutive term matches (phrase-like matching)
  const chunkLower = chunkText.toLowerCase();
  const queryJoined = [...uniqueQueryTerms].join(' ');
  const phraseBonus = chunkLower.includes(queryJoined) ? 0.15 : 0;

  return Math.min(1, rawScore + phraseBonus);
};

// ---------------------------------------------------------------------------
// Retrieval
// ---------------------------------------------------------------------------

/**
 * Retrieve the top-K most relevant chunks from all provided sources.
 */
export const retrieveChunks = (
  query: string,
  sources: SourceChunks[],
  options: RetrievalOptions = {},
): RetrievalChunk[] => {
  const { topK = 5, minScore = 0.05 } = options;
  const queryTokens = tokenize(query);

  if (!queryTokens.length) return [];

  const scored: RetrievalChunk[] = [];

  for (const source of sources) {
    for (let i = 0; i < source.chunks.length; i++) {
      const score = scoreChunk(queryTokens, source.chunks[i]);
      if (score >= minScore) {
        scored.push({
          sourceId: source.sourceId,
          sourceName: source.sourceName,
          chunkIndex: i,
          chunkText: source.chunks[i],
          score,
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
};

// ---------------------------------------------------------------------------
// Response synthesis
// ---------------------------------------------------------------------------

const SNIPPET_LENGTH = 150;

const trimSnippet = (text: string, maxLength = SNIPPET_LENGTH) =>
  text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;

const extractBestSentences = (text: string, queryTokens: string[], maxSentences = 2): string => {
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < sentences.length; i++) {
    const score = scoreChunk(queryTokens, sentences[i]);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  // Take the best sentence and optionally the one following it for a complete thought
  return sentences.slice(bestIdx, bestIdx + maxSentences).map(s => s.trim()).join(' ');
};

export const synthesizeResponse = (
  query: string,
  ranked: RetrievalChunk[],
  assistantName: string,
): { content: string; sources: Array<{ sourceId: string; sourceName: string; snippet: string; score: number }> } => {
  if (!ranked.length) {
    return {
      content: `I searched the attached knowledge but found no relevant evidence for this question. Try rephrasing, or check that the right sources are attached and prepared.`,
      sources: [],
    };
  }

  const bestScore = ranked[0].score;

  // Weak match threshold — if best is very low, say so honestly
  if (bestScore < 0.15) {
    return {
      content: `I could not find a confident answer in the attached knowledge. The available sources may not cover this topic well enough to provide a grounded response.`,
      sources: ranked.map((r) => ({
        sourceId: r.sourceId,
        sourceName: r.sourceName,
        snippet: trimSnippet(r.chunkText, 100),
        score: r.score,
      })),
    };
  }

  // Build evidence sections from top chunks
  const usedChunks = ranked.filter((r) => r.score >= bestScore * 0.4).slice(0, 3);
  const queryTokens = tokenize(query);

  // Extract a concise direct answer from the best chunk
  const primaryChunk = usedChunks[0];
  const directAnswer = extractBestSentences(primaryChunk.chunkText, queryTokens);

  let content = directAnswer;

  // Add supporting bullets if there's more context
  if (usedChunks.length > 1 || primaryChunk.chunkText.length > directAnswer.length + 50) {
    content += `\n\nSupporting details from the knowledge base:\n`;
    
    // Create compact bullets without massive raw dumps
    const evidenceParts = usedChunks.map((chunk) => {
      const cleanText = chunk.chunkText.replace(/\s+/g, ' ').trim();
      return `• ${trimSnippet(cleanText, 180)}`;
    });
    
    content += evidenceParts.join('\n');
  }

  const sources = usedChunks.map((r) => ({
    sourceId: r.sourceId,
    sourceName: r.sourceName,
    snippet: trimSnippet(r.chunkText, 100),
    score: r.score,
  }));

  return { content, sources };
};

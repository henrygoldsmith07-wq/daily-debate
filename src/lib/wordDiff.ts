// Which words in the learner's rewrite are new or reworded, compared with the
// move it repairs? The accepted rewrite is quoted back with its changed words
// marked, so the comparison reads like a corrected proof: the learner's own
// words, with what moved standing out. Pure and deterministic — the same pair
// of texts always yields the same segments, and no model opinion is involved.
//
// Alignment is a longest-common-subsequence over whitespace-separated word
// tokens compared case-insensitively after stripping leading/trailing
// punctuation, so a word that only changed position, capitalisation or its
// neighbouring comma still counts as kept, while an inserted or reworded word
// counts as changed. A run of changed words forms one continuous segment
// (interior spaces join it; boundary spaces do not), so the mark reads as a
// phrase, not confetti. Texts are bounded by the composer limits, so O(n·m)
// is small.

export interface WordDiffSegment {
  text: string;
  /** True when this segment's words are not part of the alignment with the original. */
  changed: boolean;
}

const TOKEN_SPLIT = /(\s+)/;
const WHITESPACE = /^\s+$/;
const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

function alignmentKey(token: string): string {
  const stripped = token.toLowerCase().replace(EDGE_PUNCTUATION, "");
  return stripped.length > 0 ? stripped : token.toLowerCase();
}

function lcsMatchedRewriteIndices(originalWords: string[], rewriteWords: string[]): Set<number> {
  const rows = originalWords.length;
  const cols = rewriteWords.length;
  // One flat typed table instead of rows + 1 arrays of boxed numbers: same
  // values, a fraction of the allocation on long rewrites (an 800-word pair
  // was ~641k array slots), and the fill stays cache-friendly.
  const stride = cols + 1;
  const table = new Uint16Array((rows + 1) * stride);
  for (let i = 1; i <= rows; i++) {
    const row = i * stride;
    const prev = row - stride;
    for (let j = 1; j <= cols; j++) {
      table[row + j] =
        originalWords[i - 1] === rewriteWords[j - 1]
          ? table[prev + j - 1] + 1
          : Math.max(table[prev + j], table[row + j - 1]);
    }
  }
  const matched = new Set<number>();
  let i = rows;
  let j = cols;
  while (i > 0 && j > 0) {
    if (originalWords[i - 1] === rewriteWords[j - 1]) {
      matched.add(j - 1);
      i--;
      j--;
    } else if (table[(i - 1) * stride + j] >= table[i * stride + j - 1]) {
      i--;
    } else {
      j--;
    }
  }
  return matched;
}

export function changedWordsInRewrite(original: string, rewrite: string): WordDiffSegment[] {
  const tokens = rewrite.split(TOKEN_SPLIT).filter((token) => token.length > 0);
  const originalWords = original
    .split(TOKEN_SPLIT)
    .filter((token) => !WHITESPACE.test(token))
    .map(alignmentKey);
  const rewriteWords = tokens.filter((token) => !WHITESPACE.test(token)).map(alignmentKey);
  const matched = lcsMatchedRewriteIndices(originalWords, rewriteWords);

  // Words first: changed means "not part of the alignment". Spaces start null.
  const flags: (boolean | null)[] = tokens.map((token) => (WHITESPACE.test(token) ? null : false));
  let wordIndex = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (flags[i] === null) continue;
    flags[i] = !matched.has(wordIndex);
    wordIndex++;
  }
  // A space joins a changed run only when it sits strictly inside one, so a
  // marked phrase keeps clean edges.
  for (let i = 0; i < tokens.length; i++) {
    if (flags[i] !== null) continue;
    const before = i > 0 ? flags[i - 1] : false;
    const after = i + 1 < tokens.length ? flags[i + 1] : false;
    flags[i] = before === true && after === true;
  }

  const segments: WordDiffSegment[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const changed = flags[i] === true;
    const last = segments[segments.length - 1];
    if (last && last.changed === changed) {
      last.text += tokens[i];
    } else {
      segments.push({ text: tokens[i], changed });
    }
  }
  return segments;
}

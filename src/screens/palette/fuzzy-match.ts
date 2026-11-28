/**
 * Minimal fuzzy subsequence matcher for the command palette (FAB-25). Pure
 * and framework-free so it can be unit tested without rendering anything.
 */

const BONUS_BOUNDARY = 10
const BONUS_CONSECUTIVE = 6
const PENALTY_GAP = 1
/** Breaks near-ties in favor of the shorter target, without ever flipping a real score difference. */
const LENGTH_TIEBREAK = 0.01

export interface FuzzyMatch {
  score: number
  /** Indices into `target` (not `query`) that were matched, in ascending order. */
  indices: number[]
}

function isWordBoundary(target: string, index: number): boolean {
  if (index === 0) return true
  return !/[a-zA-Z0-9]/.test(target[index - 1] as string)
}

/**
 * Case-insensitive subsequence match of `query` within `target`, or `null`
 * when `query` is not a subsequence of `target` at all. The score favors
 * matches at the start of `target` or of a word, and runs of consecutive
 * matched characters; callers should prefer higher scores and treat equal
 * scores as ties (this function already nudges shorter targets slightly
 * ahead of longer ones to keep ties meaningful).
 */
export function fuzzyMatch(query: string, target: string): FuzzyMatch | null {
  if (query.length === 0) return { score: 0, indices: [] }
  const q = query.toLowerCase()
  const t = target.toLowerCase()
  const n = q.length
  const m = t.length
  if (n > m) return null

  const NEG = Number.NEGATIVE_INFINITY
  const at = (matrix: number[][], i: number, j: number): number => matrix[i]?.[j] ?? NEG
  const set = (matrix: number[][], i: number, j: number, value: number): void => {
    matrix[i]?.splice(j, 1, value)
  }

  // D[i][j]: best score matching q[0..i] with the i-th char landing exactly on t[j].
  // M[i][j]: best score matching q[0..i] using t[0..j], ending anywhere up to j.
  const D: number[][] = Array.from({ length: n }, () => new Array(m).fill(NEG))
  const M: number[][] = Array.from({ length: n }, () => new Array(m).fill(NEG))

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (q[i] !== t[j]) {
        set(M, i, j, j > 0 ? at(M, i, j - 1) : NEG)
        continue
      }
      const positional = isWordBoundary(t, j) ? BONUS_BOUNDARY : 0
      const fresh =
        i === 0
          ? positional
          : j > 0 && at(M, i - 1, j - 1) > NEG
            ? at(M, i - 1, j - 1) + positional - PENALTY_GAP
            : NEG
      const consecutive =
        i > 0 && j > 0 && at(D, i - 1, j - 1) > NEG
          ? at(D, i - 1, j - 1) + positional + BONUS_CONSECUTIVE
          : NEG
      set(D, i, j, Math.max(fresh, consecutive))
      set(M, i, j, Math.max(at(D, i, j), j > 0 ? at(M, i, j - 1) : NEG))
    }
  }

  const finalScore = at(M, n - 1, m - 1)
  if (finalScore === NEG) return null

  const indices: number[] = new Array(n)
  let bound = m - 1
  for (let i = n - 1; i >= 0; i--) {
    let j = bound
    while (j > 0 && at(M, i, j) === at(M, i, j - 1)) j--
    indices[i] = j
    bound = j - 1
  }

  return { score: finalScore - m * LENGTH_TIEBREAK, indices }
}

export interface RankedMatch<T> {
  item: T
  score: number
  /** Indices into the label for highlighting; empty when only the description matched. */
  labelIndices: number[]
  descriptionMatched: boolean
}

/** Large enough that any label match outranks any description-only match. */
const LABEL_BOOST = 1000

/**
 * Ranks items by fuzzy match against a label (preferred) or description
 * (fallback), highest score first. Ties keep their relative input order
 * (a stable sort). Items matching neither are dropped.
 */
export function rankByQuery<T>(
  query: string,
  items: readonly T[],
  getLabel: (item: T) => string,
  getDescription: (item: T) => string,
): RankedMatch<T>[] {
  const ranked: RankedMatch<T>[] = []
  for (const item of items) {
    const labelMatch = fuzzyMatch(query, getLabel(item))
    if (labelMatch) {
      ranked.push({
        item,
        score: labelMatch.score + LABEL_BOOST,
        labelIndices: labelMatch.indices,
        descriptionMatched: false,
      })
      continue
    }
    const descriptionMatch = fuzzyMatch(query, getDescription(item))
    if (descriptionMatch) {
      ranked.push({ item, score: descriptionMatch.score, labelIndices: [], descriptionMatched: true })
    }
  }
  return ranked.sort((a, b) => b.score - a.score)
}

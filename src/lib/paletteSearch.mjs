export function normalizePaletteText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[đĐ]/g, "d")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function scorePaletteMatch(query: string, values: string[]): number {
  const queryTokens = normalizePaletteText(query).split(/[\s/\\._-]+/).filter(Boolean);
  const fields = values.map(normalizePaletteText).filter(Boolean);
  if (!queryTokens.length || !fields.length) return 0;

  let totalScore = 0;
  for (const token of queryTokens) {
    let bestScore = 0;
    for (const field of fields) {
      let score = 0;
      if (field === token) {
        score = 100;
      } else if (field.startsWith(token)) {
        score = 88;
      } else {
        const words = field.split(/[^a-z0-9]+/).filter(Boolean);
        const wordIndex = words.findIndex((word) => word.startsWith(token));
        if (wordIndex >= 0) {
          score = 78 - Math.min(wordIndex * 2, 12);
        } else {
          const substringIndex = field.indexOf(token);
          if (substringIndex >= 0) {
            score = 62 - Math.min(substringIndex, 30) * 0.4;
          } else if (token.length >= 3) {
            let cursor = 0;
            let firstIndex = -1;
            let gaps = 0;
            let matched = true;
            for (const character of token) {
              const foundIndex = field.indexOf(character, cursor);
              if (foundIndex < 0) {
                matched = false;
                break;
              }
              if (firstIndex < 0) {
                firstIndex = foundIndex;
              } else {
                gaps += foundIndex - cursor;
              }
              cursor = foundIndex + 1;
            }
            if (matched) {
              score = Math.max(1, 36 - (gaps * 2) - (firstIndex * 0.25));
            }
          }
        }
      }
      bestScore = Math.max(bestScore, score);
      if (bestScore >= 100) break;
    }
    if (bestScore <= 0) return 0;
    totalScore += bestScore;
  }
  return totalScore / queryTokens.length;
}

export function rankPaletteItems<T>(
  items: T[],
  getSearchFields: (item: T) => string[],
  query: string,
): T[] {
  const normalizedQuery = normalizePaletteText(query);
  if (!normalizedQuery) return items;

  return items
    .map((item, index) => ({
      item,
      index,
      score: scorePaletteMatch(normalizedQuery, getSearchFields(item)),
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.item);
}

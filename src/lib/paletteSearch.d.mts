export declare function normalizePaletteText(value: string): string;
export declare function scorePaletteMatch(query: string, values: string[]): number;
export declare function rankPaletteItems<T>(
  items: T[],
  getSearchFields: (item: T) => string[],
  query: string,
): T[];

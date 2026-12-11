export function declarationSearchWords(query: string): string[] {
  return query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
}

export function matchesDeclarationSearch(
  words: readonly string[],
  values: readonly (string | undefined)[],
): boolean {
  const normalized = values.map((value) => value?.normalize('NFKC').toLowerCase())
  return words.every((word) => normalized.some((value) => value?.includes(word)))
}

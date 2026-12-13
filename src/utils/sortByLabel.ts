const collators = new Map<string, Intl.Collator>();

/** Sort display choices only. Retain the original objects, order of ties and stored defaults. */
export function sortByLabel<T>(items: readonly T[], label: (item: T) => string, language: string): T[] {
  if (items.length < 2) return [...items];
  let collator = collators.get(language);
  if (!collator) {
    collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    collators.set(language, collator);
  }
  const { compare } = collator;
  return items
    .map(item => ({ item, text: label(item).trim() }))
    .sort((a, b) => compare(a.text, b.text))
    .map(entry => entry.item);
}

/** Distinct colors for category timeline bars/legends. */
export const CATEGORY_PALETTE = [
  '#3e8ef7',
  '#30a46c',
  '#d29922',
  '#e5484d',
  '#6e56cf',
  '#12a594',
  '#e93d82',
  '#f76b15',
  '#8e4ec6',
  '#0091ff',
  '#46a758',
  '#ffb224',
  '#dc3e42',
  '#978365',
  '#5b5bd6',
  '#0d9488',
  '#c026d3',
  '#ea580c',
  '#4f46e5',
  '#16a34a',
] as const;

/** Stable label → color map; preserve the given label order (known options
 * first, then any extra labels appended by the caller). */
export function categoryColorMap(labels: readonly string[]): Map<string, string> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const label of labels) {
    if (seen.has(label)) continue;
    seen.add(label);
    unique.push(label);
  }
  return new Map(
    unique.map((label, index) => [label, CATEGORY_PALETTE[index % CATEGORY_PALETTE.length]!]),
  );
}

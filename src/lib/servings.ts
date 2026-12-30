export function scaleServingsMax(
  servingsMax: number,
  originalServings: number,
  targetServings: number,
): number {
  if (originalServings <= 0) return Math.round(servingsMax);
  const scaled = servingsMax * (targetServings / originalServings);
  return Math.max(Math.round(targetServings), Math.round(scaled));
}

export function formatServings(
  servings: number,
  servingsMax?: number,
  servingsNote?: string,
): string {
  const roundedMax = servingsMax != null ? Math.round(servingsMax) : undefined;
  const range = roundedMax != null && roundedMax > servings
    ? `${servings}-${roundedMax}`
    : `${servings}`;
  const note = servingsNote?.trim();
  return `${range} servings${note ? ` ${note}` : ''}`;
}

// Splits the QA checks into n shards of about equal duration (longest first,
// each into the lightest shard) so CI can run them on parallel runners.
// Weights are seconds from a past run (qa-weights.json); unknown checks count
// as DEFAULT_SECONDS. The split depends only on the names and weights, so
// every runner computes the same one.

export const DEFAULT_SECONDS = 15;

export function shardChecks(
  names: string[],
  weights: Record<string, number>,
  index: number,
  count: number,
): string[] {
  if (!Number.isInteger(count) || count < 1 || index < 0 || index >= count) {
    throw new Error(`bad shard ${index}/${count}`);
  }
  const bins = Array.from(
    { length: count },
    () => ({ load: 0, names: [] as string[] }),
  );
  const sorted = names
    .map((name, order) => ({
      name,
      order,
      w: weights[name] ?? DEFAULT_SECONDS,
    }))
    .sort((a, b) => b.w - a.w || a.order - b.order);
  for (const c of sorted) {
    const bin = bins.reduce((m, b) => (b.load < m.load ? b : m));
    bin.load += c.w;
    bin.names.push(c.name);
  }
  const mine = new Set(bins[index].names);
  return names.filter((n) => mine.has(n));
}

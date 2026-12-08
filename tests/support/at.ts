/** Reads xs[i] and fails the test, rather than returning undefined, when it is missing. */
export function at<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`expected an item at index ${i}`);
  return x;
}

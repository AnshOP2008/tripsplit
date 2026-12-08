import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { allow } = await import("@/lib/ai/providers");

afterEach(() => vi.useRealTimers());

describe("AI rate limiter", () => {
  it("allows up to the limit inside the window, then blocks", () => {
    const key = `t:${Math.random()}`;
    const results = Array.from({ length: 5 }, () => allow(key, 3));
    expect(results).toEqual([true, true, true, false, false]);
  });

  it("opens again once the window has passed", () => {
    vi.useFakeTimers();
    const key = `t:${Math.random()}`;
    expect(allow(key, 1, 1_000)).toBe(true);
    expect(allow(key, 1, 1_000)).toBe(false);
    vi.advanceTimersByTime(1_001);
    expect(allow(key, 1, 1_000)).toBe(true);
  });

  it("keeps separate budgets per key (one user cannot exhaust another's)", () => {
    const a = `a:${Math.random()}`;
    const b = `b:${Math.random()}`;
    expect(allow(a, 1)).toBe(true);
    expect(allow(a, 1)).toBe(false);
    expect(allow(b, 1)).toBe(true);
  });
});

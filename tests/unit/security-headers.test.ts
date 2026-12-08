import { describe, expect, it } from "vitest";
import config from "../../next.config";
import { at } from "../support/at";

/** Every response gets the security headers; the CSP blocks framing, plugins and foreign form posts. */
describe("security headers (next.config.ts)", () => {
  it("sets CSP, HSTS, nosniff, frame and referrer policies on every path", async () => {
    const rules = await config.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const h = Object.fromEntries(all.headers.map((x) => [x.key, x.value]));
    expect(h["Content-Security-Policy"]).toMatch(/frame-ancestors 'none'/);
    expect(h["Content-Security-Policy"]).toMatch(/object-src 'none'/);
    expect(h["Content-Security-Policy"]).toMatch(/base-uri 'self'/);
    expect(h["Content-Security-Policy"]).toMatch(/form-action 'self'/);
    expect(h["Content-Security-Policy"]).toMatch(/connect-src 'self' [^;]*firebaseio\.com/);
    expect(h["Strict-Transport-Security"]).toMatch(/max-age=\d{8}/);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toMatch(/geolocation=\(\)/);
    expect(h["Cross-Origin-Resource-Policy"]).toBe("same-origin");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin-allow-popups");
    expect(config.poweredByHeader).toBe(false);
  });

  it("gives /api/* a policy that loads nothing, and forbids caching", async () => {
    const rules = await config.headers!();
    const pages = rules.findIndex((r) => r.source === "/:path*");
    const apiIndex = rules.findIndex((r) => r.source === "/api/:path*");
    // Next applies matching rules in order, so the API rule must come later to win.
    expect(apiIndex).toBeGreaterThan(pages);
    const h = Object.fromEntries(at(rules, apiIndex).headers.map((x) => [x.key, x.value]));
    expect(h["Content-Security-Policy"]).toMatch(/^default-src 'none'/);
    expect(h["Content-Security-Policy"]).toMatch(/frame-ancestors 'none'/);
    expect(h["Cache-Control"]).toMatch(/no-store/);
  });
});

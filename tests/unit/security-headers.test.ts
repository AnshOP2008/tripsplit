import { describe, expect, it } from "vitest";
import config from "../../next.config";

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
    expect(config.poweredByHeader).toBe(false);
  });
});

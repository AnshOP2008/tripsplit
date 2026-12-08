import { beforeEach, describe, expect, it, vi } from "vitest";

const runTransaction = vi.fn();
const updateDoc = vi.fn();
vi.mock("firebase/firestore", () => ({
  addDoc: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(),
  runTransaction: (...a: unknown[]) => runTransaction(...a),
  updateDoc: (...a: unknown[]) => updateDoc(...a),
}));
vi.mock("@/lib/firebase", () => ({ firestore: () => ({}) }));

const { versionedUpdate, ConflictError } = await import("@/lib/db/ops-core");
const ref = { id: "stop-1" } as never;
const fail = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  runTransaction.mockReset();
  updateDoc.mockReset();
});

describe("versionedUpdate", () => {
  it("uses the transaction normally and does not write twice", async () => {
    runTransaction.mockResolvedValue(undefined);
    await versionedUpdate(ref, 3, { name: "Jaipur" });
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("when the read quota is exhausted, falls back to one write of version + 1", async () => {
    runTransaction.mockRejectedValue(fail("resource-exhausted"));
    updateDoc.mockResolvedValue(undefined);
    await versionedUpdate(ref, 3, { name: "Jaipur" });
    expect(updateDoc).toHaveBeenCalledWith(ref, { name: "Jaipur", version: 4 });
  });

  it("a fallback write refused by the rules (stale version) becomes a conflict", async () => {
    runTransaction.mockRejectedValue(fail("resource-exhausted"));
    updateDoc.mockRejectedValue(fail("permission-denied"));
    await expect(versionedUpdate(ref, 3, {})).rejects.toBeInstanceOf(ConflictError);
  });

  it("other errors are passed through unchanged (no silent fallback)", async () => {
    runTransaction.mockRejectedValue(fail("unavailable"));
    await expect(versionedUpdate(ref, 3, {})).rejects.toMatchObject({ code: "unavailable" });
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

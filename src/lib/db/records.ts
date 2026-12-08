import type { DocumentData, DocumentSnapshot } from "firebase/firestore";

/**
 * A stored record with its document id.
 *
 * Firestore returns untyped data. What can be written is checked field by field by the security rules
 * (`firestore.rules`, tested in `tests/rules`), so the rules are the trust boundary for these reads and
 * this is the one place in the app that relies on them for a type.
 */
export function record<T extends { id: string }>(snap: DocumentSnapshot<DocumentData>): T {
  return { id: snap.id, ...snap.data() } as T;
}

import "server-only";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";

/**
 * The AI route only serves signed-in TripSplit users (every visitor gets a Firebase anonymous
 * account on first load), so the endpoint can't be used as a free, anonymous LLM proxy.
 *
 * Firebase ID tokens are RS256 JWTs signed by Google. We verify the signature against Google's
 * published keys (cached by jose), plus issuer, audience and expiry, as the Firebase docs describe:
 * https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
 */
const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export class AuthError extends Error {}

export async function verifyFirebaseUser(authorization: string | null): Promise<string> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new AuthError("Sign-in required");
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new AuthError("Server is not configured");

  // The Auth emulator issues unsigned tokens. Accept them only in local development with emulators on.
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_EMULATORS === "1") {
    const claims = decodeJwt(token);
    if (!claims.sub) throw new AuthError("Invalid token");
    return claims.sub;
  }

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });
    if (!payload.sub) throw new AuthError("Invalid token");
    return payload.sub;
  } catch {
    throw new AuthError("Invalid or expired sign-in");
  }
}

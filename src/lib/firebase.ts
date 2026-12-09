import {
  getApp,
  type FirebaseOptions,
  getApps,
  initializeApp,
  type FirebaseApp,
} from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  type Firestore,
} from "firebase/firestore";

/**
 * Firebase web config comes from NEXT_PUBLIC_* env vars (see .env.example).
 * Nothing is hard-coded in the repo.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** Local testing against the Firebase emulators (`npm run dev:emu`): nothing touches the live project. */
const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "1";

/** Only the values that are set: FirebaseOptions does not accept explicit undefined. */
function firebaseOptions(): FirebaseOptions {
  return {
    ...(config.apiKey !== undefined && { apiKey: config.apiKey }),
    ...(config.authDomain !== undefined && { authDomain: config.authDomain }),
    ...(config.projectId !== undefined && { projectId: config.projectId }),
    ...(config.storageBucket !== undefined && { storageBucket: config.storageBucket }),
    ...(config.messagingSenderId !== undefined && {
      messagingSenderId: config.messagingSenderId,
    }),
    ...(config.appId !== undefined && { appId: config.appId }),
  };
}

export const firebaseConfigured = Boolean(config.apiKey && config.projectId);

let app: FirebaseApp | undefined;
let db: Firestore | undefined;

export function firebaseApp(): FirebaseApp {
  if (!firebaseConfigured) {
    throw new Error("Firebase is not configured. Copy .env.example to .env.local and fill it in.");
  }
  if (!app) app = getApps().length ? getApp() : initializeApp(firebaseOptions());
  return app;
}

let authInstance: Auth | undefined;
export function auth(): Auth {
  if (authInstance) return authInstance;
  authInstance = getAuth(firebaseApp());
  if (useEmulators && typeof window !== "undefined") {
    connectAuthEmulator(authInstance, "http://127.0.0.1:9099", { disableWarnings: true });
  }
  return authInstance;
}

/**
 * Firestore with an offline cache: expenses added without network are queued
 * locally and synced automatically when the connection comes back.
 */
export function firestore(): Firestore {
  if (db) return db;
  const a = firebaseApp();
  try {
    db =
      typeof window === "undefined"
        ? getFirestore(a)
        : initializeFirestore(a, {
            localCache: useEmulators
              ? memoryLocalCache()
              : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
            ignoreUndefinedProperties: true,
          });
    if (useEmulators && typeof window !== "undefined") {
      connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }
  } catch {
    db = getFirestore(a); // already initialised (hot reload)
  }
  return db;
}

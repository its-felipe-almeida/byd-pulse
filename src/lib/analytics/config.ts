/** The web app's public configuration, from the Firebase console. NEXT_PUBLIC_ values are fixed when the app is built. */
export const FIREBASE = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const NAMES: Record<keyof typeof FIREBASE, string> = {
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID",
  measurementId: "NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID",
};

/** Names of the variables that this build does not have. */
export const missingFirebase = (): string[] => (Object.keys(NAMES) as (keyof typeof FIREBASE)[]).filter((k) => !FIREBASE[k]).map((k) => NAMES[k]);

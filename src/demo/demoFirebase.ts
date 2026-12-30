import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  Firestore,
} from 'firebase/firestore';
import {
  PRODUCTION_FIREBASE_PROJECT_ID,
  readDemoFirebaseConfig,
} from '../config/demoConfig';

const DEMO_APP_NAME = 'zona-coworking-demo';

let demoApp: FirebaseApp | undefined;
let demoDb: Firestore | undefined;
let demoAuth: Auth | undefined;
let demoProjectId: string | null = null;
let demoConfigError: string | null = null;

const { config, error } = readDemoFirebaseConfig();
demoConfigError = error;

if (config) {
  try {
    if (config.projectId.trim().toLowerCase() === PRODUCTION_FIREBASE_PROJECT_ID.toLowerCase()) {
      throw new Error('Bloqueo de seguridad: demoApp no puede usar el proyecto de producción.');
    }

    const existing = getApps().find((candidate) => candidate.name === DEMO_APP_NAME);
    demoApp = existing ?? initializeApp(config, DEMO_APP_NAME);
    try {
      demoDb = existing
        ? getFirestore(demoApp)
        : initializeFirestore(demoApp, {
            experimentalAutoDetectLongPolling: true,
            localCache: memoryLocalCache(),
          });
    } catch {
      demoDb = getFirestore(demoApp);
    }
    demoAuth = getAuth(demoApp);
    demoProjectId = config.projectId;
  } catch (initError) {
    console.error('Demo Firebase initialization error:', initError);
    demoConfigError =
      initError instanceof Error
        ? initError.message
        : 'No se pudo inicializar el proyecto Firebase de demostración.';
    demoApp = undefined;
    demoDb = undefined;
    demoAuth = undefined;
    demoProjectId = null;
  }
}

export const isDemoFirebaseReady = Boolean(demoApp && demoDb && demoAuth && demoProjectId);

export { demoApp, demoDb, demoAuth, demoProjectId, demoConfigError };

/**
 * Configuración central del entorno aislado de demostración (rol `demo`).
 *
 * IMPORTANTE:
 * - El usuario `demo@zonacoworking.com` NUNCA se agrega a las listas de autorización
 *   ni a las reglas de Firestore de producción (`juego-impostor-234c7`).
 * - El entorno demo DEBE apuntar a un proyecto Firebase independiente configurado
 *   mediante variables de entorno `VITE_DEMO_FIREBASE_*` (con respaldo público en
 *   `src/demo/demoFirebaseConfig.json` para builds publicados).
 */
import demoFallbackConfig from '../demo/demoFirebaseConfig.json';

export const DEMO_EMAIL = 'demo@zonacoworking.com';
export const DEMO_DISPLAY_NAME = 'Usuario Demo';
export const DEMO_ROLE = 'demo' as const;
export const DEMO_PROFILE_COLOR = '#0D9488';

/**
 * ID del proyecto de producción utilizado exclusivamente como salvaguarda negativa
 * para impedir que el entorno demo pueda conectarse por error a datos reales.
 */
export const PRODUCTION_FIREBASE_PROJECT_ID = 'juego-impostor-234c7';

export interface DemoFirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export function isDemoEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === DEMO_EMAIL;
}

export function validateDemoProjectIsolation(
  projectId?: string | null
): { ok: true } | { ok: false; reason: string } {
  const clean = (projectId || '').trim();
  if (!clean) {
    return {
      ok: false,
      reason: 'Falta VITE_DEMO_FIREBASE_PROJECT_ID para el proyecto Firebase de demostración.',
    };
  }
  if (clean.toLowerCase() === PRODUCTION_FIREBASE_PROJECT_ID.toLowerCase()) {
    return {
      ok: false,
      reason:
        'Aislamiento bloqueado: el entorno de demostración no puede usar el proyecto Firebase de producción (juego-impostor-234c7).',
    };
  }
  return { ok: true };
}

export function readDemoFirebaseConfig(): {
  config: DemoFirebaseWebConfig | null;
  error: string | null;
} {
  // IMPORTANTE: usar referencias literales a `import.meta.env.VITE_DEMO_FIREBASE_*`
  // para que Vite (`vite build`) las reemplace estáticamente al publicar.
  // Si las variables no están presentes en el entorno publicado, se usa el respaldo público.
  const hasViteEnv = typeof import.meta !== 'undefined' && Boolean(import.meta.env);
  const apiKey = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_API_KEY : '') ||
    demoFallbackConfig.apiKey ||
    ''
  ).trim();
  const authDomain = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_AUTH_DOMAIN : '') ||
    demoFallbackConfig.authDomain ||
    ''
  ).trim();
  const projectId = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_PROJECT_ID : '') ||
    demoFallbackConfig.projectId ||
    ''
  ).trim();
  const storageBucket = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_STORAGE_BUCKET : '') ||
    demoFallbackConfig.storageBucket ||
    ''
  ).trim();
  const messagingSenderId = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_MESSAGING_SENDER_ID : '') ||
    demoFallbackConfig.messagingSenderId ||
    ''
  ).trim();
  const appId = (
    (hasViteEnv ? import.meta.env.VITE_DEMO_FIREBASE_APP_ID : '') ||
    demoFallbackConfig.appId ||
    ''
  ).trim();

  // Si tampoco hay respaldo ni variables, el entorno demo está pendiente de configuración.
  if (!apiKey && !authDomain && !projectId && !appId) {
    return { config: null, error: null };
  }

  if (!apiKey || !authDomain || !projectId || !appId) {
    return {
      config: null,
      error:
        'Configuración incompleta del proyecto Firebase demo. Revisa VITE_DEMO_FIREBASE_API_KEY, AUTH_DOMAIN, PROJECT_ID y APP_ID.',
    };
  }

  const isolation = validateDemoProjectIsolation(projectId);
  if (!isolation.ok) {
    return {
      config: null,
      error:
        'reason' in isolation
          ? isolation.reason
          : 'El proyecto Firebase de demostración no cumple con el aislamiento requerido.',
    };
  }

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      ...(storageBucket ? { storageBucket } : {}),
      ...(messagingSenderId ? { messagingSenderId } : {}),
      appId,
    },
    error: null,
  };
}

export function isDemoFirebaseConfigured(): boolean {
  return Boolean(readDemoFirebaseConfig().config);
}

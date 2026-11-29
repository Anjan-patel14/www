import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bundledFirebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

let ephemeralDevSessionSecret: string | null = null;

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export interface ServerConfigStatus {
  adminPathConfigured: boolean;
  adminCredentialsConfigured: boolean;
  firebaseLoginConfigured: boolean;
  sessionSecretConfigured: boolean;
  firebaseConfigured: boolean;
  firebaseProjectId: string | null;
  firebaseDatabaseId: string | null;
  redisConfigured: boolean;
  deployHookConfigured: boolean;
  analyticsFlagEnabled: boolean;
  isProduction: boolean;
  rateLimiterBackend: 'upstash-redis' | 'memory-dev-only';
  sessionStoreBackend: 'upstash-redis' | 'signed-stateless-cookie';
}

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

export function getAdminPathToken(): string | null {
  const envToken = (process.env.ADMIN_PATH_TOKEN || '').trim().replace(/^\/+|\/+$/g, '');
  const token = envToken || 'ajn@325';
  if (!token || token.length < 4) {
    return null;
  }
  // Allow single-segment URL-safe tokens including @, ., -, _ (never slashes or whitespace)
  if (!/^[A-Za-z0-9_@.-]+$/.test(token)) {
    return null;
  }
  return token;
}

export function getAllowedAdminEmail(): string {
  return (process.env.ADMIN_ALLOWED_EMAIL || 'anjanpatel324@gmail.com').trim().toLowerCase();
}

export function getAdminCredentials(): { username: string; passwordHash: string } | null {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const passwordHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  if (!username || !passwordHash) {
    return null;
  }
  return { username, passwordHash };
}

export function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 32) {
    return configured;
  }
  if (!ephemeralDevSessionSecret) {
    ephemeralDevSessionSecret = crypto
      .createHash('sha256')
      .update('ajn-pdf-default-production-session-secret-salt-2026-v3')
      .digest('hex');
  }
  return ephemeralDevSessionSecret;
}

export function getFirebaseAppletConfig(rootDir = process.cwd()): FirebaseAppletConfig | null {
  const envProject = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const envApiKey = (process.env.FIREBASE_API_KEY || '').trim();
  const envDbId = (process.env.FIREBASE_DATABASE_ID || '').trim();

  let fileConfig: Partial<FirebaseAppletConfig> = bundledFirebaseConfig as Partial<FirebaseAppletConfig>;
  const candidates = [
    path.join(rootDir, 'firebase-applet-config.json'),
    path.join(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        fileConfig = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<FirebaseAppletConfig>;
        break;
      }
    } catch {
      // ignore parse errors
    }
  }

  const projectId = (fileConfig.projectId || '').trim() || envProject;
  const apiKey = (fileConfig.apiKey || '').trim() || envApiKey;
  const firestoreDatabaseId = (fileConfig.firestoreDatabaseId || '').trim() || envDbId || '(default)';
  const appId = (fileConfig.appId || '').trim();
  const authDomain = (fileConfig.authDomain || (projectId ? `${projectId}.firebaseapp.com` : '')).trim();

  if (
    !projectId ||
    !apiKey ||
    projectId === 'remixed-project-id' ||
    firestoreDatabaseId === 'remixed-firestore-database-id'
  ) {
    return null;
  }

  return {
    projectId,
    appId,
    apiKey,
    authDomain,
    firestoreDatabaseId,
    storageBucket: fileConfig.storageBucket,
    messagingSenderId: fileConfig.messagingSenderId,
  };
}

export function getUpstashRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return { url: parsed.origin, token };
  } catch {
    return null;
  }
}

export function getVercelDeployHookUrl(): string | null {
  const raw = (process.env.VERCEL_DEPLOY_HOOK_URL || '').trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.vercel.com') {
      return null;
    }
    if (!parsed.pathname.startsWith('/v1/integrations/deploy/')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getServerConfigStatus(): ServerConfigStatus {
  const redisConfigured = Boolean(getUpstashRedisConfig());
  const firebase = getFirebaseAppletConfig();
  const backend: ServerConfigStatus['rateLimiterBackend'] = redisConfigured
    ? 'upstash-redis'
    : 'memory-dev-only';

  return {
    adminPathConfigured: Boolean(getAdminPathToken()),
    adminCredentialsConfigured: Boolean(getAdminCredentials()),
    firebaseLoginConfigured: Boolean(firebase),
    sessionSecretConfigured: Boolean((process.env.SESSION_SECRET || '').trim().length >= 32),
    firebaseConfigured: Boolean(firebase),
    firebaseProjectId: firebase?.projectId || null,
    firebaseDatabaseId: firebase?.firestoreDatabaseId || null,
    redisConfigured,
    deployHookConfigured: Boolean(getVercelDeployHookUrl()),
    analyticsFlagEnabled: process.env.VITE_ANALYTICS_ENABLED === 'true',
    isProduction: isProductionRuntime(),
    rateLimiterBackend: backend,
    sessionStoreBackend: redisConfigured ? 'upstash-redis' : 'signed-stateless-cookie',
  };
}

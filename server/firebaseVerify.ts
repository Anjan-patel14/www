import crypto from 'node:crypto';
import { getAllowedAdminEmail, getFirebaseAppletConfig } from './env.js';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGoogleCerts(): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  try {
    const res = await fetch(GOOGLE_CERTS_URL);
    if (!res.ok) return null;
    const certs = (await res.json()) as Record<string, string>;
    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Math.min(86_400, Number(maxAgeMatch[1])) * 1000 : 300_000;
    cachedCerts = { certs, expiresAt: now + maxAgeMs };
    return certs;
  } catch {
    return null;
  }
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const padded = segment + '='.repeat((4 - (segment.length % 4)) % 4);
    const json = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface VerifiedFirebaseAdminClaims {
  uid: string;
  email: string;
  name?: string;
}

/**
 * Cryptographically verifies a Firebase ID token against Google's official public X.509 certificates
 * without needing firebase-admin or IAM permissions (works on Google-hosted Starter Tier projects).
 */
export async function verifyFirebaseAdminIdToken(
  idToken: string
): Promise<{ ok: true; claims: VerifiedFirebaseAdminClaims } | { ok: false; error: string }> {
  const firebase = getFirebaseAppletConfig();
  if (!firebase) {
    return { ok: false, error: 'Firebase is not configured on this server.' };
  }

  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Invalid authentication token.' };
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadSeg);

  if (!header || !payload || header.alg !== 'RS256' || !header.kid) {
    return { ok: false, error: 'Invalid authentication token.' };
  }

  const certs = await fetchGoogleCerts();
  const certPem = certs?.[header.kid];
  if (!certPem) {
    return { ok: false, error: 'Unable to verify authentication certificate.' };
  }

  try {
    const sigPadded = sigSeg + '='.repeat((4 - (sigSeg.length % 4)) % 4);
    const sigBuf = Buffer.from(sigPadded.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerSeg}.${payloadSeg}`);
    verifier.end();
    if (!verifier.verify(certPem, sigBuf)) {
      return { ok: false, error: 'Invalid authentication signature.' };
    }
  } catch {
    return { ok: false, error: 'Authentication signature verification failed.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebase.projectId}`;
  if (
    payload.aud !== firebase.projectId ||
    payload.iss !== expectedIssuer ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return { ok: false, error: 'Authentication token expired or mismatched.' };
  }

  const email = (payload.email || '').trim().toLowerCase();
  if (!payload.email_verified || !email) {
    return { ok: false, error: 'Verified email address is required.' };
  }

  const allowedEmail = getAllowedAdminEmail();
  if (email !== allowedEmail) {
    return { ok: false, error: 'Access denied for this account.' };
  }

  return {
    ok: true,
    claims: {
      uid: payload.sub,
      email,
      name: payload.name,
    },
  };
}

interface FirestoreValue {
  stringValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function readStr(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  return fields?.[key]?.stringValue || '';
}

function readFaq(fields: Record<string, FirestoreValue> | undefined): Array<{ question: string; answer: string }> {
  const items = fields?.faq?.arrayValue?.values || [];
  const out: Array<{ question: string; answer: string }> = [];
  for (const item of items) {
    const f = item.mapValue?.fields;
    const question = readStr(f, 'question');
    const answer = readStr(f, 'answer');
    if (question && answer) {
      out.push({ question, answer });
    }
  }
  return out;
}

export interface PublishedFirestorePost {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  metaDescription: string;
  content: string;
  faq: Array<{ question: string; answer: string }>;
  relatedToolPath: string;
  relatedToolName: string;
  author: string;
  publishedAt: string | null;
  modifiedAt: string;
  createdAt: string;
}

/**
 * Fetches published posts from Firestore via REST structuredQuery.
 * Governed by firestore.rules (`allow list: if resource.data.status == 'published' || isAdmin()`).
 */
export async function listPublishedPostsFromFirestore(): Promise<{
  configured: boolean;
  error: string | null;
  posts: PublishedFirestorePost[];
}> {
  const firebase = getFirebaseAppletConfig();
  if (!firebase) {
    return { configured: false, error: null, posts: [] };
  }

  const dbPath = `projects/${encodeURIComponent(firebase.projectId)}/databases/${encodeURIComponent(firebase.firestoreDatabaseId)}/documents`;
  const url = `https://firestore.googleapis.com/v1/${dbPath}:runQuery?key=${encodeURIComponent(firebase.apiKey)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'posts' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 200,
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        configured: true,
        error: `Firestore query returned HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`,
        posts: [],
      };
    }

    const rows = (await res.json()) as Array<{
      document?: { name: string; fields?: Record<string, FirestoreValue> };
    }>;

    const posts: PublishedFirestorePost[] = [];
    for (const row of rows) {
      const doc = row.document;
      if (!doc?.fields) continue;
      const f = doc.fields;
      const slug = readStr(f, 'slug');
      const title = readStr(f, 'title');
      if (!slug || !title) continue;
      const id = doc.name.split('/').pop() || slug;
      posts.push({
        id,
        title,
        slug,
        category: readStr(f, 'category') || 'Guides',
        excerpt: readStr(f, 'excerpt'),
        metaDescription: readStr(f, 'metaDescription'),
        content: readStr(f, 'content'),
        faq: readFaq(f),
        relatedToolPath: readStr(f, 'relatedToolPath') || '/compress-pdf',
        relatedToolName: readStr(f, 'relatedToolName') || 'Compress PDF',
        author: readStr(f, 'author') || 'Anjan Kumar',
        publishedAt: f.publishedAt?.nullValue === null ? null : readStr(f, 'publishedAt') || null,
        modifiedAt: readStr(f, 'modifiedAt') || new Date().toISOString(),
        createdAt: readStr(f, 'createdAt') || new Date().toISOString(),
      });
    }

    return { configured: true, error: null, posts };
  } catch (err) {
    return {
      configured: true,
      error: err instanceof Error ? err.message : 'Unable to reach Firestore.',
      posts: [],
    };
  }
}

export async function checkFirestoreConnectivity(): Promise<{ connected: boolean; detail: string }> {
  const firebase = getFirebaseAppletConfig();
  if (!firebase) {
    return { connected: false, detail: 'firebase-applet-config.json is not configured.' };
  }
  const res = await listPublishedPostsFromFirestore();
  if (res.error) {
    return { connected: false, detail: res.error };
  }
  return {
    connected: true,
    detail: `Connected to Firebase Firestore (${firebase.projectId} / ${firebase.firestoreDatabaseId}).`,
  };
}

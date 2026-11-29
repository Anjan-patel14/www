import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  ALLOWED_BLOG_CATEGORIES,
  countMarkdownWords,
  validateBlogPostSeo,
  type CmsFaqItem,
  type SeoValidationReport,
} from '../../server/seoValidation';
import {
  OperationType,
  auth,
  db,
  firebaseProjectInfo,
  handleFirestoreError,
} from './firebaseClient';
import type { AdminPostItem } from './types';

interface FirestoreBlogDoc {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  metaDescription: string;
  content: string;
  faq: CmsFaqItem[];
  relatedToolPath: string;
  relatedToolName: string;
  status: 'draft' | 'published';
  author: string;
  authorUid: string;
  publishedAt: string | null;
  modifiedAt: string;
  createdAt: string;
  updatedAtServer?: Timestamp | null;
}

export interface FirestoreActivityItem {
  id: string;
  action: string;
  entityType: string;
  entityRef: string | null;
  summary: string;
  createdAt: string;
}

export interface FirestoreDailyStatRow {
  date: string;
  page: string;
  views: number;
}

export interface FirestoreToolStatRow {
  date: string;
  tool: string;
  runs: number;
  filesCount: number;
  pagesCount: number;
}

export interface SavePostInput {
  existingId?: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  metaDescription: string;
  content: string;
  faq: CmsFaqItem[];
  relatedToolPath: string;
  relatedToolName: string;
  status: 'draft' | 'published';
}

export function formatFirestoreErrorForUi(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as {
      error?: string | { message?: string; code?: number };
      message?: string;
    };
    if (parsed) {
      if (typeof parsed.error === 'string') {
        detail = parsed.error;
      } else if (parsed.error && typeof parsed.error === 'object') {
        if (typeof parsed.error.message === 'string') {
          detail = parsed.error.message;
        }
      } else if (typeof parsed.message === 'string') {
        detail = parsed.message;
      }
    }
  } catch {
    // not JSON
  }

  if (detail.includes("Quota exceeded for quota metric 'Free daily read units")) {
    return `Firestore free-tier daily read quota exceeded. Quota resets tomorrow, or upgrade in Firebase Console: https://console.firebase.google.com/project/${firebaseProjectInfo.projectId}/firestore/databases/${firebaseProjectInfo.firestoreDatabaseId}/data?openUpgradeDialog=true`;
  }
  if (detail.includes('Quota exceeded')) {
    return 'Firestore usage quota exceeded for today. Quota resets the next day.';
  }
  if (detail.includes('Missing or insufficient permissions') || detail.includes('PERMISSION_DENIED')) {
    return 'Firestore permissions denied for the current account. Sign in with the authorized admin Google account (anjanpatel324@gmail.com).';
  }
  if (detail.startsWith('{') && detail.includes('"error"')) {
    return 'An unexpected Firestore error occurred. Please check console logs.';
  }
  return detail;
}

function toIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.length >= 10) return value;
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function docToAdminPost(id: string, data: FirestoreBlogDoc): AdminPostItem {
  return {
    id,
    title: data.title || '',
    slug: data.slug || id,
    category: data.category || ALLOWED_BLOG_CATEGORIES[0],
    excerpt: data.excerpt || '',
    meta_description: data.metaDescription || '',
    content: data.content || '',
    faq: Array.isArray(data.faq) ? data.faq : [],
    related_tool_path: data.relatedToolPath || '/compress-pdf',
    related_tool_name: data.relatedToolName || 'Compress PDF',
    status: data.status === 'published' ? 'published' : 'draft',
    author: 'Anjan Kumar',
    published_at: data.publishedAt || null,
    modified_at: data.modifiedAt || new Date().toISOString(),
    created_at: data.createdAt || new Date().toISOString(),
    source: 'database',
    wordCount: countMarkdownWords(data.content || ''),
  };
}

export async function fetchFirestorePosts(): Promise<AdminPostItem[]> {
  const path = 'posts';
  try {
    const snap = await getDocs(collection(db, path));
    const items: AdminPostItem[] = [];
    snap.forEach((docSnap) => {
      items.push(docToAdminPost(docSnap.id, docSnap.data() as FirestoreBlogDoc));
    });
    return items.sort((a, b) => (b.modified_at || '').localeCompare(a.modified_at || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeFirestorePosts(
  onUpdate: (posts: AdminPostItem[]) => void,
  onError: (formattedError: string) => void
): () => void {
  const path = 'posts';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminPostItem[] = [];
      snap.forEach((docSnap) => {
        items.push(docToAdminPost(docSnap.id, docSnap.data() as FirestoreBlogDoc));
      });
      onUpdate(items.sort((a, b) => (b.modified_at || '').localeCompare(a.modified_at || '')));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(formatFirestoreErrorForUi(wrapped));
      }
    }
  );
}

export async function recordFirestoreActivity(
  action: string,
  entityType: string,
  entityRef: string | null,
  summary: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const activityId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `admin_activity/${activityId}`;
  try {
    await setDoc(doc(db, 'admin_activity', activityId), {
      action: action.slice(0, 60),
      entityType: entityType.slice(0, 40),
      entityRef: entityRef ? entityRef.slice(0, 160) : null,
      summary: summary.slice(0, 240),
      actorUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchFirestoreRecentActivity(maxItems = 12): Promise<FirestoreActivityItem[]> {
  const path = 'admin_activity';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    const items: FirestoreActivityItem[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      items.push({
        id: docSnap.id,
        action: String(data.action || ''),
        entityType: String(data.entityType || 'cms'),
        entityRef: typeof data.entityRef === 'string' ? data.entityRef : null,
        summary: String(data.summary || ''),
        createdAt: toIsoTimestamp(data.createdAt, new Date().toISOString()),
      });
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeFirestoreRecentActivity(
  maxItems: number,
  onUpdate: (items: FirestoreActivityItem[]) => void,
  onError: (formattedError: string) => void
): () => void {
  const path = 'admin_activity';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => {
      const items: FirestoreActivityItem[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        items.push({
          id: docSnap.id,
          action: String(data.action || ''),
          entityType: String(data.entityType || 'cms'),
          entityRef: typeof data.entityRef === 'string' ? data.entityRef : null,
          summary: String(data.summary || ''),
          createdAt: toIsoTimestamp(data.createdAt, new Date().toISOString()),
        });
      });
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(formatFirestoreErrorForUi(wrapped));
      }
    }
  );
}

export async function saveFirestorePost(
  input: SavePostInput,
  existingPostsForSeo: Array<{ id?: string; slug: string; title: string }>
): Promise<{ post: AdminPostItem; validation: SeoValidationReport }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in with your authorized Google account to save CMS posts to Firestore.');
  }

  const cleanSlug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug) || cleanSlug.length < 4 || cleanSlug.length > 120) {
    throw new Error('Slug must be 4–120 lowercase letters, numbers, and hyphens.');
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 180) {
    throw new Error('Title must be between 3 and 180 characters.');
  }
  if (!ALLOWED_BLOG_CATEGORIES.includes(input.category as (typeof ALLOWED_BLOG_CATEGORIES)[number])) {
    throw new Error('Select a valid blog category.');
  }

  const sanitizedFaq = input.faq
    .filter((f) => f.question.trim() && f.answer.trim())
    .slice(0, 20)
    .map((f) => ({
      question: f.question.trim().slice(0, 240),
      answer: f.answer.trim().slice(0, 1500),
    }));

  const validation = validateBlogPostSeo(
    {
      id: input.existingId || cleanSlug,
      title: input.title.trim(),
      slug: cleanSlug,
      category: input.category,
      excerpt: input.excerpt.trim() || input.metaDescription.trim(),
      metaDescription: input.metaDescription.trim(),
      content: input.content,
      faq: sanitizedFaq,
      relatedToolPath: input.relatedToolPath,
      relatedToolName: input.relatedToolName,
    },
    existingPostsForSeo
  );

  if (input.status === 'published' && !validation.canPublish) {
    const firstError = validation.checks.find((c) => c.severity === 'error');
    throw new Error(firstError?.message || 'Resolve SEO checklist errors before publishing.');
  }

  const targetId = input.existingId || cleanSlug;
  if (input.existingId && input.existingId !== cleanSlug) {
    throw new Error('Changing the slug of an existing Firestore post is disabled to protect URL integrity.');
  }

  const docRef = doc(db, 'posts', targetId);
  const path = `posts/${targetId}`;
  const nowIso = new Date().toISOString();

  let existingData: FirestoreBlogDoc | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existingData = snap.data() as FirestoreBlogDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const createdAt = existingData?.createdAt || nowIso;
  const authorUid = existingData?.authorUid || uid;
  const publishedAt =
    input.status === 'published' ? existingData?.publishedAt || nowIso : null;

  const payload = {
    title: input.title.trim().slice(0, 180),
    slug: targetId,
    category: input.category,
    excerpt: (input.excerpt.trim() || input.metaDescription.trim()).slice(0, 320),
    metaDescription: input.metaDescription.trim().slice(0, 220),
    content: input.content.slice(0, 150000),
    faq: sanitizedFaq,
    relatedToolPath: input.relatedToolPath.slice(0, 80),
    relatedToolName: input.relatedToolName.slice(0, 60),
    status: input.status,
    author: 'Anjan Kumar',
    authorUid,
    publishedAt,
    modifiedAt: nowIso,
    createdAt,
    updatedAtServer: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, existingData ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  const summary =
    input.status === 'published'
      ? `Published "${payload.title}" (${targetId})`
      : existingData
        ? `Saved draft "${payload.title}" (${targetId})`
        : `Created draft "${payload.title}" (${targetId})`;
  await recordFirestoreActivity(
    input.status === 'published' ? 'publish_post' : 'save_draft',
    'post',
    targetId,
    summary
  );

  return {
    post: docToAdminPost(targetId, {
      ...payload,
      updatedAtServer: null,
    }),
    validation,
  };
}

export async function deleteFirestorePost(slug: string, title: string): Promise<void> {
  const path = `posts/${slug}`;
  try {
    await deleteDoc(doc(db, 'posts', slug));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await recordFirestoreActivity('delete_post', 'post', slug, `Deleted "${title}" (${slug})`);
}

export async function fetchFirestoreAnalytics(
  from: string,
  to: string
): Promise<{ dailyStats: FirestoreDailyStatRow[]; toolStats: FirestoreToolStatRow[] }> {
  const dailyStats: FirestoreDailyStatRow[] = [];
  const toolStats: FirestoreToolStatRow[] = [];

  try {
    const qDaily = query(
      collection(db, 'daily_stats'),
      where('date', '>=', from),
      where('date', '<=', to)
    );
    const dailySnap = await getDocs(qDaily);
    dailySnap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      dailyStats.push({
        date: String(data.date || ''),
        page: String(data.page || ''),
        views: Number(data.views || 0),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'daily_stats');
  }

  try {
    const qTools = query(
      collection(db, 'tool_stats'),
      where('date', '>=', from),
      where('date', '<=', to)
    );
    const toolSnap = await getDocs(qTools);
    toolSnap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      toolStats.push({
        date: String(data.date || ''),
        tool: String(data.tool || ''),
        runs: Number(data.runs || 0),
        filesCount: Number(data.filesCount || 0),
        pagesCount: Number(data.pagesCount || 0),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tool_stats');
  }

  return { dailyStats, toolStats };
}

export function subscribeFirestoreAnalytics(
  from: string,
  to: string,
  onUpdate: (data: { dailyStats: FirestoreDailyStatRow[]; toolStats: FirestoreToolStatRow[] }) => void,
  onError: (formattedError: string) => void
): () => void {
  let latestDaily: FirestoreDailyStatRow[] = [];
  let latestTools: FirestoreToolStatRow[] = [];

  const qDaily = query(
    collection(db, 'daily_stats'),
    where('date', '>=', from),
    where('date', '<=', to)
  );
  const qTools = query(
    collection(db, 'tool_stats'),
    where('date', '>=', from),
    where('date', '<=', to)
  );

  const unsubDaily = onSnapshot(
    qDaily,
    (snap) => {
      const next: FirestoreDailyStatRow[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        next.push({
          date: String(data.date || ''),
          page: String(data.page || ''),
          views: Number(data.views || 0),
        });
      });
      latestDaily = next;
      onUpdate({ dailyStats: latestDaily, toolStats: latestTools });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'daily_stats');
      } catch (wrapped) {
        onError(formatFirestoreErrorForUi(wrapped));
      }
    }
  );

  const unsubTools = onSnapshot(
    qTools,
    (snap) => {
      const next: FirestoreToolStatRow[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        next.push({
          date: String(data.date || ''),
          tool: String(data.tool || ''),
          runs: Number(data.runs || 0),
          filesCount: Number(data.filesCount || 0),
          pagesCount: Number(data.pagesCount || 0),
        });
      });
      latestTools = next;
      onUpdate({ dailyStats: latestDaily, toolStats: latestTools });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'tool_stats');
      } catch (wrapped) {
        onError(formatFirestoreErrorForUi(wrapped));
      }
    }
  );

  return () => {
    unsubDaily();
    unsubTools();
  };
}

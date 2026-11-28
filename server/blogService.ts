import { BLOG_POSTS } from '../src/data/blogPosts.js';
import { getFirebaseAppletConfig, getVercelDeployHookUrl } from './env.js';
import { listPublishedPostsFromFirestore } from './firebaseVerify.js';
import { countMarkdownWords, type CmsFaqItem } from './seoValidation.js';

export interface CmsPostRecord {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  meta_description: string;
  content: string;
  faq: CmsFaqItem[];
  related_tool_path: string;
  related_tool_name: string;
  status: 'draft' | 'published';
  author: string;
  published_at: string | null;
  modified_at: string;
  created_at: string;
  source: 'database' | 'static-bundle';
  wordCount: number;
}

export interface ActivityRecord {
  id: number;
  action: string;
  entity_type: string;
  entity_ref: string | null;
  summary: string;
  created_at: string;
}

const memoryActivity: ActivityRecord[] = [];
let activitySeq = 1;

function staticPostToCmsRecord(post: (typeof BLOG_POSTS)[number]): CmsPostRecord {
  const markdown = post.sections
    .map((s) => `## ${s.heading}\n\n${s.paragraphs.join('\n\n')}`)
    .join('\n\n');
  return {
    id: `static:${post.slug}`,
    title: post.title,
    slug: post.slug,
    category: post.category,
    excerpt: post.excerpt,
    meta_description: post.seoDescription,
    content: markdown,
    faq: [],
    related_tool_path: post.relatedToolPath,
    related_tool_name: post.relatedToolName,
    status: 'published',
    author: post.author,
    published_at: `${post.publishedIso}T00:00:00.000Z`,
    modified_at: `${post.modifiedIso}T00:00:00.000Z`,
    created_at: `${post.publishedIso}T00:00:00.000Z`,
    source: 'static-bundle',
    wordCount: countMarkdownWords(markdown),
  };
}

export async function logAdminActivity(
  action: string,
  entityType: string,
  entityRef: string | null,
  summary: string
): Promise<void> {
  memoryActivity.unshift({
    id: activitySeq++,
    action,
    entity_type: entityType,
    entity_ref: entityRef,
    summary,
    created_at: new Date().toISOString(),
  });
  if (memoryActivity.length > 50) {
    memoryActivity.length = 50;
  }
}

export async function listRecentActivity(limit = 12): Promise<ActivityRecord[]> {
  return memoryActivity.slice(0, Math.min(50, Math.max(1, limit)));
}

export async function listAllCmsPosts(): Promise<{
  configured: boolean;
  error: string | null;
  posts: CmsPostRecord[];
}> {
  const staticRecords = BLOG_POSTS.map(staticPostToCmsRecord);
  const firebase = getFirebaseAppletConfig();
  if (!firebase) {
    return {
      configured: false,
      error: null,
      posts: staticRecords,
    };
  }

  const fsRes = await listPublishedPostsFromFirestore();
  if (fsRes.error) {
    return {
      configured: true,
      error: fsRes.error,
      posts: staticRecords,
    };
  }

  const firestorePublished: CmsPostRecord[] = fsRes.posts.map((p) => ({
    id: p.id,
    title: p.title,
    slug: p.slug,
    category: p.category,
    excerpt: p.excerpt,
    meta_description: p.metaDescription,
    content: p.content,
    faq: p.faq,
    related_tool_path: p.relatedToolPath,
    related_tool_name: p.relatedToolName,
    status: 'published',
    author: 'Anjan Kumar',
    published_at: p.publishedAt,
    modified_at: p.modifiedAt,
    created_at: p.createdAt,
    source: 'database',
    wordCount: countMarkdownWords(p.content),
  }));

  const dbSlugs = new Set(firestorePublished.map((p) => p.slug));
  return {
    configured: true,
    error: null,
    posts: [...firestorePublished, ...staticRecords.filter((sp) => !dbSlugs.has(sp.slug))],
  };
}

export async function triggerVercelDeployHook(): Promise<{
  triggered: boolean;
  message: string;
}> {
  const hookUrl = getVercelDeployHookUrl();
  if (!hookUrl) {
    return {
      triggered: false,
      message: 'VERCEL_DEPLOY_HOOK_URL is not configured. Rebuild manually on Vercel to prerender changes.',
    };
  }
  try {
    const res = await fetch(hookUrl, { method: 'POST' });
    if (!res.ok) {
      return {
        triggered: false,
        message: `Vercel Deploy Hook responded with HTTP ${res.status}.`,
      };
    }
    return {
      triggered: true,
      message: 'Vercel rebuild triggered. The new prerendered HTML and sitemap will publish shortly.',
    };
  } catch {
    return {
      triggered: false,
      message: 'Failed to reach Vercel Deploy Hook endpoint.',
    };
  }
}

import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { listPublishedPostsFromFirestore } from '../server/firebaseVerify';
import { countMarkdownWords, extractMarkdownSections } from '../server/seoValidation';
import type { BlogCategory, BlogPost } from '../src/data/blogPostsPart1';

dotenv.config({ quiet: true });

const OUTPUT_PATH = path.resolve(process.cwd(), 'src', 'data', 'generatedCmsPosts.ts');

function mapToPublicCategory(raw: string): BlogCategory {
  if (raw === 'Privacy & Safety' || raw === 'Privacy and Safety') {
    return 'Privacy and Safety';
  }
  if (raw === 'Convert' || raw === 'Formats') {
    return 'Formats';
  }
  return 'Guides';
}

function formatReadableDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function estimateReadTime(content: string): string {
  const words = countMarkdownWords(content);
  const mins = Math.max(3, Math.ceil(words / 220));
  return `${mins} min read`;
}

async function writeGeneratedFile(posts: BlogPost[]) {
  const fileContent = [
    "import type { BlogPost } from './blogPostsPart1.ts';",
    '',
    '// Auto-generated at build time by the build sync script when Firebase is configured.',
    '// Contains only published posts. Draft posts are never published automatically.',
    `export const GENERATED_CMS_POSTS: BlogPost[] = ${JSON.stringify(posts, null, 2)};`,
    '',
  ].join('\n');

  await fs.writeFile(OUTPUT_PATH, fileContent, 'utf-8');
}

async function syncCmsPosts() {
  const res = await listPublishedPostsFromFirestore();

  if (!res.configured) {
    console.log('sync-cms-posts: Firebase not configured; keeping built-in static posts only.');
    await writeGeneratedFile([]);
    return;
  }

  if (res.error) {
    console.warn(
      `sync-cms-posts: Could not fetch published posts from Firebase (${res.error}). Continuing with built-in static posts.`
    );
    await writeGeneratedFile([]);
    return;
  }

  const defaultRelated: [string, string] = [
    'how-to-compress-a-pdf-to-under-100kb-without-losing-quality',
    'are-online-pdf-tools-safe-client-side-vs-server-side',
  ];

  const mapped: BlogPost[] = res.posts
    .filter((row) => Boolean(row.slug && row.title && row.publishedAt))
    .map((row) => {
      const publishedIso = (row.publishedAt || row.modifiedAt).slice(0, 10);
      const modifiedIso = (row.modifiedAt || row.publishedAt || new Date().toISOString()).slice(0, 10);
      const sections = extractMarkdownSections(row.content);
      const faqList = Array.isArray(row.faq)
        ? row.faq.filter((item) => item?.question?.trim() && item?.answer?.trim())
        : [];
      if (faqList.length > 0) {
        sections.push({
          heading: 'Frequently asked questions',
          paragraphs: faqList.map((item) => `${item.question.trim()} ${item.answer.trim()}`),
        });
      }

      return {
        slug: row.slug,
        title: row.title,
        seoTitle: `${row.title} | AJN PDF`,
        seoDescription: row.metaDescription || row.excerpt,
        excerpt: row.excerpt || row.metaDescription,
        category: mapToPublicCategory(row.category),
        author: 'Anjan Kumar',
        publishedAt: formatReadableDate(publishedIso),
        publishedIso,
        modifiedAt: formatReadableDate(modifiedIso),
        modifiedIso,
        readTime: estimateReadTime(row.content),
        relatedToolPath: row.relatedToolPath || '/compress-pdf',
        relatedToolName: row.relatedToolName || 'Compress PDF',
        relatedSlugs: defaultRelated,
        sections:
          sections.length > 0
            ? sections
            : [{ heading: 'Overview', paragraphs: [row.excerpt || row.metaDescription] }],
      };
    });

  await writeGeneratedFile(mapped);
  console.log(`sync-cms-posts: Synced ${mapped.length} published Firebase post(s) for SSG.`);
}

syncCmsPosts().catch((err) => {
  console.error('sync-cms-posts failed:', err);
  process.exit(1);
});

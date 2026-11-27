import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { BLOG_POSTS } from '../src/data/blogPosts';

interface RouteCheckSpec {
  route: string;
  file: string;
  minWords: number;
  requireJsonLd: boolean;
}

const ROUTES_TO_VERIFY: RouteCheckSpec[] = [
  { route: '/', file: 'index.html', minWords: 300, requireJsonLd: true },
  { route: '/merge-pdf', file: 'merge-pdf/index.html', minWords: 800, requireJsonLd: true },
  { route: '/split-pdf', file: 'split-pdf/index.html', minWords: 800, requireJsonLd: true },
  { route: '/compress-pdf', file: 'compress-pdf/index.html', minWords: 800, requireJsonLd: true },
  { route: '/jpg-to-pdf', file: 'jpg-to-pdf/index.html', minWords: 800, requireJsonLd: true },
  { route: '/pdf-to-jpg', file: 'pdf-to-jpg/index.html', minWords: 800, requireJsonLd: true },
  { route: '/text-to-pdf', file: 'text-to-pdf/index.html', minWords: 800, requireJsonLd: true },
  { route: '/blog', file: 'blog/index.html', minWords: 200, requireJsonLd: true },
  ...BLOG_POSTS.map((post) => ({
    route: `/blog/${post.slug}`,
    file: `blog/${post.slug}/index.html`,
    minWords: 900,
    requireJsonLd: true,
  })),
  { route: '/about', file: 'about/index.html', minWords: 350, requireJsonLd: true },
  { route: '/contact', file: 'contact/index.html', minWords: 35, requireJsonLd: true },
  { route: '/privacy-policy', file: 'privacy-policy/index.html', minWords: 300, requireJsonLd: true },
  { route: '/terms-of-service', file: 'terms-of-service/index.html', minWords: 300, requireJsonLd: true },
  { route: '/disclaimer', file: 'disclaimer/index.html', minWords: 300, requireJsonLd: true },
  { route: '/cookie-policy', file: 'cookie-policy/index.html', minWords: 300, requireJsonLd: true },
  { route: '/editorial-policy', file: 'editorial-policy/index.html', minWords: 500, requireJsonLd: true },
  { route: '/sitemap', file: 'sitemap/index.html', minWords: 150, requireJsonLd: true },
  { route: '/404.html', file: '404.html', minWords: 35, requireJsonLd: false },
];

function extractVisibleWords(root: Element): number {
  const clone = root.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, svg, noscript').forEach((el: Element) => el.remove());
  // Add space after every element so adjacent tags don't concatenate words
  clone.querySelectorAll('*').forEach((el: Element) => {
    el.appendChild(root.ownerDocument.createTextNode(' '));
  });
  const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
  return text ? text.split(' ').length : 0;
}

async function verifyPrerender() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const seenTitles = new Map<string, string>();
  let allPassed = true;

  console.log('\n| Route | Title | H1 | Word Count | Status |');
  console.log('| --- | --- | --- | --- | --- |');

  for (const spec of ROUTES_TO_VERIFY) {
    const fullPath = path.join(distDir, spec.file);
    const issues: string[] = [];

    let html = '';
    try {
      html = await fs.readFile(fullPath, 'utf-8');
    } catch {
      console.log(`| \`${spec.route}\` | MISSING FILE | - | 0 | FAIL (File missing) |`);
      allPassed = false;
      continue;
    }

    const dom = new JSDOM(html);
    const doc = dom.window.document;

    const title = doc.head.querySelector('title')?.textContent?.trim() || '';
    if (!title) {
      issues.push('missing <title> in <head>');
    } else if (seenTitles.has(title) && spec.route !== '/404.html') {
      issues.push(`duplicate title with ${seenTitles.get(title)}`);
    } else {
      seenTitles.set(title, spec.route);
    }

    const description =
      doc.head.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '';
    if (!description) {
      issues.push('missing meta description in <head>');
    }

    const canonical =
      doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim() || '';
    if (!canonical) {
      issues.push('missing canonical in <head>');
    }

    const adsenseMeta =
      doc.head.querySelector('meta[name="google-adsense-account"]')?.getAttribute('content')?.trim() || '';
    if (adsenseMeta !== 'ca-pub-4495802176396975') {
      issues.push('missing or invalid meta[name="google-adsense-account"] in <head>');
    }

    const adsenseScript = doc.head.querySelector(
      'script[src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4495802176396975"]'
    );
    if (!adsenseScript || !adsenseScript.hasAttribute('async') || adsenseScript.getAttribute('crossorigin') !== 'anonymous') {
      issues.push('missing or invalid adsbygoogle.js script in <head>');
    }

    const h1Els = doc.querySelectorAll('h1');
    if (h1Els.length !== 1) {
      issues.push(`expected 1 <h1>, found ${h1Els.length}`);
    }
    const h1Text = h1Els[0]?.textContent?.trim() || '';

    const mainEl = doc.querySelector('main') || doc.body;
    const wordCount = extractVisibleWords(mainEl);
    if (wordCount < spec.minWords) {
      issues.push(`word count ${wordCount} < ${spec.minWords}`);
    }

    const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]');
    if (spec.requireJsonLd && ldScripts.length === 0) {
      issues.push('missing JSON-LD');
    }
    Array.from(ldScripts).forEach((scriptEl: Element, idx: number) => {
      try {
        JSON.parse(scriptEl.textContent || '');
      } catch {
        issues.push(`invalid JSON-LD #${idx + 1}`);
      }
    });

    const passed = issues.length === 0;
    if (!passed) {
      allPassed = false;
    }

    const statusText = passed ? 'PASS' : `FAIL (${issues.join('; ')})`;
    console.log(
      `| \`${spec.route}\` | ${title} | ${h1Text} | ${wordCount} | ${statusText} |`
    );
  }

  console.log('');
  if (!allPassed) {
    console.error('Prerender verification failed on one or more routes.');
    process.exit(1);
  }
  console.log(`Prerender verification passed for all ${ROUTES_TO_VERIFY.length} outputs.`);
}

verifyPrerender().catch((err) => {
  console.error('verify-prerender crashed:', err);
  process.exit(1);
});

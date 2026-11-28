import fs from 'node:fs/promises';
import path from 'node:path';
import { CANONICAL_ORIGIN, SITE_CONFIG, toCanonicalUrl } from '../src/config/site';
import { BLOG_POSTS } from '../src/data/blogPosts';

const EXPECTED_ROUTES = [
  '/',
  '/merge-pdf',
  '/split-pdf',
  '/compress-pdf',
  '/jpg-to-pdf',
  '/pdf-to-jpg',
  '/text-to-pdf',
  '/blog',
  ...BLOG_POSTS.map((post) => `/blog/${post.slug}`),
  '/about',
  '/contact',
  '/privacy-policy',
  '/terms-of-service',
  '/disclaimer',
  '/cookie-policy',
  '/editorial-policy',
  '/sitemap',
];

async function checkSitemap() {
  if (SITE_CONFIG.url !== 'https://www.ajnpdf.com' || CANONICAL_ORIGIN !== 'https://www.ajnpdf.com') {
    console.error(`Canonical site URL must be https://www.ajnpdf.com, got ${SITE_CONFIG.url}`);
    process.exit(1);
  }

  const publicSitemapPath = path.resolve(process.cwd(), 'public', 'sitemap.xml');
  const distSitemapPath = path.resolve(process.cwd(), 'dist', 'sitemap.xml');
  const xml = await fs.readFile(publicSitemapPath, 'utf-8');
  const distXml = await fs.readFile(distSitemapPath, 'utf-8');

  if (xml !== distXml) {
    console.error('Sitemap mismatch: dist/sitemap.xml does not match public/sitemap.xml');
    process.exit(1);
  }

  if (/https?:\/\/ajnpdf\.com/i.test(xml)) {
    console.error('Sitemap error: non-www ajnpdf.com URL found in sitemap.xml');
    process.exit(1);
  }

  const locMatches = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  const lastmodMatches = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1].trim());

  const nonWwwLocs = locMatches.filter((u) => !u.startsWith('https://www.ajnpdf.com/'));
  if (nonWwwLocs.length > 0) {
    console.error('Sitemap error: every <loc> must start with https://www.ajnpdf.com/:', nonWwwLocs);
    process.exit(1);
  }

  const expectedUrls = EXPECTED_ROUTES.map((route) => toCanonicalUrl(route));

  const missingInSitemap = expectedUrls.filter((u) => !locMatches.includes(u));
  const extraInSitemap = locMatches.filter((u) => !expectedUrls.includes(u));

  if (locMatches.some((u) => u.endsWith('/404') || u.endsWith('/404.html'))) {
    console.error('Sitemap error: 404 route must not be included in sitemap.xml');
    process.exit(1);
  }

  if (missingInSitemap.length > 0 || extraInSitemap.length > 0) {
    console.error('Sitemap mismatch detected!');
    if (missingInSitemap.length > 0) {
      console.error('Missing in sitemap.xml:', missingInSitemap);
    }
    if (extraInSitemap.length > 0) {
      console.error('Unexpected in sitemap.xml:', extraInSitemap);
    }
    process.exit(1);
  }

  const wrongLastmod = lastmodMatches.filter((d) => d !== SITE_CONFIG.lastUpdatedIso);
  if (lastmodMatches.length !== locMatches.length || wrongLastmod.length > 0) {
    console.error(
      `Sitemap lastmod error: expected all ${locMatches.length} URLs to have <lastmod>${SITE_CONFIG.lastUpdatedIso}</lastmod>.`
    );
    process.exit(1);
  }

  // Also check that every route in sitemap.xml was generated in dist/
  const distDir = path.resolve(process.cwd(), 'dist');
  for (const route of EXPECTED_ROUTES) {
    const htmlFile =
      route === '/'
        ? path.join(distDir, 'index.html')
        : path.join(distDir, route.replace(/^\//, ''), 'index.html');
    try {
      await fs.access(htmlFile);
    } catch {
      console.error(`Prerendered HTML file missing for sitemap route ${route}: ${htmlFile}`);
      process.exit(1);
    }
  }

  console.log(
    `Sitemap check passed: ${locMatches.length} canonical www URLs match all prerendered routes (all lastmod=${SITE_CONFIG.lastUpdatedIso}).`
  );
}

checkSitemap().catch((err) => {
  console.error('check-sitemap failed:', err);
  process.exit(1);
});

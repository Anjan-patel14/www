export const CANONICAL_ORIGIN = 'https://www.ajnpdf.com' as const;

export const SITE_CONFIG = {
  name: 'AJN PDF',
  tagline: 'Free Online PDF Tools',
  domain: 'www.ajnpdf.com',
  url: CANONICAL_ORIGIN,
  email: 'ajnpdf1@gmail.com',
  ownerName: 'Anjan Kumar',
  ownerLocation: 'India',
  lastUpdated: 'November 28, 2026',
  lastUpdatedIso: '2026-11-28',
  adsensePublisherId: 'ca-pub-4495802176396975',
  adsEnabled: false,
  useGoogleCmp: false,
  socialLinks: {
    instagram: 'https://www.instagram.com/ajnpdf.in/',
    youtube: 'https://www.youtube.com/@AJNPDF',
    facebook: '',
    linkedin: '',
  },
  maxFileSizeBytes: 100 * 1024 * 1024, // 100 MB
  maxFileSizeLabel: '100 MB',
} as const;

export function toCanonicalUrl(path = '/'): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === '/') {
    return `${CANONICAL_ORIGIN}/`;
  }
  const withoutOrigin = trimmed.replace(/^https?:\/\/(www\.)?ajnpdf\.com/i, '');
  const withoutQueryOrHash = withoutOrigin.split(/[?#]/)[0];
  const normalizedPath = `/${withoutQueryOrHash.replace(/^\/+/, '').replace(/\/+$/, '')}`;
  return normalizedPath === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${normalizedPath}`;
}

export interface ToolSummary {
  id: 'merge' | 'split' | 'compress' | 'jpg-to-pdf' | 'pdf-to-jpg' | 'text-to-pdf';
  name: string;
  shortName: string;
  path: string;
  description: string;
  actionLabel: string;
}

export const TOOLS_LIST: ToolSummary[] = [
  {
    id: 'merge',
    name: 'Merge PDF',
    shortName: 'Merge PDF',
    path: '/merge-pdf',
    description: 'Combine multiple PDF documents into a single ordered file in your browser.',
    actionLabel: 'Merge PDFs',
  },
  {
    id: 'split',
    name: 'Split PDF',
    shortName: 'Split PDF',
    path: '/split-pdf',
    description: 'Extract specific page ranges or split every page into separate PDFs.',
    actionLabel: 'Split PDF',
  },
  {
    id: 'compress',
    name: 'Compress PDF',
    shortName: 'Compress PDF',
    path: '/compress-pdf',
    description: 'Reduce PDF file size for email or portal uploads with custom size targets and best quality setup.',
    actionLabel: 'Compress PDF',
  },
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortName: 'JPG to PDF',
    path: '/jpg-to-pdf',
    description: 'Convert JPG, PNG, and WebP images into a cleanly formatted PDF.',
    actionLabel: 'Convert to PDF',
  },
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortName: 'PDF to JPG',
    path: '/pdf-to-jpg',
    description: 'Render every PDF page as a crisp 2x or 3x scale JPG image.',
    actionLabel: 'Convert to JPG',
  },
  {
    id: 'text-to-pdf',
    name: 'Text to PDF',
    shortName: 'Text to PDF',
    path: '/text-to-pdf',
    description: 'Convert typed or pasted plain text into a clean formatted PDF document.',
    actionLabel: 'Convert to PDF',
  },
];

export const NAV_LINKS = [
  { label: 'Home', path: '/' },
  { label: 'Blog', path: '/blog' },
  { label: 'About', path: '/about' },
  { label: 'Contact', path: '/contact' },
] as const;

export const TRUST_ITEMS = [
  'Files never leave your device',
  '100% free',
  'No signup',
  'Works on mobile',
] as const;

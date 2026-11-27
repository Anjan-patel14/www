import type { RouteRecord } from 'vite-react-ssg';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Layout } from './components/Layout';
import { BLOG_POSTS } from './data/blogPosts';

import HomePage from './pages/HomePage';
import MergePdfPage from './pages/MergePdfPage';
import SplitPdfPage from './pages/SplitPdfPage';
import CompressPdfPage from './pages/CompressPdfPage';
import JpgToPdfPage from './pages/JpgToPdfPage';
import PdfToJpgPage from './pages/PdfToJpgPage';
import TextToPdfPage from './pages/TextToPdfPage';
import BlogListPage from './pages/BlogListPage';
import BlogPostPage from './pages/BlogPostPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsPage from './pages/TermsPage';
import DisclaimerPage from './pages/DisclaimerPage';
import CookiePolicyPage from './pages/CookiePolicyPage';
import EditorialPolicyPage from './pages/EditorialPolicyPage';
import HtmlSitemapPage from './pages/HtmlSitemapPage';
import NotFoundPage from './pages/NotFoundPage';

export const STATIC_PRERENDER_ROUTES: string[] = [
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

export const routes: RouteRecord[] = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'merge-pdf', element: <MergePdfPage /> },
      { path: 'split-pdf', element: <SplitPdfPage /> },
      { path: 'compress-pdf', element: <CompressPdfPage /> },
      { path: 'jpg-to-pdf', element: <JpgToPdfPage /> },
      { path: 'pdf-to-jpg', element: <PdfToJpgPage /> },
      { path: 'text-to-pdf', element: <TextToPdfPage /> },
      { path: 'blog', element: <BlogListPage /> },
      {
        path: 'blog/:slug',
        element: <BlogPostPage />,
        getStaticPaths: () => BLOG_POSTS.map((post) => `blog/${post.slug}`),
      },
      { path: 'about', element: <AboutPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'privacy-policy', element: <PrivacyPolicyPage /> },
      { path: 'terms-of-service', element: <TermsPage /> },
      { path: 'disclaimer', element: <DisclaimerPage /> },
      { path: 'cookie-policy', element: <CookiePolicyPage /> },
      { path: 'editorial-policy', element: <EditorialPolicyPage /> },
      { path: 'sitemap', element: <HtmlSitemapPage /> },
      { path: '404', element: <NotFoundPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export default function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/merge-pdf" element={<MergePdfPage />} />
            <Route path="/split-pdf" element={<SplitPdfPage />} />
            <Route path="/compress-pdf" element={<CompressPdfPage />} />
            <Route path="/jpg-to-pdf" element={<JpgToPdfPage />} />
            <Route path="/pdf-to-jpg" element={<PdfToJpgPage />} />
            <Route path="/text-to-pdf" element={<TextToPdfPage />} />
            <Route path="/blog" element={<BlogListPage />} />
            <Route path="/blog/:slug" element={<BlogPostPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms-of-service" element={<TermsPage />} />
            <Route path="/disclaimer" element={<DisclaimerPage />} />
            <Route path="/cookie-policy" element={<CookiePolicyPage />} />
            <Route path="/editorial-policy" element={<EditorialPolicyPage />} />
            <Route path="/sitemap" element={<HtmlSitemapPage />} />
            <Route path="/404" element={<NotFoundPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </HelmetProvider>
  );
}

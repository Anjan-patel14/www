import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Disable x-powered-by header
app.disable('x-powered-by');

// Health check endpoint for Cloud Run and container probes
app.get(['/_health', '/healthz', '/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// Canonical apex-to-www 301 redirect
app.use((req, res, next) => {
  const host = (req.headers.host || '').toLowerCase().split(':')[0];
  if (host === 'ajnpdf.com') {
    return res.redirect(301, `https://www.ajnpdf.com${req.originalUrl}`);
  }
  next();
});

// Static assets with 1-year immutable caching
app.use(
  '/assets',
  express.static(path.join(DIST_DIR, 'assets'), {
    maxAge: '1y',
    immutable: true,
  })
);

// Serve other static files (ads.txt, robots.txt, sitemap.xml, images, etc.)
app.use(
  express.static(DIST_DIR, {
    maxAge: 0,
    redirect: false,
    setHeaders(res, filePath) {
      if (
        filePath.endsWith('.html') ||
        filePath.endsWith('.json') ||
        filePath.endsWith('.xml') ||
        filePath.endsWith('.txt')
      ) {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      }
    },
  })
);

// Clean URL router for prerendered SSG HTML files
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const cleanPath = req.path.replace(/^\//, '').replace(/\/$/, '');
  const candidateDirIndex = path.join(DIST_DIR, cleanPath, 'index.html');
  const candidateFileHtml = path.join(DIST_DIR, `${cleanPath}.html`);

  if (cleanPath && fs.existsSync(candidateDirIndex)) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    return res.sendFile(candidateDirIndex);
  }

  if (cleanPath && fs.existsSync(candidateFileHtml)) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    return res.sendFile(candidateFileHtml);
  }

  next();
});

// 404 handler: serve prerendered 404.html with status 404
app.use((_req, res) => {
  const custom404 = path.join(DIST_DIR, '404.html');
  res.status(404);
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  if (fs.existsSync(custom404)) {
    res.sendFile(custom404);
  } else {
    res.send('<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><h1>404 Not Found</h1></body></html>');
  }
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[AJN PDF] Production server listening on http://${HOST}:${PORT}`);
});

server.on('error', (err: any) => {
  if (err.code === 'EADDRINUSE' && PORT !== 3000) {
    console.warn(`[AJN PDF] Port ${PORT} already in use, falling back to port 3000...`);
    app.listen(3000, HOST, () => {
      console.log(`[AJN PDF] Production server listening on http://${HOST}:3000`);
    });
  } else {
    console.error('[AJN PDF] Server error:', err);
    process.exit(1);
  }
});

// Graceful shutdown handling for container deployments (SIGTERM, SIGINT)
const handleShutdown = (signal: string) => {
  console.log(`[AJN PDF] Received ${signal}, closing server gracefully...`);
  server.close(() => {
    console.log('[AJN PDF] HTTP server closed.');
    process.exit(0);
  });
  // Force close if open connections take too long
  setTimeout(() => {
    console.error('[AJN PDF] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

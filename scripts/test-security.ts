import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import bcrypt from 'bcryptjs';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];

async function runCheck(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || 'OK';
    results.push({ name, passed: true, detail });
    console.log(`  [PASS] ${name} — ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, detail: msg });
    console.error(`  [FAIL] ${name} — ${msg}`);
  }
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Could not bind ephemeral port'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(baseUrl: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/session`);
      if (res.status === 200) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}`);
}

function extractCookiePairs(setCookies: string[]): string {
  return setCookies
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

function getSetCookies(res: Response): string[] {
  const headersObj = res.headers as unknown as { getSetCookie?: () => string[] };
  if (typeof headersObj.getSetCookie === 'function') {
    return headersObj.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

async function walkFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

async function main() {
  const rootDir = process.cwd();
  const distDir = path.join(rootDir, 'dist');

  // Test token includes '@' to verify ajn@325-style secret segments and URL-encoded forms
  const testToken = `ajn@${crypto.randomBytes(6).toString('hex')}`;
  const testUsername = 'qa_admin_user';
  const testPassword = `T3st!Pass-${crypto.randomBytes(8).toString('hex')}`;
  const testPasswordHash = await bcrypt.hash(testPassword, 10);
  const testSessionSecret = crypto.randomBytes(32).toString('hex');

  console.log('\n=== AJN PDF Security, Privacy & Regression Verification ===\n');

  // 1. Static build & bundle leak checks
  await runCheck('Admin manifest generated outside dist/', async () => {
    const manifestPath = path.join(rootDir, 'server', 'admin-manifest.json');
    const raw = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(raw) as { js?: string; css?: string[] };
    const jsEntry = manifest.js || '';
    assert.ok(jsEntry.startsWith('/assets/admin-'), `Unexpected js entry: ${manifest.js}`);
    await fs.access(path.join(distDir, jsEntry.slice(1)));
    const cssList = Array.isArray(manifest.css) ? manifest.css : [];
    for (const cssPath of cssList) {
      assert.ok(cssPath.startsWith('/assets/admin-'), `Unexpected css entry: ${cssPath}`);
      await fs.access(path.join(distDir, cssPath.slice(1)));
    }
    return `${jsEntry}${cssList.length ? `, ${cssList.join(', ')}` : ''}`;
  });

  await runCheck('No admin HTML file prerendered inside dist/', async () => {
    const allDistFiles = await walkFiles(distDir);
    const adminHtml = allDistFiles.filter((f) => /admin.*\.html$/i.test(path.basename(f)));
    assert.equal(adminHtml.length, 0, `Found unexpected admin HTML files: ${adminHtml.join(', ')}`);
    return `${allDistFiles.length} dist files checked`;
  });

  await runCheck('sitemap.xml and robots.txt contain zero admin references', async () => {
    const sitemap = await fs.readFile(path.join(distDir, 'sitemap.xml'), 'utf-8');
    const robots = await fs.readFile(path.join(distDir, 'robots.txt'), 'utf-8');
    assert.ok(!/admin/i.test(sitemap), 'Found "admin" in sitemap.xml');
    assert.ok(!/admin/i.test(robots), 'Found "admin" in robots.txt');
    assert.ok(!sitemap.includes(testToken), 'Secret token appeared in sitemap.xml');
    assert.ok(!robots.includes(testToken), 'Secret token appeared in robots.txt');
    assert.ok(!sitemap.includes('ajn@325'), 'ajn@325 appeared in sitemap.xml');
    assert.ok(!robots.includes('ajn@325'), 'ajn@325 appeared in robots.txt');
    return 'Clean sitemap.xml & robots.txt';
  });

  await runCheck('Public JS/HTML bundles contain zero admin endpoints or secrets', async () => {
    const allDistFiles = await walkFiles(distDir);
    const publicFiles = allDistFiles.filter(
      (f) =>
        (f.endsWith('.js') || f.endsWith('.html')) &&
        !path.basename(f).startsWith('admin-')
    );
    const forbidden = [
      '/api/admin/',
      'ADMIN_PATH_TOKEN',
      'ADMIN_PASSWORD_HASH',
      'UPSTASH_REDIS_REST_TOKEN',
      'VERCEL_DEPLOY_HOOK_URL',
      'SESSION_SECRET',
      'ajn@325',
      testToken,
      testPassword,
    ];
    for (const file of publicFiles) {
      const text = await fs.readFile(file, 'utf-8');
      for (const needle of forbidden) {
        assert.ok(
          !text.includes(needle),
          `Found forbidden string "${needle}" in public file ${path.relative(rootDir, file)}`
        );
      }
    }
    return `${publicFiles.length} public HTML/JS files verified clean`;
  });

  // 2. Live HTTP server security tests
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tsxBin = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const serverProc = spawn(tsxBin, ['server.ts'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      ADMIN_PATH_TOKEN: testToken,
      ADMIN_USERNAME: testUsername,
      ADMIN_PASSWORD_HASH: testPasswordHash,
      SESSION_SECRET: testSessionSecret,
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
      VERCEL_DEPLOY_HOOK_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  serverProc.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  serverProc.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  try {
    await waitForServer(baseUrl);

    await runCheck('Public routes return 200 with canonical www URLs', async () => {
      const homeRes = await fetch(`${baseUrl}/`);
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.ok(homeHtml.includes('https://www.ajnpdf.com/'), 'Homepage missing canonical www');

      const mergeRes = await fetch(`${baseUrl}/merge-pdf`);
      assert.equal(mergeRes.status, 200);
      const mergeHtml = await mergeRes.text();
      assert.ok(mergeHtml.includes('https://www.ajnpdf.com/merge-pdf'));
      return 'GET / and GET /merge-pdf returned 200';
    });

    await runCheck('Unknown routes & /admin return HTTP 404 (not admin UI)', async () => {
      const badRes = await fetch(`${baseUrl}/this-page-does-not-exist-999`);
      assert.equal(badRes.status, 404);
      const badHtml = await badRes.text();
      assert.ok(!badHtml.includes('admin-root'), '404 leaked admin shell');

      const fakeAdminRes = await fetch(`${baseUrl}/admin`);
      assert.equal(fakeAdminRes.status, 404);
      const fakeAdminHtml = await fakeAdminRes.text();
      assert.ok(!fakeAdminHtml.includes('admin-root'), '/admin leaked admin shell');
      return '/admin and unknown path both returned 404';
    });

    await runCheck('Secret admin path (raw & %40-encoded) returns 200 + strict noindex headers & meta', async () => {
      for (const routePath of [`/${testToken}`, `/${encodeURIComponent(testToken)}`]) {
        const res = await fetch(`${baseUrl}${routePath}`);
        assert.equal(res.status, 200, `${routePath} returned ${res.status}`);
        assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
        assert.ok((res.headers.get('cache-control') || '').includes('no-store'));
        const html = await res.text();
        assert.ok(html.includes('<meta name="robots" content="noindex, nofollow, noarchive" />'));
        assert.ok(html.includes('id="admin-root"'));
      }
      return `Raw & encoded admin routes returned 200 with noindex`;
    });

    await runCheck('All protected /api/admin/* endpoints reject unauthenticated requests (401)', async () => {
      const endpoints = [
        '/api/admin/overview',
        '/api/admin/analytics',
        '/api/admin/pages',
        '/api/admin/tools',
        '/api/admin/posts',
        '/api/admin/settings',
      ];
      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep}`);
        assert.equal(res.status, 401, `${ep} returned ${res.status} instead of 401`);
        assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      }
      const deployUnauth = await fetch(`${baseUrl}/api/admin/deploy`, {
        method: 'POST',
        headers: { Origin: baseUrl },
      });
      assert.equal(deployUnauth.status, 401);
      return `${endpoints.length + 1} endpoints returned 401`;
    });

    await runCheck('POST /api/admin/login and /api/admin/firebase-login reject missing CSRF (403)', async () => {
      const res1 = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
        },
        body: JSON.stringify({ username: testUsername, password: testPassword }),
      });
      assert.equal(res1.status, 403);

      const res2 = await fetch(`${baseUrl}/api/admin/firebase-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
        },
        body: JSON.stringify({ idToken: 'fake.token.here' }),
      });
      assert.equal(res2.status, 403);
      return 'Missing CSRF returned 403 on both endpoints';
    });

    // Helper to get fresh pre-login CSRF cookie + token
    const getPreCsrf = async () => {
      const res = await fetch(`${baseUrl}/api/admin/session`);
      assert.equal(res.status, 200);
      const data = (await res.json()) as { csrfToken: string; authenticated: boolean };
      assert.equal(data.authenticated, false);
      assert.ok(data.csrfToken);
      return {
        csrfToken: data.csrfToken,
        cookieHeader: extractCookiePairs(getSetCookies(res)),
      };
    };

    await runCheck('Spoofed Firebase ID token is rejected (401)', async () => {
      const pre = await getPreCsrf();
      const res = await fetch(`${baseUrl}/api/admin/firebase-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: pre.cookieHeader,
          'X-CSRF-Token': pre.csrfToken,
          'X-Forwarded-For': '198.51.100.9',
        },
        body: JSON.stringify({ idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.invalidsig' }),
      });
      assert.equal(res.status, 401);
      return 'Spoofed Firebase ID token rejected with 401';
    });

    await runCheck('Wrong password returns generic 401 without disclosing account details', async () => {
      const pre = await getPreCsrf();
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: pre.cookieHeader,
          'X-CSRF-Token': pre.csrfToken,
          'X-Forwarded-For': '198.51.100.10',
        },
        body: JSON.stringify({ username: testUsername, password: 'wrong-password-123' }),
      });
      assert.equal(res.status, 401);
      const body = (await res.json()) as { error?: string };
      assert.equal(body.error, 'Invalid credentials.');
      return 'Returned 401 "Invalid credentials."';
    });

    let sessionCookie = '';
    let sessionCsrf = '';

    await runCheck('Valid login sets HttpOnly + SameSite=Strict + 2h cookie & session CSRF', async () => {
      const pre = await getPreCsrf();
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: pre.cookieHeader,
          'X-CSRF-Token': pre.csrfToken,
          'X-Forwarded-For': '198.51.100.11',
        },
        body: JSON.stringify({ username: testUsername, password: testPassword }),
      });
      assert.equal(res.status, 200);
      const setCookies = getSetCookies(res);
      const authCookie = setCookies.find((c) => c.startsWith('ajn_admin_sid='));
      assert.ok(authCookie, 'Missing ajn_admin_sid Set-Cookie');
      assert.ok(/HttpOnly/i.test(authCookie), 'Missing HttpOnly flag');
      assert.ok(/SameSite=Strict/i.test(authCookie), 'Missing SameSite=Strict flag');
      assert.ok(/Max-Age=7200/i.test(authCookie), 'Missing 2-hour Max-Age=7200');
      const data = (await res.json()) as { authenticated: boolean; csrfToken: string; username: string };
      assert.equal(data.authenticated, true);
      assert.equal(data.username, testUsername);
      assert.ok(data.csrfToken);
      sessionCookie = authCookie.split(';')[0];
      sessionCsrf = data.csrfToken;
      return 'HttpOnly, SameSite=Strict, Max-Age=7200 verified';
    });

    await runCheck('Authenticated admin endpoints succeed & report honest empty analytics (zero fake data)', async () => {
      const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(overviewRes.status, 200);
      const overview = (await overviewRes.json()) as {
        hasAnalyticsData: boolean;
        metrics: { totalPageViews: number; totalPdfToolRuns: number; blogPostsPublished: number };
      };
      assert.equal(overview.hasAnalyticsData, false);
      assert.equal(overview.metrics.totalPageViews, 0);
      assert.equal(overview.metrics.totalPdfToolRuns, 0);
      assert.ok(overview.metrics.blogPostsPublished >= 11);

      for (const ep of [
        '/api/admin/analytics',
        '/api/admin/pages',
        '/api/admin/tools',
        '/api/admin/posts',
        '/api/admin/settings',
      ]) {
        const res = await fetch(`${baseUrl}${ep}`, { headers: { Cookie: sessionCookie } });
        assert.equal(res.status, 200, `${ep} returned ${res.status}`);
      }
      return 'All 6 authenticated endpoints returned 200 with truthful metrics';
    });

    await runCheck('Authenticated mutations without CSRF token are rejected (403)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/deploy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: sessionCookie,
        },
        body: JSON.stringify({ summary: 'Unauthorized CSRF Test' }),
      });
      assert.equal(res.status, 403);
      return 'POST /api/admin/deploy without X-CSRF-Token returned 403';
    });

    await runCheck('Authenticated deploy hook with CSRF returns honest unconfigured status (200)', async () => {
      const res = await fetch(`${baseUrl}/api/admin/deploy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: sessionCookie,
          'X-CSRF-Token': sessionCsrf,
        },
        body: JSON.stringify({ summary: 'Security verification test' }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as { deploy?: { triggered?: boolean } };
      assert.equal(data.deploy?.triggered, false);
      return 'Deploy hook endpoint verified';
    });

    await runCheck('Logout revokes session server-side so replayed cookie returns 401', async () => {
      const logoutRes = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: {
          Origin: baseUrl,
          Cookie: sessionCookie,
          'X-CSRF-Token': sessionCsrf,
        },
      });
      assert.equal(logoutRes.status, 200);

      const replayRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(replayRes.status, 401);
      return 'Replayed post-logout session cookie rejected with 401';
    });

    await runCheck('Brute-force rate limiting triggers HTTP 429 lockout after 5 failed attempts', async () => {
      const pre = await getPreCsrf();
      let got429 = false;
      let retryAfter = '';
      for (let i = 1; i <= 6; i++) {
        const res = await fetch(`${baseUrl}/api/admin/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            Cookie: pre.cookieHeader,
            'X-CSRF-Token': pre.csrfToken,
            'X-Forwarded-For': '198.51.100.77',
          },
          body: JSON.stringify({ username: testUsername, password: `bad-attempt-${i}` }),
        });
        if (res.status === 429) {
          got429 = true;
          retryAfter = res.headers.get('retry-after') || '';
          break;
        }
        assert.equal(res.status, 401, `Attempt ${i} expected 401 or 429, got ${res.status}`);
      }
      assert.ok(got429, 'Expected 429 lockout after 5 failed login attempts');
      return `Lockout triggered with HTTP 429 (Retry-After: ${retryAfter}s)`;
    });

    await runCheck('AI Studio iframe / Cloud Run proxy sets SameSite=None; Secure; Partitioned & succeeds without pre-CSRF cookie', async () => {
      const previewOrigin = 'https://ais-dev-test.asia-southeast1.run.app';
      const preRes = await fetch(`${baseUrl}/api/admin/session`, {
        headers: {
          'X-Forwarded-Proto': 'https',
          'Sec-Fetch-Dest': 'iframe',
          'Sec-Fetch-Site': 'same-origin',
          Referer: `${previewOrigin}/${testToken}`,
        },
      });
      assert.equal(preRes.status, 200);
      const setCookies = getSetCookies(preRes);
      const preCookie = setCookies.find((c) => c.startsWith('ajn_admin_csrf='));
      assert.ok(preCookie, 'Missing pre-CSRF Set-Cookie');
      assert.ok(/SameSite=None/i.test(preCookie), `Expected SameSite=None in ${preCookie}`);
      assert.ok(/Secure/i.test(preCookie), `Expected Secure in ${preCookie}`);
      assert.ok(/Partitioned/i.test(preCookie), `Expected Partitioned in ${preCookie}`);
      const preJson = (await preRes.json()) as { csrfToken: string };
      assert.ok(preJson.csrfToken);

      // Simulate strict iframe omitting Cookie header on POST while Host is rewritten to 127.0.0.1
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          Origin: previewOrigin,
          Referer: `${previewOrigin}/${testToken}`,
          'Sec-Fetch-Dest': 'iframe',
          'Sec-Fetch-Site': 'same-origin',
          'X-Requested-With': 'AJN-Admin',
          'X-CSRF-Token': preJson.csrfToken,
          'X-Forwarded-For': '198.51.100.88',
        },
        body: JSON.stringify({ username: testUsername, password: testPassword }),
      });
      assert.equal(loginRes.status, 200, `Iframe proxy login returned ${loginRes.status}`);
      const loginCookies = getSetCookies(loginRes);
      const sidCookie = loginCookies.find((c) => c.startsWith('ajn_admin_sid='));
      assert.ok(sidCookie, 'Missing session Set-Cookie on iframe login');
      assert.ok(/SameSite=None/i.test(sidCookie) && /Partitioned/i.test(sidCookie));

      // True cross-site request MUST still be rejected with 403
      const evilRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          Origin: 'https://evil.example',
          'Sec-Fetch-Site': 'cross-site',
          'X-Requested-With': 'AJN-Admin',
          'X-CSRF-Token': preJson.csrfToken,
          'X-Forwarded-For': '198.51.100.89',
        },
        body: JSON.stringify({ username: testUsername, password: testPassword }),
      });
      assert.equal(evilRes.status, 403, `Cross-site request returned ${evilRes.status} instead of 403`);

      return 'Iframe Partitioned cookies, proxy Origin fallback, and cross-site 403 verified';
    });

    await runCheck('POST /api/track validates allowlists, rejects admin/invalid data, ignores bots', async () => {
      const okPage = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ type: 'pageview', path: '/merge-pdf' }),
      });
      assert.equal(okPage.status, 202);

      const okTool = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ type: 'tool_run', tool: 'compress-pdf', files: 1, pages: 4 }),
      });
      assert.equal(okTool.status, 202);

      const badAdminTrack = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ type: 'pageview', path: `/${testToken}` }),
      });
      assert.equal(badAdminTrack.status, 400);

      const badTool = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ type: 'tool_run', tool: 'evil-tool', files: 1, pages: 1 }),
      });
      assert.equal(badTool.status, 400);

      const badCounts = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ type: 'tool_run', tool: 'merge-pdf', files: -5, pages: 999999 }),
      });
      assert.equal(badCounts.status, 400);

      const botRes = await fetch(`${baseUrl}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
        body: JSON.stringify({ type: 'pageview', path: '/' }),
      });
      assert.equal(botRes.status, 204);

      return 'Valid events 202, invalid/admin rejected 400, bot ignored 204';
    });
  } finally {
    serverProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 200));
    if (serverProc.exitCode === null) {
      serverProc.kill('SIGKILL');
    }
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} security checks passed.\n`);
  if (failed.length > 0) {
    if (serverLogs.trim()) {
      console.error('Server logs:\n', serverLogs);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Security verification suite crashed:', err);
  process.exit(1);
});

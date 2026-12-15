import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_BASE_URL,
  RewuuApi,
  RewuuApiError,
  conversationTitle,
  formStatusLabel,
  latestCustomerMessage,
  safeRewuuUrl,
} from '../app/api.js';
import { scanDirectory } from '../scripts/wording-scan.mjs';

const execFileAsync = promisify(execFile);
const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(body);
    },
  };
}

describe('app/api.js', () => {
  it('uses https://rewuu.com/api/rest/v1 as default base URL', () => {
    assert.equal(DEFAULT_BASE_URL, 'https://rewuu.com/api/rest/v1');
  });

  it('sends Bearer authorization header on me()', async () => {
    const { fn, calls } = mockFetch(() => jsonResponse({ business: { name: 'Acme' }, scopes: ['forms:read'] }));
    const api = new RewuuApi('  rwu_test_123  ', { fetch: fn });
    const result = await api.me();

    assert.equal(result.business.name, 'Acme');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://rewuu.com/api/rest/v1/me');
    assert.equal(calls[0].init.method, 'GET');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer rwu_test_123');
  });

  it('lists forms with query parameters and normalizes page shape', async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({ data: [{ id: 'f1', name: 'Onboarding', status: 'active' }], next_cursor: 'c2' })
    );
    const api = new RewuuApi('rwu_test_123', { fetch: fn });
    const page = await api.listForms({ limit: 25, cursor: 'c1' });

    assert.equal(page.data.length, 1);
    assert.equal(page.next_cursor, 'c2');
    assert.equal(calls[0].url, 'https://rewuu.com/api/rest/v1/forms?limit=25&cursor=c1');
  });

  it('creates a form with Idempotency-Key header', async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({ id: 'f2', name: 'Deal check-in', share_url: 'https://rewuu.com/f/abc' }, 201)
    );
    const api = new RewuuApi('rwu_test_123', { fetch: fn });
    const created = await api.createForm(
      { name: 'Deal check-in', purpose: 'Gather onboarding context' },
      { idempotencyKey: 'idem-123' }
    );

    assert.equal(created.id, 'f2');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Idempotency-Key'], 'idem-123');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      name: 'Deal check-in',
      purpose: 'Gather onboarding context',
    });
  });

  it('lists conversations with form_id filter', async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({
        data: [
          {
            id: 'conv1',
            customer: { name: 'Priya' },
            messages: [{ from: 'customer', text: 'Setup was fast.' }],
          },
        ],
      })
    );
    const api = new RewuuApi('rwu_test_123', { fetch: fn });
    const page = await api.listConversations({ formId: 'f1', limit: 15 });

    assert.equal(calls[0].url, 'https://rewuu.com/api/rest/v1/conversations?form_id=f1&limit=15');
    assert.equal(conversationTitle(page.data[0]), 'Priya');
    assert.equal(latestCustomerMessage(page.data[0]), 'Setup was fast.');
    assert.equal(formStatusLabel('active'), 'Active');
  });

  it('throws RewuuApiError for missing key, API errors, and network failures', async () => {
    const missing = new RewuuApi('');
    await assert.rejects(
      () => missing.me(),
      (err) => err instanceof RewuuApiError && err.code === 'missing_key'
    );

    const { fn: errFetch } = mockFetch(() =>
      jsonResponse({ error: { code: 'invalid_key', message: 'Bad key' } }, 401)
    );
    const unauthorized = new RewuuApi('rwu_bad', { fetch: errFetch });
    await assert.rejects(
      () => unauthorized.me(),
      (err) => err instanceof RewuuApiError && err.code === 'invalid_key' && err.status === 401 && err.message === 'Bad key'
    );

    const netFail = new RewuuApi('rwu_ok', {
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await assert.rejects(
      () => netFail.me(),
      (err) => err instanceof RewuuApiError && err.code === 'network_error'
    );
  });

  it('enforces strict https://rewuu.com URL allowlist', () => {
    assert.equal(safeRewuuUrl('https://rewuu.com/f/demo'), 'https://rewuu.com/f/demo');
    assert.equal(safeRewuuUrl('https://rewuu.com/dashboard/private-feedback'), 'https://rewuu.com/dashboard/private-feedback');
    assert.equal(safeRewuuUrl('http://rewuu.com/f/demo'), null);
    assert.equal(safeRewuuUrl('https://sub.rewuu.com/f/demo'), null);
    assert.equal(safeRewuuUrl('https://evil.example/f/demo'), null);
    assert.equal(safeRewuuUrl('https://user:pass@rewuu.com/f/demo'), null);
    assert.equal(safeRewuuUrl('javascript:alert(1)'), null);
    assert.equal(safeRewuuUrl(''), null);
  });
});

describe('plugin-manifest.json', () => {
  it('declares CRM service, en locale, widget path, and rewuu.com whitelist', async () => {
    const raw = await readFile(join(ROOT_DIR, 'plugin-manifest.json'), 'utf8');
    const manifest = JSON.parse(raw);

    assert.equal(manifest.service, 'CRM');
    assert.ok(Array.isArray(manifest.locale) && manifest.locale.includes('en'));
    assert.ok(Array.isArray(manifest.modules?.widgets) && manifest.modules.widgets.length > 0);
    assert.ok(manifest.modules.widgets.some((w) => typeof w.url === 'string' && w.url.includes('app/widget.html')));
    assert.ok(Array.isArray(manifest.whiteListedDomains) && manifest.whiteListedDomains.includes('https://rewuu.com'));
  });
});

describe('app/widget.html', () => {
  it('loads Zoho Embedded App SDK, module script, stylesheet, and has no inline scripts', async () => {
    const html = await readFile(join(ROOT_DIR, 'app/widget.html'), 'utf8');

    assert.ok(html.includes('https://live.zwidgets.com/js-sdk/1.2/ZohoEmbededAppSDK.min.js'));
    assert.ok(html.includes('<script type="module" src="./widget.js"></script>'));
    assert.ok(html.includes('<link rel="stylesheet" href="./widget.css" />'));
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.equal(inlineScripts.length, 0);
  });
});

describe('dist/rewuu-zoho-crm-widget-1.0.0.zip', () => {
  it('contains plugin-manifest.json and app/ widget assets', async () => {
    const zipPath = join(ROOT_DIR, 'dist/rewuu-zoho-crm-widget-1.0.0.zip');
    const info = await stat(zipPath);
    assert.ok(info.size > 0);

    const { stdout } = await execFileAsync('unzip', ['-Z1', zipPath]);
    const entries = stdout.trim().split('\n');

    for (const required of [
      'plugin-manifest.json',
      'app/widget.html',
      'app/widget.css',
      'app/widget.js',
      'app/api.js',
    ]) {
      assert.ok(entries.includes(required), `Missing ${required} in zip`);
    }
  });
});

describe('wording compliance', () => {
  it('has zero banned phrases and includes all required canonical terms', async () => {
    const findings = await scanDirectory(ROOT_DIR);
    assert.deepEqual(findings, []);
  });
});

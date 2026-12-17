import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const versionCheck = require('../src/shared/version-check.js');

test('versionCheck normalizes tags and compares SemVer numerically', () => {
  assert.equal(versionCheck.normalizeVersion('v0.5.0'), '0.5.0');
  assert.equal(versionCheck.normalizeVersion(' V1.12.3-beta.1 '), '1.12.3');
  assert.equal(versionCheck.normalizeVersion('not-a-version'), null);

  assert.equal(versionCheck.compareSemver('0.10.0', '0.5.0'), 1);
  assert.equal(versionCheck.compareSemver('v0.5.1', '0.5.0'), 1);
  assert.equal(versionCheck.compareSemver('v0.5.0', '0.5.0'), 0);
  assert.equal(versionCheck.compareSemver('0.4.1', '0.5.0'), -1);
  assert.equal(versionCheck.compareSemver('bad', '0.5.0'), 0);
});

test('versionCheck honors 24h local cache and bypasses cache when force=true', async () => {
  const now = 1_797_600_000_000;
  let stored = {
    latestVersion: '0.6.0',
    source: 'release',
    releaseUrl: 'https://github.com/016/x-plus/releases/tag/v0.6.0',
    checkedAt: now - 3600_000 // 1h ago (< 24h)
  };
  let fetchCalls = 0;
  const mockFetch = async () => {
    fetchCalls++;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          tag_name: 'v0.6.1',
          html_url: 'https://github.com/016/x-plus/releases/tag/v0.6.1',
          published_at: '2026-12-18T00:00:00Z'
        };
      }
    };
  };

  // Fresh cache hit -> zero network calls
  const cachedRes = await versionCheck.checkForUpdates({
    currentVersion: '0.5.0',
    force: false,
    nowMs: now,
    storageGet: async () => stored,
    storageSet: async (rec) => { stored = rec; },
    fetchImpl: mockFetch
  });
  assert.equal(fetchCalls, 0);
  assert.equal(cachedRes.ok, true);
  assert.equal(cachedRes.fromCache, true);
  assert.equal(cachedRes.hasUpdate, true);
  assert.equal(cachedRes.latestVersion, '0.6.0');

  // Force check -> bypasses cache and updates stored cache
  const forcedRes = await versionCheck.checkForUpdates({
    currentVersion: '0.5.0',
    force: true,
    nowMs: now,
    storageGet: async () => stored,
    storageSet: async (rec) => { stored = rec; },
    fetchImpl: mockFetch
  });
  assert.equal(fetchCalls, 1);
  assert.equal(forcedRes.ok, true);
  assert.equal(forcedRes.fromCache, false);
  assert.equal(forcedRes.latestVersion, '0.6.1');
  assert.equal(stored.latestVersion, '0.6.1');
});

test('versionCheck falls back to raw main/manifest.json when GitHub Releases returns 404', async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    if (url.includes('/releases/latest')) {
      return { ok: false, status: 404, async json() { return { message: 'Not Found' }; } };
    }
    return { ok: true, status: 200, async json() { return { version: '0.5.2' }; } };
  };

  const res = await versionCheck.checkForUpdates({
    currentVersion: '0.5.0',
    force: true,
    fetchImpl: mockFetch
  });

  assert.equal(seenUrls.length, 2);
  assert.ok(seenUrls[0].includes('api.github.com/repos/016/x-plus/releases/latest'));
  assert.ok(seenUrls[1].includes('raw.githubusercontent.com/016/x-plus/main/manifest.json'));
  assert.equal(res.ok, true);
  assert.equal(res.source, 'manifest');
  assert.equal(res.latestVersion, '0.5.2');
  assert.equal(res.hasUpdate, true);
});

test('versionCheck handles network failures gracefully and formats relative age', async () => {
  const res = await versionCheck.checkForUpdates({
    currentVersion: '0.5.0',
    force: true,
    fetchImpl: async () => { throw new Error('offline'); }
  });
  assert.equal(res.ok, false);
  assert.equal(res.hasUpdate, false);

  assert.equal(versionCheck.formatRelativeAge(15_000, 'en'), null);
  assert.equal(versionCheck.formatRelativeAge(5 * 60_000, 'en'), '5m');
  assert.equal(versionCheck.formatRelativeAge(5 * 60_000, 'zh'), '5 分钟');
  assert.equal(versionCheck.formatRelativeAge(3 * 3600_000, 'zh'), '3 小时');
});

test('popup.html wires all 4 tabs, every data-i18n key, every config toggle, and official links', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/popup/popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT, 'src/popup/popup.js'), 'utf8');
  const vcJs = fs.readFileSync(path.join(ROOT, 'src/shared/version-check.js'), 'utf8');

  // 1. All 4 tabs and panels exist
  for (const tab of ['metrics', 'experience', 'data', 'about']) {
    assert.ok(html.includes(`data-tab="${tab}"`), `Missing tab button: ${tab}`);
    assert.ok(html.includes(`data-panel="${tab}"`), `Missing tab panel: ${tab}`);
  }

  // 2. Every data-i18n key exists in both EN and ZH dictionaries
  for (const match of html.matchAll(/data-i18n="([^"]+)"/g)) {
    const key = match[1];
    assert.ok(
      Object.prototype.hasOwnProperty.call(i18n.MESSAGES.en, key),
      `Missing EN i18n key referenced by popup.html: ${key}`
    );
    assert.ok(
      Object.prototype.hasOwnProperty.call(i18n.MESSAGES.zh, key),
      `Missing ZH i18n key referenced by popup.html: ${key}`
    );
  }

  // 3. Every DEFAULT_CONFIG key (except language toggle button) is bound in popup.html
  for (const key of Object.keys(constants.DEFAULT_CONFIG)) {
    if (key === 'language') continue;
    assert.ok(html.includes(`data-k="${key}"`), `Missing popup control for config key: ${key}`);
  }

  // 4. Official links appear cleanly (both About cards and Footer)
  for (const url of [
    'https://github.com/016/x-plus/issues',
    'https://x.com/DPIT_HQ',
    'https://dpit.lib00.com',
    'https://github.com/016/x-plus'
  ]) {
    assert.ok(html.includes(`href="${url}"`), `Missing official link in popup.html: ${url}`);
  }

  // 5. Trusted Types / zero innerHTML safety
  assert.equal(/\.\s*innerHTML\b|outerHTML\b|insertAdjacentHTML\b/.test(popupJs), false);
  assert.equal(/\.\s*innerHTML\b|outerHTML\b|insertAdjacentHTML\b/.test(vcJs), false);
});

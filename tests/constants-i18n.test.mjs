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

test('DEFAULT_CONFIG matches restrained native defaults', () => {
  const d = constants.DEFAULT_CONFIG;
  assert.equal(d.enabled, true);
  assert.equal(d.language, 'auto');
  assert.equal(d.showViews, true);
  assert.equal(d.viewsLayout, 'equal');
  assert.equal(d.showBookmarks, true);
  assert.equal(d.hideZeroBookmarks, true);
  assert.equal(d.showEngagementRate, false);
  assert.equal(d.showSignals, true);
  assert.equal(d.showQuoteSplit, true);
  assert.equal(d.showCopyMarkdown, true);
  assert.equal(d.showMediaDownload, true);
  assert.equal(d.showExactTime, false);
  assert.equal(d.replaceRelativeTime, true);
  assert.equal(d.showAuthorBadge, false);
  assert.equal(d.showSource, true);
  assert.equal(d.showFlags, true);
  assert.equal(d.collapseAds, false);
  assert.equal(d.hideGrokButton, false);
  assert.equal(d.enableTrafficMonitor, true);
  assert.equal(d.trafficAnchorMinutes, 60);
  assert.equal(d.trafficRetentionHours, 48);
  assert.deepEqual(constants.TRAFFIC_ANCHOR_OPTIONS, [30, 60, 90, 120]);
  assert.deepEqual(constants.TRAFFIC_RETENTION_OPTIONS, [24, 48, 72, 168, 336, 672]);
});

test('sanitizeConfig keeps valid fields and rejects invalid values', () => {
  const cfg = constants.sanitizeConfig({
    enabled: false,
    language: 'zh',
    viewsLayout: 'left',
    showEngagementRate: true,
    hideZeroBookmarks: false,
    showViews: 'not-a-bool'
  });
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.language, 'zh');
  assert.equal(cfg.viewsLayout, 'left');
  assert.equal(cfg.showEngagementRate, true);
  assert.equal(cfg.hideZeroBookmarks, false);
  assert.equal(cfg.showViews, true); // fallback to default

  const badEnum = constants.sanitizeConfig({
    viewsLayout: 'invalid',
    language: 'fr',
    trafficAnchorMinutes: 45,
    trafficRetentionHours: 999
  });
  assert.equal(badEnum.viewsLayout, 'equal');
  assert.equal(badEnum.language, 'auto');
  assert.equal(badEnum.trafficAnchorMinutes, 60);
  assert.equal(badEnum.trafficRetentionHours, 48);

  const validAnchor = constants.sanitizeConfig({ trafficAnchorMinutes: 90, trafficRetentionHours: 672 });
  assert.equal(validAnchor.trafficAnchorMinutes, 90);
  assert.equal(validAnchor.trafficRetentionHours, 672);
});

test('i18n resolves languages and interpolates placeholders', () => {
  assert.equal(i18n.resolveLanguage('en', 'zh-CN'), 'en');
  assert.equal(i18n.resolveLanguage('zh', 'en-US'), 'zh');
  assert.equal(i18n.resolveLanguage('auto', 'zh-CN'), 'zh');
  assert.equal(i18n.resolveLanguage('auto', 'zh-TW'), 'zh');
  assert.equal(i18n.resolveLanguage('auto', 'en-US'), 'en');

  assert.equal(
    i18n.t('en', 'statusMetrics', { tweets: 12, users: 4 }),
    '12 posts · 4 authors cached'
  );
  assert.equal(
    i18n.t('zh', 'editedTitle', { count: 2 }),
    '已编辑 2 次'
  );
});

test('manifest.json references valid files, minimal permissions, and valid locale keys', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, constants.VERSION);
  assert.deepEqual(manifest.permissions, ['storage']);

  // Verify icons and popup exist
  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(ROOT, iconPath)), `Missing icon: ${iconPath}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, manifest.action.default_popup)), 'Missing popup html');

  // Verify all content scripts exist and ISOLATED/MAIN do not share JS files (Chromium #324096753)
  const isolatedFiles = new Set();
  const mainFiles = new Set();
  for (const cs of manifest.content_scripts) {
    for (const jsPath of cs.js) {
      assert.ok(fs.existsSync(path.join(ROOT, jsPath)), `Missing content script: ${jsPath}`);
      if (cs.world === 'MAIN') mainFiles.add(jsPath);
      else isolatedFiles.add(jsPath);
    }
  }
  for (const file of isolatedFiles) {
    assert.equal(
      mainFiles.has(file),
      false,
      `Content script ${file} must not be shared across ISOLATED and MAIN worlds (Chromium #324096753)`
    );
  }

  // Verify bridge.js inline constants stay aligned with src/shared/constants.js
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'src/content/bridge.js'), 'utf8');
  assert.ok(bridgeSrc.includes(`'${constants.STORAGE_KEY}'`), 'bridge.js STORAGE_KEY mismatch');
  assert.ok(bridgeSrc.includes(`'${constants.CONFIG_ATTR}'`), 'bridge.js CONFIG_ATTR mismatch');
  assert.ok(bridgeSrc.includes(`'${constants.CONFIG_EVENT}'`), 'bridge.js CONFIG_EVENT mismatch');
  assert.ok(bridgeSrc.includes(`'${constants.RPC_MAGIC}'`), 'bridge.js RPC_MAGIC mismatch');
  for (const key of Object.keys(constants.DEFAULT_CONFIG)) {
    assert.ok(bridgeSrc.includes(`${key}:`), `bridge.js missing DEFAULT_CONFIG key: ${key}`);
  }

  // Verify every data-k control in popup.html maps to a real DEFAULT_CONFIG key
  const popupHtml = fs.readFileSync(path.join(ROOT, 'src/popup/popup.html'), 'utf8');
  for (const match of popupHtml.matchAll(/data-k="([^"]+)"/g)) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(constants.DEFAULT_CONFIG, match[1]),
      `popup.html references unknown config key: ${match[1]}`
    );
  }

  // Verify __MSG_*__ keys exist in both en and zh_CN locales
  const enMsgs = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/en/messages.json'), 'utf8'));
  const zhMsgs = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/zh_CN/messages.json'), 'utf8'));
  for (const field of [manifest.name, manifest.description, manifest.action.default_title]) {
    const m = field.match(/^__MSG_(.+)__$/);
    assert.ok(m, `Expected __MSG_*__ placeholder, got: ${field}`);
    assert.ok(enMsgs[m[1]]?.message, `Missing EN locale key: ${m[1]}`);
    assert.ok(zhMsgs[m[1]]?.message, `Missing ZH locale key: ${m[1]}`);
  }
});

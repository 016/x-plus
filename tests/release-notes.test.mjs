import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCommit,
  findPreviousTag,
  parseLogLines,
  stripSignature,
  formatReleaseNotes
} from '../scripts/release-notes.mjs';

test('release-notes classifies conventional commits into expected groups', () => {
  assert.equal(classifyCommit('feat(v0.6.0): add thread export'), 'features');
  assert.equal(classifyCommit('feat!: breaking change'), 'features');
  assert.equal(classifyCommit('fix(v0.5.1): handle empty tag'), 'fixes');
  assert.equal(classifyCommit('style(icons): tighten outline'), 'improvements');
  assert.equal(classifyCommit('perf: reduce DOM queries'), 'improvements');
  assert.equal(classifyCommit('refactor(core): split helper'), 'improvements');
  assert.equal(classifyCommit('ci: upgrade checkout to v6'), 'maintenance');
  assert.equal(classifyCommit('docs: update install guide'), 'maintenance');
  assert.equal(classifyCommit('misc unprefixed commit'), 'maintenance');
});

test('release-notes picks previous semver tag and ignores current or non-semver tags', () => {
  assert.equal(findPreviousTag('v0.5.1', ['v0.5.1', 'draft-tag', 'v0.5.0', 'v0.4.1']), 'v0.5.0');
  assert.equal(findPreviousTag('v0.5.0', ['v0.5.0']), null);
  assert.equal(findPreviousTag('v0.5.0', []), null);
});

test('release-notes formats grouped bilingual markdown with annotated highlights and compare URL', () => {
  const commits = parseLogLines([
    'a1b2c3d\tfeat(popup): add shortcut hint',
    'b2c3d4e\tfix(views): align zero width',
    'c3d4e5f\tstyle(icons): sharpen plus stroke',
    'd4e5f6a\tci: auto-generate release notes'
  ].join('\n'));

  const md = formatReleaseNotes({
    tag: 'v0.5.1',
    prevTag: 'v0.5.0',
    commits,
    tagMessage: 'Test release highlights\n-----BEGIN PGP SIGNATURE-----\nabc\n-----END PGP SIGNATURE-----',
    repo: '016/x-plus'
  });

  assert.ok(md.includes('x-plus-v0.5.1.zip'));
  assert.ok(md.includes('### Highlights / 更新亮点'));
  assert.ok(md.includes('Test release highlights'));
  assert.equal(md.includes('PGP SIGNATURE'), false);
  assert.ok(md.includes('#### Features / 新增功能'));
  assert.ok(md.includes('- `a1b2c3d` feat(popup): add shortcut hint'));
  assert.ok(md.includes('#### Fixes / 问题修复'));
  assert.ok(md.includes('#### Improvements / 体验与优化'));
  assert.ok(md.includes('#### Docs, CI & Maintenance / 文档与维护'));
  assert.ok(md.includes('https://github.com/016/x-plus/compare/v0.5.0...v0.5.1'));
});

test('release-notes falls back to commits link for initial release and omits empty groups', () => {
  const md = formatReleaseNotes({
    tag: 'v0.5.0',
    prevTag: null,
    commits: [{ sha: 'c753d0a', subject: 'docs(v0.5.0): update README' }],
    tagMessage: 'v0.5.0'
  });

  assert.equal(md.includes('### Highlights / 更新亮点'), false);
  assert.equal(md.includes('#### Features / 新增功能'), false);
  assert.ok(md.includes('#### Docs, CI & Maintenance / 文档与维护'));
  assert.ok(md.includes('https://github.com/016/x-plus/commits/v0.5.0'));
  assert.equal(stripSignature('hello\r\nworld  '), 'hello\nworld');
});

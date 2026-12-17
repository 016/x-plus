#!/usr/bin/env node
/**
 * Generate structured bilingual GitHub Release Notes from Git commit history
 * (and optional Annotated Tag message) with zero external dependencies.
 *
 * Usage:
 *   node scripts/release-notes.mjs v0.5.1 [--out /tmp/release-notes.md] [--repo 016/x-plus]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const SEMVER_TAG_RE = /^v\d+\.\d+\.\d+$/;

const GROUPS = [
  { key: 'features', title: 'Features / 新增功能', re: /^feat(?:\([^)]+\))?!?:\s*/i },
  { key: 'fixes', title: 'Fixes / 问题修复', re: /^fix(?:\([^)]+\))?!?:\s*/i },
  { key: 'improvements', title: 'Improvements / 体验与优化', re: /^(?:style|perf|refactor)(?:\([^)]+\))?!?:\s*/i },
  { key: 'maintenance', title: 'Docs, CI & Maintenance / 文档与维护', re: null }
];

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFail) return '';
    throw err;
  }
}

export function classifyCommit(subject) {
  const clean = String(subject || '').trim();
  for (const group of GROUPS) {
    if (group.re && group.re.test(clean)) return group.key;
  }
  return 'maintenance';
}

export function stripSignature(message) {
  return String(message || '')
    .replace(/\r\n/g, '\n')
    .replace(/-----BEGIN PGP SIGNATURE-----[\s\S]*$/m, '')
    .trim();
}

export function findPreviousTag(currentTag, mergedTags) {
  const list = Array.isArray(mergedTags) ? mergedTags : [];
  for (const tag of list) {
    const clean = String(tag || '').trim();
    if (!clean || clean === currentTag) continue;
    if (SEMVER_TAG_RE.test(clean)) return clean;
  }
  return null;
}

export function parseLogLines(rawLog) {
  const commits = [];
  for (const line of String(rawLog || '').split('\n')) {
    if (!line.trim()) continue;
    const tabIdx = line.indexOf('\t');
    if (tabIdx <= 0) continue;
    const sha = line.slice(0, tabIdx).trim();
    const subject = line.slice(tabIdx + 1).trim();
    if (!sha || !subject) continue;
    commits.push({ sha, subject });
  }
  return commits;
}

export function formatReleaseNotes({
  tag,
  prevTag = null,
  commits = [],
  tagMessage = '',
  repo = '016/x-plus'
}) {
  const zipName = `x-plus-${tag}.zip`;
  const lines = [
    '> **Quick Install / 快速安装**  ',
    `> Download **\`${zipName}\`** from Assets below → **Unzip** → open \`chrome://extensions/\` → enable **Developer mode** → click **Load unpacked** and select the unzipped folder.  `,
    `> 下载下方 Assets 中的 **\`${zipName}\`** → **先解压** → 打开 \`chrome://extensions/\` 开启「开发者模式」→ 点击「加载已解压的扩展程序」选中解压后的文件夹。`,
    ''
  ];

  const cleanTagMsg = stripSignature(tagMessage);
  if (cleanTagMsg && cleanTagMsg !== tag) {
    lines.push('### Highlights / 更新亮点', '', cleanTagMsg, '');
  }

  lines.push('### Changes / 本次更新', '');

  if (commits.length === 0) {
    lines.push('- Maintenance release with no new commit entries since the previous tag.', '');
  } else {
    const buckets = new Map(GROUPS.map((g) => [g.key, []]));
    for (const c of commits) {
      buckets.get(classifyCommit(c.subject)).push(c);
    }
    for (const group of GROUPS) {
      const items = buckets.get(group.key);
      if (!items || items.length === 0) continue;
      lines.push(`#### ${group.title}`);
      for (const item of items) {
        lines.push(`- \`${item.sha}\` ${item.subject}`);
      }
      lines.push('');
    }
  }

  const compareUrl = prevTag
    ? `https://github.com/${repo}/compare/${prevTag}...${tag}`
    : `https://github.com/${repo}/commits/${tag}`;
  lines.push(`**Full Changelog**: ${compareUrl}`, '');

  return lines.join('\n');
}

export function generateReleaseNotesFromGit(tag, { repo = process.env.GITHUB_REPOSITORY || '016/x-plus' } = {}) {
  const refExists = Boolean(git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], { allowFail: true }));
  const targetRef = refExists ? tag : 'HEAD';

  const mergedRaw = git(['tag', '--merged', targetRef, '--sort=-v:refname'], { allowFail: true });
  const mergedTags = mergedRaw ? mergedRaw.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  const prevTag = findPreviousTag(tag, mergedTags);

  const range = prevTag ? `${prevTag}..${targetRef}` : targetRef;
  const rawLog = git(['log', range, '--no-merges', '--pretty=format:%h%x09%s'], { allowFail: true });
  const commits = parseLogLines(rawLog);

  let tagMessage = '';
  if (refExists) {
    const objType = git(['cat-file', '-t', `refs/tags/${tag}`], { allowFail: true });
    if (objType === 'tag') {
      tagMessage = git(['for-each-ref', '--format=%(contents)', `refs/tags/${tag}`], { allowFail: true });
    }
  }

  return formatReleaseNotes({ tag, prevTag, commits, tagMessage, repo });
}

function main(argv) {
  let tag = '';
  let outPath = '';
  let repo = process.env.GITHUB_REPOSITORY || '016/x-plus';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      outPath = argv[++i];
    } else if (arg === '--repo' && argv[i + 1]) {
      repo = argv[++i];
    } else if (!arg.startsWith('-') && !tag) {
      tag = arg;
    }
  }

  if (!tag) {
    const manifestVer = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')).version;
    tag = `v${manifestVer}`;
  }

  const notes = generateReleaseNotesFromGit(tag, { repo });
  if (outPath) {
    fs.writeFileSync(outPath, notes, 'utf8');
  } else {
    process.stdout.write(notes);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}

#!/usr/bin/env tsx
/**
 * Quét các file được git theo dõi để chắc chắn không có API key / token / file .env bị commit.
 * Chạy trong CI (npm run check:secrets). Thoát mã 1 nếu phát hiện.
 */
import {execFileSync} from 'node:child_process';
import {readFileSync, statSync} from 'node:fs';

const PATTERNS: [string, RegExp][] = [
  ['GitHub token', /\b(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key', /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abpr]-[0-9A-Za-z-]{10,}\b/],
  ['Anthropic/OpenAI key', /\bsk-(ant-)?[A-Za-z0-9_-]{32,}\b/],
  // Gán giá trị dài cho biến chứa KEY/TOKEN/SECRET (vd FPT_API_KEY=abc...)
  ['Gán secret trực tiếp', /\b[A-Z0-9_]*(API_KEY|TOKEN|SECRET|PASSWORD)\s*[=:]\s*["']?[A-Za-z0-9/+_-]{20,}["']?/],
];

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'})
  .split('\n')
  .filter(Boolean);

const problems: string[] = [];
for (const f of files) {
  if (/(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.env.example')) problems.push(`${f}: file .env không được commit`);
  if (/\.(mp4|mov|webm|mp3|wav|png|jpe?g|webp|woff2?|ttf)$/i.test(f)) continue;
  let text: string;
  try {
    if (statSync(f).size > 2_000_000) continue;
    text = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  if (f === 'scripts/check-secrets.ts') continue;
  text.split('\n').forEach((line, i) => {
    for (const [name, re] of PATTERNS) {
      if (re.test(line)) problems.push(`${f}:${i + 1}: nghi là ${name}`);
    }
  });
}

if (problems.length) {
  console.error(`✗ Phát hiện ${problems.length} vấn đề:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`✓ Không thấy secrets trong ${files.length} file.`);

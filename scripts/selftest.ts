#!/usr/bin/env tsx
/**
 * TỰ KIỂM TRA ENGINE (không phải sản xuất).
 * Dựng video cố định "engine-selftest" từ tests/fixtures, footage giữ chỗ + giọng mock,
 * render preview (720×1280) và/hoặc final (1080×1920), chạy QC, rồi dọn file sản xuất.
 *
 * - Chỉ chạy được với ID engine-selftest; KHÔNG ghi file duyệt, KHÔNG đụng video thật.
 * - Bỏ qua cổng duyệt là có chủ đích vì đây là bài kiểm thử kỹ thuật; video không dùng để đăng.
 * Dùng: npm run selftest -- [--mode preview|final|both] [--style <id>] [--keep]
 */
import {existsSync} from 'node:fs';
import {copyFile, mkdir, rm} from 'node:fs/promises';
import path from 'node:path';
import {placeholderAssets} from './assets/manager';
import {writeJson} from './lib/io';
import {ROOT, videoPaths} from './lib/paths';
import {isStyleId} from '../src/styles/presets';
import {buildStoryboard} from './pipeline/storyboard';
import {renderVideo} from './render';
import type {RenderMode} from './qc';

const ID = 'engine-selftest';

const main = async () => {
  const arg = process.argv.indexOf('--mode');
  const which = arg > 0 ? process.argv[arg + 1] : 'preview';
  const modes: RenderMode[] = which === 'both' ? ['preview', 'final'] : [which as RenderMode];
  if (!modes.every((m) => m === 'preview' || m === 'final')) throw new Error('--mode: preview | final | both');
  const si = process.argv.indexOf('--style');
  const style = si > 0 ? process.argv[si + 1] : undefined;

  const p = videoPaths(ID);
  if (existsSync(p.approval)) throw new Error('engine-selftest không được có file duyệt');
  await mkdir(path.dirname(p.narration), {recursive: true});
  await copyFile(path.join(ROOT, 'tests/fixtures/engine-selftest.narration.md'), p.narration);
  const cleanup = async () => {
    for (const f of [p.narration, p.storyboard, p.manifest, p.timeline]) await rm(f, {force: true});
    await rm(p.voiceDir, {recursive: true, force: true});
    await rm(p.footageDir, {recursive: true, force: true});
  };

  let failed = false;
  try {
    console.log('▶ Storyboard + footage giữ chỗ');
    const sb = await buildStoryboard(ID, {pillar: 5});
    if (style) {
      if (!isStyleId(style)) throw new Error(`Style không tồn tại: ${style}`);
      await writeJson(p.storyboard, {...sb, style});
      console.log(`  style: ${style}`);
    }
    await placeholderAssets(ID);
    for (const mode of modes) {
      const {report, out} = await renderVideo(ID, {
        mode,
        allowMockVoice: true,
        allowPlaceholders: true,
        unsafeSkipGates: true,
      });
      // Với selftest, giọng mock + footage giữ chỗ là dự kiến: chỉ xét các kiểm tra kỹ thuật.
      const technical = report.checks.filter((c) => c.id !== 'real-voice' && c.id !== 'real-footage');
      const ok = technical.every((c) => c.passed);
      const dest = path.join(ROOT, 'reports/selftest');
      await mkdir(dest, {recursive: true});
      for (const ext of ['json', 'md']) {
        const src = ext === 'json' ? p.qcJson(mode) : p.qcMd(mode);
        await copyFile(src, path.join(dest, `${ID}.${mode}.qc.${ext}`));
        await rm(src, {force: true});
      }
      console.log(`${ok ? '✓' : '✗'} selftest ${mode}: ${ok ? 'mọi kiểm tra kỹ thuật ĐẠT' : 'CÓ LỖI'} — ${path.relative(ROOT, out)}`);
      if (!ok) failed = true;
    }
  } finally {
    if (!process.argv.includes('--keep')) await cleanup();
  }
  if (failed) process.exit(2);
};

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});

#!/usr/bin/env tsx
/**
 * Render ảnh xem trước cho từng preset style lên ảnh mẫu tự vẽ (public/brand/style-sample.svg).
 * Kết quả: web/styles/<id>.jpg + web/styles/presets.json (giao diện web) + reports/styles/contact-sheet.jpg.
 * Dùng: npm run styles:gallery [-- --only id1,id2] [--frame 40]
 * Ảnh mẫu là hình vẽ phẳng; trên footage quay thật, style sẽ trông giàu chi tiết hơn.
 */
import {mkdir, rm} from 'node:fs/promises';
import path from 'node:path';
import {renderStill, selectComposition} from '@remotion/renderer';
import {STYLE_PRESETS} from '../src/styles/presets';
import {BRAND, VIDEO} from '../src/styles/tokens';
import type {Timeline} from '../src/types';
import {runOrThrow} from './lib/ffmpeg';
import {writeJson} from './lib/io';
import {ROOT} from './lib/paths';
import {bundleProject} from './render';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const sampleTimeline = (style: string): Timeline => ({
  version: 1,
  videoId: 'style-gallery',
  title: 'Style gallery',
  fps: VIDEO.fps,
  width: VIDEO.width,
  height: VIDEO.height,
  durationInFrames: 120,
  scenes: [
    {
      id: 's01',
      startFrame: 0,
      durationInFrames: 120,
      asset: {src: 'brand/style-sample.svg', type: 'image', trimStartSeconds: 0, playbackRate: 1, placeholder: true},
      camera: 'static',
      transitionIn: 'cut',
      transitionFrames: 0,
    },
  ],
  voice: [],
  voiceProvider: 'none',
  subtitles: [{text: 'Có những bữa cơm,\nnấu chỉ để chờ một người về.', startFrame: 0, endFrame: 110}],
  music: null,
  outro: {startFrame: 110, durationInFrames: 10, brandName: BRAND.name, message: BRAND.message, tagline: BRAND.tagline},
  grade: {preset: 'warm-muted', grain: 0.05, vignette: 0.42},
  style,
});

const main = async () => {
  const only = arg('only')?.split(',');
  const frame = Number(arg('frame') ?? 40);
  const presets = STYLE_PRESETS.filter((p) => !only || only.includes(p.id));
  // Danh sách preset cho giao diện web (trang tĩnh không đọc được TypeScript).
  await writeJson(
    path.join(ROOT, 'web/styles/presets.json'),
    STYLE_PRESETS.map(({id, name, summary, suits, source, cost, hardCuts}) => ({id, name, summary, suits, source, cost, hardCuts})),
  );
  const serveUrl = await bundleProject();
  const outDir = path.join(ROOT, 'web/styles');
  await mkdir(outDir, {recursive: true});
  const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null;
  const files: string[] = [];
  for (const p of presets) {
    const inputProps = {timeline: sampleTimeline(p.id), qcMode: 'none', showSafeZone: false};
    const composition = await selectComposition({serveUrl, id: 'CinematicReel', inputProps, browserExecutable, logLevel: 'error'});
    const out = path.join(outDir, `${p.id}.jpg`);
    const t = Date.now();
    await renderStill({
      serveUrl,
      composition,
      inputProps,
      frame,
      output: out,
      imageFormat: 'jpeg',
      jpegQuality: 82,
      scale: 0.4,
      browserExecutable,
      logLevel: 'error',
    });
    files.push(out);
    console.log(`✓ ${p.id.padEnd(18)} ${((Date.now() - t) / 1000).toFixed(1)}s → ${path.relative(ROOT, out)}`);
  }
  if (!only) {
    const reportDir = path.join(ROOT, 'reports/styles');
    await mkdir(reportDir, {recursive: true});
    const sheet = path.join(reportDir, 'contact-sheet.jpg');
    await rm(sheet, {force: true});
    const cols = 6;
    const rows = Math.ceil(files.length / cols);
    const inputs = files.flatMap((f) => ['-i', f]);
    const labels = files
      .map((_, i) => `[${i}:v]scale=288:512,pad=296:520:4:4:color=0x1a1a1a[v${i}]`)
      .join(';');
    const blanks = Array.from({length: rows * cols - files.length}, (_, k) => `color=c=0x1a1a1a:s=296x520:d=1[b${k}]`).join(';');
    const all = [...files.map((_, i) => `[v${i}]`), ...Array.from({length: rows * cols - files.length}, (_, k) => `[b${k}]`)];
    const graph = `${labels}${blanks ? `;${blanks}` : ''};${all.join('')}xstack=inputs=${all.length}:layout=${Array.from({length: rows * cols}, (_, i) => `${(i % cols) * 296}_${Math.floor(i / cols) * 520}`).join('|')}[out]`;
    await runOrThrow('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-q:v', '4', sheet]);
    console.log(`✓ Bảng tổng hợp: ${path.relative(ROOT, sheet)} (thứ tự như src/styles/presets.ts)`);
  }
};

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});

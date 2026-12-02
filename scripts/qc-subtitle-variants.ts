#!/usr/bin/env tsx
/**
 * Kiểm tra nhanh vùng an toàn phụ đề cho MỌI kiểu phụ đề của các preset style,
 * dùng lời đọc mẫu tests/fixtures/engine-selftest.narration.md (không render video).
 * Dùng: npm run qc:subtitles
 */
import path from 'node:path';
import {STYLE_PRESETS} from '../src/styles/presets';
import {BRAND, VIDEO} from '../src/styles/tokens';
import type {Timeline} from '../src/types';
import {ROOT} from './lib/paths';
import {readNarration} from './pipeline/narration';
import {breakLines, chunkSubtitle} from './lib/text';
import {checkSubtitleSafeZone} from './qc';
import {bundleProject} from './render';

const main = async () => {
  const {scenes} = await readNarration(path.join(ROOT, 'tests/fixtures/engine-selftest.narration.md'));
  const cues = scenes.flatMap((s) => chunkSubtitle(s)).map((t, i) => ({text: breakLines(t), startFrame: i * 30, endFrame: i * 30 + 30}));
  const byVariant = new Map<string, string>();
  for (const p of STYLE_PRESETS) if (!byVariant.has(p.subtitle)) byVariant.set(p.subtitle, p.id);
  const serveUrl = await bundleProject(() => {});
  let failed = false;
  for (const [variant, style] of byVariant) {
    const timeline: Timeline = {
      version: 1, videoId: `qc-${variant}`, title: 'qc', fps: VIDEO.fps, width: VIDEO.width, height: VIDEO.height,
      durationInFrames: cues.length * 30 + 30,
      scenes: [{id: 's01', startFrame: 0, durationInFrames: cues.length * 30 + 30, camera: 'static', transitionIn: 'cut', transitionFrames: 0,
        asset: {src: 'brand/style-sample.svg', type: 'image', trimStartSeconds: 0, playbackRate: 1, placeholder: true}}],
      voice: [], voiceProvider: 'none', subtitles: cues, music: null,
      outro: {startFrame: cues.length * 30, durationInFrames: 30, brandName: BRAND.name, message: BRAND.message, tagline: BRAND.tagline},
      grade: {preset: 'warm-muted', grain: 0, vignette: 0}, style,
    };
    const r = await checkSubtitleSafeZone(serveUrl, timeline, process.env.REMOTION_BROWSER_EXECUTABLE || null);
    console.log(`${r.passed ? '✓' : '✗'} ${variant.padEnd(6)} (${style}): ${r.detail.replace(/\n/g, ' / ')}`);
    if (!r.passed) failed = true;
  }
  if (failed) process.exit(2);
};

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});

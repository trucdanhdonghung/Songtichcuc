import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {VIDEO} from '../src/styles/tokens';
import type {Timeline} from '../src/types';
import {assetsReport, fetchAndCheckAssets} from './assets/manager';
import {ensureMusic} from './assets/music';
import {gateStatus} from './gates';
import {readJson} from './lib/io';
import {ROOT, rel, videoPaths} from './lib/paths';
import {TimelineFileSchema} from './lib/schema';
import {loadManifest, loadStoryboard} from './pipeline/storyboard';
import {buildTimeline, timelineHash, writeTimeline} from './pipeline/timeline';
import {checkSubtitleSafeZone, runQC, writeQC, type RenderMode} from './qc';
import {generateVoice} from './tts';

type Log = (s: string) => void;

export interface BuildOptions {
  mode: RenderMode;
  /** Cho phép giọng mock ở bản final (mặc định: không). */
  allowMockVoice?: boolean;
  /** Cho phép footage giữ chỗ ở bản final (mặc định: không). */
  allowPlaceholders?: boolean;
  /** Bỏ qua cổng duyệt — CHỈ dùng trong kiểm thử tự động, không có trong workflow. */
  unsafeSkipGates?: boolean;
  log?: Log;
}

const browserExecutable = () => process.env.REMOTION_BROWSER_EXECUTABLE || null;

/** Chuẩn bị mọi thứ cho render: kiểm tra cổng → asset → nhạc → giọng → timeline. */
export const buildForRender = async (id: string, opts: BuildOptions) => {
  const log = opts.log ?? console.log;
  const p = videoPaths(id);

  if (!opts.unsafeSkipGates) {
    const st = await gateStatus(id);
    if (st.gate1 !== 'approved') {
      throw new Error(
        st.gate1 === 'stale'
          ? 'GATE 1: nội dung đã thay đổi sau khi duyệt → cần duyệt lại lời đọc/storyboard/asset.'
          : 'GATE 1 chưa duyệt: hãy duyệt lời đọc, storyboard và kế hoạch asset trước khi render.',
      );
    }
    if (opts.mode === 'final' && st.approval.gate2 === null) {
      throw new Error('GATE 2 chưa duyệt: hãy xem video preview và duyệt trước khi render bản final.');
    }
  }

  log('▶ Asset: tải + kiểm tra định dạng, giấy phép');
  const manifest = await fetchAndCheckAssets(id, {log});
  const rep = assetsReport(manifest);
  if (!rep.ok) throw new Error(`Asset chưa đạt: ${rep.missing.map((a) => `${a.scene_id} (${a.checks?.problems.join('; ')})`).join(', ')}`);
  if (opts.mode === 'final' && rep.placeholders.length && !opts.allowPlaceholders) {
    throw new Error(`Bản final không dùng footage giữ chỗ (${rep.placeholders.map((a) => a.scene_id).join(', ')}).`);
  }

  const sb = await loadStoryboard(id);
  log('▶ Nhạc nền');
  const track = await ensureMusic(sb.music.track);

  log(`▶ Giọng đọc (${sb.voice.provider}, giọng ${sb.voice.voice}, tốc độ ${sb.voice.speed})`);
  const voice = await generateVoice(sb, {allowMock: opts.mode === 'preview' || opts.allowMockVoice, log});
  if (opts.mode === 'final' && voice.mock && !opts.allowMockVoice) {
    throw new Error('Bản final cần giọng đọc thật (thiếu API key TTS).');
  }

  log('▶ Timeline');
  const timeline = buildTimeline({
    storyboard: sb,
    manifest: await loadManifest(id),
    voice: voice.manifest,
    music: track ? {file: track.file} : null,
  });
  TimelineFileSchema.parse(timeline);
  await writeTimeline(timeline);
  const hash = timelineHash(timeline);
  log(`  ${rel(p.timeline)} — ${(timeline.durationInFrames / timeline.fps).toFixed(2)}s, hash ${hash}`);

  if (opts.mode === 'final' && !opts.unsafeSkipGates) {
    const st = await gateStatus(id, hash);
    if (st.gate2 !== 'approved') {
      throw new Error('GATE 2: timeline hiện tại khác bản preview đã duyệt → render preview và duyệt lại.');
    }
  }
  return {timeline, voiceMock: voice.mock};
};

let bundled: string | null = null;
export const bundleProject = async (log: Log = console.log) => {
  if (bundled) return bundled;
  log('▶ Đóng gói Remotion project');
  bundled = await bundle({
    entryPoint: path.join(ROOT, 'src/index.ts'),
    publicDir: path.join(ROOT, 'public'),
    outDir: path.join(os.tmpdir(), `ngam-bundle-${process.pid}`),
  });
  return bundled;
};

export const renderVideo = async (id: string, opts: BuildOptions) => {
  const log = opts.log ?? console.log;
  const {timeline} = await buildForRender(id, opts);
  const serveUrl = await bundleProject(log);
  const inputProps = {timeline, qcMode: 'none', showSafeZone: false};
  const composition = await selectComposition({
    serveUrl,
    id: 'CinematicReel',
    inputProps,
    browserExecutable: browserExecutable(),
    logLevel: 'error',
  });
  const out = videoPaths(id).output(opts.mode);
  await mkdir(path.dirname(out), {recursive: true});
  const scale = opts.mode === 'preview' ? VIDEO.previewScale : 1;
  log(`▶ Render ${opts.mode} (${Math.round(VIDEO.width * scale)}×${Math.round(VIDEO.height * scale)})`);
  let lastPct = -10;
  const started = Date.now();
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    audioCodec: 'aac',
    audioBitrate: '192k',
    pixelFormat: 'yuv420p',
    colorSpace: 'bt709', // dải màu TV chuẩn (yuv420p), tương thích Facebook
    imageFormat: 'jpeg',
    jpegQuality: opts.mode === 'final' ? 92 : 85,
    crf: opts.mode === 'final' ? 18 : 23,
    x264Preset: opts.mode === 'final' ? 'medium' : 'veryfast',
    scale,
    outputLocation: out,
    browserExecutable: browserExecutable(),
    concurrency: Math.max(1, Math.min(os.cpus().length, 8)),
    logLevel: 'error',
    onProgress: ({progress}) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 10) {
        lastPct = pct;
        log(`  ${pct}%`);
      }
    },
  });
  log(`  xong sau ${((Date.now() - started) / 1000).toFixed(0)}s → ${rel(out)}`);

  log('▶ QC');
  const subtitleCheck = await checkSubtitleSafeZone(serveUrl, timeline, browserExecutable());
  const report = await runQC({
    mode: opts.mode,
    file: out,
    timeline,
    manifest: await loadManifest(id),
    subtitleCheck,
    allowMockVoice: opts.allowMockVoice,
    allowPlaceholders: opts.allowPlaceholders,
  });
  const files = await writeQC(report);
  for (const c of report.checks) log(`  ${c.passed ? '✓' : c.severity === 'warning' ? '!' : '✗'} ${c.label}: ${c.detail}`);
  log(`  Báo cáo: ${files.md} — ${report.passed ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
  return {out, report};
};

/** QC lại một file đã render (không render lại). */
export const qcOnly = async (id: string, mode: RenderMode, log: Log = console.log) => {
  const p = videoPaths(id);
  const timeline = (await readJson(p.timeline, TimelineFileSchema)) as Timeline;
  const out = p.output(mode);
  if (!existsSync(out)) throw new Error(`Chưa có file ${rel(out)}`);
  const serveUrl = await bundleProject(log);
  const subtitleCheck = await checkSubtitleSafeZone(serveUrl, timeline, browserExecutable());
  const report = await runQC({mode, file: out, timeline, manifest: await loadManifest(id), subtitleCheck});
  await writeQC(report);
  return report;
};

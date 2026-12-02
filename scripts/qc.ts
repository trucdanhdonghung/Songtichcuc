import {existsSync} from 'node:fs';
import {mkdir, rm, stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {renderStill, selectComposition} from '@remotion/renderer';
import {SUBTITLE_DECORATION_PX, getStyle} from '../src/styles/presets';
import {SAFE_ZONE, SUBTITLE, VIDEO} from '../src/styles/tokens';
import type {Timeline} from '../src/types';
import {ffprobe, parseRate, run} from './lib/ffmpeg';
import {nowIso, writeJson, writeText} from './lib/io';
import {ROOT, rel, videoPaths} from './lib/paths';
import type {AssetManifest} from './lib/schema';
import {timelineHash} from './pipeline/timeline';

export type RenderMode = 'preview' | 'final';

export interface QCCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  severity: 'error' | 'warning';
}

export interface QCReport {
  video_id: string;
  mode: RenderMode;
  created_at: string;
  file: string;
  passed: boolean;
  timeline_hash: string;
  voice_provider: string;
  mock_voice: boolean;
  placeholder_scenes: string[];
  metadata: Record<string, string | number | null>;
  checks: QCCheck[];
}

export const EXPECTED = {
  preview: {width: 720, height: 1280},
  final: {width: VIDEO.width, height: VIDEO.height},
} as const;

/** Đọc ảnh xám thô từ PNG bằng ffmpeg rồi tìm khung bao các pixel sáng. */
const brightBoundingBox = async (png: string, width: number, height: number) => {
  const raw = path.join(path.dirname(png), `${path.basename(png, '.png')}.gray`);
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'gray', raw]);
  if (r.code !== 0) throw new Error(r.stderr);
  const {readFile} = await import('node:fs/promises');
  const buf = await readFile(raw);
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (buf[row + x] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : {minX, minY, maxX, maxY};
};

/**
 * Kiểm tra vùng an toàn phụ đề: render từng cue (chỉ lớp phụ đề trên nền đen)
 * rồi đo pixel thật — không ước lượng bằng công thức.
 */
export const checkSubtitleSafeZone = async (
  serveUrl: string,
  timeline: Timeline,
  browserExecutable: string | null,
): Promise<QCCheck> => {
  // Chọn composition với đúng props QC (props được "đóng băng" lúc chọn composition).
  const inputProps = {timeline, qcMode: 'subtitles-only'};
  const composition = await selectComposition({serveUrl, id: 'CinematicReel', inputProps, browserExecutable, logLevel: 'error'});
  const scale = 0.5;
  const w = Math.round(timeline.width * scale);
  const h = Math.round(timeline.height * scale);
  const dir = path.join(os.tmpdir(), `qc-subs-${timeline.videoId}-${Date.now()}`);
  await mkdir(dir, {recursive: true});
  const bad: string[] = [];
  const decoration = SUBTITLE_DECORATION_PX[getStyle(timeline.style).subtitle];
  const maxTextHeight = (SUBTITLE.maxLines * SUBTITLE.fontSize * SUBTITLE.lineHeight + decoration) * scale + 12;
  const zone = {
    left: SAFE_ZONE.left * scale - 2,
    right: (timeline.width - SAFE_ZONE.right) * scale + 2,
    top: SAFE_ZONE.top * scale - 2,
    bottom: (timeline.height - SAFE_ZONE.bottom) * scale + 14, // + phần đuôi chữ (g, y) và hiệu ứng nổi lên
  };
  try {
    for (const [i, cue] of timeline.subtitles.entries()) {
      const frame = Math.round((cue.startFrame + cue.endFrame) / 2);
      const out = path.join(dir, `cue-${i}.png`);
      await renderStill({
        serveUrl,
        composition,
        frame,
        output: out,
        scale,
        imageFormat: 'png',
        inputProps,
        browserExecutable,
        logLevel: 'error',
      });
      const box = await brightBoundingBox(out, w, h);
      if (!box) {
        bad.push(`#${i + 1} "${cue.text}": không thấy chữ`);
        continue;
      }
      if (box.minX < zone.left || box.maxX > zone.right || box.minY < zone.top || box.maxY > zone.bottom) {
        bad.push(`#${i + 1} "${cue.text}": tràn vùng an toàn`);
      } else if (box.maxY - box.minY > maxTextHeight) {
        bad.push(`#${i + 1} "${cue.text}": quá ${SUBTITLE.maxLines} dòng`);
      }
    }
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
  return {
    id: 'subtitle-safe-zone',
    label: 'Phụ đề nằm trong vùng an toàn, tối đa 2 dòng',
    passed: bad.length === 0,
    detail: bad.length ? bad.join(' | ') : `${timeline.subtitles.length}/${timeline.subtitles.length} cue đạt (đo pixel)`,
    severity: 'error',
  };
};

const volumeStats = async (file: string, start?: number, dur?: number) => {
  const args = ['-v', 'info', '-nostats'];
  if (start !== undefined) args.push('-ss', String(start));
  if (dur !== undefined) args.push('-t', String(dur));
  args.push('-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-');
  const r = await run('ffmpeg', args);
  const mean = Number(r.stderr.match(/mean_volume:\s*(-?[\d.]+|-inf)/)?.[1] ?? '-inf');
  const max = Number(r.stderr.match(/max_volume:\s*(-?[\d.]+|-inf)/)?.[1] ?? '-inf');
  return {mean: Number.isFinite(mean) ? mean : -999, max: Number.isFinite(max) ? max : -999};
};

const blackSegments = async (file: string) => {
  const r = await run('ffmpeg', ['-v', 'info', '-nostats', '-i', file, '-an', '-vf', 'blackdetect=d=0.8:pic_th=0.97:pix_th=0.06', '-f', 'null', '-']);
  return [...r.stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
};

export const runQC = async (opts: {
  mode: RenderMode;
  file: string;
  timeline: Timeline;
  manifest: AssetManifest;
  subtitleCheck: QCCheck | null;
  /** Chủ kênh chủ động cho phép (chỉ để thử quy trình) → hạ xuống cảnh báo. */
  allowMockVoice?: boolean;
  allowPlaceholders?: boolean;
}): Promise<QCReport> => {
  const {mode, file, timeline, manifest} = opts;
  const checks: QCCheck[] = [];
  const add = (id: string, label: string, passed: boolean, detail: string, severity: 'error' | 'warning' = 'error') =>
    checks.push({id, label, passed, detail, severity});
  const meta: QCReport['metadata'] = {};

  const exists = existsSync(file);
  const size = exists ? (await stat(file)).size : 0;
  add('file-exists', 'File video tồn tại', exists && size > 10_000, exists ? `${(size / 1e6).toFixed(2)} MB` : 'không có file');

  if (exists) {
    const probe = await ffprobe(file);
    const v = probe.streams.find((s) => s.codec_type === 'video');
    const a = probe.streams.find((s) => s.codec_type === 'audio');
    const exp = EXPECTED[mode];
    const fps = parseRate(v?.r_frame_rate);
    const duration = Number(probe.format.duration);
    Object.assign(meta, {
      width: v?.width ?? null,
      height: v?.height ?? null,
      fps,
      video_codec: v?.codec_name ?? null,
      pix_fmt: v?.pix_fmt ?? null,
      audio_codec: a?.codec_name ?? null,
      audio_sample_rate: a?.sample_rate ? Number(a.sample_rate) : null,
      duration_seconds: Math.round(duration * 100) / 100,
      bitrate_kbps: probe.format.bit_rate ? Math.round(Number(probe.format.bit_rate) / 1000) : null,
    });
    add('resolution', `Độ phân giải ${exp.width}×${exp.height}`, v?.width === exp.width && v?.height === exp.height, `${v?.width}×${v?.height}`);
    add('fps', 'FPS = 30', fps !== null && Math.abs(fps - 30) < 0.01, `${fps}`);
    add('video-codec', 'Codec hình H.264 (yuv420p)', v?.codec_name === 'h264' && v?.pix_fmt === 'yuv420p', `${v?.codec_name} ${v?.pix_fmt}`);
    add('audio-codec', 'Có luồng âm thanh AAC', a?.codec_name === 'aac', a ? `${a.codec_name} ${a.sample_rate} Hz` : 'không có audio');
    const expected = timeline.durationInFrames / timeline.fps;
    add(
      'duration',
      `Thời lượng ${VIDEO.minSeconds}–${VIDEO.maxSeconds} giây`,
      duration >= VIDEO.minSeconds - 0.05 && duration <= VIDEO.maxSeconds + 0.05 && Math.abs(duration - expected) < 0.25,
      `${duration.toFixed(2)}s (timeline ${expected.toFixed(2)}s)`,
    );
    if (a) {
      const vol = await volumeStats(file);
      meta.audio_mean_db = vol.mean;
      meta.audio_max_db = vol.max;
      add('audio-not-silent', 'Âm thanh không bị mất (không im lặng)', vol.mean > -50 && vol.max > -30, `mean ${vol.mean} dB, max ${vol.max} dB`);
      const mockVoice = timeline.voiceProvider === 'mock';
      if (!mockVoice && timeline.voice.length) {
        // kiểm tra lời đọc thật sự có tiếng trong cảnh đầu
        const c = timeline.voice[0];
        const vv = await volumeStats(file, c.startFrame / timeline.fps, c.durationInFrames / timeline.fps);
        add('voice-audible', 'Lời đọc nghe được (cảnh đầu)', vv.mean > -35, `mean ${vv.mean} dB`);
      }
    }
    const blacks = await blackSegments(file);
    add(
      'no-black-frames',
      'Không có đoạn đen kéo dài (dấu hiệu thiếu footage)',
      blacks.length === 0,
      blacks.length ? blacks.map(([s, e]) => `${s.toFixed(1)}–${e.toFixed(1)}s`).join(', ') : 'không có',
    );
  }

  // Asset: mọi cảnh có file, tồn tại, qua kiểm tra giấy phép/định dạng.
  const missing = timeline.scenes.filter((s) => {
    const entry = manifest.assets.find((a) => a.scene_id === s.id);
    return !existsSync(path.join(ROOT, 'public', s.asset.src)) || !entry?.checks?.ok;
  });
  add('assets', 'Không có cảnh thiếu asset / thiếu giấy phép', missing.length === 0, missing.length ? missing.map((s) => s.id).join(', ') : `${timeline.scenes.length}/${timeline.scenes.length} cảnh đạt`);
  const voiceMissing = timeline.voice.filter((c) => !existsSync(path.join(ROOT, 'public', c.src)));
  add('voice-files', 'Đủ file lời đọc cho mọi cảnh', voiceMissing.length === 0 && timeline.voice.length === timeline.scenes.length, `${timeline.voice.length - voiceMissing.length}/${timeline.scenes.length}`);

  if (opts.subtitleCheck) checks.push(opts.subtitleCheck);

  const placeholders = timeline.scenes.filter((s) => s.asset.placeholder).map((s) => s.id);
  const mock = timeline.voiceProvider === 'mock';
  add('real-voice', 'Giọng đọc thật (không phải mock)', !mock, mock ? 'đang dùng MOCK im lặng' : timeline.voiceProvider, mode === 'final' && !opts.allowMockVoice ? 'error' : 'warning');
  add('real-footage', 'Footage thật (không phải giữ chỗ)', placeholders.length === 0, placeholders.length ? `giữ chỗ: ${placeholders.join(', ')}` : 'đủ', mode === 'final' && !opts.allowPlaceholders ? 'error' : 'warning');

  const passed = checks.every((c) => c.passed || c.severity === 'warning');
  return {
    video_id: timeline.videoId,
    mode,
    created_at: nowIso(),
    file: rel(file),
    passed,
    timeline_hash: timelineHash(timeline),
    voice_provider: timeline.voiceProvider,
    mock_voice: mock,
    placeholder_scenes: placeholders,
    metadata: meta,
    checks,
  };
};

export const qcMarkdown = (r: QCReport) => {
  const icon = (c: QCCheck) => (c.passed ? '✅' : c.severity === 'warning' ? '⚠️' : '❌');
  return [
    `# Báo cáo QC — ${r.video_id} (${r.mode})`,
    '',
    `**Kết quả:** ${r.passed ? '✅ ĐẠT' : '❌ KHÔNG ĐẠT'}  `,
    `**Thời điểm:** ${r.created_at}  `,
    `**Giọng đọc:** ${r.mock_voice ? 'MOCK (im lặng — chưa phải giọng thật)' : r.voice_provider}  `,
    `**Footage giữ chỗ:** ${r.placeholder_scenes.length ? r.placeholder_scenes.join(', ') : 'không'}  `,
    `**Timeline hash:** \`${r.timeline_hash}\``,
    '',
    '| | Kiểm tra | Chi tiết |',
    '|---|---|---|',
    ...r.checks.map((c) => `| ${icon(c)} | ${c.label} | ${c.detail.replace(/\|/g, '/')} |`),
    '',
    '## Thông số file',
    '',
    ...Object.entries(r.metadata).map(([k, v]) => `- ${k}: ${v}`),
    '',
  ].join('\n');
};

export const writeQC = async (r: QCReport) => {
  const p = videoPaths(r.video_id);
  await writeJson(p.qcJson(r.mode), r);
  await writeText(p.qcMd(r.mode), qcMarkdown(r));
  return {json: rel(p.qcJson(r.mode)), md: rel(p.qcMd(r.mode))};
};

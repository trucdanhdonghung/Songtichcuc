import {existsSync} from 'node:fs';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {gateStatus} from './gates';
import {readJson, writeJson} from './lib/io';
import {ROOT, rel, videoPaths} from './lib/paths';
import {ManifestSchema, StoryboardSchema, VoiceManifestSchema} from './lib/schema';
import {narrationStats, readNarration} from './pipeline/narration';

export interface VideoStatus {
  id: string;
  title: string;
  post: string;
  stage: string;
  next_step: string;
  scenes: number;
  narration_seconds_estimate: number;
  video_seconds_estimate: number;
  narration_syllables: number;
  gate1: string;
  gate2: string;
  approved_by: {gate1: string | null; gate2: string | null};
  assets: {total: number; ready: number; placeholder: number; pending: number};
  voice: {provider: string; mock: boolean} | null;
  timeline_seconds: number | null;
  qc: Record<string, {passed: boolean; created_at: string; mock_voice: boolean; placeholders: number} | null>;
  files: Record<string, string>;
}

const listIds = async () => {
  const dir = path.join(ROOT, 'production/scripts');
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((f) => f.endsWith('.narration.md'))
    .map((f) => f.replace(/\.narration\.md$/, ''))
    .sort();
};

export const videoStatus = async (id: string): Promise<VideoStatus> => {
  const p = videoPaths(id);
  const n = await readNarration(p.narration);
  const stats = narrationStats(n.scenes);
  const sb = existsSync(p.storyboard) ? await readJson(p.storyboard, StoryboardSchema) : null;
  const m = existsSync(p.manifest) ? await readJson(p.manifest, ManifestSchema) : null;
  const vm = existsSync(p.voiceManifest) ? await readJson(p.voiceManifest, VoiceManifestSchema) : null;
  const gs = await gateStatus(id);
  const qc: VideoStatus['qc'] = {};
  for (const mode of ['preview', 'final']) {
    const f = p.qcJson(mode);
    if (existsSync(f)) {
      const r = JSON.parse(await readFile(f, 'utf8'));
      qc[mode] = {passed: r.passed, created_at: r.created_at, mock_voice: r.mock_voice, placeholders: r.placeholder_scenes.length};
    } else qc[mode] = null;
  }
  const assets = {
    total: m?.assets.length ?? 0,
    ready: m?.assets.filter((a) => a.checks?.ok).length ?? 0,
    placeholder: m?.assets.filter((a) => a.source?.provider === 'generated').length ?? 0,
    pending: m?.assets.filter((a) => !a.source).length ?? 0,
  };
  let timelineSeconds: number | null = null;
  if (existsSync(p.timeline)) {
    const t = JSON.parse(await readFile(p.timeline, 'utf8'));
    timelineSeconds = Math.round((t.durationInFrames / t.fps) * 10) / 10;
  }

  let stage = 'Bản nháp lời đọc';
  let next = 'Biên tập lời đọc, rồi chạy "Cập nhật storyboard"';
  if (sb && assets.pending > 0) {
    stage = 'Thiếu kế hoạch asset';
    next = 'Tìm footage Pexels, dùng footage giữ chỗ, hoặc tải footage của bạn';
  } else if (sb && gs.gate1 !== 'approved') {
    stage = gs.gate1 === 'stale' ? 'GATE 1 cần duyệt lại (nội dung đã đổi)' : 'Chờ GATE 1';
    next = 'Duyệt lời đọc + storyboard + asset (GATE 1)';
  } else if (gs.gate1 === 'approved' && !qc.preview) {
    stage = 'Đã duyệt GATE 1';
    next = 'Render preview';
  } else if (qc.preview && !qc.preview.passed) {
    stage = 'Preview không qua QC';
    next = 'Xem báo cáo QC, sửa rồi render preview lại';
  } else if (qc.preview && gs.gate2 !== 'approved') {
    stage = gs.gate2 === 'stale' ? 'GATE 2 cần duyệt lại' : 'Chờ GATE 2';
    next = 'Xem video preview (artifact) và duyệt (GATE 2)';
  } else if (gs.gate2 === 'approved' && !qc.final) {
    stage = 'Đã duyệt GATE 2';
    next = 'Render final';
  } else if (qc.final?.passed) {
    stage = 'Hoàn thành';
    next = 'Tải MP4 final từ GitHub Actions và đăng';
  } else if (qc.final) {
    stage = 'Final không qua QC';
    next = 'Xem báo cáo QC final';
  }

  return {
    id,
    title: n.title,
    post: n.post,
    stage,
    next_step: next,
    scenes: n.scenes.length,
    narration_seconds_estimate: stats.seconds,
    video_seconds_estimate: stats.videoSeconds,
    narration_syllables: stats.syllables,
    gate1: gs.gate1,
    gate2: gs.gate2,
    approved_by: {gate1: gs.approval.gate1?.approved_by ?? null, gate2: gs.approval.gate2?.approved_by ?? null},
    assets,
    voice: vm ? {provider: vm.provider, mock: Object.values(vm.scenes).some((s) => s.mock)} : null,
    timeline_seconds: timelineSeconds,
    qc,
    files: {
      narration: rel(p.narration),
      storyboard: rel(p.storyboard),
      manifest: rel(p.manifest),
      timeline: rel(p.timeline),
      approval: rel(p.approval),
      qc_preview: rel(p.qcMd('preview')),
      qc_final: rel(p.qcMd('final')),
    },
  };
};

export const writeIndex = async () => {
  const ids = await listIds();
  const videos: VideoStatus[] = [];
  for (const id of ids) {
    try {
      videos.push(await videoStatus(id));
    } catch (e) {
      console.error(`! ${id}: ${(e as Error).message}`);
    }
  }
  const postsDir = path.join(ROOT, 'content/posts');
  const posts = existsSync(postsDir) ? (await readdir(postsDir)).filter((f) => f.endsWith('.md')).sort() : [];
  const index = {
    generated_by: 'npm run ngam -- index',
    posts: posts.map((f) => `content/posts/${f}`),
    videos,
  };
  await writeJson(path.join(ROOT, 'production/index.json'), index);
  return index;
};

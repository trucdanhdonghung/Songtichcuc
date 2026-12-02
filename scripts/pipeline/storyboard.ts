import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {DEFAULT_STYLE} from '../../src/styles/presets';
import {BRAND} from '../../src/styles/tokens';
import {readJson, writeJson, writeText} from '../lib/io';
import {parseFrontmatter, parsePost} from '../lib/markdown';
import {abs, assertVideoId, rel, videoPaths} from '../lib/paths';
import {
  ManifestSchema,
  StoryboardSchema,
  type AssetEntry,
  type AssetManifest,
  type Storyboard,
  type StoryboardScene,
} from '../lib/schema';
import {estimateSpeechSeconds, slugify} from '../lib/text';
import {suggestCamera, suggestTransition, suggestVisual} from '../lib/visuals';
import {draftNarration, narrationStats, readNarration, renderNarrationMd} from './narration';

export const videoIdFromPost = (postFile: string, title: string) => {
  const base = path.basename(postFile, '.md').replace(/^(\d{4}-\d{2}-\d{2}|\d{3})_[a-z-]+_/, '');
  return slugify(base || title, 50) || slugify(title, 50);
};

/** Bước 1: bài viết → narration.md (bản nháp) → storyboard + manifest. */
export const preparePost = async (postFile: string, opts: {id?: string; force?: boolean; provider?: string}) => {
  const file = abs(postFile);
  if (!existsSync(file)) throw new Error(`Không tìm thấy bài viết: ${postFile}`);
  const {data, body} = parseFrontmatter(await readFile(file, 'utf8'));
  const post = parsePost(body);
  if (!post.title) throw new Error('Bài viết thiếu tiêu đề "# ..."');
  if (post.paragraphs.length === 0) throw new Error('Bài viết không có thân bài');
  const id = assertVideoId(opts.id ?? videoIdFromPost(file, post.title));
  const p = videoPaths(id);
  if (existsSync(p.narration) && !opts.force) {
    throw new Error(`Đã có ${rel(p.narration)} — không ghi đè. Dùng --force nếu thật sự muốn tạo lại bản nháp.`);
  }
  const draft = draftNarration(post);
  await writeText(
    p.narration,
    renderNarrationMd({
      videoId: id,
      post: rel(file),
      title: post.title,
      voice: 'banmai',
      speed: 0,
      provider: (opts.provider as 'fpt' | 'viettel' | 'mock') ?? 'fpt',
      scenes: draft.scenes,
      message: draft.message,
    }),
  );
  const pillar = Number(data.tru_cot);
  const sb = await buildStoryboard(id, {pillar: Number.isInteger(pillar) && pillar >= 1 && pillar <= 6 ? pillar : null});
  return {id, storyboard: sb, stats: narrationStats(draft.scenes)};
};

const emptyAsset = (sceneId: string): AssetEntry => ({
  id: `${sceneId}-a`,
  scene_id: sceneId,
  type: 'video',
  status: 'pending',
  path: null,
  trim_start_seconds: 0,
  source: null,
  file: null,
  checks: null,
  candidates: [],
});

export const assetSummary = (a: AssetEntry): StoryboardScene['asset'] => ({
  asset_id: a.id,
  path: a.path,
  type: a.type,
  status: a.status,
  source: a.source
    ? {provider: a.source.provider, license: a.source.license, page_url: a.source.page_url, author: a.source.author}
    : null,
});

export const loadManifest = async (id: string): Promise<AssetManifest> => {
  const p = videoPaths(id);
  return existsSync(p.manifest)
    ? readJson(p.manifest, ManifestSchema)
    : {version: 1, video_id: id, assets: []};
};

export const loadStoryboard = (id: string) => readJson(videoPaths(id).storyboard, StoryboardSchema);

/**
 * Bước 2: narration.md → storyboard.json + asset-manifest.json.
 * Giữ nguyên lựa chọn hình ảnh/camera/chuyển cảnh/asset đã có cho các cảnh cùng ID.
 */
export const buildStoryboard = async (id: string, opts: {pillar?: number | null} = {}) => {
  const p = videoPaths(id);
  const n = await readNarration(p.narration);
  if (n.videoId !== id) throw new Error(`video_id trong ${rel(p.narration)} là "${n.videoId}", không khớp "${id}"`);
  if (n.scenes.length < 3) throw new Error('Lời đọc cần ít nhất 3 đoạn (3 cảnh).');
  if (n.scenes.length > 14) throw new Error('Lời đọc quá nhiều đoạn (> 14 cảnh). Hãy gộp bớt.');

  const prev = existsSync(p.storyboard) ? await readJson(p.storyboard, StoryboardSchema) : null;
  const manifest = await loadManifest(id);
  const used = new Set<string>();

  const scenes: StoryboardScene[] = n.scenes.map((text, i) => {
    const sid = `s${String(i + 1).padStart(2, '0')}`;
    const old = prev?.scenes.find((s) => s.id === sid);
    // Lời đọc của cảnh không đổi → giữ mọi lựa chọn đã có (có thể do người duyệt sửa tay).
    const keepVisual = old && old.narration === text;
    const visual = keepVisual ? old.visual : suggestVisual(text, used);
    used.add(visual.search_query);
    let asset = manifest.assets.find((a) => a.scene_id === sid);
    if (!asset) {
      asset = emptyAsset(sid);
      manifest.assets.push(asset);
    }
    return {
      id: sid,
      order: i + 1,
      estimated_duration_seconds: Math.round(Math.max(3.5, estimateSpeechSeconds(text) + 0.6) * 10) / 10,
      narration: text,
      subtitle: keepVisual ? old.subtitle : null,
      visual,
      camera: keepVisual ? old.camera : suggestCamera(i, n.scenes.length),
      transition: keepVisual && i > 0 && i < n.scenes.length - 1 ? old.transition : suggestTransition(i, n.scenes.length),
      asset: assetSummary(asset),
    };
  });

  // Bỏ asset của cảnh không còn tồn tại.
  const ids = new Set(scenes.map((s) => s.id));
  manifest.assets = manifest.assets.filter((a) => ids.has(a.scene_id)).sort((a, b) => a.scene_id.localeCompare(b.scene_id));

  const storyboard: Storyboard = {
    version: 1,
    video_id: id,
    title: n.title,
    source_post: n.post,
    pillar: opts.pillar !== undefined ? opts.pillar : prev?.pillar ?? null,
    voice: {provider: n.provider, voice: n.voice, speed: n.speed},
    music: prev?.music ?? {track: 'ambient-pad-01'},
    grade: prev?.grade ?? {preset: 'warm-muted', grain: 0.05, vignette: 0.42},
    style: prev?.style ?? DEFAULT_STYLE,
    outro: prev?.outro ?? {duration_seconds: 4.5, message: BRAND.message, tagline: BRAND.tagline},
    scenes,
  };
  StoryboardSchema.parse(storyboard);
  ManifestSchema.parse(manifest);
  await writeJson(p.storyboard, storyboard);
  await writeJson(p.manifest, manifest);
  return storyboard;
};

/** Đồng bộ phần asset (chỉ đọc) trong storyboard từ manifest. */
export const syncStoryboardAssets = async (id: string) => {
  const p = videoPaths(id);
  const sb = await loadStoryboard(id);
  const m = await loadManifest(id);
  for (const s of sb.scenes) {
    const a = m.assets.find((x) => x.scene_id === s.id);
    if (a) s.asset = assetSummary(a);
  }
  await writeJson(p.storyboard, sb);
  return sb;
};

export {assertVideoId};

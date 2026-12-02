import {existsSync} from 'node:fs';
import {copyFile, mkdir, rename, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {runOrThrow} from '../lib/ffmpeg';
import {nowIso, sha256File, writeJson} from '../lib/io';
import {ROOT, rel, videoPaths} from '../lib/paths';
import {LICENSES, ManifestSchema, type AssetEntry, type AssetManifest, type License} from '../lib/schema';
import {loadManifest, loadStoryboard, syncStoryboardAssets} from '../pipeline/storyboard';
import {checkAsset} from './check';
import {PexelsClient, allowedDownloadHost, type PexelsCandidate} from './pexels';

type Log = (s: string) => void;

const saveManifest = async (m: AssetManifest) => {
  ManifestSchema.parse(m);
  await writeJson(videoPaths(m.video_id).manifest, m);
  await syncStoryboardAssets(m.video_id);
};

const extFor = (type: 'video' | 'image', url: string) => {
  const e = path.extname(new URL(url).pathname).toLowerCase();
  if (type === 'video') return ['.mp4', '.mov', '.webm'].includes(e) ? e : '.mp4';
  return ['.jpg', '.jpeg', '.png', '.webp'].includes(e) ? e : '.jpg';
};

const applyCandidate = (a: AssetEntry, c: PexelsCandidate, videoId: string): AssetEntry => ({
  ...a,
  type: c.type,
  status: 'candidate',
  path: `footage/${videoId}/${a.scene_id}${extFor(c.type, c.source.download_url!)}`,
  source: c.source,
  file: null,
  checks: null,
});

/** Tìm footage Pexels cho các cảnh chưa có asset (hoặc tất cả nếu all=true). */
export const searchAssets = async (
  id: string,
  opts: {all?: boolean; images?: boolean; client?: PexelsClient; log?: Log} = {},
) => {
  const log = opts.log ?? console.log;
  const key = process.env.PEXELS_API_KEY;
  if (!opts.client && !key) {
    throw new Error('Chưa cấu hình PEXELS_API_KEY — không thể tìm footage. Có thể dùng asset của bạn (assets:add).');
  }
  const client = opts.client ?? new PexelsClient(key!);
  const sb = await loadStoryboard(id);
  const m = await loadManifest(id);
  const usedIds = new Set(m.assets.map((a) => a.candidates[0]?.provider_id).filter(Boolean));
  for (const scene of sb.scenes) {
    const idx = m.assets.findIndex((a) => a.scene_id === scene.id);
    const a = m.assets[idx];
    const isPlaceholder = a.source?.provider === 'generated';
    if (!opts.all && a.source && !isPlaceholder) continue;
    const results = opts.images
      ? await client.searchPhotos(scene.visual.search_query)
      : await client.searchVideos(scene.visual.search_query);
    if (!results.length) {
      log(`  ${scene.id}: không tìm thấy kết quả cho "${scene.visual.search_query}"`);
      continue;
    }
    // tránh dùng trùng một footage cho nhiều cảnh
    const pick = results.find((r) => !usedIds.has(r.provider_id)) ?? results[0];
    usedIds.add(pick.provider_id);
    m.assets[idx] = {
      ...applyCandidate(a, pick, id),
      candidates: results.map(({type: _t, ...c}) => c),
    };
    log(`  ${scene.id}: ${results.length} ứng viên, chọn ${pick.provider_id} (${pick.source.author})`);
  }
  await saveManifest(m);
  return m;
};

/** Chọn ứng viên khác (theo provider_id) cho một cảnh. */
export const chooseCandidate = async (id: string, sceneId: string, providerId: string) => {
  const m = await loadManifest(id);
  const idx = m.assets.findIndex((a) => a.scene_id === sceneId);
  if (idx < 0) throw new Error(`Không có cảnh ${sceneId}`);
  const c = m.assets[idx].candidates.find((x) => x.provider_id === providerId);
  if (!c) throw new Error(`Cảnh ${sceneId} không có ứng viên ${providerId}`);
  const type = providerId.startsWith('pexels-photo') ? 'image' : 'video';
  m.assets[idx] = applyCandidate(m.assets[idx], {...c, type}, id);
  await saveManifest(m);
};

const download = async (url: string, dest: string) => {
  if (!allowedDownloadHost(url)) throw new Error(`Không tự động tải từ nguồn ngoài danh sách cho phép: ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Tải thất bại (${res.status}): ${url}`);
  await mkdir(path.dirname(dest), {recursive: true});
  const tmp = `${dest}.part`;
  await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
  await rename(tmp, dest);
};

/**
 * Tải các asset đã chọn (chỉ nguồn Pexels) rồi kiểm tra toàn bộ.
 * Asset người dùng phải nằm sẵn trong repo; asset tự tạo được tạo lại khi thiếu.
 */
export const fetchAndCheckAssets = async (id: string, opts: {log?: Log} = {}) => {
  const log = opts.log ?? console.log;
  const m = await loadManifest(id);
  for (let i = 0; i < m.assets.length; i++) {
    const a = m.assets[i];
    if (a.path && a.source) {
      const dest = path.join(ROOT, 'public', a.path);
      if (a.source.provider === 'pexels' && a.source.download_url) {
        const stale = existsSync(dest) && a.file && (await sha256File(dest)) !== a.file.sha256;
        if (!existsSync(dest) || stale) {
          log(`  ${a.scene_id}: tải ${a.source.page_url}`);
          await download(a.source.download_url, dest);
        }
      } else if (a.source.provider === 'generated' && !existsSync(dest)) {
        log(`  ${a.scene_id}: tạo lại footage giữ chỗ`);
        await generatePlaceholderClip(dest, a.scene_id);
      }
    }
    m.assets[i] = await checkAsset(a);
    const c = m.assets[i].checks!;
    log(`  ${a.scene_id}: ${c.ok ? 'OK' : `LỖI — ${c.problems.join('; ')}`}`);
  }
  await saveManifest(m);
  return m;
};

export const assetsReport = (m: AssetManifest) => {
  const missing = m.assets.filter((a) => !a.checks?.ok);
  const placeholders = m.assets.filter((a) => a.source?.provider === 'generated');
  return {total: m.assets.length, missing, placeholders, ok: missing.length === 0};
};

/** Gán asset người dùng cung cấp (file đã nằm trong repo) cho một cảnh. */
export const addUserAsset = async (
  id: string,
  sceneId: string,
  filePath: string,
  meta: {license: string; author?: string; pageUrl?: string; notes?: string; trimStart?: number},
) => {
  if (!(LICENSES as readonly string[]).includes(meta.license)) {
    throw new Error(`Giấy phép phải là một trong: ${LICENSES.join(', ')}`);
  }
  const absFile = path.isAbsolute(filePath) ? filePath : path.join(ROOT, filePath);
  if (!existsSync(absFile)) throw new Error(`Không tìm thấy file: ${filePath}`);
  const ext = path.extname(absFile).toLowerCase();
  const type = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? 'image' : 'video';
  // file phải nằm trong public/ để engine đọc được; nếu không thì chép vào public/footage/user/
  const publicDir = path.join(ROOT, 'public') + path.sep;
  let inPublic = absFile;
  if (!absFile.startsWith(publicDir)) {
    inPublic = path.join(ROOT, 'public/footage/user', id, `${sceneId}${ext}`);
    await mkdir(path.dirname(inPublic), {recursive: true});
    await copyFile(absFile, inPublic);
  }
  const m = await loadManifest(id);
  const idx = m.assets.findIndex((a) => a.scene_id === sceneId);
  if (idx < 0) throw new Error(`Không có cảnh ${sceneId}`);
  m.assets[idx] = await checkAsset({
    ...m.assets[idx],
    type,
    status: 'candidate',
    path: rel(inPublic).replace(/^public\//, ''),
    trim_start_seconds: meta.trimStart ?? 0,
    source: {
      provider: 'user',
      license: meta.license as License,
      page_url: meta.pageUrl ?? null,
      download_url: null,
      author: meta.author ?? null,
      author_url: null,
      license_url: null,
      retrieved_at: nowIso(),
      notes: meta.notes ?? null,
    },
    file: null,
    checks: null,
  });
  await saveManifest(m);
  return m.assets[idx];
};

const PLACEHOLDER_PALETTES = [
  ['0x2b1e16', '0x9c7350', '0xe6c79c'],
  ['0x1f1b17', '0x6b5444', '0xd8c3a0'],
  ['0x24211c', '0x7c8a6e', '0xe9e2cf'],
  ['0x2e2219', '0xa77e57', '0xf0d6ad'],
  ['0x1c1a19', '0x5a4a3e', '0xcbb89a'],
  ['0x262420', '0x8d9b80', '0xf3efe4'],
];

/** Footage giữ chỗ: ánh sáng ấm trôi chậm (tự tạo bằng FFmpeg, giấy phép self-generated). */
export const generatePlaceholderClip = async (dest: string, sceneId: string, seconds = 14) => {
  const n = Number(sceneId.replace(/\D/g, '')) || 1;
  const [c0, c1, c2] = PLACEHOLDER_PALETTES[(n - 1) % PLACEHOLDER_PALETTES.length];
  await mkdir(path.dirname(dest), {recursive: true});
  await runOrThrow('ffmpeg', [
    '-y', '-v', 'error', '-f', 'lavfi',
    '-i', `gradients=s=720x1280:r=30:d=${seconds}:type=radial:nb_colors=3:c0=${c0}:c1=${c1}:c2=${c2}:x0=${100 + n * 37}:y0=${180 + n * 23}:x1=620:y1=1180:speed=0.004:seed=${n}`,
    '-vf', 'gblur=sigma=45,noise=alls=5:allf=t,format=yuv420p',
    '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-movflags', '+faststart',
    dest,
  ]);
};

/** Gắn footage giữ chỗ cho các cảnh chưa có asset (chỉ để thử nghiệm/preview). */
export const placeholderAssets = async (id: string, opts: {log?: Log} = {}) => {
  const log = opts.log ?? console.log;
  const m = await loadManifest(id);
  for (let i = 0; i < m.assets.length; i++) {
    const a = m.assets[i];
    if (a.source && a.source.provider !== 'generated') continue;
    const rp = `footage/${id}/${a.scene_id}.placeholder.mp4`;
    const dest = path.join(ROOT, 'public', rp);
    if (!existsSync(dest)) await generatePlaceholderClip(dest, a.scene_id);
    m.assets[i] = await checkAsset({
      ...a,
      type: 'video',
      status: 'candidate',
      path: rp,
      trim_start_seconds: 0,
      source: {
        provider: 'generated',
        license: 'self-generated',
        page_url: null,
        download_url: null,
        author: 'Ngẫm Cinematic Video Engine (FFmpeg)',
        author_url: null,
        license_url: null,
        retrieved_at: nowIso(),
        notes: 'Footage giữ chỗ tự tạo, không phải cảnh quay thật. Thay bằng footage Pexels hoặc của bạn trước khi đăng.',
      },
      file: null,
      checks: null,
      candidates: a.candidates,
    });
    log(`  ${a.scene_id}: footage giữ chỗ → public/${rp}`);
  }
  await saveManifest(m);
  return m;
};

export const removeAssetFile = async (id: string, sceneId: string) => {
  const m = await loadManifest(id);
  const a = m.assets.find((x) => x.scene_id === sceneId);
  if (a?.path && a.source?.provider !== 'user') await rm(path.join(ROOT, 'public', a.path), {force: true});
};

export {loadStoryboard};

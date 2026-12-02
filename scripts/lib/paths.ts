import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join('/');
export const abs = (p: string) => (path.isAbsolute(p) ? p : path.join(ROOT, p));

export const VIDEO_ID_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;

export const assertVideoId = (id: string) => {
  if (!VIDEO_ID_RE.test(id)) {
    throw new Error(`video_id không hợp lệ: "${id}" (chỉ chữ thường không dấu, số, dấu gạch ngang; 3–81 ký tự)`);
  }
  return id;
};

/** Toàn bộ đường dẫn sản xuất của một video. */
export const videoPaths = (id: string) => {
  assertVideoId(id);
  return {
    narration: path.join(ROOT, 'production/scripts', `${id}.narration.md`),
    storyboard: path.join(ROOT, 'production/storyboards', `${id}.storyboard.json`),
    manifest: path.join(ROOT, 'production/manifests', `${id}.asset-manifest.json`),
    timeline: path.join(ROOT, 'production/timelines', `${id}.timeline.json`),
    approval: path.join(ROOT, 'content/approved', `${id}.approval.json`),
    footageDir: path.join(ROOT, 'public/footage', id),
    voiceDir: path.join(ROOT, 'public/voice', id),
    voiceManifest: path.join(ROOT, 'public/voice', id, 'voice-manifest.json'),
    qcJson: (mode: string) => path.join(ROOT, 'reports/qc', `${id}.${mode}.qc.json`),
    qcMd: (mode: string) => path.join(ROOT, 'reports/qc', `${id}.${mode}.qc.md`),
    output: (mode: string) => path.join(ROOT, 'out', `${id}.${mode}.mp4`),
  };
};

export const MUSIC_CATALOG = path.join(ROOT, 'public/music/catalog.json');

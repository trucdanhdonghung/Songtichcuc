import path from 'node:path';
import {getStyle} from '../../src/styles/presets';
import {BRAND, VIDEO} from '../../src/styles/tokens';
import type {SubtitleCue, Timeline, TimelineScene, TimelineVoiceClip, Transition} from '../../src/types';
import {canonical, sha256, writeJson} from '../lib/io';
import {ROOT, videoPaths} from '../lib/paths';
import type {AssetManifest, Storyboard, VoiceManifest} from '../lib/schema';
import {breakLines, chunkSubtitle, countSyllables} from '../lib/text';

const TRANSITION_FRAMES: Record<Transition, number> = {cut: 0, crossfade: 18, 'dip-to-black': 20};
const LEAD_IN = 0.5; // giây im lặng trước câu đầu
const VOICE_OFFSET = 0.25; // lời đọc bắt đầu sau khi chuyển cảnh lắng xuống
const GAP = 0.55; // ngừng sau mỗi đoạn
const LAST_GAP = 1.0; // ngừng sau thông điệp trước lời kết
const MAX_EXTRA_GAP = 1.4; // tối đa giãn thêm mỗi cảnh để đạt 45 giây

export class TimelineError extends Error {}

export interface TimelineInput {
  storyboard: Storyboard;
  manifest: AssetManifest;
  voice: VoiceManifest;
  music: {file: string} | null;
}

export const buildTimeline = ({storyboard: sb, manifest, voice, music}: TimelineInput): Timeline => {
  const fps = VIDEO.fps;
  const f = (s: number) => Math.round(s * fps);
  const problems: string[] = [];

  const sceneData = sb.scenes.map((s) => {
    const a = manifest.assets.find((x) => x.scene_id === s.id);
    const v = voice.scenes[s.id];
    if (!a || !a.path || !a.checks?.ok) problems.push(`${s.id}: asset chưa sẵn sàng (${a?.checks?.problems.join('; ') ?? 'chưa kiểm tra'})`);
    if (!v) problems.push(`${s.id}: chưa có lời đọc`);
    return {s, a, v};
  });
  if (problems.length) throw new TimelineError(`Chưa đủ điều kiện dựng timeline:\n- ${problems.join('\n- ')}`);

  const preset = getStyle(sb.style);
  const outroFrames = f(sb.outro.duration_seconds);
  const baseNarration = sceneData.reduce((acc, {v}) => acc + v!.duration_seconds + VOICE_OFFSET + GAP, LEAD_IN);
  const baseTotal = baseNarration + (LAST_GAP - GAP) + sb.outro.duration_seconds;
  // Giãn nhịp đều nếu tổng < 45 giây (không bao giờ nén lời đọc).
  const extra =
    baseTotal < VIDEO.minSeconds ? Math.min(MAX_EXTRA_GAP, (VIDEO.minSeconds + 0.3 - baseTotal) / sceneData.length) : 0;

  const scenes: TimelineScene[] = [];
  const clips: TimelineVoiceClip[] = [];
  const subtitles: SubtitleCue[] = [];
  let cursor = 0;

  sceneData.forEach(({s, a, v}, i) => {
    const isFirst = i === 0;
    const isLast = i === sceneData.length - 1;
    // Style cắt thẳng (thời sự, cổ động…) bỏ crossfade; dip-to-black vẫn giữ làm dấu ngắt.
    const wanted: Transition = preset.hardCuts && s.transition === 'crossfade' ? 'cut' : s.transition;
    const trans: Transition = isFirst ? 'cut' : wanted;
    const transFrames = TRANSITION_FRAMES[trans];
    const voiceStart = cursor + f((isFirst ? LEAD_IN : 0) + VOICE_OFFSET);
    const voiceFrames = Math.ceil(v!.duration_seconds * fps);
    const gap = f((isLast ? LAST_GAP : GAP) + extra);
    const narrationEnd = voiceStart + voiceFrames + gap;
    // Cảnh cuối chạy tiếp dưới lời kết để nền kem tan dần lên footage.
    const end = isLast ? narrationEnd + outroFrames : narrationEnd;
    const durationInFrames = end - cursor;

    // Footage ngắn hơn cảnh → làm chậm (tối đa còn 0,5×); ngắn hơn nữa → lỗi.
    let playbackRate = 1;
    if (a!.type === 'video') {
      const available = (a!.file?.duration_seconds ?? 0) - a!.trim_start_seconds;
      const needed = (durationInFrames + transFrames) / fps;
      if (available < needed) {
        playbackRate = Math.floor((available / needed) * 1000) / 1000;
        if (playbackRate < 0.5) {
          throw new TimelineError(
            `${s.id}: footage chỉ dài ${available.toFixed(1)}s, cảnh cần ${needed.toFixed(1)}s. Chọn footage dài hơn hoặc rút gọn lời đọc.`,
          );
        }
      }
    }

    scenes.push({
      id: s.id,
      startFrame: cursor,
      durationInFrames,
      asset: {
        src: a!.path!,
        type: a!.type,
        trimStartSeconds: a!.trim_start_seconds,
        playbackRate,
        placeholder: a!.source?.provider === 'generated',
      },
      camera: s.camera,
      transitionIn: trans,
      transitionFrames: transFrames,
    });
    clips.push({sceneId: s.id, src: v!.file, startFrame: voiceStart, durationInFrames: voiceFrames});

    // Phụ đề: chia đoạn, phân bổ thời gian theo số âm tiết (+ trọng số ngừng nghỉ).
    const chunks = chunkSubtitle(s.subtitle ?? s.narration);
    const weights = chunks.map((c) => countSyllables(c) + 1.2);
    const totalW = weights.reduce((x, y) => x + y, 0);
    let t = voiceStart;
    chunks.forEach((text, k) => {
      const len = Math.round((weights[k] / totalW) * voiceFrames);
      const start = t;
      const endCue = k === chunks.length - 1 ? Math.min(voiceStart + voiceFrames + f(0.35), narrationEnd) : start + len;
      subtitles.push({text: breakLines(text), startFrame: start, endFrame: Math.max(endCue, start + f(0.9))});
      t = start + len;
    });

    cursor = narrationEnd;
  });

  const outroStart = cursor;
  const durationInFrames = outroStart + outroFrames;
  const seconds = durationInFrames / fps;
  if (seconds > VIDEO.maxSeconds) {
    throw new TimelineError(`Video dài ${seconds.toFixed(1)}s (> ${VIDEO.maxSeconds}s). Hãy rút gọn lời đọc.`);
  }
  if (seconds < VIDEO.minSeconds) {
    throw new TimelineError(`Video chỉ ${seconds.toFixed(1)}s (< ${VIDEO.minSeconds}s) dù đã giãn nhịp. Hãy viết thêm lời đọc.`);
  }

  // Phụ đề không được chồng lên nhau.
  for (let i = 1; i < subtitles.length; i++) {
    if (subtitles[i].startFrame < subtitles[i - 1].endFrame) subtitles[i - 1].endFrame = subtitles[i].startFrame;
  }

  return {
    version: 1,
    videoId: sb.video_id,
    title: sb.title,
    fps,
    width: VIDEO.width,
    height: VIDEO.height,
    durationInFrames,
    scenes,
    voice: clips,
    voiceProvider: voice.provider,
    subtitles,
    music: music ? {src: music.file, volume: 0.34, duckedVolume: 0.13} : null,
    outro: {
      startFrame: outroStart,
      durationInFrames: outroFrames,
      brandName: BRAND.name,
      message: sb.outro.message,
      tagline: sb.outro.tagline,
    },
    grade: sb.grade,
    style: preset.id,
  };
};

export const timelineHash = (t: Timeline) => sha256(canonical(t)).slice(0, 24);

export const writeTimeline = async (t: Timeline) => {
  await writeJson(videoPaths(t.videoId).timeline, t);
  return path.relative(ROOT, videoPaths(t.videoId).timeline);
};

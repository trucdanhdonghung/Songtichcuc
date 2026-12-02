import {existsSync} from 'node:fs';
import {mkdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {mediaDuration, runOrThrow} from '../lib/ffmpeg';
import {readJson, sha256, writeJson} from '../lib/io';
import {ROOT, rel, videoPaths} from '../lib/paths';
import {VoiceManifestSchema, type Storyboard, type VoiceManifest} from '../lib/schema';
import {FptTTS} from './fpt';
import {MockTTS} from './mock';
import type {TTSProvider} from './types';
import {ViettelTTS} from './viettel';

export type ProviderName = 'fpt' | 'viettel' | 'mock';

/** Chọn adapter theo tên. Thiếu key → lỗi rõ ràng, hoặc mock nếu được phép. */
export const createProvider = (
  name: ProviderName,
  opts: {allowMockFallback?: boolean; env?: NodeJS.ProcessEnv} = {},
): {provider: TTSProvider; fellBack: boolean; reason: string | null} => {
  const env = opts.env ?? process.env;
  if (name === 'mock') return {provider: new MockTTS(), fellBack: false, reason: null};
  const key = name === 'fpt' ? env.FPT_API_KEY : env.VIETTEL_TTS_TOKEN;
  const keyName = name === 'fpt' ? 'FPT_API_KEY' : 'VIETTEL_TTS_TOKEN';
  if (!key) {
    if (opts.allowMockFallback) {
      return {provider: new MockTTS(), fellBack: true, reason: `Chưa cấu hình ${keyName} → dùng MOCK (im lặng)`};
    }
    throw new Error(`Chưa cấu hình ${keyName}. Thêm vào GitHub Secrets, hoặc chạy với giọng mock để thử.`);
  }
  return {provider: name === 'fpt' ? new FptTTS(key) : new ViettelTTS(key), fellBack: false, reason: null};
};

/** Chuẩn hóa: mono 44.1 kHz, mp3, cân bằng âm lượng (bỏ qua với mock im lặng). */
const normalizeAudio = async (input: string, output: string, loudnorm: boolean) => {
  await runOrThrow('ffmpeg', [
    '-y', '-v', 'error', '-i', input,
    ...(loudnorm ? ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11'] : []),
    '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k',
    output,
  ]);
};

/**
 * Tạo lời đọc cho từng cảnh, lưu tại public/voice/<video>/.
 * Có cache theo nội dung: chỉ gọi API cho cảnh mới/sửa lời → tiết kiệm chi phí.
 */
export const generateVoice = async (
  sb: Storyboard,
  opts: {provider?: ProviderName; allowMock?: boolean; log?: (s: string) => void} = {},
) => {
  const log = opts.log ?? console.log;
  const p = videoPaths(sb.video_id);
  const wanted = opts.provider ?? sb.voice.provider;
  const {provider, fellBack, reason} = createProvider(wanted, {allowMockFallback: opts.allowMock});
  if (reason) log(`⚠ ${reason}`);

  const prev: VoiceManifest | null = existsSync(p.voiceManifest)
    ? await readJson(p.voiceManifest, VoiceManifestSchema)
    : null;
  const manifest: VoiceManifest = {
    video_id: sb.video_id,
    provider: provider.name,
    voice: sb.voice.voice,
    speed: sb.voice.speed,
    scenes: {},
  };
  await mkdir(p.voiceDir, {recursive: true});

  for (const scene of sb.scenes) {
    const textHash = sha256(`${provider.name}|${sb.voice.voice}|${sb.voice.speed}|${scene.narration}`).slice(0, 16);
    const cached = prev?.scenes[scene.id];
    if (cached && cached.text_hash === textHash && existsSync(path.join(ROOT, 'public', cached.file))) {
      manifest.scenes[scene.id] = cached;
      log(`  ${scene.id}: dùng lại lời đọc đã có`);
      continue;
    }
    const result = await provider.synthesize({text: scene.narration, voice: sb.voice.voice, speed: sb.voice.speed});
    const raw = path.join(p.voiceDir, `${scene.id}.raw.${result.format}`);
    const fileName = provider.isMock ? `${scene.id}.mock.mp3` : `${scene.id}.mp3`;
    const out = path.join(p.voiceDir, fileName);
    await writeFile(raw, result.audio);
    await normalizeAudio(raw, out, !provider.isMock);
    await rm(raw, {force: true});
    // xóa file của nhà cung cấp khác cho cùng cảnh để tránh nhầm lẫn
    for (const other of [`${scene.id}.mp3`, `${scene.id}.mock.mp3`]) {
      if (other !== fileName) await rm(path.join(p.voiceDir, other), {force: true});
    }
    const duration = await mediaDuration(out);
    manifest.scenes[scene.id] = {
      text_hash: textHash,
      file: rel(out).replace(/^public\//, ''),
      duration_seconds: Math.round(duration * 1000) / 1000,
      mock: provider.isMock,
    };
    log(`  ${scene.id}: ${provider.isMock ? 'mock' : provider.name} ${duration.toFixed(2)}s`);
  }
  await writeJson(p.voiceManifest, manifest);
  return {manifest, mock: provider.isMock, fellBack};
};

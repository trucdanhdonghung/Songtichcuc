import {readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {runOrThrow} from '../lib/ffmpeg';
import {estimateSpeechSeconds} from '../lib/text';
import type {TTSProvider, TTSRequest, TTSResult} from './types';

/**
 * Mock TTS: tạo file IM LẶNG có độ dài bằng thời lượng đọc ước tính.
 * Dùng để kiểm thử nhịp cảnh, phụ đề, render khi chưa có API key.
 * KHÔNG phải giọng đọc thật — báo cáo QC và trạng thái video luôn ghi "mock".
 */
export class MockTTS implements TTSProvider {
  readonly name = 'mock' as const;
  readonly isMock = true;

  async synthesize(req: TTSRequest): Promise<TTSResult> {
    const factor = 1 - Math.max(-3, Math.min(3, req.speed)) * 0.08;
    const seconds = Math.max(1, estimateSpeechSeconds(req.text) * factor);
    const out = path.join(tmpdir(), `mock-tts-${process.pid}-${Date.now()}.wav`);
    await runOrThrow('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
      '-t', seconds.toFixed(3),
      out,
    ]);
    const audio = await readFile(out);
    await rm(out, {force: true});
    return {audio, format: 'wav'};
  }
}

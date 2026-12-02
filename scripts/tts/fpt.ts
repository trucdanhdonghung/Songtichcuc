import {TTSError, sleep, withRetry, type FetchLike, type TTSProvider, type TTSRequest, type TTSResult} from './types';

/**
 * FPT AI Speech — Text to Speech v5.
 * Luồng: POST văn bản → nhận URL file "async" → chờ file sẵn sàng → tải mp3.
 * API key đọc từ biến môi trường FPT_API_KEY (GitHub Secret), không bao giờ hardcode.
 *
 * LƯU Ý: adapter được kiểm thử bằng mock HTTP; chưa gọi API thật vì chưa có key.
 * Nếu FPT đổi endpoint/định dạng, sửa FPT_TTS_URL hoặc biến môi trường FPT_TTS_URL.
 */
export const FPT_TTS_URL = 'https://api.fpt.ai/hmi/tts/v5';
export const FPT_VOICES = ['banmai', 'thuminh', 'myan', 'giahuy', 'lannhi', 'leminh', 'linhsan', 'minhquang'];
const MAX_CHARS = 5000;

export class FptTTS implements TTSProvider {
  readonly name = 'fpt' as const;
  readonly isMock = false;

  constructor(
    private readonly apiKey: string,
    private readonly opts: {fetch?: FetchLike; url?: string; pollIntervalMs?: number; pollTimeoutMs?: number} = {},
  ) {
    if (!apiKey) throw new TTSError('Thiếu FPT_API_KEY', false);
  }

  private get http(): FetchLike {
    return this.opts.fetch ?? ((u, i) => fetch(u, i));
  }

  async synthesize(req: TTSRequest): Promise<TTSResult> {
    const text = req.text.trim();
    if (text.length < 3) throw new TTSError('Văn bản quá ngắn (< 3 ký tự)', false);
    if (text.length > MAX_CHARS) throw new TTSError(`Văn bản quá dài (> ${MAX_CHARS} ký tự)`, false);
    const speed = String(Math.max(-3, Math.min(3, Math.round(req.speed))));

    const asyncUrl = await withRetry(async () => {
      let res: Response;
      try {
        res = await this.http(this.opts.url ?? process.env.FPT_TTS_URL ?? FPT_TTS_URL, {
          method: 'POST',
          headers: {'api-key': this.apiKey, voice: req.voice, speed, format: 'mp3', 'Content-Type': 'text/plain; charset=utf-8'},
          body: text,
        });
      } catch (e) {
        throw new TTSError(`Không kết nối được FPT AI: ${(e as Error).message}`, true);
      }
      if (res.status === 401 || res.status === 403) throw new TTSError('FPT AI từ chối API key (401/403)', false, res.status);
      if (res.status === 429 || res.status >= 500) throw new TTSError(`FPT AI tạm lỗi (${res.status})`, true, res.status);
      if (!res.ok) throw new TTSError(`FPT AI lỗi ${res.status}: ${(await res.text()).slice(0, 300)}`, false, res.status);
      const json = (await res.json()) as {async?: string; error?: number; message?: string};
      if (json.error && json.error !== 0) throw new TTSError(`FPT AI báo lỗi ${json.error}: ${json.message ?? ''}`, false);
      if (!json.async) throw new TTSError('FPT AI không trả về URL file âm thanh', false);
      return json.async;
    });

    // File được sinh bất đồng bộ: thử tải cho tới khi có (hoặc hết thời gian).
    const deadline = Date.now() + (this.opts.pollTimeoutMs ?? 90_000);
    const interval = this.opts.pollIntervalMs ?? 1500;
    while (Date.now() < deadline) {
      try {
        const r = await this.http(asyncUrl);
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 1000) return {audio: buf, format: 'mp3'};
        }
      } catch {
        // mạng chập chờn: thử lại ở vòng sau
      }
      await sleep(interval);
    }
    throw new TTSError('Hết thời gian chờ FPT AI tạo file âm thanh', true);
  }
}

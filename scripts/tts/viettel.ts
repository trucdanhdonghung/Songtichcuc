import {TTSError, withRetry, type FetchLike, type TTSProvider, type TTSRequest, type TTSResult} from './types';

/**
 * Viettel AI TTS — adapter THỬ NGHIỆM (chưa kiểm chứng với API thật).
 * Token đọc từ VIETTEL_TTS_TOKEN. Endpoint có thể đổi qua VIETTEL_TTS_URL.
 * Trước khi dùng cho video thật: đối chiếu tài liệu chính thức của Viettel AI
 * (tên trường, mã giọng, dải tốc độ) và chạy `npm run ngam -- voice:test --provider viettel`.
 */
export const VIETTEL_TTS_URL = 'https://viettelai.vn/tts/speech_synthesis';

export class ViettelTTS implements TTSProvider {
  readonly name = 'viettel' as const;
  readonly isMock = false;

  constructor(
    private readonly token: string,
    private readonly opts: {fetch?: FetchLike; url?: string} = {},
  ) {
    if (!token) throw new TTSError('Thiếu VIETTEL_TTS_TOKEN', false);
  }

  async synthesize(req: TTSRequest): Promise<TTSResult> {
    const http = this.opts.fetch ?? ((u: string, i?: RequestInit) => fetch(u, i));
    // Quy đổi tốc độ dự án (-3…3) sang hệ số (0.7…1.3).
    const speed = Math.round((1 + Math.max(-3, Math.min(3, req.speed)) * 0.1) * 100) / 100;
    return withRetry(async () => {
      let res: Response;
      try {
        res = await http(this.opts.url ?? process.env.VIETTEL_TTS_URL ?? VIETTEL_TTS_URL, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', accept: '*/*'},
          body: JSON.stringify({
            text: req.text,
            voice: req.voice,
            speed,
            tts_return_option: 3,
            token: this.token,
            without_filter: false,
          }),
        });
      } catch (e) {
        throw new TTSError(`Không kết nối được Viettel AI: ${(e as Error).message}`, true);
      }
      if (res.status === 429 || res.status >= 500) throw new TTSError(`Viettel AI tạm lỗi (${res.status})`, true, res.status);
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || type.includes('json')) {
        throw new TTSError(`Viettel AI lỗi ${res.status}: ${(await res.text()).slice(0, 300)}`, false, res.status);
      }
      const audio = Buffer.from(await res.arrayBuffer());
      if (audio.length < 1000) throw new TTSError('Viettel AI trả về file âm thanh rỗng', true);
      return {audio, format: 'mp3' as const};
    });
  }
}

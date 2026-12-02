export interface TTSRequest {
  text: string;
  /** Mã giọng của nhà cung cấp (vd FPT: banmai, leminh; Viettel: hn-quynhanh…). */
  voice: string;
  /** Tốc độ chuẩn hóa của dự án: -3 (chậm) … 0 (thường) … +3 (nhanh). */
  speed: number;
}

export interface TTSResult {
  audio: Buffer;
  /** Định dạng file trả về để lưu đúng đuôi. */
  format: 'mp3' | 'wav';
}

export interface TTSProvider {
  readonly name: 'fpt' | 'viettel' | 'mock';
  /** true = không phải giọng thật. Báo cáo QC luôn ghi rõ. */
  readonly isMock: boolean;
  synthesize(req: TTSRequest): Promise<TTSResult>;
}

export class TTSError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'TTSError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thử lại với backoff lũy thừa cho lỗi tạm thời (mạng, 429, 5xx). */
export const withRetry = async <T>(fn: () => Promise<T>, attempts = 4, baseMs = 800): Promise<T> => {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const retryable = e instanceof TTSError ? e.retryable : true;
      if (!retryable || i === attempts - 1) break;
      await sleep(baseMs * 2 ** i);
    }
  }
  throw last;
};

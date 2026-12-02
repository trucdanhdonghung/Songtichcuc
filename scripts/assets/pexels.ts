import type {FetchLike} from '../tts/types';
import type {AssetSource} from '../lib/schema';

/**
 * Tìm footage/ảnh trên Pexels qua API chính thức (cần PEXELS_API_KEY).
 * Chỉ ghi lại metadata do API trả về (tác giả, link trang) — không tự bịa nguồn.
 * Giấy phép: Pexels License (https://www.pexels.com/license/). Người duyệt vẫn
 * kiểm tra nội dung từng cảnh (người có thể nhận diện, nhãn hiệu…) ở GATE 1.
 */
export const PEXELS_LICENSE_URL = 'https://www.pexels.com/license/';
const API = 'https://api.pexels.com';

export interface PexelsCandidate {
  provider_id: string;
  preview_image: string | null;
  width: number;
  height: number;
  duration_seconds: number | null;
  type: 'video' | 'image';
  source: AssetSource;
}

interface PexelsVideoFile {
  file_type: string;
  width: number | null;
  height: number | null;
  fps?: number | null;
  link: string;
}

interface PexelsVideo {
  id: number;
  width: number;
  height: number;
  duration: number;
  url: string;
  image: string;
  user: {name: string; url: string};
  video_files: PexelsVideoFile[];
}

interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  src: {original: string; large2x: string; portrait: string};
}

/** Chọn file mp4 gần 1080 px chiều ngang nhất, ưu tiên dọc, tránh 4K nặng. */
export const pickVideoFile = (files: PexelsVideoFile[]): PexelsVideoFile | null => {
  const mp4 = files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height);
  if (!mp4.length) return null;
  const score = (f: PexelsVideoFile) => {
    const w = f.width!;
    const h = f.height!;
    const short = Math.min(w, h);
    const portrait = h >= w ? 0 : 400;
    const tooSmall = short < 720 ? 2000 : 0;
    return Math.abs(short - 1080) + portrait + tooSmall;
  };
  return [...mp4].sort((a, b) => score(a) - score(b))[0];
};

const allowedDownloadHost = (url: string) => {
  try {
    const h = new URL(url).hostname;
    return h === 'pexels.com' || h.endsWith('.pexels.com');
  } catch {
    return false;
  }
};

export class PexelsClient {
  constructor(
    private readonly apiKey: string,
    private readonly http: FetchLike = (u, i) => fetch(u, i),
  ) {
    if (!apiKey) throw new Error('Thiếu PEXELS_API_KEY');
  }

  private async get<T>(pathAndQuery: string): Promise<T> {
    const res = await this.http(`${API}${pathAndQuery}`, {headers: {Authorization: this.apiKey}});
    if (res.status === 401 || res.status === 403) throw new Error('Pexels từ chối API key (401/403)');
    if (res.status === 429) throw new Error('Pexels: vượt giới hạn số lượt gọi (429). Thử lại sau.');
    if (!res.ok) throw new Error(`Pexels lỗi ${res.status}`);
    return (await res.json()) as T;
  }

  async searchVideos(query: string, perPage = 6): Promise<PexelsCandidate[]> {
    const q = new URLSearchParams({query, orientation: 'portrait', size: 'medium', per_page: String(perPage)});
    const data = await this.get<{videos: PexelsVideo[]}>(`/videos/search?${q}`);
    const now = new Date().toISOString();
    return data.videos.flatMap((v) => {
      const file = pickVideoFile(v.video_files);
      if (!file || !allowedDownloadHost(file.link)) return [];
      return [
        {
          provider_id: `pexels-video-${v.id}`,
          preview_image: v.image ?? null,
          width: file.width!,
          height: file.height!,
          duration_seconds: v.duration,
          type: 'video' as const,
          source: {
            provider: 'pexels' as const,
            license: 'pexels-license' as const,
            page_url: v.url,
            download_url: file.link,
            author: v.user?.name ?? null,
            author_url: v.user?.url ?? null,
            license_url: PEXELS_LICENSE_URL,
            retrieved_at: now,
            notes: null,
          },
        },
      ];
    });
  }

  async searchPhotos(query: string, perPage = 6): Promise<PexelsCandidate[]> {
    const q = new URLSearchParams({query, orientation: 'portrait', per_page: String(perPage)});
    const data = await this.get<{photos: PexelsPhoto[]}>(`/v1/search?${q}`);
    const now = new Date().toISOString();
    return data.photos
      .filter((p) => allowedDownloadHost(p.src.large2x))
      .map((p) => ({
        provider_id: `pexels-photo-${p.id}`,
        preview_image: p.src.portrait,
        width: p.width,
        height: p.height,
        duration_seconds: null,
        type: 'image' as const,
        source: {
          provider: 'pexels' as const,
          license: 'pexels-license' as const,
          page_url: p.url,
          download_url: p.src.large2x,
          author: p.photographer,
          author_url: p.photographer_url,
          license_url: PEXELS_LICENSE_URL,
          retrieved_at: now,
          notes: null,
        },
      }));
  }
}

export {allowedDownloadHost};

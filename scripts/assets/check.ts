import {existsSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import path from 'node:path';
import {ffprobe, parseRate} from '../lib/ffmpeg';
import {nowIso, sha256File} from '../lib/io';
import {ROOT} from '../lib/paths';
import {LICENSES, type AssetEntry, type AssetSource, type FileInfo} from '../lib/schema';

const VIDEO_CODECS = ['h264', 'hevc', 'vp8', 'vp9', 'av1', 'prores', 'mpeg4'];
const IMAGE_CODECS = ['mjpeg', 'png', 'webp'];
const VIDEO_EXT = ['.mp4', '.mov', '.webm', '.m4v'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];

/** Kiểm tra giấy phép: thiếu bằng chứng = chặn. Không bao giờ tự suy diễn quyền sử dụng. */
export const licenseProblems = (src: AssetSource | null): string[] => {
  if (!src) return ['Chưa có nguồn/giấy phép'];
  const p: string[] = [];
  if (!(LICENSES as readonly string[]).includes(src.license)) p.push(`Giấy phép không được chấp nhận: ${src.license}`);
  if (src.provider === 'pexels') {
    if (src.license !== 'pexels-license') p.push('Asset Pexels phải mang giấy phép pexels-license');
    if (!src.page_url) p.push('Thiếu link trang Pexels');
    if (!src.author) p.push('Thiếu tên tác giả Pexels');
  }
  if ((src.license === 'cc0' || src.license === 'public-domain') && !src.page_url) {
    p.push('CC0/public-domain phải có link trang nguồn để chứng minh');
  }
  if (src.license === 'licensed' && !src.notes?.trim()) {
    p.push('Giấy phép "licensed" phải ghi chú bằng chứng (hóa đơn, hợp đồng, link) trong notes');
  }
  if (src.provider === 'generated' && src.license !== 'self-generated') {
    p.push('Asset tự tạo phải mang giấy phép self-generated');
  }
  if (src.provider === 'user' && !['owned', 'licensed', 'cc0', 'public-domain'].includes(src.license)) {
    p.push('Asset người dùng cung cấp phải là owned / licensed / cc0 / public-domain');
  }
  return p;
};

export const probeFile = async (absPath: string, type: 'video' | 'image'): Promise<{info: FileInfo; problems: string[]}> => {
  const problems: string[] = [];
  const ext = path.extname(absPath).toLowerCase();
  if (type === 'video' && !VIDEO_EXT.includes(ext)) problems.push(`Đuôi file video không hỗ trợ: ${ext}`);
  if (type === 'image' && !IMAGE_EXT.includes(ext)) problems.push(`Đuôi file ảnh không hỗ trợ: ${ext}`);
  const probe = await ffprobe(absPath);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  if (!v || !v.width || !v.height) throw new Error('Không tìm thấy luồng hình trong file');
  const codecs = type === 'video' ? VIDEO_CODECS : IMAGE_CODECS;
  if (!codecs.includes(v.codec_name)) problems.push(`Codec không hỗ trợ: ${v.codec_name}`);
  const short = Math.min(v.width, v.height);
  if (short < 720) problems.push(`Độ phân giải quá thấp (${v.width}×${v.height}); cần cạnh ngắn ≥ 720`);
  const duration = type === 'video' ? Number(probe.format.duration ?? v.duration) : null;
  if (type === 'video' && (!duration || duration < 2)) problems.push('Footage quá ngắn (< 2 giây)');
  const {size} = await stat(absPath);
  return {
    info: {
      sha256: await sha256File(absPath),
      bytes: size,
      width: v.width,
      height: v.height,
      duration_seconds: duration && Number.isFinite(duration) ? Math.round(duration * 1000) / 1000 : null,
      codec: v.codec_name,
      fps: type === 'video' ? parseRate(v.avg_frame_rate ?? v.r_frame_rate) : null,
    },
    problems,
  };
};

/** Kiểm tra một asset: nguồn, giấy phép, file tồn tại, định dạng, toàn vẹn (sha256). */
export const checkAsset = async (a: AssetEntry): Promise<AssetEntry> => {
  const problems = [...licenseProblems(a.source)];
  let file = a.file;
  if (!a.path) problems.push('Chưa có đường dẫn file');
  else {
    const absPath = path.join(ROOT, 'public', a.path);
    if (!existsSync(absPath)) problems.push(`File không tồn tại: public/${a.path}`);
    else {
      try {
        const res = await probeFile(absPath, a.type);
        problems.push(...res.problems);
        if (a.file && a.file.sha256 !== res.info.sha256 && a.source?.provider !== 'generated') {
          problems.push('sha256 khác với lần kiểm tra trước — file đã bị thay đổi');
        }
        file = res.info;
      } catch (e) {
        problems.push(`Không đọc được file: ${(e as Error).message}`);
      }
    }
  }
  const ok = problems.length === 0;
  return {
    ...a,
    file,
    status: ok ? 'ready' : a.status === 'ready' ? 'candidate' : a.status,
    checks: {checked_at: nowIso(), ok, problems},
  };
};

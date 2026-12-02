import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {parseFrontmatter, stringifyFrontmatter, stripInline, type PostContent} from '../lib/markdown';
import {countSyllables, estimateSpeechSeconds, splitSentences} from '../lib/text';
import {rel} from '../lib/paths';

export interface Narration {
  videoId: string;
  post: string;
  title: string;
  voice: string;
  speed: number;
  provider: 'fpt' | 'viettel' | 'mock';
  status: string;
  /** Mỗi phần tử = lời đọc của một cảnh. */
  scenes: string[];
  message: string;
}

/** Ngân sách lời đọc: 45–60 giây tổng, trừ ~4,5 giây lời kết thương hiệu. */
export const NARRATION_TARGET_SECONDS = {min: 34, ideal: 42, max: 47};

/** Ước lượng thời lượng video: lời đọc + ngừng nghỉ (≈0,8 s/cảnh) + lời kết ~4,5 s. */
export const projectedVideoSeconds = (scenes: string[], outroSeconds = 4.5) =>
  Math.round((0.5 + scenes.reduce((a, s) => a + estimateSpeechSeconds(s) + 0.8, 0) + 0.45 + outroSeconds) * 10) / 10;

/**
 * Bản nháp lời đọc tự động (trích ý từ bài). Luôn ở trạng thái "nhap":
 * người duyệt hoặc Claude phải biên tập lại trước GATE 1.
 */
export const draftNarration = (post: PostContent): {scenes: string[]; message: string} => {
  if (post.reelsNarration?.length) {
    const scenes = post.reelsNarration;
    return {scenes, message: post.message ?? scenes[scenes.length - 1]};
  }
  const message = post.message ?? '';
  const budget = NARRATION_TARGET_SECONDS.ideal - (message ? estimateSpeechSeconds(message) : 0);
  // Lấy câu theo vòng: câu 1 của mọi đoạn, rồi câu 2… (giữ ý chính của từng đoạn),
  // sau đó sắp lại theo thứ tự gốc để mạch kể không bị đảo.
  const all = post.paragraphs.flatMap((p, pi) => splitSentences(p).map((s, si) => ({s, pi, si})));
  const priority = [...all].sort((a, b) => a.si - b.si || a.pi - b.pi);
  const chosen: typeof all = [];
  let used = 0;
  for (const c of priority) {
    const d = estimateSpeechSeconds(c.s);
    if (countSyllables(c.s) > 32 || used + d > budget) continue;
    chosen.push(c);
    used += d;
  }
  const picked = chosen.sort((a, b) => a.pi - b.pi || a.si - b.si).map((c) => c.s);
  // Gom câu thành cảnh ~14–28 âm tiết (khoảng 5–9 giây).
  const scenes: string[] = [];
  let cur = '';
  for (const s of picked) {
    const next = cur ? `${cur} ${s}` : s;
    if (cur && countSyllables(next) > 28) {
      scenes.push(cur);
      cur = s;
    } else cur = next;
  }
  if (cur) scenes.push(cur);
  if (message) scenes.push(message);
  return {scenes, message};
};

export const renderNarrationMd = (n: Omit<Narration, 'status'> & {status?: string}) => {
  const body = [
    `# ${n.title}`,
    '',
    '<!--',
    'Lời đọc cho Reels. MỖI ĐOẠN (cách nhau một dòng trống) = MỘT CẢNH.',
    'Sửa thoải mái: câu ngắn, dễ đọc thành tiếng. Lời đọc khoảng 34–47 giây (≈100–135 âm tiết)\nđể cả video (kèm ngừng nghỉ + lời kết) nằm trong 45–60 giây.',
    'Đoạn cuối nên là thông điệp. Sau khi sửa, chạy lại bước "storyboard".',
    '-->',
    '',
    ...n.scenes.flatMap((s) => [s, '']),
  ].join('\n');
  return stringifyFrontmatter(
    {
      video_id: n.videoId,
      post: n.post,
      voice_provider: n.provider,
      voice: n.voice,
      speed: n.speed,
      trang_thai: n.status ?? 'nhap',
    },
    body,
  );
};

export const readNarration = async (file: string): Promise<Narration> => {
  if (!existsSync(file)) throw new Error(`Chưa có lời đọc: ${rel(file)}`);
  const {data, body} = parseFrontmatter(await readFile(file, 'utf8'));
  const noComments = body.replace(/<!--[\s\S]*?-->/g, '');
  const titleMatch = noComments.match(/^#\s+(.+)$/m);
  const scenes = noComments
    .replace(/^#\s+.+$/m, '')
    .split(/\n\s*\n/)
    .map((p) => stripInline(p.replace(/\n/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const provider = (data.voice_provider ?? 'fpt') as Narration['provider'];
  if (!['fpt', 'viettel', 'mock'].includes(provider)) throw new Error(`voice_provider không hỗ trợ: ${provider}`);
  return {
    videoId: data.video_id,
    post: data.post ?? '',
    title: titleMatch?.[1].trim() ?? data.video_id,
    voice: data.voice || 'banmai',
    speed: Number(data.speed ?? 0) || 0,
    provider,
    status: data.trang_thai ?? 'nhap',
    scenes,
    message: scenes[scenes.length - 1] ?? '',
  };
};

export const narrationStats = (scenes: string[]) => {
  const syllables = scenes.reduce((a, s) => a + countSyllables(s), 0);
  const seconds = scenes.reduce((a, s) => a + estimateSpeechSeconds(s), 0);
  return {syllables, seconds: Math.round(seconds * 10) / 10, videoSeconds: projectedVideoSeconds(scenes)};
};

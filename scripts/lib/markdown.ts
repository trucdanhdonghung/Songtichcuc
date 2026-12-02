/** Đọc file Markdown có frontmatter dạng `key: value` (đủ cho định dạng CLAUDE.md). */

export interface ParsedMarkdown {
  data: Record<string, string>;
  body: string;
}

export const parseFrontmatter = (src: string): ParsedMarkdown => {
  const text = src.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return {data: {}, body: text};
  const data: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (kv) data[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return {data, body: text.slice(m[0].length)};
};

export const stringifyFrontmatter = (data: Record<string, string | number>, body: string) =>
  `---\n${Object.entries(data)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')}\n---\n${body.startsWith('\n') ? body : `\n${body}`}`;

/** Bỏ comment HTML, định dạng đậm/nghiêng; giữ chữ. */
export const stripInline = (s: string) =>
  s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

export interface PostContent {
  title: string;
  paragraphs: string[];
  message: string | null;
  question: string | null;
  reelsNarration: string[] | null;
}

/**
 * Tách bài viết theo mẫu CLAUDE.md 3.1:
 * "# Tiêu đề", thân bài, "**Thông điệp:**", "**Câu hỏi tương tác…:**".
 * Nếu bài có mục "## Lời đọc Reels" thì dùng nguyên mục đó làm lời đọc.
 */
export const parsePost = (body: string): PostContent => {
  const noComments = body.replace(/<!--[\s\S]*?-->/g, '');
  const lines = noComments.split('\n');
  let title = '';
  let message: string | null = null;
  let question: string | null = null;
  let reels: string[] | null = null;
  const paragraphs: string[] = [];
  let buf: string[] = [];
  let section: 'body' | 'reels' | 'other' = 'body';
  const flush = () => {
    const p = buf.join(' ').trim();
    if (p) (section === 'reels' ? (reels ??= []) : section === 'body' ? paragraphs : []).push(stripInline(p).trim());
    buf = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (/^#\s+/.test(line) && !title) {
      flush();
      title = stripInline(line.replace(/^#\s+/, ''));
      continue;
    }
    if (/^##\s+/.test(line)) {
      flush();
      section = /lời đọc reels/i.test(line) ? 'reels' : 'other';
      continue;
    }
    const msg = line.match(/^\*\*Thông điệp:\*\*\s*(.*)$/i);
    if (msg) {
      flush();
      message = stripInline(msg[1]).trim() || null;
      continue;
    }
    const q = line.match(/^\*\*Câu hỏi tương tác[^*]*\*\*\s*(.*)$/i);
    if (q) {
      flush();
      question = stripInline(q[1]).trim() || null;
      continue;
    }
    if (!line) {
      flush();
      continue;
    }
    buf.push(line);
  }
  flush();
  return {title, paragraphs, message, question, reelsNarration: reels};
};

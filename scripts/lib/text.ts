/** Xử lý văn bản tiếng Việt: đếm âm tiết, tách câu, chia phụ đề, slug. */

export const normalizeSpaces = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Tiếng Việt: mỗi "từ" cách nhau bởi khoảng trắng là một âm tiết. */
export const countSyllables = (s: string): number =>
  normalizeSpaces(s.replace(/[^\p{L}\p{N}\s]/gu, ' '))
    .split(' ')
    .filter(Boolean).length;

export const stripDiacritics = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');

export const slugify = (s: string, max = 60) =>
  stripDiacritics(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');

/** Tách câu, giữ dấu câu cuối. */
export const splitSentences = (text: string): string[] =>
  normalizeSpaces(text)
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}"“(])/u)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Chia một đoạn lời đọc thành các cue phụ đề ngắn (≤ maxChars),
 * ưu tiên ngắt tại dấu câu, sau đó tại khoảng trắng gần giữa.
 */
/** Từ thường mở đầu một cụm mới — ngắt TRƯỚC các từ này đọc tự nhiên hơn. */
const BREAK_BEFORE = new Set([
  'là', 'để', 'mà', 'thì', 'khi', 'vì', 'nhưng', 'và', 'rồi', 'nên', 'đã', 'sẽ', 'đang', 'làm',
  'chỉ', 'cũng', 'vẫn', 'nếu', 'dù', 'bởi', 'cho', 'với', 'như', 'đến', 'từ', 'trong',
]);

export const chunkSubtitle = (text: string, maxChars = 48): string[] => {
  const out: string[] = [];
  const pieces = splitSentences(text).flatMap((sentence) => {
    if (sentence.length <= maxChars) return [sentence];
    // tách ở dấu phẩy rồi gộp lại tham lam cho tới giới hạn
    const parts = sentence.split(/(?<=[,;:–—])\s+/u);
    const merged: string[] = [];
    for (const part of parts) {
      const last = merged[merged.length - 1];
      if (last && last.length + part.length + 1 <= maxChars) merged[merged.length - 1] = `${last} ${part}`;
      else merged.push(part);
    }
    return merged;
  });
  for (const piece of pieces) {
    let rest = piece.trim();
    while (rest.length > maxChars) {
      const words = rest.split(' ');
      // chọn điểm ngắt: cân bằng độ dài, ưu tiên ngắt trước từ nối, phần đầu ≤ maxChars
      let best = 1;
      let bestScore = Infinity;
      for (let i = 1; i < words.length; i++) {
        const head = words.slice(0, i).join(' ');
        if (head.length > maxChars) break;
        const tail = words.slice(i).join(' ');
        if (tail.length > maxChars * 1.6) continue;
        const natural = BREAK_BEFORE.has(words[i].toLowerCase()) || /[,;:]$/.test(words[i - 1]);
        const score = Math.abs(head.length - Math.min(tail.length, maxChars)) + (natural ? 0 : 22);
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      }
      out.push(words.slice(0, best).join(' '));
      rest = words.slice(best).join(' ');
    }
    if (rest) out.push(rest);
  }
  // gộp các mẩu quá ngắn (≤ 2 âm tiết) vào mẩu trước nếu còn chỗ
  const merged: string[] = [];
  for (const c of out) {
    const prev = merged[merged.length - 1];
    if (prev && countSyllables(c) <= 2 && prev.length + c.length + 1 <= maxChars) {
      merged[merged.length - 1] = `${prev} ${c}`;
    } else merged.push(c);
  }
  return merged;
};

/** Ước lượng thời lượng đọc (giây) với giọng chậm rãi, có ngừng nghỉ. */
export const estimateSpeechSeconds = (text: string, syllablesPerSecond = 3.1): number => {
  const syl = countSyllables(text);
  const pauses = (text.match(/[,;:]/g) ?? []).length * 0.25 + (text.match(/[.!?…]/g) ?? []).length * 0.45;
  return syl / syllablesPerSecond + pauses;
};

/**
 * Chia một cue thành tối đa 2 dòng (mỗi dòng ≤ maxLine ký tự) tại chỗ ngắt tự nhiên:
 * sau dấu phẩy hoặc trước từ nối; không ngắt bên trong ngoặc kép.
 * Trả về chuỗi có "\n" để engine hiển thị đúng như vậy (không để trình duyệt tự ngắt).
 */
/** Từ ghép thường gặp trong nội dung kênh — không bao giờ xuống dòng giữa hai tiếng. */
const COMPOUNDS = new Set(
  [
    'trân trọng', 'hạnh phúc', 'yêu thương', 'bình an', 'bình yên', 'gia đình', 'cuộc sống', 'cuộc đời', 'bận rộn',
    'lớn lao', 'biết ơn', 'tha thứ', 'bao dung', 'tử tế', 'trưởng thành', 'suy ngẫm', 'lặng lẽ', 'thỉnh thoảng',
    'mái nhà', 'bữa cơm', 'mâm cơm', 'người thân', 'cha mẹ', 'bố mẹ', 'ông bà', 'vợ chồng', 'con cái', 'tình thân',
    'thương yêu', 'chân thành', 'niềm tin', 'lòng tốt', 'buông bỏ', 'nhân quả', 'trách nhiệm', 'hy sinh', 'vất vả',
    'mệt mỏi', 'cô đơn', 'kỷ niệm', 'tuổi thơ', 'quê hương', 'điện thoại', 'tin nhắn', 'hôm nay', 'ngày mai',
  ].map((w) => w.toLowerCase()),
);

export const breakLines = (text: string, maxLine = 30): string => {
  if (text.length <= maxLine) return text;
  const words = text.split(' ');
  let best = -1;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const head = words.slice(0, i).join(' ');
    const tail = words.slice(i).join(' ');
    const quotes = (head.match(/["“”]/g) ?? []).length;
    if (quotes % 2 === 1) continue; // đang ở trong ngoặc kép
    const natural = BREAK_BEFORE.has(words[i].toLowerCase()) || /[,;:]$/.test(words[i - 1]);
    const overflow = Math.max(0, head.length - maxLine) + Math.max(0, tail.length - maxLine);
    const splitsCompound = COMPOUNDS.has(`${words[i - 1]} ${words[i]}`.toLowerCase().replace(/[^\p{L} ]/gu, ''));
    const score =
      overflow * 10 + Math.abs(head.length - tail.length) * 0.5 + (natural ? 0 : 16) + (splitsCompound ? 60 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best < 0 ? text : `${words.slice(0, best).join(' ')}\n${words.slice(best).join(' ')}`;
};

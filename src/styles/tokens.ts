/** Nhận diện thương hiệu (CLAUDE.md mục 4) + thông số kỹ thuật video. */

export const BRAND = {
  name: 'Ngẫm chuyện đời – chuyện mình',
  message: 'Hiểu chuyện đời – Hiểu chuyện mình – Sống tốt hơn.',
  tagline: 'Đọc để suy ngẫm. Hiểu để trưởng thành. Sống để yêu thương.',
} as const;

export const COLORS = {
  bgAsh: '#E9E7E2',
  bgCream: '#F3F0E8',
  bgGrey: '#D9D8D4',
  ink: '#1A1A1A',
  brown: '#6B5444',
  green: '#7FA88A',
  subtitle: '#FBF8F1',
} as const;

export const FONTS = {
  body: "'Be Vietnam Pro', sans-serif",
  script: "'Dancing Script', cursive",
} as const;

export const VIDEO = {
  width: 1080,
  height: 1920,
  fps: 30,
  minSeconds: 45,
  maxSeconds: 60,
  previewScale: 2 / 3, // 720 × 1280
} as const;

/**
 * Vùng an toàn cho Reels (tọa độ khung 1080×1920).
 * Đây là quy ước thận trọng của dự án: chừa phía dưới cho caption/tên trang,
 * chừa bên phải cho cột nút tương tác. Không phải số liệu chính thức của Meta.
 */
export const SAFE_ZONE = {
  top: 250,
  bottom: 500,
  left: 80,
  right: 170,
} as const;

export const SUBTITLE = {
  fontSize: 54,
  lineHeight: 1.32,
  maxLines: 2,
  fadeFrames: 5,
} as const;

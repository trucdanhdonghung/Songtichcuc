/**
 * Preset style cho footage: mỗi preset là một "bộ áo" (lọc màu, chất liệu in, chuyển động,
 * hư hại phim, khung chiếu, kiểu phụ đề) phủ lên footage thật của video.
 *
 * Các preset (trừ cinematic-doc) phỏng theo ý tưởng hình ảnh của các style trong thư viện
 * Lemo-Opuscar by Lemomo (LemoLab) — https://github.com/lemomo-ai/lemo-opuscar.
 * Thông số và mã ở đây do dự án tự viết, không chép mã hay văn bản đặc tả của thư viện.
 * Ghi công: docs/STYLES-CREDITS.md.
 *
 * File này dùng chung cho engine (Remotion) và pipeline (Node): chỉ chứa dữ liệu thuần.
 */

export type SubtitleVariant =
  | 'soft' // chữ kem, bóng mờ, nền tối mềm (mặc định của kênh)
  | 'strip' // dải tối ngang đáy khung (phim thời sự cũ)
  | 'plate' // tấm nền tối bo góc theo từng dòng
  | 'paper' // chữ mực trên tấm giấy (các style in ấn nền sáng)
  | 'band' // chữ giấy trên dải màu điểm nhấn (cổ động)
  | 'rule'; // chữ kem + vạch màu điểm nhấn phía trên

/**
 * Chiều cao trang trí thêm (px, khung 1080×1920) của từng kiểu phụ đề ngoài phần chữ:
 * đệm + viền của dải/tấm nền. QC cộng thêm phần này khi đếm số dòng bằng đo pixel.
 * Phải khớp với variantStyle() trong src/components/SubtitleRenderer.tsx.
 */
export const SUBTITLE_DECORATION_PX: Record<SubtitleVariant, number> = {
  soft: 0,
  strip: 34, // đệm 14 + 16, viền 2 + 2
  plate: 16, // đệm 4 + 6 cộng phần nền tràn khỏi hộp chữ
  paper: 16,
  band: 16,
  rule: 21, // vạch 5 + khoảng 16
};

/** Bộ lọc chất liệu (SVG filter) áp lên toàn bộ footage. */
export type Look =
  | {kind: 'none'}
  /** Hai màu mực, mọi sắc độ thành chấm ma trận Bayer. */
  | {kind: 'dither'; ink: string; paper: string; cell: number}
  /** Chấm tram tròn một màu mực trên giấy. */
  | {kind: 'halftone'; ink: string; paper: string; cell: number}
  /** Tram đường ngang, nét dày mỏng theo sắc độ (bản khắc đồng). */
  | {kind: 'line-screen'; ink: string; paper: string; period: number}
  /** Ngưỡng đen/trắng + vệt dao khắc (khắc gỗ). */
  | {kind: 'threshold'; ink: string; paper: string; level: number}
  /** Hai bản mực trong suốt in chồng, lệch bản (in risograph). */
  | {kind: 'riso'; paper: string; inkA: string; inkB: string; cell: number; offset: [number, number]}
  /** Bản đồ màu theo độ sáng (ảnh nhiệt, in mực–giấy). */
  | {kind: 'gradient-map'; stops: string[]; blur: number; discrete?: boolean}
  /** Mảng màu loang có viền mực + nền giấy (màu nước / thủy mặc). */
  | {kind: 'wash'; mono: boolean; ink: string; paper: string; bands: number; blur: number}
  /** Màu cơ bản phẳng + nét viền đen + chấm Ben-Day (pop art). */
  | {kind: 'pop'; paper: string}
  /** Nét sáng cào trên nền nhũ tương đen (khắc trực tiếp lên phim). */
  | {kind: 'scratch'; ground: string; line: string}
  /** Lệch kênh màu như băng video gia đình. */
  | {kind: 'chroma-shift'; shift: number};

export interface StylePreset {
  id: string;
  /** Tên tiếng Việt hiển thị trên giao diện. */
  name: string;
  /** Một câu mô tả cảm giác hình ảnh. */
  summary: string;
  /** Hợp với loại nội dung nào của kênh. */
  suits: string;
  /** Style gốc trong Lemo-Opuscar (null = style riêng của kênh). */
  source: {slug: string; en: string; cn: string} | null;
  /** Lọc CSS áp trước bộ lọc chất liệu. */
  css: string;
  look: Look;
  /** Lớp phủ màu sau footage. */
  tints: {background: string; blend: 'normal' | 'multiply' | 'screen' | 'soft-light' | 'overlay' | 'color'; opacity?: number}[];
  /** null = dùng giá trị trong storyboard. */
  grain: number | null;
  vignette: number | null;
  motion: {
    /** Lấy mẫu chuyển động ở N hình/giây (quay tay, time-lapse); null = mượt 30 fps. */
    stepFps: number | null;
    /** Rung khung phim (px). */
    weave: number;
    /** Nhấp nháy độ sáng (tỉ lệ, 0.035 = ±3,5%). */
    flicker: number;
  };
  damage: {scratches: number; dust: number; tone: 'light' | 'dark' | 'mixed'};
  /** Khung chiếu bo góc, đen bên ngoài. */
  gate: {inset: number; radius: number} | null;
  extras: {
    scanlines?: boolean;
    tiltShift?: boolean;
    benDay?: string;
    /** Trôi cân bằng trắng (độ hue-rotate tối đa). */
    whiteBalanceDrift?: number;
  };
  subtitle: SubtitleVariant;
  /** Lớp tối mềm dưới phụ đề (chỉ cần với phụ đề 'soft'). */
  scrim: boolean;
  /** Đổi crossfade → cắt thẳng (giữ dip-to-black). */
  hardCuts: boolean;
  /** Màu điểm nhấn cho phụ đề 'band' / 'rule'. */
  accent: string;
  /** Mức nặng khi render (ảnh hưởng thời gian chạy Actions). */
  cost: 'nhẹ' | 'vừa' | 'nặng';
}

const lemo = (slug: string, en: string, cn: string) => ({slug, en, cn});
const still = {stepFps: null, weave: 0, flicker: 0};
const clean = {scratches: 0, dust: 0, tone: 'mixed' as const};

export const STYLE_PRESETS = [
  {
    id: 'cinematic-doc',
    name: 'Phim tài liệu ấm (mặc định)',
    summary: 'Màu ấm trầm, hạt phim nhẹ, vignette mềm: nhận diện chuẩn của kênh.',
    suits: 'Mọi trụ cột — đặc biệt gia đình, tình thân, bình an.',
    source: null,
    css: '',
    look: {kind: 'none'},
    tints: [],
    grain: null,
    vignette: null,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'soft',
    scrim: true,
    hardCuts: false,
    accent: '#7FA88A',
    cost: 'nhẹ',
  },
  {
    id: 'silent-film',
    name: 'Phim câm 1920',
    summary: 'Bạc ánh nâu, khung phim rung và nhấp nháy, vết xước, chuyển động 16 hình/giây quay tay.',
    suits: 'Chuyện đời xưa, ký ức, bài học từ ông bà cha mẹ.',
    source: lemo('silent-film', '1920s Silent Film', '1920s 默片'),
    css: 'grayscale(1) sepia(0.32) contrast(1.18) brightness(0.98)',
    look: {kind: 'none'},
    tints: [{background: '#f1e4c8', blend: 'multiply', opacity: 0.35}],
    grain: 0.1,
    vignette: 0.75,
    motion: {stepFps: 16, weave: 2.2, flicker: 0.05},
    damage: {scratches: 3, dust: 4, tone: 'mixed'},
    gate: {inset: 28, radius: 44},
    extras: {},
    subtitle: 'strip',
    scrim: false,
    hardCuts: false,
    accent: '#d9c9a3',
    cost: 'vừa',
  },
  {
    id: 'newsreel',
    name: 'Thời sự điện ảnh xưa',
    summary: 'Bạc ấm đơn sắc trong khung chiếu bo góc, rung khung, nhấp nháy, cắt thẳng.',
    suits: 'Chuyện xưa kể lại, những năm tháng khó khăn, ký ức một thời.',
    source: lemo('newsreel', '1920s Newsreel', '1920s 新闻影片'),
    css: 'grayscale(1) contrast(1.22) brightness(1.02)',
    look: {kind: 'none'},
    tints: [
      {background: '#efe7d6', blend: 'multiply'},
      {background: '#17140f', blend: 'screen'},
    ],
    grain: 0.09,
    vignette: 0.6,
    motion: {stepFps: null, weave: 1.6, flicker: 0.035},
    damage: {scratches: 3, dust: 4, tone: 'light'},
    gate: {inset: 36, radius: 26},
    extras: {},
    subtitle: 'strip',
    scrim: false,
    hardCuts: true,
    accent: '#f3eee4',
    cost: 'vừa',
  },
  {
    id: 'kino-montage',
    name: 'Áp phích cổ động',
    summary: 'Footage in mực đen trên giấy ngà, một màu đỏ duy nhất cho phụ đề, cắt thẳng dứt khoát.',
    suits: 'Ý chí, nỗ lực, trách nhiệm, vượt khó.',
    source: lemo('kino-montage', 'Constructivist Montage', '构成主义蒙太奇'),
    css: 'contrast(1.15)',
    look: {kind: 'gradient-map', stops: ['#141210', '#141210', '#8a8174', '#EDE4D0', '#EDE4D0'], blur: 0},
    tints: [],
    grain: 0.07,
    vignette: 0.25,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'band',
    scrim: false,
    hardCuts: true,
    accent: '#D52B1E',
    cost: 'nhẹ',
  },
  {
    id: 'city-symphony',
    name: 'Giao hưởng thành phố',
    summary: 'Tương phản cong chữ S, vùng sáng ấm, bóng sâu, điểm nhấn cam đèn đường, cắt theo nhịp.',
    suits: 'Nhịp sống đô thị, người đi làm xa, chuyện mưu sinh.',
    source: lemo('city-symphony', 'City Symphony', '城市交响曲'),
    css: 'contrast(1.2) saturate(0.85) brightness(0.96)',
    look: {kind: 'none'},
    tints: [
      {background: 'linear-gradient(180deg, rgba(255,196,140,0.18), rgba(20,30,45,0.25))', blend: 'soft-light'},
    ],
    grain: 0.05,
    vignette: 0.5,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'rule',
    scrim: true,
    hardCuts: true,
    accent: '#D9772F',
    cost: 'nhẹ',
  },
  {
    id: 'tilt-shift',
    name: 'Thế giới tí hon',
    summary: 'Mờ trên dưới như ống kính nghiêng, màu tươi như mô hình, chuyển động giật kiểu time-lapse.',
    suits: 'Nhìn đời từ xa, chuyện nhỏ giữa thế giới lớn (cần footage quay từ trên cao).',
    source: lemo('tilt-shift', 'Tilt-Shift Miniature', '移轴微缩'),
    css: 'saturate(1.5) contrast(1.12) brightness(1.04)',
    look: {kind: 'none'},
    tints: [],
    grain: 0.02,
    vignette: 0.3,
    motion: {stepFps: 12, weave: 0, flicker: 0},
    damage: clean,
    gate: null,
    extras: {tiltShift: true},
    subtitle: 'plate',
    scrim: false,
    hardCuts: false,
    accent: '#7FA88A',
    cost: 'vừa',
  },
  {
    id: 'camcorder-tape',
    name: 'Băng video gia đình',
    summary: 'Ám vàng, lệch kênh màu, vạch quét, cân bằng trắng trôi nhẹ như băng VHS cũ.',
    suits: 'Ký ức tuổi thơ, kỷ niệm gia đình, "ngày ấy".',
    source: lemo('backrooms', 'Liminal Found Footage', '后室录像带'),
    css: 'sepia(0.25) saturate(1.15) contrast(1.08) blur(0.6px)',
    look: {kind: 'chroma-shift', shift: 4},
    tints: [{background: '#f3e3a6', blend: 'multiply', opacity: 0.35}],
    grain: 0.12,
    vignette: 0.45,
    motion: {stepFps: null, weave: 0.8, flicker: 0.02},
    damage: clean,
    gate: null,
    extras: {scanlines: true, whiteBalanceDrift: 6},
    subtitle: 'plate',
    scrim: false,
    hardCuts: false,
    accent: '#f3e3a6',
    cost: 'vừa',
  },
  {
    id: 'one-bit-dither',
    name: 'Chấm điểm 1-bit',
    summary: 'Đúng hai màu: mực gần đen và giấy ngà; mọi sắc độ thành chấm ma trận.',
    suits: 'Đêm, nỗi nhớ, tĩnh lặng, chiêm nghiệm.',
    source: lemo('one-bit-dither', '1-bit Dither', '1-bit 点阵'),
    css: 'contrast(1.1)',
    look: {kind: 'dither', ink: '#16161A', paper: '#E9E6D6', cell: 3},
    tints: [],
    grain: 0,
    vignette: 0,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#E9E6D6',
    cost: 'nặng',
  },
  {
    id: 'halftone-dossier',
    name: 'Tram báo cũ',
    summary: 'Chấm tram tròn một màu mực xanh đen trên giấy kem, như trang báo in cũ.',
    suits: 'Chuyện thường ngày dí dỏm, bài học nhỏ.',
    source: lemo('halftone-dossier', 'Halftone Dossier', '网点档案'),
    css: 'contrast(1.12) brightness(1.04)',
    look: {kind: 'halftone', ink: '#1F2A44', paper: '#F3EBD8', cell: 9},
    tints: [],
    grain: 0,
    vignette: 0.15,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#D9472B',
    cost: 'nặng',
  },
  {
    id: 'risograph',
    name: 'In riso hai màu',
    summary: 'Hai bản mực trong suốt in chồng lệch nhau trên giấy ấm, hạt chấm nhỏ.',
    suits: 'Sống tích cực, biết đủ, những niềm vui giản dị.',
    source: lemo('risograph', 'Risograph Print', '孔版印刷'),
    css: 'contrast(1.08) brightness(1.03)',
    look: {kind: 'riso', paper: '#F4EEE2', inkA: '#3D5588', inkB: '#FF665E', cell: 2, offset: [5, -4]},
    tints: [],
    grain: 0,
    vignette: 0,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#FF665E',
    cost: 'nặng',
  },
  {
    id: 'pop-art',
    name: 'Pop art',
    summary: 'Màu cơ bản phẳng, nét viền đen, chấm Ben-Day đỏ trên giấy.',
    suits: 'Nội dung vui, đồ vật quen thuộc, góc nhìn lạc quan.',
    source: lemo('pop-art', 'Pop Art', '波普艺术'),
    css: 'saturate(1.6) contrast(1.1)',
    look: {kind: 'pop', paper: '#F8F2E2'},
    tints: [],
    grain: 0,
    vignette: 0,
    motion: still,
    damage: clean,
    gate: null,
    extras: {benDay: 'rgba(228,35,43,0.30)'},
    subtitle: 'paper',
    scrim: false,
    hardCuts: true,
    accent: '#E4232B',
    cost: 'nặng',
  },
  {
    id: 'thermal-camera',
    name: 'Camera nhiệt',
    summary: 'Độ sáng thành "nhiệt độ" trên dải màu đen–tím–cam–vàng, hình hơi nhòe như cảm biến nhiệt.',
    suits: 'Hơi ấm tình người, bàn tay, bữa cơm (dùng điểm xuyết, không cả video).',
    source: lemo('thermal-camera', 'Thermal Camera', '热成像'),
    css: 'contrast(1.05)',
    look: {
      kind: 'gradient-map',
      stops: ['#000008', '#120554', '#4D0894', '#991294', '#DB3352', '#FA7812', '#FFBF21', '#FFFADB'],
      blur: 2,
    },
    tints: [],
    grain: 0.05,
    vignette: 0.2,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'plate',
    scrim: false,
    hardCuts: false,
    accent: '#FFBF21',
    cost: 'vừa',
  },
  {
    id: 'ink-wash',
    name: 'Thủy mặc',
    summary: 'Chỉ có mực: từ xám lạnh nhạt đến đen ấm, loang thành từng lớp trên giấy dó.',
    suits: 'Bình an, buông bỏ, đạo lý, chiêm nghiệm sâu.',
    source: lemo('ink-wash', 'Chinese Ink Wash', '中国水墨'),
    css: 'contrast(1.05) brightness(1.08)',
    look: {kind: 'wash', mono: true, ink: '#1B1916', paper: '#F1ECE0', bands: 5, blur: 1.4},
    tints: [],
    grain: 0.03,
    vignette: 0.15,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#B02E22',
    cost: 'nặng',
  },
  {
    id: 'watercolor',
    name: 'Màu nước',
    summary: 'Mảng màu loang trong suốt trên giấy cotton ấm, giấy là màu trắng.',
    suits: 'Gia đình, tuổi thơ, thiên nhiên, những điều dịu dàng.',
    source: lemo('watercolor', 'Watercolor Brush', '水彩笔刷'),
    css: 'saturate(0.9) brightness(1.06)',
    look: {kind: 'wash', mono: false, ink: '#3B2F26', paper: '#F6EFE2', bands: 5, blur: 2.2},
    tints: [],
    grain: 0.02,
    vignette: 0.12,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#C8442A',
    cost: 'nặng',
  },
  {
    id: 'woodcut',
    name: 'Khắc gỗ',
    summary: 'Hai sắc độ mực đen và giấy, ánh sáng chỉ có ở chỗ dao khắc đi qua.',
    suits: 'Chuyện dân gian, nhân quả, bài học xưa.',
    source: lemo('woodcut', 'Woodcut Print', '木刻版画'),
    css: 'contrast(1.25)',
    look: {kind: 'threshold', ink: '#15120F', paper: '#EFE6D2', level: 0.45},
    tints: [],
    grain: 0,
    vignette: 0.1,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#A6461F',
    cost: 'nặng',
  },
  {
    id: 'engraving',
    name: 'Khắc đồng',
    summary: 'Tram đường ngang mảnh, nét dày ở vùng tối và mảnh ở vùng sáng, mực nâu đen trên giấy kem.',
    suits: 'Đạo lý, chuyện xưa, những điều bền vững.',
    source: lemo('engraving', 'Copperplate Engraving', '铜版画'),
    css: 'contrast(1.12) brightness(1.03)',
    look: {kind: 'line-screen', ink: '#2A211B', paper: '#F2EAD8', period: 6},
    tints: [],
    grain: 0,
    vignette: 0.18,
    motion: still,
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'paper',
    scrim: false,
    hardCuts: false,
    accent: '#7A3E26',
    cost: 'nặng',
  },
  {
    id: 'scratch-film',
    name: 'Cào trên phim',
    summary: 'Nền đen nhũ tương, chỉ còn đường viền sáng màu kem rung nhẹ 15 hình/giây (thử nghiệm).',
    suits: 'Những điều xảy ra trong bóng tối, đoạn mở đầu ngắn (thử nghiệm).',
    source: lemo('scratch-film', 'Scratch Film', '胶片直刻'),
    css: 'contrast(1.1)',
    look: {kind: 'scratch', ground: '#050403', line: '#FFF4DC'},
    tints: [],
    grain: 0.06,
    vignette: 0.35,
    motion: {stepFps: 15, weave: 1, flicker: 0.03},
    damage: clean,
    gate: null,
    extras: {},
    subtitle: 'soft',
    scrim: false,
    hardCuts: false,
    accent: '#FFF4DC',
    cost: 'nặng',
  },
] as const satisfies readonly StylePreset[];

export type StyleId = (typeof STYLE_PRESETS)[number]['id'];
export const STYLE_IDS = STYLE_PRESETS.map((p) => p.id) as [StyleId, ...StyleId[]];
export const DEFAULT_STYLE: StyleId = 'cinematic-doc';

export const getStyle = (id: string | undefined | null): StylePreset =>
  (STYLE_PRESETS as readonly StylePreset[]).find((p) => p.id === (id ?? DEFAULT_STYLE)) ?? STYLE_PRESETS[0];

export const isStyleId = (id: string): id is StyleId => (STYLE_IDS as string[]).includes(id);

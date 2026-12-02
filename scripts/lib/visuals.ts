import type {CameraMove, Transition} from '../../src/types';
import {stripDiacritics} from './text';

/**
 * Gợi ý hình ảnh đời thường theo từ khóa trong lời đọc.
 * search_query bằng tiếng Anh để tìm trên Pexels; description tiếng Việt cho người duyệt.
 * Đây chỉ là gợi ý ban đầu — người duyệt (hoặc Claude) sửa trong storyboard ở GATE 1.
 */
interface VisualRule {
  keys: string[];
  description: string;
  query: string;
  mood: string;
}

const RULES: VisualRule[] = [
  {keys: ['nguoi ngoi cho', 'ngoi cho', 'nhin ra cua', 'cho doi'], description: 'Người phụ nữ trung niên ngồi bên mâm cơm, khẽ nhìn ra cửa, ánh đèn vàng', query: 'woman waiting at dinner table looking at door', mood: 'mong ngóng'},
  {keys: ['noi canh', 'ham lai', 'canh'], description: 'Cận cảnh nồi canh trên bếp, hơi nóng bốc lên chậm', query: 'soup pot steam stove close up', mood: 'ấm áp'},
  {keys: ['ve muon', 've tre', 've toi nha', 've nha', 'binh an'], description: 'Người đi làm về muộn bước trên con đường đêm, đèn đường vàng', query: 'person walking home at night street lights', mood: 'trở về'},
  {keys: ['mai nha', 'co nguoi de cho'], description: 'Ô cửa sổ sáng đèn của một căn nhà nhỏ lúc tối', query: 'house window light at night cozy', mood: 'ấm cúng'},
  {keys: ['con ve roi day', 'buoc qua cua', 'tin nhan'], description: 'Cánh cửa mở ra, bóng người bước vào nhà, ánh sáng ấm hắt ra', query: 'door opening coming home warm light', mood: 'đoàn tụ'},
  {keys: ['hanh phuc', 'tran trong', 'ban ron'], description: 'Cả nhà quây quần bên mâm cơm, khung hình rộng, ánh sáng ấm', query: 'family eating dinner together home', mood: 'hạnh phúc'},
  {keys: ['hoi tre', 'phien', 'co sao dau'], description: 'Người trẻ ngồi một mình ở quán, nhìn điện thoại, hờ hững', query: 'young person alone cafe looking at phone night', mood: 'vô tâm'},
  {keys: ['bua com', 'mam com', 'nau com', 'gian bep'], description: 'Gian bếp nhỏ, nồi cơm bốc hơi dưới ánh đèn vàng, bàn tay người mẹ dọn mâm', query: 'family dinner table warm light home cooking', mood: 'ấm áp'},
  {keys: ['me', 'nguoi me'], description: 'Người mẹ trung niên ngồi bên bàn, ánh sáng tự nhiên từ cửa sổ, nét mặt hiền', query: 'mother sitting by window natural light', mood: 'dịu dàng'},
  {keys: ['nguoi cha', 'bo me', 'cha me', 'ong ba'], description: 'Người cha lặng lẽ, bàn tay chai sạn, ánh chiều muộn', query: 'old father hands evening light', mood: 'trầm lắng'},
  {keys: ['dua tre', 'tre nho', 'tuoi tho', 'con tre'], description: 'Đứa trẻ chơi trong sân nhà, ánh nắng chiều, chuyển động chậm', query: 'child playing backyard golden hour slow motion', mood: 'trong trẻo'},
  {keys: ['con mua', 'troi mua', 'mua roi', 'hat mua'], description: 'Mưa rơi trên khung cửa kính, phố mờ phía sau', query: 'rain on window city bokeh', mood: 'suy tư'},
  {keys: ['con duong', 'duong pho', 'tro ve', 'xe co'], description: 'Con đường lúc chạng vạng, đèn xe nối dài, một người đi về', query: 'street at dusk commute walking home', mood: 'mong ngóng'},
  {keys: ['anh den', 'ban dem', 'dem khuya', 'trong dem'], description: 'Ô cửa sổ sáng đèn trong đêm, căn nhà yên tĩnh', query: 'lit window at night cozy home', mood: 'yên bình'},
  {keys: ['dien thoai', 'goi dien'], description: 'Bàn tay cầm điện thoại, màn hình sáng mờ, chần chừ chưa bấm', query: 'hands holding phone thoughtful', mood: 'ngập ngừng'},
  {keys: ['ban be', 'nguoi ban', 'tinh ban'], description: 'Hai người bạn ngồi cạnh nhau bên quán nhỏ, trò chuyện nhẹ nhàng', query: 'two friends talking cafe candid', mood: 'thân tình'},
  {keys: ['ca phe', 'tach tra', 'am tra'], description: 'Tách trà/cà phê bốc khói bên bậu cửa buổi sáng', query: 'cup of tea steam morning window', mood: 'thư thả'},
  {keys: ['buoi sang', 'binh minh', 'mat troi'], description: 'Bình minh qua tán cây, ánh sáng trải dần trên mái nhà', query: 'sunrise through trees soft light', mood: 'hy vọng'},
  {keys: ['buoi chieu', 'hoang hon'], description: 'Hoàng hôn trên cánh đồng, bóng người nhỏ dần', query: 'sunset field silhouette walking', mood: 'chiêm nghiệm'},
  {keys: ['bien', 'song bien', 'mat nuoc'], description: 'Sóng nhẹ vỗ bờ, mặt nước lấp lánh', query: 'calm sea waves shore slow', mood: 'bình an'},
  {keys: ['chiec la', 'la cay', 'hang cay', 'bong hoa'], description: 'Chiếc lá khẽ rung trong gió, nền mờ', query: 'leaves in wind shallow depth of field', mood: 'nhẹ nhàng'},
  {keys: ['nguoi gia', 'tuoi gia', 'toc bac', 'nam thang'], description: 'Đôi bàn tay người già đan vào nhau, ánh sáng bên hiên', query: 'elderly hands close up natural light', mood: 'trân trọng'},
  {keys: ['que nha', 'can nha', 'mai hien', 'que huong'], description: 'Hiên nhà cũ ở quê, nắng xiên qua mái hiên', query: 'old house porch countryside sunlight', mood: 'hoài niệm'},
  {keys: ['lam viec', 'cong viec', 'met moi', 'ban ron'], description: 'Người trẻ ngồi bên bàn làm việc muộn, đèn bàn, thở ra một hơi dài', query: 'tired person working late desk lamp', mood: 'trăn trở'},
  {keys: ['cam on', 'biet on', 'yeu thuong', 'om nhau'], description: 'Hai bàn tay nắm lấy nhau, ánh sáng ấm', query: 'holding hands warm light close up', mood: 'biết ơn'},
];

const FALLBACK: VisualRule = {
  keys: [],
  description: 'Một người lặng lẽ bên cửa sổ, ánh sáng tự nhiên, khoảnh khắc đời thường',
  query: 'person looking out window quiet moment natural light',
  mood: 'suy ngẫm',
};

export const suggestVisual = (narration: string, used: Set<string>) => {
  // So khớp theo ranh giới từ (không dấu) để "con" không khớp nhầm trong từ khác.
  const t = ` ${stripDiacritics(narration).toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const has = (k: string) => t.includes(` ${k.trim()} `);
  // Từ khóa xuất hiện sớm trong câu được ưu tiên (thường là chủ thể của cảnh).
  const pos = (r: VisualRule) => Math.min(...r.keys.filter(has).map((k) => t.indexOf(` ${k.trim()} `)));
  const matches = RULES.filter((r) => r.keys.some(has)).sort((a, b) => pos(a) - pos(b));
  const hit = matches.find((r) => !used.has(r.query)) ?? matches[0] ?? FALLBACK;
  used.add(hit.query);
  return {description: hit.description, search_query: hit.query, mood: hit.mood};
};

const CAMERA_CYCLE: CameraMove[] = ['push-in', 'pan-right', 'parallax', 'pull-out', 'pan-left', 'push-in', 'pan-up'];

export const suggestCamera = (index: number, total: number): CameraMove =>
  index === total - 1 ? 'pull-out' : CAMERA_CYCLE[index % CAMERA_CYCLE.length];

export const suggestTransition = (index: number, total: number): Transition =>
  index === 0 ? 'cut' : index === total - 1 ? 'dip-to-black' : 'crossfade';

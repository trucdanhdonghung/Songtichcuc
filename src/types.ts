/**
 * Kiểu dữ liệu dùng chung giữa pipeline (Node) và video engine (Remotion).
 * timeline.json là "hợp đồng" duy nhất mà engine đọc: engine không tự đoán gì thêm.
 */

export type CameraMove =
  | 'push-in'
  | 'pull-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down'
  | 'parallax'
  | 'static';

export const CAMERA_MOVES: CameraMove[] = [
  'push-in',
  'pull-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down',
  'parallax',
  'static',
];

export type Transition = 'cut' | 'crossfade' | 'dip-to-black';
export const TRANSITIONS: Transition[] = ['cut', 'crossfade', 'dip-to-black'];

export type AssetType = 'video' | 'image';

export interface TimelineAsset {
  /** Đường dẫn tương đối trong thư mục public/ (dùng với staticFile). */
  src: string;
  type: AssetType;
  /** Bỏ qua N giây đầu của footage. */
  trimStartSeconds: number;
  /** < 1 = làm chậm footage cho vừa cảnh (không bao giờ tăng tốc). */
  playbackRate: number;
  /** Footage do hệ thống tự tạo để thử nghiệm, không phải cảnh quay thật. */
  placeholder: boolean;
}

export interface TimelineScene {
  id: string;
  /** Khung hình bắt đầu "chính thức" của cảnh (sau chuyển cảnh). */
  startFrame: number;
  durationInFrames: number;
  asset: TimelineAsset;
  camera: CameraMove;
  transitionIn: Transition;
  /** Số khung hình chồng lấn với cảnh trước (crossfade / dip). */
  transitionFrames: number;
}

export interface TimelineVoiceClip {
  sceneId: string;
  src: string;
  startFrame: number;
  durationInFrames: number;
}

export interface SubtitleCue {
  text: string;
  startFrame: number;
  endFrame: number;
}

export interface TimelineMusic {
  src: string;
  /** Âm lượng khi không có lời đọc. */
  volume: number;
  /** Âm lượng khi đang có lời đọc (ducking). */
  duckedVolume: number;
}

export interface TimelineOutro {
  startFrame: number;
  durationInFrames: number;
  brandName: string;
  message: string;
  tagline: string;
}

export interface TimelineGrade {
  preset: 'warm-muted' | 'neutral-soft';
  /** Độ đậm film grain 0–0.2. */
  grain: number;
  vignette: number;
}

export interface Timeline {
  version: 1;
  videoId: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  scenes: TimelineScene[];
  voice: TimelineVoiceClip[];
  voiceProvider: string;
  subtitles: SubtitleCue[];
  music: TimelineMusic | null;
  outro: TimelineOutro;
  grade: TimelineGrade;
  /** Preset style (src/styles/presets.ts). Thiếu = 'cinematic-doc'. */
  style?: string;
}

export interface CinematicReelProps {
  timeline: Timeline;
  /** 'subtitles-only': chỉ vẽ phụ đề trên nền đen để QC kiểm tra vùng an toàn. */
  qcMode?: 'none' | 'subtitles-only';
  /** Hiển thị khung vùng an toàn (chỉ dùng khi xem trong Studio). */
  showSafeZone?: boolean;
  [key: string]: unknown;
}

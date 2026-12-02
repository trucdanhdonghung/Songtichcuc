import {z} from 'zod';
import {CAMERA_MOVES, TRANSITIONS, type CameraMove, type Transition} from '../../src/types';
import {DEFAULT_STYLE, STYLE_IDS} from '../../src/styles/presets';

/**
 * Giấy phép được chấp nhận. Bất kỳ giá trị nào khác → asset bị chặn.
 * - pexels-license: footage/ảnh tải từ Pexels qua API (ghi rõ tác giả + link trang).
 * - cc0 / public-domain: phải có link trang nguồn chứng minh.
 * - owned: chủ kênh tự quay/chụp hoặc sở hữu bản quyền.
 * - licensed: đã mua/được cấp phép — bắt buộc ghi chú bằng chứng (notes).
 * - self-generated: do hệ thống tự tạo (placeholder), không phải cảnh quay thật.
 */
export const LICENSES = ['pexels-license', 'cc0', 'public-domain', 'owned', 'licensed', 'self-generated'] as const;
export type License = (typeof LICENSES)[number];

export const PROVIDERS = ['pexels', 'user', 'generated'] as const;

const camera = z.enum(CAMERA_MOVES as [CameraMove, ...CameraMove[]]);
const transition = z.enum(TRANSITIONS as [Transition, ...Transition[]]);

export const SourceSchema = z.object({
  provider: z.enum(PROVIDERS),
  license: z.enum(LICENSES),
  page_url: z.string().url().nullable(),
  download_url: z.string().url().nullable(),
  author: z.string().nullable(),
  author_url: z.string().url().nullable(),
  license_url: z.string().url().nullable(),
  retrieved_at: z.string().nullable(),
  notes: z.string().nullable(),
});
export type AssetSource = z.infer<typeof SourceSchema>;

export const FileInfoSchema = z.object({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  duration_seconds: z.number().nonnegative().nullable(),
  codec: z.string(),
  fps: z.number().nullable(),
});
export type FileInfo = z.infer<typeof FileInfoSchema>;

export const CandidateSchema = z.object({
  provider_id: z.string(),
  preview_image: z.string().url().nullable(),
  width: z.number().int(),
  height: z.number().int(),
  duration_seconds: z.number().nullable(),
  source: SourceSchema,
});

export const AssetEntrySchema = z.object({
  id: z.string(),
  scene_id: z.string(),
  type: z.enum(['video', 'image']),
  status: z.enum(['pending', 'candidate', 'ready', 'rejected']),
  /** Đường dẫn trong public/ (vd footage/<video>/s01.mp4). */
  path: z.string().nullable(),
  trim_start_seconds: z.number().nonnegative().default(0),
  source: SourceSchema.nullable(),
  file: FileInfoSchema.nullable(),
  checks: z
    .object({
      checked_at: z.string(),
      ok: z.boolean(),
      problems: z.array(z.string()),
    })
    .nullable(),
  candidates: z.array(CandidateSchema).default([]),
});
export type AssetEntry = z.infer<typeof AssetEntrySchema>;

export const ManifestSchema = z.object({
  version: z.literal(1),
  video_id: z.string(),
  assets: z.array(AssetEntrySchema),
});
export type AssetManifest = z.infer<typeof ManifestSchema>;

export const StoryboardSceneSchema = z.object({
  id: z.string().regex(/^s\d{2}$/),
  order: z.number().int().positive(),
  estimated_duration_seconds: z.number().positive(),
  narration: z.string().min(1),
  /** Phụ đề hiển thị; null = dùng nguyên lời đọc. */
  subtitle: z.string().nullable(),
  visual: z.object({
    description: z.string().min(1),
    search_query: z.string().min(1),
    mood: z.string(),
  }),
  camera,
  transition,
  /** Phản chiếu từ asset-manifest (chỉ đọc; nguồn sự thật là manifest). */
  asset: z.object({
    asset_id: z.string(),
    path: z.string().nullable(),
    type: z.enum(['video', 'image']),
    status: z.string(),
    source: z
      .object({
        provider: z.string(),
        license: z.string(),
        page_url: z.string().nullable(),
        author: z.string().nullable(),
      })
      .nullable(),
  }),
});
export type StoryboardScene = z.infer<typeof StoryboardSceneSchema>;

export const StoryboardSchema = z.object({
  version: z.literal(1),
  video_id: z.string(),
  title: z.string(),
  source_post: z.string(),
  pillar: z.number().int().min(1).max(6).nullable(),
  voice: z.object({
    provider: z.enum(['fpt', 'viettel', 'mock']),
    voice: z.string(),
    speed: z.number().min(-3).max(3),
  }),
  music: z.object({track: z.string().nullable()}),
  grade: z.object({
    preset: z.enum(['warm-muted', 'neutral-soft']),
    grain: z.number().min(0).max(0.2),
    vignette: z.number().min(0).max(1),
  }),
  /** Preset style (src/styles/presets.ts) — đổi style sau GATE 1 phải duyệt lại. */
  style: z.enum(STYLE_IDS).default(DEFAULT_STYLE),
  outro: z.object({
    duration_seconds: z.number().min(2.5).max(8),
    message: z.string(),
    tagline: z.string(),
  }),
  scenes: z.array(StoryboardSceneSchema).min(3).max(14),
});
export type Storyboard = z.infer<typeof StoryboardSchema>;

const gateRecord = z.object({
  approved_by: z.string().min(1),
  approved_at: z.string(),
  note: z.string().nullable(),
});

export const ApprovalSchema = z.object({
  video_id: z.string(),
  gate1: gateRecord.extend({plan_hash: z.string()}).nullable(),
  gate2: gateRecord.extend({timeline_hash: z.string(), preview_run: z.string().nullable()}).nullable(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const VoiceManifestSchema = z.object({
  video_id: z.string(),
  provider: z.string(),
  voice: z.string(),
  speed: z.number(),
  scenes: z.record(
    z.object({
      text_hash: z.string(),
      file: z.string(),
      duration_seconds: z.number().positive(),
      mock: z.boolean(),
    }),
  ),
});
export type VoiceManifest = z.infer<typeof VoiceManifestSchema>;

export const MusicCatalogSchema = z.object({
  tracks: z.array(
    z.object({
      id: z.string(),
      file: z.string(),
      title: z.string(),
      mood: z.string(),
      license: z.enum(LICENSES),
      source_url: z.string().nullable(),
      author: z.string().nullable(),
      generated: z.boolean().default(false),
      notes: z.string().nullable(),
    }),
  ),
});
export type MusicCatalog = z.infer<typeof MusicCatalogSchema>;

/** Kiểm tra timeline.json trước khi đưa vào engine. */
export const TimelineFileSchema = z.object({
  version: z.literal(1),
  videoId: z.string(),
  title: z.string(),
  fps: z.literal(30),
  width: z.literal(1080),
  height: z.literal(1920),
  durationInFrames: z.number().int().positive(),
  scenes: z
    .array(
      z.object({
        id: z.string(),
        startFrame: z.number().int().nonnegative(),
        durationInFrames: z.number().int().positive(),
        asset: z.object({
          src: z.string().min(1),
          type: z.enum(['video', 'image']),
          trimStartSeconds: z.number().nonnegative(),
          playbackRate: z.number().min(0.5).max(1),
          placeholder: z.boolean(),
        }),
        camera,
        transitionIn: transition,
        transitionFrames: z.number().int().nonnegative(),
      }),
    )
    .min(1),
  voice: z.array(
    z.object({
      sceneId: z.string(),
      src: z.string(),
      startFrame: z.number().int().nonnegative(),
      durationInFrames: z.number().int().positive(),
    }),
  ),
  voiceProvider: z.string(),
  subtitles: z.array(
    z.object({text: z.string().min(1), startFrame: z.number().int().nonnegative(), endFrame: z.number().int().positive()}),
  ),
  music: z.object({src: z.string(), volume: z.number().min(0).max(1), duckedVolume: z.number().min(0).max(1)}).nullable(),
  outro: z.object({
    startFrame: z.number().int().nonnegative(),
    durationInFrames: z.number().int().positive(),
    brandName: z.string(),
    message: z.string(),
    tagline: z.string(),
  }),
  grade: z.object({preset: z.enum(['warm-muted', 'neutral-soft']), grain: z.number(), vignette: z.number()}),
  style: z.enum(STYLE_IDS).optional(),
});

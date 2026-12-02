import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {runOrThrow} from '../lib/ffmpeg';
import {readJson} from '../lib/io';
import {MUSIC_CATALOG, ROOT} from '../lib/paths';
import {MusicCatalogSchema} from '../lib/schema';

/**
 * Nhạc nền "ambient pad" tự tổng hợp bằng FFmpeg (không dùng bản ghi của ai):
 * 4 hợp âm ấm, mỗi hợp âm 8 giây, phồng/lặng nhẹ, thêm tiếng vang.
 */
export const generateAmbientPad = async (dest: string, seconds = 75) => {
  // Am(add9) – Fmaj7 – C(add9) – G6, quãng thấp, sóng sin.
  const chords = [
    [110, 164.81, 220, 246.94, 329.63],
    [87.31, 130.81, 174.61, 220, 329.63],
    [65.41, 130.81, 196, 293.66, 329.63],
    [98, 146.83, 196, 246.94, 329.63],
  ];
  const idx = 'mod(floor(t/8),4)';
  const voice = (k: number) =>
    `sin(2*PI*t*if(eq(${idx},0),${chords[0][k]},if(eq(${idx},1),${chords[1][k]},if(eq(${idx},2),${chords[2][k]},${chords[3][k]}))))`;
  const env = 'pow(sin(PI*mod(t,8)/8),0.6)';
  const lfo = '(0.85+0.15*sin(2*PI*t/5.3))';
  const expr = `0.09*${env}*${lfo}*(${[0, 1, 2, 3, 4].map(voice).join('+')})`;
  await mkdir(path.dirname(dest), {recursive: true});
  await runOrThrow('ffmpeg', [
    '-y', '-v', 'error', '-f', 'lavfi',
    '-i', `aevalsrc='${expr}|${expr}':s=44100:d=${seconds}`,
    '-af',
    'lowpass=f=1800,aecho=0.8:0.75:420|780:0.35|0.22,volume=1.6,afade=t=in:d=2,afade=t=out:st=' +
      (seconds - 3) +
      ':d=3,loudnorm=I=-20:TP=-2',
    '-c:a', 'libmp3lame', '-b:a', '160k',
    dest,
  ]);
};

/** Đảm bảo file nhạc của track tồn tại (tạo lại nếu là nhạc tự tổng hợp). */
export const ensureMusic = async (trackId: string | null) => {
  if (!trackId) return null;
  const catalog = await readJson(MUSIC_CATALOG, MusicCatalogSchema);
  const t = catalog.tracks.find((x) => x.id === trackId);
  if (!t) throw new Error(`Không có nhạc "${trackId}" trong public/music/catalog.json`);
  const file = path.join(ROOT, 'public', t.file);
  if (!existsSync(file)) {
    if (!t.generated) throw new Error(`Thiếu file nhạc public/${t.file}`);
    await generateAmbientPad(file);
  }
  return t;
};

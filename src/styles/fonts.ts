import {staticFile} from 'remotion';

/**
 * Font nằm trong public/fonts (giấy phép SIL OFL, lấy từ gói @fontsource).
 * Mỗi font có 2 subset: latin + vietnamese, nạp chủ động để không thiếu dấu khi render.
 */
const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const VIETNAMESE =
  'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB';

const FACES: {family: string; file: string; weight: string; range: string}[] = [
  {family: 'Be Vietnam Pro', file: 'be-vietnam-pro-latin-400-normal.woff2', weight: '400', range: LATIN},
  {family: 'Be Vietnam Pro', file: 'be-vietnam-pro-vietnamese-400-normal.woff2', weight: '400', range: VIETNAMESE},
  {family: 'Be Vietnam Pro', file: 'be-vietnam-pro-latin-600-normal.woff2', weight: '600', range: LATIN},
  {family: 'Be Vietnam Pro', file: 'be-vietnam-pro-vietnamese-600-normal.woff2', weight: '600', range: VIETNAMESE},
  {family: 'Dancing Script', file: 'dancing-script-latin-600-normal.woff2', weight: '600', range: LATIN},
  {family: 'Dancing Script', file: 'dancing-script-vietnamese-600-normal.woff2', weight: '600', range: VIETNAMESE},
];

let pending: Promise<void> | null = null;

export const loadFonts = (): Promise<void> => {
  if (pending) return pending;
  pending = Promise.all(
    FACES.map(async (f) => {
      const face = new FontFace(f.family, `url(${staticFile(`fonts/${f.file}`)}) format('woff2')`, {
        weight: f.weight,
        unicodeRange: f.range,
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
    }),
  ).then(() => undefined);
  return pending;
};

import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {describe, it} from 'node:test';
import {DEFAULT_STYLE, STYLE_PRESETS, SUBTITLE_DECORATION_PX, getStyle, isStyleId} from '../src/styles/presets';
import {StoryboardSchema} from '../scripts/lib/schema';

const CATALOG = 'web/styles/catalog.json';
const PRESETS_JSON = 'web/styles/presets.json';

describe('preset style', () => {
  it('id duy nhất, có mặc định, mọi kiểu phụ đề có số đo trang trí', () => {
    const ids = STYLE_PRESETS.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(STYLE_PRESETS[0].id, DEFAULT_STYLE);
    for (const p of STYLE_PRESETS) assert.ok(p.subtitle in SUBTITLE_DECORATION_PX, p.id);
  });
  it('style lạ → rơi về mặc định', () => {
    assert.equal(getStyle('khong-co').id, DEFAULT_STYLE);
    assert.equal(getStyle(undefined).id, DEFAULT_STYLE);
    assert.ok(isStyleId('newsreel'));
    assert.ok(!isStyleId('khong-co'));
  });
  it('style mặc định giữ nguyên nhận diện kênh (không lọc chất liệu, phụ đề mềm)', () => {
    const d = getStyle(DEFAULT_STYLE);
    assert.equal(d.look.kind, 'none');
    assert.equal(d.subtitle, 'soft');
    assert.equal(d.source, null);
  });
  it('mỗi preset phỏng theo Lemo-Opuscar ghi rõ style gốc', () => {
    for (const p of STYLE_PRESETS.slice(1)) assert.ok(p.source?.slug && p.source.en, p.id);
  });
  it('storyboard cũ không có style → mặc định; style lạ → lỗi', () => {
    const base = JSON.parse(readFileSync('production/storyboards/bua-com-cho-nguoi-ve-muon.storyboard.json', 'utf8'));
    delete base.style;
    assert.equal(StoryboardSchema.parse(base).style, DEFAULT_STYLE);
    assert.throws(() => StoryboardSchema.parse({...base, style: 'khong-co'}));
  });
  it('giao diện web có đủ danh sách preset + ảnh xem trước', () => {
    assert.ok(existsSync(PRESETS_JSON), 'chạy npm run styles:gallery');
    const ui = JSON.parse(readFileSync(PRESETS_JSON, 'utf8')) as {id: string}[];
    assert.deepEqual(
      ui.map((p) => p.id),
      STYLE_PRESETS.map((p) => p.id),
      'web/styles/presets.json lỗi thời — chạy npm run styles:gallery',
    );
    for (const p of STYLE_PRESETS) assert.ok(existsSync(`web/styles/${p.id}.jpg`), `thiếu ảnh ${p.id}`);
  });
  it('danh mục thư viện: 99 style, preset trỏ đúng', () => {
    const cat = JSON.parse(readFileSync(CATALOG, 'utf8')) as {styles: {slug: string; preset: string | null}[]};
    assert.equal(cat.styles.length, 99);
    for (const s of cat.styles.filter((x) => x.preset)) assert.ok(isStyleId(s.preset!), s.slug);
    const linked = new Set(cat.styles.filter((x) => x.preset).map((x) => x.preset));
    for (const p of STYLE_PRESETS.slice(1)) assert.ok(linked.has(p.id), `${p.id} không có trong danh mục`);
  });
});

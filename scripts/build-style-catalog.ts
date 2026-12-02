#!/usr/bin/env tsx
/**
 * Tạo web/styles/catalog.json: danh mục đủ các style của Lemo-Opuscar và trạng thái hỗ trợ trong engine.
 * Chỉ lấy dữ kiện (slug, tên, nhóm, công dụng) từ style.json + bảng chỉ mục của thư viện (MIT);
 * không chép văn bản đặc tả STYLE.md.
 * Dùng: LEMO_DIR=~/lemo-opuscar npm run styles:catalog
 */
import {existsSync, readFileSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {STYLE_PRESETS} from '../src/styles/presets';
import {writeJson} from './lib/io';
import {ROOT} from './lib/paths';

const GROUPS_VI: Record<string, string> = {
  'Edit & Documentary': 'Dựng phim tư liệu',
  'Painting & Illustration': 'Hội họa – minh họa',
  'Sketch & Board': 'Phác thảo – bảng',
  'Traditional Crafts': 'Thủ công truyền thống',
  'Print & Printmaking': 'In ấn – đồ họa in',
  'Graphic & Type': 'Đồ họa – chữ',
  'Line Diagrams': 'Sơ đồ nét',
  Cartoons: 'Hoạt hình',
  Games: 'Trò chơi điện tử',
  'Film & Tape': 'Phim nhựa – băng từ',
  'Screens & Interfaces': 'Màn hình – giao diện',
  'Light & Lines': 'Ánh sáng – đường nét',
  '3D & Miniature': '3D – mô hình',
  'Instruments & Evidence': 'Thiết bị – chứng cứ',
  'Data & Maps': 'Dữ liệu – bản đồ',
};

/** Hai style do cộng đồng đóng góp: phải ghi tên tác giả khi dùng. */
const CONTRIBUTED: Record<string, string> = {'memphis-diorama': 'EianLu', 'crayon-world': '2nd1st'};

const main = async () => {
  const lib = process.env.LEMO_DIR || path.join(os.homedir(), 'lemo-opuscar');
  const readme = path.join(lib, 'styles/README.md');
  if (!existsSync(readme)) throw new Error(`Không thấy thư viện Lemo-Opuscar ở ${lib} (đặt LEMO_DIR).`);

  // Nhóm của từng style lấy từ bảng chỉ mục.
  const group: Record<string, string> = {};
  let current = '';
  for (const line of readFileSync(readme, 'utf8').split('\n')) {
    const h = line.match(/^## (.+?) · /);
    if (h) current = h[1];
    const row = line.match(/\[`([a-z0-9-]+)`\]\(/);
    if (row && current) group[row[1]] = current;
  }

  const presetBySource = new Map(STYLE_PRESETS.filter((p) => p.source).map((p) => [p.source!.slug, p.id]));
  const styles = [];
  for (const slug of (await readdir(path.join(lib, 'styles'))).sort()) {
    const f = path.join(lib, 'styles', slug, 'style.json');
    if (!existsSync(f) || slug === 'my-style' || slug.startsWith('_')) continue;
    const j = JSON.parse(readFileSync(f, 'utf8')) as {en: string; cn: string; uses?: string[]};
    const preset = presetBySource.get(slug) ?? null;
    styles.push({
      slug,
      en: j.en,
      cn: j.cn,
      group: group[slug] ?? null,
      group_vi: group[slug] ? GROUPS_VI[group[slug]] ?? group[slug] : null,
      uses: j.uses ?? [],
      preset,
      support: preset ? 'preset' : 'film-rieng',
      contributor: CONTRIBUTED[slug] ?? null,
      url: `https://github.com/lemomo-ai/lemo-opuscar/tree/main/styles/${slug}`,
    });
  }
  const out = path.join(ROOT, 'web/styles/catalog.json');
  await writeJson(out, {
    source: 'Lemo-Opuscar by Lemomo (LemoLab) — https://github.com/lemomo-ai/lemo-opuscar — code & data: MIT',
    note:
      'support=preset: chọn được cho video Reels của engine. support=film-rieng: style dựng hình hoàn toàn bằng code (vẽ, 3D, shader, ảnh sinh), không áp lên footage được — làm thành phim riêng bằng skill Lemo-Opuscar.',
    total: styles.length,
    presets: styles.filter((s) => s.preset).length,
    styles,
  });
  console.log(`✓ ${path.relative(ROOT, out)}: ${styles.length} style, ${styles.filter((s) => s.preset).length} có preset`);
};

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});

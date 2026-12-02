#!/usr/bin/env tsx
/**
 * CLI sản xuất Reels "Ngẫm chuyện đời – chuyện mình".
 * Chạy: npm run ngam -- <lệnh> [tham số]   (xem `npm run ngam -- help`)
 * Trong thực tế các lệnh này được GitHub Actions gọi; chủ kênh thao tác qua giao diện web.
 */
import {existsSync} from 'node:fs';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {addUserAsset, chooseCandidate, fetchAndCheckAssets, placeholderAssets, searchAssets} from './assets/manager';
import {ensureMusic} from './assets/music';
import {approveGate, gateStatus} from './gates';
import {readJson, writeJson} from './lib/io';
import {STYLE_PRESETS, getStyle, isStyleId} from '../src/styles/presets';
import {ROOT, rel, videoPaths} from './lib/paths';
import {ApprovalSchema, ManifestSchema, MusicCatalogSchema, StoryboardSchema, TimelineFileSchema, VoiceManifestSchema} from './lib/schema';
import {narrationStats, readNarration} from './pipeline/narration';
import {buildStoryboard, loadManifest, loadStoryboard, preparePost} from './pipeline/storyboard';
import {buildTimeline, writeTimeline} from './pipeline/timeline';
import {qcOnly, renderVideo} from './render';
import {videoStatus, writeIndex} from './status';
import {createProvider, generateVoice, type ProviderName} from './tts';

const HELP = `
Lệnh:
  prepare <bài.md> [--id <video_id>] [--force] [--provider fpt|viettel|mock]
        Bài viết → narration.md (nháp) + storyboard.json + asset-manifest.json
  storyboard <id>                 Dựng lại storyboard/manifest sau khi sửa lời đọc
  assets:search <id> [--all] [--images]   Tìm footage Pexels (cần PEXELS_API_KEY)
  assets:choose <id> <cảnh> <provider_id> Chọn ứng viên khác cho một cảnh
  assets:add <id> <cảnh> <file> --license owned|licensed|cc0|public-domain [--author] [--page-url] [--notes] [--trim <giây>]
  assets:placeholder <id>         Gắn footage giữ chỗ (tự tạo) cho cảnh chưa có asset
  assets:check <id>               Tải (Pexels) + kiểm tra định dạng, giấy phép, file
  voice <id> [--provider fpt|viettel|mock] [--allow-mock]
  voice:test --provider fpt|viettel [--voice banmai] [--text "..."]
  timeline <id> [--allow-mock]    Dựng timeline.json (không render, không cần duyệt)
  approve <id> --gate 1|2 --by "<tên>" [--note "..."] [--run <id lần chạy>]
  render <id> --mode preview|final [--allow-mock-voice] [--allow-placeholders]
  qc <id> --mode preview|final    QC lại file đã render
  styles [--all]                  Danh sách preset style (--all: cả 99 style Lemo-Opuscar)
  style <id> <style>              Chọn style cho video (phải duyệt lại GATE 1)
  status [id]                     Trạng thái sản xuất
  index                           Cập nhật production/index.json (cho giao diện web)
  validate                        Kiểm tra toàn bộ JSON trong repo
`;

const parseArgs = (argv: string[]) => {
  const pos: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[k] = next;
        i++;
      } else flags[k] = true;
    } else pos.push(a);
  }
  return {pos, flags};
};

const str = (v: string | true | undefined) => (typeof v === 'string' ? v : undefined);
const need = (v: string | undefined, name: string) => {
  if (!v) throw new Error(`Thiếu ${name}. Xem: npm run ngam -- help`);
  return v;
};

const validateAll = async () => {
  let errors = 0;
  const check = async (dir: string, suffix: string, schema: Parameters<typeof readJson>[1]) => {
    const d = path.join(ROOT, dir);
    if (!existsSync(d)) return;
    for (const f of (await readdir(d)).filter((x) => x.endsWith(suffix))) {
      try {
        await readJson(path.join(d, f), schema);
        console.log(`  ✓ ${dir}/${f}`);
      } catch (e) {
        errors++;
        console.error(`  ✗ ${(e as Error).message}`);
      }
    }
  };
  await check('production/storyboards', '.storyboard.json', StoryboardSchema);
  await check('production/manifests', '.asset-manifest.json', ManifestSchema);
  await check('production/timelines', '.timeline.json', TimelineFileSchema);
  await check('content/approved', '.approval.json', ApprovalSchema);
  await check('public/music', 'catalog.json', MusicCatalogSchema);
  const voiceRoot = path.join(ROOT, 'public/voice');
  if (existsSync(voiceRoot)) {
    for (const v of await readdir(voiceRoot)) await check(`public/voice/${v}`, 'voice-manifest.json', VoiceManifestSchema);
  }
  const scripts = path.join(ROOT, 'production/scripts');
  if (existsSync(scripts)) {
    for (const f of (await readdir(scripts)).filter((x) => x.endsWith('.narration.md'))) {
      try {
        const n = await readNarration(path.join(scripts, f));
        const st = narrationStats(n.scenes);
        console.log(`  ✓ production/scripts/${f} (${n.scenes.length} cảnh, video dự kiến ~${st.videoSeconds}s)`);
      } catch (e) {
        errors++;
        console.error(`  ✗ ${f}: ${(e as Error).message}`);
      }
    }
  }
  if (errors) throw new Error(`${errors} file không hợp lệ`);
  console.log('Tất cả hợp lệ.');
};

const main = async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const {pos, flags} = parseArgs(rest);
  switch (cmd) {
    case 'prepare': {
      const r = await preparePost(need(pos[0], 'đường dẫn bài viết'), {
        id: str(flags.id),
        force: flags.force === true,
        provider: str(flags.provider),
      });
      console.log(`✓ Video "${r.id}": ${r.storyboard.scenes.length} cảnh, lời đọc ~${r.stats.seconds}s (${r.stats.syllables} âm tiết) → video ~${r.stats.videoSeconds}s`);
      console.log(`  ${rel(videoPaths(r.id).narration)} ← BẢN NHÁP, cần biên tập trước GATE 1`);
      break;
    }
    case 'storyboard': {
      const id = need(pos[0], 'video_id');
      const sb = await buildStoryboard(id);
      const st = narrationStats(sb.scenes.map((s) => s.narration));
      console.log(`✓ ${rel(videoPaths(id).storyboard)}: ${sb.scenes.length} cảnh, lời đọc ~${st.seconds}s → video dự kiến ~${st.videoSeconds}s`);
      if (st.videoSeconds > 59) console.log('  ⚠ Video dự kiến vượt 60 giây — hãy rút gọn lời đọc.');
      if (st.videoSeconds < 44) console.log('  ⚠ Video dự kiến dưới 45 giây — engine sẽ giãn nhịp, nhưng nên viết thêm.');
      break;
    }
    case 'assets:search':
      await searchAssets(need(pos[0], 'video_id'), {all: flags.all === true, images: flags.images === true});
      break;
    case 'assets:choose':
      await chooseCandidate(need(pos[0], 'video_id'), need(pos[1], 'cảnh'), need(pos[2], 'provider_id'));
      console.log('✓ Đã chọn');
      break;
    case 'assets:add': {
      const a = await addUserAsset(need(pos[0], 'video_id'), need(pos[1], 'cảnh'), need(pos[2], 'file'), {
        license: need(str(flags.license), '--license'),
        author: str(flags.author),
        pageUrl: str(flags['page-url']),
        notes: str(flags.notes),
        trimStart: flags.trim ? Number(flags.trim) : undefined,
      });
      console.log(a.checks?.ok ? `✓ ${a.scene_id}: public/${a.path}` : `✗ ${a.checks?.problems.join('; ')}`);
      break;
    }
    case 'assets:placeholder':
      await placeholderAssets(need(pos[0], 'video_id'));
      break;
    case 'assets:check': {
      const m = await fetchAndCheckAssets(need(pos[0], 'video_id'));
      if (m.assets.some((a) => !a.checks?.ok)) process.exitCode = 1;
      break;
    }
    case 'voice': {
      const sb = await loadStoryboard(need(pos[0], 'video_id'));
      const r = await generateVoice(sb, {provider: str(flags.provider) as ProviderName | undefined, allowMock: flags['allow-mock'] === true});
      console.log(`✓ Lời đọc: ${r.manifest.provider}${r.mock ? ' (MOCK — không phải giọng thật)' : ''}`);
      break;
    }
    case 'voice:test': {
      const name = need(str(flags.provider), '--provider') as ProviderName;
      const {provider} = createProvider(name);
      const res = await provider.synthesize({
        text: str(flags.text) ?? 'Đọc để suy ngẫm. Hiểu để trưởng thành. Sống để yêu thương.',
        voice: str(flags.voice) ?? (name === 'viettel' ? 'hn-quynhanh' : 'banmai'),
        speed: 0,
      });
      console.log(`✓ ${name}: nhận ${res.audio.length} byte ${res.format}`);
      break;
    }
    case 'timeline': {
      const id = need(pos[0], 'video_id');
      const m = await fetchAndCheckAssets(id);
      const sb = await loadStoryboard(id);
      const track = await ensureMusic(sb.music.track);
      const v = await generateVoice(sb, {allowMock: flags['allow-mock'] === true});
      const t = buildTimeline({storyboard: sb, manifest: m, voice: v.manifest, music: track ? {file: track.file} : null});
      console.log(`✓ ${await writeTimeline(t)} — ${(t.durationInFrames / t.fps).toFixed(2)}s, ${t.subtitles.length} phụ đề`);
      break;
    }
    case 'approve': {
      const id = need(pos[0], 'video_id');
      const gate = Number(need(str(flags.gate), '--gate'));
      if (gate !== 1 && gate !== 2) throw new Error('--gate phải là 1 hoặc 2');
      await approveGate(id, gate, need(str(flags.by), '--by'), {note: str(flags.note), previewRun: str(flags.run)});
      console.log(`✓ Đã ghi duyệt GATE ${gate} cho ${id} → ${rel(videoPaths(id).approval)}`);
      break;
    }
    case 'render': {
      const id = need(pos[0], 'video_id');
      const mode = need(str(flags.mode), '--mode');
      if (mode !== 'preview' && mode !== 'final') throw new Error('--mode phải là preview hoặc final');
      const {report} = await renderVideo(id, {
        mode,
        allowMockVoice: flags['allow-mock-voice'] === true,
        allowPlaceholders: flags['allow-placeholders'] === true,
      });
      if (!report.passed) process.exitCode = 2;
      break;
    }
    case 'qc': {
      const mode = need(str(flags.mode), '--mode') as 'preview' | 'final';
      const r = await qcOnly(need(pos[0], 'video_id'), mode);
      console.log(r.passed ? '✓ QC đạt' : '✗ QC không đạt');
      if (!r.passed) process.exitCode = 2;
      break;
    }
    case 'status': {
      if (pos[0]) {
        const s = await videoStatus(pos[0]);
        console.log(JSON.stringify(s, null, 2));
      } else {
        const idx = await writeIndex();
        for (const v of idx.videos) console.log(`- ${v.id}: ${v.stage} → ${v.next_step}`);
        if (!idx.videos.length) console.log('(chưa có video nào)');
      }
      break;
    }
    case 'index': {
      const idx = await writeIndex();
      console.log(`✓ production/index.json: ${idx.videos.length} video, ${idx.posts.length} bài viết`);
      break;
    }
    case 'gates': {
      const s = await gateStatus(need(pos[0], 'video_id'));
      console.log(`GATE 1: ${s.gate1} · GATE 2: ${s.gate2} · plan_hash ${s.planHash}`);
      break;
    }
    case 'styles': {
      for (const s of STYLE_PRESETS) {
        console.log(`${s.id.padEnd(18)} ${s.name}${s.source ? ` ← ${s.source.en}` : ''} [${s.cost}]\n${' '.repeat(19)}${s.summary}`);
      }
      if (flags.all) {
        const cat = JSON.parse(await readFile(path.join(ROOT, 'web/styles/catalog.json'), 'utf8')) as {
          styles: {slug: string; en: string; group_vi: string | null; preset: string | null}[];
        };
        console.log(`\nThư viện Lemo-Opuscar (${cat.styles.length} style):`);
        for (const s of cat.styles) {
          console.log(`  ${s.preset ? '●' : '○'} ${s.slug.padEnd(24)} ${s.en} · ${s.group_vi ?? ''}${s.preset ? ` → preset ${s.preset}` : ''}`);
        }
        console.log('  ● có preset cho Reels · ○ cần làm phim riêng bằng skill Lemo-Opuscar');
      }
      break;
    }
    case 'style': {
      const id = need(pos[0], 'video_id');
      const style = need(pos[1], 'style');
      if (!isStyleId(style)) throw new Error(`Style không tồn tại: ${style}. Xem: npm run ngam -- styles`);
      const sb = await loadStoryboard(id);
      const before = sb.style;
      await writeJson(videoPaths(id).storyboard, {...sb, style});
      console.log(`✓ ${id}: style ${before} → ${style} (${getStyle(style).name})`);
      if (before !== style) console.log('  Storyboard đã đổi → nếu đã duyệt GATE 1, cần duyệt lại trước khi render.');
      break;
    }
    case 'validate':
      await validateAll();
      break;
    case 'manifest': {
      console.log(JSON.stringify(await loadManifest(need(pos[0], 'video_id')), null, 2));
      break;
    }
    case undefined:
    case 'help':
    case '--help':
      console.log(HELP);
      break;
    default:
      throw new Error(`Lệnh không tồn tại: ${cmd}\n${HELP}`);
  }
};

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describe, it} from 'node:test';
import {licenseProblems} from '../scripts/assets/check';
import {parseFrontmatter, parsePost} from '../scripts/lib/markdown';
import type {AssetManifest, Storyboard, VoiceManifest} from '../scripts/lib/schema';
import {TimelineFileSchema} from '../scripts/lib/schema';
import {breakLines, chunkSubtitle, countSyllables, slugify, splitSentences} from '../scripts/lib/text';
import {draftNarration, projectedVideoSeconds} from '../scripts/pipeline/narration';
import {videoIdFromPost} from '../scripts/pipeline/storyboard';
import {buildTimeline, TimelineError, timelineHash} from '../scripts/pipeline/timeline';
import {suggestVisual} from '../scripts/lib/visuals';

const POST = 'content/posts/2026-12-05_bai-viet_bua-com-cho-nguoi-ve-muon.md';

describe('văn bản tiếng Việt', () => {
  it('đếm âm tiết, bỏ dấu câu', () => {
    assert.equal(countSyllables('Có những tối, mâm cơm dọn sẵn.'), 7);
  });
  it('slug không dấu', () => {
    assert.equal(slugify('Bữa cơm chờ một người về muộn'), 'bua-com-cho-mot-nguoi-ve-muon');
    assert.equal(slugify('Đường về nhà'), 'duong-ve-nha');
  });
  it('tách câu', () => {
    assert.deepEqual(splitSentences('Một. Hai! Ba?'), ['Một.', 'Hai!', 'Ba?']);
  });
  it('phụ đề ≤ 48 ký tự và ngắt trước từ nối', () => {
    const chunks = chunkSubtitle('Người ta chờ để biết người mình thương đã về tới nhà bình an.');
    assert.ok(chunks.every((c) => c.length <= 48), JSON.stringify(chunks));
    assert.deepEqual(chunks, ['Người ta chờ để biết người mình thương', 'đã về tới nhà bình an.']);
    assert.deepEqual(chunkSubtitle('Có người chờ mình về ăn cơm là một loại hạnh phúc.'), [
      'Có người chờ mình về ăn cơm',
      'là một loại hạnh phúc.',
    ]);
  });
});

describe('xuống dòng phụ đề', () => {
  it('ngắt sau dấu phẩy / trước từ nối, không ngắt trong ngoặc kép', () => {
    assert.equal(breakLines('Đến khi có một mái nhà, có người để chờ,'), 'Đến khi có một mái nhà,\ncó người để chờ,');
    assert.equal(breakLines('Một câu "con về rồi đây" khi bước qua cửa.'), 'Một câu "con về rồi đây"\nkhi bước qua cửa.');
    assert.equal(breakLines('Có những tối,'), 'Có những tối,');
    assert.doesNotMatch(breakLines('làm mình quên trân trọng điều đó.'), /trân\ntrọng/);
  });
});

describe('bài viết → lời đọc', () => {
  const {data, body} = parseFrontmatter(readFileSync(POST, 'utf8'));
  const post = parsePost(body);
  it('đọc frontmatter + cấu trúc bài theo CLAUDE.md', () => {
    assert.equal(data.tru_cot, '5');
    assert.equal(post.title, 'Bữa cơm chờ một người về muộn');
    assert.equal(post.paragraphs.length, 5);
    assert.match(post.message ?? '', /^Có người chờ mình về ăn cơm/);
    assert.match(post.question ?? '', /^Trong nhà bạn/);
  });
  it('bản nháp lời đọc nằm trong ngân sách thời lượng và kết bằng thông điệp', () => {
    const d = draftNarration(post);
    assert.ok(d.scenes.length >= 3);
    assert.equal(d.scenes[d.scenes.length - 1], post.message);
    const v = projectedVideoSeconds(d.scenes);
    assert.ok(v >= 45 && v <= 60, `video dự kiến ${v}s`);
  });
  it('video_id lấy từ tên file', () => {
    assert.equal(videoIdFromPost(POST, post.title), 'bua-com-cho-nguoi-ve-muon');
  });
  it('gợi ý hình ảnh không khớp nhầm giữa từ', () => {
    const v = suggestVisual('Có người chờ mình về ăn cơm là một loại hạnh phúc.', new Set());
    assert.doesNotMatch(v.description, /lá/);
  });
});

describe('giấy phép asset', () => {
  const base = {
    page_url: null, download_url: null, author: null, author_url: null, license_url: null, retrieved_at: null, notes: null,
  };
  it('không có nguồn → chặn', () => assert.ok(licenseProblems(null).length > 0));
  it('Pexels phải có tác giả + link', () => {
    assert.ok(licenseProblems({...base, provider: 'pexels', license: 'pexels-license'}).length >= 2);
    assert.deepEqual(
      licenseProblems({...base, provider: 'pexels', license: 'pexels-license', page_url: 'https://www.pexels.com/video/1/', author: 'A'}),
      [],
    );
  });
  it('licensed phải có bằng chứng', () => {
    assert.ok(licenseProblems({...base, provider: 'user', license: 'licensed'}).length > 0);
    assert.deepEqual(licenseProblems({...base, provider: 'user', license: 'licensed', notes: 'Hóa đơn #123'}), []);
  });
  it('giấy phép lạ → chặn', () => {
    assert.ok(licenseProblems({...base, provider: 'user', license: 'unknown' as never}).length > 0);
  });
  it('asset người dùng không được mang nhãn pexels/self-generated', () => {
    assert.ok(licenseProblems({...base, provider: 'user', license: 'self-generated'}).length > 0);
  });
});

const storyboard = (texts: string[]): Storyboard => ({
  version: 1,
  video_id: 'test-video',
  title: 'Test',
  source_post: POST,
  pillar: 5,
  voice: {provider: 'mock', voice: 'banmai', speed: 0},
  music: {track: null},
  grade: {preset: 'warm-muted', grain: 0.05, vignette: 0.4},
  style: 'cinematic-doc',
  outro: {duration_seconds: 4.5, message: 'M', tagline: 'T'},
  scenes: texts.map((t, i) => ({
    id: `s0${i + 1}`,
    order: i + 1,
    estimated_duration_seconds: 5,
    narration: t,
    subtitle: null,
    visual: {description: 'd', search_query: 'q', mood: 'm'},
    camera: 'push-in',
    transition: i === 0 ? 'cut' : 'crossfade',
    asset: {asset_id: `s0${i + 1}-a`, path: null, type: 'video', status: 'ready', source: null},
  })),
});

const manifest = (n: number, footageSeconds: number): AssetManifest => ({
  version: 1,
  video_id: 'test-video',
  assets: Array.from({length: n}, (_, i) => ({
    id: `s0${i + 1}-a`,
    scene_id: `s0${i + 1}`,
    type: 'video' as const,
    status: 'ready' as const,
    path: `footage/test/s0${i + 1}.mp4`,
    trim_start_seconds: 0,
    source: null,
    file: {sha256: 'a'.repeat(64), bytes: 1, width: 1080, height: 1920, duration_seconds: footageSeconds, codec: 'h264', fps: 30},
    checks: {checked_at: '', ok: true, problems: []},
    candidates: [],
  })),
});

const voice = (durations: number[]): VoiceManifest => ({
  video_id: 'test-video',
  provider: 'mock',
  voice: 'banmai',
  speed: 0,
  scenes: Object.fromEntries(
    durations.map((d, i) => [`s0${i + 1}`, {text_hash: 'x', file: `voice/test/s0${i + 1}.mp3`, duration_seconds: d, mock: true}]),
  ),
});

describe('timeline', () => {
  const texts = ['Câu một khá dài để thử.', 'Câu hai.', 'Câu ba.', 'Câu bốn.', 'Câu năm.', 'Câu sáu.'];
  it('dựng timeline hợp lệ 45–60 giây, phụ đề không chồng nhau', () => {
    const t = buildTimeline({storyboard: storyboard(texts), manifest: manifest(6, 20), voice: voice([6, 6, 6, 6, 6, 6]), music: null});
    TimelineFileSchema.parse(t);
    const s = t.durationInFrames / t.fps;
    assert.ok(s >= 45 && s <= 60, `${s}s`);
    for (let i = 1; i < t.subtitles.length; i++) assert.ok(t.subtitles[i].startFrame >= t.subtitles[i - 1].endFrame);
    assert.equal(t.outro.startFrame + t.outro.durationInFrames, t.durationInFrames);
    assert.equal(timelineHash(t), timelineHash(JSON.parse(JSON.stringify(t))));
  });
  it('giãn nhịp khi lời đọc hơi ngắn', () => {
    const t = buildTimeline({storyboard: storyboard(texts), manifest: manifest(6, 20), voice: voice([5, 5, 5, 5, 5, 5]), music: null});
    assert.ok(t.durationInFrames / t.fps >= 45);
  });
  it('từ chối video > 60 giây', () => {
    assert.throws(
      () => buildTimeline({storyboard: storyboard(texts), manifest: manifest(6, 30), voice: voice([9, 9, 9, 9, 9, 9]), music: null}),
      TimelineError,
    );
  });
  it('footage ngắn → làm chậm; quá ngắn → lỗi', () => {
    const t = buildTimeline({storyboard: storyboard(texts), manifest: manifest(6, 7), voice: voice([6, 6, 6, 6, 6, 6]), music: null});
    assert.ok(t.scenes.some((s) => s.asset.playbackRate < 1 && s.asset.playbackRate >= 0.5));
    assert.throws(
      () => buildTimeline({storyboard: storyboard(texts), manifest: manifest(6, 2.5), voice: voice([6, 6, 6, 6, 6, 6]), music: null}),
      /footage chỉ dài/,
    );
  });
  it('style được ghi vào timeline; style cắt thẳng đổi crossfade → cut, giữ dip-to-black', () => {
    const sb = storyboard(texts);
    sb.scenes[3].transition = 'dip-to-black';
    const plain = buildTimeline({storyboard: sb, manifest: manifest(6, 20), voice: voice([6, 6, 6, 6, 6, 6]), music: null});
    assert.equal(plain.style, 'cinematic-doc');
    assert.ok(plain.scenes.some((s) => s.transitionIn === 'crossfade'));
    const news = buildTimeline({storyboard: {...sb, style: 'newsreel'}, manifest: manifest(6, 20), voice: voice([6, 6, 6, 6, 6, 6]), music: null});
    assert.equal(news.style, 'newsreel');
    assert.ok(news.scenes.every((s) => s.transitionIn !== 'crossfade'));
    assert.equal(news.scenes[3].transitionIn, 'dip-to-black');
    assert.notEqual(timelineHash(plain), timelineHash(news));
  });
  it('thiếu asset hoặc lời đọc → lỗi rõ ràng', () => {
    const m = manifest(6, 20);
    m.assets[2].checks = {checked_at: '', ok: false, problems: ['File không tồn tại']};
    assert.throws(() => buildTimeline({storyboard: storyboard(texts), manifest: m, voice: voice([6, 6, 6, 6, 6, 6]), music: null}), /s03/);
  });
});

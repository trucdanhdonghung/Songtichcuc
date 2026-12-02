import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {PexelsClient, pickVideoFile} from '../scripts/assets/pexels';
import {FptTTS} from '../scripts/tts/fpt';
import {createProvider} from '../scripts/tts';
import {TTSError, type FetchLike} from '../scripts/tts/types';
import {ViettelTTS} from '../scripts/tts/viettel';

/** HTTP giả lập: kiểm thử adapter mà không gọi API thật, không cần key thật. */
const fakeFetch = (handler: (url: string, init?: RequestInit) => Response | Promise<Response>) => {
  const calls: {url: string; init?: RequestInit}[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({url, init});
    return handler(url, init);
  };
  return {fn, calls};
};
const mp3 = () => new Response(new Uint8Array(4000), {status: 200, headers: {'content-type': 'audio/mpeg'}});

describe('FPT AI TTS adapter', () => {
  it('gửi đúng header, chờ file async rồi tải về', async () => {
    let polls = 0;
    const {fn, calls} = fakeFetch((url) => {
      if (url.includes('/hmi/tts/v5')) return Response.json({async: 'https://file.example/a.mp3', error: 0});
      polls++;
      return polls < 3 ? new Response('not ready', {status: 404}) : mp3();
    });
    const tts = new FptTTS('KEY', {fetch: fn, pollIntervalMs: 1});
    const r = await tts.synthesize({text: 'Xin chào các bạn', voice: 'banmai', speed: 0});
    assert.equal(r.format, 'mp3');
    assert.equal(r.audio.length, 4000);
    const h = calls[0].init?.headers as Record<string, string>;
    assert.equal(h['api-key'], 'KEY');
    assert.equal(h.voice, 'banmai');
    assert.equal(h.speed, '0');
    assert.equal(calls[0].init?.body, 'Xin chào các bạn');
  });
  it('401 → lỗi không thử lại', async () => {
    const {fn, calls} = fakeFetch(() => new Response('no', {status: 401}));
    const tts = new FptTTS('BAD', {fetch: fn, pollIntervalMs: 1});
    await assert.rejects(tts.synthesize({text: 'Xin chào', voice: 'banmai', speed: 0}), (e: TTSError) => !e.retryable);
    assert.equal(calls.length, 1);
  });
  it('503 → thử lại rồi thành công', async () => {
    let n = 0;
    const {fn} = fakeFetch((url) => {
      if (url.includes('/hmi/tts/v5')) return ++n < 2 ? new Response('busy', {status: 503}) : Response.json({async: 'https://f/x.mp3', error: 0});
      return mp3();
    });
    const tts = new FptTTS('KEY', {fetch: fn, pollIntervalMs: 1});
    const r = await tts.synthesize({text: 'Xin chào', voice: 'banmai', speed: 0});
    assert.equal(r.audio.length, 4000);
    assert.equal(n, 2);
  });
  it('văn bản rỗng → lỗi', async () => {
    const tts = new FptTTS('KEY', {fetch: fakeFetch(mp3).fn});
    await assert.rejects(tts.synthesize({text: ' ', voice: 'banmai', speed: 0}), /quá ngắn/);
  });
});

describe('Viettel AI TTS adapter (thử nghiệm)', () => {
  it('gửi JSON có token, nhận mp3', async () => {
    const {fn, calls} = fakeFetch(() => mp3());
    const r = await new ViettelTTS('TOKEN', {fetch: fn}).synthesize({text: 'Xin chào', voice: 'hn-quynhanh', speed: 1});
    assert.equal(r.audio.length, 4000);
    const body = JSON.parse(String(calls[0].init?.body));
    assert.equal(body.token, 'TOKEN');
    assert.equal(body.speed, 1.1);
  });
  it('trả JSON lỗi → báo lỗi', async () => {
    const {fn} = fakeFetch(() => Response.json({code: 400, msg: 'bad'}, {status: 400}));
    await assert.rejects(new ViettelTTS('T', {fetch: fn}).synthesize({text: 'Xin chào', voice: 'x', speed: 0}), /Viettel AI lỗi 400/);
  });
});

describe('chọn nhà cung cấp TTS', () => {
  it('thiếu key → lỗi, hoặc mock nếu được phép', () => {
    assert.throws(() => createProvider('fpt', {env: {}}), /FPT_API_KEY/);
    const r = createProvider('fpt', {env: {}, allowMockFallback: true});
    assert.equal(r.provider.isMock, true);
    assert.equal(r.fellBack, true);
    assert.equal(createProvider('fpt', {env: {FPT_API_KEY: 'k'}}).provider.name, 'fpt');
  });
});

describe('Pexels', () => {
  it('chọn file mp4 dọc gần 1080 px', () => {
    const f = pickVideoFile([
      {file_type: 'video/mp4', width: 2160, height: 3840, link: 'https://videos.pexels.com/4k.mp4'},
      {file_type: 'video/mp4', width: 1080, height: 1920, link: 'https://videos.pexels.com/hd.mp4'},
      {file_type: 'video/mp4', width: 540, height: 960, link: 'https://videos.pexels.com/sd.mp4'},
    ]);
    assert.equal(f?.width, 1080);
  });
  it('ghi đúng tác giả/link/giấy phép từ API, bỏ link ngoài pexels.com', async () => {
    const {fn, calls} = fakeFetch(() =>
      Response.json({
        videos: [
          {
            id: 1, width: 1080, height: 1920, duration: 15, url: 'https://www.pexels.com/video/1/', image: 'https://images.pexels.com/1.jpg',
            user: {name: 'Tác giả A', url: 'https://www.pexels.com/@a'},
            video_files: [{file_type: 'video/mp4', width: 1080, height: 1920, link: 'https://videos.pexels.com/video-files/1/hd.mp4'}],
          },
          {
            id: 2, width: 1080, height: 1920, duration: 15, url: 'https://www.pexels.com/video/2/', image: null,
            user: {name: 'B', url: 'https://www.pexels.com/@b'},
            video_files: [{file_type: 'video/mp4', width: 1080, height: 1920, link: 'https://evil.example/x.mp4'}],
          },
        ],
      }),
    );
    const res = await new PexelsClient('K', fn).searchVideos('family dinner');
    assert.equal(res.length, 1);
    assert.equal(res[0].source.author, 'Tác giả A');
    assert.equal(res[0].source.license, 'pexels-license');
    assert.equal(res[0].source.page_url, 'https://www.pexels.com/video/1/');
    assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'K');
    assert.match(calls[0].url, /orientation=portrait/);
  });
});

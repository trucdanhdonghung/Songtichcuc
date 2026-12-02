// Bàn sản xuất Reels — trang tĩnh, không backend.
// Mọi thao tác đi qua GitHub REST API bằng token của chính chủ kênh:
//   đọc/ghi file trong repo  +  kích hoạt workflow (pipeline.yml, render.yml).
// Logic nghiệp vụ (kiểm tra, duyệt, render) chạy trong GitHub Actions, không ở đây.

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const safeUrl = (u) => (/^https:\/\//.test(String(u ?? '')) ? esc(u) : '#');

const STORE = 'ngam-ui-settings';
const cfg = () => JSON.parse(localStorage.getItem(STORE) || '{}');
const state = {index: null, current: null, runs: [], poll: null, presets: null, catalog: null};

// Danh sách preset style + danh mục thư viện Lemo-Opuscar (file tĩnh đi kèm trang).
async function loadStyleData() {
  if (state.presets) return;
  const get = (f) => fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  [state.presets, state.catalog] = await Promise.all([get('styles/presets.json'), get('styles/catalog.json')]);
}

// ---------- GitHub API ----------
async function gh(path, opts = {}) {
  const c = cfg();
  if (!c.token) throw new Error('Chưa kết nối GitHub (bấm ⚙ Kết nối).');
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${c.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? {'Content-Type': 'application/json'} : {}),
      ...opts.headers,
    },
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.message || res.statusText;
    if (res.status === 401) throw new Error('Token không hợp lệ hoặc đã hết hạn.');
    if (res.status === 403) throw new Error(`Token thiếu quyền: ${msg}`);
    if (res.status === 404) throw Object.assign(new Error(`Không tìm thấy: ${path}`), {status: 404});
    throw new Error(`GitHub lỗi ${res.status}: ${msg}`);
  }
  return data;
}
const repoPath = (p) => `/repos/${encodeURIComponent(cfg().owner)}/${encodeURIComponent(cfg().repo)}${p}`;
const b64ToText = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const textToB64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

async function readFile(path) {
  try {
    const d = await gh(repoPath(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(cfg().branch)}`));
    return {text: b64ToText(d.content), sha: d.sha};
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}
async function readJson(path) {
  const f = await readFile(path);
  return f ? JSON.parse(f.text) : null;
}
async function writeFile(path, base64, message, sha) {
  return gh(repoPath(`/contents/${path.split('/').map(encodeURIComponent).join('/')}`), {
    method: 'PUT',
    body: JSON.stringify({message, content: base64, branch: cfg().branch, ...(sha ? {sha} : {})}),
  });
}
async function dispatch(workflow, inputs) {
  const clean = Object.fromEntries(Object.entries(inputs).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  await gh(repoPath(`/actions/workflows/${workflow}/dispatches`), {
    method: 'POST',
    body: JSON.stringify({ref: cfg().branch, inputs: clean}),
  });
  toast('Đã gửi yêu cầu. Theo dõi tiến độ ở mục “Hoạt động”.');
  setTimeout(loadActivity, 4000);
  startPolling();
}

// ---------- UI helpers ----------
let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `show${err ? ' err' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), err ? 7000 : 3500);
}
const guard = (fn) => async (...a) => {
  try {
    await fn(...a);
  } catch (e) {
    console.error(e);
    toast(e.message, true);
  }
};
function confirmBox(title, html) {
  return new Promise((resolve) => {
    const d = $('#confirm');
    $('#confirm-title').textContent = title;
    $('#confirm-body').innerHTML = html;
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue === 'yes');
    d.showModal();
  });
}
const badge = (text, kind) => `<span class="badge b-${kind}">${esc(text)}</span>`;
const gateBadge = (g) =>
  g === 'approved' ? badge('đã duyệt', 'ok') : g === 'stale' ? badge('cần duyệt lại', 'warn') : badge('chưa duyệt', 'info');
const runBadge = (r) =>
  r.status !== 'completed'
    ? badge(r.status === 'queued' ? 'đang chờ' : 'đang chạy', 'warn')
    : r.conclusion === 'success'
      ? badge('xong', 'ok')
      : badge(r.conclusion || 'lỗi', 'bad');
const when = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', {dateStyle: 'short', timeStyle: 'short'}) : '');

// ---------- Settings ----------
function openSettings() {
  const f = $('#settings-form');
  const c = cfg();
  f.owner.value = c.owner || '';
  f.repo.value = c.repo || '';
  f.branch.value = c.branch || 'main';
  f.token.value = c.token || '';
  $('#settings-status').textContent = '';
  $('#settings').showModal();
}
function saveSettingsFromForm() {
  const f = $('#settings-form');
  localStorage.setItem(
    STORE,
    JSON.stringify({owner: f.owner.value.trim(), repo: f.repo.value.trim(), branch: f.branch.value.trim() || 'main', token: f.token.value.trim()}),
  );
}

// ---------- Data ----------
async function loadIndex() {
  const c = cfg();
  $('#repo-label').textContent = c.owner ? `${c.owner}/${c.repo} · ${c.branch}` : '';
  if (!c.token) return;
  state.index = (await readJson('production/index.json')) || {posts: [], videos: []};
  renderSidebar();
  if (state.current) await openVideo(state.current, false);
}

function renderSidebar() {
  const {videos = [], posts = []} = state.index || {};
  $('#video-list').innerHTML =
    videos
      .map(
        (v) => `<li class="clickable ${state.current === v.id ? 'active' : ''}" data-id="${esc(v.id)}">
          <span class="title">${esc(v.title)}</span>
          <span class="meta">${esc(v.stage)}</span></li>`,
      )
      .join('') || '<li class="muted">Chưa có video.</li>';
  const used = new Set(videos.map((v) => v.post));
  $('#post-list').innerHTML =
    posts
      .map((p) => {
        const name = p.split('/').pop().replace(/\.md$/, '');
        return `<li><span class="title">${esc(name)}</span>
          ${used.has(p) ? '<span class="meta">đã có video</span>' : `<button data-post="${esc(p)}">Tạo video</button>`}</li>`;
      })
      .join('') || '<li class="muted">Chưa có bài viết trong content/posts.</li>';
}

async function loadActivity() {
  if (!cfg().token) return;
  const [p, r] = await Promise.all([
    gh(repoPath('/actions/workflows/pipeline.yml/runs?per_page=8')).catch(() => ({workflow_runs: []})),
    gh(repoPath('/actions/workflows/render.yml/runs?per_page=12')).catch(() => ({workflow_runs: []})),
  ]);
  const runs = [...p.workflow_runs, ...r.workflow_runs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const wasRunning = state.runs.some((x) => x.status !== 'completed');
  state.runs = runs;
  $('#activity').innerHTML =
    runs
      .slice(0, 10)
      .map((x) => `<li>${runBadge(x)} <a href="${safeUrl(x.html_url)}" target="_blank" rel="noopener">${esc(x.display_title)}</a>
        <span class="meta">${when(x.created_at)}</span></li>`)
      .join('') || '<li class="muted">Chưa có lần chạy nào.</li>';
  const running = runs.some((x) => x.status !== 'completed');
  $('#activity-spinner').hidden = !running;
  if (wasRunning && !running) await loadIndex(); // vừa xong → nạp lại dữ liệu
  if (!running) stopPolling();
}
function startPolling() {
  if (!state.poll) state.poll = setInterval(guard(loadActivity), 15000);
}
function stopPolling() {
  clearInterval(state.poll);
  state.poll = null;
}

// ---------- Video detail ----------
const STEPS = ['Lời đọc', 'Storyboard', 'Asset', 'GATE 1', 'Preview', 'GATE 2', 'Final'];
function stepIndex(v) {
  if (v.qc.final?.passed) return 7;
  if (v.gate2 === 'approved') return 6;
  if (v.qc.preview) return 5;
  if (v.gate1 === 'approved') return 4;
  if (v.assets.pending === 0 && v.assets.total) return 3;
  if (v.assets.total) return 2;
  return 1;
}

async function openVideo(id, scroll = true) {
  state.current = id;
  renderSidebar();
  const v = state.index.videos.find((x) => x.id === id);
  if (!v) return;
  const [narration, storyboard, manifest, qcPrev, qcFinal] = await Promise.all([
    readFile(v.files.narration),
    readFile(v.files.storyboard),
    readJson(v.files.manifest),
    readJson(v.files.qc_preview.replace(/\.md$/, '.json')),
    readJson(v.files.qc_final.replace(/\.md$/, '.json')),
  ]);
  const sb = storyboard ? JSON.parse(storyboard.text) : null;
  await loadStyleData();
  const runs = state.runs.filter((r) => r.path?.endsWith('render.yml') && r.display_title.endsWith(`· ${id}`));
  const si = stepIndex(v);

  $('#detail').innerHTML = `
    <h1>${esc(v.title)}</h1>
    <div class="steps">${STEPS.map((s, i) => `<span class="${i < si ? 'done' : i === si ? 'now' : ''}">${esc(s)}</span>`).join('')}</div>

    <div class="card">
      <h3>Tổng quan ${badge(v.stage, 'info')}</h3>
      <p><b>Bước tiếp theo:</b> ${esc(v.next_step)}</p>
      <div class="grid2">
        <div class="kv"><span>ID</span><span>${esc(v.id)}</span></div>
        <div class="kv"><span>Bài gốc</span><span>${esc(v.post)}</span></div>
        <div class="kv"><span>Số cảnh</span><span>${v.scenes}</span></div>
        <div class="kv"><span>Video dự kiến</span><span>~${v.video_seconds_estimate ?? '?'} giây${v.timeline_seconds ? ` (timeline ${v.timeline_seconds}s)` : ''}</span></div>
        <div class="kv"><span>Asset sẵn sàng</span><span>${v.assets.ready}/${v.assets.total}${v.assets.placeholder ? ` · ${v.assets.placeholder} giữ chỗ` : ''}</span></div>
        <div class="kv"><span>Giọng đọc</span><span>${v.voice ? (v.voice.mock ? badge('MOCK (im lặng)', 'warn') : esc(v.voice.provider)) : 'chưa tạo'}</span></div>
        <div class="kv"><span>GATE 1</span><span>${gateBadge(v.gate1)} ${esc(v.approved_by.gate1 || '')}</span></div>
        <div class="kv"><span>GATE 2</span><span>${gateBadge(v.gate2)} ${esc(v.approved_by.gate2 || '')}</span></div>
      </div>
    </div>

    <div class="card">
      <h3>1 · Lời đọc</h3>
      <p class="hint">Mỗi đoạn (cách nhau một dòng trống) là một cảnh. Câu ngắn, dễ đọc thành tiếng.
        Khối đầu file (giữa hai dòng ---) chứa cài đặt giọng: <code>voice_provider</code> (fpt / viettel / mock), <code>voice</code>, <code>speed</code> (-3…3).</p>
      <textarea class="narration" id="narration">${esc(narration?.text || '')}</textarea>
      <div class="row"><span id="narr-count" class="muted"></span><span class="spacer"></span>
        <button class="primary" id="btn-save-narr">Lưu lời đọc &amp; cập nhật storyboard</button></div>
    </div>

    <div class="card">
      <h3>2 · Storyboard</h3>
      ${sb ? stylePicker(sb) : ''}
      ${sb ? storyboardTable(sb) : '<p class="muted">Chưa có storyboard.</p>'}
      <div class="row"><span class="spacer"></span><button id="btn-save-sb" ${sb ? '' : 'disabled'}>Lưu thay đổi storyboard</button></div>
    </div>

    <div class="card">
      <h3>3 · Asset (footage)</h3>
      <p class="hint">Chỉ dùng footage có quyền sử dụng: Pexels (ghi rõ tác giả), của bạn, hoặc đã mua. Footage “giữ chỗ” chỉ để thử, không dùng cho bản đăng.</p>
      <div class="row" style="margin:0 0 .8rem">
        <button id="btn-search">🔎 Tìm footage Pexels</button>
        <button id="btn-placeholder">Dùng footage giữ chỗ cho cảnh trống</button>
        <button id="btn-check">Kiểm tra asset</button>
      </div>
      <div class="assets">${(manifest?.assets || []).map((a) => assetCard(a, sb)).join('')}</div>
    </div>

    <div class="card">
      <h3>4 · GATE 1 — Duyệt nội dung ${gateBadge(v.gate1)}</h3>
      <p class="hint">Duyệt lời đọc + storyboard + kế hoạch asset. Sửa bất kỳ phần nào sau khi duyệt sẽ phải duyệt lại.</p>
      <div class="row"><button class="green" id="btn-gate1" ${v.assets.pending ? 'disabled' : ''}>Duyệt GATE 1</button>
        ${v.assets.pending ? '<span class="muted">Còn cảnh chưa có asset.</span>' : ''}</div>
    </div>

    <div class="card">
      <h3>5 · Preview (720×1280)</h3>
      <div class="row" style="margin-top:0"><button class="primary" id="btn-preview" ${v.gate1 === 'approved' ? '' : 'disabled'}>▶ Render preview</button>
        ${v.gate1 === 'approved' ? '' : '<span class="muted">Cần duyệt GATE 1 trước.</span>'}</div>
      ${runsTable(runs.filter((r) => r.display_title.includes('preview')))}
      ${qcTable(qcPrev)}
    </div>

    <div class="card">
      <h3>6 · GATE 2 — Duyệt video preview ${gateBadge(v.gate2)}</h3>
      <p class="hint">Tải video preview ở lần chạy (mục Artifacts trên trang GitHub Actions), xem kỹ rồi mới duyệt.</p>
      <div class="row"><button class="green" id="btn-gate2" ${qcPrev?.passed && v.gate1 === 'approved' ? '' : 'disabled'}>Duyệt GATE 2</button></div>
    </div>

    <div class="card">
      <h3>7 · Final (1080×1920)</h3>
      <label><input type="checkbox" id="allow-mock" style="display:inline;width:auto"> Cho phép giọng MOCK (chỉ để thử quy trình)</label>
      <label><input type="checkbox" id="allow-ph" style="display:inline;width:auto"> Cho phép footage giữ chỗ (chỉ để thử quy trình)</label>
      <div class="row"><button class="primary" id="btn-final" ${v.gate2 === 'approved' ? '' : 'disabled'}>▶ Render final</button>
        ${v.gate2 === 'approved' ? '' : '<span class="muted">Cần duyệt GATE 2 trước.</span>'}</div>
      ${runsTable(runs.filter((r) => r.display_title.includes('final')))}
      ${qcTable(qcFinal)}
    </div>`;

  bindDetail(v, narration, storyboard, sb, manifest, runs);
  if (scroll) window.scrollTo({top: 0});
}

const CAMERAS = ['push-in', 'pull-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'parallax', 'static'];
const TRANSITIONS = ['cut', 'crossfade', 'dip-to-black'];
const opts = (list, cur) => list.map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');

function stylePicker(sb) {
  const presets = state.presets || [];
  if (!presets.length) return '';
  const cur = sb.style || 'cinematic-doc';
  const cards = presets
    .map(
      (p) => `<label class="style-card ${p.id === cur ? 'sel' : ''}" title="${esc(p.suits)}">
        <input type="radio" name="style" value="${esc(p.id)}" ${p.id === cur ? 'checked' : ''}>
        <img src="styles/${esc(p.id)}.jpg" alt="" loading="lazy">
        <b>${esc(p.name)}</b>
        <span class="muted small">${esc(p.summary)}</span>
        <span class="small">${p.source ? `Lemo-Opuscar · ${esc(p.source.en)}` : 'Nhận diện của kênh'} · render ${esc(p.cost)}</span>
      </label>`,
    )
    .join('');
  const cat = state.catalog?.styles || [];
  const catalog = cat.length
    ? `<details class="catalog"><summary>Xem cả ${cat.length} style của thư viện Lemo-Opuscar (${cat.filter((s) => s.preset).length} có preset cho Reels)</summary>
        <p class="hint">● chọn được ở trên · ○ là phim dựng hoàn toàn bằng code (vẽ, 3D, shader…), không áp lên footage được — làm thành phim riêng bằng skill Lemo-Opuscar.</p>
        <ul>${cat
          .map((s) => `<li>${s.preset ? '●' : '○'} <a href="${safeUrl(s.url)}" target="_blank" rel="noopener">${esc(s.en)}</a> <span class="muted">${esc(s.cn)} · ${esc(s.group_vi || '')}</span></li>`)
          .join('')}</ul></details>`
    : '';
  return `<h4>Style hình ảnh</h4>
    <p class="hint">Bộ áo phủ lên footage của cả video. Ảnh xem trước dùng hình vẽ mẫu; footage thật sẽ giàu chi tiết hơn.
      Đổi style là đổi storyboard → phải duyệt lại GATE 1.</p>
    <div class="styles">${cards}</div>${catalog}`;
}

function storyboardTable(sb) {
  return `<table><thead><tr><th>Cảnh</th><th>Lời đọc</th><th>Hình ảnh (mô tả · từ khóa tìm)</th><th>Camera · chuyển cảnh</th><th>Asset</th></tr></thead><tbody>
  ${sb.scenes
    .map(
      (s, i) => `<tr data-i="${i}">
      <td><b>${esc(s.id)}</b><br><span class="muted">~${esc(s.estimated_duration_seconds)}s</span></td>
      <td>${esc(s.narration)}</td>
      <td><textarea data-f="description">${esc(s.visual.description)}</textarea>
          <input data-f="search_query" value="${esc(s.visual.search_query)}" title="Từ khóa tìm footage (tiếng Anh)"></td>
      <td><select data-f="camera">${opts(CAMERAS, s.camera)}</select>
          <select data-f="transition" ${i === 0 ? 'disabled' : ''}>${opts(TRANSITIONS, s.transition)}</select></td>
      <td>${s.asset.source ? `${esc(s.asset.source.provider)} · ${esc(s.asset.source.license)}${s.asset.source.author ? `<br>${esc(s.asset.source.author)}` : ''}` : badge('chưa có', 'warn')}
          <br><span class="muted">${esc(s.asset.status)}</span></td></tr>`,
    )
    .join('')}</tbody></table>`;
}

function assetCard(a, sb) {
  const scene = sb?.scenes.find((s) => s.id === a.scene_id);
  const st = a.checks?.ok ? badge('đạt', 'ok') : a.source ? badge(a.status, 'warn') : badge('chưa có', 'bad');
  const src = a.source;
  return `<div class="asset" data-scene="${esc(a.scene_id)}">
    <b>${esc(a.scene_id)}</b> ${st} ${src?.provider === 'generated' ? badge('giữ chỗ', 'warn') : ''}
    <div class="muted small">${esc(scene?.visual.description || '')}</div>
    ${src ? `<div class="small">${esc(src.provider)} · ${esc(src.license)}${src.author ? ` · ${src.author_url ? `<a href="${safeUrl(src.author_url)}" target="_blank" rel="noopener">${esc(src.author)}</a>` : esc(src.author)}` : ''}
      ${src.page_url ? ` · <a href="${safeUrl(src.page_url)}" target="_blank" rel="noopener">trang nguồn</a>` : ''}</div>` : ''}
    ${a.candidates?.length ? `<div class="cands">${a.candidates
      .map((c) => `<img src="${safeUrl(c.preview_image)}" alt="${esc(c.provider_id)}" title="${esc(c.source.author || '')} — bấm để chọn"
        data-pid="${esc(c.provider_id)}" class="${src?.page_url === c.source.page_url ? 'sel' : ''}" loading="lazy">`)
      .join('')}</div>` : ''}
    ${a.checks && !a.checks.ok ? `<ul>${a.checks.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <details class="small"><summary>Dùng footage của bạn</summary>
      <label>File (MP4/MOV/JPG/PNG, ≤ 40 MB)<input type="file" accept="video/*,image/*" data-upload></label>
      <label>Giấy phép<select data-license>
        <option value="owned">owned — tôi tự quay/chụp</option>
        <option value="licensed">licensed — đã mua/được cấp phép</option>
        <option value="cc0">cc0</option><option value="public-domain">public-domain</option></select></label>
      <label>Tác giả / chủ sở hữu<input data-author></label>
      <label>Bằng chứng / link nguồn (bắt buộc với licensed, cc0, public-domain)<input data-note></label>
      <button data-do-upload>Tải lên &amp; gán cho ${esc(a.scene_id)}</button>
    </details>
  </div>`;
}

function runsTable(runs) {
  if (!runs.length) return '';
  return `<table style="margin-top:.6rem"><thead><tr><th>Lần chạy</th><th>Trạng thái</th><th>Thời gian</th><th></th></tr></thead><tbody>
    ${runs
      .slice(0, 5)
      .map((r) => `<tr><td>#${esc(r.run_number)}</td><td>${runBadge(r)}</td><td>${when(r.created_at)}</td>
        <td><a href="${safeUrl(r.html_url)}" target="_blank" rel="noopener">Mở · tải video (Artifacts)</a></td></tr>`)
      .join('')}</tbody></table>`;
}

function qcTable(qc) {
  if (!qc) return '';
  const icon = (c) => (c.passed ? '✅' : c.severity === 'warning' ? '⚠️' : '❌');
  return `<h3 style="margin-top:1rem">Báo cáo QC ${qc.passed ? badge('ĐẠT', 'ok') : badge('KHÔNG ĐẠT', 'bad')}
      <span class="muted small">${when(qc.created_at)}</span></h3>
    <table><tbody>${qc.checks.map((c) => `<tr><td>${icon(c)}</td><td>${esc(c.label)}</td><td class="muted">${esc(c.detail)}</td></tr>`).join('')}</tbody></table>`;
}

function bindDetail(v, narration, storyboardFile, sb, manifest, runs) {
  const countNarr = () => {
    const body = $('#narration').value.replace(/^---[\s\S]*?---/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^#.*$/m, '');
    const syl = body.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    const paras = body.split(/\n\s*\n/).filter((p) => p.trim()).length;
    $('#narr-count').textContent = `${paras} cảnh · ${syl} âm tiết (nên 100–135)`;
  };
  $('#narration').addEventListener('input', countNarr);
  countNarr();

  // Trước khi ghi đè: nếu file trên GitHub đã đổi (workflow vừa chạy, hoặc bạn lưu ở tab khác)
  // thì tải lại thay vì ghi đè lên bản mới hơn (tránh lỗi 409 và mất thay đổi của workflow).
  const isStale = async (file, loaded) => {
    const latest = await readFile(file);
    if (latest?.sha === loaded?.sha) return false;
    toast('File vừa được cập nhật trên GitHub (workflow vừa chạy). Đã tải lại bản mới — hãy sửa lại rồi lưu.', true);
    await openVideo(v.id, false);
    return true;
  };

  $('#btn-save-narr').onclick = guard(async () => {
    const text = $('#narration').value;
    if (text === narration?.text) return toast('Lời đọc không thay đổi.');
    if (await isStale(v.files.narration, narration)) return;
    const res = await writeFile(v.files.narration, textToB64(text), `Sửa lời đọc: ${v.id}`, narration?.sha);
    if (narration) narration.sha = res.content.sha;
    toast('Đã lưu lời đọc.');
    await dispatch('pipeline.yml', {action: 'storyboard', video_id: v.id});
  });

  $('#btn-save-sb').onclick = guard(async () => {
    if (!sb) return;
    document.querySelectorAll('tr[data-i]').forEach((tr) => {
      const s = sb.scenes[Number(tr.dataset.i)];
      s.visual.description = $('[data-f=description]', tr).value.trim() || s.visual.description;
      s.visual.search_query = $('[data-f=search_query]', tr).value.trim() || s.visual.search_query;
      s.camera = $('[data-f=camera]', tr).value;
      if (!$('[data-f=transition]', tr).disabled) s.transition = $('[data-f=transition]', tr).value;
    });
    const picked = $('input[name=style]:checked');
    if (picked) sb.style = picked.value;
    if (await isStale(v.files.storyboard, storyboardFile)) return;
    const res = await writeFile(v.files.storyboard, textToB64(`${JSON.stringify(sb, null, 2)}\n`), `Sửa storyboard: ${v.id}`, storyboardFile.sha);
    storyboardFile.sha = res.content.sha;
    toast('Đã lưu storyboard.');
    await dispatch('pipeline.yml', {action: 'index', video_id: v.id});
  });

  document.querySelectorAll('input[name=style]').forEach((r) => {
    r.onchange = () => document.querySelectorAll('.style-card').forEach((c) => c.classList.toggle('sel', $('input', c).checked));
  });
  $('#btn-search').onclick = guard(() => dispatch('pipeline.yml', {action: 'assets-search', video_id: v.id}));
  $('#btn-placeholder').onclick = guard(() => dispatch('pipeline.yml', {action: 'assets-placeholder', video_id: v.id}));
  $('#btn-check').onclick = guard(() => dispatch('pipeline.yml', {action: 'assets-check', video_id: v.id}));

  document.querySelectorAll('.asset').forEach((card) => {
    const scene = card.dataset.scene;
    card.querySelectorAll('img[data-pid]').forEach((img) => {
      img.onclick = guard(async () => {
        if (await confirmBox('Chọn footage', `<p>Dùng <b>${esc(img.dataset.pid)}</b> cho cảnh <b>${esc(scene)}</b>?</p>`)) {
          await dispatch('pipeline.yml', {action: 'assets-choose', video_id: v.id, scene, value: img.dataset.pid});
        }
      });
    });
    $('[data-do-upload]', card).onclick = guard(async () => {
      const file = $('[data-upload]', card).files[0];
      if (!file) return toast('Chọn file trước.', true);
      if (file.size > 40 * 1024 * 1024) return toast('File > 40 MB. Hãy nén lại (vd 1080×1920, H.264).', true);
      const license = $('[data-license]', card).value;
      const note = $('[data-note]', card).value.trim();
      if (license !== 'owned' && !note) return toast('Giấy phép này cần bằng chứng / link nguồn.', true);
      const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] || '').toLowerCase();
      const path = `public/footage/user/${v.id}/${scene}${ext}`;
      toast('Đang tải file lên…');
      const b64 = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(',')[1]);
        r.onerror = rej;
        r.readAsDataURL(file);
      });
      const existing = await gh(repoPath(`/contents/${path}?ref=${encodeURIComponent(cfg().branch)}`)).catch(() => null);
      await writeFile(path, b64, `Footage ${scene} cho ${v.id}`, existing?.sha);
      await dispatch('pipeline.yml', {
        action: 'assets-add', video_id: v.id, scene, value: path, license,
        author: $('[data-author]', card).value.trim(), note,
      });
    });
  });

  $('#btn-gate1').onclick = guard(async () => {
    const ok = await confirmBox(
      'Duyệt GATE 1',
      `<p>Bạn xác nhận đã đọc kỹ và đồng ý với:</p><ul><li>Lời đọc (${v.scenes} cảnh)</li><li>Storyboard: hình ảnh, camera, chuyển cảnh</li>
       <li>Kế hoạch asset và giấy phép từng cảnh</li></ul>
       ${v.assets.placeholder ? `<p>⚠️ Còn ${v.assets.placeholder} cảnh dùng footage giữ chỗ — chỉ render được preview.</p>` : ''}
       <label>Ghi chú (tùy chọn)<input id="gate-note"></label>`,
    );
    if (ok) await dispatch('pipeline.yml', {action: 'approve-gate1', video_id: v.id, note: $('#gate-note')?.value});
  });
  $('#btn-preview').onclick = guard(() => dispatch('render.yml', {video_id: v.id, mode: 'preview'}));
  $('#btn-gate2').onclick = guard(async () => {
    const last = runs.find((r) => r.display_title.includes('preview') && r.conclusion === 'success');
    const ok = await confirmBox(
      'Duyệt GATE 2',
      `<p>Bạn đã <b>xem hết video preview</b> và đồng ý cho render bản final?</p>
       ${last ? `<p class="muted">Lần render preview: <a href="${safeUrl(last.html_url)}" target="_blank" rel="noopener">#${esc(last.run_number)}</a></p>` : ''}
       <label>Ghi chú (tùy chọn)<input id="gate-note"></label>`,
    );
    if (ok) await dispatch('pipeline.yml', {action: 'approve-gate2', video_id: v.id, value: last ? String(last.id) : '', note: $('#gate-note')?.value});
  });
  $('#btn-final').onclick = guard(() =>
    dispatch('render.yml', {
      video_id: v.id, mode: 'final',
      allow_mock_voice: String($('#allow-mock').checked), allow_placeholders: String($('#allow-ph').checked),
    }),
  );
}

// ---------- Wiring ----------
document.addEventListener('click', guard(async (e) => {
  const li = e.target.closest('#video-list li[data-id]');
  if (li) return openVideo(li.dataset.id);
  const btn = e.target.closest('#post-list button[data-post]');
  if (btn) {
    const post = btn.dataset.post;
    if (await confirmBox('Tạo video mới', `<p>Tạo bản nháp lời đọc + storyboard từ <b>${esc(post)}</b>?</p>`)) {
      await dispatch('pipeline.yml', {action: 'prepare', post});
    }
  }
}));
$('#btn-settings').onclick = openSettings;
$('#btn-refresh').onclick = guard(async () => {
  await loadIndex();
  await loadActivity();
  toast('Đã tải lại.');
});
$('#btn-test').onclick = guard(async () => {
  saveSettingsFromForm();
  const r = await gh(repoPath(''));
  $('#settings-status').textContent = `✓ Kết nối được ${r.full_name} (${r.private ? 'riêng tư' : 'công khai'}).`;
});
$('#btn-forget').onclick = () => {
  localStorage.removeItem(STORE);
  $('#settings-form').token.value = '';
  $('#settings-status').textContent = 'Đã xóa token khỏi trình duyệt.';
};
$('#settings').addEventListener('close', guard(async () => {
  if ($('#settings').returnValue === 'save') {
    saveSettingsFromForm();
    await loadIndex();
    await loadActivity();
  }
}));

guard(async () => {
  await loadActivity();
  await loadIndex();
})();

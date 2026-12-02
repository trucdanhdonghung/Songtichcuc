import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {canonical, nowIso, readJson, sha256, writeJson} from './lib/io';
import {parseFrontmatter} from './lib/markdown';
import {rel, videoPaths} from './lib/paths';
import {ApprovalSchema, ManifestSchema, StoryboardSchema, TimelineFileSchema, type Approval} from './lib/schema';

/**
 * HAI CỔNG DUYỆT (không bao giờ tự vượt qua):
 *  GATE 1 — lời đọc + storyboard + kế hoạch asset. Ràng buộc bằng plan_hash:
 *           sửa bất kỳ nội dung nào sau khi duyệt → duyệt lại.
 *  GATE 2 — video preview. Ràng buộc bằng timeline_hash: bản final phải
 *           dựng ra đúng timeline đã xem ở preview.
 */

export const computePlanHash = async (id: string): Promise<string> => {
  const p = videoPaths(id);
  const {data, body} = parseFrontmatter(await readFile(p.narration, 'utf8'));
  const {trang_thai: _ignored, ...meta} = data;
  const sb = await readJson(p.storyboard, StoryboardSchema);
  const m = await readJson(p.manifest, ManifestSchema);
  const plan = {
    narration: {meta, body: body.trim()},
    storyboard: {
      ...sb,
      scenes: sb.scenes.map(({estimated_duration_seconds: _d, asset: _a, ...rest}) => rest),
    },
    assets: m.assets.map((a) => ({
      scene_id: a.scene_id,
      type: a.type,
      path: a.path,
      trim: a.trim_start_seconds,
      source: a.source
        ? {
            provider: a.source.provider,
            license: a.source.license,
            page_url: a.source.page_url,
            download_url: a.source.download_url,
            author: a.source.author,
            notes: a.source.notes,
          }
        : null,
    })),
  };
  return sha256(canonical(plan)).slice(0, 24);
};

export const loadApproval = async (id: string): Promise<Approval> => {
  const p = videoPaths(id);
  return existsSync(p.approval) ? readJson(p.approval, ApprovalSchema) : {video_id: id, gate1: null, gate2: null};
};

export type GateState = 'approved' | 'stale' | 'missing';

export const gateStatus = async (id: string, currentTimelineHash?: string) => {
  const ap = await loadApproval(id);
  const p = videoPaths(id);
  const planReady = existsSync(p.narration) && existsSync(p.storyboard) && existsSync(p.manifest);
  const planHash = planReady ? await computePlanHash(id) : null;
  const gate1: GateState = !ap.gate1 ? 'missing' : ap.gate1.plan_hash === planHash ? 'approved' : 'stale';
  let gate2: GateState = 'missing';
  if (ap.gate2) {
    let th = currentTimelineHash;
    if (!th && existsSync(p.timeline)) {
      const {timelineHash} = await import('./pipeline/timeline');
      th = timelineHash(await readJson(p.timeline, TimelineFileSchema));
    }
    gate2 = gate1 === 'approved' && ap.gate2.timeline_hash === th ? 'approved' : 'stale';
  }
  return {approval: ap, planHash, gate1, gate2};
};

export const approveGate = async (
  id: string,
  gate: 1 | 2,
  by: string,
  opts: {note?: string; previewRun?: string} = {},
) => {
  if (!by.trim()) throw new Error('Cần ghi tên người duyệt (--by)');
  const p = videoPaths(id);
  const st = await gateStatus(id);
  const ap = st.approval;
  if (gate === 1) {
    if (!st.planHash) throw new Error('Chưa có đủ narration/storyboard/manifest để duyệt');
    const m = await readJson(p.manifest, ManifestSchema);
    const noAsset = m.assets.filter((a) => !a.source || !a.path).map((a) => a.scene_id);
    if (noAsset.length) throw new Error(`Chưa có kế hoạch asset cho cảnh: ${noAsset.join(', ')}`);
    ap.gate1 = {approved_by: by, approved_at: nowIso(), note: opts.note ?? null, plan_hash: st.planHash};
    ap.gate2 = null; // duyệt lại kế hoạch → phải duyệt lại preview
  } else {
    if (st.gate1 !== 'approved') throw new Error('GATE 1 chưa được duyệt (hoặc nội dung đã đổi sau khi duyệt)');
    if (!existsSync(p.timeline)) throw new Error('Chưa có timeline — hãy render preview trước');
    const qcFile = p.qcJson('preview');
    if (!existsSync(qcFile)) throw new Error(`Chưa có báo cáo QC preview (${rel(qcFile)})`);
    const qc = JSON.parse(await readFile(qcFile, 'utf8')) as {passed: boolean; timeline_hash: string};
    const {timelineHash} = await import('./pipeline/timeline');
    const th = timelineHash(await readJson(p.timeline, TimelineFileSchema));
    if (!qc.passed) throw new Error('Preview chưa qua QC — không thể duyệt GATE 2');
    if (qc.timeline_hash !== th) throw new Error('Báo cáo QC không khớp timeline hiện tại — render preview lại');
    ap.gate2 = {approved_by: by, approved_at: nowIso(), note: opts.note ?? null, timeline_hash: th, preview_run: opts.previewRun ?? null};
  }
  await writeJson(p.approval, ap);
  return ap;
};

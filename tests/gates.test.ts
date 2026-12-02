import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {describe, it} from 'node:test';
import {computePlanHash, gateStatus} from '../scripts/gates';
import {videoPaths} from '../scripts/lib/paths';
import {buildForRender} from '../scripts/render';

const ID = 'bua-com-cho-nguoi-ve-muon';

describe('cổng duyệt (chỉ đọc, không ghi file duyệt)', () => {
  it('plan_hash ổn định giữa các lần tính', async () => {
    assert.equal(await computePlanHash(ID), await computePlanHash(ID));
  });
  it('video mẫu chưa được duyệt', async () => {
    const st = await gateStatus(ID);
    if (existsSync(videoPaths(ID).approval)) return; // chủ kênh đã duyệt trong repo thật
    assert.equal(st.gate1, 'missing');
    assert.equal(st.gate2, 'missing');
  });
  it('render preview bị chặn khi chưa qua GATE 1', async () => {
    if (existsSync(videoPaths(ID).approval)) return;
    await assert.rejects(buildForRender(ID, {mode: 'preview', log: () => {}}), /GATE 1/);
  });
  it('render final bị chặn khi chưa qua GATE 2', async () => {
    if (existsSync(videoPaths(ID).approval)) return;
    await assert.rejects(buildForRender(ID, {mode: 'final', log: () => {}}), /GATE/);
  });
});

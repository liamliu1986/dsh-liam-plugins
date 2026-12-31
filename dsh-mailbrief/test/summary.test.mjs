import assert from 'node:assert/strict';
import { summarizeEmail, summarizeLocally, summarizeWithModel, excerptOf } from '../lib/summary.js';

const short = '王老师，您好：\n请于本周五前确认会议时间。\n谢谢。';
assert.match(summarizeLocally(short), /请于本周五前确认会议时间/);

const long = [
  '各位同事：',
  '本季度项目复盘会议定于 2026 年 12 月 31 日下午 3 点举行，请所有项目负责人准时参加。',
  '财务部已经完成第四季度预算审批，相关报销请在 1 月 5 日之前提交，逾期将顺延到下个月处理。',
  '关于新版本发布，技术团队计划在本周四完成灰度验证，之后会同步结果到项目管理平台。',
  '此外，请大家抽空更新自己的联系方式，方便行政同事整理通讯录。',
  '人力资源部提醒各位同事在本月内完成年度培训课程的报名，并确认个人发展计划中的目标与直属主管保持一致。',
  '行政部同时开放了下一年度办公用品需求登记，常用物资可以提前在内部系统中提交申请，便于统一采购与配送。',
  '项目管理办公室会整理各团队的里程碑完成情况，在下周例会上集中说明延期风险和资源协调建议。',
  '信息安全团队要求所有成员及时更新办公设备密码，并开启双重验证，旧设备请在周五下班前完成登记。',
  '感谢大家的配合，祝工作顺利！',
].join('\n');
const local = summarizeLocally(long);
assert.ok(local.length <= 360, 'local summary respects the budget');
assert.match(local, /12 月 31 日|预算审批|1 月 5 日|灰度验证/, 'local summary keeps salient details');
assert.equal(local.includes('祝工作顺利'), false, 'boilerplate closing is skipped');
assert.match(local, /^• /, 'long local summaries are formatted as bullets');

assert.equal(summarizeLocally(''), '（这封邮件没有可提取的纯文本正文。）');
assert.ok(excerptOf('line1\r\nline2', 100).includes('line1\nline2'));

let seenOptions = null;
const fakeLlm = {
  async *stream(options) {
    seenOptions = options;
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: '摘要：项目复盘会于 12 月 31 日举行。\n' };
    yield { type: 'text-delta', index: 0, text: '• 预算审批已完成，报销需在 1 月 5 日前提交。' };
    yield { type: 'finish', reason: { kind: 'stop' } };
  },
};
const email = {
  from: { name: '小明', email: 'xm@example.com' },
  subject: '项目复盘与报销提醒',
  date: '2026-12-30T08:00:00.000Z',
  text: long,
};
const ai = await summarizeEmail({
  email,
  llm: fakeLlm,
  selection: { provider: 'mock-provider', model: 'mock-model' },
  useAi: true,
});
assert.equal(ai.summaryKind, 'ai');
assert.equal(ai.summary, '项目复盘会于 12 月 31 日举行。\n• 预算审批已完成，报销需在 1 月 5 日前提交。');
assert.equal(seenOptions.provider, 'mock-provider');
assert.equal(seenOptions.model, 'mock-model');
assert.equal(seenOptions.maxTokens, 520);
assert.match(seenOptions.messages[0].content[0].text, /项目复盘与报销提醒/);
assert.match(seenOptions.messages[0].content[0].text, /12 月 31 日/);

let called = false;
const off = await summarizeEmail({
  email,
  llm: { async *stream() { called = true; yield { type: 'finish', reason: { kind: 'stop' } }; } },
  selection: { provider: 'p', model: 'm' },
  useAi: false,
});
assert.equal(called, false, 'AI is not called when disabled');
assert.equal(off.summaryKind, 'local');
assert.equal(off.fallbackReason, '');

const failingLlm = {
  async *stream() {
    yield { type: 'text-delta', index: 0, text: 'partial answer' };
    yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'mock rate limited' } } };
  },
};
const fallback = await summarizeEmail({
  email,
  llm: failingLlm,
  selection: { provider: 'p', model: 'm' },
  useAi: true,
});
assert.equal(fallback.summaryKind, 'local');
assert.equal(fallback.fallbackReason, 'mock rate limited');
assert.match(fallback.summary, /复盘会议|预算审批/);

await assert.rejects(
  () => summarizeWithModel({ email, llm: fakeLlm, selection: null }),
  /尚未配置默认模型/,
);
await assert.rejects(
  () => summarizeWithModel({ email: { ...email, text: '   ' }, llm: fakeLlm, selection: { provider: 'p', model: 'm' } }),
  /没有可总结的正文/,
);

console.log('PASS summary generation with AI and local fallback');

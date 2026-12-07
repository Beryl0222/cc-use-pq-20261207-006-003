import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  dispatchAlias,prepareAlias,receiveAliasReturns,revokeAlias
} from '../src/alias/index.js';
import type {AliasDesk,AliasRow,AliasSheet} from '../src/alias/types.js';
import {
  afterReturns,dispatchPlan,earlyReturns,revocationDecision,ruanCase
} from './alias-fixture.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const outDir=join(root,'samples','ruan-guanzhu');
mkdirSync(outDir,{recursive:true});

const writeJson=(name:string,value:unknown)=>{
  writeFileSync(join(outDir,name),JSON.stringify(value,null,2)+'\n','utf8');
};

const caseData=ruanCase();
const before=prepareAlias(caseData);
const sheet=dispatchAlias(before,dispatchPlan);
const earlyBatch=earlyReturns(sheet);
const earlyDesk=receiveAliasReturns(before,sheet,earlyBatch);
const afterRevoke=revokeAlias(earlyDesk,revocationDecision);
const afterBatch=afterReturns(sheet);
const finalDesk=receiveAliasReturns(afterRevoke,sheet,afterBatch);

writeJson('case.json',caseData);
writeJson('dispatch-plan.json',dispatchPlan);
writeJson('revocation.json',revocationDecision);
writeJson('returns-early.json',earlyBatch);
writeJson('returns-after.json',afterBatch);
writeJson('alias-desk-before.json',before);
writeJson('alias-sheet-before.json',sheet);
writeJson('alias-desk-early-received.json',earlyDesk);
writeJson('alias-desk-after-revoke.json',afterRevoke);
writeJson('alias-desk-after-receipts.json',finalDesk);
writeJson('triage-after.json',{
  ticket:finalDesk.lastTriage!.ticket,
  triage:finalDesk.lastTriage,
  reviews:finalDesk.reviews,
  retained:finalDesk.retained.map(item=>({
    key:item.key,outcome:item.outcome,reason:item.reason,answer:item.answer,
    signedRegistration:item.signedRegistration
  }))
});

const md=renderReport({before,sheet,earlyDesk,afterRevoke,afterBatch,finalDesk});
writeFileSync(join(outDir,'清单前后对照.md'),md,'utf8');

console.log(JSON.stringify({
  ok:true,outDir,
  rows:before.rows.length,
  before:Object.fromEntries(before.rows.map(r=>[r.cue.id,{status:r.status,pointer:r.pointer?.registrationId??null,via:r.via}])),
  pullback:afterRevoke.recheck!.pullback.map(p=>({id:p.id,delta:p.delta})),
  unchanged:afterRevoke.recheck!.unchanged,
  triage:{
    collected:finalDesk.lastTriage!.collected.map(x=>x.row),
    retainedOld:finalDesk.lastTriage!.retainedOld.map(x=>x.row),
    rereview:finalDesk.lastTriage!.rereview.map(x=>x.row)
  },
  ledger:{reviews:finalDesk.reviews.length,retained:finalDesk.retained.length},
  report:join(outDir,'清单前后对照.md')
},null,2));

/* ---------------- 报告渲染 ---------------- */

function clean(cell:unknown):string{
  return String(cell??'—').replaceAll('|','／').replaceAll('\n',' / ').trim()||'—';
}
function boldCaption(row:AliasRow):string{
  const t=row.cue.text;
  return clean(t.slice(0,row.hit.start)+'**'+row.hit.quote+'**'+t.slice(row.hit.end));
}
function sourceOf(desk:AliasDesk,id:string){return desk.input.sources.find(s=>s.id===id)!;}
function regOf(desk:AliasDesk,id:string){return desk.registrations.find(r=>r.id===id)!;}
function rowOf(desk:AliasDesk,id:string):AliasRow{return desk.rows.find(r=>r.cue.id===id)!;}

function basisLines(desk:AliasDesk,regId:string):string[]{
  const reg=regOf(desk,regId);
  return reg.citations.map(cid=>{
    const c=desk.input.citations.find(x=>x.id===cid)!;
    const src=sourceOf(desk,c.source);
    return `  - 依据 ${cid}（${src.credit}，版本 ${src.edition}）：逐字段落「${c.span.quote}」`;
  });
}

function locationText(row:AliasRow):string{
  const loc=row.location;
  if (loc.route==='explicit-line'){
    return `台词同句明确事件地「${loc.eventPlace?.name}」（字幕坐标 ${loc.eventPlace?.span?.start}–${loc.eventPlace?.span?.end}）`;
  }
  if (loc.route==='adjacent-cue'){
    const step=loc.trace[0]!;
    return `本句无地名；回点到${step.relation==='preceding'?'前一':'后一'}邻句 ${step.cueId} 的「${step.quote}」（该句：${step.text}）`;
  }
  return '本句与邻句均无可用地点；换场单地区栏：'+(loc.sheet.region??'空缺');
}

function pointerText(row:AliasRow):string{
  if (row.pointer) return `${row.pointer.registrationId} → ${row.pointer.person.name}（${row.pointer.region}）`;
  if (row.status==='ambiguous') return '多人保留：'+row.candidates.map(c=>`${c.registrationId}·${c.person.name}·${c.region}`).join(' / ');
  return '无法确认：'+(row.reason??'');
}

function renderReport(ctx:{
  before:AliasDesk;sheet:AliasSheet;earlyDesk:AliasDesk;
  afterRevoke:AliasDesk;afterBatch:ReturnType<typeof afterReturns>;finalDesk:AliasDesk;
}):string{
  const {before,afterRevoke,finalDesk}=ctx;
  const L:string[]=[];
  const push=(...lines:string[])=>L.push(...lines);

  push('# 「阮馆主」同年同称 · 榆渡／北庭地区消歧交叉样例');
  push('');
  push('> 本报告由 `tests/alias-demo.ts`（`npm run demo`）对虚构数据实际运行后生成；年号、人物、文献、换场单均为拟造。');
  push('> 引文坐标为 JavaScript UTF-16 半开区间，导入时逐字校验；所有 JSON 产物与本报告同批写入 `samples/ruan-guanzhu/`。');
  push('');
  push('## 一、索引事实：同一原词、同一年、两个地区、两个人');
  push('');
  push(`词条 **${before.word}**，年份 **${before.year}**（${before.input.era?.name}三年）。史料索引把同一称谓的两种使用习惯分别登记：`);
  push('');
  push('| 登记 | 原词/年份 | 地区 | 候选人 | 使用习惯 | 换场单（地区·原稿出处） | 依据段数 |');
  push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const reg of before.registrations){
    const sheet=before.input.sheets.find(s=>s.id===reg.sheet)!;
    push(`| ${reg.id} | ${clean(reg.word)} / ${reg.year} | ${clean(reg.region)} | ${reg.person.id}：**${reg.person.name}** | ${clean(reg.habit)} | ${sheet.id}：${clean(sheet.origin)} | ${reg.citations.length} |`);
  }
  push('');
  push('两条登记的来源依据（编辑在清单中看到的“来源依据”原文）：');
  push('');
  for (const reg of before.registrations){
    push(`- **${reg.id}｜${reg.region}｜${reg.person.name}**`);
    push(...basisLines(before,reg.id));
  }
  push('');

  push('## 二、交叉样例核对清单（撤销前）');
  push('');
  push('清单每行都给出：原词命中、候选人、时间地域、地点证据链与来源依据；下表字幕中 **加粗** 为原词命中。');
  push('');
  push('| 样例 | 字幕原文 | 地点判定 | 事件地／发言地 | 撤销前指向 | 候选依据 |');
  push('| --- | --- | --- | --- | --- | --- |');
  const sampleMeta:Record<string,string>={
    X1:'同年同称·榆渡直写',X2:'同年同称·北庭直写',X3:'台词只提外地',
    X4:'邻句给地点·回点',X5:'就地自报本名',X6:'没有可用地点'
  };
  for (const id of ['X1','X2','X3','X4','X5','X6']){
    const r=rowOf(before,id);
    const ev=r.location.eventPlace?`事件：${r.location.eventPlace.name}`:'事件：—';
    const sp=r.location.speakingPlace?`发言：${r.location.speakingPlace.name}（${r.location.speakingPlace.evidence==='sheet'?'换场单':'句内框架'}）`:'发言：—';
    const cand=r.candidates.map(c=>`${c.person.name}[${c.basisCount}段]`).join('、');
    push(`| ${id} ${clean(sampleMeta[id])} | ${boldCaption(r)} | ${clean(locationText(r))} | ${ev}；${sp} | ${clean(pointerText(r))} | ${clean(cand)} |`);
  }
  push('');

  push('### 2.1 同年同称（X1 与 X2）：年份相同，按台词明确写出的事件地区分流');
  push('');
  push('- **X1**「'+rowOf(before,'X1').cue.text+'」：地名「榆渡」与原词直接相连（坐标 '+
    `${rowOf(before,'X1').location.eventPlace!.span!.start}–${rowOf(before,'X1').location.eventPlace!.span!.end}），按该处检查称谓 → ${pointerText(rowOf(before,'X1'))}。`);
  push('- **X2**「'+rowOf(before,'X2').cue.text+'」：「北庭的阮馆主」同句明确事件地 → '+pointerText(rowOf(before,'X2'))+'。');
  push('- 两条片段年份都是 822，仅凭年份无法区分；地区是必要条件。');
  push('');

  push('### 2.2 台词只提外地（X3）：发言地与事件地不是同一个地方');
  push('');
  const x3=rowOf(before,'X3');
  push(`- 字幕：「${x3.cue.text}」（对白，说话人 ${x3.cue.speaker}，即榆渡馆主阮峥）。`);
  push('- 句中两个地名各司其职：「我在**榆渡**听说」是发言地点框架（句内证据，且与换场单 '+x3.location.sheet.id+' 标的地区一致）；「**北庭**的阮馆主」是角色听说的那件事的发生地点。');
  push('- 规则执行：遇到明确指出事情发生地点的台词，按事件地「北庭」检查称谓 → '+pointerText(x3)+'，不会因为说话人身在榆渡而错指阮峥。');
  push('');

  push('### 2.3 地点来自邻句（X4）：回点到给出地点的那段');
  push('');
  const x4=rowOf(before,'X4');
  push(`- 原句 X4「${x4.cue.text}」本身没有地名；紧邻前一句 X4-place「${x4.location.trace[0]!.text}」给出「${x4.location.trace[0]!.quote}」。`);
  push(`- 清单保留回点链：${x4.location.trace[0]!.cueId} 的坐标 ${x4.location.trace[0]!.span.start}–${x4.location.trace[0]!.span.end}，切片逐字等于「${x4.location.trace[0]!.quote}」→ ${pointerText(x4)}。`);
  push('');

  push('### 2.4 就地自报本名（X5）：字幕写出本名，原文显式确认旧称，显示是哪段文字帮了消歧');
  push('');
  const x5=rowOf(before,'X5');
  push(`- 字幕：「${x5.cue.text}」；字幕内本名命中「${x5.captionName!.span.quote}」（坐标 ${x5.captionName!.span.start}–${x5.captionName!.span.end}）。`);
  push(`- 帮助消歧的原文段落：**${x5.disambiguation!.credit}**（版本 ${x5.disambiguation!.edition}），逐字引文「${x5.disambiguation!.span.quote}」，坐标 ${x5.disambiguation!.span.start}–${x5.disambiguation!.span.end}，同时包含旧称「阮馆主」与本名「阮峥」。`);
  push('- 因此 X5 经 `name-confirmation` 落指 '+pointerText(x5)+'；该段就是清单 `disambiguation` 字段向编辑展示的依据，而不是只给一个人名结论。');
  push('');

  push('### 2.5 没有可用地点（X6）：两个候选人都保留，文献多也不直接采用');
  push('');
  const x6=rowOf(before,'X6');
  push(`- 字幕：「${x6.cue.text}」；「州里」是泛称，不在登记地名表（榆渡／北庭）中；邻句 X6-ctx「文会那日，来客不少。」也无地名；换场单 HC-MISC 为残页，地区栏空缺。`);
  push(`- 清单状态 **ambiguous**，候选人按索引登记顺序保留：${x6.candidates.map(c=>`${c.person.name}（${c.region}，依据 ${c.basisCount} 段）`).join('；')}。`);
  push('- 北庭条文献依据更多（4 段对 3 段），系统不按文献数量或先验偏好落指；X6 留给编辑补地点后再判。');
  push('');

  push('## 三、撤销一条别名登记后，清单前后变化');
  push('');
  push(`撤销决定：操作人 ${revocationDecision.by}，时刻 ${revocationDecision.at}（台账历史已记录）。`);
  push(`理由：「${revocationDecision.reason}」`);
  push('');
  const rep=afterRevoke.recheck!;
  push('重看同一批 6 个片段，按“指针是否仍成立”逐片比对撤销前快照与重算结果：');
  push('');
  push('| 片段 | 撤销前 | 撤销后 | 变化分类 | 拉回审阅 | 说明 |');
  push('| --- | --- | --- | --- | --- | --- |');
  const beforeMap=new Map(before.rows.map(r=>[r.cue.id,r]));
  const afterMap=new Map(afterRevoke.rows.map(r=>[r.cue.id,r]));
  const pullById=new Map(rep.pullback.map(p=>[p.id,p]));
  for (const id of ['X1','X2','X3','X4','X5','X6']){
    const b=beforeMap.get(id)!;
    const a=afterMap.get(id)!;
    const p=pullById.get(id);
    const beforeCell=`${b.status}｜${b.pointer?`${b.pointer.registrationId}·${b.pointer.person.name}`:'候选 '+b.candidates.map(c=>c.registrationId).join('/')}`;
    const afterCell=`${a.status}｜${a.pointer?`${a.pointer.registrationId}·${a.pointer.person.name}`:(a.candidates.length?'候选 '+a.candidates.map(c=>c.registrationId).join('/'):'无生效候选')}`;
    const delta=p?`${p.delta}`:'unchanged';
    push(`| ${id} | ${clean(beforeCell)} | ${clean(afterCell)} | ${clean(delta)} | ${p?'是':'否'} | ${clean(p?.detail??'依据与人选均未变化，不进回查队列')} |`);
  }
  push('');
  push(`**拉回清单（${rep.pulled} 条）**：`);
  push('');
  for (const p of rep.pullback){
    push(`- **${p.id}**（${p.delta}）：${p.detail}。撤销前指纹 ${p.before.fingerprint.slice(0,12)}… → 撤销后 ${p.after.fingerprint.slice(0,12)}…`);
  }
  push('');
  push(`**不拉动（${rep.unchanged.length} 条）**：${rep.unchanged.join('、')}——它们的解析只依赖仍生效的 reg-beiting，行指纹逐字节不变。`);
  push('');

  push('## 四、撤销后才收到的回单如何处置');
  push('');
  push('核对单 `rg-ticket-01` 在撤销前发出；撤销后到达的 6 份回答仍绑定原单摘要。处置规则：签的是已撤销旧人选 → 留存给编辑查阅，不入已收意见账；条目依据指纹与当前清单一致且签署人选就是当前指向 → 收回入账；依据已变或人选不符 → 转重审留存。');
  push('');
  const tri=finalDesk.lastTriage!;
  type TriInfo={kind:string;reviewer:string;choice:string;reason:string};
  const triRow=new Map<string,TriInfo>();
  for (const x of tri.collected) triRow.set(x.row,{kind:'已收回',reviewer:x.reviewer,choice:x.choice,reason:x.reason});
  for (const x of tri.retainedOld) triRow.set(x.row,{kind:'留存·旧人选',reviewer:x.reviewer,choice:x.choice,reason:x.reason});
  for (const x of tri.rereview) triRow.set(x.row,{kind:'转重审',reviewer:x.reviewer,choice:x.choice,reason:x.reason});
  push('| 片段 | 回单审阅人 | 签署人选 | 处置 | 原因 |');
  push('| --- | --- | --- | --- | --- |');
  for (const a of ctx.afterBatch.answers){
    const info=triRow.get(a.row)!;
    const fpNow=afterRevoke.rows.find(r=>r.id===a.row)!.rowFingerprint;
    const fpSame=a.rowFingerprint===fpNow;
    push(`| ${a.row} | ${a.reviewer} | ${a.choice} | ${info.kind} | 撤销前条目指纹${fpSame?'与现清单一致':'已变化'}；${clean(info.reason)} |`);
  }
  push('');
  push(`结果：收回 **${tri.collected.length}** 条（X2、X3，editor-wu，签 reg-beiting）；留存旧人选回单 **${tri.retainedOld.length}** 条（X1、X4、X5、X6 均签已撤销的 reg-yudu/阮峥，含 editor-ding、editor-ji、editor-geng），完整回单保存在 \`triage-after.json\` 与台账 \`retained\` 字段供编辑查阅；转重审 ${tri.rereview.length} 条。`);
  push('');
  push(`台账意见账：撤销前早期回单收回 ${ctx.earlyDesk.reviews.length} 条（X1、X4 签榆渡，X2、X3 签北庭，作为撤销前历史保留）；本批新收回 2 条后共 **${finalDesk.reviews.length}** 条。同一批回单重复导回幂等，不重复入账、不重复留存。`);
  push('');

  push('## 五、复跑方式与命令对应');
  push('');
  push('```sh');
  push('npm run build');
  push('npm run demo   # 重放本样例并重新生成全部 JSON 与本报告');
  push('```');
  push('');
  push('也可直接走 CLI（案例与撤销决定在本目录；回单批次 `returns-after.json` 绑定撤销前核对单，其条目指纹与撤销前清单逐字节一致）：');
  push('');
  push('```sh');
  push('npm start -- alias-prepare samples/ruan-guanzhu/case.json --out /tmp/alias-desk.json');
  push('printf \'{"ticket":"rg-ticket-01"}\' > /tmp/plan.json');
  push('npm start -- alias-dispatch /tmp/alias-desk.json /tmp/plan.json --out /tmp/sheet.json');
  push('npm start -- alias-revoke /tmp/alias-desk.json samples/ruan-guanzhu/revocation.json --out /tmp/desk-after.json');
  push('npm start -- alias-checklist /tmp/desk-after.json   # 查看 recheck.pullback（4 条）');
  push('npm start -- alias-receive /tmp/desk-after.json /tmp/sheet.json samples/ruan-guanzhu/returns-after.json --out /tmp/desk-received.json');
  push('node -e \'const d=require("/tmp/desk-received.json");console.log(d.lastTriage)\'');
  push('```');
  push('');
  push('自动化断言见 `tests/alias.test.ts`（7 组，含四种交叉样例、撤销拉回、回单分流、篡改校验与 CLI 全程）。');
  push('');
  return L.join('\n')+'\n';
}

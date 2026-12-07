import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  aliasChecklist,dispatchAlias,prepareAlias,readAliasDesk,receiveAliasReturns,revokeAlias
} from '../src/alias/index.js';
import {Fault} from '../src/value.js';
import {
  afterReturns,earlyReturns,revocationDecision,ruanCase
} from './alias-fixture.js';
import type {AliasReturnBatch,AliasSheet} from '../src/alias/types.js';

const desk=()=>prepareAlias(ruanCase());
const row=(d:ReturnType<typeof desk>,id:string)=>{
  const found=d.rows.find(r=>r.cue.id===id);
  assert.ok(found,`缺少片段 ${id}`);
  return found;
};

test('交叉样例：同年同称按事件地点落指，坐标与引文逐字相符',()=>{
  const d=desk();
  assert.equal(d.rows.length,6);

  // 所有命中、地名、回点、依据坐标都必须能回原文切片
  for (const r of d.rows){
    assert.equal(r.cue.text.slice(r.hit.start,r.hit.end),r.hit.quote);
    for (const m of r.location.mentions){
      if (m.span) assert.equal(r.cue.text.slice(m.span.start,m.span.end),m.span.quote);
    }
    for (const t of r.location.trace){
      assert.equal(t.text.slice(t.span.start,t.span.end),t.quote);
    }
    for (const c of r.candidates){
      for (const b of c.basis){
        const source=d.input.sources.find(s=>s.id===b.sourceId)!;
        assert.equal(source.text.slice(b.span.start,b.span.end),b.span.quote);
      }
      if (c.nameConfirmation){
        const source=d.input.sources.find(s=>s.id===c.nameConfirmation!.sourceId)!;
        assert.equal(source.text.slice(c.nameConfirmation.span.start,c.nameConfirmation.span.end),
          c.nameConfirmation.span.quote);
      }
    }
  }

  // 样例一（上）：同年同称，榆渡，台词直接写地名
  const x1=row(d,'X1');
  assert.equal(x1.status,'resolved');
  assert.equal(x1.via,'region-explicit');
  assert.equal(x1.pointer?.registrationId,'reg-yudu');
  assert.equal(x1.pointer?.person.name,'阮峥');
  assert.equal(x1.location.route,'explicit-line');
  assert.equal(x1.location.eventPlace?.name,'榆渡');
  assert.equal(x1.location.eventPlace?.span?.quote,'榆渡');
  assert.equal(x1.location.speakingPlace,null);

  // 样例一（下）：同年同称，北庭，台词直接写地名
  const x2=row(d,'X2');
  assert.equal(x2.status,'resolved');
  assert.equal(x2.pointer?.registrationId,'reg-beiting');
  assert.equal(x2.pointer?.person.name,'阮岫');
  assert.equal(x2.location.eventPlace?.span?.quote,'北庭');

  // 样例二：台词只提外地——发言地榆渡，事件地北庭
  const x3=row(d,'X3');
  assert.equal(x3.status,'resolved');
  assert.equal(x3.pointer?.registrationId,'reg-beiting');
  assert.equal(x3.location.route,'explicit-line');
  assert.equal(x3.location.eventPlace?.name,'北庭');
  assert.equal(x3.location.eventPlace?.span?.quote,'北庭');
  assert.equal(x3.location.speakingPlace?.name,'榆渡');
  assert.equal(x3.location.speakingPlace?.evidence,'inline');
  assert.equal(x3.location.sheet.id,'sheet-yudu-01');
  assert.equal(x3.cue.text.slice(x3.location.eventPlace!.span!.start,x3.location.eventPlace!.span!.end),'北庭');
  const roles=Object.fromEntries(x3.location.mentions.map(m=>[m.name,m.role]));
  assert.equal(roles['北庭'],'event');
  assert.equal(roles['榆渡'],'speaking');

  // 邻句给地点：必须能回点到给出地点的那段
  const x4=row(d,'X4');
  assert.equal(x4.status,'resolved');
  assert.equal(x4.via,'region-adjacent');
  assert.equal(x4.pointer?.registrationId,'reg-yudu');
  assert.equal(x4.location.route,'adjacent-cue');
  assert.equal(x4.location.trace.length,1);
  assert.equal(x4.location.trace[0].cueId,'X4-place');
  assert.equal(x4.location.trace[0].relation,'preceding');
  assert.equal(x4.location.trace[0].quote,'榆渡');
  assert.equal(x4.location.trace[0].text.slice(
    x4.location.trace[0].span.start,x4.location.trace[0].span.end),'榆渡');

  // 样例三：就地自报本名 + 原文显式确认旧称，显示帮助消歧的段落
  const x5=row(d,'X5');
  assert.equal(x5.status,'resolved');
  assert.equal(x5.via,'name-confirmation');
  assert.equal(x5.pointer?.registrationId,'reg-yudu');
  assert.equal(x5.captionName?.name,'阮峥');
  assert.equal(x5.captionName?.span.quote,'阮峥');
  assert.ok(x5.disambiguation);
  assert.equal(x5.disambiguation!.span.quote,'榆渡阮馆主阮峥，字岳峙');
  assert.match(x5.disambiguation!.credit,/榆渡馆志/);
  assert.equal(x5.disambiguation!.sourceId,'yudu-zhiguan');
  assert.equal(x5.location.speakingPlace?.name,'榆渡');
  assert.equal(x5.location.speakingPlace?.evidence,'sheet');

  // 样例四：没有可用地点——两个人选都保留，文献较多的北庭条不得被直接采用
  const x6=row(d,'X6');
  assert.equal(x6.status,'ambiguous');
  assert.equal(x6.pointer,null);
  assert.deepEqual(x6.candidates.map(c=>c.registrationId),['reg-yudu','reg-beiting']);
  const counts=Object.fromEntries(x6.candidates.map(c=>[c.registrationId,c.basisCount]));
  assert.ok(counts['reg-beiting']>counts['reg-yudu'],'北庭条文献更多，构成取舍陷阱');
  assert.equal(x6.location.route,'none');
  assert.equal(x6.location.eventPlace,null);
  assert.equal(x6.location.sheet.region,null);
});

test('撤销榆渡登记后重看批次：只拉回无法确认或指向变化的片段',()=>{
  const d=desk();
  const sheet=dispatchAlias(d,{ticket:'rg-ticket-01'});
  const withEarly=receiveAliasReturns(d,sheet,earlyReturns(sheet));
  assert.equal(withEarly.reviews.length,4);

  const after=revokeAlias(withEarly,revocationDecision);
  const report=after.recheck!;
  const pulled=new Map(report.pullback.map(p=>[p.id,p]));
  assert.deepEqual([...pulled.keys()].sort(),['X1','X4','X5','X6']);
  assert.equal(pulled.get('X1')!.delta,'became-unconfirmable');
  assert.equal(pulled.get('X4')!.delta,'became-unconfirmable');
  assert.equal(pulled.get('X5')!.delta,'became-unconfirmable');
  assert.equal(pulled.get('X6')!.delta,'pointer-changed');
  assert.deepEqual(report.unchanged.sort(),['X2','X3']);
  assert.equal(report.pulled,4);

  const x1=row(after,'X1');
  assert.equal(x1.status,'unresolved');
  assert.match(x1.reason??'',/已撤销/);
  assert.deepEqual(x1.revokedMatches,['reg-yudu']);
  const x6=row(after,'X6');
  assert.equal(x6.status,'unresolved');
  assert.deepEqual(x6.candidates.map(c=>c.registrationId),['reg-beiting']);

  // 依据与人选都没变化的片段，行指纹保持不变
  assert.equal(row(after,'X2').rowFingerprint,row(d,'X2').rowFingerprint);
  assert.equal(row(after,'X3').rowFingerprint,row(d,'X3').rowFingerprint);
  assert.notEqual(row(after,'X1').rowFingerprint,row(d,'X1').rowFingerprint);

  const view=aliasChecklist(after,{delta:'pullback'});
  assert.deepEqual(view.rows.map(r=>r.cue.id).sort(),['X1','X4','X5','X6']);
});

test('撤销后到达的回单：签旧人选留存查阅，依据与人选未变的收回',()=>{
  const d=desk();
  const sheet=dispatchAlias(d,{ticket:'rg-ticket-01'});
  const after=revokeAlias(receiveAliasReturns(d,sheet,earlyReturns(sheet)),revocationDecision);
  const triaged=receiveAliasReturns(after,sheet,afterReturns(sheet));
  const t=tried(triaged);

  assert.deepEqual(t.collected.map(x=>x.row).sort(),['X2','X3']);
  assert.deepEqual(t.retainedOld.map(x=>x.row).sort(),['X1','X4','X5','X6']);
  assert.equal(t.rereview.length,0);
  assert.equal(triaged.reviews.length,6); // 早期 4 条 + 新收 2 条
  assert.equal(triaged.retained.length,4);
  for (const item of triaged.retained){
    assert.equal(item.outcome,'retained-old-candidate');
    assert.equal(item.signedRegistration?.status,'revoked');
    assert.equal(item.signedRegistration?.id,'reg-yudu');
  }

  // 同一批回单重复导回幂等，不重复入账、不重复留存
  const again=receiveAliasReturns(triaged,sheet,afterReturns(sheet));
  assert.equal(again.reviews.length,6);
  assert.equal(again.retained.length,4);
});

test('依据指纹已变但签的是仍生效人选的回单，转入重审而不是直接收回',()=>{
  const d=desk();
  const sheet=dispatchAlias(d,{ticket:'t-stale'});
  const after=revokeAlias(d,revocationDecision);
  const x6V1=sheet.rows.find(r=>r.row.cue.id==='X6')!;
  const batch:AliasReturnBatch={
    ticket:sheet.ticket,sheetFingerprint:sheet.fingerprint,at:null,
    answers:[{row:'X6',reviewer:'editor-q',choice:'reg-beiting',disposition:'approve',
      note:'指纹是撤销前的，且 X6 仍无地点',rowFingerprint:x6V1.rowFingerprint}]
  };
  const next=receiveAliasReturns(after,sheet,batch);
  assert.equal(next.lastTriage!.collected.length,0);
  assert.equal(next.lastTriage!.rereview.length,1);
  assert.equal(next.lastTriage!.rereview[0].row,'X6');
  assert.equal(next.retained[0].outcome,'needs-rereview');
});

test('台账文件往返保持摘要；篡改派生清单被拒绝',()=>{
  const d=desk();
  const sheet=dispatchAlias(d,{ticket:'t-integrity'});
  const after=revokeAlias(receiveAliasReturns(d,sheet,earlyReturns(sheet)),revocationDecision);
  const onDisk=JSON.parse(JSON.stringify(after));
  const reread=readAliasDesk(onDisk);
  assert.equal(reread.fingerprint,after.fingerprint);
  assert.equal(aliasChecklist(reread).rows.length,6);

  const tampered=structuredClone(onDisk);
  const x2=tampered.rows.find((r:{cue:{id:string}})=>r.cue.id==='X2');
  x2.pointer.registrationId='reg-yudu';
  assert.throws(()=>readAliasDesk(tampered),(e:Fault)=>
    e.code==='alias-desk-integrity'||e.code==='alias-desk-fingerprint');
});

test('本名确认引文若不同时包含旧称与本名，导入即拒绝',()=>{
  const caseData=ruanCase();
  const bad=structuredClone(caseData);
  const nameCit=bad.citations.find(c=>c.id==='cit-yd-name')!;
  const source=bad.sources.find(s=>s.id==='yudu-zhiguan')!;
  const quote='本郡人也';
  const at=source.text.indexOf(quote);
  assert.ok(at>=0);
  nameCit.span={start:at,end:at+quote.length,quote};
  assert.throws(()=>prepareAlias(bad),(e:Fault)=>e.code==='alias-name-evidence');
});

test('CLI：alias-prepare / checklist / dispatch / revoke / receive 全程可跑',()=>{
  const directory=mkdtempSync(join(tmpdir(),'alias-desk-'));
  try{
    const file=(name:string)=>join(directory,name+'.json');
    const write=(name:string,body:unknown)=>writeFileSync(file(name),JSON.stringify(body),'utf8');
    const read=(name:string)=>JSON.parse(readFileSync(file(name),'utf8'));
    const run=(command:string,args:string[],out:string)=>{
      const stdout=execFileSync(process.execPath,
        ['dist/src/cli.js',command,...args.map(file),'--out',file(out)],{encoding:'utf8'});
      return {receipt:JSON.parse(stdout),output:read(out)};
    };
    write('case',ruanCase());
    const prepared=run('alias-prepare',['case'],'desk0');
    assert.equal(prepared.output.rows.length,6);
    const checklist=run('alias-checklist',['desk0'],'checklist');
    assert.equal(checklist.output.total,6);

    write('plan',{ticket:'cli-ticket'});
    const dispatched=run('alias-dispatch',['desk0','plan'],'sheet');
    assert.equal(dispatched.output.rows.length,6);
    const sheet:AliasSheet=dispatched.output;

    write('revocation',revocationDecision);
    const revoked=run('alias-revoke',['desk0','revocation'],'desk1');
    assert.equal(revoked.output.recheck.pulled,4);

    write('after-batch',afterReturns(sheet));
    const received=run('alias-receive',['desk1','sheet','after-batch'],'desk2');
    assert.equal(received.output.lastTriage.collected.length,2);
    assert.equal(received.output.lastTriage.retainedOld.length,4);
    assert.equal(received.output.retained.length,4);
  } finally {
    rmSync(directory,{recursive:true,force:true});
  }
});

function tried(d:ReturnType<typeof receiveAliasReturns>){
  return d.lastTriage!;
}

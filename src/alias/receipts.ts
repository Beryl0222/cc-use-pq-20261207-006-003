import {digest} from '../fingerprint.js';
import {fields,label,present,ref,requireValue,selected,vector} from '../value.js';
import {HEX64} from './case.js';
import type {
  AliasAnswer,AliasDesk,AliasReturnBatch,AliasSheet,AliasSheetRow,ReceiptTriage,
  RetainedReturn
} from './types.js';

function pattern64(raw:unknown,field:string):string{
  requireValue(typeof raw==='string'&&HEX64.test(raw),'format','格式错误：'+field);
  return raw;
}

function sheetBody(desk:AliasDesk,ticket:string):Omit<AliasSheet,'fingerprint'>{
  const rows:AliasSheetRow[]=desk.rows.map(row=>({id:row.id,rowFingerprint:row.rowFingerprint,row}));
  return {schema:1,kind:'alias-check-sheet',ticket,deskFingerprint:desk.fingerprint,
    word:desk.word,year:desk.year,rows};
}

export function dispatchAlias(desk:AliasDesk,raw:unknown):AliasSheet{
  const d=fields(raw,['ticket'],['note']);
  const ticket=ref(d.ticket,'核对单');
  const body=sheetBody(desk,ticket);
  const sheet:AliasSheet={...body,fingerprint:digest(body)};
  desk.tickets.push(sheet);
  desk.history.push({at:null,action:'dispatch',detail:{ticket,rows:sheet.rows.length}});
  desk.fingerprint=digest({...desk,fingerprint:undefined});
  return sheet;
}

/** 核对单自校验：只验自身摘要与条目指纹；撤销后台账版本不同不拒绝旧单回单 */
export function readAliasSheet(desk:AliasDesk,raw:unknown):AliasSheet{
  const d=fields(raw,['schema','kind','ticket','deskFingerprint','word','year','rows','fingerprint']);
  requireValue(d.schema===1&&d.kind==='alias-check-sheet','alias-sheet-schema','称谓核对单版本不受支持');
  const ticket=ref(d.ticket,'核对单');
  const word=label(d.word,'核对单词',32);
  const year=Number(d.year);
  requireValue(Number.isSafeInteger(year)&&year>=1&&year<=9999,'alias-sheet-year','核对单年份无效');
  const rows=vector(d.rows,1,500,v=>{
    const r=fields(v,['id','rowFingerprint','row']);
    const id=ref(r.id,'核对片段');
    const rowFingerprint=pattern64(r.rowFingerprint,'条目摘要');
    const row=r.row as AliasSheetRow['row'];
    requireValue(row.id===id&&row.rowFingerprint===rowFingerprint,'alias-sheet-row','核对单条目编号或摘要不一致');
    requireValue(digest({...row,rowFingerprint:undefined})===rowFingerprint,'alias-sheet-fingerprint',
      '核对单条目内容与摘要不符');
    return {id,rowFingerprint,row};
  });
  const body={schema:1 as const,kind:'alias-check-sheet' as const,ticket,
    deskFingerprint:ref(d.deskFingerprint,'台账摘要'),word,year,rows};
  requireValue(d.fingerprint===digest(body),'alias-sheet-fingerprint','核对单摘要不匹配');
  const ids=new Set(desk.rows.map(r=>r.id));
  requireValue(rows.every(r=>ids.has(r.id)),'alias-sheet-row','核对单含当前批次之外的片段');
  return {...body,fingerprint:d.fingerprint as string};
}

function parseBatch(raw:unknown,sheet:AliasSheet):AliasReturnBatch{
  const d=fields(raw,['ticket','sheetFingerprint','answers'],['at']);
  requireValue(d.ticket===sheet.ticket,'return-binding','回单不属于此核对单');
  requireValue(d.sheetFingerprint===sheet.fingerprint,'return-binding','回单绑定的核对单摘要不符');
  const at=d.at===undefined||d.at===null?null:label(d.at,'回单时刻',40);
  const answers=vector(d.answers,1,500,v=>{
    const a=fields(v,['row','reviewer','choice','disposition','note','rowFingerprint']);
    return {
      row:ref(a.row,'核对片段'),reviewer:ref(a.reviewer,'审阅人'),
      choice:ref(a.choice,'签署人选'),
      disposition:selected(a.disposition,['approve','hold'],'核对结论'),
      note:label(a.note,'核对说明',700),rowFingerprint:pattern64(a.rowFingerprint,'条目摘要')
    } satisfies AliasAnswer;
  });
  return {ticket:sheet.ticket,sheetFingerprint:sheet.fingerprint,at,answers};
}

function retainedKey(ticket:string,a:AliasAnswer){
  return digest({ticket,row:a.row,reviewer:a.reviewer,choice:a.choice,
    disposition:a.disposition,note:a.note,rowFingerprint:a.rowFingerprint});
}

/**
 * 接收撤销前后到达的回单：
 * - 签署已撤销登记（旧人选）：原样留存给编辑查阅，不写入已收意见；
 * - 条目依据指纹与当前清单一致、且签署的正是当前指向：收回入账；
 * - 其余（依据已变或人选不匹配）：拉回重审列表，留存待编辑处理。
 */
export function receiveAliasReturns(desk:AliasDesk,sheetRaw:unknown,batchRaw:unknown):AliasDesk{
  const sheet=readAliasSheet(desk,sheetRaw);
  const batch=parseBatch(batchRaw,sheet);
  const next:AliasDesk=structuredClone(desk);
  const rowMap=new Map(next.rows.map(r=>[r.id,r]));
  const regMap=new Map(next.registrations.map(r=>[r.id,r]));
  const reviewKeys=new Set(next.reviews.map(r=>r.row+'/'+r.reviewer));
  const retainedKeys=new Set(next.retained.map(r=>r.key));

  const triage:ReceiptTriage={ticket:batch.ticket,total:batch.answers.length,collected:[],retainedOld:[],rereview:[]};
  const seenAnswer=new Set<string>();

  for (const answer of batch.answers){
    const answerKey=answer.row+'/'+answer.reviewer;
    requireValue(!seenAnswer.has(answerKey),'repeated','同一审阅人对同一片段重复回单');
    seenAnswer.add(answerKey);
    const row=present(rowMap,answer.row);
    const signed=present(regMap,answer.choice);

    if (signed.status==='revoked'){
      const key=retainedKey(batch.ticket,answer);
      const item:RetainedReturn={key,ticket:batch.ticket,outcome:'retained-old-candidate',
        reason:`回单签署的 ${signed.id}（${signed.region}·${signed.person.name}）已撤销；旧人选回单留存待编辑查阅`,
        answer,signedRegistration:{id:signed.id,person:signed.person,region:signed.region,status:signed.status}};
      if (!retainedKeys.has(key)){next.retained.push(item);retainedKeys.add(key);}
      triage.retainedOld.push({row:answer.row,reviewer:answer.reviewer,choice:answer.choice,reason:item.reason});
      continue;
    }

    const basisUnchanged=answer.rowFingerprint===row.rowFingerprint;
    const choiceIsPointer=row.pointer?.registrationId===answer.choice;
    if (basisUnchanged&&choiceIsPointer){
      const key=answer.row+'/'+answer.reviewer;
      const existing=next.reviews.find(r=>r.row===answer.row&&r.reviewer===answer.reviewer);
      if (existing){
        requireValue(digest(existing)===digest({...answer,ticket:batch.ticket}),'review-conflict',
          '同一审阅人对同一片段提交了不同结论',409);
      } else {
        next.reviews.push({...answer,ticket:batch.ticket});
        reviewKeys.add(key);
      }
      triage.collected.push({row:answer.row,reviewer:answer.reviewer,choice:answer.choice,
        disposition:answer.disposition,reason:'依据指纹与当前清单一致，人选与当前指向相同，回单收回'});
      continue;
    }

    const reason=!basisUnchanged
      ?'撤销后该片段清单依据或候选人已变化，原回单指纹不再对应现清单'
      :'签署人选不是该片段当前指向，需编辑重新核对';
    const key=retainedKey(batch.ticket,answer);
    const item:RetainedReturn={key,ticket:batch.ticket,outcome:'needs-rereview',reason,answer,
      signedRegistration:{id:signed.id,person:signed.person,region:signed.region,status:signed.status}};
    if (!retainedKeys.has(key)){next.retained.push(item);retainedKeys.add(key);}
    triage.rereview.push({row:answer.row,reviewer:answer.reviewer,choice:answer.choice,reason});
  }

  next.lastTriage=triage;
  next.history.push({at:batch.at,action:'receive',detail:{ticket:batch.ticket,
    total:triage.total,collected:triage.collected.length,retainedOld:triage.retainedOld.length,
    rereview:triage.rereview.length}});
  next.fingerprint=digest({...next,fingerprint:undefined});
  return next;
}

import {digest} from '../fingerprint.js';
import {precise} from '../project.js';
import {
  distinct,fields,integer,label,pattern,present,ref,requireValue,selected,text,vector
} from '../value.js';
import {buildRows,snapshot} from './locate.js';
import type {
  AliasCase,AliasDesk,AliasRegistrationInput,AliasSource,Citation,
  PullItem,RecheckReport,RegistrationState,Revocation
} from './types.js';

const HEX64=/^[0-9a-f]{64}$/;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function source(raw:unknown):AliasSource{
  const d=fields(raw,['id','edition','credit','kind','text']);
  return {id:ref(d.id,'文献编号'),edition:ref(d.edition,'版本'),
    credit:label(d.credit,'出处说明',200),kind:selected(d.kind,['primary','commentary'],'文献性质'),
    text:text(d.text,'文献正文',120000)};
}

function citation(raw:unknown,sources:Map<string,AliasSource>):Citation{
  const d=fields(raw,['id','source','span','role'],['note']);
  const id=ref(d.id,'引文编号');
  const sourceId=ref(d.source,'文献编号');
  present(sources,sourceId);
  const role=selected(d.role,['alias-region','alias-name','sheet-origin'],'引文角色');
  const spanValue=fields(d.span,['start','end','quote']);
  const range=precise(spanValue,sources.get(sourceId)!.text);
  return {id,source:sourceId,span:range,role,...(d.note===undefined?{}:{note:label(d.note,'引文注',200)})};
}

function registration(raw:unknown,caseWord:string,caseYear:number,placeNames:Set<string>,
    sheetIds:Set<string>,citationIds:Set<string>):AliasRegistrationInput{
  const d=fields(raw,['id','word','year','region','person','habit','sheet','citations'],['nameCitation']);
  const id=ref(d.id,'登记编号');
  const word=label(d.word,'称谓原词',32);
  requireValue(word===caseWord,'alias-word','登记称谓必须与索引词条一致');
  const year=integer(d.year,1,9999,'登记年份');
  requireValue(year===caseYear,'alias-year','本批登记针对同一年的同称碰撞');
  const region=label(d.region,'地区',32);
  requireValue(placeNames.has(region),'alias-region','登记地区必须在地名表中');
  const personRaw=fields(d.person,['id','name']);
  const person={id:ref(personRaw.id,'人物编号'),name:label(personRaw.name,'人物本名',32)};
  const habit=label(d.habit,'使用习惯',120);
  const sheet=ref(d.sheet,'换场单');
  requireValue(sheetIds.has(sheet),'alias-sheet','登记引用的换场单不存在');
  const citations=distinct(vector(d.citations,1,20,v=>ref(v,'引文')),v=>v);
  for (const c of citations) requireValue(citationIds.has(c),'alias-citation','登记引用的文献片段不存在');
  let nameCitation:string|undefined;
  if (d.nameCitation!==undefined){
    nameCitation=ref(d.nameCitation,'本名确认引文');
    requireValue(citationIds.has(nameCitation),'alias-citation','本名确认引文不存在');
    requireValue(citations.includes(nameCitation),'alias-citation','本名确认引文须列入登记依据');
  }
  return {id,word,year,region,person,habit,sheet,citations,...(nameCitation?{nameCitation}:{})};
}

function cue(raw:unknown):AliasCase['scenes'][number]['cues'][number]{
  const d=fields(raw,['id','at','ends','form','speaker','text']);
  const id=ref(d.id,'字幕编号');
  const at=integer(d.at,0,86_400_000,'字幕开始时刻');
  const ends=integer(d.ends,at+1,86_400_000,'字幕结束时刻');
  const form=selected(d.form,['narrator','dialogue','note'],'台词载体');
  const speaker=d.speaker===null?null:ref(d.speaker,'说话人');
  requireValue((form==='dialogue')===(speaker!==null),'cue-speaker','对白应标注说话人，其他字幕不标注');
  return {id,at,ends,form,speaker,text:label(d.text,'字幕正文',4000)};
}

export function parseCase(raw:unknown):AliasCase{
  const d=fields(raw,['schema','caseId','word','year','places','sources','citations','sheets',
    'registrations','scenes'],['era']);
  requireValue(d.schema===1,'case-schema','称谓案例版本不受支持');
  const caseId=ref(d.caseId,'案例编号');
  const word=label(d.word,'称谓原词',32);
  const year=integer(d.year,1,9999,'年份');
  let era:AliasCase['era'];
  if (d.era!==undefined){
    const e=fields(d.era,['name','first','last']);
    const first=integer(e.first,1,9999,'年号元年');
    const last=integer(e.last,first,9999,'年号末年');
    requireValue(last-first<=150,'era-range','纪年区间不合理');
    era={name:pattern(e.name,/^[一-鿿]{2,12}$/,'年号'),first,last};
  }
  const places=distinct(vector(d.places,1,20,raw=>{
    const p=fields(raw,['id','name']);
    return {id:ref(p.id,'地名编号'),name:label(p.name,'地名',32)};
  }),p=>p.id);
  const placeNames=new Set(places.map(p=>p.name));
  const sources=distinct(vector(d.sources,1,50,source),s=>s.id);
  const sourceMap=new Map(sources.map(s=>[s.id,s]));
  const citations=distinct(vector(d.citations,0,200,c=>citation(c,sourceMap)),c=>c.id);
  const citationMap=new Map(citations.map(c=>[c.id,c]));
  const citationIds=new Set(citationMap.keys());
  const sheets=distinct(vector(d.sheets,1,100,s=>{
    const sh=fields(s,['id','scene','region','origin','manuscript'],['citation']);
    const id=ref(sh.id,'换场单编号');
    const scene=ref(sh.scene,'场景');
    const region=sh.region===null?null:label(sh.region,'换场单地区',32);
    if (region!==null) requireValue(placeNames.has(region),'sheet-region','换场单地区必须在地名表中或留空');
    const origin=label(sh.origin,'原稿出处',200);
    const manuscript=ref(sh.manuscript,'原稿文献');
    present(sourceMap,manuscript);
    let citationId:string|undefined;
    if (sh.citation!==undefined){
      citationId=ref(sh.citation,'换场单引文');
      const c=present(citationMap,citationId);
      requireValue(c.role==='sheet-origin','sheet-citation','换场单引文角色应为 sheet-origin');
    }
    return {id,scene,region,origin,manuscript,...(citationId?{citation:citationId}:{})};
  }),s=>s.id);
  const sheetIds=new Set(sheets.map(s=>s.id));
  const registrations=distinct(vector(d.registrations,2,20,
    r=>registration(r,word,year,placeNames,sheetIds,citationIds)),r=>r.id);
  for (const reg of registrations){
    if (reg.nameCitation){
      const c=citationMap.get(reg.nameCitation)!;
      requireValue(c.span.quote.includes(word)&&c.span.quote.includes(reg.person.name),
        'alias-name-evidence','本名确认引文必须逐字同时包含旧称与本名');
    }
  }
  const scenes=distinct(vector(d.scenes,1,200,s=>{
    const sc=fields(s,['id','title','sheet','cues']);
    const id=ref(sc.id,'场景编号');
    const title=label(sc.title,'场景标题',80);
    const sheet=ref(sc.sheet,'换场单');
    requireValue(sheetIds.has(sheet),'scene-sheet','场景引用的换场单不存在');
    const cues=distinct(vector(sc.cues,1,160,cue),c=>c.id)
      .sort((a,b)=>a.at-b.at||orderedId(a.id,b.id));
    for (let i=1;i<cues.length;i++){
      requireValue(cues[i-1].ends<=cues[i].at,'cue-overlap','同一画面字幕时间重叠');
    }
    return {id,title,sheet,cues};
  }),s=>s.id);
  for (const sheet of sheets){
    requireValue(scenes.some(s=>s.id===sheet.scene),'sheet-scene','换场单标注的场景不存在');
  }
  return {schema:1,caseId,word,year,...(era?{era}:{}),places,sources,citations,sheets,registrations,scenes};
}

function orderedId(a:string,b:string){return a<b?-1:a>b?1:0;}

function initialStates(input:AliasCase):RegistrationState[]{
  return input.registrations.map(r=>({...r,status:'active' as const,revocation:null}));
}

function deskDigest(desk:AliasDesk):string{
  return digest({
    schema:desk.schema,kind:desk.kind,caseId:desk.caseId,word:desk.word,year:desk.year,
    input:desk.input,registrations:desk.registrations,rows:desk.rows,
    checklistFingerprint:desk.checklistFingerprint,recheck:desk.recheck,
    tickets:desk.tickets,reviews:desk.reviews,retained:desk.retained,
    lastTriage:desk.lastTriage,history:desk.history
  });
}

export function prepareAlias(rawCase:unknown):AliasDesk{
  const input=parseCase(rawCase);
  const registrations=initialStates(input);
  const rows=buildRows(input,registrations);
  const checklistFingerprint=digest(rows);
  const now:AliasDesk={
    schema:1,kind:'alias-desk',caseId:input.caseId,word:input.word,year:input.year,
    input,registrations,rows,checklistFingerprint,recheck:null,
    tickets:[],reviews:[],retained:[],lastTriage:null,
    history:[{at:null,action:'prepare',detail:{registrations:registrations.length,rows:rows.length}}],
    fingerprint:''
  };
  now.fingerprint=deskDigest(now);
  return now;
}

function parseRevocation(raw:unknown):{registration:string;by:string;reason:string;at:string|null}{
  const d=fields(raw,['registration','by','reason'],['at']);
  const registration=ref(d.registration,'撤销登记');
  const by=ref(d.by,'撤销操作人');
  const reason=label(d.reason,'撤销理由',200);
  const at=d.at===undefined?null:pattern(d.at,ISO,'撤销时刻');
  return {registration,by,reason,at};
}

function diffRows(before:AliasDesk['rows'],after:AliasDesk['rows'],revoked:RegistrationState,
    revocation:Revocation):RecheckReport{
  const beforeMap=new Map(before.map(r=>[r.id,r]));
  const pullback:PullItem[]=[];
  const unchanged:string[]=[];
  for (const row of after){
    const old=present(beforeMap,row.id);
    const b=snapshot(old),a=snapshot(row);
    const same=b.status===a.status&&b.via===a.via&&b.pointerId===a.pointerId&&
      JSON.stringify(b.candidateIds)===JSON.stringify(a.candidateIds)&&b.fingerprint===a.fingerprint;
    if (same){unchanged.push(row.id);continue;}
    let delta:PullItem['delta'];
    let detail:string;
    if (b.status==='resolved'&&a.status!=='resolved'){
      delta='became-unconfirmable';
      detail=`撤销 ${revoked.id}（${revoked.region}·${revoked.person.name}）后，该片段原指向失效，当前无法确认`;
    } else {
      delta='pointer-changed';
      detail=`候选人或指向发生变化：${b.pointerId??'多人保留'} → ${a.pointerId??(a.candidateIds.length?a.candidateIds.join('/'):'无')}`;
    }
    pullback.push({id:row.id,sceneId:row.sceneId,cueId:row.cue.id,caption:row.cue.text,
      before:b,after:a,delta,pullBack:true,detail});
  }
  return {revokedRegistration:revoked.id,revokedPerson:revoked.person,revocation,
    total:after.length,pulled:pullback.length,pullback,unchanged};
}

export function revokeAlias(desk:AliasDesk,raw:unknown):AliasDesk{
  const decision=parseRevocation(raw);
  const next:AliasDesk=structuredClone(desk);
  const reg=present(new Map(next.registrations.map(r=>[r.id,r])),decision.registration);
  requireValue(reg.status==='active','registration-state','该别名登记已经撤销，不能重复撤销',409);
  const revocation:Revocation={by:decision.by,reason:decision.reason,at:decision.at};
  reg.status='revoked';
  reg.revocation=revocation;
  const rows=buildRows(next.input,next.registrations);
  const recheck=diffRows(next.rows,rows,reg,revocation);
  next.rows=rows;
  next.checklistFingerprint=digest(rows);
  next.recheck=recheck;
  next.history.push({at:decision.at,action:'revoke',
    detail:{registration:reg.id,person:reg.person.id,region:reg.region,pulled:recheck.pulled,
      pullbackIds:recheck.pullback.map(p=>p.id),unchanged:recheck.unchanged}});
  next.fingerprint=deskDigest(next);
  return next;
}

function parseDeskShape(raw:unknown):AliasDesk{
  const d=fields(raw,['schema','kind','caseId','word','year','input','registrations','rows',
    'checklistFingerprint','recheck','tickets','reviews','retained','lastTriage','history','fingerprint']);
  requireValue(d.schema===1&&d.kind==='alias-desk','alias-desk-schema','称谓台账版本不受支持');
  return raw as AliasDesk;
}

/** 读取台账并重算清单，防止台账与案例/登记派生结果不一致 */
export function readAliasDesk(raw:unknown):AliasDesk{
  const desk=parseDeskShape(raw);
  const input=parseCase(desk.input);
  const states=vector(desk.registrations,2,20,r=>{
    const d=fields(r,['id','word','year','region','person','habit','sheet','citations',
      'status','revocation'],['nameCitation']);
    const base=registration({
      id:d.id,word:d.word,year:d.year,region:d.region,person:d.person,habit:d.habit,
      sheet:d.sheet,citations:d.citations,...(d.nameCitation===undefined?{}:{nameCitation:d.nameCitation})
    },input.word,input.year,
      new Set(input.places.map(p=>p.name)),new Set(input.sheets.map(s=>s.id)),
      new Set(input.citations.map(c=>c.id)));
    const status=selected(d.status,['active','revoked'],'登记状态');
    let revocation:Revocation|null=null;
    if (d.revocation!==null&&d.revocation!==undefined){
      const rv=fields(d.revocation,['by','reason','at']);
      revocation={by:ref(rv.by,'撤销操作人'),reason:label(rv.reason,'撤销理由',200),
        at:rv.at===null?null:pattern(rv.at,ISO,'撤销时刻')};
    }
    requireValue((status==='revoked')===(revocation!==null),'registration-state','撤销登记必须带撤销记录');
    return {...base,status,revocation};
  });
  const rows=buildRows(input,states);
  requireValue(digest(rows)===digest(desk.rows),'alias-desk-integrity','台账清单与案例、登记重算结果不符');
  const expected:AliasDesk={...desk,input,registrations:states,rows,
    checklistFingerprint:digest(rows)};
  requireValue(desk.fingerprint===deskDigest(expected),'alias-desk-fingerprint','台账摘要不匹配');
  return expected;
}

export function aliasChecklist(desk:AliasDesk,raw:unknown={}){
  const d=fields(raw,[],['scene','delta']);
  const scene=d.scene===undefined?null:ref(d.scene,'场景');
  if (scene) requireValue(desk.input.scenes.some(s=>s.id===scene),'scene','找不到场景',404);
  const delta=d.delta===undefined?null:selected(d.delta,['pullback','unchanged','all'],'变化范围');
  const pullIds=new Set((desk.recheck?.pullback??[]).map(p=>p.id));
  let rows=desk.rows;
  if (scene) rows=rows.filter(r=>r.sceneId===scene);
  if (delta==='pullback') rows=rows.filter(r=>pullIds.has(r.id));
  if (delta==='unchanged'&&desk.recheck) rows=rows.filter(r=>!pullIds.has(r.id));
  return {
    caseId:desk.caseId,word:desk.word,year:desk.year,
    snapshot:desk.fingerprint,checklistFingerprint:desk.checklistFingerprint,
    registrations:desk.registrations.map(r=>({id:r.id,region:r.region,person:r.person,
      habit:r.habit,status:r.status})),
    recheck:desk.recheck,total:rows.length,rows
  };
}

export {HEX64};

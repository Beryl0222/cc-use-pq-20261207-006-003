import {digest} from '../fingerprint.js';
import {span} from '../project.js';
import type {Span} from '../model.js';
import type {
  AliasCase,AliasCue,AliasRow,CandidateView,LocationResolution,LocationTraceStep,
  PlaceMention,RegistrationState
} from './types.js';

/** 在字幕正文中查找全部已知地名（长名优先，避免“北庭”被更长地名切碎） */
export function findPlaceMentions(cue:AliasCue,places:AliasCase['places']):PlaceMention[] {
  const found:Array<{start:number;end:number;name:string;placeId:string}>=[];
  for (const place of places){
    let from=0;
    for (;;){
      const at=cue.text.indexOf(place.name,from);
      if (at<0) break;
      found.push({start:at,end:at+place.name.length,name:place.name,placeId:place.id});
      from=at+place.name.length;
    }
  }
  found.sort((a,b)=>a.start-b.start||b.end-a.end);
  const kept:typeof found=[];
  for (const item of found){
    const overlap=kept.some(k=>item.start<k.end&&k.start<item.end);
    if (!overlap) kept.push(item);
  }
  return kept.map(item=>({
    placeId:item.placeId,name:item.name,cueId:cue.id,
    span:span(cue.text,item.start,item.end),role:'context' as const,evidence:'inline' as const
  }));
}

export function findWordHits(cue:AliasCue,word:string):Span[]{
  const hits:Span[]=[];
  let from=0;
  for (;;){
    const at=cue.text.indexOf(word,from);
    if (at<0) break;
    hits.push(span(cue.text,at,at+word.length));
    from=at+word.length;
  }
  return hits;
}

const BEFORE_CONNECTOR=/^[的之]?$/;
const AFTER_CONNECTOR=/^(?:在|于|到|抵达|到达|来到|迁入|迁到|驻|驻守|镇守|镇|守|开馆于|居于|定居于|在)?了?$/;
const REPORT_FRAME=/听说|听闻|听见|传闻|传言|传报|报信|捎信|捎话|说起|提到|得知|闻说/;
const SPEAK_FRAME=/我|俺|在下|鄙人|本人/;

function attachedEvent(mentions:PlaceMention[],hit:Span,cue:AliasCue):PlaceMention|null{
  let best:PlaceMention|null=null;
  let bestDistance=Infinity;
  for (const m of mentions){
    if (!m.span) continue;
    const distance=Math.abs(m.span.start-hit.start);
    if (m.span.end<=hit.start){
      const connector=cue.text.slice(m.span.end,hit.start);
      const gap=hit.start-m.span.end;
      if (gap<=3&&BEFORE_CONNECTOR.test(connector)&&distance<bestDistance){
        best={...m,role:'event'};bestDistance=distance;
      }
    } else if (hit.end<=m.span.start){
      const connector=cue.text.slice(hit.end,m.span.start);
      const gap=m.span.start-hit.end;
      if (gap<=5&&AFTER_CONNECTOR.test(connector)&&distance<bestDistance){
        best={...m,role:'event'};bestDistance=distance;
      }
    }
  }
  return best;
}

/** 对白中“我在榆渡听说……”一类框架：地名是发言地，不是所谈事件地 */
function speakingFromFrame(mentions:PlaceMention[],cue:AliasCue):PlaceMention|null{
  if (cue.form!=='dialogue') return null;
  const clauseEnd=cue.text.search(/[，。；！？、]/);
  const head=clauseEnd>=0?cue.text.slice(0,clauseEnd):cue.text;
  if (!REPORT_FRAME.test(head)) return null;
  for (const m of mentions){
    if (!m.span||m.role==='event') continue;
    const before=cue.text.slice(Math.max(0,m.span.start-4),m.span.start);
    if (/在$/.test(before)&&SPEAK_FRAME.test(cue.text.slice(Math.max(0,m.span.start-6),m.span.start))){
      return {...m,role:'speaking',evidence:'inline'};
    }
  }
  return null;
}

function resolveLocation(caseData:AliasCase,sceneId:string,cue:AliasCue,hit:Span):LocationResolution{
  const scene=caseData.scenes.find(s=>s.id===sceneId)!;
  const sheet=caseData.sheets.find(s=>s.id===scene.sheet)!;
  const mentions=findPlaceMentions(cue,caseData.places);
  const eventInline=attachedEvent(mentions,hit,cue);

  if (eventInline){
    const trace:LocationTraceStep[]=[{
      cueId:cue.id,relation:'same-cue',text:cue.text,span:eventInline.span!,quote:eventInline.span!.quote
    }];
    const speaking=speakingFromFrame(mentions,cue)
      ??(cue.form==='dialogue'&&sheet.region?{
        placeId:caseData.places.find(p=>p.name===sheet.region)?.id??sheet.region,
        name:sheet.region,cueId:cue.id,span:null,role:'speaking' as const,evidence:'sheet' as const
      }:null);
    const eventSpan=eventInline.span!;
    const annotated=mentions.map(m=>{
      if (m.span&&m.span.start===eventSpan.start&&m.span.end===eventSpan.end){
        return eventInline;
      }
      if (speaking&&speaking.evidence==='inline'&&m.span&&m.name===speaking.name){
        return {...m,role:'speaking' as const,evidence:'inline' as const};
      }
      return m;
    });
    return {route:'explicit-line',eventPlace:eventInline,speakingPlace:speaking,
      mentions:annotated,trace,sheet:{id:sheet.id,region:sheet.region,origin:sheet.origin}};
  }

  // 本句没有与称谓直接绑定的地名：向相邻字幕回点地点来源
  const ordered=[...scene.cues].sort((a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0));
  const currentIndex=ordered.findIndex(c=>c.id===cue.id);
  const candidates:Array<{cue:AliasCue;mention:PlaceMention;relation:'preceding'|'following';distance:number}> = [];
  for (let i=currentIndex-1;i>=0;i--){
    const list=findPlaceMentions(ordered[i],caseData.places);
    if (list.length) candidates.push({cue:ordered[i],mention:list[0],relation:'preceding',distance:currentIndex-i});
  }
  for (let i=currentIndex+1;i<ordered.length;i++){
    const list=findPlaceMentions(ordered[i],caseData.places);
    if (list.length) candidates.push({cue:ordered[i],mention:list[0],relation:'following',distance:i-currentIndex});
  }
  candidates.sort((a,b)=>a.distance-b.distance||(a.relation==='preceding'?-1:1));
  const near=candidates[0];
  if (near){
    const eventPlace:PlaceMention={...near.mention,role:'event',evidence:'adjacent'};
    const trace:LocationTraceStep[]=[{
      cueId:near.cue.id,relation:near.relation,text:near.cue.text,
      span:near.mention.span!,quote:near.mention.span!.quote
    }];
    const speaking=cue.form==='dialogue'&&sheet.region?{
      placeId:caseData.places.find(p=>p.name===sheet.region)?.id??sheet.region,
      name:sheet.region,cueId:cue.id,span:null,role:'speaking' as const,evidence:'sheet' as const
    }:null;
    return {route:'adjacent-cue',eventPlace,speakingPlace:speaking,
      mentions,trace,sheet:{id:sheet.id,region:sheet.region,origin:sheet.origin}};
  }

  // 台词与邻句都没有可用地点；换场单地区栏也可能空缺，不能替字幕补点
  const speaking=cue.form==='dialogue'&&sheet.region?{
    placeId:caseData.places.find(p=>p.name===sheet.region)?.id??sheet.region,
    name:sheet.region,cueId:cue.id,span:null,role:'speaking' as const,evidence:'sheet' as const
  }:null;
  return {route:'none',eventPlace:null,speakingPlace:speaking,mentions,
    trace:[],sheet:{id:sheet.id,region:sheet.region,origin:sheet.origin}};
}

function contextOf(sourceText:string,start:number,end:number,radius=12):Span{
  const s=Math.max(0,start-radius);
  const e=Math.min(sourceText.length,end+radius);
  return span(sourceText,s,e);
}

function candidateView(caseData:AliasCase,reg:RegistrationState):CandidateView{
  const sourceById=new Map(caseData.sources.map(s=>[s.id,s]));
  const citationById=new Map(caseData.citations.map(c=>[c.id,c]));
  const sheet=caseData.sheets.find(s=>s.id===reg.sheet)!;
  const basis:CandidateView['basis']=reg.citations.map(id=>{
    const c=citationById.get(id)!;
    const source=sourceById.get(c.source)!;
    return {citationId:c.id,sourceId:source.id,edition:source.edition,credit:source.credit,
      kind:source.kind,role:c.role,span:c.span,context:contextOf(source.text,c.span.start,c.span.end)};
  });
  const nameCitation=reg.nameCitation?citationById.get(reg.nameCitation):undefined;
  const nameSource=nameCitation?sourceById.get(nameCitation.source):undefined;
  return {
    registrationId:reg.id,person:reg.person,year:reg.year,region:reg.region,habit:reg.habit,
    status:reg.status,sheet:{id:sheet.id,region:sheet.region,origin:sheet.origin},basis,
    nameConfirmation:nameCitation&&nameSource?{
      citationId:nameCitation.id,sourceId:nameSource.id,edition:nameSource.edition,
      credit:nameSource.credit,span:nameCitation.span
    }:null,
    basisCount:basis.length
  };
}

function rowFingerprintOf(row:Omit<AliasRow,'rowFingerprint'>):string{
  return digest(row);
}

export function buildRow(caseData:AliasCase,regs:RegistrationState[],sceneId:string,cue:AliasCue,hit:Span,rowId?:string):AliasRow{
  const scene=caseData.scenes.find(s=>s.id===sceneId)!;
  const location=resolveLocation(caseData,sceneId,cue,hit);
  const allForWord=regs.filter(r=>r.word===caseData.word&&r.year===caseData.year);
  const active=allForWord.filter(r=>r.status==='active');
  const revokedMatches:string[]=[];

  // 1) 字幕已写出本名，且某条生效登记的原文引文显式确认旧称=本名
  let captionName:AliasRow['captionName']=null;
  let disambiguation:AliasRow['disambiguation']=null;
  let nameReg:RegistrationState|null=null;
  for (const reg of active){
    if (!cue.text.includes(reg.person.name)) continue;
    const nc=reg.nameCitation?caseData.citations.find(c=>c.id===reg.nameCitation):undefined;
    if (!nc) continue;
    if (nc.span.quote.includes(caseData.word)&&nc.span.quote.includes(reg.person.name)){
      const at=cue.text.indexOf(reg.person.name);
      captionName={span:span(cue.text,at,at+reg.person.name.length),name:reg.person.name,personId:reg.person.id};
      const view=candidateView(caseData,reg);
      disambiguation=view.nameConfirmation;
      nameReg=reg;
      break;
    }
  }

  let status:AliasRow['status']='unresolved';
  let via:AliasRow['via']=null;
  let pointer:AliasRow['pointer']=null;
  let reason:string|null=null;
  let matchedRegs:RegistrationState[]=[];

  if (nameReg&&captionName&&disambiguation){
    status='resolved';via='name-confirmation';
    pointer={registrationId:nameReg.id,person:nameReg.person,region:nameReg.region};
    matchedRegs=[nameReg];
  } else if (location.eventPlace){
    const placeName=location.eventPlace.name;
    matchedRegs=active.filter(r=>r.region===placeName);
    const revoked=allForWord.filter(r=>r.region===placeName&&r.status==='revoked');
    revokedMatches.push(...revoked.map(r=>r.id));
    if (matchedRegs.length===1){
      const reg=matchedRegs[0];
      status='resolved';
      via=location.route==='adjacent-cue'?'region-adjacent':'region-explicit';
      pointer={registrationId:reg.id,person:reg.person,region:reg.region};
    } else if (matchedRegs.length>1){
      status='ambiguous';
      reason='同一地区存在多条同年称谓登记，需要编辑确认';
    } else {
      status='unresolved';
      reason=revoked.length
        ?`事件地点“${placeName}”对应的别名登记已撤销，且没有其他生效登记`
        :`事件地点“${placeName}”没有匹配的生效登记`;
    }
  } else {
    // 2) 地点不明确：保留全部生效候选人，绝不按文献条数或其他偏好直接落指
    matchedRegs=active;
    if (active.length>=2){
      status='ambiguous';
      reason='台词与邻句均无可回点的地点，同年同称的两个人选全部保留';
    } else if (active.length===1){
      status='unresolved';
      reason='缺少可用地点证据；当前仅剩一条生效登记，仍不能仅凭索引落指';
    } else {
      status='unresolved';
      reason='该称谓与年份下没有生效登记';
    }
    revokedMatches.push(...allForWord.filter(r=>r.status==='revoked').map(r=>r.id));
  }

  const candidates=matchedRegs.map(r=>candidateView(caseData,r));
  const row:Omit<AliasRow,'rowFingerprint'>={
    id:rowId??`${cue.id}-h${hit.start}`,
    sceneId,sceneTitle:scene.title,
    cue:{id:cue.id,at:cue.at,ends:cue.ends,form:cue.form,speaker:cue.speaker,text:cue.text},
    hit,originalWord:caseData.word,location,status,via,pointer,reason,
    candidates,revokedMatches,captionName,disambiguation
  };
  return {...row,rowFingerprint:rowFingerprintOf(row)};
}

export function buildRows(caseData:AliasCase,regs:RegistrationState[]):AliasRow[]{
  const rows:AliasRow[]=[];
  for (const scene of [...caseData.scenes].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
    const cues=[...scene.cues].sort((a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0));
    for (const cue of cues){
      const hits=findWordHits(cue,caseData.word);
      for (const hit of hits){
        const rowId=hits.length===1?cue.id:`${cue.id}-h${hit.start}`;
        rows.push(buildRow(caseData,regs,scene.id,cue,hit,rowId));
      }
    }
  }
  return rows;
}

export function snapshot(row:AliasRow){
  return {
    id:row.id,status:row.status,via:row.via,
    pointerId:row.pointer?.registrationId??null,
    candidateIds:row.candidates.map(c=>c.registrationId),
    fingerprint:row.rowFingerprint
  };
}

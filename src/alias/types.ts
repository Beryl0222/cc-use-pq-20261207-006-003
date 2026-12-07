import type {Span} from '../model.js';

/** 别名地区消歧台：同一称谓在同一年、不同地区指不同人物的登记与核对 */

export type CitationRole='alias-region'|'alias-name'|'sheet-origin';

export interface AliasSource {
  id:string;
  edition:string;
  credit:string;
  kind:'primary'|'commentary';
  text:string;
}

export interface Citation {
  id:string;
  source:string;
  span:Span;
  role:CitationRole;
  note?:string;
}

export interface AliasPerson {
  id:string;
  name:string;
}

/** 换场单：剧组提供，标了地区与原稿出处 */
export interface ChangeSheet {
  id:string;
  scene:string;
  /** 地区栏；残页或缺标时为 null —— 此时不能据换场单替字幕补地点 */
  region:string|null;
  origin:string;
  manuscript:string;
  citation?:string;
}

export interface AliasCue {
  id:string;
  at:number;
  ends:number;
  form:'narrator'|'dialogue'|'note';
  speaker:string|null;
  text:string;
}

export interface AliasScene {
  id:string;
  title:string;
  sheet:string;
  cues:AliasCue[];
}

export interface Place {
  id:string;
  name:string;
}

/** 一条“称谓—人物—年份—地区—使用习惯”登记，依据为可逐字定位的引文 */
export interface AliasRegistrationInput {
  id:string;
  word:string;
  year:number;
  region:string;
  person:AliasPerson;
  habit:string;
  sheet:string;
  citations:string[];
  nameCitation?:string;
}

export interface AliasCase {
  schema:1;
  caseId:string;
  word:string;
  year:number;
  era?:{name:string;first:number;last:number};
  places:Place[];
  sources:AliasSource[];
  citations:Citation[];
  sheets:ChangeSheet[];
  registrations:AliasRegistrationInput[];
  scenes:AliasScene[];
}

export interface Revocation {
  by:string;
  reason:string;
  at:string|null;
}

export interface RegistrationState extends AliasRegistrationInput {
  status:'active'|'revoked';
  revocation:Revocation|null;
}

export interface PlaceMention {
  placeId:string;
  name:string;
  cueId:string;
  /** 位于某条字幕正文内的坐标；来自换场单地区栏时为 null */
  span:Span|null;
  role:'event'|'speaking'|'context';
  evidence:'inline'|'adjacent'|'sheet';
}

export interface LocationTraceStep {
  cueId:string;
  relation:'same-cue'|'preceding'|'following';
  text:string;
  span:Span;
  quote:string;
}

export type LocationRoute='explicit-line'|'adjacent-cue'|'none';

export interface LocationResolution {
  route:LocationRoute;
  /** 事件发生地点（角色听说的那件事所在的地方） */
  eventPlace:PlaceMention|null;
  /** 发言时所在的地方（对白场景） */
  speakingPlace:PlaceMention|null;
  /** 本字幕中出现过的全部已知地名，供编辑核对角色地/事件地 */
  mentions:PlaceMention[];
  /** 地点回点链：邻句给地点时指向给出地点的那段 */
  trace:LocationTraceStep[];
  sheet:{id:string;region:string|null;origin:string};
}

export interface BasisView {
  citationId:string;
  sourceId:string;
  edition:string;
  credit:string;
  kind:AliasSource['kind'];
  role:CitationRole;
  span:Span;
  context:Span;
}

export interface NameConfirmation {
  citationId:string;
  sourceId:string;
  edition:string;
  credit:string;
  span:Span;
}

export interface CandidateView {
  registrationId:string;
  person:AliasPerson;
  year:number;
  region:string;
  habit:string;
  status:RegistrationState['status'];
  sheet:{id:string;region:string|null;origin:string};
  basis:BasisView[];
  nameConfirmation:NameConfirmation|null;
  basisCount:number;
}

export type RowStatus='resolved'|'ambiguous'|'unresolved';
export type ResolveVia='region-explicit'|'region-adjacent'|'name-confirmation';

export interface AliasRow {
  id:string;
  sceneId:string;
  sceneTitle:string;
  cue:{id:string;at:number;ends:number;form:AliasCue['form'];speaker:string|null;text:string};
  /** 称谓在字幕中的逐字命中 */
  hit:Span;
  originalWord:string;
  location:LocationResolution;
  status:RowStatus;
  via:ResolveVia|null;
  pointer:{registrationId:string;person:AliasPerson;region:string}|null;
  reason:string|null;
  /** 当前生效的候选人（无地点时全部保留，不按文献多少取舍） */
  candidates:CandidateView[];
  /** 与本片段地点/本名相合、但已被撤销的登记 */
  revokedMatches:string[];
  captionName:{span:Span;name:string;personId:string}|null;
  /** 帮助消歧的原文段落（字幕已写本名且原文显式确认旧称时） */
  disambiguation:NameConfirmation|null;
  rowFingerprint:string;
}

export interface RowSnapshot {
  id:string;
  status:RowStatus;
  via:ResolveVia|null;
  pointerId:string|null;
  candidateIds:string[];
  fingerprint:string;
}

export type PullDelta='unchanged'|'became-unconfirmable'|'pointer-changed';

export interface PullItem {
  id:string;
  sceneId:string;
  cueId:string;
  caption:string;
  before:RowSnapshot;
  after:RowSnapshot;
  delta:PullDelta;
  pullBack:boolean;
  detail:string;
}

export interface RecheckReport {
  revokedRegistration:string;
  revokedPerson:AliasPerson;
  revocation:Revocation;
  total:number;
  pulled:number;
  pullback:PullItem[];
  unchanged:string[];
}

export interface AliasSheetRow {
  id:string;
  rowFingerprint:string;
  row:AliasRow;
}

export interface AliasSheet {
  schema:1;
  kind:'alias-check-sheet';
  ticket:string;
  deskFingerprint:string;
  word:string;
  year:number;
  rows:AliasSheetRow[];
  fingerprint:string;
}

export interface AliasAnswer {
  row:string;
  reviewer:string;
  choice:string;
  disposition:'approve'|'hold';
  note:string;
  rowFingerprint:string;
}

export interface AliasReturnBatch {
  ticket:string;
  sheetFingerprint:string;
  at:string|null;
  answers:AliasAnswer[];
}

export interface AliasReview {
  row:string;
  reviewer:string;
  choice:string;
  disposition:'approve'|'hold';
  note:string;
  rowFingerprint:string;
  ticket:string;
}

export type RetainedOutcome='retained-old-candidate'|'needs-rereview';

export interface RetainedReturn {
  key:string;
  ticket:string;
  outcome:RetainedOutcome;
  reason:string;
  answer:AliasAnswer;
  signedRegistration:{id:string;person:AliasPerson;region:string;status:RegistrationState['status']}|null;
}

export interface TriageItem {
  row:string;
  reviewer:string;
  choice:string;
  reason:string;
}

export interface ReceiptTriage {
  ticket:string;
  total:number;
  collected:Array<TriageItem & {disposition:AliasAnswer['disposition']}>;
  retainedOld:Array<TriageItem>;
  rereview:Array<TriageItem>;
}

export interface AliasHistoryEvent {
  at:string|null;
  action:'prepare'|'revoke'|'dispatch'|'receive';
  detail:Record<string,unknown>;
}

export interface AliasDesk {
  schema:1;
  kind:'alias-desk';
  caseId:string;
  word:string;
  year:number;
  input:AliasCase;
  registrations:RegistrationState[];
  rows:AliasRow[];
  checklistFingerprint:string;
  recheck:RecheckReport|null;
  tickets:AliasSheet[];
  reviews:AliasReview[];
  retained:RetainedReturn[];
  lastTriage:ReceiptTriage|null;
  history:AliasHistoryEvent[];
  fingerprint:string;
}

import assert from 'node:assert/strict';
import {span} from '../src/project.js';
import type {AliasCase,AliasReturnBatch,AliasSheet} from '../src/alias/types.js';

/**
 * 完全虚构的「阮馆主」交叉样例：
 * 昭宁三年（公元 822 年）同一称谓在榆渡指阮峥、在北庭指阮岫。
 * 换场单标地区与原稿出处；字幕覆盖四种规定情形与邻句回点。
 */

const yuduText=[
  '昭宁三年春，榆渡阮馆主阮峥设馆于东关，授徒三十余人。',
  '榆渡阮馆主阮峥，字岳峙，本郡人也。',
  '其年北庭马市之争，榆渡阮馆主未尝往也。'
].join('\n');

const yuduSheetText=[
  '换场单 HC-YD-01',
  '场次：榆渡馆前',
  '地区：榆渡',
  '原稿出处：《榆渡馆志》卷二',
  '衔接：先出榆渡春雨句，次出阮馆主开门句；末场对白提及北庭传闻。'
].join('\n');

const yuduNameSheetText=[
  '换场单 HC-YD-03',
  '场次：榆渡馆中·报名',
  '地区：榆渡',
  '原稿出处：《榆渡馆志》卷二「阮峥」条'
].join('\n');

const beitingText=[
  '昭宁三年，北庭阮馆主阮岫主马市之约，护商队东归。',
  '北庭阮馆主阮岫，字云壑，世居庭州。'
].join('\n');

const beitingNianpuText='昭宁三年六月，北庭阮馆主阮岫与商队立约于马市。';

const beitingSheetText=[
  '换场单 HC-BT-02',
  '场次：北庭马市',
  '地区：北庭',
  '原稿出处：《北庭识略》马市条'
].join('\n');

const blankSheetText=[
  '换场单 HC-MISC（残页）',
  '场次：杂场·文会',
  '地区：',
  '原稿出处：《州郡杂录》',
  '备注：地区栏残缺，邻句亦无地名。'
].join('\n');

interface CitSeed{id:string;source:string;text:string;quote:string;role:'alias-region'|'alias-name'|'sheet-origin'}

function cite(seed:CitSeed){
  const at=seed.text.indexOf(seed.quote);
  assert.ok(at>=0,`引文不在原文中：${seed.id} / ${seed.quote}`);
  return {id:seed.id,source:seed.source,role:seed.role,span:span(seed.text,at,at+seed.quote.length)};
}

export function ruanCase():AliasCase{
  const sources=[
    {id:'yudu-zhiguan',edition:'jia-ye',credit:'拟造《榆渡馆志》卷二·东关条',kind:'primary' as const,text:yuduText},
    {id:'sheet-yudu-source',edition:'crew-hc01',credit:'剧组换场单 HC-YD-01（地区：榆渡；原稿出处：《榆渡馆志》卷二）',kind:'primary' as const,text:yuduSheetText},
    {id:'sheet-yudu-name-source',edition:'crew-hc03',credit:'剧组换场单 HC-YD-03（自报本名场；原稿出处：《榆渡馆志》阮峥条）',kind:'primary' as const,text:yuduNameSheetText},
    {id:'beiting-zhilue',edition:'bing-ben',credit:'拟造《北庭识略》马市条',kind:'primary' as const,text:beitingText},
    {id:'beiting-nianpu',edition:'ding-chao',credit:'拟造《北庭年谱》昭宁三年六月条',kind:'primary' as const,text:beitingNianpuText},
    {id:'sheet-bt-source',edition:'crew-hc02',credit:'剧组换场单 HC-BT-02（地区：北庭；原稿出处：《北庭识略》马市条）',kind:'primary' as const,text:beitingSheetText},
    {id:'sheet-blank-source',edition:'crew-hc-misc',credit:'剧组换场单 HC-MISC 残页（地区栏空缺；原稿出处仅标《州郡杂录》）',kind:'primary' as const,text:blankSheetText}
  ];
  const textOf=(id:string)=>sources.find(s=>s.id===id)!.text;
  const citations=[
    cite({id:'cit-yd-region',source:'yudu-zhiguan',text:textOf('yudu-zhiguan'),
      quote:'昭宁三年春，榆渡阮馆主阮峥设馆于东关',role:'alias-region'}),
    cite({id:'cit-yd-name',source:'yudu-zhiguan',text:textOf('yudu-zhiguan'),
      quote:'榆渡阮馆主阮峥，字岳峙',role:'alias-name'}),
    cite({id:'cit-sheet-yd-01',source:'sheet-yudu-source',text:textOf('sheet-yudu-source'),
      quote:'地区：榆渡',role:'sheet-origin'}),
    cite({id:'cit-sheet-yd-03',source:'sheet-yudu-name-source',text:textOf('sheet-yudu-name-source'),
      quote:'地区：榆渡',role:'sheet-origin'}),
    cite({id:'cit-bt-region',source:'beiting-zhilue',text:textOf('beiting-zhilue'),
      quote:'昭宁三年，北庭阮馆主阮岫主马市之约',role:'alias-region'}),
    cite({id:'cit-bt-name',source:'beiting-zhilue',text:textOf('beiting-zhilue'),
      quote:'北庭阮馆主阮岫，字云壑',role:'alias-name'}),
    cite({id:'cit-bt-extra',source:'beiting-nianpu',text:textOf('beiting-nianpu'),
      quote:'北庭阮馆主阮岫与商队立约于马市',role:'alias-region'}),
    cite({id:'cit-sheet-bt-02',source:'sheet-bt-source',text:textOf('sheet-bt-source'),
      quote:'地区：北庭',role:'sheet-origin'})
  ];
  return {
    schema:1,
    caseId:'rg-ruan-822',
    word:'阮馆主',
    year:822,
    era:{name:'昭宁',first:820,last:830},
    places:[{id:'place-yudu',name:'榆渡'},{id:'place-beiting',name:'北庭'}],
    sources,
    citations,
    sheets:[
      {id:'sheet-yudu-01',scene:'sc-yudu-front',region:'榆渡',
        origin:'剧组换场单 HC-YD-01（标地区榆渡；原稿出处《榆渡馆志》卷二）',
        manuscript:'sheet-yudu-source',citation:'cit-sheet-yd-01'},
      {id:'sheet-yudu-name',scene:'sc-yudu-name',region:'榆渡',
        origin:'剧组换场单 HC-YD-03（标地区榆渡；原稿出处《榆渡馆志》阮峥条）',
        manuscript:'sheet-yudu-name-source',citation:'cit-sheet-yd-03'},
      {id:'sheet-beiting-01',scene:'sc-beiting-market',region:'北庭',
        origin:'剧组换场单 HC-BT-02（标地区北庭；原稿出处《北庭识略》马市条）',
        manuscript:'sheet-bt-source',citation:'cit-sheet-bt-02'},
      {id:'sheet-blank',scene:'sc-misc',region:null,
        origin:'剧组换场单 HC-MISC 残页（地区栏空缺；原稿出处仅标《州郡杂录》）',
        manuscript:'sheet-blank-source'}
    ],
    registrations:[
      {id:'reg-yudu',word:'阮馆主',year:822,region:'榆渡',
        person:{id:'ruan-zheng',name:'阮峥'},
        habit:'榆渡馆内使用习惯：字幕同句直写“榆渡阮馆主”，或由前一句交代榆渡地点后承接；自报本名时与原文“阮馆主阮峥”互证',
        sheet:'sheet-yudu-01',
        citations:['cit-yd-region','cit-yd-name','cit-sheet-yd-01'],
        nameCitation:'cit-yd-name'},
      {id:'reg-beiting',word:'阮馆主',year:822,region:'北庭',
        person:{id:'ruan-xiu',name:'阮岫'},
        habit:'北庭马市使用习惯：多作“北庭的阮馆主”；榆渡角色转述外地事时，北庭作为事件发生地出现',
        sheet:'sheet-beiting-01',
        citations:['cit-bt-region','cit-bt-name','cit-bt-extra','cit-sheet-bt-02'],
        nameCitation:'cit-bt-name'}
    ],
    scenes:[
      {id:'sc-yudu-front',title:'榆渡馆前·春',sheet:'sheet-yudu-01',cues:[
        {id:'X1',at:1000,ends:2800,form:'narrator',speaker:null,
          text:'昭宁三年，榆渡阮馆主开馆授徒。'},
        {id:'X4-place',at:4000,ends:5200,form:'narrator',speaker:null,
          text:'榆渡的春雨刚落过一阵。'},
        {id:'X4',at:6000,ends:7600,form:'narrator',speaker:null,
          text:'阮馆主把新修的馆门打开了。'},
        {id:'X3',at:8000,ends:10400,form:'dialogue',speaker:'ruan-zheng',
          text:'我在榆渡听说，北庭的阮馆主今年挡了马市的事。'}
      ]},
      {id:'sc-beiting-market',title:'北庭马市',sheet:'sheet-beiting-01',cues:[
        {id:'X2',at:1500,ends:3200,form:'narrator',speaker:null,
          text:'北庭的阮馆主送来一批马缰。'}
      ]},
      {id:'sc-yudu-name',title:'榆渡馆中·自报本名',sheet:'sheet-yudu-name',cues:[
        {id:'X5',at:2000,ends:4600,form:'dialogue',speaker:'ruan-zheng',
          text:'在下阮峥，榆渡人都叫我阮馆主。'}
      ]},
      {id:'sc-misc',title:'杂场·文会（换场单残页）',sheet:'sheet-blank',cues:[
        {id:'X6-ctx',at:1000,ends:2200,form:'narrator',speaker:null,
          text:'文会那日，来客不少。'},
        {id:'X6',at:3000,ends:4800,form:'narrator',speaker:null,
          text:'这一年，阮馆主在州里办了一场文会。'}
      ]}
    ]
  };
}

export const revocationDecision={
  registration:'reg-yudu',
  by:'editor-lead',
  reason:'撤销榆渡条：HC-YD-01 与《榆渡馆志》卷二的归属页经复核为另一卷次抄件，地区—人物对应暂不能成立，待补原件后重新登记',
  at:'2026-12-07T10:00:00.000Z'
};

export const dispatchPlan={ticket:'rg-ticket-01'};

function fpOf(sheet:AliasSheet,rowId:string):string{
  const row=sheet.rows.find(r=>r.id.startsWith(rowId+'@')||r.row.cue.id===rowId)!;
  assert.ok(row,`核对单缺少片段 ${rowId}`);
  return row.rowFingerprint;
}

function answer(sheet:AliasSheet,rowId:string,reviewer:string,choice:string,
    disposition:'approve'|'hold',note:string){
  return {row:sheet.rows.find(r=>r.row.cue.id===rowId)!.id,reviewer,choice,disposition,
    note,rowFingerprint:fpOf(sheet,rowId)};
}

/** 撤销前已收回的一批早期回单（只覆盖四个指向稳定的片段） */
export function earlyReturns(sheet:AliasSheet):AliasReturnBatch{
  return {
    ticket:sheet.ticket,sheetFingerprint:sheet.fingerprint,at:'2026-12-05T09:00:00.000Z',
    answers:[
      answer(sheet,'X1','clerk-a','reg-yudu','approve','同句明写榆渡，与 HC-YD-01 及馆志引文一致'),
      answer(sheet,'X4','clerk-a','reg-yudu','approve','前一句“榆渡的春雨”给出地点，回点成立'),
      answer(sheet,'X3','clerk-b','reg-beiting','approve','发言地榆渡；“北庭的阮馆主”是传闻事件地'),
      answer(sheet,'X2','clerk-b','reg-beiting','approve','同句直写北庭，与《北庭识略》一致')
    ]
  };
}

/** 撤销后才收到的同批回单：含签旧人选的，也含依据与人选均未变的 */
export function afterReturns(sheet:AliasSheet):AliasReturnBatch{
  return {
    ticket:sheet.ticket,sheetFingerprint:sheet.fingerprint,at:'2026-12-07T11:30:00.000Z',
    answers:[
      answer(sheet,'X1','editor-ding','reg-yudu','approve','仍按榆渡条签阮峥'),
      answer(sheet,'X4','editor-ding','reg-yudu','hold','邻句回点虽在榆渡，但登记已撤，挂起待查'),
      answer(sheet,'X5','editor-ji','reg-yudu','approve','字幕自报阮峥，馆志“阮馆主阮峥”互证'),
      answer(sheet,'X6','editor-geng','reg-yudu','approve','全句无地点，凭印象先签榆渡人选'),
      answer(sheet,'X3','editor-wu','reg-beiting','approve','事件地北庭，撤销榆渡条不影响本片段'),
      answer(sheet,'X2','editor-wu','reg-beiting','approve','北庭直称，依据与人选均无变化')
    ]
  };
}

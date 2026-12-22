import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_LOCALE, localeCookie, parseLocale, requestLocale, resolveLocale } from '../lib/i18n.ts';
import { messages } from '../lib/messages/index.ts';
import { SERVER_MESSAGE_SOURCES, translateServerMessage } from '../lib/messages/server.ts';
import { parseReport } from '../lib/report-parser.ts';
test('only pt, en and es are accepted as saved languages',()=>{
 assert.equal(parseLocale('pt'),'pt');assert.equal(parseLocale('en'),'en');assert.equal(parseLocale('es'),'es');
 assert.equal(parseLocale('fr'),null);assert.equal(parseLocale('EN'),null);assert.equal(parseLocale(undefined),null);assert.equal(parseLocale(null),null);
});
test('language cookie is site-wide and lasts one year, like the theme',()=>{
 assert.equal(localeCookie('es'),'elo-locale=es; Path=/; Max-Age=31536000; SameSite=Lax');
});
test('English is the default language',()=>{
 assert.equal(DEFAULT_LOCALE,'en');
 assert.equal(resolveLocale(undefined),'en');assert.equal(resolveLocale(null),'en');assert.equal(resolveLocale(''),'en');assert.equal(resolveLocale('xx'),'en');
});
test('only a language saved in the select changes the default',()=>{
 assert.equal(resolveLocale('pt'),'pt');assert.equal(resolveLocale('es'),'es');assert.equal(resolveLocale('en'),'en');
});
test('the browser language is ignored: without a saved choice requests are in English',()=>{
 const request=(cookie:string,acceptLanguage:string)=>({headers:new Headers({cookie,'accept-language':acceptLanguage})});
 assert.equal(requestLocale(request('','pt-BR,pt;q=0.9')),'en');
 assert.equal(requestLocale(request('elo-session=x','es-ES')),'en');
 assert.equal(requestLocale(request('elo-locale=xx','pt-BR')),'en');
});
test('a saved language wins over the default',()=>{
 const request=(cookie:string)=>({headers:new Headers({cookie,'accept-language':'en-US'})});
 assert.equal(requestLocale(request('elo-session=x; elo-locale=pt')),'pt');
 assert.equal(requestLocale(request('elo-locale=es')),'es');
});
// Key parity between pt (the source), en and es. The Messages type already rejects a missing or extra key at compile time,
// but this also runs where only the test runner is used, reports every broken path by name (nested objects, array lengths
// and function arity included) and checks that no message is empty, including what each function returns.
type Leaf={path:string;kind:string;value:unknown};
function leaves(value:unknown,path=''):Leaf[]{
 if(typeof value==='function')return [{path,kind:`fn/${value.length}`,value}];
 if(Array.isArray(value))return [{path,kind:`array/${value.length}`,value},...value.flatMap((v,i)=>leaves(v,`${path}[${i}]`))];
 if(value&&typeof value==='object')return Object.entries(value).flatMap(([k,v])=>leaves(v,path?`${path}.${k}`:k));
 return [{path,kind:typeof value,value}];
}
function parity(source:unknown,target:unknown){
 const a=new Map(leaves(source).map(l=>[l.path,l.kind])),b=new Map(leaves(target).map(l=>[l.path,l.kind]));
 return {
  missing:[...a.keys()].filter(k=>!b.has(k)),
  extra:[...b.keys()].filter(k=>!a.has(k)),
  mismatched:[...a].filter(([k,kind])=>b.has(k)&&b.get(k)!==kind).map(([k,kind])=>`${k}: ${kind} vs ${b.get(k)}`),
 };
}
test('the parity check catches a nested key missing from a language',()=>{
 const source={app:{title:'Título',count:(n:number)=>`${n}`,days:['SEG','TER']}};
 assert.deepEqual(parity(source,{app:{count:(n:number)=>`${n}`,days:['MON','TUE']}}),{missing:['app.title'],extra:[],mismatched:[]});
 assert.deepEqual(parity(source,{app:{title:'Title',count:()=>'',days:['MON'],more:'x'}}),{missing:['app.days[1]'],extra:['app.more'],mismatched:['app.count: fn/1 vs fn/0','app.days: array/2 vs array/1']});
});
for(const locale of ['en','es'] as const)test(`${locale} has exactly the Portuguese message keys`,()=>{
 assert.deepEqual(parity(messages.pt,messages[locale]),{missing:[],extra:[],mismatched:[]});
});
test('no message is empty, and every message function returns text',()=>{
 type MessageFn=(...args:unknown[])=>unknown;
 const text=({kind,value}:Leaf)=>kind==='string'?value:kind.startsWith('fn/')?(value as MessageFn)(...Array.from({length:(value as MessageFn).length},(_,i)=>i===0?2:'x')):'';
 for(const locale of ['pt','en','es'] as const){
  const empty=leaves(messages[locale]).filter(l=>(l.kind==='string'||l.kind.startsWith('fn/'))&&!(typeof text(l)==='string'&&(text(l) as string).trim())).map(l=>l.path);
  assert.deepEqual(empty,[],`${locale}: empty messages`);
 }
});
test('translated messages are not left in Portuguese',()=>{
 for(const locale of ['en','es'] as const){
  assert.notEqual(messages[locale].app.createEvent,messages.pt.app.createEvent);
  assert.equal(messages[locale].app.recognized(1)===messages.pt.app.recognized(1),false);
 }
});
function sources(dir:string):string[]{return readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?sources(path):/\.tsx?$/.test(name)?[path]:[];});}
test('every server error message has an English and a Spanish translation',()=>{
 const found=new Set<string>();
 for(const file of [...sources('lib/server'),...sources('app/api')]){
  const text=readFileSync(file,'utf8');
  for(const m of text.matchAll(/AppError\(([^;]*?)(?:,\s*\d+)?\)/g))for(const s of m[1].matchAll(/'([^']+[.!?])'/g))found.add(s[1]);
  for(const m of text.matchAll(/'(Não foi possível [^']+)'/g))found.add(m[1]);
 }
 found.add('A integração com Google ainda não foi configurada.');found.add('A integração com Microsoft ainda não foi configurada.');
 const missing=[...found].filter(message=>!SERVER_MESSAGE_SOURCES.includes(message)&&!message.includes('${'));
 assert.deepEqual(missing,[]);
 assert.equal(translateServerMessage('Evento inválido.','en'),'Invalid event.');
 assert.equal(translateServerMessage('Evento inválido.','pt'),'Evento inválido.');
 assert.equal(translateServerMessage('Mensagem nova.','es'),'Mensagem nova.');
});
test('report warnings follow the language, while the report format stays Portuguese',()=>{
 const text='Relatório: 01/11 a 30/11/2026\nSeg 02/11\n11h00–10h00 · Invertido';
 assert.match(parseReport(text,2026).warnings[0],/^Linha 3: o término/);
 assert.match(parseReport(text,2026,'en').warnings[0],/^Line 3: the end must be after the start/);
 assert.match(parseReport(text,2026,'es').warnings[0],/^Línea 3: el fin debe/);
});

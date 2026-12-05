import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { localeCookie, negotiateLocale, parseLocale, requestLocale } from '../lib/i18n.ts';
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
test('without a saved choice, the browser language decides, falling back to Portuguese',()=>{
 assert.equal(negotiateLocale('en-US,en;q=0.9'),'en');
 assert.equal(negotiateLocale('fr-FR,fr;q=0.9,es;q=0.8,en;q=0.7'),'es');
 assert.equal(negotiateLocale('en;q=0.4,pt-BR;q=0.9'),'pt');
 assert.equal(negotiateLocale('es;q=0,en;q=0.1'),'en');
 assert.equal(negotiateLocale('de-DE'),'pt');assert.equal(negotiateLocale(''),'pt');assert.equal(negotiateLocale(null),'pt');
});
test('a saved language wins over the browser language',()=>{
 const request=(cookie:string)=>({headers:new Headers({cookie,'accept-language':'es-ES'})});
 assert.equal(requestLocale(request('elo-session=x; elo-locale=en')),'en');
 assert.equal(requestLocale(request('elo-locale=xx')),'es');
 assert.equal(requestLocale(request('')),'es');
});
// Same keys, same array lengths and same function arity in every language, so no screen falls back to undefined.
function shape(value:unknown):unknown{
 if(typeof value==='function')return `fn/${value.length}`;
 if(Array.isArray(value))return value.map(shape);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,shape(v)]));
 return typeof value;
}
test('every language has exactly the Portuguese messages',()=>{
 assert.deepEqual(shape(messages.en),shape(messages.pt));
 assert.deepEqual(shape(messages.es),shape(messages.pt));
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

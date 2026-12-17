// Optional browser verification: npm test -- --browser (requires the local server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
// Only the Chrome DevTools Protocol fields this test reads.
type CdpResult={targetId?:string;sessionId?:string;data?:string;exceptionDetails?:{text:string};result?:{value:unknown}};
test('real browser: login gate, signup, empty calendar, theme persistence, password change, logout everywhere, language switch, and mobile layout', {timeout:90_000}, async()=>{
 const base='http://127.0.0.1:5173';const first=await fetch(base,{redirect:'manual'});assert.equal(first.status,307);assert.equal(new URL(first.headers.get('location')!,base).pathname,'/login');
 assert.equal((await fetch(`${base}/api/calendar?from=2026-11-01&to=2026-12-01`)).status,401);
 const cache=join(homedir(),'.cache/ms-playwright');const versions=existsSync(cache)?readdirSync(cache).filter(n=>/^chromium-\d+$/.test(n)).sort().reverse():[];
 const executable=process.env.ELO_CHROME_PATH||versions.map(v=>join(cache,v,'chrome-linux64/chrome')).find(existsSync);
 assert.ok(executable,'Provide ELO_CHROME_PATH to an installed Chrome executable.');
 const profile=mkdtempSync(join(tmpdir(),'elo-browser-'));const child=spawn(executable,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
 let ws:WebSocket|undefined;let sessionId='';let sequence=0;let testEmail='';const pending=new Map<number,{resolve:(value:CdpResult)=>void;reject:(error:Error)=>void}>();
 try{
  const endpoint=await new Promise<string>((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(new Error('Chrome startup timed out.')),15000);child.stderr.on('data',chunk=>{output+=chunk.toString();const match=output.match(/DevTools listening on (ws:\/\/\S+)/);if(match){clearTimeout(timer);resolve(match[1]);}});child.once('error',reject);child.once('exit',code=>reject(new Error(`Chrome exited: ${code}`)));});
  ws=new WebSocket(endpoint);await new Promise<void>((resolve,reject)=>{ws!.addEventListener('open',()=>resolve(),{once:true});ws!.addEventListener('error',()=>reject(new Error('CDP connection failed.')),{once:true});});
  ws.addEventListener('message',event=>{const message=JSON.parse(String(event.data));if(message.id){const call=pending.get(message.id);if(call){pending.delete(message.id);if(message.error)call.reject(new Error(message.error.message));else call.resolve(message.result);}}});
  const send=(method:string,params:Record<string,unknown>={},page=true):Promise<CdpResult>=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws!.send(JSON.stringify({id,method,params,...(page&&sessionId?{sessionId}:{})}));});
  const target=await send('Target.createTarget',{url:'about:blank'},false);sessionId=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true},false)).sessionId??'';
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  const evaluate=async(expression:string)=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text);return r.result?.value;};
  const waitFor=async(expression:string)=>{const deadline=Date.now()+25000;while(Date.now()<deadline){if(await evaluate(`Boolean(${expression})`))return;await new Promise(r=>setTimeout(r,100));}throw new Error(`Browser condition timed out: ${expression}`);};
  mkdirSync('outputs',{recursive:true});
  const screenshot=async(name:string)=>{const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(`outputs/${name}.png`,Buffer.from(r.data??'','base64'));};
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  // Without a saved cookie the page follows the system theme; pin it to light so the toggle below always turns dark.
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  // A Portuguese browser still gets English: only the language select changes it.
  await send('Network.setExtraHTTPHeaders',{headers:{'Accept-Language':'pt-BR,pt;q=0.9'}});
  await send('Page.navigate',{url:`${base}/login`});await waitFor("document.querySelector('#email') && document.querySelector('.login-tabs') && document.documentElement.lang==='en-US'");
  await screenshot('login-light');
  await evaluate("[...document.querySelectorAll('.login-tabs button')].find(b=>b.textContent==='Create account').click()");await waitFor("document.querySelector('#name')");
  testEmail=`browser-${randomUUID()}@example.invalid`;
  const password=randomUUID()+randomUUID();
  await evaluate(`document.querySelector('#name').value='Browser QA';document.querySelector('#email').value=${JSON.stringify(testEmail)};document.querySelector('#password').value=${JSON.stringify(password)};document.querySelector('form').requestSubmit()`);
  await waitFor("location.pathname==='/' && document.querySelector('.onboarding-card')");
  assert.equal(await evaluate("document.querySelectorAll('.event').length"),0);
  // Share modal: clearing a date with Backspace must not crash the screen, and leaving the field empty restores today.
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.querySelector('.lucide-send')).click()");await waitFor("document.querySelectorAll('.modal input[type=date]').length===2");
  const shareToday=await evaluate("document.querySelector('.modal input[type=date]').value");
  const backspace=async()=>{for(let i=0;i<3;i++){await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});}};
  for(const index of [0,1]){
   await evaluate(`document.querySelectorAll('.modal input[type=date]')[${index}].focus()`);await backspace();
   await waitFor(`document.querySelectorAll('.modal input[type=date]')[${index}]?.value===''`);
   await evaluate('document.activeElement.blur()');await waitFor(`document.querySelectorAll('.modal input[type=date]')[${index}].value===${JSON.stringify(shareToday)}`);
  }
  // Share modal selects use elo's own menu: open the duration, pick 45 minutes, and the menu closes with the new value.
  await evaluate("document.querySelector('.modal .ui-select-trigger').click()");await waitFor("document.querySelectorAll('.modal .ui-select-menu [role=option]').length===4");
  await new Promise(r=>setTimeout(r,250));await screenshot('share-duration-menu');
  await evaluate("[...document.querySelectorAll('.modal .ui-select-menu [role=option]')].find(o=>o.textContent.includes('45')).click()");
  await waitFor("!document.querySelector('.modal .ui-select-menu') && document.querySelector('.modal .ui-select-trigger').textContent.includes('45')");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");await waitFor("!document.querySelector('.modal input[type=date]')");
  // The calendar view switcher is the compact variant of the same select.
  await evaluate("document.querySelector('.calendar-tools .ui-select-trigger').click()");await waitFor("document.querySelectorAll('.calendar-tools .ui-select-menu [role=option]').length===4");
  await evaluate("[...document.querySelectorAll('.calendar-tools .ui-select-menu [role=option]')].find(o=>o.textContent==='Month').click()");await waitFor("document.querySelector('.month-view')");
  await evaluate("document.querySelector('.calendar-tools .ui-select-trigger').click()");await waitFor("document.querySelector('.calendar-tools .ui-select-menu')");
  await evaluate("[...document.querySelectorAll('.calendar-tools .ui-select-menu [role=option]')].find(o=>o.textContent==='Week').click()");await waitFor("!document.querySelector('.month-view')");
  await evaluate("document.querySelector('[role=switch]').click()");await waitFor("document.documentElement.dataset.theme==='dark'");await new Promise(r=>setTimeout(r,200));await screenshot('calendar-dark-empty');
  await send('Page.reload');await waitFor("document.querySelector('.onboarding-card') && document.querySelector('[role=switch]').getAttribute('aria-checked')==='true'");
  await evaluate("document.querySelector('[aria-label=\"Your profile\"]').click()");await waitFor("document.querySelector('.profile-email')");
  // Security: a wrong current password is refused in place, the right one changes it, and the next sign-in needs the new one.
  const newPassword=`${password}-new`;
  const fillPassword=(current:string,next:string)=>evaluate(`{const f=document.querySelector('.modal form');f.currentPassword.value=${JSON.stringify(current)};f.newPassword.value=${JSON.stringify(next)};f.requestSubmit()}`);
  await fillPassword('not-the-password',newPassword);await waitFor("document.querySelector('.modal .form-error')?.textContent==='The current password is incorrect.'");
  await screenshot('profile-security');
  await fillPassword(password,newPassword);await waitFor("document.querySelector('.toast')?.textContent.includes('Password changed') && !document.querySelector('.modal .form-error')");
  await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Sign out of my account')).click()");await waitFor("location.pathname==='/login' && document.querySelector('#email')");
  const signIn=(secret:string)=>evaluate(`document.querySelector('#email').value=${JSON.stringify(testEmail)};document.querySelector('#password').value=${JSON.stringify(secret)};document.querySelector('form').requestSubmit()`);
  await signIn(password);await waitFor("document.querySelector('.login-error')");
  await signIn(newPassword);await waitFor("location.pathname==='/' && document.querySelector('.onboarding-card')");
  await evaluate("document.querySelector('[aria-label=\"Your profile\"]').click()");await waitFor("document.querySelector('.profile-email')");
  await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Sign out of every session').click()");await waitFor("location.pathname==='/login' && document.querySelector('#email')");
  assert.equal(await evaluate("fetch('/api/calendar?from=2026-11-01&to=2026-12-01').then(r=>r.status)"),401);
  const protectedResponse=await evaluate("fetch('/api/calendar?from=2026-11-01&to=2026-12-01').then(r=>r.status)");assert.equal(protectedResponse,401);
  // Language: the select saves a cookie like the theme, survives a reload, and API errors follow it.
  assert.equal(await evaluate("fetch('/api/calendar?from=2026-11-01&to=2026-12-01').then(r=>r.json()).then(r=>r.error)"),'Sign in to your account to continue.');
  await screenshot('login-english');
  // The language menu is drawn by elo: open it, check it lists every language with English selected, then pick one.
  await evaluate("document.querySelector('.language-select .ui-select-trigger').click()");await waitFor("document.querySelectorAll('.language-select .ui-select-menu [role=option]').length===3 && document.querySelector('.language-select .ui-select-menu [aria-selected=true]').lang==='en'");
  await new Promise(r=>setTimeout(r,250));await screenshot('language-menu');
  await evaluate("document.querySelector('.language-select .ui-select-menu [lang=pt]').click()");
  await waitFor("[...document.querySelectorAll('.login-tabs button')].some(b=>b.textContent==='Entrar') && document.documentElement.lang==='pt-BR'");
  await send('Page.reload');await waitFor("document.querySelector('.language-select .ui-select-trigger')?.textContent==='Português' && !document.querySelector('.language-select .ui-select-menu') && document.documentElement.lang==='pt-BR'");
  assert.equal(await evaluate("fetch('/api/calendar?from=2026-11-01&to=2026-12-01').then(r=>r.json()).then(r=>r.error)"),'Entre na sua conta para continuar.');
  // Keyboard: arrows move through the menu and Enter picks the highlighted language.
  await evaluate("document.querySelector('.language-select .ui-select-trigger').focus()");
  const key=async(name:string,code=name)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:name,code});await send('Input.dispatchKeyEvent',{type:'keyUp',key:name,code});};
  await key('ArrowDown');await waitFor("document.activeElement?.lang==='pt'");
  await key('ArrowDown');await waitFor("document.activeElement?.lang==='es'");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await waitFor("[...document.querySelectorAll('.login-tabs button')].some(b=>b.textContent==='Crear cuenta') && document.documentElement.lang==='es-ES'");
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await screenshot('login-mobile-dark');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
 }finally{
  ws?.close();child.kill('SIGTERM');
  if(testEmail){const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync('.data/elo.sqlite');db.exec('PRAGMA foreign_keys=ON');db.prepare('DELETE FROM users WHERE email=?').run(testEmail);db.close();}
  await new Promise(r=>setTimeout(r,300));rmSync(profile,{recursive:true,force:true});
 }
});

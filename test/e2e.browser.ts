// Optional browser verification: npm test -- --browser (requires the local server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { MAX_SPOTS } from '../lib/free-slots.ts';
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
  await waitFor("location.pathname==='/' && document.querySelector('.onboarding-bar')");
  assert.equal(await evaluate("document.querySelectorAll('.event').length"),0);
  // Onboarding: one line of text, Connect account as the primary action and Import report as the secondary one.
  assert.equal(await evaluate("[document.querySelector('.onboarding-bar>p').textContent,document.querySelector('.onboarding-bar .primary-button').textContent.trim(),document.querySelector('.onboarding-bar .ghost-button').textContent.trim(),document.querySelectorAll('.onboarding-bar button').length].join('|')"),'Connect a calendar to get started.|Connect account|Import report|2');
  // The calendar footer keeps the © Amon Corporation™ mark, without the decorative status dot.
  assert.equal(await evaluate("document.querySelector('.calendar-footer .trademark').textContent+':'+Boolean(document.querySelector('.calendar-footer .status-dot'))"),'© Amon Corporation™:false');
  // The week total is a single footer line in the day panel; with no time booked there is no bar.
  assert.equal(await evaluate("document.querySelector('.day-panel .week-balance').textContent+':'+Boolean(document.querySelector('.week-balance .balance-bar'))"),'Your time this week0h:false');
  // Sidebar: one way to do each thing. Create event carries a single plus icon.
  assert.equal(await evaluate("document.querySelectorAll('.create-button svg').length+':'+document.querySelector('.create-button').textContent.trim()"),'1:Create event');
  // The accounts entry is short enough to never truncate in the sidebar.
  assert.equal(await evaluate("(()=>{const l=[...document.querySelectorAll('.sidebar nav .nav-item')].find(b=>b.querySelector('.lucide-link-2')).querySelector('.side-label');return l.textContent+':'+(l.scrollWidth<=l.clientWidth)})()"),'Accounts:true');
  // Adding a calendar has a single entry, the plus next to MY CALENDARS.
  assert.equal(await evaluate("[...document.querySelectorAll('.sidebar button')].filter(b=>/Add calendar/.test(b.textContent+(b.getAttribute('aria-label')||''))).map(b=>b.closest('.section-label')?'heading':'other').join()"),'heading');
  // No unlabeled status row above Help: sync progress is told by the refresh button instead.
  assert.equal(await evaluate("!document.querySelector('.sync-status') && document.querySelector('.topbar .lucide-refresh-cw').closest('button').getAttribute('aria-label')"),'Refresh calendars');
  // The profile card shows who is signed in, name and e-mail, without a filler subtitle.
  assert.equal(await evaluate("[...document.querySelectorAll('.sidebar .profile strong, .sidebar .profile small')].map(e=>e.textContent).join('|')"),`Browser QA|${testEmail}`);
  // Share modal: clearing a date with Backspace must not crash the screen, and leaving the field empty restores today.
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.querySelector('.lucide-send')).click()");await waitFor("document.querySelectorAll('.modal input[type=date]').length===2");
  assert.equal(await evaluate("document.querySelector('.modal-close').nextElementSibling.tagName+':'+Boolean(document.querySelector('.modal .modal-icon,.modal .demo-note,.modal .modal-note'))"),'H2:false');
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
  // Agenda: a week with nothing booked keeps its seven dated rows, each with a quiet dash instead of a sentence.
  await evaluate("[...document.querySelectorAll('.calendar-tools .ui-select-menu [role=option]')].find(o=>o.textContent==='Agenda').click()");await waitFor("document.querySelector('.agenda-view')");
  assert.equal(await evaluate("document.querySelectorAll('.agenda-view section.agenda-empty').length+':'+[...new Set([...document.querySelectorAll('.agenda-none')].map(e=>e.textContent+e.getAttribute('aria-label')))].join()+':'+document.querySelector('.agenda-view').textContent.includes('free time')"),'7:—No events:false');
  await evaluate("document.querySelector('.calendar-tools .ui-select-trigger').click()");await waitFor("document.querySelector('.calendar-tools .ui-select-menu')");
  await evaluate("[...document.querySelectorAll('.calendar-tools .ui-select-menu [role=option]')].find(o=>o.textContent==='Week').click()");await waitFor("!document.querySelector('.month-view')");
  await evaluate("document.querySelector('[role=switch]').click()");await waitFor("document.documentElement.dataset.theme==='dark'");await new Promise(r=>setTimeout(r,200));await screenshot('calendar-dark-empty');
  await send('Page.reload');await waitFor("document.querySelector('.onboarding-bar') && document.querySelector('[role=switch]').getAttribute('aria-checked')==='true'");
  // The language select lives in the profile preferences, not in the top bar.
  await evaluate("document.querySelector('.sidebar .profile').click()");await waitFor("document.querySelector('.profile-email') && document.querySelector('.modal .language-select .ui-select-trigger')?.textContent==='English' && !document.querySelector('.topbar .language-select')");
  // Modals open with the title next to the close button: no icon circle, logo or footnote box.
  assert.equal(await evaluate("document.querySelector('.modal-close').nextElementSibling.tagName+':'+Boolean(document.querySelector('.modal .modal-icon,.modal .brand,.modal .demo-note'))"),'H2:false');
  // Security: a wrong current password is refused in place, the right one changes it, and the next sign-in needs the new one.
  const newPassword=`${password}-new`;
  const fillPassword=(current:string,next:string)=>evaluate(`{const f=document.querySelector('.modal form');f.currentPassword.value=${JSON.stringify(current)};f.newPassword.value=${JSON.stringify(next)};f.requestSubmit()}`);
  await fillPassword('not-the-password',newPassword);await waitFor("document.querySelector('.modal .form-error')?.textContent==='The current password is incorrect.'");
  await screenshot('profile-security');
  await fillPassword(password,newPassword);await waitFor("document.querySelector('.toast')?.textContent.includes('Password changed') && !document.querySelector('.modal .form-error')");
  await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Sign out of my account')).click()");await waitFor("location.pathname==='/login' && document.querySelector('#email')");
  const signIn=(secret:string)=>evaluate(`document.querySelector('#email').value=${JSON.stringify(testEmail)};document.querySelector('#password').value=${JSON.stringify(secret)};document.querySelector('form').requestSubmit()`);
  await signIn(password);await waitFor("document.querySelector('.login-error')");
  await signIn(newPassword);await waitFor("location.pathname==='/' && document.querySelector('.onboarding-bar')");
  // Booking approval: bookings on an approval link become requests, which open on their own at the next visit and are answered there.
  const calendarDay=(days:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza'}).format(new Date(Date.now()+days*86_400_000));const tomorrow=calendarDay(1);
  const report='Relatório de reuniões: 13/11 a 13/11/2026\nSex 13/11\n09h30–09h45 · Daily\nTotal: 1';
  await evaluate(`(async()=>{const send=(method,data)=>fetch(method==='GET'?data:data.url,{method:method==='GET'?'GET':'POST',headers:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(data.body)});
   const calendar=await (await send('POST',{url:'/api/custom-calendars',body:{name:'Approval QA',color:'#7855d7',text:${JSON.stringify(report)}}})).json();
   const link=await (await send('POST',{url:'/api/booking-links',body:{title:'Approval QA',duration:30,dateFrom:'${tomorrow}',dateTo:'${tomorrow}',workStart:'09:00',workEnd:'10:00',weekdaysOnly:false,accountId:'custom:'+calendar.id,requireApproval:true}})).json();
   const token=new URL(link.url).pathname.split('/').pop();
   for(const [start,name] of [['09:00','Rita Approve'],['09:30','Caio Reject']]){const r=await send('POST',{url:'/api/book/'+token,body:{date:'${tomorrow}',start,name,email:name.split(' ')[0].toLowerCase()+'@example.invalid'}});if(r.status!==202)throw new Error('booking answered '+r.status);}
  })()`);
  await send('Page.reload');await waitFor("document.querySelectorAll('.modal .request-item').length===2 && document.querySelector('.bell-count')?.textContent==='2'");
  await screenshot('booking-requests');
  const answerRequest=(name:string,label:string)=>evaluate(`[...document.querySelectorAll('.modal .request-item')].find(i=>i.textContent.includes(${JSON.stringify(name)})).querySelector('.request-actions').querySelectorAll('button')[${label==='Approve'?1:0}].click()`);
  await answerRequest('Rita Approve','Approve');await waitFor("document.querySelectorAll('.modal .request-item').length===1 && document.querySelector('.toast')?.textContent.includes('Meeting approved')");
  await answerRequest('Caio Reject','Reject');await waitFor("!document.querySelector('.modal .request-item') && document.querySelector('.modal .modal-description')?.textContent==='No pending requests.' && document.querySelector('.toast')?.textContent.includes('Request rejected')");
  await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Answer later').click()");await waitFor("!document.querySelector('.modal') && !document.querySelector('.bell-count')");
  const booked=await evaluate(`fetch('/api/calendar?from=${tomorrow}&to=${calendarDay(2)}').then(r=>r.json()).then(r=>r.events.filter(e=>e.date==='${tomorrow}').map(e=>e.title+' '+e.start))`);
  assert.deepEqual(booked,['Approval QA — Rita Approve 09:00']);
  // Permanent link: the share modal swaps the dates for the days ahead and turns approval on, which the owner can turn off.
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.querySelector('.lucide-send')).click()");await waitFor("document.querySelectorAll('.modal input[type=date]').length===2");
  const approvalBox="[...document.querySelectorAll('.modal .check-row')].find(l=>l.textContent.includes('Require my approval')).querySelector('input')";
  await evaluate("[...document.querySelectorAll('.modal .share-window button')].find(b=>b.textContent.startsWith('Permanent link')).click()");
  await waitFor(`!document.querySelector('.modal input[type=date]') && document.querySelector('.modal input[type=number]')?.value==='15' && ${approvalBox}.checked && document.querySelector('.modal .share-hint')?.textContent.includes('15 days from now')`);
  await screenshot('share-permanent-link');
  await evaluate(`${approvalBox}.click()`);await waitFor(`!${approvalBox}.checked`);
  await evaluate("document.querySelector('.modal form').requestSubmit()");await waitFor("document.querySelector('.modal .share-result input')?.value.includes('/agendar/')");
  const permanentUrl=await evaluate("document.querySelector('.modal .share-result input').value") as string;
  await waitFor("[...document.querySelectorAll('.modal .share-link small')].some(s=>s.textContent.startsWith('renews daily · next 15 days · 09:00–18:00'))");
  // The public page books straight away and then offers to book another meeting, without the slot just taken.
  await send('Page.navigate',{url:permanentUrl});await waitFor("document.querySelectorAll('.booking-slots button').length>1");
  const before=await evaluate("document.querySelectorAll('.booking-slots button').length") as number;
  // The slots are server-rendered: keep clicking until the page has hydrated and opens the form.
  await waitFor("document.querySelector('#booking-name') || (document.querySelector('.booking-slots button')?.click(), false)");
  await evaluate("document.querySelector('#booking-name').value='Paula Portfolio';document.querySelector('#booking-email').value='paula@example.invalid';document.querySelector('.booking-form').requestSubmit()");
  await waitFor("document.querySelector('.booking-card h1')?.textContent==='Time confirmed.' && document.querySelector('.booking-another')");
  await screenshot('booking-another');
  await evaluate("document.querySelector('.booking-another').click()");
  // The page lists at most MAX_SPOTS slots: when more are free, the next one takes the booked slot's place.
  await waitFor(`document.querySelectorAll('.booking-slots button').length===${before<MAX_SPOTS?before-1:before}`);
  // Back in elo, wait until the calendar has hydrated (the profile opens), then close it for the steps below.
  await send('Page.navigate',{url:base});await waitFor("document.querySelector('.profile-email') || (document.querySelector('.sidebar .profile')?.click(), false)");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");await waitFor("!document.querySelector('.profile-email')");
  // Conflict pill: hidden without overlaps; two overlapping events today show "1 conflict", and the pill toggles the conflict filter.
  assert.equal(await evaluate("Boolean(document.querySelector('.conflict-pill'))"),false);
  await evaluate(`(async()=>{const {accounts}=await (await fetch('/api/calendar?from=${calendarDay(0)}&to=${calendarDay(1)}')).json();const accountId=accounts.find(a=>a.name==='Approval QA').id;
   for(const [title,start,end] of [['Pill A','20:00','21:00'],['Pill B','20:30','21:30']]){const r=await fetch('/api/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accountId,title,date:'${calendarDay(0)}',start,end,description:'',location:''})});if(!r.ok)throw new Error('event answered '+r.status);}})()`);
  await send('Page.reload');await waitFor("document.querySelector('.conflict-pill')?.textContent.trim()==='1 conflict' && document.querySelector('.conflict-pill').getAttribute('aria-pressed')==='false' && !document.querySelector('.filter-banner')");
  // The day panel no longer repeats the conflict warning (the toolbar pill is the single entry point) nor flags the first event as NEXT.
  assert.equal(await evaluate("Boolean(document.querySelector('.day-panel')?.textContent.includes('Pill A')) && !document.querySelector('.day-panel .conflict-notice') && !document.querySelector('.day-panel .next-badge')"),true);
  // Each day panel item shows its time once, as a range.
  assert.equal(await evaluate("[...document.querySelectorAll('.day-panel .timeline-item')].find(i=>i.textContent.includes('Pill A'))?.textContent.split('20:00').length-1"),1);
  assert.equal(await evaluate("[...document.querySelectorAll('.day-panel .timeline-item')].find(i=>i.textContent.includes('Pill A'))?.textContent.includes('20:00 – 21:00')"),true);
  assert.equal(await evaluate("Boolean(document.querySelector('.week-balance .balance-bar')) && document.querySelector('.day-panel .week-balance').getBoundingClientRect().height<60"),true);
  const pillFilter="document.querySelector('.conflict-pill').getAttribute('aria-pressed')==='true' && document.querySelector('.filter-banner') && document.querySelectorAll('.event').length===2 && document.querySelectorAll('.event.has-conflict').length===2";
  await evaluate("document.querySelector('.conflict-pill').click()");await waitFor(pillFilter);
  await screenshot('conflict-pill-active');
  await evaluate("document.querySelector('.conflict-pill').click()");await waitFor("document.querySelector('.conflict-pill').getAttribute('aria-pressed')==='false' && !document.querySelector('.filter-banner')");
  // Day panel toggle: the panel hides so the grid takes the full width, the choice survives a reload, and focus follows the button.
  assert.equal(await evaluate("[document.querySelector('.day-panel-toggle').getAttribute('aria-expanded'),document.querySelector('.day-panel-toggle').getAttribute('aria-label'),Boolean(document.querySelector('.detail-toggle'))].join()"),'true,Hide day panel,false');
  const fullCard=await evaluate("document.querySelector('.calendar-card').getBoundingClientRect().width");
  await evaluate("document.querySelector('.day-panel-toggle').click()");
  await waitFor("!document.querySelector('.day-panel') && document.querySelector('.detail-toggle')?.getAttribute('aria-expanded')==='false' && document.activeElement===document.querySelector('.detail-toggle')");
  assert.equal(await evaluate("[document.querySelector('.detail-toggle').getAttribute('aria-label'),localStorage.getItem('elo-day-panel'),document.querySelector('.calendar-card').getBoundingClientRect().width>"+fullCard+"+200].join()"),'Show day panel,collapsed,true');
  await screenshot('day-panel-collapsed');
  await send('Page.reload');await waitFor("document.querySelector('.calendar-card') && document.querySelector('.detail-toggle') && !document.querySelector('.day-panel')");
  // At 1024px the toolbar fits with the panel hidden and shown.
  const toolbarFits="document.querySelector('.calendar-toolbar').scrollWidth<=document.querySelector('.calendar-toolbar').clientWidth && document.documentElement.scrollWidth<=innerWidth";
  await send('Emulation.setDeviceMetricsOverride',{width:1024,height:900,deviceScaleFactor:1,mobile:false});
  await waitFor(toolbarFits);
  await evaluate("document.querySelector('.detail-toggle').click()");
  await waitFor("document.querySelector('.day-panel')?.getBoundingClientRect().width>0 && document.activeElement===document.querySelector('.day-panel-toggle') && localStorage.getItem('elo-day-panel')==='expanded' && "+toolbarFits);
  await screenshot('day-panel-1024');
  await evaluate("localStorage.removeItem('elo-day-panel')");
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.reload');await waitFor("document.querySelector('.day-panel-toggle')");
  // On a phone the pill stays in the toolbar without overflowing, and still toggles the filter.
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await waitFor("document.querySelector('.conflict-pill')?.getBoundingClientRect().width>0 && document.querySelector('.conflict-pill').getBoundingClientRect().right<=innerWidth && document.documentElement.scrollWidth<=innerWidth");
  // Phones have no day panel and no toggle for it.
  assert.equal(await evaluate("!document.querySelector('.day-panel')?.getBoundingClientRect().width && !document.querySelector('.detail-toggle')?.getBoundingClientRect().width"),true);
  await evaluate("document.querySelector('.conflict-pill').click()");await waitFor(pillFilter);await screenshot('conflict-pill-mobile');
  await evaluate("document.querySelector('.conflict-pill').click()");await waitFor("!document.querySelector('.filter-banner')");
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.sidebar .profile').click()");await waitFor("document.querySelector('.profile-email')");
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
  // The select is server-rendered: a key pressed before hydration is lost, so retry the first ArrowDown until the menu opens.
  const key=async(name:string,code=name)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:name,code});await send('Input.dispatchKeyEvent',{type:'keyUp',key:name,code});};
  for(let tries=0;!await evaluate("Boolean(document.querySelector('.language-select .ui-select-menu'))");tries++){
   if(tries===50)throw new Error('The language menu never opened from the keyboard.');
   await evaluate("document.querySelector('.language-select .ui-select-trigger').focus()");await key('ArrowDown');await new Promise(r=>setTimeout(r,200));
  }
  await waitFor("document.activeElement?.lang==='pt'");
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

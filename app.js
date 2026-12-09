'use strict';
(()=> {
const M=DarliModel, $=s=>document.querySelector(s), key='darli-house-v1', uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(x)=>new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(x);
const cash=c=>f(c/100)+' ج.م.';
const now=()=>new Date().toISOString(), month=()=>M.monthKey(new Date());
const cats=['البقالة','خضار وفاكهة','ألبان','لحوم وفراخ','تنظيف','منوّعات'];
let data=M.blank(), rawSnapshot=null, recover=false, demo=null, page='home', filter='all', query='', monthView=month(), lastDeviceMonth=monthView, followCurrentMonth=true, timer, drag, opener, step=0, resizeBusy=false;
try{rawSnapshot=localStorage.getItem(key);if(rawSnapshot)data=M.parseBackup(rawSnapshot)}catch{recover=true}
const get=()=>demo||data;
const themeKey='darli-display-v1', themeMedia=matchMedia('(prefers-color-scheme: dark)'), userThemes=['system','light','dark'];
let display='system', demoDisplay=null;
try{const v=localStorage.getItem(themeKey);if(userThemes.includes(v))display=v}catch{}
function activeDisplay(){return demoDisplay??display}
function applyTheme(){const v=activeDisplay(),dark=v==='dark'||(v==='system'&&themeMedia.matches);document.documentElement.dataset.theme=dark?'dark':'light';document.querySelector('meta[name="theme-color"]').content=dark?'#181024':'#6B41DA'}
applyTheme();
if(themeMedia.addEventListener)themeMedia.addEventListener('change',applyTheme);else themeMedia.addListener?.(applyTheme);
const tourKey='darli-tour-onboarded-v1', welcomeKey='darli-name-prompt-seen-v1';
let welcomeOpen=false;
function nextFromWelcome(){
  welcomeOpen=false;
  try{localStorage.setItem(welcomeKey,'yes')}catch{}
  close(); startTour();
}
function personalize(first=false){
  if(demo)return;
  const p=get().profile||{};
  welcomeOpen=first;
  modal(first?'نناديك بإيه؟':'تخصيص دارلي',
    `<p class="muted">${first?'الاسم اختياري، وتقدر تغيّره بعدين من الإعدادات.':'لو سيبت أي خانة فاضية، دارلي بيستخدم الشكل العادي.'}</p>
    <label>اسمك<input name="name" dir="auto" maxlength="40" autocomplete="given-name" value="${E(p.name)}"></label>
    ${first?'':'<label>اسم الليستة<input name="listName" dir="auto" maxlength="40" placeholder="طلبات البيت" value="'+E(p.listName)+'"></label>'}`,
    {label:first?'كمّل':'حفظ',cancelLabel:first?'تخطّي':'رجوع',run:async fd=>{
      const name=String(fd.get('name')??'').trim().slice(0,40);
      const listName=first?(p.listName||''):String(fd.get('listName')??'').trim().slice(0,40);
      if(first&&!name){nextFromWelcome();return}
      if(await changed(s=>{s.profile={name,listName}})){
        if(first)nextFromWelcome();else{close();render();notice('التخصيص اتحفظ.')}
      }
    }});
}
function finishOnboarding(){try{localStorage.setItem(tourKey,'yes')}catch{} }
function notice(s){let t=$('#toast');t.textContent=s;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,3900)}
let gateDb;
function lockedWrite(write){
  if(globalThis.navigator?.locks?.request)return navigator.locks.request(key,write);
  // A read-write transaction serializes cooperating tabs even without Web Locks.
  if(!globalThis.indexedDB)return Promise.reject(new Error('no shared storage lock'));
  gateDb??=new Promise((ok,fail)=>{
    const req=indexedDB.open('darli-save-gate',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('lock');
    req.onsuccess=()=>ok(req.result);
    req.onerror=req.onblocked=()=>fail(req.error||new Error('storage lock unavailable'));
  }).catch(e=>{gateDb=null;throw e});
  return gateDb.then(db=>new Promise((ok,fail)=>{
    const tx=db.transaction('lock','readwrite'), req=tx.objectStore('lock').get('save');
    let result;
    req.onsuccess=()=>{try{result=write()}catch(e){fail(e);tx.abort()}};
    tx.oncomplete=()=>ok(result);
    tx.onabort=tx.onerror=()=>fail(tx.error||new Error('storage lock unavailable'));
  }));
}
async function persist(v,{replaceInvalid=false}={}){
  if(demo){demo=v;return true}
  if(recover&&!replaceInvalid){notice('الحفظ متوقف لحماية النسخة القديمة. استوردي نسخة سليمة من الإعدادات.');return false}
  const expected=rawSnapshot;
  try{
    const raw=M.exportBackup(v);
    return await lockedWrite(()=>{
      const latest=localStorage.getItem(key);
      if(latest!==expected){
        if(latest!==rawSnapshot)refreshStorage(latest);
        else notice('البيانات اتغيّرت قبل الحفظ. أعيدي التعديل اللي ما اتحفظش.');
        return false;
      }
      localStorage.setItem(key,raw);
      rawSnapshot=raw;data=v;recover=false;
      return true;
    });
  }catch(err){notice(err?.name==='QuotaExceededError'?'مساحة الحفظ مش مكفّية. التغيير السابق محفوظ زي ما هو.':((err?.message||'').includes('مبلغ')?'إجمالي الجولة أكبر من الحد المدعوم. عدّلي السعر أو الكمية.':'التغيير ما اتحفظش. البيانات السابقة زي ما هي.'));return false}
}
function refreshStorage(raw){try{data=raw===null?M.blank():M.parseBackup(raw);rawSnapshot=raw;recover=false;if(!demo){close();render();notice('البيانات اتغيّرت في نافذة تانية. عرضنا آخر نسخة، أعيدي أي تعديل ما اتحفظش.')}}catch{rawSnapshot=raw;recover=true;notice('فيه تغييرات من نافذة تانية مقدرناش نقراها. أوقفنا الحفظ لحماية بياناتك.')}}
window.addEventListener('storage',e=>{if(e.key===key){try{const latest=localStorage.getItem(key);if(latest!==rawSnapshot)refreshStorage(latest)}catch{notice('تعذّر قراءة آخر نسخة من البيانات.')}}});
const item=id=>get().items.find(x=>x.id===id);
const line=id=>get().draft?.lines.find(x=>x.id===id);
const changed=fn=>{let a=JSON.parse(JSON.stringify(get()));fn(a);return persist(a)};
const B=(a,label,cl='soft',id='')=>`<button type="button" class="${cl}" data-act="${a}"${id?' data-id="'+E(id)+'"':''}>${label}</button>`;
const blank=(title,d,extra='')=>`<div class="card empty"><h2>${title}</h2><p class="muted">${d}</p>${extra}</div>`;
function syncCalendar(redraw=true){
  const current=month();
  if(current===lastDeviceMonth||!$('#dialog-wrap').hidden)return;
  lastDeviceMonth=current;
  if(followCurrentMonth)monthView=current;
  if(redraw&&(page==='home'||(page==='history'&&followCurrentMonth)))render();
}
function setNav(p){syncCalendar(false);page=p;query='';filter='all';render();scrollTo(0,0)}
const resumeCalendar=()=>{if(!document.hidden)syncCalendar()};
document.addEventListener('visibilitychange',resumeCalendar);
window.addEventListener('pageshow',resumeCalendar);
window.addEventListener('focus',resumeCalendar);
setInterval(resumeCalendar,30000);
function filtered(rows){const q=query.trim().toLocaleLowerCase('ar');return q?rows.filter(o=>[o.name,o.note,o.category].some(v=>String(v||'').toLocaleLowerCase('ar').includes(q))):rows}
function note(s){return s?`<span class="note">${E(s)}</span>`:''}
function home(){const s=get(), m=M.monthly(s,month()), bought=new Set(m.boughtIds);return `
<section class="hero"><div class="between"><span class="eyebrow">قائمة الشهر</span><small class="hero-fraction">${f(s.items.filter(x=>bought.has(x.id)).length)} من ${f(s.items.length)} اتجابوا</small></div><h1 class="house-title"><bdi dir="auto">${E(s.profile?.listName||'طلبات البيت')}</bdi></h1>${s.profile?.name?`<p class="house-title">أهلًا يا <bdi dir="auto">${E(s.profile.name)}</bdi></p>`:''}<p>اللي ناقص هنا. واللي اتجاب عليه علامة.</p>${B('shop',s.draft?'كمّلي جولة الشرا':'ابدئي جولة شرا','primary')}</section>
${!demo?`<div class="card between"><div><b>أول مرة مع دارلي؟</b><br><small>جرّبي جولة كاملة من غير ما تسجّلي بياناتك.</small></div>${B('tour','ابدئي الجولة التعريفية','soft')}</div>`:''}
<div class="toolbar"><h2>الليستة</h2><div class="actions">${B('item-new','＋ إضافة طلب','primary')}</div></div>
${s.items.length?`<label class="search"><input id="query" type="search" placeholder="دوّري على طلب أو نوت" aria-label="ابحثي في طلبات البيت" value="${E(query)}"></label><div class="chips">${[['all','الكل'],['open','لسه ناقص'],['done','اتجاب']].map(([id,l])=>B('filter',l,'chip '+(id===filter?'on':''),id)).join('')}</div><div id="items-view">${homeRows(s,bought)}</div>`:blank('لسه مفيش طلبات','ابدئي بحاجة بتشتريها للبيت كتير.',B('item-new','إضافة أول طلب','primary'))}`}
function homeRows(s,bought){const rs=filtered(s.items).filter(x=>filter==='all'||bought.has(x.id)===(filter==='done'));const prices=rs.length?M.latestPrices(s.receipts):null;return rs.length?rs.map(x=>{let b=bought.has(x.id), p=x.listPrice??prices.get(x.id);return `<article class="rowitem" data-row="${E(x.id)}">
<button type="button" class="check ${b?'is-on':''}" data-act="manual" data-id="${E(x.id)}" aria-label="${b?'اتجاب':'علمي إنه اتجاب'}: ${E(x.name)}" aria-pressed="${b}">${b?'✓':'○'}</button>
<div class="meta"><b>${E(x.name)}</b><br><small>${E(x.category||'منوّعات')}</small>${note(x.note)}</div><span class="item-price">${p==null?'—':cash(Math.round(p*100))}</span><div class="item-actions">
<button type="button" class="edit" data-act="item-edit" data-id="${E(x.id)}" aria-label="تعديل ${E(x.name)}">✎</button><button type="button" draggable="false" class="drag" data-drag="${E(x.id)}" data-act="move" data-id="${E(x.id)}" aria-label="ترتيب ${E(x.name)}">⠿</button></div></article>`}).join(''):blank('مفيش نتيجة','جرّبي كلمة تانية أو غيّري الاختيار.')}
function trip(){const s=get(), d=s.draft;if(!d)return `<section class="page-top"><h1>جولة شرا</h1><p class="muted">كل جولة بتبدأ من غير علامات. اختاري اللي اشتريتيه الجَولة دي بس.</p></section><div class="card">${B('start','ابدئي جولة جديدة','primary wide')}</div>`;
const missing=d.lines.filter(l=>l.price===null).length;return `<section class="hero"><div class="between"><span class="eyebrow">جولة مفتوحة</span>${B('shop-name',E(d.shop||'سمّي المكان'),'plain')}</div><h1>جولة الشرا</h1><p>علّمي اللي اتحط في السلة. الأسعار ينفع تكمليها عند القفل.</p></section>
<div class="toolbar"><h2>اختاري الطلبات</h2>${B('extra','＋ صنف للجولة','soft')}</div>
<label class="search"><input id="query" type="search" placeholder="اسم الحاجة" aria-label="ابحثي عن صنف في الجولة" value="${E(query)}"></label>
<div id="items-view">${tripRows(s)}</div>
<div class="quickbar"><div class="card between"><span><b>${f(d.lines.length)} بنود</b> · ${cash(M.total(d.lines))}${missing?' مسجّلة':''}</span>${B('finish','راجعي الفاتورة','primary')}</div></div>
${B('cancel-trip','إلغاء الجولة','warn')}`}
function tripRows(s){const rs=filtered(s.items), d=s.draft, catalogIds=new Set(s.items.map(x=>x.id)), selected=new Map(d.lines.filter(l=>l.itemId).map(l=>[l.itemId,l]));let rows=[...rs.filter(x=>x.pinned),...rs.filter(x=>!x.pinned)].map(x=>tripRow(x.name,x.note,x.id,selected.get(x.id),x.pinned));rows.push(...filtered(d.lines.filter(l=>!l.itemId||!catalogIds.has(l.itemId))).map(l=>tripRow(l.name,l.note,null,l)));return rows.join('')||blank('مفيش أصناف هنا','ممكن تدخلي صنف للجولة من غير ما تضيفيه لليستة.')}
function tripRow(name,n,id,l,pinned=false){const val=l?.price!=null?cash(Math.round(l.price*100)):'—';return `<article class="rowitem trip-row"><button type="button" class="check ${l?'is-on':''}" data-act="${id?'pick':'remove-extra'}" data-id="${E(id||l.id)}" aria-label="${l?'إزالة':'شراء'} ${E(name)}" aria-pressed="${!!l}">${l?'✓':'○'}</button><div class="meta"><b>${E(name)}</b>${note(n)}${l?`<small>الكمية: ${f(l.qty)}</small>`:''}</div><span class="item-price">${val}</span><div class="item-actions">${id?`<button type="button" class="pin plain" data-act="toggle-pin" data-id="${E(id)}" aria-label="تثبيت ${E(name)} في أول الجولة" aria-pressed="${!!pinned}" title="${pinned?'إلغاء التثبيت':'تثبيت في أول الجولة'}">${pinned?'★':'☆'}</button>`:''}${l?B('line-edit','السعر','soft',l.id):B('pick-edit','شراء','plain',id)}</div></article>`}
const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December'];
function monthLabel(value){const [y,m]=value.split('-');return monthNames[Number(m)-1]+' '+y}
function chooseMonth(){
  const [year,part]=monthView.split('-'), s=get(), current=Number(month().slice(0,4));
  const years=[...new Set([Number(year),...Array.from({length:14},(_,i)=>current+3-i),...Object.keys(s.budget).map(k=>Number(k.slice(0,4))),...s.receipts.map(r=>Number(M.receiptDay(r).slice(0,4)))])].filter(y=>Number.isInteger(y)&&y>=1&&y<=9999).sort((a,b)=>b-a);
  modal('اختاري الشهر',`<div class="two month-options"><label>الشهر<select id="pick-month" name="part" lang="en" dir="ltr">${monthNames.map((name,i)=>{const v=String(i+1).padStart(2,'0');return `<option value="${v}"${v===part?' selected':''}>${name}</option>`}).join('')}</select></label><label>السنة<select id="pick-year" name="year" dir="ltr">${years.map(y=>{const v=String(y).padStart(4,'0');return `<option value="${v}"${v===year?' selected':''}>${y}</option>`}).join('')}</select></label></div><div>${B('reset-month','الشهر الحالي','soft')}</div>`,{label:'تم',style:'primary month-done',run:fd=>{
    const next=fd.get('year')+'-'+fd.get('part');
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(next))return;
    followCurrentMonth=next===month();close();if(next!==monthView){monthView=next;render();$('#month-choice')?.focus({preventScroll:true})}
  }});
}
function history(){const s=get(), x=M.monthly(s,monthView), rs=M.orderedReceipts(s.receipts.filter(r=>M.receiptDay(r).slice(0,7)===monthView));const budget=s.budget[monthView], remaining=budget==null?null:budget-x.totalCents;return `<section class="page-top"><h1>الفواتير</h1><p class="muted">المتبقي للمتابعة. مبلغ مصروف البيت المحدد مش بيتغيّر.</p></section><div class="card grid"><div class="month-field"><span id="month-label">الشهر</span><button type="button" id="month-choice" class="month-box" data-act="choose-month" aria-haspopup="dialog" aria-labelledby="month-label month-value"><span id="month-value" lang="en" dir="ltr">${E(monthLabel(monthView))}</span></button></div><div class="summary"><div class="card"><small>مصروف البيت المحدد</small><strong>${budget==null?'—':cash(budget)}</strong></div><div class="card"><small>إجمالي الفواتير</small><strong>${cash(x.totalCents)}</strong></div><div class="card summary-remaining"><small>المتبقي بعد خصم الفواتير</small><strong id="budget-remaining">${remaining==null?'—':cash(remaining)}</strong>${remaining==null?'<small class="muted">حددي مصروف الشهر عشان يظهر المتبقي.</small>':remaining<0?'<small class="muted">الفواتير عدّت مصروف الشهر.</small>':''}</div></div>${B('set-budget','تحديد مصروف الشهر','soft')}</div><h2 class="subheading">جولات الشهر (${f(rs.length)})</h2>${rs.map(r=>`<button type="button" class="card receipt between" data-act="receipt" data-id="${E(r.id)}"><span><b>${E(r.title||r.shop||'جولة شرا')}</b><br><small>${r.title&&r.shop?E(r.shop)+' · ':''}${E(M.receiptDay(r))} · ${f(r.lines.length)} بنود</small></span><span class="money">${cash(r.totalCents)}</span></button>`).join('')||blank('مفيش فواتير للشهر','أول ما تقفلي جولة، الفاتورة هتظهر هنا.')}`}
function settings(){return `<section class="page-top"><h1>الإعدادات</h1><p class="muted">بيانات دارلي على الجهاز ده.</p></section>
<div class="card settings-section"><h2>المظهر</h2><p>اختاري فاتح، موف غامق، أو نفس إعداد الموبايل.</p><div class="actions theme-choices" role="group" aria-label="مظهر دارلي">${[['system','مع الجهاز'],['light','فاتح'],['dark','غامق']].map(([v,n])=>`<button class="${activeDisplay()===v?'primary':'plain'}" type="button" data-act="theme" data-id="${v}" aria-pressed="${activeDisplay()===v}">${n}</button>`).join('')}</div></div>
${!demo?`<div class="card settings-section"><h2>تخصيص دارلي</h2><p>غيّر اسمك أو اسم الليستة من غير ما يتغيّر ترتيب الشاشات.</p>${B('personalize','عدّل الأسماء','soft')}</div>`:''}
<div class="card settings-section"><h2>نسخة احتياطية</h2><p>صدّري نسخة من الطلبات والفواتير والجولة المفتوحة. الملف العادي مش مشفّر، خليه في مكان خاص.</p><div class="actions">${B('export','تصدير البيانات','primary')}${B('import','استيراد البيانات','plain')}</div></div>
${demo?'':`<div class="card settings-section"><h2>التطبيق</h2><p>الإصدار 1.2.3</p><div class="actions"><button class="primary" id="app-update" type="button">تحديث التطبيق</button><button class="plain" id="app-install" type="button">تثبيت التطبيق</button></div><p id="update-status" role="status"></p></div>`}
<div class="card settings-section"><h2>جرّبي من غير ما تحفظي</h2><p>الجولة التعريفية بتنوّر على الأزرار، وتقدري تجربيها ببيانات وهمية.</p>${B('tour','افتحي الجولة التعريفية','soft')}${B('intro','اعرضي الانترو','plain')}</div>`}
function render(){const el=$('#app');el.innerHTML=(recover&&!demo?`<div class="tip"><b>الحفظ متوقف عشان نحافظ على نسختك القديمة.</b> افتحي الإعدادات لو معاك ملف استيراد سليم.</div>`:'')+({home,shop:trip,history,settings}[page])();document.querySelectorAll('#nav button').forEach(b=>{const on=b.dataset.act===page;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});const ps=$('#header-settings');if(page==='settings')ps?.setAttribute('aria-current','page');else ps?.removeAttribute('aria-current');tourPanel();window.DarliInstall?.showInstall()}
function refreshRows(){if(page==='home'){const x=$('#items-view');if(x)x.innerHTML=homeRows(get(),new Set(M.monthly(get(),month()).boughtIds))}if(page==='shop'){const x=$('#items-view');if(x)x.innerHTML=tripRows(get())}}
function close(){const w=$('#dialog-wrap');if(w.hidden)return;w.hidden=true;$('#dialog').innerHTML='';document.body.classList.remove('hold-view');opener?.focus?.({preventScroll:true});opener=null;setTimeout(resumeCalendar,0);queueSpotlight()}
function modal(title,body,submit){opener=document.activeElement;$('#dialog-wrap').hidden=false;document.body.classList.add('hold-view');$('#dialog').innerHTML=`<h2 id="dialog-title">${title}</h2><form id="d-form">${body}<p class="error" id="d-error" role="alert"></p><div class="actions">${B('close',submit?.cancelLabel||'رجوع','plain')}${submit?'<button type="submit" class="'+(submit.style||'primary')+'">'+(typeof submit==='object'?submit.label:'حفظ')+'</button>':''}</div></form>`;setTimeout(()=>$('#dialog h2')?.setAttribute('tabindex','-1'),0);setTimeout(()=>$('#dialog h2')?.focus({preventScroll:true}),10);if(submit)$('#d-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(form.dataset.saving)return;const button=form.querySelector?.('[type="submit"]');form.dataset.saving='yes';if(button)button.disabled=true;try{await (typeof submit==='object'?submit.run:submit)(new FormData(form))}catch(q){if(form===$('#d-form'))$('#d-error').textContent=q.message}finally{delete form.dataset.saving;if(button)button.disabled=false}})}
function itemEditor(id){const x=id?item(id):null;modal(x?'تعديل الطلب':'إضافة طلب',`<label>اسم الطلب<input required name="name" maxlength="100" value="${E(x?.name)}" placeholder="مثال: لبن"></label><label>القسم<select name="cat">${cats.map(c=>`<option ${x?.category===c?'selected':''}>${c}</option>`).join('')}</select></label><label>سعر الوحدة في الليستة <small>اختياري، بيتعبّى تلقائي في جولة الشرا</small><input name="listPrice" type="number" inputmode="decimal" min="0" max="1000000" step=".01" value="${E(x?.listPrice??'')}" placeholder="بالجنيه"></label><label>نوت <small>هتظهر على الليستة بلون واضح</small><textarea name="note" maxlength="240" placeholder="مثال: خالي الدسم">${E(x?.note)}</textarea></label>${x?B('delete-item','حذف من طلبات البيت','warn',x.id):''}`,async fd=>{let name=String(fd.get('name')).trim();if(!name)throw Error('اكتبي اسم الطلب.');if(await changed(s=>{let row={id:x?.id||uid(),name,category:String(fd.get('cat')),note:String(fd.get('note')).trim(),...(x?.pinned?{pinned:true}:{}),...(fd.get('listPrice')===''?{}:{listPrice:Number(fd.get('listPrice'))})};if(x)s.items[s.items.findIndex(q=>q.id===id)]=row;else s.items.push(row)})){close();render();notice('الطلب اتحفظ.')}})}
async function openTrip(name=''){if(get().draft){close();setNav('shop');return;}if(await changed(s=>s.draft={id:uid(),shop:name,start:now(),lines:[]})){close();setNav('shop')}}
async function addPicked(id,edit=false){const x=item(id),d=get().draft;if(!x||!d)return;const l=d.lines.find(o=>o.itemId===id);if(l){if(edit)lineEditor(l.id);else if(await changed(s=>s.draft.lines=s.draft.lines.filter(q=>q.id!==l.id)))render();return}const q={id:uid(),itemId:id,name:x.name,qty:1,price:x.listPrice??null,note:x.note||''};if(await changed(s=>s.draft.lines.push(q))){render();if(edit)lineEditor(q.id)}}
function lineEditor(id){const x=id?line(id):null, catalog=x?.itemId?item(x.itemId):null, listPrice=catalog?.listPrice, prev=x?.itemId?M.recentPrice(get(),x.itemId,get().draft.shop):null;modal(x?'الكمية والسعر':'شراء صنف إضافي',`${x?`<b>${E(x.name)}</b>`:'<label>اسم الصنف<input name="name" required maxlength="100"></label>'}<div class="two"><label>الكمية<input type="number" required min="0.01" max="9999" step="0.01" inputmode="decimal" name="qty" value="${x?.qty??1}"></label><label>سعر الواحدة بالجنيه<input type="number" name="price" min="0" max="1000000" step=".01" inputmode="decimal" placeholder="اختياري" value="${x?.price??''}"></label></div>${catalog?`<label class="sync-price"><input type="checkbox" name="update-list-price" aria-describedby="sync-price-help"><span class="sync-price-copy"><strong>حدّثي سعر الوحدة في الليستة</strong><small id="sync-price-help">للجولات الجاية. سيبيه مقفول لو السعر للجولة دي بس.</small></span><span class="sync-price-mark" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="m4.5 10 3.4 3.4 7.4-7.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span></label>`:''}${listPrice!=null?`<small>سعر الوحدة في الليستة: ${cash(Math.round(listPrice*100))}</small>`:''}${prev!==null&&prev!==undefined?`<small>آخر سعر في نفس المكان: ${cash(Math.round(prev*100))}</small>`:''}<label>نوت<textarea name="note" maxlength="240">${E(x?.note)}</textarea></label>${x?'':'<label class="row"><input type="checkbox" name="save-catalog"> ضيفيه للستة البيت لما تحفظي الفاتورة</label>'}`,async fdata=>{const name=x?.name||String(fdata.get('name')).trim();if(!name)throw Error('اكتبي اسم الصنف.');const p=String(fdata.get('price')), price=p===''?null:Number(p), sync=Boolean(catalog&&fdata.has('update-list-price'));if(sync&&price===null)throw Error('اكتبي سعر الوحدة، أو اقفلي اختيار تحديث سعر الليستة.');if(await changed(s=>{let itemId=x?.itemId??null;let v={id:x?.id||uid(),itemId,name,qty:Number(fdata.get('qty')),price,note:String(fdata.get('note')).trim(),...((x?.addToCatalog||(!x&&fdata.get('save-catalog')))?{addToCatalog:true}:{})};if(x)s.draft.lines[s.draft.lines.findIndex(v=>v.id===id)]=v;else s.draft.lines.push(v);if(sync){const row=s.items.find(q=>q.id===itemId);if(row)row.listPrice=price;}})){close();render();if(sync)notice('سعر الوحدة اتحدّث في الليستة.')}})}
async function move(id,to,shift=false){const n=get().items.findIndex(q=>q.id===id);const t=shift?n+to:get().items.findIndex(q=>q.id===to);if(n<0||t<0||t>=get().items.length||n===t)return; if(await changed(s=>{const [x]=s.items.splice(n,1);s.items.splice(t,0,x)})){close();render()}}
const receiptLines=ls=>ls.map(l=>`<div class="receipt-line"><span>${E(l.name)} · ${f(l.qty)}${note(l.note)}</span><b class="money">${l.price==null?'سعر غير مسجّل':cash(M.total([l]))}</b></div>`).join('');
function finish(){const q=get().draft;if(!q?.lines.length){notice('علّمي على حاجة اشتريتيها الأول.');return}const missing=q.lines.filter(l=>l.price===null).length;modal('راجعي الفاتورة',`<label>اسم الفاتورة <small>اختياري</small><input name="title" maxlength="100" placeholder="مثال: طلبات أول الشهر"></label><label>اسم المكان<input name="shop" maxlength="100" value="${E(q.shop)}" placeholder="اختياري"></label>${receiptLines(q.lines)}<p><b>إجمالي الأسعار المسجلة: ${cash(M.total(q.lines))}</b></p><label>إجمالي الإيصال بالجنيه ${missing?'(مطلوب لأن فيه أسعار ناقصة)':'(اختياري لو مختلف)'}<input type="number" name="total" inputmode="decimal" min="0" max="10000000" step=".01" ${missing?'required':''}></label><p class="muted">الحفظ هو اللي يعلّم على الطلبات في قائمة الشهر.</p>`,{label:'احفظي الفاتورة',run:async fdata=>{let s=M.complete(get(),{title:String(fdata.get('title')).trim(),shop:String(fdata.get('shop')).trim(),date:now(),totalOverride:fdata.get('total')});if(await persist(s)){close();followCurrentMonth=true;monthView=month();setNav('history');receipt(s.receipts.at(-1).id);notice('الفاتورة اتحفظت.')}}})}
function receipt(id){const r=get().receipts.find(q=>q.id===id);if(!r)return;modal('فاتورة الجولة',`<b>${E(r.title||r.shop||'جولة شرا')}</b><small>${r.title&&r.shop?E(r.shop)+' · ':''}${E(M.receiptDay(r))}</small>${receiptLines(r.lines)}<div class="between"><b>الإجمالي</b><strong class="money">${cash(r.totalCents)}</strong></div><div class="actions">${B('receipt-edit','تعديل الفاتورة','soft',id)}${B('receipt-delete','حذف الفاتورة','warn',id)}</div>`)}
function warnReceiptEdit(id){
  if(!get().receipts.some(q=>q.id===id))return;
  modal('تعدّلي الفاتورة؟','<p>تعديل البنود أو التاريخ ممكن يغيّر إجمالي فواتير الشهر وعلامات «اتجاب» في طلبات البيت. الفاتورة الأصلية مش هتتغيّر إلا لما تحفظي التعديل، ومصروف البيت المحدد مش هيتخصم منه حاجة.</p>',{label:'كمّلي للتعديل',cancelLabel:'إلغاء',run:()=>{close();receiptEditor(id)}});
}
function receiptEditRow(l=null){
  return `<fieldset class="receipt-edit-row" data-receipt-line data-source="${E(l?.id??'')}"><legend>${l?'بند محفوظ':'بند جديد'}</legend><label>اسم الصنف<input name="line-name" required maxlength="180" value="${E(l?.name)}"></label><div class="two"><label>الكمية<input name="line-qty" required type="number" inputmode="decimal" min="0.01" max="100000" step="any" value="${E(l?.qty??1)}"></label><label>سعر الواحدة بالجنيه<input name="line-price" type="number" inputmode="decimal" min="0" max="99999999.99" step=".01" value="${E(l?.price??'')}"></label></div><label>نوت<textarea name="line-note" maxlength="1200">${E(l?.note)}</textarea></label>${B('receipt-edit-remove','شيلِي البند','warn')}</fieldset>`;
}
function readReceiptFields(form){
  return [...form.querySelectorAll('[data-receipt-line]')].map(row=>{
    const read=n=>row.querySelector('[name="line-'+n+'"]').value;
    return {source:row.dataset.source,name:read('name').trim(),qty:Number(read('qty')),price:read('price')===''?null:Number(read('price')),note:read('note').trim()};
  });
}
function receiptEditAmounts(){
  const form=$('#d-form'), output=$('#receipt-edit-total');
  if(!form||!output)return;
  try{
    const rows=readReceiptFields(form), sum=M.total(rows), override=$('#receipt-manual-total').value;
    output.textContent='إجمالي البنود: '+cash(sum)+(rows.some(l=>l.price==null)?' (فيه أسعار ناقصة)':'')+(override!==''?' · إجمالي الإيصال المدخل: '+cash(Math.round(Number(override)*100)):'');
  }catch{output.textContent='راجعي الكمية والأسعار.'}
}
function addReceiptEditRow(){
  const group=$('#receipt-edit-rows');if(!group)return;
  group.insertAdjacentHTML('beforeend',receiptEditRow()); group.lastElementChild.querySelector('input')?.focus();
  $('#d-form').dispatchEvent(new Event('darli-receipt-rows'));
}
function receiptEditor(id){
  const r=get().receipts.find(q=>q.id===id);if(!r)return;
  const hasManual=r.lines.some(l=>l.price===null)||M.total(r.lines)!==r.totalCents;
  const originals=new Map(r.lines.map(l=>[l.id,l]));
  let editedOverride=false;
  const monetaryChanged=rows=>rows.length!==r.lines.length||rows.some(l=>{const old=originals.get(l.source);return !old||old.price!==l.price||old.qty!==l.qty});
  modal('تعديل الفاتورة',`<label>اسم الفاتورة <small>اختياري</small><input name="title" maxlength="160" placeholder="مثال: طلبات أول الشهر" value="${E(r.title)}"></label><div class="two"><label>المكان<input name="shop" maxlength="160" value="${E(r.shop)}"></label><label>التاريخ<input type="date" name="date" required value="${E(M.receiptDay(r))}"></label></div><div id="receipt-edit-rows">${r.lines.map(receiptEditRow).join('')}</div><button type="button" id="receipt-add-row" class="soft" data-act="receipt-edit-add">＋ ضيفي بند</button><p id="receipt-edit-total" role="status"></p><label>إجمالي الإيصال بالجنيه<input id="receipt-manual-total" name="total" type="number" inputmode="decimal" min="0" max="99999999.99" step=".01" placeholder="سيبيه فاضي لو كل الأسعار متسجلة" value="${hasManual?r.totalCents/100:''}"></label><p class="muted">لو غيّرتي كمية أو سعر، هنحسب الإجمالي من جديد. لو فيه أسعار ناقصة، أو إجمالي الإيصال مختلف، اكتبيه هنا.</p>`,{label:'حفظ التعديل',cancelLabel:'إلغاء التعديل',run:async fd=>{
    const fields=readReceiptFields($('#d-form'));
    if(fields.some(l=>!l.name))throw Error('اكتبي اسم كل بند.');
    const rows=fields.map(({source,...l})=>({...l,id:source||uid(),itemId:originals.get(source)?.itemId??null}));
    const date=String(fd.get('date')), totalOverride=hasManual&&!editedOverride&&monetaryChanged(fields)?'':fd.get('total');
    const s=M.reviseReceipt(get(),id,{lines:rows,title:String(fd.get('title')).trim(),shop:String(fd.get('shop')).trim(),date,totalOverride});
    if(await persist(s)){close();monthView=M.monthKey(date);followCurrentMonth=monthView===month();render();receipt(id);notice('الفاتورة اتعدلت.')}
  }});
  const form=$('#d-form');
  const sync=()=>{if(hasManual&&!editedOverride){$('#receipt-manual-total').value=monetaryChanged(readReceiptFields(form))?'':r.totalCents/100;}receiptEditAmounts()};
  form.addEventListener('input',e=>{if(e.target.id==='receipt-manual-total')editedOverride=true;sync()});
  form.addEventListener('darli-receipt-rows',sync);
  receiptEditAmounts();
}
const tour=[
 ['home','.hero','دي الليستة الأساسية','هنا كل طلبات البيت. العلامة بتقول إن الصنف اتجاب الشهر ده، وممكن تشتريه تاني عادي.'],
 ['home','#app [data-act="item-new"]','ضيفي طلب','دوسي هنا، اكتبي اسم الحاجة، والسعر أو النوت لو حابة. النوت بتظهر تحت اسم الصنف.'],
 ['home','#app [data-drag]','رتّبي الليستة','اسحبي من مقبض النقط، أو دوسي عليه عشان تنقلي الصنف لفوق أو لتحت.'],
 ['home','#app #query','دوّري على طلب','البحث بيدوّر في الاسم والنوت. جرّبي تكتبي «لبن».'],
 ['shop','#app [data-act="start"], #app [data-act="shop-name"]','ابدئي جولة شرا','كل جولة ليها فاتورة لوحدها. اسم المكان اختياري.'],
 ['shop','#app [data-act="pick"]','علّمي اللي اشتريتيه','الدائرة بتضيف الصنف للجولة بسعر الوحدة من الليستة لو موجود. دوسي «السعر» عشان تغيّريه أو تغيّري الكمية للشراء ده بس.'],
 ['shop','#app [data-act="toggle-pin"]','ثبّتي اللي بتشتريه كتير','النجمة بتطلّع الصنف أول الجولة. ما بتعلّمش إنه اتجاب، ولا بتغيّر ترتيب الليستة الأساسية.'],
 ['shop','#app [data-act="extra"]','ضيفي حاجة مش في الليستة','خليها للجولة دي بس، أو علّمي على إضافتها لطلبات البيت وقت حفظ الفاتورة.'],
 ['shop','#app [data-act="finish"]','راجعي الفاتورة','ممكن تسمّي الفاتورة. لو فيه أسعار ناقصة، اكتبي إجمالي الإيصال. من غير حفظ، مش هيتسجّل شراء.'],
 ['history','#month-choice','اختاري شهر الفواتير','غيّري الشهر والسنة وبعدين اضغطي «تم». هتشوفي مصروف البيت وإجمالي الفواتير والمتبقي، من غير ما مبلغ المصروف نفسه يتغيّر.'],
 ['settings','#app [data-act="export"]','احتفظي بنسخة من بياناتك','التصدير بيحفظ الطلبات والفواتير. الاستيراد بيطلب تأكيد قبل ما يستبدل البيانات.'],
 ['home','#nav [data-act="home"]','كده الجولة خلصت','كل اللي عملتيه هنا اتعمل على بيانات وهمية. دوسي «إنهاء الجولة» وابدئي ببياناتك.']
];
let spotlightFrame=0;
function measureSpotlight(){
  spotlightFrame=0;
  const panel=$('#tour-panel'), ring=$('#tour-spotlight');
  if(!ring||!demo||!$('#dialog-wrap').hidden){if(ring)ring.hidden=true;return}
  const target=page===tour[step][0]?$(tour[step][1]):null;
  const r=target?.getBoundingClientRect?.(), pad=7, w=innerWidth, h=innerHeight;
  const onScreen=r&&r.width&&r.height&&r.bottom>8&&r.top<h-8;
  const panelHeight=panel.getBoundingClientRect().height;
  const topSpace=onScreen?r.top:0, bottomSpace=onScreen?h-r.bottom:0;
  panel.dataset.place=onScreen&&topSpace>bottomSpace&&topSpace>panelHeight+24?'top':'bottom';
  ring.hidden=!onScreen;
  if(onScreen){
    const left=Math.max(3,r.left-pad), top=Math.max(3,r.top-pad);
    const width=Math.min(w-3,r.right+pad)-left,height=Math.min(h-3,r.bottom+pad)-top;
    Object.assign(ring.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  }
}
function queueSpotlight(scroll=false){
  if(!demo)return;
  if(scroll&&page===tour[step][0]){const target=$(tour[step][1]);target?.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'})}
  if(!spotlightFrame)spotlightFrame=requestAnimationFrame(measureSpotlight);
}
window.addEventListener('resize',()=>queueSpotlight());
window.addEventListener('scroll',()=>queueSpotlight(),{passive:true});
window.visualViewport?.addEventListener('resize',()=>queueSpotlight());
function tourPanel(){
 const el=$('#tour-panel'), ring=$('#tour-spotlight');
 el.hidden=!demo;
 document.body.classList[demo?'add':'remove']('guide-active');
 if(!demo){el.innerHTML='';if(ring)ring.hidden=true;return}
 const [,,h,p]=tour[step], focusWasInPanel=el.contains?.(document.activeElement);
 el.innerHTML=`<section class="tour-panel" role="region" aria-label="الجولة التعريفية"><div class="between"><small>الجولة التعريفية · بيانات وهمية · <bdi dir="ltr">${f(step+1)} / ${f(tour.length)}</bdi></small>${B('tour-end','تخطّي الجولة','plain')}</div><div class="progress"><i style="width:${(step+1)/tour.length*100}%"></i></div><h2 tabindex="-1">${h}</h2><p>${p}</p><div class="row">${step?B('tour-prev','السابق','soft'):''}${B(step===tour.length-1?'tour-end':'tour-next',step===tour.length-1?'إنهاء الجولة':'التالي','primary')}</div></section>`;
 if(focusWasInPanel)el.querySelector('h2')?.focus({preventScroll:true});
 queueSpotlight();
}
function showTourStep(){
 if(step>=5&&step<=8&&!demo.draft){
   demo.draft={id:'intro-demo-trip',shop:'مثال: السوبرماركت',start:now(),lines:[]};
 }
 if(step===8&&!demo.draft.lines.length){
   const x=demo.items[0];
   demo.draft.lines.push({id:'intro-demo-line',itemId:x?.id||null,name:x?.name||'لبن',qty:1,price:45,note:''});
 }
 if(step===3&&demo.items.length===0)demo.items.push({id:uid(),name:'لبن',category:'ألبان',note:''});
 setNav(tour[step][0]);
 queueSpotlight(true);
}
function startTour(){
 if(!demo){
   demo=M.blank();
   demo.items=[{id:'milk',name:'لبن',category:'ألبان',note:'خالي الدسم'},{id:'fruit',name:'تفاح',category:'خضار وفاكهة',note:''},{id:'soap',name:'مواعين',category:'تنظيف',note:'عبوة صغيرة'}];
   demo.budget[month()]=600000;step=0;
 }
 showTourStep();
}
function backup(){if(recover&&!demo){notice('التصدير متوقف لأن النسخة الحالية مش مقروءة.');return}const a=document.createElement('a'),url=URL.createObjectURL(new Blob([M.exportBackup(get())],{type:'application/json'}));a.href=url;a.download='darli-'+(demo?'demo-':'')+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notice('التنزيل بدأ. احتفظي بالملف في مكان خاص.')}
function askDelete(title,body,run){modal(title,`<p>${body}</p>`,{label:'تأكيد',run})}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,id=b.dataset.id; e.preventDefault();if(a==='close'){if(welcomeOpen)nextFromWelcome();else close();return}
switch(a){
case 'home':case 'history':case 'settings':case 'shop':setNav(a);break;
case 'filter':filter=id;render();break;
case 'item-new':case 'item-edit':itemEditor(id);break;
case 'delete-item':{close();askDelete('حذف الطلب؟','الفواتير القديمة مش هتتأثر.',async ()=>{if(await changed(s=>{s.items=s.items.filter(x=>x.id!==id);Object.keys(s.manual).forEach(k=>s.manual[k]=s.manual[k].filter(v=>v!==id));if(s.draft)for(const l of s.draft.lines)if(l.itemId===id)l.itemId=null})){close();render()}});break}
case 'manual':{const s=get(), x=M.monthly(s,month()).boughtIds.includes(id), has=(s.manual[month()]||[]).includes(id);if(x&&!has){notice('الطلب ده متسجّل في فاتورة محفوظة.');break}if(await changed(v=>{const ns=new Set(v.manual[month()]||[]);if(has)ns.delete(id);else ns.add(id);v.manual[month()]=[...ns]}))render();break}
case 'move':if(!resizeBusy)modal('ترتيب '+E(item(id)?.name),`<div class="actions">${B('move-up','طلّعيه فوق','primary',id)}${B('move-down','نزّليه تحت','soft',id)}</div>`);break;
case 'move-up':case 'move-down':await move(id,a==='move-up'?-1:1,true);break;
case 'start':modal('ابدئي جولة شرا','<label>المكان<input name="shop" maxlength="100" placeholder="اسم السوبرماركت أو السوق، اختياري"></label>',{label:'ابدئي',run:async fd=>{await openTrip(String(fd.get('shop')).trim())}});break;
case 'shop-name':modal('اسم المكان',`<label>المكان<input name="shop" maxlength="100" value="${E(get().draft?.shop)}"></label>`,async fd=>{if(await changed(s=>s.draft.shop=String(fd.get('shop')).trim())){close();render()}});break;
case 'personalize':personalize();break;
case 'toggle-pin':{
  const x=item(id);if(!x)break;
  if(await changed(s=>{const row=s.items.find(q=>q.id===id);if(row.pinned)delete row.pinned;else row.pinned=true;})){
    refreshRows();
    Array.from(document.querySelectorAll('[data-act="toggle-pin"]')).find(el=>el.dataset.id===id)?.focus?.({preventScroll:true});
    queueSpotlight();notice(x.pinned?'التثبيت اتلغى.':'الصنف اتثبّت في أول جولة الشرا.');
  }break;
}
case 'pick':case 'pick-edit':await addPicked(id,a==='pick-edit');break;
case 'line-edit':lineEditor(id);break;
case 'extra':lineEditor();break;
case 'remove-extra':if(await changed(s=>s.draft.lines=s.draft.lines.filter(q=>q.id!==id)))render();break;
case 'finish':finish();break;
case 'cancel-trip':askDelete('تلغي الجولة؟','الجولة المفتوحة مش هتتحفظ، والليستة مش هتتغير.',async ()=>{if(await changed(s=>s.draft=null)){close();render()}});break;
case 'receipt':receipt(id);break;
case 'receipt-edit':close();warnReceiptEdit(id);break;
 case 'receipt-edit-add':addReceiptEditRow(b);break;
 case 'receipt-edit-remove':{const row=b.closest('[data-receipt-line]');if(row){const target=row.nextElementSibling||row.previousElementSibling;row.remove();$('#d-form').dispatchEvent(new Event('darli-receipt-rows'));(target?.querySelector('input')||$('#receipt-add-row'))?.focus()}break;}
case 'receipt-delete':close();askDelete('حذف الفاتورة؟','الفاتورة هتتشال من إجمالي الشهر. الصنف يفضل معلّم لو متسجّل في فاتورة تانية أو اتعلّم يدوي.',async ()=>{if(await persist(M.deleteReceipt(get(),id))){close();render();notice('الفاتورة اتحذفت.')}});break;
case 'choose-month':chooseMonth();break;
case 'reset-month':{const [y,m]=month().split('-'), yField=$('#pick-year'), mField=$('#pick-month');if(yField&&mField){if(!Array.from(yField.options).some(o=>o.value===y))yField.add(new Option(y,y));yField.value=y;mField.value=m;}break;}
case 'set-budget':modal('مصروف الشهر','<label>المبلغ بالجنيه<input name="amount" type="number" required inputmode="decimal" step=".01" min="0" max="10000000"></label>',async fd=>{if(await changed(s=>s.budget[monthView]=Math.round(Number(fd.get('amount'))*100))){close();render()}});break;
case 'export':backup();break;
case 'import':$('#import-input').click();break;
case 'tour':startTour();break;
case 'tour-prev':case 'tour-next':step=Math.max(0,Math.min(tour.length-1,step+(a==='tour-next'?1:-1)));showTourStep();break;
case 'tour-end':finishOnboarding();demo=null;demoDisplay=null;applyTheme();setNav('home');break;
case 'intro':runIntro(true);break;
case 'theme':if(userThemes.includes(id)){if(demo)demoDisplay=id;else{display=id;try{localStorage.setItem(themeKey,id)}catch{}}applyTheme();render();document.querySelector(`[data-act="theme"][data-id="${id}"]`)?.focus({preventScroll:true});}break;
}});
document.addEventListener('input',e=>{if(e.target.id==='query'){query=e.target.value;refreshRows();queueSpotlight()}});
$('#import-input').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>M.BACKUP_LIMIT)throw Error('الملف أكبر من ١٢ ميجا.');const s=M.parseBackup(await f.text());askDelete('تستبدلي البيانات الحالية؟',demo?'ده هيغيّر التجربة بس. بياناتك الحقيقية زي ما هي.':'الاستيراد هيستبدل الليستة والجولات والفواتير الحالية. لو محتاجاهم، صدّريهم الأول.',async ()=>{if(await persist(s,{replaceInvalid:true})){close();setNav('home');notice('البيانات اتستوردت.')}})}catch(q){notice(q.message==='الملف أكبر من ١٢ ميجا.'?q.message:'الملف مش نسخة دارلي صالحة. بياناتك زي ما هي.')}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(welcomeOpen)nextFromWelcome();else close();}if(e.key==='Tab'&&!$('#dialog-wrap').hidden){const nodes=[...$('#dialog').querySelectorAll('button,input,textarea,select')].filter(x=>!x.disabled);if(nodes.length){if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}}}});
document.addEventListener('dragstart',e=>{if(e.target.closest('[data-drag]'))e.preventDefault()});
document.addEventListener('pointerdown',e=>{const h=e.target.closest('[data-drag]');if(!h||e.button!==0||drag)return;drag={id:h.dataset.drag,x:e.clientX,y:e.clientY,p:e.pointerId,active:false,target:null};try{h.setPointerCapture(e.pointerId)}catch{}});
document.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.p)return;if(Math.abs(e.clientY-drag.y)>8||Math.abs(e.clientX-drag.x)>8)drag.active=true;if(!drag.active)return;document.querySelector('.dragover')?.classList.remove('dragover');const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-row]');if(row){drag.target=row.dataset.row;row.classList.add('dragover')}if(e.clientY<100)scrollBy(0,-13);if(e.clientY>innerHeight-115)scrollBy(0,13)});
function stopDrag(e,cancel){if(!drag||e.pointerId!==drag.p)return;const d=drag;drag=null;document.querySelector('.dragover')?.classList.remove('dragover');const moved=d.active||Math.hypot(e.clientX-d.x,e.clientY-d.y)>=8;if(!moved)return;resizeBusy=true;setTimeout(()=>resizeBusy=false,380);const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-row]')?.dataset.row;if(!cancel&&(hit||d.target))move(d.id,hit||d.target)}
document.addEventListener('pointerup',e=>stopDrag(e,false));document.addEventListener('pointercancel',e=>stopDrag(e,true));
function runIntro(force=false,after=()=>{}){const r=$('#intro');if(!r.hidden){after();return}try{if(!force&&sessionStorage.getItem('darli-intro')){after();return}sessionStorage.setItem('darli-intro','seen')}catch{};if(matchMedia('(prefers-reduced-motion: reduce)').matches){if(force)notice('الحركة متوقفة حسب إعداد تقليل الحركة على جهازك.');after();return;}
r.hidden=false;const top=$('#intro-top'),tail=$('#intro-tail'),fold=$('#intro-fold'),word=$('#intro-word'),lat=$('#intro-latin'),spark=$('#intro-spark');
const clamp=x=>Math.min(1,Math.max(0,x)), sm=x=>{x=clamp(x);return x*x*(3-2*x)}, t0=performance.now();
const color=p=>`rgb(255 ${Math.round(255-43*p)} ${Math.round(255-182*p)})`;
function frame(t){
 const ms=t-t0, a=sm((ms-80)/330), b=sm((ms-260)/360), p=sm((ms-720)/500), land=sm((ms-1170)/225), drift=(1-land)*Math.sin(Math.PI*p)*2.5;
 const wordIn=sm((ms-1100)/455), latinIn=sm((ms-1280)/350), outro=sm((ms-2630)/260);
 top.style.opacity=sm((ms-80)/125);
 top.setAttribute('d',`M${87-38*a+land*1.5} ${29-land*2}H87`);
 tail.style.opacity=sm((ms-260)/140);
 tail.setAttribute('d',`M${87-56*b+34*p} 57H87`);
 fold.style.opacity=sm((ms-710)/95);
 fold.setAttribute('d',`M${31-3*p} ${57-4*p}L${40-p} ${57+10*p+drift}L${49+10*p} ${57-15*p}`);
 fold.setAttribute('stroke',color(p));
 spark.style.opacity=clamp(1-Math.abs(ms-1210)/145)*.7;
 spark.setAttribute('transform',`translate(${1.8*p} ${-2.5*p})`);
 word.style.opacity=wordIn;word.style.transform=`translateY(${(1-wordIn)*12}px)`;
 lat.style.opacity=latinIn;lat.style.transform=`translateY(${(1-latinIn)*7}px)`;
 r.style.opacity=1-outro;
 if(ms<2900)requestAnimationFrame(frame);else{r.hidden=true;r.style.opacity=1;after()}
}
requestAnimationFrame(frame)}

let onboarded=false, firstName=false;
try {
  onboarded=localStorage.getItem(tourKey)==='yes';
  firstName=!onboarded&&!rawSnapshot&&!recover&&!localStorage.getItem(welcomeKey);
}catch{}
if(onboarded||firstName)render();else startTour();
runIntro(false,()=>{if(firstName)personalize(true)});
})();

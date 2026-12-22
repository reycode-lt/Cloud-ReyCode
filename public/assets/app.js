let state=null,billing='monthly',authMode='login',selected=null,ws=null;
let detailState=null,currentDir='/',currentFiles=[],filesServerId=null,startupImages=[],startupImage='',startupMenuOpen=false,startupInvocation='';
let currentOrder=null,lastOrderSig='',orderPoll=null,orderPollCount=0,orderChecking=false;
let consoleGen=0,consoleServerId=null,consoleRetry=0,consoleTimer=null,consoleManualClose=false;
let fileMenuIndex=-1,editorPath='';
let ownerLoaded=false,ownerData=null,ownerLoading=false,notifications=[],unreadNotifications=0,notifPoll=null,toastTimer=null,uploadXhr=null,renewArmedUntil=0,renewSnapshot=null,filesSeq=0,tabSeq=0,startupSeq=0,resourceSeq=0,panelPasswordCache="";
const busyKeys=new Set();
const giftIcon=`<svg class="svgIcon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="4"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5c1.2 0 2 1.2 2 2.5zm0 0h4.5a2.5 2.5 0 1 0-2.5-2.5c-1.2 0-2 1.2-2 2.5z"/></svg>`,arrowIcon=`<span class="arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></span>`,fileIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v15H6z"/><path d="M14 2v6h5M9 13h6M9 17h6"/></svg>`,folderIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 3h9v10H3z"/></svg>`,uploadIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17V4m0 0-5 5m5-5 5 5"/><path d="M4 17v3h16v-3"/></svg>`;
const $=id=>document.getElementById(id),setText=(id,v)=>{const e=$(id);if(e)e.textContent=v},setHtml=(id,v)=>{const e=$(id);if(e)e.innerHTML=v},routeName=document.body?.dataset.route||'login',rp=n=>'Rp'+Number(n||0).toLocaleString('id-ID'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeUrl(u){const s=String(u||'').trim();return /^https:\/\//i.test(s)||/^data:image\//i.test(s)?s:''}
function safeHttps(u){const s=String(u||'').trim();return /^https:\/\//i.test(s)?s:''}
function fmtDate(v){const d=new Date(v);return isNaN(d)?'-':d.toLocaleString('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function fmtBytes(n){n=Number(n||0);if(!n)return '0 B';const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return (i?n.toFixed(n>=100?0:1):n)+' '+u[i]}
function fmtGB(mb){const v=Number(mb||0)/1024;return (Number.isInteger(v)?v:v.toFixed(1))+'GB'}
function billingLabel(b){return b==='trial'?'Gratis 3 hari':b==='hourly'?'Per jam':b==='monthly'?'Bulanan':esc(b||'-')}
function runtimeLabel(r){return r==='node'?'Node.js':r==='python'?'Python':r==='golang'?'Golang':esc(r||'-')}
function statusInfo(s){const st=String(s?.status||'').toLowerCase();const expired=s?.expiresAt&&Date.parse(s.expiresAt)<=Date.now();
if(st==='active'&&!expired)return{label:'Aktif',cls:'ok'};
if(st==='grace'||s?.graceUntil&&Date.parse(s.graceUntil)>Date.now())return{label:'Masa tenggang',cls:'warn'};
if(st==='expired'||expired)return{label:'Kedaluwarsa',cls:'bad'};
if(st==='suspended')return{label:'Ditangguhkan',cls:'bad'};
if(st==='stopped'||st==='offline')return{label:'Berhenti',cls:'warn'};
return{label:s?.status||'-',cls:'warn'}}
function serverPort(s){return s?.allocationPort||s?.port||s?.allocation?.port||s?.allocations?.[0]?.port||null}
function serverAddress(s){const address=String(s?.allocationAddress||s?.address||'').trim();if(address&&!/^\d{1,3}(?:\.\d{1,3}){3}:/.test(address))return address;const port=serverPort(s);return port?'ReyCodeDGTL:'+port:''}
async function copyText(text){try{await navigator.clipboard.writeText(text);return true}catch{const el=document.createElement('textarea');el.value=text;el.style.position='fixed';el.style.opacity='0';document.body.appendChild(el);el.select();let ok=false;try{ok=document.execCommand('copy')}catch{}el.remove();return ok}}
function remainingText(s){if(!s?.expiresAt)return '';const ms=Date.parse(s.expiresAt)-Date.now();if(isNaN(ms))return '';
if(ms<=0){if(s.graceUntil&&Date.parse(s.graceUntil)>Date.now())return 'Masa tenggang sampai '+fmtDate(s.graceUntil);return 'Sudah kedaluwarsa'}
const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000);
return 'Sisa '+(d?d+' hari '+h+' jam':h?h+' jam '+m+' menit':Math.max(1,m)+' menit')}
function toast(msg){const t=$('toast');if(!t)return;t.textContent=msg;t.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.add('hidden'),3800)}
const chevIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,checkIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>`,dotsIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>`;
function customSelect(id,options,value){const cur=options.find(o=>o[0]===value)||options[0];return `<div class="customSelect" data-select="${esc(id)}"><input type="hidden" id="${esc(id)}" value="${esc(cur[0])}"><button type="button" class="customSelectBtn" data-action="custom-select-toggle" data-target="${esc(id)}" aria-haspopup="listbox" aria-expanded="false"><span class="customSelectLabel">${esc(cur[1])}</span><span class="customSelectChev">${chevIcon}</span></button><div class="customSelectMenu hidden" role="listbox">${options.map(o=>`<button type="button" role="option" aria-selected="${o[0]===cur[0]}" class="customSelectOption ${o[0]===cur[0]?'active':''}" data-action="custom-select-pick" data-target="${esc(id)}" data-value="${esc(o[0])}" data-label="${esc(o[1])}"><span>${esc(o[1])}${o[2]?`<small>${esc(o[2])}</small>`:''}</span><span class="customSelectCheck">${checkIcon}</span></button>`).join('')}</div></div>`}
function closeCustomSelects(except){document.querySelectorAll('.customSelect').forEach(w=>{if(w===except)return;w.querySelector('.customSelectMenu')?.classList.add('hidden');w.querySelector('.customSelectBtn')?.setAttribute('aria-expanded','false');w.classList.remove('open')})}
function comicConfirm({title='Yakin yaa?',message='',confirmText='Ya, Lanjut',cancelText='Batal',danger=false}={}){return new Promise(resolve=>{const prev=document.activeElement;const wrap=document.createElement('div');wrap.className='modalOverlay';wrap.innerHTML=`<div class="modalCard" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><div class="modalIcon ${danger?'danger':''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 20h19z"/><path d="M12 10v5M12 18.2v.01"/></svg></div><h2>${esc(title)}</h2>${message?`<p>${esc(message)}</p>`:''}<div class="modalActions"><button type="button" class="btn ghost" data-modal="cancel">${esc(cancelText)}</button><button type="button" class="btn ${danger?'danger':'pink'}" data-modal="ok">${esc(confirmText)}</button></div></div>`;document.body.appendChild(wrap);document.body.classList.add('modalOpen');const done=v=>{wrap.remove();document.body.classList.remove('modalOpen');document.removeEventListener('keydown',onKey,true);if(prev&&document.contains(prev))prev.focus();resolve(v)};const onKey=e=>{if(e.key==='Escape'){e.preventDefault();done(false)}if(e.key==='Enter'&&e.target?.dataset?.modal!=='cancel'){e.preventDefault();done(true)}};document.addEventListener('keydown',onKey,true);wrap.addEventListener('click',e=>{if(e.target===wrap)done(false);const b=e.target.closest('[data-modal]');if(b)done(b.dataset.modal==='ok')});wrap.querySelector('[data-modal="cancel"]').focus()})}

async function api(path,opt={}){const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),opt.timeout||90000);
try{const r=await fetch(path,{headers:{'Content-Type':'application/json'},signal:ctrl.signal,...opt});const j=await r.json().catch(()=>({}));
if(!r.ok||j.status===false){const e=new Error(j.message||('Gagal (HTTP '+r.status+')'));e.status=r.status;throw e}return j.result}
catch(e){if(e.name==='AbortError')throw new Error('Koneksi timeout, coba lagi yaa.');if(e instanceof TypeError)throw new Error('Tidak bisa terhubung ke server, cek koneksi yaa.');throw e}
finally{clearTimeout(timer)}}
async function guard(key,btn,label,fn){if(busyKeys.has(key))return;busyKeys.add(key);let old='';
if(btn){old=btn.innerHTML;btn.disabled=true;if(label)btn.innerHTML=esc(label)}
try{return await fn()}finally{busyKeys.delete(key);if(btn&&document.contains(btn)){btn.disabled=false;if(label)btn.innerHTML=old}}}
function validNext(v){const p=String(v||'');return /^\/(dashboard|beli|topup|panelserver(?:\/[A-Za-z0-9_-]+)?|saldo|profile|panelowner|downloader)$/.test(p)?p:'/dashboard'}
async function load(){try{state=await api('/api/me');
if(routeName==='login'){const next=validNext(new URLSearchParams(location.search).get('next'));location.replace(next);return true}
$('bootLoad')?.classList.add('hidden');$('loadError')?.classList.add('hidden');
if(!currentOrder&&state.orders?.length){const pending=state.orders.find(o=>o.status==='pending');if(pending)currentOrder=pending}
if(currentOrder&&state.orders?.length){const fresh=state.orders.find(o=>o.id===currentOrder.id);if(fresh)currentOrder=fresh}
notifications=Array.isArray(state.notifications)?state.notifications:[];unreadNotifications=Number(state.unreadNotifications||0);render();startNotifPoll();if(routeName==='panelowner'&&state.user.role!=='creator'){location.replace('/dashboard');return false}if(routeName==='panelowner')loadOwner();if(currentOrder?.status==='pending')startOrderPoll();
if(routeName==='panelserver'){const m=location.pathname.match(/^\/panelserver\/([A-Za-z0-9_-]+)$/);if(m&&detailState?.id!==m[1])openServer(m[1],{fromRoute:true})}
return true}
catch(e){if(e.status===401||e.status===403){state=null;document.body.classList.remove('logged');
if(routeName!=='login'){location.replace('/?next='+encodeURIComponent(location.pathname));return false}
$('bootLoad')?.classList.add('hidden');$('loadError')?.classList.add('hidden');$('auth')?.classList.remove('hidden');checkGoogle()}
else if(state){toast(e.message)}
else{$('bootLoad')?.classList.add('hidden');$('auth')?.classList.add('hidden');setText('loadErrorMsg',e.message);$('loadError')?.classList.remove('hidden')}return false}}
async function checkGoogle(){const b=$('googleBtn');if(!b)return;try{const r=await api('/status');
if(r.configured&&r.configured.google){b.href='/auth/google?next='+encodeURIComponent(validNext(new URLSearchParams(location.search).get('next')));b.removeAttribute('aria-disabled');b.style.opacity='';b.style.pointerEvents=''}
else{b.removeAttribute('href');b.setAttribute('aria-disabled','true');b.style.opacity='.55';b.style.pointerEvents='none';const n=document.querySelector('.authNote');if(n)n.textContent='Login Google belum aktif, masuk pakai email dulu yaa.'}}
catch{b.removeAttribute('href');b.setAttribute('aria-disabled','true');const n=document.querySelector('.authNote');if(n)n.textContent='Status Google belum bisa dicek, masuk pakai email dulu yaa.'}}
function serverIcon(color){return `<svg width="52" height="52" viewBox="0 0 52 52"><rect x="5" y="7" width="42" height="15" rx="5" fill="#fff" stroke="#17130c" stroke-width="3"/><rect x="5" y="27" width="42" height="15" rx="5" fill="#fff" stroke="#17130c" stroke-width="3"/><circle cx="13" cy="14.5" r="2.6" fill="${color}"/><circle cx="13" cy="34.5" r="2.6" fill="${color}"/><path d="M21 14.5h17M21 34.5h17" stroke="#17130c" stroke-width="3" stroke-linecap="round"/><path d="M40 36l-5 8h4l-3 6 9-9h-5l4-5z" fill="#ffd21f" stroke="#17130c" stroke-width="1.6"/></svg>`}
function packCard(p,i){const colors=[['blue','#1477e6','pink','yellow'],['pink','#ff5c9e','blue','pink'],['yellow','#f5b800','blue','blue'],['green','#12b76a','pink','yellow']];
const c=colors[i%colors.length],isNano=p.id==='nano',trialAvail=isNano&&!state.user.trialUsed;
const price=billing==='monthly'?p.monthly:p.hourly,per=billing==='monthly'?'/bulan':'/jam';
const btn=trialAvail?`<button class="bigBtn yellow" data-action="buy" data-package="${esc(p.id)}" data-billing="trial">${giftIcon} Coba Gratis 3 Hari${arrowIcon}</button>`:`<button class="bigBtn ${c[3]}" data-action="buy" data-package="${esc(p.id)}" data-billing="${billing}">${giftIcon} Pilih Paket${arrowIcon}</button>`;
return `<article class="card pack"><div class="packHead"><div class="packIcon ${c[0]}">${serverIcon(c[1])}</div><div><div class="packName">${esc(p.name)}</div><div class="packRam">RAM ${fmtGB(p.ram)}</div></div><div class="packPrice">${isNano?'<span class="best">PALING LARIS</span>':''}<div class="price ${c[2]}">${rp(price)}</div><div class="per">${per}</div></div></div><div class="chips"><span class="chip c1"><svg class="svgIcon" viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7V4M12 7V4M17 7V4M7 20v-3M12 20v-3M17 20v-3"/></svg> RAM ${fmtGB(p.ram)}</span><span class="chip c2"><svg class="svgIcon" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg> CPU ${Number(p.cpu)||0}%</span><span class="chip c3"><svg class="svgIcon" viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg> Disk ${fmtGB(p.disk)}</span></div>${btn}${isNano&&state.user.trialUsed?'<p class="small muted" style="text-align:center;margin:10px 0 0">Gratis 3 hari sudah dipakai, paket ini bisa dibeli seperti biasa.</p>':''}</article>`}
function renderPackages(){if(!state)return;const order=['nano','mini','basic','standard','pro','ultra'];
const packs=[...state.packages].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
setHtml('packagesMain',packs.length?packs.slice(0,2).map((p,i)=>packCard(p,i)).join(''):'<article class="card"><b>Paket belum tersedia.</b></article>');
setHtml('packagesRest',packs.slice(2).map((p,i)=>packCard(p,i+2)).join(''))}
function render(){if(!state)return;state.packages=Array.isArray(state.packages)?state.packages:[];state.servers=Array.isArray(state.servers)?state.servers:[];state.transactions=Array.isArray(state.transactions)?state.transactions:[];const u=state.user;$('auth')?.classList.add('hidden');$('app')?.classList.remove('hidden');$('bottom')?.classList.remove('hidden');
document.body.classList.add('logged');
['balance','balance2','balanceHeader','balanceHome','balanceBuy','balanceTopup'].forEach(id=>setText(id,rp(u.balance)));
const activeCount=state.servers.filter(s=>statusInfo(s).label==='Aktif').length;
setText('homeServerInfo',state.servers.length?state.servers.length+' server • '+activeCount+' aktif. Buka Panel untuk console dan files.':'Belum ada server. Beli paket atau coba gratis Nano 3 hari di menu Beli.');
const lowHtml=u.balance<5000?'<div class="lowBanner">Saldo kamu '+rp(u.balance)+', masih kurang untuk topup/paket bulanan. Isi saldo QRIS minimal Rp5.000 yaa. <button class="btn pink smallBtn" onclick="showPage(\'topup\')">Isi Saldo</button></div>':'';
['lowBannerHome','lowBannerBuy','lowBannerSaldo','lowBannerTopup'].forEach(id=>setHtml(id,lowHtml));setText('role',u.role);setText('role2',u.role);setText('userLine',u.name+' • '+u.email);
setText('profileName',u.name);setText('profileEmail',u.email);if($('editName')&&document.activeElement!==$('editName'))$('editName').value=u.name||'';
$('freeBadge')?.classList.toggle('hidden',Boolean(u.trialUsed));
const initial=(u.name||'R').trim().charAt(0).toUpperCase();const avatarUrl=safeUrl(u.avatar);const avatarHtml=avatarUrl?`<img src="${esc(avatarUrl)}" alt="" onerror="this.parentNode.textContent='${esc(initial)}'">`:esc(initial);
['avatarTop','avatarProfile','avatarDrawer'].forEach(id=>{const e=$(id);if(e){e.innerHTML=avatarHtml;e.classList.toggle('hasPhoto',Boolean(avatarUrl))}});if(!pendingAvatar&&$('avatarPreview'))$('avatarPreview').innerHTML=avatarHtml;$('deleteAvatarBtn')?.classList.toggle('hidden',!avatarUrl);
$('ownerBtn')?.classList.toggle('hidden',u.role!=='creator');
renderNotifBadge();renderDrawer();renderPackages();renderDashboardExtras();renderDownloader();
if($('servers'))$('servers').innerHTML=state.servers.length?state.servers.map(s=>{const st=statusInfo(s);
return `<article class="card"><div class="row"><h2 class="sectionTitle" style="margin:0;font-size:24px">${esc(s.name)}</h2><span class="badge ${st.cls}">${esc(st.label)}</span></div><p style="font-weight:800">${esc(s.packageName||s.packageId)} • ${runtimeLabel(s.runtime)} • ${billingLabel(s.billing)}${serverAddress(s)?' • '+esc(serverAddress(s)):''}<br><span class="small muted">Sampai ${fmtDate(s.expiresAt)}${remainingText(s)?' • '+esc(remainingText(s)):''}</span></p><button class="bigBtn blue" data-action="open-server" data-id="${esc(s.id)}">Buka Panel${arrowIcon}</button></article>`}).join('')
:`<article class="card"><b>Belum ada server.</b><p class="muted">Pilih paket di menu Beli yaa${u.trialUsed?'.':' atau coba gratis 3 hari paket Nano.'}</p><button class="bigBtn yellow" data-action="go-beli">Lihat Paket${arrowIcon}</button></article>`;
if($('transactions'))$('transactions').innerHTML=state.transactions.length?state.transactions.map(t=>{const masuk=Number(t.amount)>0;return `<div class="txRow"><span><b>${esc(t.note)}</b><span class="txKind ${masuk?'txIn':'txOut'}">${masuk?'Masuk':'Keluar'}</span><br><span class="small muted">${fmtDate(t.createdAt)}${t.balanceAfter!=null?' • Saldo akhir '+rp(t.balanceAfter):''}</span></span><b style="color:${masuk?'#067647':'#b42318'}">${masuk?'+':'-'}${rp(Math.abs(t.amount))}</b></div>`}).join(''):'<p class="muted">Belum ada riwayat saldo masuk/keluar.</p>';
const amountEl=$('topupAmount');
if(amountEl&&$('topupChoices')){$('topupChoices').innerHTML=[5000,10000,25000,50000].map(n=>`<button class="btn ${Number(amountEl.value)===n?'':'ghost'}" data-action="topup-choice" data-amount="${n}">${rp(n)}</button>`).join('');
const meldapayOff=state.configured&&state.configured.meldapay===false;
if($('topupBtn'))$('topupBtn').disabled=Boolean(meldapayOff);
$('topupNote')?.classList.toggle('hidden',!meldapayOff)}
renderOrder();updateDetailMeta();
const ownerPage=document.querySelector('[data-page="owner"]');
if(u.role==='creator'&&routeName==='panelowner'&&ownerPage&&!ownerLoaded)loadOwner()}
function setBilling(v){billing=v;$('tabMonthly')?.classList.toggle('active',v==='monthly');$('tabHourly')?.classList.toggle('active',v==='hourly');renderPackages()}
function showPage(p){const aliases={home:'dashboard',panel:'panelserver',profil:'profile'};p=aliases[p]||p;
if(p==='owner'||p==='panelowner'){if(routeName!=='panelowner')location.assign('/panelowner');else window.scrollTo(0,0);return}
if(p!==routeName){location.assign('/'+p);return}
window.scrollTo(0,0)}
function openBuy(packageId,bill){const p=state.packages.find(x=>x.id===packageId);if(!p)return toast('Paket tidak ditemukan.');
if(bill==='trial'&&state.user.trialUsed){toast('Gratis 3 hari sudah dipakai yaa.');bill=billing}
selected={packageId,billing:bill};detailState={type:'buy',packageId,billing:bill};showPage('beli');
const price=bill==='trial'?0:bill==='monthly'?p.monthly:p.hourly;const kurang=price>state.user.balance;
$('buyDetail').innerHTML=`<article class="card saldoCard"><h2 class="sectionTitle" style="margin-top:0">Buat Server ${esc(p.name)}</h2><p style="font-weight:900">${bill==='trial'?'Gratis 3 hari':bill==='monthly'?rp(p.monthly)+'/bulan':rp(p.hourly)+'/jam pertama'} • RAM ${fmtGB(p.ram)} • CPU ${Number(p.cpu)||0}% • Disk ${fmtGB(p.disk)}</p><p class="small" id="buyBalance" style="font-weight:800">Saldo kamu ${rp(state.user.balance)}${price?' • harga '+rp(price):''}</p>${kurang?`<p class="small" style="font-weight:900;color:#b42318">Saldo kurang ${rp(price-state.user.balance)}. Isi saldo dulu yaa.</p><button class="bigBtn pink" data-action="go-topup">Isi Saldo QRIS${arrowIcon}</button><div style="height:10px"></div>`:''}<label>Request nama server<input id="serverName" maxlength="60" minlength="3" required autocomplete="off" placeholder="Contoh: Bot WhatsApp Rey"></label><p class="small muted" style="margin:-4px 0 12px;font-weight:800">Nama ini dipakai di ReyCode Cloud dan panel Pterodactyl. Boleh huruf, angka, spasi, titik, strip, underscore.</p><div class="field"><span class="fieldLabel">Runtime</span>${customSelect('runtime',[['node','Node.js','Bot WhatsApp / Telegram'],['python','Python','Script Python'],['golang','Golang','Program Go']],'node')}</div><div style="height:14px"></div><button class="bigBtn pink" data-action="confirm-buy" ${kurang?'disabled':''}>Buat Server${arrowIcon}</button></article>`;
$('buyDetail').scrollIntoView({behavior:'smooth',block:'start'})}
async function buy(btn){if(!selected||btn?.disabled)return;const pack=state.packages.find(x=>x.id===selected.packageId);const price=selected.billing==='trial'?0:selected.billing==='monthly'?pack?.monthly:pack?.hourly;if(price>state.user.balance)return toast('Saldo kurang, isi saldo dulu yaa.');const name=($('serverName')?.value||'').replace(/\s+/g,' ').trim();if(name.length<3||name.length>60)return toast('Nama server wajib 3 sampai 60 karakter yaa.');if(!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(name))return toast('Nama server hanya boleh huruf, angka, spasi, titik, strip, dan underscore yaa.');
await guard('buy',btn,'Membuat server...',async()=>{try{const r=await api('/api/servers/buy',{method:'POST',body:JSON.stringify({...selected,name,runtime:$('runtime').value})});
toast('Server '+name+' dibuat');selected=null;detailState=null;$('buyDetail').innerHTML='';if(r?.server?.id)location.assign('/panelserver/'+encodeURIComponent(r.server.id));else location.assign('/panelserver')}catch(e){toast(e.message)}})}
async function topup(btn){if(btn?.disabled||state?.configured?.meldapay===false)return toast('Pembayaran QRIS belum aktif yaa.');const amount=Number($('topupAmount').value);
if(!Number.isInteger(amount)||amount<5000||amount>1000000)return toast('Nominal Rp5.000 sampai Rp1.000.000 yaa.');
await guard('topup',btn,'Membuat QRIS...',async()=>{try{const r=await api('/api/topup',{method:'POST',body:JSON.stringify({amount})});
currentOrder=r.order;lastOrderSig='';renderOrder(true);startOrderPoll()}catch(e){toast(e.message)}})}
function orderStatusInfo(o){if(o.status==='paid')return{label:'Lunas',cls:'ok'};if(o.status==='expired')return{label:'Kedaluwarsa',cls:'bad'};
if(o.status==='failed'||o.status==='cancelled')return{label:'Gagal',cls:'bad'};return{label:'Menunggu pembayaran',cls:'warn'}}
function renderOrder(force){const box=$('qris');if(!box)return;if(!box)return;if(!currentOrder){box.innerHTML='';lastOrderSig='';return}
const o=currentOrder;if(o.status==='pending'&&o.expiredAt&&Date.parse(o.expiredAt)<=Date.now()){o.status='expired';stopOrderPoll()}const sig=[o.id,o.status,o.total,o.qrisImage,o.qrString,o.paymentLink].join('|');
if(!force&&sig===lastOrderSig&&box.innerHTML)return;lastOrderSig=sig;
const st=orderStatusInfo(o),img=safeUrl(o.qrisImage),link=safeHttps(o.paymentLink),pending=o.status==='pending';
box.innerHTML=`<div class="orderBox"><div class="row"><p style="font-weight:900;margin:0">Total bayar <b>${rp(o.total)}</b>${o.fee?`<br><span class="small muted">Saldo masuk ${rp(o.amount)} • fee ${rp(o.fee)}</span>`:''}</p><span class="badge ${st.cls}">${st.label}</span></div>
${o.expiredAt&&pending?`<p class="small muted" style="font-weight:800">QRIS berlaku sampai ${fmtDate(o.expiredAt)}</p>`:''}
${pending&&img?`<img class="qr" src="${esc(img)}" alt="QRIS" onerror="this.classList.add('hidden');document.getElementById('qrFallback').classList.remove('hidden')">`:''}
<div id="qrFallback" class="${pending&&img?'hidden':''}">
${pending&&link?`<div style="height:12px"></div><a class="bigBtn green" style="text-decoration:none" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Buka Halaman Pembayaran${arrowIcon}</a>`:''}
${pending&&o.qrString?`<label>Kode QRIS (salin kalau gambar tidak muncul)<input id="qrStringInput" readonly value="${esc(o.qrString)}"></label><div style="height:8px"></div><button class="btn ghost" data-action="copy-qr">Salin Kode QRIS</button>`:''}
${pending&&!img&&!link&&!o.qrString?'<p class="small" style="font-weight:900;color:#b42318">QRIS tidak tersedia dari pembayaran, buat QRIS baru yaa.</p>':''}
</div>
${o.status==='paid'?'<p style="font-weight:900;color:#067647">Pembayaran lunas, saldo sudah masuk.</p>':''}
${pending?`<div style="height:12px"></div><button class="bigBtn green" data-action="check-order" data-id="${esc(o.id)}">Cek Pembayaran</button><p class="small muted" style="text-align:center;font-weight:800">Status dicek otomatis, QRIS ini tetap tampil sampai lunas/kedaluwarsa.</p>`:''}
</div>`}
function stopOrderPoll(){if(orderPoll)clearInterval(orderPoll);orderPoll=null;orderPollCount=0}
function startOrderPoll(){stopOrderPoll();if(!currentOrder||currentOrder.status!=='pending')return;
orderPoll=setInterval(()=>{if(!currentOrder||currentOrder.status!=='pending')return stopOrderPoll();if(document.hidden)return;orderPollCount++;if(currentOrder.expiredAt&&Date.parse(currentOrder.expiredAt)<=Date.now()){currentOrder.status='expired';stopOrderPoll();renderOrder(true);return}if(orderPollCount>300)return stopOrderPoll();checkOrder(currentOrder.id,null,true)},6000)}
async function checkOrder(id,btn,quiet){if(orderChecking)return;orderChecking=true;
const run=async()=>{try{const r=await api('/api/topup/'+encodeURIComponent(id));currentOrder=r.order;
if(r.order.status==='paid'){stopOrderPoll();toast('Saldo masuk');await load()}
else{renderOrder(true);if(!quiet)toast(r.order.status==='pending'?'Belum dibayar':orderStatusInfo(r.order).label);
if(r.order.status!=='pending')stopOrderPoll()}}catch(e){if(!quiet)toast(e.message)}};
try{if(btn)await guard('check-order',btn,'Mengecek...',run);else await run()}finally{orderChecking=false}}

function panelIcon(name){const paths={server:'<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',cpu:'<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',ram:'<rect x="3" y="7" width="18" height="9" rx="2"/><path d="M7 7v9M11 7v9M15 7v9M6 20v-4M10 20v-4M14 20v-4M18 20v-4"/>',disk:'<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V12l2.5 2"/>',network:'<path d="M4 10a12 12 0 0 1 16 0M7 13.5a7.5 7.5 0 0 1 10 0M10 17a3.5 3.5 0 0 1 4 0"/><path d="M12 20h.01"/>',play:'<path d="m8 5 11 7-11 7z"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',restart:'<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>',kill:'<circle cx="12" cy="10" r="6"/><path d="M9 21v-5M15 21v-5M9.5 10h.01M14.5 10h.01M12 14v2"/>',console:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>',files:'<path d="M3 6h7l2 3h9v10H3z"/>',databases:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',schedules:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',users:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.5a3.5 3.5 0 0 1 0 6M18 15.4c2 .7 3 2.2 3 4.6"/>',backups:'<path d="M4 8h16v12H4zM4 8l2-4h12l2 4M9 13h6"/>',startup:'<path d="M5 15c-1.5 1.2-2 5-2 5s3.8-.5 5-2M14 4c3-2 7-2 7-2s0 4-2 7l-7 7-5-5z"/><circle cx="15" cy="9" r="2"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.5 4.5l2 2M17.5 17.5l2 2M19.5 4.5l-2 2M6.5 17.5l-2 2"/>',back:'<path d="m15 5-7 7 7 7"/>',refresh:'<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>',download:'<path d="M12 3v12m0 0 5-5m-5 5-5-5M4 21h16"/>',expand:'<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',send:'<path d="m21 3-9 9M21 3l-6 18-3-8-8-3z"/>',globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z"/>',code:'<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',pulse:'<path d="M3 12h4l2-6 4 12 2-6h6"/>'};
return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]||paths.server}</svg>`}
function fmtUptime(ms){const m=Math.floor(Number(ms||0)/60000);if(m<1)return 'Baru mulai';if(m<60)return m+' menit';const h=Math.floor(m/60);if(h<24)return h+' jam '+(m%60)+' menit';return Math.floor(h/24)+' hari '+(h%24)+' jam'}
function pctOf(value,total){const v=Number(value||0),t=Number(total||0);return t>0?Math.max(0,Math.min(100,v/t*100)):0}
function resourceGridHtml(s){const ramLimit=Number(s.ram||0)*1048576,diskLimit=Number(s.disk||0)*1048576;
return `<div class="resourceGrid" id="resourceGrid">
<div class="resourceCard"><div class="resourceHead"><span class="resourceIcon yellow">${panelIcon('cpu')}</span><span class="resourceName">CPU</span><span class="resourceLimit">Limit ${esc(s.cpu||0)}%</span></div><div class="resourceValue" id="resCpu">0.0%</div><div class="meter"><i class="yellow" id="resCpuBar"></i></div><div class="resourceFoot" id="resCpuFoot">Menunggu data realtime</div></div>
<div class="resourceCard"><div class="resourceHead"><span class="resourceIcon pink">${panelIcon('ram')}</span><span class="resourceName">RAM</span><span class="resourceLimit">${fmtBytes(ramLimit)}</span></div><div class="resourceValue" id="resRam">0 B</div><div class="meter"><i class="pink" id="resRamBar"></i></div><div class="resourceFoot" id="resRamFoot">Menunggu data realtime</div></div>
<div class="resourceCard"><div class="resourceHead"><span class="resourceIcon blue">${panelIcon('disk')}</span><span class="resourceName">Disk</span><span class="resourceLimit">${fmtBytes(diskLimit)}</span></div><div class="resourceValue" id="resDisk">0 B</div><div class="meter"><i class="blue" id="resDiskBar"></i></div><div class="resourceFoot" id="resDiskFoot">Menunggu data realtime</div></div>
<div class="resourceCard"><div class="resourceHead"><span class="resourceIcon green">${panelIcon('network')}</span><span class="resourceName">Network</span><span class="resourceLimit" id="resUptime">Uptime -</span></div><div class="resourceValue" id="resNet">0 B</div><svg class="netSpark" viewBox="0 0 160 28" preserveAspectRatio="none" aria-hidden="true"><path d="M0 23 L18 18 L34 21 L50 10 L66 16 L82 7 L98 14 L114 9 L130 17 L146 11 L160 15 L160 28 L0 28Z" fill="#bfe1ff"/><path d="M0 23 L18 18 L34 21 L50 10 L66 16 L82 7 L98 14 L114 9 L130 17 L146 11 L160 15" fill="none" stroke="#1477e6" stroke-width="2.5"/></svg><div class="resourceFoot" id="resNetFoot">Masuk 0 B • Keluar 0 B</div></div>
<p class="resourceNote hidden" id="resource"></p></div>`}
function updateResourceGrid(res,currentState){const s=state?.servers.find(x=>x.id===detailState?.id);if(!s||!$('resourceGrid'))return;
const cpu=Number(res?.cpu_absolute||0),ram=Number(res?.memory_bytes||0),disk=Number(res?.disk_bytes||0),rx=Number(res?.network_rx_bytes??res?.network?.rx_bytes??0),tx=Number(res?.network_tx_bytes??res?.network?.tx_bytes??0);
const cpuPct=pctOf(cpu,s.cpu),ramLimit=Number(s.ram||0)*1048576,diskLimit=Number(s.disk||0)*1048576,ramPct=pctOf(ram,ramLimit),diskPct=pctOf(disk,diskLimit);
const stateLabel={running:'Online',offline:'Berhenti',starting:'Menyalakan',stopping:'Mematikan',installing:'Menginstall'}[currentState]||currentState||'Online';
const live=$('dLiveStatus');if(live){live.className='liveBadge '+(currentState==='running'?'':currentState==='offline'?'bad':'warn');live.innerHTML='<i></i>'+esc(stateLabel)}
$('resCpu').innerHTML=cpu.toFixed(1)+'%<span class="resourcePct yellow">'+Math.round(cpuPct)+'% limit</span>';$('resCpuBar').style.width=cpuPct+'%';$('resCpuFoot').textContent='Limit CPU '+Number(s.cpu||0)+'% • '+stateLabel;
$('resRam').innerHTML=fmtBytes(ram)+' <small>/ '+fmtBytes(ramLimit)+'</small><span class="resourcePct">'+Math.round(ramPct)+'%</span>';$('resRamBar').style.width=ramPct+'%';$('resRamFoot').textContent=fmtBytes(Math.max(0,ramLimit-ram))+' tersisa';
$('resDisk').innerHTML=fmtBytes(disk)+' <small>/ '+fmtBytes(diskLimit)+'</small><span class="resourcePct blue">'+Math.round(diskPct)+'%</span>';$('resDiskBar').style.width=diskPct+'%';$('resDiskFoot').textContent=fmtBytes(Math.max(0,diskLimit-disk))+' tersisa';
$('resNet').innerHTML=fmtBytes(rx+tx)+' <small>total</small>';$('resNetFoot').textContent='Masuk '+fmtBytes(rx)+' • Keluar '+fmtBytes(tx);$('resUptime').textContent='Uptime '+fmtUptime(res?.uptime);
const note=$('resource');if(note){note.textContent='';note.classList.add('hidden')}}
function closeServerDetail(opts={}){closeConsole();detailState=null;if($('detail'))$('detail').innerHTML='';document.body.classList.remove('detailOpen');if(!opts.fromRoute)history.pushState({},'', '/panelserver');window.scrollTo(0,0)}
function detailMetaHtml(s){const st=statusInfo(s),port=serverPort(s);
return `<div class="serverBadges"><span class="liveBadge ${st.cls==='ok'?'':st.cls}" id="dLiveStatus"><i></i>${esc(st.label)}</span>${s.identifier?`<span class="badge">ID: ${esc(String(s.identifier).slice(0,8))}</span>`:''}</div>
<div class="serverChips">${serverAddress(s)?`<button class="serverChip blue" data-action="copy-address" data-address="${esc(serverAddress(s))}" aria-label="Copy alamat server">${panelIcon('globe')}${esc(serverAddress(s))}</button>`:''}<span class="serverChip yellow">${panelIcon('server')}${esc(s.packageName||s.packageId)}</span><span class="serverChip pink">${panelIcon('code')}${runtimeLabel(s.runtime)}</span><span class="serverChip white">${billingLabel(s.billing)}</span></div>
<p class="serverExpiry" id="dExpiry">Sampai ${fmtDate(s.expiresAt)}${remainingText(s)?' • '+esc(remainingText(s)):''}${s.nextChargeAt&&s.billing==='hourly'?'<br>Potongan berikutnya '+fmtDate(s.nextChargeAt):''}</p>`}
function updateDetailMeta(){if(detailState?.type==='buy'&&state){const p=state.packages.find(x=>x.id===detailState.packageId);const price=detailState.billing==='trial'?0:detailState.billing==='monthly'?p?.monthly:p?.hourly;const btn=document.querySelector('[data-action="confirm-buy"]');if(btn)btn.disabled=price>state.user.balance;const bal=$('buyBalance');if(bal)bal.textContent='Saldo kamu '+rp(state.user.balance)+(price?' • harga '+rp(price):'');return}
if(!detailState||detailState.type!=='server'||!state)return;
const s=state.servers.find(x=>x.id===detailState.id);
if(!s){closeConsole();detailState=null;$('detail').innerHTML='';document.body.classList.remove('detailOpen');return}
const meta=$('dMeta');if(meta)meta.innerHTML=detailMetaHtml(s);if($('dTitle'))$('dTitle').textContent=s.name;if($('deleteName'))$('deleteName').textContent=s.name;if($('setName')&&document.activeElement!==$('setName'))$('setName').value=s.name}
function openServer(id,opts={}){if(!opts.fromRoute&&location.pathname!=='/panelserver/'+id)history.pushState({},'', '/panelserver/'+encodeURIComponent(id));const s=state.servers.find(x=>x.id===id);if(!s)return toast('Server tidak ditemukan, muat ulang yaa.');
if(consoleServerId!==id)closeConsole();
detailState={type:'server',id};currentDir='/';filesServerId=id;renewArmedUntil=0;
const p={...(state.packages.find(x=>x.id===s.packageId)||{}),...(s.monthly!=null?{monthly:s.monthly}:{}) ,...(s.hourly!=null?{hourly:s.hourly}:{})};
const renewDefault=s.billing==='hourly'?'hourly':'monthly';
document.body.classList.add('detailOpen');
$('detail').innerHTML=`<article class="serverDetail"><section class="serverHero"><div class="serverHeroTop"><span class="serverHeroIcon">${panelIcon('server')}</span><div class="serverHeroMain"><h2 id="dTitle">${esc(s.name)}</h2></div><div class="detailTopActions"><button class="squareBtn" data-action="close-server" aria-label="Kembali ke daftar server">${panelIcon('back')}</button></div></div><div id="dMeta">${detailMetaHtml(s)}</div></section>
${resourceGridHtml(s)}
<div class="powerGrid"><button class="powerBtn start" data-action="power" data-signal="start">${panelIcon('play')}Start</button><button class="powerBtn stop" data-action="power" data-signal="stop">${panelIcon('stop')}Stop</button><button class="powerBtn restart" data-action="power" data-signal="restart">${panelIcon('restart')}Restart</button></div>
<div class="panelTabs" id="panelTabs" role="tablist">${['console','files','databases','schedules','users','backups','network','startup','settings'].map((t,i)=>`<button role="tab" aria-selected="${i===0}" data-action="panel-tab" data-tab="${t}" class="${i===0?'active':''}">${panelIcon(t)}${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div>
<div data-tabpanel="console"><section class="consoleCard"><div class="consoleHead"><h2>${panelIcon('pulse')}Console</h2><span class="realtimePill"><span id="consoleDot" class="dot warn"></span><span id="consoleStatus">Menghubungkan...</span></span><button class="squareBtn" data-action="console-download" aria-label="Download log console">${panelIcon('download')}</button><button class="squareBtn" data-action="console-full" aria-label="Console layar penuh">${panelIcon('expand')}</button></div><div id="console" class="console">Menghubungkan...</div><div class="consoleReconnectRow"><button class="btn ghost smallBtn hidden" id="consoleReconnect" data-action="console-reconnect">Sambungkan Lagi</button></div></section>
<div class="commandRow"><label class="commandBox"><span>${panelIcon('console')}</span><input id="command" placeholder="Ketik command lalu Enter" autocomplete="off" aria-label="Command console"></label><button class="commandSend" data-action="send-command">${panelIcon('send')}Kirim</button></div>
</div><div data-tabpanel="files" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Files</h2><div id="crumb" class="crumb"></div><div id="files">Memuat...</div>
<div class="uploadBox"><label class="uploadPick" for="upload"><span class="uploadPickBtn">${folderIcon} Pilih File</span><span class="uploadName" id="uploadName">Belum ada file dipilih</span></label><input class="uploadInput" id="upload" type="file"><p class="small muted" style="margin:9px 2px 0;font-weight:800">Upload project/file ke folder ini, maksimal 25MB.</p><div id="uploadProgress" class="hidden"><div class="progressWrap"><div id="uploadBar" class="progressBar"></div></div><p class="small" style="font-weight:900" id="uploadText">0%</p></div>
<div class="uploadRow"><button class="bigBtn yellow" data-action="upload">${uploadIcon} Upload</button><button class="btn danger hidden" id="uploadCancel" data-action="upload-cancel">Batal</button></div></div>
</div><div data-tabpanel="databases" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Databases</h2><div id="tabDatabases">Memuat...</div><label>Nama database<input id="dbName" placeholder="nama_database"></label><div style="height:8px"></div><button class="bigBtn green" data-action="db-create">Buat Database</button></div>
<div data-tabpanel="schedules" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Schedules</h2><div id="tabSchedules">Memuat...</div><label>Nama schedule<input id="schName" placeholder="Restart harian"></label><div class="cronGrid"><label>Menit<input id="schMinute" type="text" inputmode="numeric" autocomplete="off" value="0" placeholder="0 atau */5"></label><label>Jam<input id="schHour" type="text" inputmode="numeric" autocomplete="off" value="0" placeholder="0-23 atau *"></label></div><p class="small muted" style="font-weight:800;margin:4px 0 0">Contoh restart jam 12 malam: Menit 0, Jam 0.</p><div class="field"><span class="fieldLabel">Aksi</span>${customSelect('schAction',[['restart','Restart server'],['start','Start server'],['stop','Stop server'],['command','Kirim command'],['backup','Buat backup']],'restart')}</div><label id="schPayloadWrap" class="hidden">Command<input id="schPayload" placeholder="Command console"></label><div style="height:8px"></div><button class="bigBtn green" data-action="sch-create">Buat Schedule</button></div>
<div data-tabpanel="users" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Users</h2><div id="tabUsers">Memuat...</div><label>Email subuser<input id="subEmail" type="email" placeholder="email teman"></label><div style="height:8px"></div><button class="bigBtn green" data-action="sub-create">Tambah User</button></div>
<div data-tabpanel="backups" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Backups</h2><div id="tabBackups">Memuat...</div><label>Nama backup<input id="bakName" placeholder="Backup saya"></label><div style="height:8px"></div><button class="bigBtn green" data-action="bak-create">Buat Backup</button></div>
<div data-tabpanel="network" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Network</h2><div id="tabNetwork">Memuat...</div><button class="bigBtn green" data-action="net-create">Tambah Allocation</button></div>
<div data-tabpanel="startup" class="hidden tabCard"><div id="startup"></div>
</div><div data-tabpanel="settings" class="hidden tabCard"><h2 class="sectionTitle" style="font-size:23px">Settings</h2><label>Nama server<input id="setName" value="${esc(s.name)}"></label><div style="height:8px"></div><button class="bigBtn blue" data-action="set-rename">Simpan Nama</button><div style="height:10px"></div><button class="bigBtn white" data-action="set-reinstall" style="color:#b42318">Reinstall Server</button><h2 class="sectionTitle" style="font-size:23px">Perpanjang Server</h2><div class="field"><span class="fieldLabel">Pilihan perpanjangan</span>${customSelect('renewBilling',[['monthly','1 bulan • '+rp(p.monthly)],['hourly','1 jam • '+rp(p.hourly)]],renewDefault)}</div>
<p class="small muted" style="font-weight:800">Saldo kamu ${rp(state.user.balance)}. Perpanjangan dipotong dari saldo.</p><div style="height:8px"></div><button class="bigBtn green" data-action="renew">Perpanjang${arrowIcon}</button>
<div class="dangerZone"><h2 class="sectionTitle" style="font-size:23px;margin-top:0;color:#b42318">Hapus Server</h2><p class="small" style="font-weight:800">Server dan semua file di dalamnya dihapus permanen, tidak bisa dikembalikan.</p><button class="bigBtn white" data-action="delete-ask" style="color:#b42318">Hapus Server</button>
<div id="deleteConfirm" class="hidden"><p style="font-weight:900;color:#b42318">Yakin hapus <span id="deleteName">${esc(s.name)}</span>?</p><div class="choiceRow"><button class="btn danger" data-action="delete-confirm">Ya, Hapus Permanen</button><button class="btn ghost" data-action="delete-cancel">Batal</button></div></div></div></div>
</article>`;
window.scrollTo({top:0,behavior:'smooth'});$('detail').scrollIntoView({behavior:'smooth',block:'start'});
loadResources(id);loadAllocation(id);loadFiles(id,'/');loadStartup(id);connectConsole(id)}
async function loadAllocation(id){try{const r=await api(`/api/servers/${encodeURIComponent(id)}/network`);if(detailState?.id!==id)return;const primary=(r.allocations||[]).find(a=>a.is_default)||(r.allocations||[])[0];const s=state?.servers.find(x=>x.id===id);if(s&&primary){s.allocationPort=primary.port;s.allocationAddress=primary.address;updateDetailMeta();loadResources(id)}}catch{}}
async function loadResources(id){const seq=++resourceSeq;try{const r=await api(`/api/servers/${encodeURIComponent(id)}/resources`);
const res=r.resources||{};if(seq!==resourceSeq||detailState?.id!==id||!$('resourceGrid'))return r.current_state;
updateResourceGrid(res,r.current_state);return r.current_state}catch(e){if(detailState?.id===id&&$('resource')){const note=$('resource');note.textContent=e.message;note.classList.remove('hidden')}return null}}
function versionLabel(item){const image=String(item?.image||item||'');const tag=image.split(':').pop()||image;const m=tag.match(/^(nodejs|node|python|golang|go)[_-]?([0-9]+(?:\.[0-9]+)?)$/i);
if(m)return ({nodejs:'Node.js',node:'Node.js',python:'Python',golang:'Go',go:'Go'})[m[1].toLowerCase()]+' '+m[2];
const label=String(item?.label||'');return label&&label!==image?label:tag}
function renderVersionDrop(){const cur=startupImages.find(x=>x.image===startupImage)||{image:startupImage,label:startupImage};
return `<label>Versi Runtime</label><div class="versionDrop"><button class="versionBtn" data-action="startup-image-toggle" aria-expanded="${startupMenuOpen}"><span>${esc(versionLabel(cur))}<small>${esc(startupImage||'-')}</small></span><span class="chev ${startupMenuOpen?'open':''}">${chevIcon}</span></button>${startupMenuOpen?`<div class="versionMenu">${startupImages.map(x=>`<button data-action="startup-image-pick" data-image="${esc(x.image)}" class="${x.image===startupImage?'active':''}"><span>${esc(versionLabel(x))}<small>${esc(x.image)}</small></span>${x.image===startupImage?'<span class="check">'+checkIcon+'</span>':''}</button>`).join('')}</div>`:''}</div><div style="height:10px"></div><button class="bigBtn yellow" data-action="startup-image-save">Simpan Versi</button><p class="small muted" style="font-weight:800">Versi berlaku setelah server di-restart.</p>`}
function loadStartupKeep(id){const w=$('versionDropWrap');if(w)w.innerHTML=renderVersionDrop()}
async function loadStartup(id){const seq=++startupSeq;try{const r=await api(`/api/servers/${encodeURIComponent(id)}/startup`);
if(seq!==startupSeq||detailState?.id!==id||!$('startup'))return;
startupImages=r.dockerImages||[];startupImage=r.dockerImage||startupImages[0]?.image||'';startupMenuOpen=false;startupInvocation=r.invocation||'';
$('startup').innerHTML=`<h2 class="sectionTitle" style="font-size:23px">Startup</h2><div id="versionDropWrap">${renderVersionDrop()}</div><label>Startup Command</label><div class="startupCodeBox"><div class="startupCodeHead"><span class="startupDots"><i></i><i></i><i></i></span><span>STARTUP COMMAND</span><button class="startupCopyBtn" data-action="copy-startup" ${r.invocation?'':'disabled'}>Copy</button></div><pre class="startupCode">${esc(r.invocation||'-')}</pre></div>`+(r.variables||[]).map(v=>v.editable&&v.value!=='••••••'?`<label>${esc(v.env)}<input data-startup-var="${esc(v.env)}" value="${esc(v.value??'')}"></label><div style="height:6px"></div><button class="btn ghost smallBtn" data-action="startup-save" data-key="${esc(v.env)}">Simpan ${esc(v.env)}</button>`: `<div class="txRow small"><span>${esc(v.env)}</span><b style="word-break:break-all;text-align:right">${esc(v.value)}</b></div>`).join('')}
catch(e){if(seq===startupSeq&&detailState?.id===id&&$('startup'))$('startup').innerHTML=`<h2 class="sectionTitle" style="font-size:23px">Startup</h2><p style="font-weight:900;color:#b42318">${esc(e.message)}</p><button class="btn ghost" data-action="startup-retry">Coba Lagi</button>`}} 
function parentDir(dir){if(dir==='/')return '/';const parts=dir.split('/').filter(Boolean);parts.pop();return '/'+parts.join('/')}
function renderCrumb(){const el=$('crumb');if(!el)return;const parts=currentDir.split('/').filter(Boolean);let acc='';
el.innerHTML=`<button class="btn ghost smallBtn" data-action="file-dir" data-dir="/">/</button>`+parts.map(part=>{acc+='/'+part;return `<span class="muted">/</span><button class="btn ghost smallBtn" data-action="file-dir" data-dir="${esc(acc)}">${esc(part)}</button>`}).join('')
+(currentDir!=='/'?` <button class="btn smallBtn" data-action="file-up">Naik</button>`:'')}
async function loadFiles(id,dir){const seq=++filesSeq;const targetDir=dir||'/';if(targetDir!==currentDir||filesServerId!==id)fileMenuIndex=-1;filesServerId=id;currentDir=targetDir;renderCrumb();
const box=$('files');if(box)box.innerHTML='<p class="muted" style="font-weight:800">Memuat file...</p>';
try{const r=await api(`/api/servers/${encodeURIComponent(id)}/files?directory=${encodeURIComponent(targetDir)}`);
if(seq!==filesSeq||detailState?.id!==id||filesServerId!==id||currentDir!==targetDir)return;
currentFiles=[...(r.files||[])].sort((a,b)=>(a.is_file===b.is_file?String(a.name).localeCompare(String(b.name)):a.is_file?1:-1));
renderFilesList()}
catch(e){if(seq===filesSeq&&detailState?.id===id&&$('files'))$('files').innerHTML=`<p style="font-weight:900;color:#b42318">${esc(e.message)}</p><button class="btn ghost" data-action="files-retry">Coba Lagi</button>`}}
function renderFilesList(){if(!$('files'))return;
if(!currentFiles.length){$('files').innerHTML='<p class="muted" style="font-weight:800">Folder kosong.</p><div id="fileEditor"></div>';return}
$('files').innerHTML=currentFiles.map((f,i)=>{const archive=f.is_file&&/\.(zip|tar\.gz|tgz|tar)$/i.test(f.name);
const textFile=f.is_file&&/\.(txt|js|json|md|html|css|py|go|yml|yaml|toml|ini|cfg|env|sh|xml|csv|log)$/i.test(f.name);
const nameHtml=f.is_file?`<span class="fileName">${fileIcon} <b>${esc(f.name)}</b></span>`:`<button class="folderBtn" data-action="file-open" data-index="${i}"><span class="fileName">${folderIcon} <b>${esc(f.name)}</b></span></button>`;
const menu=fileMenuIndex===i?`<div class="fileMenu">${archive?`<button data-action="extract" data-index="${i}">Unarchive</button>`:''}<button data-action="file-archive" data-index="${i}">Archive</button><button data-action="file-rename" data-index="${i}">Rename</button>${f.is_file?`<button data-action="file-download" data-index="${i}">Download</button>`:''}${textFile?`<button data-action="file-edit" data-index="${i}">Edit</button>`:''}<button class="danger" data-action="file-delete" data-index="${i}">Delete</button><span id="renameBox${i}"></span></div>`:'';
return `<div class="txRow"><span style="min-width:0;word-break:break-all">${nameHtml}${f.is_file&&f.size!=null?`<br><span class="small muted">${fmtBytes(f.size)}${f.modified_at?' • '+fmtDate(f.modified_at):''}</span>`:''}</span><button class="dotsBtn" data-action="file-menu" data-index="${i}" aria-label="Menu ${esc(f.name)}" aria-expanded="${fileMenuIndex===i}">${dotsIcon}</button></div>${menu}`}).join('')+'<div id="fileEditor"></div>'}
function setConsoleStatus(text,cls){const s=$('consoleStatus'),d=$('consoleDot');const label=String(text).replace('Terhubung realtime • server running','Realtime • Online').replace('Terhubung realtime • server berhenti','Realtime • Berhenti').replace('Terhubung realtime','Realtime');if(s){s.textContent=label;s.dataset.tooltip=text;s.setAttribute('aria-label',text)}if(d)d.className='dot '+(cls||'warn');
const rb=$('consoleReconnect');if(rb)rb.classList.toggle('hidden',cls!=='bad')}
function appendConsole(text){const el=$('console');if(!el)return;const clean=String(text??'').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g,'').replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g,'').replace(/\r/g,'');
const nearBottom=el.scrollHeight-el.scrollTop-el.clientHeight<80;
if(['Menghubungkan...','Server berhenti, tekan Start yaa.'].includes(el.textContent))el.textContent='';
el.textContent=(el.textContent+clean+'\n').slice(-30000);if(nearBottom)el.scrollTop=el.scrollHeight}
function closeConsole(){consoleManualClose=true;consoleGen++;clearTimeout(consoleTimer);consoleTimer=null;consoleRetry=0;
if(ws){ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;try{ws.close()}catch{}ws=null}consoleServerId=null}
function setStoppedConsole(){setConsoleStatus('Server berhenti','bad');const el=$('console');if(el&&(!el.textContent||el.textContent==='Menghubungkan...'||el.textContent.includes('Koneksi console ke Wings bermasalah')))el.textContent='Server berhenti, tekan Start yaa.'}
async function connectConsole(id){const gen=++consoleGen;consoleServerId=id;consoleManualClose=false;clearTimeout(consoleTimer);
if(ws){ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;try{ws.close()}catch{}ws=null}
if(!$('console'))return;setConsoleStatus('Menghubungkan...','warn');
const proto=location.protocol==='https:'?'wss:':'ws:';
const sock=new WebSocket(`${proto}//${location.host}/api/servers/${encodeURIComponent(id)}/console/ws`);ws=sock;
sock.onopen=()=>{if(gen===consoleGen)setConsoleStatus('Menghubungkan...','warn')};
sock.onmessage=e=>{if(gen!==consoleGen)return;let j;try{j=JSON.parse(e.data)}catch{return}
if(j.event==='auth success'){consoleRetry=0;setConsoleStatus('Terhubung realtime','ok');const el=$('console');if(el&&el.textContent.includes('Koneksi console ke Wings bermasalah'))el.textContent='Menghubungkan...'}
else if(j.event==='console output'||j.event==='install output'||j.event==='daemon message')appendConsole(j.args?.[0]||'');
else if(j.event==='status'){const st=j.args?.[0]||'';loadResources(id);
if(st==='offline'){setStoppedConsole();setConsoleStatus('Terhubung realtime • server berhenti','ok')}
else setConsoleStatus('Terhubung realtime • server '+st,'ok')}
else if(j.event==='stats'){try{const res=JSON.parse(j.args?.[0]||'{}');updateResourceGrid(res,res.state||'running')}catch{}}
else if(j.event==='daemon error'){setConsoleStatus('Console bermasalah','bad');appendConsole(j.args?.[0]||'Console error')}
else if(j.event==='jwt error')setConsoleStatus('Menghubungkan...','warn')};
sock.onerror=()=>{if(gen===consoleGen)setConsoleStatus('Koneksi console bermasalah...','warn')};
sock.onclose=async()=>{if(gen!==consoleGen||consoleManualClose||detailState?.id!==id)return;if(ws===sock)ws=null;
const stateNow=await loadResources(id);
if(gen!==consoleGen||consoleManualClose||detailState?.id!==id)return;
if(stateNow==='offline'){consoleRetry=0;setStoppedConsole();return}
if(consoleRetry>=8){setConsoleStatus('Console terputus.','bad');appendConsole('[Console terputus, tekan Sambungkan Lagi]');return}
consoleRetry++;const wait=Math.min(15000,1000*Math.pow(2,consoleRetry-1));
setConsoleStatus(`Terputus, mencoba lagi dalam ${Math.round(wait/1000)} detik (${consoleRetry}/8)...`,'warn');
consoleTimer=setTimeout(()=>{if(gen===consoleGen&&!consoleManualClose&&detailState?.id===id)connectConsole(id)},wait)}}

function showPanelTab(tab,id){if(tab==='files')loadFiles(id,currentDir);document.querySelectorAll('[data-tabpanel]').forEach(e=>e.classList.toggle('hidden',e.dataset.tabpanel!==tab));
document.querySelectorAll('#panelTabs button').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-selected',b.dataset.tab===tab)});
if(tab==='databases')loadTabList(id,'databases','tabDatabases',r=>(r.databases||[]).map(d=>`<div class="txRow"><span style="word-break:break-all"><b>${esc(d.name)}</b><br><span class="small muted">${esc(d.username)} • ${esc(d.host?.address||'')}:${esc(d.host?.port||'')}</span></span><span><button class="btn ghost" data-action="db-rotate" data-sub="${esc(d.id)}">Rotate Password</button> <button class="btn danger" data-action="db-delete" data-sub="${esc(d.id)}">Hapus</button></span></div>`).join('')||'<p class="muted" style="font-weight:800">Belum ada database.</p>');
else if(tab==='schedules')loadTabList(id,'schedules','tabSchedules',r=>(r.schedules||[]).map(x=>`<div class="txRow"><span><b>${esc(x.name)}</b><br><span class="small muted">${esc(x.cron?.minute)} ${esc(x.cron?.hour)} ${esc(x.cron?.day_of_month)} ${esc(x.cron?.month)} ${esc(x.cron?.day_of_week)} • ${x.is_active?'Aktif':'Nonaktif'}</span></span><span><button class="btn ghost" data-action="sch-run" data-sub="${esc(x.id)}">Jalankan</button> <button class="switchBtn ${x.is_active?'on':''}" role="switch" aria-checked="${Boolean(x.is_active)}" aria-label="Schedule ${esc(x.name)} ${x.is_active?'aktif':'nonaktif'}" data-action="sch-toggle" data-sub="${esc(x.id)}"><span class="switchTrack"><span class="switchKnob"></span></span><span>${x.is_active?'Aktif':'Nonaktif'}</span></button> <button class="btn danger" data-action="sch-delete" data-sub="${esc(x.id)}">Hapus</button></span></div>`).join('')||'<p class="muted" style="font-weight:800">Belum ada schedule.</p>');
else if(tab==='users')loadTabList(id,'users','tabUsers',r=>(r.users||[]).map(u=>`<div class="txRow"><span style="word-break:break-all"><b>${esc(u.username)}</b><br><span class="small muted">${esc(u.email)} • ${(u.permissions||[]).length} izin</span></span><button class="btn danger" data-action="sub-delete" data-sub="${esc(u.uuid)}">Hapus</button></div>`).join('')||'<p class="muted" style="font-weight:800">Belum ada subuser.</p>');
else if(tab==='backups')loadTabList(id,'backups','tabBackups',r=>(r.backups||[]).map(b=>`<div class="txRow"><span style="word-break:break-all"><b>${esc(b.name)}</b><br><span class="small muted">${fmtBytes(b.bytes)} • ${b.is_successful?'Selesai':'Proses/gagal'} • ${fmtDate(b.created_at)}</span></span><span><button class="btn ghost" data-action="bak-download" data-sub="${esc(b.uuid)}">Download</button> <button class="btn ghost" data-action="bak-restore" data-sub="${esc(b.uuid)}">Restore</button> <button class="btn danger" data-action="bak-delete" data-sub="${esc(b.uuid)}">Hapus</button></span></div>`).join('')||'<p class="muted" style="font-weight:800">Belum ada backup.</p>');
else if(tab==='network')loadTabList(id,'network','tabNetwork',r=>(r.allocations||[]).map(a=>{const address=a.address||('ReyCodeDGTL:'+a.port);return `<div class="txRow"><span style="min-width:0;word-break:break-all"><b>${esc(address)}</b>${a.is_default?' <span class="badge ok">Primary</span>':''}<br><span class="small muted">${esc(a.notes||'Alamat allocation Pterodactyl')}</span></span><span><button class="btn ghost" data-action="copy-address" data-address="${esc(address)}">Copy</button>${a.is_default?'':` <button class="btn ghost" data-action="net-primary" data-sub="${esc(a.id)}">Jadikan Primary</button> <button class="btn danger" data-action="net-delete" data-sub="${esc(a.id)}">Hapus</button>`}</span></div>`}).join('')||'<p class="muted" style="font-weight:800">Belum ada allocation.</p>')}
async function loadTabList(id,tab,boxId,render){const seq=++tabSeq;const box=$(boxId);if(!box)return;box.innerHTML='<p class="muted" style="font-weight:800">Memuat...</p>';
try{const r=await api(`/api/servers/${encodeURIComponent(id)}/${tab}`);if(seq===tabSeq&&detailState?.id===id&&$(boxId))$(boxId).innerHTML=render(r)}
catch(e){if(seq===tabSeq&&detailState?.id===id&&$(boxId))$(boxId).innerHTML=`<p style="font-weight:900;color:#b42318">${esc(e.message)}</p><button class="btn ghost" data-action="panel-tab" data-tab="${tab}">Coba Lagi</button>`}}
async function tabAction(id,btn,fn,tab){const key='tab-'+id+'-'+(btn?.dataset.action||tab||'x')+'-'+(btn?.dataset.sub||btn?.dataset.index||'');await guard(key,btn,'Memproses...',async()=>{try{await fn();toast('Berhasil');if(tab)showPanelTab(tab,id)}catch(e){toast(e.message)}})}
async function loadPanelCred(btn){await guard('panel-cred',btn,'Memuat...',async()=>{try{const r=await api('/api/panel-credentials');panelPasswordCache=r.password||'';
const key=r.clientKey||{ready:r.clientKeyReady,message:''};
const keyLabel=key.ready?`Siap ${key.keyHint||''} • satu key pribadi untuk semua server kamu`:'Belum siap • sementara satu key owner yang sama untuk semua aksi';
$('panelCred').innerHTML=`<div class="credBox"><p style="margin:0;font-weight:900">URL: <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a><br>Username: ${esc(r.username||r.email)}<br>Email: ${esc(r.email)}${r.password?`<br>Password: <span id="credPass">••••••••</span> <button class="btn ghost smallBtn" data-action="cred-show">Lihat</button>`:''}<br>Client Key: ${esc(keyLabel)}</p></div><div style="height:8px"></div><p class="small muted" style="font-weight:800">${esc(key.message||'')}</p>${r.creator||key.ready?'':`<button class="btn blue" data-action="panel-key-auto">Buat Client Key Otomatis Lagi</button><div style="height:8px"></div><p class="small muted" style="font-weight:800">Kalau reCAPTCHA panel tetap memblokir, buat key sekali di panel: Account → API Credentials, lalu tempel di sini. Key itu akan dipakai terus untuk semua server kamu. Jangan kirim key ke chat.</p><input id="panelClientKey" class="input" type="password" autocomplete="off" placeholder="ptlc_..."><div style="height:8px"></div><button class="btn ghost" data-action="panel-key-save">Simpan Client Key</button>`}<div style="height:8px"></div>${r.creator?'':'<button class="btn danger" data-action="panel-reset">Reset Password Panel</button>'}`}
catch(e){$('panelCred').innerHTML=`<p style="font-weight:900;color:#b42318">${esc(e.message)}</p>`;toast(e.message)}})}
async function power(id,signal,btn){const buttons=[...document.querySelectorAll('[data-action="power"]')];
await guard('power-'+id,btn,'...',async()=>{buttons.forEach(b=>b.disabled=true);
try{await api(`/api/servers/${encodeURIComponent(id)}/power`,{method:'POST',body:JSON.stringify({signal})});
toast({start:'Start terkirim',stop:'Stop terkirim',restart:'Restart terkirim',kill:'Kill terkirim'}[signal]||signal);
setTimeout(()=>loadResources(id),1800);if(signal==='start'||signal==='restart'){consoleRetry=0;setTimeout(()=>{if(detailState?.id===id)connectConsole(id)},1600)}}catch(e){toast(e.message)}finally{buttons.forEach(b=>{if(document.contains(b))b.disabled=false})}})}
async function sendCommand(id,btn){const input=$('command');const command=input?.value.trim();if(!command)return toast('Command kosong yaa.');
await guard('command-'+id,btn,'Mengirim...',async()=>{try{await api(`/api/servers/${encodeURIComponent(id)}/command`,{method:'POST',body:JSON.stringify({command})});input.value=''}catch(e){toast(e.message)}})}
function uploadFile(id,btn){const f=$('upload')?.files[0];const uploadDir=currentDir;if(!f)return toast('Pilih file dulu yaa.');if(f.size>25*1024*1024)return toast('File maksimal 25MB yaa.');
if(busyKeys.has('upload-'+id))return;busyKeys.add('upload-'+id);
const form=new FormData();form.append('file',f);
const xhr=new XMLHttpRequest();uploadXhr=xhr;
const old=btn?btn.innerHTML:'';if(btn){btn.disabled=true;btn.innerHTML='Mengupload...'}
$('upload').disabled=true;$('uploadProgress').classList.remove('hidden');$('uploadCancel').classList.remove('hidden');
$('uploadBar').style.width='0%';$('uploadText').textContent='0% • '+fmtBytes(f.size);
const done=()=>{busyKeys.delete('upload-'+id);uploadXhr=null;if(detailState?.id!==id)return;
if(btn&&document.contains(btn)){btn.disabled=false;btn.innerHTML=old}
if($('upload'))$('upload').disabled=false;if($('uploadCancel'))$('uploadCancel').classList.add('hidden')};
xhr.upload.onprogress=e=>{if(!e.lengthComputable||!$('uploadBar'))return;const pct=Math.round(e.loaded/e.total*100);
$('uploadBar').style.width=pct+'%';$('uploadText').textContent=pct>=100?'100% • Mengirim ke panel, tunggu yaa...':pct+'% • '+fmtBytes(e.loaded)+' / '+fmtBytes(e.total)};
xhr.onload=()=>{let j={};try{j=JSON.parse(xhr.responseText)}catch{}
done();if(detailState?.id!==id)return;if(xhr.status>=200&&xhr.status<300&&j.status!==false){toast('Upload selesai');if($('upload'))$('upload').value='';if($('uploadName'))$('uploadName').textContent='Belum ada file dipilih';
if($('uploadProgress'))$('uploadProgress').classList.add('hidden');loadFiles(id,uploadDir)}
else toast(j.message||('Upload gagal (HTTP '+xhr.status+')'))};
xhr.onerror=()=>{done();toast('Upload gagal, cek koneksi yaa.')};
xhr.onabort=()=>{done();toast('Upload dibatalkan');if($('uploadProgress'))$('uploadProgress').classList.add('hidden')};
xhr.open('POST',`/api/servers/${encodeURIComponent(id)}/upload?directory=${encodeURIComponent(uploadDir)}`);
xhr.send(form)}

function filePathOf(f){return (currentDir==='/'?'':currentDir)+'/'+f.name}
async function fileMenuAction(id,index,btn,kind){const f=currentFiles[index];const dir=currentDir;if(!f)return;
if(kind==='archive')return tabAction(id,btn,()=>api(`/api/servers/${encodeURIComponent(id)}/archive`,{method:'POST',body:JSON.stringify({file:f.name,root:dir})}),null).then(()=>{fileMenuIndex=-1;loadFiles(id,dir)});
if(kind==='delete'){if(!btn.dataset.armed){const ok=await comicConfirm({title:'Hapus file ini?',message:f.name+' akan dihapus permanen dari server.',confirmText:'Ya, Hapus',danger:true});if(!ok)return;btn.dataset.armed='1'}
return tabAction(id,btn,()=>api(`/api/servers/${encodeURIComponent(id)}/delete-file`,{method:'POST',body:JSON.stringify({file:f.name,root:dir})}),null).then(()=>{fileMenuIndex=-1;loadFiles(id,dir)})}
if(kind==='download')return tabAction(id,btn,async()=>{const r=await api(`/api/servers/${encodeURIComponent(id)}/download?file=${encodeURIComponent(filePathOf(f))}`);if(!safeHttps(r.url))throw new Error('Link download tidak tersedia.');window.open(safeHttps(r.url),'_blank','noopener')},null);
if(kind==='rename'){const box=$('renameBox'+index);if(box)box.innerHTML=`<input id="renameInput" value="${esc(f.name)}" style="margin-top:8px"><button data-action="file-rename-save" data-index="${index}">Simpan Nama</button>`;return}
if(kind==='rename-save'){const to=$('renameInput')?.value.trim();if(!to)return toast('Nama baru kosong yaa.');
return tabAction(id,btn,()=>api(`/api/servers/${encodeURIComponent(id)}/rename`,{method:'POST',body:JSON.stringify({from:f.name,to,root:dir})}),null).then(()=>{fileMenuIndex=-1;loadFiles(id,dir)})}
if(kind==='edit'){await guard('edit-'+id,btn,'Membuka...',async()=>{try{const r=await api(`/api/servers/${encodeURIComponent(id)}/file-content?file=${encodeURIComponent(filePathOf(f))}`);
editorPath=filePathOf(f);$('fileEditor').innerHTML=`<h3 style="font-weight:900">Edit ${esc(f.name)}</h3><textarea id="editorText" class="editorBox">${esc(r.content)}</textarea><div style="height:8px"></div><button class="bigBtn green" data-action="file-save">Simpan File</button>`;
$('fileEditor').scrollIntoView({behavior:'smooth'})}catch(e){toast(e.message)}});return}
if(kind==='save')return tabAction(id,btn,()=>api(`/api/servers/${encodeURIComponent(id)}/file-write`,{method:'POST',body:JSON.stringify({file:editorPath,content:$('editorText').value})}),null)}
async function extract(id,index,btn){const f=currentFiles[index];const dir=currentDir;if(!f)return;
await guard('extract-'+id+'-'+dir+'/'+f.name,btn,'Extract...',async()=>{
try{await api(`/api/servers/${encodeURIComponent(id)}/decompress`,{method:'POST',body:JSON.stringify({file:f.name,root:dir,directory:dir})});
toast('Unarchive selesai');fileMenuIndex=-1;await loadFiles(id,dir)}catch(e){toast(e.message)}})}
async function renewServer(id,btn){const s=state.servers.find(x=>x.id===id);const p={...(state.packages.find(x=>x.id===s?.packageId)||{}),...(s?.monthly!=null?{monthly:s.monthly}:{}) ,...(s?.hourly!=null?{hourly:s.hourly}:{})};
const bill=$('renewBilling')?.value||'monthly';const price=bill==='monthly'?p.monthly:p.hourly;
const okRenew=await comicConfirm({title:'Perpanjang server?',message:'Saldo kamu dipotong '+rp(price)+' untuk perpanjangan '+(bill==='monthly'?'1 bulan':'1 jam')+'.',confirmText:'Ya, Perpanjang'});if(!okRenew)return;
await guard('renew-'+id,btn,'Memperpanjang...',async()=>{try{await api(`/api/servers/${encodeURIComponent(id)}/renew`,{method:'POST',body:JSON.stringify({billing:bill})});
toast('Server diperpanjang');await load();loadResources(id)}catch(e){toast(e.status===404?'Fitur perpanjang belum tersedia di server.':e.message)}})}
async function deleteServer(id,btn){await guard('delete-'+id,btn,'Menghapus...',async()=>{
try{await api(`/api/servers/${encodeURIComponent(id)}`,{method:'DELETE'});
closeConsole();detailState=null;$('detail').innerHTML='';document.body.classList.remove('detailOpen');toast('Server dihapus');location.assign('/panelserver')}
catch(e){toast(e.status===404?'Fitur hapus belum tersedia di server.':e.message)}})}
async function loadOwner(force){if(ownerLoading||(ownerLoaded&&!force))return;ownerLoading=true;
const emailVal=$('ownerEmail')?.value||'',amountVal=$('ownerAmount')?.value||'5000',searchVal=$('ownerSearch')?.value||'',notifDraft={title:$('ownerNotifTitle')?.value||'',body:$('ownerNotifBody')?.value||'',target:$('ownerNotifTarget')?.value||'all'};
if(!ownerData)$('ownerBox').innerHTML='<article class="card"><b>Memuat data owner...</b></article>';
try{ownerData=await api('/api/owner');ownerLoaded=true;renderOwner(emailVal,amountVal,searchVal,notifDraft)}
catch(e){if(ownerData){toast(e.message);renderOwner(emailVal,amountVal,searchVal,notifDraft)}else $('ownerBox').innerHTML=`<article class="card"><b style="color:#b42318">${esc(e.message)}</b><div style="height:12px"></div><button class="bigBtn yellow" data-action="owner-refresh">Coba Lagi</button></article>`}
finally{ownerLoading=false}}
function renderOwner(emailVal,amountVal,searchVal,notifDraft){const r=ownerData;if(!r)return;notifDraft=notifDraft||{title:$('ownerNotifTitle')?.value||'',body:$('ownerNotifBody')?.value||'',target:$('ownerNotifTarget')?.value||'all'};
const q=String(searchVal||'').toLowerCase();
const users=(r.users||[]).filter(u=>!q||(u.name+' '+u.email).toLowerCase().includes(q));
const emailById={};(r.users||[]).forEach(u=>emailById[u.id]=u.email);
const active=(r.servers||[]).filter(s=>statusInfo(s).label==='Aktif').length;
const totalSaldo=(r.users||[]).reduce((a,u)=>a+Number(u.balance||0),0);
$('ownerBox').innerHTML=`
<article class="card"><div class="row"><h2 class="sectionTitle" style="margin:0;font-size:24px">Ringkasan</h2><button class="btn ghost" data-action="owner-refresh">Refresh</button></div>
<div class="statGrid"><div><b>${(r.users||[]).length}</b><span>User</span></div><div><b>${(r.servers||[]).length}</b><span>Server</span></div><div><b>${active}</b><span>Server aktif</span></div><div><b>${rp(totalSaldo)}</b><span>Total saldo user</span></div></div>
${r.configured?`<p class="small muted" style="font-weight:800">Pterodactyl ${r.configured.pteroUrl&&r.configured.pteroClientKey?'terhubung':'belum lengkap'} • MeldaPay ${r.configured.meldapay?'aktif':'belum aktif'}${'google' in r.configured?' • Google '+(r.configured.google?'aktif':'belum aktif'):''}</p>`:''}</article>
<article class="card notifOwnerCard"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">Buat Notifikasi</h2><p class="small muted" style="font-weight:800">Kirim pengumuman ke semua user atau satu user tertentu. Badge lonceng user akan muncul sampai dibaca.</p><label>Judul<input id="ownerNotifTitle" maxlength="100" value="${esc(notifDraft.title||'')}" placeholder="Contoh: Maintenance malam ini"></label><div class="field"><span class="fieldLabel">Kirim ke</span>${customSelect('ownerNotifTarget',[['all','Semua user','Semua akun termasuk creator'],...(r.users||[]).map(u=>[u.id,u.name,u.email])],notifDraft.target||'all')}</div><label>Isi notifikasi<textarea id="ownerNotifBody" maxlength="1000" rows="4" placeholder="Tulis isi pengumuman untuk user...">${esc(notifDraft.body||'')}</textarea></label><button class="bigBtn pink" data-action="owner-notif-send">Kirim Notifikasi${arrowIcon}</button><h3 class="notifListTitle">Notifikasi Terkirim</h3>${(r.notifications||[]).length?r.notifications.map(n=>`<div class="notifRow ownerNotifRow"><span class="notifIcon">${bellIcon}</span><span class="notifText"><b>${esc(n.title)}</b><span class="badge ${n.readCount?'ok':'warn'}">${n.readCount}/${n.recipients} dibaca</span><br><span>${esc(n.body)}</span><br><span class="small muted">${esc(n.targetLabel|| (n.target==='all'?'Semua user':'User tertentu'))} • ${fmtDate(n.createdAt)}</span></span><button class="btn ghost smallBtn dangerText" data-action="owner-notif-delete" data-id="${esc(n.announcementId||n.id)}">Hapus</button></div>`).join(''):'<p class="muted" style="font-weight:800">Belum ada notifikasi terkirim.</p>'}</article>
<article class="card"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">Tambah / Kurangi Saldo</h2><label>Email<input id="ownerEmail" type="email" value="${esc(emailVal||'')}" placeholder="email user"></label><div class="field"><span class="fieldLabel">Nominal (minus untuk mengurangi)</span><div class="stepper"><button type="button" class="stepBtn" data-action="amount-step" data-target="ownerAmount" data-step="-1000" aria-label="Kurangi nominal">−</button><input id="ownerAmount" type="text" inputmode="numeric" autocomplete="off" value="${esc(amountVal||'5000')}"><button type="button" class="stepBtn" data-action="amount-step" data-target="ownerAmount" data-step="1000" aria-label="Tambah nominal">+</button></div></div><div style="height:12px"></div><button class="bigBtn yellow" data-action="owner-balance">Simpan Saldo</button></article>
<article class="card"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">User</h2><label>Cari user<input id="ownerSearch" value="${esc(searchVal||'')}" placeholder="Nama atau email"></label>
${users.length?users.map(u=>`<div class="txRow ownerUserRow"><div class="ownerUserTop"><span class="ownerUserMain"><span class="ownerUserName"><b>${esc(u.name)}</b><span class="badge">${esc(u.role)}</span>${u.trialUsed?'<span class="badge warn">Trial dipakai</span>':''}</span><span class="small muted ownerUserEmail">${esc(u.email)}</span></span><b class="ownerUserBalance">${rp(u.balance)}</b></div><div class="ownerUserActions"><button class="btn ghost smallBtn" data-action="owner-user-detail" data-id="${esc(u.id)}">Detail</button><button class="btn ghost smallBtn" data-action="owner-user-notif" data-id="${esc(u.id)}">Notif</button><button class="btn ghost smallBtn" data-action="owner-pick" data-email="${esc(u.email)}">Saldo</button>${u.id!==state.user.id&&u.role!=='creator'?`<button class="btn ghost smallBtn dangerText" data-action="owner-user-delete" data-id="${esc(u.id)}" data-name="${esc(u.name)}">Hapus</button>`:''}</div></div>`).join(''):'<p class="muted" style="font-weight:800">User tidak ditemukan.</p>'}</article>
<article class="card"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">Server</h2>
${(r.servers||[]).length?r.servers.map(s=>{const st=statusInfo(s),port=serverPort(s);
return `<div class="txRow ownerServerRow"><span class="ownerServerMain"><b>${esc(s.name)}</b><br><span class="small muted">${esc(emailById[s.userId]||s.userId||'')} • ${esc(s.packageName||s.packageId)} • ${billingLabel(s.billing)}${port?' • Port '+esc(port):''}<br>Sampai ${fmtDate(s.expiresAt)}</span></span><span class="badge statusPill ${st.cls}">${esc(st.label)}</span></div>`}).join(''):'<p class="muted" style="font-weight:800">Belum ada server.</p>'}</article>
<article class="card"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">Order QRIS Terakhir</h2>
${(r.orders||[]).length?r.orders.slice(0,20).map(o=>`<div class="txRow"><span><b>${rp(o.amount)}</b> • ${esc(o.status)}<br><span class="small muted">${esc(emailById[o.userId]||'')} • ${fmtDate(o.createdAt)}</span></span><b>${rp(o.total)}</b></div>`).join(''):'<p class="muted" style="font-weight:800">Belum ada order.</p>'}</article>
<article class="card"><h2 class="sectionTitle" style="margin-top:0;font-size:24px">Transaksi Terakhir</h2>
${(r.transactions||[]).length?r.transactions.slice(0,20).map(t=>`<div class="txRow"><span><b>${esc(t.note)}</b><br><span class="small muted">${esc(emailById[t.userId]||'')} • ${fmtDate(t.createdAt)}</span></span><b>${t.amount>0?'+':''}${rp(t.amount)}</b></div>`).join(''):'<p class="muted" style="font-weight:800">Belum ada transaksi.</p>'}</article>`;
const search=$('ownerSearch');if(search){if(document.activeElement?.id==='ownerSearch'){search.focus();search.setSelectionRange(search.value.length,search.value.length)}search.oninput=()=>renderOwner($('ownerEmail')?.value||'', $('ownerAmount')?.value||'5000', search.value)}}

const bellIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 21h4"/></svg>`;
function renderNotifBadge(){const b=$('notifBadge');if(!b)return;b.textContent=unreadNotifications>99?'99+':String(unreadNotifications);b.classList.toggle('hidden',!unreadNotifications);document.querySelector('.bellBtn')?.setAttribute('aria-label',unreadNotifications?unreadNotifications+' notifikasi belum dibaca':'Notifikasi')}

let dlPlatform='tiktok',dlFormat='all',dlResult=null,dlShowAll=false;
const dlPlatformMeta={
tiktok:{name:'TikTok',hint:'Tempel link video atau foto TikTok publik.',placeholder:'https://vt.tiktok.com/...',icon:'<span class="dlBrand tiktok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 3c.4 2.3 1.8 3.8 4.4 4v3c-1.7 0-3.2-.5-4.4-1.4v6.2A5.8 5.8 0 1 1 10.8 9c.3 0 .7 0 1 .1v3.2a2.7 2.7 0 1 0 1.8 2.5V3h3z"/></svg></span>'},
instagram:{name:'Instagram',hint:'Tempel link post, reel, atau TV Instagram publik.',placeholder:'https://www.instagram.com/reel/...',icon:'<span class="dlBrand instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2"/></svg></span>'},
youtube:{name:'YouTube',hint:'Tempel link YouTube publik maksimal 15 menit.',placeholder:'https://youtu.be/...',icon:'<span class="dlBrand youtube"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/></svg></span>'},
spotify:{name:'Spotify',hint:'Tempel link track Spotify atau tulis judul lagunya.',placeholder:'Link track Spotify / judul lagu...',icon:'<span class="dlBrand spotify"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 9.2c3-1 6.7-.7 9.3.8M8 12.2c2.5-.8 5.5-.5 7.7.7M8.5 15c2-.6 4.3-.4 6 .6"/></svg></span>'}
};
function dlCompact(n){n=Number(n||0);if(!n)return '';if(n>=1000000)return (n/1000000).toFixed(n>=10000000?0:1).replace('.0','')+'M';if(n>=1000)return (n/1000).toFixed(n>=100000?0:1).replace('.0','')+'K';return String(n)}
function dlMediaUrl(u){const s=String(u||'').trim();return /^https?:\/\//i.test(s)?s:''}
function dlProxyUrl(item,kind,index=0,download=false){return item?.id?'/api/downloader/'+encodeURIComponent(item.id)+'/stream?kind='+kind+(kind==='image'?'&i='+index:'')+(download?'&download=1':''):''}
function dlBrandMini(platform){return `<span class="dlBrandMini ${platform||'tiktok'}">${(dlPlatformMeta[platform]||dlPlatformMeta.tiktok).icon.replace('dlBrand ','')}</span>`}
function renderDownloader(){
if(routeName!=='downloader'||!state)return;
const configured=Boolean(state.configured?.downloader);
setHtml('downloaderConfig',configured?'':'<div class="dlConfigWarn"><b>Downloader belum aktif</b><span>Owner isi <code>REYCODE_API_KEY</code> di panel <code>.env</code> ReyCode Cloud, lalu restart server. API key tidak ditampilkan di website.</span></div>');
const submit=$('dlSubmit');if(submit)submit.disabled=!configured;
setHtml('dlPlatforms',Object.entries(dlPlatformMeta).map(([key,meta])=>`<button type="button" role="tab" aria-selected="${key===dlPlatform}" class="dlPlatform ${key===dlPlatform?'active':''}" data-action="dl-platform" data-platform="${key}">${meta.icon}<b>${meta.name}</b><span class="dlDots"><i></i><i></i><i></i></span></button>`).join(''));
if(!$('dlFormat'))setHtml('dlFormatBox',customSelect('dlFormat',[['all','Semua format','Video + MP3 bila ada'],['video','Video saja','MP4 / media video'],['audio','MP3 saja','Audio saja']],dlFormat));
const input=$('dlUrl');if(input)input.placeholder=dlPlatformMeta[dlPlatform].placeholder;
setText('dlHint',configured?dlPlatformMeta[dlPlatform].hint:'Menunggu owner mengisi REYCODE_API_KEY di panel .env.');
renderDownloadResult();renderDownloadHistory();
}
function dlActionButtons(item){
const video=dlMediaUrl(item.videoUrl),audio=dlMediaUrl(item.audioUrl),images=(item.imageUrls||[]).map(dlMediaUrl).filter(Boolean),meta=dlPlatformMeta[item.platform]||dlPlatformMeta.tiktok;
return `<div class="dlActions">
${video?`<a class="dlActionBtn blue" href="${esc(dlProxyUrl(item,'video',0,true))}"><span class="dlActionIcon dlBrandAction">${meta.icon}</span><span><b>Video</b><small>MP4 • HD</small></span></a>`:images.length?`<a class="dlActionBtn blue" href="${esc(dlProxyUrl(item,'image',0,true))}"><span class="dlActionIcon dlBrandAction">${meta.icon}</span><span><b>Foto</b><small>${images.length} media</small></span></a>`:`<button type="button" class="dlActionBtn blue" disabled><span class="dlActionIcon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span><span><b>Video</b><small>Tidak ada</small></span></button>`}
${audio?`<a class="dlActionBtn pink" href="${esc(dlProxyUrl(item,'audio',0,true))}"><span class="dlActionIcon dlBrandAction">${meta.icon}</span><span><b>MP3</b><small>Audio</small></span></a>`:`<button type="button" class="dlActionBtn pink" disabled><span class="dlActionIcon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v11"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="15" r="3"/></svg></span><span><b>MP3</b><small>Tidak ada</small></span></button>`}
<button type="button" class="dlActionBtn white" data-action="dl-copy" data-url="${esc(video||audio||images[0]||item.sourceUrl||'')}"><span class="dlActionIcon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg></span><span><b>Copy Link</b><small>Salin</small></span></button>
</div>${images.length>1?`<div class="dlImageLinks">${images.map((url,index)=>`<a href="${esc(dlProxyUrl(item,'image',index,true))}">${meta.icon} Foto ${index+1}</a>`).join('')}</div>`:''}`;
}
function renderDownloadResult(){
const box=$('dlResult');if(!box)return;
if(!dlResult){box.innerHTML='';return}
const item=dlResult,thumb=dlMediaUrl(item.thumbnail),avatar=dlMediaUrl(item.avatar),video=dlMediaUrl(item.videoUrl),images=(item.imageUrls||[]).map(dlMediaUrl).filter(Boolean),stats=item.stats||{};
const likes=dlCompact(stats.likes||stats.digg_count),views=dlCompact(stats.views||stats.plays||stats.play_count);
box.innerHTML=`<article class="card dlResultCard"><div class="dlResultHead">${(dlPlatformMeta[item.platform]||dlPlatformMeta.tiktok).icon}<h2>Hasil ${(dlPlatformMeta[item.platform]||dlPlatformMeta.tiktok).name}</h2><span class="dlSuccess">Berhasil! ✓</span></div>
<div class="dlResultMain">${video?`<div class="dlThumb dlVideoWrap">${thumb?`<img class="dlPosterImg" src="${esc(dlProxyUrl(item,'thumb'))}" alt="" onerror="this.remove()">`:''}<video id="dlVideo" src="${esc(dlProxyUrl(item,'video'))}" ${thumb?`poster="${esc(dlProxyUrl(item,'thumb'))}"`:''} autoplay muted loop playsinline preload="auto"></video><button type="button" class="dlVideoToggle" data-action="dl-video-toggle" aria-label="Pause video"><span class="dlVideoIcon pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span></button><div class="dlVideoBar"><span class="dlLivePill"><i></i>Autoplay</span><button type="button" class="dlSoundBtn" data-action="dl-video-sound" aria-label="Nyalakan suara"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="m16 9 5 6m0-6-5 6"/></svg><span>Suara</span></button></div>${item.durationText?`<span class="dlDuration">${esc(item.durationText)}</span>`:''}</div>`:images.length?`<div class="dlThumb dlPhotoWrap"><img src="${esc(dlProxyUrl(item,'image',0))}" alt="Foto hasil download" onerror="this.remove()">${images.length>1?`<span class="dlPhotoCount">${images.length} foto</span>`:''}</div>`:`<div class="dlThumb">${thumb?`<img src="${esc(dlProxyUrl(item,'thumb'))}" alt="Thumbnail hasil download" onerror="this.remove()">`:dlPlatformMeta[item.platform]?.icon||''}${item.durationText?`<span class="dlDuration">${esc(item.durationText)}</span>`:''}</div>`}
<div class="dlResultText"><h3>${esc(item.title||'Media berhasil diambil')}</h3><div class="dlAuthor">${avatar?`<img src="${esc(dlProxyUrl(item,'avatar'))}" alt="" onerror="this.remove()">`:`<span class="dlAuthorInitial">${esc((item.author||item.username||'R').charAt(0).toUpperCase())}</span>`}<span><b>${esc(item.username?'@'+item.username:item.author||dlPlatformMeta[item.platform]?.name||'ReyCode')}</b>${item.author&&item.username?`<small>${esc(item.author)}</small>`:''}</span></div>
${likes||views?`<p class="dlStats">${likes?`<span class="dlHeart">♥</span> ${likes}`:''} ${views?`<span>◉</span> ${views}`:''}</p>`:''}
${item.note?`<p class="dlNote">${esc(item.note)}</p>`:''}</div></div>
${dlActionButtons(item)}</article>`;
dlInitVideo();
}
function dlSyncVideoUi(){const v=$('dlVideo');if(!v)return;const wrap=v.closest('.dlVideoWrap'),toggle=wrap?.querySelector('.dlVideoToggle'),sound=wrap?.querySelector('.dlSoundBtn');wrap?.classList.toggle('playing',!v.paused);wrap?.classList.toggle('muted',v.muted);if(toggle)toggle.setAttribute('aria-label',v.paused?'Play video':'Pause video');if(sound){sound.setAttribute('aria-label',v.muted?'Nyalakan suara':'Matikan suara');sound.querySelector('span').textContent=v.muted?'Suara':'Mute'}}
function dlInitVideo(){const v=$('dlVideo');if(!v)return;v.muted=true;v.loop=true;v.playsInline=true;['play','pause','volumechange','loadedmetadata'].forEach(ev=>v.addEventListener(ev,dlSyncVideoUi));v.addEventListener('error',()=>{const wrap=v.closest('.dlVideoWrap');wrap?.classList.add('videoError');const pill=wrap?.querySelector('.dlLivePill');if(pill)pill.innerHTML='Preview gagal, tap Video yaa'});dlSyncVideoUi();const p=v.play();if(p?.catch)p.catch(()=>dlSyncVideoUi())}
async function dlToggleVideo(){const v=$('dlVideo');if(!v)return;if(v.paused){try{await v.play()}catch{toast('Tap sekali lagi untuk play yaa.')}}else v.pause();dlSyncVideoUi()}
async function dlToggleSound(){const v=$('dlVideo');if(!v)return;v.muted=!v.muted;if(!v.muted&&v.paused){try{await v.play()}catch{}}dlSyncVideoUi();toast(v.muted?'Suara dimatikan':'Suara dinyalakan')}
function renderDownloadHistory(){
const box=$('dlHistory');if(!box)return;
const list=Array.isArray(state.downloads)?state.downloads:[];
const shown=dlShowAll?list:list.slice(0,3);
setText('dlHistoryToggle',dlShowAll?'Tampilkan Sedikit':'Lihat Semua ›');
box.innerHTML=shown.length?shown.map(item=>{const meta=dlPlatformMeta[item.platform]||dlPlatformMeta.tiktok,url=item.videoUrl?dlProxyUrl(item,'video',0,true):item.audioUrl?dlProxyUrl(item,'audio',0,true):item.imageUrls?.[0]?dlProxyUrl(item,'image',0,true):dlMediaUrl(item.sourceUrl);return `<div class="dlHistoryRow">${meta.icon}<div class="dlHistoryText"><b>${esc(item.title||'Media '+meta.name)}</b><small>${meta.name} • ${item.videoUrl?'Video':item.audioUrl?'MP3':'Foto'}${item.size?' • '+fmtBytes(item.size):''} • ${fmtDate(item.createdAt)}</small></div><span class="dlDone">✓ Selesai</span><a class="dlHistoryBtn" href="${esc(url)}" aria-label="Download hasil ${meta.name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10m0 0 4-4m-4 4-4-4"/><path d="M5 19h14"/></svg></a><button type="button" class="dlHistoryDelete" data-action="dl-delete" data-id="${esc(item.id)}" aria-label="Hapus riwayat">×</button></div>`}).join(''):'<div class="dlEmpty"><b>Belum ada riwayat</b><span>Hasil download kamu akan muncul di sini.</span></div>';
}
async function submitDownloader(btn){
const input=$('dlUrl'),url=input?.value.trim()||'';
if(!url)return toast('Tempel link dulu yaa.');
dlFormat=$('dlFormat')?.value||dlFormat;
await guard('downloader',btn,'Mengambil media...',async()=>{
try{
const result=await api('/api/downloader',{method:'POST',timeout:150000,body:JSON.stringify({platform:dlPlatform,url,format:dlFormat})});
dlResult=result.download;state.downloads=result.downloads||state.downloads;state.configured={...(state.configured||{}),downloader:true};
renderDownloader();toast('Berhasil! Pilih Video atau MP3 yaa.');
$('dlResult')?.scrollIntoView({behavior:'smooth',block:'start'});
}catch(e){toast(e.message)}
});
}
async function pasteDownloader(){
try{const text=await navigator.clipboard.readText();if(!text.trim())return toast('Clipboard kosong yaa.');$('dlUrl').value=text.trim();toast('Link ditempel')}
catch{toast('Browser belum izinkan tempel otomatis, tekan lama kolom link lalu Tempel yaa.');$('dlUrl')?.focus()}
}
async function copyDownloadLink(url){
if(!url)return toast('Link belum tersedia.');
try{await navigator.clipboard.writeText(url);toast('Link dicopy')}
catch{const input=document.createElement('textarea');input.value=url;document.body.appendChild(input);input.select();document.execCommand('copy');input.remove();toast('Link dicopy')}
}
async function deleteDownloadHistory(id,btn){
if(!await comicConfirm({title:'Hapus riwayat ini?',confirmText:'Ya, Hapus',danger:true}))return;
await guard('dl-delete-'+id,btn,'',async()=>{try{const result=await api('/api/downloader/'+encodeURIComponent(id),{method:'DELETE'});state.downloads=result.downloads||[];if(dlResult?.id===id)dlResult=null;renderDownloader();toast('Riwayat dihapus')}catch(e){toast(e.message)}});
}

function renderDrawer(){const u=state?.user;if(!u)return;setText('drawerName',u.name||'ReyCode');setText('drawerEmail',u.email||'-');setText('drawerRole',u.role||'member');$('drawerOwner')?.classList.toggle('hidden',u.role!=='creator');document.querySelectorAll('[data-drawer-nav]').forEach(a=>a.classList.toggle('active',a.dataset.drawerNav===routeName))}
function openDrawer(){const d=$('sideDrawer'),o=$('drawerOverlay');if(!d)return;d.classList.add('open');d.setAttribute('aria-hidden','false');o?.classList.remove('hidden');document.body.classList.add('drawerOpen');document.querySelector('.hamburgerBtn')?.setAttribute('aria-expanded','true');d.querySelector('.drawerLink')?.focus()}
function closeDrawer(){const d=$('sideDrawer'),o=$('drawerOverlay');if(!d)return;d.classList.remove('open');d.setAttribute('aria-hidden','true');o?.classList.add('hidden');document.body.classList.remove('drawerOpen');document.querySelector('.hamburgerBtn')?.setAttribute('aria-expanded','false')}
function renderDashboardExtras(){if(!state||routeName!=='dashboard')return;const servers=state.servers||[],active=servers.filter(x=>statusInfo(x).label==='Aktif').length,tx=state.transactions||[],masuk=tx.filter(t=>Number(t.amount)>0).reduce((a,t)=>a+Number(t.amount),0),keluar=Math.abs(tx.filter(t=>Number(t.amount)<0).reduce((a,t)=>a+Number(t.amount),0));
setHtml('dashboardStats',`<div class="dashStat blue"><b>${servers.length}</b><span>Total Server</span><small>${active} aktif</small></div><div class="dashStat pink"><b>${rp(state.user.balance)}</b><span>Saldo Saya</span><small>Siap dipakai</small></div><div class="dashStat yellow"><b>${rp(masuk)}</b><span>Saldo Masuk</span><small>Semua riwayat</small></div><div class="dashStat green"><b>${rp(keluar)}</b><span>Saldo Keluar</span><small>Beli dan billing</small></div>`);
const next=servers.filter(x=>x.expiresAt&&Date.parse(x.expiresAt)>Date.now()).sort((a,b)=>Date.parse(a.expiresAt)-Date.parse(b.expiresAt))[0];
setHtml('dashboardExpiry',next?`<button type="button" class="dashExpiryBtn" data-action="open-server" data-id="${esc(next.id)}"><span><b>${esc(next.name)}</b><small>${esc(remainingText(next))} • sampai ${fmtDate(next.expiresAt)}</small></span><span class="badge ${statusInfo(next).cls}">${esc(statusInfo(next).label)}</span></button>`:'<p class="muted dashEmpty">Belum ada server aktif. Paket populer di bawah bisa dicoba gratis 3 hari.</p>');
const pop=(state.packages||[]).find(x=>x.id==='nano')||state.packages?.[0];
setHtml('dashboardPopular',pop?`<div class="popularPack"><div class="popularIcon">${serverIcon('#ff5c9e')}</div><div class="popularMain"><b>${esc(pop.name)} • RAM ${fmtGB(pop.ram)}</b><span>CPU ${Number(pop.cpu)||0}% • Disk ${fmtGB(pop.disk)} • Node, Python, Golang</span><strong>${rp(pop.monthly)}<small>/bulan</small> <em>${rp(pop.hourly)}/jam</em></strong></div></div><button class="bigBtn yellow" data-action="buy" data-package="${esc(pop.id)}" data-billing="${state.user.trialUsed?'monthly':'trial'}">${giftIcon} ${state.user.trialUsed?'Pilih Paket Nano':'Coba Gratis 3 Hari'}${arrowIcon}</button>`:'<p class="muted dashEmpty">Paket belum tersedia.</p>');
setHtml('dashboardNotifications',notifications.length?notifications.slice(0,3).map(n=>`<button type="button" class="dashNotif ${n.read?'read':'unread'}" data-action="notifications-open"><span class="notifIcon">${bellIcon}</span><span><b>${esc(n.title)}${n.read?'':' <i>Baru</i>'}</b><small>${esc(n.body)}</small><em>${fmtDate(n.createdAt)}</em></span></button>`).join(''):'<div class="dashEmptyBox"><b>Belum ada notifikasi</b><span>Pengumuman owner akan muncul di sini.</span></div>');
setHtml('dashboardActivity',tx.length?tx.slice(0,3).map(t=>{const inn=Number(t.amount)>0,zero=Number(t.amount)===0;return `<div class="txRow"><span><b>${esc(t.note)}</b><span class="txKind ${inn?'txIn':'txOut'}">${zero?'Gratis':inn?'Masuk':'Keluar'}</span><br><span class="small muted">${fmtDate(t.createdAt)}</span></span><b style="color:${inn?'#067647':'#b42318'}">${zero?'':inn?'+':'-'}${rp(Math.abs(t.amount))}</b></div>`}).join(''):'<div class="dashEmptyBox"><b>Belum ada aktivitas saldo</b><span>Topup QRIS atau beli paket, riwayatnya tampil di sini.</span></div>')}
function applyNotifications(r){notifications=Array.isArray(r.notifications)?r.notifications:notifications;unreadNotifications=Number(r.unread??notifications.filter(n=>!n.read).length);if(state){state.notifications=notifications;state.unreadNotifications=unreadNotifications}renderNotifBadge();renderNotificationList();renderDashboardExtras()}
async function refreshNotifications(silent){if(!state?.user)return;try{applyNotifications(await api('/api/notifications'))}catch(e){if(!silent)toast(e.message)}}
function startNotifPoll(){if(notifPoll||!state?.user)return;notifPoll=setInterval(()=>{if(!document.hidden)refreshNotifications(true)},30000)}
function renderNotificationList(){const box=$('notifList');if(!box)return;box.innerHTML=notifications.length?notifications.map(n=>`<article class="notifRow ${n.read?'read':'unread'}"><span class="notifIcon">${bellIcon}</span><button type="button" class="notifText notifOpen" data-action="notification-read" data-id="${esc(n.id)}"><b>${esc(n.title)}</b>${n.read?'':'<span class="badge warn">Baru</span>'}<span>${esc(n.body)}</span><small>${fmtDate(n.createdAt)}${n.read?' • Sudah dibaca':''}</small></button><button type="button" class="notifDelete" data-action="notification-delete" data-id="${esc(n.id)}" aria-label="Hapus notifikasi">×</button></article>`).join(''):'<div class="emptyState">'+bellIcon+'<p><b>Belum ada notifikasi.</b><br>Pengumuman dari owner akan muncul di sini.</p></div>';const all=$('notifReadAll');if(all)all.disabled=!unreadNotifications}
async function openNotifications(){let wrap=$('notifModal');if(!wrap){wrap=document.createElement('div');wrap.id='notifModal';wrap.className='modalOverlay notifOverlay';wrap.innerHTML=`<div class="modalCard notifModalCard" role="dialog" aria-modal="true" aria-label="Notifikasi"><div class="row"><h2 style="margin:0">Notifikasi</h2><button type="button" class="squareBtn" data-action="notifications-close" aria-label="Tutup">×</button></div><p class="small muted" style="text-align:left;font-weight:800">Tap notifikasi untuk menandai sudah dibaca.</p><div id="notifList" class="notifList"></div><div class="modalActions"><button type="button" class="btn ghost" data-action="notifications-close">Tutup</button><button type="button" id="notifReadAll" class="btn pink" data-action="notifications-read-all">Tandai Semua Dibaca</button></div></div>`;document.body.appendChild(wrap);wrap.addEventListener('click',e=>{if(e.target===wrap)closeNotifications()})}wrap.classList.remove('hidden');document.body.classList.add('modalOpen');renderNotificationList();await refreshNotifications(true)}
function closeNotifications(){$('notifModal')?.classList.add('hidden');document.body.classList.remove('modalOpen')}
async function markNotificationRead(id,btn){if(notifications.find(n=>n.id===id)?.read)return;await guard('notif-read-'+id,btn,'',async()=>{try{applyNotifications(await api('/api/notifications/read',{method:'POST',body:JSON.stringify({id})}));toast('Notifikasi ditandai dibaca')}catch(e){toast(e.message)}})}
async function markAllNotificationsRead(btn){if(!unreadNotifications)return;await guard('notif-read-all',btn,'Menandai...',async()=>{try{applyNotifications(await api('/api/notifications/read',{method:'POST',body:JSON.stringify({all:true})}));toast('Semua notifikasi sudah dibaca')}catch(e){toast(e.message)}})}
async function deleteOwnNotification(id,btn){if(!await comicConfirm({title:'Hapus notifikasi ini?',confirmText:'Ya, Hapus',danger:true}))return;await guard('notif-delete-'+id,btn,'',async()=>{try{applyNotifications(await api('/api/notifications/'+encodeURIComponent(id),{method:'DELETE'}));toast('Notifikasi dihapus')}catch(e){toast(e.message)}})}
async function ownerSendNotification(btn){const title=$('ownerNotifTitle')?.value.trim()||'',body=$('ownerNotifBody')?.value.trim()||'',target=$('ownerNotifTarget')?.value||'all';if(title.length<3)return toast('Judul minimal 3 karakter yaa.');if(body.length<3)return toast('Isi notifikasi minimal 3 karakter yaa.');await guard('owner-notif-send',btn,'Mengirim...',async()=>{try{const r=await api('/api/owner/notifications',{method:'POST',body:JSON.stringify({title,body,target})});if(ownerData)ownerData.notifications=r.notifications||ownerData.notifications;renderOwner($('ownerEmail')?.value||'', $('ownerAmount')?.value||'5000', $('ownerSearch')?.value||'', {title:'',body:'',target});toast('Notifikasi terkirim ke '+r.recipients+' user');refreshNotifications(true)}catch(e){toast(e.message)}})}
async function ownerDeleteNotification(id,btn){if(!await comicConfirm({title:'Hapus notifikasi ini?',message:'Notifikasi dihapus dari semua user penerima yaa.',confirmText:'Ya, Hapus',danger:true}))return;await guard('owner-notif-delete-'+id,btn,'Menghapus...',async()=>{try{const r=await api('/api/owner/notifications/'+encodeURIComponent(id),{method:'DELETE'});if(ownerData)ownerData.notifications=r.notifications||[];renderOwner();toast('Notifikasi dihapus');refreshNotifications(true)}catch(e){toast(e.message)}})}

let ownerUserDetail=null;
function ownerTxLabel(t){const type=String(t.type||'').toLowerCase();if(type.includes('topup'))return 'Topup';if(type.includes('buy')||type.includes('server'))return 'Beli server';if(type.includes('renew'))return 'Perpanjang';if(type.includes('hour'))return 'Billing per jam';if(type.includes('refund'))return 'Refund';if(type.includes('owner'))return 'Owner';return t.type||'Transaksi'}
async function openOwnerUser(id,btn){await guard('owner-user-detail-'+id,btn,'Memuat...',async()=>{try{ownerUserDetail=await api('/api/owner/users/'+encodeURIComponent(id));renderOwnerUserDetail()}catch(e){toast(e.message)}})}
function renderOwnerUserDetail(){const r=ownerUserDetail;if(!r)return;const u=r.user,st=r.stats||{};let wrap=$('ownerUserModal');if(!wrap){wrap=document.createElement('div');wrap.id='ownerUserModal';wrap.className='modalOverlay notifOverlay';document.body.appendChild(wrap);wrap.addEventListener('click',e=>{if(e.target===wrap)closeOwnerUser()})}
wrap.innerHTML=`<div class="modalCard ownerUserModalCard" role="dialog" aria-modal="true" aria-label="Detail user"><div class="row"><div style="text-align:left"><h2 style="margin:0">Detail User</h2><p class="small muted" style="margin:4px 0 0">${esc(u.email)} • gabung ${fmtDate(u.createdAt)}</p></div><button type="button" class="squareBtn" data-action="owner-user-close" aria-label="Tutup">×</button></div>
<div class="statGrid ownerDetailStats"><div><b>${rp(u.balance)}</b><span>Saldo sekarang</span></div><div><b>${rp(st.saldoMasuk)}</b><span>Total saldo masuk</span></div><div><b>${rp(st.saldoKeluar)}</b><span>Total saldo keluar</span></div><div><b>${st.serverCount||0}</b><span>Server (${st.activeServers||0} aktif)</span></div><div><b>${st.orderCount||0}</b><span>Order topup</span></div><div><b>${rp(st.topupPaid)}</b><span>Topup berhasil</span></div></div>
<article class="ownerDetailSection"><h3>Edit User</h3><label>Nama<input id="ownerEditName" maxlength="60" value="${esc(u.name)}"></label><label>Email<input id="ownerEditEmail" type="email" value="${esc(u.email)}" ${u.role==='creator'?'disabled':''}></label><div class="field"><span class="fieldLabel">Role</span>${customSelect('ownerEditRole',[['member','Member','User biasa'],['creator','Creator','Khusus email creator env']],u.role)}</div><label>Saldo (Rp)<input id="ownerEditBalance" type="text" inputmode="numeric" value="${Number(u.balance||0)}"></label><button class="bigBtn blue" data-action="owner-user-save" data-id="${esc(u.id)}">Simpan Perubahan</button><div class="ownerDetailButtons"><button class="btn yellow" data-action="owner-user-notif" data-id="${esc(u.id)}">Buat Notifikasi</button>${u.id!==state.user.id&&u.role!=='creator'?`<button class="btn danger" data-action="owner-user-delete" data-id="${esc(u.id)}" data-name="${esc(u.name)}">Hapus User</button>`:'<span class="badge warn">Creator tidak bisa hapus diri</span>'}</div></article>
<article class="ownerDetailSection"><h3>Server User (${(r.servers||[]).length})</h3>${(r.servers||[]).length?r.servers.map(srv=>{const stt=statusInfo(srv);return `<div class="txRow ownerServerRow"><span class="ownerServerMain"><b>${esc(srv.name)}</b><br><span class="small muted">${esc(srv.packageName||srv.packageId)} • ${runtimeLabel(srv.runtime)} • ${billingLabel(srv.billing)}${serverAddress(srv)?' • '+esc(serverAddress(srv)):''}<br>Sampai ${fmtDate(srv.expiresAt)}</span></span><span class="badge statusPill ${stt.cls}">${esc(stt.label)}</span></div>`}).join(''):'<p class="muted" style="font-weight:800">User belum punya server.</p>'}</article>
<article class="ownerDetailSection"><h3>Riwayat Beli / Topup / Saldo</h3>${(r.transactions||[]).length?r.transactions.slice(0,50).map(t=>`<div class="txRow"><span><b>${esc(t.note)}</b> <span class="badge">${esc(ownerTxLabel(t))}</span><br><span class="small muted">${fmtDate(t.createdAt)}${t.balanceAfter!=null?' • Saldo akhir '+rp(t.balanceAfter):''}</span></span><b style="color:${Number(t.amount)>0?'#067647':'#b42318'}">${Number(t.amount)>0?'+':'-'}${rp(Math.abs(t.amount))}</b></div>`).join(''):'<p class="muted" style="font-weight:800">Belum ada riwayat saldo.</p>'}${(r.orders||[]).length?'<h3>Order QRIS</h3>'+r.orders.slice(0,30).map(o=>`<div class="txRow"><span><b>Topup ${rp(o.amount)}</b><br><span class="small muted">${esc(o.status)} • ${fmtDate(o.createdAt)}</span></span><b>${rp(o.total)}</b></div>`).join(''):''}</article>
<article class="ownerDetailSection"><h3>Notifikasi User</h3>${(r.notifications||[]).length?r.notifications.map(n=>`<div class="txRow"><span><b>${esc(n.title)}</b><br><span class="small muted">${esc(n.body)}<br>${fmtDate(n.createdAt)} • ${n.read?'Sudah dibaca':'Belum dibaca'}</span></span></div>`).join(''):'<p class="muted" style="font-weight:800">Belum ada notifikasi untuk user ini.</p>'}</article>
</div>`;wrap.classList.remove('hidden');document.body.classList.add('modalOpen')}
function closeOwnerUser(){$('ownerUserModal')?.classList.add('hidden');if($('notifModal')?.classList.contains('hidden')!==false)document.body.classList.remove('modalOpen')}
async function saveOwnerUser(id,btn){const name=$('ownerEditName')?.value.trim()||'',email=$('ownerEditEmail')?.value.trim().toLowerCase()||'',role=$('ownerEditRole')?.value||'member',balance=Number(String($('ownerEditBalance')?.value||'').replace(/[^\d-]/g,''));if(name.length<2)return toast('Nama minimal 2 karakter yaa.');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast('Email tidak valid yaa.');if(!Number.isInteger(balance)||balance<0)return toast('Saldo wajib angka 0 atau lebih yaa.');await guard('owner-user-save-'+id,btn,'Menyimpan...',async()=>{try{await api('/api/owner/users/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({name,email,role,balance})});toast('User berhasil diedit');ownerUserDetail=await api('/api/owner/users/'+encodeURIComponent(id));renderOwnerUserDetail();ownerLoaded=false;await loadOwner(true);if(id===state.user.id)await load()}catch(e){toast(e.message)}})}
async function deleteOwnerUser(id,name,btn){if(id===state.user.id)return toast('Creator tidak bisa menghapus diri sendiri.');if(!await comicConfirm({title:'Hapus user '+name+'?',message:'Akun, sesi, saldo, riwayat, order, dan notifikasi user ini dihapus permanen. User yang masih punya server tidak bisa dihapus.',confirmText:'Ya, Hapus User',danger:true}))return;await guard('owner-user-delete-'+id,btn,'Menghapus...',async()=>{try{await api('/api/owner/users/'+encodeURIComponent(id),{method:'DELETE'});closeOwnerUser();toast('User '+name+' dihapus');ownerLoaded=false;await loadOwner(true)}catch(e){toast(e.message)}})}
function ownerNotifForUser(id){closeOwnerUser();const input=$('ownerNotifTarget');if(input){input.value=id;const wrap=input.closest('.customSelect');const opt=wrap?.querySelector('[data-value="'+CSS.escape(id)+'"]');const lbl=wrap?.querySelector('.customSelectLabel');if(lbl&&opt)lbl.textContent=opt.dataset.label;wrap?.querySelectorAll('.customSelectOption').forEach(o=>o.classList.toggle('active',o===opt))}$('ownerNotifTitle')?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>$('ownerNotifTitle')?.focus(),350);toast('Tujuan notifikasi dipilih')}
async function ownerBalance(btn){const email=$('ownerEmail')?.value.trim().toLowerCase();const amount=Number($('ownerAmount')?.value);
if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast('Email user tidak valid yaa.');
if(!Number.isInteger(amount)||amount===0)return toast('Nominal wajib angka bukan nol yaa.');
await guard('owner-balance',btn,'Menyimpan...',async()=>{try{await api('/api/owner/balance',{method:'POST',body:JSON.stringify({email,amount,idempotencyKey:Date.now().toString(36)+Math.random().toString(36).slice(2),note:'Saldo manual owner'})});
toast('Saldo disimpan');ownerLoaded=false;await load();loadOwner(true)}catch(e){toast(e.message)}})}
function setAuthMode(mode){authMode=mode;if($('authTitle'))$('authTitle').innerHTML=mode==='login'?'Masuk <span>/ Daftar</span>':'Daftar <span>/ Masuk</span>';
if($('authBtn'))$('authBtn').innerHTML=(mode==='login'?'Masuk':'Daftar')+arrowIcon;setText('switchAuth',mode==='login'?'Daftar Akun Baru':'Sudah Punya Akun');
$('nameWrap')?.classList.toggle('hidden',mode==='login');if($('password'))$('password').autocomplete=mode==='login'?'current-password':'new-password'}
if($('switchAuth'))$('switchAuth').onclick=()=>setAuthMode(authMode==='login'?'register':'login');
if($('emailBtn'))$('emailBtn').onclick=()=>{$('emailForm').classList.remove('hidden');$('emailBtn').classList.add('hidden');setTimeout(()=>$(authMode==='register'?'name':'email').focus(),50)};
async function submitAuth(){const email=$('email').value.trim(),password=$('password').value,name=$('name').value.trim();
if(authMode==='register'&&!name)return toast('Nama wajib diisi yaa.');
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast('Email tidak valid yaa.');
if(authMode==='register'&&password.length<10)return toast('Password daftar minimal 10 karakter yaa.');if(password.length<6)return toast('Password minimal 6 karakter yaa.');
await guard('auth',$('authBtn'),'Memproses...',async()=>{try{await api('/api/auth/'+authMode,{method:'POST',body:JSON.stringify({name,email,password})});
if(!await load())toast('Sudah masuk, tapi data gagal dimuat. Tekan coba lagi yaa.')}catch(e){toast(e.message)}})}
if($('authBtn'))$('authBtn').onclick=submitAuth;
if($('logout'))$('logout').onclick=async e=>{if(!await comicConfirm({title:'Keluar dari ReyCode Cloud?',confirmText:'Ya, Keluar'}))return;await guard('logout',e.currentTarget,'Keluar...',async()=>{
try{closeConsole();stopOrderPoll();await api('/api/auth/logout',{method:'POST',body:'{}'});location.assign('/')}
catch(err){toast(err.message)}})};
document.addEventListener('click',e=>{if(!e.target.closest('.customSelect'))closeCustomSelects();const el=e.target.closest('[data-action]');if(!el||el.disabled)return;const a=el.dataset.action,id=detailState?.id;
if(a==='custom-select-toggle'){const wrap=el.closest('.customSelect'),menu=wrap?.querySelector('.customSelectMenu');const willOpen=menu?.classList.contains('hidden');closeCustomSelects(wrap);menu?.classList.toggle('hidden',!willOpen);wrap?.classList.toggle('open',Boolean(willOpen));el.setAttribute('aria-expanded',String(Boolean(willOpen)));return}
if(a==='custom-select-pick'){const input=$(el.dataset.target),wrap=el.closest('.customSelect');if(input){input.value=el.dataset.value;input.dispatchEvent(new Event('change',{bubbles:true}))}const lbl=wrap?.querySelector('.customSelectLabel');if(lbl)lbl.textContent=el.dataset.label;wrap?.querySelectorAll('.customSelectOption').forEach(o=>{const on=o===el;o.classList.toggle('active',on);o.setAttribute('aria-selected',String(on))});closeCustomSelects();wrap?.querySelector('.customSelectBtn')?.focus();return}
if(a==='amount-step'){const input=$(el.dataset.target);if(input){const min=input.id==='topupAmount'?5000:-1000000;input.value=String(Math.max(min,(Number(String(input.value).replace(/[^\d-]/g,''))||0)+Number(el.dataset.step)));input.dispatchEvent(new Event('input',{bubbles:true}));if(input.id==='topupAmount')render()}return}
if(['db-delete','sch-delete','sub-delete','bak-delete','net-delete','bak-restore','db-rotate','panel-reset'].includes(a)&&!el.dataset.armed){const labels={'db-delete':'Hapus database ini?','sch-delete':'Hapus schedule ini?','sub-delete':'Hapus subuser ini?','bak-delete':'Hapus backup ini?','net-delete':'Hapus allocation ini?','bak-restore':'Restore backup ini?','db-rotate':'Rotate password database?','panel-reset':'Reset password panel?'};comicConfirm({title:labels[a],message:'Aksi ini langsung dijalankan ke panel Pterodactyl yaa.',confirmText:a.includes('delete')?'Ya, Hapus':'Ya, Lanjut',danger:true}).then(ok=>{if(ok&&document.contains(el)){el.dataset.armed='1';el.click();el.dataset.armed=''}});return}
if(a==='buy')openBuy(el.dataset.package,el.dataset.billing);
else if(a==='confirm-buy')buy(el);
else if(a==='open-server')openServer(el.dataset.id);
else if(a==='go-home')showPage('dashboard');
else if(a==='go-beli')showPage('beli');
else if(a==='go-saldo'||a==='go-topup')showPage('topup');
else if(a==='topup')topup(el);
else if(a==='topup-choice'){$('topupAmount').value=el.dataset.amount;render()}
else if(a==='check-order')checkOrder(el.dataset.id,el,false);
else if(a==='copy-qr'){const input=$('qrStringInput');if(input){input.select();
if(navigator.clipboard)navigator.clipboard.writeText(input.value).then(()=>toast('Kode QRIS disalin')).catch(()=>toast('Salin manual dari kolomnya yaa.'));
else toast('Salin manual dari kolomnya yaa.')}}
else if(a==='power'&&id)power(id,el.dataset.signal,el);
else if(a==='refresh-resource'&&id){loadResources(id);loadFiles(id,currentDir)}
else if(a==='send-command'&&id)sendCommand(id,el);
else if(a==='console-reconnect'&&id){consoleRetry=0;connectConsole(id)}
else if(a==='close-server')closeServerDetail();
else if(a==='copy-startup'){copyText(startupInvocation).then(ok=>toast(ok?'Startup command dicopy':'Gagal copy, salin manual yaa.'))}
else if(a==='copy-address'){const address=el.dataset.address||'';copyText(address).then(ok=>toast(ok?'Alamat '+address+' dicopy':'Alamatnya '+address))}
else if(a==='console-download'){const text=$('console')?.textContent||'';const blob=new Blob([text],{type:'text/plain'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='console-reycode-cloud.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
else if(a==='console-full'){const card=document.querySelector('.consoleCard');if(card?.requestFullscreen)card.requestFullscreen().catch(()=>toast('Layar penuh tidak bisa dibuka di browser ini yaa.'))}
else if(a==='file-open'){const f=currentFiles[Number(el.dataset.index)];if(f&&id)loadFiles(id,(currentDir==='/'?'':currentDir)+'/'+f.name)}
else if(a==='file-dir'&&id)loadFiles(id,el.dataset.dir||'/');
else if(a==='file-up'&&id)loadFiles(id,parentDir(currentDir));
else if(a==='files-retry'&&id)loadFiles(id,currentDir);
else if(a==='startup-retry'&&id)loadStartup(id);
else if(a==='startup-image-toggle'&&id){startupMenuOpen=!startupMenuOpen;loadStartupKeep(id)}
else if(a==='startup-image-pick'&&id){startupImage=el.dataset.image;startupMenuOpen=false;loadStartupKeep(id)}
else if(a==='startup-image-save'&&id)tabAction(id,el,async()=>{await api(`/api/servers/${encodeURIComponent(id)}/startup`,{method:'POST',body:JSON.stringify({docker_image:startupImage})});await loadStartup(id)},null);
else if(a==='file-menu'){fileMenuIndex=fileMenuIndex===Number(el.dataset.index)?-1:Number(el.dataset.index);renderFilesList()}
else if(a==='file-archive'&&id)fileMenuAction(id,Number(el.dataset.index),el,'archive');
else if(a==='file-delete'&&id)fileMenuAction(id,Number(el.dataset.index),el,'delete');
else if(a==='file-download'&&id)fileMenuAction(id,Number(el.dataset.index),el,'download');
else if(a==='file-rename'&&id)fileMenuAction(id,Number(el.dataset.index),el,'rename');
else if(a==='file-rename-save'&&id)fileMenuAction(id,Number(el.dataset.index),el,'rename-save');
else if(a==='file-edit'&&id)fileMenuAction(id,Number(el.dataset.index),el,'edit');
else if(a==='file-save'&&id)fileMenuAction(id,0,el,'save');
else if(a==='extract'&&id)extract(id,Number(el.dataset.index),el);
else if(a==='upload'&&id)uploadFile(id,el);
else if(a==='upload-cancel'&&uploadXhr)uploadXhr.abort();
else if(a==='renew'&&id)renewServer(id,el);
else if(a==='delete-ask'&&id){const srv=state.servers.find(x=>x.id===id);comicConfirm({title:'Hapus server ini?',message:'Server '+(srv?.name||'')+' dan semua file di dalamnya dihapus permanen, tidak bisa dikembalikan.',confirmText:'Ya, Hapus Permanen',danger:true}).then(ok=>{if(ok)deleteServer(id,el)})}
else if(a==='delete-cancel')$('deleteConfirm')?.classList.add('hidden');
else if(a==='delete-confirm'&&id)deleteServer(id,el);
else if(a==='panel-tab'&&id)showPanelTab(el.dataset.tab,id);
else if(a==='panel-cred')loadPanelCred(el);
else if(a==='cred-show'){$('credPass').textContent=panelPasswordCache;panelPasswordCache='';el.remove()}
else if(a==='panel-reset')tabAction(detailState?.id||'x',el,async()=>{await api('/api/panel-credentials/reset',{method:'POST',body:'{}'});await loadPanelCred(el)},null);
else if(a==='panel-key-auto')tabAction('profile',el,async()=>{const r=await api('/api/panel-client-key/auto',{method:'POST',body:'{}'});await loadPanelCred(el);if(!r.clientKeyReady)toast(r.clientKey?.message||'Client key belum bisa dibuat otomatis yaa.')},null);
else if(a==='panel-key-save'){const input=$('panelClientKey');if(!input?.value.trim())return toast('Tempel client key dulu yaa.');tabAction('profile',el,async()=>{await api('/api/panel-client-key',{method:'POST',body:JSON.stringify({key:input.value.trim()})});input.value='';await loadPanelCred(el)},null)}
else if(a==='db-create'&&id){if(!$('dbName').value.trim())return toast('Nama database wajib diisi yaa.');tabAction(id,el,async()=>{await api(`/api/servers/${encodeURIComponent(id)}/databases`,{method:'POST',body:JSON.stringify({database:$('dbName').value.trim()})});$('dbName').value=''},'databases')}
else if(a==='db-rotate'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/databases/${encodeURIComponent(el.dataset.sub)}`,{method:'POST',body:'{}'}),'databases');
else if(a==='db-delete'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/databases/${encodeURIComponent(el.dataset.sub)}`,{method:'DELETE'}),'databases');
else if(a==='sch-create'&&id){if(!$('schName').value.trim())return toast('Nama schedule wajib diisi yaa.');tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/schedules`,{method:'POST',body:JSON.stringify({name:$('schName').value.trim(),minute:$('schMinute').value,hour:$('schHour').value,taskAction:$('schAction').value==='command'?'command':$('schAction').value==='backup'?'backup':'power',payload:$('schAction').value==='command'?$('schPayload').value.trim():$('schAction').value})}),'schedules')}
else if(a==='sch-run'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/schedules/${encodeURIComponent(el.dataset.sub)}`,{method:'POST',body:'{}'}),'schedules');
else if(a==='sch-toggle'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/schedules/${encodeURIComponent(el.dataset.sub)}`,{method:'POST',body:JSON.stringify({toggle:true})}),'schedules');
else if(a==='sch-delete'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/schedules/${encodeURIComponent(el.dataset.sub)}`,{method:'DELETE'}),'schedules');
else if(a==='sub-create'&&id){if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('subEmail').value.trim()))return toast('Email subuser tidak valid yaa.');tabAction(id,el,async()=>{await api(`/api/servers/${encodeURIComponent(id)}/users`,{method:'POST',body:JSON.stringify({email:$('subEmail').value.trim()})});$('subEmail').value=''},'users')}
else if(a==='sub-delete'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/users/${encodeURIComponent(el.dataset.sub)}`,{method:'DELETE'}),'users');
else if(a==='bak-create'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/backups`,{method:'POST',body:JSON.stringify({name:$('bakName').value.trim()})}),'backups');
else if(a==='bak-restore'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/backups/${encodeURIComponent(el.dataset.sub)}`,{method:'POST',body:'{}'}),'backups');
else if(a==='bak-delete'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/backups/${encodeURIComponent(el.dataset.sub)}`,{method:'DELETE'}),'backups');
else if(a==='bak-download'&&id)tabAction(id,el,async()=>{const r=await api(`/api/servers/${encodeURIComponent(id)}/backups/${encodeURIComponent(el.dataset.sub)}`);if(!safeHttps(r.url))throw new Error('Link download tidak tersedia.');window.open(safeHttps(r.url),'_blank','noopener')},null);
else if(a==='net-create'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/network`,{method:'POST',body:'{}'}),'network');
else if(a==='net-primary'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/network/${encodeURIComponent(el.dataset.sub)}`,{method:'POST',body:JSON.stringify({primary:true})}),'network');
else if(a==='net-delete'&&id)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/network/${encodeURIComponent(el.dataset.sub)}`,{method:'DELETE'}),'network');
else if(a==='startup-save'&&id){const input=document.querySelector(`[data-startup-var="${CSS.escape(el.dataset.key)}"]`);tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/startup`,{method:'POST',body:JSON.stringify({key:el.dataset.key,value:input?.value||''})}),null)}
else if(a==='set-rename'&&id)tabAction(id,el,async()=>{await api(`/api/servers/${encodeURIComponent(id)}/settings/rename`,{method:'POST',body:JSON.stringify({name:$('setName').value.trim()})});await load()},null);
else if(a==='set-reinstall'&&id){comicConfirm({title:'Reinstall server?',message:'Server dipasang ulang dari awal. File bisa hilang, pastikan sudah backup yaa.',confirmText:'Ya, Reinstall',danger:true}).then(ok=>{if(ok)tabAction(id,el,()=>api(`/api/servers/${encodeURIComponent(id)}/settings/reinstall`,{method:'POST',body:'{}'}),null)})}
else if(a==='dl-platform'){dlPlatform=el.dataset.platform;dlResult=null;renderDownloader();$('dlUrl')?.focus()}
else if(a==='dl-paste')pasteDownloader();
else if(a==='dl-submit')submitDownloader(el);
else if(a==='dl-copy')copyDownloadLink(el.dataset.url);
else if(a==='dl-video-toggle')dlToggleVideo();
else if(a==='dl-video-sound')dlToggleSound();
else if(a==='dl-delete')deleteDownloadHistory(el.dataset.id,el);
else if(a==='dl-history-toggle'){dlShowAll=!dlShowAll;renderDownloadHistory()}
else if(a==='drawer-open')openDrawer();
else if(a==='drawer-close')closeDrawer();
else if(a==='notifications-open')openNotifications();
else if(a==='notifications-close')closeNotifications();
else if(a==='notification-read')markNotificationRead(el.dataset.id,el);
else if(a==='notifications-read-all')markAllNotificationsRead(el);
else if(a==='notification-delete')deleteOwnNotification(el.dataset.id,el);
else if(a==='owner-notif-send')ownerSendNotification(el);
else if(a==='owner-notif-delete')ownerDeleteNotification(el.dataset.id,el);
else if(a==='owner-user-detail')openOwnerUser(el.dataset.id,el);
else if(a==='owner-user-close')closeOwnerUser();
else if(a==='owner-user-save')saveOwnerUser(el.dataset.id,el);
else if(a==='owner-user-delete')deleteOwnerUser(el.dataset.id,el.dataset.name||'ini',el);
else if(a==='owner-user-notif')ownerNotifForUser(el.dataset.id);
else if(a==='owner-refresh')loadOwner(true);
else if(a==='owner-balance')ownerBalance(el);
else if(a==='owner-pick'){if($('ownerEmail'))$('ownerEmail').value=el.dataset.email;$('ownerEmail')?.scrollIntoView({behavior:'smooth',block:'center'});$('ownerEmail')?.focus();toast('Email user dipilih')}
else if(a==='retry-load')load()});
document.addEventListener('change',e=>{if(e.target.id==='schAction')$('schPayloadWrap')?.classList.toggle('hidden',e.target.value!=='command');if(e.target.id==='upload'&&$('uploadName'))$('uploadName').textContent=e.target.files?.[0]?e.target.files[0].name+' • '+fmtBytes(e.target.files[0].size):'Belum ada file dipilih'});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeCustomSelects();closeNotifications();closeOwnerUser();closeDrawer();return}if(e.key!=='Enter')return;const t=e.target;
if(['name','email','password'].includes(t.id)){e.preventDefault();submitAuth()}
else if(t.id==='command'){e.preventDefault();if(detailState?.id)sendCommand(detailState.id,document.querySelector('[data-action="send-command"]'))}
else if(t.id==='serverName'){e.preventDefault();buy(document.querySelector('[data-action="confirm-buy"]'))}
else if(t.id==='topupAmount'){e.preventDefault();topup($('topupBtn'))}
else if(t.id==='ownerEmail'||t.id==='ownerAmount'){e.preventDefault();ownerBalance(document.querySelector('[data-action="owner-balance"]'))}});
window.addEventListener('popstate',()=>{if(routeName!=='panelserver')return;const m=location.pathname.match(/^\/panelserver\/([A-Za-z0-9_-]+)$/);if(m)openServer(m[1],{fromRoute:true});else closeServerDetail({fromRoute:true})});
const authParams=new URLSearchParams(location.search);if(authParams.get('authError'))toast(authParams.get('authError'));if(authParams.get('login')==='google')toast('Berhasil masuk dengan Google');if(authParams.has('authError')||authParams.has('login'))history.replaceState({},'',location.pathname);
load();


let pendingAvatar='';
async function saveProfileName(){const btn=$('saveNameBtn');const name=$('editName').value.trim();if(name.length<2)return toast('Nama minimal 2 karakter yaa.');btn.disabled=true;try{const r=await api('/api/profile',{method:'POST',body:JSON.stringify({name})});state.user=r.user;render();toast('Nama berhasil diganti.')}catch(e){toast(e.message)}finally{btn.disabled=false;btn.textContent='Simpan Nama'}}
async function pickAvatar(input){const file=input.files&&input.files[0];input.value='';if(!file)return;const ext=(file.name.split('.').pop()||'').toLowerCase();const known=['jpg','jpeg','png','webp','heic','heif','avif','gif'].includes(ext);if(!known&&!/^image\//.test(file.type||''))return toast('Foto harus JPG, PNG, WebP, HEIC, atau AVIF yaa.');if(file.size>12*1024*1024)return toast('Foto maksimal 12MB yaa.');toast('Foto lagi disiapkan yaa...');const draw=(source,width,height)=>{const side=Math.min(width,height);if(!side)throw new Error('empty');const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;canvas.getContext('2d').drawImage(source,(width-side)/2,(height-side)/2,side,side,0,0,512,512);return canvas.toDataURL('image/jpeg',0.85)};try{if(window.createImageBitmap){const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});try{pendingAvatar=draw(bitmap,bitmap.width,bitmap.height)}finally{if(bitmap.close)bitmap.close()}}else throw new Error('bitmap')}catch{try{pendingAvatar=await new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);const img=new Image();img.onload=()=>{try{resolve(draw(img,img.naturalWidth,img.naturalHeight))}catch(e){reject(e)}finally{URL.revokeObjectURL(url)}};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('decode'))};img.src=url})}catch{pendingAvatar=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{let data=String(reader.result||'');const mime={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif',avif:'image/avif',gif:'image/gif'}[ext];if(mime)data=data.replace(/^data:[^;]*;base64,/,'data:'+mime+';base64,');resolve(data)};reader.onerror=reject;reader.readAsDataURL(file)});$('avatarPreview').innerHTML='<span style="font-size:13px;line-height:1.25;text-align:center;padding:8px">Foto siap diproses server</span>';$('saveAvatarBtn').classList.remove('hidden');return toast('Format foto diproses server, tekan Simpan Foto Profil yaa.')}}$('avatarPreview').innerHTML=`<img src="${pendingAvatar}" alt="">`;$('saveAvatarBtn').classList.remove('hidden');toast('Preview siap, tekan Simpan Foto Profil yaa.')}
async function saveAvatar(){if(!pendingAvatar)return;const btn=$('saveAvatarBtn');btn.disabled=true;btn.textContent='Menyimpan Foto...';try{const r=await api('/api/profile/avatar',{method:'POST',body:JSON.stringify({image:pendingAvatar})});pendingAvatar='';btn.classList.add('hidden');state.user=r.user;render();toast('Foto profil berhasil diganti.')}catch(e){toast(e.message)}finally{btn.disabled=false}}
async function deleteAvatar(){if(!await comicConfirm({title:'Hapus foto profil?',message:'Foto profil kamu balik ke foto Google atau inisial nama yaa.',confirmText:'Ya, Hapus',danger:true}))return;pendingAvatar='';$('saveAvatarBtn')?.classList.add('hidden');try{const r=await api('/api/profile/avatar',{method:'DELETE'});state.user=r.user;render();toast('Foto profil dihapus.')}catch(e){toast(e.message)}}

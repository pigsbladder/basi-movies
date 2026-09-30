
let DATA=[];
let isAuthed=false;            // true once Google sign-in confirmed
let currentTab='movies';       // 'movies' | 'tv'

// ── SVG icons for the auth button ────────────────────────────────────────────
const ICON_LOGIN='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
const ICON_LOGOUT='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

// ── Auth state ────────────────────────────────────────────────────────────────
function applyAuthState(user){
  isAuthed=!!user;
  const btn=document.getElementById('AUTH-BTN');
  if(!btn)return;
  if(isAuthed){
    btn.innerHTML=ICON_LOGOUT;
    btn.title='Sign out';
    btn.classList.add('authed');
  } else {
    btn.innerHTML=ICON_LOGIN;
    btn.title='Sign in';
    btn.classList.remove('authed');
  }
  // Show/hide write-only controls
  const addBtn=document.getElementById('ADD-BTN');
  if(addBtn) addBtn.style.display=isAuthed?'':'none';
  // Re-render open expand panel so edit/delete appear or disappear
  if(expandedId!=null){
    const m=DATA.find(x=>x.id===expandedId);
    if(m){
      const xrow=document.getElementById('xrow-'+expandedId);
      if(xrow) xrow.innerHTML=xpanel(m);
      loadPoster(m);
    }
  }
}

function authAction(){
  if(isAuthed){
    auth.signOut();
  } else {
    const provider=new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(()=>{});
  }
}

// Boot auth listener as soon as the script loads
auth.onAuthStateChanged(applyAuthState);
let MOVIES_CACHE=null;         // cached movie dataset after first load
let TV_CACHE=null;             // cached TV dataset after first load

let filtered=[],decade='all',watchedF='all',collectionF='all',expandedId=null,curSort='title-asc',editingId=null,_pendingPlot='',_pendingImdb={};

const PLATFORM_ICONS={
  'Emby':'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  'Apple TV':'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>',
  'Fandango':'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><line x1="9" y1="12" x2="15" y2="12"/></svg>'
};
const RATING_BADGES={
  'G':      '<svg width="26" height="22" viewBox="0 0 26 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="24" height="20" rx="2" fill="white" stroke="#1a1a1a" stroke-width="1.8"/><text x="13" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="12" fill="#1a1a1a">G</text></svg>',
  'PG':     '<svg width="34" height="22" viewBox="0 0 34 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="32" height="20" rx="2" fill="white" stroke="#1a1a1a" stroke-width="1.8"/><text x="17" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="12" fill="#1a1a1a">PG</text></svg>',
  'PG-13':  '<svg width="48" height="22" viewBox="0 0 48 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="46" height="20" rx="2" fill="white" stroke="#1a1a1a" stroke-width="1.8"/><text x="24" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="12" fill="#1a1a1a">PG-13</text></svg>',
  'R':      '<svg width="26" height="22" viewBox="0 0 26 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="24" height="20" rx="2" fill="#1a1a1a" stroke="#1a1a1a" stroke-width="1.8"/><text x="13" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="12" fill="white">R</text></svg>',
  'NC-17':  '<svg width="54" height="22" viewBox="0 0 54 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="52" height="20" rx="2" fill="#1a1a1a" stroke="#1a1a1a" stroke-width="1.8"/><text x="27" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="12" fill="white">NC-17</text></svg>',
  'NR':     '<svg width="34" height="22" viewBox="0 0 34 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="32" height="20" rx="2" fill="none" stroke="#636366" stroke-width="1.5" stroke-dasharray="3 2"/><text x="17" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="700" font-size="11" fill="#86868b">NR</text></svg>',
  'TV-G':   '<svg width="44" height="22" viewBox="0 0 44 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="42" height="20" rx="2" fill="white" stroke="#1a1a1a" stroke-width="1.8"/><text x="22" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="11" fill="#1a1a1a">TV-G</text></svg>',
  'TV-PG':  '<svg width="52" height="22" viewBox="0 0 52 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="50" height="20" rx="2" fill="white" stroke="#1a1a1a" stroke-width="1.8"/><text x="26" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="11" fill="#1a1a1a">TV-PG</text></svg>',
  'TV-14':  '<svg width="50" height="22" viewBox="0 0 50 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="48" height="20" rx="2" fill="#1a1a1a" stroke="#1a1a1a" stroke-width="1.8"/><text x="25" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="11" fill="white">TV-14</text></svg>',
  'TV-MA':  '<svg width="54" height="22" viewBox="0 0 54 22" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="52" height="20" rx="2" fill="#1a1a1a" stroke="#1a1a1a" stroke-width="1.8"/><text x="27" y="15.5" text-anchor="middle" font-family="-apple-system,sans-serif" font-weight="800" font-size="11" fill="white">TV-MA</text></svg>',
};
function ratingBadge(r){return RATING_BADGES[r]||'';}
const PAGE=100;let rendered=0;
// ── Favorites (Firestore-backed, movies only) ─────────────────────────────────
// `favorite: true` lives on the Firestore movie doc — same pattern as my_rating.
// getFavs() derives a Set<id> from the in-memory MOVIES_CACHE so it's always
// consistent with what was loaded (no separate localStorage key needed).
const getFavs=()=>new Set((MOVIES_CACHE||[]).filter(m=>m.favorite===true).map(m=>m.id));
function toggleFav(id,e){
  e.stopPropagation();
  // Update the object in MOVIES_CACHE (DATA shares the same references)
  const m=(MOVIES_CACHE||[]).find(x=>x.id===id)||DATA.find(x=>x.id===id);
  if(!m)return;
  const wasOn=m.favorite===true;
  m.favorite=!wasOn;
  // Also sync the copy in DATA if it's a different array than MOVIES_CACHE
  const dm=DATA.find(x=>x.id===id);if(dm&&dm!==m)dm.favorite=!wasOn;
  // Update star button in the open xpanel (optimistic UI)
  const btn=document.getElementById('fav-'+id);
  if(btn){btn.classList.toggle('on',!wasOn);btn.title=!wasOn?'Remove from Favorites':'Add to Favorites';}
  // Keep Favorites tab badge count in sync
  _syncFavBadge();
  showToast(!wasOn?'⭐ Added to Favorites':'Removed from Favorites');
  // If currently viewing Favorites and un-starring, remove row from live view
  if(currentTab==='favorites'&&wasOn){
    const r=document.getElementById('r-'+id);
    const xr=r?.nextElementSibling;
    if(r)r.remove();if(xr&&xr.classList.contains('xrow'))xr.remove();
    filtered=filtered.filter(x=>x.id!==id);
    document.getElementById('RC').textContent=filtered.length.toLocaleString();
    updateStats();
    if(filtered.length===0)document.getElementById('ES').style.display='block';
  }
  // Persist to Firestore in background (movies collection only)
  db.collection('movies').doc(String(id)).update({favorite:!wasOn})
    .catch(err=>showToast('Save error: '+err.message));
}
function _syncFavBadge(){
  const btn=document.querySelector('.tab[data-tab="favorites"]');
  if(!btn)return;
  const cnt=getFavs().size;
  btn.textContent='★ Favorites'+(cnt?' ('+cnt+')':'');
}
// Ratings & watched state live on Firestore docs — ml() just derives _w
function ml(m){return{...m,_w:!!(m.last_watched)};}
const getCol=()=>currentTab==='tv'?'tvshows':'movies';

// ── Runtime normalizer ────────────────────────────────────────────────────
// Output format: "1h 10m" / "2h" / "45m". Accepts any of: "152", "152 min",
// "1h 30m", "2h", "45m", "2hr 5min". Idempotent — call freely on existing data.
function normalizeRuntime(val){
  if(!val||!val.trim())return val; // empty = leave as-is
  const v=val.trim();
  if(/season/i.test(v))return v; // "4 seasons" — leave TV alone
  let mins=null;
  let m;
  // "1h 30m" / "2hr 5min" — combined hours+minutes
  if((m=v.match(/^(\d+)\s*h(?:r|rs|ours?)?\s*(\d+)\s*m(?:in|ins|inutes?)?$/i))){
    mins=parseInt(m[1])*60+parseInt(m[2]);
  }
  // "2h" / "2hr" / "2hrs" — hours only
  else if((m=v.match(/^(\d+)\s*h(?:r|rs|ours?)?$/i))){
    mins=parseInt(m[1])*60;
  }
  // "152 min" / "152 minutes" / "45m" / plain "152" — minutes only
  else if((m=v.match(/^(\d+)\s*(?:m(?:in(?:ute)?s?)?)?$/i))){
    mins=parseInt(m[1]);
  }
  if(mins===null||mins<=0)return v; // unrecognised — leave unchanged
  const h=Math.floor(mins/60),mm=mins%60;
  if(h===0)return mm+'m';
  if(mm===0)return h+'h';
  return h+'h '+mm+'m';
}
// Alias for display sites — handles legacy "152 min" stored data on the fly
function fmtLen(v){return normalizeRuntime(v||'')||'';}
document.addEventListener('DOMContentLoaded',()=>{
  // Back-to-top button
  const btt=document.createElement('button');
  btt.id='BTT';
  btt.title='Back to top';
  btt.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>';
  btt.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
  document.body.appendChild(btt);
  window.addEventListener('scroll',()=>btt.classList.toggle('on',window.scrollY>400),{passive:true});

  // Seed auth button immediately (logged-out state) before Firebase responds
  const _ab=document.getElementById('AUTH-BTN');
  if(_ab){_ab.innerHTML=ICON_LOGIN;_ab.title='Sign in';}
  const _add=document.getElementById('ADD-BTN');
  if(_add) _add.style.display='none'; // hidden until auth confirmed

  async function init(){
    document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg">Loading library…</div></td></tr>';
    try{
      const snap=await db.collection('movies').get();
      const data=snap.docs.map(d=>({...d.data()})).sort((a,b)=>a.title.localeCompare(b.title));
      MOVIES_CACHE=data;DATA=data;
      buildAlpha();go();setupSearch();setupKB();setupIS();setupRTInput();
      applyColPrefs();syncColPrefs();
      _syncFavBadge(); // seed Favorites tab badge from loaded Firestore data
    }catch(err){
      document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg" style="color:var(--red)">Firebase error: '+err.message+'</div></td></tr>';
    }
  }
  init();
});
function buildAlpha(){const chars='#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');document.getElementById('AI').innerHTML=chars.map(c=>`<button class="abtn" onclick="jumpTo('${c}')" id="ab-${c}">${c}</button>`).join('');}
function jumpTo(l){
  document.querySelectorAll('.abtn').forEach(b=>b.classList.remove('on'));
  const ab=document.getElementById('ab-'+l);if(ab)ab.classList.add('on');
  const tgt=l==='#'?filtered.find(m=>!/^[a-z]/i.test(m.title)):filtered.find(m=>m.title.toUpperCase().startsWith(l));
  if(!tgt)return;
  const idx=filtered.indexOf(tgt);
  if(idx<0)return;
  // Render rows in PAGE chunks until the target row exists in the DOM
  while(rendered<=idx&&rendered<filtered.length)renderRows();
  setTimeout(()=>{
    const r=document.getElementById('r-'+tgt.id);
    if(r)r.scrollIntoView({behavior:'smooth',block:'center'});
  },50);
}
function updateStats(){
  let all;
  if(currentTab==='favorites'){
    // Stats are scoped to all favorited movies (not just the current filter view)
    all=(MOVIES_CACHE||DATA).filter(m=>m.favorite===true).map(ml);
  }else{
    all=DATA.map(ml);
  }
  const tot=all.length,w=all.filter(m=>m._w||m.last_watched).length,
        ma=all.filter(m=>m.movies_anywhere==='Yes').length,
        lc=all.filter(m=>m.local_version==='Yes').length,
        pct=tot?Math.round(w/tot*100):0;
  document.getElementById('sT').textContent=tot.toLocaleString();
  document.getElementById('sW').textContent=w.toLocaleString();
  document.getElementById('sMA').textContent=ma.toLocaleString();
  document.getElementById('sLC').textContent=lc.toLocaleString();
  document.getElementById('sPct').textContent=pct+'%';
  document.getElementById('sPB').style.width=pct+'%';
}
function setTab(el,tab){
  if(tab===currentTab)return;
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('on'));
  el.classList.add('on');
  currentTab=tab;
  _applyTabUI(tab);
  _resetTabFilters();
  _loadTabData(tab);
}

// Update all UI chrome for the selected tab
function _applyTabUI(tab){
  const isTV=tab==='tv';
  const isFav=tab==='favorites';
  // Stats label
  const lbl=document.getElementById('sTabLabel');
  if(lbl)lbl.textContent=isFav?'Favorites':isTV?'Shows':'Movies';
  // MA / Local stats — hide for TV and Favorites (favorites shows its own scoped counts)
  ['sep-ma','stat-ma','sep-lc','stat-lc'].forEach(id=>{
    const el=document.getElementById(id);
    if(el)el.style.display=(isTV||isFav)?'none':'';
  });
  // MA / Local filter dropdowns — hide for TV only
  const fMA=document.getElementById('fMA');
  const fLocal=document.getElementById('fLocal');
  if(fMA)fMA.style.display=isTV?'none':'';
  if(fLocal)fLocal.style.display=isTV?'none':'';
  // MA column — hide entirely in TV mode only (favorites still shows movies data)
  const tbl=document.querySelector('table');
  if(tbl)tbl.classList.toggle('tv-mode',isTV);
  // MA field in modal — hide for TV (Local Copy stays visible)
  const maField=document.getElementById('AM-ma-field');
  if(maField)maField.style.display=isTV?'none':'';
  // Add button — hidden in Favorites (you can't add directly to favorites)
  const addBtn=document.getElementById('ADD-BTN');
  if(addBtn){
    addBtn.style.display=isFav?'none':'';
    if(!isFav)addBtn.innerHTML=
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> '+(isTV?'Add Show':'Add Movie');
  }
  // Empty state icon / message
  const es=document.getElementById('ES');
  if(es){
    es.querySelector('.ico').innerHTML=isFav?'&#11088;':'&#127916;';
    es.querySelector('h3').textContent=isFav?'No favorites yet — open any movie and click the star':isTV?'No shows found':'No results found';
    const esP=es.querySelector('p');
    if(esP)esP.textContent=isFav?'Stars appear to the left of the poster in any movie\'s detail panel':'Try adjusting your search or filters';
  }
  // Keep Favorites tab badge in sync with current count
  _syncFavBadge();
}

// Reset all filters/search to defaults before switching tabs
function _resetTabFilters(){
  decade='all'; watchedF='all'; collectionF='all';
  ['pc-christmas','pc-musicals'].forEach(id=>{const p=document.getElementById(id);if(p)p.classList.remove('on');});
  const si=document.getElementById('SI');
  if(si)si.value='';
  document.getElementById('SX').classList.remove('on');
  document.querySelectorAll('.pill').forEach(p=>{
    const groups=['All','Pre-60s','60s','70s','80s','90s','00s','10s','20s','Watched','Unwatched'];
    if(groups.includes(p.textContent)){p.classList.toggle('on',p.textContent==='All');}
  });
  ['fPlat','fFmt','fRat','fMA','fLocal','SS'].forEach(id=>{
    const el=document.getElementById(id);
    if(el)el.selectedIndex=0;
  });
  if(expandedId!==null){
    const p=document.getElementById('xp-'+expandedId),r=document.getElementById('r-'+expandedId);
    if(p)p.classList.remove('on');if(r)r.classList.remove('exp-on');
    expandedId=null;
  }
}

// Load data for the given tab (uses cache if available, otherwise fetches from Firestore)
async function _loadTabData(tab){
  // Favorites always sources from the movies collection
  if(tab==='favorites'){
    if(MOVIES_CACHE){DATA=MOVIES_CACHE;buildAlpha();go();return;}
    document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg">Loading…</div></td></tr>';
    try{
      const snap=await db.collection('movies').get();
      const data=snap.docs.map(d=>({...d.data()})).sort((a,b)=>a.title.localeCompare(b.title));
      MOVIES_CACHE=data;DATA=data;buildAlpha();go();
    }catch(err){
      document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg" style="color:var(--red)">Firebase error: '+err.message+'</div></td></tr>';
    }
    return;
  }
  const isTV=tab==='tv';
  const cached=isTV?TV_CACHE:MOVIES_CACHE;
  if(cached){DATA=cached;buildAlpha();go();return;}
  const colName=isTV?'tvshows':'movies';
  document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg">Loading…</div></td></tr>';
  try{
    const snap=await db.collection(colName).get();
    const data=snap.docs.map(d=>({...d.data()})).sort((a,b)=>a.title.localeCompare(b.title));
    if(isTV)TV_CACHE=data;else MOVIES_CACHE=data;
    DATA=data;buildAlpha();go();
  }catch(err){
    document.getElementById('TB').innerHTML='<tr><td colspan="12"><div class="load-msg" style="color:var(--red)">Firebase error: '+err.message+'</div></td></tr>';
  }
}
function setF(type,val,el){
  if(type==='decade')decade=val;
  else if(type==='watched')watchedF=val;
  else if(type==='collection'){
    // Toggle: clicking an active collection pill turns it off
    if(collectionF===val){collectionF='all';el.classList.remove('on');go();return;}
    collectionF=val;
    // Deactivate all other collection pills
    ['pc-christmas','pc-musicals'].forEach(id=>{const p=document.getElementById(id);if(p)p.classList.remove('on');});
  }
  const groups={decade:['All','Pre-60s','60s','70s','80s','90s','00s','10s','20s'],watched:['All','Watched','Unwatched']};
  if(type!=='collection')document.querySelectorAll('.pill').forEach(p=>{if(groups[type].includes(p.textContent))p.classList.remove('on');});
  el.classList.add('on');go();
}
function go(){
  const q=document.getElementById('SI').value.toLowerCase().trim(),
        plat=document.getElementById('fPlat').value,
        fmt=document.getElementById('fFmt').value,
        rat=document.getElementById('fRat').value,
        ma=document.getElementById('fMA').value,
        loc=document.getElementById('fLocal').value;
  curSort=document.getElementById('SS').value;
  let res=DATA.map(ml);
  // Favorites tab: scope to favorited movies only
  if(currentTab==='favorites')res=res.filter(m=>m.favorite===true);
  if(q)res=res.filter(m=>m.title.toLowerCase().includes(q)||m.displayTitle.toLowerCase().includes(q)||String(m.year).includes(q));
  const dr={pre60:[0,1959],'60s':[1960,1969],'70s':[1970,1979],'80s':[1980,1989],'90s':[1990,1999],'00s':[2000,2009],'10s':[2010,2019],'20s':[2020,2099]};
  if(decade!=='all'){const[lo,hi]=dr[decade];res=res.filter(m=>m.year>=lo&&m.year<=hi);}
  if(watchedF==='yes')res=res.filter(m=>m._w||m.last_watched);
  if(watchedF==='no')res=res.filter(m=>!m._w&&!m.last_watched);
  if(plat!=='all')res=res.filter(m=>m.platform===plat);
  if(fmt!=='all')res=res.filter(m=>m.format===fmt);
  if(rat!=='all')res=res.filter(m=>m.rating===rat);
  if(ma!=='all')res=res.filter(m=>m.movies_anywhere===ma);
  if(loc!=='all')res=res.filter(m=>m.local_version===loc);
  if(collectionF!=='all')res=res.filter(m=>Array.isArray(m.collections)&&m.collections.includes(collectionF));
  const[sk,sd]=curSort.split('-');
  res.sort((a,b)=>{
    let av,bv;
    if(sk==='title'){av=a.title.toLowerCase();bv=b.title.toLowerCase();}
    else if(sk==='year'){av=a.year;bv=b.year;}
    else if(sk==='rt'){av=parseFloat(a.rt_score)||0;bv=parseFloat(b.rt_score)||0;}
    else if(sk==='my'){av=a.my_rating;bv=b.my_rating;}
    else if(sk==='watched'){av=a.last_watched||'';bv=b.last_watched||'';}
    else if(sk==='added'){av=a.date_added||'';bv=b.date_added||'';}
    else{av=a.title.toLowerCase();bv=b.title.toLowerCase();}
    if(av<bv)return sd==='asc'?-1:1;
    if(av>bv)return sd==='asc'?1:-1;
    return 0;
  });
  filtered=res;
  const isAlpha=curSort==='title-asc'||curSort==='title-desc';
  document.getElementById('AB').classList.toggle('on',isAlpha);
  updateStats();rendered=0;
  document.getElementById('TB').innerHTML='';
  renderRows();
  document.getElementById('RC').textContent=filtered.length.toLocaleString();
}
function renderRows(){
  const tb=document.getElementById('TB'),es=document.getElementById('ES');
  if(filtered.length===0){es.style.display='block';return;}
  es.style.display='none';
  const end=Math.min(rendered+PAGE,filtered.length);
  const frag=document.createDocumentFragment();
  for(let i=rendered;i<end;i++){
    const m=filtered[i];
    const tr=document.createElement('tr');
    tr.id='r-'+m.id;
    tr.innerHTML=rowHTML(m);
    tr.onclick=e=>expand(m.id,e);
    frag.appendChild(tr);
    const xtr=document.createElement('tr');
    xtr.className='xrow';
    xtr.innerHTML='<td colspan="12"><div class="xpanel" id="xp-'+m.id+'">'+xpanel(m)+'</div></td>';
    frag.appendChild(xtr);
  }
  tb.appendChild(frag);
  rendered=end;
}
function setupIS(){
  const obs=new IntersectionObserver(e=>{if(e[0].isIntersecting&&rendered<filtered.length)renderRows();},{rootMargin:'400px'});
  obs.observe(document.getElementById('SEN'));
}
function rowHTML(m){
  const isW=m._w||m.last_watched,
        rt=parseFloat(m.rt_score)||0,
        rtC=m.rt_score?(rt>=75?'rt-hi':rt>=50?'rt-md':'rt-lo'):'rt-no',
        rtIcon=m.rt_score?(rt>=60?'<img src="assets/tomato.svg" style="width:13px;height:13px;vertical-align:middle;margin-right:3px">':'<img src="assets/splat.svg" style="width:13px;height:13px;vertical-align:middle;margin-right:3px">'):'',
        pC={'Emby':'p-emby','Apple TV':'p-apple','Fandango':'p-fandango'}[m.platform]||'',
        pI=PLATFORM_ICONS[m.platform]||'',
        fC={'4K':'f-4k','HD':'f-hd','SD':'f-sd'}[m.format]||'f-hd',
        lw=m.last_watched?new Date(m.last_watched).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'',
        ynL=m.local_version==='Yes'?'<span class="y">&#10003;</span>':'',
        ynM=m.movies_anywhere==='Yes'?'<span class="y">&#10003;</span>':m.movies_anywhere==='N/A'?'<span class="na">N/A</span>':'',
        tHTML=m.article?'<span class="art">'+m.article+'</span>'+m.title:m.title;
  return '<td><button class="wbtn'+(isW?' on':'')+'" onclick="toggleW('+m.id+',event)">'+'&#10003;'+'</button></td>'+
    '<td class="tc">'+tHTML+'</td>'+
    '<td class="hmd">'+m.year+'</td>'+
    '<td class="hmd">'+rtIcon+'<span class="sb '+rtC+'">'+(m.rt_score||'')+'</span></td>'+
    '<td class="hm">'+ratingBadge(m.rating)+'</td>'+
    '<td class="hm">'+(m.platform?'<span class="pb '+pC+'">'+pI+' '+m.platform+'</span>':'')+'</td>'+
    '<td class="hm">'+(m.format?'<span class="fb2 '+fC+'">'+m.format+'</span>':'')+'</td>'+
    '<td class="hm">'+ynL+'</td>'+
    '<td class="hm">'+ynM+'</td>'+
    '<td class="hm" style="font-size:14px;color:var(--text2)">'+(fmtLen(m.length)||'')+'</td>'+
    '<td class="hmd" style="font-size:14px;color:var(--text2)">'+lw+'</td>'+
    '<td>'+buildStars(m.id,m.my_rating)+'</td>';
}
function xpanel(m){
  const lw=m.last_watched?new Date(m.last_watched).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}):'Never',
        rt=parseFloat(m.rt_score)||0,rtC=m.rt_score?(rt>=75?'rt-hi':rt>=50?'rt-md':'rt-lo'):'rt-no',
        rtIcon=m.rt_score?(rt>=60?'<img src="assets/tomato.svg" style="width:14px;height:14px;vertical-align:middle;margin-right:4px">':'<img src="assets/splat.svg" style="width:14px;height:14px;vertical-align:middle;margin-right:4px">'):'';
  const colBadges=Array.isArray(m.collections)&&m.collections.length
    ?'<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">'+
      m.collections.map(c=>'<span class="col-badge">'+(c==='christmas'?'🎄 Christmas':c==='musicals'?'🎵 Musicals':c)+'</span>').join('')+
      '</div>':''
  // Fav star — movies and favorites tabs only (not TV shows)
  const favOn=currentTab!=='tv'&&m.favorite===true;
  const favBtn=currentTab!=='tv'
    ?'<button class="fav-btn'+(favOn?' on':'')+'" id="fav-'+m.id+'" onclick="toggleFav('+m.id+',event)" title="'+(favOn?'Remove from Favorites':'Add to Favorites')+'">&#9733;</button>'
    :'';
  return '<div style="display:flex;align-items:center;gap:10px;flex-shrink:0">'+
    favBtn+
    '<div style="position:relative">'+
    '<div class="xph xph-loading" id="xph-'+m.id+'">&#127916;</div>'+
    '<button onclick="openPosterPicker('+m.id+',event)" style="display:block;width:100%;margin-top:5px;background:none;border:1px solid rgba(255,255,255,.07);border-radius:var(--r6);color:var(--text3);font-size:11px;font-family:var(--font);cursor:pointer;padding:4px;transition:var(--ease)" onmouseover="this.style.borderColor=\'var(--accent)\';this.style.color=\'var(--accent)\'" onmouseout="this.style.borderColor=\'rgba(255,255,255,.07)\';this.style.color=\'var(--text3)\'">🔍 Fix Poster</button>'+
    '</div>'+
    '</div>'+
    '<div class="xdet">'+
    '<div class="xf"><label>Full Title</label><div class="v">'+m.displayTitle+'</div></div>'+
    '<div class="xf"><label>Year</label><div class="v">'+m.year+'</div></div>'+
    '<div class="xf"><label>RT Score</label><div class="v">'+rtIcon+'<span class="sb '+rtC+'">'+(m.rt_score||'')+'</span></div></div>'+
    '<div class="xf"><label>Rating</label><div class="v">'+ratingBadge(m.rating)+'</div></div>'+
    '<div class="xf"><label>Platform</label><div class="v">'+(m.platform?'<span class="pb '+({'Emby':'p-emby','Apple TV':'p-apple','Fandango':'p-fandango'}[m.platform]||'')+'">'+m.platform+'</span>':'')+'</div></div>'+
    '<div class="xf"><label>Format</label><div class="v">'+(m.format||'')+'</div></div>'+
    (currentTab!=='tv'?'<div class="xf"><label>Local Copy</label><div class="v">'+m.local_version+'</div></div>':'')+
    (currentTab!=='tv'?'<div class="xf"><label>Movies Anywhere</label><div class="v">'+m.movies_anywhere+'</div></div>':'')+
    '<div class="xf"><label>'+(currentTab==='tv'?'Seasons':'Length')+'</label><div class="v">'+(fmtLen(m.length)||'')+'</div></div>'+
    '<div class="xf"><label>Last Watched</label><div class="v">'+lw+'</div></div>'+
    '<div class="xf"><label>My Rating</label><div class="v">'+buildStars(m.id,m.my_rating)+'</div></div>'+
    (m.imdb_rating?'<div class="xf"><label>IMDB Score</label><div class="v"><span style="color:var(--amber);font-weight:600">⭐ '+m.imdb_rating+'</span><span style="color:var(--text3);font-size:11px"> / 10</span></div></div>':'')+
    colBadges+
    (m.plot?'<div class="xf" style="grid-column:1/-1;border-top:1px solid var(--border);padding-top:12px;margin-top:2px"><label>Plot Synopsis</label><div class="v" style="font-size:13px;color:var(--text2);line-height:1.6;font-weight:400">'+m.plot+'</div></div>':'')+
    '</div>'+
    '<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px">'+
      (m.imdb_url?'<a href="'+m.imdb_url+'" target="_blank" rel="noopener" class="edit-btn" onclick="event.stopPropagation()" style="text-decoration:none">'+
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>'+
        ' IMDB</a>':'')+
      (isAuthed?'<button class="edit-btn" onclick="openEditModal('+m.id+',event)">'+
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'+
        ' Edit'+
      '</button>':'')+
      (isAuthed?'<button class="del-btn" onclick="confirmDelete('+m.id+',event)">'+
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>'+
        ' Remove'+
      '</button>':'')+
    '</div>';
}
function buildStars(id,r){
  let h='<div class="stars">';
  for(let i=1;i<=5;i++)h+='<span class="star'+(i<=r?' on':'')+'" onclick="setRating('+id+','+i+',event)" onmouseover="hoverS('+id+','+i+')" onmouseout="resetS('+id+')">&#9733;</span>';
  return h+'</div>';
}
function setRating(id,v,e){
  e.stopPropagation();
  const m=DATA.find(x=>x.id===id);if(!m)return;
  const nv=m.my_rating===v?0:v;
  // Optimistic UI — update in-memory and DOM immediately
  m.my_rating=nv;
  document.querySelectorAll('#r-'+id+' .star').forEach((s,i)=>s.classList.toggle('on',i<nv));
  showToast(nv?'Rated '+nv+' ★':'Rating cleared');
  // Persist to Firestore in background
  db.collection(getCol()).doc(String(id)).update({my_rating:nv}).catch(err=>showToast('Save error: '+err.message));
}
function hoverS(id,v){document.querySelectorAll('#r-'+id+' .star').forEach((s,i)=>s.classList.toggle('on',i<v));}
function resetS(id){const m=DATA.find(x=>x.id===id);if(!m)return;document.querySelectorAll('#r-'+id+' .star').forEach((s,i)=>s.classList.toggle('on',i<m.my_rating));}
function toggleW(id,e){
  e.stopPropagation();
  const m=DATA.find(x=>x.id===id);if(!m)return;
  const isNow=!!(m._w||m.last_watched),ns=!isNow,today=ns?new Date().toISOString().split('T')[0]:'';
  // Optimistic UI — update in-memory and DOM immediately
  m.last_watched=today;m._w=ns;
  const btn=document.querySelector('#r-'+id+' .wbtn');
  if(btn){btn.classList.toggle('on',ns);btn.innerHTML='&#10003;';}
  updateStats();showToast(ns?'✓ Marked as watched':'Marked as unwatched');
  // Persist to Firestore in background
  db.collection(getCol()).doc(String(id)).update({last_watched:today}).catch(err=>showToast('Save error: '+err.message));
}
// ── Poster loading ────────────────────────────────────────────────────────────
const PC='basi_posters';

// Creates an <img> with crossOrigin="anonymous" set BEFORE src (required for
// canvas pixel access via ColorThief — must precede src assignment).
// onLoad(imgEl) is called once the image has fully loaded.
function _setPosterImg(el, src, alt, onLoad){
  const img=document.createElement('img');
  img.crossOrigin='anonymous'; // must be set before .src
  img.alt=alt;
  if(onLoad) img.addEventListener('load',()=>onLoad(img),{once:true});
  img.src=src;
  el.innerHTML='';
  el.appendChild(img);
}

// Extract dominant colour from poster and apply a subtle gradient tint to the
// expand panel. Falls back silently if CORS blocks canvas read.
function applyPosterTint(id, img){
  try{
    if(typeof ColorThief==='undefined') return;
    const ct=new ColorThief();
    const [r,g,b]=ct.getColor(img);
    const xp=document.getElementById('xp-'+id);
    if(!xp) return;
    // Gradient: saturated near the poster, fades to transparent on the right
    xp.style.background=`linear-gradient(to right, rgba(${r},${g},${b},.12) 0%, rgba(${r},${g},${b},.04) 45%, transparent 100%)`;
    // Only override text colour if dominant colour is unusually bright (rare for movie posters)
    const bright=(r*299+g*587+b*114)/1000;
    if(bright>160) xp.style.color='rgba(0,0,0,.85)';
  }catch(err){/* canvas tainted (CORS) or ColorThief unavailable — no tint */}
}

// Clear tint when panel collapses
function resetPosterTint(id){
  const xp=document.getElementById('xp-'+id);
  if(!xp) return;
  xp.style.background='';
  xp.style.color='';
}
const gPC=()=>{try{return JSON.parse(localStorage.getItem(PC)||'{}')}catch{return{}}};
const sPC=(id,url)=>{const c=gPC();c[id]=url;localStorage.setItem(PC,JSON.stringify(c))};

function posterRetryBtn(id){
  return '<button onclick="retryPoster('+id+',event)" title="Retry poster lookup" style="position:absolute;inset:0;width:100%;height:100%;background:transparent;border:none;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--text3);font-size:20px">&#127916;<span style="font-size:9px;font-family:var(--font);font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text3)">retry</span></button>';
}
function retryPoster(id,e){
  e.stopPropagation();
  const c=gPC();delete c[id];localStorage.setItem(PC,JSON.stringify(c));
  const m=DATA.find(x=>x.id===id);if(m)loadPoster(m);
}
async function loadPoster(m){
  const el=document.getElementById('xph-'+m.id);
  if(!el)return;
  const tint=img=>applyPosterTint(m.id,img);
  // 1. Use poster_url already stored on the Firestore doc (from enrichment run)
  if(m.poster_url){
    el.classList.remove('xph-loading');
    _setPosterImg(el,m.poster_url,m.displayTitle,tint);
    return;
  }
  // 2. Fall back to localStorage cache
  const cached=gPC()[m.id];
  if(cached){
    el.classList.remove('xph-loading');
    if(cached!=='N/A')_setPosterImg(el,cached,m.displayTitle,tint);
    else el.innerHTML=posterRetryBtn(m.id);
    return;
  }
  // 3. Live OMDB fetch
  el.classList.add('xph-loading');
  const key=localStorage.getItem('omdb_key')||'';
  try{
    const res=await fetch('https://www.omdbapi.com/?t='+encodeURIComponent(m.displayTitle)+'&y='+m.year+'&apikey='+key+'&r=json');
    const d=await res.json();
    const poster=(d.Poster&&d.Poster!=='N/A')?d.Poster:null;
    sPC(m.id,poster||'N/A');
    el.classList.remove('xph-loading');
    if(poster)_setPosterImg(el,poster,m.displayTitle,tint);
    else el.innerHTML=posterRetryBtn(m.id);
  }catch{
    el.classList.remove('xph-loading');
    el.innerHTML=posterRetryBtn(m.id);
  }
}

function expand(id,e){
  if(e.target.closest('.wbtn')||e.target.closest('.star'))return;
  const p=document.getElementById('xp-'+id),r=document.getElementById('r-'+id);
  if(!p)return;
  if(expandedId===id){p.classList.remove('on');r.classList.remove('exp-on');resetPosterTint(id);expandedId=null;}
  else{
    if(expandedId){const pp=document.getElementById('xp-'+expandedId),pr=document.getElementById('r-'+expandedId);if(pp)pp.classList.remove('on');if(pr)pr.classList.remove('exp-on');resetPosterTint(expandedId);}
    p.classList.add('on');r.classList.add('exp-on');expandedId=id;
    const m=DATA.find(x=>x.id===id);if(m)loadPoster(m);
  }
}
function setupSearch(){
  const i=document.getElementById('SI'),x=document.getElementById('SX');
  i.addEventListener('input',()=>{x.classList.toggle('on',i.value.length>0);go();});
}
function setupRTInput(){
  const rt=document.getElementById('amRT');
  if(!rt)return;
  rt.addEventListener('input',()=>{
    // Strip everything except digits
    const digits=rt.value.replace(/[^\d]/g,'');
    if(!digits){rt.value='';return;}
    // Cap at 100
    const n=Math.min(parseInt(digits,10),100);
    // Rewrite value with % and move cursor before it
    rt.value=n+'%';
    // Place caret before the % so typing continues naturally
    rt.setSelectionRange(rt.value.length-1,rt.value.length-1);
  });
}
function clearSearch(){const i=document.getElementById('SI');i.value='';document.getElementById('SX').classList.remove('on');go();i.focus();}
function setupKB(){
  document.addEventListener('keydown',e=>{
    const t=document.activeElement.tagName;
    if(t==='INPUT'||t==='SELECT'){if(e.key==='Escape'){clearSearch();document.activeElement.blur();}return;}
    if(e.key==='/')  {e.preventDefault();document.getElementById('SI').focus();}
    if(e.key==='r'||e.key==='R')randomPick();
    if(e.key==='Escape'){closeModal();closeConfirmModal();}
  });
  // Click outside expanded row → close it
  document.addEventListener('click',e=>{
    if(expandedId===null)return;
    if(e.target.closest('#TB'))return;       // row/panel clicks handled by expand()
    if(e.target.closest('.mover'))return;    // modal clicks
    if(e.target.closest('.hdr,.fbar,.abar,.stats,.ri'))return; // UI chrome
    const p=document.getElementById('xp-'+expandedId);
    const r=document.getElementById('r-'+expandedId);
    if(p)p.classList.remove('on');
    if(r)r.classList.remove('exp-on');
    expandedId=null;
  });
}
function randomPick(){
  const pool=filtered.length>0?filtered:DATA.map(ml);
  if(!pool.length){showToast('No '+(currentTab==='tv'?'shows':'movies')+'!');return;}
  const m=pool[Math.floor(Math.random()*pool.length)];
  document.getElementById('MT').textContent=m.displayTitle;
  // Show shimmer poster immediately
  document.getElementById('MPW').innerHTML='<div class="mph mph-rand xph-loading"></div>';
  const rt=parseFloat(m.rt_score)||0,rtC=m.rt_score?(rt>=75?'rt-hi':rt>=50?'rt-md':'rt-lo'):'',
        rtIcon=m.rt_score?(rt>=60?'<img src="assets/tomato.svg" style="width:13px;height:13px;vertical-align:middle;margin-right:3px">':'<img src="assets/splat.svg" style="width:13px;height:13px;vertical-align:middle;margin-right:3px">'):'';
  document.getElementById('MM').innerHTML=
    '<span style="color:var(--text2);font-size:14px">'+m.year+'</span>'+
    (m.rt_score?rtIcon+'<span class="sb '+rtC+'">'+m.rt_score+' RT</span>':'')+
    (m.rating?'<span class="rb">'+m.rating+'</span>':'')+
    (m.format?'<span class="fb2 f-'+m.format.toLowerCase()+'">'+m.format+'</span>':'')+
    (m.platform?'<span class="pb '+({'Emby':'p-emby','Apple TV':'p-apple','Fandango':'p-fandango'}[m.platform]||'')+'">'+m.platform+'</span>':'')+
    (m.length?'<span style="color:var(--text3);font-size:12px">'+fmtLen(m.length)+'</span>':'');
  document.getElementById('RM').classList.add('on');
  loadRandomPoster(m);
}
async function loadRandomPoster(m){
  const pw=document.getElementById('MPW');
  if(!pw)return;
  // 1. Use poster_url from Firestore doc if available
  if(m.poster_url){
    pw.innerHTML='<div class="mph mph-rand"><img src="'+m.poster_url+'" alt="'+m.displayTitle+'"></div>';
    return;
  }
  // 2. localStorage cache
  const cached=gPC()[m.id];
  if(cached&&cached!=='N/A'){
    pw.innerHTML='<div class="mph mph-rand"><img src="'+cached+'" alt="'+m.displayTitle+'"></div>';
    return;
  }
  if(cached==='N/A'){
    pw.innerHTML='<div class="mph mph-rand">&#127916;</div>';
    return;
  }
  // 3. Live OMDB fetch
  const key=localStorage.getItem('omdb_key')||'';
  try{
    const res=await fetch('https://www.omdbapi.com/?t='+encodeURIComponent(m.displayTitle)+'&y='+m.year+'&apikey='+key+'&r=json');
    const d=await res.json();
    const poster=(d.Poster&&d.Poster!=='N/A')?d.Poster:null;
    sPC(m.id,poster||'N/A');
    if(pw&&document.getElementById('MT').textContent===m.displayTitle){
      pw.innerHTML=poster
        ?'<div class="mph mph-rand"><img src="'+poster+'" alt="'+m.displayTitle+'"></div>'
        :'<div class="mph mph-rand">&#127916;</div>';
    }
  }catch{
    if(pw)pw.innerHTML='<div class="mph mph-rand">&#127916;</div>';
  }
}
function closeModal(){document.getElementById('RM').classList.remove('on');}
function exportCSV(){
  const h=['Title','Year','RT Score','Rating','Platform','Local','Movies Anywhere','Format','Length','Last Watched','My Rating'];
  const rows=filtered.map(m=>['"'+m.displayTitle+'"',m.year,m.rt_score,m.rating,m.platform,m.local_version,m.movies_anywhere,m.format,m.length,m.last_watched||'',m.my_rating]);
  const csv=[h.join(','),...rows.map(r=>r.join(','))].join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=currentTab==='tv'?'basi-tvshows.csv':'basi-movies.csv';a.click();
  URL.revokeObjectURL(url);showToast('Exported '+filtered.length+' titles');
}
let tt;

// ── Add / Edit Movie ──────────────────────────────────────────────────────────
function _resetAmForm(){
  _pendingPlot='';_pendingImdb={};
  ['amTitle','amDisplayTitle','amRT','amLength'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  ['amArticle','amRating'].forEach(id=>{const el=document.getElementById(id);if(el)el.selectedIndex=0;});
  document.getElementById('amYear').value=new Date().getFullYear();
  document.getElementById('amWatched').value='';
  // Sensible defaults for new additions — openEditModal explicitly overrides these for edits
  document.getElementById('amPlatform').value='Emby';
  document.getElementById('amFormat').value='HD';
  document.getElementById('amLocal').value='No';
  document.getElementById('amMA').value='No';
  document.getElementById('amColChristmas').checked=false;
  document.getElementById('amColMusicals').checked=false;
  document.getElementById('AME').classList.remove('on');
  document.getElementById('AME').textContent='';
}
function _openAmModal(){
  document.getElementById('AM-lkrow').style.display='none';
  document.getElementById('AM-keyrow').style.display='none';
  document.getElementById('AM-lkst').textContent='';
  document.getElementById('AM').classList.add('on');
  setTimeout(()=>document.getElementById('amTitle').focus(),100);
  const titleEl=document.getElementById('amTitle');
  titleEl.oninput=()=>{
    document.getElementById('AM-lkrow').style.display=titleEl.value.trim()?'flex':'none';
    if(!titleEl.value.trim())document.getElementById('AM-keyrow').style.display='none';
  };
}
// Sync rating options + length label to current tab context
function _syncModalToTab(isTV){
  // Rebuild rating dropdown with correct options for movies vs TV
  const rEl=document.getElementById('amRating');
  if(rEl){
    const cur=rEl.value; // preserve current selection if editing
    const opts=isTV
      ?[['','—'],['TV-G','TV-G'],['TV-PG','TV-PG'],['TV-14','TV-14'],['TV-MA','TV-MA'],['NR','NR']]
      :[[''  ,'—'],['G','G'],['PG','PG'],['PG-13','PG-13'],['R','R'],['NC-17','NC-17'],['NR','NR']];
    rEl.innerHTML=opts.map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
    // Re-select if the value still exists in new option set
    if([...rEl.options].some(o=>o.value===cur))rEl.value=cur;
  }
  // Relabel Length → Seasons for TV
  const lenLabel=document.getElementById('AM-len-label');
  if(lenLabel)lenLabel.textContent=isTV?'Seasons':'Length';
  const lenInput=document.getElementById('amLength');
  if(lenInput)lenInput.placeholder=isTV?'e.g. 4 seasons':'e.g. 2h 32m';
}

function openAddModal(){
  editingId=null;
  _resetAmForm();
  const isTV=currentTab==='tv';
  document.getElementById('AM-mlbl').textContent=isTV?'+ Add Show':'+ Add Movie';
  document.getElementById('AMSave').innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Add to Library';
  // For TV: hide only Movies Anywhere field — Local Copy stays editable
  const maField=document.getElementById('AM-ma-field');
  if(maField)maField.style.display=isTV?'none':'';
  if(isTV)document.getElementById('amMA').value='N/A';
  _syncModalToTab(isTV);
  _openAmModal();
}
function openEditModal(id,e){
  e.stopPropagation();
  const m=DATA.find(x=>x.id===id);if(!m)return;
  editingId=id;
  _resetAmForm();
  // Pre-populate with existing data
  document.getElementById('amArticle').value=m.article||'';
  document.getElementById('amTitle').value=m.title;
  document.getElementById('amDisplayTitle').value=m.displayTitle;
  document.getElementById('amYear').value=m.year;
  document.getElementById('amRT').value=m.rt_score||'';
  document.getElementById('amRating').value=m.rating||'';
  document.getElementById('amPlatform').value=m.platform||'';
  document.getElementById('amFormat').value=m.format||'';
  document.getElementById('amLength').value=fmtLen(m.length)||'';
  document.getElementById('amWatched').value=m.last_watched||'';
  document.getElementById('amLocal').value=m.local_version||'No';
  document.getElementById('amMA').value=m.movies_anywhere||'No';
  const cols=Array.isArray(m.collections)?m.collections:[];
  document.getElementById('amColChristmas').checked=cols.includes('christmas');
  document.getElementById('amColMusicals').checked=cols.includes('musicals');
  const isTV=currentTab==='tv';
  document.getElementById('AM-mlbl').textContent=isTV?'✏️ Edit Show':'✏️ Edit Movie';
  document.getElementById('AMSave').innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Save Changes';
  // TV: hide only Movies Anywhere — Local Copy stays editable
  const maFieldE=document.getElementById('AM-ma-field');
  if(maFieldE)maFieldE.style.display=isTV?'none':'';
  _syncModalToTab(isTV);
  _openAmModal();
}
function closeAddModal(){
  document.getElementById('AM').classList.remove('on');
  document.getElementById('AM-lkst').textContent='';
  document.getElementById('AM-keyrow').style.display='none';
  editingId=null;
}

// ── OMDB Lookup ───────────────────────────────────────────────────────────────
function saveOMDBKey(){
  const k=document.getElementById('AM-keyinput').value.trim();
  if(!k)return;
  localStorage.setItem('omdb_key',k);
  document.getElementById('AM-keyrow').style.display='none';
  lookupMovie();
}

async function lookupMovie(){
  const isTV=currentTab==='tv';
  const titleEl=document.getElementById('amTitle');
  const title=titleEl.value.trim();
  if(!title)return;
  const year=document.getElementById('amYear').value||'';

  // API key — ask once, store in localStorage
  let apiKey=localStorage.getItem('omdb_key')||'';
  if(!apiKey){
    document.getElementById('AM-keyrow').style.display='block';
    document.getElementById('AM-keyinput').focus();
    return;
  }

  const st=document.getElementById('AM-lkst');
  const btn=document.getElementById('AM-lkbtn');
  btn.disabled=true;btn.style.opacity='0.5';
  st.style.color='var(--text3)';st.textContent='Looking up…';

  try{
    // Use &type=series for TV tab so OMDB returns the show, not a movie of the same name
    const typeParam=isTV?'&type=series':'&type=movie';
    const url=`https://www.omdbapi.com/?t=${encodeURIComponent(title)}&y=${encodeURIComponent(year)}${typeParam}&apikey=${apiKey}&r=json`;
    const res=await fetch(url);
    if(!res.ok)throw new Error('Network error ('+res.status+')');
    const d=await res.json();

    if(d.Response==='False'){
      // Bad key shows specific message
      if((d.Error||'').toLowerCase().includes('api key')){
        localStorage.removeItem('omdb_key');
        document.getElementById('AM-keyinput').value='';
        document.getElementById('AM-keyrow').style.display='block';
        throw new Error('Invalid API key — please re-enter');
      }
      throw new Error(d.Error||'Not found');
    }

    // ── Populate fields ───────────────────────────────────────────────────────
    const full=d.Title||title;

    // Article detection → auto-split sort title
    let article='',sortTitle=full;
    for(const art of['The ','A ','An ']){
      if(full.startsWith(art)){article=art.trim();sortTitle=full.slice(art.length);break;}
    }
    document.getElementById('amArticle').value=article;
    document.getElementById('amTitle').value=sortTitle;
    document.getElementById('amDisplayTitle').value=full;

    // Year — for TV shows use first-air year
    if(d.Year)document.getElementById('amYear').value=parseInt(d.Year.slice(0,4))||year;

    // Rating — options have already been swapped by _syncModalToTab, so direct match works
    if(d.Rated&&d.Rated!=='N/A'){
      const rEl=document.getElementById('amRating');
      if([...rEl.options].some(o=>o.value===d.Rated))rEl.value=d.Rated;
    }

    if(isTV){
      // TV: use totalSeasons (e.g. "4") not per-episode runtime
      if(d.totalSeasons&&d.totalSeasons!=='N/A')
        document.getElementById('amLength').value=d.totalSeasons+' season'+(d.totalSeasons==='1'?'':'s');
    }else{
      // Movies: OMDB returns Runtime as "152 min" — convert to "2h 32m"
      if(d.Runtime&&d.Runtime!=='N/A')document.getElementById('amLength').value=normalizeRuntime(d.Runtime);
    }

    // RT Score from Ratings array (movies and some shows have this)
    if(Array.isArray(d.Ratings)){
      const rt=d.Ratings.find(r=>r.Source==='Rotten Tomatoes');
      if(rt)document.getElementById('amRT').value=rt.Value; // e.g. "83%"
    }

    if(d.Plot&&d.Plot!=='N/A')_pendingPlot=d.Plot; else _pendingPlot='';
    // Keep IMDB link/rating/poster so they're saved with a newly added title
    _pendingImdb={};
    if(d.imdbID&&d.imdbID!=='N/A'){
      _pendingImdb.imdb_url='https://www.imdb.com/title/'+d.imdbID+'/';
      if(d.imdbRating&&d.imdbRating!=='N/A')_pendingImdb.imdb_rating=d.imdbRating;
      if(d.Poster&&d.Poster!=='N/A')_pendingImdb.poster_url=d.Poster;
    }
    st.style.color='var(--green)';
    st.textContent='✓ '+full+' ('+(d.Year||year).slice(0,4)+')';

  }catch(err){
    st.style.color='var(--red)';
    st.textContent='✗ '+err.message;
  }finally{
    btn.disabled=false;btn.style.opacity='';
  }
}

function submitAddMovie(e){
  e.preventDefault();
  const errEl=document.getElementById('AME');
  errEl.classList.remove('on');

  const article=document.getElementById('amArticle').value;
  const title=document.getElementById('amTitle').value.trim();
  const year=parseInt(document.getElementById('amYear').value,10);
  let displayTitle=document.getElementById('amDisplayTitle').value.trim();
  if(!displayTitle) displayTitle=article?article+' '+title:title;

  if(!title){errEl.textContent='Sort title is required.';errEl.classList.add('on');return;}
  if(!year||year<1888||year>2099){errEl.textContent='Please enter a valid year.';errEl.classList.add('on');return;}

  // Duplicate check — only on new adds, not edits
  if(editingId===null){
    const dup=DATA.find(m=>m.title.toLowerCase()===title.toLowerCase()&&m.year===year);
    if(dup){errEl.textContent='Already added — "'+dup.displayTitle+'" ('+dup.year+') is in your library.';errEl.classList.add('on');return;}
  }

  // Preserve date_added on edits; stamp today for new additions
  const _existingMovie=editingId!==null?DATA.find(x=>x.id===editingId):null;
  const movie={
    title,displayTitle,article,year,
    rt_score:document.getElementById('amRT').value.trim(),
    rating:document.getElementById('amRating').value,
    platform:document.getElementById('amPlatform').value,
    format:document.getElementById('amFormat').value,
    local_version:document.getElementById('amLocal').value,
    movies_anywhere:document.getElementById('amMA').value,
    length:normalizeRuntime(document.getElementById('amLength').value.trim()),
    last_watched:document.getElementById('amWatched').value||'',
    my_rating:0,
    collections:[
      ...(document.getElementById('amColChristmas').checked?['christmas']:[]),
      ...(document.getElementById('amColMusicals').checked?['musicals']:[]),
    ],
    date_added:_existingMovie?.date_added||(_existingMovie?'':new Date().toISOString().split('T')[0]),
    ...(_pendingPlot?{plot:_pendingPlot}:{}),
    ...(editingId===null?_pendingImdb:{}),
  };

  const saveBtn=document.getElementById('AMSave');
  const origBtnHTML=saveBtn.innerHTML;
  saveBtn.disabled=true;saveBtn.textContent='Saving…';

  function flashRow(id){
    const idx=filtered.findIndex(m=>m.id===id);
    if(idx>=0){
      while(rendered<=idx&&rendered<filtered.length)renderRows();
      setTimeout(()=>{
        const r=document.getElementById('r-'+id);
        if(r){r.scrollIntoView({behavior:'smooth',block:'center'});r.classList.add('row-flash');setTimeout(()=>r.classList.remove('row-flash'),1900);}
      },80);
    }
  }

  if(editingId!==null){
    // ── UPDATE — preserve my_rating and any OMDB enrichment fields ───────────
    const id=editingId;
    movie.my_rating=_existingMovie?_existingMovie.my_rating:0;
    // Carry forward enrichment fields so an edit doesn't wipe OMDB data
    if(_existingMovie?.imdb_url!==undefined)   movie.imdb_url   =_existingMovie.imdb_url;
    if(_existingMovie?.imdb_rating!==undefined) movie.imdb_rating=_existingMovie.imdb_rating;
    if(_existingMovie?.poster_url!==undefined)  movie.poster_url =_existingMovie.poster_url;
    if(_existingMovie?.plot!==undefined)        movie.plot       =_existingMovie.plot;
    db.collection(getCol()).doc(String(id)).set({...movie,id})
      .then(()=>{
        const idx=DATA.findIndex(x=>x.id===id);
        if(idx>=0)DATA[idx]={...movie,id};
        if(currentTab==='tv')TV_CACHE=DATA.slice();else MOVIES_CACHE=DATA.slice();
        // Clear poster cache so it re-fetches on next expand
        const c=gPC();delete c[id];localStorage.setItem(PC,JSON.stringify(c));
        closeAddModal();go();
        showToast('✓ "'+movie.displayTitle+'" updated');
        flashRow(id);
      })
      .catch(err=>{errEl.textContent='Error: '+err.message;errEl.classList.add('on');})
      .finally(()=>{saveBtn.disabled=false;saveBtn.innerHTML=origBtnHTML;});
    return;
  }

  // ── ADD — generate next ID locally and write new Firestore doc ────────────
  const maxId=DATA.length?Math.max(...DATA.map(x=>Number(x.id)||0)):0;
  const newId=maxId+1;
  const newMovie={...movie,id:newId};
  db.collection(getCol()).doc(String(newId)).set(newMovie)
    .then(()=>{
      DATA.push(newMovie);
      if(currentTab==='tv')TV_CACHE=DATA.slice();else MOVIES_CACHE=DATA.slice();
      closeAddModal();go();
      showToast('✓ "'+newMovie.displayTitle+'" added to library');
      flashRow(newMovie.id);
    })
    .catch(err=>{errEl.textContent='Error: '+err.message;errEl.classList.add('on');})
    .finally(()=>{saveBtn.disabled=false;saveBtn.innerHTML=origBtnHTML;});
}

// ── Delete Movie ──────────────────────────────────────────────────────────────
let _pendingDeleteId=null;

function confirmDelete(id,e){
  e.stopPropagation();
  const m=DATA.find(x=>x.id===id);
  if(!m)return;
  _pendingDeleteId=id;
  document.getElementById('CM-movie').textContent='"'+m.displayTitle+'"';
  document.getElementById('CM-btn').onclick=execDelete;
  document.getElementById('CM').classList.add('on');
}
function closeConfirmModal(){
  document.getElementById('CM').classList.remove('on');
  _pendingDeleteId=null;
}
function execDelete(){
  if(_pendingDeleteId===null)return;
  const id=_pendingDeleteId;
  closeConfirmModal();
  deleteMovie(id);
}

function deleteMovie(id){
  const m=DATA.find(x=>x.id===id);
  const title=m?m.displayTitle:(currentTab==='tv'?'Show':'Movie');
  db.collection(getCol()).doc(String(id)).delete()
    .then(()=>{
      DATA=DATA.filter(x=>x.id!==id);
      if(currentTab==='tv')TV_CACHE=DATA.slice();else MOVIES_CACHE=DATA.slice();
      if(expandedId===id)expandedId=null;
      const savedY=window.scrollY;
      go();
      window.scrollTo({top:savedY,behavior:'instant'});
      showToast('"'+title+'" removed from library');
    })
    .catch(err=>showToast('Error: '+err.message));
}

function showToast(msg){const t=document.getElementById('TT');t.textContent=msg;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),2200);}

// ── Column visibility ─────────────────────────────────────────────────────────
const COL_KEY='basi_cols';
const COL_DEFS=[
  {id:3, label:'Year'},
  {id:4, label:'RT Score'},
  {id:5, label:'Rating'},
  {id:6, label:'Platform'},
  {id:7, label:'Format'},
  {id:8, label:'Local Copy'},
  {id:9, label:'Movies Anywhere'},
  {id:10,label:'Length / Seasons'},
  {id:11,label:'Last Watched'},
  {id:12,label:'★ My Rating'},
];
function getColPrefs(){try{return JSON.parse(localStorage.getItem(COL_KEY)||'{}')}catch{return{}}}
function applyColPrefs(){
  const prefs=getColPrefs();
  const tbl=document.querySelector('table');
  if(!tbl)return;
  COL_DEFS.forEach(c=>tbl.classList.toggle('hide-col-'+c.id,prefs[c.id]===false));
}
function toggleCol(colId){
  const prefs=getColPrefs();
  prefs[colId]=prefs[colId]===false?true:false; // false = hidden
  localStorage.setItem(COL_KEY,JSON.stringify(prefs));
  applyColPrefs();
  // Background sync to Firestore — non-fatal
  db.collection('preferences').doc('columns').set(prefs).catch(()=>{});
}
// On init: pull column prefs from Firestore and apply if different from local cache
async function syncColPrefs(){
  try{
    const doc=await db.collection('preferences').doc('columns').get();
    if(!doc.exists)return;
    const remote=doc.data();
    const local=getColPrefs();
    if(JSON.stringify(remote)!==JSON.stringify(local)){
      localStorage.setItem(COL_KEY,JSON.stringify(remote));
      applyColPrefs();
      // Rebuild the popover if it happens to be open
      const pop=document.getElementById('COL-POP');
      if(pop&&pop.classList.contains('on')){
        pop.innerHTML='<div class="col-pop-title">Visible Columns</div>'+
          COL_DEFS.map(c=>`<label class="col-opt"><input type="checkbox" ${remote[c.id]!==false?'checked':''} onchange="toggleCol(${c.id})">${c.label}</label>`).join('');
      }
    }
  }catch(e){/* non-fatal — local prefs still apply */}
}
function toggleColPop(e){
  e.stopPropagation();
  const pop=document.getElementById('COL-POP');
  if(!pop)return;
  if(!pop.classList.contains('on')){
    // Build the checklist fresh each time it opens
    const prefs=getColPrefs();
    pop.innerHTML='<div class="col-pop-title">Visible Columns</div>'+
      COL_DEFS.map(c=>`<label class="col-opt"><input type="checkbox" ${prefs[c.id]!==false?'checked':''} onchange="toggleCol(${c.id})">${c.label}</label>`).join('');
  }
  pop.classList.toggle('on');
}
// Close column popover when clicking anywhere outside it
document.addEventListener('click',e=>{
  const pop=document.getElementById('COL-POP');
  if(pop&&pop.classList.contains('on')&&!e.target.closest('.col-pop-wrap'))pop.classList.remove('on');
});

// ── Poster Picker ─────────────────────────────────────────────────────────
let _ppMovieId=null; // movie ID currently being fixed

function openPosterPicker(id,e){
  e.stopPropagation();
  _ppMovieId=id;
  const m=DATA.find(x=>x.id===id);
  if(!m)return;
  // Pre-fill search with the display title
  document.getElementById('PP-query').value=m.displayTitle;
  document.getElementById('PP-type').value=currentTab==='tv'?'series':'movie';
  document.getElementById('PP-grid').innerHTML='';
  document.getElementById('PP-status').textContent='';
  document.getElementById('PPM').classList.add('on');
  // Auto-search immediately
  searchPosters();
}

function closePosterPicker(){
  document.getElementById('PPM').classList.remove('on');
  _ppMovieId=null;
}

async function searchPosters(){
  const query=document.getElementById('PP-query').value.trim();
  const type=document.getElementById('PP-type').value;
  const st=document.getElementById('PP-status');
  const grid=document.getElementById('PP-grid');
  if(!query)return;
  const key=localStorage.getItem('omdb_key')||'';
  st.textContent='Searching…';st.style.color='var(--text3)';
  grid.innerHTML='';
  try{
    const res=await fetch(`https://www.omdbapi.com/?s=${encodeURIComponent(query)}&type=${type}&apikey=${key}&r=json`);
    const d=await res.json();
    if(d.Response==='False'){
      st.textContent=d.Error||'No results found';st.style.color='var(--red)';return;
    }
    st.textContent=d.totalResults+' result'+(d.totalResults==='1'?'':'s')+' — click one to use it';
    st.style.color='var(--text3)';
    grid.innerHTML=d.Search.map(r=>{
      const hasPoster=r.Poster&&r.Poster!=='N/A';
      return `<div class="pp-card" onclick="selectPoster('${r.imdbID}','${hasPoster?r.Poster:''}',event)">
        ${hasPoster
          ?`<img src="${r.Poster}" alt="${r.Title.replace(/"/g,'')}" loading="lazy">`
          :`<div class="pp-nop">🎬</div>`}
        <div class="pci">
          <div class="pci-t" title="${r.Title.replace(/"/g,'')}">${r.Title}</div>
          <div class="pci-y">${r.Year} · ${r.Type}</div>
        </div>
      </div>`;
    }).join('');
  }catch(err){
    st.textContent='Error: '+err.message;st.style.color='var(--red)';
  }
}

async function selectPoster(imdbId,posterUrl,e){
  e.stopPropagation();
  if(!_ppMovieId)return;
  const id=_ppMovieId;
  const m=DATA.find(x=>x.id===id);
  if(!m)return;
  const key=localStorage.getItem('omdb_key')||'743ff434';
  const st=document.getElementById('PP-status');
  st.textContent='Fetching details…';st.style.color='var(--text3)';

  try{
    // Fetch full OMDB record for this imdbID to get rating
    const res=await fetch(`https://www.omdbapi.com/?i=${imdbId}&apikey=${key}&r=json`);
    const d=await res.json();
    const newPoster=posterUrl||(d.Poster&&d.Poster!=='N/A'?d.Poster:'');
    const newImdbUrl=imdbId?'https://www.imdb.com/title/'+imdbId+'/':'';
    const newImdbRating=d.imdbRating&&d.imdbRating!=='N/A'?d.imdbRating:'';
    const newPlot=d.Plot&&d.Plot!=='N/A'?d.Plot:'';

    // Update Firestore
    await db.collection(getCol()).doc(String(id)).update({
      poster_url:newPoster,
      imdb_url:newImdbUrl,
      imdb_rating:newImdbRating,
      ...(newPlot&&{plot:newPlot}),
    });

    // Update in-memory DATA
    m.poster_url=newPoster;
    m.imdb_url=newImdbUrl;
    m.imdb_rating=newImdbRating;
    if(newPlot)m.plot=newPlot;

    // Update poster in the open expand panel if visible (also re-applies tint)
    const phEl=document.getElementById('xph-'+id);
    // Refresh the open expand panel so new plot/rating appear immediately
    const xpEl=document.getElementById('xp-'+id);
    if(xpEl&&xpEl.classList.contains('on')){
      const wasOn=true;
      xpEl.innerHTML=xpanel(m);
      if(wasOn)xpEl.classList.add('on');
      loadPoster(m);
    } else if(phEl){
      phEl.classList.remove('xph-loading');
      if(newPoster)_setPosterImg(phEl,newPoster,m.displayTitle,img=>applyPosterTint(id,img));
      else phEl.innerHTML=posterRetryBtn(id);
    }
    // Clear localStorage poster cache for this title
    const c=gPC();delete c[id];localStorage.setItem(PC,JSON.stringify(c));

    closePosterPicker();
    showToast('✓ Poster updated'+(newImdbRating?' · IMDB '+newImdbRating:''));
  }catch(err){
    st.textContent='Error: '+err.message;st.style.color='var(--red)';
  }
}

(()=>{
/* ================= CONFIG ================= */
const CONFIG={
  musicProxy:"https://aquamarine-haupia-205f9f.netlify.app/.netlify/functions/music",
  letterboxdUser:"meeer_x",
  letterboxdList:"watched",
  letterboxdProxy:"https://aquamarine-haupia-205f9f.netlify.app/.netlify/functions/letterboxd",
  dataFile:"data.json",              // resolved against <base href="/stats/">
  nowPlayingRefreshMs:30000
};
/* ========================================== */
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString();
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
const PERIODS=[["7day","7d"],["1month","1m"],["3month","3m"],["12month","1y"],["overall","all"]];
const sk=(n,style)=>Array.from({length:n},()=>`<div class="sk" style="${style}"></div>`).join("");

/* ---------- reveal on scroll + count-up ---------- */
function countUp(el){
  const to=Number(el.dataset.count);if(!isFinite(to))return;
  const dec=Number(el.dataset.dec)||0,plain=el.hasAttribute('data-plain');
  const show=n=>plain?n.toFixed(dec):n.toLocaleString(undefined,{minimumFractionDigits:dec,maximumFractionDigits:dec});
  if(reduce){el.textContent=show(to);return}
  const t0=performance.now(),dur=1500;
  const step=t=>{const p=Math.min(1,(t-t0)/dur),e=p===1?1:1-Math.pow(2,-10*p);el.textContent=show(to*e);if(p<1)requestAnimationFrame(step)};
  requestAnimationFrame(step);
}
const io=new IntersectionObserver(es=>es.forEach(e=>{
  if(!e.isIntersecting)return;
  const el=e.target;io.unobserve(el);el.classList.add('in');
  if(el.dataset.count!==undefined)countUp(el);
  el.querySelectorAll?.('[data-count]').forEach(countUp);
}),{threshold:.12,rootMargin:'0px 0px -6% 0px'});
function reveal(root=document){root.querySelectorAll('.rv:not(.in):not([data-o])').forEach(el=>{el.dataset.o=1;io.observe(el)})}
const d=i=>`style="--d:${Math.min(i,14)}"`;

/* ---------- hero title: split letters ---------- */
(()=>{const h=$('heroTitle');const txt=h.textContent;h.innerHTML=[...txt].map((c,i)=>`<span class="ch${c==='.'?' dotc':''}" style="--i:${i}" aria-hidden="true">${esc(c)}</span>`).join("")})();

/* ---------- scroll: progress, hero parallax, to-top ---------- */
{
  const prog=$('prog'),hero=$('hero'),top=$('totop');let tick=0;
  const run=()=>{tick=0;const y=scrollY,h=document.documentElement.scrollHeight-innerHeight;
    prog.style.transform=`scaleX(${h>0?Math.min(1,y/h):0})`;
    hero.style.setProperty('--p',Math.min(1,y/520).toFixed(3));
    top.classList.toggle('on',y>800)};
  addEventListener('scroll',()=>{if(!tick)tick=requestAnimationFrame(run)},{passive:true});run();
  top.onclick=()=>scrollTo({top:0,behavior:reduce?'auto':'smooth'});
}
/* active section in the top nav */
{
  const links=[...document.querySelectorAll('#snav a')];
  const so=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){links.forEach(a=>a.classList.toggle('on',a.dataset.s===e.target.dataset.sec))}}),{rootMargin:'-45% 0px -50% 0px'});
  document.querySelectorAll('[data-sec]').forEach(s=>so.observe(s));
  addEventListener('scroll',()=>{if(scrollY<300)links.forEach(a=>a.classList.remove('on'))},{passive:true});
}

/* ---------- cursor spotlight + 3D tilt ---------- */
{
  let raf=0,cur=null,lx=0,ly=0;
  document.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return;
    lx=e.clientX;ly=e.clientY;cur=e.target.closest?.('.spot,.tilt,.card,.show-card');
    if(raf)return;
    raf=requestAnimationFrame(()=>{raf=0;if(!cur)return;
      const r=cur.getBoundingClientRect(),x=lx-r.left,y=ly-r.top;
      cur.style.setProperty('--mx',x+'px');cur.style.setProperty('--my',y+'px');
      if(fine&&!reduce&&cur.classList.contains('tilt')){
        cur.style.setProperty('--ry',((x/r.width-.5)*12).toFixed(2)+'deg');
        cur.style.setProperty('--rx',((.5-y/r.height)*12).toFixed(2)+'deg');
      }});
  },{passive:true});
  document.addEventListener('pointerout',e=>{const t=e.target.closest?.('.tilt');if(t&&!t.contains(e.relatedTarget)){t.style.setProperty('--rx','0deg');t.style.setProperty('--ry','0deg')}});
}

/* ---------- music API ---------- */
const music=async(type,period)=>{
  const q=new URLSearchParams({type,...(period?{period}:{})});
  const r=await fetch(`${CONFIG.musicProxy}?${q}`);
  const data=await r.json();
  if(!r.ok||data.error)throw new Error((data.error||`music API ${r.status}`)+(data.details?.statsfm?` [${data.details.statsfm}]`:""));
  const s=$('musicSource');if(s)s.textContent=`via ${data.provider||"stats.fm"}`;
  return data;
};
const musicErr=e=>esc(e?.message||"music statistics unavailable");
function timeAgo(uts){
  if(!uts)return "";
  const stamp=Number(uts)>1e12?Number(uts)/1000:Number(uts);
  const s=Math.max(1,Math.floor(Date.now()/1000-stamp));
  for(const [n,l] of [[86400,"d"],[3600,"h"],[60,"m"]])if(s>=n)return Math.floor(s/n)+l+" ago";
  return s+"s ago";
}

/* ---------- 01 now playing ---------- */
let npKey="";
async function loadNowPlaying(){
  const box=$('np'),pill=$('heroPill');
  try{
    const data=await music("now"),t=data.track;
    if(!t)throw new Error("No recent track available");
    const when=t.nowPlaying?"now playing":"last played "+timeAgo(t.uts);
    pill.className='pill-live'+(t.nowPlaying?' live':'');
    pill.innerHTML=`<span class="dot"></span><span>${esc(t.nowPlaying?'listening to':'last played')} ${esc(t.name)} — ${esc(t.artist)}</span>`;
    pill.classList.toggle('live',!!t.nowPlaying);
    const key=[t.name,t.artist,t.nowPlaying].join('|');
    if(key===npKey){const w=$('npWhen');if(w)w.textContent=when;return}
    npKey=key;
    box.classList.toggle('live',!!t.nowPlaying);
    box.innerHTML=`
      <div class="np ${t.nowPlaying?'live':''}">
        <div class="np-bg" ${t.image?`style="background-image:url('${esc(t.image).replace(/'/g,'%27')}')"`:''}></div>
        <div class="np-art"><div class="vinyl-w"><div class="vinyl"></div></div>${t.image?`<img src="${esc(t.image)}" alt="">`:`<img alt="">`}</div>
        <div class="np-info">
          <div class="badge"><span class="dot"></span><span id="npWhen">${when}</span></div>
          <a class="np-t" href="${esc(t.url||'#')}" target="_blank" rel="noopener">${esc(t.name)}</a>
          <div class="np-a">${esc(t.artist)}</div>
          ${t.album?`<div class="np-al">${esc(t.album)}</div>`:''}
          <div class="eq"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
      </div>`;
    box.querySelector('.np').classList.toggle('live',!!t.nowPlaying);
  }catch(e){box.innerHTML=`<div class="np"><div class="err">${musicErr(e)}</div></div>`;pill.innerHTML=`<span class="dot"></span><span>music offline</span>`}
}

/* ---------- 02 scrobbles ---------- */
const tile=(i,label,val,o={})=>{
  const numeric=typeof val==='number'&&isFinite(val);
  return `<div class="card stat rv spot ${o.wide?'wide':''}" ${d(i)}><small>${esc(label)}</small><b ${numeric?`data-count="${val}" data-dec="${o.dec||0}" ${o.plain?'data-plain':''}`:''}>${numeric?(o.plain?val.toFixed(o.dec||0):val.toLocaleString(undefined,{minimumFractionDigits:o.dec||0,maximumFractionDigits:o.dec||0})):esc(val)}</b></div>`;
};
async function loadStats(){
  const box=$('musicStats');
  box.innerHTML=sk(8,'height:128px;border-radius:24px');
  try{
    const data=await music("stats"),u=data.stats||{};
    const hours=(u.listeningMs||0)/3600000;
    const days=u.registered?Math.max(1,(Date.now()/1000-u.registered)/86400):0;
    const perDay=u.perDay||(days&&u.total?u.total/days:0);
    box.innerHTML=
      tile(0,"Total scrobbles",Number(u.total)||0)+
      tile(1,"Hours listened",Math.round(hours))+
      tile(2,"Days of music",hours/24,{dec:1})+
      tile(3,"Scrobbles / day",perDay,{dec:1})+
      tile(4,"Artists",Number(u.artists)||0)+
      tile(5,"Tracks",Number(u.tracks)||0)+
      tile(6,"Albums",Number(u.albums)||0)+
      tile(7,"Listening since",u.registered?new Date(u.registered*1000).getFullYear():"—",{plain:true})+
      tile(8,"Top artist",u.topArtist||"—",{wide:true})+
      tile(9,"Top track",u.topTrack||"—",{wide:true});
    reveal(box);
  }catch(e){box.innerHTML=`<div class="card err" style="grid-column:1/-1">${musicErr(e)}</div>`}
}

/* ---------- tabs with sliding pill ---------- */
function tabs(el,onPick,start="1month"){
  el.classList.remove('ready');
  el.innerHTML='<i class="ind"></i>'+PERIODS.map(([k,l])=>`<button class="tab ${k===start?'on':''}" data-p="${k}" type="button">${l}</button>`).join("");
  const move=()=>{const on=el.querySelector('.tab.on'),ind=el.querySelector('.ind');if(!on||!ind)return;ind.style.width=on.offsetWidth+'px';ind.style.transform=`translateX(${on.offsetLeft}px)`};
  el.onclick=e=>{const b=e.target.closest('.tab');if(!b||b.classList.contains('on'))return;
    el.querySelectorAll('.tab').forEach(c=>c.classList.toggle('on',c===b));move();onPick(b.dataset.p)};
  move();requestAnimationFrame(()=>requestAnimationFrame(()=>{move();el.classList.add('ready')}));
  addEventListener('resize',move);document.fonts?.ready.then(move);
  onPick(start);
}

/* ---------- 03 top artists / albums ---------- */
let tickerDone=false;
function fillTicker(list){
  if(tickerDone||!list.length)return;tickerDone=true;
  const html=list.map(a=>`<span>${esc(a.name)}</span>`).join("");
  $('tickerTr').innerHTML=html+html;$('ticker').hidden=false;reveal();
}
async function showArtists(p){
  const box=$('topArtists');
  box.innerHTML=sk(8,'height:42px;margin-bottom:6px');
  try{
    const data=await music("artists",p),list=data.items||[];
    const val=a=>Number(a.playcount)||Number(a.playedMs)||0;
    const has=list.some(a=>val(a)>0),max=Math.max(1,...list.map(val));
    box.innerHTML=list.map((a,i)=>`
      <div class="arow rv" style="--d:${i};--w:${has?(val(a)/max).toFixed(3):((list.length-i)/Math.max(1,list.length)).toFixed(3)}">
        <div class="fill"></div><span class="n">${String(i+1).padStart(2,'0')}</span>
        <a class="an" href="${esc(a.url||'#')}" target="_blank" rel="noopener">${esc(a.name)}</a>
        <span class="pc">${Number(a.playcount)>0?fmt(a.playcount):(a.playedMs?Math.round(a.playedMs/60000).toLocaleString()+' min':'rank')}</span></div>`).join("")||`<div class="err">nothing yet</div>`;
    reveal(box);fillTicker(list);
  }catch(e){box.innerHTML=`<div class="err">${musicErr(e)}</div>`}
}
async function showAlbums(p){
  const box=$('topAlbums');
  box.innerHTML=sk(9,'aspect-ratio:1;border-radius:16px');
  try{
    const data=await music("albums",p),list=data.items||[];
    box.innerHTML=list.map((a,i)=>`
      <a class="cover tilt rv" ${d(i)} href="${esc(a.url||'#')}" target="_blank" rel="noopener">
        ${a.image?`<img loading="lazy" src="${esc(a.image)}" alt="" onload="this.classList.add('ld')" onerror="this.remove()">`:`<div class="no">${esc(a.name)}</div>`}
        <span class="rank">${i+1}</span>
        <div class="cap">${esc(a.name)}<br><em>${esc(a.artist)} · ${Number(a.playcount)?fmt(a.playcount):a.playedMs?Math.round(a.playedMs/60000)+" min":"#"+(a.position||i+1)}</em></div></a>`).join("")||`<div class="err" style="grid-column:1/-1">nothing yet</div>`;
    reveal(box);
  }catch(e){box.innerHTML=`<div class="err" style="grid-column:1/-1">${musicErr(e)}</div>`}
}

/* ---------- 04 movies (Letterboxd) ---------- */
let ALL=[],shown=0,query="",newest=true,rendered=0,current=[];
const PAGE=48,lbBase=()=>CONFIG.letterboxdProxy.replace(/\/$/,"");
const posterObs="IntersectionObserver" in window?new IntersectionObserver(es=>es.forEach(async e=>{
  if(!e.isIntersecting)return;
  const el=e.target;posterObs.unobserve(el);
  try{
    const r=await (await fetch(`${lbBase()}?slug=${encodeURIComponent(el.dataset.slug)}`)).json();
    if(r.poster){const im=new Image();im.alt=el.dataset.title||"";im.onload=()=>{el.querySelector('.no')?.remove();im.classList.add('ld')};el.prepend(im);im.src=r.poster}
  }catch{}
}),{rootMargin:"300px"}):null;
function filmHTML(f,i){return `
  <a class="poster tilt rv" ${d(i%12)} tabindex="0" data-slug="${esc(f.slug)}" data-title="${esc(f.title)}" href="https://letterboxd.com/film/${esc(f.slug)}/" target="_blank" rel="noopener">
    <div class="no">${esc(f.title)}</div>
    <div class="cap">${esc(f.title)}${f.year?` <em>(${esc(f.year)})</em>`:""}</div></a>`}
function renderFilms(reset){
  const box=$('films');
  if(reset){shown=PAGE;rendered=0;box.innerHTML="";
    current=newest?[...ALL].reverse():ALL;
    if(query)current=current.filter(f=>f.title.toLowerCase().includes(query));}
  const slice=current.slice(rendered,shown);
  if(!current.length){box.innerHTML=`<div class="err" style="grid-column:1/-1">no films match</div>`}
  else{
    const start=box.children.length;
    box.insertAdjacentHTML('beforeend',slice.map((f,i)=>filmHTML(f,i)).join(""));
    const added=[...box.children].slice(start);
    added.forEach(el=>posterObs?.observe(el));reveal(box);
  }
  rendered=Math.min(shown,current.length);
  $('moreFilms').hidden=current.length<=shown;
  $('filmCount').textContent=query?`${current.length} match${current.length===1?"":"es"}`:"";
}
async function loadFilms(){
  try{
    const r=await fetch(`${lbBase()}?user=${encodeURIComponent(CONFIG.letterboxdUser)}&list=${encodeURIComponent(CONFIG.letterboxdList)}`);
    if(!r.ok)throw new Error(r.status);
    ALL=(await r.json()).films||[];
    if(!ALL.length)throw new Error("empty");
    const years=ALL.map(f=>+f.year).filter(Boolean),dec={};
    years.forEach(y=>{const k=Math.floor(y/10)*10+"s";dec[k]=(dec[k]||0)+1});
    const topDec=Object.entries(dec).sort((a,b)=>b[1]-a[1])[0]?.[0]??"—";
    $('lbStats').innerHTML=
      tile(0,"Films watched",ALL.length)+
      tile(1,"Favourite decade",topDec)+
      tile(2,"Oldest film",years.length?Math.min(...years):"—",{plain:true})+
      tile(3,"Newest film",years.length?Math.max(...years):"—",{plain:true});
    reveal($('lbStats'));
    $('filmSearch').oninput=e=>{query=e.target.value.trim().toLowerCase();renderFilms(true)};
    $('filmSort').onclick=e=>{newest=!newest;e.target.textContent=newest?"Newest added ↓":"Oldest added ↑";renderFilms(true)};
    $('moreFilms').onclick=()=>{shown+=PAGE;renderFilms(false)};
    renderFilms(true);
  }catch{
    $('films').innerHTML=`<div class="err" style="grid-column:1/-1">couldn't load letterboxd right now</div>`;
  }
}

/* ---------- 05 shows / 06 games (data.json) ---------- */
const stars=r=>!r?"":"★".repeat(Math.floor(r))+(r%1?"½":"");
const cardHTML=(x,i,kind)=>{
  const fav=x.favorite?(x.favoriteType||"Favourite"):(x.secondaryFavorite?"Secondary favourite":"");
  const status=x.status?x.status.replace(/[_-]/g," "):"";
  const seasons=x.seasons?.length||x.seasonsWatched||0;
  const meta=kind==='show'?(x.seasons?"S"+x.seasons.join(", S"):seasons?`${seasons} season${seasons===1?"":"s"}`:""):[x.platform,x.year].filter(Boolean).join(" · ");
  const img=x.poster?`<img src="${esc(x.poster)}" alt="${esc(x.title)}" loading="lazy" onload="this.classList.add('ld')" onerror="this.remove()">`:"";
  return `<article class="show-card tilt rv ${fav?'fav':''}" ${d(i%12)}>
    <div class="show-cover">${img}<div class="no">${esc(x.title)}</div>${status?`<span class="show-status ${esc(x.status||'')}">${esc(status)}</span>`:""}</div>
    <div class="show-info"><div class="show-title">${fav?'<span class="gold-star">★</span>':''}${esc(x.title)}</div>
      ${(meta||x.rating)?`<div class="show-meta">${esc(meta)}${x.rating?`${meta?' · ':''}<span class="stars">${stars(x.rating)}</span>`:''}</div>`:''}
      ${fav?`<div class="fav-label">★ ${esc(fav)}</div>`:''}</div></article>`;
};
async function loadManual(){
  try{
    const r=await fetch(CONFIG.dataFile,{cache:"no-cache"});if(!r.ok)throw new Error(r.status);
    const data=await r.json();
    const shows=data.shows||[];
    const seasons=shows.reduce((t,s)=>t+(s.seasons?.length||s.seasonsWatched||0),0);
    $('showSub').textContent=`${shows.length} shows · ${seasons} seasons`;
    $('showsBox').innerHTML=`<div class="show-grid">${shows.map((s,i)=>cardHTML(s,i,'show')).join("")}</div>`;
    reveal($('showsBox'));

    const games=data.games||[];
    const done=games.filter(g=>g.status==="completed").length,playing=games.filter(g=>g.status==="playing").length;
    $('gameStats').innerHTML=tile(0,"Completed",done)+tile(1,"Playing now",playing)+tile(2,"Tracked",games.length);
    reveal($('gameStats'));
    const order={playing:1,completed:2},favRank=g=>g.favorite?0:(g.secondaryFavorite?1:2);
    const sorted=[...games].sort((a,b)=>favRank(a)-favRank(b)||(order[a.status]??3)-(order[b.status]??3)||a.title.localeCompare(b.title));
    const grid=()=>`<div class="show-grid">${sorted.map((g,i)=>cardHTML(g,i,'game')).join("")}</div>`;
    const list=()=>`<div class="card">${sorted.map((g,i)=>{
      const fav=g.favorite?(g.favoriteType||"Favourite"):(g.secondaryFavorite?"Secondary favourite":"");
      return `<div class="item rv ${fav?'fav':''}" ${d(i)}><div>${fav?`<span class="gold-star" title="${esc(fav)}">★</span>`:""}${esc(g.title)}${g.status?`<span class="pill ${esc(g.status)}">${esc(g.status)}</span>`:""}${fav?`<div class="fav-label">★ ${esc(fav)}</div>`:""}</div>
        <div class="meta">${esc([g.platform,g.year].filter(Boolean).join(" · "))}${g.rating?` · <span class="stars">${stars(g.rating)}</span>`:""}</div></div>`}).join("")||`<div class="err">add games in data.json</div>`}</div>`;
    const setView=v=>{$('btnGameGrid').classList.toggle('on',v==='grid');$('btnGameList').classList.toggle('on',v==='list');
      const b=$('games-box');b.innerHTML=v==='grid'?grid():list();reveal(b)};
    $('btnGameGrid').onclick=()=>setView('grid');$('btnGameList').onclick=()=>setView('list');
    setView('grid');
  }catch{
    $('showsBox').innerHTML=$('games-box').innerHTML=`<div class="err">couldn't load data.json</div>`;
  }
}

/* ---------- boot ---------- */
$('lbLink').href="https://letterboxd.com/"+CONFIG.letterboxdUser+"/";
reveal();
loadNowPlaying();setInterval(loadNowPlaying,CONFIG.nowPlayingRefreshMs);
setTimeout(loadStats,500);                                   // stagger stats.fm calls (rate limits)
tabs($('artistTabs'),showArtists);
setTimeout(()=>tabs($('albumTabs'),showAlbums),1200);
loadFilms();loadManual();
$('updated').textContent="loaded "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
})();

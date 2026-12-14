(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];

/* toast */
let toastEl,toastT;
function toast(t){
  if(!toastEl){toastEl=document.createElement('div');toastEl.className='toast';toastEl.setAttribute('role','status');document.body.appendChild(toastEl)}
  toastEl.textContent=t;toastEl.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>toastEl.classList.remove('on'),2000);
}
async function copyText(text){
  try{
    if(navigator.clipboard&&isSecureContext)await navigator.clipboard.writeText(text);
    else{const a=document.createElement('textarea');a.value=text;a.style.cssText='position:fixed;opacity:0';document.body.appendChild(a);a.select();const ok=document.execCommand('copy');a.remove();if(!ok)throw 0}
    return true;
  }catch(e){return false}
}

/* cursor spotlight on tiles */
$$('.tile').forEach(t=>{
  t.addEventListener('pointermove',e=>{const r=t.getBoundingClientRect();t.style.setProperty('--mx',e.clientX-r.left+'px');t.style.setProperty('--my',e.clientY-r.top+'px')});
});

/* copy buttons: <button data-copy="#id"> or data-copy-text="..." */
$$('[data-copy],[data-copy-text]').forEach(b=>{
  const label=b.textContent;let t;
  b.addEventListener('click',async()=>{
    const text=b.dataset.copyText||$(b.dataset.copy).textContent.trim();
    const ok=await copyText(text);
    clearTimeout(t);
    if(b.classList.contains('btn')){b.classList.toggle('done',ok);b.textContent=ok?'Copied':'Copy failed';t=setTimeout(()=>{b.classList.remove('done');b.textContent=label},2000)}
    toast(ok?'Copied to clipboard':'Copy failed — select and copy manually');
  });
});

/* Google Drive / YouTube embeds: <div data-videos='[...]' data-ratio="16/9"> */
const driveId=l=>{const m=(l||'').match(/drive\.google\.com\/file\/d\/([\w-]+)/)||(l||'').match(/[?&]id=([\w-]+)/);return m?m[1]:null};
const ytUrl=l=>{const m=(l||'').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);return m?'https://www.youtube.com/embed/'+m[1]+'?rel=0&playsinline=1':null};
window.buildVideos=function(grid){
  if(!grid||grid.dataset.built)return;grid.dataset.built='1';
  const links=JSON.parse(grid.dataset.videos),ratio=grid.dataset.ratio||'16/9',label=grid.dataset.label;
  grid.classList.add('vgrid','r-'+ratio.replace('/','x'));
  links.forEach((l,i)=>{
    const d=driveId(l),src=d?'https://drive.google.com/file/d/'+d+'/preview':ytUrl(l);if(!src)return;
    const wrap=document.createElement('div');
    if(label){const lb=document.createElement('div');lb.className='vlabel';lb.textContent=label+' '+(i+1);wrap.appendChild(lb)}
    const box=document.createElement('div');box.className='vframe';box.style.setProperty('--ar',ratio);
    const f=document.createElement('iframe');f.src=src;f.loading='lazy';f.title=(label||'Video')+' '+(i+1);
    f.allow='autoplay; fullscreen; picture-in-picture';f.referrerPolicy='no-referrer';
    box.appendChild(f);wrap.appendChild(box);grid.appendChild(wrap);
  });
};
$$('[data-videos]').forEach(g=>{if(!g.closest('.view'))buildVideos(g)});

/* hash views (collabs) */
const views=$$('.view');
if(views.length){
  const route=()=>{
    const id=location.hash.replace('#/','').replace('#','')||'home';
    const target=document.getElementById(id)&&views.includes(document.getElementById(id))?document.getElementById(id):document.getElementById('home');
    views.forEach(v=>{const on=v===target;v.classList.toggle('on',on);if(!on)$$('[data-videos]',v).forEach(g=>{g.innerHTML='';delete g.dataset.built})});
    $$('[data-videos]',target).forEach(buildVideos);
    window.scrollTo(0,0);
    const c=$('#crumb');if(c)c.innerHTML='meeer.lol / <b>'+(target.dataset.name||'Collabs')+'</b>';
  };
  addEventListener('hashchange',route);route();
}

/* lightbox */
const lb=$('#lb');
if(lb){lb.addEventListener('click',()=>lb.classList.remove('on'));addEventListener('keydown',e=>{if(e.key==='Escape')lb.classList.remove('on')})}

/* encrypted gallery (Wadera HQ) */
const vault=$('#vault');
if(vault){
  const form=$('#vform'),input=$('#vpass'),msg=$('#vmsg'),gal=$('#gal'),gate=$('#gate'),open=$('#open');
  const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  let data=null;
  async function load(){if(!data){const r=await fetch('/assets/vault.json');if(!r.ok)throw new Error('load');data=await r.json()}return data}
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const pw=input.value;if(!pw)return;
    msg.className='msg';msg.textContent='Unlocking…';
    try{
      const v=await load(),enc=new TextEncoder();
      const base=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveKey']);
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(v.salt),iterations:v.iter,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
      const urls=[];
      for(const it of v.items){
        const raw=b64(it.d),pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},key,raw.slice(12));
        urls.push(URL.createObjectURL(new Blob([pt],{type:it.t})));
      }
      gal.innerHTML='';
      urls.forEach(u=>{const im=new Image();im.src=u;im.alt='';im.loading='lazy';im.onclick=()=>{$('#lb img').src=u;lb.classList.add('on')};gal.appendChild(im)});
      gate.hidden=true;open.hidden=false;input.value='';
    }catch(err){msg.className='msg err';msg.textContent='Wrong password. Try again.'}
  });
}

/* AI course quiz */
const quiz=$('#quiz');
if(quiz){
  const ov=$('#overlay'),q1=$('#q1'),q2=$('#q2'),res=$('#res'),rt=$('#rt'),a1=$('#a1'),a2=$('#a2');
  const reset=()=>{a1.value='';a2.value='';q1.hidden=false;q2.hidden=true;res.hidden=true;rt.className='verdict'};
  const show=(t,good)=>{q1.hidden=q2.hidden=true;rt.textContent=t;rt.classList.add(good?'good':'bad');res.hidden=false};
  $('#reg').onclick=()=>{reset();ov.classList.add('on')};
  $('#n1').onclick=()=>{if(!a1.value)return;a1.value==='no'?show('STFU BIH',false):(q1.hidden=true,q2.hidden=false)};
  $('#n2').onclick=()=>{if(!a2.value)return;a2.value==='no'?show('GTFO HERE',false):show('GOODBOY',true)};
  $('#cl').onclick=()=>ov.classList.remove('on');
  ov.addEventListener('click',e=>{if(e.target===ov)ov.classList.remove('on')});
}

/* click-to-copy tiles (Discord username) */
$$('[data-tile-copy]').forEach(t=>t.addEventListener('click',async()=>{
  const ok=await copyText(t.dataset.tileCopy);toast(ok?'Discord username “'+t.dataset.tileCopy+'” copied':'Copy failed');
}));
})();

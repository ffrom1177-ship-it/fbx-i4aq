import Hls from 'hls.js';

const $ = (id) => document.getElementById(id);
const state = { channels: [], categories: [], category: 'all', query: '', favoritesOnly: false, favorites: new Set(JSON.parse(localStorage.getItem('fbx_favorites') || '[]')), currentChannel: null, hls: null };

function showToast(message) {
  const el = $('toast'); el.textContent = message; el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2600);
}
function text(value) { return value == null ? '' : String(value); }
function normalizeCategory(ch) {
  const value = ch.category ?? ch.category_id ?? ch.group ?? ch.group_title ?? 'غير مصنف';
  if (typeof value === 'object') return text(value.name || value.title || value.id || 'غير مصنف');
  const found = state.categories.find(c => text(c.id) === text(value));
  return found ? text(found.name || found.title || found.id) : text(value);
}
function allSources(ch) {
  const result = [];
  const add = (url, label, extra={}) => { if (typeof url === 'string' && url.trim() && url.trim() !== '1') result.push({url:url.trim(), label:label || `سيرفر ${result.length+1}`, ...extra}); };
  if (Array.isArray(ch.sources)) ch.sources.forEach((s,i) => {
    if (typeof s === 'string') add(s, `سيرفر ${i+1}`);
    else if (s && typeof s === 'object') add(s.url || s.stream_url || s.link, s.name || s.label || s.quality || `سيرفر ${i+1}`, s);
  });
  add(ch.primary_url || ch.url || ch.stream_url, 'السيرفر الأساسي');
  add(ch.backup_url || ch.backup, 'السيرفر الاحتياطي');
  const seen = new Set();
  return result.filter(s => !seen.has(s.url) && seen.add(s.url));
}
function channelName(ch) { return text(ch.name || ch.title || ch.channel_name || ch.id || 'قناة'); }
function renderCategories() {
  const nav = $('categoryNav');
  const values = ['all', ...new Set(state.channels.map(normalizeCategory))];
  nav.innerHTML = '';
  values.forEach(v => {
    const b = document.createElement('button'); b.className = `category ${state.category===v?'active':''}`;
    b.textContent = v === 'all' ? 'الكل' : v; b.onclick = () => { state.category=v; render(); };
    nav.appendChild(b);
  });
}
function render() {
  renderCategories();
  const query = state.query.toLocaleLowerCase();
  const list = state.channels.filter(ch => {
    const matchesCategory = state.category === 'all' || normalizeCategory(ch) === state.category;
    const matchesQuery = `${channelName(ch)} ${normalizeCategory(ch)}`.toLocaleLowerCase().includes(query);
    return matchesCategory && matchesQuery && (!state.favoritesOnly || state.favorites.has(text(ch.id)));
  });
  $('sectionTitle').textContent = state.favoritesOnly ? 'قنواتي المفضلة' : state.category === 'all' ? 'جميع القنوات' : state.category;
  $('channelCount').textContent = `${list.length} قناة`;
  $('emptyState').classList.toggle('hidden', list.length !== 0);
  const grid = $('channelGrid'); grid.innerHTML = '';
  list.forEach(ch => {
    const id = text(ch.id || channelName(ch));
    const card = document.createElement('article'); card.className='channel-card';
    const logo = ch.logo || ch.logo_url || ch.image || '';
    const wrap = document.createElement('div'); wrap.className='logo-wrap';
    if (logo) { const img=document.createElement('img'); img.src=logo; img.alt=''; img.loading='lazy'; img.onerror=()=>{wrap.innerHTML=`<span class="logo-fallback">${channelName(ch).slice(0,2)}</span>`;}; wrap.appendChild(img); }
    else { const fallback=document.createElement('span'); fallback.className='logo-fallback'; fallback.textContent=channelName(ch).slice(0,2); wrap.appendChild(fallback); }
    const name=document.createElement('div'); name.className='channel-name'; name.textContent=channelName(ch);
    const cat=document.createElement('div'); cat.className='channel-category'; cat.textContent=normalizeCategory(ch);
    const fav=document.createElement('button'); fav.className=`fav-star ${state.favorites.has(id)?'saved':''}`; fav.type='button'; fav.textContent=state.favorites.has(id)?'★':'☆'; fav.setAttribute('aria-label','إضافة للمفضلة');
    fav.onclick=(e)=>{e.stopPropagation(); toggleFavorite(id);};
    card.append(fav,wrap,name,cat); card.onclick=()=>openPlayer(ch); grid.appendChild(card);
  });
}
function toggleFavorite(id) {
  if(state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
  localStorage.setItem('fbx_favorites',JSON.stringify([...state.favorites])); render();
}
function stopPlayer() {
  const video=$('videoPlayer'); video.pause(); video.removeAttribute('src'); video.load();
  if(state.hls){state.hls.destroy();state.hls=null;}
}
function playSource(source) {
  stopPlayer();
  const video=$('videoPlayer'); const status=$('playerStatus');
  const url=source.url;
  const directHls=/\.m3u8($|[?#])/i.test(url);
  const directFile=/\.(mp4|webm|ogg|m4v)($|[?#])/i.test(url);
  if (!directHls && !directFile) {
    status.textContent='هذا الرابط صفحة وسيطة أو تحويل وليس رابط فيديو مباشر. مشغل FBX IRAQ لا يستطيع تشغيل صفحات التحويل كأنها HLS. استخدم رابط بث مباشر مرخّص ينتهي بـ .m3u8 أو ملف فيديو مباشر.';
    return;
  }
  status.textContent=`جاري تشغيل: ${source.label}`;
  if (directHls && Hls.isSupported()) {
    state.hls=new Hls({enableWorker:true});
    state.hls.loadSource(url); state.hls.attachMedia(video);
    state.hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{}));
    state.hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal) status.textContent='تعذر تشغيل هذا السيرفر. جرّب سيرفراً آخر أو تحقق من الرابط.';});
  } else if (directHls && video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src=url; video.play().catch(()=>{});
  } else {
    video.src=url; video.play().catch(()=>{status.textContent='لم يبدأ التشغيل تلقائياً. اضغط تشغيل أو جرّب سيرفراً آخر.';});
  }
}
function openPlayer(ch) {
  state.currentChannel=ch; $('playerTitle').textContent=channelName(ch);
  $('playerModal').classList.remove('hidden');
  const list=allSources(ch); const container=$('sourceList'); container.innerHTML='';
  if(!list.length){$('playerStatus').textContent='لا توجد روابط تشغيل صالحة لهذه القناة في ملف JSON.';return;}
  list.forEach((s,i)=>{const b=document.createElement('button');b.className='source-btn';b.textContent=s.label;b.onclick=()=>playSource(s);container.appendChild(b);});
  playSource(list[0]);
}
function closePlayer(){ $('playerModal').classList.add('hidden'); stopPlayer(); }
$('closePlayer').onclick=closePlayer;
$('playerModal').addEventListener('click',e=>{if(e.target===$('playerModal'))closePlayer();});
$('searchInput').addEventListener('input',e=>{state.query=e.target.value;render();});
$('favFilter').onclick=()=>{state.favoritesOnly=!state.favoritesOnly;$('favFilter').classList.toggle('active',state.favoritesOnly);render();};

async function loadData(){
  try{
    const response=await fetch('/data/channels.json',{cache:'no-store'});
    if(!response.ok) throw new Error('missing');
    const data=await response.json();
    state.categories=Array.isArray(data.categories)?data.categories:[];
    state.channels=Array.isArray(data.channels)?data.channels:[];
    if(!state.channels.length) throw new Error('empty');
    render();
  }catch(e){
    $('emptyState').classList.remove('hidden');
    $('emptyState').innerHTML='ملف القنوات غير موجود أو فارغ.<br><br>ضع ملف JSON الأصلي داخل <b>www/data/channels.json</b> ثم أعد تشغيل المشروع.';
    $('channelCount').textContent='0 قناة';
    showToast('أضف ملف القنوات JSON أولاً');
  }
}
loadData();
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

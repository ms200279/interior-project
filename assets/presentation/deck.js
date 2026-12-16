'use strict';
(() => {
  const deck = document.querySelector('#deck');
  const slides = Array.from(deck.querySelectorAll('section'));
  const $ = id => document.getElementById(id);
  const finishes = [...$('finishes').querySelectorAll('button')];
  const studies = {
    warm: ['계단식 배치', '숨숨집에서 발판을 딛고\n창가 쉼터로 오릅니다.'],
    modern: ['수직 배치', '숨숨집을 위로 쌓아\n급식기 옆을 비워 둡니다.'],
    blue: ['수평 배치', '낮은 모듈을 나란히 놓고\n급식기는 창가에 둡니다.']
  };
  const frames = new Map();
  const pack = window.saiPack;
  let index = -1, mood = 'warm', selected = null, idleTimer;
  const progress = i => String(i).padStart(2,'0');

  for(const img of deck.querySelectorAll('[data-art]')){
    const file = 'assets/renders/' + img.dataset.art + '.jpg';
    img.src = pack ? pack.asset(file) : file;
  }
  // Keep one context alive per viewer so the original cameras animate between scenes.
  function prepare(kind){
    if(frames.has(kind)) return frames.get(kind);
    const frame = document.createElement('iframe');
    const file = kind === 'apt' ? 'apartment-84.html' : 'feeder.html';
    frame.name = 'sai-' + kind;
    frame.title = kind === 'apt' ? '공간 시연' : '자동급식기 시연';
    frame.tabIndex = -1;
    if(pack) frame.srcdoc = pack.pages[file];
    else frame.src = file;
    const entry = {frame,ready:false};
    frames.set(kind,entry);
    $('stages').append(frame);
    return entry;
  }
  function send(){
    if(!selected?.ready) return;
    const {apt,feed} = slides[index].dataset;
    selected.frame.contentWindow.postMessage({sai:'show',apt,feed,mood},'*');
  }
  function material(value){
    mood = value;
    for(const b of finishes) b.setAttribute('aria-pressed',String(b.dataset.mood===mood));
    const [name,text] = studies[mood];
    $('study').querySelector('h2').textContent = name;
    $('study').querySelector('p').textContent = text;
    send();
  }
  function choose(value){
    if(slides[index].dataset.style) go(slides.findIndex(slide=>slide.dataset.style===value));
    else material(value);
  }
  function go(i){
    if(i<0 || i>=slides.length || i===index) return;
    const current = slides[i], {apt,feed,style} = current.dataset;
    const next = apt ? prepare('apt') : feed ? prepare('feed') : null;
    if(selected && selected!==next) selected.frame.contentWindow.postMessage({sai:'pause'},'*');
    selected = next;
    for(const entry of frames.values()){
      entry.frame.classList.toggle('active',entry===next);
      entry.frame.inert = entry!==next;
    }
    if(index!==-1) slides[index].hidden=true;
    index=i;
    current.hidden=false;
    deck.dataset.scene=current.id;
    deck.dataset.type=style ? 'study' : apt ? 'space' : feed ? 'product' : 'page';
    $('prev').disabled=i===0;
    $('next').disabled=i===slides.length-1;
    $('page').innerHTML=progress(i+1)+'<span>/</span>'+progress(slides.length);
    $('study').hidden=!style;
    $('finishes').hidden=!(apt && !Number(apt) || feed==='2');
    $('announcement').textContent=(i+1)+' / '+slides.length+' '+current.getAttribute('aria-label');
    if(style) mood=style;
    if(current.id==='feeding') mood='warm';
    material(mood);
    if(document.activeElement!==document.body) deck.focus({preventScroll:true});
    if(current.id==='meal') deck.classList.add('idle');
    if(i===0) prepare('apt');
    if(current.id==='room'||current.id==='feeding') prepare('feed');
  }
  function controls(){
    clearTimeout(idleTimer);
    deck.classList.remove('idle');
    idleTimer=setTimeout(()=>deck.classList.add('idle'),2400);
  }
  async function full(){
    try{
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      deck.focus({preventScroll:true});
    }catch{
      // A browser can deny fullscreen without an active user gesture.
      controls();
    }
  }
  function key(k){
    if(k==='ArrowRight'||k==='PageDown'||k===' ') go(index+1);
    else if(k==='ArrowLeft'||k==='PageUp') go(index-1);
    else if(k==='Home') go(0);
    else if(k==='End') go(slides.length-1);
    else if(k.toLowerCase()==='f' && document.fullscreenEnabled) full();
    else if(['1','2','3'].includes(k) && !$('finishes').hidden) choose(finishes[Number(k)-1].dataset.mood);
    else return false;
    deck.classList.add('idle');
    return true;
  }
  window.addEventListener('message',e=>{
    const entry=[...frames.values()].find(item=>item.frame.contentWindow===e.source);
    if(!entry || !e.data) return;
    if(e.data.sai==='ready'){
      entry.ready=true;
      if(selected===entry) send();
    } else if(entry===selected){
      if(e.data.sai==='key') key(e.data.key);
      if(e.data.sai==='pointer') controls();
    }
  });
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
    if(e.key===' ' && e.target.closest('button')) return;
    if(key(e.key)) e.preventDefault();
  });
  $('prev').onclick=()=>go(index-1);
  $('next').onclick=()=>go(index+1);
  $('fullscreen').hidden=!document.fullscreenEnabled;
  $('fullscreen').onclick=full;
  document.addEventListener('fullscreenchange',()=>{
    const label=document.fullscreenElement?'전체 화면 종료':'전체 화면';
    $('fullscreen').setAttribute('aria-label',label);
    $('fullscreen').title=label+' (F)';
  });
  for(const b of finishes) b.onclick=()=>choose(b.dataset.mood);
  deck.addEventListener('pointermove',controls);
  go(0);
  controls();
})();

'use strict';
(() => {
  const deck = document.querySelector('#deck');
  const slides = Array.from(deck.querySelectorAll('section'));
  const $ = id => document.getElementById(id);
  const finishes = [...$('finishes').querySelectorAll('button')];
  const frame = $('demo');
  let index = -1, mood = 'warm', ready = false, idleTimer;
  const progress = i => String(i).padStart(2,'0');

  function send(){
    const {feed} = slides[index].dataset;
    if(ready && feed!==undefined) frame.contentWindow.postMessage({sai:'show',feed,mood},'*');
  }
  function material(value){
    mood=value;
    for(const b of finishes) b.setAttribute('aria-pressed',String(b.dataset.mood===mood));
    send();
  }
  function go(i){
    if(i<0 || i>=slides.length || i===index) return;
    const current = slides[i], {feed} = current.dataset;
    const demo = feed!==undefined;
    if(!demo && !frame.inert) frame.contentWindow.postMessage({sai:'pause'},'*');
    frame.classList.toggle('active',demo);
    frame.inert=!demo;
    if(index!==-1) slides[index].hidden=true;
    index=i;
    current.hidden=false;
    deck.dataset.scene=current.id;
    $('prev').disabled=i===0;
    $('next').disabled=i===slides.length-1;
    $('page').innerHTML=progress(i+1)+'<span>/</span>'+progress(slides.length);
    $('finishes').hidden=feed!=='2';
    $('announcement').textContent=(i+1)+' / '+slides.length+' '+current.getAttribute('aria-label');
    if(i===0) mood='warm';
    material(mood);
    if(document.activeElement!==document.body) deck.focus({preventScroll:true});
    if(current.id==='meal') deck.classList.add('idle');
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
    else if(['1','2','3'].includes(k) && !$('finishes').hidden) material(finishes[Number(k)-1].dataset.mood);
    else return false;
    deck.classList.add('idle');
    return true;
  }
  window.addEventListener('message',e=>{
    if(e.source!==frame.contentWindow || !e.data) return;
    if(e.data.sai==='ready'){
      ready=true;
      frame.classList.add('loaded');
      send();
    }else if(!frame.inert){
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
  for(const b of finishes) b.onclick=()=>material(b.dataset.mood);
  deck.addEventListener('pointermove',controls);
  go(0);
  // Preload only the live feeder. Gallery photographs need no 3D apartment runtime.
  if(window.saiFeeder) frame.srcdoc=window.saiFeeder;
  else frame.src='feeder.html';
  controls();
})();

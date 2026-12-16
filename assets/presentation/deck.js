'use strict';
(() => {
  const deck = document.querySelector('#deck');
  const slides = Array.from(deck.querySelectorAll('section'));
  const $ = id => document.getElementById(id);
  const finishes = [...$('finishes').querySelectorAll('button')];
  const viewers = {feed:$('demo'),apt:$('apt')};
  let index = -1, mood = 'warm', idleTimer;
  let mealEnded=false, advancePending=false, mealTimer;
  const progress = i => String(i).padStart(2,'0');
  const ready = frame => frame.classList.contains('loaded');

  function material(value,changeOnly=false){
    mood=value;
    const current=slides[index], {feed,apt}=current.dataset;
    const backup=apt!==undefined&&!ready(viewers.apt)&&!!current.querySelector('.still');
    $('finishes').hidden=feed!=='2'&&!backup;
    $('finishes').classList.toggle('backup',backup);
    for(const b of finishes) b.setAttribute('aria-pressed',String(b.dataset.mood===mood));
    if(feed!==undefined&&ready(viewers.feed)){
      viewers.feed.contentWindow.postMessage({sai:'show',feed,mood},'*');
    }
    if(!apt)return;
    if(ready(viewers.apt)){
      viewers.apt.contentWindow.postMessage({sai:'show',apt:changeOnly?'mood':apt,mood},'*');
    }else if(backup){
      const photo=current.querySelector('img');
      const file=apt==='overview'
        ? 'assets/renders/overview-'+(mood==='modern'?'modern-night':mood)+'.png'
        : 'assets/presentation/images/gpt-'+(mood==='warm'?'wood':mood)+'.jpg';
      photo.dataset.mood=mood;
      photo.src=window.saiPack?.asset(file)??file;
    }
  }
  function move(delta){
    // One early advance is held until the final feeding pose has been drawn.
    if(delta===1&&slides[index].id==='meal'&&ready(viewers.feed)&&!mealEnded){
      advancePending=true;
      return;
    }
    let next=index+delta;
    while(!ready(viewers.apt)&&slides[next]?.matches('[data-apt]:empty'))next+=delta;
    go(next);
  }
  function go(i){
    if(i<0 || i>=slides.length || i===index) return;
    clearTimeout(mealTimer);
    advancePending=mealEnded=false;
    const current=slides[i];
    for(const [type,frame] of Object.entries(viewers)){
      const active=current.dataset[type]!==undefined;
      if(!active&&!frame.inert)frame.contentWindow.postMessage({sai:'pause'},'*');
      frame.classList.toggle('active',active);
      frame.inert=!active;
    }
    if(index!==-1) slides[index].hidden=true;
    index=i;
    current.hidden=false;
    deck.dataset.scene=current.id;
    $('prev').disabled=i===0;
    $('next').disabled=i===slides.length-1;
    $('page').innerHTML=progress(i+1)+'<span>/</span>'+progress(slides.length);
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
    if(k==='ArrowRight'||k==='PageDown'||k===' ') move(1);
    else if(k==='ArrowLeft'||k==='PageUp') move(-1);
    else if(k==='Home') go(0);
    else if(k==='End') go(slides.length-1);
    else if(k.toLowerCase()==='f' && document.fullscreenEnabled) full();
    else if(['1','2','3'].includes(k) && (!$('finishes').hidden||['model','home','use'].includes(slides[index].id))){
      material(finishes[Number(k)-1].dataset.mood,true);
    }
    else return false;
    deck.classList.add('idle');
    return true;
  }
  window.addEventListener('message',e=>{
    const frame=Object.values(viewers).find(f=>e.source===f.contentWindow);
    if(!frame||!e.data)return;
    const {sai,key:value}=e.data;
    if(sai==='ready'){
      frame.classList.add('loaded');
      if(!frame.inert)material(mood);
    }else if(!frame.inert){
      if(sai==='key')key(value);
      if(sai==='pointer')controls();
      if(sai==='mood'&&frame===viewers.apt&&finishes.some(b=>b.dataset.mood===value))mood=value;
      if(sai==='meal-end'&&frame===viewers.feed&&slides[index].id==='meal'){
        mealTimer=setTimeout(()=>{
          mealEnded=true;
          if(advancePending)move(1);
        },450);
      }
    }
  });
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
    if(e.key===' ' && e.target.closest('button')) return;
    if(key(e.key)) e.preventDefault();
  });
  $('prev').onclick=()=>move(-1);
  $('next').onclick=()=>move(1);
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
  for(const [type,file] of Object.entries({feed:'feeder.html',apt:'apartment-84.html'})){
    if(window.saiPack)viewers[type].srcdoc=window.saiPack.pages[file];
    else viewers[type].src=file;
  }
  controls();
})();

'use strict';
// The two standalone viewers own their keyboard handlers outside the presentation.
if(parent!==window && ['sai-apt','sai-feed'].includes(window.name)){
  document.documentElement.classList.add('sai');
  const notify=(sai,key)=>parent.postMessage({sai,key},'*');
  window.saiStage = {
    pack:location.href==='about:srcdoc' ? parent.saiPack : null,
    connect(show,pause){
      addEventListener('message',event=>{
        if(event.source!==parent) return;
        if(event.data?.sai==='show') show(event.data);
        if(event.data?.sai==='pause') pause();
      });
      notify('ready');
    }
  };
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey) return;
    const keys=['ArrowLeft','ArrowRight','PageUp','PageDown','Home','End',' ','f','F','1','2','3'];
    if(!keys.includes(e.key)) return;
    if(e.key===' ' && e.target.closest('button')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if(!e.repeat) notify('key',e.key);
  },true);
  let last=-100;
  addEventListener('pointermove',()=>{
    if(performance.now()-last<100) return;
    last=performance.now();
    notify('pointer');
  });
}

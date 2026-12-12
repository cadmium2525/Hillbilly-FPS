// The downloadable single-file edition does not need or register a worker.
export function setupApp(){
  if(!document.querySelector('link[rel=manifest]') || !window.isSecureContext ||
     !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;

  const $=id=>document.getElementById(id);
  const install=$('install'),confirm=$('installNow'),update=$('updateGame');
  const standalone=matchMedia('(display-mode: standalone)');
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  let prompt=null,installed=!!navigator.standalone;
  function refresh(){
    install.hidden=standalone.matches||installed;
    confirm.hidden=!prompt;
    $('iosHelp').hidden=!ios || !!prompt;
    $('manualHelp').hidden=ios || !!prompt;
    if(!install.hidden)$('appIcon').src='./assets/app-180.png';
  }
  refresh();
  standalone.addEventListener('change',refresh);
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    prompt=event;
    refresh();
  });
  confirm.onclick=async()=>{
    if(!prompt)return;
    const current=prompt;
    prompt=null;
    try{
      await current.prompt();
      if((await current.userChoice).outcome==='accepted')$('back').click();
    }catch{ /* Leave the platform instructions available. */ }
    refresh();
  };
  window.addEventListener('appinstalled',()=>{
    installed=true;
    if(!$('installGuide').hidden)$('back').click();
    refresh();
  });

  const status=message=>{
    for(const el of document.querySelectorAll('.cacheStatus'))el.textContent=message;
  };
  status('オフライン用データを保存中…');
  const failed=()=>status('オフラインの準備ができませんでした。オンラインで再読み込みしてください。');
  const sw=navigator.serviceWorker;
  let applying=false;
  sw.addEventListener('controllerchange',()=>{
    // Never interrupt a match, even when a different tab accepts an update.
    if(applying && !$('home').hidden)location.reload();
    else if($('updateGame').hidden===false)update.onclick=()=>location.reload();
  });
  sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    function offer(worker){
      if(!worker||!reg.active)return;
      update.hidden=false;
      update.onclick=()=>{
        if($('home').hidden)return;
        if(worker.state==='activated'||worker.state==='redundant')return location.reload();
        applying=true;
        $('modes').inert=true;
        update.disabled=true;
        update.textContent='更新中…';
        worker.postMessage('activate');
      };
    }
    function observe(){
      const worker=reg.installing;
      if(!worker)return;
      worker.addEventListener('statechange',()=>{
        if(worker.state==='installed')offer(worker);
        if(worker.state==='redundant'&&!reg.active)failed();
      });
    }
    offer(reg.waiting);
    observe();
    reg.addEventListener('updatefound',observe);
    sw.ready.then(()=>status('オフラインでプレイできます'));
    // Also check an installed app resumed from the background.
    let lastCheck=Date.now();
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden && Date.now()-lastCheck>3600000){
        lastCheck=Date.now();
        reg.update().catch(()=>{});
      }
    });
  }).catch(failed);
}

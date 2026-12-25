// Title, language choice and the landscape touch shell. Battle controls live in controls.js.
(() => {
  'use strict';
  const {enabled, en, switchLanguage} = Mobile;
  const doc = document;
  const root = doc.documentElement;
  const orientation = matchMedia('(orientation: portrait)');
  const icon = (path) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter">' + path + '</svg>';
  const globe = icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3q-8 9 0 18q8-9 0-18"/>');
  const fullscreen = icon('<path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/>');
  const restore = icon('<path d="M9 3v6H3M15 3v6h6M21 15h-6v6M9 21v-6H3"/>');
  const button = (label, content, handler) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label',label);
    b.innerHTML = content;
    b.onclick = e => { e.stopPropagation(); handler(); };
    return b;
  };
  const languageButton = () => {
    const label = en ? '简体中文' : 'English';
    const b = button(label, globe + '<span>' + label + '</span>', switchLanguage);
    b.className = 'h5-lang';
    b.lang = en ? 'zh-CN' : 'en';
    return b;
  };
  const full = () => doc.fullscreenElement || doc.webkitFullscreenElement;
  const supported = (doc.fullscreenEnabled && root.requestFullscreen) ||
                    (doc.webkitFullscreenEnabled && root.webkitRequestFullscreen);
  async function enterFull() {
    if (!full()) await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    if (orientation.matches && screen.orientation && screen.orientation.lock) {
      try { await screen.orientation.lock('landscape'); } catch (_) { /* rotate by hand */ }
    }
  }
  async function toggleFull() {
    try {
      if (full()) await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
      else await enterFull();
    } catch (_) {
      if (doc.getElementById('orient').hidden) {
        UI.modal('<div class="panel w1"><p>' + (en ? 'This browser blocked fullscreen. You can still play in landscape.' : '当前浏览器未允许全屏，横屏仍可继续游戏。') + '</p><button data-close>' + (en?'Back':'返回') + '</button></div>');
      }
    }
  }
  function syncFull() {
    doc.querySelectorAll('.h5-fs').forEach(b => {
      const label = full() ? (en ? 'Exit fullscreen' : '退出全屏') : (en ? 'Fullscreen' : '全屏');
      b.setAttribute('aria-label',label);
      b.title = label;
      b.innerHTML = (full() ? restore : fullscreen) + (b.hasAttribute('data-text') ? '<span>'+label+'</span>' : '');
    });
  }
  function addFull(parent, text=false) {
    if (!supported) return;
    const b = button('', '', toggleFull);
    b.className = 'h5-fs';
    if (text) b.setAttribute('data-text','');
    parent.appendChild(b);
    syncFull();
  }
  const title = UI.title;
  UI.title = function() {
    title.apply(this,arguments);
    const bar = doc.createElement('div');
    bar.className = 'h5-toolbar';
    bar.appendChild(languageButton());
    this.root.appendChild(bar);
    if (!enabled) return;
    addFull(bar);
    const menu = this.root.querySelector('.title .menu');
    // The original handlers for each command remain in the game UI.
    const commands = [
      ['quick', en?'Quick start':'快速出发','<path fill="currentColor" stroke="none" d="M5 2v20l16-10Z"/>'],
      ['start', en?'Camp':'进入营地','<path d="M4 20L14 3M10 3l10 17M4 20h16M9 20l3-5l3 5"/>'],
      ['bench', en?'Skills':'升级树','<path d="M9 3h6v6H9zM3 16h6v5H3zM15 16h6v5h-6zM12 9v4M6 16v-3h12v3"/>'],
      ['codex', en?'Codex':'图鉴','<path d="M3 4h6l3 2l3-2h6v15h-6l-3 2l-3-2H3zM12 6v15"/>'],
      ['help', en?'Controls':'操作说明','<path d="M6 8a6 6 0 1110 4l-4 3v1M12 20v1"/>'],
      ['set', en?'Settings':'设置','<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10M6 4h4v4H6zM14 10h4v4h-4zM7 16h4v4H7z"/>']
    ];
    const buttons = commands.map(([key,label,drawing]) => {
      const b = menu.querySelector('[data-a="'+key+'"]');
      b.innerHTML = icon(drawing)+'<span>'+label+'</span>';
      if (key === 'bench' && Save.tapes) {
        const t = doc.createElement('em');
        t.textContent = Save.tapes;
        b.appendChild(t);
      }
      return b;
    });
    menu.replaceChildren(...buttons);
    const place = World.snowy ? (en?'Snow Ridge':'雪岭') : World.park ? (en?'Lantern Park':'千灯乐园') : (en?'Bluestone':'青石镇');
    this.root.querySelector('.title .tag').textContent = en ? place + ' · Survive until dawn.' : place + ' · 撑过八分钟，迎战首领。';
    this.root.querySelector('.ver').textContent = en ? '3 SURVIVORS  /  4 NIGHTS' : '三名幸存者  /  四个夜晚';
  };
  const settings = UI.settings;
  UI.settings = function() {
    const result = settings.apply(this,arguments);
    if (Game.state === 'title' || (enabled && supported)) {
      const panel = this.root.querySelector('.modal:last-child .w1');
      if (panel) {
        const row = doc.createElement('div');
        row.className='h5-options';
        panel.insertBefore(row,panel.querySelector('[data-close]'));
        if (Game.state === 'title') row.appendChild(languageButton());
        if (enabled) addFull(row,true);
      }
    }
    return result;
  };
  if (!enabled) return;
  // Touch controls consume compatibility mouse events. Resume audio from an
  // actual gesture even after the browser has suspended the tab.
  doc.addEventListener('pointerup', () => {
    if (!UI.root || doc.hidden) return;
    if (!Snd.ctx) Snd.init();
    if (Snd.ctx && ['interrupted','suspended'].includes(Snd.ctx.state))
      Snd.ctx.resume().catch(()=>{});
  },true);
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden && Snd.ctx?.state === 'running') Snd.ctx.suspend().catch(()=>{});
  });
  // A page discarded under graphics-memory pressure must not leave a live
  // combat loop running behind a blank playfield.
  const lost = () => {
    if (doc.getElementById('gl-lost')) return;
    Main.manual = true;
    if (Game.state === 'play') Game.pause();
    if (Snd.ctx?.state === 'running') Snd.ctx.suspend().catch(()=>{});
    const panel = doc.createElement('div');
    panel.id = 'gl-lost';
    panel.className = 'modal';
    panel.setAttribute('role','alert');
    const note = en ? 'Graphics stopped. Close other tabs and reopen the game. Your current run will end.' :
      '图形渲染已中断。请关闭其他标签页，再重新载入游戏。本局将结束。';
    panel.innerHTML = '<div class="panel w1"><h3>DEAD AIR</h3><p>'+note+'</p></div>';
    const retry = en ? 'Reload game' : '重新载入';
    panel.firstChild.appendChild(button(retry,retry,()=>location.reload()));
    doc.body.appendChild(panel);
  };
  doc.getElementById('gl').addEventListener('webglcontextlost',lost);
  doc.addEventListener('fullscreenchange',syncFull);
  doc.addEventListener('webkitfullscreenchange',syncFull);
  UI.help = function() {
    const hints = en ? [
      ['Move','Drag the left stick. Auto targets nearby zombies.'],
      ['Attack','Turn Auto off, then hold and drag on the right to aim and attack.'],
      ['Dash','Dodge a hit or cross danger. You have two charges.'],
      ['Ult','Tap when charged. Kills recharge your Ultimate.'],
      ['Radio','Tap a Signal to upgrade. Mix up to four hosts.'],
      ['Camp','Move close and tap Use. Open the menu to return to the title screen.']
    ] : [
      ['移动','拖动左侧摇杆，自动攻击附近丧尸。'],
      ['手动攻击','关闭自动后，按住右侧空白处滑动瞄准并攻击。'],
      ['闪避','点按穿过危险区域，可储存两次。'],
      ['绝招','充满后点按释放，击杀可加快充能。'],
      ['电台','升级时点选频段，一局最多收听四位主播。'],
      ['营地','靠近后点互动。从菜单回标题页切换语言。']
    ];
    const list = hints.map(([a,b]) => '<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('');
    this.modal('<div class="panel w1 h5-help"><h3>'+(en?'Controls':'操作说明')+'</h3><dl>'+list+'</dl><button data-close>'+(en?'Got it':'知道了')+'</button></div>');
  };
  const vert = doc.getElementById('orient');
  vert.innerHTML = '<div class="rotate-art">'+icon('<g transform="rotate(-24 12 12)"><rect x="3" y="6" width="18" height="12" rx="1" stroke-width="1.3"/><path d="M18 11v2" stroke-width="1.2"/></g><path d="M3 9a10 10 0 019-7l-2 3M21 15a10 10 0 01-9 7l2-3" stroke-width="1.2"/>')+'</div><strong>'+(en?'Rotate to landscape':'请横屏游玩')+'</strong><p>'+(en?'Turn your phone sideways to play DEAD AIR.':'将手机横过来，开始收听《死寂频段》。')+'</p>';
  addFull(vert,true);
  function protect() {
    vert.hidden = !orientation.matches;
    if ((doc.hidden || orientation.matches) && Game.state === 'play') Game.pause();
  }
  if (orientation.addEventListener) orientation.addEventListener('change', protect);
  else orientation.addListener(protect);
  doc.addEventListener('visibilitychange', protect);
  window.addEventListener('pagehide', () => { if (Game.state === 'play') Game.pause(); });
  protect();
})();

/* Touch controls for the landscape web build. Leave the desktop input path alone. */
(() => {
  'use strict';
  const M = window.Mobile;
  if (!M?.enabled) return;

  const label = (zh, en) => M.en ? en : zh;
  const paths = {
    pause: 'M3 2h4v12H3zM9 2h4v12H9z',
    pack: 'M5 1h6v2h2v2h1v9H2V5h1V3h2zM7 2v1h2V2zM4 6v2h8V6zM5 10v2h6v-2z',
    go: 'M1 2h2v2h2v2h2v4H5v2H3v2H1zM8 2h2v2h2v2h2v4h-2v2h-2v2H8z',
    dash: 'M3 1h4v2h2v2h2v2h2v2h-2v2H9v2H7v2H3v-2h2v-2h2V9H1V7h6V5H5V3H3z',
    ult: 'M8 0h5v2h-2v3H9v1h5v2h-2v2h-2v2H8v2H6v2H4v-3h1v-3h1V9H2V7h2V5h2V3h2z',
    auto: 'M7 0h2v3H7zM3 2h3v2H4v2H2V3h1zM10 2h3v1h1v3h-2V4h-2zM0 7h3v2H0zM13 7h3v2h-3zM2 10h2v2h2v2H3v-1H2zM10 12h2v-2h2v3h-1v1h-3zM7 13h2v3H7zM6 6h4v4H6z',
    use: 'M6 1h2v7h1V5h2v2h1V6h1v2h1v5h-1v2H5v-2H4v-2H2V8h2v1h2z',
    left: 'M6 1v3h6v1h2v2h1v5h-2v2H9v-2h3V8h-1V7H6v3H5V9H4V8H3V7H2V6H1V5h1V4h1V3h1V2h1V1z'
  };
  function icon(id) {
    return '<svg aria-hidden="true" viewBox="0 0 16 16" shape-rendering="crispEdges"><path fill-rule="evenodd" d="' + paths[id] + '"/></svg>';
  }
  function key(action, sym, text, extra = '') {
    return '<button type="button" data-pad="' + action + '" aria-label="' + text + '" title="' + text + '">' + icon(sym) + '<span>' + text + '</span>' + extra + '</button>';
  }
  const pad = document.createElement('div');
  pad.id = 'mobile-controls';
  pad.hidden = true;
  pad.innerHTML =
    '<div class="mc-stick" aria-hidden="true"><div class="mc-ring"><i></i><i></i><i></i><i></i></div><div class="mc-hat"></div></div>' +
    '<div class="mc-tools">' +
    key('bag', 'pack', label('背包','Gear')) + key('start','go',label('快速出发','Quick Start')) +
    key('pause','pause',label('暂停','Pause')) + '</div>' +
    '<div class="mc-actions">' +
    key('auto','auto',label('自动','Auto')) + key('use','use',label('互动','Use')) +
    key('ult','ult',label('绝招','Ult'),'<i class="mc-charge"><i></i></i>') +
    key('dash','dash',label('闪避','Dash'),'<i class="mc-pips"></i>') + '</div>';
  document.body.appendChild(pad);

  const stick = pad.querySelector('.mc-stick');
  const hat = pad.querySelector('.mc-hat');
  const keys = Object.fromEntries([...pad.querySelectorAll('[data-pad]')].map(b => [b.dataset.pad, b]));
  const meter = pad.querySelector('.mc-charge i');
  const pips = pad.querySelector('.mc-pips');
  let state = '', move = null, aim = null, lastPercent = -1, lastDash = '', lastAuto, lastNear;
  const held = new Map();
  let exclusions = null;

  // Camera-edge markers point to offscreen enemies and loot. Keep their
  // bearing but pull them inward if a thumb control covers the arrow.
  function markerBounds() {
    const w = innerWidth/2, h = innerHeight/2;
    const boxes = [stick,keys.auto,keys.dash,keys.ult,pad.querySelector('.mc-tools')].map(el => {
      const b = el.getBoundingClientRect();
      return {left:b.left-18-w, right:b.right+18-w, top:b.top-18-h, bottom:b.bottom+18-h};
    });
    return {w,h,boxes};
  }
  function clearMarkers() {
    if (!UI.mk?.length) return;
    if (!exclusions) exclusions = markerBounds();
    const {w,h,boxes} = exclusions;
    for (const el of UI.mk) {
      if (el.hidden) break;
      const pos = /^translate\(([-.\d]+)px,\s*([-.\d]+)px\)/.exec(el.style.transform);
      if (!pos) continue;
      const x = +pos[1]-w, y = +pos[2]-h;
      let k = 1;
      for (const b of boxes) {
        if (x*k < b.left || x*k > b.right || y*k < b.top || y*k > b.bottom) continue;
        const kx = x ? (x<0 ? b.right : b.left)/x : 0;
        const ky = y ? (y<0 ? b.bottom : b.top)/y : 0;
        k = Math.max(kx,ky,0);
      }
      if (k < 1) el.style.transform = 'translate('+Math.round(w+k*x)+'px,'+Math.round(h+k*y)+'px) translate(-50%,-50%)';
    }
  }

  function playable() {
    if (!UI.root || innerWidth <= innerHeight || document.hidden || P.dead) return '';
    if (Game.state === 'play') return 'play';
    return Game.state === 'camp' && !Camp.busy ? 'camp' : '';
  }
  function endMove() {
    Input.wx = Input.wy = 0;
    move = null;
    stick.classList.remove('mc-active');
    stick.style.removeProperty('left');
    stick.style.removeProperty('top');
    hat.style.removeProperty('transform');
  }
  function endAim() {
    if (aim) document.documentElement.classList.remove('mc-aiming');
    aim = null;
    Input.btn = Input.down = false;
  }
  function release(id) {
    if (move?.id === id) endMove();
    if (aim?.id === id) endAim();
    const b = held.get(id);
    held.delete(id);
    if (b && ![...held.values()].includes(b)) b.classList.remove('mc-pressed');
  }
  function reset() {
    endMove();
    endAim();
    Input.dash = false;
    Input.ult = 0;
    if (P.dbuf) P.dbuf = 0;
    for (const id of held.keys()) release(id);
  }
  function sync() {
    const next = playable();
    if (next !== state) {
      reset();
      state = next;
      pad.hidden = !state;
      document.documentElement.classList.toggle('mc-live', !!state);
      pad.dataset.scene = state;
      exclusions = null;
      lastNear = lastAuto = undefined;
    }
    if (!state) return;
    if (state === 'play') clearMarkers();
    if (aim && Input.auto) endAim();
    if (aim?.relative) direction();
    if (state === 'camp') {
      const active = !!Camp.near?.go;
      if (lastNear !== active) {
        lastNear = active;
        keys.use.setAttribute('aria-disabled', String(!active));
        UI.ce?.cp?.classList.toggle('touch-use', active);
      }
    }
    if (lastAuto !== Input.auto) {
      lastAuto = Input.auto;
      keys.auto.setAttribute('aria-pressed', String(lastAuto));
      keys.auto.querySelector('span').textContent = lastAuto ? label('自动','Auto') : label('手动','Aim');
    }
    const percent = Math.floor(Math.min(1, Math.max(0, P.ult || 0)) * 100);
    if (percent !== lastPercent) {
      lastPercent = percent;
      meter.style.width = percent + '%';
      keys.ult.classList.toggle('mc-ready', percent >= 100);
      keys.ult.querySelector('span').textContent = percent >= 100 ? label('绝招','Ult') : percent + '%';
    }
    const d = P.charges + '/' + P.dashMax;
    if (lastDash !== d) {
      lastDash = d;
      pips.innerHTML = Array.from({length: P.dashMax}, (_,i) => '<i class="' + (i < P.charges ? 'on' : '') + '"></i>').join('');
      keys.dash.classList.toggle('mc-empty', P.charges < 1);
    }
  }
  function stickMove(e) {
    const dx = e.clientX - move.x, dy = e.clientY - move.y, len = Math.hypot(dx, dy);
    const k = Math.min(1, move.r / (len || 1));
    hat.style.transform = 'translate(' + Math.round(dx*k) + 'px,' + Math.round(dy*k) + 'px)';
    const scale = Math.max(0, Math.min(1, (len / move.r - .12) / .7)) / (len || 1);
    Input.wx = dx * scale;
    Input.wy = -dy * scale;
  }
  function stickStart(e) {
    const b = stick.getBoundingClientRect(), cx = b.left+b.width/2, cy = b.top+b.height/2;
    const inRing = Math.hypot(e.clientX-cx,e.clientY-cy) <= b.width/2;
    const x = inRing ? cx : Math.max(b.width*.5, e.clientX);
    const y = inRing ? cy : Math.min(innerHeight-b.width*.5,e.clientY);
    move = {id:e.pointerId, x,y,r:b.width*.34};
    stick.style.left = (x - b.width/2) + 'px';
    stick.style.top = (y - b.height/2) + 'px';
    stick.classList.add('mc-active');
    stickMove(e);
  }
  function direction() {
    // Project from the same shoulder point as the game's mouse aiming code.
    const p = R.toPx(P.x, P.y, 0);
    Input.mx = (R.dw/2 + p[0]*R.S)/R.dpr + aim.dx;
    Input.my = (R.dh/2 - (p[1]+9*R.view[2])*R.S)/R.dpr + aim.dy;
  }
  function sight(e) {
    // Hold to target a point. Drag in any direction for a full 360° arc.
    const dx = e.clientX-aim.x, dy = e.clientY-aim.y, d = Math.hypot(dx,dy);
    if (d > 9) {
      aim.relative = true;
      const radius = Math.min(innerHeight*.37,Math.max(65,d*3));
      aim.dx = dx*radius/d;
      aim.dy = dy*radius/d;
      direction();
    } else if (!aim.relative) {
      Input.mx = e.clientX;
      Input.my = e.clientY;
    }
    Input.btn = Input.down = true;
  }
  const codes = {dash:'Space', ult:'KeyR', pause:'Escape', bag:'Tab', start:'Tab', use:'KeyF', auto:'KeyT'};
  function action(id) {
    if (!playable() || !codes[id]) return;
    if (id === 'auto') endAim();
    if (id === 'use' && !Camp.near?.go) return;
    UI.key(codes[id]);
    sync();
  }
  function down(e) {
    if (e.button !== 0 || !playable()) return;
    const b = e.target.closest('#mobile-controls [data-pad]');
    const cp = e.target.closest('#ui .cp.touch-use');
    if (!b && !cp && (e.target.closest('button,a,.modal,.prep') || !e.target.closest('#ui,#gl'))) return;
    let role = b?.dataset.pad || (cp ? 'use' : '');
    if (!role) {
      if (e.clientX < innerWidth*.46 && e.clientY > innerHeight*.32) role = 'move';
      else if (!Input.auto && e.clientX >= innerWidth*.46) role = 'aim';
      else return;
    }
    e.preventDefault();
    e.stopPropagation();
    const capture = b || cp || UI.root;
    try { capture.setPointerCapture(e.pointerId); } catch {}
    if (role === 'move') { if (!move) stickStart(e); }
    else if (role === 'aim') {
      if (aim === null) {
        document.documentElement.classList.add('mc-aiming');
        aim = {id:e.pointerId, x:e.clientX, y:e.clientY};
        sight(e);
      }
    }
    else {
      if (b) { held.set(e.pointerId, b); b.classList.add('mc-pressed'); }
      action(role);
    }
  }
  function drag(e) {
    if (move?.id === e.pointerId) stickMove(e);
    else if (aim?.id === e.pointerId) sight(e);
    else return;
    if (e.cancelable) e.preventDefault();
  }
  function interrupt() {
    reset();
    if (Game.state === 'play' && UI.root) Game.pause();
    sync();
  }
  document.addEventListener('pointerdown', down, {capture:true, passive:false});
  document.addEventListener('pointermove', drag, {capture:true, passive:false});
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    document.addEventListener(name, e => release(e.pointerId), true);
  }
  pad.addEventListener('click', e => {
    const b = e.target.closest('[data-pad]');
    if (b && e.detail === 0) action(b.dataset.pad);
    e.stopPropagation();
  });
  window.addEventListener('blur', interrupt);
  window.addEventListener('pagehide', interrupt);
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('resize', () => {
    exclusions = null;
    if (innerWidth <= innerHeight) interrupt();
    else { reset(); sync(); }
  });

  const init = UI.init, update = UI.update;
  UI.init = function (...args) {
    init.apply(this,args);
    Input.auto = true;
    try { Input.auto = localStorage.getItem('da_touch_auto') !== '0'; } catch {}
  };
  UI.toggleAuto = function () {
    endAim();
    Input.auto = !Input.auto;
    try { localStorage.setItem('da_touch_auto',Input.auto ? '1' : '0'); } catch {}
    this.root.querySelector('.mc-aim-hint')?.remove();
    if (Input.auto) this.toast(label('自动攻击','Auto attack'),label('自动瞄准最近的敌人','Targets the nearest enemy'));
    else this.toast(label('手动瞄准','Manual aim'),label('按住右半屏瞄准攻击','Hold the right side to aim and fire'));
    this.root.querySelector('.toast > div:last-child')?.classList.add('mc-aim-hint');
  };
  UI.update = function (...args) { update.apply(this,args); sync(); };

  // Rotation remains available while the game is paused, away from the action buttons.
  for (const name of ['pause','campMenu']) {
    const open = UI[name];
    UI[name] = function (...args) {
      const result = open.apply(this,args);
      const panel = this.root.querySelector('.modal:last-child .panel');
      if (panel && !panel.querySelector('.mc-camera')) {
        const row = document.createElement('div');
        row.className = 'mc-camera';
        row.innerHTML = key('left','left',label('镜头左转','Rotate left')) + key('right','left',label('镜头右转','Rotate right'));
        row.addEventListener('click', e => {
          const item = e.target.closest('button');
          if (!item) return;
          Game.camYaw += item.dataset.pad === 'left' ? Math.PI/4 : -Math.PI/4;
          Snd.play('ui');
        });
        panel.querySelector('button')?.after(row);
      }
      return result;
    };
  }
})();


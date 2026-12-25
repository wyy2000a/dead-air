/* Touch interactions for the game's existing panels. No gameplay state is duplicated. */
(() => {
  'use strict';
  if (!window.Mobile?.enabled) return;
  const tr = (en, zh) => Mobile.en ? en : zh;
  const words = [
    ['Hover for details.', 'Tap an icon for details.'],
    ['Click to equip. Keep gear even in defeat.', 'Tap to compare. Gear returns to camp.'],
    ['Hover to compare. ↑ marks an upgrade.', 'Tap an item to compare. ↑ marks an upgrade.'],
    ['Click to inspect. Double-click to equip.', 'Tap an item, then Equip.'],
    ['Click a slot to filter', 'Tap a slot to filter'],
    ['Click to try', 'Tap to try'],
    ['Tab to equip', 'Open bag to equip'],
    ['Tab to view', 'Open bag to view'],
    ['鼠标移上去查看效果', '点图标查看效果'],
    ['鼠标移到图标上看详细效果', '点图标查看详细效果'],
    ['点击换上；天亮或倒下都会带回营地', '点选对比，装备可带回营地'],
    ['鼠标移到装备上，和身上那件对比。', '点选装备，和身上那件对比。'],
    ['点一件看详情，双击直接穿上。', '点选物品后可装备。'],
    ['按 Tab 换上', '打开背包装备'], ['按 Tab 查看', '打开背包查看'],
    ['按 R 放出', '点绝招释放'], ['Press R.', 'Tap Ultimate.'],
    ['已经带着了，要拿掉按 X', '已接通，点退一级即可取下'],
    ['Active. Press X to refund.', 'Active. Tap Refund to remove.']
  ];
  function retitle(panel) {
    for (const node of panel.querySelectorAll('.emp,.gc2 h4 small,.sets small,.loot span,.tree .nx,.tree .say2')) {
      for (const text of node.childNodes) {
        if (text.nodeType !== Node.TEXT_NODE) continue;
        const old = text.nodeValue;
        const label = words.reduce((s, [a,b]) => s.replace(a,b), old);
        if (old !== label) text.nodeValue = label;
      }
    }
  }
  const modal = UI.modal;
  UI.modal = function (html, cls) {
    const layer = modal.call(this, html, cls);
    if (['codex','depot','rack','tree'].includes(cls)) {
      // Entries and tab transitions rebuild the panel in place.
      new MutationObserver(() => retitle(layer)).observe(layer, {childList:true,subtree:cls==='tree'});
    }
    return layer;
  };
  const loot = UI.loot;
  UI.loot = function (...args) {
    loot.apply(this, args);
    const list = this.root.querySelector('.loots');
    if (list) retitle(list);
  };
  const gear = UI.gear;
  UI.gear = function (...args) {
    gear.apply(this, args);
    const panel = this.gp;
    if (!panel) return;
    retitle(panel);
    const compare = panel.querySelector('.cmp2');
    if (!compare) return;
    // A finger has no hover state. Reuse the desktop comparison, then require an explicit Equip.
    const inspect = panel.onmouseover;
    panel.onmouseover = null;
    panel.addEventListener('click', e => {
      const item = e.target.closest('.bag button[data-i],.doll button[data-s]');
      if (!item) return;
      e.stopImmediatePropagation();
      panel.querySelectorAll('.preview').forEach(old => old.classList.remove('preview'));
      item.classList.add('preview');
      inspect.call(panel, {target:item});
      compare.scrollTop = 0;
      if (item.dataset.i !== undefined) {
        const index = Number(item.dataset.i), g = P.bag[index];
        if (!g) return;
        const equip = document.createElement('button');
        equip.className = 'touch-equip';
        equip.disabled = !Gear.can(g);
        equip.textContent = equip.disabled ? tr('Unusable','不可装备') : tr('Equip', '装备');
        equip.onclick = () => { if (P.bag[index] === g && Gear.can(g)) Game.equip(index); };
        compare.firstElementChild.prepend(equip);
      }
      const scroller = panel.querySelector('.panel');
      const rect = compare.getBoundingClientRect();
      if (rect.top + 75 > scroller.getBoundingClientRect().bottom) compare.scrollIntoView({block:'nearest'});
    }, true);
  };
  function selectTreeNode(e) {
    const board = e.target.closest('.tree canvas.brd');
    if (!board) return;
    if (e.type === 'mousedown') {
      // The desktop mousedown buys immediately. On touch the details panel owns the buy action.
      e.stopImmediatePropagation();
      return;
    }
    board.dispatchEvent(new MouseEvent('mousemove', {clientX:e.clientX,clientY:e.clientY}));
  }
  document.addEventListener('mousedown', selectTreeNode, true);
  document.addEventListener('click', e => {
    selectTreeNode(e);
    const icon = e.target.closest('.codex [data-b],.codex [data-f],.gear [data-b],.rack [data-set]');
    if (!icon) return;
    const panel = icon.closest('.modal');
    panel.querySelector('.preview')?.classList.remove('preview');
    icon.classList.add('preview');
    icon.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
    const details = panel.querySelector('.ctip');
    if (details) details.scrollTop = 0;
  }, true);
})();

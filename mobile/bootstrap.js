// Select one classic-script bundle. Supports both file:// and iframe hosting.
window.Mobile = (() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  const html = document.documentElement;
  const stored = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const valid = lang => lang === 'en' || lang === 'zh' ? lang : null;
  const lang = valid(params.get('lang')) || valid(stored('da_lang')) ||
    (/^zh/i.test(navigator.language) ? 'zh' : 'en');
  const en = lang === 'en';
  const touchDevice = matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || navigator.platform === 'MacIntel'));
  const enabled = params.has('touch') ? params.get('touch') === '1' : touchDevice;
  html.lang = en ? 'en' : 'zh-CN';
  html.classList.toggle('touch', enabled);
  document.title = en ? 'DEAD AIR | Survival Demo' : '死寂频段 · DEAD AIR';
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'ui.' + lang + '.css';
  document.head.appendChild(css);
  function switchLanguage() {
    const next = en ? 'zh' : 'en';
    const url = new URL(location.href);
    try { localStorage.setItem('da_lang', next); } catch (_) {}
    // Also works when the embed blocks storage. Do not replace the game save.
    if (url.searchParams.has('lang') || stored('da_lang') !== next) url.searchParams.set('lang',next);
    if (url.href === location.href) location.reload();
    else location.replace(url.href);
  }
  function start() {
    document.querySelector('#boot .bt').textContent = en ? 'DEAD AIR' : '死寂频段';
    document.querySelector('#boot .bs').textContent = en ? 'SURVIVAL DEMO' : 'DEAD AIR';
    const message = document.getElementById('bootmsg');
    message.textContent = en ? 'Scanning for a signal…' : '正在搜索信号…';
    for (const src of ['game.' + lang + '.js','mobile/perf.js','mobile/controls.js','mobile/panels.js','mobile/shell.js']) {
      const tag = document.createElement('script');
      tag.async = false;
      tag.src = src;
      tag.onerror = () => { message.textContent = (en ? 'Could not load ' : '载入失败 ') + src; };
      document.body.appendChild(tag);
    }
  }
  return {enabled, en, lang, start, switchLanguage};
})();

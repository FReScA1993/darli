/* Darli: refreshes only application files, not household data. */
(() => {
  'use strict';
  let sw;
  if (isSecureContext && /^https?:$/.test(location.protocol)) {
    try { sw = navigator.serviceWorker; } catch (_) {}
  }
  const get = id => document.getElementById(id);
  const pageVersion = document.querySelector('meta[name="darli-version"]')?.content;
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const secure = !!sw && isSecureContext && /^https?:$/.test(location.protocol);
  const ready = secure
    ? sw.register('./sw.js', {scope:'./', updateViaCache:'none'}).catch(() => null)
    : Promise.resolve(null);
  let busy = false;
  let installPrompt;
  let reloadWanted = false;
  let message = '';
  const setStatus = (text) => {
    message = text;
    const out = get('update-status');
    if (out) out.textContent = text;
  };
  const rel = new URL('release.json', location.href);
  const wait = (ms) => new Promise(resolve=>setTimeout(resolve,ms));
  function workerVersion(worker) {
    if (!worker) return Promise.resolve(null);
    return new Promise(resolve => {
      const link = new MessageChannel();
      const finish = version => { clearTimeout(timer); link.port1.close(); resolve(version); };
      const timer = setTimeout(()=>finish(null),900);
      link.port1.onmessage = msg=>finish(msg.data?.version || null);
      try { worker.postMessage({type:'DARLI_VERSION'},[link.port2]); }
      catch (_) { finish(null); }
    });
  }
  async function targetWorker(reg,version) {
    const until = Date.now() + 18000;
    let started = false;
    do {
      const waiting = reg.waiting;
      if (await workerVersion(waiting) === version) return {waiting};
      if (await workerVersion(sw.controller) === version) return {active:true};
      if (reg.installing) started = true;
      else if (!waiting && started) break;
      await wait(220);
    } while (Date.now() < until);
    throw new Error('Darli update not staged');
  }
  async function activate(worker,version) {
    if (await workerVersion(sw.controller) === version) return;
    const until = Date.now() + 10000;
    worker.postMessage({type:'DARLI_ACTIVATE',version});
    do {
      if (await workerVersion(sw.controller) === version) return;
      await wait(200);
    } while (Date.now() < until);
    throw new Error('Darli update not active');
  }
  async function checkUpdate() {
    if (busy || reloadWanted) return;
    if (!secure) { setStatus('التحديث التلقائي متاح من رابط التطبيق على الإنترنت.'); return; }
    busy = true;
    const button = get('app-update');
    if (button) button.disabled = true;
    setStatus('بنشوف لو فيه إصدار أحدث…');
    let loadTimer;
    try {
      const reg = await ready;
      if (!reg) throw new Error('Darli service worker unavailable');
      const request = new AbortController();
      loadTimer = setTimeout(()=>request.abort(),10000);
      const response = await fetch(rel,{cache:'no-store',credentials:'same-origin',signal:request.signal});
      clearTimeout(loadTimer);
      if (!response.ok || response.redirected) throw new Error('Darli release unavailable');
      const {version} = await response.json();
      if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Darli release malformed');
      if (version === pageVersion) {
        setStatus('دارلي عندك على آخر إصدار (' + version + ').');
        return;
      }
      setStatus('بننزّل الإصدار ' + version + '… بياناتك مش هتتغيّر.');
      await reg.update();
      const target = await targetWorker(reg,version);
      if (target.waiting) await activate(target.waiting,version);
      reloadWanted = true;
      setStatus('التحديث جاهز. بنفتح دارلي من جديد…');
      location.reload();
    } catch (_) {
      setStatus('التحديث ما كملش. تقدري تكمّلي بالإصدار الحالي وتجرّبي تاني وإنتِ أونلاين.');
    } finally {
      clearTimeout(loadTimer);
      busy = false;
      if (button) button.disabled = false;
    }
  }
  function showInstall() {
    const button = get('app-install');
    if (button) button.hidden = installed();
  }
  async function installApp() {
    if (!installPrompt) {
      const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      setStatus(apple ? 'على الآيفون: افتحي دارلي في Safari، واضغطي مشاركة ← إضافة إلى الشاشة الرئيسية.'
        : 'افتحي قايمة المتصفح واختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».');
      return;
    }
    const choice = installPrompt;
    installPrompt = null;
    showInstall();
    try { await choice.prompt(); await choice.userChoice; } catch (_) {}
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    showInstall();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    showInstall();
  });
  // Delegation supports a settings panel replaced by the app renderer.
  document.addEventListener('click', event => {
    if (event.target.closest('#app-update')) checkUpdate();
    if (event.target.closest('#app-install')) installApp();
  });
  document.addEventListener('DOMContentLoaded', showInstall, {once:true});
  window.DarliInstall = Object.freeze({checkUpdate, showInstall, get status(){return message;}});
})();

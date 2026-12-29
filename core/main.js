// 入口：同一個網址兩用。網址後面有 #房號（掃 QR 進來的手機）→ 搖桿；手機直接打開 → 也是搖桿，自己輸入房號；其他（電視、電腦）→ 大螢幕。
// 網址加 ?host 強制當大螢幕、?pad 強制當搖桿。
const q = new URLSearchParams(location.search), small = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 700, pad = q.has('pad') || (!q.has('host') && (/^#[A-Za-z]{4}$/.test(location.hash) || small)), app = document.getElementById('app');
const css = f => new Promise(r => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(f, import.meta.url).href; l.onload = l.onerror = r; document.head.append(l); }), js = f => new Promise((r, j) => { const s = document.createElement('script'); s.src = new URL(f, import.meta.url).href; s.onload = r; s.onerror = j; document.head.append(s); });
if (pad) { await css('pad.css'); app.textContent = ''; await import('./pad.js'); }
else {
  await css('ui.css'); const el = (t, id) => { const e = document.createElement(t); e.id = id; return e; }, box = el('div', 'load'), h1 = document.createElement('h1'), p = document.createElement('p'); h1.textContent = '手機遊樂園'; p.textContent = '載入中'; box.append(h1, p); app.replaceChildren(el('canvas', 'cv'), el('div', 'ui'), box);
  try { await js('../vendor/qrcode.js'); await import('./host.js'); } catch (e) { console.error(e); p.textContent = '載入失敗，請檢查網路後重新整理'; } // 函式庫或程式抓不到時不要一直停在「載入中」
}

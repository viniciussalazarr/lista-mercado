// Service worker: deixa o app abrir rápido e funcionar como app instalado.
// Os dados (Supabase) nunca passam pelo cache — sempre vêm da internet.
// Ao publicar uma versão nova do app, aumente o número abaixo.
const VERSAO = "otamarket-v21";
const ARQUIVOS = ["./", "index.html", "styles.css", "app.js", "config.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e=>{
  e.waitUntil(caches.open(VERSAO).then(c=>c.addAll(ARQUIVOS)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate", e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSAO).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch", e=>{
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // Supabase, fontes etc.: direto da rede
  // rede primeiro (pega atualizações), cache se estiver sem internet
  e.respondWith(
    fetch(e.request).then(r=>{
      if (r.ok){ const copia = r.clone(); caches.open(VERSAO).then(c=>c.put(e.request, copia)); }
      return r;
    }).catch(()=>caches.match(e.request).then(r=>r || caches.match("index.html")))
  );
});

const SHELL = "cw-shell-v1", FONTS = "cw-fonts-v1";
const APP = new URL("./", location).pathname;
const CORE = ["./", "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "manifest.webmanifest"];
const WAIT_MS = 3000;

self.addEventListener("install", e=>{
  e.waitUntil(caches.open(SHELL)
    .then(c=> c.addAll(CORE.map(u=> new Request(u, { cache:"reload" }))))
    .then(()=> self.skipWaiting()));
});

self.addEventListener("activate", e=>{
  e.waitUntil(caches.keys()
    .then(keys=> Promise.all(keys.filter(k=> k!==SHELL && k!==FONTS).map(k=> caches.delete(k))))
    .then(()=> self.clients.claim()));
});

self.addEventListener("fetch", e=>{
  const req = e.request;
  if(req.method !== "GET") return;
  const url = new URL(req.url);
  if(req.mode === "navigate"){
    if(url.origin === location.origin && (url.pathname === APP || url.pathname === APP + "index.html")) e.respondWith(page(e));
    return;
  }
  if(url.origin === location.origin) return fresh(e, SHELL);
  if(url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") return fresh(e, FONTS);
});

async function page(e){
  const cache = await caches.open(SHELL);
  const net = fetch(e.request).then(res=>{ if(res.ok) return cache.put("./", res.clone()).then(()=> res); return res; });
  e.waitUntil(net.catch(()=>{}));
  const saved = await cache.match("./");
  if(!saved) return net;
  const wait = new Promise(r=> setTimeout(r, WAIT_MS, null));
  return (await Promise.race([net.then(r=> r.ok ? r : null, ()=> null), wait])) || saved;
}

function fresh(e, name){
  e.respondWith(caches.open(name).then(async cache=>{
    const hit = await cache.match(e.request);
    const net = fetch(e.request).then(res=>{ if(res.ok || res.type === "opaque") cache.put(e.request, res.clone()); return res; });
    e.waitUntil(net.catch(()=>{}));
    return hit || net;
  }));
}

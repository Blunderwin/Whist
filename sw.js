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

self.addEventListener("push", e=>{
  let d = {};
  try{ d = e.data ? e.data.json() : {}; }catch{}
  const code = /^[A-Z]{4}$/.test(d.code || "") ? d.code : "";
  e.waitUntil(self.registration.showNotification(d.title || "Contract Whist", { body:d.body || "", tag:d.tag || "cw", renotify:true, icon:"icon-192.png", data:{ code } }));
});

self.addEventListener("notificationclick", e=>{
  e.notification.close();
  const code = (e.notification.data || {}).code || "";
  const scope = new URL(self.registration.scope);
  e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(cs=>{
    const c = cs.find(w=> new URL(w.url).pathname.startsWith(scope.pathname));
    if(c){ if(code) c.postMessage({ cwJoin:code }); return c.focus(); }
    return self.clients.openWindow(new URL(code ? "./?t=" + code + "&i=1" : "./", scope).href);
  }));
});

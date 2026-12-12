// @ts-nocheck
// cw-invite (HANDOFF §34): a lobby's Invite. cw_push__invite checks the seat and the limits and returns each player's subscriptions;
// this signs (VAPID, RFC 8292) and encrypts (aes128gcm, RFC 8291) with WebCrypto, no library. {key:true} returns the public key for the page.
const SB_URL = Deno.env.get("SUPABASE_URL");
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || (JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default);
const VAPID = JSON.parse(Deno.env.get("CW_VAPID_JWK") || "null");
const SUBJECT = "https://blunderwin.github.io/Whist/";
const CORS = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cw-pass, x-cw-admin", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const GAME = { whist:"Whist", bridge:"Bridge", cribbage:"Cribbage", blackmaria:"Black Maria", president:"President", shithead:"Shithead", lastorders:"Last Orders", euchre:"Euchre" };
const enc = new TextEncoder();

const b64u = buf=> btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function unb64u(s){
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  s += "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(s), c=> c.charCodeAt(0));
}
function cat(...parts){
  const out = new Uint8Array(parts.reduce((n, p)=> n + p.length, 0));
  let i = 0;
  for(const p of parts){ out.set(p, i); i += p.length; }
  return out;
}
async function hmac(key, data){
  const k = await crypto.subtle.importKey("raw", key, { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

let signer = null, pubKey = "";
async function vapidKey(){
  if(!signer){
    signer = await crypto.subtle.importKey("jwk", { kty:"EC", crv:"P-256", x:VAPID.x, y:VAPID.y, d:VAPID.d, ext:true }, { name:"ECDSA", namedCurve:"P-256" }, false, ["sign"]);
    pubKey = b64u(cat(new Uint8Array([4]), unb64u(VAPID.x), unb64u(VAPID.y)));
  }
  return signer;
}
const JWTS = new Map();
async function vapidAuth(endpoint){
  const aud = new URL(endpoint).origin, now = Math.floor(Date.now() / 1000), hit = JWTS.get(aud);
  if(hit && hit.exp - now > 3600) return hit.h;
  const key = await vapidKey(), exp = now + 12 * 3600;
  const unsigned = b64u(enc.encode(JSON.stringify({ typ:"JWT", alg:"ES256" }))) + "." + b64u(enc.encode(JSON.stringify({ aud, exp, sub:SUBJECT })));
  const sig = await crypto.subtle.sign({ name:"ECDSA", hash:"SHA-256" }, key, enc.encode(unsigned));
  const h = `vapid t=${unsigned}.${b64u(sig)}, k=${pubKey}`;
  JWTS.set(aud, { h, exp });
  return h;
}
async function encrypt(sub, text){
  const ua = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const as = await crypto.subtle.generateKey({ name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name:"ECDH", namedCurve:"P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name:"ECDH", public:uaKey }, as.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), cat(enc.encode("WebPush: info\0"), ua, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, enc.encode("Content-Encoding: aes128gcm\0\x01"))).slice(0, 16);
  const nonce = (await hmac(prk, enc.encode("Content-Encoding: nonce\0\x01"))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, { name:"AES-GCM" }, false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name:"AES-GCM", iv:nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPub.length;
  return cat(head, asPub, body);
}
async function push(sub, text){
  const r = await fetch(sub.endpoint, { method:"POST", headers:{ Authorization:await vapidAuth(sub.endpoint), "Content-Encoding":"aes128gcm", "Content-Type":"application/octet-stream", TTL:"900", Urgency:"high" }, body:await encrypt(sub, text) });
  if(r.status >= 300) console.warn("Push refused:", r.status, new URL(sub.endpoint).host, (await r.text()).slice(0, 200));
  else await r.body?.cancel();
  return r.status;
}
async function rpc(fn, args){
  const h = { "Content-Type":"application/json", apikey:SB_KEY };
  if(SB_KEY.startsWith("eyJ")) h.Authorization = "Bearer " + SB_KEY;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method:"POST", headers:h, body:JSON.stringify(args) });
  const t = await r.text();
  if(!r.ok){ let m = t; try{ m = JSON.parse(t).message || t; }catch(_){} throw new Error(m || ("HTTP " + r.status)); }
  return t ? JSON.parse(t) : null;
}
const reply = (o, status = 200)=> new Response(JSON.stringify(o), { status, headers:{ ...CORS, "Content-Type":"application/json" } });

Deno.serve(async req=>{
  if(req.method==="OPTIONS") return new Response("ok", { headers:{ ...CORS, "Access-Control-Allow-Headers":req.headers.get("Access-Control-Request-Headers") || CORS["Access-Control-Allow-Headers"] } });
  let b = {};
  try{ b = (await req.json()) || {}; }catch(_){}
  if(!VAPID || !VAPID.d) return reply({ error:"Invites aren't set up on the server yet." }, 500);
  if(b.key){ await vapidKey(); return reply({ key:pubKey }); }
  const names = Array.isArray(b.names) ? b.names.map(String).slice(0, 8) : [];
  if(!b.code || !b.token || !names.length) return reply({ error:"Nothing to send." }, 400);
  try{
    const r = await rpc("cw_push__invite", { p_code:String(b.code), p_token:String(b.token), p_names:names });
    const text = JSON.stringify({ title:`${GAME[r.game] || "Cards"} with ${r.from}?`, body:`Table ${r.code}`, code:r.code, tag:"cw-inv-" + r.code + "-" + Date.now() });
    const sent = [], failed = [], gone = [], codes = [];
    await Promise.all(r.to.map(async t=>{
      let ok = false;
      for(const s of t.subs){
        try{
          const st = await push(s, text);
          codes.push(st);
          if(st===404 || st===410) gone.push(s.endpoint);
          else if(st >= 200 && st < 300) ok = true;
        }catch(e){ codes.push(String(e && e.message || e)); console.warn("Push failed:", e); }
      }
      (ok ? sent : failed).push(t.name);
    }));
    if(gone.length) await rpc("cw_push__gone", { p_endpoints:gone }).catch(e=> console.warn("Prune failed:", e));
    return reply({ sent, failed, skip:r.skip, codes });
  }catch(e){
    return reply({ error:String(e && e.message || e) }, 400);
  }
});

'use strict';
const CACHE='avi-edi-shell-v11.1';
const CORE=[
 './','./index.html','./manifest.webmanifest','./sw.js',
 './avi-icon.svg','./avi-icon-512.png','./assets/avi-identidade-original.png',
 './docs/POLITICA_DE_PRIVACIDADE.md','./docs/TERMOS_DE_USO.md',
 './docs/AVI_5.1_GOVERNANCA_IA_LOCAL.md','./docs/AVI_5.1_PROGRAMA_PRIVACIDADE.md',
 './docs/MINUTA_ADITIVO_TRATAMENTO_DADOS_LGPD.md',
 './docs/MINUTA_LICENCIAMENTO_SOFTWARE_AVI_5.1.md',
 './docs/MATRIZ_NORMATIVA_E_LACUNAS_AVI_5.1.md'
];
self.addEventListener('install',event=>event.waitUntil(
 caches.open(CACHE).then(async cache=>{
  for(const url of CORE){try{await cache.add(url)}catch(error){console.warn('Cache opcional não incluído:',url,error)}}
 }).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(
 caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('avi-edi-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||/\/functions\/|\/rest\/|\/auth\/|\.supabase\./i.test(url.pathname+url.hostname))return;
 event.respondWith(fetch(req).then(res=>{
  if(res.ok&&res.type!=='opaque'){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}
  return res;
 }).catch(()=>caches.match(req).then(hit=>hit|| (req.mode==='navigate'?caches.match('./index.html'):Response.error()))));
});

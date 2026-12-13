import {sessionCookie,clearSessionCookie,readSessionCookie} from './payment-session-cookie.mjs';

export function createWalletSessionHttp({sessions,origin}){
 if(new URL(origin).origin!==origin||!origin.startsWith('https://')) throw new Error('Invalid origin');
 return async function handle({method,path,headers,body}){
  const reply=(status,data,cookie)=>({status,headers:{'content-type':'application/json','cache-control':'no-store',...(cookie?{'set-cookie':cookie}:{})},body:data});
  if(method!=='POST'||headers.origin!==origin||!/^application\/json(?:\s*;|$)/i.test(headers['content-type']||'')) return reply(403,{error:'Forbidden'});
  const id=readSessionCookie(headers.cookie);
  try{
   if(path==='/sandbox/session'){
    if(id) sessions.revoke(id);
    return reply(201,{ok:true},sessionCookie(sessions.create()));
   }
   if(!id) return reply(401,{error:'Session required'});
   if(path==='/sandbox/challenge') return reply(200,sessions.issue(id,body?.address));
   if(path==='/sandbox/authenticate'){
    const next=await sessions.authenticate(id,body?.nonce,body?.signature);
    return next?reply(200,{ok:true},sessionCookie(next)):reply(401,{error:'Invalid signature'});
   }
   if(path==='/sandbox/logout'){sessions.revoke(id);return reply(200,{ok:true},clearSessionCookie());}
   return reply(404,{error:'Not found'});
  }catch{return reply(400,{error:'Invalid request'});}
 };
}

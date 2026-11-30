const name='__Host-wallet_session';
const valid=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
export function sessionCookie(id){
 if(!valid(id)) throw new Error('Invalid session identifier');
 return name+'='+id+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=900';
}
export function clearSessionCookie(){
 return name+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
}
export function readSessionCookie(header){
 if(typeof header!=='string'||header.length>8192) return null;
 const matches=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
 if(matches.length!==1) return null;
 const id=matches[0].slice(name.length+1);
 return valid(id)?id:null;
}

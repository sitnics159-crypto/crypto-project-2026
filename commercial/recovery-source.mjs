// Trust anchor and monotonic floor are injected from outside the financial database.
export function recoverySource({url,publicKeyPem,minimumSequence,fetchImpl=fetch}){
 const endpoint=new URL(url);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||typeof minimumSequence!=='bigint'||minimumSequence<0n||!publicKeyPem)throw Error('Invalid independent source configuration');
 return {async readAuthenticated(){
 const response=await fetchImpl(endpoint,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('Checkpoint unavailable');
 const data=await response.json();
 if(typeof data.sequence!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(data.sequence)||typeof data.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(data.signature))throw Error('Invalid checkpoint encoding');
 return {checkpoint:{sequence:BigInt(data.sequence),issuedAt:data.issuedAt,complete:data.complete,revokedKeyIds:data.revokedKeyIds},signature:Buffer.from(data.signature,'base64'),trust:{publicKeyPem,minimumSequence}};
 }};
}

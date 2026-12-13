import {launchAllows} from './launch-entitlements.mjs';
// Dependencies must be trusted server adapters, never supplied by a request.
// No production session or database adapter is configured here.
export function createEntitlementCheck({authenticate,loadSubscription}={}){
 return async function allows(request,feature){
  try {
   if(typeof authenticate!=='function'||typeof loadSubscription!=='function') return false;
   const identity=await authenticate(request);
   if(!identity||typeof identity.userId!=='string'||!identity.userId) return false;
   const subscription=await loadSubscription(identity.userId);
   if(!subscription||subscription.userId!==identity.userId) return false;
   return launchAllows(subscription,feature);
  } catch {return false;}
 };
}

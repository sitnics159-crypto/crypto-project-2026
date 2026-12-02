// Proposed launch matrix; not connected to production authorization.
const matrix=Object.freeze({
 free:Object.freeze([]),
 basic:Object.freeze(['advancedAnalytics']),
 pro:Object.freeze(['advancedAnalytics','professionalPdf']),
 business:Object.freeze(['advancedAnalytics','professionalPdf','corporateReports']),
 enterprise:Object.freeze(['advancedAnalytics','professionalPdf','corporateReports'])
});
export function launchAllows(subscription,feature,now=Date.now()){
 if(!subscription || subscription.catalogVersion!=='launch-v1' || subscription.status!=='active' || typeof subscription.plan!=='string' || !Object.hasOwn(matrix,subscription.plan) || typeof feature!=='string') return false;
 const {startsAtMs,endsAtMs}=subscription;
 if(![now,startsAtMs,endsAtMs].every(Number.isSafeInteger)||startsAtMs<0||now<startsAtMs||now>=endsAtMs) return false;
 return matrix[subscription.plan].includes(feature);
}

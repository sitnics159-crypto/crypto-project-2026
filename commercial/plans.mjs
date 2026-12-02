// Prices are draft placeholders pending explicit commercial approval.
export const PRICING_APPROVED = false;
export const PAYMENTS_ENABLED = false;
export const PLANS = Object.freeze({
  free: Object.freeze({priceCents:0, advancedAnalytics:false, professionalPdf:false, corporateReports:false}),
  pro: Object.freeze({priceCents:999, advancedAnalytics:true, professionalPdf:true, corporateReports:false}),
  business: Object.freeze({priceCents:4900, advancedAnalytics:true, professionalPdf:true, corporateReports:true})
});
// The plan must come from a verified server-side entitlement, never client input.
export function hasAccess(plan, feature) {
  return typeof plan === 'string' && typeof feature === 'string'
    && Object.hasOwn(PLANS, plan) && Object.hasOwn(PLANS[plan], feature)
    && PLANS[plan][feature] === true;
}

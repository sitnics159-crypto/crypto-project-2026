// Monthly USD cents. Enterprise is a quoted contract, not a fixed checkout price.
export const LAUNCH_CATALOG = Object.freeze({
 free: Object.freeze({priceCents:0, checkout:false}),
 basic: Object.freeze({priceCents:900, checkout:false}),
 pro: Object.freeze({priceCents:2900, checkout:false}),
 business: Object.freeze({priceCents:9900, checkout:false}),
 enterprise: Object.freeze({priceCents:null, minimumCents:29900, checkout:false})
});
export const LAUNCH_PAYMENTS_ENABLED = false;

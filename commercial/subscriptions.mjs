import {PLANS,hasAccess} from './plans.mjs';

// Accept only a trusted server-side subscription record.
export function effectivePlan(subscription, now = Date.now()) {
  if (!Number.isSafeInteger(now) || now < 0) return 'free';
  if (!subscription || subscription.status !== 'active') return 'free';
  const {plan, startsAtMs, endsAtMs} = subscription;
  if (typeof plan !== 'string' || !Object.hasOwn(PLANS,plan)) return 'free';
  if (!Number.isSafeInteger(startsAtMs) || !Number.isSafeInteger(endsAtMs)
      || startsAtMs < 0 || endsAtMs <= startsAtMs
      || now < startsAtMs || now >= endsAtMs) return 'free';
  return plan;
}
export function subscriptionAllows(subscription, feature, now = Date.now()) {
  return hasAccess(effectivePlan(subscription,now),feature);
}

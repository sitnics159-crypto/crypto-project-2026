// Deliberately separate from the live wallet and financial ledger.
// These are review candidates, not payment receipts or evidence of funds.
const CHANNELS = new Set(['paypal','paynet','bank_card']);
const CURRENCIES = new Set(['USD','MDL']);
const FIELDS = new Set(['channel','currency','amountMinor','evidenceRef']);
const INTERNAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createExternalReceiptCandidate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      ![Object.prototype,null].includes(Object.getPrototypeOf(input))) {
    throw new Error('invalid_candidate');
  }
  const keys=Reflect.ownKeys(input);
  if(keys.length!==FIELDS.size || !keys.every(key=>FIELDS.has(key))) {
    throw new Error('invalid_candidate_fields');
  }
  // Reject accessors: do not invoke arbitrary getters or include unknown
  // data (e.g. card numbers, passwords, screenshots or free-text notes).
  const descriptors=Object.getOwnPropertyDescriptors(input);
  if(!keys.every(key=>Object.hasOwn(descriptors[key],'value')))throw new Error('invalid_candidate_fields');
  const {channel,currency,amountMinor,evidenceRef}=input;
  if(!CHANNELS.has(channel)||!CURRENCIES.has(currency)) throw new Error('unsupported_channel_or_currency');
  if(typeof amountMinor!=='string'||!/^[1-9][0-9]{0,17}$/.test(amountMinor)) throw new Error('invalid_amount');
  if(typeof evidenceRef!=='string'||!INTERNAL_UUID.test(evidenceRef)) throw new Error('invalid_evidence_reference');
  return Object.freeze({
    channel,currency,amountMinor,evidenceRef:evidenceRef.toLowerCase(),
    state:'pending_independent_verification',
    contributesToBalance:false,
    contributesToRevenue:false
  });
}

// Pure in-memory review queue, NOT a durable ledger. Repeated references
// must never create a second candidate; conflicting claims fail closed.
export function queueExternalReceiptCandidate(queue,input) {
  if(!Array.isArray(queue))throw new Error('invalid_queue');
  const candidate=createExternalReceiptCandidate(input);
  const existing=queue.find(item=>item.evidenceRef===candidate.evidenceRef);
  if(existing){
    if(['channel','currency','amountMinor','state','contributesToBalance','contributesToRevenue'].some(key=>existing[key]!==candidate[key]))throw new Error('conflicting_evidence_reference');
    return {queue:[...queue],added:false};
  }
  return {queue:[...queue,candidate],added:true};
}

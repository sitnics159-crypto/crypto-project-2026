// The standalone wallet does not have a licensed payment adapter configured.
// The personal USD key authorizes reading, never card transactions or custody.
export function usdCardProcessingStatus() {
  return {
    currency: 'USD',
    mode: 'read_only',
    providerAuthorized: false,
    bankDetails: { status: 'not_provided' },
    cardFunding: { status: 'not_authorized' },
    cardPayout: { status: 'not_authorized' },
    paymentExecutionEnabled: false
  };
}

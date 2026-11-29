// Pure comparison of trusted server records; never verifies or activates payments.
export function matchPayment(invoice,payment,now=Date.now()){
 const validAmount=n=>Number.isSafeInteger(n)&&n>0;
 if(!invoice||!payment||typeof invoice.id!=='string'||!invoice.id||payment.invoiceId!==invoice.id) return 'invalid_invoice';
 if(invoice.status!=='pending') return 'invoice_closed';
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(invoice.expiresAtMs)||now<0||now>=invoice.expiresAtMs) return 'invoice_expired';
 if(payment.provider!=='sandbox') return 'invalid_provider';
 if(invoice.currency!=='USD'||payment.currency!==invoice.currency) return 'currency_mismatch';
 if(!validAmount(invoice.amountCents)||!validAmount(payment.amountCents)) return 'invalid_amount';
 if(payment.amountCents<invoice.amountCents) return 'underpaid';
 if(payment.amountCents>invoice.amountCents) return 'overpaid';
 return 'amount_matched';
}

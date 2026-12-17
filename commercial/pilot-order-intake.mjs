import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { normalizePilotHashes } from './mainnet-pilot-report.mjs';
import { validateReport } from './pilot-report-pdf.mjs';

const sku='ethereum-mainnet-research-pilot-v1';
const scopeDigest=hashes=>createHash('sha256').update(JSON.stringify({sku,network:'Ethereum Mainnet',hashes})).digest('hex');

// A local inquiry draft, not a payable invoice, subscription, or proof of payment.
export function createPilotInquiry(hashes) {
  const normalized=normalizePilotHashes(hashes);
  return {
    version:'pilot-inquiry-v1', inquiryId:randomUUID(), createdAt:new Date().toISOString(),
    sku, network:'Ethereum Mainnet', hashes:normalized, scopeSha256:scopeDigest(normalized),
    quotedAmountCents:4900, currency:'USD', status:'inquiry_only',
    paymentEnabled:false, deliveryAuthorized:false
  };
}

// Validate shape and bind the supplied report to the exact inquiry scope.
// The digest is a consistency check, not a signature or authentication.
export function inspectPilotInquiry(inquiry, report) {
  if (!inquiry||inquiry.version!=='pilot-inquiry-v1'||inquiry.sku!==sku||
      inquiry.network!=='Ethereum Mainnet'||inquiry.quotedAmountCents!==4900||
      inquiry.currency!=='USD'||inquiry.status!=='inquiry_only'||
      inquiry.paymentEnabled!==false||inquiry.deliveryAuthorized!==false||
      typeof inquiry.inquiryId!=='string'||!/^[-a-f0-9]{36}$/.test(inquiry.inquiryId)||
      typeof inquiry.createdAt!=='string'||!Number.isFinite(Date.parse(inquiry.createdAt))) {
    throw new TypeError('Invalid inquiry draft');
  }
  const hashes=normalizePilotHashes(inquiry.hashes);
  if(hashes.some((h,i)=>h!==inquiry.hashes[i])||inquiry.scopeSha256!==scopeDigest(hashes))throw new TypeError('Invalid scope');
  const checked=validateReport(report);
  if(checked.rows.length!==hashes.length||checked.rows.some((row,i)=>row.hash!==hashes[i]))throw new TypeError('Report does not match inquiry scope');
  return {
    inquiryId:inquiry.inquiryId, scopeSha256:inquiry.scopeSha256,
    requested:hashes.length, observed:checked.observed,
    status:checked.observed===hashes.length?'independent_review_required':'incomplete_source_review_required',
    paymentEnabled:false, deliveryAuthorized:false
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [output,...hashes]=process.argv.slice(2);
    if(!output||!output.endsWith('.json'))throw new Error('Invalid output');
    await writeFile(output,JSON.stringify(createPilotInquiry(hashes),null,2)+'\n',{flag:'wx'});
  }catch{
    process.stderr.write('Usage: node commercial/pilot-order-intake.mjs new-inquiry.json HASH [HASH ...]\nOnly 1-20 distinct public Ethereum hashes. Output cannot overwrite an existing file. No payment.\n');
    process.exitCode=1;
  }
}

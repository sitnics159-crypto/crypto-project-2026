import { readFile, writeFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { normalizePilotHashes } from './mainnet-pilot-report.mjs';

const sourcePrefix='https://crypto-project-2026.onrender.com/api/mainnet/transactions/';
const explorerPrefix='https://eth.blockscout.com/tx/';
const allowedResults=new Set(['observed','not_found','invalid_source','unavailable','rate_limited','cancelled','not_attempted']);
const allowedStatuses=new Set(['success','failed','unknown']);
const validTime=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString()===value;
const address=value=>value===null || (typeof value==='string' && /^0x[0-9a-f]{40}$/.test(value));
const amount=value=>value===null || (typeof value==='string' && /^(0|[1-9]\d{0,77})$/.test(value));

// The PDF is a presentation of supplied JSON, not an independent chain verification.
// Do not trust header counts, free-text labels, dates, or URLs from input.
export function validateReport(report) {
  if (!report || report.reportVersion!=='pilot-v1'||report.network!=='Ethereum Mainnet'||
      report.sourceUrlPrefix!==sourcePrefix||report.explorerUrlPrefix!==explorerPrefix||
      !validTime(report.startedAt)||!validTime(report.completedAt)||report.completedAt<report.startedAt||
      !Array.isArray(report.transactions)) throw new TypeError('Invalid pilot report');
  const hashes=normalizePilotHashes(report.transactions.map(row=>row?.hash));
  const rows=report.transactions.map((row,i)=>{
    if (row.hash!==hashes[i]||!allowedResults.has(row.result)) throw new TypeError('Invalid transaction row');
    if (row.result!=='observed') {
      if (row.result==='not_attempted'&&!['rate_limited','cancelled'].includes(row.reason)) throw new TypeError('Invalid stop reason');
      return {hash:row.hash,result:row.result,...(row.result==='not_attempted'?{reason:row.reason}:{})};
    }
    if (!allowedStatuses.has(row.status)||!(row.block===null||Number.isSafeInteger(row.block)&&row.block>=0)||
        (row.block===null&&row.status!=='unknown')||!(row.timestamp===null||validTime(row.timestamp))||
        !address(row.from)||!address(row.to)||!amount(row.declaredValueWei)||!amount(row.actualFeeWei)) throw new TypeError('Invalid observed fields');
    return {hash:row.hash,result:row.result,status:row.status,block:row.block,timestamp:row.timestamp,from:row.from,to:row.to,declaredValueWei:row.declaredValueWei,actualFeeWei:row.actualFeeWei};
  });
  const observed=rows.filter(row=>row.result==='observed').length;
  if (report.requested!==rows.length||report.observed!==observed||report.complete!==(observed===rows.length)) throw new TypeError('Inconsistent counts');
  return {startedAt:report.startedAt,completedAt:report.completedAt,rows,observed};
}
export function weiToEth(value) {
  if (!amount(value)) throw new TypeError('Invalid wei');
  if (value===null) return 'Unavailable';
  const padded=value.padStart(19,'0'), fraction=padded.slice(-18).replace(/0+$/,'');
  return padded.slice(0,-18)+(fraction?'.'+fraction:'');
}

const W=595,H=842;
const navy='0.07 0.13 0.22', ink='0.10 0.16 0.23', muted='0.28 0.34 0.40', blue='0.10 0.32 0.62', teal='0.03 0.44 0.37', amber='0.62 0.33 0.07', white='1 1 1';
const esc=value=>String(value).replace(/([\\()])/g,'\\$1');
const label=value=>value===null?'Unavailable':String(value);
const statuses={success:'Source: success',failed:'Source: failed',unknown:'Source: unknown'};
const results={not_found:'Not found',invalid_source:'Invalid source response',unavailable:'Source unavailable',rate_limited:'Rate limited',cancelled:'Cancelled',not_attempted:'Not attempted'};

function createPage(report, rows, startIndex, pageIndex, pageCount, fixture) {
  let stream='', annotations=[];
  function text(x,y,value,size=10,font='F1',color=ink) {
    stream+='BT /'+font+' '+size+' Tf '+color+' rg 1 0 0 1 '+x+' '+y+' Tm ('+esc(value)+') Tj ET\n';
  }
  function rect(x,y,w,h,color){stream+=color+' rg '+x+' '+y+' '+w+' '+h+' re f\n';}
  function line(x,y,x2,y2,color='0.84 0.87 0.90'){stream+=color+' RG 0.6 w '+x+' '+y+' m '+x2+' '+y2+' l S\n';}
  rect(0,738,W,104,navy);
  text(38,805,'CRYPTO PROJECT 2026',11,'F2','0.62 0.80 0.92');
  text(38,770,'Ethereum transaction research',24,'F2',white);
  text(38,750,'MAINNET  /  READ-ONLY  /  CLIENT REPORT',9,'F1',white);
  const flag=fixture?'SYNTHETIC DEMONSTRATION - NOT FOR DELIVERY':'DRAFT - INDEPENDENT SOURCE REVIEW REQUIRED';
  text(38,718,flag,10,'F2',amber);
  text(38,699,'Records requested: '+report.rows.length+'    |    Matching records: '+report.observed+'    |    '+(report.observed===report.rows.length?'All hashes observed':'PARTIAL COVERAGE'),11,'F2',ink);
  text(38,683,'Started: '+report.startedAt+'   |   Completed: '+report.completedAt,8,'F1',muted);
  line(38,670,557,670);
  // 2 cards per page, fixed layout; all maximum-length values fit Courier at 8 pt.
  rows.forEach((row,i)=>{
    const top=650-i*250, bottom=top-232;
    rect(38,bottom,519,232,'0.97 0.98 0.99');
    rect(38,top-4,519,4,row.result==='observed'&&row.status==='success'?teal:amber);
    text(50,top-22,'TRANSACTION '+(startIndex+i+1),10,'F2',muted);
    text(340,top-22,row.result==='observed'?statuses[row.status]:results[row.result],11,'F2',row.result==='observed'&&row.status==='success'?teal:amber);
    text(50,top-40,row.hash,9,'F3',blue);
    if (!fixture) annotations.push({rect:[50,top-43,420,top-29],uri:explorerPrefix+row.hash});
    line(50,top-49,545,top-49);
    if(row.result!=='observed'){
      text(50,top-72,'No matching record was available.',12,'F2',ink);
      text(50,top-92,row.result==='not_attempted'?'Reason: '+results[row.reason]:'This result must not be interpreted as a zero-value transaction.',10,'F1',muted);
      return;
    }
    const fields=[
      ['Block',label(row.block)],['UTC timestamp',label(row.timestamp)],
      ['From',label(row.from)],['To',label(row.to)],
      ['Declared value ETH',weiToEth(row.declaredValueWei)],['Declared value wei',label(row.declaredValueWei)],
      ['Actual fee ETH',weiToEth(row.actualFeeWei)],['Actual fee wei',label(row.actualFeeWei)]
    ];
    fields.forEach(([name,value],j)=>{
      const y=top-69-j*19;
      text(50,y,name,9,'F2',muted);
      text(158,y,value,8,'F3',ink);
    });
  });
  line(38,136,557,136);
  text(38,119,'SOURCE & LIMITATIONS',10,'F2',muted);
  text(38,104,'Blockscout via the Crypto Project 2026 public API. Hashes link to the explorer in non-demo reports.',8,'F1',muted);
  text(38,91,'Matching records are not full histories. Individual fields may be unavailable; that does not mean zero.',8,'F1',muted);
  text(38,78,'Declared value does not prove funds were credited. Failed transactions may still incur fees.',8,'F1',muted);
  text(38,65,'Not an audit, confirmation of identity/finality, safety certification or investment advice.',8,'F1',muted);
  text(38,43,'crypto-project-2026.onrender.com',9,'F2',blue);
  text(500,43,'Page '+pageIndex+' / '+pageCount,9,'F1',muted);
  return {stream,annotations};
}

// Minimal dependency-free PDF 1.4 using standard fonts and ASCII operators.
// Only fixed English labels and validated hexadecimal/date/numeric values appear.
export function renderPilotPdf(input,{fixture=false}={}) {
  const report=validateReport(input);
  if(typeof fixture!=='boolean')throw new TypeError('Invalid fixture flag');
  const chunks=[];
  for(let i=0;i<report.rows.length;i+=2)chunks.push(report.rows.slice(i,i+2));
  const objects=[null,'<< /Type /Catalog /Pages 2 0 R >>',null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
  const add=value=>(objects.push(value),objects.length-1);
  const pages=[];
  chunks.forEach((rows,index)=>{
    const page=createPage(report,rows,index*2,index+1,chunks.length,fixture);
    const content=add('<< /Length '+Buffer.byteLength(page.stream,'ascii')+' >>\nstream\n'+page.stream+'endstream');
    const refs=page.annotations.map(a=>add('<< /Type /Annot /Subtype /Link /Rect ['+a.rect.join(' ')+'] /Border [0 0 0] /A << /S /URI /URI ('+esc(a.uri)+') >> >>')+' 0 R');
    pages.push(add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents '+content+' 0 R'+(refs.length?' /Annots ['+refs.join(' ')+']':'')+' >>')+' 0 R');
  });
  objects[2]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.join(' ')+'] >>';
  let pdf='%PDF-1.4\n', offsets=[0];
  for(let i=1;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf,'ascii'));pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(pdf,'ascii');
  pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
  pdf+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(pdf,'ascii');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const args=process.argv.slice(2),fixture=args[0]==='--fixture';
    if(fixture)args.shift();
    if(args.length!==2||!/\.json$/i.test(args[0])||!/\.pdf$/i.test(args[1]))throw Error('Usage');
    const info=await stat(args[0]);if(!info.isFile()||info.size>256*1024)throw Error('Invalid input');
    const raw=await readFile(args[0]);if(raw.length>256*1024)throw Error('Invalid input');
    const pdf=renderPilotPdf(JSON.parse(raw.toString('utf8')),{fixture});
    await writeFile(args[1],pdf,{flag:'wx'});
  }catch{process.stderr.write('Usage: node commercial/pilot-report-pdf.mjs [--fixture] input.json new-output.pdf\nInvalid report, input too large, or output already exists; no overwrite.\n');process.exitCode=1;}
}

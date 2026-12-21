import { readBoundedJson } from './bounded-json.mjs';
const upstreamBase = 'https://api.blockscout.com/1/api/v2';
import { trackingParameters, routes, validParameter } from './blockscout-validation.mjs';

function failure(status, message, headers = {}) {
  return Response.json({ message }, { status, headers: { ...headers, 'cache-control': 'no-store' } });
}

// Log only fixed diagnostic categories, never provider payloads or request data.
function diagnosticFailure(reason, ...args) {
  try { console.warn(JSON.stringify({ event: 'api_failure_detail', network: 'mainnet', status: args[0], reason })); } catch {}
  return failure(...args);
}


// Abort-aware pacing shared by both RPC fallback paths.
function delay(signal, ms = 1050) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

// Bounded read-only fallback: curated contracts only, never a complete inventory.
async function rpcTokenPage(address, fetchRpc, signal, reserve) {
  const endpoint = new URL('https://ethereum-rpc.publicnode.com');
  const contracts = [
    ['UNI','0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',18],
    ['WETH','0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',18],
    ['USDC','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',6],
    ['USDT','0xdac17f958d2ee523a2206206994597c13d831ec7',6]
  ];
  let id=0;
  const delay=()=>new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(signal.reason);
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},1050);
    signal.addEventListener('abort',abort,{once:true});
  });
  async function rpc(method,params) {
    signal.throwIfAborted();
    if (!await reserve()) throw Error('Quota unavailable');
    const requestId=++id;
    const response=await fetchRpc(endpoint,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})});
    if(!response.ok){const status=response.status;void response.body?.cancel().catch(()=>{});throw Error('RPC_HTTP_'+status);}
    const payload=await readBoundedJson(response);
    if(payload?.jsonrpc!=='2.0'||payload.id!==requestId||payload.error||typeof payload.result!=='string')throw Error('Invalid RPC response');
    return payload.result;
  }
  // Verify the chain and pin the reads to the same block. A fixed batch keeps
  // upstream cost bounded; each HTTP request uses the existing quota.
  if(await rpc('eth_chainId',[])!=='0x1')throw Error('Wrong chain');
  // One request per second avoids exhausting the local two-request window.
  await delay(signal);
  const block=await rpc('eth_blockNumber',[]);
  if(!/^0x[0-9a-f]{1,16}$/i.test(block))throw Error('Invalid block');
  const items=[];
  const data='0x70a08231'+address.slice(2).toLowerCase().padStart(64,'0');
  for(const [symbol,to,decimals] of contracts){
    await delay(signal);
    const raw=await rpc('eth_call',[{to,data},block]);
    if(!/^0x[0-9a-f]{64}$/i.test(raw))throw Error('Invalid balance');
    if(BigInt(raw)>0n)items.push({token:{type:'ERC-20',address_hash:to,symbol,decimals},value:BigInt(raw).toString()});
  }
  signal.throwIfAborted();
  return {items,next_page_params:null,incomplete:true,source:'ethereum-rpc',block:BigInt(block).toString()};
}

 
// Independent, explicitly partial ERC-20 transfer history from Ethereum JSON-RPC.
// RPC logs are chain data, not an indexed full-history service: coverage is limited
// to the curated contracts and recent block window and is always labelled incomplete.
async function rpcTokenTransfersPage(address, fetchRpc, signal, reserve, endpoint, windowSize, filter) {
  const contracts = [
    ['UNI','0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',18],
    ['WETH','0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',18],
    ['USDC','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',6],
    ['USDT','0xdac17f958d2ee523a2206206994597c13d831ec7',6]
  ];
  const transferTopic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const addressTopic='0x'+address.slice(2).toLowerCase().padStart(64,'0');
  let id=0;

  // Count the whole bounded history scan as one user request; pace RPC calls
  // separately so the service's two-starts/second guard is not consumed per log.
  await delay(signal, 1100);
  if(!await reserve())throw Error('Quota unavailable');
  async function rpc(method,params) {
    signal.throwIfAborted();
    if(id>0)await delay(signal, 1050);
    const requestId=++id;
    const response=await fetchRpc(endpoint,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})});
    if(!response.ok){
      const error=Error('RPC_HTTP_'+response.status);
      const retry=response.headers.get('retry-after');
      if(retry && /^\d{1,10}$/.test(retry))error.retryAfter=String(Math.max(1,Number(retry)));
      void response.body?.cancel().catch(()=>{});throw error;
    }
    const payload=await readBoundedJson(response);
    if(payload?.error){const code=Number(payload.error.code);throw Error(Number.isInteger(code)?'RPC_ERROR_'+code:'RPC_ERROR');}
    if(payload?.jsonrpc!=='2.0'||payload.id!==requestId)throw Error('Invalid RPC response');
    return payload.result;
  }
  if(await rpc('eth_chainId',[])!=='0x1')throw Error('Wrong chain');
  const latest=await rpc('eth_blockNumber',[]);
  if(typeof latest!=='string'||!/^0x[0-9a-f]{1,16}$/i.test(latest))throw Error('Invalid block');
  const latestNumber=BigInt(latest),fromNumber=latestNumber>BigInt(windowSize)?latestNumber-BigInt(windowSize):0n;
  const fromBlock='0x'+fromNumber.toString(16),toBlock='0x'+latestNumber.toString(16);
  const items=[],seen=new Set();
  const byContract=new Map(contracts.map(([symbol,contract,decimals])=>[contract,{symbol,decimals}]));
  for(const position of filter==='from'?[1]:filter==='to'?[2]:[1,2]){
      const topics=[transferTopic,null,null];topics[position]=addressTopic;
      const logs=await rpc('eth_getLogs',[{address:[...byContract.keys()],fromBlock,toBlock,topics}]);
      if(!Array.isArray(logs)||logs.length>2000)throw Error('Invalid log page');
      for(const log of logs){
        if(!log||typeof log!=='object'||log.removed===true||
          typeof log.address!=='string'||!byContract.has(log.address.toLowerCase())||
          !Array.isArray(log.topics)||log.topics.length!==3||
          log.topics[0]?.toLowerCase()!==transferTopic||
          !/^0x[0-9a-f]{64}$/i.test(log.topics[1]??'')||
          !/^0x[0-9a-f]{64}$/i.test(log.topics[2]??'')||
          !/^0x[0-9a-f]{64}$/i.test(log.data??'')||
          !/^0x[0-9a-f]{64}$/i.test(log.transactionHash??'')||
          !/^0x[0-9a-f]{1,16}$/i.test(log.blockNumber??'')||
          !/^0x[0-9a-f]{1,16}$/i.test(log.logIndex??''))throw Error('Invalid transfer log');
        const from='0x'+log.topics[1].slice(-40),to='0x'+log.topics[2].slice(-40);
        if((position===1?from:to).toLowerCase()!==address.toLowerCase())throw Error('Unmatched transfer log');
        const contract=log.address.toLowerCase(),{symbol,decimals}=byContract.get(contract);
        const block=BigInt(log.blockNumber);
        if(block<fromNumber||block>latestNumber)throw Error('Out-of-range transfer log');
        const key=log.transactionHash.toLowerCase()+':'+BigInt(log.logIndex).toString();
        if(seen.has(key))continue;seen.add(key);
        items.push({
          transaction_hash:log.transactionHash,
          log_index:Number(BigInt(log.logIndex)),
          block_number:Number(block),
          from:{hash:from},to:{hash:to},
          total:{value:BigInt(log.data).toString(),decimals},
          token:{type:'ERC-20',address_hash:contract,symbol,decimals}
        });
      }
  }
  signal.throwIfAborted();
  items.sort((a,b)=>b.block_number-a.block_number||b.log_index-a.log_index);
  return {items,next_page_params:null,incomplete:true,source:'ethereum-rpc',coverage:`curated-contracts-recent-${windowSize}-blocks`,from_block:fromNumber.toString(),block:latestNumber.toString()};
}

// Latest-state ETH balance fallback for an address when both the Blockscout gateway
// and its direct host are unavailable. This is read-only and never requests archive state.
async function rpcAddressPage(address, fetchRpc, signal, reserve) {
  const endpoint=new URL('https://ethereum-rpc.publicnode.com');
  let id=0;
  const delay=ms=>new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(signal.reason);
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
    signal.addEventListener('abort',abort,{once:true});
  });
  // Let the failed indexer attempt leave the shared per-network request window.
  await delay(1100);
  if(!await reserve())throw Error('Quota unavailable');
  async function rpc(method,params) {
    signal.throwIfAborted();
    if(id>0)await delay(550);
    const requestId=++id;
    const response=await fetchRpc(endpoint,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})});
    if(!response.ok){void response.body?.cancel().catch(()=>{});throw Error('RPC unavailable');}
    const payload=await readBoundedJson(response);
    if(payload?.jsonrpc!=='2.0'||payload.id!==requestId||payload.error)throw Error('Invalid RPC response');
    return payload.result;
  }
  if(await rpc('eth_chainId',[])!=='0x1')throw Error('Wrong chain');
  const block=await rpc('eth_blockNumber',[]);
  if(typeof block!=='string'||!/^0x[0-9a-f]{1,16}$/i.test(block))throw Error('Invalid block');
  const balance=await rpc('eth_getBalance',[address,'latest']);
  if(typeof balance!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(balance))throw Error('Invalid balance');
  signal.throwIfAborted();
  const blockNumber=BigInt(block);
  if(blockNumber>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe block number');
  return {hash:address,coin_balance:BigInt(balance).toString(),block_number_balance_updated_at:Number(blockNumber),source:'ethereum-rpc',incomplete:true};
}

export function createMainnetHandler({ enabled = false, apiKey, fetchUpstream = fetch, now = Date.now, reserveStart, fetchRpc = fetchUpstream } = {}) {
  let recentRequests = [];

  return async function handle(request) {
    if (request.method !== 'GET') return failure(405, 'Method not allowed', { allow: 'GET' });
    const input = new URL(request.url);
    const route = routes.find(entry => entry.pattern.test(input.pathname));
    if (!route) return failure(404, 'Unknown Mainnet operation');
    const tokenPage = input.pathname.endsWith('/token-balances');
    const transferPage = input.pathname.endsWith('/token-transfers');
    const upstream = new URL(upstreamBase + (tokenPage ? input.pathname.replace(/\/token-balances$/, '/tokens') : input.pathname));

    for (const [name, value] of input.searchParams) {
      if (trackingParameters.has(name)) continue;
      if (upstream.searchParams.has(name) || !route.query.includes(name) ||
          !validParameter(name, value)) {
        return failure(400, 'Invalid request parameter');
      }
      upstream.searchParams.set(name, value);
    }

    if (input.pathname.endsWith('/token-transfers')) upstream.searchParams.set('type', 'ERC-20');

    if (enabled !== true || !apiKey) return diagnosticFailure('NOT_CONFIGURED', 503, 'Data service is not configured');
    if (reserveStart) {
      try {
        if (!await reserveStart()) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      } catch {
        return diagnosticFailure('LIMIT_SERVICE_UNAVAILABLE', 503, 'Request limit service unavailable');
      }
    } else {
      const time = now();
      recentRequests = recentRequests.filter(started => time - started < 1000);
      if (recentRequests.length >= 2) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
      recentRequests.push(time);
    }
    if (tokenPage) upstream.searchParams.set('type', 'ERC-20');
    upstream.searchParams.set('apikey', apiKey);
    const addressMatch=input.pathname.match(/^\/addresses\/(0x[0-9a-f]{40})$/i);
    const rpcAddressFallback=async()=>{
      if(!addressMatch||request.signal.aborted)return null;
      const reserve=async()=>{
        if(reserveStart)return await reserveStart();
        const time=now();
        recentRequests=recentRequests.filter(started=>time-started<1000);
        if(recentRequests.length>=2)return false;
        recentRequests.push(time);return true;
      };
      try{
        const signal=AbortSignal.any([request.signal,AbortSignal.timeout(10000)]);
        const payload=await rpcAddressPage(addressMatch[1],fetchRpc,signal,reserve);
        try{console.info(JSON.stringify({event:'mainnet_address_fallback_success',source:'ethereum-rpc'}));}catch{}
        return Response.json(payload,{headers:{'cache-control':'no-store'}});
      }catch{return null;}
    };

    // Token balances and transfers may use a second fixed, credential-free endpoint.
    // Each attempt consumes the same shared quota as an ordinary request.
    if (tokenPage || transferPage) {
      const direct = new URL('https://eth.blockscout.com/api/v2' + upstream.pathname.slice('/1/api/v2'.length));
      for (const [name, value] of upstream.searchParams) {
        if (name !== 'apikey') direct.searchParams.set(name, value);
      }
      for (const [index, target] of [upstream, direct].entries()) {
        if (request.signal.aborted) return diagnosticFailure('REQUEST_CANCELLED', 502, 'Provider response unavailable');
        if (index) {
          try {
            await delay(request.signal, 1100);
            if (reserveStart) {
              if (!await reserveStart()) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
            } else {
              const time = now();
              recentRequests = recentRequests.filter(started => time - started < 1000);
              if (recentRequests.length >= 2) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', { 'retry-after': '1' });
              recentRequests.push(time);
            }
          } catch {
            return diagnosticFailure('LIMIT_SERVICE_UNAVAILABLE', 503, 'Request limit service unavailable');
          }
        }
        const deadline = AbortSignal.timeout(8000);
        const signal = AbortSignal.any([request.signal, deadline]);
        try {
          const response = await fetchUpstream(target, {headers:{accept:'application/json'},redirect:'error',signal});
          if (!response.ok) {
            void response.body?.cancel().catch(()=>{});
            // Respect provider rate limits; never use fallback to bypass 429.
            if (response.status === 429) {
              const retry = response.headers.get('retry-after');
              return diagnosticFailure('PROVIDER_LIMIT', 429, 'Provider rate limit reached', {'retry-after': retry && /^\d{1,10}$/.test(retry) ? String(Math.max(1, Number(retry))) : '1'});
            }
            if (tokenPage && response.status === 404) throw new Error('Token index unavailable');
            if (response.status === 404) return failure(404, 'Data not found');
            if (response.status < 500) return diagnosticFailure('PROVIDER_HTTP_FAILURE', 502, 'Provider request failed');
            throw new Error('Provider HTTP failure');
          }
          const payload = await readBoundedJson(response);
          if (!Array.isArray(payload?.items) || !Object.hasOwn(payload,'next_page_params') || (payload.next_page_params !== null && (typeof payload.next_page_params !== 'object' || Array.isArray(payload.next_page_params)))) throw new Error('Invalid token page');
          signal.throwIfAborted();
          if (index) try { console.info(JSON.stringify({event:'mainnet_token_fallback_success',operation:transferPage?'transfers':'balances'})); } catch {}
          return Response.json(payload,{headers:{'cache-control':'no-store'}});
        } catch {
          try { console.warn(JSON.stringify({event:'mainnet_token_attempt_failure',source:index?'direct':'gateway',reason:request.signal.aborted?'REQUEST_CANCELLED':deadline.aborted?'PROVIDER_TIMEOUT':'PROVIDER_RESPONSE_UNAVAILABLE'})); } catch {}
        }
      }
      if((tokenPage||transferPage) && !request.signal.aborted) {
        const reserve=async()=>{
          if(reserveStart)return await reserveStart();
          const time=now();
          recentRequests=recentRequests.filter(started=>time-started<1000);
          if(recentRequests.length>=2)return false;
          recentRequests.push(time);return true;
        };
        try {
          const address=input.pathname.split('/')[2];
          if(!/^0x[0-9a-f]{40}$/i.test(address))throw Error('Invalid address');
          let payload;
          if(transferPage){
            // An RPC sample cannot honor an indexer's pagination cursor or transaction scope.
            const filter=input.searchParams.get('filter');
            if(!input.pathname.startsWith('/addresses/') || [...upstream.searchParams.keys()].some(k=>!['apikey','type','filter'].includes(k)))throw Error('Unsupported RPC scope');
            for(const [endpoint,windowSize] of [['https://ethereum-rpc.publicnode.com',9000],['https://eth.llamarpc.com',1000]]){
              request.signal.throwIfAborted();
              const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
              try{
                payload=await rpcTokenTransfersPage(address,fetchRpc,signal,reserve,new URL(endpoint),windowSize,filter);
                break;
              }catch(error){
                if(error?.message==='Quota unavailable')return diagnosticFailure('NETWORK_LIMIT',429,'Try again shortly',{'retry-after':'1'});
                if(error?.message==='RPC_HTTP_429')return diagnosticFailure('PROVIDER_LIMIT',429,'Provider rate limit reached',{'retry-after':error.retryAfter??'1'});
                try{console.warn(JSON.stringify({event:'mainnet_rpc_transfer_attempt_failure',source:windowSize===9000?'primary':'secondary',reason:signal.aborted?'RPC_TIMEOUT':'RPC_REQUEST_FAILED'}));}catch{}
              }
            }
            if(!payload)throw Error('RPC fallback exhausted');
          }else{
            const signal=AbortSignal.any([request.signal,AbortSignal.timeout(17000)]);
            payload=await rpcTokenPage(address,fetchRpc,signal,reserve);
          }
          return Response.json(payload,{headers:{'cache-control':'no-store'}});
        } catch(error) {
          const raw=error instanceof Error?error.message:'';
          const reason=/^(?:Quota unavailable|RPC_HTTP_\d{3}|RPC_ERROR_-?\d+|RPC_ERROR|Invalid RPC response|Wrong chain|Invalid block|Invalid log page|Invalid transfer log|Unmatched transfer log|Out-of-range transfer log)$/.test(raw)?raw:'RPC_REQUEST_FAILED';
          try{console.warn(JSON.stringify({event:'mainnet_rpc_transfer_fallback_failure',reason}));}catch{}
        }
      }
      return diagnosticFailure('PROVIDER_RESPONSE_UNAVAILABLE', 502, 'Provider response unavailable');
    }

    // Large token balance lists can require more time than ordinary requests.
    // Keep the response size cap, rate limiter and cancellation intact.
    const deadline = AbortSignal.timeout(10000);
    const signal = AbortSignal.any([request.signal, deadline]);
    try {
      const response = await fetchUpstream(upstream, {
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal
      });
      if (!response.ok && response.body) {
        // Release unused upstream bodies without delaying the error response.
        void response.body.cancel().catch(() => {});
      }
      if (response.status === 404 && /^\/transactions\/0x[0-9a-f]{64}$/i.test(input.pathname)) {
        // A gateway index miss may differ from the chain-specific index.
        if (reserveStart) {
          if (!await reserveStart()) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', {'retry-after':'1'});
        } else {
          const time = now();
          recentRequests = recentRequests.filter(started => time - started < 1000);
          if (recentRequests.length >= 2) return diagnosticFailure('NETWORK_LIMIT', 429, 'Try again shortly', {'retry-after':'1'});
          recentRequests.push(time);
        }
        const direct = await fetchUpstream(new URL('https://eth.blockscout.com/api/v2' + input.pathname), {
          headers:{accept:'application/json'}, redirect:'error', signal
        });
        if (!direct.ok) {
          void direct.body?.cancel().catch(()=>{});
          if (direct.status === 404) return failure(404, 'Data not found');
          if (direct.status === 429) return diagnosticFailure('PROVIDER_LIMIT',429,'Provider rate limit reached',{'retry-after':'1'});
          return diagnosticFailure('PROVIDER_HTTP_FAILURE',502,'Provider request failed');
        }
        const payload = await readBoundedJson(direct);
        if (typeof payload?.hash !== 'string' || payload.hash.toLowerCase() !== input.pathname.split('/').pop().toLowerCase()) return diagnosticFailure('PROVIDER_RESPONSE_UNAVAILABLE',502,'Provider response unavailable');
        return Response.json(payload,{headers:{'cache-control':'no-store'}});
      }
      if (response.status === 404) return failure(404, 'Data not found');
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d{1,10}$/.test(retry) ? Math.max(1, Number(retry)) : 1;
        return diagnosticFailure('PROVIDER_LIMIT', 429, 'Provider rate limit reached', { 'retry-after': String(seconds) });
      }
      if (!response.ok) {
        // Numeric upstream status only; never expose provider URLs, keys or payloads.
        try { console.warn(JSON.stringify({ event: 'mainnet_provider_status', status: response.status, operation: input.pathname.endsWith('/token-transfers') ? 'token_transfers' : input.pathname.startsWith('/transactions/') ? 'transaction' : 'address' })); } catch {}
        if(response.status>=500){const fallback=await rpcAddressFallback();if(fallback)return fallback;}
        return diagnosticFailure('PROVIDER_HTTP_FAILURE', 502, 'Provider request failed');
      }
      const payload = await readBoundedJson(response);
      if (tokenPage && (!Array.isArray(payload?.items) || !Object.hasOwn(payload, 'next_page_params'))) {
        return diagnosticFailure('PROVIDER_RESPONSE_UNAVAILABLE', 502, 'Provider response unavailable');
      }
      return Response.json(payload, { headers: { 'cache-control': 'no-store' } });
    } catch {
      const fallback=await rpcAddressFallback();
      if(fallback)return fallback;
      const reason = signal.aborted && signal.reason === deadline.reason && deadline.aborted
        ? 'PROVIDER_TIMEOUT' : request.signal.aborted ? 'REQUEST_CANCELLED' : 'PROVIDER_RESPONSE_UNAVAILABLE';
      return diagnosticFailure(reason, 502, 'Provider response unavailable');
    }
  };
}

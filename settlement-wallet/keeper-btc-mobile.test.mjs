import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderPersonalWalletPage} from './page.mjs';
test('Wallet2027 renders a usable Keeper launch link and preserves QR and existing ETH/USDT/USD UI',()=>{
 const html=renderPersonalWalletPage(null,true,'a'.repeat(32),[],{verified:true},{hideTon:true,standaloneEthAddress:'0x'+'1'.repeat(40),standaloneBtcAddress:'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',ethPersisted:true});
 assert.match(html,/id="personal-btc-keeper-launch" href="https:\/\/github\.com\/tonkeeper\/tonkeeper-web\/pull\/746"/);
 assert.match(html,/id="personal-btc-open" hidden rel="noopener noreferrer"/);
 for(const id of ['personal-btc-mobile-start','personal-btc-qr','personal-btc-mobile-cancel','personal-btc-start','personal-ton-watch-start','personal-proof-start-ETH','personal-wc-start','personal-amount-USD'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/Trust Wallet через WalletConnect/);
 assert.match(html,/Собственный USD · CryptoS Wallet2027/);
 assert.doesNotMatch(html,/PayPal Personal|Kraken|Volet|Paynet/i);
 assert.doesNotMatch(html,/Trust Wallet Chrome BTC/);
});
test('QR and Android link are separate and no Trust BTC button is bound',async()=>{
 const ui=await readFile(new URL('./personal-proof-ui.mjs',import.meta.url),'utf8');
 const entry=await readFile(new URL('../wallet/walletconnect-entry.mjs',import.meta.url),'utf8');
 assert.match(ui,/onUri:uri=>[^\n]+setKeeperBtcPairingLink\(open,uri/);
 assert.match(ui,/onQrReady:\(\)=>\{if\(!controller\.signal\.aborted\)qr\.hidden=false/);
 assert.doesNotMatch(ui,/Trust Wallet Chrome BTC|if\(mobile\(\)\)\{start\.hidden=true/);
 assert.ok(entry.indexOf('onUri(uri);')<entry.indexOf('onQrReady();'));
 assert.match(entry,/methods:\['signMessage'\],events:\[\]/);
 assert.match(entry,/protocol:'bip322'/);
});

test('confirmed BTC page preserves proof status and enables optional repeat verification',()=>{
 const opts={hideTon:true,standaloneEthAddress:'0x'+'1'.repeat(40),standaloneBtcAddress:'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',ethPersisted:true};
 const html=renderPersonalWalletPage(null,true,'a'.repeat(32),[],{verified:true},{...opts,btcPersisted:true});
 const pending=renderPersonalWalletPage(null,true,'a'.repeat(32),[],{verified:true},opts);
 for(const id of ['personal-btc-mobile-start','personal-btc-start','personal-btc-unisat-start','personal-btc-metamask-start']){
  assert.match(html,new RegExp('id="'+id+'">Повторить BTC Proof через'));
  assert.match(pending,new RegExp('id="'+id+'">Подключить BTC через'));
 }
 for(const id of ['personal-btc-mobile-status','personal-btc-status']){
  assert.match(html,new RegExp('id="'+id+'" role="status" data-btc-persisted="true">Владение BTC подтверждено'));
  assert.match(pending,new RegExp('id="'+id+'" role="status" data-btc-persisted="false">Владение не подтверждено'));
 }
 for(const id of ['personal-btc-attempt','personal-btc-mobile-attempt'])assert.match(html,new RegExp('id="'+id+'" role="status" hidden'));
 assert.match(html,/id="personal-state-BTC">BTC Proof · владение подтверждено/);
 assert.match(html,/Повторная подпись на другом устройстве не требуется/);
});


test('direct BTC stays available without ETH or WalletConnect configuration',()=>{
 const html=renderPersonalWalletPage(null,false,'',[],null,{hideTon:true,btcProofEnabled:true,standaloneBtcAddress:'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'});
 for(const id of ['personal-btc-start','personal-btc-unisat-start','personal-btc-metamask-start'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/id="personal-btc-mobile-start"/);
 assert.match(html,/QR \/ Android временно недоступен/);
 assert.equal((html.match(/src="\/account\/wallet\/personal\/personal-proof-ui.mjs"/g)||[]).length,1);
});
test('storage outage is not reported as loss of ownership',()=>{
 const html=renderPersonalWalletPage(null,true,'a'.repeat(32),[],{verified:false,persisted:false},{hideTon:true,standaloneEthAddress:'0x'+'1'.repeat(40),standaloneBtcAddress:'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',proofStorageUnavailable:true});
 for(const asset of ['BTC','ETH','USDT'])assert.match(html,new RegExp('id="personal-state-'+asset+'">Статус подтверждения временно недоступен'));
 assert.match(html,/Ошибка чтения не означает потерю владения/);
 assert.doesNotMatch(html,/data-btc-persisted="true"/);
});

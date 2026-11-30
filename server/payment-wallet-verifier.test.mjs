import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet} from 'ethers';
import {createEthereumWalletChallenges} from './payment-wallet-verifier.mjs';
test('genuine EIP-191 signatures prove ownership and reject foreign signatures',async()=>{
 const wallet=Wallet.createRandom(), foreign=Wallet.createRandom();
 const c=await createEthereumWalletChallenges({origin:'https://example.com'});
 const a=c.issue(wallet.address,'session');
 const signature=await wallet.signMessage(a.message);
 assert.equal(await c.consume(a.nonce,signature,'session'),wallet.address.toLowerCase());
 assert.equal(await c.consume(a.nonce,signature,'session'),null);
 const b=c.issue(wallet.address,'session');
 assert.equal(await c.consume(b.nonce,await foreign.signMessage(b.message),'session'),null);
 const d=c.issue(wallet.address,'session');
 assert.equal(await c.consume(d.nonce,await wallet.signMessage(d.message+'changed'),'session'),null);
});

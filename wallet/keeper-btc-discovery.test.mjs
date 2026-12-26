import test from 'node:test';
import assert from 'node:assert/strict';
import { isKeeperBitcoinWallet, KEEPER_BTC_CHAIN, keeperBitcoinSessionAddress } from './keeper-btc-discovery.mjs';

const keeper = {
    name: 'Keeper',
    chains: ['bitcoin:mainnet'],
    features: {
        'bitcoin:connect': { connect() {} },
        'bitcoin:signMessage': { signMessage() {} }
    }
};

test('Keeper Bitcoin compatible', () => {
    assert.equal(isKeeperBitcoinWallet(keeper), true);
});

test('Reject Trust Wallet', () => {
    assert.equal(isKeeperBitcoinWallet({
        ...keeper, name: 'Trust Wallet'
    }), false);
});

test('Reject unsupported network', () => {
    assert.equal(isKeeperBitcoinWallet({
        ...keeper, chains: ['ton:mainnet']
    }), false);
});

test('Reject missing signature method', () => {
    assert.equal(isKeeperBitcoinWallet({
        ...keeper, features: {}
    }), false);
});

test('Reject missing provider', () => {
    assert.equal(isKeeperBitcoinWallet(null), false);
});
const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const session=(name='Keeper Wallet',methods=['signMessage'],accounts=[KEEPER_BTC_CHAIN+':'+address])=>({peer:{metadata:{name}},namespaces:{bip122:{methods,accounts,events:[]}}});
test('Keeper QR accepts only one Bitcoin Mainnet account and signMessage permission',()=>{
 assert.equal(keeperBitcoinSessionAddress(session()),address);
 assert.equal(keeperBitcoinSessionAddress(session('Tonkeeper')),address);
 for(const invalid of [session('Trust Wallet'),session('Keeper',['signMessage','sendTransaction']),session('Keeper',['personal_sign']),session('Keeper',['signMessage'],['bip122:other:'+address]),session('Keeper',['signMessage'],[KEEPER_BTC_CHAIN+':'+address,KEEPER_BTC_CHAIN+':'+address]),{namespaces:{}}])assert.throws(()=>keeperBitcoinSessionAddress(invalid));
});

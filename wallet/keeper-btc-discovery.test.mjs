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

test('direct Keeper selection works for late injection, preserves Wallet Standard and never selects Trust', async()=>{
    const { discoverKeeperBitcoin } = await import('./keeper-btc-discovery.mjs');
    const target = new EventTarget();
    const discovery = discoverKeeperBitcoin(target);
    try {
        assert.equal(discovery.select(), null);
        const register = wallet => target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', {
            detail: api => api.register(wallet)
        }));
        register({...keeper, name:'Trust Wallet'});
        assert.equal(discovery.select(), null);
        register(keeper);
        assert.equal(discovery.select(), keeper);
        target.tonkeeper = {bitcoin:{isTonkeeper:true,connect:async()=>({address}),signMessage:async()=>({address,signature:'0201'})}};
        const direct = discovery.select();
        assert.notEqual(direct, keeper);
        assert.equal(isKeeperBitcoinWallet(direct), true);
        assert.deepEqual(await direct.features['bitcoin:connect'].connect(), {accounts:[{address}]});
        assert.equal(discovery.wallets.has(keeper), true);
    } finally { discovery.close(); }
});

test('direct adapter rejects wrong response address, non-hex and unsupported witness', async()=>{
    const { adaptKeeperDirectBitcoin } = await import('./keeper-btc-discovery.mjs');
    assert.equal(adaptKeeperDirectBitcoin({trustwallet:{bitcoin:{isTonkeeper:true,connect(){},signMessage(){}}}}), null);
    assert.equal(adaptKeeperDirectBitcoin({tonkeeper:{bitcoin:{isTonkeeper:true,connect(){}}}}), null);
    let result;
    const provider={isTonkeeper:true,connect:async()=>({address}),signMessage:async()=>result};
    const sign=adaptKeeperDirectBitcoin({tonkeeper:{bitcoin:provider}}).features['bitcoin:signMessage'].signMessage;
    const req={account:{address},message:new TextEncoder().encode('proof'),protocol:'bip322'};
    for(const invalid of [{address:'wrong',signature:'0201'},{address,signature:'not hex'},{address,signature:'03'}, {address,signature:'02'.repeat(121)}]) {
        result=invalid; await assert.rejects(sign(req), /signature_invalid/);
    }
    await assert.rejects(sign({...req,protocol:'legacy'}),/unsupported/);
});

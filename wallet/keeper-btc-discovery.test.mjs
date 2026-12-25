import test from 'node:test';
import assert from 'node:assert/strict';
import { isKeeperBitcoinWallet } from './keeper-btc-discovery.mjs';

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
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendPersonalEth } from './personal-eth-transfer.mjs';

const from = '0x' + '1'.repeat(40);
const to = '0x' + '2'.repeat(40);

function mock(chain = '0x1') {
  const calls = [];
  const provider = {
    async request({ method, params }) {
      calls.push(method);
      switch (method) {
        case 'eth_chainId': return chain;
        case 'eth_accounts': return [from];
        case 'eth_estimateGas': return '0x5208';
        case 'eth_gasPrice': return '0x3b9aca00';
        case 'eth_sendTransaction':
          assert.equal(params[0].to, to);
          assert.equal(params[0].from, from);
          assert.equal(params[0].value, '0x1');
          return '0x' + 'a'.repeat(64);
        default: throw Error('unsupported');
      }
    }
  };
  return { provider, calls };
}

test('ETH submission after confirmation', async () => {
  const { provider } = mock();
  const result = await sendPersonalEth({
    provider, from, to,
    amount: '0.000000000000000001',
    confirm: async () => true
  });
  assert.equal(result.status, 'submitted');
});

test('Reject wrong network', async () => {
  const { provider, calls } = mock('0xaa36a7');
  await assert.rejects(sendPersonalEth({
    provider, from, to, amount: '1',
    confirm: async () => true
  }), /wrong_chain/);
  assert.ok(!calls.includes('eth_sendTransaction'));
});

test('Reject cancelled transfer', async () => {
  const { provider, calls } = mock();
  await assert.rejects(sendPersonalEth({
    provider, from, to, amount: '1',
    confirm: async () => false
  }), /cancelled/);
  assert.ok(!calls.includes('eth_sendTransaction'));
});

test('Reject zero amount', async () => {
  const { provider } = mock();
  await assert.rejects(sendPersonalEth({
    provider, from, to, amount: '0',
    confirm: async () => true
  }), /invalid_amount/);
});

export async function sendPersonalEth({
  provider, from, to, amount, confirm
}) {
  const valid = a => typeof a === 'string' &&
    /^0x[0-9a-fA-F]{40}$/.test(a) &&
    !/^0x0{40}$/i.test(a);

  if (!valid(from) || !valid(to))
    throw Error('invalid_address');

  if (typeof amount !== 'string' ||
      !/^[0-9]{1,18}(\.[0-9]{1,18})?$/.test(amount))
    throw Error('invalid_amount');

  const [whole, fraction = ''] = amount.split('.');
  const wei = BigInt(whole) * 10n ** 18n +
    BigInt(fraction.padEnd(18, '0'));

  if (wei <= 0n) throw Error('invalid_amount');

  async function checkAccount() {
    const chain = await provider.request({
      method: 'eth_chainId'
    });
    if (chain !== '0x1') throw Error('wrong_chain');

    const accounts = await provider.request({
      method: 'eth_accounts'
    });
    if (!Array.isArray(accounts) ||
        accounts.length !== 1 ||
        accounts[0].toLowerCase() !== from.toLowerCase())
      throw Error('wallet_mismatch');
  }

  await checkAccount();

  const tx = {
    from,
    to,
    value: '0x' + wei.toString(16)
  };

  const gas = await provider.request({
    method: 'eth_estimateGas',
    params: [tx]
  });

  const gasPrice = await provider.request({
    method: 'eth_gasPrice'
  });

  const estimatedFeeWei =
    (BigInt(gas) * BigInt(gasPrice)).toString();

  if (typeof confirm !== 'function' ||
      await confirm({
        from, to, amount, estimatedFeeWei
      }) !== true)
    throw Error('cancelled');

  await checkAccount();

  const hash = await provider.request({
    method: 'eth_sendTransaction',
    params: [tx]
  });

  if (typeof hash !== 'string' ||
      !/^0x[0-9a-fA-F]{64}$/.test(hash))
    throw Error('invalid_transaction_hash');

  return { hash, status: 'submitted' };
}

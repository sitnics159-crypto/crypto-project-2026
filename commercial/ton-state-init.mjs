import { Cell, loadStateInit, contractAddress } from '@ton/core';
import { WalletContractV4, WalletContractV5R1 } from '@ton/ton';

export function readInitialTonWalletKey({ address, network, walletStateInit }) {
    if (network !== '-239') throw Error('wrong_network');
    if (!/^0:[0-9a-f]{64}$/.test(address)) throw Error('invalid_address');

    if (typeof walletStateInit !== 'string' ||
        walletStateInit.length > 8192 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(walletStateInit)) {
        throw Error('invalid_state_init');
    }

    const roots = Cell.fromBoc(Buffer.from(walletStateInit, 'base64'));
    if (roots.length !== 1 || roots[0].isExotic) {
        throw Error('invalid_boc');
    }

    const slice = roots[0].beginParse();
    const init = loadStateInit(slice);
    slice.endParse();

    if (!init.code || !init.data) throw Error('missing_wallet_state');

    if (contractAddress(0, init).toRawString() !== address) {
        throw Error('address_mismatch');
    }

    for (const version of ['v4', 'v5']) {
        try {
            const data = init.data.beginParse();
            if (version === 'v5' && !data.loadBit()) continue;

            if (data.loadUint(32) !== 0) continue;
            data.loadUint(32);

            const publicKey = data.loadBuffer(32);
            if (publicKey.equals(Buffer.alloc(32))) continue;

            const wallet = version === 'v4'
                ? WalletContractV4.create({workchain: 0, publicKey})
                : WalletContractV5R1.create({publicKey});

            if (!wallet.init.code.equals(init.code)) continue;
            if (!wallet.init.data.equals(init.data)) continue;
            if (wallet.address.toRawString() !== address) continue;

            return publicKey;
        } catch {
            continue;
        }
    }

    throw Error('unsupported_wallet_state');
}

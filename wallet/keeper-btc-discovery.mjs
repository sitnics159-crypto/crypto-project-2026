export function isKeeperBitcoinWallet(wallet) {
    return Boolean(
        wallet &&
        typeof wallet.name === 'string' &&
        /^(keeper|tonkeeper)(?:\s|$)/i.test(wallet.name) &&
        wallet.chains?.includes('bitcoin:mainnet') &&
        typeof wallet.features?.['bitcoin:connect']?.connect === 'function' &&
        typeof wallet.features?.['bitcoin:signMessage']?.signMessage === 'function'
    );
}

export function discoverKeeperBitcoin(target = window) {
    const wallets = new Set();
    const api = {
        register(wallet) {
            if (isKeeperBitcoinWallet(wallet)) {
                wallets.add(wallet);
            }
        }
    };

    const listener = event => {
        if (typeof event.detail === 'function') {
            event.detail(api);
        }
    };

    const refresh = () => target.dispatchEvent(
        new CustomEvent('wallet-standard:app-ready', {
            detail: api
        })
    );

    target.addEventListener(
        'wallet-standard:register-wallet', listener
    );

    refresh();

    return {
        wallets,
        refresh,
        close: () => target.removeEventListener(
            'wallet-standard:register-wallet', listener
        )
    };
}
export const KEEPER_BTC_CHAIN = 'bip122:000000000019d6689c085ae165831e93';

// WalletConnect peer metadata is a UX routing hint, NOT cryptographic identity.
// Only the configured-address server challenge can establish ownership.
export function keeperBitcoinSessionAddress(session) {
    const ns = session?.namespaces?.bip122;
    if (!ns || Object.keys(session.namespaces).length !== 1 ||
        !Array.isArray(ns.methods) || ns.methods.length !== 1 || ns.methods[0] !== 'signMessage' ||
        !Array.isArray(ns.accounts) || ns.accounts.length !== 1 ||
        typeof ns.accounts[0] !== 'string' || !ns.accounts[0].startsWith(KEEPER_BTC_CHAIN + ':') ||
        (ns.events !== undefined && (!Array.isArray(ns.events) || ns.events.length !== 0))) {
        throw Error('Unexpected wallet permissions');
    }
    if (typeof session.peer?.metadata?.name !== 'string' ||
        !/^(keeper|tonkeeper)(?:\s|$)/i.test(session.peer.metadata.name)) {
        throw Error('Keeper wallet required');
    }
    const address = ns.accounts[0].slice(KEEPER_BTC_CHAIN.length + 1);
    if (!/^bc1q[ac-hj-np-z02-9]{38}$/.test(address)) throw Error('Unsupported Bitcoin address');
    return address;
}

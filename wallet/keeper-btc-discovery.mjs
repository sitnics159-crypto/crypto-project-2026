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

// Proposed Keeper Chrome direct API from tonkeeper/tonkeeper-web PR #746.
// Provider branding is only a routing hint. The authenticated server still
// verifies the configured address and one-time BIP-322 challenge.
export function adaptKeeperDirectBitcoin(target) {
    const provider = target?.tonkeeper?.bitcoin;
    if (provider?.isTonkeeper !== true ||
        typeof provider.connect !== 'function' ||
        typeof provider.signMessage !== 'function') return null;

    return {
        name: 'Keeper',
        chains: ['bitcoin:mainnet'],
        features: {
            'bitcoin:connect': {
                async connect() {
                    const result = await provider.connect();
                    if (typeof result?.address !== 'string' ||
                        !/^bc1q[ac-hj-np-z02-9]{38}$/.test(result.address)) {
                        throw Error('invalid_address');
                    }
                    return { accounts: [{ address: result.address }] };
                }
            },
            'bitcoin:signMessage': {
                async signMessage({ account, message, protocol }) {
                    if (protocol !== 'bip322' ||
                        typeof account?.address !== 'string' ||
                        !/^bc1q[ac-hj-np-z02-9]{38}$/.test(account.address) ||
                        !(message instanceof Uint8Array) ||
                        message.length < 1 || message.length > 4096) {
                        throw Error('unsupported');
                    }
                    const hex = Array.from(message, b => b.toString(16).padStart(2, '0')).join('');
                    const result = await provider.signMessage({
                        address: account.address, message: hex, protocol: 'bip322'
                    });
                    if (result?.address !== account.address ||
                        typeof result.signature !== 'string' ||
                        !/^(?:[0-9a-fA-F]{2}){1,120}$/.test(result.signature)) {
                        throw Error('signature_invalid');
                    }
                    const signature = Uint8Array.from(result.signature.match(/../g), b => parseInt(b, 16));
                    if (signature[0] !== 2) throw Error('signature_invalid');
                    return [{ signature }];
                }
            }
        }
    };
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
        // Resolve at click time, including a late-injected direct Keeper.
        select: () => adaptKeeperDirectBitcoin(target) ??
            (wallets.size === 1 ? [...wallets][0] : null),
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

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
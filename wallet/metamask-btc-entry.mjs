import { getBitcoinWalletStandard } from '@metamask/bitcoin-wallet-standard';
import { getDefaultTransport, getWindowPostMessageTransport, getMultichainClient, isMetamaskInstalled } from '@metamask/multichain-api-client';

// Mobile identity is a routing hint only; the API must actually answer.
export function metaMaskMobileHint(target=window) {
  const ua=target.navigator?.userAgent||'';
  return /MetaMaskMobile/i.test(ua) || (/Android|iPhone|iPad/i.test(ua) && target.ethereum?.isMetaMask===true);
}

// Detect the extension/in-app provider, then verify that its multichain
// transport answers before exposing the official Wallet Standard adapter.
// No account authorization, signing or transaction occurs during discovery.
export async function openMetaMaskBitcoin({signal}) {
  signal.throwIfAborted();
  const installed = await isMetamaskInstalled({timeout: 1800});
  signal.throwIfAborted();
  // Some MetaMask in-app browsers announce only an injected EVM provider.
  // This is a routing hint, never proof of wallet identity or ownership.
  const mobile = metaMaskMobileHint(window);
  if (!installed && window.ethereum?.isMetaMask !== true && !mobile) return null;
  const options={defaultTimeout: 110000, warmupTimeout: 2500};
  // Chrome runtime may exist as a stub in Android WebView. Use the
  // official in-page bridge there; preserve desktop transport selection.
  const transport = mobile ? getWindowPostMessageTransport(options) : getDefaultTransport(options);
  const close = () => transport.disconnect();
  try {
    await transport.connect();
    signal.throwIfAborted();
    const response = await transport.request({method: 'wallet_getSession'}, {timeout: 4000});
    signal.throwIfAborted();
    if (!response || !Object.hasOwn(response, 'result') || response.error) throw Error('metamask_api_unavailable');
    const client = getMultichainClient({transport});
    return {wallet: getBitcoinWalletStandard({client}), client, close};
  } catch (error) {
    await close();
    signal.throwIfAborted();
    throw Error('metamask_api_unavailable');
  }
}

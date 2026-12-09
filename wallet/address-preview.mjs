// Read-only address preview; no key management, signing, persistence or network requests.
import { ETHERLINK_SHADOWNET } from '../server/etherlink-shadownet.mjs';

const networks = Object.freeze({
  ethereum: Object.freeze({name:'Ethereum Mainnet', chainId:1, testnet:false, explorer:'https://etherscan.io'}),
  sepolia: Object.freeze({name:'Ethereum Sepolia', chainId:11155111, testnet:true, explorer:'https://sepolia.etherscan.io'}),
  shadownet: Object.freeze({...ETHERLINK_SHADOWNET, name:ETHERLINK_SHADOWNET.network})
});

export function previewAddress(network, address) {
  if (typeof network !== 'string' || !Object.hasOwn(networks, network)) throw new Error('Unsupported network');
  if (typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error('Invalid public address');
  const config = networks[network];
  return Object.freeze({network:config.name, chainId:config.chainId, testnet:config.testnet,
    address, explorer:config.explorer + '/address/' + address,
    mode:'read-only', ownershipVerified:false});
}

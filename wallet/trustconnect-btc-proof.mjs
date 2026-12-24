// Adapter for the official TrustConnect Bitcoin useSignMessage mutateAsync hook.
// No transaction methods or private keys are used.
export async function signTrustConnectBtcProof({address, issueChallenge, sign, verifyProof}) {
  if (typeof address !== 'string' || !/^bc1q[ac-hj-np-z02-9]{38}$/.test(address)) throw new Error('Expected Bitcoin mainnet P2WPKH address');
  const challenge = await issueChallenge(address);
  if (!challenge || typeof challenge.message !== 'string' || !challenge.message.length) throw new Error('Missing server challenge');
  const response = await sign({message: challenge.message, protocol: 'bip322'});
  if (!response || typeof response.signature !== 'string' || !response.signature.length) throw new Error('Missing BIP322 signature');
  // The caller must bind the challenge and address to the authenticated server session.
  // The server must independently validate the signature and consume the challenge.
  return verifyProof({address, challenge, signature: response.signature});
}

// Read-only TRON adapter; no Ethereum dependencies or ledger writes.
export const OWNER = 'TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E';
export const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export async function readTronUsdt(fetcher = fetch) {
  const url = 'https://api.trongrid.io/v1/accounts/' + OWNER;
  try {
    const response = await fetcher(url, {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('HTTP');
    const body = await response.json();
    if (body.success !== true || !Array.isArray(body.data) || body.data.length !== 1) throw new Error('ACCOUNT');
    const account = body.data[0];
    if (!Array.isArray(account.trc20)) throw new Error('TOKENS');
    const entries = account.trc20.filter(row => row && Object.hasOwn(row, USDT));
    if (entries.length !== 1) throw new Error('TOKEN');
    const value = entries[0][USDT];
    if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error('AMOUNT');
    const n = BigInt(value);
    return {status:'available', atomic:n.toString(), balance: (n/1000000n).toString()+'.'+(n%1000000n).toString().padStart(6,'0')};
  } catch {
    return {status:'unavailable', atomic:null, balance:null};
  }
}

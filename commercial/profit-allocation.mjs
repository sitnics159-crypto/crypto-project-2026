// Calculation only. Input is approved after-tax distributable profit in cents.
export function allocateProfit(netCents) {
 if(typeof netCents !== 'bigint') throw new TypeError('Expected bigint cents');
 const profit=netCents>0n?netCents:0n;
 const owner=profit/4n, developer=profit/4n;
 return {owner,developer,development:profit-owner-developer};
}

// Calculation only. Input is approved after-tax distributable profit in cents.
export function allocateProfit(netCents) {
 if(typeof netCents !== 'bigint') throw new TypeError('Expected bigint cents');
 const profit=netCents>0n?netCents:0n;
 const developer=profit/4n;
 const owner=0n;
 const development=profit-developer;
 return {owner,developer,development};
}

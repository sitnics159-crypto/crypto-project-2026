// Approved after-tax distributable profit in integer cents. Remainder stays with project.
export function allocateProfit(netCents) {
 if(typeof netCents !== 'bigint') throw new TypeError('Expected bigint cents');
 const profit=netCents>0n?netCents:0n;
 const owner=profit*49n/100n;
 return {owner,development:profit-owner};
}

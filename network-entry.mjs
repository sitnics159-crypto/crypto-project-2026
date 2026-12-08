// Legacy root lookup links refer to Sepolia. Never reinterpret them as Mainnet.
const url=new URL(location.href);
if ((url.pathname.endsWith('/')||url.pathname.endsWith('/index.html'))&&(url.searchParams.has('tx')||url.searchParams.has('address'))) {
 const target=new URL('./sepolia.html',url);
 target.search=url.search;target.hash=url.hash;
 location.replace(target.href);
}

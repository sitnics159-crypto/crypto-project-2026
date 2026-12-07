const issuer='https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function createSandboxIdentityBinder({db,authIssuer,enabled=false}={}){
 if(enabled!==true)return undefined;
 if(authIssuer!==issuer||typeof db?.query!=='function')throw Error('Invalid sandbox identity configuration');
 return async(session)=>{
  const user=session?.user;
  if(typeof user?.id!=='string'||!uuid.test(user.id)||session?.session?.userId!==user.id||user.emailVerified!==true||user.banned===true)throw Error('Unverified sandbox session');
  const result=await db.query('SELECT commercial.bind_verified_sandbox_identity($1,$2) AS user_id',[issuer,user.id]);
  if(result.rowCount!==1||typeof result.rows[0]?.user_id!=='string'||!uuid.test(result.rows[0].user_id))throw Error('Invalid sandbox binding');
  return result.rows[0].user_id;
 };
}

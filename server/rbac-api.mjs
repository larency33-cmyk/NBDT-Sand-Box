import pg from 'pg';
import {getSsoSettings} from './sso-config.mjs';
import {readSession} from './sso-cookies.mjs';
import {allowedRecordWrite,assignableRoles,canManage,recordKind,uuid,ownerIdentity} from './rbac-policy.mjs';
const {Pool}=pg;
let pool;
export async function closeRbacPool(){const active=pool;pool=undefined;await active?.end();}
const norm=v=>String(v||'').trim().toLowerCase();
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message);};
const deny=()=>fail(403,'Permission denied.');
const bad=()=>fail(400,'Invalid request.');
const view=u=>({id:u.id,username:u.username,name:u.name,email:u.email,role:u.role==='editor'?'viewer':u.role,enabled:u.enabled,createdAt:u.created_at,lastLoginAt:u.last_login_at});
async function readBody(req){
 let raw=req.body;
 if(raw===undefined){let n=0;const chunks=[];for await(const chunk of req){n+=Buffer.byteLength(chunk);if(n>3*1024*1024)fail(413,'Request too large.');chunks.push(Buffer.from(chunk));}raw=Buffer.concat(chunks).toString('utf8');}
 if(Buffer.isBuffer(raw))raw=raw.toString('utf8');
 if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{bad();}}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))bad();
 if(Buffer.byteLength(JSON.stringify(raw))>3*1024*1024)fail(413,'Request too large.');
 return raw;
}
async function audit(db,tenant,actor,action,target,before,after){
 await db.query('INSERT INTO nbdt_audit(tenant_id,actor_id,action,target,before_value,after_value) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[tenant,actor,action,target,JSON.stringify(before),JSON.stringify(after)]);
}
async function actorFor(db,session,settings,env){
 const u=session.user,oid=norm(u.objectId),ownerOid=norm(env.NBDT_SUPER_ADMIN_OID);
 if(!uuid.test(ownerOid)||!norm(env.NBDT_SUPER_ADMIN_EMAIL))fail(503,'Corporate owner configuration is incomplete.');
 if(!uuid.test(oid)||u.id.toLowerCase()!==settings.tenantId+':'+oid)fail(401,'Please sign out and sign in again.');
 const id=settings.tenantId+':'+oid,owner=ownerIdentity(u,settings,env);
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['user:'+id]);
 const old=(await db.query('SELECT * FROM nbdt_users WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(owner&&old?.role!=='super_admin'&&norm(u.username)!==norm(env.NBDT_SUPER_ADMIN_EMAIL))deny();
 if(old?.role==='super_admin'&&!owner)deny();
 if(owner&&old&&old.role!=='super_admin'){
  await db.query('UPDATE nbdt_users SET role=$1,enabled=true WHERE id=$2',['super_admin',id]);
  await audit(db,settings.tenantId,id,'owner.activate',id,{role:old.role},{role:'super_admin'});
 }
 const row=(await db.query('INSERT INTO nbdt_users(id,tenant_id,object_id,username,name,email,role,last_session) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username,name=EXCLUDED.name,email=EXCLUDED.email,last_login_at=CASE WHEN nbdt_users.last_session IS DISTINCT FROM EXCLUDED.last_session THEN now() ELSE nbdt_users.last_login_at END,last_session=EXCLUDED.last_session RETURNING *',[id,settings.tenantId,oid,u.username,u.name,u.email,owner?'super_admin':'viewer',session.expiresAt])).rows[0];
 if(!row.enabled)deny();
 if(!old)await audit(db,settings.tenantId,id,'user.register',id,null,{role:row.role});
 return row;
}
export function createRbacHandler(env=process.env){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store, max-age=0');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Cookie');
  const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value));};
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return send(405,{error:'Method not allowed.'});}
  let db;
  try{
   const settings=getSsoSettings(env),tenant=settings.tenantId;
   const session=await readSession(req,settings);
   if(!session)fail(401,'Corporate sign-in required.');
   if(req.method==='POST'&&(req.headers.origin!==settings.baseUrl||req.headers['x-nbdt-csrf']!=='1'))deny();
   const input=req.method==='POST'?await readBody(req):null;
   const action=req.method==='GET'?new URL(req.url,settings.baseUrl).searchParams.get('action')||'identity':input.action;
   if(!env.NBDT_DATABASE_URL){
    // Explicit unconfigured preview only; never grant elevated roles or pretend registration is shared.
    if(req.method==='GET'&&action==='identity')return send(200,{storageMode:'preview',user:{...session.user,role:'viewer',enabled:true}});
    fail(503,'Shared corporate storage is not configured.');
   }
   pool??=new Pool({connectionString:env.NBDT_DATABASE_URL,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
   db=await pool.connect();await db.query('BEGIN');
   const actor=await actorFor(db,session,settings,env);
   let result;
   if(req.method==='GET'&&action==='identity')result={storageMode:'shared',user:view(actor)};
   else if(req.method==='GET'&&action==='records')result={records:(await db.query('SELECT key,value,version FROM nbdt_records WHERE tenant_id=$1',[tenant])).rows.map(r=>({key:r.key,value:JSON.stringify(r.value),version:Number(r.version)}))};
   else if(req.method==='GET'&&action==='users'){
    if(!canManage(actor))deny();
    result={users:(await db.query('SELECT * FROM nbdt_users WHERE tenant_id=$1 ORDER BY role DESC,username',[tenant])).rows.map(view)};
   }else if(req.method==='GET'&&action==='audit'){
    if(!canManage(actor))deny();
    result={audit:(await db.query('SELECT a.id,a.at,a.action,a.target,u.username AS actor FROM nbdt_audit a JOIN nbdt_users u ON u.id=a.actor_id WHERE a.tenant_id=$1 ORDER BY a.id DESC LIMIT 100',[tenant])).rows};
   }else if(req.method==='POST'&&action==='user.update'){
    if(!canManage(actor))deny();
    if(typeof input.id!=='string'||!assignableRoles.includes(input.role)||typeof input.enabled!=='boolean')bad();
    const target=(await db.query('SELECT * FROM nbdt_users WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,input.id])).rows[0];
    if(!target||target.role==='super_admin'||target.id===actor.id)deny();
    const next=(await db.query('UPDATE nbdt_users SET role=$1,enabled=$2 WHERE id=$3 RETURNING *',[input.role,input.enabled,target.id])).rows[0];
    await audit(db,tenant,actor.id,action,target.id,{role:target.role,enabled:target.enabled},{role:next.role,enabled:next.enabled});result={user:view(next)};
   }else if(req.method==='POST'&&action==='record.write'){
    const entries=input.entries??[input];
    if(!Array.isArray(entries)||entries.length<1||entries.length>12||new Set(entries.map(x=>x?.key)).size!==entries.length)bad();
    const versions={};
    for(const entry of [...entries].sort((a,b)=>String(a?.key).localeCompare(String(b?.key)))){
     const {key,version,value}=entry||{};
     if(typeof key!=='string'||!recordKind(key)||!Number.isSafeInteger(version)||version<0||typeof value!=='string')bad();
     let next;try{next=JSON.parse(value);}catch{bad();}
     await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[tenant+':'+key]);
     const old=(await db.query('SELECT * FROM nbdt_records WHERE tenant_id=$1 AND key=$2 FOR UPDATE',[tenant,key])).rows[0];
     if(Number(old?.version||0)!==version)fail(409,'Another user changed this record. Reload before saving.');
     if(!allowedRecordWrite(actor,key,old?.value??null,next))deny();
     await db.query('INSERT INTO nbdt_records(tenant_id,key,value,version) VALUES($1,$2,$3::jsonb,$4) ON CONFLICT(tenant_id,key) DO UPDATE SET value=EXCLUDED.value,version=EXCLUDED.version',[tenant,key,JSON.stringify(next),version+1]);
     await audit(db,tenant,actor.id,action,key,old?.value??null,next);versions[key]=version+1;
    }
    result={versions,version:versions[input.key]};
   }else bad();
   await db.query('COMMIT');send(200,result);
  }catch(e){if(db)try{await db.query('ROLLBACK');}catch{}send(e instanceof HttpError?e.status:503,{error:e instanceof HttpError?e.message:'Corporate storage is unavailable.'});}
  finally{db?.release();}
 };
}
export const rbacHandler=createRbacHandler();

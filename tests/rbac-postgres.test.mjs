import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {getSsoSettings} from '../server/sso-config.mjs';
import {sealCookie,sessionCookieName} from '../server/sso-cookies.mjs';
import {createRbacHandler,closeRbacPool} from '../server/rbac-api.mjs';
const url=process.env.NBDT_TEST_DATABASE_URL;
test('real PostgreSQL role registration, authorization, versioned saves and audit', {skip:!url}, async()=>{
 const tenant='11111111-1111-1111-1111-111111111111',owner='22222222-2222-2222-2222-222222222222',employee='33333333-3333-3333-3333-333333333333';
 const env={NBDT_ENTRA_TENANT_ID:tenant,NBDT_ENTRA_CLIENT_ID:'44444444-4444-4444-4444-444444444444',NBDT_ENTRA_CLIENT_SECRET:'fixture',NBDT_SESSION_SECRET:'test-only-key-at-least-thirty-two-characters',NBDT_AUTH_URL:'http://localhost:4173',NBDT_DATABASE_URL:url,NBDT_SUPER_ADMIN_OID:owner,NBDT_SUPER_ADMIN_EMAIL:'owner@example.test'};
 const settings=getSsoSettings(env),db=new pg.Client({connectionString:url});await db.connect();
 try{
  await db.query(readFileSync(new URL('../server/rbac-schema.sql',import.meta.url),'utf8'));
  const handler=createRbacHandler(env);
  async function cookie(oid,name){const user={id:tenant+':'+oid,objectId:oid,tenantId:tenant,name,username:name.toLowerCase()+'@example.test',email:name.toLowerCase()+'@example.test',role:'viewer'};return sessionCookieName(settings)+'='+await sealCookie(settings,'session',{user},1800);}
  const ownerCookie=await cookie(owner,'Owner'),guestCookie=await cookie(employee,'Employee');
  async function call(cookie,action,data,origin=settings.baseUrl){
   const req={method:data===undefined?'GET':'POST',url:'/api/auth/workspace?action='+action,headers:{cookie,origin,'x-nbdt-csrf':'1'},body:data===undefined?undefined:{action,...data}};
   let body;const res={statusCode:0,setHeader(){},end(s){body=JSON.parse(s);}};
   await handler(req,res);return {status:res.statusCode,body};
  }
  assert.equal((await call(ownerCookie,'identity')).body.user.role,'super_admin');
  assert.equal((await call(guestCookie,'identity')).body.user.role,'viewer');
  assert.equal((await call(guestCookie,'users')).status,403);
  const list=await call(ownerCookie,'users');assert.equal(list.body.users.length,2);
  const id=tenant+':'+employee;
  assert.equal((await call(ownerCookie,'user.update',{id,role:'admin',enabled:true})).status,200);
  assert.equal((await call(guestCookie,'identity')).body.user.role,'admin');
  assert.equal((await call(guestCookie,'user.update',{id,role:'viewer',enabled:true})).status,403);
  assert.equal((await call(ownerCookie,'user.update',{id:tenant+':'+owner,role:'viewer',enabled:true})).status,403);
  const project={id:'ship',name:'Ship',tasks:[],members:[],systems:[],issues:[],startDate:'2026-01-05'};
  const entries=[{key:'nbdt_projects_list',version:0,value:JSON.stringify([{id:'ship',name:'Ship'}])},{key:'nbdt_project_ship',version:0,value:JSON.stringify(project)}];
  assert.equal((await call(guestCookie,'record.write',{entries},'http://other.example')).status,403);
  assert.equal((await call(guestCookie,'record.write',{entries})).status,200);
  assert.equal((await call(guestCookie,'record.write',{entries})).status,409);
  assert.equal((await call(guestCookie,'records')).body.records.length,2);
  assert.equal((await call(ownerCookie,'user.update',{id,role:'viewer',enabled:true})).status,200);
  assert.equal((await call(guestCookie,'record.write',{entries:[{...entries[1],version:1}]})).status,403);
  assert.equal((await call(guestCookie,'audit')).status,403);
  assert.ok((await call(ownerCookie,'audit')).body.audit.length>=6);
 }finally{await closeRbacPool();await db.end();}
});

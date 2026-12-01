const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const origin=process.env.NBDT_TEST_ORIGIN;if(!origin)throw Error('Missing NBDT_TEST_ORIGIN');
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const role of ['viewer','admin','super_admin']){
  const ctx=await browser.newContext();
  const user={id:'fixture-'+role,name:'Test Employee',username:'employee@example.test',email:'employee@example.test',role,enabled:true};
  let savedRole='viewer',accountQueries=0;
  await ctx.route('**/api/auth/**',async route=>{
   const url=new URL(route.request().url()),action=url.searchParams.get('action');
   let body;
   if(url.pathname==='/api/auth/session')body={authenticated:true,user:{...user,role:'viewer'},expiresAt:Date.now()+3600000};
   else if(action==='identity')body={user,storageMode:'shared'};
   else if(action==='records')body={records:[]};
   else if(action==='users'){accountQueries++;body={users:[{...user,role:'super_admin'},{id:'other',name:'Other Employee',username:'other@example.test',role:savedRole,enabled:true}]};}
   else if(action==='audit')body={audit:[]};
   else if(action==='user.update'){savedRole=route.request().postDataJSON().role;body={user:{id:'other',name:'Other Employee',username:'other@example.test',role:savedRole,enabled:true}};}
   else if(route.request().method()==='POST')body={versions:Object.fromEntries((route.request().postDataJSON().entries||[]).map(x=>[x.key,x.version+1]))};
   else body={};
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  const page=await ctx.newPage();await page.goto(origin+'/projects/legend-ots/assignment');
  const profile=page.getByLabel('Corporate account');await profile.waitFor();
  assert.ok((await profile.innerText()).includes('Test Employee'));
  assert.ok((await profile.innerText()).includes('employee@example.test'));
  assert.equal(await profile.getByRole('button').count(),0);
  assert.ok((await profile.innerText()).includes({viewer:'Guest',admin:'Admin',super_admin:'Super Admin'}[role]));
  const management=page.getByRole('button',{name:'User Management',exact:true});
  if(role==='super_admin'){
   await management.click();await page.getByRole('heading',{name:'User Management',exact:true}).waitFor();
   const select=page.getByLabel('Role for other@example.test');await select.waitFor();
   assert.equal(await select.inputValue(),'viewer');
   page.once('dialog',d=>d.accept());await select.selectOption('admin');
   await page.getByRole('status').filter({hasText:'Other Employee is now Admin'}).waitFor();
   assert.equal(savedRole,'admin');
  }else{
   assert.equal(await management.count(),0);
   await page.goto(origin+'/projects/legend-ots/administration');
   await page.getByRole('heading',{name:'Super Admin only'}).waitFor();
   assert.equal(accountQueries,0);
  }
  await ctx.close();
 }
 console.log('PASS corporate profile, protected user management and Guest/Admin role change in simulated browser sessions');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

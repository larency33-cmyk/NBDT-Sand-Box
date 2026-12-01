// Exercise a real built SPA when the host returns HTML instead of rewriting /?code.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const origin=process.env.NBDT_TEST_ORIGIN;
 if(!origin)throw Error('Missing NBDT_TEST_ORIGIN');
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext();
  let authenticated=false,callbackCount=0,sessionCount=0,unexpectedSession=false,broken=false;
  const callbackQuery='?code=synthetic%2Bcode%2Fone&state=test_state&session_state=example';
  await context.route(url=>url.origin===origin&&url.pathname==='/'&&url.searchParams.has('code'),async route=>{
   const html=await route.fetch({url:origin+'/'});
   await route.fulfill({response:html});
  });
  await context.route('**/api/auth/callback?*',async route=>{
   callbackCount++;
   assert.equal(new URL(route.request().url()).search,callbackQuery);
   if(broken){await route.fulfill({response:await route.fetch({url:origin+'/'})});return;}
   authenticated=true;await route.fulfill({status:303,headers:{Location:'/projects/legend-ots/assignment'}});
  });
  await context.route('**/api/auth/session',async route=>{
   sessionCount++;if(!authenticated)unexpectedSession=true;
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(authenticated?{authenticated:true,user:{id:'fixture',name:'Test Employee',username:'test@example.test',role:'viewer'},expiresAt:Date.now()+60000}:{authenticated:false,user:null})});
  });
  // Test-only shared storage fixture for the staging branch.
  await context.route('**/api/auth/workspace?*',async route=>{
   const action=new URL(route.request().url()).searchParams.get('action');
   const body=action==='identity'?{user:{id:'fixture',name:'Test Employee',username:'test@example.test',role:'viewer',enabled:true},storageMode:'shared'}:action==='records'?{records:[]}:{error:'Unexpected write'};
   await route.fulfill({status:['identity','records'].includes(action)?200:403,contentType:'application/json',body:JSON.stringify(body)});
  });
  const page=await context.newPage();
  await page.goto(origin+'/'+callbackQuery);
  await page.getByRole('heading',{name:'Assignment',exact:true}).waitFor();
  assert.equal(callbackCount,1);assert.ok(sessionCount>=1);assert.equal(unexpectedSession,false);
  assert.equal(new URL(page.url()).search,'');
  await page.reload();await page.getByRole('heading',{name:'Assignment',exact:true}).waitFor();
  assert.equal(callbackCount,1);
  // A second misrouting at the API itself must not redirect back to that API.
  broken=true;authenticated=false;
  await page.goto(origin+'/'+callbackQuery);
  await page.getByRole('alert').filter({hasText:'callback is unavailable'}).waitFor();
  assert.equal(callbackCount,2);assert.equal(new URL(page.url()).pathname,'/signin');
  console.log('PASS static root fallback forwards once, session opens workspace, reload succeeds, broken API fails closed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

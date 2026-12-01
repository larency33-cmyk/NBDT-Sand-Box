/** Browser contract tests against an already-running preview/dev server.
 * NBDT_TEST_ORIGIN is mandatory. The API responses here are test-only fixtures;
 * tests/sso-handlers.test.mjs separately exercises real OIDC/JWKS verification.
 */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mockCorporateSession}=require('./sso-session-fixture.cjs');

(async()=>{
 const origin=process.env.NBDT_TEST_ORIGIN;
 if(!origin)throw Error('Set NBDT_TEST_ORIGIN to your already-running local preview URL.');
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1450,height:900}});
  const mock=await mockCorporateSession(context);
  await context.addInitScript(()=>sessionStorage.setItem('nbdt_welcome_entered_v099','1'));
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/projects/legend-ots/assignment');
  await page.getByRole('button',{name:'Sign in with corporate SSO',exact:true}).waitFor();
  assert.equal(await page.locator('.nb-app-root').count(),0);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('nbdt_welcome_entered_v099')),null);
  console.log('PASS forged welcome flag and direct route cannot open the workspace');

  await page.getByRole('button',{name:'Sign in with corporate SSO',exact:true}).click();
  await page.getByRole('heading',{name:'Assignment',exact:true}).waitFor();
  assert.ok(page.url().endsWith('/projects/legend-ots/assignment'));
  assert.ok(mock.requests.includes('/api/auth/login'));
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('nbdt_poc_session_v047')),null);
  await page.locator('[aria-label="Corporate account"]').waitFor();
  console.log('PASS successful server session returns to original deep link as corporate viewer');

  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Sign in to NBDT',exact:true}).waitFor();
  assert.equal(await page.locator('input[autocomplete="username"]').count(),1);
  assert.equal(await page.locator('input[autocomplete="current-password"]').count(),1);
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.reload();
  await page.getByRole('heading',{name:'Assignment',exact:true}).waitFor();
  console.log('PASS existing admin login and authenticated refresh remain available');

  mock.setSignedIn(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.getByRole('button',{name:'Sign in with corporate SSO',exact:true}).waitFor();
  assert.equal(await page.locator('.nb-app-root').count(),0);
  await page.getByRole('alert').filter({hasText:'session has ended'}).waitFor();
  console.log('PASS an ended server session unmounts the workspace');

  mock.setSignedIn(true);mock.setExpiry(Date.now()-1000);
  await page.reload();
  await page.getByRole('alert').filter({hasText:'expired or could not be verified'}).waitFor();
  assert.equal(await page.locator('.nb-app-root').count(),0);
  console.log('PASS expired server response fails closed');

  mock.setExpiry(null);mock.setAvailable(false);
  await page.reload();
  await page.getByRole('alert').filter({hasText:'not configured'}).waitFor();
  assert.equal(await page.locator('.nb-app-root').count(),0);
  mock.setAvailable(true);mock.setHtml(true);
  await page.reload();
  await page.getByRole('alert').filter({hasText:'unavailable on this deployment'}).waitFor();
  console.log('PASS missing configuration and SPA-misrouted API cannot grant entry');

  mock.setHtml(false);mock.setSignedIn(true);
  await page.goto(origin+'/projects/legend-ots/assignment');
  await page.getByRole('heading',{name:'Assignment',exact:true}).waitFor();
  const databases=await page.evaluate(async()=>(await indexedDB.databases()).map(item=>item.name));
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByRole('button',{name:'Sign in with corporate SSO',exact:true}).waitFor();
  assert.ok(page.url().endsWith('/signin'));
  assert.ok(mock.requests.includes('/api/auth/logout'));
  assert.deepEqual(await page.evaluate(async()=>(await indexedDB.databases()).map(item=>item.name)),databases);
  console.log('PASS app sign-out returns to welcome and retains local project data');

  await page.goto(origin+'/signin?auth_error=access_denied');
  await page.getByRole('alert').filter({hasText:'cancelled or your account does not have access'}).waitFor();
  assert.ok(!page.url().includes('auth_error'));
  for(const viewport of [{width:390,height:844},{width:3440,height:1440}]){
   await page.setViewportSize(viewport);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS friendly provider errors, responsive welcome and no page exceptions');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});

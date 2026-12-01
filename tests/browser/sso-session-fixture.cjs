// Test-only HTTP fixture. Never imported by the application or its API handlers.
// It verifies the browser gate; signed OIDC token verification is tested separately.
exports.mockCorporateSession=async(context,{signedIn=false}={})=>{
  let authenticated=signedIn,available=true,expiresAt=null,html=false;
  const requests=[];
  const user={id:'test-corporate-employee',tenantId:'test-tenant',name:'Test Corporate User',username:'employee@example.test',email:'employee@example.test',role:'viewer'};
  await context.route('**/api/auth/**',async route=>{
    const url=new URL(route.request().url());requests.push(url.pathname);
    if(url.pathname==='/api/auth/session'){
      if(html){await route.fulfill({status:200,contentType:'text/html',body:'<html>Misrouted API</html>'});return;}
      await route.fulfill({status:available?200:503,contentType:'application/json',body:JSON.stringify(!available?{error:'configuration'}:authenticated?{authenticated:true,user,expiresAt:expiresAt??Date.now()+3600000}:{authenticated:false,user:null})});
    }else if(url.pathname==='/api/auth/workspace'){
      const action=url.searchParams.get('action');
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(action==='identity'?{user:{...user,enabled:true},storageMode:'preview'}:{records:[]})});
    }else if(url.pathname==='/api/auth/login'){
      authenticated=true;
      const target=url.searchParams.get('returnTo')||'/';
      await route.fulfill({status:303,headers:{Location:target}});
    }else if(url.pathname==='/api/auth/logout'){
      authenticated=false;
      await route.fulfill({status:200,contentType:'application/json',body:'{"signedOut":true}'});
    }else await route.continue();
  });
  return {requests,user,setSignedIn:value=>{authenticated=value;},setAvailable:value=>{available=value;},setExpiry:value=>{expiresAt=value;},setHtml:value=>{html=value;}};
};

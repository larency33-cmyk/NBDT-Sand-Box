// If the hosting filesystem serves the SPA before a root query rewrite,
// pass the exact OAuth response to the same-origin server callback instead.
// This function does not authenticate, redeem codes, or create a session.
export function rootCallbackTarget(href){
 const url=new URL(href);
 if(url.pathname!=='/'&&url.pathname!=='/index.html')return null;
 if(!url.searchParams.has('code')&&!url.searchParams.has('error'))return null;
 return '/api/auth/callback'+url.search;
}
export function cleanLoginTarget(href){
 const url=new URL(href);
 for(const key of ['code','state','error','error_description','error_uri','session_state','auth_error'])url.searchParams.delete(key);
 return url.pathname+url.search+url.hash;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {rootCallbackTarget,cleanLoginTarget} from '../src/sso-callback-route.mjs';
import {corporateLoginPath} from '../src/corporate-session.mjs';
const origin='https://hub.example';
test('root callback passes original encoded response to server without modification',()=>{
 const query='?code=opaque%2Babc%2Fdef%3D&state=state_123&session_state=x';
 assert.equal(rootCallbackTarget(origin+'/'+query+'#ignored'),'/api/auth/callback'+query);
 assert.equal(rootCallbackTarget(origin+'/index.html'+query),'/api/auth/callback'+query);
 assert.equal(rootCallbackTarget(origin+'/?error=access_denied&error_description=No%20access&state=s'),'/api/auth/callback?error=access_denied&error_description=No%20access&state=s');
});
test('normal root, signin and API routes never trigger callback forwarding',()=>{
 for(const route of ['/','/?week=4','/signin?auth_error=access_denied','/api/auth/callback?code=x&state=y','/projects/ship/systems?code=asset'])assert.equal(rootCallbackTarget(origin+route),null);
});
test('retry does not include old OAuth response in login returnTo',()=>{
 assert.equal(cleanLoginTarget(origin+'/?code=old&state=secret&session_state=old&week=3#view'),'/?week=3#view');
 const link=new URL(corporateLoginPath(origin+'/?code=old&state=old'),origin);
 assert.equal(link.searchParams.get('returnTo'),'/');
});

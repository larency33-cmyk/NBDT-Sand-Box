import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=readFileSync(new URL('../index.tsx',import.meta.url),'utf8');
const component=readFileSync(new URL('../src/access-control-v047.tsx',import.meta.url),'utf8');
test('workspace no longer imports or invokes local POC authentication',()=>{
 assert.match(root,/useCorporateAccess/);
 assert.match(root,/<PermissionNotice/);
 assert.match(root,/<AdminConsole/);
 assert.doesNotMatch(root,/usePocAccess|LoginModal|access\.login|access\.logout/);
 assert.doesNotMatch(component,/poc-auth|currentPocUser|loginPoc|type="password"/);
});
test('only super admin can access User Management',()=>{
 assert.match(root,/isSuperAdmin && <button[^>]+onClick=/);
 assert.match(root,/activeTab==='administration' && \(isSuperAdmin&&access.user/);
 assert.match(component,/user\?\.role!=='super_admin'/);
});

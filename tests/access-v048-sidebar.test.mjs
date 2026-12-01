import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=readFileSync(new URL('../index.tsx',import.meta.url),'utf8');
const component=readFileSync(new URL('../src/access-control-v047.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../nbdt-access-v048.css',import.meta.url),'utf8');
test('role indicator rendered exactly once inside sidebar footer, not on page',()=>{
  assert.equal((root.match(/<AccessChip\b/g)||[]).length,1);
  const footer=root.indexOf('className="nb48-sidebar-bottom');
  const account=root.indexOf('<AccessChip');
  const collapse=root.indexOf('onClick={() => setIsSidebarExpanded(!isSidebarExpanded)}');
  const closingAside=root.indexOf('</aside>',footer);
  const openingMain=root.indexOf('<main className=',closingAside);
  assert.ok(footer>0 && footer<account && account<collapse && collapse<closingAside && closingAside<openingMain);
});
test('profile is informational in expanded and collapsed layout',()=>{
 const profile=component.slice(component.indexOf('export function AccessChip'),component.indexOf('export function PermissionNotice'));
 assert.match(profile,/UserRound/);
 assert.match(profile,/identity\?\.email/);
 assert.doesNotMatch(profile,/<button|Sign in|Sign out|onLogin|onLogout/);
 assert.doesNotMatch(root,/onLogin=\{openLogin\}|onLogout=\{/);
 assert.match(css,/nb131-profile/);
});

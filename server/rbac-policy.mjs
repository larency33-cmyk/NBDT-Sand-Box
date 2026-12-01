// Cookie role 'viewer' represents identity only. Database viewer is displayed as Guest.
export const roles=['viewer','admin','super_admin'];
export const assignableRoles=['viewer','admin'];
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const canManage=u=>u?.enabled===true&&u.role==='super_admin';
export const canEdit=u=>u?.enabled===true&&['admin','super_admin'].includes(u.role);
export function recordKind(key){
 if(key==='nbdt_projects_list')return 'projects';
 if(key==='nbdt_user_projects'||key==='nbdt_assignment_roster_v052')return 'directory';
 if(/^nbdt_project_[a-z0-9][a-z0-9_-]{0,100}$/i.test(key))return 'project';
 return null;
}
export function allowedRecordWrite(actor,key,old,next){
 const kind=recordKind(key);
 if(!canEdit(actor)||!kind||!next||typeof next!=='object')return false;
 if(kind==='projects')return Array.isArray(next)&&next.length>0&&next.every(p=>p&&typeof p.id==='string'&&recordKind('nbdt_project_'+p.id)==='project'&&typeof p.name==='string')&&new Set(next.map(p=>p.id)).size===next.length;
 if(kind==='directory')return !Array.isArray(next);
 return !Array.isArray(next)&&next.id===key.slice('nbdt_project_'.length)&&['systems','tasks','members','issues'].every(k=>Array.isArray(next[k]));
}
export function ownerIdentity(user,settings,env){
 const oid=String(user?.objectId||'').trim().toLowerCase();
 const owner=String(env.NBDT_SUPER_ADMIN_OID||'').trim().toLowerCase();
 return uuid.test(oid)&&uuid.test(owner)&&oid===owner&&user.tenantId===settings.tenantId&&user.id.toLowerCase()===settings.tenantId+':'+oid;
}

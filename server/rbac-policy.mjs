import {isDeepStrictEqual as equal} from 'node:util';
export const roles=['viewer','editor','admin','super_admin'];
export const assignableRoles=roles.slice(0,3);
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const canManage=u=>u?.enabled===true&&u.role==='super_admin';
export const canEdit=u=>u?.enabled===true&&['editor','admin','super_admin'].includes(u.role);
const admin=u=>u?.enabled===true&&['admin','super_admin'].includes(u.role);
const omit=(o,keys)=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>!keys.includes(k)));
export function recordKind(key){
 if(key==='nbdt_projects_list')return 'projects';
 if(key==='nbdt_user_projects'||key==='nbdt_assignment_roster_v052')return 'directory';
 if(/^nbdt_project_[a-z0-9][a-z0-9_-]{0,100}$/i.test(key))return 'project';
 return null;
}
function sameItems(a=[],b=[],check){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
 const map=new Map(b.map(x=>[x?.id,x]));return map.size===b.length&&new Set(a.map(x=>x?.id)).size===a.length&&a.every(x=>typeof x?.id==='string'&&map.has(x.id)&&check(x,map.get(x.id)));
}
function checklist(a,b){
 if(equal(a,b))return true;
 if(!a||!b||!equal(Object.keys(a).sort(),Object.keys(b).sort()))return false;
 return Object.keys(a).every(k=>sameItems(a[k],b[k],(x,y)=>equal(omit(x,['completed']),omit(y,['completed']))&&typeof y.completed==='boolean'));
}
function system(a,b){
 const fields=['status','guideReview','checkSheetData','deviceRuns','endpointProfiles'];
 if(!equal(omit(a,fields),omit(b,fields)))return false;
 if(a.status!==b.status&&!['Active','Limited','Pilot','Legacy'].includes(b.status))return false;
 if(!checklist(a.checkSheetData,b.checkSheetData))return false;
 if(!equal(a.deviceRuns,b.deviceRuns)&&!sameItems(a.deviceRuns,b.deviceRuns,(x,y)=>equal(omit(x,['checks','results','accepted','updatedAt']),omit(y,['checks','results','accepted','updatedAt']))))return false;
 return equal(a.endpointProfiles,b.endpointProfiles)||sameItems(a.endpointProfiles,b.endpointProfiles,(x,y)=>equal(omit(x,['guideReview']),omit(y,['guideReview'])));
}
export function allowedRecordWrite(actor,key,old,next){
 const kind=recordKind(key);
 if(!canEdit(actor)||!kind||!next||typeof next!=='object')return false;
 if(kind==='projects')return canManage(actor)&&Array.isArray(next);
 if(kind==='directory')return admin(actor);
 if(next.id!==key.slice(13)||!['systems','tasks','members','issues'].every(k=>Array.isArray(next[k])))return false;
 if(!old)return canManage(actor);
 if(!canManage(actor)&&['name','startDate','timezone'].some(k=>!equal(old[k],next[k])))return false;
 if(admin(actor))return true;
 const allowed=['tasks','assignmentTasks','trackerMembers','trackerNotOnSite','trackerMemberOrder','trackerWeekPresence','trackerPresence','trackerTeam','trackerPresenceByWeek','systems','version','updatedAt','activityLog'];
 return equal(omit(old,allowed),omit(next,allowed))&&sameItems(old.systems,next.systems,system);
}

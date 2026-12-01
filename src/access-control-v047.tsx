import React,{useEffect,useState} from 'react';
import {UserRound,ShieldCheck,Users,Lock,RefreshCw,Search,CheckCircle2} from 'lucide-react';
import {getCorporateUser} from './corporate-session.mjs';
import {workspaceApi} from './demo-store.mjs';
export type AccessUser={id:string;username:string;name:string;email?:string;role:'viewer'|'admin'|'super_admin';enabled:boolean;createdAt:string;lastLoginAt:string|null;storageMode?:string};
const labels:Record<string,string>={super_admin:'Super Admin',admin:'Admin',viewer:'Guest'};
export function useCorporateAccess(){
 const [user,setUser]=useState<AccessUser|null>(()=>getCorporateUser());
 useEffect(()=>{const refresh=()=>setUser(getCorporateUser());window.addEventListener('nbdt-role',refresh);return()=>window.removeEventListener('nbdt-role',refresh);},[]);
 const [showLogin,setShowLogin]=useState(false);
 return {user,showLogin,setShowLogin,refresh:()=>setUser(getCorporateUser())};
}
export function AccessChip({user,expanded}: {user:AccessUser|null;expanded:boolean}){
 const identity=user||getCorporateUser(),email=identity?.email||identity?.username||'',name=identity?.name||'Corporate account';
 return <section className={'nb48-account nb131-profile '+(!expanded?'nb48-account-collapsed':'')} aria-label="Corporate account" title={name+' — '+email}>
  <div className="nb48-account-identity"><span className="nb131-avatar" aria-hidden="true"><UserRound size={20}/></span>{expanded&&<span className="nb48-account-details"><strong title={name}>{name}</strong><small title={email}>{email}</small></span>}</div>
 </section>;
}
export function PermissionNotice({onClose}:any){
 const preview=getCorporateUser()?.storageMode==='preview';
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[onClose]);
 return <div className="nb47-modal-scrim" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="nb47-login-card" role="dialog" aria-modal="true" aria-labelledby="nb131-permission"><Lock size={24}/><h2 id="nb131-permission">Administrator permission required</h2><p>{preview?'Shared corporate storage is not configured. This sandbox is read-only.':'Your corporate account has read-only access. Ask the NBDT Super Admin to assign the Admin role.'}</p><button className="nb47-submit" onClick={onClose}>Close</button></section></div>;
}
export function AdminConsole({user}: {user:AccessUser}){
 const [list,setList]=useState<AccessUser[]>([]),[audit,setAudit]=useState<any[]>([]),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false);
 const reload=async()=>{setBusy(true);setError('');try{const [u,a]=await Promise.all([workspaceApi('users'),workspaceApi('audit')]);setList(u.users);setAudit(a.audit);}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 useEffect(()=>{void reload();},[]);
 const update=async(item:AccessUser,role:string)=>{if(busy||role===item.role)return;if(!confirm('Set '+item.name+' to '+labels[role]+'?'))return;setBusy(true);setError('');setSuccess('');try{const r=await workspaceApi('user.update',{id:item.id,role,enabled:true});setList(old=>old.map(u=>u.id===item.id?r.user:u));await reload();setSuccess(item.name+' is now '+labels[role]+'.');}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 if(user?.role!=='super_admin')return null;
 const filtered=list.filter(x=>(filter==='all'||x.role===filter)&&(x.name+' '+x.username+' '+(x.email||'')).toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>a.role==='super_admin'?-1:b.role==='super_admin'?1:a.name.localeCompare(b.name));
 return <section className="nb47-admin-console nb131-users" style={{overflow:'auto'}}><header className="nb47-console-header"><div><div className="nb47-console-eyebrow">CORPORATE ACCESS · MICROSOFT ENTRA ID</div><h1>User Management</h1><p>Manage permissions for employees who have signed in with corporate SSO.</p></div><button className="nb47-add-admin" disabled={busy} onClick={()=>void reload()}><RefreshCw size={17}/> Refresh</button></header>
 <div className="nb47-console-kpis"><div><span className="nb47-kpi-icon"><Users size={20}/></span><small>Total users</small><strong>{list.length}</strong></div><div><span className="nb47-kpi-icon"><UserRound size={20}/></span><small>Guests</small><strong>{list.filter(x=>x.role==='viewer').length}</strong></div><div><span className="nb47-kpi-icon"><ShieldCheck size={20}/></span><small>Admins</small><strong>{list.filter(x=>x.role==='admin').length}</strong></div></div>
 <div className="nb131-role-guide"><div><strong>Guest</strong><span>View all site records</span></div><div><strong>Admin</strong><span>Edit all site records, not accounts</span></div><div><strong>Super Admin</strong><span>Full access · protected owner</span></div></div>
 {error&&<p role="alert" className="nb131-error">{error}</p>}{success&&<p role="status" className="nb131-success"><CheckCircle2 size={16}/>{success}</p>}
 <div className="nb47-console-panel"><div className="nb47-panel-heading nb131-users-heading"><div><h2>Corporate users</h2><p>New accounts are automatically registered as Guest.</p></div><div className="nb131-user-filters"><label><Search size={16}/><input aria-label="Search users" placeholder="Search name or email" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Filter by role" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All roles</option><option value="viewer">Guest</option><option value="admin">Admin</option><option value="super_admin">Super Admin</option></select></div></div>
 <div className="nb47-accounts-scroll"><table><thead><tr><th>Account</th><th>Role</th><th>First login</th><th>Last login</th><th>Permissions</th></tr></thead><tbody>{filtered.map(x=><tr key={x.id}><td><div className="nb131-user-identity"><span className="nb131-table-avatar"><UserRound size={18}/></span><span><strong>{x.name}{x.id===user.id?' (You)':''}</strong><small>{x.email||x.username}</small></span></div></td><td>{x.role==='super_admin'?<span className="nb47-role-tag nb47-role-super"><Lock size={12}/> Super Admin</span>:<select className={'nb131-role-select nb131-role-'+x.role} aria-label={'Role for '+x.username} value={x.role} disabled={busy} onChange={e=>void update(x,e.target.value)}><option value="viewer">Guest</option><option value="admin">Admin</option></select>}</td><td>{x.createdAt?new Date(x.createdAt).toLocaleDateString('en-GB'):'—'}</td><td>{x.lastLoginAt?new Date(x.lastLoginAt).toLocaleString('en-GB'):'—'}</td><td>{x.role==='super_admin'?'Protected owner':x.role==='admin'?'Read & edit':'Read only'}</td></tr>)}</tbody></table>{!filtered.length&&<p className="nb131-empty">{busy?'Loading corporate users…':'No matching users.'}</p>}</div></div>
 <div className="nb47-console-panel"><div className="nb47-panel-heading"><div><h2>Audit Log</h2><p>Latest 100 server-recorded events.</p></div></div><div className="nb47-accounts-scroll"><table><thead><tr><th>Date</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>{audit.map(x=><tr key={x.id}><td>{new Date(x.at).toLocaleString('en-GB')}</td><td>{x.actor}</td><td>{x.action}</td><td>{x.target}</td></tr>)}</tbody></table></div></div>
 </section>;
}

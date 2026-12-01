import React,{useEffect,useState} from 'react';
import {ShieldCheck,Users,LogOut,Lock,RefreshCw} from 'lucide-react';
import {getCorporateUser,signOutCorporate} from './corporate-session.mjs';
import {workspaceApi} from './demo-store.mjs';
export type AccessUser={id:string;username:string;name:string;role:'viewer'|'editor'|'admin'|'super_admin';enabled:boolean;createdAt:string;lastLoginAt:string|null};
const labels:Record<string,string>={super_admin:'Super Admin',admin:'Admin',editor:'Editor',viewer:'Viewer'};
export function usePocAccess(){
 const [identity,setIdentity]=useState<AccessUser|null>(()=>getCorporateUser());
 useEffect(()=>{const refresh=()=>setIdentity(getCorporateUser());window.addEventListener('nbdt-role',refresh);return()=>window.removeEventListener('nbdt-role',refresh);},[]);
 const [showLogin,setShowLogin]=useState(false);
 // Legacy workspace uses presence of access.user as edit flag. Viewer is null here;
 // all corporate identities still appear in the account chip. Server policy is authoritative.
 const user=identity?.role==='viewer'?null:identity;
 return {user,loading:false,showLogin,setShowLogin,refresh:()=>setIdentity(getCorporateUser()),logout:()=>{void signOutCorporate().catch(e=>alert(e.message));},login:async(_u:string,_p:string)=>{throw Error('Use corporate SSO only.');}};
}
export function AccessChip({user,expanded,onLogout,onManage}:any){
 const identity=user||getCorporateUser();
 return <section className={'nb48-account '+(!expanded?'nb48-account-collapsed':'')} aria-label="Corporate account">
 {expanded?<><div className="nb48-account-eyebrow">CORPORATE ACCOUNT</div><div className="nb48-account-identity"><span className="nb47-role-icon nb47-role-icon-active"><ShieldCheck size={18}/></span><span className="nb48-account-details"><strong>{identity?.name}</strong><small>{labels[identity?.role]||'Viewer'}</small></span></div>{identity?.role==='super_admin'&&<button className="nb48-account-action" onClick={onManage}><Users size={15}/> User Management</button>}<button className="nb48-account-action nb48-signout" onClick={onLogout}><LogOut size={15}/> Sign out</button></>:<><button className="nb48-avatar-button" title={labels[identity?.role]||'Viewer'} onClick={identity?.role==='super_admin'?onManage:undefined}><ShieldCheck size={20}/></button><button className="nb48-account-action" title="Sign out" onClick={onLogout}><LogOut size={16}/></button></>}
 </section>;
}
export function LoginModal({onClose}:any){return <div className="nb47-modal-scrim"><section className="nb47-login-card" role="dialog" aria-modal="true"><Lock size={24}/><h2>Permission required</h2><p>Your corporate account does not have permission for this action. Contact your NBDT Super Admin.</p><button className="nb47-submit" onClick={onClose}>Close</button></section></div>;}
export function AdminConsole({user}:any){
 const [list,setList]=useState<AccessUser[]>([]),[audit,setAudit]=useState<any[]>([]),[search,setSearch]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const reload=async()=>{setBusy(true);setError('');try{const [u,a]=await Promise.all([workspaceApi('users'),workspaceApi('audit')]);setList(u.users);setAudit(a.audit);}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 useEffect(()=>{void reload();},[]);
 const update=async(item:AccessUser,role:string,enabled:boolean)=>{if(busy)return;if(!confirm('Change access for '+item.username+'?'))return;setBusy(true);setError('');try{const r=await workspaceApi('user.update',{id:item.id,role,enabled});setList(old=>old.map(u=>u.id===item.id?r.user:u));await reload();}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 if(user?.role!=='super_admin')return null;
 return <section className="nb47-admin-console" style={{overflow:'auto'}}><header className="nb47-console-header"><div><div className="nb47-console-eyebrow">CORPORATE ACCESS · MICROSOFT ENTRA ID</div><h1>User Management</h1><p>Manage internal permissions for corporate accounts.</p></div><button className="nb47-add-admin" disabled={busy} onClick={()=>void reload()}><RefreshCw size={17}/> Refresh</button></header>
 <div className="nb47-console-kpis"><div><small>Total users</small><strong>{list.length}</strong></div><div><small>Active users</small><strong>{list.filter(x=>x.enabled).length}</strong></div><div><small>Administrators</small><strong>{list.filter(x=>x.enabled&&['admin','super_admin'].includes(x.role)).length}</strong></div></div>
 {error&&<p role="alert" style={{color:'#a61b1b'}}>{error}</p>}
 <div className="nb47-console-panel"><div className="nb47-panel-heading"><div><h2>People & access</h2><p>New corporate accounts start as Viewer. The owner is protected.</p></div><input aria-label="Search users" placeholder="Search users..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <div className="nb47-accounts-scroll"><table><thead><tr><th>Account</th><th>Role</th><th>Status</th><th>Last login</th><th>Actions</th></tr></thead><tbody>{list.filter(x=>(x.name+' '+x.username).toLowerCase().includes(search.toLowerCase())).map(x=><tr key={x.id}><td><strong>{x.name}</strong><small>{x.username}</small></td><td>{x.role==='super_admin'?<span className="nb47-role-tag nb47-role-super">Super Admin</span>:<select aria-label={'Role for '+x.username} value={x.role} disabled={busy} onChange={e=>void update(x,e.target.value,x.enabled)}>{['viewer','editor','admin'].map(r=><option key={r} value={r}>{labels[r]}</option>)}</select>}</td><td>{x.enabled?'Active':'Suspended'}</td><td>{x.lastLoginAt?new Date(x.lastLoginAt).toLocaleString('en-GB'):'—'}</td><td>{x.role==='super_admin'?<span><Lock size={14}/> Protected</span>:<button disabled={busy} onClick={()=>void update(x,x.role,!x.enabled)}>{x.enabled?'Suspend':'Restore'}</button>}</td></tr>)}</tbody></table></div></div>
 <div className="nb47-console-panel"><div className="nb47-panel-heading"><div><h2>Audit Log</h2><p>Latest 100 server-recorded events.</p></div></div><div className="nb47-accounts-scroll"><table><thead><tr><th>Date</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>{audit.map(x=><tr key={x.id}><td>{new Date(x.at).toLocaleString('en-GB')}</td><td>{x.actor}</td><td>{x.action}</td><td>{x.target}</td></tr>)}</tbody></table></div></div>
 </section>;
}

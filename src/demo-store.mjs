// The existing workspace storage interface now uses shared, server-authorized records.
import {getCorporateUser} from './corporate-session.mjs';
export async function workspaceApi(action,data){
 const opts={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
 if(data!==undefined){opts.method='POST';opts.headers['Content-Type']='application/json';opts.headers['X-NBDT-CSRF']='1';opts.body=JSON.stringify({action,...data});}
 const res=await fetch('/api/auth/workspace?action='+encodeURIComponent(action),opts);
 let json;try{json=await res.json();}catch{throw Error('Corporate storage is unavailable.');}
 if(!res.ok)throw Error(json.error||'Request failed.');
 return json;
}
let memory=new Map(),versions=new Map(),queue=Promise.resolve(),generation=0;
const notice=(state,message)=>window.dispatchEvent(new CustomEvent('nbdt-store',{detail:{state,message}}));
export async function initDemoStore(){
 const {records}=await workspaceApi('records');
 generation++;memory=new Map(records.map(r=>[r.key,r.value]));versions=new Map(records.map(r=>[r.key,r.version]));return true;
}
export function commitRecord(key,value){
 const currentGeneration=generation,actor=getCorporateUser()?.id;
 const operation=async()=>{
  if(generation!==currentGeneration||actor!==getCorporateUser()?.id)throw Error('Account changed. Reload before saving.');
  if(memory.get(key)===value)return true;
  try{
   const result=await workspaceApi('record.write',{key,value,version:versions.get(key)||0});
   if(generation!==currentGeneration||actor!==getCorporateUser()?.id)throw Error('Account changed. Reload before saving.');
   memory.set(key,value);versions.set(key,result.version);notice('saved','Saved to shared corporate storage');return true;
  }catch(e){notice('error',e.message);throw e;}
 };
 const result=queue.then(operation);queue=result.catch(()=>{});return result;
}
const personalKey='nbdt_last_project_id';
const personalStorageKey=()=>personalKey+':'+getCorporateUser()?.id;
export const demoStorage={
 getItem:key=>{if(key===personalKey){try{return sessionStorage.getItem(personalStorageKey());}catch{return null;}}return memory.get(key)??null;},
 setItem:(key,value)=>{
  if(key===personalKey){try{sessionStorage.setItem(personalStorageKey(),value);}catch{}return;}
  const role=getCorporateUser()?.role;
  if(key==='nbdt_projects_list'&&role!=='super_admin'||key==='nbdt_user_projects'&&!['admin','super_admin'].includes(role))return;
  if(!memory.has(key))return; // No automatic promotion of bundled demo defaults.
  void commitRecord(key,value).catch(()=>{});
 }
};
export async function auditLog(){return (await workspaceApi('audit')).audit;}
export async function reloadRecord(key){
 const {records}=await workspaceApi('records'),r=records.find(x=>x.key===key);
 if(r){memory.set(key,r.value);versions.set(key,r.version);return r.value;}return null;
}
export async function importLegacyStorage(){throw Error('Local migration is disabled. Use the reviewed corporate migration process.');}

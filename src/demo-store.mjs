// Shared records are authoritative. In explicitly unconfigured preview only,
// existing browser records remain readable; no local administrator or writes.
import {getCorporateUser} from './corporate-session.mjs';
import * as legacy from './legacy-demo-store.mjs';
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
const preview=()=>getCorporateUser()?.storageMode==='preview';
const writable=()=>!preview()&&['admin','super_admin'].includes(getCorporateUser()?.role);
export async function initDemoStore(){
 generation++;memory=new Map();versions=new Map();
 if(preview()){await legacy.initDemoStore();return true;}
 const {records}=await workspaceApi('records');
 memory=new Map(records.map(r=>[r.key,r.value]));versions=new Map(records.map(r=>[r.key,r.version]));return true;
}
export function commitRecords(records){
 const currentGeneration=generation,actor=getCorporateUser()?.id;
 const operation=async()=>{
  if(!writable())throw Error('Administrator permission and shared storage required.');
  if(generation!==currentGeneration||actor!==getCorporateUser()?.id)throw Error('Account changed. Reload before saving.');
  const entries=records.filter(r=>memory.get(r.key)!==r.value).map(r=>({...r,version:versions.get(r.key)||0}));
  if(!entries.length)return true;
  try{
   const result=await workspaceApi('record.write',{entries});
   if(generation!==currentGeneration||actor!==getCorporateUser()?.id)throw Error('Account changed. Reload before saving.');
   for(const e of entries){memory.set(e.key,e.value);versions.set(e.key,result.versions[e.key]);}
   notice('saved','Saved to shared corporate storage');return true;
  }catch(e){notice('error',e.message);throw e;}
 };
 const result=queue.then(operation);queue=result.catch(()=>{});return result;
}
export const commitRecord=(key,value)=>commitRecords([{key,value}]);
const personalKey='nbdt_last_project_id';
const personalStorageKey=()=>personalKey+':'+getCorporateUser()?.id;
export const demoStorage={
 getItem:key=>{if(key===personalKey){try{return sessionStorage.getItem(personalStorageKey())||(preview()?legacy.demoStorage.getItem(key):null);}catch{return null;}}return preview()?legacy.demoStorage.getItem(key):memory.get(key)??null;},
 setItem:(key,value)=>{
  if(key===personalKey){try{sessionStorage.setItem(personalStorageKey(),value);}catch{}return;}
  if(!writable()||!memory.has(key))return;
  void commitRecord(key,value).catch(()=>{});
 }
};
export async function auditLog(){return (await workspaceApi('audit')).audit;}
export async function reloadRecord(key){
 if(preview())return legacy.demoStorage.getItem(key);
 const {records}=await workspaceApi('records'),r=records.find(x=>x.key===key);
 if(r){memory.set(key,r.value);versions.set(key,r.version);return r.value;}return null;
}
export async function importLegacyStorage(){throw Error('Local migration is disabled. Use the reviewed corporate migration process.');}

export function downloadLocalProjectBackup(){
 if(!preview())throw Error('Local backup is only available before shared storage activation.');
 const records=legacy.readLegacyProjectRecords();
 const blob=new Blob([JSON.stringify({format:'nbdt-local-project-records-v1',exportedAt:new Date().toISOString(),records},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='NBDT-local-project-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

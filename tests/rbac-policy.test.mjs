import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedRecordWrite,canManage} from '../server/rbac-policy.mjs';
const actor=(role,enabled=true)=>({role,enabled});
const key='nbdt_project_ship';
const base={id:'ship',name:'Ship',startDate:'2026-01-05',systems:[{id:'one',name:'System',description:'Original',checkSheetData:{configuration:[{id:'c',label:'Check',completed:false}]}}],tasks:[],members:[],issues:[]};
test('only active super admin manages accounts',()=>{for(const r of ['viewer','editor','admin'])assert.equal(canManage(actor(r)),false);assert.equal(canManage(actor('super_admin')),true);assert.equal(canManage(actor('super_admin',false)),false);});
test('viewer and suspended roles cannot write',()=>{for(const a of [actor('viewer'),actor('admin',false)])assert.equal(allowedRecordWrite(a,key,base,base),false);});
test('editor can update checks and tracker but cannot edit definitions',()=>{
 const next=structuredClone(base);next.systems[0].checkSheetData.configuration[0].completed=true;next.tasks.push({id:'task',status:'Completed'});
 assert.equal(allowedRecordWrite(actor('editor'),key,base,next),true);
 next.systems[0].description='Unauthorized';assert.equal(allowedRecordWrite(actor('editor'),key,base,next),false);
 assert.equal(allowedRecordWrite(actor('editor'),key,base,{...base,systems:[]}),false);
 assert.equal(allowedRecordWrite(actor('editor'),key,base,{...base,startDate:'2026-01-06'}),false);
});
test('admin can change systems, only owner initializes projects',()=>{assert.equal(allowedRecordWrite(actor('admin'),key,base,{...base,systems:[]}),true);assert.equal(allowedRecordWrite(actor('admin'),key,null,base),false);assert.equal(allowedRecordWrite(actor('super_admin'),key,null,base),true);});

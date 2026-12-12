import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Run,route} from '../src/run.js'
test('dispatches must arrive in sequence before the deadline',()=>{
 const r=new Run()
 r.advance(1,0,0)
 assert.equal(r.step,0)
 for(const [x,z] of route){
 for(let i=0;i<1000 && Math.hypot(x-r.x,z-r.z)>1.5;i++){
 const d=Math.hypot(x-r.x,z-r.z)
 r.advance(1/60,(x-r.x)/d,(z-r.z)/d)
 }
 }
 assert.equal(r.status,'Delivered')
 r.advance(90,1,0)
 assert.equal(r.status,'Delivered')
})
test('missed deadline ends run',()=>{const r=new Run();r.advance(100,0,0);assert.equal(r.status,'Time expired')})
test('the runner cannot walk through a wreck',()=>{
 const r=new Run()
 r.x=25;r.z=-35
 for(let i=0;i<110;i++)r.advance(1/60,0,-1)
 assert.ok(r.z>=-39)
})
test('delivery can finish outside the bunker facade',()=>{
 const r=new Run()
 r.step=3;r.x=0;r.z=-92
 r.advance(1/60,0,0)
 assert.equal(r.status,'Delivered')
})

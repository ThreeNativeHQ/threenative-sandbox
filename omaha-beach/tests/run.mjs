import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Run,route} from '../src/run.js'
test('dispatches must arrive in sequence before the deadline',()=>{
 const r=new Run()
 r.advance(1,0,0)
 assert.equal(r.step,0)
 for(const [x,z] of route){
 for(let i=0;i<1000 && Math.hypot(x-r.x,z-r.z)>2;i++){
 const d=Math.hypot(x-r.x,z-r.z)
 r.advance(1/60,(x-r.x)/d,(z-r.z)/d)
 }
 }
 assert.equal(r.status,'Delivered')
 r.advance(90,1,0)
 assert.equal(r.status,'Delivered')
})
test('missed deadline ends run',()=>{const r=new Run();r.advance(100,0,0);assert.equal(r.status,'Time expired')})

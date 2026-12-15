import test from 'node:test'
import assert from 'node:assert/strict'
import {cabinState,pinStrike,seatLoad} from '../src/cabin.js'

test('pressure display follows the window, not frame count',()=>{
  const x=[0,.42,.90,.97,.985,1]
  assert.deepEqual(x.map(t=>cabinState(t)),['Open','Sealing','Pressurizing','Pressurizing','Secure','Secure'])
  assert.deepEqual(x.reverse().map(t=>cabinState(t,true)),['Secure','Secure','Venting','Venting','Opening','Open'])
  assert.equal(seatLoad(.4),0)
  assert.ok(seatLoad(.94)>.9999)
  assert.equal(seatLoad(1),0)
})
test('pins seat and release once each even when skipping intermediate poses',()=>{
  const x=[0,.5,.89,.92,1,1,.997,.97,.98,.72,0]
  assert.deepEqual(x.slice(1).map((v,i)=>pinStrike(x[i],v)),[0,0,0,1,0,0,-1,0,0,0])
})

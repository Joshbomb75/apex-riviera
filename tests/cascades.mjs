import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,DirectionalLight} from 'three'
import {applyProfile,profiles,graphicsBudget,activeProfile} from '../src/profile.js'
import {sunCascades} from '../src/cascades.js'
test('Ultra+ keeps the near light stable and releases the far projection on manual overrides',()=>{
  const settings={}
  applyProfile(settings,profiles[8])
  assert.equal(activeProfile(settings).name,'Ultra+')
  const scene=new Scene(),sun=new DirectionalLight(0xffff00,2.7)
  scene.add(sun,sun.target)
  sun.position.set(15,129,-74)
  const cascades=sunCascades(scene,sun)
  const budget=graphicsBudget(settings)
  assert.equal(budget.shadow,4096)
  assert.equal(budget.reflection,1)
  cascades.update(budget)
  const far=scene.getObjectByName('Outer sun cascade')
  assert.equal(far.shadow.mapSize.width,2560)
  assert.equal(far.intensity,sun.intensity)
  assert.ok(far.color.equals(sun.color))
  assert.ok(far.position.clone().normalize().distanceTo(sun.position.clone().normalize())<1e-6)
  sun.target.position.x+=.001
  sun.position.x+=.001
  cascades.update(budget)
  assert.equal(far.target.position.x,0)
  assert.equal(scene.children.length,4)
  settings.shadows=4
  cascades.update(graphicsBudget(settings))
  assert.deepEqual(scene.children,[sun,sun.target])
  settings.shadows=-1
  cascades.update(graphicsBudget(settings))
  cascades.dispose()
  assert.equal(scene.children.length,2)
})

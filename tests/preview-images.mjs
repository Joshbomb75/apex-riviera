import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewImages} from '../src/circuitPreview.js';

function deferred(){
  const pending=[];
  const images=previewImages(key=>new Promise((resolve,reject)=>pending.push({key,resolve,reject})));
  async function finish(i){
    const texture={disposed:0,dispose(){this.disposed++}};
    pending[i].resolve(texture);
    await Promise.resolve();
    return texture;
  }
  return {images,pending,finish};
}

test('Changing opens dry and reuses that view, even during decode',async()=>{
  const {images,pending,finish}=deferred();
  const dry=images.request('summit','changing');
  assert.equal(dry,images.request('summit','dry'));
  assert.deepEqual(pending.map(p=>p.key),['summit-dry']);
  const texture=await finish(0);
  assert.equal(dry.texture,texture);
  images.request('summit','golden');
  assert.equal(texture.disposed,1);
});

test('late lighting, late failure and a previous visit cannot repaint the active scene',async()=>{
  const {images,pending,finish}=deferred();
  images.request('azur','dry');
  images.request('azur','wet');
  const latest=images.request('azur','golden');
  const gold=await finish(2);
  pending[0].reject(Error('offline decode failed'));
  const wet=await finish(1);
  assert.equal(wet.disposed,1);
  assert.equal(latest.texture,gold);
  assert.ok(!latest.failed);
  images.request('orbit','station');
  images.clear();
  assert.equal(gold.disposed,1);
  const again=images.request('orbit','station');
  const old=await finish(3);
  assert.equal(old.disposed,1);
  assert.equal(again.texture,undefined);
  pending[4].reject(Error('bad image'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(again.failed);
  assert.equal(images.request('orbit','station'),again);
  const retry=images.request('orbit','station',true);
  assert.notEqual(retry,again);
  assert.equal(retry.texture,undefined);
  const fresh=await finish(5);
  assert.equal(retry.texture,fresh);
  images.clear();
  assert.equal(fresh.disposed,1);
  assert.notEqual(images.request('orbit','station'),retry);
});

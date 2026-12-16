import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Benchmark,recommend} from '../src/benchmark.js';
import {LapTest} from '../src/flight/lapTest.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.00001,actual+' vs '+expected);

test('warm-up drops incomplete samples, ignores invalid deltas and stops once',()=>{
  const b=new Benchmark();
  for(const dt of [0,-1,NaN,Infinity,1.99,.03])assert.equal(b.update(dt),false);
  assert.equal(b.result().frames,0);
  for(let i=0;i<1200;i++)assert.equal(b.update(1/60),i===1199);
  assert.equal(b.update(1),true);
  const s=b.result();
  assert.equal(s.frames,1200);
  close(s.seconds,20);
  close(s.mean,60);close(s.low,60);
  assert.equal(s.hit60,100);assert.equal(s.slow,0);
  assert.equal(s.hitches,0);
  assert.equal(s.graph.length,20);
  for(const fps of s.graph)close(fps,60);
  assert.equal(s.gpuMs,null);
  assert.match(recommend(s,{},2560,1440),/1440p/);
});

test('frame time percentiles distinguish 1% lows, misses and hitches',()=>{
  const b=new Benchmark();
  b.update(2);
  for(let i=0;i<94;i++)b.update(.017);
  for(let i=0;i<4;i++)b.update(.018);
  b.update(1/30);b.update(.05);
  const s=b.result();
  close(s.p95,18);close(s.p99,1000/30);close(s.worst,50);
  assert.equal(s.hit60,94);assert.equal(s.slow,6);
  assert.equal(s.hitches,1);
  close(s.low,20);
});

test('per-second frame rates reflect a stall crossing multiple boundaries',()=>{
  const b=new Benchmark();
  b.update(2);
  for(let i=0;i<30;i++)b.update(1/60);
  b.update(2);
  for(let i=0;i<60;i++)b.update(1/120);
  const s=b.result();
  close(s.graph[0],30.25);close(s.graph[1],.5);close(s.graph[2],60.25);
  close(s.graph[3],0);
});

test('guidance reflects the measured run, available scale and refresh cap',()=>{
  const mild={frames:1000,mean:50,p95:21,hit60:10,hitches:0};
  assert.match(recommend(mild,{scale:.9}),/80%/);
  assert.match(recommend(mild,{scale:.7,quality:2}),/Medium/);
  assert.match(recommend(mild,{quality:3},3840,2160),/1440p/);
  assert.match(recommend({...mild,gpuSamples:50,gpuMs:8}),/refresh cap/);
  const fast={...mild,mean:90,p95:12,hit60:100};
  assert.match(recommend(fast,{scale:.8}),/90%/);
  assert.match(recommend({...fast,mean:60},{scale:.8}),/On target/);
  assert.match(recommend({...fast,hitches:7}),/stalls/);
});

function mockGL(){
  const ext={TIME_ELAPSED_EXT:5,GPU_DISJOINT_EXT:6};
  return {
    CURRENT_QUERY:7,QUERY_RESULT_AVAILABLE:8,QUERY_RESULT:9,
    ready:false,disjoint:false,lost:false,queries:new Set(),active:null,reads:0,
    getExtension:()=>ext,
    isContextLost(){return this.lost},
    getParameter(){return this.disjoint},
    getQuery(){return this.active},
    createQuery(){const q={};this.queries.add(q);return q},
    deleteQuery(q){this.queries.delete(q)},
    beginQuery(type,q){this.active=q},
    endQuery(){this.active=null},
    getQueryParameter(q,type){
      if(type===this.QUERY_RESULT_AVAILABLE)return this.ready;
      this.reads++;
      return 13_250_000;
    }
  };
}

test('optional GPU timings skip warm-up, never wait, and drop disjoint results',()=>{
  const gl=mockGL(),b=new Benchmark(gl);
  b.beginFrame();b.endFrame();
  assert.equal(gl.queries.size,0);
  b.update(2);
  const render=()=>{b.beginFrame();b.endFrame();b.update(1/60)};
  render();assert.equal(gl.reads,0);
  gl.disjoint=true;gl.ready=true;
  render();assert.equal(gl.reads,0);assert.equal(gl.queries.size,0);
  gl.disjoint=false;
  for(let i=0;i<3;i++)render();
  assert.equal(b.result().gpuMs,13.25);
  assert.equal(b.result().gpuSamples,1);
  gl.ready=false;
  for(let i=0;i<60;i++)render();
  assert.equal(gl.queries.size,6);
  b.dispose();b.dispose();
  assert.equal(gl.queries.size,0);
});

test('GPU timer releases queries on cancellation or context loss and degrades gracefully',()=>{
  for(const lost of [false,true]){
    const gl=mockGL(),b=new Benchmark(gl);
    b.update(2);b.beginFrame();
    assert.ok(gl.active);
    if(lost){b.endFrame();gl.lost=true;b.update(.01)}
    else b.dispose();
    assert.equal(gl.queries.size,0);assert.equal(gl.active,null);
  }
  const b=new Benchmark({getExtension(){throw Error('unavailable')}});
  b.update(2);b.beginFrame();b.endFrame();b.update(.01);
  assert.equal(b.result().gpuMs,null);
  assert.equal(b.result().mean,100);
});

test('Stalls and cancellation release pending GPU queries from every lap sector',()=>{
  const race={player:{s:0},finishTime:null};
  for(const cancel of [false,true]){
    const gl=mockGL(),lap=new LapTest(gl,60,{launch:400,landing:1000,length:2500},['A','B','C','D']);
    race.player.s=0;
    lap.update(2,race);
    for(const s of [0,600,950,1500]){
      race.player.s=s;
      lap.update(.1,race);
      lap.beginFrame(race);
      if(!cancel||s!==1500)lap.endFrame();
    }
    assert.equal(gl.queries.size,4);
    if(cancel)lap.dispose();
    else assert.equal(lap.update(21,race),true);
    assert.equal(gl.queries.size,0);
    assert.equal(gl.active,null);
    assert.ok(lap.sections.every(s=>s.timer.gl===null));
    assert.equal(lap.result(),null);
    lap.dispose();
  }
});

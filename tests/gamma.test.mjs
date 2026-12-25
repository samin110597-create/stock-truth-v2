import test from 'node:test';
import assert from 'node:assert/strict';
import {candidate,pressure,rankScore} from '../quant/src/gamma.mjs';
import {analyzeQuant} from '../quant/src/engine.mjs';
test('positive dampens momentum and negative reinforces it, with bounded change',()=>{
  assert.ok(candidate(.3,.9,.01).value<.3);
  assert.ok(candidate(.3,-.9,.01).value>.3);
  assert.ok(candidate(.3,.9,-.01).value>.3);
  assert.equal(candidate(.3,1,0).value,.3);
  assert.equal(rankScore(20,-1,.05),20);
  assert.equal(candidate(.2,null,.01),null);
  assert.equal(pressure([{k:1,g:20},{k:2,g:-8},{k:3,g:4}]),.5);
  assert.equal(pressure([{k:1,g:1},{k:1,g:2},{k:2,g:3}]),null);
});
test('replay and full model have equal base scores',()=>{
  const bars=Array.from({length:252},(_,i)=>({open:100+i,high:102+i,low:99+i,close:101+i,volume:100+i,end_ts:86400*i}));
  const input={symbol:'FIXTURE',bars};
  assert.equal(analyzeQuant(input).state.score,analyzeQuant({...input,scoreOnly:true}).score);
});

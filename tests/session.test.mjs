import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker, {minutePoint,sessionQuote} from '../gateway/worker.mjs';

test('US window, provider failover and market timestamps',async()=>{
  const prev=globalThis.fetch,clock=Date.now;
  let t=Date.parse('2026-12-23T10:03:00Z');
  Date.now=()=>t;
  const candle=(stamp,volume=25)=>({chart:{result:[{meta:{symbol:'ABC',currency:'USD'},timestamp:[stamp/1000],indicators:{quote:[{close:[10],volume:[volume]}]}}]}});
  const calls=[];
  try{
    globalThis.fetch=async url=>{
      calls.push(new URL(url).hostname);
      if(url.includes('aftermarket-trade'))return Response.json([{symbol:'ABC',price:9,timestamp:t-600000}]);
      return Response.json(candle(t-60000));
    };
    assert.equal((await sessionQuote('ABC',{FMP_KEY:'test'})).price,10);
    assert.equal(calls.length,2);
    assert.equal(minutePoint(candle(t-240000),'ABC',t),null);
    assert.equal(minutePoint(candle(t-60000),'DEF',t),null);
    assert.equal(minutePoint(candle(t,0),'ABC',t),null);
    t=Date.parse('2026-12-23T14:30:00Z');
    assert.equal(minutePoint(candle(t-60000),'ABC',t),null);
    t=Date.parse('2026-12-23T15:30:00Z');
    assert.ok(minutePoint(candle(t-60000),'ABC',t));
    assert.equal(minutePoint(candle(t-120000),'ABC',t),null);
    t=Date.parse('2026-12-24T20:00:00Z');
    globalThis.fetch=async()=>Response.json([{symbol:'ABC',timestamp:t/1000,price:11}]);
    assert.equal((await sessionQuote('ABC',{FMP_KEY:'test'})).session,'After-hours');
    t=Date.parse('2026-12-24T22:00:00Z');
    assert.equal((await sessionQuote('ABC',{})).status,'CLOSED');
    t=Date.parse('2026-12-25T15:00:00Z');
    assert.equal((await sessionQuote('ABC',{})).status,'CLOSED');
  }finally{globalThis.fetch=prev;Date.now=clock;}
});

test('public session endpoint handles uncached quotes, request limits and holidays',async()=>{
  const prev=globalThis.fetch,clock=Date.now;
  let t=Date.parse('2026-12-23T15:16:15Z'),requests=0;
  const ip='192.0.2.18';
  const route=(symbol,env={})=>worker.fetch(new Request('https://example.test/v1/session?symbol='+symbol,{headers:{'CF-Connecting-IP':ip}}),env,{});
  try{
    Date.now=()=>t;
    globalThis.fetch=async()=>{
      requests++;
      return Response.json({c:55.12,t:t/1000-10});
    };
    const live=await route('XYZ',{FINNHUB_KEY:'test'});
    assert.equal(live.status,200);
    const data=await live.json();
    assert.equal(data.status,'RECENT');
    assert.equal(data.price,55.12);
    assert.equal(data.session,'Regular session');
    assert.equal(requests,1);
    t=Date.parse('2026-12-25T15:16:15Z');
    const noMarket=await route('XYZ');
    assert.equal(noMarket.headers.get('Cache-Control'),'no-store');
    assert.deepEqual(await noMarket.json(),{symbol:'XYZ',status:'CLOSED'});
    assert.equal((await route('ABC123')).status,400);
    const blocked=await route('XYZ',{REQUEST_LIMITER:{limit:async({key})=>{assert.equal(key,ip);return {success:false}}}});
    assert.equal(blocked.status,429);
    assert.equal(requests,1);
  }finally{globalThis.fetch=prev;Date.now=clock;}
});

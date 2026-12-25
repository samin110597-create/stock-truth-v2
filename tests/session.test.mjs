import {test} from 'node:test';
import assert from 'node:assert/strict';
import {minutePoint,sessionQuote} from '../gateway/worker.mjs';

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

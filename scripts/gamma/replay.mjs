// Signal uses the last completed close and its EOD chain. Enter at the next
// regular open and exit at that close. No currently trained weights are replayed.
import fs from 'node:fs';
import {analyzeQuant} from '../../quant/src/engine.mjs';
import {candidate,rankScore} from '../../quant/src/gamma.mjs';
import {calculateMetrics} from './scanner.ts';
const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const rows=[], fee=.001;
const side=x=>Math.abs(x)<.12?0:Math.sign(x);
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const pct=x=>Number((x*100).toFixed(3));
for (const [symbol,prices] of Object.entries(data)){
  const series=prices.map(({date,open,high,low,close,volume})=>({
    date,open,high,low,close,volume,ts:Date.parse(date)/1000,end_ts:Date.parse(date)/1000+75600,complete:true
  }));
  for(let i=251;i<prices.length-1;i++){
    const bar=prices[i],next=prices[i+1];
    if(!Number.isFinite(bar.pressure)||bar.date<'2019-01-01'||next.date.slice(0,4)!==bar.date.slice(0,4))continue;
    if(next.date<=bar.date||Date.parse(next.date)-Date.parse(bar.date)>5*86400000)continue;
    const bars=series.slice(i-251,i+1);
    const {score}=analyzeQuant({symbol,bars,timeframe:'1D',scoreOnly:true});
    const m=calculateMetrics(bars,symbol,{lookbackDays:63,minPrice:0,minVolumeDollars:0,minADR:0,minScore:0}).metrics;
    const move=bar.close/prices[i-1].close-1;
    const change=candidate(score,bar.pressure,move),ranking=rankScore(m.score,bar.pressure,move);
    if(!change||ranking===null||!Number.isFinite(score)||!(next.open>0&&next.close>0))throw Error('Invalid row');
    rows.push({symbol,date:next.date,score,alt:change.value,baseRank:m.score,ranking,adr:m.adr,ret:next.close/next.open-1});
  }
  console.log('PROCESSED',symbol,rows.length);
}
function stats(a,which){
  const votes=a.map(x=>[side(x[which]),x.ret]);
  const trades=votes.filter(([s])=>s);
  const returns=trades.map(([s,r])=>s*r-fee);
  return {trades:trades.length,hits:trades.filter(([s,r])=>s*r>0).length,
    accuracy:pct(mean(trades.map(([s,r])=>+(s*r>0)))),win:pct(mean(returns.map(x=>+(x>0)))),
    bp:+(10000*mean(returns)).toFixed(3),bpPerOpportunity:+(10000*mean(votes.map(([s,r])=>s*r-(s?fee:0)))).toFixed(3)};
}
function report(group){
  const table=new Map();
  for(const row of group){if(!table.has(row.date))table.set(row.date,[]);table.get(row.date).push(row)}
  const dates=[...table.keys()].sort().filter(d=>table.get(d).length===3);
  const all=dates.flatMap(d=>table.get(d));
  if(all.length<200)throw Error('Insufficient common observations');
  const ranked=key=>dates.map(d=>[...table.get(d)].sort((a,b)=>b[key]-a[key]||b.adr-a.adr||a.symbol.localeCompare(b.symbol))[0]);
  const a=ranked('baseRank'),b=ranked('ranking');
  const top=z=>({picks:z.length,win:pct(mean(z.map(x=>+(x.ret>fee)))),bp:+(mean(z.map(x=>x.ret-fee))*10000).toFixed(3)});
  const matched=all.filter(x=>side(x.score)&&side(x.alt));
  const strict=key=>pct(mean(all.map(x=>+(Math.sign(x[key])*x.ret>0))));
  return {start:dates[0],end:dates.at(-1),observations:all.length,allDirection:[strict('score'),strict('alt')],
    base:stats(all,'score'),gex:stats(all,'alt'),matched:matched.length,matchedWin:[stats(matched,'score').win,stats(matched,'alt').win],
    rankBase:top(a),rankGex:top(b),swaps:a.filter((x,i)=>x.symbol!==b[i].symbol).length};
}
const held=rows.filter(x=>x.date>='2023');
const summary={early:report(rows.filter(x=>x.date<'2023')),test:report(held)};
for (const year of ['2023','2024','2025'])summary[year]=report(held.filter(x=>x.date.startsWith(year)));
for (const s of Object.keys(data)){
  const set=held.filter(x=>x.symbol===s);
  summary[s]={base:stats(set,'score'),gex:stats(set,'alt')};
}
console.log('GAMMA_REPORT',JSON.stringify(summary));
fs.writeFileSync('gamma-report.json',JSON.stringify(summary,null,2)+'\n');

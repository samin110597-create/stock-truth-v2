import {sample,sessionAt,context,stamp} from './market.mjs';
const $=id=>document.getElementById(id);
const data=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('Unavailable: '+url);return r.json()};
const fmt=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):'—';
const money=x=>Number.isFinite(x)?'$'+fmt(x):'—';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const table=(columns,body)=>'<table><thead><tr>'+columns.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body.map(a=>'<tr>'+a.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
let scores=[], calendar={}, built=null, current='SPY', view='', cursor=0, refreshing=false;
const cache=new Map(),pending=new Set();
function expected(now){
  const days=Object.entries(calendar).filter(([,v])=>v[1]*1000+900000<=now).map(([d])=>d).sort();
  const last=days.at(-1);
  return last && now-Date.parse(last)<6*86400000 ? last:null;
}
function render(){
  if(view==='study'||document.hidden)return;
  const now=Date.now(), ss=sessionAt(now), daily=expected(now), trend=view==='momentum';
  const points=s=>trend?s.momentum*100:s.screen;
  const rows=scores.map(r=>{
    const eligible=!r.review && daily && daily===r.day && Number.isFinite(points(r)) && (trend||r.phase===2);
    const ctx=context(r.symbol,cache.get(r.symbol),r.mark,now);
    const alt=eligible && Number.isFinite(ctx.delta)?points(r)+(trend?100:50)*ctx.delta:null;
    return {...r,ctx,alt};
  });
  const sym=rows.find(r=>r.symbol===current);
  const {q,g}=context(current,cache.get(current),sym?.mark,now);
  $('clock').textContent=ss.name+' · Calculated '+(built?stamp(built*1000):'—')+' · Expected close '+(daily||'unknown');
  const levels=g?g.levels.map(([l,p])=>l+' '+money(p)).join(' · '):'';
  $('quote').innerHTML=`<strong>${current} &nbsp; ${q?money(q.price):'—'}</strong> &nbsp; ${q?q.old?'Historical reference':'Recent '+ss.name:pending.has(current)?'Checking…':'Price unavailable'}
    <small>${q?esc(q.source)+' · '+stamp(q.t):'No verified price.'}</small>
    <p>${g?(g.old?'Historical map':g.partial?'Partial map':'Sampled map')+' · '+stamp(g.t)+'<br>'+levels:'No usable gamma map.'}</p>
    ${sym?'Daily input '+sym.day+' · '+sym.count+' sessions. '+(sym.alt==null?'GEX comparison withheld.':'Base '+fmt(points(sym))+' points · GEX variation '+fmt(sym.alt)+' points.'):'This symbol is outside the current daily report.'}`;
  const filter=$('filter').value.trim().toUpperCase(), alt=$('experimental').checked;
  const subset=rows.filter(r=>r.symbol.includes(filter));
  const key=r=>alt?r.alt:points(r);
  subset.sort((a,b)=>(key(b)??-Infinity)-(key(a)??-Infinity)||a.symbol.localeCompare(b.symbol));
  $('coverage').textContent=subset.length+(subset.length===1?' symbol':' symbols')+' · '+subset.filter(r=>r.alt!=null).length+' eligible GEX comparisons. Missing scores appear last.';
  const content=table(['Symbol','Daily close','Session price','Base','GEX test',...(trend?['RSI (14)','MACD','7-day avg','30-day avg']:['Stage','Review'])],subset.map(r=>{
    const price=r.ctx.q;
    const row=[`<button class="name" data-symbol="${r.symbol}">${r.symbol}</button>`,
      money(r.mark)+'<small>'+r.day+(daily!==r.day||r.review?' · review':'')+'</small>',
      price&&!price.old?money(price.price)+'<small>'+stamp(price.t)+'</small>':'—',
      fmt(points(r)),fmt(r.alt),...(trend?[fmt(r.rsi,1),fmt(r.macd,3),money(r.ma7),money(r.ma30)]:[esc(r.stage||'Unavailable'),r.qualified?'Pattern candidate':'No candidate'])];
    return row;
  }));
  if($('grid').dataset.render!==content){$('grid').innerHTML=content;$('grid').dataset.render=content;}
}
async function lookup(s){
  if(!/^[A-Z]{1,6}$/.test(s)||pending.has(s)||document.hidden||view==='study')return;
  pending.add(s);render();
  try{cache.set(s,await sample(s));}catch{cache.delete(s)}
  finally{pending.delete(s);render()}
}
function select(s){if(!/^[A-Z]{1,6}$/.test(s))return;current=s;document.querySelector('form input').value=s;lookup(s);render()}
function study(r){
 const t=r.test;
 const bits=[['Directional accuracy',t.base.accuracy,t.gex.accuracy],['Profitable trades',t.base.win,t.gex.win],['Best-ranked pick won',t.rankBase.win,t.rankGex.win]];
 $('study').innerHTML=`<h1>Did gamma improve the results?</h1>
 <p>In this sample, no. The original scores performed better. The gamma variation runs alongside the daily model and cannot issue trades.</p>
 <div class="charts">${bits.map(([label,b,a])=>'<div class="box"><strong>'+label+'</strong><p>Original '+fmt(b)+'%</p><div class="bar"><i style="width:'+b+'%"></i></div><p>With gamma '+fmt(a)+'%</p><div class="bar alt"><i style="width:'+a+'%"></i></div></div>').join('')}</div>
 <h2>What we compared</h2>
 <p>SPY, QQQ and IWM · ${t.start} to ${t.end} · ${t.observations} fund-days. The original Q-State daily rule score (without later-trained weights) and the 20-point momentum ranking were replayed with 252 past candles. No ETF liquidity or volatility filters. Each signal used end-of-day data and entered at the next open, exiting at that close. Simulated long and short trades include 0.10% round-trip costs.</p>
 <div class="scroller">${table(['Period','Base calls','GEX calls','Base win','GEX win','Top pick','GEX top pick'],['early','2023','2024','2025','test'].map(k=>[k==='early'?'2019–22 reference':k==='test'?'2023–25 evaluation':k,r[k].base.trades,r[k].gex.trades,...[r[k].base.win,r[k].gex.win,r[k].rankBase.win,r[k].rankGex.win].map(v=>fmt(v)+'%')]))}</div>
 <h2>Why two win rates?</h2><p>Accuracy counts correct directions on non-neutral calls. A win needs a gain after costs. There were ${t.matched} calls shared by both methods. On those, both won ${fmt(t.matchedWin[0])}%. Average net returns were ${fmt(t.base.bp/100,3)}% versus ${fmt(t.gex.bp/100,3)}% per trade. The ranking test bought one ETF per day. Gamma changed ${t.swaps} of ${t.rankBase.picks} choices.</p>
 <p>We estimated gamma by strike from calls minus puts, weighted by open interest, for strikes within 10% of price and 1–45 days to expiry. The score leans against a move in positive gamma and follows it in negative gamma. This is an estimate of positioning. The archived chains and live sampled maps differ. The three funds move together, publication timestamps are assumed, and results do not establish an edge for other stocks or extended trading.</p>
 <p><a href="study.json">Full statistics</a> · <a href="https://github.com/anahatsingh-ui/options-dataset-hist">Philipp D. Dubach data mirror</a> · <a href="https://github.com/samin110597-create/stock-truth-v2/actions/runs/51723227128">Test run</a></p>`;
}
function route(){
 view=['study','momentum'].includes(location.hash.slice(1))?location.hash.slice(1):'screen';
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+view));
 $('study').hidden=view!=='study';$('daily').hidden=view==='study';
 $('title').textContent=view==='screen'?'Stock screener':'Momentum analysis';
 $('desc').textContent=view==='screen'?'Daily stage and technical score from Stock Screener. The growth component uses the original neutral default where fundamentals are absent. Gamma can reorder eligible Stage 2 candidates for comparison only.':
 'A positive score means the 7-day average sits above the 30-day average. RSI measures recent strength. MACD compares short and long trends. The GEX column tests how much the model changes if options hedging slows or amplifies the move.';
 render();if(!cache.has(current))lookup(current);
}
addEventListener('hashchange',route);
document.querySelector('form').onsubmit=e=>{e.preventDefault();select(e.target.querySelector('input').value.trim().toUpperCase())};
$('filter').oninput=render;$('experimental').onchange=render;
$('grid').onclick=e=>{if(e.target.dataset.symbol){select(e.target.dataset.symbol);$('quote').scrollIntoView({block:'nearest'})}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();lookup(current)}});
route();
data('study.json').then(study).catch(()=>$('errors').textContent='Historical report unavailable.');
Promise.all([data('rows.json'),data('../data/calendar.json')]).then(([r,c])=>{
 scores=r.rows.filter(s=>/^[A-Z]{1,6}$/.test(s.symbol));built=r.built;calendar=c.sessions;render()
}).catch(()=>$('errors').textContent='Daily calculations unavailable. You can still check a ticker.');
setInterval(render,4000);
setInterval(()=>{if(!sessionAt(Date.now()).off)lookup(current)},30000);
setInterval(async()=>{
 if(refreshing||document.hidden||view==='study'||sessionAt(Date.now()).off)return;
 const list=scores.filter(r=>r.symbol!==current&&r.symbol.includes($('filter').value.trim().toUpperCase()));
 if(!list.length)return;
 refreshing=true;
 try{await lookup(list[cursor++%list.length].symbol)}finally{refreshing=false}
},3800);

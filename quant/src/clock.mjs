const daysOff=new Set(('2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 '+
 '2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 '+
 '2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25').split(' '))
const shortDays=new Set(['2026-11-27','2026-12-24','2027-11-26','2028-07-03','2028-11-24'])
const nyTime=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
function sessionAt(t){
 const a=Object.fromEntries(nyTime.formatToParts(t).map(({type,value})=>[type,value]))
 const day=a.year+'-'+a.month+'-'+a.day, m=60*a.hour+Number(a.minute),half=shortDays.has(day)
 const close=half?780:960, end=half?1020:1200
 const off=(a.year<'2026'||a.year>'2028')||[0,6].includes(new Date(day).getUTCDay())||daysOff.has(day)||m<240||m>=end
 const name=off?'Outside reader hours':m<570?'Premarket':m<close?'Regular session':'After-hours'
 return {day,m,name,close,off,regular:name==='Regular session',key:day+name}
}

function timely(q,symbol,now=Date.now()){
  if(!q || q.symbol!==symbol || !Number.isFinite(q.as_of) ||
    !(Number.isFinite(q.price)&&q.price>0) || q.currency && q.currency!=='USD')return false;
  const t=q.as_of*1000,ss=sessionAt(now);
  return !ss.off && t<=now && now-t<=(ss.regular?90000:180000) && sessionAt(t).key===ss.key;
}

export {timely, sessionAt};

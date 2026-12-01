// Legacy tracker exports use US local dates without an offset. Interpret them
// consistently in the historical workspace timezone, rather than the server's TZ.
const cache=new Map();
const formatter=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function rankingTimestamp(value) {
  const text=String(value||'').trim();
  if(cache.has(text))return cache.get(text);
  const legacy=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  let timestamp;
  if(legacy){
    const [,month,day,year,hour,minute,second='0',period]=legacy;
    const wall=Date.UTC(+year,+month-1,+day,(+hour%12)+(period.toUpperCase()==='PM'?12:0),+minute,+second);
    timestamp=wall;
    for(let i=0;i<3;i++){
      const parts=Object.fromEntries(formatter.formatToParts(new Date(timestamp)).filter(p=>p.type!=='literal').map(p=>[p.type,+p.value]));
      const represented=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
      timestamp+=wall-represented;
    }
  }else timestamp=Date.parse(text);
  if(cache.size>10000)cache.clear();
  cache.set(text,timestamp);return timestamp;
}

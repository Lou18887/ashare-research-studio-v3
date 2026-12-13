const VERSION='3.0.0', MIN=30, hits=new Map();
const TABLES={
 spot:'code,name,price,pct,pct60,amount,turnover,pe,pb,float_cap,roe,rev_yoy,profit_yoy,cashflow,industry,report,trade_date,source'.split(','),
 stocks:['code','name','industry','board','source'],
 daily_quotes:['code','trade_date','open','high','low','close','preclose','source'],
 limitup_daily:['code','trade_date','name','industry','boards','first_seal','last_seal','breaks','seal_fund','amount','turnover','pct','float_cap','source','raw','reason'],
 limitup_pairs:['code','date1','date2','source'],
 limitup_followups:['code','date2','next_date','open_pct','high_pct','close_pct','promoted','source'],
 market_summary:['trade_date','sh','sz','cyb','up_count','down_count','multi_count','source','amount'],
 scan_runs:['trade_date','status','message','source']};
const KEY={spot:'code',stocks:'code',daily_quotes:'code,trade_date',limitup_daily:'code,trade_date',limitup_pairs:'code,date2',limitup_followups:'code,date2',market_summary:'trade_date',scan_runs:'trade_date'};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json;charset=utf-8','x-content-type-options':'nosniff','cache-control':'no-store'}});
async function authed(req,secret){
 if(!secret)return false;
 const h=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([h(req.headers.get('authorization')||''),h('Bearer '+secret)]);
 return a.reduce((n,x,i)=>n|(x^b[i]),0)===0;
}
function upsert(db,t,rows){
 const c=TABLES[t], set=c.map(k=>k==='reason'?`${k}=COALESCE(excluded.${k},${t}.${k})`:`${k}=excluded.${k}`).join(',');
 return db.prepare(`INSERT INTO ${t}(${c}) SELECT ${c.map(k=>`json_extract(value,'$.${k}')`)} FROM json_each(?) WHERE true ON CONFLICT(${KEY[t]}) DO UPDATE SET ${set},updated_at=CURRENT_TIMESTAMP`).bind(JSON.stringify(rows));
}
const all=async(db,sql,...a)=>(await db.prepare(sql).bind(...a).all()).results;
export function themeCounts(rows){
 const m=new Map();for(const r of rows)for(const t of new Set((r.reason||'').split('+').map(s=>s.trim()).filter(Boolean)))m.set(t,(m.get(t)||0)+1);return m;
}
export function stats(rows){
 const band=(v,cuts,names)=>v==null||v===''?null:names[cuts.filter(c=>v>=c).length];
 const dims={'总体':r=>'全部',
  '首次封板':r=>band(r.first_seal,['093500','100000','130000'],['9:35前','9:35–10:00','10:00–13:00','13:00后']),
  '换手率':r=>band(r.turnover,[5,10,20],['<5%','5–10%','10–20%','≥20%']),
  '成交额':r=>band(r.amount,[3e8,1e9,3e9],['<3亿','3–10亿','10–30亿','≥30亿']),
  '流通市值':r=>band(r.float_cap,[3e9,1e10,3e10],['<30亿','30–100亿','100–300亿','≥300亿']),
  '市场环境(涨停家数)':r=>band(r.up_count,[40,80],['<40','40–79','≥80']),
  '题材热度(同题材涨停)':r=>band(r.theme_heat,[3,6],['1–2','3–5','≥6']),
  '行业热度(同业涨停)':r=>band(r.heat,[3,6],['1–2','3–5','≥6'])};
 return Object.entries(dims).map(([dim,f])=>{const g={};
  for(const r of rows){const k=f(r);if(k==null)continue;const x=g[k]??={label:k,n:0,hit:0,from:r.date2,to:r.date2};
   x.n++;x.hit+=r.promoted;if(r.date2<x.from)x.from=r.date2;if(r.date2>x.to)x.to=r.date2;}
  return {dim,groups:Object.values(g).map(x=>({...x,rate:x.n>=MIN?x.hit/x.n:null,note:x.n>=MIN?'':'样本不足'}))};});
}
export function score(rows){
 const need=['pe','pb','roe','cashflow','rev_yoy','profit_yoy','pct60'];
 const ok=rows.filter(r=>need.every(k=>r[k]!=null)&&r.pe>0&&r.pb>0);
 const rank={};for(const k of need){const v=ok.map(r=>r[k]).sort((a,b)=>a-b);rank[k]=new Map(v.map((x,i)=>[x,v.length>1?i/(v.length-1):.5]));}
 return ok.map(r=>{const p=k=>rank[k].get(r[k]);
  return {...r,score:Math.round(100*((2-p('pe')-p('pb'))/2+(p('roe')+p('cashflow'))/2+(p('rev_yoy')+p('profit_yoy'))/2+p('pct60'))/4)};});
}
async function extra(req,env,u){
 const p=u.pathname,db=env.DB,m=req.method,q=k=>u.searchParams.get(k);
 if(p==='/api/screen'&&m==='GET'){
  const n=(k,d)=>q(k)===null||q(k)===''||isNaN(+q(k))?d:+q(k);
  const rows=score(await all(db,'SELECT * FROM spot')).filter(r=>r.pe<=n('pe_max',1e12)&&r.pb<=n('pb_max',1e12)&&r.roe>=n('roe_min',-1e12)&&r.rev_yoy>=n('rev_min',-1e12)&&r.profit_yoy>=n('profit_min',-1e12));
  return json({data:rows.sort((a,b)=>b.score-a.score).slice(0,50)});
 }
 if(p==='/api/stock'&&m==='GET'){const c=q('code');if(!/^\d{6}$/.test(c||''))return json({error:'代码应为6位数字'},400);
  return json({info:(await all(db,'SELECT * FROM spot WHERE code=?',c))[0]??null,
   kline:(await all(db,'SELECT * FROM daily_quotes WHERE code=? ORDER BY trade_date DESC LIMIT 120',c)).reverse(),
   limitups:await all(db,'SELECT trade_date,boards,first_seal FROM limitup_daily WHERE code=? ORDER BY trade_date DESC LIMIT 60',c)});}
 if(p==='/api/codes'&&m==='GET'){
  if(!await authed(req,env.COLLECT_SECRET))return json({error:'unauthorized'},401);
  return json({data:(await all(db,'SELECT code FROM watchlist UNION SELECT code FROM portfolio')).map(r=>r.code)});}
 if(p==='/api/reason'&&m==='POST'){
  if(!await authed(req,env.ADMIN_SECRET))return json({error:'unauthorized'},401);
  let b;try{b=await req.json()}catch{return json({error:'bad json'},400)}
  if(!/^\d{6}$/.test(b.code||'')||!/^\d{4}-\d{2}-\d{2}$/.test(b.date||''))return json({error:'参数错误'},400);
  const t=String(b.reason||'').trim().slice(0,200);
  if(t)await db.prepare('INSERT INTO manual_reason(code,trade_date,reason) VALUES(?,?,?) ON CONFLICT(code,trade_date) DO UPDATE SET reason=excluded.reason,updated_at=CURRENT_TIMESTAMP').bind(b.code,b.date,t).run();
  else await db.prepare('DELETE FROM manual_reason WHERE code=? AND trade_date=?').bind(b.code,b.date).run();
  return json({ok:true});
 }
 if(p==='/api/my'){
  if(!await authed(req,env.ADMIN_SECRET))return json({error:'unauthorized'},401);
  if(m==='GET')return json({
   portfolio:await all(db,'SELECT h.*,s.price,s.trade_date FROM portfolio h LEFT JOIN spot s ON s.code=h.code'),
   watch:await all(db,'SELECT w.code,w.reason,s.name,s.price,s.pct,s.trade_date,(SELECT COUNT(*) FROM limitup_daily l WHERE l.code=w.code) limitups FROM watchlist w LEFT JOIN spot s ON s.code=w.code')});
  if(m==='DELETE'){const sql=q('type')==='watch'?'DELETE FROM watchlist WHERE code=?':'DELETE FROM portfolio WHERE id=?';await db.prepare(sql).bind(q('id')).run();return json({ok:true});}
  if(m==='POST'){let b;try{b=await req.json()}catch{return json({error:'bad json'},400)}
   if(!/^\d{6}$/.test(b.code||''))return json({error:'代码应为6位数字'},400);
   if(b.type==='watch')await db.prepare('INSERT INTO watchlist(code,reason) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET reason=excluded.reason').bind(b.code,String(b.reason||'').slice(0,200)).run();
   else{if(!(+b.shares>0&&+b.cost>0))return json({error:'数量和成本须大于0'},400);
    await db.prepare('INSERT INTO portfolio(code,name,shares,cost,buy_date) VALUES(?,?,?,?,?)').bind(b.code,String(b.name||'').slice(0,20),+b.shares,+b.cost,String(b.buy_date||'').slice(0,10)).run();}
   return json({ok:true});}
 }
}
const JOIN=`FROM limitup_pairs p JOIN v_limitup l ON l.code=p.code AND l.trade_date=p.date2 LEFT JOIN limitup_followups f ON f.code=p.code AND f.date2=p.date2`;
async function route(req,env){
 const u=new URL(req.url), p=u.pathname, db=env.DB;
 const x=await extra(req,env,u);if(x)return x;
 if(req.method==='GET'){
  if(p==='/api/health'){const r=await all(db,'SELECT MAX(updated_at) t FROM scan_runs');return json({ok:true,db:'connected',last_update:r[0].t,version:VERSION});}
  if(p==='/api/scans/latest')return json({data:await all(db,'SELECT * FROM scan_runs ORDER BY trade_date DESC LIMIT 10')});
  if(p==='/api/limitups/latest')return json({data:await all(db,'SELECT code,name,industry,boards,first_seal,turnover,amount,trade_date,source FROM limitup_daily WHERE trade_date=(SELECT MAX(trade_date) FROM limitup_daily) ORDER BY boards DESC')});
  if(p==='/api/market')return json({data:(await all(db,'SELECT * FROM market_summary ORDER BY trade_date DESC LIMIT 1'))[0]??null});
  if(p==='/api/pairs'){const d=u.searchParams.get('date');if(d&&!/^\d{4}-\d{2}-\d{2}$/.test(d))return json({error:'日期格式应为 YYYY-MM-DD'},400);
   return json({data:await all(db,`SELECT p.date1,p.date2,l.*,f.next_date,f.open_pct,f.high_pct,f.close_pct,f.promoted ${JOIN} WHERE p.date2=COALESCE(?,(SELECT MAX(date2) FROM limitup_pairs))`,d)});}
  if(p==='/api/themes'){const r=await all(db,'SELECT trade_date,reason FROM v_limitup WHERE trade_date=(SELECT MAX(trade_date) FROM limitup_daily)');
   return json({date:r[0]?.trade_date??null,data:[...themeCounts(r)].sort((a,b)=>b[1]-a[1]).slice(0,20)});}
  if(p==='/api/stats'){const rows=await all(db,`SELECT l.reason,p.date2,f.promoted,l.first_seal,l.turnover,l.amount,l.float_cap,m.up_count,(SELECT COUNT(*) FROM limitup_daily x WHERE x.trade_date=p.date2 AND x.industry=l.industry) heat ${JOIN} LEFT JOIN market_summary m ON m.trade_date=p.date2 WHERE f.promoted IS NOT NULL`);
   const days=Map.groupBy(await all(db,'SELECT trade_date,reason FROM v_limitup WHERE reason IS NOT NULL'),r=>r.trade_date);
   const heat=new Map([...days].map(([d,v])=>[d,themeCounts(v)]));
   for(const r of rows){const h=heat.get(r.date2),t=[...themeCounts([r]).keys()];r.theme_heat=h&&t.length?Math.max(...t.map(x=>h.get(x)||0)):null;}
   return json({min_sample:MIN,data:stats(rows)});}
 }
 if(req.method==='POST'&&p==='/api/collect'){
  if(!await authed(req,env.COLLECT_SECRET))return json({error:'unauthorized'},401);
  const text=await req.text(); if(text.length>1e6)return json({error:'too large'},413);
  let b;try{b=JSON.parse(text)}catch{return json({error:'bad json'},400)}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(b?.trade_date))return json({error:'trade_date required'},400);
  if(/test/i.test(text)&&b.source==='TEST'&&env.ALLOW_TEST!=='1')return json({error:'测试数据禁止写入'},400);
  const q=Object.keys(TABLES).filter(t=>Array.isArray(b[t])&&b[t].length).map(t=>upsert(db,t,b[t]));
  if(!q.length)return json({error:'no rows'},400);
  await db.batch(q);return json({ok:true,tables:q.length});
 }
 if(req.method==='POST'&&p==='/api/admin/sync'){
  if(!await authed(req,env.ADMIN_SECRET))return json({error:'unauthorized'},401);
  if(!env.GH_TOKEN||!env.GH_REPO)return json({error:'未配置 GH_TOKEN / GH_REPO'},501);
  const r=await fetch(`https://api.github.com/repos/${env.GH_REPO}/actions/workflows/daily-collect.yml/dispatches`,{method:'POST',headers:{authorization:`Bearer ${env.GH_TOKEN}`,'user-agent':'ashare-v3',accept:'application/vnd.github+json'},body:'{"ref":"main"}'});
  return json({ok:r.ok},r.ok?202:502);
 }
 return json({error:'not found'},404);
}
export default{async fetch(req,env){
 const ip=req.headers.get('cf-connecting-ip')||'local', m=Math.floor(Date.now()/6e4), k=ip+m;
 if(hits.size>5000)hits.clear(); hits.set(k,(hits.get(k)||0)+1);
 if(hits.get(k)>120)return json({error:'请求过于频繁'},429);
 console.log(req.method,new URL(req.url).pathname);
 try{return await route(req,env)}catch(e){console.error(e);return json({error:'服务器错误'},500)}
}};

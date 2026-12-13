let key=sessionStorage.getItem('k')||'';
const api=async(u,o={})=>{const r=await fetch(u,{...o,headers:{authorization:'Bearer '+key}});const j=await r.json();if(!r.ok)throw Error(j.error);return j};
const show=x=>alert(x.message);
$('go').onclick=async()=>{try{const{data}=await get(`/api/screen?pe_max=${+$('pe').value||''}&roe_min=${$('roe').value}&rev_min=${$('rev').value}`);
table('sc',['评分','股票','行业','PE','PB','ROE%','营收增%','利润增%','60日%','财报期'],data.map(r=>[r.score,e(r.name)+' '+e(r.code),e(r.industry),r.pe,r.pb,r.roe,r.rev_yoy?.toFixed(1),r.profit_yoy?.toFixed(1),r.pct60,e(r.report)]))}catch(x){show(x)}};
$('q').onclick=async()=>{try{const d=await get('/api/stock?code='+$('code').value),i=d.info||{},k=d.kline;
$('info').innerHTML=`${e(i.name)} 价格 ${e(i.price)}(${e(i.trade_date)})行业 ${e(i.industry)} PE ${e(i.pe)} PB ${e(i.pb)} ROE ${e(i.roe)}<br>涨停记录:${d.limitups.map(l=>e(l.trade_date)+' '+e(l.boards)+'板').join(',')||'暂无数据'}`;
if(!k.length){$('k').textContent='暂无K线。加入自选后,下次采集会获取。';return}
const hi=Math.max(...k.map(r=>r.high)),lo=Math.min(...k.map(r=>r.low)),y=v=>5+190*(hi-v)/(hi-lo||1),w=600/k.length;
$('k').innerHTML=`<svg viewBox="0 0 600 200" width="100%" role="img" aria-label="K线">${k.map((r,n)=>{const c=r.close>=r.open?'var(--up)':'var(--dn)',x=n*w+w/2;return `<path stroke="${c}" d="M${x} ${y(r.high)}V${y(r.low)}"/><path stroke="${c}" stroke-width="${w*.7}" d="M${x} ${y(r.open)}V${y(r.close)+1}"/>`}).join('')}</svg>不复权,${e(k[0].trade_date)} 至 ${e(k.at(-1).trade_date)},区间 ${lo}–${hi}`}catch(x){show(x)}};
async function mine(){const d=await api('/api/my');
const total=d.portfolio.every(r=>r.price!=null)?d.portfolio.reduce((s,r)=>s+r.price*r.shares,0):null;
table('pf',['持仓','股数','成本','现价(日期)','市值','盈亏','盈亏%','仓位%',''],d.portfolio.map(r=>{const ok=r.price!=null,v=ok?r.price*r.shares:null;return [e(r.code),r.shares,r.cost,ok?r.price+'('+e(r.trade_date)+')':'无行情',ok?v.toFixed(2):e(),ok?(v-r.cost*r.shares).toFixed(2):e(),ok?pc((r.price/r.cost-1)*100):e(),total?(v/total*100).toFixed(1):e(),`<button onclick="del('portfolio','${+r.id}')">删除</button>`]}));
table('wl',['自选','现价','涨跌','涨停记录数','原因',''],d.watch.map(r=>[e(r.name)+' '+e(r.code),e(r.price),pc(r.pct),r.limitups,e(r.reason),`<button onclick="del('watch','${e(r.code)}')">删除</button>`]))}
window.del=(t,id)=>api(`/api/my?type=${t}&id=${id}`,{method:'DELETE'}).then(mine).catch(show);
$('login').onclick=()=>{key=prompt('ADMIN_SECRET')||'';sessionStorage.setItem('k',key);mine().catch(show)};
const add=type=>api('/api/my',{method:'POST',body:JSON.stringify({type,code:$('c').value,shares:$('n').value,cost:$('cost').value,buy_date:$('bd').value,reason:$('why').value})}).then(mine).catch(show);
$('addp').onclick=()=>add('portfolio');$('addw').onclick=()=>add('watch');
if(key)mine().catch(show);
window.editReason=async(code,date)=>{
if(!key){key=prompt('ADMIN_SECRET')||'';sessionStorage.setItem('k',key)}
const reason=prompt(code+' '+date+' 涨停原因(多个题材用 + 分隔;留空确定则恢复自动数据)');
if(reason===null)return;
try{await api('/api/reason',{method:'POST',body:JSON.stringify({code,date,reason})});location.reload()}catch(x){show(x)}};

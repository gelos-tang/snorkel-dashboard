const el=id=>document.getElementById(id), fmt=n=>n==null?'待核实':Math.round(n).toLocaleString('zh-CN');
const date=d=>Date.parse(d)/864e5, iso=d=>new Date(d*864e5).toISOString().slice(0,10);
const week=d=>d-new Date(d*864e5).getUTCDay();
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
let records=seed.records.sort((a,b)=>a.shop.localeCompare(b.shop,'zh-CN')||a.sku.localeCompare(b.sku));
const displayName=code=>seed.groups.find(g=>g.code===code)?.name??code;
const markets=new Map(seed.market.map(m=>[m.code,m]));
const majorMarket=()=>markets.get('AA-07');
const drafts=new Map();
let planRows=[];
const range=(d,n)=>Array.from({length:n},(_,i)=>d+i);
const byCode=code=>code?records.filter(r=>r.category===code):records;
const key=r=>[r.shop,r.sku,r.fnsku].join('|');
const chartColors={market:'#a65b12',prior:'#7c92ab',recent:'#216ab1',forecast:'#21836d'};
let charts=[],period='annual';

function loadCategoryOptions(){
 el('category').replaceChildren(new Option('全部小类',''),...seed.groups.map(g=>new Option(g.name+' · '+byCode(g.code).length,g.code)));
}
loadCategoryOptions();
const facets=['shop','msku','parentAsin','asin'];
let matchedSkus=new Map();
let displayedKey;
const norm=value=>String(value??'').trim().toLowerCase();
function refreshSkus(){
 const category=el('category').value;
 const candidates=byCode(category);
 const terms=Object.fromEntries(facets.map(key=>[key,norm(el(key).value)]));
 const hasExact=Object.fromEntries(facets.map(key=>[key,!!terms[key]&&candidates.some(r=>norm(r[key])===terms[key])]));
 const matches=(r,key)=>!terms[key]||(hasExact[key]?norm(r[key])===terms[key]:norm(r[key]).includes(terms[key]));
 for(const key of facets){
   const values=[...new Set(candidates.filter(r=>facets.every(other=>other===key||matches(r,other)))
     .map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
   el(key+'Options').replaceChildren(...values.map(value=>{
     const option=document.createElement('option');option.value=value;return option;
   }));
 }
 const rows=candidates.filter(r=>facets.every(key=>matches(r,key)));
 matchedSkus=new Map();
 for(const row of rows){
   if(!matchedSkus.has(row.sku))matchedSkus.set(row.sku,[]);
   matchedSkus.get(row.sku).push(row);
 }
 const prev=norm(el('sku').value);
 if(prev&&![...matchedSkus.keys()].some(sku=>norm(sku).includes(prev)))el('sku').value='';
 if(!el('sku').value&&matchedSkus.size===1)el('sku').value=matchedSkus.keys().next().value;
 refreshSkuOptions();
 el('coverage').textContent=(category?displayName(category):'全部小类')+' · '+matchedSkus.size+' 个 SKU · '+rows.length+' 条店铺 SKU / FNSKU 记录';
 loadSku();
}
function refreshSkuOptions(){
 const query=norm(el('sku').value);
 const candidates=[...matchedSkus.keys()].filter(sku=>norm(sku).includes(query)).sort();
 el('skuOptions').replaceChildren(...candidates.map(sku=>new Option('',sku)));
 return candidates;
}
function selectedSkuRows(){
 const value=norm(el('sku').value);
 return [...matchedSkus].find(([sku])=>norm(sku)===value)?.[1];
}
function selectRow(){
 const rows=selectedSkuRows();
 return rows?.length===1?rows[0]:null;
}
function loadSku(){
 Chart.getChart('emptyMarket')?.destroy();
 const r=selectRow();
 if(r&&displayedKey===key(r)&&!el('workspace').hidden)return;
 displayedKey=r?key(r):null;
 el('empty').hidden=!!r;el('workspace').hidden=!r;
 if(!r){
  const code=el('category').value,market=markets.get(code);
  const usable=market?.search.some(p=>Number.isFinite(p.value));
  const pick=selectedSkuRows();
  const state=pick?.length>1?'该 SKU 匹配多条店铺或 FNSKU 记录，请加选店铺、MSKU 或子 ASIN。':
    matchedSkus.size?'输入或选择完整的 SKU 编号查看发货判断。':'当前筛选未匹配到可核对的美国站 SKU。';
  el('emptyText').textContent=state+(usable?'下方是小类市场词 '+market.keyword+' 的美国站周搜索量。':'该小类暂无可用的周搜索序列。');
  el('emptyMarketBox').hidden=!usable;
  if(usable)new Chart(el('emptyMarket'),{type:'line',data:{labels:market.search.map(p=>p.date),datasets:[{
    label:market.keyword,data:market.search.map(p=>p.value),borderColor:'#176998',borderDash:[5,4],pointRadius:2,spanGaps:false
  }]},options:{maintainAspectRatio:false,scales:{x:{ticks:{maxTicksLimit:10}},y:{beginAtZero:true}}}});
  return;
 }
 const asOf=date(r.asOf.slice(0,10)),friday=asOf+(5-new Date(asOf*864e5).getUTCDay()+7)%7;
 const saved=drafts.get(key(r));
 el('cutoff').value=saved?.cutoff??iso(friday);
 el('lead').value=saved?.lead??(r.logistics?r.logistics.seaDays+r.logistics.handlingDays:50);
 const recommended=Number.isFinite(Number(r.profitRate))?Number(r.profitRate):null;
 el('profit').value=saved?.profit??(recommended!=null?recommended.toFixed(1):'');
 const toNum=v=>v==null?null:Number(v);
 const p30=toNum(r.profitRate30), p60=toNum(r.profitRate60);
 let trend='';
 if(p30!=null&&p60!=null&&Number.isFinite(p30)&&Number.isFinite(p60)){
   const diff=p30-p60;
   trend=' · 近30天 '+p30.toFixed(1)+'% vs 前60天 '+p60.toFixed(1)+'% '+(diff>=1?'↑上升':diff<=-1?'↓下降':'→持平');
 }
 el('profitHint').textContent=recommended!=null
  ?'系统推荐 '+recommended.toFixed(1)+'%（时间加权，可改）'+trend
  :'近 90 天无利润数据，需手填核实';
 el('off').value=saved?.off??'14';
 el('release').value=saved?.release??'0';
 el('coverageMode').value=saved?.coverageMode??'auto';
 el('coverageDate').value=saved?.coverageDate??'';
 el('poDate').value='';el('poThrough').value='';
 render();
}
function lookup(map,d){const value=map[iso(d)];return value!=null&&Number.isFinite(Number(value))?Number(value):null}
function renderPoPick(){
 const pick=el('poDate'),sel=el('poThrough'),out=el('poPick');
 const r=selectRow();if(!r||!pick||!sel||!out)return;
 const asOf=date(r.asOf.slice(0,10));
 const pickValue=pick.value;
 if(!pickValue||!Number.isFinite(date(pickValue))){pick.value=iso(asOf);}
 const picked=date(pick.value);
 const D=Math.max(picked,asOf);
 const rows=planRows;
 const prev=sel.value===''?null:Number(sel.value);
 sel.replaceChildren(...rows.map((b,i)=>new Option('覆盖到 '+iso(b.through)+'（含 '+(i+1)+' 批）',String(i))));
 if(!rows.length){
  sel.replaceChildren(new Option('无可采购批次',''));
  out.textContent='当前参数下没有需要新采购的批次（现货与在单已覆盖，或日销预测数据不足）。';
  return;
 }
 const first=rows.findIndex(b=>b.order>=D);
 if(first<0){
  sel.value=String(rows.length-1);
  const last=rows[rows.length-1];
  out.textContent='按 '+iso(picked)+' 下单赶不上任何一批：最后一批最晚下单日是 '+iso(last.order)+'（覆盖至 '+iso(last.through)+'）。之前各批只剩现货/空运加急或接受缺口。';
  return;
 }
 let idx=prev==null||!Number.isFinite(prev)?first:Math.min(rows.length-1,prev);
 if(prev==null||idx<first)idx=first;
 // if user explicitly picked an earlier "包含到", respect only when still catchable; otherwise snap to earliest catchable
 sel.value=String(idx);
 const b0=rows[first];
 const slice=rows.slice(first,idx+1);
 const tail=slice[slice.length-1];
 const qty=slice.reduce((n,b)=>n+(b.uncovered??0),0);
 const lateRows=rows.filter(b=>b.order<D&&(b.uncovered??0)>0);
 const lateQty=lateRows.reduce((n,b)=>n+(b.uncovered??0),0);
 const early=Math.round(b0.order-D);
 const parts=[];
 if(picked<asOf)parts.push('所选日期早于数据日 '+iso(asOf)+'，按 '+iso(asOf)+' 计');
 parts.push('在 '+iso(D)+(early>0?'（不晚于最晚下单 '+iso(b0.order)+'，早 '+early+' 天）':'，已略晚于该批最晚下单 '+iso(b0.order)+'，能否赶上取决于工厂排产')+'下单：最早赶上的批次 → 截仓 '+iso(b0.ship)+' · 预计可售 '+iso(b0.sell));
 if(idx===first){
  parts.push('本批货覆盖需求到 '+iso(b0.through)+'，需新采购 '+fmt(b0.uncovered)+' 件'+(b0.gap!=null?'（窗口缺口 '+fmt(b0.gap)+' · 建议补入 '+fmt(b0.advised)+'）':''));
 }else{
  parts.push('一次下单分批发货可含 '+slice.length+' 批：'+iso(b0.sell)+' 至 '+iso(tail.through)+'，合计需新采购 '+fmt(qty)+' 件');
 }
 if(lateQty>0)parts.push('此前 '+lateRows.length+' 批已过下单截止，合计 '+fmt(lateQty)+' 件缺口只能靠现货/空运加急或接受缺货');
 out.textContent=parts.join('；')+'。';
}
function render(){
 const r=selectRow();if(!r)return;
 const asOf=date(r.asOf.slice(0,10)), end=asOf-1, cutoff=date(el('cutoff').value), lead=el('lead').valueAsNumber;
 if(!Number.isFinite(cutoff)||!Number.isInteger(lead)||lead<1||lead>120){el('alert').textContent='请填写有效截仓日和 1–120 天的时效。';el('decision').replaceChildren();el('shippingMilestones').replaceChildren();return;}
 const profit=el('profit').valueAsNumber, release=el('release').value==='1';
 const coverageMode=el('coverageMode').value;
 const availableDates=drafts.get(key(r))?.poDates??{};
 el('coverageDateLabel').hidden=coverageMode!=='date';
 drafts.set(key(r),{cutoff:el('cutoff').value,lead,profit:el('profit').value,off:el('off').value,release:el('release').value,coverageMode,coverageDate:el('coverageDate').value,poDates:availableDates});
 const lookbacks=[30,60,90].map((n,i)=>{
  const days=range(end-n+1,n);
  const now=days.map(d=>lookup(r.recent,d)).filter(v=>v!=null);
  const last=days.map(d=>lookup(r.recent,date((Number(iso(d).slice(0,4))-1)+iso(d).slice(4)))).filter(v=>v!=null);
  // 销量表只记有单日；窗口日均按自然日摊（未记录日=0），覆盖率门限降到 40% 仍给出可用日销
  const sumNow=now.reduce((s,v)=>s+v,0), sumLast=last.reduce((s,v)=>s+v,0);
  const a=now.length?sumNow/n:null, b=last.length?sumLast/n:null;
  const enough=x=>x.length>=Math.max(3,Math.ceil(n*0.4));
  return {n,a,b,sum:sumNow,hits:now.length,ok:enough(now),w:[.5,.3,.2][i],ratio:enough(now)&&enough(last)&&b>0?a/b:null,coverage:now.length+'/'+last.length+' 天'};
 });
 const yoy=lookbacks.filter(x=>x.ratio!=null);
 const trend=yoy.length?clip(yoy.reduce((s,x)=>s+x.w*x.ratio,0)/yoy.reduce((s,x)=>s+x.w,0),.2,3):null;
 const fallback=lookbacks.find(x=>x.a!=null&&x.ok)?.a??null;
 const candidate=markets.get(r.category);
 const exact=candidate?.search.filter(p=>Number.isFinite(p.value)).length>=12;
 const ref=exact?candidate:majorMarket();
 const mp=ref?.search.filter(p=>Number.isFinite(p.value))??[];
 const peak=Math.max(1,...mp.map(p=>p.value));
 const marketWeek=d=>{
  if(!mp.length)return null;
  const same=date('2026'+iso(d).slice(4));
  return mp.reduce((a,b)=>Math.abs(date(a.date)-same)<=Math.abs(date(b.date)-same)?a:b).value;
 };
 const weeklyRate=d=>{const q=r.week[iso(week(d))];return q&&q[1]>=6?Number(q[0])/q[1]:null;};
 const pulse=seq=>{const old=mean(seq.slice(-6,-3)),recent=mean(seq.slice(-3));return seq.length>=6&&old>0?recent/old-1:0;};
 const marketPulse=pulse(mp.map(p=>p.value));
 const myPulse=pulse(range(week(asOf)-42,42).filter((_,i)=>i%7===0).map(weeklyRate).filter(v=>v!=null));
 const aligned=exact&&Math.sign(marketPulse)===Math.sign(myPulse)&&Math.abs(marketPulse)>=.05&&Math.abs(myPulse)>=.05;
 const seasonalForecast=d=>{
  const now=weeklyRate(d);
  if(now!=null&&d<asOf)return now;
  const hist=weeklyRate(date('2026'+iso(d).slice(4)));
  const base=d<date('2027-01-01')?fallback:trend!=null&&hist!=null?hist*trend:fallback;
  if(base==null)return null;
  const decay=clip(1-(d-asOf)/28,0,1);
  return Math.max(0,base*(1+(aligned?clip(.35*marketPulse,-.15,.15)*decay:0)));
 };
 const arrival=cutoff+lead;
 const local=r.local.reduce((s,v)=>s+Number(v.available??0),0);
 const fa=r.liveFba??(r.fa.length===1?r.fa[0]:null);

 const m=marketWeek(arrival),earlier=marketWeek(arrival-21);
 const seasonal=exact&&m!=null?(m>=peak*.63?'旺季':m<peak*.36?'淡季':'平季'):'待核实';
 const cadence=seasonal==='旺季'?7:Number(el('off').value);
 const ending=date('2027-12-31');
 const phase=d=>{
   if(!exact)return '待核实';
   const value=marketWeek(d);
   return value>=peak*.63?'旺季':value<peak*.36?'淡季':'平季';
 };
 function cadenceAt(day){
   const days=phase(day)==='旺季'?7:Number(el('off').value);
   for(let ahead=7;ahead<days;ahead+=7)if(phase(day+ahead)==='旺季')return ahead;
   return days;
 }
 const falling=exact&&earlier>0&&m/earlier<.85;
 el('coverageDate').min=iso(arrival);
 el('coverageDate').max=iso(Math.max(arrival,ending));
 if(coverageMode==='date'&&!el('coverageDate').value)el('coverageDate').value=iso(Math.min(ending,arrival+cadenceAt(arrival)-1));
 const custom=date(el('coverageDate').value);
 if(coverageMode==='date'&&(!Number.isFinite(custom)||custom<arrival||custom>ending)){
   el('purchaseDecision').textContent='请把覆盖截止日设在预计可售日与年底之间。';
   el('decision').replaceChildren();
   return;
 }
 const customDays=coverageMode==='date'?custom-arrival+1:Number(coverageMode);
 const sCut=Math.min(ending+1,arrival+(coverageMode==='auto'?cadenceAt(arrival):customDays));
 const nextShip=arrival+7;
 const validPo=r.po.filter(p=>p.order_sn);
 const poLead=r.lead;
 const leadDays=poLead&&Number.isFinite(Number(poLead.p80))?Number(poLead.p80):null;
 const leadSource=poLead&&poLead.source==='sku'?'SKU 历史':poLead&&poLead.source==='supplier'?'供应商':'全局';
 const autoPrefill=new Map();
 for(const p of validPo){
   if(p.create_time&&leadDays!=null){
     const d=date(p.create_time);
     if(Number.isFinite(d))autoPrefill.set(p.order_sn,{day:iso(d+leadDays),days:leadDays,source:leadSource});
   }
 }
 for(const [id,info] of autoPrefill)if(!availableDates[id])availableDates[id]=info.day;
 const orderUnits=new Map();
 for(const line of validPo)orderUnits.set(line.order_sn,(orderUnits.get(line.order_sn)??0)+Math.max(0,Number(line.quantity_receive)||0));
 const poPools=[...orderUnits].flatMap(([id,units])=>{
    const day=date(availableDates[id]);
    return Number.isFinite(day)&&day>=asOf&&units>0?[{id,day,units}]:[];
 }).sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id));
 const poPoolTotal=poPools.reduce((n,p)=>n+p.units,0);
 const projectionEnd=Math.max(period==='annual'?date('2027-12-31'):asOf+119,sCut+10);
 const timeline=range(asOf,projectionEnd-asOf+1);
 const supply=d=>release&&fa?(d===asOf+7?Number(fa.processing??0):d===asOf+14?Number(fa.transfer??0):0):0;
 let balance=fa?Number(fa.available):null, beforeMissing=0, firstZero=null, opening=null;
 for(const d of timeline.filter(x=>x<arrival)){
   const demand=seasonalForecast(d);if(balance==null||demand==null){balance=null;break;}
   balance+=supply(d);
   beforeMissing+=Math.max(0,demand-balance);
   balance=Math.max(0,balance-demand);
   if(balance<=0&&firstZero===null)firstZero=d;
 }
 opening=balance;
 const deficit=until=>{
   if(opening==null)return null;
   let b=opening,lost=0;
   for(let d=Math.max(asOf,arrival);d<until;d++){
     const need=seasonalForecast(d);if(need==null)return null;
     b+=supply(d);lost+=Math.max(0,need-b);b=Math.max(0,b-need);
   }
   return Math.ceil(lost);
 };
 const gap=deficit(sCut),missed=deficit(nextShip);
 let factor,reason;
 if(/待注销|不补货|停用/.test(r.shop)){factor=0;reason='店铺标记停补';}
 else if(!Number.isFinite(profit)){factor=falling||seasonal==='淡季'?.65:.8;reason='利润率待核 · 仅试算';}
 else if(profit<=0){factor=0;reason='贡献未转正 · 暂缓采购';}
 else if(profit<15||falling||seasonal==='淡季'){factor=profit<8?.6:.75;reason=profit<15?'贡献偏低 · 短周期':falling?'需求回落 · 短周期':'淡季 · 短周期';}
 else if(profit>=25&&seasonal==='旺季'&&aligned&&marketPulse>0){factor=1.1;reason='旺季起量 · 市场与店铺共振';}
 else {factor=1;reason='贡献达标 · 正常覆盖';}
 let suggestion=gap==null?null:Math.floor(gap*factor);
 if(suggestion!=null&&factor>1){const extra=mean(range(sCut,7).map(seasonalForecast).filter(x=>x!=null));suggestion=Math.min(suggestion,gap+Math.floor((extra??0)*7));}
 const firstPo=poPools.filter(p=>p.day<=cutoff).reduce((sum,p)=>sum+p.units,0);
 const committedPo=suggestion==null||cutoff<asOf?0:Math.min(firstPo,Math.max(0,suggestion-local));
 const buyGap=suggestion==null?null:Math.max(0,suggestion-local-committedPo);
 const executable=Number.isFinite(profit)&&cutoff>=asOf&&suggestion!=null?Math.min(local+committedPo,suggestion):null;
 const regularOrderDate=cutoff-30;
 const purchaseStatus=buyGap===null?'待核实':buyGap===0?'0 件':!Number.isFinite(profit)?fmt(buyGap)+' 件货源缺口，待复核利润':regularOrderDate<asOf?fmt(buyGap)+' 件货源缺口，常规下单已过截止':fmt(buyGap)+' 件';
 el('purchaseDecision').replaceChildren(...[
 ['采购下单',buyGap===null?'待核实':fmt(buyGap)+' 件','最晚下单 '+iso(regularOrderDate)+(!Number.isFinite(profit)?' · 待复核利润':'')+(regularOrderDate<asOf?' · 常规下单已过截止':''),regularOrderDate<asOf?(cutoff<asOf?'overdue':'due'):''],
 ['本班发货',suggestion===null?'待核实':fmt(suggestion)+' 件','截仓 / 最晚发货 '+iso(cutoff),cutoff<asOf?'overdue':''],
 ['预计可售',iso(arrival),'覆盖至 '+iso(Math.max(arrival,sCut-1))+' · 覆盖 '+Math.max(0,sCut-arrival)+' 天']
].map(([k,v,n,c])=>{
 const card=document.createElement('div');card.className='metric'+(c?' '+c:'');card.append(k);
 const value=document.createElement('b');value.textContent=v;
 const note=document.createElement('small');note.textContent=n;card.append(value,note);return card;
}));
 const messages=[];
 if(cutoff<asOf)messages.push('截仓日已过');
 if(gap==null){
  if(fa?.available==null)messages.push('缺少 FBA 当前可售记录，补货量待核实');
  else{
   const missing=timeline.find(day=>day<sCut&&seasonalForecast(day)==null);
   const counts=lookbacks.map(x=>x.n+' 天窗口 '+x.hits+' 天有记录').join('、');
   messages.push('FBA 当前可售 '+fmt(fa.available)+' 件'+(Number.isFinite(missing)?' · 自 '+iso(missing)+' 缺可用销量预测':' · 覆盖期缺少可用销量预测')+'。'+counts+'，补货量待核实');
  }
 }
 if(beforeMissing>0)messages.push('本班可售前预计已缺 '+fmt(beforeMissing)+' 件'+(firstZero!=null?'（'+iso(firstZero)+' 起）':''));
 if(suggestion!=null&&gap>suggestion)messages.push('本覆盖窗口仍缺 '+fmt(gap-suggestion)+' 件');
 if(buyGap>0)messages.push('现货与可按期验收的在单仍缺 '+fmt(buyGap)+' 件');
 if(!Number.isFinite(profit))messages.push('请输入本批预计贡献利润率以核算可执行量');
 el('alert').textContent=messages.join(' · ')||'按当前输入值试算，本班仍需确认截仓和交期。';
 const leadLabel=r.logistics?'曾核对海运 P80 '+r.logistics.seaDays+' 天＋上架 '+r.logistics.handlingDays+' 天':'时效默认 35 天海运＋15 天上架，须按这家店报价确认';
 el('basis').textContent=r.shop+' · '+r.sku+' · '+(r.name??'')+' · '+seasonal+(falling?'下降段':'')+' · 本批覆盖 '+Math.max(0,sCut-arrival)+' 天 · 截仓默认周五，请按订舱确认 · '+leadLabel;
 const values=[fmt(gap),factor.toFixed(2)+' · '+reason,fmt(suggestion),[iso(cutoff),cutoff<asOf?'overdue':''],iso(arrival),iso(Math.max(arrival,sCut-1)),[iso(regularOrderDate),regularOrderDate<asOf?(cutoff<asOf?'overdue':'due'):''],fmt(committedPo),fmt(buyGap),fmt(executable),fmt(missed)];
 el('decision').replaceChildren(makeRow(values));
 el('recent').replaceChildren(...lookbacks.map(x=>makeRow([x.n+' 天',x.a==null?'缺数据':x.a.toFixed(1),x.b==null?'缺数据':x.b.toFixed(1),x.ratio==null?'待核实':((x.ratio-1)*100).toFixed(1)+'%',x.coverage])));

 const recent30=lookbacks[0];
 const localTotal=r.local.length&&r.local.every(x=>x.total!=null)?r.local.reduce((n,x)=>n+Number(x.total),0):null;
 const localLocked=r.local.length&&r.local.every(x=>x.locked!=null)?r.local.reduce((n,x)=>n+Number(x.locked),0):null;
 const poPending=validPo.filter(p=>p.quantity_receive!=null).reduce((n,p)=>n+Number(p.quantity_receive),0);
 el('stockAsOf').textContent='Zlwl 查询 '+r.asOf.slice(0,16)+' 北京时间'+
   (fa?.source?' · FBA 来自 '+fa.source+' '+new Date(fa.queriedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):' · 快照');
 el('stockContext').textContent=r.shop+' · SKU '+r.sku+' · MSKU '+(r.msku||'—')+' · FNSKU '+r.fnsku;
 const cards=[
  ['本地仓可用',fmt(local),r.local.length?'在库 '+fmt(localTotal)+' · 锁定 '+fmt(localLocked):'本店专属可用量'],
  ['FBA 当前可售',fmt(fa?.available),fa?.total!=null?'领星 FBA 总库存 '+fmt(fa.total)+' 件，分项见下表':'预留、调仓和接收单列'],
  ['双仓可用合计',local==null||fa?.available==null?'待核实':fmt(local+Number(fa.available)),'FBA 可售可直接销售'],
  ['近 30 天销量',recent30.a==null?'待核实':fmt(recent30.sum),recent30.a==null?'缺日销记录':'观测 '+recent30.hits+' 天 · 日均 '+recent30.a.toFixed(1)]
 ];
 const stock=el('stock');
 stock.replaceChildren(...cards.map(([k,v,n])=>{
  const card=document.createElement('div');card.className='metric';card.append(k);
  const value=document.createElement('b');value.textContent=v;
  const note=document.createElement('small');note.textContent=n;card.append(value,note);return card;
 }));
 el('stockRelease').textContent=fa?'当前可售 '+fmt(fa.available)+' 件 · '+iso(asOf+7)+' 处理中 '+fmt(fa.processing)+' 件 · '+iso(asOf+14)+' 待调仓 '+fmt(fa.transfer)+' 件。'+(release?'按预计日期转入，仅试算。':'默认未抵扣，释放日为假设。'):'未查到可确认的 FBA 库存记录。';
 if(fa?.actualTransit!=null)el('stockRelease').textContent+=' 实际在途 '+fmt(fa.actualTransit)+' 件，与已发运分列；预计可售日未确认，库存图暂未抵扣。';
 el('warehouseRows').replaceChildren(
   ...(r.local.length?r.local.map(w=>makeRow(['专属本地仓 '+w.wid,fmt(w.available),fmt(w.locked),'—','—','—','—','—','—'])):[makeRow(['专属本地仓','0','0','—','—','—','—','—','—'])]),
   makeRow(['本地仓采购单合计','—','—','—','—','—','—','—',fmt(poPending)]),
   makeRow(['FBA · '+r.shop,fmt(fa?.available),fa?fmt(Number(fa.reserved??0)+Number(fa.processing??0)):'待核实',fmt(fa?.processing),fmt(fa?.transfer),fmt(fa?.shipped),fmt(fa?.actualTransit),fmt(fa?.receiving),'—'])
 );
 el('po').textContent=validPo.length?'待到货 '+fmt(poPending)+' 件。只有确认的验收可用日才用于分配，原预计到货日仅供参考。':'未查到同店铺、SKU、FNSKU 的未完成采购单。';
 el('poAvailability').replaceChildren(...[...orderUnits].map(([id,units])=>{
   const p=validPo.find(x=>x.order_sn===id);
   const label=document.createElement('label');
   label.textContent=id+' · 待到货 '+fmt(units)+' 件';
   const note=document.createElement('small');
   const ap=autoPrefill.get(id);
   note.textContent=ap?'系统预填 '+ap.day+' · '+ap.source+' P80 '+ap.days.toFixed(1)+' 天，可改 · 原预计 '+(p.expect_arrive_time||'未填写'):'原预计 '+(p.expect_arrive_time||'未填写')+' · 填写实际预计验收可用日';
   const input=document.createElement('input');
   input.type='date';input.min=iso(asOf);input.value=availableDates[id]??'';
   input.setAttribute('aria-label',id+' 验收可用日');
   input.addEventListener('change',()=>{availableDates[id]=input.value;render();});
   label.append(note,input);return label;
 }));
 function batchPolicy(day){
   const stage=phase(day), now=marketWeek(day), prev=marketWeek(day-21), drop=exact&&prev>0&&now/prev<.85;
   if(/待注销|不补货|停用/.test(r.shop))return [0,'店铺标记停补'];
   if(!Number.isFinite(profit))return [drop||stage==='淡季'?.65:.8,'利润率待核'];
   if(profit<=0)return [0,'贡献未转正'];
   if(profit<15||drop||stage==='淡季')return [profit<8?.6:.75,profit<15?'贡献偏低':drop?'需求回落':'淡季短补'];
   if(profit>=25&&stage==='旺季'&&aligned&&marketPulse>0)return [1.1,'旺季共振'];
   return [1,'正常覆盖'];
 }
 const batches=[];
 let elapsed=0;
 let commitedBalance=fa?Number(fa.available):null;
 let remainingLocal=local;
 let day=asOf;
 for(let ship=cutoff;ship+lead<=ending;){
   const sell=ship+lead;
   const first=ship===cutoff;
   const daysCovered=first?sCut-sell:cadenceAt(sell);
   const step=Math.max(7,Math.ceil(daysCovered/7)*7);
   const through=Math.min(ending,sell+daysCovered-1);
   for(;day<sell;day++){
     const need=seasonalForecast(day);
     if(need==null||commitedBalance==null)commitedBalance=null;
     else{commitedBalance+=supply(day);if(commitedBalance<need)elapsed+=need-commitedBalance;commitedBalance=Math.max(0,commitedBalance-need);}
   }
   let offset=0,gap=0;
   if(commitedBalance==null)gap=null;
   else for(const d of range(Math.max(sell,asOf),Math.max(0,through-Math.max(sell,asOf)+1))){
     const need=seasonalForecast(d);
     if(need==null){gap=null;break;}
     offset+=need-supply(d);
     gap=Math.max(gap,Math.ceil(offset-commitedBalance));
   }
   const [mult,cause]=batchPolicy(sell);
   let advised=gap==null?null:Math.floor(gap*mult);
   if(advised>gap)advised=Math.min(advised,gap+Math.floor((seasonalForecast(through)??0)*7));
   const expired=ship<asOf;
   const add=expired?0:advised??0;
   const fromLocal=remainingLocal==null?null:Math.min(remainingLocal,add);
   if(remainingLocal!=null)remainingLocal-=fromLocal;
   let fromPo=0;
   for(const p of poPools){
     if(p.day>ship||p.units<=0)continue;
     const used=Math.min(p.units,Math.max(0,add-(fromLocal??0)-fromPo));
     p.units-=used;fromPo+=used;
   }
   if(commitedBalance!=null)commitedBalance+=add;
   batches.push({ship,sell,through,order:ship-30,review:ship-1,stage:phase(sell),gap,mult,cause,advised,add,fromLocal,fromPo,
      uncovered:advised==null||fromLocal==null?null:Math.max(0,advised-fromLocal-fromPo),expired});
   ship+=step;
 }
 const plannedBatches=batches.filter(b=>b.add>0);

 el('annualSummary').textContent=batches.length+' 个复核窗口 · '+plannedBatches.length+' 个有建议量 · '+fmt(plannedBatches.reduce((n,b)=>n+b.add,0))+
   ' 件情景补入'+(batches.some(b=>b.gap==null)?' · 部分批次待补数据':'')+(elapsed>0?' · 模拟缺货约 '+fmt(elapsed)+' 件':'');
 const buyBatches=plannedBatches.filter(b=>(b.uncovered??0)>0||b.add>0);
 const totalBuy=buyBatches.reduce((n,b)=>n+(b.uncovered??0),0);
 const lateBuy=buyBatches.filter(b=>b.order<asOf).reduce((n,b)=>n+(b.uncovered??0),0);
 const undatedPo=validPo.reduce((n,p)=>n+Math.max(0,Number(p.quantity_receive)||0),0)-poPoolTotal;
 el('purchasePlanSummary').textContent='需新采购合计 '+fmt(totalBuy)+' 件 · 已过下单截止 '+fmt(lateBuy)+' 件 · 仍可正常下单 '+fmt(totalBuy-lateBuy)+' 件';
  el('purchasePlanFocus').textContent=buyBatches.length?('最近一批需下单 · 最晚下单 '+iso(buyBatches[0].order)+' · 截仓 '+iso(buyBatches[0].ship)+' · 预计可售 '+iso(buyBatches[0].sell)+' · 建议新采购 '+fmt(buyBatches[0].uncovered??0)+' 件'):'当前无建议新采购批次';
 el('purchasePlanToggle').textContent='查看全年采购计划明细（'+buyBatches.length+' 批）';el('purchasePlanNote').textContent='与上表「建议发货量」的区别：发货量只看本班发多少，这里按「下单 → 30 天备货 → '+lead+' 天到 FBA 可售」倒推每批最晚下单日和采购量，现货与已填验收日的在单逐批抵扣后还缺多少才下单。'+
   (undatedPo>0?'另有 '+fmt(undatedPo)+' 件在单未填验收可用日，暂未抵扣；补上日期可减少新采购。':'')+
   (fa?.shipped>0?'已发运 '+fmt(fa.shipped)+' 件在途未计入（预计到仓日未知），到仓后可再核减。':'');
 el('purchasePlanRows').replaceChildren(...buyBatches.map(b=>makeRow([
   [iso(b.order),b.expired?'overdue':b.order<asOf?'due':''],[b.expired?'overdue':b.order<asOf?'due':'',b.expired?'已错过（发货已过）':b.order<asOf?'下单已过截止 · 发货仍可（仅现货/在单/空运）':'可正常下单（剩 '+Math.round(b.order-asOf)+' 天）'],[iso(b.ship),b.expired?'overdue':''],iso(b.sell),iso(b.through),
   fmt(b.gap),fmt(b.advised),fmt(b.fromLocal),fmt(b.fromPo),fmt(b.order<asOf?0:b.uncovered)
 ])));
 planRows=buyBatches;
 renderPoPick();
 const major=el('marketLevel').value==='major';
 const displayed=major?majorMarket():ref;
 const displayScope=major?'水上运动大类参考':exact?'小类市场':'水上运动大类参考 · 小类缺独立周数据';
 el('marketSource').textContent=displayScope+' · '+(displayed?.keyword??'暂无代表词')+' · '+(aligned?'市场搜索和本店实销同向，短期预测已校正':'市场共振待验证')+' · 同比系数 '+(trend==null?'覆盖不足':trend.toFixed(2));
 el('chartSources').textContent='市场搜索取卖家精灵 ABA 周数据，按服务日期保留缺周。本店销量取 Zlwl 同店 SKU 的完整周。历史线按月日对齐到 2027，悬停看历史周实际年月日。市场与销量各自归一，预测使用销量的同一尺度。大类代表词仅辅助看季节，小类趋势用于细分预测。';
 const windows=r.category==='AA-07'?[['2027-04-04','2027-04-18','春季参考'],['2027-06-27','2027-07-11','夏季参考']]:[];
 const waveEl=el('waveWindows');
 waveEl.replaceChildren(...windows.map(([a,b,name])=>{
   const chip=document.createElement('span');chip.className='badge';chip.textContent=name+' '+a.slice(5)+' 至 '+b.slice(5);return chip;
 }));
 const planApplied=el('projectionMode').value==='planned';

 const plannedQuantity=planApplied?plannedBatches.reduce((n,b)=>n+b.add,0):0;
 const plannedArrivals=new Map(planApplied?plannedBatches.map(b=>[b.sell,b.add]):[]);
 const plannedDispatch=new Map(planApplied?plannedBatches.map(b=>[b.ship,(b.fromLocal??0)+b.fromPo]):[]);
 const purchaseArrivals=new Map();
 for(const [id,units] of orderUnits){
   const at=date(availableDates[id]);
   if(Number.isFinite(at)&&at>=asOf)purchaseArrivals.set(at,(purchaseArrivals.get(at)??0)+units);
 }
 let localCarry=local;
 const localLine=local==null?null:timeline.map(d=>{
   localCarry=Math.max(0,localCarry+(purchaseArrivals.get(d)??0)-(plannedDispatch.get(d)??0));return localCarry;
 });
 const localOut=planApplied?plannedBatches.reduce((n,b)=>n+(b.fromLocal??0)+b.fromPo,0):0;
 const forecastDays=timeline.map(seasonalForecast);
 let qty=fa?Number(fa.available):null;
 const fbaLine=timeline.map((d,i)=>{
   if(qty==null)return null;
   const demand=forecastDays[i];
   if(demand==null){qty=null;return null;}
   qty+=plannedArrivals.get(d)??0;
   qty+=supply(d);qty=Math.max(0,qty-demand);
   return Math.round(qty);
 });
 const hasForecast=forecastDays.some(Number.isFinite);
 const hasFba=fbaLine.some(Number.isFinite);
 const snapshotOnly=!hasFba&&fa!=null;
 if(snapshotOnly){const level=Number(fa.available);for(let i=0;i<fbaLine.length;i++)fbaLine[i]=level;}
 const noInventory=!hasFba&&!snapshotOnly&&!localLine&&!hasForecast;
 const inventoryState=el('inventoryState');
 inventoryState.hidden=hasFba&&!(!localLine);
 inventoryState.textContent=!fa?'未取得可确认的 FBA 记录。':!hasFba?'历史销量覆盖不足，FBA 仅显示快照点。':'本地仓缺少专属库存记录，本地仓线暂缺。';
 if(!hasForecast)inventoryState.textContent+=' 暂无可信日销预测。';
 el('inventoryBox').hidden=noInventory;
 el('chartScope').textContent=(planApplied?'蓝线按全年各批预计可售日入账，绿线按发货日扣减现货。蓝色圆点可悬停查看补入量和船期。':'蓝线按现有可确认货源推演。')+
   (planApplied&&plannedQuantity>localOut?' 其中 '+fmt(plannedQuantity-localOut)+' 件货源待落实。':'')+' 棕色虚线为当日预计需求量。纵轴统一为件，缺货看 FBA 预计结余和缺口标记。';
 const weeklySales=[2025,2026].map(year=>{
   const dates=Object.keys(r.week).filter(d=>d.startsWith(String(year))).sort();
   if(!dates.length)return [];
   const start=date(dates[0]),last=date(dates.at(-1));
   const weekly=[];
   for(let d=start;d<=last;d+=7){
     const observed=iso(d),point=r.week[observed];
     weekly.push({x:date('2027'+observed.slice(4)),value:point?Number(point[0]):null,observed,coverage:point?.[1]??0});
   }
   return weekly;
 });
 const salesCoverage=weeklySales.map((rows,i)=>{
   const points=rows.filter(p=>p.value!=null),complete=points.filter(p=>p.coverage===7).length;
   return (2025+i)+' 年 '+points.length+' 周有记录（'+complete+' 个完整周）';
 }).join(' · ');
 el('chartSources').textContent='市场搜索取卖家精灵 ABA 周数据；口径和日期按来源显示。销量取 Zlwl 同店 SKU，'+salesCoverage+
   '。只覆盖部分日期的周以圆点显示已记录销量，悬停显示覆盖天数。缺周留空。历史线按月日对齐到 2027；搜索和销量各自归一，预测使用销量的同一尺度。';
 const weeklyMarket=[2025,2026].map(y=>(displayed?.search??[]).filter(p=>p.date.startsWith(String(y))).map(p=>({
   x:date('2027'+p.date.slice(4)),value:p.value,observed:p.date
 })));
 const forecast=timeline.map((d,i)=>i%7===0?{x:d,value:forecastDays[i]==null?null:forecastDays[i]*7,observed:iso(d)}:null).filter(Boolean);
 const seriesPeak=arrays=>Math.max(1,...arrays.flat().filter(p=>Number.isFinite(p.value)).map(p=>p.value));
 const marketPeak=seriesPeak(weeklyMarket),salesPeak=seriesPeak([...weeklySales,forecast]);
 const graph=(series,max)=>series.map(p=>({...p,y:p.value==null?null:p.value*100/max}));
 const lines=[];
 const colors=['#176aa8','#bb631a'];
 for(let i=0;i<2;i++){
   const y=2025+i;
   if(weeklyMarket[i].some(p=>p.value!=null))lines.push({label:y+' 市场搜索',data:graph(weeklyMarket[i],marketPeak),borderColor:colors[i],borderDash:[5,4],unit:'次/周'});
   if(weeklySales[i].length)lines.push({
     label:y+' 本店销量',data:graph(weeklySales[i],salesPeak),borderColor:colors[i],unit:'件/周',
     pointRadius:context=>context.raw?.coverage<7&&context.raw?.value!=null?3:0,
     segment:{borderDash:context=>context.p0.raw?.coverage<7||context.p1.raw?.coverage<7?[3,3]:undefined}
   });
 }
 if(hasForecast)lines.push({label:'2027 预测销量',data:graph(forecast,salesPeak),borderColor:'#7353a2',unit:'件/周'});
 const pointList=list=>timeline.map((d,i)=>({x:d,y:list[i],value:list[i]}));
 const inventoryLines=[];
 if(hasFba||snapshotOnly)inventoryLines.push({label:snapshotOnly?'FBA 当前可售（销量覆盖不足）':'FBA 预计可售',data:pointList(fbaLine),borderColor:'#176aa8',borderDash:snapshotOnly?[6,4]:undefined,unit:'件',pointRadius:0});
 if(localLine)inventoryLines.push({label:'本地仓预计结余',data:pointList(localLine),borderColor:'#17846d',stepped:true,unit:'件'});
 if(hasForecast)inventoryLines.push({label:'当日预计需求量',data:pointList(forecastDays),borderColor:'#aa711c',borderDash:[5,4],unit:'件'});
 const arrivals=planApplied?batches.flatMap((b,index)=>{
   const y=fbaLine[b.sell-asOf];
   return b.add>0&&Number.isFinite(y)?[{x:b.sell,y,value:b.add,batch:index+1,ship:b.ship,order:b.order,through:b.through}]:[];
 }):[];
 if(arrivals.length)inventoryLines.push({
   label:'批次补入',type:'scatter',data:arrivals,borderColor:'#fff',backgroundColor:'#176aa8',
   pointBorderWidth:1.5,pointRadius:4,pointHoverRadius:6,pointHitRadius:8,order:-1,unit:'件'
 });
 const marks=[[asOf,'快照','#a71d38'],[cutoff,'本班发货','#276887'],[arrival,'本班可售','#22705f']];
 if(firstZero!=null)marks.push([firstZero,'首次缺口','#a75020']);
 const batchState=suggestion==null?'货量待核':suggestion===0?'本班建议发货 0 件':plannedQuantity===0?'仅看现有货源情景':'建议发货 '+fmt(suggestion)+' 件，仍须核对货源';
 const milestones=[
   [cutoff-30,'最晚下单','按 30 天备货试算'+(cutoff-30<asOf?'，已过截止':''),'#5f7182'],
   [cutoff-1,'发货前复核','核对最新销量、FBA 可售、本地现货和在途。','#7d5c39'],
   [cutoff,'最晚发货 / 截仓',batchState,'#276887'],
   [arrival,plannedQuantity>0?'本班预计可售':'本班可售参考',batchState,'#22705f'],
   [cutoff+7,'下一班参考截仓','按一周一班试算，需确认实际船期。'],
   [arrival+7,'下一班预计可售','供判断跳过本班会缺多少。'],
   [cutoff+cadence-1,'下次常规复盘','按 '+cadence+' 天复核周期；如提前出现缺口，可改用更近船班。','#7d5c39']
 ];
 if(release&&fa?.processing>0)milestones.push([asOf+7,'处理中预计可售','预计 '+fmt(fa.processing)+' 件，释放日为估算。','#22705f']);
 if(release&&fa?.transfer>0)milestones.push([asOf+14,'待调仓预计可售','预计 '+fmt(fa.transfer)+' 件，释放日为估算。','#22705f']);
 if(firstZero!=null)milestones.push([firstZero,'预计缺货','在本班货预计可售前出现缺口。','#a75020']);
 for(const [a,b,name] of windows)milestones.push([date(a),name+'窗口',a+' 至 '+b+' · 历史市场参考']);
 milestones.sort((a,b)=>a[0]-b[0]);
 el('shippingMilestones').replaceChildren(...milestones.map(([day,label,basis])=>makeRow([iso(day),label,basis])));
 plot(lines,inventoryLines,asOf,projectionEnd,windows,marks);
}
function makeRow(values){const row=document.createElement('tr');for(const v of values){const td=document.createElement('td');if(Array.isArray(v)){td.textContent=String(v[0]);if(v[1])td.className=v[1];}else td.textContent=String(v);row.append(td);}return row}

function plot(sales,stock,start,end,windows,marks){
 for(const c of charts)c.destroy();
 charts=[];
 const x={type:'linear',min:start,max:end,ticks:{maxTicksLimit:period==='annual'?13:8,callback:v=>iso(Math.round(v)).slice(5)}};
 const primary={beginAtZero:true,afterFit:s=>{s.width=56;}};
 const right=display=>({position:'right',display:true,beginAtZero:true,border:{display},afterFit:s=>{s.width=55;},
  ticks:{display},grid:{drawOnChartArea:false},title:{display,text:'需求（件/日）'}});
 const opts=(left,secondary)=>({responsive:true,maintainAspectRatio:false,animation:false,layout:{padding:{top:30}},
  interaction:{mode:'nearest',axis:'x',intersect:false},scales:{x,y:left,demandAxis:right(secondary)},
  plugins:{legend:{position:'bottom',labels:{usePointStyle:true,boxWidth:9}},
   tooltip:{callbacks:{
    title:v=>v[0].raw.observed??iso(v[0].parsed.x),
    label:v=>v.raw.batch?'第 '+v.raw.batch+' 批补入 · '+fmt(v.raw.value)+' 件':v.dataset.label+' · '+fmt(v.raw.value)+' '+v.dataset.unit,
    afterLabel:v=>v.raw.batch?['最晚下单 '+iso(v.raw.order),'最晚发货 '+iso(v.raw.ship),'覆盖至 '+iso(v.raw.through)]:v.raw.coverage!=null?'本周记录 '+v.raw.coverage+' / 7 天':undefined
   }}}});
 const axes=(markers,bands)=>({id:'shippingDates',
  beforeDatasetsDraw(c){
   const {ctx,scales,chartArea}=c;ctx.save();ctx.fillStyle='rgba(38,110,147,.09)';
   for(const [a,b] of bands){
     const left=scales.x.getPixelForValue(Math.max(start,date(a))),right=scales.x.getPixelForValue(Math.min(end,date(b)));
     if(right>left)ctx.fillRect(left,chartArea.top,right-left,chartArea.height);
   }
   ctx.restore();
  },
  afterDatasetsDraw(c){
   const {ctx,scales,chartArea}=c;ctx.save();ctx.font='12px system-ui';
   const rightEdges=[-Infinity,-Infinity];
   for(const [d,label,color] of [...markers].sort((a,b)=>a[0]-b[0])){
     if(d<start||d>end)continue;
     const x=scales.x.getPixelForValue(d);
     ctx.strokeStyle=color;ctx.fillStyle=color;ctx.setLineDash([3,5]);ctx.beginPath();
     ctx.moveTo(x,chartArea.top);ctx.lineTo(x,chartArea.bottom);ctx.stroke();
     const text=label+' '+iso(d).slice(5);
     const width=ctx.measureText(text).width;
     const left=Math.max(chartArea.left,Math.min(x+4,chartArea.right-width));
     const row=rightEdges.findIndex(right=>left>=right+8);
     if(row<0)continue;
     ctx.fillText(text,left,chartArea.top-6-row*15);
     rightEdges[row]=left+width;
   }
   ctx.restore();
  }
 });
 const style=data=>data.map(d=>({pointRadius:d.data.filter(p=>p.y!=null).length<3?3:0,pointHoverRadius:4,spanGaps:false,...d}));
 charts.push(new Chart(el('demand'),{type:'line',data:{datasets:style(sales)},options:opts({...primary,min:0,max:100,title:{display:true,text:'相对指数'}},false),plugins:[axes(marks.slice(0,1),windows)]}));
 if(!el('inventoryBox').hidden)charts.push(new Chart(el('inventory'),{type:'line',data:{datasets:style(stock)},options:opts({...primary,title:{display:true,text:'库存（件）'}},false),plugins:[axes(marks,[])]}));

}
el('category').onchange=()=>{
 for(const key of facets)el(key).value='';
 el('sku').value='';
 refreshSkus();
};
for(const key of facets)el(key).addEventListener('input',refreshSkus);
el('sku').addEventListener('input',()=>{
 refreshSkuOptions();
 loadSku();
});
el('sku').addEventListener('keydown',event=>{
 if(event.key!=='Enter')return;
 const options=refreshSkuOptions();
 if(options.length!==1)return;
 event.preventDefault();
 el('sku').value=options[0];
 loadSku();
});
for(const id of ['cutoff','lead','profit','off','release','marketLevel','projectionMode','coverageMode','coverageDate','poDate','poThrough'])el(id).onchange=render;
for(const id of ['annual','near'])el(id).onclick=()=>{
 period=id;
 for(const k of ['annual','near'])el(k).setAttribute('aria-pressed',String(id===k));
 render();
};

function clearFilters(){
 el('category').value='';
 syncCategoryClear();
 for(const key of facets)el(key).value='';
 el('sku').value='';
 refreshSkus();
}
el('clearFilters').addEventListener('click',clearFilters);
function syncCategoryClear(){el('categoryClear').hidden=!el('category').value;}
el('category').addEventListener('change',syncCategoryClear);
el('categoryClear').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();el('category').value='';syncCategoryClear();refreshSkus();});
const localLive=location.origin==='http://127.0.0.1:8770';
let liveKey='', manuallyLoaded=false;
function useLocalRecords(saved,preserveFilters){
 const selected=el('sku').value;
 const category=el('category').value;
 records=saved.records;
 markets.clear();
 for(const item of saved.market)markets.set(item.code,item);
 displayedKey=undefined;
 loadCategoryOptions();
 if(preserveFilters){
   if(seed.groups.some(g=>g.code===category))el('category').value=category;
    syncCategoryClear();
   refreshSkus();
   if(matchedSkus.has(selected)){
     el('sku').value=selected;
     refreshSkuOptions();
     loadSku();
   }
 }else{
   drafts.clear();
   clearFilters();
 }
}
async function loadDatabaseSnapshot(){
 if(manuallyLoaded)return;
 const status=el('snapshotStatus');
 try{
   const response=await fetch('/api/water-sku-snapshot',{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const {data,refreshing,error}=await response.json();
   if(manuallyLoaded)return;
   if(data&&data.revision!==liveKey){
     useLocalRecords(data,!!liveKey);
     liveKey=data.revision;
     el('dataSource').textContent='美国站 · 水上运动 · Zlwl 只读快照';
   }
   status.textContent=error||(refreshing?(liveKey?'正在从 Zlwl 更新，暂用上次快照。':'正在从 Zlwl 只读加载。'):
     ('Zlwl 查询时间 '+(data?.asOf?.slice(0,16)??'待定')+' 北京时间'));
   if(refreshing)setTimeout(loadDatabaseSnapshot,1500);
 }catch{status.textContent='暂时无法读取本机 Zlwl 快照。可载入本机快照文件。';}
}
el('snapshot').addEventListener('change',async event=>{
 const input=event.target,file=input.files[0];
 if(!file)return;
 try{
  if(file.size>45e6)throw Error('快照文件超过 45 MB');
  const saved=JSON.parse(await file.text());
  if(!Array.isArray(saved.records)||!Array.isArray(saved.market)||
    !saved.records.every(r=>typeof r.shop==='string'&&typeof r.sku==='string'&&Array.isArray(r.fa)&&Array.isArray(r.local)&&Array.isArray(r.po)&&r.week&&r.recent))throw Error('快照结构无效');
  manuallyLoaded=true;
  useLocalRecords(saved,false);
  el('dataSource').textContent='美国站 · 水上运动 · 本机载入快照';
  el('snapshotStatus').textContent='已载入 '+records.length+' 条店铺 SKU 记录，数据仅在当前页面使用。';
 }catch(error){el('snapshotStatus').textContent='快照未载入：'+error.message;}
 finally{input.value='';}
});
const frameHeight=()=>{if(window.parent!==window)window.parent.postMessage({type:'shipping-sku-height',height:document.querySelector('main').getBoundingClientRect().height+55},'*');};
new ResizeObserver(frameHeight).observe(document.querySelector('main'));
refreshSkus();
if(localLive)loadDatabaseSnapshot();

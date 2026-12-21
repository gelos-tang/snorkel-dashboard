// Windows selected from the 52-week US sample. Product eligibility is reviewed separately.
const shippingReviews = {
  AA:['双峰候选','成人泳镜春季波幅小，暑期增长明显。春季只作小批试销。',[4,4,6,7]],
  AB:['单季','滑雪眼镜集中在冬季，年末与 1 月高位连续。'],
  AC:['单季','系泊绳从春季走高，5 月后延续至夏季。'],
  AD:['多峰','沙滩帐篷 3 月走高、4 月回落、暑期再升。',[3,3,5,7]],
  AE:['多峰','负重手环在年初及初夏分别走高，核实同款库存。',[1,1,5,6]],
  AF:['待验证','球拍 6 月有单周尖峰，握把带还需要独立销售数据。'],
  AG:['待验证','雪挡有多次短促冲高，需按车型和降雪预报复核。'],
  AH:['多峰','收纳袋有秋季、年末和春夏多波需求。此款按黑五前后和年末试算。',[10,11,12,12]],
  AJ:['多峰','门廊鹅服饰有冬、春、夏多波需求。夏季主题款跨季承接能力待验证。'],
  AK:['分节日','蛛网集中在万圣节，圣帕特里克节鹅服另按专属曲线判断，两款库存独立。'],
  AL:['多峰','自动铅笔套装在返校季与年末走高，仅适用于可全年销售的包装。',[7,8,11,12]],
  AM:['单季','木雕工具 12 月礼赠峰集中，次年小幅回升。'],
  AN:['待验证','摆动锯片全年波动，缺少稳定的第二个档期。'],
  AP:['单季','按摩仪 12 月礼赠峰突出，其他周波幅较小。'],
  AQ:['待验证','电动修脚器多次短促抬升，需用成交量复核。'],
  AR:['待验证','口腔清洁工具有间歇性上涨，样本末端高点仍需跟踪。'],
  AS:['长旺季','双肩妈咪包春夏长期高位，按库存覆盖天数滚动补货。'],
  AT:['双峰候选','挂脖风扇春季小幅升温，夏季主峰明显，需结合气温复核。',[3,3,6,7]]
};
const batchProducts=new Set([6,101,104,105,108,111,118]);

function shippingPair(code){
  const bounds=shippingReviews[code]?.[2];
  if(!bounds)return null;
  const values=majorWeeklyReferences[code].values;
  const peakIn=(from,to,after=-1)=>{
    let best=-1;
    values.forEach(([date,value],i)=>{
      const month=Number(date.slice(5,7));
      if(i>after&&month>=from&&month<=to&&value>0&&(best<0||value>values[best][1]))best=i;
    });
    return best;
  };
  const first=peakIn(bounds[0],bounds[1]);
  const second=peakIn(bounds[2],bounds[3],first);
  if(first<1||second-first<4)return null;
  const low=Math.min(...values.slice(first+1,second).map(row=>row[1]));
  const drop=1-low/values[first][1];
  if(drop<0.15||values[second][1]<low*1.4)return null;
  const rising=i=>values[i-2][1]<values[i-1][1]&&values[i-1][1]<values[i][1];
  const baseline=Math.min(...values.slice(Math.max(0,first-12),first).map(row=>row[1]).filter(Boolean));
  const strong=first>=2&&rising(first)&&values[first][1]>=baseline*1.4;
  return {first:values[first][0],second:values[second][0],drop,strong};
}

function shippingPlan(p){
  if(!batchProducts.has(p.id))return null;
  const code=productCategoryCodes.get(p.id).slice(0,2);
  const pair=shippingPair(code);
  if(!pair)return null;
  const year=p.calc.peakStart.getFullYear();
  const project=stamp=>{
    const date=parsePlanDate(year+stamp.slice(4));
    return weekStart(addDays(date,3));
  };
  const early=project(pair.first),late=project(pair.second);
  const first=subDays(early,SCHED_DEF.P);
  const review=addDays(early,7);
  const ready=subDays(late,SCHED_DEF.P);
  const transit=p.calc.shipDays+p.calc.arrivalBuffer;
  const deadline=subDays(ready,transit);
  const reorder=subDays(deadline,STAGE.production);
  const nodes=[
    ['首批上架',first,'#205da2'],['库存复盘',review,'#80551e'],
    ['二次补货',reorder,'#76449a'],['最晚发货',deadline,'#aa432d']
  ].map(([label,date,color])=>({label,date,color})).sort((a,b)=>a.date-b.date);
  return {p,code,pair,early,late,first,review,ready,deadline,reorder,nodes,firstShip:subDays(first,transit)};
}

function waveLabel(code){
  const review=shippingReviews[code];
  if(!review[2])return review[0];
  const pair=shippingPair(code);
  return !pair?'待验证':pair.strong?review[0]:'双峰候选';
}

function supplyLabel(p){
  if(p.moldType==='reorder')return '老品 · 补货';
  return p.calc.supplyRoute==='stock'?'新品 · 现货':'新品 · 开模';
}

function batchCard(plan){
  const {p,pair,early,late,first,review,reorder,ready,deadline,nodes,firstShip}=plan;
  const gap=daysBetween(review,reorder);
  const decision=review>deadline?'复盘时已过海运截止，需提前锁量或核对快船。'
    :gap<0?'二批需在复盘前 '+(-gap)+' 天预留产能，复盘后还有 '+daysBetween(review,deadline)+' 天定量发货。'
    :'复盘后还有 '+gap+' 天确认二批订单。';
  const delta=daysBetween(first,p.calc.launch);
  const fit=delta>0?'现有上架晚 '+delta+' 天，首波需核实交期。':delta<0?'现有上架早 '+(-delta)+' 天。':'与现有上架日一致。';
  const lead=schedChain(p,getScheduleOptions(p),'actual').critical;
  const startLabel=p.moldType==='reorder'?'补货确认':'调研启动';
  const status=firstShip<WORK_TODAY?'首批发货截止已过。':subDays(first,lead)<WORK_TODAY?'从零启动已赶不上首批，需确认实际进度或现货。':'';
  return `<section class="wave-card" data-batch="${p.id}">
    <div><b>分批发货试算 · ${supplyLabel(p)}</b>　${early.getFullYear()} 年 · 第一波 ${fmt(early)} → 第二波 ${fmt(late)} · 峰间回落 ${Math.round(pair.drop*100)}% · ${waveLabel(plan.code)}</div>
    <div class="wave-dates">${nodes.map(n=>`<div style="--wave:${n.color}">${n.label}<strong>${planDateString(n.date)}</strong></div>`).join('')}</div>
    <div>${startLabel} ${planDateString(subDays(first,lead))}（${lead} 天） · 首批最晚发货 ${planDateString(firstShip)} · 二批可售目标 ${planDateString(ready)}　${fit}${status}</div>
    <strong>${decision}</strong>
    <details><summary>补货量试算与倒排依据</summary>
      <p>按 ${pair.first} 和 ${pair.second} 所在周的月日映射到计划年最近的周日。峰前 ${SCHED_DEF.P} 天可售，首峰后一周复盘。二次补货为最晚启动备货日。二批倒推海运 ${p.calc.shipDays} 天、到港上架 ${p.calc.arrivalBuffer} 天、备货 ${STAGE.production} 天。首次开发与生产需另核实。</p>
      <div class="wave-inputs">${['复盘后至季末需求','安全库存','可售库存','按时可售在途'].map(label=>`<label>${label}<input type="number" min="0" step="1" placeholder="件" required></label>`).join('')}</div>
      <output>填写四项后估算二批数量</output>
    </details>
  </section>`;
}

const inventoryDrafts=new Map();
document.addEventListener('input',event=>{
  const card=event.target.closest('.wave-card');
  if(!card)return;
  const inputs=[...card.querySelectorAll('input')];
  inventoryDrafts.set(card.dataset.batch,inputs.map(input=>input.value));
  const [need,safety,stock,inbound]=inputs.map(input=>input.valueAsNumber);
  card.querySelector('output').textContent=inputs.every(input=>input.validity.valid)?
    '建议二批补货 '+Math.max(0,need+safety-stock-inbound).toLocaleString('zh-CN')+' 件':'请填写四个非负整数';
});

function drawBatchCard(box,p){
  const plan=shippingPlan(p);
  if(!plan)return;
  box.insertAdjacentHTML('beforeend',batchCard(plan));
  const draft=inventoryDrafts.get(String(p.id));
  if(draft){
    box.querySelector('.wave-card details').open=true;
    const inputs=box.querySelectorAll('.wave-inputs input');
    inputs.forEach((input,i)=>input.value=draft[i]);
    inputs[0].dispatchEvent(new Event('input',{bubbles:true}));
  }
}

function waveTrack(plan,visible,position){
  const nodes=plan.nodes.filter(n=>visible(n.date));
  return nodes.map((n,i)=>{
    const x=position(n.date);
    return `<span class="wave-pin" title="${n.label} · ${planDateString(n.date)}" style="left:${x}%;top:${i*20+2}px;color:${n.color}"><b style="transform:translateX(${x>80?'-100%':'0'})">${n.label} ${fmt(n.date)}</b></span>`;
  }).join('');
}

function waveLane(p){
  const plan=shippingPlan(p);
  if(!plan)return '';
  const marks=waveTrack(plan,ganttVisible,ganttPct);
  if(!marks)return '';
  return `<div class="wave-row" data-wave-row="${p.id}"><div>分批试算 · ${supplyLabel(p)}<small>${plan.early.getFullYear()} 年 · ${fmt(plan.early)} / ${fmt(plan.late)} 两波</small></div><section>${marks}</section></div>`;
}

function renderWaveCalendar(widths){
  document.getElementById('cal-waves')?.remove();
  const plans=filteredProducts({includeDrafts:true}).map(shippingPlan).filter(Boolean);
  const rows=plans.map(plan=>{
    const marks=waveTrack(plan,calVisible,date=>calPosition(date,widths)*100);
    return marks?`<div class="cal-board-row" data-wave-cal="${plan.p.id}"><div class="cal-board-label"><span>${plan.p.name}<br><small>${supplyLabel(plan.p)}</small></span></div><section class="cal-board-track">${marks}</section></div>`:'';
  }).join('');
  if(!rows)return;
  document.getElementById('cal-board').insertAdjacentHTML('beforeend',
    '<div id="cal-waves"><h4>分批发货试算 · 含候选商品</h4>'+rows+'</div>');
  const [start,end]=calPeriod();
  const events=plans.flatMap(plan=>plan.nodes.map(n=>({...n,name:plan.p.name})))
    .filter(n=>n.date>=start&&n.date<=end).sort((a,b)=>a.date-b.date);
  if(events.length)document.getElementById('cal-context').insertAdjacentHTML('beforeend',
    '<details class="wave-events" '+(calLevel==='year'?'':'open')+'><summary>分批试算 · '+events.length+' 个节点</summary>'+
    events.map(n=>'<div>'+planDateString(n.date)+'　'+n.name+' · '+n.label+'</div>').join('')+'</details>');
}

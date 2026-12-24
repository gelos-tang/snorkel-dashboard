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
  const windows=code==='AA'?waterWindows(year):null;
  const early=windows?windows[0].start:project(pair.first),late=windows?windows[1].start:project(pair.second);
  const trial=subDays(early,SCHED_DEF.P);
  const first=code==='AA'&&p.calc.launch<trial?p.calc.launch:trial;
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
  if(waterExamples[p.id]){waterFlow(box,p);return;}
  box.insertAdjacentHTML('beforeend',batchCard(plan));
  const draft=inventoryDrafts.get(String(p.id));
  if(draft){
    box.querySelector('.wave-card details').open=true;
    const inputs=box.querySelectorAll('.wave-inputs input');
    inputs.forEach((input,i)=>input.value=draft[i]);
    inputs[0].dispatchEvent(new Event('input',{bubbles:true}));
  }
}

const routeNames={mold:'新品开模',stock:'新品现货',reorder:'老品补货'};
const routeSelection={anchor:'',form:'all'};

function buildRouteScenarios(){
  const scenarios=[];
  const available=filteredProducts({includeDrafts:true});
  for(const group of categoryPreviewGroups.filter(isSelectedMajor)){
    const items=available.filter(p=>productCategoryCodes.get(p.id).startsWith(group.code+'-'));
    const sample=items.find(p=>p.candidate)||items[0]||previewCandidates.find(p=>p.catId===group.code);
    function add(key,label,date,launch,source,linked,uncertain=false){
      const id=group.code+'-'+key;
      const windowLaunch=launch;
      const routes=Object.entries(routeNames).map(([form,name])=>{
        const members=linked.filter(p=>p.calc.supplyRoute===form);
        const basis=members[0]||sample;
        const launch=group.code==='AA'&&key==='first'&&members.length?shippingPlan(basis).first:windowLaunch;
        const model={...basis,moldType:form==='reorder'?'reorder':'new'};
        const opts={...getScheduleOptions(basis),supplyRoute:form,targetLaunch:planDateString(launch)};
        const chain=schedChain(model,opts,'actual');
        const arrive=subDays(launch,opts.arrivalBuffer);
        const ship=subDays(arrive,chain.seaD);
        const order=subDays(ship,STAGE.production);
        const start=subDays(launch,chain.critical);
        const days=daysBetween(WORK_TODAY,start);
        const status=days<0?'已错过':days<=7?'时间紧张':'可执行';
        return {form,name,members,days,status,start,order,ship,arrive,launch,lead:chain.critical,
          sea:chain.seaD,buffer:opts.arrivalBuffer,coast:basis.shipMode==='west'?'美西':'美东'};
      });
      scenarios.push({id,group,label,date,source,uncertain,routes,linked});
    }
    const pair=shippingPair(group.code);
    const plan=items.map(shippingPlan).find(Boolean);
    if(pair&&plan){
      const common=items.filter(p=>batchProducts.has(p.id));
      const weak=waveLabel(group.code)==='双峰候选';
      add('first','第一波',plan.early,subDays(plan.early,SCHED_DEF.P),group.code==='AA'?'已关联商品优先保留较早上架日':'历史峰周前 14 天可售',common,weak);
      add('second','第二波',plan.late,plan.ready,'独立启动比较 · 同款续单走老品补货',common,weak);
    }
    for(const p of items){
      if(group.code==='AA'&&pair&&plan)continue;
      if(!p.candidate){
        if(!shippingPlan(p))add(p.id,p.name+' · 返单',p.calc.peakStart,p.calc.launch,'原补货窗口',[p],true);
        continue;
      }
      const start=p.calc.peakStart;
      const selected=scheduleWeeklySelection(p,start);
      const event=festivalPlanningDate(selected.config,p,start);
      const advice=productWeeklySuggestion(selected,p,start,SCHED_DEF);
      const source=advice?'预计起量 '+fmt(advice.entry)+' · 提前 14 天':'按现有上架目标试算 · 起量待验证';
      add(p.id,p.anchor,event,advice?.launch||p.calc.launch,source,[p],!advice||advice.provisional);
    }
    if(group.code==='AJ'){
      // Seasonal clothing cannot be assigned to a different holiday solely from category demand.
      for(const [month,label] of [[1,'冬季波段'],[5,'春季波段'],[6,'夏季波段']]){
        const values=majorWeeklyReferences[group.code].values.filter(([d])=>Number(d.slice(5,7))===month);
        if(!values.length)continue;
        const stamp=values.reduce((a,b)=>a[1]>=b[1]?a:b)[0];
        const date=weekStart(addDays(parsePlanDate(sample.calc.peakStart.getFullYear()+stamp.slice(4)),3));
        add('season'+month,label,date,subDays(date,SCHED_DEF.P),'大类峰周 · 款式适用性待核实',[],true);
      }
    }
    if(!scenarios.some(s=>s.group===group)){
      add('general',sample.anchor,sample.calc.peakStart,sample.calc.launch,'大类排期参考',[],true);
    }
  }
  return scenarios;
}

function chooseRouteScenario(scenarios,code){
  const active=scenarios.find(s=>s.id===routeSelection.anchor&&(!code||s.group.code===code))
    ||scenarios.find(s=>s.group.code===code)||scenarios[0];
  if(active)routeSelection.anchor=active.id;
  return active;
}

function routeControls(scenarios,active){
  const option=(id,name,value)=>`<option value="${id}" ${id===value?'selected':''}>${name}</option>`;
  return `<div class="route-controls">
    <label>大类<select data-route-field="group">${[...new Set(scenarios.map(s=>s.group))].map(g=>option(g.code,g.name,active.group.code)).join('')}</select></label>
    <label>档期<select data-route-field="anchor">${scenarios.filter(s=>s.group===active.group).map(s=>option(s.id,s.label+' · '+fmtFull(s.date),active.id)).join('')}</select></label>
    <label>路径<select data-route-field="form">${Object.entries({all:'全部路径',...routeNames}).map(([key,name])=>option(key,name,routeSelection.form)).join('')}</select></label>
    <span>${active.source}</span>${active.uncertain?'<b class="route-caution">需求待验证</b>':''}</div>`;
}

function routeTable(active,paths){
  const body=paths.map(r=>{
    const members=r.members.map(p=>`<div>${p.name}<small>${isScheduleDraft(p)?'草案':p.scheduleOverride?'已确认':'原计划'}上架 ${planDateString(p.calc.launch)}</small></div>`).join('');
    const gap=r.days<0?'已过 '+(-r.days)+' 天':'余 '+r.days+' 天';
    return `<tr data-model="${r.form}"><td><b>${r.name}</b><small>${r.coast} · ${r.lead} 天</small></td>
      <td>${planDateString(r.start)}<small>${gap}</small></td><td>${planDateString(r.order)}</td>
      <td class="route-ship">${planDateString(r.ship)}</td><td>${planDateString(r.arrive)}</td><td>${planDateString(r.launch)}</td>
      <td><b data-readiness="${r.status}">${r.status}</b></td><td>${members||'仅试算'}</td></tr>`;
  }).join('');
  return `<div class="route-scroll"><table class="route-table"><thead><tr>${['供货路径','最晚启动','最晚备货','最晚发货','预计到港','试算上架','从零启动','关联商品'].map(n=>'<th>'+n+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function routeBars(paths){
  const first=Math.min(...paths.map(r=>+r.start));
  return paths.map(r=>{
    const percent=d=>100*(d-first)/(r.launch-first);
    const bar=(a,b,name,color)=>b>a?`<span style="width:${percent(b)-percent(a)}%;background:${color}" title="${name} ${planDateString(a)} 至 ${planDateString(b)}">${name}</span>`:'';
    return `<div class="route-bar"><b>${r.name}</b><div style="padding-left:${percent(r.start)}%">${bar(r.start,r.order,'开发确认','#cfdef9')}${bar(r.order,r.ship,'备货','#fee4bb')}${bar(r.ship,r.arrive,'海运','#abdcf2')}${bar(r.arrive,r.launch,'上架','#b4ead9')}</div></div>`;
  }).join('');
}

function routeCalendar(paths){
  const events=new Map();
  for(const path of paths){
    for(const [key,title] of Object.entries({start:'启动',order:'备货',ship:'发货',arrive:'到港',launch:'上架'})){
      const date=path[key];
      if(!calVisible(date))continue;
      const id=planDateString(date)+' '+title;
      if(!events.has(id))events.set(id,[]);
      events.get(id).push(path.name);
    }
  }
  return '<div class="route-dates">'+([...events].sort(([a],[b])=>a.localeCompare(b)).map(([key,names])=>
    '<div><b>'+key+'</b><small>'+names.join(' / ')+'</small></div>').join('')||'本期没有该档期节点，请切换日历日期范围。')+'</div>';
}

function renderRoutePreview(view,groupCode){
  stockChart?.destroy();stockChart=null;waterChart?.destroy(); waterChart=null;
  const host=document.getElementById('routes-'+view);
  if(view==='shipping'){
    if(!host.querySelector('.shipping-workspace-nav'))mountShippingWorkspace(host,groupCode||'AA');
    const frame=host.querySelector('.integrated-water-shipping');
    if(frame)refreshShippingProductPlans(frame.contentDocument);
    return;
  }
  const scenarios=buildRouteScenarios();
  const active=chooseRouteScenario(scenarios,groupCode);
  if(!active){host.innerHTML='请选择大类';return;}
  const paths=active.routes.filter(r=>routeSelection.form==='all'||routeSelection.form===r.form);
  const full=view==='shipping';
  const count=new Set(scenarios.map(s=>s.group.code)).size;
  const title=full?'发货判断':'供货路径试算';
  host.innerHTML=`<div class="route-title"><strong>${title}</strong><span>${count} 个大类 · ${scenarios.length} 个档期 · 只读</span></div>
    ${routeControls(scenarios,active)}
    ${view==='gantt'?routeBars(paths):''}
    ${view==='cal'?routeCalendar(paths):routeTable(active,paths)}
    ${full?'<p>按北京时间判断从零启动的交期。距启动截止 7 天内为时间紧张。已错过时请核实实际进度。需求待验证的档期需结合销量复核。</p><div class="route-batches"></div>':''}`;
  if(full)renderShippingProducts(host.querySelector('.route-batches'),active,paths);
}

function renderShippingProducts(container,active,paths){
  const members=paths.flatMap(route=>route.members);
  if(!members.length){
    container.className+=' shipping-empty';
    container.textContent=active.linked.length?'当前路径仅供试算。已关联商品在'+[...new Set(active.linked.map(supplyLabel))].join('、')+'路径下。':'该档期仅供类目试算，暂无关联商品。';
    return;
  }
  for(const p of members){
    const box=document.createElement('article');
    box.className='shipping-item';
    box.dataset.shippingProduct=p.id;
    const state=isScheduleDraft(p)?'草案':p.scheduleOverride?'已确认':'原计划';
    const title=document.createElement('strong');
    title.textContent=p.name+'　';
    const badge=document.createElement('span');
    badge.className='wave-route';
    badge.textContent=state+' · '+supplyLabel(p);
    box.append(title,badge);
    container.append(box);
    if(shippingPlan(p)){
      drawBatchCard(box,p);
      continue;
    }
    const card=document.createElement('section');
    card.className='wave-card shipping-single';
    const reason=p.catId==='AK'?'按'+p.anchor+'独立备货，跨节日库存承接待验证。':
      p.catId==='AJ'?'夏季主题款跨季需求待验证，先按夏季庭院装饰窗口备货。':'当前商品尚未验证第二波需求。';
    const summary=document.createElement('b');
    summary.textContent='单批发货 · '+reason;
    card.append(summary);
    const dates=document.createElement('div');
    dates.className='wave-dates';
    const plan=p.calc;
    const milestones=[['最晚备货',plan.prodRealStart],['最晚发货',plan.ship],['预计到港',plan.arrive],['目标上架',plan.launch]];
    for(const [label,date] of milestones){
      const cell=document.createElement('div');
      cell.textContent=label;
      const value=document.createElement('strong');
      value.textContent=planDateString(date);
      cell.append(value);
      dates.append(cell);
    }
    card.append(dates,state+'排期 · 计划销售 '+planDateString(plan.peakStart)+' 至 '+planDateString(plan.peakEnd));
    box.append(card);
  }
}

function switchRouteView(view,scroll){
  const active=chooseRouteScenario(buildRouteScenarios());
  if(!active)return;
  majorSearchActive=active.group.code;
  document.querySelector('[data-view="'+view+'"]').click();
  if(scroll)document.getElementById('routes-'+view).scrollIntoView({block:'nearest'});
}

function alignRouteCalendar(active){
  if(active&&(!calVisible(active.routes[0].launch)||!calVisible(active.routes[0].start))){
    const start=active.routes[0].start;
    calStart=new Date(start.getFullYear(),start.getMonth(),1);
    calFollowingToday=false;
    calRange='rolling12';
    calYear=start.getFullYear();
    calMonth=start.getMonth();
    calQuarter=Math.floor(calMonth/3);
    calLevel='year';
  }
}

document.addEventListener('change',event=>{
  const field=event.target.dataset.routeField;
  if(!field)return;
  const value=event.target.value;
  if(field==='anchor'&&value==='AA-101'){waterProductId=101;routeSelection.form='all';}
  if(field==='form'&&routeSelection.anchor.startsWith('AA-')&&value!=='all'){
    waterProductId=value==='reorder'?6:101;
    if(waterProductId===101)changeSupplyRoute(products.find(p=>p.id===101),value);
    if(value==='reorder')routeSelection.anchor='AA-first';
  }
  if(field==='group')chooseRouteScenario(buildRouteScenarios(),value);
  else routeSelection[field]=value;
  switchRouteView(event.target.closest('[data-route-panel]').dataset.routePanel,false);
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-route-view]');
  if(button)switchRouteView(button.dataset.routeView,true);
});

// Water review stays in memory and never writes product schedules.
const waterExamples={
  101:[1000,0,500,0,2000,50,100,35],
  6:[600,200,350,0,1200,30,0,15]
};
const waterDrafts=new Map();
let waterProductId=101;
let waterChart=null;

// US Goggles estimated weekly market searches · https://flapen.com/research/us/sports-outdoors/goggles
const waterMarketWeeks=[["2024-07-28",297462],["2024-08-04",299511],["2024-08-11",234652],["2024-08-18",190952],["2024-08-25",157734],["2024-09-01",153336],["2024-09-08",136277],["2024-09-15",116612],["2024-09-22",106245],["2024-09-29",93980],["2024-10-06",93463],["2024-10-13",109630],["2024-10-20",79373],["2024-10-27",82458],["2024-11-03",75870],["2024-11-10",79545],["2024-11-17",81519],["2024-11-24",91643],["2024-12-01",97368],["2024-12-08",94284],["2024-12-15",84828],["2024-12-22",84997],["2024-12-29",63832],["2025-01-05",82205],["2025-01-12",100642],["2025-01-19",105942],["2025-01-26",97350],["2025-02-02",100342],["2025-02-09",108576],["2025-02-16",106339],["2025-02-23",116536],["2025-03-02",119846],["2025-03-09",134166],["2025-03-16",143712],["2025-03-23",161596],["2025-03-30",191927],["2025-04-06",214073],["2025-04-13",231730],["2025-04-20",242611],["2025-04-27",140424],["2025-05-04",153669],["2025-05-11",154235],["2025-05-18",194807],["2025-05-25",241087],["2025-06-01",290944],["2025-06-08",362800],["2025-06-15",410437],["2025-06-22",485722],["2025-06-29",552036],["2025-07-06",520506],["2025-07-13",660613],["2025-07-20",426659],["2025-07-27",385583],["2025-08-03",347065],["2025-08-10",263391],["2025-08-17",231127],["2025-08-24",182715],["2025-08-31",152663],["2025-09-07",137447],["2025-09-14",121706],["2025-09-21",115465],["2025-09-28",108289],["2025-10-05",105787],["2025-10-12",122259],["2025-10-19",97869],["2025-10-26",96469],["2025-11-02",94115],["2025-11-09",99104],["2025-11-16",99116],["2025-11-23",111932],["2025-11-30",115056],["2025-12-07",112144],["2025-12-14",105219],["2025-12-21",102867],["2025-12-28",82243],["2026-01-04",96411],["2026-01-11",122719],["2026-01-18",128812],["2026-01-25",125058],["2026-02-01",123084],["2026-02-08",133350],["2026-02-15",128675],["2026-02-22",143588],["2026-03-01",163688],["2026-03-08",208165],["2026-03-15",222529],["2026-03-22",252086],["2026-03-29",284491],["2026-04-05",307358],["2026-04-12",185579],["2026-04-19",180822],["2026-04-26",167614],["2026-05-03",171827],["2026-05-10",175821],["2026-05-17",229103],["2026-05-24",296152],["2026-05-31",409897],["2026-06-07",479878],["2026-06-14",536636],["2026-06-21",499043],["2026-06-28",596347],["2026-07-05",575141],["2026-07-12",494776],["2026-07-19",458151]];
// Align by Sunday ordinal. Never use a projected week to choose a peak.
function waterSeason(year){
  const base=waterMarketWeeks.filter(([s])=>s.startsWith('2025-'));
  const current=waterMarketWeeks.filter(([s])=>s.startsWith('2026-'));
  const last=current.length-1;
  const scale=current[last][1]/base[last][1];
  const jan=new Date(year,0,1);
  const sunday=addDays(jan,(7-jan.getDay())%7);
  return base.map(([stamp,a],i)=>{
    const b=current[i]?.[1]??null;
    const estimate=b===null?Math.round(a*scale):null;
    return {date:addDays(sunday,i*7),stamp,stamp26:current[i]?.[0],a,b,estimate,
      value:b===null?a:(a+b)/2};
  });
}

function waterWindows(year){
  const rows=waterSeason(year);
  const peak=(key,from,to)=>rows.filter(r=>r[key]!==null&&r.date.getMonth()>=from&&r.date.getMonth()<=to)
    .reduce((a,b)=>a[key]>b[key]?a:b);
  const windows=[[2,3],[5,6]].map(([from,to])=>{
    const a=peak('a',from,to),b=peak('b',from,to);
    return {a,b,start:a.date<b.date?a.date:b.date,end:a.date>b.date?a.date:b.date};
  });
  return windows;
}

function showWaterChart(canvas,plan,end){
  const rows=waterSeason(plan.late.getFullYear());
  const high=Math.max(...rows.flatMap(r=>[r.a,r.b]));
  const last=rows.findLastIndex(r=>r.b!==null);
  const dataset=(key,label,color)=>({
    label,borderColor:color,backgroundColor:color,pointRadius:key==='estimate'?1:2,pointHoverRadius:4,borderWidth:2,
    borderDash:key==='estimate'?[5,4]:[],spanGaps:false,
    data:rows.map(r=>r[key]===null?null:+(100*r[key]/high).toFixed(1))
  });
  const markers=[
    [plan.first,'首批可售','#23689b'],[plan.early,'春季窗口','#936027'],
    [plan.ready,'二批可售','#087761'],[plan.late,'夏季窗口','#936027'],[end,'季末','#925334']
  ].map(([date,text,color])=>({at:daysBetween(rows[0].date,date)/7,label:text+' '+fmt(date),color}));
  const tail=dataset('estimate','2026 缺周推算','#b57521');
  tail.data[last]=+(100*rows[last].b/high).toFixed(1);
  waterChart=drawIndexedTrend(canvas,{
    labels:rows.map(r=>fmt(r.date)),markers,monthGrid:true,showLegend:true,
    datasets:[dataset('a','2025 · 52 周','#8261ac'),dataset('b','2026 · 29 周','#096eaf'),tail],
    sparseTicks:i=>i===0||rows[i-1].date.getMonth()!==rows[i].date.getMonth()?(rows[i].date.getMonth()+1)+'月':'',
    tooltipTitle:items=>'第 '+(items[0].dataIndex+1)+' 周 · 2027 对应 '+fmt(rows[items[0].dataIndex].date),
    tooltip:ctx=>{
      const r=rows[ctx.dataIndex],k=ctx.datasetIndex;
      if(k===2&&!r.estimate)return '';
      const label=[r.stamp,r.stamp26,'2026 推算'][k];
      return label+' · '+[r.a,r.b,r.estimate][k].toLocaleString('zh-CN')+' 次 · 热度 '+ctx.formattedValue;
    }
  });
  if(waterChart){
    waterChart.options.interaction.mode='index';
    waterChart.update('none');
  }
}

function waterComparison(plan,p){
  const [spring,summer]=waterWindows(plan.early.getFullYear());
  const dates=w=>fmt(w.start)+'–'+fmt(w.end);
  const peak=w=>'2025 年 '+fmt(parsePlanDate(w.a.stamp))+' · 2026 年 '+fmt(parsePlanDate(w.b.stamp26));
  return `<div class="season-titles"><b>美国泳镜市场 · 两年周趋势</b><span>含成人及儿童款 · 橙色虚线为推算，不参与选峰</span></div>
  <div class="season-chart" style="position:relative;height:296px"><canvas aria-label="2025、2026 周搜索热度和 2027 排期" role="img"></canvas></div>
  <div class="season-compare">
    <div>春季样本高点 · ${peak(spring)}<b>2027 春季窗口 ${dates(spring)}</b></div>
    <div>夏季样本高点 · ${peak(summer)}<b>2027 夏季窗口 ${dates(summer)}</b></div>
    <div>现有首批上架 ${fmt(p.calc.launch)} · 只读<b>试算上架 ${fmt(plan.first)} · ${daysBetween(plan.first,p.calc.launch)?'提前 '+daysBetween(plan.first,p.calc.launch)+' 天':'沿用较早日期'}</b></div>
  </div>
  <details><summary>数据覆盖与倒排依据</summary>
  <a target="_blank" rel="noopener" href="https://flapen.com/research/us/sports-outdoors/goggles">Flapen · 美国站 Goggles</a> 细分市场周搜索量估算，非单品销量。按各年首个周日起顺序对齐，两个年份共用样本最高周 100。2026 年最后有记录的周从 7/19 开始，第 30–52 周按 2025 年同期乘以两年第 29 周搜索量之比推算。仅用于展示，点击图例可隐藏。库存按有记录年份同期均值分配，缺周仅用 2025 年。<br>
  分别看 3–4 月和 6–7 月有记录的最高周，取两年映射至 2027 年较早一周，提前 ${SCHED_DEF.P} 天可售，已有更早上架目标则保留。窗口仅表示两个样本高点的跨度，2026 年夏季后段缺失，实际高峰可能更晚。</details>`;
}

function parallelSupply(paths,plan,late=false){
  const ship=late?addDays(plan.review,STAGE.production):plan.deadline;
  const ready=addDays(ship,daysBetween(plan.deadline,plan.ready));
  const earliest=new Date(Math.min(...paths.map(p=>+p.start)));
  const origin=new Date(earliest.getFullYear(),earliest.getMonth(),1);
  const end=new Date(ready.getFullYear(),ready.getMonth()+1,8);
  const pct=date=>100*daysBetween(origin,date)/daysBetween(origin,end);
  let ticks='';
  for(let d=origin;d<ready;d=new Date(d.getFullYear(),d.getMonth()+1,1)){
    ticks+='<span style="left:'+pct(d)+'%">'+(d===origin||!d.getMonth()?d.getFullYear()+'/':'')+(d.getMonth()+1)+'月</span>';
  }
  const track=(events,second)=>`<section class="${second?'second-track':''}"><div class="supply-stroke" style="left:${pct(events[0][0])}%;right:${100-pct(events.at(-1)[0])}%"></div>${events.map(([day,label],i)=>`<i class="supply-pin" style="left:${pct(day)}%" title="${planDateString(day)}"><span class="${(events.length-i)%2?'above':'below'}" style="transform:translateX(${pct(day)>94?'-85%':pct(day)<5?'0':'-50%'})">${label} ${fmt(day)}</span></i>`).join('')}</section>`;
  const rows=paths.map(r=>{
    const events=[[r.start,'启动'],[r.order,'备货'],[r.ship,'首发'],[r.arrive,'到港'],[r.launch,'上架']];
    if(+r.start===+r.order)events.splice(0,2,[r.start,'启动备货']);
    return `<div class="supply-line double-row ${r.form}"><div><b>${r.name}</b> · ${r.lead} 天<small>首批启动 · ${r.status}</small></div>
      <div class="two-tracks">${track(events,false)}${track([...(late?[[plan.review,'复盘备货']]:[[plan.reorder,'预备'],[plan.review,'复盘']]),[ship,'二发'],[subDays(ready,r.buffer),'到港'],[ready,'可售']],true)}</div></div>`;
  }).join('');
  return `<div class="supply-scroll"><div class="supply-scale"><div class="supply-grid">${ticks}</div>${rows}</div></div>`;
}
let stockChart;
function waterFlow(container,p,routes){
  const plan=shippingPlan(p),year=plan.late.getFullYear();
  const draft=waterDrafts.get(p.id);
  const values=draft||[...waterExamples[p.id],planDateString(addDays(plan.review,14)),year+'-08-02',year+'-08-31','',p.id===101?500:350,p.id===101?120:75,'reserve',''];
  const fields=['首批实际入库','原有库存','首波累计售出','损耗及锁定','首波复盘至季末需求','季末目标库存','其他在途','近 7 天日均销量','在途可售日','下降期复盘日','季末日期','下降期实盘余货','首波预计销量','安全库存','','锁定数量上限'];
  const input=i=>`<label>${fields[i]}<input type="${i>=8&&i<=10?'date':'number'}" step="1" value="${values[i]}" placeholder="${i===0?'默认按建议量':i===15?'默认按预估量':i===11?'默认按推算值':'件'}" data-water-index="${i}"></label>`;
  const root=document.createElement('section');
  root.className='water-flow';
  root.dataset.water=p.id;
  root.routes=routes;
  root.innerHTML=`<header><b>两波发货计划 · ${supplyLabel(p)}</b>
    <span><em>${draft?'手动试算':'示例数据'}</em> · 件 · 仅本页有效</span><button type="button" data-water-reset>恢复示例</button></header>
    <div class="water-summary">
    <div>首批建议发货<strong data-first></strong>最晚 ${fmt(plan.firstShip)} 发货</div>
    <div>二批预备量<strong data-pre></strong>目标 ${fmt(plan.reorder)} 前落实供应</div>
    <div>首波复盘余货<strong data-left></strong>${fmt(plan.review)} 核对库存</div>
    <div>二批复盘建议<strong data-quantity></strong>目标最晚发货 <span data-deadline></span></div>
    <div>季末目标<strong data-goal></strong><span data-end></span></div></div>
    <div class="risk-warn" data-feasibility hidden></div>
    <div class="supplier-choice">供应商条件 <select data-water-index="14">
    <option value="reserve">可锁产能，复盘后定量</option><option value="stock">可预留现货，分批提货</option>
    <option value="fixed">生产数量须提前确定</option><option value="late">无法提前备货</option></select>
    <span data-decision></span></div>
    <div data-bridge></div>
    <details class="water-edit"><summary>调整销量预测、库存与备货参数</summary>
    <b>首批 · 上架至 ${fmt(subDays(plan.review,1))}</b>
    <div class="tail-input">${[12,13,1,0].map(input).join('')}</div>
    <b>首波复盘 · ${fmt(plan.review)} 开盘</b>
    <div class="tail-input">${[2,3,4,15,6,8,5,10].map(input).join('')}</div>
    <b>下降期复盘</b>
    <div class="tail-input">${[9,11,7].map(input).join('')}</div>
    <p data-firstcalc></p><p data-equation></p>
    <button type="button" data-apply-first>用首批建议量试算</button>
    </details>
    <div class="water-visuals"></div>
    <div class="season-titles"><b>库存消耗 · 件</b><span>首波按预计销量均摊，复盘时按录入余货修正 · 悬停查看每日库存</span></div>
    <div style="position:relative;height:230px"><canvas data-stock-chart role="img" aria-label="预计库存和复盘库存"></canvas></div>
    <section class="tail-check"><header><b>下降期 · 库存与调价</b><span data-taildate></span></header><div data-tail></div></section>
    <details><summary>试算依据与限制</summary>首批覆盖至二批预计可售日前，按到货时间扣除有效在途并保留安全库存。二批预备量按预计首波销量计算，复盘后用实际销量和损耗修正。预留产能须确保能在发货日前交付，锁量不足时仅模拟可发部分。库存曲线按每日收盘显示，复盘点为开盘值。预测需求按跨年历史周热度分摊，周内均分，缺货按未成交处理。下降期按近 7 天日销与热度比外推，平销作为压力测试。实盘值可覆盖推算库存。调整季末日期时请同步核对总需求。价格建议需复核毛利和转化率。</details>`;
  const route=routes.find(r=>r.form===p.calc.supplyRoute);
  if(route&&route.days<0){
    const note=root.querySelector('[data-feasibility]');
    note.hidden=false;
    note.textContent=supplyLabel(p)+' · 首批目标要求 '+planDateString(route.start)+' 启动。若尚未启动，从今天起按 '+route.lead+' 天工期，最早 '+planDateString(addDays(WORK_TODAY,route.lead))+' 可售。请核对实际进度，以下按目标日期试算。';
  }
  root.querySelector('select').value=values[14];
  root.querySelector('[data-apply-first]').onclick=()=>{
    const field=root.querySelector('[data-water-index="0"]');
    field.value=root.dataset.recommended;field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  root.querySelector('.water-visuals').append(...container.querySelectorAll(':scope > .season-titles,:scope > .season-chart,:scope > .season-compare,:scope > details,:scope > .supply-scroll'));
  container.append(root);
  updateWaterResults(root,values);
}

function waterReview(plan,values){
  const invalid=values.slice(1,8).some(v=>String(v).trim()===''||!Number.isSafeInteger(+v)||+v<0);
  const [batch,opening,sold,loss,demand,target,inbound,rate]=values.slice(0,8).map(Number);
  if(invalid||values[0]!==''&&(!Number.isSafeInteger(+values[0])||+values[0]<0)||values[11]!==''&&(!Number.isSafeInteger(+values[11])||+values[11]<0))return {error:'请填写非负整数件数。'};
  if([12,13,15].some(i=>!(i===15&&values[i]==='')&&(values[i]===''||!Number.isSafeInteger(+values[i])||+values[i]<0)))return {error:'请核对预测件数及库存。'};
  if(!values[9]||!values[10]||inbound&&!values[8])return {error:'请补全复盘、季末及有效在途日期。'};
  const arrival=inbound?parsePlanDate(values[8]):plan.ready;
  const check=parsePlanDate(values[9]),end=parsePlanDate(values[10]);
  if(arrival<plan.review||arrival>plan.ready)return {error:'在途可售日须在首波复盘日至二批可售日之间，晚到货物请从有效在途中剔除。'};
  if(check<=plan.late||end<check||end.getFullYear()!==plan.late.getFullYear())return {error:'下降期复盘日须在夏季峰周起始日之后，且不晚于同年季末。'};

  const season=waterSeason(end.getFullYear());
  const weights=[];
  for(let date=plan.review;date<=end;date=addDays(date,1)){
    const sample=season.find(row=>sameDay(row.date,weekStart(date)));
    if(!sample)return {error:'所选日期缺少历史周数据，请缩短区间。'};
    weights.push(sample.value);
  }
  const total=weights.reduce((a,b)=>a+b,0);
  const [forecast,safety]=values.slice(12,14).map(Number);
  const policy=values[14];
  const ready=policy==='late'?addDays(plan.review,STAGE.production+plan.p.calc.shipDays+plan.p.calc.arrivalBuffer):plan.ready;
  const before=daysBetween(plan.review,ready);
  const needed=i=>Math.round(demand*weights.slice(0,i).reduce((a,b)=>a+b,0)/total);
  const bridgeDemand=needed(before);
  const credit=arrival<ready?Math.min(inbound,bridgeDemand-needed(daysBetween(plan.review,arrival))):0;
  const first=Math.max(0,forecast+bridgeDemand+safety-opening-credit);
  const received=values[0]===''?first:batch;
  const left=opening+received-sold-loss;
  if(left<0)return {error:'售出和损耗超过可用库存，请核对首批入库。'};
  const pre=Math.max(0,demand+target-Math.max(0,opening+received-forecast)-inbound);
  const qty=Math.max(0,demand+target-left-inbound);
  const cap=values[15]===''?pre:+values[15];
  const sent=policy==='late'?qty:Math.min(qty,cap);
  const history=[];
  const duration=daysBetween(plan.first,plan.review);
  for(let i=0;i<duration;i++){
    history.push({day:addDays(plan.first,i),balance:Math.max(0,opening+received-Math.round(forecast*(i+1)/duration))});
  }
  let balance=left,weight=0,allocated=0,shortage=0,firstGap=null,checkpoint=0;
  weights.forEach((w,i)=>{
    const day=addDays(plan.review,i);
    if(sameDay(day,arrival))balance+=inbound;
    if(sameDay(day,ready))balance+=sent;
    if(sameDay(day,check))checkpoint=balance;
    weight+=w;
    const cumulative=Math.round(demand*weight/total);
    balance-=cumulative-allocated;
    allocated=cumulative;
    if(day<ready&&balance<0){
      firstGap=firstGap||day;
      shortage-=balance;
    }
    balance=Math.max(0,balance);history.push({day,balance});
  });
  if(check<ready&&sent)return {error:'下降期复盘日需在二批实际可售日 '+fmt(ready)+' 或之后。'};
  const stock=values[11]===''?checkpoint:+values[11];
  const days=daysBetween(check,end)+1;
  const ideal=Math.max(0,(stock-target)/days);
  // Compare the trailing seven days against the remaining seasonal profile.
  const recent=weights.slice(-days-7,-days).reduce((a,b)=>a+b,0);
  if(!recent)return {error:'近期热度不足，无法推算下降期日销。'};
  let running=0,exhaust=null;
  const remaining=weights.slice(-days);
  remaining.forEach((w,i)=>{
    running+=w;history[history.length-days+i].balance=Math.max(0,stock-Math.round(rate*7*running/recent));
    if(!exhaust&&Math.round(rate*7*running/recent)>stock)exhaust=addDays(check,i);
  });
  const projected=Math.round(rate*7*running/recent);
  const remain=stock-projected;
  const status=stock===0?'已无可售库存':remain<0?'预计提前断货':remain<target?'低于季末目标':remain>target?'预计季末积压':'符合目标';
  const action=stock===0?'核实在途与可售库存，暂停引流。':remain<target?
    (rate===0?'库存低于保留目标，核实可用库存。':'先收紧促销，若毛利和转化允许，小幅测试提价，观察日销能否接近目标。'):
    remain>target?'暂停追加备货，优先优化转化，必要时小幅促销。':'维持当前售价，继续跟踪日销。';
  return {history,first,pre,forecast,safety,bridgeDemand,credit,opening,received,cap,policy,sent,ready,left,qty,demand,target,inbound,shortage,firstGap,stock,days,ideal,remain,status,action,
    exhaust,projected,flat:stock-rate*days};
}

function drawWaterStock(root,plan,r,check,actual){
  const labels=r.history.map(row=>fmt(row.day));
  const series=(label,data,color,dash=[])=>({label,data,borderColor:color,backgroundColor:color,borderDash:dash,pointRadius:0,borderWidth:2});
  const points=r.history.map(({day})=>sameDay(day,plan.review)?r.left:sameDay(day,check)&&actual?r.stock:null);
  const datasets=[series('预计可售',r.history.map(row=>row.balance),'#1266ae'),
    {...series('录入复盘余货',points,'#8542ab'),pointRadius:5,showLine:false},
    series('安全库存',labels.map(()=>r.safety),'#c0781c',[5,4]),
    series('季末目标',labels.map(()=>r.target),'#078271',[3,4])];
  const marks=[[plan.review,'复盘'],[r.sent?r.ready:null,'二批可售'],[check,'下降期'],[r.firstGap,'缺货'],[r.exhaust,'缺货']];
  stockChart=new Chart(root.querySelector('[data-stock-chart]'),{
    type:'line',data:{labels,datasets},options:{animation:false,responsive:true,maintainAspectRatio:false,
      interaction:{mode:'index',intersect:false},layout:{padding:{top:36}},
      plugins:{legend:{position:'bottom',labels:{boxWidth:12}}},
      scales:{y:{beginAtZero:true},x:{grid:{display:false},ticks:{maxTicksLimit:10,maxRotation:0}}}},
    plugins:[{id:'stockEvents',afterDatasetsDraw(chart){
      const {ctx,chartArea:a,scales:{x}}=chart;
      ctx.save();ctx.font='12px sans-serif';ctx.textAlign='center';
      marks.forEach(([day,title],i)=>{
        if(!day)return;
        const pos=x.getPixelForValue(daysBetween(plan.first,day));
        ctx.strokeStyle=ctx.fillStyle=i>2?'#b24523':'#20756f';
        ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(pos,a.top);ctx.lineTo(pos,a.bottom);ctx.stroke();
        ctx.fillText(title+' '+fmt(day),Math.min(a.right-41,Math.max(a.left+41,pos)),a.top-(i>2?22:6));
      });ctx.restore();
    }}]});
}

function updateWaterResults(root,values){
  const plan=shippingPlan(products.find(p=>p.id===Number(root.dataset.water)));
  const r=waterReview(plan,values);
  const canvas=root.querySelector('.season-chart canvas');
  const late=values[14]==='late';
  const shown=late?{...plan,ready:addDays(plan.review,STAGE.production+plan.p.calc.shipDays+plan.p.calc.arrivalBuffer)}:plan;
  root.querySelector('.supply-scroll').outerHTML=parallelSupply(root.routes,plan,late);
  if(!waterChart||canvas.dataset.end!==values[10]||canvas.dataset.policy!==values[14]){
    canvas.dataset.policy=values[14];
    waterChart?.destroy();
    canvas.dataset.end=values[10];
    showWaterChart(canvas,shown,r.error?new Date(plan.late.getFullYear(),7,31):parsePlanDate(values[10]));
  }
  stockChart?.destroy();stockChart=null;
  const write=(key,value)=>root.querySelector('[data-'+key+']').textContent=value;
  const num=n=>n.toLocaleString('zh-CN');
  const tail=root.querySelector('[data-tail]');
  const bridge=root.querySelector('[data-bridge]');
  bridge.className='risk-warn';
  root.querySelector('[data-apply-first]').disabled=Boolean(r.error);
  if(r.error){
    for(const key of ['first','pre','left','goal','quantity','deadline','end','decision','firstcalc','equation','taildate'])write(key,'—');
    write('bridge',r.error);tail.replaceChildren();return;
  }
  const {first,pre,forecast,safety,bridgeDemand,credit,opening,qty,cap,policy,sent,ready,left,target,inbound,demand,stock,days,ideal,remain,status,action,firstGap,shortage,exhaust,projected,flat}=r;
  for(const [key,value] of Object.entries({first,pre,left,goal:target,quantity:qty}))write(key,num(value)+' 件');
  root.dataset.recommended=first;
  write('end',values[10]);write('deadline',qty?fmt(plan.deadline):'—');
  write('firstcalc','首批建议 = 首波预计 '+forecast+' + 二批可售前需求 '+bridgeDemand+' + 安全库存 '+safety+' − 原库存 '+opening+' − 有效在途 '+credit+' → '+first+' 件。当前按入库 '+r.received+' 件试算。');
  write('equation','二批需求 '+num(demand)+' + 季末目标 '+target+' − 余货 '+left+' − 在途 '+inbound+' → '+num(qty)+' 件');
  const gap=daysBetween(plan.review,plan.deadline);
  const guidance={reserve:'提前锁定产能及交付日，复盘只调出货量',stock:'提前预留现货，复盘后分批提货',fixed:'提前确定生产量，未发 '+Math.max(0,cap-sent)+' 件计入供应商端库存',late:'无法赶上原船期。复盘后生产，最早 '+fmt(addDays(plan.review,STAGE.production))+' 发货、'+fmt(ready)+' 可售，考虑提前复盘或加急'};
  write('decision',!qty?'库存和在途足够，暂停二批发货。'+(policy==='fixed'?'已锁生产 '+cap+' 件仍需消化。':''):
    '复盘后仅 '+gap+' 天，生产需 '+STAGE.production+' 天。'+guidance[policy]+(policy==='late'?'。':'，按可发 '+sent+' 件试算。')+(sent<qty?'缺 '+(qty-sent)+' 件供应，需另行落实。':''));
  const warnings=[];
  if(firstGap)warnings.push(fmt(firstGap)+' 起预计缺货，二批到货前缺 '+shortage+' 件。'+(sent>=shortage?'若提前调入这部分，后续发 '+(sent-shortage)+' 件。':'需提前调货或催到在途。'));
  if(policy==='late'&&qty)warnings.push('二批可售晚于夏季高峰 '+daysBetween(plan.late,ready)+' 天。');
  if(r.received<first)warnings.push('首批入库比建议少 '+(first-r.received)+' 件。');
  bridge.className=warnings.length?'risk-warn':'risk-ok';
  write('bridge',warnings.join(' ')||'按当前预测，二批到货前库存可覆盖。');
  write('taildate',values[9]+' 复盘 · 近 7 天日销 '+values[7]+' 件');
  drawWaterStock(root,plan,r,parsePlanDate(values[9]),values[11]!=='');

  tail.innerHTML=`<div class="risk-stats"><div>${values[11]===''?'推算':'实盘'}可售库存<b>${num(stock)} 件</b></div><div>剩余销售期<b>${days} 天</b></div><div>目标日均销量<b>${ideal.toFixed(1)} 件</b></div><div>随热度回落预计季末<b>${remain<0?'缺 '+num(-remain):'余 '+num(remain)} 件</b></div></div>
    <div>按近 7 天日销及历史热度回落幅度推算，剩余需求约 ${num(projected)} 件。若日销维持不变，季末${flat<0?'缺 '+num(-flat):'余 '+num(flat)} 件。</div>
    <div class="${remain===target?'risk-ok':'risk-warn'}"><b>${status}${exhaust?' · '+fmt(exhaust)+' 起供应不足':''}</b>　${action}</div>`;
}


function refreshShippingProductPlans(doc){
  const market=doc?.getElementById('marketPanel');
  if(!market)return;
  const group=doc.getElementById('categorySelect').value;
  const sub=doc.getElementById('subcategorySelect').value;
  let panel=doc.getElementById('shippingProductPlans');
  if(!panel){
    panel=doc.createElement('section');
    panel.id='shippingProductPlans';
    market.after(panel);
  }
  panel.querySelectorAll('.shipping-product-trend').forEach(destroyFestivalMount);
  panel.innerHTML='<h2>商品趋势与排期</h2>';
  const items=products.filter(p=>{
    const code=productCategoryCodes.get(p.id);
    return sub?code===sub:code?.startsWith(group+'-');
  });
  if(!items.length){
    panel.append(doc.createTextNode('这个小类暂无商品排期。市场趋势可在上方查看。'));
    return;
  }
  for(const p of items){
    const c=p.calc;
    const card=doc.createElement('details');
    card.className='trend-plan-box';
    const title=doc.createElement('summary');
    title.textContent=p.name+' · '+supplyLabel(p)+' · '+(isScheduleDraft(p)?'待确认草案':p.scheduleOverride?'已确认':'原排期');
    const anchor=doc.createElement('p');
    anchor.textContent=productCategoryLabel(p,false)+(p.anchor?' · '+p.anchor:'');
    const dates=doc.createElement('dl');
    dates.className='trend-plan-dates';
    const checkpoints=[
      [c.supplyRoute==='mold'?'最晚开模':c.supplyRoute==='stock'?'最晚下单':'最晚备货',c.supplyRoute==='mold'?c.moldStart:c.prodRealStart],
      ['最晚发货',c.ship],['预计到港',c.arrive],['目标上架',c.launch]
    ];
    for(const [label,date] of [...checkpoints,['计划销售期',null]]){
      const cell=doc.createElement('div');
      const dt=doc.createElement('dt');
      dt.textContent=label;
      const dd=doc.createElement('dd');
      dd.textContent=date?fmtFull(date):label==='计划销售期'?fmtFull(c.peakStart)+' 至 '+fmtFull(c.peakEnd):'待确认';
      cell.append(dt,dd);
      dates.append(cell);
    }
    const trend=doc.createElement('div');
    trend.className='shipping-product-trend';
    card.append(title,anchor,dates,trend);
    panel.append(card);
    card.addEventListener('toggle',()=>{
      if(card.open)mountFestival(trend,p);
      else destroyFestivalMount(trend);
    });
  }
}

function renderWoodCarvingWaves(panel,dates){
  // Reviewed against the 2026 ABA series. Keep the two outlooks separate from the product schedule.
  const bands=[
    {name:'7 月小批试销',onset:'2026-07-11',high:'2026-07-25',end:'2026-08-08',color:'#137854',fill:'rgba(19,120,84,.09)'},
    {name:'11–12 月主备货',onset:'2026-11-21',high:'2026-12-19',end:'2026-12-19',color:'#9f441c',fill:'rgba(159,68,28,.09)'}
  ];
  const doc=panel.ownerDocument;
  const product=products.find(p=>p.id===112);
  const referenceYear=product.calc.peakStart.getFullYear();
  const market=panel.querySelector('[data-carving-waves]');
  for(const [i,band] of bands.entries()){
    const forecastWeek=date=>{
      const historical=parsePlanDate(date);
      return weekStart(addDays(historical,364*(referenceYear-historical.getFullYear())));
    };
    const entry=forecastWeek(band.onset);
    const launch=subDays(entry,SCHED_DEF.P);
    const plan=calcBackward(product,{supplyRoute:'stock',targetLaunch:planDateString(launch)});
    const section=doc.createElement('div');
    section.className='trend-plan-box';
    const title=doc.createElement('strong');
    title.style.color=band.color;
    title.textContent=band.name;
    const summary=doc.createElement('p');
    summary.textContent='历史起量周 '+band.onset+' · '+(i===0?'夏季小峰 ':'样本末周最高点 ')+band.high+
      ' · '+referenceYear+' 起量参考周 '+weeklyRangeLabel(entry);
    const details=doc.createElement('p');
    details.textContent='最晚下单 '+planDateString(plan.prodRealStart)+' · 最晚发货 '+planDateString(plan.ship)+
      ' · 目标可售 '+planDateString(plan.launch);
    section.append(title,summary,details);
    if(i===0){
      const review=addDays(forecastWeek(band.high),13);
      const reminder=doc.createElement('p');
      reminder.textContent='库存复盘 '+planDateString(review)+' · 核对首批实销、本地仓、FBA 可售和在途，复核秋冬主备货量。';
      section.append(reminder);
    }
    market.append(section);
  }
  const basis=doc.createElement('p');
  basis.className='meta';
  basis.textContent='历史周顺延 52 周 · 供应商现货试算 · 起量周前 '+SCHED_DEF.P+' 天可售 · 备货 '+STAGE.production+
    ' 天 · 美西海运 '+SHIP_DAYS.west+' 天 · 到港至上架 '+getScheduleOptions(product).arrivalBuffer+' 天。夏季从 7 月中旬连续走高，主波从 11 月第三周持续走高。';
  market.append(basis);
  return bands.map(b=>({...b,startIndex:dates.indexOf(b.onset),endIndex:dates.indexOf(b.end),highIndex:dates.indexOf(b.high)}));
}


let localShippingTrends;
function readLocalShippingTrends(){
  if(!['127.0.0.1','localhost'].includes(location.hostname)||location.port!=='8769')return Promise.resolve(null);
  localShippingTrends??=fetch('http://127.0.0.1:8770/api/category-trends',{cache:'no-store'})
    .then(response=>response.ok?response.json():null).catch(()=>null);
  return localShippingTrends;
}
function mountShippingMarketTrend(doc){
  const previous=doc.getElementById('marketPanel');
  const groupSelector=doc.getElementById('categorySelect');
  const subSelector=doc.getElementById('subcategorySelect');
  const panel=doc.createElement('section');
  panel.id='shippingAbaMarket';
  panel.innerHTML=`<div class="line"><h2></h2><div class="switch-buttons" role="group" aria-label="市场趋势粒度">
    <button class="mini" type="button" data-aba-period="week">按周</button>
    <button class="mini" type="button" data-aba-period="month">按月</button>
    </div></div><p class="meta" data-aba-context></p><div style="height:290px"><canvas></canvas></div>
    <p data-aba-markers aria-live="polite"></p><div data-carving-waves></div><details><summary>数据明细</summary><p>
    <span data-aba-source></span>。图上日期沿用来源的周记录日期。起量用连续三周均值，
    以靠近峰值的连续高位区间首次越过峰值均值的 25% 为参考；样本截断或无法确认时标为待验证。
    月图按周末归月取已覆盖周的平均搜索量。</p></details>`;
  previous.before(panel);
  let chart;
  let period='week';
  let localTrends;
  function render(){
    const code=groupSelector.value;
    const sub=subSelector.value;
    const subName=subSelector.selectedOptions[0].textContent;
    const seasonalProduct={'AK-01':110,'AK-02':119}[sub];
    const seasonal=seasonalProduct?Object.values(previewSeasonalReferences[seasonalProduct])[0]:null;
    const ref=majorWeeklyReferences[code];
    const aba=localTrends?.major;
    const pumpkin=sub==='AK-03'?localTrends?.pumpkin:null;
    const localSeries=pumpkin??(aba?.byCategory[code]?{dates:aba.dates,...aba.byCategory[code]}:null);
    let source=localSeries?'卖家精灵 · 美国站 ABA 周搜索量':ref.sourceName+' · '+ref.metric;
    let series=localSeries??{
      keyword:ref.keyword,dates:ref.values.map(([d])=>d),searches:ref.values.map(([,v])=>v)
    };
    if(seasonal){
      const ref=seasonal.sources[seasonal.defaultSource??0];
      const points=new Map(ref.values);
      const observed=[...points.keys()].sort();
      const first=Date.parse(observed[0]);
      const dates=Array.from({length:Math.round((Date.parse(observed.at(-1))-first)/604800000)+1},
        (_,i)=>new Date(first+i*604800000).toISOString().slice(0,10));
      series={keyword:ref.keyword,dates,searches:dates.map(date=>points.get(date)??null)};
      source=ref.sourceName+' · '+ref.metric;
    }
    const {dates,keyword,searches}=series;
    const group=groupSelector.selectedOptions[0].textContent;
    const exact=!!seasonal||!!pumpkin;
    const title=exact?subName:group;
    panel.querySelector('[data-aba-source]').textContent=source;
    previous.hidden=!(code==='AA'&&(!sub||sub==='AA-07'));
    panel.querySelector('h2').textContent=title+' · 美国站周搜索趋势';
    panel.querySelector('[data-aba-context]').textContent='代表词 '+keyword+' · '+dates[0]+' 至 '+dates.at(-1)+(sub&&!exact?' · 当前显示大类参考':'')+(seasonal?' · 锚点 '+seasonal.title:sub==='AK-03'?' · 锚点 万圣节':'');
    const {peak}=reviewWeeklyPoints(searches,25);
    const smooth=searches.map((_,i)=>{
      const sample=searches.slice(Math.max(0,i-2),i+1);
      return sample.length===3&&sample.every(Number.isFinite)?sample.reduce((sum,n)=>sum+n,0)/3:null;
    });
    const peakYear=dates[peak]?.slice(0,4);
    const onsetPoints=seasonal?smooth.map((value,i)=>dates[i].startsWith(peakYear)?value:null):smooth;
    const {onset}=reviewWeeklyPoints(onsetPoints,25);
    const firstObserved=searches.findIndex(Number.isFinite);
    const lastObserved=searches.findLastIndex(Number.isFinite);
    const peakAtEdge=peak===firstObserved||peak===lastObserved;
    const rise=peakAtEdge||onset===null?null:onset;
    const note=panel.querySelector('[data-aba-markers]');
    note.textContent=(rise===null?'起量待验证':'起量参考 '+dates[rise])+
      (peak===null?'':' · 样本峰值 '+dates[peak]+' · '+searches[peak].toLocaleString('zh-CN')+' 次/周')+
      (peakAtEdge?' · 峰值位于样本边界':'')+
      (searches.some(value=>value===null)?' · 曲线留空处为缺周':'');
    let labels=dates,raw=searches;
    if(period==='month'){
      const months=new Map();
      dates.forEach((date,i)=>{
        const month=date.slice(0,7);
        if(!months.has(month))months.set(month,[]);
        if(Number.isFinite(searches[i]))months.get(month).push(searches[i]);
      });
      labels=[...months.keys()];
      raw=[...months.values()].map(points=>points.length?Math.round(points.reduce((sum,n)=>sum+n,0)/points.length):null);
      panel.querySelector('h2').textContent=title+' · 美国站月度周均搜索量';
    }
    for(const b of panel.querySelectorAll('[data-aba-period]'))b.setAttribute('aria-pressed',String(b.dataset.abaPeriod===period));
    chart?.destroy();
    const carving=code==='AM'&&(!sub||sub==='AM-01');
    panel.querySelector('[data-carving-waves]').replaceChildren();
    const waves=carving?renderWoodCarvingWaves(panel,dates):[];
    note.hidden=carving;
    const signals=period!=='week'?[]:carving?waves.flatMap(w=>[
      [w.startIndex,w.name,w.color],[w.highIndex,'',w.color]
    ]):[[rise,'起量','#137854'],[peak,'峰值','#9f441c']];
    chart=new Chart(panel.querySelector('canvas'),{
      type:'line',data:{labels,datasets:[{label:'周搜索量',data:raw,borderColor:'#176998',borderDash:[6,4],pointRadius:2,pointHoverRadius:5,spanGaps:false}]},
      options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},layout:{padding:{top:13}},
        plugins:{legend:{display:false},tooltip:{callbacks:{label:item=>item.raw.toLocaleString('zh-CN')+(period==='week'?' 次/周':' 次/周（本月周均）')}}},
        scales:{x:{ticks:{maxTicksLimit:doc.documentElement.clientWidth<650?4:10,maxRotation:0}},y:{beginAtZero:true,title:{display:true,text:'搜索量（次/周）'}}}},
      plugins:[{id:'shippingAbaMarkers',beforeDatasetsDraw(c){
        if(period!=='week')return;
        const {ctx,chartArea,scales}=c;
        ctx.save();
        for(const wave of waves){
          if(wave.startIndex<0||wave.endIndex<0)continue;
          const from=scales.x.getPixelForValue(wave.startIndex);
          const to=scales.x.getPixelForValue(wave.endIndex);
          ctx.fillStyle=wave.fill;
          ctx.fillRect(from,chartArea.top,to-from,chartArea.height);
        }
        ctx.restore();
      },afterDatasetsDraw(c){
        const {ctx,chartArea,scales}=c;
        ctx.save();
        ctx.font='12px sans-serif';
        for(const [i,label,color] of signals){
          if(i===null)continue;
          const x=scales.x.getPixelForValue(i);
          const y=scales.y.getPixelForValue(raw[i]);
          ctx.strokeStyle=color;ctx.fillStyle=color;
          ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(x,chartArea.top);ctx.lineTo(x,chartArea.bottom);ctx.stroke();
          ctx.setLineDash([]);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
          if(label)ctx.fillText(label,Math.min(x+4,chartArea.right-ctx.measureText(label).width),chartArea.top-3);
        }
        ctx.restore();
      }}]
    });
  }
  panel.addEventListener('click',event=>{
    const button=event.target.closest('[data-aba-period]');
    if(button&&period!==button.dataset.abaPeriod){period=button.dataset.abaPeriod;render();}
  });
  doc.addEventListener('change',event=>{
    if(event.target===groupSelector||event.target===subSelector)render();
  });
  render();
  readLocalShippingTrends().then(data=>{if(data&&panel.isConnected){localTrends=data;render();}});
}


function mountShippingWindows(doc){
  const filters=doc.getElementById('shippingFilters');
  const panel=doc.createElement('section');
  panel.id='shippingCategoryWindows';
  panel.innerHTML='<h2>小类发货档期</h2><div class="scroll"><table><thead><tr></tr></thead><tbody></tbody></table></div>';
  const headings=['小类','档期','最晚开模','最晚下单或生产确认','最晚发货','目标可售','销售期','状态与依据'];
  const row=panel.querySelector('thead tr');
  const body=panel.querySelector('tbody');
  for(const name of headings){
    const cell=doc.createElement('th');
    cell.textContent=name;
    row.append(cell);
  }
  body.append(Object.assign(doc.createElement('tr'),{textContent:''}));
  const placeholder=doc.createElement('td');
  placeholder.colSpan=headings.length;
  placeholder.textContent='本机档期可在授权数据接入后显示。下方仍可按类目查看现有商品排期。';
  body.firstElementChild.append(placeholder);
  readLocalShippingTrends().then(data=>{
    const windows=data?.windows;
    if(!windows?.length||!panel.isConnected)return;
    body.replaceChildren();
    for(const item of windows){
    const row=doc.createElement('tr');
    const values=headings.map(key=>key==='销售期'?item['销售开始参考']+' 至 '+item['销售截止参考']:
      key==='状态与依据'?item['依据']:item[key]);
    for(const value of values){
      const cell=doc.createElement('td');
      cell.textContent=value||'—';
      row.append(cell);
    }
    body.append(row);
  }
  });
  filters.after(panel);
}



function mountShippingWorkspace(host,groupCode){
  host.innerHTML='<nav class="shipping-workspace-nav" aria-label="发货判断视图"><button type="button" data-tab="sku" aria-pressed="true">SKU 滚动发货</button> <button type="button" data-tab="catalog" aria-pressed="false">类目趋势与档期</button></nav><div data-panel="sku"></div><div data-panel="catalog" hidden></div>';
  const sku=host.querySelector('[data-panel="sku"]');
  const catalog=host.querySelector('[data-panel="catalog"]');
  const frame=document.createElement('iframe');
  frame.title='SKU 滚动发货';
  const local=(location.hostname==='127.0.0.1'||location.hostname==='localhost')&&location.port==='8769';
  frame.setAttribute('sandbox',local?'allow-scripts allow-same-origin':'allow-scripts');
  frame.src=local?'http://127.0.0.1:8770/shipping-sku.html':'/shipping-sku.html';
  frame.style.cssText='display:block;width:100%;min-height:430px;border:0';
  sku.append(frame);
  window.addEventListener('message',event=>{
    if(event.source!==frame.contentWindow||event.data?.type!=='shipping-sku-height')return;
    const height=Number(event.data.height);
    if(Number.isFinite(height)&&height>0)frame.style.height=Math.ceil(height)+'px';
  });
  host.querySelector('nav').addEventListener('click',event=>{
    const tab=event.target.closest('[data-tab]');
    if(!tab)return;
    const showCatalog=tab.dataset.tab==='catalog';
    sku.hidden=showCatalog;
    catalog.hidden=!showCatalog;
    for(const button of host.querySelectorAll('[data-tab]'))button.setAttribute('aria-pressed',String(button===tab));
    if(showCatalog&&!catalog.firstElementChild)waterWorkspace(catalog,groupCode);
  });
}


function waterWorkspace(host,categoryCode){
  host.innerHTML='<iframe title="发货判断" class="integrated-water-shipping" src="/dashboard.html?panel=water-fulfillment&amp;category='+encodeURIComponent(categoryCode)+'" style="display:block;width:100%;min-height:500px;border:0"></iframe>';
  const frame=host.querySelector('.integrated-water-shipping');
  frame.addEventListener('load',()=>{
    const doc=frame.contentDocument;
    if(!doc?.getElementById('shippingFilters')){
      frame.replaceWith(Object.assign(document.createElement('p'),{textContent:'发货试算预览未加载，请刷新看板。'}));
      return;
    }
    mountShippingWindows(doc);
    mountShippingMarketTrend(doc);
    refreshShippingProductPlans(doc);
    doc.addEventListener('change',event=>{
      if(['categorySelect','subcategorySelect'].includes(event.target.id))refreshShippingProductPlans(doc);
    });
    const resize=()=>{if(frame.isConnected)frame.style.height=Math.ceil(doc.querySelector('main').getBoundingClientRect().height)+8+'px';};
    const observer=new frame.contentWindow.ResizeObserver(resize);
    observer.observe(doc.querySelector('main'));
    resize();
  });

}

document.addEventListener('input',event=>{
  const root=event.target.closest('[data-water]');
  if(!root)return;
  const values=[];
  root.querySelectorAll('[data-water-index]').forEach(input=>values[input.dataset.waterIndex]=input.value);
  const id=Number(root.dataset.water);
  waterDrafts.set(id,values);
  root.querySelector('em').textContent='手动试算';
  updateWaterResults(root,values);
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-water-id],[data-water-form],[data-water-reset]');
  if(!button)return;
  const id=Number(button.dataset.waterId||button.closest('[data-water]').dataset.water);
  waterProductId=id;
  if(id===6&&routeSelection.anchor==='AA-101')routeSelection.anchor='AA-first';
  routeSelection.form='all';
  if(button.hasAttribute('data-water-reset'))waterDrafts.delete(id);
  if(button.dataset.waterForm){
    const product=products.find(p=>p.id===id);
    if(product.calc.supplyRoute===button.dataset.waterForm)refreshScheduleViews();
    else changeSupplyRoute(product,button.dataset.waterForm);
    return;
  }
  refreshScheduleViews();
});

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

// Shared scenario selection for shipping, operations, calendar and timeline.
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
      const routes=Object.entries(routeNames).map(([form,name])=>{
        const members=linked.filter(p=>p.calc.supplyRoute===form);
        const basis=members[0]||sample;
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
      add('first','第一波',plan.early,plan.first,'历史峰周前 14 天可售',common,weak);
      add('second','第二波',plan.late,plan.ready,'独立启动比较 · 同款续单走老品补货',common,weak);
    }
    for(const p of items){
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
    if(!pilotMode&&group.code==='AJ'){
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
  const host=document.getElementById('routes-'+view);
  const scenarios=buildRouteScenarios();
  const active=chooseRouteScenario(scenarios,groupCode);
  if(!active){host.innerHTML='请选择大类';return;}
  if(view==='shipping'&&routeSelection.form==='all')majorSearchActive=active.group.code;
  const paths=active.routes.filter(r=>routeSelection.form==='all'||routeSelection.form===r.form);
  const full=view==='shipping';
  const count=new Set(scenarios.map(s=>s.group.code)).size;
  const title=full?'发货判断':'供货路径试算';
  const links=Object.entries({shipping:'发货判断',ops:'运营动作',gantt:'产品时间轴',cal:'排期日历'})
    .filter(([id])=>id!==view).map(([id,name])=>`<button data-route-view="${id}">${name}</button>`).join('');
  host.innerHTML=`<div class="route-title"><strong>${title}</strong><span>${count} 个大类 · ${scenarios.length} 个档期 · 只读</span>${links}</div>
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
  if(field==='group')chooseRouteScenario(buildRouteScenarios(),value);
  else routeSelection[field]=value;
  switchRouteView(event.target.closest('[data-route-panel]').dataset.routePanel,false);
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-route-view]');
  if(button)switchRouteView(button.dataset.routeView,true);
});

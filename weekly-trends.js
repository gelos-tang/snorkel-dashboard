
const weekStart = date => subDays(date,date.getDay());
const trendShortDate = date => (date.getMonth()+1)+'/'+date.getDate();
const weeklyRangeLabel = date => planDateString(date)+' 至 '+planDateString(addDays(date,6));

function reviewWeeklyPoints(points,threshold,peakRange=()=>true){
  const peak = points.reduce((best,point,index) =>
    point!==null && peakRange(index) && (best===null || point>points[best]) ? index : best,null);
  const gate=peak===null?0:points[peak]*threshold/100;
  let onset=null;
  if(gate>0){
    for(let index=peak-1;index>0;index--){
      if(points[index]===null || points[index]<gate)break;
      if(points[index-1]!==null && points[index-1]<gate){
        onset=index;
        break;
      }
    }
  }
  return {peak,onset,missing:trendIndexRuns(points),edge:peak!==null&&points[peak+1]==null};
}

function indexedWeeklyPoints(points){
  const max=Math.max(0,...points.filter(value=>value!==null));
  return points.map(value=>value===null?null:max?Number((value*100/max).toFixed(1)):0);
}

function weeklyMonthlyReference(ref){
  const weeks=new Map(ref.values);
  const first=parsePlanDate(ref.values[0][0]),last=parsePlanDate(ref.values.at(-1)[0]);
  const values=[];
  for(let month=new Date(first.getFullYear(),first.getMonth(),1);month<=last;month=new Date(month.getFullYear(),month.getMonth()+1,1)){
    const weekly=[];
    let complete=true;
    for(let day=addDays(month,(7-month.getDay())%7);day.getMonth()===month.getMonth();day=addDays(day,7)){
      const value=weeks.get(planDateString(day));
      if(value==null){complete=false;break;}
      weekly.push(value);
    }
    if(complete && weekly.length)values.push([planDateString(month).slice(0,7),Math.round(weekly.reduce((sum,value)=>sum+value,0)/weekly.length)]);
  }
  return {...ref,metric:'Amazon 美国站周搜索量的月内均值（第三方估算）',values};
}

function waterSportsSpringPeak(ref){
  if(ref!==majorWeeklyReferences.AA)return null;
  return ref.values.reduce((highest,point,index,weeks)=>{
    const [date,value]=point;
    if(!/-(03|04)-/.test(date)||weeks[index-1]?.[1]==null||weeks[index+1]?.[1]==null)return highest;
    if(value<=weeks[index-1][1]||value<=weeks[index+1][1])return highest;
    return !highest||value>highest[1]?point:highest;
  },null);
}

function renderMajorWeeklyChart(canvas,groups,active){
  const refs=groups.map(group=>majorWeeklyReferences[group.code]);
  const first=parsePlanDate(refs.map(ref=>ref.values[0][0]).sort()[0]);
  const last=parsePlanDate(refs.map(ref=>ref.values.at(-1)[0]).sort().at(-1));
  const dates=Array.from({length:daysBetween(first,last)/7+1},(_,index)=>addDays(first,index*7));
  const labels=dates.map(planDateString);
  const raw=refs.map(ref=>{
    const weeks=new Map(ref.values);
    return labels.map(date=>weeks.get(date)??null);
  });
  const index=groups.indexOf(active);
  const review=reviewWeeklyPoints(raw[index],SCHED_DEF.N);
  const pair=shippingPair(active.code);
  const extraPoints=pair?[pair.first,pair.second].map((date,i)=>({
    at:labels.indexOf(date),index,color:'#865a1e',label:i===0?'第一波':'第二波'
  })).filter(item=>item.at!==review.peak):[];
  const datasets=groups.map((group,i)=>({...indexedMonthDataset(group.name,indexedWeeklyPoints(raw[i]),majorColors[group.code]),pointRadius:1.5}));
  return drawIndexedTrend(canvas,{
    labels,datasets,monthGrid:true,showLegend:groups.length>1,
    sparseTicks:i=>i===0||dates[i-1].getMonth()!==dates[i].getMonth()
      ? (i===0||dates[i].getMonth()===0?dates[i].getFullYear()+'/':'')+(dates[i].getMonth()+1)+'月' : '',
    tooltipTitle:items=>weeklyRangeLabel(dates[items[0].dataIndex]),
    observations:review.onset===null?[]:[{index,at:review.onset}],
    peak:review.peak===null?null:{index,at:review.peak},
    extraPoints,
  });
}

function majorWeeklyCaption(ref){
  const start=parsePlanDate(ref.values[0][0]),end=parsePlanDate(ref.values.at(-1)[0]);
  const {peak,onset,edge}=reviewWeeklyPoints(ref.values.map(([,value])=>value),SCHED_DEF.N);
  const at=index=>ref.values[index][0]+' 当周';
  const spring=waterSportsSpringPeak(ref);
  const caption=document.createElement('p');
  caption.className='festival-insight';
  caption.textContent=[
    spring?'春季局部高点 '+spring[0]+' 当周（'+spring[1].toLocaleString('zh-CN')+' 次/周）':'',
    onset===null?'起量周待验证':'主起量参考 '+at(onset),
    peak===null?'':'样本高点 '+at(peak)+(edge?'（样本截至）':''),
    planDateString(start)+' 至 '+planDateString(addDays(end,6)),
  ].filter(Boolean).join('　·　');
  return caption;
}

function candidateWeeklySelection(p){
  const ref=majorWeeklyReferences[p.catId];
  if(!p.candidate||!ref)return {};
  const nominal=parsePlanDate(p.start);
  const anchorFor=year=>annualMarketEvents(year).find(item=>item.l===p.anchor&&item.d)?.d
    ||new Date(year,nominal.getMonth(),nominal.getDate());
  const config={title:p.anchor,before:13,after:8,anchorFor};
  return {config,current:{...ref,key:'major-week-'+p.catId,displayScope:ref.coverage+' · 类目参考'},proxy:true};
}

function scheduleWeeklySelection(p,salesStart){
  if(p.id===6)return candidateWeeklySelection({...p,candidate:true,catId:'AA',anchor:'夏季游泳需求',start:'2027-05-31'});
  const dedicated=festivalSelection(p);
  return dedicated.current?dedicated:candidateWeeklySelection(p);
}

function candidateWeeklyOnset(config,weeks,threshold){
  if(weeks.size<9||!weeks.has(0)||!weeks.has(-2)||!weeks.has(2))return null;
  const points=Array.from({length:config.before+config.after+1},(_,index)=>weeks.get(index-config.before)?.value??null);
  const result=reviewWeeklyPoints(points,threshold,index=>index>=config.before-6 && index<=config.before+7);
  // A distant rise of the representative keyword cannot validate this product's launch window.
  if(result.onset===null||result.onset<config.before-8)return null;
  return {week:result.onset-config.before,ramp:result.peak-result.onset,edge:result.edge};
}

function productWeeklyOnset(config,weeks,threshold,proxy){
  return proxy?candidateWeeklyOnset(config,weeks,threshold):festivalOnset(config,weeks,threshold);
}

function productWeeklySuggestion(selection,p,salesStart,st){
  const {config,current,proxy}=selection;
  if(!current)return null;
  if(!proxy){
    const established=festivalRiseSuggestion(config,current,p,salesStart,st);
    if(established)return established;
  }
  const onsets=[...festivalSeries(config,current)].flatMap(([year,weeks])=>{
    const onset=productWeeklyOnset(config,weeks,st.N,proxy);
    return onset?[{year,...onset}]:[];
  });
  if(!onsets.length)return null;
  const week=Math.min(...onsets.map(onset=>onset.week));
  const entry=addDays(weekStart(festivalPlanningDate(config,p,salesStart)),week*7);
  const tMax=Math.max(0,Math.min(30,Math.floor(Math.min(...onsets.map(onset=>onset.ramp))*7/3)));
  return {onsets,entry,launch:subDays(entry,st.P),tMax,provisional:true};
}

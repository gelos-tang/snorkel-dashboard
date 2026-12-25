const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
module.exports=function readShippingSnapshot(localDir){
const dir=localDir+path.sep;
const groups=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'category-taxonomy.js'),'utf8')+'\ncategoryTaxonomy')[0].children;
const data=fs.readFileSync(dir+'zlwl-water-sku-result.txt','utf8');
if(!data.startsWith('Connected. transaction_read_only=on')||data.includes('SQLSTATE '))throw Error('Incomplete SQL result');
const records=new Map();
for(const line of data.split(/\r?\n/)){
 const [asOf,category,shop,sku,fnsku,kind,raw]=line.split('\t');
 if(!raw)continue;
 const key=[shop,sku,fnsku].join('|');
 const r=records.get(key)??{asOf,shop,sku,fnsku,category,week:{},recent:{},fa:[],local:[],po:[]};
 records.set(key,r);
 const v=JSON.parse(raw);
 if(kind==='listing'){
  r.name=v.local_name??sku;
  const name=r.name.toLowerCase();
  if(/(泳镜|游泳眼镜|游泳镜|swim.{0,12}goggle)/.test(name)&&!/(替换|配件|strap|replacement|(^.{0,8}镜片)|泳帽)/.test(name))r.category='AA-07';
  if(/(咬嘴|卡扣|替换头带|带扣|replacement|配件)/.test(name)&&!/(整套|两件套装|三件套装)/.test(name))r.category='AA-11';
  if(/全脸|full.face/.test(name))r.category=/(脚蹼|fins)/.test(name)?'AA-10':'AA-02';
  if(/半脸|half.face/.test(name))r.category='AA-12';
  if(/(潜水|浮潜)面镜/.test(name)&&!/(套装|两件|三件|全脸|半脸)/.test(name)&&r.category!=='AA-11')r.category='AA-03';
  r.sid=String(v.sid);
  r.msku=v.seller_sku;
  r.asin=v.asin;
  r.parentAsin=v.parent_asin;
 }else if(kind==='fba')r.fa.push(v);
 else if(kind==='local')r.local.push(v);
 else if(kind==='po')r.po.push(v);
 else if(kind==='week')r.week[v.week]=[v.units,v.days];
 else if(kind==='recent')r.recent[v.day]=v.units;
 else if(kind==='lead')r.lead=v;
 else if(kind==='profit'){const rate=v.rate==null?NaN:Number(v.rate);if(Number.isFinite(rate))r.profitRate=rate;r.profitRate30=v.rate30==null?null:Number(v.rate30);r.profitRate60=v.rate60==null?null:Number(v.rate60);}
}
const market=JSON.parse(fs.readFileSync(dir+'water-market-weekly.json','utf8'));
// A reconciled live row supplements a missing Zlwl row by exact store, SKU and FNSKU.
const reconciliation=path.join(localDir,'lingxing-fba-reconciliation.json');
if(fs.existsSync(reconciliation)){
 const entries=JSON.parse(fs.readFileSync(reconciliation,'utf8').replace(/^\uFEFF/,''));
 for(const item of entries){
  if(!Number.isFinite(Date.parse(item.queriedAt))||Date.now()-Date.parse(item.queriedAt)>864e5)continue;
  const match=[...records.values()].find(r=>r.sid===item.sid&&r.sku===item.sku&&r.fnsku===item.fnsku);
  if(match&&item.preferLive)match.liveFba=item;
  if(match&&!match.fa.length)match.fa.push(item);
 }
}
const logisticsFile=path.join(localDir,'shipping-logistics-assumptions.json');
if(fs.existsSync(logisticsFile)){
 const entries=JSON.parse(fs.readFileSync(logisticsFile,'utf8').replace(/^\uFEFF/,''));
 for(const {sid,sku,seaDays,handlingDays} of entries){
  if(!Number.isFinite(seaDays)||!Number.isFinite(handlingDays))continue;
  for(const r of records.values())if(r.sid===sid&&r.sku===sku)r.logistics={seaDays,handlingDays};
 }
}
return {groups,records:[...records.values()],market,asOf:records.values().next().value?.asOf??null};
};

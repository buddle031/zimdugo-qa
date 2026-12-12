import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { request } from '@playwright/test';
const api='http://localhost:18149';
const mock='http://localhost:18249';
const client=await request.newContext({baseURL:api,maxRedirects:0,extraHTTPHeaders:{'Accept-Language':'ko'}});
const result={};
function sql(query){
  return execFileSync('docker',['exec','zimdugo-qa-db','psql','-v','ON_ERROR_STOP=1','-U','zimdugoqa','-d','zimdugoqa','-Atc',query],{encoding:'utf8'}).trim();
}
function next(response,origin){
  assert.equal(response.status(),302);
  const target=new URL(response.headers().location,api);
  assert.equal(target.origin,origin);
  return target;
}
async function run(id,fn){
  try{result[id]=await fn();}catch(e){result[id]={error:e.message};process.exitCode=1;}
}
async function success(response) {
  assert.equal(response.status(),200);
  return (await response.json()).data;
}
async function find(view,keyword,filters={}){
  const search=new URLSearchParams({lat:'37.52',lng:'126.96',keyword,...filters});
  return success(await client.get('/api/v1/lockers/'+view+'?'+search));
}
async function ranking(view,keywords,counts){
  const resolved=[];
  for(let i=0;i<keywords.length;i++){
    const data=await find(view,keywords[i]);
    assert.equal(data.count,counts[i]);
    const distances=data.items.map(item=>item.distanceMeters);
    assert.deepEqual(distances,[...distances].sort((a,b)=>a-b));
    resolved.push({keyword:keywords[i],count:data.count,firstDistance:distances[0],lastDistance:distances.at(-1)});
  }
  const data=await find(view,'QARankEdge');
  const results=data.items.map(({lockerName,distanceMeters})=>({lockerName,distanceMeters}));
  assert.deepEqual(results.map(x=>x.lockerName),['QARankEdge','QARankEdge Annex']);
  assert.ok(results[0].distanceMeters>results[1].distanceMeters);
  return {caps:resolved,scoreBeforeDistance:results};
}
try{
  assert.equal(sql('select current_database()'),'zimdugoqa');
  await run('TC-04',()=>ranking('suggest',['QACedar','QAHazel','QALinden'],[19,20,20]));
  await run('TC-05',async()=>{
    const observed=await ranking('search',['QAMyrtle','QAPoplar','QASpruce'],[49,50,50]);
    for(const [filters,interval] of [[{sizeTypes:'SMALL'},2],[{sizeTypes:'SMALL',indoorOutdoorTypes:'INDOOR',lockerTypes:'SUBWAY_STATION'},6]]){
      const data=await find('search','QASpruce',filters);
      assert.deepEqual(data.items.map(x=>Number(x.lockerName.split(' ').at(-1))),Array.from({length:Math.floor(51/interval)},(_,i)=>(i+1)*interval));
      observed['multipleOf'+interval]=data.count;
    }
    return observed;
  });
  const authorize=next(await client.get('/oauth2/authorization/naver'),mock);
  const html=await (await client.get(authorize.href)).text();
  const choice=html.match(/href="([^"]+account=A)"/);
  assert.ok(choice);
  const callback=next(await client.get(new URL(choice[1].replaceAll('&amp;','&'),mock).href),api);
  next(await client.get(callback.href),'http://localhost:3000');
  const auth=await success(await client.post('/api/auth/refresh'));
  assert.equal(auth.email,'qa-switch-a@example.test');
  assert.ok(Number.isInteger(auth.userId));
  const headers={Authorization:'Bearer '+auth.accessToken};
  await run('TC-24',async()=>{
    const where=' from locker_reports where user_id='+auth.userId;
    const count=Number(sql('select count(*)'+where));
    let created=0;
    for(let i=count;i<21;i++){
      await success(await client.post('/api/v1/locker-reports',{headers,data:{
        roadAddress:'QA Pagination '+randomUUID().slice(0,12),additionalInfo:'Synthetic pagination fixture',
        latitude:37.57,longitude:126.99,indoorOutdoorType:'INDOOR',lockerType:'ETC',sizeTypes:['SMALL'],locationConsentAgreed:true,
      }}));
      created++;
    }
    const db=sql('select id'+where+' order by created_at desc,id desc limit 20').split(/\r?\n/).map(Number);
    assert.equal(db.length,20);
    const observations=[];
    for(const size of [0,1,20,21,undefined]){
      const response=await client.get('/api/v1/me/locker-reports'+(size===undefined?'':'?size='+size),{headers});
      if(size===0||size===21){
        assert.equal(response.status(),400);
        observations.push({size,http:400});continue;
      }
      const rows=(await success(response)).items;
      assert.deepEqual(rows.map(item=>item.reportId),db.slice(0,size??20));
      observations.push({size:size??'default',http:200,rows:rows.length,newestId:rows[0].reportId});
    }
    return {created,observations,dbOrder:'created_at desc, id desc'};
  });
  await run('TC-32',async()=>{
    const marker='cycle3-'+randomUUID().slice(0,12)+'-';
    const samples=['   ',marker.padEnd(999,'x'),marker.padEnd(1000,'y'),marker.padEnd(1001,'z')];
    const results=[];
    for(const [i,detail] of samples.entries()){
      const response=await client.post('/api/v1/lockers/1/issue-reports',{data:{reportType:'OTHER',detail}});
      const expected=[400,200,200,400][i];
      assert.equal(response.status(),expected);
      results.push({value:i===0?'blank':detail.length,http:expected,reportId:(await response.json()).data?.reportId??null});
    }
    const db=sql("select string_agg(length(detail)::text,',' order by length(detail)) from locker_issue_reports where detail like '"+marker+"%';");
    assert.equal(db,'999,1000');
    return {results,storedLengths:[999,1000]};
  });
}finally{await client.dispose();console.log(JSON.stringify(result,null,2));}

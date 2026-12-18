import 'dotenv/config';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { runner } from 'node-pg-migrate';
import pg from 'pg';

const { Pool }=pg;
const connectionString=process.env.TEST_DATABASE_URL;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const projectId='civicloop-postgres-e2e';
const authSecret=`e2e-${randomUUID()}-${randomUUID()}`;

function signedToken(uid:string,role:string):string {
  const payload=Buffer.from(JSON.stringify({uid,role,expiresAt:Date.now()+3_600_000})).toString('base64url');
  const signature=createHmac('sha256',authSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

async function freePort():Promise<number> {
  const server=createServer(); server.listen(0,'127.0.0.1'); await once(server,'listening');
  const address=server.address(); assert(address&&typeof address!=='string'); const port=address.port;
  await new Promise<void>((resolve,reject)=>server.close((error)=>error?reject(error):resolve())); return port;
}

async function startApi(port:number,databaseUrl:string,statePath:string,aiBaseUrl:string):Promise<{process:ChildProcess;url:string;logs:()=>string}> {
  const cli=path.join(root,'node_modules','tsx','dist','cli.mjs');
  const child=spawn(process.execPath,[cli,'server.ts'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,
    NODE_ENV:'test',PORT:String(port),CIVICLOOP_STORAGE:'postgres',DATABASE_URL:databaseUrl,CIVICLOOP_STATE_FILE:statePath,
    FIREBASE_PROJECT_ID:projectId,CIVICLOOP_TEST_AUTH_SECRET:authSecret,GEMINI_API_KEY:'local-integration-key',
    CIVICLOOP_TEST_GEMINI_BASE_URL:aiBaseUrl,
  }});
  let output=''; child.stdout?.on('data',(chunk:Buffer)=>{output+=chunk.toString();}); child.stderr?.on('data',(chunk:Buffer)=>{output+=chunk.toString();});
  const url=`http://127.0.0.1:${port}`;
  const deadline=Date.now()+25_000;
  while(Date.now()<deadline) {
    if(child.exitCode!==null) throw new Error(`API exited during startup: ${output}`);
    try { const response=await fetch(`${url}/api/health`); if(response.ok) return {process:child,url,logs:()=>output}; } catch { /* wait for listen */ }
    await new Promise((resolve)=>setTimeout(resolve,250));
  }
  child.kill(); throw new Error(`API did not become ready: ${output}`);
}

async function stopApi(child:ChildProcess|undefined):Promise<void> {
  if(!child||child.exitCode!==null)return;
  const exited=once(child,'exit').then(()=>undefined);
  child.kill();
  await Promise.race([exited,new Promise<void>((resolve)=>setTimeout(resolve,5_000))]);
  if(child.exitCode===null) child.kill('SIGKILL');
}

async function request<T>(base:string,token:string,pathName:string,method='GET',body?:unknown,expectedStatus=200):Promise<T> {
  const response=await fetch(`${base}${pathName}`,{method,headers:{Authorization:`Bearer ${token}`,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const text=await response.text(); let parsed:unknown;
  try { parsed=text?JSON.parse(text):undefined; } catch { parsed=text; }
  assert.equal(response.status,expectedStatus,`${method} ${pathName}: ${JSON.stringify(parsed)}`);
  return parsed as T;
}

test('PostgreSQL operational workflow survives a complete API process restart',{
  skip:!connectionString?'Set TEST_DATABASE_URL to an isolated PostgreSQL test database.':false,
  timeout:90_000,
},async()=>{
  const schema=`civicloop_e2e_${randomUUID().replaceAll('-','')}`;
  const adminPool=new Pool({connectionString});
  const schemaUrl=new URL(connectionString!); schemaUrl.searchParams.set('options',`-c search_path=${schema}`);
  const tempDir=await fs.mkdtemp(path.join(os.tmpdir(),'civicloop-e2e-'));
  const statePath=path.join(tempDir,'snapshot.json');
  const snapshot={complaints:[],clusters:[],inspectionTasks:[],notifications:[],auditLogs:[]};
  await fs.writeFile(statePath,JSON.stringify(snapshot));
  const analysis={analyzedAt:new Date().toISOString(),modelUsed:'test-fixture',confidenceScore:76,
    summary:'A synthetic test analysis based only on the supplied fixture.',
    hypotheses:[{id:'HYP-TEST',title:'Synthetic capacity hypothesis',hypothesis:'Capacity may require field review.',supportingEvidence:['Synthetic complaint fixture'],engineeringCategory:'Hydraulic Capacity',confidence:'moderate'}],
    recommendedInspections:[{step:1,inspectionType:'Visual flow check',targetAsset:'Synthetic drain',description:'Inspect the test fixture location.',urgency:'Next Dry Spell'}],
    permanentRemedy:'Determine the appropriate repair after field measurements.',temporaryMitigation:'Monitor the synthetic location.',disclaimer:'Synthetic integration fixture; not an engineering assessment.'};
  let aiServer:Server|undefined, first:ChildProcess|undefined, second:ChildProcess|undefined, schemaCreated=false;
  try {
    await adminPool.query(`CREATE SCHEMA "${schema}"`); schemaCreated=true;
    await runner({databaseUrl:connectionString!,direction:'up',dir:path.join(root,'migrations'),schema,migrationsSchema:schema,migrationsTable:'pgmigrations',createSchema:true,createMigrationsSchema:true,log:()=>undefined});
    aiServer=createServer(async(req,res)=>{
      for await (const _chunk of req) { /* consume the SDK request */ }
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({candidates:[{content:{role:'model',parts:[{text:JSON.stringify(analysis)}]},finishReason:'STOP',index:0}]}));
    });
    aiServer.listen(0,'127.0.0.1'); await once(aiServer,'listening');
    const aiAddress=aiServer.address(); assert(aiAddress&&typeof aiAddress!=='string');
    const aiBase=`http://127.0.0.1:${aiAddress.port}`;
    const port=await freePort();
    const citizen=signedToken('e2e-citizen','citizen'), officer=signedToken('e2e-officer','officer'), engineer=signedToken('e2e-engineer','engineer'), admin=signedToken('e2e-admin','admin');
    first=(await startApi(port,schemaUrl.toString(),statePath,aiBase)).process;
    const api=`http://127.0.0.1:${port}`;
    const submitted=await request<{complaint: {id:string;status:string};cluster:{id:string};isDuplicate:boolean}>(api,citizen,'/api/complaints','POST',{
      title:'Synthetic storm drain obstruction',description:'Standing water beside a blocked storm drain in the synthetic test ward.',
      category:'Waterlogging & Stormwater',severity:'medium',area:'E2E synthetic ward',zone:'Zone 3 - Madhavaram',ward:22,
      latitude:13.19,longitude:80.31,landmark:'',citizenName:'Synthetic Citizen',citizenPhone:'',
    },201);
    assert.equal(submitted.complaint.status,'reported'); assert.equal(submitted.isDuplicate,false);
    const forbidden=await fetch(`${api}/api/inspection-tasks`,{headers:{Authorization:`Bearer ${citizen}`}}); assert.equal(forbidden.status,403);
    const officerInspectionDenied=await fetch(`${api}/api/clusters/${submitted.cluster.id}/inspection`,{method:'POST',headers:{Authorization:`Bearer ${officer}`,'Content-Type':'application/json'},body:JSON.stringify({})}); assert.equal(officerInspectionDenied.status,403);
    await request(api,officer,'/api/analyze-root-cause','POST',{clusterId:submitted.cluster.id});
    const repair=await request<{repair:{id:string};inspectionTask:{id:string};cluster:{status:string}}>(api,officer,`/api/clusters/${submitted.cluster.id}/repair`,'POST',{workType:'Synthetic drain clearance',description:'Cleared the synthetic test drain.',estimatedCostINR:250});
    assert.equal(repair.cluster.status,'work_completed_pending_inspection');
    const inspection=await request<{inspection:{id:string};cluster:{status:string}}>(api,engineer,`/api/clusters/${submitted.cluster.id}/inspection`,'POST',{
      inspectionFindings:'Synthetic flow check passed.',waterFlowClearanceObserved:true,siltLevelCM:2,
      approvalStatus:'approved_verified',afterPhotoUrl:'https://example.test/synthetic-after.jpg',
    });
    assert.equal(inspection.cluster.status,'verified_resolved');
    await request(api,officer,`/api/notifications/${(await request<Array<{id:string;type:string}>>(api,officer,'/api/notifications')).find((item)=>item.type==='system_alert')!.id}/read`,'POST',{});
    const citizenComplaint=await request<{status:string}>(api,citizen,`/api/complaints/${submitted.complaint.id}`); assert.equal(citizenComplaint.status,'verified_resolved');
    const adminAudit=await request<Array<{action:string}>>(api,admin,'/api/audit-logs');
    assert(adminAudit.some((item)=>item.action.includes('Root cause analysis')));
    assert(adminAudit.some((item)=>item.action==='Civil Intervention Logged'));
    assert(adminAudit.some((item)=>item.action.includes('QC Inspection Result')));
    await stopApi(first); first=undefined;

    second=(await startApi(port,schemaUrl.toString(),statePath,aiBase)).process;
    const persistedComplaint=await request<{status:string}>(api,citizen,`/api/complaints/${submitted.complaint.id}`); assert.equal(persistedComplaint.status,'verified_resolved');
    const persistedCluster=await request<{cluster:{status:string;repairs:Array<{id:string}>;inspections:Array<{id:string}>;aiAnalysis?:unknown};complaints:Array<{id:string}>}>(api,officer,`/api/clusters/${submitted.cluster.id}`);
    assert.equal(persistedCluster.cluster.status,'verified_resolved');
    assert.equal(persistedCluster.cluster.repairs[0]?.id,repair.repair.id);
    assert.equal(persistedCluster.cluster.inspections[0]?.id,inspection.inspection.id);
    assert(persistedCluster.cluster.aiAnalysis); assert.deepEqual(persistedCluster.complaints.map((item)=>item.id),[submitted.complaint.id]);
    const persistedTasks=await request<Array<{status:string}>>(api,officer,'/api/inspection-tasks');
    assert(persistedTasks.length>=2&&persistedTasks.every((task)=>task.status==='completed'));
    const persistedNotifications=await request<Array<{type:string;read:boolean}>>(api,officer,'/api/notifications');
    assert(persistedNotifications.some((item)=>item.type==='repair_awaiting_verification'));
    assert(persistedNotifications.some((item)=>item.type==='system_alert'&&item.read));
    const afterRestartAudit=await request<Array<{entityId:string}>>(api,admin,'/api/audit-logs');
    assert(afterRestartAudit.some((item)=>item.entityId===repair.repair.id));
    assert.deepEqual(JSON.parse(await fs.readFile(statePath,'utf8')),snapshot,'PostgreSQL API writes leave the JSON recovery snapshot unchanged');
  } finally {
    await stopApi(first); await stopApi(second);
    if(aiServer) await new Promise<void>((resolve)=>aiServer!.close(()=>resolve()));
    if(schemaCreated) await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminPool.end(); await fs.rm(tempDir,{recursive:true,force:true});
  }
});

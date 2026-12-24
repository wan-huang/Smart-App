/* Tests the browser setup independently from the SMART authorization library. */
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto").webcrypto;
const path=require("node:path"),root=path.resolve(__dirname,"..");
const fixture=JSON.parse(fs.readFileSync(path.join(root,"synthetic/maple.json"),"utf8"));
const html=fs.readFileSync(path.join(root,"launch.html"),"utf8");
const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes("prepareRecovery"));
const base="https://r4.smarthealthit.org";
const makeElement=()=>({hidden:false,disabled:false,open:false,textContent:"",dataset:{},handlers:{},addEventListener(type,fn){this.handlers[type]=fn;}});
const elements=new Map(["status","restore","recovery","general"].map(k=>[k,makeElement()]));
const maple=makeElement();maple.dataset.demo="maple";
const fresh=makeElement();fresh.dataset.recovery="maple";
const document={getElementById:id=>elements.get(id),querySelectorAll:sel=>sel==="[data-recovery]"?[fresh]:sel==="[data-demo]"?[maple]:[...elements.values(),maple,fresh]};
const records=new Map(fixture.entry.map(e=>[e.resource.resourceType+"/"+e.resource.id,e.resource]));
let posts=0,auth=[];
const storage=new Map();
let transaction;
const response=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data});
const sandbox={document,crypto,URLSearchParams,btoa,location:{pathname:"/Smart-App/launch.html",search:""},history:{replaceState(){}},sessionStorage:{clear:()=>storage.clear(),setItem:(k,v)=>storage.set(k,v)},FHIR:{oauth2:{authorize:async config=>{auth.push(config)}}},fetch:async(url,opts={})=>{
  if(url.startsWith("./synthetic/"))return response(200,fixture);
  if(url===base&&opts.method==="POST"){
    ++posts;transaction=JSON.parse(opts.body);
    assert.equal(transaction.type,"transaction");
    const patientId="98765";
    return response(200,{resourceType:"Bundle",type:"transaction-response",entry:transaction.entry.map((e,i)=>{
      const id=i===0?patientId:String(98765+i);
      assert.equal(e.request.method,"POST");
      assert(!("id" in e.resource));
      if(i>0)assert.equal(e.resource.subject.reference,transaction.entry[0].fullUrl);
      const resource=JSON.parse(JSON.stringify(e.resource));resource.id=id;
      if(i>0)resource.subject.reference="Patient/"+patientId;
      records.set(resource.resourceType+"/"+id,resource);
      return {response:{status:"201 Created",location:resource.resourceType+"/"+id+"/_history/1"}};
    })});
  }
  const r=records.get(url.slice(base.length+1));
  return r?response(200,r):response(404,{});
}};
vm.createContext(sandbox);
vm.runInContext(script,sandbox);
(async()=>{
  await maple.handlers.click();
  assert.equal(posts,0,"Normal launch must not write");
  assert.equal(storage.get("healthlens-expected-patient"),fixture.entry[0].resource.id);
  assert.equal(auth.length,1);
  await fresh.handlers.click();
  assert.equal(posts,0,"Recovery preparation must not write");
  assert.equal(auth.length,1,"No authorization before confirmation");
  assert.equal(elements.get("restore").hidden,false);
  await elements.get("restore").handlers.click();
  assert.equal(posts,1,"Exactly one explicit transaction");
  assert.equal(storage.get("healthlens-expected-patient"),"98765");
  assert.equal(storage.get("healthlens-demo-kind"),"maple");
  assert.equal(auth.length,2);
  assert(auth[1].scope.includes("patient/Observation.read"));
  assert(!auth[1].scope.includes(".write"));
  assert(transaction.entry[0].resource.meta.tag.some(t=>t.code==="maple-demo-copy"));
  const opts=JSON.parse(Buffer.from(auth[1].iss.split("/sim/")[1].split("/")[0],"base64url").toString());
  assert.equal(opts[0],3);assert.equal(opts[1],"98765");
  console.log("PASS: normal launch is read-only, explicit recovery confirmation, fresh transaction, patient reference resolution, new patient context and read scopes.");
})().catch(e=>{console.error(e);process.exitCode=1});

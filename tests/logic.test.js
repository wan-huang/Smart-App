/* No browser dependency: exercises the actual app scripts with small DOM/SMART mocks. */
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto").webcrypto;
const path=require("node:path"),root=path.resolve(__dirname,"..");
const source=name=>fs.readFileSync(path.join(root,name),"utf8");
const fixture=["maple","river"].flatMap(x=>JSON.parse(source("synthetic/"+x+".json")).entry.map(e=>e.resource));
class Element{
  constructor(tag="div"){this.tagName=tag;this.hidden=false;this.value="";this.checked=false;this.disabled=false;this.children=[];this.handlers={};this.dataset={};this.style={};this._text="";}
  set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(e=>e.textContent).join("");}
  set innerHTML(v){this._text=v;this.children=[];}get innerHTML(){return this._text;}
  addEventListener(e,fn){this.handlers[e]=fn;}append(...args){this.children.push(...args);}
  removeAttribute(n){delete this[n];}setAttribute(n,v){this[n]=v;}
  scrollIntoView(){}select(){}click(){return this.handlers.click?.({preventDefault(){}});}
}
const els=new Map(),el=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};
const document={getElementById:el,createElement:tag=>new Element(tag),querySelectorAll:()=>[],body:new Element("body")};
const requests=[],id="healthlens-wh-2026-maple";
let failType="";
const client={patient:{id,read:async()=>fixture.find(r=>r.id===id)},state:{serverUrl:"https://launch.smarthealthit.org/v/r4/sim/abc/fhir"},request:async url=>{
  requests.push(url);
  const [type,query]=url.split("?"),q=new URLSearchParams(query);
  assert.equal(q.get("patient"),id);
  if(type===failType)throw Error("Mock failed request");
  // Return resources from both patients to check client-side filtering.
  return fixture.filter(r=>r.resourceType===type&&(!q.has("code")||r.code?.coding?.some(c=>q.get("code").split(",").includes(c.system+"|"+c.code))));
}};
const uploads=[];
const sandbox={document,crypto,TextEncoder,Uint8Array,URL,URLSearchParams,Blob,Date,Map,Set,btoa,console,setTimeout,window:{print(){}},navigator:{clipboard:{writeText:async()=>{}}},fetch:async(url,opts)=>{uploads.push({url,...opts});return {ok:true,json:async()=>({id:"mock-share",managementToken:"mock-management-token"})};},QRCode:class{constructor(el){el.textContent="Mock QR";}}};
sandbox.QRCode.CorrectLevel={L:1};
vm.createContext(sandbox);
vm.runInContext(source("data.js"),sandbox);
vm.runInContext(source("sharing.js").replace('await import("https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm")','await mockJose'),sandbox);
vm.runInContext(source("journey.js"),sandbox);
// Test double for the JOSE module. It uses real AES-GCM encrypt/decrypt but does not test the CDN.
sandbox.mockJose={CompactEncrypt:class{
  constructor(bytes){this.bytes=bytes;}
  setProtectedHeader(h){this.header=h;return this;}
  async encrypt(key){
    const iv=crypto.getRandomValues(new Uint8Array(12)),k=await crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt"]);
    const h=Buffer.from(JSON.stringify(this.header)).toString("base64url");
    const c=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(h)},k,this.bytes));
    return [h,"",Buffer.from(iv).toString("base64url"),c.subarray(0,-16).toString("base64url"),c.subarray(-16).toString("base64url")].join(".");
  }
}};
const evaluate=code=>vm.runInContext(code,sandbox);
const json=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const data=evaluate("HealthLensData").create(client);
  const p=await data.patient();
  assert.equal(p.id,id);
  const opts={codes:evaluate("HealthLensData.OVERVIEW")};
  const [one,two]=await Promise.all([data.search("Observation",opts),data.search("Observation",opts)]);
  assert.equal(requests.length,1,"Dedup concurrent identical requests");
  assert.equal(one,two);
  assert(one.rows.every(r=>r.subject.reference==="Patient/"+id));
  assert(one.rows.some(r=>r.code.coding[0].code==="18262-6"),"Direct LDL included");
  assert(one.rows.some(r=>r.code.coding[0].code==="2345-7"),"Glucose included");
  await data.search("Observation");
  await data.search("Observation",opts);
  assert.equal(requests.length,2,"Broader cached search serves narrower query");
  failType="Condition";
  await assert.rejects(data.search("Condition"));
  failType="";
  assert((await data.search("Condition")).rows.length===1,"Failed searches not cached");
  const sharing=evaluate("HealthLensSharing");
  sharing.initialize(data,p,()=>{});
  await el("load-summary").click();
  assert(el("summary-status").textContent.includes("Select individual"));
  assert(el("prepare-summary").disabled);
  assert(el("list-AllergyIntolerance").textContent.includes("absence is not confirmed"));
  const input=el("list-Condition").children[0].children[0].children[0];input.checked=true;input.handlers.change();
  assert(!el("prepare-summary").disabled);
  el("prepare-summary").click();
  const doc=JSON.parse(el("bundle-preview").textContent);
  assert.equal(doc.type,"document");
  assert.deepEqual(doc.entry.map(e=>e.resource.resourceType),["Composition","Patient","Condition","Device"]);
  assert.equal(doc.entry[0].resource.subject.reference,doc.entry[1].fullUrl);
  assert.equal(doc.entry[2].resource.subject.reference,doc.entry[1].fullUrl);
  assert(el("create-link").disabled);
  await el("create-link").click();
  assert.equal(uploads.length,0,"No upload without consent");
  el("share-consent").checked=true;el("share-consent").handlers.change();
  await el("create-link").click();
  assert.equal(uploads.length,2);
  assert.equal(uploads[1].headers.authorization,"Bearer mock-management-token");
  const link=el("share-link").value,payload=JSON.parse(Buffer.from(link.split("shlink:/")[1],"base64url"));
  assert(!("managementToken" in payload));
  const [h,_,iv,ct,tag]=uploads[1].body.split(".");
  const key=await crypto.subtle.importKey("raw",Buffer.from(payload.key,"base64url"),"AES-GCM",false,["decrypt"]);
  const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv:Buffer.from(iv,"base64url"),additionalData:new TextEncoder().encode(h)},key,Buffer.concat([Buffer.from(ct,"base64url"),Buffer.from(tag,"base64url")]));
  assert.deepEqual(JSON.parse(Buffer.from(plaintext)),doc,"Encrypted payload exactly equals reviewed document");
  input.checked=false;input.handlers.change();
  assert(el("summary-exports").hidden&&el("share-link").value==="");
  failType="AllergyIntolerance";
  await el("load-summary").click();
  assert(el("summary-status").textContent.includes("Some sections could not be loaded"));
  assert(el("prepare-summary").disabled);
  const diary=evaluate("HealthLensJourney");
  diary.initialize(p);diary.showClinical(one.rows);
  assert(el("journey-clinical").textContent.includes("Clinical measurements keep their original units"));
  const glucose=diary.buildBundle(p,"glucose",[{id:"entry1",time:"2026-12-20T08:00:00Z",value:5.3,context:"Fasting",note:"Synthetic"}]);
  const g=json(glucose);assert.equal(g.type,"collection");
  assert.equal(g.entry[1].resource.code.coding[0].code,"14743-9");
  assert.equal(g.entry[1].resource.valueQuantity.code,"mmol/L");
  assert.equal(g.entry[1].resource.subject.reference,g.entry[0].fullUrl);
  assert.equal(g.entry[1].resource.performer[0].reference,g.entry[0].fullUrl);
  const b=json(diary.buildBundle(p,"bladder",[{id:"entry2",time:"2026-12-20T08:00:00Z",value:null,context:"Mild",leakage:"No"}]));
  assert(!("valueQuantity" in b.entry[1].resource));assert(b.entry[1].resource.dataAbsentReason);
  failType="";
  await el("load-summary").click();
  el("journey-example").click();
  assert(el("list-DiaryGlucose").children.length===7,"Diary entries appear in the combined selection");
  el("preset-months").value="3";el("apply-preset").click();
  el("list-DiaryGlucose").children[0].children[0].children[0].checked=true;
  el("list-DiaryGlucose").children[0].children[0].children[0].handlers.change();
  el("prepare-summary").click();
  const combined=JSON.parse(el("bundle-preview").textContent);
  const patientRef=combined.entry[1].fullUrl;
  const home=combined.entry.filter(e=>e.resource.meta?.tag?.some(t=>t.code==="patient-entered"));
  assert(home.length>0&&combined.entry.some(e=>e.resource.resourceType==="Condition"),"Combined patient diary and clinical record");
  assert(home.every(e=>e.resource.subject.reference===patientRef&&e.resource.performer[0].reference===patientRef));
  assert(combined.entry[0].resource.section.some(s=>s.title.includes("unverified")));
  assert(el("summary-exports").hidden===false);
  el("journey-list").children[0].children[1].children[0].children[4].children[0].click();
  assert(el("summary-exports").hidden,"Diary removal invalidates the reviewed document");
  assert(el("share-link").value==="");
  sharing.reset();data.clear();assert(el("summary-content").hidden&&!el("share-link").value);
  assert.throws(()=>data.search("Condition"));
  // Check the actual launch settings and inline app scripts parse as JS.
  for(const name of ["index.html","launch.html"]){
    for(const m of source(name).matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new vm.Script(m[1]);
  }
  console.log("PASS: patient scoping, cache dedup/reuse/retry, LDL/glucose code coverage, empty/error distinction, explicit selection, Composition references, consent gate, exact encrypted snapshot, token isolation, stale review invalidation, both diary FHIR exports, session clear and script syntax.");
})().catch(e=>{console.error(e);process.exitCode=1;});

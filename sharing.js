/* Week 10: patient summary and export. Adapted from the course's
 * samoanGuy7/Smart-App example; designed for synthetic data only.
 * Read-only SMART client; nothing is uploaded until explicit confirmation.
 */
"use strict";
const HealthLensSharing=(()=>{
const specs=[
  {type:"Condition",title:"Health conditions",code:"11450-4"},
  {type:"AllergyIntolerance",title:"Allergies and intolerances",code:"48765-2"},
  {type:"MedicationRequest",title:"Medication prescriptions",code:"10160-0"},
  {type:"Immunization",title:"Immunizations",code:"11369-6"},
  {type:"VitalSigns",resourceType:"Observation",title:"Vital signs",code:"8716-3"},
  {type:"Observation",title:"Laboratory results",code:"30954-2"},
  {type:"OtherObservation",resourceType:"Observation",title:"Other clinical observations",code:"other-clinical-observations",local:true},
  {type:"DiaryGlucose",title:"Patient-entered home glucose (unverified)",code:"patient-glucose-diary",local:true,diary:"glucose"},
  {type:"DiaryBladder",title:"Patient-entered bladder diary (unverified)",code:"patient-bladder-diary",local:true,diary:"bladder"}
];
const localSystem="https://wan-huang.github.io/Smart-App/codes";
function observationGroup(r){
  const categories=(r.category||[]).flatMap(c=>c.coding||[]).filter(c=>c.system==="http://terminology.hl7.org/CodeSystem/observation-category").map(c=>c.code);
  return categories.includes("vital-signs")?"VitalSigns":categories.includes("laboratory")?"Observation":"OtherObservation";
}
function suggested(s,r,cutoff){
  const active=(r.clinicalStatus?.coding||[]).some(c=>c.code==="active"||c.code==="recurrence"||c.code==="relapse");
  if(s.type==="Condition")return active;
  if(s.type==="AllergyIntolerance")return true; // selected for review, not inferred allergies
  if(s.type==="MedicationRequest")return r.status==="active";
  if(s.type==="OtherObservation")return false;
  const t=Date.parse(recordDate(r));
  return Number.isFinite(t)&&t>=cutoff&&t<=Date.now();
}
function codeText(concept){
  // Prefer human-readable text, then the coded display, then the code itself.
  return concept?.text || concept?.coding?.find(c=>c.display)?.display || concept?.coding?.[0]?.code || "";
}

function recordDate(r){
  return r.effectiveDateTime||r.effectivePeriod?.end||r.effectivePeriod?.start||r.issued||r.authoredOn||r.occurrenceDateTime||r.onsetDateTime||r.recordedDate||"";
}

function quantityLabel(q){
  return Number.isFinite(q?.value) ? (q.comparator||"")+q.value+" "+(q.unit||q.code||"(unit not recorded)") : "";
}

function recordLabel(r){
  // Display information as recorded, including status and date, rather than inferring a diagnosis or medication use.
  let title=codeText(r.code), value="";
  if(r.resourceType==="MedicationRequest")title=codeText(r.medicationCodeableConcept)||r.medicationReference?.display||r.medicationReference?.reference||"Medication name not recorded";
  if(r.resourceType==="Immunization")title=codeText(r.vaccineCode);
  if(r.resourceType==="Observation"){
    value=quantityLabel(r.valueQuantity)||codeText(r.valueCodeableConcept)||r.valueString||"";
    if(r.component?.length)value=[value,...r.component.map(c=>(codeText(c.code)||"Component")+": "+(quantityLabel(c.valueQuantity)||codeText(c.valueCodeableConcept)||c.valueString||"Not recorded"))].filter(Boolean).join("; ");
    if(!value)value="Value not recorded";
    if(r.meta?.tag?.some(t=>t.system===localSystem&&t.code==="patient-entered")){
      title="Patient-entered: "+(title||"Diary entry");
      if(r.note?.length)value+=" · "+r.note.map(n=>n.text).filter(Boolean).join("; ");
    }
  }
  const status=r.status||codeText(r.clinicalStatus)||codeText(r.verificationStatus);
  return [title||"Name not recorded",value,status,(r.meta?.tag?.some(t=>t.system===localSystem&&t.code==="patient-entered")?new Date(recordDate(r)).toLocaleString():recordDate(r).slice(0,10))].filter(Boolean).join(" · ");
}

function patientMatches(r,id){
  // All five search types use subject or patient; reject any resource that does not match the authorized patient.
  const ref=r.subject?.reference||r.patient?.reference||"";
  return ref==="Patient/"+id||ref.endsWith("/Patient/"+id);
}

function sectionRows(resources,type,id){
  if(!Array.isArray(resources))throw Error("Unexpected FHIR response");
  const matching=resources.filter(r=>r?.resourceType===type&&patientMatches(r,id)&&r.status!=="entered-in-error"&&r.status!=="cancelled"&&!["entered-in-error","refuted"].includes(r.verificationStatus?.coding?.[0]?.code));
  const rank=r=>{const t=Date.parse(recordDate(r));return Number.isFinite(t)?t:-Infinity;};
  const unique=[...new Map(matching.filter(r=>r.id).map(r=>[r.id,r])).values()].sort((a,b)=>rank(b)-rank(a));
  return {total:unique.length,rows:unique.slice(0,20)};
}

function xmlText(s){
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}

function coding(code,display){
  return {coding:[{system:"http://loinc.org",code,display}]};
}

function documentBundle(patient,sections,base,uuid,now){
  // Build a portable R4 document. Each selected resource gets a true UUID fullUrl;
  // internal references are rewritten, and other relative references retain their source context.
  if(sections.some(s=>s.error))throw Error("Cannot share incomplete retrieval");
  const time=now();
  const docId=uuid(), deviceId=uuid();
  const source=base.replace(/\/+$/,"");
  const identity={resourceType:"Patient",id:patient.id,name:patient.name,gender:patient.gender,birthDate:patient.birthDate};
  const selected=[identity,...sections.flatMap(s=>s.rows)];
  const refs=new Map(selected.map(r=>[r.resourceType+"/"+r.id,"urn:uuid:"+uuid()]));
  const patientRef=refs.get("Patient/"+patient.id);
  function copyResource(r){
    // Preserve source clinical fields. Resolve references to selected entries;
    // leave references to resources not included in this limited snapshot in source context.
    const copy=JSON.parse(JSON.stringify(r));
    function walk(v){
      if(!v||typeof v!=="object")return;
      if(typeof v.reference==="string"){
        const ref=v.reference;
        const local=ref.startsWith(source+"/")?ref.slice(source.length+1):ref;
        if(refs.has(local))v.reference=refs.get(local);
        else if(/^[A-Z][A-Za-z]+\/[A-Za-z0-9.-]+(?:\/_history\/[A-Za-z0-9.-]+)?$/.test(ref))v.reference=source+"/"+ref;
      }
      Object.values(v).forEach(walk);
    }
    walk(copy);
    return {fullUrl:refs.get(r.resourceType+"/"+r.id),resource:copy};
  }
  const paragraphs=sections.map(s=>{
    const entries=s.rows.map(r=>({reference:refs.get(r.resourceType+"/"+r.id)}));
    const empty="No matching records returned; absence is not confirmed.";
    const items=s.rows.map(r=>"<li>"+xmlText(recordLabel(r))+"</li>").join("");
    const description=s.total>s.rows.length?"<p>Selected "+s.rows.length+" of "+s.total+" matching records.</p>":"";
    const text={status:"generated",div:'<div xmlns="http://www.w3.org/1999/xhtml">'+(items?description+"<ul>"+items+"</ul>":"<p>"+xmlText(empty)+"</p>")+"</div>"};
    return {title:s.title,code:s.local?{coding:[{system:localSystem,code:s.code,display:s.title}],text:s.title}:coding(s.code,s.title),text,...(entries.length?{entry:entries}:{emptyReason:{coding:[{system:"http://terminology.hl7.org/CodeSystem/list-empty-reason",code:"unavailable",display:"Unavailable"}],text:empty}})};
  });
  const composition={resourceType:"Composition",id:docId,status:"final",type:coding("60591-5","Patient summary Document"),subject:{reference:patientRef},date:time,author:[{reference:"urn:uuid:"+deviceId}],title:"HealthLens appointment summary (educational)",text:{status:"generated",div:'<div xmlns="http://www.w3.org/1999/xhtml"><p>Synthetic educational appointment summary. Selected clinical records and/or unverified patient-entered diary entries only; not a complete clinical record or validated IPS.</p></div>'},section:paragraphs};
  return {resourceType:"Bundle",type:"document",identifier:{system:"urn:ietf:rfc:3986",value:"urn:uuid:"+docId},timestamp:time,entry:[{fullUrl:"urn:uuid:"+docId,resource:composition},...selected.map(copyResource),{fullUrl:"urn:uuid:"+deviceId,resource:{resourceType:"Device",id:deviceId,status:"active",deviceName:[{name:"HealthLens educational prototype",type:"user-friendly-name"}]}}]};
}

function sandboxAllowed(base){
  // Only the course's SMART Health IT sandbox is permitted to upload demo data.
  return /^https:\/\/launch\.smarthealthit\.org\/v\/r4\/sim\/[A-Za-z0-9_-]+\/fhir\/?$/.test(base||"");
}

function base64url(value){
  const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
  let binary="";
  bytes.forEach(b=>binary+=String.fromCharCode(b));
  return btoa(binary).replace(/=+$/g,"").replace(/\+/g,"-").replace(/\//g,"_");
}
const el=id=>document.getElementById(id);
let state=null,revision=0;
function clearOutput(){
  el("share-output").hidden=true;
  el("share-qr").textContent="";
  el("share-link").value="";
  el("open-viewer").removeAttribute("href");
  el("share-consent").checked=false;
  el("create-link").disabled=true;
}
function reset(){
  revision++;
  state=null;
  clearOutput();
  el("summary-content").hidden=true;
  el("summary-exports").hidden=true;
  el("selected-preview").textContent="";
  el("prepare-summary").disabled=true;
  el("selection-count").textContent="0 selected";
  el("bundle-preview").textContent="";
  el("summary-status").hidden=true;
  el("load-summary").disabled=false;
  for(const s of specs){el("list-"+s.type).textContent="";el("count-"+s.type).textContent="";}
}
function initialize(data,patient,onRefresh){
  reset();
  state={data,patient,base:data.base,bundle:null,busy:false,sections:[],selected:new Set(),loaded:false,onRefresh};
  el("load-summary").textContent="Load clinical records & diary";
}
function showStatus(message){
  el("summary-status").hidden=false;
  el("summary-status").textContent=message;
}
const keyOf=r=>r.resourceType+"/"+r.id;
function invalidateReview(){
  if(!state)return;
  state.bundle=null;
  revision++;
  clearOutput();
  el("summary-exports").hidden=true;
  el("bundle-preview").textContent="";
  el("selected-preview").textContent="";
  el("share-status").textContent="";
  el("selection-count").textContent=state.selected.size+" selected";
  el("prepare-summary").disabled=state.busy||!state.selected.size||state.sections.some(s=>s.error);
}
function renderSection(s){
  const list=el("list-"+s.type);
  list.textContent="";
  list.className="choice-list";
  el("count-"+s.type).textContent=s.error?"Unavailable":s.rows.length+" of "+s.total+" available";
  if(s.error||!s.rows.length){
    const li=document.createElement("li");
    li.textContent=s.error?"Could not retrieve this section.":s.diary?"No entries in this diary yet. Add them in My health journey.":"No matching records returned; absence is not confirmed.";
    list.append(li);
    return;
  }
  for(const row of s.rows){
    const li=document.createElement("li"),label=document.createElement("label");
    const input=document.createElement("input");input.type="checkbox";input.checked=state.selected.has(keyOf(row));
    input.disabled=state.busy;
    input.addEventListener("change",()=>{
      if(!state||state.busy)return;
      if(input.checked)state.selected.add(keyOf(row));else state.selected.delete(keyOf(row));
      invalidateReview();
    });
    const span=document.createElement("span");span.textContent=recordLabel(row);
    label.append(input,span);li.append(label);list.append(li);
  }
}
function setSelectionDisabled(disabled){
  document.querySelectorAll("#summary-content .choice-list input").forEach(input=>input.disabled=disabled);
  el("prepare-summary").disabled=disabled||!state?.selected.size||state?.sections.some(s=>s.error);
  el("clear-selection").disabled=disabled;
  el("apply-preset").disabled=disabled;
}
// All successful requests use the same authorized session cache as the overview.
async function loadSummary(){
  if(!state||state.busy)return;
  const current=state,refresh=current.loaded;
  current.selected.clear();
  invalidateReview();
  const run=revision;
  current.busy=true;
  el("summary-content").hidden=true;
  el("load-summary").disabled=true;
  showStatus("Loading clinical records…");
  try{
    if(current.data.id!==current.patient.id||!sandboxAllowed(current.base))throw Error("Unsupported sandbox or patient context");
    // One shared Observation response feeds three clinical categories.
    const sections=await Promise.all(specs.filter(s=>!s.diary).map(async s=>{
      try{
        const type=s.resourceType||s.type;
        const {rows}=await current.data.search(type,{refresh:refresh&&s.type!=="Observation"&&s.type!=="OtherObservation"});
        const subset=type==="Observation"?rows.filter(r=>observationGroup(r)===s.type):rows;
        return {...s,...sectionRows(subset,type,current.data.id)};
      }catch(error){return {...s,total:0,rows:[],error:true};}
    }));
    sections.push(...diarySections());
    if(run!==revision||state!==current)return;
    current.sections=sections;
    current.loaded=true;
    current.busy=false;
    sections.forEach(renderSection);
    el("summary-content").hidden=false;
    setSelectionDisabled(false);
    const stamp=new Date().toLocaleString();
    if(sections.some(s=>s.error)){
      showStatus("Some sections could not be loaded. Sharing is disabled until all requests succeed. Refresh to retry, or sign in again.");
      return;
    }
    showStatus("Retrieved "+stamp+". Select individual records or use the suggested selection to prepare a new summary.");
    // Reuse the broader Observation result in the dashboard instead of a second request.
    current.onRefresh?.();
  }catch(error){
    if(run===revision)showStatus("Unable to load the summary from the course sandbox. Please sign in again or retry.");
  }finally{
    if(run===revision){current.busy=false;el("load-summary").disabled=false;el("load-summary").textContent="Refresh clinical records & diary";}
  }
}
function diarySections(){
  const rowsByKind=typeof HealthLensJourney!=="undefined"?HealthLensJourney.shareRows():[];
  return specs.filter(s=>s.diary).map(s=>{
    const rows=(rowsByKind.find(d=>d.kind===s.diary)?.rows||[]).slice().sort((a,b)=>recordDate(b).localeCompare(recordDate(a)));
    return {...s,rows,total:rows.length};
  });
}
function diaryChanged(){
  if(!state?.loaded||state.busy)return;
  const updated=diarySections();
  state.sections=[...state.sections.filter(s=>!s.diary),...updated];
  const valid=new Set(state.sections.flatMap(s=>s.rows.map(keyOf)));
  state.selected=new Set([...state.selected].filter(k=>valid.has(k)));
  updated.forEach(renderSection);
  invalidateReview();
  showStatus("Diary updated. Select any new entries and review your appointment summary again.");
}
function applyPreset(){
  if(!state?.loaded||state.busy)return;
  const months=Number(el("preset-months").value)||3;
  const cutoff=new Date();cutoff.setMonth(cutoff.getMonth()-months);
  state.selected.clear();
  for(const s of state.sections)for(const r of s.rows)if(suggested(s,r,cutoff.getTime()))state.selected.add(keyOf(r));
  state.sections.forEach(renderSection);
  invalidateReview();
  showStatus("Suggested records selected. Review and adjust the selection before creating a summary.");
}
el("apply-preset").addEventListener("click",applyPreset);
function prepareSelection(){
  if(!state||state.busy||!state.selected.size||state.sections.some(s=>s.error))return;
  invalidateReview();
  const sections=state.sections.map(s=>({...s,rows:s.rows.filter(r=>state.selected.has(keyOf(r)))})).filter(s=>s.rows.length);
  state.bundle=documentBundle(state.patient,sections,state.base,()=>crypto.randomUUID(),()=>new Date().toISOString());
  const preview=el("selected-preview");
  function add(tag,text,parent=preview){const element=document.createElement(tag);element.textContent=text;parent.append(element);return element;}
  const p=state.patient;
  const n=p.name?.find(n=>n.use==="official")||p.name?.[0];
  add("h3","Your reviewed appointment summary");
  add("p",(n?.text||[...(n?.given||[]),n?.family].filter(Boolean).join(" ")||"Name not recorded")+" · Birth date: "+(p.birthDate||"Not recorded")+" · Gender: "+(p.gender||"Not recorded"));
  add("p","Prepared: "+new Date(state.bundle.timestamp).toLocaleString());
  for(const section of sections){
    add("h4",section.title+" ("+section.rows.length+" selected)");
    const ul=add("ul","");section.rows.forEach(r=>add("li",recordLabel(r),ul));
  }
  add("p","Only selected records and basic patient identity are included. Patient-entered diary entries are unverified and separate from clinical measurements. Review the exact JSON for additional fields. Not a complete clinical record or validated IPS.");
  el("bundle-preview").textContent=JSON.stringify(state.bundle,null,2);
  el("summary-exports").hidden=false;
  preview.scrollIntoView({behavior:"smooth",block:"start"});
}
// Download locally. The print control opens the browser's Save as PDF dialog.
function downloadBundle(){
  if(!state?.bundle||state.busy)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(state.bundle,null,2)],{type:"application/fhir+json"}));
  const a=document.createElement("a");a.href=url;a.download="healthlens-appointment-summary.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// The JOSE library encrypts the exact reviewed document in the browser.
// The hosting management token is used only for the upload and never shared or persisted.
async function createHealthLink(){
  if(!state?.bundle||state.busy||!el("share-consent").checked||!sandboxAllowed(state.base))return;
  const current=state,run=revision;
  current.busy=true;
  clearOutput();
  el("share-consent").disabled=true;
  el("load-summary").disabled=true;
  setSelectionDisabled(true);
  const status=el("share-status");
  try{
    status.textContent="Encrypting the reviewed summary…";
    const jose=await import("https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm");
    const keyBytes=crypto.getRandomValues(new Uint8Array(32));
    const jwe=await new jose.CompactEncrypt(new TextEncoder().encode(JSON.stringify(current.bundle)))
      .setProtectedHeader({alg:"dir",enc:"A256GCM",cty:"application/fhir+json"}).encrypt(keyBytes);
    if(run!==revision||state!==current)return;
    status.textContent="Uploading encrypted data to the demo host…";
    const response=await fetch("https://api.vaxx.link/api/shl",{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
    if(!response.ok)throw Error("Demo host could not create the link ("+response.status+")");
    const created=await response.json();
    if(typeof created.id!=="string"||!created.id||typeof created.managementToken!=="string"||!created.managementToken)throw Error("Unexpected demo host response");
    if(run!==revision||state!==current)return;
    const manifest="https://api.vaxx.link/api/shl/"+encodeURIComponent(created.id);
    if(manifest.length>128)throw Error("Manifest URL too long for SHL");
    const uploaded=await fetch(manifest+"/file",{method:"POST",headers:{"content-type":"application/fhir+json",authorization:"Bearer "+created.managementToken},body:jwe});
    if(!uploaded.ok)throw Error("Demo host could not store the encrypted summary ("+uploaded.status+")");
    if(run!==revision||state!==current)return;
    const payload={url:manifest,key:base64url(keyBytes),label:"HealthLens synthetic appointment summary"};
    // No U flag: recipient retrieves the manifest, then its encrypted file.
    const shlink="shlink:/"+base64url(JSON.stringify(payload));
    const viewer="https://viewer.tcpdev.org/shlink.html#"+shlink;
    el("share-link").value=viewer;
    el("open-viewer").href=viewer;
    el("share-output").hidden=false;
    status.textContent="Link created. Scan the code or open the viewer to test.";
    try{
      new QRCode(el("share-qr"),{text:viewer,width:240,height:240,correctLevel:QRCode.CorrectLevel.L});
    }catch(error){status.textContent="Link created, but QR rendering failed. Open or copy the viewer link instead.";}
  }catch(error){
    if(run===revision)status.textContent="Unable to create a SMART Health Link. The demo service or encryption library may be unavailable. You can still download or print the summary.";
  }finally{
    if(run===revision&&state===current){
      current.busy=false;
      el("share-consent").disabled=false;
      el("load-summary").disabled=false;
      el("create-link").disabled=!el("share-consent").checked;
      setSelectionDisabled(false);
    }
  }
}
el("load-summary").addEventListener("click",loadSummary);
el("download-bundle").addEventListener("click",downloadBundle);
function print(mode){document.body.dataset.print=mode;try{window.print();}finally{delete document.body.dataset.print;}}
el("print-summary").addEventListener("click",()=>{if(state?.bundle&&!state.busy)print("summary");});
el("prepare-summary").addEventListener("click",prepareSelection);
el("clear-selection").addEventListener("click",()=>{
  if(!state||state.busy)return;
  state.selected.clear();state.sections.forEach(renderSection);invalidateReview();
});
el("share-consent").addEventListener("change",()=>{el("create-link").disabled=!el("share-consent").checked||!state?.bundle||state.busy;});
el("create-link").addEventListener("click",createHealthLink);
el("copy-link").addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(el("share-link").value);el("share-status").textContent="Viewer link copied.";}
  catch{el("share-link").select();el("share-status").textContent="Select and copy the link manually.";}
});
return {initialize,reset,documentBundle,recordLabel,print,diaryChanged,isBusy:()=>!!state?.busy};
})();

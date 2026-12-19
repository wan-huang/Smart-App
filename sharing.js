/* Week 10: patient summary and export. Adapted from the course's
 * samoanGuy7/Smart-App example; designed for synthetic data only.
 * Read-only SMART client; nothing is uploaded until explicit confirmation.
 */
"use strict";
const HealthLensSharing=(()=>{
const specs=[
  {
    "type": "Condition",
    "title": "Health conditions",
    "code": "11450-4"
  },
  {
    "type": "AllergyIntolerance",
    "title": "Allergies and intolerances",
    "code": "48765-2"
  },
  {
    "type": "MedicationRequest",
    "title": "Medication prescriptions",
    "code": "10160-0"
  },
  {
    "type": "Immunization",
    "title": "Immunizations",
    "code": "11369-6"
  },
  {
    "type": "Observation",
    "title": "Diagnostic results and measurements",
    "code": "30954-2"
  }
];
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
    if(!value&&r.component?.length)value=r.component.map(c=>(codeText(c.code)||"Component")+": "+(quantityLabel(c.valueQuantity)||codeText(c.valueCodeableConcept)||c.valueString||"Not recorded")).join("; ");
    if(!value)value="Value not recorded";
  }
  const status=r.status||codeText(r.clinicalStatus)||codeText(r.verificationStatus);
  return [title||"Name not recorded",value,status,recordDate(r).slice(0,10)].filter(Boolean).join(" · ");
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
    const description=s.total>s.rows.length?"<p>Showing "+s.rows.length+" of "+s.total+" matching records.</p>":"";
    const text={status:"generated",div:'<div xmlns="http://www.w3.org/1999/xhtml">'+(items?description+"<ul>"+items+"</ul>":"<p>"+xmlText(empty)+"</p>")+"</div>"};
    return {title:s.title,code:coding(s.code,s.title),text,...(entries.length?{entry:entries}:{emptyReason:{coding:[{system:"http://terminology.hl7.org/CodeSystem/list-empty-reason",code:"unavailable",display:"Unavailable"}],text:empty}})};
  });
  const composition={resourceType:"Composition",id:docId,status:"final",type:coding("60591-5","Patient summary Document"),subject:{reference:patientRef},date:time,author:[{reference:"urn:uuid:"+deviceId}],title:"HealthLens patient summary (educational)",text:{status:"generated",div:'<div xmlns="http://www.w3.org/1999/xhtml"><p>Synthetic educational summary. Selected records only; not a complete clinical record or validated IPS.</p></div>'},section:paragraphs};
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
  el("bundle-preview").textContent="";
  el("summary-status").hidden=true;
  el("load-summary").disabled=false;
  for(const s of specs){el("list-"+s.type).textContent="";el("count-"+s.type).textContent="";}
}
function initialize(client,patient){
  reset();
  state={client,patient,base:client.state?.serverUrl||"",bundle:null,busy:false};
}
function showStatus(message){
  el("summary-status").hidden=false;
  el("summary-status").textContent=message;
}
function renderSection(s){
  const list=el("list-"+s.type);
  list.textContent="";
  el("count-"+s.type).textContent=s.error?"Unavailable":s.rows.length+" of "+s.total;
  const lines=s.error?["Could not retrieve this section."]:s.rows.length?s.rows.map(recordLabel):["No matching records returned."];
  for(const line of lines){const li=document.createElement("li");li.textContent=line;list.append(li);}
}
// Request the authorized patient's five summary sections; retain a distinct error state.
async function loadSummary(){
  if(!state||state.busy)return;
  const current=state,run=++revision;
  current.bundle=null;
  current.busy=true;
  clearOutput();
  el("share-status").textContent="";
  el("summary-content").hidden=true;
  el("summary-exports").hidden=true;
  el("bundle-preview").textContent="";
  el("load-summary").disabled=true;
  showStatus("Loading clinical records…");
  try{
    const id=current.client.patient.id;
    if(!id||id!==current.patient.id||!sandboxAllowed(current.base))throw Error("Unsupported sandbox or patient context");
    const sections=await Promise.all(specs.map(async s=>{
      try{
        const resources=await current.client.request(s.type+"?patient="+encodeURIComponent(id),{flat:true,pageLimit:0});
        return {...s,...sectionRows(resources,s.type,id)};
      }catch(error){return {...s,total:0,rows:[],error:true};}
    }));
    if(run!==revision||state!==current)return;
    sections.forEach(renderSection);
    el("summary-content").hidden=false;
    if(sections.some(s=>s.error)){
      showStatus("Some clinical information could not be loaded. Sharing and export are disabled until all sections are retrieved successfully. Sign out and sign in again if you have not approved the new permissions.");
      return;
    }
    current.bundle=documentBundle(current.patient,sections,current.base,()=>crypto.randomUUID(),()=>new Date().toISOString());
    el("bundle-preview").textContent=JSON.stringify(current.bundle,null,2);
    el("summary-exports").hidden=false;
    showStatus("Summary ready. This is a selected educational FHIR document, not a complete clinical record or validated IPS.");
  }catch(error){
    if(run===revision)showStatus("Unable to prepare the summary from the course sandbox. Please sign in again or retry.");
  }finally{
    if(run===revision){current.busy=false;el("load-summary").disabled=false;el("load-summary").textContent="Refresh patient summary";}
  }
}
// Download locally. The print control opens the browser's Save as PDF dialog.
function downloadBundle(){
  if(!state?.bundle||state.busy)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(state.bundle,null,2)],{type:"application/fhir+json"}));
  const a=document.createElement("a");a.href=url;a.download="healthlens-synthetic-summary.json";a.click();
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
    const payload={url:manifest,key:base64url(keyBytes),label:"HealthLens synthetic patient summary"};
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
    }
  }
}
el("load-summary").addEventListener("click",loadSummary);
el("download-bundle").addEventListener("click",downloadBundle);
el("print-summary").addEventListener("click",()=>{if(state?.bundle&&!state.busy)window.print();});
el("share-consent").addEventListener("change",()=>{el("create-link").disabled=!el("share-consent").checked||!state?.bundle||state.busy;});
el("create-link").addEventListener("click",createHealthLink);
el("copy-link").addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(el("share-link").value);el("share-status").textContent="Viewer link copied.";}
  catch{el("share-link").select();el("share-status").textContent="Select and copy the link manually.";}
});
return {initialize,reset};
})();

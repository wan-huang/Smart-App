/* Patient-entered tracking: a lightweight, in-memory diary, never written to FHIR. */
"use strict";
const HealthLensJourney=(()=>{
  const el=id=>document.getElementById(id);
  const localSystem="https://wan-huang.github.io/Smart-App/codes";
  const ucum="http://unitsofmeasure.org";
  let patient=null,clinical=[],mode="glucose",entries={glucose:[],bladder:[]};
  const title=()=>mode==="glucose"?"Home glucose diary":"Bladder diary";
  function localTime(date=new Date()){
    return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
  function fmtTime(value){return new Date(value).toLocaleString();}
  function node(tag,text,parent){
    const n=document.createElement(tag);if(text!==null)n.textContent=text;if(parent)parent.append(n);return n;
  }
  const contexts=["Fasting","Before meal","1 hour after meal","2 hours after meal","Other / not specified"];
  const urgencyLevels=["None","Mild","Moderate","Strong","Not recorded"];
  const leakageOptions=["No","Yes","Not recorded"];
  const number=value=>value!==""&&Number.isFinite(Number(value))&&Number(value)>=0;
  function buildFields(){
    const fields=el("journey-fields");
    fields.innerHTML='<label>Date and time<input type="datetime-local" id="entry-time" required></label>'+
      (mode==="glucose"?
        '<label>Finger-stick glucose (mmol/L)<input type="number" id="entry-value" min="0.1" step="0.1" required placeholder="e.g. 5.2"></label><label>Meal timing<select id="entry-context">'+contexts.map(v=>'<option>'+v+'</option>').join("")+'</select></label>':
        '<label>Urine volume (mL, optional)<input type="number" min="0" step="1" id="entry-value" placeholder="If measured"></label><label>Urgency<select id="entry-context">'+urgencyLevels.map(v=>'<option>'+v+'</option>').join("")+'</select></label><label>Leakage<select id="entry-leakage">'+leakageOptions.map(v=>'<option>'+v+'</option>').join("")+'</select></label>');
    el("entry-time").value=localTime();
    el("journey-note").value="";
  }
  function identity(){
    const n=patient?.name?.find(n=>n.use==="official")||patient?.name?.[0];
    return n?.text||[...(n?.given||[]),n?.family].filter(Boolean).join(" ")||"Name not recorded";
  }
  function showClinical(rows){
    clinical=rows;
    if(patient)renderClinical();
  }
  function renderClinical(){
    const box=el("journey-clinical");box.textContent="";
    node("h3","From your clinical record",box);
    if(mode==="bladder"){
      node("p","Clinical conditions and medications are available in Share my record. The diary below contains only patient-entered events.",box);
    }else if(clinical===null){
      node("p","Clinical glucose results could not be retrieved.",box);
    }else{
      const glucose=clinical.filter(o=>HealthLensData.hasCode(o.code,HealthLensData.GLUCOSE)).sort((a,b)=>Date.parse(b.effectiveDateTime||b.issued||0)-Date.parse(a.effectiveDateTime||a.issued||0)).slice(0,5);
      if(!glucose.length)node("p","No matching clinical glucose observations were returned.",box);
      else{
        const ul=node("ul",null,box);glucose.forEach(o=>{
          const name=o.code?.text||o.code?.coding?.find(c=>c.display)?.display||"Glucose";
          const q=o.valueQuantity;
          const value=Number.isFinite(q?.value)?(q.comparator||"")+q.value+" "+(q.unit||q.code||"(unit not recorded)"):"Value not recorded";
          const date=String(o.effectiveDateTime||o.issued||"").slice(0,10);
          node("li",[name,value,o.status,date].filter(Boolean).join(" · "),ul);
        });
      }
      node("p","Clinical measurements keep their original units and methods. The home diary is displayed separately in mmol/L.",box).className="muted";
    }
  }
  function renderChart(rows){
    const holder=el("journey-chart");holder.textContent="";
    if(!rows.length)return;
    let points,label;
    if(mode==="glucose"){
      points=rows.slice(-10).map(r=>({value:r.value,label:new Date(r.time).toLocaleDateString(undefined,{month:"short",day:"numeric"})}));
      label="Recent home glucose readings (mmol/L)";
    }else{
      const counts=new Map();
      rows.forEach(r=>{const day=new Date(r.time).toLocaleDateString("en-CA");counts.set(day,(counts.get(day)||0)+1);});
      points=[...counts].slice(-10).map(([label,value])=>({label,value}));
      label="Recorded visits per day (not necessarily all visits)";
    }
    node("h3",label,holder);
    const chart=node("div",null,holder);chart.className="trend";chart.setAttribute("role","img");
    chart.setAttribute("aria-label",label+": "+points.map(p=>p.label+" "+p.value).join(", "));
    const max=Math.max(1,...points.map(p=>p.value));
    points.forEach(point=>{
      const col=node("div",null,chart);col.className="trend-col";
      node("span",String(point.value),col);
      const bar=node("span",null,col);bar.className="trend-bar";bar.style.height=(point.value/max*72)+"%";
      node("span",point.label,col).className="trend-label";
    });
    node("p","Chart shows recorded entries only; no clinical thresholds or recommendations.",holder).className="date";
  }
  function render(){
    if(!patient)return;
    const rows=[...entries[mode]].sort((a,b)=>a.time.localeCompare(b.time));
    el("report-name").textContent=title();
    el("report-identity").textContent=identity()+" · "+rows.length+" fictional patient-entered "+(rows.length===1?"entry":"entries");
    el("journey-print").disabled=el("journey-fhir").disabled=!rows.length;
    el("journey-example").disabled=rows.length>0;
    renderChart(rows);
    const list=el("journey-list");list.textContent="";
    if(!rows.length){node("p","No diary entries yet. Add a fictional entry or load examples.",list).className="notice";return;}
    const table=node("table",null,list),head=node("thead",null,table),tr=node("tr",null,head);
    ["Date & time",mode==="glucose"?"Glucose":"Volume",mode==="glucose"?"Meal timing":"Urgency / leakage","Note",""].forEach(t=>node("th",t,tr));
    const body=node("tbody",null,table);
    rows.slice().reverse().forEach(r=>{
      const row=node("tr",null,body);
      [fmtTime(r.time),r.value===null?"Not recorded":r.value+(mode==="glucose"?" mmol/L":" mL"),mode==="glucose"?r.context:r.context+" / "+r.leakage,r.note||"—"].forEach(v=>node("td",v,row));
      const td=node("td",null,row);td.className="remove-entry";
      const btn=node("button","Remove",td);btn.type="button";btn.className="mini danger-link";
      btn.setAttribute("aria-label","Remove entry from "+fmtTime(r.time));
      btn.addEventListener("click",()=>{if(sharingBusy())return;entries[mode]=entries[mode].filter(e=>e.id!==r.id);render();notifyChange();});
    });
  }
  function changeMode(next){
    mode=next;
    document.querySelectorAll("[data-journey]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.journey===mode)));
    el("journey-status").textContent="";
    buildFields();renderClinical();render();
  }
  function add(event){
    event.preventDefault();if(!patient||sharingBusy())return;
    const value=el("entry-value").value,time=new Date(el("entry-time").value);
    if(!Number.isFinite(time.getTime())|| (mode==="glucose"&&(!number(value)||Number(value)<=0))||(mode==="bladder"&&value!==""&&!number(value))){
      el("journey-status").textContent="Please enter a valid date/time and measurement.";return;
    }
    entries[mode].push({id:crypto.randomUUID(),time:time.toISOString(),value:value===""?null:Number(value),context:el("entry-context").value,leakage:mode==="bladder"?el("entry-leakage").value:undefined,note:el("journey-note").value.trim()});
    el("journey-status").textContent="Fictional entry added to this session.";
    buildFields();render();notifyChange();
  }
  function loadExamples(){
    if(!patient||entries[mode].length||sharingBusy())return;
    const now=new Date();
    for(let i=0;i<7;i++){
      const d=new Date(now);d.setDate(now.getDate()-6+i);d.setHours(i%2?13:8,15,0,0);
      entries[mode].push({id:crypto.randomUUID(),time:d.toISOString(),value:mode==="glucose"?[5.2,6.8,5.0,7.1,5.3,6.6,5.4][i]:[180,230,150,210,190,260,null][i],context:mode==="glucose"?(i%2?"1 hour after meal":"Fasting"):["Mild","Moderate","Strong","Mild","None","Moderate","Not recorded"][i],leakage:mode==="bladder"?"No":undefined,note:"Fictional demonstration entry"});
    }
    el("journey-status").textContent="Loaded fictional examples for this diary. You can add or remove entries.";
    render();notifyChange();
  }
  function buildBundle(person,kind,rows,uuid=()=>crypto.randomUUID()){
    // Collection, not IPS: a Patient plus patient-reported Observation resources.
    // No write-back; the references link every entry to the exported Patient.
    const patientRef="urn:uuid:"+uuid();
    const identity={resourceType:"Patient",id:person.id,name:person.name,birthDate:person.birthDate,gender:person.gender};
    const observation=r=>{
      const coding=(code,display,system=localSystem)=>({coding:[{system,code,display}]});
      const quantity=(value,unit)=>({value,unit,system:ucum,code:unit});
      const component=(code,display,value)=>({code:coding(code,display),valueString:value});
      return {resourceType:"Observation",id:r.id,status:"final",category:[{coding:[{system:"http://terminology.hl7.org/CodeSystem/observation-category",code:"survey",display:"Survey"}]}],
        code:kind==="glucose"?coding("14743-9","Glucose [Moles/volume] in Capillary blood by Glucometer","http://loinc.org"):coding("bladder-visit","Patient-reported bathroom visit"),
        subject:{reference:patientRef},performer:[{reference:patientRef}],effectiveDateTime:r.time,
        ...(r.value===null?{dataAbsentReason:{coding:[{system:"http://terminology.hl7.org/CodeSystem/data-absent-reason",code:"unknown"}]}}:{valueQuantity:quantity(r.value,kind==="glucose"?"mmol/L":"mL")}),
        component:kind==="glucose"?[component("meal-timing","Meal timing",r.context)]:[component("urgency","Urgency",r.context),component("leakage","Leakage",r.leakage)],
        meta:{tag:[{system:localSystem,code:"patient-entered",display:"Unverified patient-entered synthetic diary"}]},
        note:[{text:"Patient-entered fictional data. "+(r.note||"")}]};
    };
    return {resourceType:"Bundle",type:"collection",entry:[{fullUrl:patientRef,resource:identity},...rows.map(r=>({fullUrl:"urn:uuid:"+uuid(),resource:observation(r)}))]};
  }
  function exportFhir(){
    if(!patient||!entries[mode].length)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(buildBundle(patient,mode,entries[mode]),null,2)],{type:"application/fhir+json"}));
    const a=document.createElement("a");a.href=url;a.download="healthlens-"+mode+"-synthetic-diary.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function reset(){patient=null;entries={glucose:[],bladder:[]};clinical=[];["journey-list","journey-chart","report-identity","journey-status","journey-clinical"].forEach(id=>el(id).textContent="");}
  function initialize(p){
    reset();patient=p;
    const demoTag=code=>p.meta?.tag?.some(t=>t.system==="https://wan-huang.github.io/Smart-App/synthetic"&&t.code===code);
    const maple=p.id==="healthlens-wh-2026-maple"||demoTag("maple-demo-copy");
    el("glucose-title").textContent=maple?"Pregnancy & blood glucose":"Home blood glucose";
    el("glucose-icon").textContent=maple?"🤰":"🩸";
    changeMode((p.id==="healthlens-wh-2026-river"||demoTag("river-demo-copy"))?"bladder":"glucose");
  }
  // Reuse the diary FHIR mapping, but point to the same authorized Patient
  // in the combined document. The document builder rewrites these references.
  function shareRows(){
    if(!patient)return [];
    return ["glucose","bladder"].map(kind=>{
      const rows=buildBundle(patient,kind,entries[kind]).entry.slice(1).map(e=>e.resource);
      for(const r of rows){
        r.subject.reference="Patient/"+patient.id;
        r.performer[0].reference="Patient/"+patient.id;
      }
      return {kind,rows};
    });
  }
  function notifyChange(){HealthLensSharing.diaryChanged();}
  function sharingBusy(){if(!HealthLensSharing.isBusy())return false;el("journey-status").textContent="Please wait until the summary operation finishes before editing the diary.";return true;}
  document.querySelectorAll("[data-journey]").forEach(b=>b.addEventListener("click",()=>{if(patient)changeMode(b.dataset.journey);}));
  el("journey-form").addEventListener("submit",add);
  el("journey-example").addEventListener("click",loadExamples);
  el("journey-print").addEventListener("click",()=>{if(patient&&entries[mode].length)HealthLensSharing.print("journey");});
  el("journey-fhir").addEventListener("click",exportFhir);
  return {initialize,reset,showClinical,buildBundle,shareRows};
})();

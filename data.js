/* One authorized patient session. Cache successful requests in memory, not localStorage. */
"use strict";
const HealthLensData=(()=>{
  const LDL=["13457-7","18262-6","2089-1"];
  const GLUCOSE=["2339-0","2345-7","41653-7","14743-9"];
  const OVERVIEW=["8302-2","85354-9","8480-6","8462-4","2085-9",...LDL,...GLUCOSE];
  const TYPES=["Observation","Condition","AllergyIntolerance","MedicationRequest","Immunization"];
  const hasCode=(concept,codes)=>(concept?.coding||[]).some(c=>c.system==="http://loinc.org"&&[].concat(codes).includes(c.code));
  const belongs=(r,id)=>{
    const ref=r.subject?.reference||r.patient?.reference||"";
    return ref==="Patient/"+id||ref.endsWith("/Patient/"+id);
  };
  function usable(r){
    return !["entered-in-error","cancelled"].includes(r.status)&&
      !(r.verificationStatus?.coding||[]).some(c=>["entered-in-error","refuted"].includes(c.code));
  }
  function create(client){
    const id=String(client.patient.id||""), base=client.state?.serverUrl||"";
    if(!id)throw Error("No authorized patient context");
    const cache=new Map();
    let active=true;
    function remember(key,read,refresh=false){
      if(!active)throw Error("Session closed");
      if(refresh)cache.delete(key);
      if(!cache.has(key)){
        const pending=Promise.resolve().then(read).then(value=>{
          if(!active)throw Error("Session closed");
          return value;
        });
        cache.set(key,pending);
        pending.catch(()=>{if(cache.get(key)===pending)cache.delete(key);});
      }
      return cache.get(key);
    }
    function patient(){
      return remember("Patient",async()=>{
        const p=await client.patient.read();
        if(p.resourceType!=="Patient"||p.id!==id)throw Error("Patient context mismatch");
        return p;
      });
    }
    // One broad search can satisfy a narrower coded query, but never the reverse.
    function search(type,{codes=[],refresh=false}={}){
      if(!active||!TYPES.includes(type)||String(client.patient.id||"")!==id)throw Error("Invalid patient search");
      const sorted=[...new Set(codes)].sort();
      if(sorted.length&&type!=="Observation")throw Error("Only Observation accepts codes");
      const key=type+":"+sorted.join(",");
      const broad=type+":";
      if(!refresh&&sorted.length&&cache.has(broad))
        return cache.get(broad).then(result=>({...result,rows:result.rows.filter(o=>hasCode(o.code,sorted))}));
      if(refresh&&!sorted.length){
        for(const k of cache.keys())if(k.startsWith(type+":"))cache.delete(k);
      }
      return remember(key,async()=>{
        const query=type+"?patient="+encodeURIComponent(id)+(sorted.length?
          "&code="+encodeURIComponent(sorted.map(c=>"http://loinc.org|"+c).join(",")):"");
        const all=await client.request(query,{flat:true,pageLimit:0});
        if(!Array.isArray(all))throw Error("Unexpected FHIR search response");
        const rows=[...new Map(all.filter(r=>r?.resourceType===type&&r.id&&belongs(r,id)&&usable(r)&&(!sorted.length||hasCode(r.code,sorted))).map(r=>[r.id,r])).values()];
        return {rows,retrievedAt:new Date().toISOString()};
      },refresh);
    }
    return {id,base,patient,search,clear(){active=false;cache.clear();}};
  }
  return {create,hasCode,LDL,GLUCOSE,OVERVIEW};
})();

"""Local browser smoke test. FHIR, JOSE, QR and sharing host are mocked.
Run after installing Python Playwright and Chromium; no external data is sent.
"""
import json
import os
import threading
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
MAPLE=json.loads((ROOT/"synthetic/maple.json").read_text())["entry"]
RIVER=json.loads((ROOT/"synthetic/river.json").read_text())["entry"]
fixture=[e["resource"] for e in MAPLE+RIVER]
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=ROOT))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/index.html"
FHIR_JS="""
const fixture=FIXTURE;
window.mockRequests=[];window.mockFail="";
window.FHIR={oauth2:{ready:async()=>{
  if(sessionStorage.getItem("signedOut"))throw Error("Signed out");
  const id=new URLSearchParams(location.search).get("patient")||"healthlens-wh-2026-maple";
  return {patient:{id,read:async()=>fixture.find(x=>x.id===id)},state:{serverUrl:"https://launch.smarthealthit.org/v/r4/sim/abc/fhir"},
  request: async path=>{
    window.mockRequests.push(path);
    const [type,q]=path.split("?"), query=new URLSearchParams(q);
    if(query.get("patient")!==id)throw Error("Unscoped request");
    if(window.mockFail===type)throw Error("Mock 403");
    // Deliberately include a different patient's resource to test client-side defense.
    const rows=fixture.filter(x=>x.resourceType===type);
    if(query.has("code"))return rows.filter(r=>r.code?.coding?.some(c=>query.get("code").split(",").includes(c.system+"|"+c.code)));
    return rows;
  }};
}}};
""".replace("FIXTURE",json.dumps(fixture))
JOSE_JS=r"""
export class CompactEncrypt {
  constructor(bytes){this.bytes=bytes}
  setProtectedHeader(h){this.header=h;return this}
  async encrypt(key){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const k=await crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt"]);
    const h=btoa(JSON.stringify(this.header)).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
    const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(h)},k,this.bytes);
    const base=b=>btoa(String.fromCharCode(...b)).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
    const data=new Uint8Array(ciphertext);
    return [h,"",base(iv),base(data.slice(0,-16)),base(data.slice(-16))].join(".");
  }
}
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    page=browser.new_page(viewport={"width":1280,"height":940},accept_downloads=True)
    errors=[];uploads=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    def cdn(route):
        request=route.request.url
        data=FHIR_JS if "fhirclient" in request else JOSE_JS if "jose@" in request else 'window.QRCode=class {constructor(el,options){el.textContent="Mock QR";}};QRCode.CorrectLevel={L:1};'
        route.fulfill(status=200,body=data,content_type="application/javascript",headers={"Access-Control-Allow-Origin":"*"})
    page.route("https://cdn.jsdelivr.net/**",cdn)
    def host(route):
        req=route.request
        if req.method=="OPTIONS":
            route.fulfill(status=204,headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"POST, OPTIONS"});return
        uploads.append((req.url,req.headers,req.post_data))
        route.fulfill(status=200,body=json.dumps({"id":"test-share","managementToken":"mock-host-only-token"}),content_type="application/json",headers={"Access-Control-Allow-Origin":"*"})
    page.route("https://api.vaxx.link/**",host)
    page.goto(url)
    expect(page.locator("#name")).to_have_text("Maple HealthLensDemo")
    expect(page.locator("#ldl-value")).to_have_text("85 mg/dL")
    expect(page.locator("#ldl-date")).to_contain_text("Direct assay")
    expect(page.locator("#bp-value")).to_have_text("116/74 mm[Hg]")
    assert len(page.evaluate("mockRequests"))==1
    page.screenshot(path="/tmp/healthlens-overview.png")
    page.get_by_role("button",name="My health journey").click()
    expect(page.locator("#journey-clinical")).to_contain_text("Glucose")
    page.get_by_role("button",name="Load fictional example entries").click()
    assert page.locator("#journey-list tbody tr").count()==7
    page.locator("#entry-value").fill("5.5")
    page.get_by_role("button",name="Add to diary").click()
    assert page.locator("#journey-list tbody tr").count()==8
    page.screenshot(path="/tmp/healthlens-journey.png",full_page=True)
    with page.expect_download() as d:
        page.get_by_role("button",name="Download diary FHIR JSON").click()
    diary=json.loads(Path(d.value.path()).read_text())
    assert diary["type"]=="collection" and len(diary["entry"])==9
    p_ref=diary["entry"][0]["fullUrl"]
    assert all(e["resource"]["subject"]["reference"]==p_ref and e["resource"]["performer"][0]["reference"]==p_ref for e in diary["entry"][1:])
    page.get_by_role("button",name="Bladder health").click()
    page.get_by_role("button",name="Load fictional example entries").click()
    assert page.locator("#journey-list tbody tr").count()==7
    page.get_by_role("button",name="Pregnancy & blood glucose").click()
    assert page.locator("#journey-list tbody tr").count()==8
    assert len(page.evaluate("mockRequests"))==1, "Diary should reuse cached clinical results"
    page.get_by_role("button",name="Share my record").click()
    page.get_by_role("button",name="Load clinical records & diary").click()
    expect(page.locator("#summary-status")).to_contain_text("Select individual")
    expect(page.locator("#list-AllergyIntolerance")).to_contain_text("absence is not confirmed")
    assert len(page.evaluate("mockRequests"))==6, "No second targeted read after broad Observation"
    assert page.locator("#summary-content input[type=checkbox]:checked").count()==0
    assert page.locator("#prepare-summary").is_disabled()
    page.locator("#list-Condition input").first.check()
    page.locator("#list-Observation input").first.check()
    page.locator("#list-DiaryGlucose input").first.check()
    page.get_by_role("button",name="Review selected information").click()
    doc=json.loads(page.locator("#bundle-preview").inner_text())
    types=[e["resource"]["resourceType"] for e in doc["entry"]]
    assert types==["Composition","Patient","Condition","Observation","Observation","Device"],types
    assert all("river" not in e["resource"]["id"] for e in doc["entry"])
    patient_ref=doc["entry"][1]["fullUrl"]
    patient_diary=[e["resource"] for e in doc["entry"] if any(t["code"]=="patient-entered" for t in e["resource"].get("meta",{}).get("tag",[]))]
    assert len(patient_diary)==1 and patient_diary[0]["performer"][0]["reference"]==patient_ref
    assert patient_diary[0]["subject"]["reference"]==patient_ref
    assert "unverified" in doc["entry"][0]["resource"]["section"][-1]["title"]
    assert page.locator("#create-link").is_disabled()
    page.screenshot(path="/tmp/healthlens-share.png",full_page=True)
    with page.expect_download() as d:
        page.get_by_role("button",name="Download FHIR JSON",exact=True).click()
    assert json.loads(Path(d.value.path()).read_text())==doc
    page.locator("#share-consent").check()
    page.get_by_role("button",name="Create health link").click()
    expect(page.locator("#share-status")).to_contain_text("Link created")
    assert len(uploads)==2
    assert uploads[1][1]["authorization"]=="Bearer mock-host-only-token"
    viewer=page.locator("#share-link").input_value()
    assert viewer.startswith("https://viewer.tcpdev.org/shlink.html#shlink:/")
    # Independently decrypt the uploaded compact JWE and compare the exact reviewed JSON.
    result=page.evaluate("""async ({viewer,jwe})=>{
      const unbase=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
      const payload=JSON.parse(new TextDecoder().decode(unbase(viewer.split("shlink:/")[1])));
      const [h,_,iv,ct,tag]=jwe.split(".");
      const k=await crypto.subtle.importKey("raw",unbase(payload.key),"AES-GCM",false,["decrypt"]);
      const bytes=new Uint8Array([...unbase(ct),...unbase(tag)]);
      const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unbase(iv),additionalData:new TextEncoder().encode(h)},k,bytes);
      return {doc:JSON.parse(new TextDecoder().decode(plain)),payload};
    }""",{"viewer":viewer,"jwe":uploads[1][2]})
    assert result["doc"]==doc and "managementToken" not in result["payload"]
    page.get_by_role("button",name="My health journey").click()
    page.locator("#journey-list button").first.click()
    page.get_by_role("button",name="Share my record").click()
    expect(page.locator("#summary-exports")).to_be_hidden()
    assert page.locator("#share-link").input_value()==""
    page.locator("#apply-preset").click()
    assert page.locator("#list-Condition input:checked").count()==1
    assert page.locator("#list-OtherObservation input:checked").count()==0
    assert page.locator("#list-DiaryGlucose input:checked").count()==7
    page.evaluate("mockFail='AllergyIntolerance'")
    page.get_by_role("button",name="Refresh clinical records & diary").click()
    expect(page.locator("#summary-status")).to_contain_text("Some sections could not be loaded")
    assert page.locator("#prepare-summary").is_disabled()
    page.goto(url+"?patient=healthlens-wh-2026-river")
    expect(page.locator("#name")).to_have_text("River HealthLensDemo")
    expect(page.locator("#hdl-value")).to_have_text("Not recorded")
    expect(page.locator("#ldl-value")).to_have_text("93 mg/dL")
    page.get_by_role("button",name="My health journey").click()
    expect(page.locator("#journey-list")).to_contain_text("No diary entries yet")
    expect(page.locator("#report-name")).to_have_text("Bladder diary")
    expect(page.locator("#glucose-title")).to_have_text("Home blood glucose")
    page.set_viewport_size({"width":390,"height":844})
    page.screenshot(path="/tmp/healthlens-mobile.png",full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),"mobile horizontal overflow"
    # Use actual print CSS for the diary, verifying private navigation and form controls are not printed.
    page.get_by_role("button",name="Load fictional example entries").click()
    page.evaluate("document.body.dataset.print='journey'")
    page.emulate_media(media="print")
    expect(page.locator("#journey-form")).to_be_hidden()
    expect(page.locator("#journey-report")).to_be_visible()
    expect(page.locator("nav")).to_be_hidden()
    page.emulate_media(media="screen")
    assert not errors, errors
    print("PASS: authorized patient scoping, direct/calculated LDL, cache reuse, both diaries, JSON exports, selection, exact encrypted snapshot, upload token isolation, refresh failure, patient switch, mobile and print.")
    browser.close()
server.shutdown()

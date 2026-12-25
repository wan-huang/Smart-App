# HealthLens — My Health Journey

*Making the time between appointments count.*

HealthLens is a patient-facing SMART on FHIR educational app designed to help patients actively manage their health concerns between appointments. It brings clinical records and personal health diaries together so patients can track measurements, symptoms and everyday experiences, build a clearer picture of their health, and prepare for more informed conversations with their care providers.

Patients can review and choose what to share in a portable appointment summary, combining clinical records with their own observations. Pregnancy-related glucose monitoring and bladder health are two example journeys that demonstrate this broader approach.

**[Launch HealthLens](https://wan-huang.github.io/Smart-App/launch.html)** · [Source repository](https://github.com/wan-huang/Smart-App)

**Educational prototype — synthetic data only.** Do not enter real patient information. This app is not for clinical use or treatment decisions.

## Quick start

| Setting | Value |
| --- | --- |
| Starting URL | https://wan-huang.github.io/Smart-App/launch.html |
| Sandbox | SMART Health IT R4 simulator, launch.smarthealthit.org |
| Launch mode | Patient standalone, simulator launch type 3 |
| Additional settings | None; public configuration is in launch.html |
| Expected outcome | Patient identity, recent measurements, and navigation for Overview, My health journey, and Share my record |

1. Click **Launch HealthLens** above and choose **Launch Maple** (recommended). HealthLens checks its fictional R4 records; if the public sandbox was reset, choose **Create fresh fictional copy & launch**. The separate setup creates tagged synthetic copies only; then the SMART patient picker displays Maple. Select Maple, sign in and click **Approve**. Do not continue without a user. 
2. HealthLens opens **Overview**. Confirm Maple's name, blood pressure, height, HDL and LDL. 
3. Open **My health journey → Pregnancy & blood glucose**. Click **Load fictional example entries**, add one fictional home reading and meal timing, and observe the chart and table. Patient-entered data is not the same as clinical lab data. River is the separate bladder-health scenario; both diaries remain available by choice.
4. Click **Prepare appointment summary → Load clinical records & diary**. Select **Past 3 months → Select suggested records**, then adjust the checked records (e.g., condition, lab glucose and several diary entries). Alternatively select each manually; nothing is checked by default.
5. Click **Review selected information**. Verify that clinical records and **patient-entered (unverified) diary** are separate sections of one snapshot. Expand the exact FHIR document. **Print / Save PDF** and **Download FHIR JSON** export this same selection. Standalone diary-only exports remain available in My health journey.
6. Check the consent box confirming fictional data and approving the demo upload. Click **Create health link**, then **Open viewer** or scan the QR code. Confirm the selected sections are present. The encrypted snapshot is not updated automatically.
7. Sign out to clear the session. Launch River to see the bladder diary and deliberately missing HDL. If the patient fixtures cannot be checked, **Use another synthetic patient** supports the original sandbox workflow. The [health check](https://wan-huang.github.io/Smart-App/health.html) verifies static hosting.

If sign-in or clinical requests fail, start a fresh launch. If Maple or River still fails even though its records exist, open **Patient sign-in failed? Recovery options**, choose **Prepare fresh Maple copy** or **Prepare fresh River copy**, then confirm **Create fresh fictional copy & launch**. Alternatively, the signed-out error page offers **Prepare fresh demo copy** for a known scenario. This creates new tagged fictional records rather than changing the existing ones. HealthLens remembers the server-assigned synthetic resource IDs in this browser and checks the full copy on subsequent launches, including after sign-out. If the copy is no longer available, the launcher checks the original fixed IDs before offering fresh-copy recovery. The new patient ID restricts the SMART picker, and the callback verifies that the authorized patient matches it. Do not continue without a user. If the external sharing service fails, use the local print and FHIR JSON exports; this does not verify successful SHL recipient rendering.

### Reproducible synthetic scenarios

The [synthetic/](synthetic/) directory contains two hand-authored fictional FHIR R4 collections. They are not real patients or generated from personal health data.

| Patient to search for | Scenario | Expected examples |
| --- | --- | --- |
| Maple HealthLensDemo | Pregnancy / glucose | 10 resources: Patient, Condition, 8 Observations (height, BP, HDL, direct LDL, four clinical glucose results) |
| River HealthLensDemo | Bladder health | 5 resources: Patient, Condition, 3 Observations (height, BP, calculated LDL); HDL deliberately absent |

The fixtures have deterministic IDs and a HealthLens ownership tag. The standalone restoration script is **not part of application authorization**. It targets the public synthetic R4 sandbox only, defaults to a dry run, checks IDs and tags before writes, creates missing records and verifies them, and never intentionally updates or deletes existing resources. For deleted records (HTTP 410), the script verifies the owned prior version and the deletion version before conditional restoration. On December 24, 2026, Maple and River (15 total resources) were restored and verified on the live sandbox. No existing active records were updated.

Run from a local clone with Python 3:

```bash
python3 synthetic/seed.py          # inspect without network or writes
python3 synthetic/seed.py --apply  # explicitly restore missing fictional records
```

The launch page checks a previously created copy in this browser, if available, and otherwise checks the fixed fixtures before starting SMART. If the sandbox has reset **or the original SMART patient launch fails despite the records existing**, the optional browser setup creates a **fresh fictional scenario copy** through a FHIR transaction of POST requests to the public R4 endpoint. The server assigns IDs and resolves the references within the transaction. The app checks the returned IDs, ownership tags, scenario tag and patient references before starting a patient-specific standalone launch. Only the new fictional resource IDs are remembered in browser localStorage, separately for Maple and River; no OAuth credentials, clinical content or diary entries are saved there by this feature. A subsequent launch rechecks those IDs against the sandbox and starts a new SMART authorization if they are still valid. If browser storage is disabled or cleared, or the sandbox has reset, the fixed-ID check and explicit fresh-copy option remain available. This technique avoids browser-blocked conditional PUT headers and cannot intentionally overwrite existing records. A successful River transaction was verified on December 24. This setup is separate from read-only SMART authorization and creates no actual patient data. The Python script remains the way to restore the original deterministic IDs. Do not seed a production server.

#### How the setup and SMART workflow are connected

| Stage | Code / request | Explanation |
| --- | --- | --- |
| Source fixtures | [maple.json](synthetic/maple.json), [river.json](synthetic/river.json) | Hand-authored FHIR R4 collection Bundles; ownership tags, predictable IDs, Patient references. No Synthea or real data. |
| Developer maintenance | [seed.py](synthetic/seed.py) | GET checks; conditional PUT of missing/deleted owned records at fixed IDs; verification GET. |
| Browser preflight | [launch.html](launch.html), `fixtures()`, `check()` | Reads fixture JSON, rechecks any remembered synthetic copy, then checks fixed IDs if needed. No write on a normal launch. |
| Browser recovery | `prepareRecovery()`, explicit create button | POST one FHIR transaction Bundle to https://r4.smarthealthit.org. Remove fixed IDs; use UUID temporary references so related resources point to the new Patient. Server returns assigned IDs in transaction-response entry locations. GET verifies created resources and patient references. Local storage remembers only the synthetic resource IDs for future preflight checks. |
| SMART authorization | `launch(id,kind)`, `FHIR.oauth2.authorize()` | Include the chosen existing or newly assigned Patient ID in simulator launch options to restrict the patient picker. No token yet; the patient must still login and approve. |
| Authorized retrieval | [index.html](index.html) `FHIR.oauth2.ready()`; [data.js](data.js) `client.patient.read()` and patient searches | Verify the returned patient context matches the selected ID and read from authorized FHIR resources. Any missing context, mismatch or failed Patient read prevents displaying the record. |

The public raw FHIR endpoint used for fixture setup is distinct from the SMART simulator issuer used for the credential's OAuth workflow. The preflight is not a guarantee of subsequent SMART authorization or availability. Recovery is an explicit new-copy operation, not a workaround for authorization: it still launches SMART. Keep the public test setup separate from any production deployment.

Example of the logical transaction (details omitted): a Patient entry with `fullUrl: urn:uuid:...` and `request.method: POST`; a Condition entry with that fullUrl as its `subject.reference` and `request.url: Condition`; likewise for each Observation. All entries are submitted in one `Bundle.type: transaction`. The server resolves the temporary references and returns the resource locations.

On December 24, after a report of an unsuccessful Maple launch, all original 15 resources and both Patient searches returned HTTP 200; the specific client-side failure was not established. The recovery option covers this case without assuming the sandbox has deleted the patient.

## Requirement 1 — Working app and clear purpose

**Users:** patients who want to track health concerns between visits and prepare for their next appointment. The glucose and bladder diaries demonstrate how this approach can support different care journeys.

**Problem:** patients may have to recall details of measurements, symptoms and health events that happened between visits, and may repeatedly enter information already recorded by providers.

**Original contributions beyond the starter:** a tailored HealthLens interface; a shared patient-scoped data layer; terminology-aware result matching; two patient-reported tracking modules with charts, entry removal and reports; selective clinical disclosure with a reviewed document; PDF print and FHIR JSON export; explicit upload consent and distinct error states. These are educational features, not clinical decision support.

The two diaries are enabled by patient choice, not by a diagnosis algorithm. The fictional Maple scenario features pregnancy/glucose and River defaults to bladder tracking. Other patients see a general glucose label; recorded administrative gender is not used to infer pregnancy. Home diary entries are clearly distinguished from source clinical observations.

## Requirement 2 — FHIR data retrieval and use

HealthLens uses **authorized GET/read and search** requests via the SMART JavaScript client. The simulator issuer is the FHIR base URL. Patient context comes from the SMART token response, not a hard-coded record ID.

| Resource | Example request | Application use |
| --- | --- | --- |
| Patient | `client.patient.read()` → Patient/{id} | Name, recorded gender, birth date and age |
| Observation | `Observation?patient={id}&code=http://loinc.org\|18262-6` (URL encoded) | Recent measurements; clinical glucose context |
| Observation | `Observation?patient={id}` | Selectable clinical results for sharing |
| Condition | `Condition?patient={id}` | Conditions in patient summary |
| AllergyIntolerance | `AllergyIntolerance?patient={id}` | Recorded allergy/intolerance section |
| MedicationRequest | `MedicationRequest?patient={id}` | Prescription records, not proof of use |
| Immunization | `Immunization?patient={id}` | Recorded immunizations |

Each clinical resource references the authorized Patient through its `subject` or `patient`. `data.js` uses the patient ID to scope requests, checks returned resource types and patient references, skips cancelled/entered-in-error and refuted records, and deduplicates resource IDs. The SMART client flattens paginated search Bundles (`flat:true, pageLimit:0`). Search results are cached only within the live session; a broader cached Observation search can serve the narrower overview query. Refreshing the summary invalidates older searches and the review.

| Measurement | LOINC codes | Display field |
| --- | --- | --- |
| Height | 8302-2 | valueQuantity |
| BP panel | 85354-9, components 8480-6 / 8462-4 | component.valueQuantity |
| HDL | 2085-9 | valueQuantity |
| LDL | 13457-7 calculated, 18262-6 direct, 2089-1 method unspecified | valueQuantity, method label |
| Clinical glucose | 2339-0, 2345-7, 41653-7, 14743-9 | Original units and coded method |

The diary records are session-local, patient-entered data, **not readings returned from the sandbox**. The diary export is a FHIR R4 collection Bundle with a Patient and Observation resources referencing it as subject and performer. Glucometer diary entries use LOINC 14743-9 (mmol/L), with meal timing in a local coded component. Bladder entries use documented local HealthLens codes for bathroom visit, urgency, and leakage; optional volume is in mL. Missing volume is represented using dataAbsentReason. Both use UCUM units and a patient-entered tag. For combined sharing, selected diary observations are included in clearly labeled, unverified patient-entered Composition sections; their subject and performer resolve to the same authorized Patient included in the document. They are not written to the server.

## Requirement 3 — SMART workflow and settings

SMART JavaScript library: `fhirclient@3.0.1` loaded from jsDelivr. The app is a static public client with no secret.

| Mandatory component | HealthLens implementation |
| --- | --- |
| Launch type | Standalone patient launch. The patient opens launch.html; first launchOptions value is 3 for the simulator. The fictional scenario ID restricts the picker; it does not bypass authorization. The app checks that the returned patient context matches the expected ID. The general launch leaves the picker unrestricted. |
| FHIR server base URL (iss) | sandboxIss = https://launch.smarthealthit.org/v/r4/sim/{base64url launchOptions}/fhir. The SMART library discovers the server's authorization/token configuration at .well-known/smart-configuration (or its supported discovery fallback). |
| Client ID | my_web_app, the sandbox's public app identifier. It identifies the client; it is not a client secret or an access token. |
| Scopes | See the exact scope list below. Requested permissions may be reduced by the authorization server; unsuccessful requests are shown as unavailable. |
| Redirect URI | index.html, resolved to https://wan-huang.github.io/Smart-App/index.html. Must match the registered/accepted redirect so authorization codes return to the correct client. |
| Start authorization | launch.html calls FHIR.oauth2.authorize({clientId, scope, redirectUri, iss}). The library discovers endpoints, prepares state and the PKCE challenge when supported (default library policy), then redirects to the authorization server. |
| Complete authorization | index.html calls FHIR.oauth2.ready(). On redirect, the library checks session state and exchanges the authorization code for an access token, presenting the PKCE verifier when PKCE was negotiated. It returns an authorized client; the token response supplies patient context. |

Actual requested scopes:

| Scope | Purpose |
| --- | --- |
| launch/patient | Request the selected patient context |
| openid | Request OpenID Connect authentication |
| fhirUser | Request the authenticated user's FHIR identity; retained from the starter sign-in, not used as the clinical patient ID |
| patient/Patient.read | Read the selected Patient |
| patient/Observation.read | Read/search observations for that patient |
| patient/Condition.read | Read/search conditions |
| patient/AllergyIntolerance.read | Read/search allergies/intolerances |
| patient/MedicationRequest.read | Read/search prescription requests |
| patient/Immunization.read | Read/search immunizations |

All clinical data requests are read-only. The server may grant less than requested. The browser session holds the library's token/state rather than hard-coding tokens. The access token is sent by the client as a Bearer credential on authorized FHIR requests; it is different from the short-lived authorization code and SHL hosting management token.

```mermaid
sequenceDiagram
    actor P as Patient
    participant L as launch.html
    participant A as SMART authorization server
    participant I as index.html
    participant D as data.js session cache
    participant F as FHIR R4 server
    P->>L: Open HealthLens sign-in
    L->>F: Discover SMART configuration from iss
    F-->>L: Authorization and token endpoints
    L->>A: authorize(): client ID, scopes, redirect, state, PKCE if supported
    P->>A: Select synthetic patient and approve access
    A-->>I: Redirect with authorization code and state
    I->>A: ready(): check state and exchange code (PKCE verifier if used)
    A-->>I: Access token, patient context and granted scope
    I->>D: Create session cache and retrieve patient and coded observations
    D->>F: Patient read and patient-scoped GET searches with access token
    F-->>D: FHIR resources / search Bundles
    D-->>I: Filtered rows and retrieval time
    I-->>P: Display identity and measurements
    P->>I: Open appointment summary
    I->>D: Get additional clinical resource types
    D->>F: Authorized GET for uncached requests
    F-->>D: Resources
    D-->>I: Shared patient records
```

## Requirement 4 — Accurate and understandable information

- Display source values, units, date, status where applicable, and LDL measurement method; never assume an absent measurement means zero.
- Blood pressure panels keep systolic and diastolic components together; separately recorded values are paired only when the timestamp, encounter and units match.
- Missing data displays **Not recorded** or **No matching records returned; absence is not confirmed**. A failed request is a separate unavailable state. Sharing is blocked if a required clinical section fails.
- The sharing list offers up to 20 recent matching clinical resources per section, not a complete record. Clinical observations are classified by the recorded category (vital signs, laboratory, other). The suggested selection is an explicit action: active conditions and prescriptions, recorded allergies, and recent vitals, laboratory, immunization and diary rows for the chosen time window; other observations remain unselected. This is not a clinical relevance algorithm. An unselected record is not included in the document. Original selected resources may carry additional fields visible in the exact JSON preview.
- Home readings retain their unit and meal timing; clinical results retain their source units. Charts have no clinical target ranges or automated interpretation. Bladder counts represent recorded visits only.

## Requirement 5 — Responsible development

- Synthetic sandbox and fictional examples only. Never use real patient data.
- The public sandbox client ID is not a secret. No passwords, actual OAuth codes, access tokens, client secrets or SHL management tokens are stored in the source code or exported bundles.
- FHIR client authentication state is browser-session-managed; retrieved data and diary entries are in memory only. Sign-out clears authentication/session state, clinical cache and diary. Reloading also clears the diary. Only the fictional setup resource IDs remain in browser localStorage for reuse; these are not authorization credentials and are verified on each launch. Local sign-out is not identity-provider logout and does not revoke external sharing links.
- Before recording, close unrelated tabs and avoid displaying authentication secrets, network authorization headers or private account information.
- HealthLens is read-only against FHIR. The optional fresh-copy launcher setup and explicitly invoked restoration script are public synthetic test setup, outside the authorized read-only workflow.
- No production registration, clinical validation, persistence, automatic clinical recommendations, or clinical write-back. The FHIR documents and local diary codes have not been formally profiled/validated. Some external references in clinical source resources may not resolve outside the sandbox.

## Requirement 6 — Kill the Clipboard (patient-facing)

HealthLens lets a patient select recorded clinical resources instead of manually re-entering them on intake forms. No records are selected by default; the optional suggested selection makes it easier to start. The patient reviews the selected clinical and/or diary snapshot (including basic Patient identity and the exact FHIR JSON) before choosing PDF, FHIR JSON, or a SMART Health Link. A selection change, diary edit, or refresh invalidates the prior review and displayed link; previously issued links cannot be revoked in this prototype; generating a link does **not** silently retrieve changed data.

The combined appointment summary is a FHIR R4 document Bundle: Composition first, Patient, selected clinical resources and patient-entered Observation resources, and Device author, linked by UUID references. Diary sections use HealthLens local codes and readable narratives to keep patient-reported observations distinct. This is **IPS-inspired, not validated IPS**. Omitted sections do not imply that the patient lacks the information. PDF uses the browser print dialog. Separate diary-only exports remain available.

```mermaid
sequenceDiagram
    actor P as Patient
    participant H as HealthLens (sharing.js)
    participant J as JOSE in browser
    participant S as Demo encrypted file host
    participant V as Receiving viewer
    P->>H: Select and review records
    H->>H: Assemble document Bundle snapshot
    P->>H: Confirm fictional data and create link
    H->>J: Encrypt reviewed Bundle (dir, A256GCM, random 32-byte key)
    J-->>H: Compact JWE
    H->>S: POST /api/shl
    S-->>H: Share ID and management token
    H->>S: POST encrypted JWE using management token
    S-->>H: Success
    H-->>P: Viewer URL and QR code (manifest URL + key)
    P->>V: Open viewer link / scan QR
    V->>S: Read manifest and encrypted document
    S-->>V: JWE
    V->>V: Decrypt and display summary
```

The course demonstration host is api.vaxx.link; the viewer is viewer.tcpdev.org. The SMART FHIR access token is not sent to the sharing host. The generated link includes a decryption key and should be treated as access to the shared synthetic information. There is no passcode, expiry or revocation. This is an educational sharing demonstration, not automatic import into a provider EMR. Live recipient rendering of the combined Maple appointment summary was verified on December 24, 2026. No production integration or formal IPS validation is claimed.

## Code map

| File | Responsibility |
| --- | --- |
| launch.html | Demo fixture preflight/setup, SMART standalone launch configuration and authorize() |
| index.html | Application UI, ready(), dashboard formatting and navigation |
| data.js | Patient-scoped reads, request cache and terminology matching |
| journey.js | In-memory glucose/bladder entries, charts and diary export |
| sharing.js | Record selection and presets, combined appointment document, encryption, upload and QR |
| synthetic/ | Fictional data and separately invoked restoration script |
| tests/launcher.test.js | Mocked launcher tests: transaction verification, remembered synthetic IDs, reauthorization after sign-out, safe recovery fallback |
| tests/logic.test.js | Node-based tests with mock SMART and DOM; verifies selection and encrypted snapshot |
| tests/browser_test.py | Optional local browser smoke test using mocked external services |
| health.html | Static hosting check |

## Testing and deployment

Run `node tests/launcher.test.js`, `node tests/logic.test.js` and `python3 synthetic/seed.py` from a local clone. The logic checks use fixture data and a mock JOSE interface backed by Web Crypto to test encrypted payload equivalence, not a real sandbox or hosting service. The local browser test requires Python Playwright and installed Chromium, and can be run with `python3 tests/browser_test.py` (or set CHROMIUM_PATH to a browser executable).

Publish with GitHub Pages: deploy from main, /(root); retain .nojekyll. The deployed version must use the redirect URI corresponding to its actual host and path.

**Verification status:** Local logic and syntax checks passed, including combined clinical/diary selection, patient references, review invalidation, and exact encrypted snapshot with a mock host. Both deterministic fixtures and the fresh-copy server transaction were verified on the live R4 sandbox on December 24. On December 24 the deployed build was tested end to end: the Maple-only SMART picker, read-only approval, patient identity, four overview measurements, seven sample diary entries, three-month suggested selection, reviewed appointment document, real encrypted SHL upload and QR generation, and recipient viewer displaying the clinical condition, vital signs, laboratory results and seven separately labeled patient-entered home glucose records with meal timing. On December 25, the project author confirmed the combined Maple summary and its independent viewer rendering, successful repeat launch, and PDF and FHIR JSON exports from the diary. The launcher regression tests also verify that an existing fresh copy can be reused after sign-out without a second transaction, while missing or incorrectly linked copies fall back safely. The deployed December 25 build was also tested in a live browser: created one new Maple copy, completed SMART sign-in and retrieval, signed out, then selected Launch Maple and confirmed a second successful authorization and retrieval using the same server-assigned patient ID. No additional copy was created. The local Playwright smoke test could not be rerun in the current environment because Chromium was unavailable; the real browser flow above was verified instead. The author also tested River's diary selection and SHL generation on December 24. During rehearsal, verify the combined summary exports and recipient rendering for any scenario to be demonstrated. No formal IPS or FHIR validator was run.

## Limitations and future roadmap

Future work is intentionally outside the credential scope: durable patient journal storage, FHIR write-back and provenance, formal FHIR/IPS validation, production authorization registration, secure production SHL hosting with expiry/revocation/passcodes, accessibility and clinical usability validation, richer terminology mapping and provider EMR integration.

## Acknowledgments and references

Built by Wan Huang for HL7 Break the Code, Fall 2026. Adapted from the course [starter app](https://github.com/samoanGuy7/Smart-App) and Week 9 observation example; AI-assisted development used for implementation and learning. Course SHL host and viewer adapted from the Week 10 example.

[SMART JS Client](https://docs.smarthealthit.org/client-js/) · [SMART App Launch](https://hl7.org/fhir/smart-app-launch/) · [FHIR R4](https://hl7.org/fhir/R4/) · [IPS](https://hl7.org/fhir/uv/ips/) · [SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) · [LOINC Direct LDL](https://loinc.org/18262-6) · [LOINC home glucose](https://loinc.org/14743-9)

Credential demonstration video: to be added after recording and verifying reviewer access. [Recording checklist and run of show](DEMO.md).

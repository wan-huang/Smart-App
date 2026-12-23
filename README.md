# HealthLens — My Health Journey

*Making the time between appointments count.*

HealthLens is a patient-facing SMART on FHIR educational app that bridges clinical records and day-to-day patient participation. Patients can view recorded measurements, track fictional home glucose or bladder diary entries, and prepare a reviewed, portable health summary.

**[Launch HealthLens](https://wan-huang.github.io/Smart-App/launch.html)** · **[Home](https://wan-huang.github.io/Smart-App/)** · **[Repository](https://github.com/wan-huang/Smart-App)**

**Synthetic data only.** This app is not for clinical use or treatment decisions.

## Quick start

| Setting | Value |
| --- | --- |
| Starting URL | https://wan-huang.github.io/Smart-App/launch.html |
| Sandbox | SMART Health IT R4 simulator, launch.smarthealthit.org |
| Launch mode | Patient standalone, simulator launch type 3 |
| Additional settings | None; public configuration is in launch.html |
| Expected outcome | Patient identity, recent measurements, and navigation for Overview, My health journey, and Share my record |

1. Open the starting URL. Select a **synthetic patient** in the SMART sandbox, sign in, and approve the requested scopes.
2. The browser returns to HealthLens. The patient name and available measurements appear; absent observations are labeled **Not recorded**.
3. Choose **My health journey → Pregnancy & blood glucose**. Select **Load fictional example entries**, enter a new fictional home reading and meal timing, and select **Add to diary**. A chart and diary table appear. Try **Bladder health** for a separate diary.
4. Use **Print / Save diary PDF** or **Download diary FHIR JSON** to prepare an appointment report. These are separate from the clinical summary.
5. Choose **Share my record → Load patient summary**. Select individual records and choose **Review selected information**. Confirm only the chosen information appears; expand the exact FHIR document for its underlying fields. Print or download it locally.
6. For the optional SMART Health Link, confirm that the data is fictional and approve the demo upload. Choose **Create health link**, then **Open viewer** or scan the QR code to test the receiving application.
7. Sign out to clear this session. Use **Sign in** to start again. The [health check](https://wan-huang.github.io/Smart-App/health.html) verifies static hosting.

If sign-in or clinical requests fail, restart from the launch URL and approve the requested access. If the external sharing service fails, use the local print and FHIR JSON exports; this does not verify successful SHL recipient rendering.

### Reproducible synthetic scenarios

The [synthetic/](synthetic/) directory contains two hand-authored fictional FHIR R4 collections. They are not real patients or generated from personal health data.

| Patient to search for | Scenario | Expected examples |
| --- | --- | --- |
| Maple HealthLensDemo | Pregnancy / glucose | Clinical glucose, height, BP, HDL, direct LDL |
| River HealthLensDemo | Bladder health | Urgency condition, height, BP, calculated LDL; HDL deliberately absent |

The fixtures have deterministic IDs and a HealthLens ownership tag. The standalone restoration script is **not part of application authorization**. It targets the public synthetic R4 sandbox only, defaults to a dry run, checks IDs and tags before writes, creates missing records and verifies them, and never intentionally updates or deletes existing resources. The server must support client-assigned IDs on PUT; not all sandboxes do. Restoration has not yet been verified against the live server.

Run from a local clone with Python 3:

```bash
python3 synthetic/seed.py          # inspect without network or writes
python3 synthetic/seed.py --apply  # explicitly restore missing fictional records
```

If the public sandbox has reset and the example patients are absent, use any existing synthetic demo patient to test the working SMART launch and local fictional diary. Restore fixtures separately if needed. Do not seed a production server.

## Requirement 1 — Working app and clear purpose

**Users:** patients preparing for their next appointment, including those keeping a glucose or bladder diary.

**Problem:** patients may have to recall details of measurements, symptoms and health events that happened between visits, and may repeatedly enter information already recorded by providers.

**Original contributions beyond the starter:** a tailored HealthLens interface; a shared patient-scoped data layer; terminology-aware result matching; two patient-reported tracking modules with charts, entry removal and reports; selective clinical disclosure with a reviewed document; PDF print and FHIR JSON export; explicit upload consent and distinct error states. These are educational features, not clinical decision support.

The two diaries are enabled by patient choice, not by a diagnosis algorithm. Home diary entries are clearly distinguished from source clinical observations.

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

The diary records are session-local, patient-entered data, **not readings returned from the sandbox**. The diary export is a FHIR R4 collection Bundle with a Patient and Observation resources referencing it as subject and performer. Glucometer diary entries use LOINC 14743-9 (mmol/L), with meal timing in a local coded component. Bladder entries use documented local HealthLens codes for bathroom visit, urgency, and leakage; optional volume is in mL. Missing volume is represented using dataAbsentReason. Both use UCUM units and a patient-entered tag. The diary collection is separate from the selective clinical document Bundle.

## Requirement 3 — SMART workflow and settings

SMART JavaScript library: `fhirclient@3.0.1` loaded from jsDelivr. The app is a static public client with no secret.

| Mandatory component | HealthLens implementation |
| --- | --- |
| Launch type | Standalone patient launch. The patient opens launch.html; first launchOptions value is 3 for the simulator. The app supplies the server URL and asks for patient context. |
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
    I->>D: create(client); retrieve patient and coded observations
    D->>F: Patient read and patient-scoped GET searches with access token
    F-->>D: FHIR resources / search Bundles
    D-->>I: Filtered rows and retrieval time
    I-->>P: Display identity and measurements
    P->>I: Open patient summary
    I->>D: Get additional clinical resource types
    D->>F: Authorized GET for uncached requests
    F-->>D: Resources
    D-->>I: Shared patient records
```

## Requirement 4 — Accurate and understandable information

- Display source values, units, date, status where applicable, and LDL measurement method; never assume an absent measurement means zero.
- Blood pressure panels keep systolic and diastolic components together; separately recorded values are paired only when the timestamp, encounter and units match.
- Missing data displays **Not recorded** or **No matching records returned; absence is not confirmed**. A failed request is a separate unavailable state. Sharing is blocked if a required clinical section fails.
- The sharing list offers up to 20 recent matching resources per section, not a complete record. An unselected record is not included in the document. Original selected resources may carry additional fields visible in the exact JSON preview.
- Home readings retain their unit and meal timing; clinical results retain their source units. Charts have no clinical target ranges or automated interpretation. Bladder counts represent recorded visits only.

## Requirement 5 — Responsible development

- Synthetic sandbox and fictional examples only. Never use real patient data.
- The public sandbox client ID is not a secret. No passwords, actual OAuth codes, access tokens, client secrets or SHL management tokens are stored in the source code or exported bundles.
- FHIR client authentication state is browser-session-managed; retrieved data and diary entries are in memory only. Sign-out clears local state/session storage. Reloading also clears the diary. Local sign-out is not identity-provider logout and does not revoke external sharing links.
- Before recording, close unrelated tabs and avoid displaying authentication secrets, network authorization headers or private account information.
- HealthLens is read-only against FHIR. The separate explicitly invoked restoration script is test setup, not an app feature.
- No production registration, clinical validation, persistence, automatic clinical recommendations, or clinical write-back. The FHIR documents and local diary codes have not been formally profiled/validated. Some external references in clinical source resources may not resolve outside the sandbox.

## Requirement 6 — Kill the Clipboard (patient-facing)

HealthLens lets a patient select recorded clinical resources instead of manually re-entering them on intake forms. No clinical records are selected by default. The patient reviews the selected snapshot (including basic Patient identity and the exact FHIR JSON) before choosing PDF, FHIR JSON, or a SMART Health Link. A selection change or refresh invalidates the prior review and link; generating a link does **not** silently retrieve changed data.

The clinical summary is a FHIR R4 document Bundle: Composition first, selected Patient/clinical resources, and Device author, linked by UUID references. This is **IPS-inspired, not validated IPS**. Omitted sections do not imply that the patient lacks the information. PDF uses the browser print dialog. A separate patient-entered diary collection or printable report supports appointment preparation.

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

The course demonstration host is api.vaxx.link; the viewer is viewer.tcpdev.org. The SMART FHIR access token is not sent to the sharing host. The generated link includes a decryption key and should be treated as access to the shared synthetic information. There is no passcode, expiry or revocation. This is an educational sharing demonstration, not automatic import into a provider EMR. Live recipient rendering must be verified before claiming R6 is complete.

## Code map

| File | Responsibility |
| --- | --- |
| launch.html | SMART standalone launch configuration and authorize() |
| index.html | Application UI, ready(), dashboard formatting and navigation |
| data.js | Patient-scoped reads, request cache and terminology matching |
| journey.js | In-memory glucose/bladder entries, charts and diary export |
| sharing.js | Record selection, review, clinical document, encryption, upload and QR |
| synthetic/ | Fictional data and separately invoked restoration script |
| tests/logic.test.js | Node-based tests with mock SMART and DOM; verifies selection and encrypted snapshot |
| tests/browser_test.py | Optional local browser smoke test using mocked external services |
| health.html | Static hosting check |

## Testing and deployment

Run `node tests/logic.test.js` and `python3 synthetic/seed.py` from a local clone. The logic checks use fixture data and a mock JOSE interface backed by Web Crypto to test encrypted payload equivalence, not a real sandbox or hosting service. The local browser test requires Python Playwright and installed Chromium, and can be run with `python3 tests/browser_test.py` (or set CHROMIUM_PATH to a browser executable).

Publish with GitHub Pages: deploy from main, /(root); retain .nojekyll. The deployed version must use the redirect URI corresponding to its actual host and path.

**Verification status:** local logic and syntax checks passed and the dataset dry-run passed. The live restoration, full browser layout and authorization, actual JOSE/upload, independent recipient viewer, and PDF print output need live verification. No formal IPS or FHIR validator was run.

## Limitations and future roadmap

Future work is intentionally outside the credential scope: durable patient journal storage, FHIR write-back and provenance, formal FHIR/IPS validation, production authorization registration, secure production SHL hosting with expiry/revocation/passcodes, accessibility and clinical usability validation, richer terminology mapping and provider EMR integration.

## Acknowledgments and references

Built by Wan Huang for HL7 Break the Code, Fall 2026. Adapted from the course [starter app](https://github.com/samoanGuy7/Smart-App) and Week 9 observation example; AI-assisted development used for implementation and learning. Course SHL host and viewer adapted from the Week 10 example.

[SMART JS Client](https://docs.smarthealthit.org/client-js/) · [SMART App Launch](https://hl7.org/fhir/smart-app-launch/) · [FHIR R4](https://hl7.org/fhir/R4/) · [IPS](https://hl7.org/fhir/uv/ips/) · [SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) · [LOINC Direct LDL](https://loinc.org/18262-6) · [LOINC home glucose](https://loinc.org/14743-9)

Credential demonstration video: to be added after recording and verifying reviewer access.

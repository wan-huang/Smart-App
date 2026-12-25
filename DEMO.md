# HealthLens credential demonstration — rehearsal plan

Target: 7:35, 10-minute hard maximum. Use Maple as the main scenario; River is a short optional second example. The reviewer can reproduce the app from the launch link and README. Narrate in your own words; this is a guide, not a script you must memorize.

## Before recording

- [ ] Start from https://wan-huang.github.io/Smart-App/launch.html in a fresh browser tab. If you see the old page, reload without cache. Launch Maple. If missing or sign-in fails, open the recovery options, prepare a fresh Maple copy, confirm creation and launch. Verify the new assigned patient context via the normal SMART approval flow. After sign-out, choose Launch Maple again to confirm the remembered synthetic copy is reused (no new transaction when its records still exist).
- [ ] Confirm only Maple is selectable in the SMART login; choose Login and Approve.
- [ ] Confirm identity, height, blood pressure, HDL and LDL, and clinical glucose results. Test a missing-data example with River (HDL is deliberately missing).
- [ ] In Maple's glucose diary, load seven example entries and add one fictional reading with a meal context.
- [ ] In Share my record, load clinical records & diary, choose the three-month suggested selection, adjust one checkbox, and review the combined summary.
- [ ] Test PDF print preview and FHIR JSON; for JSON, confirm Bundle type document, Composition first, Patient and selected resources, and patient-entered Observations with subject and performer pointing to the Patient.
- [ ] Confirm consent, create the SMART Health Link, open the recipient viewer and verify clinical and unverified diary sections.
- [ ] Prepare editor tabs for launch.html, index.html, data.js, journey.js and sharing.js. Use large readable font, hide unrelated folders and private info, and do not expose live OAuth tokens, management tokens, or full SHL payload in the recording.
- [ ] Check microphone and readability with a short OBS recording. Close unrelated browser tabs.

## Run of show

| Time | Screen/action | Requirements |
|---|---|---|
| 0:00–0:50 | HealthLens launcher: introduce patient-facing purpose; show Maple and River. Briefly show the JSON fixture and patient reference, preflight check and recovery option. Explain shared sandbox resets, Python restoration vs optional browser transaction, and that setup is separate from SMART authorization. | R1, R2, R5 |
| 0:50–2:45 | Prioritize code walkthrough. In launch.html show launchOptions type 3, issuer, client ID, scopes, redirect URI, authorize(). Explain sandbox picker and approval, authorization code, PKCE/state, token exchange and patient context. In index.html show ready() and patient read; in data.js show patient-scoped GET/search, JSON Bundle entries, cache and reference checks. | R3, R2, R5 |
| 2:45–3:30 | Live launch Maple → Login → Approve. Show actual patient identity and measurements. Explain unit/date, LDL method, and that absent results never imply zero. | R1, R2, R4 |
| 3:30–4:50 | My health journey: show clinical glucose with original mg/dL, load fictional examples, add one home glucometer entry in mmol/L with meal timing, describe chart and table. In journey.js show observation mapping, subject/performer, patient-entered tag, in-memory session data (no clinical write-back). | R1, R2, R4, R5 |
| 4:50–7:05 | Prepare appointment summary → Load → three-month suggestion → adjust selection → review. Show clinical and patient-entered sections, print/PDF and JSON options. In sharing.js show Composition documentBundle, selected resources and references; explain browser AES-GCM encryption, demo host stores ciphertext, link/QR contains locator and key, not the whole patient record. Confirm fictional data, create SHL, open viewer and confirm diary and clinical sections. | R2, R5, R6 |
| 7:05–7:35 | Summarize original contributions: patient-led sharing, no duplicate data entry, no clinically verified claims. Mention synthetic only, missing data, no production expiry/revocation or validated IPS; optional River scenario. What you learned: SMART authorization connects the patient context to scoped FHIR data retrieval and standards-based sharing. | R1–R6 |

### Suggested explanation for the setup (20–30 seconds)

“I created two fictional FHIR datasets, each with a Patient and related clinical resources. Because the shared sandbox can reset, HealthLens checks the fixture records before starting SMART. If they are missing or sign-in fails, I can explicitly create a fresh synthetic copy with a FHIR transaction. The server assigns IDs and resolves the patient references. The browser remembers only those fictional IDs and rechecks them on the next launch. Alternatively, the Python script restores our fixed IDs. This is only test-data setup; the clinical app itself still requires SMART authorization and reads the authenticated patient's data.”

Show only the fixture and launcher recovery logic briefly, then prioritize the required authorize() / ready() walkthrough.

## Credential requirements checklist

- [ ] **R1 Working app / clear purpose:** launch and working patient-facing app; personally explain starter changes.
- [ ] **R2 FHIR data retrieval and use:** show actual code and at least one patient-scoped request and JSON structure; explain resource relations, clinical readings and patient-entered observations.
- [ ] **R3 SMART workflow and settings (core):** standalone patient launch, issuer, client ID, scopes, redirect URI, authorize(), ready(), authorization code/PKCE, access token, patient context, successful FHIR request.
- [ ] **R4 Accurate and understandable data:** units, dates, statuses, missing versus failed requests, no inferred clinical recommendation; separate patient-reported/unverified data.
- [ ] **R5 Responsible development:** synthetic dataset, patient selection, read-only SMART access; setup POST outside authorization, no tokens in repo/recording; explicit review and consent.
- [ ] **R6 Kill the Clipboard (optional but implemented):** patient selectively shares clinical and diary records, FHIR document, encryption, QR/SHL, independent receiving viewer.

## Submission gate

- [ ] Recording is 6–8 minutes, never over 10 minutes, with clear audio and readable code.
- [ ] Upload to YouTube as Unlisted or Public, and check playback from a signed-out browser. Private requires explicit reviewer access.
- [ ] Confirm launch link and public repository/README work without contacting you.
- [ ] Complete the form with full name, institutional email, institution/program, deployed app link, repository link and YouTube link.
- [ ] Submit by December 27, 2026, 11:59 PM Eastern; target December 24–25.
- [ ] Save confirmation of submission.

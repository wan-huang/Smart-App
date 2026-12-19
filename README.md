# HealthLens — My Health Journey

A patient-facing SMART on FHIR app for GitHub Pages. The patient opens the app, signs in against the SMART Health IT R4 sandbox, and the app reads their Patient, Observation and selected clinical resources. Educational prototype; synthetic data only.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App home and OAuth redirect target. Calls `FHIR.oauth2.ready()` and displays patient identity, recent observations and patient summary. |
| `launch.html` | Patient standalone launch. Calls `FHIR.oauth2.authorize()`. |
| `sharing.js` | Week 10: patient-specific summary reads, FHIR document assembly, local export and consent-gated demo SHL upload. |
| `health.html` | Static hosting smoke check. |
| `.nojekyll` | Serves the files as-is on GitHub Pages. |
| `README.md` | Publishing instructions and how to sign in. |

## Publish and verify

1. Put these files, including `.nojekyll`, at the root of a GitHub project repository and push them to `main`.
2. In **Settings → Pages → Build and deployment**, select **Deploy from a branch**, then **main** and **/(root)**. Save.
3. After deployment, open `launch.html`. The SMART sandbox asks you to sign in as a patient. After you approve access, the app opens `index.html` and shows that patient's name, gender, birth date, and age.

| Page | Default GitHub Pages URL |
| --- | --- |
| App, after sign-in | `https://<owner>.github.io/<repo>/` |
| Health check | `https://<owner>.github.io/<repo>/health.html` |
| Patient sign-in | `https://<owner>.github.io/<repo>/launch.html` |

These URLs assume a project site with the default domain. A repository named `<owner>.github.io` publishes at `https://<owner>.github.io/`, with the file paths directly under that root. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Patient sign-in

`launch.html` starts a standalone launch at the [SMART Health IT R4 sandbox](https://launch.smarthealthit.org/). The scope is `launch/patient openid fhirUser patient/Patient.read patient/Observation.read patient/Condition.read patient/AllergyIntolerance.read patient/MedicationRequest.read patient/Immunization.read`, so the sandbox asks which patient is signing in and the app can read that Patient resource and search observations and the other summary resource types within the authorized patient context. The sandbox sends the browser back to `index.html`, and `FHIR.oauth2.ready()` exchanges the authorization code for an access token. [HL7 SMART App Launch](https://hl7.org/fhir/smart-app-launch/app-launch.html)


## Week 9 — Recent results

The patient-facing page now displays height, blood pressure, HDL and LDL, with the latest available result and date. This is the first module of HealthLens; condition-specific journeys remain future work. The app makes read/search requests only, with the existing standalone SMART launch preserved.

**Important:** sign out and sign in again after the scope change. Existing tokens do not automatically gain access.

| Measurement | LOINC code | FHIR field |
| --- | --- | --- |
| Height | 8302-2 | valueQuantity |
| Blood pressure | 85354-9 | component: systolic 8480-6, diastolic 8462-4 |
| HDL | 2085-9 | valueQuantity |
| LDL (calculated) | 13457-7 | valueQuantity |

The query uses the authorized client's patient ID, not a fixed patient. The JS client flattens paginated search Bundles. A BP panel is preferred; independently recorded readings are not assumed to be a pair. Missing values display Not recorded; failed searches show a plain-language error without hiding patient identity. The prototype does not interpret results or convert units.

### Test checklist

- Sign out, sign in again, and approve the updated scopes.
- Confirm patient identity is unchanged and recent results or missing-data states appear.
- Try a different synthetic patient and a patient with no matching observations.
- Check a narrow mobile viewport and sign-out behaviour.
- Confirm the health-check link works.
- Inspect only synthetic responses; never share access tokens or credentials.

Course reference: [Week 9 prompt](https://github.com/Sons-of-Lanarchy/Smart-App-Example-1/blob/main/prompts/observations-and-ui.md).


## Week 10 — My patient summary

**Live app:** https://wan-huang.github.io/Smart-App/

1. Sign out of any old session, then sign in again with a synthetic sandbox patient. Approve the new scopes.
2. Confirm that the original Recent results dashboard still works.
3. Select **Load patient summary**. HealthLens reads Condition, AllergyIntolerance, MedicationRequest, Immunization and Observation for `client.patient.id`. Each section shows up to 20 recent matching resources; the count indicates the number selected versus the number retrieved. If a read fails, the section is marked unavailable and export/sharing is disabled; an empty result is not a confirmed absence.
4. Review the summary and expand **Review exact FHIR document before sharing**. The document contains a Composition first, Patient identity, selected source resources, and a Device reference for the application author. The actual payload is a limited, IPS-inspired FHIR R4 document, **not a validated IPS**. Some source references are external and will not resolve without the source system; this is not a complete self-contained longitudinal record.
5. **Print / Save PDF** opens the browser print dialog (select Save as PDF). **Download FHIR JSON** saves the exact reviewed document locally.
6. For the optional SMART Health Link demonstration, confirm that all selected data are synthetic and explicitly consent to upload to the public demo host. Select **Create health link**. The browser encrypts the reviewed document via JOSE JWE (direct 256-bit symmetric key, A256GCM). The encrypted file is uploaded to `api.vaxx.link` using its separate management token; the SHL payload includes the manifest URL, decryption key and display label, but not the management token or SMART access token. A locally generated QR encodes the viewer URL with the SHL in the fragment. Test by scanning or selecting **Open viewer**.
7. Sign out and choose a different synthetic patient. Confirm no previous summary or link remains in the app. Previously created external links are not revoked by signing out.

The app remains read/search-only against the FHIR server. Summary sharing is restricted to the course SMART Health IT R4 simulator URL; uploads are user-initiated and use only synthetic data. No production data, passcode, server-enforced expiry or revocation support. The public demo API and viewer may be unavailable or change. Downloads and print exports are the fallback.

### Learning sequence

```mermaid
sequenceDiagram
    actor P as Patient
    participant A as HealthLens
    participant F as SMART R4 sandbox
    participant J as JOSE (in browser)
    participant H as Demo SHL host
    participant V as Receiving viewer
    P->>A: Load patient summary
    A->>F: Authorized patient-scoped FHIR reads
    F-->>A: Resources or errors
    A->>A: Assemble reviewed document Bundle
    P->>A: Confirm synthetic data and create link
    A->>J: Encrypt document with random 32-byte key
    J-->>A: Compact JWE
    A->>H: Create share
    H-->>A: Share ID and management token
    A->>H: Upload encrypted JWE using management token
    H-->>A: Success
    A->>A: Encode manifest URL and decryption key
    A-->>P: Viewer link and QR code
    P->>V: Open link or scan QR
    V->>H: Request manifest and encrypted data
    H-->>V: JWE
    V->>V: Decrypt and render
```

**Course references:** [Week 10 example](https://github.com/samoanGuy7/Smart-App/tree/main), [SMART Health Links specification](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html), [FHIR Composition](https://hl7.org/fhir/R4/composition.html), [IPS implementation guide](https://hl7.org/fhir/uv/ips/). The hosting and viewer endpoints and encryption approach are adapted from the instructor's example; HealthLens preserves its original dashboard and adds review, local exports, explicit consent, error states and session clearing.

### Validation status

Local syntax checks, synthetic logic checks and mocked flow tests passed (scoped requests, internal document references, empty/error separation, consent before upload, QR link construction, session reset). Actual GitHub Pages deployment, SMART consent, external encrypted upload and independent viewer rendering require live browser validation. No formal IPS validator was run.

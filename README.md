# HealthLens — My Health Journey

A patient-facing SMART on FHIR app for GitHub Pages. The patient opens the app, signs in against the SMART Health IT R4 sandbox, and the app reads their Patient and relevant Observation resources. Educational prototype; synthetic data only.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App home and OAuth redirect target. Calls `FHIR.oauth2.ready()` and displays patient identity and recent observations. |
| `launch.html` | Patient standalone launch. Calls `FHIR.oauth2.authorize()`. |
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

`launch.html` starts a standalone launch at the [SMART Health IT R4 sandbox](https://launch.smarthealthit.org/). The scope is `launch/patient openid fhirUser patient/Patient.read patient/Observation.read`, so the sandbox asks which patient is signing in and the app can read that Patient resource and search observations in the authorized patient context. The sandbox sends the browser back to `index.html`, and `FHIR.oauth2.ready()` exchanges the authorization code for an access token. [HL7 SMART App Launch](https://hl7.org/fhir/smart-app-launch/app-launch.html)


## Week 9 — Recent results

The patient-facing page now displays height, blood pressure, HDL and LDL, with the latest available result and date. This is the first module of HealthLens; condition-specific journeys and sharing are future work. The app makes read/search requests only, with the existing standalone SMART launch preserved.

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

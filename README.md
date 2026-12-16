# Executive Steering Cockpit

Six interactive steering dimensions with Expand-only drill-down, hover previews and illustrative data. Team Performance includes use-case and sprint filters, PI aggregate KPIs and dynamic bar colors.

## Run locally

```sh
cd frontend
npm install
npm run dev
```

## Deploy

Push the project contents to the main branch and configure GitHub Pages to use GitHub Actions. The included workflow builds and deploys frontend/dist.

The existing Spring Boot backend is retained for future integration; the cockpit currently uses illustrative frontend data, not live Jira. The frontend uses the supplied HTML prototype's DOM-based implementation inside the existing Vite project.

## Jira integration (Phase 1)

The new, optional `jira-local` Spring Boot profile adds read-only connection and
metadata-discovery endpoints. It does not change the frontend, existing dummy dashboard API,
or GitHub Pages workflow. See [JIRA-SETUP.md](JIRA-SETUP.md) for Windows setup and verification.

## Jira Sprint Predictability (Phase 2 pilot)

This adds a single-sprint historical Story Points calculation to the local-only backend.
Read [JIRA-PREDICTABILITY.md](JIRA-PREDICTABILITY.md). The public demo remains entirely
illustrative; validate the backend against Jira before replacing any frontend KPI.

## Live cockpit (end-to-end)

Read [JIRA-E2E.md](JIRA-E2E.md). The personal Pages workflow always builds the sample
version. The separate live build connects the existing Sprint Predictability chart and
table to the local, same-origin Jira backend and requires approved runtime configuration.

PI history is discovered from Jira Fix Versions with dates; no manual PI mapping JSON is required.

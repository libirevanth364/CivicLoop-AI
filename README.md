# CivicLoop AI

CivicLoop AI supports Chennai residents and civic operations teams through a role-aware complaint and infrastructure service workflow.

The frontend design tokens, responsive layout, role navigation, form patterns, and accessibility decisions are documented in [the CivicLoop frontend design system](docs/frontend-design-system.md).

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Firebase authorization setup

The backend verifies Firebase ID tokens with the Firebase Admin SDK. Set `FIREBASE_PROJECT_ID` in the server environment and provide Application Default Credentials through the hosting platform's service identity or a local credential file kept outside this repository. Do not commit service-account keys or add them to frontend configuration.

The verified Firebase Auth custom claim `role` is the authorization source. Newly authenticated users without a role claim are treated only as `citizen`; the client does not write a role to the profile. Only a trusted administrator-controlled provisioning process may assign `officer`, `engineer`, or `admin`. The application has no public role-provisioning endpoint. Provision privileged claims from a separate trusted process using the Firebase Admin SDK; preserve any unrelated claims and never expose its credentials to the browser or repository. After a trusted role change, the user must refresh their ID token before the new permissions take effect. Client-editable profile fields, request-body role/identity fields, and chatbot persona selections are not authorization inputs.

If `FIREBASE_PROJECT_ID` or server credentials are unavailable, protected API routes return an error and privileged operations remain unavailable. Firestore client rules allow citizens to access only their own complaint/profile data, restrict operational records to official claims, and prohibit client mutation of clusters and audit records.

Run the API authorization tests and Firestore Emulator rules tests with `npm test`. The emulator uses the local configuration in `firebase.json`; it does not deploy rules or access a production Firebase project.

## Persistence modes and PostgreSQL operational storage

The default `CIVICLOOP_STORAGE=json` mode preserves the existing JSON-backed API behavior. `CIVICLOOP_STORAGE=postgres` requires `DATABASE_URL`, a migrated database, and an imported/reconciled source snapshot before startup. It fails startup on database errors and does not fall back to JSON. If PostgreSQL has no complaint rows while the preserved JSON source contains complaints, startup refuses the empty cutover.

In PostgreSQL mode, complaints, clusters, cluster relationships, work orders, inspections, follow-up checks, inspection tasks, notifications, notification reads and audit history are loaded from and written to PostgreSQL. `GET /api/complaints`, `GET /api/complaints/:id`, `POST /api/complaints`, `GET /api/clusters`, `GET /api/clusters/:id`, `GET /api/stats`, `GET /api/inspection-tasks`, `GET /api/notifications`, notification read routes, and `GET /api/audit-logs` use PostgreSQL-backed state. Complaint creation commits its cluster, complaint, assignment, task/notification side effects and audit entry in one transaction. Repair commits the work order, follow-ups, task, notification, related complaint/cluster status changes and audit entry in one transaction. Inspection commits the inspection, task completion, notification, status changes and audit entry in one transaction. `POST /api/analyze-root-cause` persists its analysis to the PostgreSQL cluster row, and the chat endpoint reads current PostgreSQL context. Translation and map grounding use external AI services but do not persist application workflow state. Notification reads are stored per authenticated user.

The JSON snapshot is preserved as a recovery source in PostgreSQL mode and is checked at startup for missing source complaint and cluster IDs. API writes in PostgreSQL mode do not update this snapshot. PostgreSQL is authoritative for operational reads and writes. Firestore remains a client-side complaint projection rather than the API transaction store. JSON mode uses atomic file replacement, which does not provide cross-instance coordination, transactional updates, backup/restore guarantees, or database-level access control; do not run multiple application instances against one JSON file.

Production startup requires `CIVICLOOP_STATE_FILE` to be set at runtime to a file on a durable mounted volume. If the file does not exist, the server initializes it empty; demo records are not seeded in production. Startup fails when the variable is missing or the existing state file is invalid. The demo-reset endpoint is disabled in production. Local development continues to use `.civicloop_state.json` and may seed demo data when that file is absent.

The repository currently tracks `.civicloop_state.json`. It is intentionally left untouched by this readiness work to preserve existing data. The production override prevents the production server from using that repository path, but the file should only be removed from version control through a separately reviewed backup and data-migration change. The `.gitignore` entry does not untrack a file already committed.

Set the `VITE_FIREBASE_*` and `VITE_FIRESTORE_DATABASE_ID` variables in `.env` or the frontend build environment before running `npm run build`; the client config file contains placeholders. These values are public browser configuration, not service-account credentials. Restrict the Firebase API key to the required APIs and authorized domains. Set `FIREBASE_PROJECT_ID` and provide Application Default Credentials at runtime for API authentication. A successful local build does not verify these external Firebase settings, custom claims, Firestore rules deployment, or Google Cloud IAM.

Set `GEMINI_API_KEY` for AI features and `GOOGLE_MAPS_PLATFORM_KEY` for Maps Platform features. AI endpoints return explicit errors when the provider is missing, times out, or returns invalid data; they do not substitute canned analyses or location claims. Verify the configured Gemini model IDs, provider quotas, data-processing terms, and user notice/consent before enabling these features with real complaint data. The in-process AI/write rate limits are per application process; a multi-instance deployment needs a shared rate-limit store or an appropriately configured gateway.

## PostgreSQL setup and remaining cutover work

The repository contains an initial PostgreSQL schema migration (`migrations/001_initial_schema.js`), a pooled `pg` connection helper, a JSON state importer, and PostgreSQL operational repositories. In JSON mode, all application state continues to use the JSON file. In PostgreSQL mode, the snapshot is read for startup completeness checks and retained as a recovery copy; the API no longer writes operational changes to it. Do not delete the snapshot until backups, recovery, source reconciliation and full application-process restart tests have been reviewed.

Set `DATABASE_URL` to a dedicated PostgreSQL database before using migration tools. Run `npm run db:migrate` to create the schema. Validate a sanitized state file without touching a database with `npm run db:import-json -- --file <path> --validate-only`. To validate the target and perform a database dry run, use `npm run db:import-json -- --file <path> --dry-run`; remove `--dry-run` only after reviewing the report and confirming the target is the intended empty non-production database. The importer refuses any non-empty application tables and never writes to or deletes the source JSON. Existing notification `read` values are preserved as legacy global state; they cannot be inferred as per-user read state. Do not run the importer against production data without a reviewed backup and reconciliation plan.

To use PostgreSQL mode, set `CIVICLOOP_STORAGE=postgres` and configure `DATABASE_URL` only after applying the schema and importing/reconciling the intended snapshot. The test database suite uses `TEST_DATABASE_URL`, which must point to an isolated database because tests create and drop temporary schemas. `npm run test:db-complaints` covers repository transactions, tasks, notifications, ownership and status hydration. `npm run test:db-e2e` launches the API twice against an isolated schema and verifies the complaint-to-repair-to-inspection workflow across a full process restart. This test uses a short-lived HMAC test-token verifier enabled only when `NODE_ENV=test` and a local Gemini-compatible HTTP fixture selected only in test mode; production continues to use Firebase Admin and Google GenAI.

For a single-instance deployment using a durable volume, build the frontend with `npm run build`, then start the server with `npm start`. The repository does not currently include a production deployment pipeline or container configuration. Do not consider the application production-ready until persistence is migrated or operationally bounded, the tracked state file is handled through a backup plan, Firebase/Google configuration is verified in the target environment, and production rules and authorization are tested without deploying from this workspace.

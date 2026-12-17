<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/bdbe5719-0d85-4a20-a223-790818a3bc7e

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

## Production readiness and current persistence

The Express API currently uses a local JSON file as its authoritative application state. Firestore is only a client-side complaint projection; it is not the transactional store used by the API. Atomic file replacement prevents torn writes, but it does not provide cross-instance coordination, transactional updates, backup/restore guarantees, or database-level access control. Do not run multiple application instances against one JSON file or treat this storage design as production-ready. A managed transactional datastore and a reviewed, backed-up migration are prerequisites for multi-instance production use.

Production startup requires `CIVICLOOP_STATE_FILE` to be set at runtime to a file on a durable mounted volume. If the file does not exist, the server initializes it empty; demo records are not seeded in production. Startup fails when the variable is missing or the existing state file is invalid. The demo-reset endpoint is disabled in production. Local development continues to use `.civicloop_state.json` and may seed demo data when that file is absent.

The repository currently tracks `.civicloop_state.json`. It is intentionally left untouched by this readiness work to preserve existing data. The production override prevents the production server from using that repository path, but the file should only be removed from version control through a separately reviewed backup and data-migration change. The `.gitignore` entry does not untrack a file already committed.

Set the `VITE_FIREBASE_*` and `VITE_FIRESTORE_DATABASE_ID` variables in `.env` or the frontend build environment before running `npm run build`; the client config file contains placeholders. These values are public browser configuration, not service-account credentials. Restrict the Firebase API key to the required APIs and authorized domains. Set `FIREBASE_PROJECT_ID` and provide Application Default Credentials at runtime for API authentication. A successful local build does not verify these external Firebase settings, custom claims, Firestore rules deployment, or Google Cloud IAM.

Set `GEMINI_API_KEY` for AI features and `GOOGLE_MAPS_PLATFORM_KEY` for Maps Platform features. AI endpoints return explicit errors when the provider is missing, times out, or returns invalid data; they do not substitute canned analyses or location claims. Verify the configured Gemini model IDs, provider quotas, data-processing terms, and user notice/consent before enabling these features with real complaint data. The in-process AI/write rate limits are per application process; a multi-instance deployment needs a shared rate-limit store or an appropriately configured gateway.

## PostgreSQL migration groundwork

The repository contains an initial PostgreSQL schema migration (`migrations/001_initial_schema.js`), a pooled `pg` connection helper, and a JSON state importer. This is migration groundwork only: the Express operational routes still use the JSON state store, and Firebase client-side Firestore projections remain in place. Do not treat PostgreSQL as authoritative or remove the JSON state file until API cutover, workflow transactions, and source-data reconciliation are implemented and verified.

Set `DATABASE_URL` to a dedicated empty PostgreSQL database before using the migration tools. Run `npm run db:migrate` to create the schema. Validate a sanitized state file without touching a database with `npm run db:import-json -- --file <path> --validate-only`. To validate the target and perform a database dry run, use `npm run db:import-json -- --file <path> --dry-run`; remove `--dry-run` only after reviewing the report and confirming the target is the intended empty non-production database. The importer refuses any non-empty application tables and never writes to or deletes the source JSON. Existing notification `read` values are preserved as legacy global state; they cannot be inferred as per-user read state. Do not run the importer against production data as part of this workspace task.

For a single-instance deployment using a durable volume, build the frontend with `npm run build`, then start the server with `npm start`. The repository does not currently include a production deployment pipeline or container configuration. Do not consider the application production-ready until persistence is migrated or operationally bounded, the tracked state file is handled through a backup plan, Firebase/Google configuration is verified in the target environment, and production rules and authorization are tested without deploying from this workspace.

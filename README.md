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

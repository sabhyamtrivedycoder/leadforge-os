# Firebase Setup Guide (LeadForge)

LeadForge is already wired for **Firebase Authentication (Email/Password + Google Sign-In)** and **Cloud Firestore** with hardened security rules in `firestore.rules`.

## 1. Create a Firebase Project
1. Go to https://console.firebase.google.com/ and create a new project.
2. Enable **Authentication** -> **Sign-in method**:
   - Turn on **Email/Password**
   - Turn on **Google** (recommended)
3. Under **Authentication** -> **Settings** -> **Authorized domains**, add:
   - `localhost`
   - `sabhyamtrivedycoder.github.io`
   - (and your custom domain / Vercel URL when deployed)
4. Enable **Firestore Database** in production mode.

## 2. Deploy Hardened Firestore Security Rules
```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules
```
The rules in [firestore.rules](firestore.rules) strictly enforce:
- Every user can only read/write their own `/users/{uid}`, `/users/{uid}/leads`, and `/users/{uid}/usage` documents.
- Clients **cannot** self-elevate `role`, `planSlug`, or `quotaLimit` (locked to `user` / `free` / `10` leads on signup).
- Everything outside `/users/{uid}` is denied by default.

## 3. Add Your Web App Config
In Firebase Console -> **Project settings** -> **Your apps** -> **Web (`</>`)**, copy the `firebaseConfig` object:

- **For the full-stack Next.js app:** copy `.env.example` to `.env.local` and fill:
  ```env
  NEXT_PUBLIC_FIREBASE_API_KEY=...
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
  NEXT_PUBLIC_FIREBASE_APP_ID=...
  ```
  The `/login` and `/signup` pages automatically enable **Continue with Google** and verify tokens server-side via `/api/auth/firebase`.

- **For the hosted GitHub Pages site (`docs/`):** paste the same web config fields into `docs/firebase-config.js` and push to `main`.

> **Security note:** Never commit `FIREBASE_SERVICE_ACCOUNT_JSON` or `.env.local` to Git.

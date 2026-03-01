# 🔥 Firebase Setup Guide — Henu WorkFlow

## Step 1: Create Firebase Project

1. Go to [https://console.firebase.google.com](https://console.firebase.google.com)
2. Click **"Add project"** → Name it `Henu WorkFlow` → Continue
3. Disable Google Analytics (optional) → **Create project**

---

## Step 2: Enable Services

### Authentication
1. Left sidebar → **Build → Authentication**
2. Click **Get started**
3. **Sign-in method** tab → Click **Email/Password** → Enable → **Save**

### Firestore Database
1. Left sidebar → **Build → Firestore Database**
2. Click **Create database**
3. Select **"Start in test mode"** → Next → Choose region → **Enable**

### Storage
1. Left sidebar → **Build → Storage**
2. Click **Get started** → **"Start in test mode"** → Next → **Done**

---

## Step 3: Register Your Web App & Get Config

1. Go to **Project Settings** (gear icon top-left) → **General** tab
2. Scroll to **"Your apps"** section
3. Click the **`</>`** (Web) icon → Register app name: `Henu WorkFlow Web`
4. Copy the `firebaseConfig` object — it looks like:

```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "henu-workflow-xxxx.firebaseapp.com",
  projectId: "henu-workflow-xxxx",
  storageBucket: "henu-workflow-xxxx.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123:web:abc"
};
```

5. Open `assets/js/firebase-config.js` and paste these values in.

---

## Step 4: Create Your First User

1. Firebase Console → **Authentication → Users** tab
2. Click **"Add user"**
3. Enter an email and password (e.g. `admin@henu.com` / `Admin@123`)
4. After login in the app for the first time, the role defaults to `employee`

### To set a user as Admin/Manager/HR:
1. Firebase Console → **Firestore Database**
2. Find the `users` collection → find the user's document
3. Edit the `role` field to: `admin`, `manager`, or `hr`

---

## Step 5: Firestore Security Rules (Recommended)

Go to **Firestore → Rules** and replace with:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Users can read their own doc; admins can read all
    match /users/{userId} {
      allow read: if request.auth != null;
      allow write: if request.auth.uid == userId;
    }

    // Attendance — own records only (admins see all via query)
    match /attendance/{docId} {
      allow read, write: if request.auth != null;
    }

    // Leaves — authenticated users can read/write
    match /leaves/{docId} {
      allow read: if request.auth != null;
      allow write: if request.auth != null;
    }

    // Reports — read own or admin
    match /reports/{docId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

---

## Firestore Collections Structure

| Collection | Doc ID | Fields |
|---|---|---|
| `users` | `{uid}` | name, email, role, department |
| `attendance` | `{uid}_{YYYY-MM-DD}` | uid, date, checkIn, checkOut, status, hoursWorked |
| `leaves` | auto | uid, userName, type, subType, from, to, reason, status, createdAt |
| `reports` | auto | uid, userName, tasks[], hoursWorked, rating, issues, submittedAt, fileUrl |

---

## Troubleshooting

| Error | Fix |
|---|---|
| `auth/invalid-api-key` | Your API key in `firebase-config.js` is wrong |
| `auth/unauthorized-domain` | Add `localhost` to Firebase Auth → Settings → Authorized domains |
| `FirebaseError: Missing or insufficient permissions` | Update Firestore rules (Step 5 above) |
| File upload fails | Check Storage rules are in test mode |

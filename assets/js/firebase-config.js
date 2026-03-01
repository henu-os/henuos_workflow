// ================================================================
// HENU WORKFLOW — FIREBASE CONFIG v2
// Replace placeholder values with your Firebase project config.
// Firebase Console → Project Settings → Your Apps → Web App
// ================================================================

/*
  FIRESTORE SECURITY RULES (paste into Firebase Console → Firestore → Rules):

  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      function isAuth() { return request.auth != null; }
      function isOwner(uid) { return request.auth.uid == uid; }
      function getRole() {
        return get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role;
      }
      function isAdmin() { return getRole() in ['admin','manager','hr']; }

      match /users/{uid} {
        allow read: if isAuth();
        allow write: if isOwner(uid);
      }
      match /attendance/{doc} {
        allow read: if isAuth();
        allow write: if isAuth();
      }
      match /leaves/{doc} {
        allow read: if isAuth();
        allow create: if isAuth();
        allow update: if isAuth();
      }
      match /reports/{doc} {
        allow read, write: if isAuth();
      }
      match /tasks/{doc} {
        allow read, write: if isAuth();
      }
      match /departments/{doc} {
        allow read: if isAuth();
        allow write: if isAuth() && isAdmin();
      }
    }
  }
*/

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAq0HfuheUtmDqFtl-4kwU7hVcrqQkfo_U",
  authDomain: "henu-workflow.firebaseapp.com",
  projectId: "henu-workflow",
  storageBucket: "henu-workflow.firebasestorage.app",
  messagingSenderId: "580010215729",
  appId: "1:580010215729:web:38de413df01d82a5ebc810",
  measurementId: "G-QFTB6DS5LW"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

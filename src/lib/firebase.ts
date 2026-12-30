import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Firebase Web App config. Firebase security must be enforced with Auth and Firestore Rules.
const firebaseConfig = {
  apiKey: "AIzaSyBCakEZKRHEnz8xfEB17XvXO-ilBz3UNxs",
  authDomain: "royal-8-pool-94304.firebaseapp.com",
  projectId: "royal-8-pool-94304",
  storageBucket: "royal-8-pool-94304.firebasestorage.app",
  messagingSenderId: "226436407776",
  appId: "1:226436407776:web:31d70b6c7433a57f59cb85",
  measurementId: "G-KC9P7D20T0",
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const isFirebaseConfigured = true;

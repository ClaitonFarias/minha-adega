import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Config web do Firebase não é segredo (a proteção está nas regras do Firestore). Sem build, não há como injetar VITE_FIREBASE_*.
const app = initializeApp({
  apiKey: "AIzaSyAywiO1jsa5-ZUkv3O9b9cjnOwCoG6ytTM",
  authDomain: "claiton-apps.firebaseapp.com",
  projectId: "claiton-apps",
  storageBucket: "claiton-apps.firebasestorage.app",
  messagingSenderId: "923148674995",
  appId: "1:923148674995:web:7664d2155159099f3b8dc6",
});

// indexedDB primeiro; localStorage como alternativa se o iOS standalone negar o IndexedDB
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

// Long polling forçado: no iOS standalone o streaming (WebChannel) pode nunca entregar o snapshot do servidor
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

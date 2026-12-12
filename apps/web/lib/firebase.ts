import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyC_boYHki9htQPFsLMZ_DdAuI7cHmzrMUw",
  authDomain: "snap-glint-axe.firebaseapp.com",
  projectId: "snap-glint-axe",
  appId: "1:620972334974:web:383fb86542b7aadfc51d2f",
  messagingSenderId: "620972334974",
  databaseURL: "https://snap-glint-axe-default-rtdb.asia-southeast1.firebasedatabase.app",
  storageBucket: "snap-glint-axe.firebasestorage.app",
};

export function firebaseAuth() {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

export function googleSignInCancelled(error: unknown) {
  const code = (error as { code?: string }).code;
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request";
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const result = await signInWithPopup(firebaseAuth(), provider);
    return result.user.getIdToken();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "auth/popup-blocked") throw error;
    await signInWithRedirect(firebaseAuth(), provider);
    return null;
  }
}

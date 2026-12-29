// Going to the sign-in page (#sign-in), and back to a shared page if that is where the reader came from
const RETURN = 'after-sign-in';
// The addresses that show the sign-in page to people who are not signed in
export const needsSignIn = () => /^#(sign-in|team-\d+(\/.*)?|profile|admin)$/.test(location.hash);

// Signing in from a shared page comes back to it, also through Google
export function signIn() {
  try {
    if (location.hash.startsWith('#shared/')) sessionStorage.setItem(RETURN, location.hash);
    else sessionStorage.removeItem(RETURN);
  } catch {}
  // The page is maybe there already, showing another card, such as the one for a new account
  if (needsSignIn()) dispatchEvent(new Event('hashchange'));
  else location.hash = 'sign-in';
}
// The shared page to come back to, once
export function returnTo() {
  try {
    const hash = sessionStorage.getItem(RETURN);
    sessionStorage.removeItem(RETURN);
    return /^#shared\//.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

// Everything DataContext needs from Firestore, in one module it loads with import().
// That keeps the Firestore SDK (the bulk of the JavaScript) out of the entry chunk:
// the page paints first with cached/bundled content, then this chunk connects.
export { db, isConfigValid } from './firebase';
export { doc, onSnapshot, runTransaction } from 'firebase/firestore';

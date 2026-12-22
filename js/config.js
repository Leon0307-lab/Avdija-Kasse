// Firebase-Web-Konfiguration (darf öffentlich sein; Schutz durch firestore.rules)
export const firebaseConfig = {
  apiKey: "AIzaSyBUTj93V4AyT7S8-sVqVqE1dYhlL_WQn-w",
  authDomain: "visitor-control-26b9d.firebaseapp.com",
  projectId: "visitor-control-26b9d",
  storageBucket: "visitor-control-26b9d.firebasestorage.app",
  messagingSenderId: "142940521570",
  appId: "1:142940521570:web:3851b8b3f00f1bcdc77d3b"
};

// Firmenangaben auf Beleg und Gutschein. Das Repository ist öffentlich: keine private Anschrift eintragen.
// Weitere Zeilen (zum Beispiel Geschäftsadresse, Telefon, Web) kommen in `lines`.
export const FIRM = { name: 'Avdija IT & Digitalservice', lines: ['IT-Service und Digitalisierung', 'Oerlinghausen'] };

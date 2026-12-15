# Avdija Kasse

Kasse: `/kasse/` · Kundenanzeige: `/anzeige/`
Nutzt dasselbe Firebase-Projekt und dieselben Mitarbeiterkonten wie Visitor Control.

1. **Sicherung:** In Visitor Control den JSON-Export ausführen. Bisherige Firestore-Regeln in eine Textdatei kopieren.
2. **GitHub Pages:** Repository `Avdija-Kasse` > Settings > Pages > Deploy from a branch > `main`, `/ (root)` > Save.
3. **Firebase > Firestore > Regeln:** Inhalt von `firestore.rules` aus diesem Repository einfügen > Veröffentlichen.
   Diese Datei enthält auch die Regeln für Visitor Control. Danach nicht mehr die alte Datei von dort veröffentlichen.
4. **Anzeige-Konto:** Authentication > Nutzer hinzufügen: `anzeige@visitor-control.local`, langes Passwort.
   UID kopieren. Firestore > Sammlung `displays` > Dokument-ID = UID > Feld `name` (string) `iPad 2`.
5. **iPad 1:** https://leon0307-lab.github.io/Avdija-Kasse/kasse/ (Anmeldung wie in Visitor Control)
6. **iPad 2:** https://leon0307-lab.github.io/Avdija-Kasse/anzeige/ (Anzeige-Konto)
7. In Safari: Teilen > Zum Home-Bildschirm.

## Lager
Die Kasse liest Artikel und Bestände aus dem Lagersystem (Supabase) und bucht Verkäufe als **Entnahme**.
Am Lagersystem selbst wird nichts geändert.

1. Im Lagersystem unter Personen anlegen: Vorname `Kunde`, Nachname `1`.
2. `firestore.rules` neu veröffentlichen.
3. Kasse > Artikel > **Lager verbinden** (E-Mail und Passwort des Lagersystems).
4. Unter „Aus dem Lager“ je Artikel den Preis setzen.

Bei jedem Warenverkauf unterschreibt der Kunde auf iPad 2. Das Entnahmeprotokoll erhält den Vermerk
„Verkauf über die Kasse an den Customer“. Storno bucht den Bestand als Zugang zurück.

## Strafen
Verstoß in Visitor Control mit Maßnahme **Zahlungsaufforderung** und Betrag im Katalog anlegen.
Er erscheint in der Kasse unter **Strafen**. Nach dem Bezahlen steht er in Visitor Control auf „Bezahlt“.
Storno setzt ihn wieder auf „Offen“.

## Erster Test (in dieser Reihenfolge)
1. Artikel anlegen, bar verkaufen, iPad 2 beobachten.
2. Teststrafe anlegen und kassieren.
3. Gutschein verkaufen und einlösen.
4. Unter Berichte > Heute einen Verkauf stornieren.

## Grenzen
- Keine TSE, kein DSFinV-K: nicht für einen echten Geschäftsbetrieb verwenden.
- Ohne Internet kann nicht kassiert werden.
- Ein Gutschein pro Verkauf.
- Storno nur durch Rolle `admin`. Kassensturz ohne Einlagen/Entnahmen.

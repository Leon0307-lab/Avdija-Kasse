# Avdija Kasse

Kasse: `/kasse/` · Kundenanzeige: `/anzeige/`
Nutzt dasselbe Firebase-Projekt und dieselben Mitarbeiterkonten wie Visitor Control.

1. **Sicherung:** In Visitor Control den JSON-Export ausführen. Bisherige Firestore-Regeln in eine Textdatei kopieren.
2. **GitHub Pages:** Repository `Avdija-Kasse` > Settings > Pages > Deploy from a branch > `main`, `/ (root)` > Save.
3. **Firebase > Firestore > Regeln:** Die maßgebliche Datei ist `firestore.rules` im Repository **Visitor-control**. Die Kopie hier ist identisch. Inhalt einfügen > Veröffentlichen.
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

## Bedienung
- **Ziffernblock:** letzte 3 oder 4 Ziffern des Barcodes tippen, Treffer antippen.
- **Rabatt:** 5, 10 und 20 % sofort. „Anderer …“ erlaubt jeden Wert bis 100 %, über 20 % nur ein Admin mit seiner PIN.
  Beide iPads zeigen Zwischensumme, Rabatt und Gesamtbetrag sofort. Der Verkauf speichert, wer freigegeben hat.
- **Bezahlen:** Bar, Karte oder Bar + Karte. Geldscheine und Münzen antippen, die Anzeige zeigt Rückgeld oder den Fehlbetrag.
  Gutscheincode scannen oder tippen. Kunde sieht auf iPad 2 die Zahlung live.

## Ermäßigung auf Strafen
Der Rabatt gilt auch für Strafen. Beim Bezahlen verlangt die Kasse dafür eine Freigabe:
1. nur Rolle **Admin**
2. Ursache aus der Liste und Begründung (mindestens 10 Zeichen)
3. Unterschrift und eigene **PIN**
4. keine Ermäßigung, solange ein **Einspruch** läuft
5. Freigabe gilt 10 Minuten und nur für genau diesen Warenkorb und Rabatt
6. Eintrag im Audit-Protokoll, Freigabe samt Unterschrift im Verkauf gespeichert

Bei 100 % bekommt die Strafe den Status **Erledigt**, sonst **Bezahlt**. In Visitor Control stehen dann gezahlter Betrag,
Ermäßigung, Ursache und ein Link auf den Kassenbeleg. Storno setzt die Strafe wieder auf **Offen**.

## Geldschein-Prüfung bei Barzahlung
- Beim Bezahlen tippst du die erhaltenen Scheine als Bild an (Münzen als runde Knöpfe). „Passend“ nimmt die Scheine und Münzen, die für den Betrag nötig sind.
- Beim Abschließen kommt für **jeden Schein** eine Checkliste (Sicht-, Fühl-, Kippprüfung, Prüfstift optional) mit Schein-Zeichnung und Merkmal-Nummern. Alle Pflichtpunkte müssen angetippt sein, erst dann geht „Echt – weiter“.
- **Falschgeld / Verdacht:** Der Verkauf wird abgebrochen. Er bekommt eine Belegnummer und einen Beleg mit „VERKAUF ABGEBROCHEN“, bucht aber nichts (kein Umsatz, kein Lagerabgang, Strafen bleiben offen). In Berichte steht er als „abgebrochen“.
- Die geprüften Scheine stehen im Verkauf (`cashCheck`). Karte und Gutschein lösen keine Prüfung aus.
- Die Schein-Bilder sind eigene schematische Zeichnungen (`kasse/geldschein.js`), keine echten Abbildungen. Die Checkliste folgt der 50-€-Vorlage.

## Login mit Kamera
Neben dem PIN-Block gibt es eine Kamera: „Kamera starten“ antippen und den Barcode (Code 128, Code 39 oder QR) mit der Mitarbeiternummer EMP-XX-… in den Rahmen halten. Die Nummer wird eingetragen, danach die PIN tippen. Safari fragt einmal nach dem Kamerazugriff. Der Scanner lädt html5-qrcode von jsdelivr (wie Visitor-Control).

## Beleg, Gutschein und Storno per Barcode
- Jeder Verkauf bekommt einen Bon-Code mit 9 Ziffern, der mit **2** beginnt (zum Beispiel 2 4997 1760). Gutscheine bekommen einen Code mit **7** am Anfang.
- Nach dem Bezahlen: **Beleg als PDF** (A4, DIN-5008-Falz- und Lochmarken, Logo, Tabelle, Total, Rückgeld, enthaltene Umsatzsteuer, Barcode, ohne USt-ID und ohne Privatadresse). Ebenso **Gutschein als PDF**. Die PDFs gibt es auch unter Berichte und Gutscheine und auf der öffentlichen Belegseite (QR auf der Anzeige).
- Das PDF öffnet sich in einem Fenster mit den Links „Öffnen und drucken“ und „Speichern“ (iPad-sicher, kein Popup-Blocker).
- **Storno:** Bon scannen oder die 9 Ziffern auf dem Ziffernblock eingeben, Kachel antippen (nur Admin). Danach bestätigt der Kunde auf der Anzeige per Unterschrift. Bei Lagerartikeln folgt die Rückbuchung ins Lager. Die Unterschrift beim Storno wird nur für Lagerartikel gespeichert (Regeln erlauben bei pos_sales kein weiteres Feld).
- **Gutschein einlösen:** Code scannen, wenn Artikel im Warenkorb liegen. Das Zahlfenster öffnet mit dem Gutschein.
- Unterschrift auf der Anzeige: Das Feld gleitet über die ganze Anzeige und danach wieder zurück.

## Etiketten (A4-Bogen mit 24 Stück)

Ansicht **Etiketten**: Anzahl je Artikel wählen (− / + oder auf die Zahl tippen), im Bogen auf das Feld tippen, ab dem gedruckt werden soll (zum Beispiel Feld 3, dann bleiben 1 und 2 leer), dann **PDF öffnen und drucken**. Reicht ein Bogen nicht, entstehen weitere Seiten, die wieder bei Feld 1 beginnen.

- Auf dem Etikett: Logo, Avdija IT & Digitalservice, Artikelname (bis 2 Zeilen), Preis, Barcode (Code 128) mit Klartext. Artikel ohne Barcode bekommen die Artikelnummer (ART-…) als Barcode; die Kasse findet sie beim Scannen wieder.
- Voreingestellt: 3 × 8, 70 × 36 mm, oben 4,5 mm Rand. Zweites Format: 63,5 × 33,9 mm mit Rand. Unter „Maße …“ lässt sich alles in mm einstellen (wird im Browser gespeichert). **Das Raster bitte am echten Bogen nachmessen.**
- „Rahmen: an“ druckt Linien um jedes Etikett, nur für den Probedruck auf normalem Papier.
- Drucken mit „Tatsächliche Größe“ / 100 %, nie „An Seite anpassen“, sonst verschiebt sich das Raster.
- Die letzten 5 Zeichen unter dem Barcode stehen groß und fett, damit man sie bei beschädigtem Barcode findet.
- **Polybags:** Ist das Lager verbunden und gibt es dort einen Artikel mit „Polybag“ im Namen, fragt die Kasse vor dem Drucken, ob so viele Polybags entnommen werden sollen wie Etiketten (Anzahl änderbar). Bei Ja: Lagerort und Artikel sind vorgegeben, du wählst Person, Bemerkung, Unterschrift. Gebucht wird über dieselbe Lager-Funktion wie bei der normalen Entnahme, sie erscheint dort als normale Entnahme. Bei Nein wird nur gedruckt.
- Das PDF wird im Browser gebaut (`kasse/etiketten.js`), ohne externe Bibliothek.

## Inventur

Ansicht **Inventur**: starten, Artikel mit Bestand zählen (Barcode scannen zählt 1 hoch, oder +/−/Zahl antippen). Gezählt wird nur, was einen Bestand hat. Dann **Bericht erstellen** und freigeben mit Mitarbeiternummer (kommt automatisch aus der Anmeldung), Unterschrift und PIN. Der Bericht steht als `pos_inventories/INV-…` in Firestore und lässt sich drucken. Erst ein **zweiter Schritt** („Bestand anpassen“, wieder Unterschrift und PIN) setzt den Bestand der Kasse-Artikel auf den gezählten Wert (Verkäufe seit der Zählung werden berücksichtigt) und ist nur einmal möglich. Lager-Artikel werden nur im Bericht verglichen, im Lagersystem wird nichts gebucht. **Dafür müssen die neuen Firestore-Regeln veröffentlicht werden** (Datei `firestore.rules`, Abschnitt `pos_inventories`).

## Strafen

Jede Strafe wird auf der Anzeige unterschrieben, mit dem Satz „Ich bestätige die Angaben und versuche, den Fehler in Zukunft zu vermeiden. Ich akzeptiere, dass bei Wiederholungen die Strafe höher ausfallen kann als im Katalog.“ Auch bei 100 % Rabatt (0,00 €). Der Satz wird im Verkauf mitgespeichert. Während unterschrieben wird, sieht die Kasse die Unterschrift live und bei Strafen daneben die Unterschriftsprobe der Person (Admin: aus den Unterschriftenproben, sonst die Unterschrift aus dem Ausweisantrag). Erst nach „Stimmt überein, freigeben“ geht es zum Bezahlen, das Ergebnis steht im Verkauf (`signatureCheck`). Die Anzeige zeigt dabei eine Animation mit dem Logo als Hintergrund.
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

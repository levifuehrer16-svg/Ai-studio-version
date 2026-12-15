# Lernforschung-Roadmap (`UPG-L1` bis `UPG-L10`)

> **Status:** `⬜ Offen` · **Feature-Freeze aktiv** (Start erst nach stabilem Stand & `REL-01`)
> **Leitplanken:** E-Ink (`[data-theme="eink"]`) & Quiet Scholar bleiben erstklassig erhalten · Keine Monetarisierung in diesem Plan · Bestehende `V2/`-Invarianten (202 DOM-IDs, 13 `localStorage`-Keys, bestehende IndexedDBs, `do_not_edit_paths`) bleiben zu 100 % rückwärtskompatibel.

---

## Welle 1 — Grammatik-Chat *(niedrigster Aufwand, direkter Anschluss an `UPG-G5`/`UPG-G6`)*

- **`UPG-L7` · Selbstkorrektur vor Lösung & kurzer Einstiegsblock** *(Aufwand: S–M · Anknüpfung: `V2/grammar-chapters.js`, `V2/grammar-tracker.js`)*
  - **Wenn** eine Antwort im Grammatik-Kapitel oder 2-Min.-Check beim 1. Versuch falsch ist **→ dann** zeigt die App zuerst nur einen kurzen Signalwort- oder Regel-Hinweis und lässt den Lernenden sofort selbst korrigieren; erst **wenn** auch der 2. Versuch nicht sitzt **→ dann** erscheinen Musterlösung und Ein-Satz-Regel.
  - **Wenn** eine Grammatik-Regel noch ganz neu oder kaum geübt ist **→ dann** startet sie mit einem 3–5-Aufgaben-Einstiegsblock samt DE-Kontrastregel, bevor sie gemischt im Error-Vault-Check auftaucht.

---

## Welle 2 — Wortschatz-Chat *(Fundament für ruhiges FSRS-Lernen & gemeinsame Grundformen)*

- **`UPG-L5` · Abnehmende Abrufhilfen & Tipp-Knopf** *(Aufwand: M · Anknüpfung: `V2/app.js`, `V2/daily-loop.js`)*
  - **Wenn** eine neue oder noch wackelige Vokabel abgefragt wird **→ dann** startet die App mit einem Buchstabengerüst (`r e _ u c _ a n t`); **wenn** die Erinnerung stabiler ist **→ dann** zeigt sie nur noch den Anfangsbuchstaben (optional mit Audio); **wenn** das Wort sicher sitzt **→ dann** erfolgt die freie Abfrage ohne Gerüst.
  - **Wenn** der Lernende stockt **→ dann** deckt ein dezenter Tipp-Knopf schrittweise einen Buchstaben oder die erste Silbe per Audio auf.

- **`UPG-L6` · Überlastungs-Schutz, Problemwörter & gemeinsame Grundformen** *(Aufwand: L, teilbar in S+M+M · Anknüpfung: `V2/fsrs-scheduler.js`, `V2/sweet-spot.js`, `V2/book-reader.js`)*
  - **Wenn** fällige Wiederholungen einen Schwellwert überschreiten **→ dann** drosselt die App neue Wörter automatisch (Neuwörter-Bremse) und richtet sich optional nach einem täglichen Zeitbudget.
  - **Wenn** der Lernende nach einer Pause zurückkehrt **→ dann** ordnet die App den Wiedereinstieg sanft nach der aktuellen Erinnerungswahrscheinlichkeit (`getRetrievability()`) statt mit einer abschreckenden roten Rückstau-Zahl zu starten.
  - **Wenn** ein Wort chronisch vergessen wird **→ dann** zieht die App es aus dem Dauerdrill und verankert es in Ruhe mit einem neuen Beispielsatz frisch.
  - **Wenn** gebeugte Wortformen auftreten (z. B. `ran`, `running`, unregelmäßige Formen) **→ dann** bündelt ein gemeinsames Grundformen-Modul sie unter einem Eintrag für Wortschatz und Reader.

---

## Welle 3 — Reader-Phase *(E-Ink-konform, nutzt Grundformen aus `UPG-L6` & Audio-Cache)*

- **`UPG-L4` · Vorlesen & Nachsprechen fein steuern** *(Aufwand: M · Anknüpfung: `V2/book-reader.js`, `V2/audio-engine.js`)*
  - **Wenn** der Leser „Seite vorlesen“ nutzt **→ dann** stehen Tempo `0,75×–1,50×` (0,05er-Schritte), `−1 Satz`-Sprung, eine optionale Sprechpause nach jedem Satz zum Nachsprechen und 3 Modi (*Lesen + Hören*, *reines Hörbuch*, *Still + Satz-Audio auf Doppeltipp*) bereit.
  - **Wenn** ein Satz vorgelesen wird **→ dann** hebt die App ihn scharf und E-Ink-sicher (ohne Ghosting-Fade) hervor und nutzt weiter den lokalen IndexedDB-Audio-Cache (`vocabeln_audio_cache_v1`).

- **`UPG-L1` · Auswahl-Glosse ab wiederholtem Antippen** *(Aufwand: M · Anknüpfung: `V2/book-reader.js`)*
  - **Wenn** ein Leser ein Wort im Buch zum 1. Mal antippt **→ dann** öffnet sich wie gewohnt die ruhige Direkt-Übersetzung im Buch-Modus.
  - **Wenn** derselbe Begriff (oder seine Grundform) zum 2. oder 3. Mal angetippt wird **→ dann** zeigt die App eine kleine 3-Optionen-Auswahlblase plus 1-Klick-Knopf „Direkt zeigen“, damit der Lesefluss nie blockiert.

- **`UPG-L2` · Kapitel-Abdeckung & freiwilliges 3-Min.-Aufwärmen** *(Aufwand: M · Anknüpfung: `V2/book-reader.js`, Grundformen-Modul)*
  - **Wenn** ein Kapitel importiert oder geöffnet wird **→ dann** berechnet die App lokal, wie viel Prozent der Wörter bereits bekannt sind (Zielbereich 95–98 %).
  - **Wenn** die Abdeckung unter 96 % liegt **→ dann** bietet die App vor dem Lesen ein freiwilliges 3-Minuten-Aufwärmen für die 10–15 häufigsten unbekannten Schlüsselwörter an.

- **`UPG-L3` · Freiwillige 90-Sek.-Kapitel-Brücke am Kapitelende** *(Aufwand: S–M · Anknüpfung: `V2/book-reader.js`)*
  - **Wenn** der Leser mitten im Text liest **→ dann** unterbricht die App niemals mit Quiz-Pop-ups.
  - **Wenn** der Leser das Kapitelende erreicht **→ dann** erscheint freiwillig eine ruhige 90-Sekunden-Brücke mit den 3–5 wichtigsten angetippten Wörtern im Originalsatz und einer optionalen 1–2-Satz-Verständnisfrage.

---

## Welle 4 — Gemeinsame Vernetzungs-Brücke *(Wortschatz ↔ Grammatik)*

- **`UPG-L8` · Sichere Fehler nachtesten & Grammatik-Vokabeln anrechnen** *(Aufwand: M–L · Anknüpfung: `V2/fsrs-scheduler.js`, `V2/grammar-tracker.js`)*
  - **Wenn** ein Lernender trotz hoher Sicherheit falsch liegt (sehr schnelle Antwortzeit oder eigener „Sicher“-Klick) **→ dann** plant die App automatisch gezielte Nach-Tests nach 2–3 Tagen und erneut nach 7 Tagen ein.
  - **Wenn** eine fällige Vokabel in einem Grammatik-Satz richtig genutzt wird **→ dann** hebt die App die FSRS-Stabilität dieses Wortes anteilig leicht an, damit doppelte isolierte Kartenarbeit sinkt.

---

## Geparkte Ideen *(strikt geparkt bis nach stabilem Stand · `⬜ Offen`)*

- **`UPG-L9` · Angstfreie Rückmeldung ohne Serien-Strafe**
  - **Wenn** ein Tipp genutzt wird oder ein Fehler passiert **→ dann** setzt die App keine Serie auf 0 und zeigt kein grelles Rot, sondern rahmt die Korrektur ruhig als „Gehirn-Update“ (Tipp zählt nur als *Schwer*; im E-Ink-Modus rein typografisch mit feiner Linie).

- **`UPG-L10` · Flexibles 5-von-7-Wochenziel, Könnens-Werte & stiller Puffer**
  - **Wenn** der Lernende ohne starren 7-Tage-Zwang üben will **→ dann** gilt ein wählbares 5-von-7-Tage-Wochenziel samt echten Könnens-Werten (Buch-Verständnis-%, Regel-Treffsicherheit in ruhiger `tabular-nums`-Typografie).
  - **Wenn** ein Tag pausiert wird **→ dann** springt still im Hintergrund ein automatischer Puffer ein (max. 2 Puffer-Tage, lädt sich nach 5 Lerntagen lautlos wieder auf — ohne Shop und ohne Spielgeld).

---

## Unantastbare Grenzen bei künftiger Umsetzung

1. **Feature-Freeze respektieren:** Erst nach Abschluss offener Zweitprüfungen und `REL-01` wellenweise starten.
2. **E-Ink bleibt Pflicht:** Keine weichen Ghosting-Übergänge, keine grellen Farb-Chips, klare Kontraste in `[data-theme="eink"]`.
3. **Rein additive Datenfelder:** Bestehende Speicher-Schlüssel, IndexedDB-Stores, DOM-IDs und die 135+ Unit-Tests bleiben jederzeit rückwärtskompatibel.

# Konzept & Architektur: Zeitmessung, Automatisches Umdrehen, FSRS-6 & Workflow

## Zeitmessung & dynamisches Tempo

* Die App misst pro Karte die Zeit bis zum Umdrehen und nutzt sie als ehrlichen Bewertungs-Vorschlag sowie als Status für aktiven Wortschatz.
* Statt fester Sekundengrenzen rechnet sie laufend den Median deiner letzten 5 bis 10 Karten mit, sodass sich die Grenze an deine Tagesform anpasst.
* Ein automatischer Deckel bei etwa 15 bis 20 Sekunden fängt Ablenkungen ab, und über einen kleinen Button („Zeit ignorieren“) kannst du einzelne Durchgänge manuell rausnehmen.

---

## Automatisches Umdrehen (Passiv zu Aktiv)

* Neue Vokabeln starten immer passiv (Fremdsprache auf Deutsch).
* Erst wenn eine Karte in FSRS stabil genug ist (z. B. 7 bis 14 Tage Stabilität oder 2 bis 3 saubere Wiederholungen) und du sie schnell genug abrufst, dreht die App sie automatisch auf aktiv (Deutsch auf Fremdsprache) um.
* Klappt der aktive Abruf nicht, stuft FSRS die Karte wieder zurück.

---

## FSRS-6 & Optimizer

* Vollständiges Review-Log ab Tag 1 in der IndexedDB (Zeitstempel, Bewertung, Abrufzeit, Modus), damit der Optimizer später direkt genug Daten hat.
* Getrennte Profile oder leicht angepasste Ziel-Retention für Passiv und Aktiv.
* Fuzzing (ca. ±5 % Zufallsfaktor auf Intervalle), damit sich Karten nicht an einzelnen Tagen stauen.
* Berechnung der FSRS-6-Parameter im Web Worker (z. B. alle 500 Reviews), damit die App flüssig bleibt.
* Markierung von Problem-Karten (Leeches), wenn ein Wort dauerhaft bei maximaler Schwierigkeit hängen bleibt.

---

## Grundgerüst & Workflow

* Reines Vanilla JS als PWA (offline-fähig, direkt im Browser testbar, kein ständiges Kompilieren). Capacitor bleibt als Option für spätere System-Eingriffe (z. B. Teilen-Menü oder Widgets).
* Minimalistischer E-Ink-Look ohne KI-Standard-Deko; dezente Animationen kommen erst ganz am Ende dazu.
* Ein einziges Haupt-Repo mit `PLAN.md` als Leitfaden und sauberer `.gitignore`.

---

## Visueller Kommentar-Modus (`feedback.md`-Export für schnelles UI-Tuning)

* **Aktivierung:** Per Taste `K` am Rechner oder über einen unauffälligen Dev-Button (`✎`) für Touch-Tests auf dem Handy.
* **Automatische Kontext-Erfassung beim Klick auf jedes Element:**
  * **Exakter Code-Pfad (CSS-Selektor):** z. B. `#vocab-card > .btn-reveal` oder eigenes `data-section="..."`-Attribut (statt anfälliger Pixel-Koordinaten).
  * **Sichtbarer Text im Element:** z. B. `"Lösung aufdecken"`.
  * **Aktueller App-Zustand:** Aktive Welt (`Vokabeln` | `Grammatik`), Theme (`Hell` | `Schiefer` | `E-Ink`) sowie Bildschirmgröße.
* **Speicherung & Export:** Notizen landen während des Testens lokal im `localStorage` und lassen sich per 1-Klick als direkt für KI-Agenten verwertbare `feedback.md` exportieren:
  * Beispiel-Format: `- [Vokabeln | Schiefer | #vocab-card > .btn-reveal | "Lösung aufdecken"]: Button braucht etwas mehr Kontrast und weniger Abstand nach oben.`
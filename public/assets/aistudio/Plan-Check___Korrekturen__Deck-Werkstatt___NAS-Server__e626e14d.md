# Einschätzung: Plan + 3 Ergänzungen (Stark – aber 4 wichtige Punkte vorher korrigieren!)

Der Plan ist architektonisch **richtig gut durchdacht** – und alle **3 Ergänzungen** (QR-Pairing für den schnellen Handy-Start, CSV-/Anki-Export nach 5.000er-Läufen und SSE statt Polling) sind genau die richtigen Praxis-Upgrades. Auch die portable Datei-Ablage (`/data`) statt SQLite für dein späteres NAS ist goldrichtig.

Bevor dein Agent aber loslegt, solltest du **4 konkrete Haken** nachschärfen, damit es beim Bauen und später im Alltag nicht knallt:

---

## 1. Zu groß für einen einzigen Durchlauf (In 3 Etappen schneiden!)
* **Das Problem:** Der Plan bündelt **vier große Systeme gleichzeitig** (Deck-Werkstatt UI + Multi-Provider-Router + 5.000er-Job-Queue mit SSE/Anki-Export + komplette NAS-Auth mit Google/Passkeys/QR-Pairing/Sync). Wenn eine KI so viel auf einmal baut, schleichen sich fast immer halbfertige Verbindungen oder „Alibi-Tests“ ein.
* **Die Lösung:** Klare **3-Etappen-Pflicht** mit jeweils eigener Zweitprüfung (`🟡 Umgesetzt` → `✅ Verifiziert` in `REPO_MASTERPLAN.md`):
  1. **Etappe 1:** Portabler Server-Kern (`/data`-Adapter), Modell-Router (Gemini + optional OpenRouter/DeepSeek), Deck-Werkstatt-UI + Sofort-Generator & Listen-Prüfer.
  2. **Etappe 2:** Großlisten-Job-Queue (Oxford 5000, Checkpointing, **SSE-Live-Stream**), externer Upload-Ingest & **CSV-/Anki-Export**.
  3. **Etappe 3:** NAS-Sync, **QR-/Pairing-Code** (zuerst!), Google-Login, Skript-Tokens, WebAuthn-Passkeys & Docker-Compose-Vorlage.

---

## 2. Verdächtige Modellnamen im Plan (`gemini-4-hydrogen` / `gemini-3.5-flash-lite`)
* **Das Problem:** Im Plan stehen feste Modellnamen wie `gemini-4-hydrogen` und `gemini-3.5-flash-lite`. Das klingt stark nach Editor-Codenamen oder geratenen API-IDs – wenn der Server die fest an die Google-API schickt, hagelt es sofort `404 Model not found`.
* **Die Lösung:** Modell-IDs dürfen **niemals hartkodiert** werden. Sie müssen über die Server-Konfiguration (`.env` mit sinnvollen, aktuell gültigen API-Defaults) frei anpassbar sein.

---

## 3. Handy-Alltag & FSRS-Sicherheit beim Sync
* **Login-Falle auf dem Handy:** In Abschnitt 4 steht, dass das Sitzungs-Token *„nur im Speicher (RAM) gehalten“* wird. In einer Android-WebView / PWA heißt das: **Sobald du die App schließt, bist du jedes Mal wieder ausgeloggt** und musst den QR-Code neu scannen.
  * *Fix:* Für gepairte Geräte ein sicheres, jederzeit am Server widerrufbares **Geräte-/Refresh-Token** (bzw. `HttpOnly`-Cookie) erlauben, damit dein Handy angemeldet bleibt.
* **FSRS-Überschreib-Schutz:** Wenn du morgens am Handy 20 Karten lernst und abends am PC 5 neue Vokabeln anlegst, darf „Synchronisieren“ niemals blind den älteren Stand überschreiben.
  * *Fix:* Vor jedem Überschreiben automatisch ein **lokales Sicherheits-Backup** anlegen und beim Sync möglichst **pro Wort-ID nach dem neueren `lastReview`/Zeitstempel zusammenführen** (statt „alles oder nichts“).

---

## 4. Strikte Offline-Garantie & `V2/`-Invarianten
* Deine App muss weiterhin **100 % offline und ohne laufenden Server** funktionieren (inkl. `V2/sw.js`-Cache-Pflege und unveränderter bestehender `localStorage`-Keys).
* Falls der neue Server externe Pakete (wie `@google/genai` oder WebAuthn-Hilfsbibliotheken) braucht, gehören diese sauber in den Server-Bereich – **kein Build-Step im `V2/`-Frontend**.

---

## Fertige Antwort zum Kopieren für deinen Agenten

> **Plan + die 3 Ergänzungen (QR-Pairing, CSV-/Anki-Export, SSE) sind super – bitte passe vor dem Start noch diese 4 Punkte an:**
> 1. **Kein Riesen-Wurf:** Teile die Umsetzung strikt in **3 einzeln testbare Etappen** (1. Server-Basis + Modell-Router + Deck-Werkstatt & Prüfer → 2. Großlisten-Jobs mit SSE + Ingest + CSV-/Anki-Export → 3. NAS-Sync + QR-Pairing + Auth/Passkeys + Docker). Nach jeder Etappe erst `npm test`, `node --check` und Eintrag in `REPO_MASTERPLAN.md`.
> 2. **Keine fest verdrahteten Phantasie-Modellnamen:** Ersetze `gemini-4-hydrogen` / `gemini-3.5-flash-lite` durch konfigurierbare `.env`-Variablen mit echten, aktuell gültigen API-Modell-IDs.
> 3. **Handy-freundliches Pairing & FSRS-Merge:** Ein per QR-Code gekoppeltes Handy darf nicht nach jedem App-Neustart wieder ausgeloggt sein (widerrufbares Geräte-Token statt nur RAM). Beim Sync bitte FSRS-Stände pro Wort-ID nach neuerem Zeitstempel zusammenführen und vor jedem „Vom Server laden“ automatisch ein lokales Fallback-Backup sichern.
> 4. **Offline-Invarianten:** `V2/` bleibt 100 % Vanilla JS ohne Build-Step, alle bestehenden `localStorage`-Keys bleiben unberührt und die App läuft weiterhin komplett ohne Server.
>
> Wenn das im Plan ergänzt ist, starte bitte mit **Etappe 1**.
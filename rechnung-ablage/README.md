# Rechnung-Ablage

Ein kleiner Container für das eigene NAS oder einen eigenen Server. Die App
[Rechnung](../rechnung/README.md) sichert ihre Daten von selbst dorthin, nach
jeder Änderung, sobald Netz da ist.

- **Verschlüsselt wird schon auf dem Handy.** Auf dem NAS liegen nur Dateien,
  die ohne den Wiederherstellungscode niemand lesen kann.
- **Die Daten gehen direkt vom Handy zum eigenen Server**, über keinen
  fremden Dienst.
- **Löschen geht nur am NAS selbst**, nicht über das Netz. Ein verlorenes
  Handy kann die Sicherungen also nicht vernichten.

Gebraucht werden zwei Geheimnisse:

| | Wofür | Wo es steht |
|---|---|---|
| **Zugangsschlüssel** | lässt die App auf den Server | Protokoll des Containers, `daten/zugang.txt` |
| **Wiederherstellungscode** | entschlüsselt die Daten | zeigt die App beim Einrichten, **bitte aufschreiben** |

## 1. Container starten (Synology, Container Manager)

Die Menüs heißen je nach DSM-Version etwas anders. Beschrieben ist DSM 7.2.

1. In der **File Station** unter `docker` einen Ordner `rechnung-ablage` anlegen
   und darin einen Ordner `daten`.
2. **Container Manager → Projekt → Erstellen.** Name `rechnung-ablage`, Pfad der
   eben angelegte Ordner, Quelle „compose.yml erstellen“. Den Inhalt von
   [`compose.yaml`](compose.yaml) einfügen, weiter, starten.
3. Beim Container unter **Protokoll** steht `Zugangsschlüssel für die App: …`.
   Den braucht die App gleich. Er steht auch in `daten/zugang.txt`.

Zur Probe im Heimnetz `http://<IP des NAS>:8787` öffnen. Dort muss
„Rechnung-Ablage läuft“ stehen. Die App selbst braucht aber eine
HTTPS-Adresse, das ist der nächste Schritt.

Andere Systeme (QNAP, Unraid, Raspberry Pi, eigener Server): Ordner mit
`compose.yaml` und Unterordner `daten` anlegen, dann `docker compose up -d`.
Das Image gibt es für Intel/AMD und ARM (64 Bit).

## 2. HTTPS-Adresse

Der Browser lässt nur Adressen mit `https://` und **gültigem Zertifikat** zu.
Eine reine IP-Adresse geht deshalb nicht. Welcher Weg dahin führt, ist der App
egal.

### Weg A: Synology-Adresse und Reverse Proxy

1. **Systemsteuerung → Externer Zugriff → DDNS:** Adresse wie
   `meinname.synology.me`, mit Zertifikat von Let’s Encrypt.
2. **Systemsteuerung → Anmeldeportal → Erweitert → Reverse Proxy → Erstellen:**
   - Quelle: HTTPS, `meinname.synology.me`, Port `8443`
   - Ziel: HTTP, `localhost`, Port `8787`
3. **Systemsteuerung → Sicherheit → Zertifikat → Einstellungen:** dem neuen
   Eintrag das Zertifikat von `meinname.synology.me` zuweisen.
4. Soll es auch unterwegs gehen: im Router Port `8443` an das NAS weiterleiten.
   Nur diesen, nicht die Ports der DSM-Oberfläche.

Adresse in der App: `https://meinname.synology.me:8443`

### Weg B: VPN (WireGuard u. Ä.), ohne offenen Port

Wie Weg A, aber ohne Schritt 4. Der Name muss im VPN auf die **interne** Adresse
des NAS zeigen, sonst sucht das Handy es im Internet. Dafür braucht es einen
DNS-Eintrag im eigenen Netz (z. B. Synology-Paket „DNS Server“, Pi-hole,
AdGuard Home), und im WireGuard-Profil des Handys muss dieser DNS-Server
eingetragen sein. Gesichert wird nur, solange das VPN an ist.

### Weg C: Tailscale

Tailscale auf NAS und Handy installieren und HTTPS-Zertifikate einschalten.
`tailscale serve` macht Port 8787 dann unter einer Adresse wie
`https://nas.<netz>.ts.net` erreichbar, ohne offenen Port.

### Prüfen

Die Adresse im Browser des Handys öffnen. Steht dort „Rechnung-Ablage läuft“
und meckert der Browser nicht über das Zertifikat, passt alles. Liegt das NAS
aus Sicht des Handys im lokalen Netz, kann Chrome beim ersten Mal fragen, ob
die App auf Geräte im lokalen Netzwerk zugreifen darf: **zulassen**.

## 3. App verbinden

**Einstellungen → NAS-Ablage:** Adresse und Zugangsschlüssel eintragen,
„Verbindung testen“, dann „Neu einrichten“. Den **Wiederherstellungscode
aufschreiben oder ausdrucken** und nicht nur auf dem Handy aufheben.

**Neues Handy:** dieselbe Stelle, „Neues Handy? Daten mit dem Code holen“.

Zwei Handys mit demselben Code überschreiben sich nicht: Das zweite meldet,
dass auf dem NAS ein neuerer Stand liegt, und fragt. Gleichzeitig dieselbe
Firma auf zwei Handys zu bearbeiten ist nicht vorgesehen. Verschiedene
Betriebe können sich einen Server teilen, jeder mit eigenem Code.

## Aktualisieren

- Von Hand: **Container Manager → Projekt → `rechnung-ablage` → Aktion →
  Stoppen, dann Erstellen.** `pull_policy: always` holt dabei das neueste Image.
- Von selbst: **Systemsteuerung → Aufgabenplaner → Erstellen → Geplante Aufgabe →
  Benutzerdefiniertes Skript**, Benutzer `root`, einmal pro Woche:

  ```sh
  cd /volume1/docker/rechnung-ablage && docker compose pull && docker compose up -d
  ```

  Den Pfad anpassen, falls das Volume anders heißt.

## Was liegt wo?

```
daten/zugang.txt            Zugangsschlüssel
daten/<tresor>/pdf/         je Rechnung ein verschlüsseltes PDF
daten/<tresor>/stand/       verschlüsselte Stände (alles außer PDFs)
```

Von den Ständen bleiben die neuesten 20, dazu der letzte jedes Tages (30 Tage)
und der letzte jedes Monats (12 Monate).

- **Zweite Kopie:** Den Ordner `daten` mit Hyper Backup o. Ä. zusätzlich
  sichern. Ein NAS allein ist nur eine Kopie.
- **Zugangsschlüssel wechseln** (Handy verloren): `zugang.txt` löschen,
  Container neu starten, neuen Schlüssel in der App unter „Verbindung ändern“
  eintragen.
- **Kunden endgültig gelöscht** (nach 8 Jahren)? In älteren Ständen sind die
  Angaben noch enthalten. Den Tresor-Ordner löschen, die App lädt beim nächsten
  Sichern alles neu hoch.

## Einstellungen (`environment`)

| Name | Vorgabe | |
|---|---|---|
| `ZUGANGSSCHLUESSEL` | leer | eigener Schlüssel, mindestens 16 Zeichen |
| `ERLAUBTE_HERKUNFT` | `https://flog93.github.io` | von welcher Adresse die App läuft |
| `MAX_MB` | `50` | größte einzelne Datei |

## Entwicklung

Ein Skript ohne Pakete: `server.mjs`. `npm run test:rechnung-ablage` prüft
Server und App-Seite (`rechnung/js/nas.js`) zusammen. Das Image baut
`.github/workflows/rechnung-ablage.yml` nach `ghcr.io/flog93/rechnung-ablage`.

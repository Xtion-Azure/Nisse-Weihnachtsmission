# Nisse – Die geheime Weihnachtsmission

Ein 3D-Abenteuer im Browser für internetfähige Smart-TVs, gesteuert mit dem **Google Stadia Controller** über Bluetooth.
Du bist Nisse, ein 12 cm großer Weihnachtswichtel, und lebst vom 28. November bis zum 27. Dezember heimlich bei einer Familie.

## Spielinhalt

- **Familienhaus bei Nacht** (zwei Etagen):
  - schleichen, verstecken, klettern, Taschenlampe, Gegenstände tragen;
  - Wichtel-Nebel als Notausgang;
  - eine vierköpfige Familie mit KI (Mama, Papa, Tochter, Sohn), die Geräusche und Licht bemerkt.
- **24 Wichtelstreiche plus Story-Tage:**
  - jeden Morgen eine Zwischensequenz, in der die Familie reagiert;
  - ein Foto für das Album;
  - bis zu 3 Sterne pro Tag.
- **Papierflieger-Flüge:**
  - über Weihnachtsdorf, Winterlandschaft, Fluss, Wald und Stadt;
  - Ringkurse, Wunschzettel einsammeln;
  - Wind und Strömungsabriss, einfacher und realistischer Flugmodus.
- **Weihnachtsdorf** mit Weihnachtsmann, Werkstatt, Packhalle, Rentierstall, Wichtelpost und Upgrade-Laden.
- **Wichtelhaus:**
  - Werkbank zum Basteln;
  - Minispiele: Geschenke einpacken, Rentiere füttern, Takt-Spiele.
- **Finale am 24.12.:** Schlittenflug über die Stadt mit Geschenkauslieferung, danach Abschied und Abspann.
- **Übergreifend:**
  - 3 Schwierigkeitsgrade, Erfolge, Fotoalbum, Kalender;
  - Speicherstände im Browser (IndexedDB);
  - die komplette Oberfläche ist auf Deutsch.

## Am Fernseher spielen

### 1. Stadia Controller mit dem Fernseher koppeln

Der Controller braucht den **Bluetooth-Modus**. Google hat ihn 2023 per Firmware-Update freigeschaltet. Das Update-Werkzeug von Google (`stadia.google.com/controller`) war nur bis Ende 2025 verfügbar: Ein Controller, der das Update nicht erhalten hat, funktioniert nur per USB-Kabel.

1. Den Controller ausschalten.
2. **Stadia-Taste + Y** etwa 2 Sekunden gedrückt halten, bis die Leuchte orange blinkt.
3. Am Fernseher unter *Einstellungen → Verbindungen/Bluetooth → Gerät hinzufügen* den Eintrag „Stadia…“ wählen.

### 2. Spiel öffnen

Öffne die Spiel-Adresse im Browser des Fernsehers. Getestet ist das Spiel für Chromium-Browser:

| Fernseher | Browser |
|---|---|
| Samsung Tizen | Internet |
| LG webOS | Webbrowser |
| Android/Google TV | z. B. Chrome, TV Bro |

Dann den Controller einmal bewegen oder eine Taste drücken. Ab diesem Moment meldet der Browser das Gamepad.

- **Controller nicht erkannt oder Tasten falsch?** Unter *Einstellungen → Steuerung → Controller-Assistent* führt dich das Spiel Taste für Taste durch die Belegung. Die Zuordnung wird gespeichert.
- **Prüfen, was ankommt:** Unter *Einstellungen → Steuerung → Controller-Test* siehst du alle Tasten und Achsen live.
- **Ohne Gamepad:** Die Menüs lassen sich auch mit der TV-Fernbedienung (Pfeile, OK, Zurück) bedienen.

### 3. Grafik

Auf Fernsehern wählt das Spiel automatisch das Profil **Kompatibel**. Unter *Einstellungen → Grafik* stehen außerdem bereit:

- die Profile *Standard*, *Hoch* und *Ultra*;
- dynamische Auflösung;
- Helligkeit, Sichtfeld und Schriftgröße;
- ein **Benchmark**, der ein passendes Profil empfiehlt.

## Hosting

Das Spiel besteht nur aus statischen Dateien im Ordner `dist/` (~1 MB). Es braucht keinen Server-Code.

- **GitHub Pages / Netlify / beliebiger Webspace:** den Inhalt von `dist/` hochladen. Alle Pfade sind relativ.
- **Im Heimnetz vom PC aus:** `npm install`, dann `npm run build` und `npx vite preview --host --port 4173`. Am Fernseher anschließend `http://<IP-des-PCs>:4173` öffnen.
- **Wichtig:**
  - Manche Browser geben Gamepads nur auf sicheren Seiten (`https://`) oder auf `localhost` frei. GitHub Pages und Netlify liefern automatisch HTTPS.
  - In eingebetteten Seiten (iframes, etwa Vorschau-Fenstern) blockieren Browser die Gamepad-Schnittstelle oft. Das Spiel deshalb immer als eigene Seite öffnen.

## Steuerung (Stadia Controller)

| Taste | Im Haus | Im Flug |
|---|---|---|
| Linker Stick | laufen | Nicken / Rollen |
| Rechter Stick | Kamera | Kamera |
| A | springen | Boost |
| B | kriechen | – |
| X | benutzen / aufheben | landen |
| Y | ablegen | Lampe |
| L1 / R1 | Taschenlampe / Wichtel-Nebel | Seitenruder links / rechts |
| L2 / R2 | schleichen / rennen | bremsen / Gas |
| ▲ (Steuerkreuz) | Inventar | – |
| ◀ ▶ (Steuerkreuz) | – | Geschenk wählen (Schlittenflug) |
| ⋯ (Optionen) | Karte | – |
| ☰ (Menü) | Pause | Pause |
| R3 | Ich-Perspektive | – |

Alle Tasten lassen sich unter *Einstellungen → Steuerung → Tastenbelegung* ändern. Tastatur und Maus funktionieren am PC ebenfalls (WASD, Leertaste, E, Esc …).

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver
npm run typecheck  # TypeScript prüfen
npm run build      # Ausgabe nach dist/
npm test           # Rauchtest mit Playwright (STEPS=house,morning,flight,village)
```

Die Technik:

- **Grundlage:** TypeScript, Vite, Three.js (WebGL 2), cannon-es (Physik) und Web Audio.
- **Assets:** Alle Modelle, Texturen und Klänge werden im Code erzeugt, es gibt keine externen Asset-Dateien.

So ist der Code aufgebaut:

```
src/engine      Renderer, Eingabe, Audio, Physik
src/world       Familienhaus, Winterlandschaft, Stadt, Weihnachtsdorf
src/characters  Nisse, Familie (KI), Weihnachtsmann, Rentiere
src/gameplay    Spielerfigur
src/missions    Tagesaufträge (datengetrieben) und Auswertung
src/modes       Haus, Flug, Dorf
src/ui          Menüs, Bildschirmtastatur, Minispiele
src/savegame    Speicherstände
```

## Ehrliche Grenzen

- **Grafik:** Fernseh-Browser haben schwache Grafikchips und kein WebGPU. Das Spiel nutzt daher WebGL 2 mit physikalisch basierten Materialien, Schatten, Bloom und Tiefenunschärfe, aber kein fotorealistisches Raytracing.
- **Figuren und Umgebung** sind prozedural erzeugt: stimmungsvoll, aber nicht auf dem Niveau einer großen Studioproduktion.
- **Gamepad-Belegung:** Wie ein Gamepad gemeldet wird, unterscheidet sich je nach TV-Hersteller und Firmware. Wenn die automatische Erkennung danebenliegt, hilft der Controller-Assistent.

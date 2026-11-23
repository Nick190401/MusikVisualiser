# Musik-Visualizer

Ein Musik-Visualizer im Browser, der sich in fast jedem Detail anpassen lässt und das Ergebnis
als Video exportiert, z. B. für YouTube, Shorts, Reels oder TikTok. Alles läuft lokal im
Browser: Audio, Bilder und Videos verlassen den Rechner nicht.

## Schnellstart

```bash
npm install
npm run dev        # Entwicklung auf http://127.0.0.1:5173
npm run build      # Typprüfung + Produktions-Build nach dist/
npm run preview    # Produktions-Build lokal ansehen
npm test           # Unit-Tests
```

Empfohlen ist **Chrome oder Edge** (Desktop). Dort funktionieren alle Funktionen, auch
System-Audio und das direkte Speichern großer Videos auf die Festplatte.

## Funktionen

**Audioquellen**
- Audiodateien (MP3, WAV, OGG, FLAC, M4A, AAC …), auch mehrere als Wiedergabeliste; per
  Dateiauswahl oder Drag-and-drop
- Mikrofon bzw. jedes Eingabegerät (z. B. ein virtuelles Audiokabel)
- System-Audio: Ton eines Tabs oder des ganzen Systems teilen (Chrome/Edge)

**Ebenen** – beliebig kombinierbar (bis zu 12), jede mit eigener Deckkraft, eigenem
Mischmodus, Position, Größe, Drehung, Beat- und Bass-Puls sowie Animation (Eigendrehung,
Kreisbahn, Schweben). „Über allen Effekten“ hält Titel und Logos frei von Spiegelung,
Spuren, Glühen und Filtern.
- Spektrum-Balken (Anzahl, Ausrichtung, Spiegelung, Spitzen, Frequenzbereich …)
- Kreis-Spektrum (Balken, Linie, Fläche oder Punkte; Rotation, Bass-Puls)
- Wellenform (Linie, gespiegelte Fläche oder Kreis; stabilisiert wie ein Oszilloskop)
- Partikel (Schweben, Aufsteigen, Explosion, Sternenflug; Kreis, Quadrat, Dreieck,
  Sechseck oder Stern, auf Wunsch drehend)
- Beat-Ringe (Kreis oder Vieleck, bei jedem Beat oder im festen Takt)
- Geometrie: Kreise, Vielecke, Sterne, Blüten oder Superformel-Formen, einzeln oder als
  Kreis, Spirale, Raster oder Tunnel angeordnet. Jede Figur kann ihr eigenes Frequenzband
  bekommen und darauf mit Größe, Abstand, Drehung oder Helligkeit reagieren; dazu Drehung,
  Versatz (Wirbel), eine laufende Welle und „Morphen“.
- 3D-Körper als Drahtgitter: Tetraeder, Würfel, Oktaeder, Dodekaeder, Ikosaeder,
  Geodäten-Kugel, Torus und Hyperwürfel (4D) – Drehung je Achse, Perspektive,
  geschachtelte Kopien, Verformung durchs Spektrum, Beat-Explosion
- Kurven: Lissajous-Figur, Spirograph, Rosenkurve, Harmonograph – mit fließendem
  Formwandel und Linien, die mit dem Ton vibrieren
- Landschaft aus dem Spektrum-Verlauf: Kammlinien oder perspektivische Gitter-Landschaft
- Text, z. B. der Songtitel über den Platzhalter `{titel}`
- Bild / Logo (z. B. Cover-Art: rund, abgerundet oder als Etikett einer drehenden
  Schallplatte, mit Schatten, Schein und Bass-Puls)

Farben: einfarbig, Verlauf oder Regenbogen, jeweils mit Farbrotation, dazu fertige
Farbpaletten mit einem Klick. Jede Ebene lässt sich duplizieren, umsortieren, ausblenden,
zurücksetzen oder per „Zufällig“ neu würfeln. Neue Ebenen kommen aus einer Auswahl mit
Kategorien und Kurzbeschreibung.

**Szene**
- Hintergrund: Farbe, Verlauf, Bild (mit Weichzeichner und Beat-Zoom) oder animiert –
  Nebel, Polarlicht, Plasma und Wellen, mit Tempo, Detail, Leuchtkraft und Bass-Reaktion
- Nachleuchten mit Sog und Drall, Symmetrie (Kaleidoskop mit 2–16 Segmenten, gespiegelt,
  ausrichtbar, mit drehendem Bild darunter), Glühen, Vignette
- Filter-Looks mit einem Klick (Film, Retro-TV, Schwarzweiß, Traum, Poster, 8-Bit, Glitch)
  oder einzeln: Sättigung, Kontrast, Helligkeit, Farbton und Farbwandel; Filmkorn,
  Bildzeilen, Röhrenwölbung, Verpixeln, Farbstufen; Farbsaum und Wabern
- Beat-Effekte: Wackeln, Blitz (höchstens drei pro Sekunde), Zoom-Schub, RGB-Versatz und
  Glitch. Bei „Bewegung reduzieren“ im System sind sie in der Vorschau aus.

Animierte Hintergründe und Filter laufen über WebGL 2. Ohne WebGL erscheint ein einfacher
Verlauf und die Filter wirken nicht; alles andere funktioniert weiter.

**Bedienung**: „Wichtiges“ zeigt pro Ebene und Szene nur die zentralen Regler, „Alle
Optionen“ alles. Jeder geänderte Regler hat einen eigenen Zurücksetzen-Knopf, Paletten,
Looks und Zufallswerte lassen sich rückgängig machen.

**Audio-Analyse**: Verstärkung, Dynamikbereich, Höhenanhebung, Frequenzauflösung,
Glättung, Anstieg/Abfall und Beat-Schwelle – mit Live-Pegelanzeige zum Einstellen.

**Presets**: 23 Vorlagen mit Vorschaubild, eigene Presets im Browser speichern, als
JSON-Datei exportieren und importieren. Bilder sind nicht Teil von Presets.

**Spotify Canvas** (Tab „Canvas“)
- Cover wählen oder ins Fenster ziehen, während der Tab offen ist. Die Farben werden
  automatisch aus dem Cover gelesen.
- Fünf Hochformat-Vorlagen rund ums Cover: Cover im Licht, Schallplatte, Polarlicht,
  Kaleidoskop, Röhrenfernseher. Danach ist alles wie gewohnt anpassbar.
- Export als 9:16-MP4 (H.264, 30 fps, ohne Ton), 3–8 Sekunden, in 594 × 1056 (Spotifys
  Hilfe nennt 720–1080 px Höhe) oder 1080 × 1920. Ob Spotify die größere Variante annimmt,
  zeigt nur der Upload.
- Nahtlose Schleife: Das Ende blendet in eine exakte Wiederholung der Momente vor dem
  Start über. Drehungen machen dafür ganze Umdrehungen pro Durchlauf.
- Ohne geöffneten Song folgt die Bewegung einem gleichmäßigen Takt (120 BPM).
- Gestrichelte Linien in der Vorschau zeigen, wo sehr lange Handys den Rand abschneiden.

**Video-Export**
- Bildformate 16:9, 9:16, 1:1, 4:5, 21:9 oder Fenstergröße; die Vorschau zeigt den
  gewählten Ausschnitt.
- 720p bis 4K, 24 bis 60 fps, fünf Qualitätsstufen, MP4 (H.264/AAC) oder WebM (VP9/Opus)
- Zeitraum, Ein- und Ausblenden, Ton ein/aus
- Das Video wird **Bild für Bild offline berechnet** und mit WebCodecs kodiert. Es ist
  dadurch ruckelfrei und bildgenau, unabhängig davon, wie schnell der Rechner ist. Live-Vorschau
  und Export nutzen dieselbe Analyse, das Ergebnis sieht also aus wie die Vorschau.
- Chrome/Edge schreiben direkt in die gewählte Datei. Ohne diese Möglichkeit entsteht das
  Video im Arbeitsspeicher und ist auf etwa 1 GB begrenzt.
- Export funktioniert mit Audiodateien bis 30 Minuten (nicht mit Mikrofon oder System-Audio).

## Tastenkürzel

| Taste | Aktion |
| --- | --- |
| Leertaste | Abspielen / Pause |
| ← / → | 5 Sekunden zurück / vor |
| N / Umschalt+N | Nächstes / vorheriges Preset |
| E | Video exportieren |
| F | Vollbild |
| H | Oberfläche aus- und einblenden |
| P | Einstellungen aus- und einblenden |

## Aufbau

```
src/
  audio/    Audioquellen (engine), FFT und Analyse, Beat-Erkennung
  layers/   Ebenen-Typen; jeder Typ = Parameter-Schema + Zeichenfunktion
  render/   Render-Pipeline (Hintergrund, Ebenen, Nachleuchten, Glühen, Effekte) und
            WebGL-Stufe für animierte Hintergründe und Filter
  scene/    Szene, Presets, Speicherung, Validierung
  export/   Export-Einstellungen und Offline-Encoder (mediabunny, lazy geladen)
  params/   Parameter-Schemas, Validierung, Zufallswerte
  ui/       Oberfläche (ohne Framework)
```

Jeder einstellbare Wert ist genau einmal in einem Schema beschrieben. Daraus entstehen die
Regler, die Zufallswerte und die Prüfung importierter Presets. Eine neue Ebene braucht nur
eine Datei in `src/layers/` mit Schema und `draw()`-Funktion plus einen Eintrag in
`src/layers/registry.ts`.

## Sicherheit und Datenschutz

- Keine Server-Kommunikation; Dateien werden nur lokal gelesen.
- Importierte Presets und gespeicherte Daten werden streng gegen die Schemas geprüft
  (unbekannte Felder und Ebenen werden verworfen, Zahlen begrenzt, Farben/Texte bereinigt,
  Dateigröße begrenzt). Texte werden nur auf das Canvas gezeichnet, nie als HTML eingefügt.
- Der Produktions-Build setzt eine strikte Content-Security-Policy (inkl. Trusted Types).
  Beim Hosting zusätzlich als HTTP-Header empfehlenswert: `Content-Security-Policy:
  frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- Mikrofon und System-Audio funktionieren nur über HTTPS oder `localhost` und werden nie
  über die Lautsprecher ausgegeben (keine Rückkopplung).

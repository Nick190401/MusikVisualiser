# Musik-Visualizer

Ein Musik-Visualizer im Browser, der sich in fast jedem Detail anpassen lässt und das Ergebnis
als Video exportiert, z. B. für YouTube, Shorts, Reels oder TikTok. Alles läuft lokal im
Browser: Audio, Bilder und Videos verlassen den Rechner nicht.

## Schnellstart

```bash
npm install
npm run fetch-model # einmalig: Modelle für Songtext- und Objekterkennung (ca. 165 MB) nach public/models
npm run dev        # Entwicklung auf http://127.0.0.1:5173
npm run build      # Typprüfung + Produktions-Build nach dist/
npm run preview    # Produktions-Build lokal ansehen
npm test           # Unit-Tests
```

Empfohlen ist **Chrome oder Edge** (Desktop). Dort funktionieren alle Funktionen, auch
System-Audio und das direkte Speichern großer Videos auf die Festplatte.

## Bedienung

Die Oberfläche führt in vier Schritten zum Ergebnis. Die Vorschau ist immer zu sehen, und
jeder Schritt lässt sich oben jederzeit anwählen.

1. **Start**: Was soll entstehen? Musikvideo (16:9), Hochkant-Clip (9:16), Spotify Canvas
   oder Live-Visuals. Dazu die Quelle: ein Song (auch per Drag-and-drop, mehrere werden eine
   Wiedergabeliste), beim Canvas das Cover, live Mikrofon oder System-Audio. Ohne Quelle
   läuft die Vorschau zu einem Beispiel-Takt.
2. **Look**: fertige Looks mit Vorschaubild im Format des Ziels, beim Canvas zuerst die
   Vorlagen rund ums Cover. Dazu „Überrasch mich“ und eigene Looks zum Speichern und Teilen.
3. **Anpassen**: Farben (auch aus dem Bild), Hintergrund, Stil, Reaktion auf die Musik,
   Leuchten, Songtitel, Songtext und ein Bild in der Mitte. „Alle Einstellungen“ öffnet jeden
   Regler: Ebenen, Szene und Audio-Analyse.
4. **Export** bzw. **Live**: Video in drei Qualitätsstufen (einzeln unter „Mehr Optionen“),
   ganzer Song oder Ausschnitt; Canvas mit Länge und Startstelle; Live startet das Vollbild.

↶ und ↷ oben nehmen jede Änderung an der Szene zurück oder holen sie wieder, auch einen
Look-Wechsel. „?“ zeigt eine Kurzanleitung und alle Tastenkürzel. Am Handy steht die
Vorschau oben und der Schritt darunter.

**Vorschau im Gerät**: Die Vorschau zeigt das Ergebnis dort, wo es später läuft: ein
Musikvideo auf einer Videoseite am Monitor (andere Formate mit Balken wie im echten Player),
einen Hochkant-Clip im Handy mit Kurzvideo-App, einen Spotify Canvas im Handy mit
„Wird gespielt“-Ansicht; lange Handys schneiden den Canvas dabei seitlich ab wie in echt.
Songtitel und Künstler kommen aus dem Dateinamen („Künstler - Titel“), das Bild aus dem
Cover. Die Bedienelemente sind nur angedeutet, ohne Logos, und die verdeckten Bereiche sind
Näherungen. „Vorschau“ oben rechts auf der Bühne wählt ein anderes Gerät oder „Nur Bild“. Im
Vollbild, bei ausgeblendeter Bedienung und auf schmalen Bildschirmen gibt es kein Gerät; im
Video ist es nie zu sehen.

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
- Songtext, der zur Stelle im Song mitläuft (siehe unten)
- Bild / Logo (z. B. Cover-Art: rund, abgerundet oder als Etikett einer drehenden
  Schallplatte, mit Schatten, Schein und Bass-Puls)

Farben: einfarbig, Verlauf oder Regenbogen, jeweils mit Farbrotation, dazu fertige
Farbpaletten mit einem Klick. Jede Ebene lässt sich duplizieren, umsortieren, ausblenden,
zurücksetzen oder per „Zufällig“ neu würfeln. Neue Ebenen kommen aus einer Auswahl mit
Kategorien und Kurzbeschreibung.

**Szene**
- Hintergrund: Farbe, Verlauf, Bild (mit Weichzeichner und Beat-Zoom) oder animiert –
  Nebel, Polarlicht, Plasma und Wellen, mit Tempo, Detail, Leuchtkraft und Bass-Reaktion
- Objekt-Licht für Bild-Hintergründe (siehe unten)
- Nachleuchten mit Sog und Drall, Symmetrie (Kaleidoskop mit 2–16 Segmenten, gespiegelt,
  ausrichtbar, mit drehendem Bild darunter), Glühen, Vignette
- Filter-Looks mit einem Klick (Film, Retro-TV, Schwarzweiß, Traum, Poster, 8-Bit, Glitch)
  oder einzeln: Sättigung, Kontrast, Helligkeit, Farbton und Farbwandel; Filmkorn,
  Bildzeilen, Röhrenwölbung, Verpixeln, Farbstufen; Farbsaum und Wabern
- Beat-Effekte: Wackeln, Blitz (höchstens drei pro Sekunde), Zoom-Schub, RGB-Versatz und
  Glitch. Bei „Bewegung reduzieren“ im System sind sie in der Vorschau aus.

Animierte Hintergründe und Filter laufen über WebGL 2. Ohne WebGL erscheint ein einfacher
Verlauf und die Filter wirken nicht; alles andere funktioniert weiter.

**Alle Einstellungen**: „Wichtiges“ zeigt pro Ebene und Szene nur die zentralen Regler,
„Alle Optionen“ alles. Jeder geänderte Regler hat einen eigenen Zurücksetzen-Knopf.

**Audio-Analyse**: Verstärkung, Dynamikbereich, Höhenanhebung, Frequenzauflösung,
Glättung, Anstieg/Abfall und Beat-Schwelle – mit Live-Pegelanzeige zum Einstellen.

**Looks**: 24 Vorlagen mit Vorschaubild, eigene Looks im Browser speichern, als
JSON-Datei exportieren und importieren. Bilder sind nicht Teil von Looks.

**Spotify Canvas** (Ziel „Spotify Canvas“)
- Cover wählen oder ins Fenster ziehen. Die Farben werden automatisch aus dem Cover
  gelesen.
- Fünf Hochformat-Vorlagen rund ums Cover: Cover im Licht, Schallplatte, Polarlicht,
  Kaleidoskop, Röhrenfernseher. Danach ist alles wie gewohnt anpassbar.
- Export als 9:16-MP4 (H.264, 30 fps, ohne Ton), 3–8 Sekunden, in 594 × 1056 (Spotifys
  Hilfe nennt 720–1080 px Höhe) oder 1080 × 1920. Ob Spotify die größere Variante annimmt,
  zeigt nur der Upload.
- Nahtlose Schleife: Das Ende blendet in eine exakte Wiederholung der Momente vor dem
  Start über. Drehungen machen dafür ganze Umdrehungen pro Durchlauf.
- Der Canvas reagiert nicht auf Musik, denn Spotify spielt ihn unabhängig vom Song in
  Schleife: Alles bewegt sich gleichmäßig für sich, auch in der Vorschau. Ein geöffneter Song
  dient nur zum Mithören.
- Die Vorschau zeigt, wo sehr lange Handys den Rand abschneiden.

**Songtext** (Schritt „Anpassen“: „Songtext einblenden“, oder Ebene „Songtext“)
- Text einfügen, „Automatisch synchronisieren“ antippen: Ein Spracherkennungsmodell
  (Whisper base) hört den Song auf diesem Gerät an und ordnet jeder Zeile und jedem Wort
  seine Zeit zu.
  Der Song verlässt den Browser dabei nicht; die Erkennung läuft im Hintergrund auf der CPU
  (auf einem schnellen Rechner etwa eine Minute für einen 3-Minuten-Song).
- Die Sprache wird aus dem Text erkannt (Deutsch, Englisch, Spanisch, Französisch,
  Italienisch, Niederländisch, Portugiesisch, Türkisch, Polnisch) oder ausgewählt.
- Alles in eckigen Klammern wird weggelassen, ob ganze Zeile („[Refrain]“) oder mitten in
  der Zeile („[Backing: yeah]“). „(2x)“ oder „[2x]“ am Zeilenende wiederholt eine Zeile.
  Wiederholte Refrains am besten ausschreiben.
- Darstellung: Karaoke (aktuelle Zeile), Zwei Zeilen oder Rollen, jeweils mit mitlaufender
  Füllung, die Wort für Wort dem Gesang folgt. Gilt in Vorschau und Export.
- Songs, die vor der wortgenauen Füllung synchronisiert wurden, und LRC-Dateien haben nur
  Zeiten pro Zeile; dort füllt sich die Zeile gleichmäßig. Einmal neu synchronisieren holt
  die Wortzeiten nach. LRC-Dateien werden weiterhin mit Zeiten pro Zeile gespeichert.
- Nachjustieren: einzelne Zeilen auf die Abspielposition setzen, alle Zeilen verschieben,
  LRC-Dateien laden und speichern. Texte mit LRC-Zeiten werden direkt übernommen.
- Songtexte werden pro Titel im Browser gespeichert und beim nächsten Öffnen des Titels
  wieder angezeigt.
- Genauigkeit: In zwei Tests mit gesprochenem Text über Musik (zwei Stimmen, zwei
  Sprechtempi) lagen 88 bis 97 % der Wortanfänge höchstens 0,2 s neben der richtigen Stelle,
  und die Füllung stand in rund drei Viertel der Zeit genau auf dem gesprochenen Wort (vorher,
  mit gleichmäßiger Füllung der Zeile, in weniger als einem Viertel). Das Modell meldet
  Wörter rund 0,2 s zu spät; das wird ausgeglichen. Echter Gesang über lauter Musik ist
  schwieriger; dann helfen die Korrekturknöpfe.

**Objekt-Licht** (Schritt „Anpassen“ mit Hintergrund „Eigenes Bild“, oder Look „KI-Objektlicht“)
- Eine KI (DETR, panoptische Segmentierung) findet im Hintergrundbild Personen, Tiere,
  Autos und weitere Dinge sowie Flächen wie Himmel, Bäume, Straße oder Wände. Das läuft
  auf diesem Gerät; das Bild verlässt den Browser nicht. Ein Bild braucht einige Sekunden.
- Die gefundenen Objekte leuchten mit der Musik auf: reihum oder zufällig im Takt, alle im
  Takt, nach Klang (große Objekte folgen dem Bass, kleine den Höhen) oder alle mit dem Bass,
  den Mitten oder den Höhen. „Wandern“ reicht das Licht ohne Musik in einstellbarem Tempo
  von Objekt zu Objekt weiter, etwa für einen Spotify Canvas.
- Vier Stile: Strahlen (das Objekt kommt aus der Abdunklung zurück, hellt auf und bekommt
  einen Lichthof), Neon (eine leuchtende Linie zieht den Umriss nach und bleibt zwischen den
  Beats schwach an), Färben (das Objekt nimmt die Lichtfarbe an) und Springen (Dinge springen
  kurz nach vorn, mit weichem Schatten; Flächen strahlen). Lichtfarbe aus dem Bild (jedes
  Objekt in seiner eigenen Farbe), eine eigene Farbe oder Regenbogen.
- Einstellbar: Aufhellen, Lichthof, Nachglühen, Linienstärke, Sprung, nur Dinge oder nur
  Flächen, höchstens wie viele Objekte (die größten zuerst). Große Flächen leuchten
  gedämpft, damit nicht das ganze Bild blitzt; wo zwei Objekte aneinanderstoßen, zieht nur
  eines die Neon-Linie (Dinge vor Flächen). Bei „Bewegung reduzieren“ leuchtet in der
  Vorschau nichts.
- Unter „Alle Einstellungen“ → „Szene“ listet „Welche Objekte leuchten“ jedes gefundene
  Objekt mit Vorschaubild: einzeln an- oder abwählen, eine eigene Reaktion (jeder Beat, Bass,
  Mitten, Höhen) und eine eigene Farbe geben. Zeigt man auf ein Objekt, wird es in der
  Vorschau markiert (nie im Video).
- Die Analyse und die Auswahl gelten nur bis zum Neuladen der Seite, wie das Bild selbst; der
  Rückgängig-Verlauf erfasst die Auswahl nicht.

**Video-Export**
- Das Ziel legt das Format fest (16:9 oder 9:16); unter „Mehr Optionen“ gibt es auch 1:1,
  4:5, 21:9 und Fenstergröße. Die Vorschau zeigt den gewählten Ausschnitt.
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
| N / Umschalt+N | Nächster / vorheriger Look |
| Strg+Z / Strg+Umschalt+Z (oder Strg+Y) | Rückgängig / Wiederholen (Mac: ⌘) |
| E | Zum Export |
| F | Vollbild |
| H | Bedienung aus- und einblenden |
| Esc | Vollbild beenden, ausgeblendete Bedienung zurückholen |
| P | Schritte aus- und einblenden |

Die Kürzel ruhen, solange ein Dialog offen ist oder ein Video entsteht.

## Aufbau

```
src/
  audio/    Audioquellen (engine), FFT und Analyse, Beat-Erkennung
  layers/   Ebenen-Typen; jeder Typ = Parameter-Schema + Zeichenfunktion
  render/   Render-Pipeline (Hintergrund, Ebenen, Nachleuchten, Glühen, Effekte) und
            WebGL-Stufe für animierte Hintergründe und Filter
  scene/    Szene, Presets, Speicherung, Validierung
  lyrics/   Songtext: Zerlegen, LRC, Zeit-Abgleich, Erkennung im Web Worker
  objects/  Objekt-Licht: Objekterkennung im Web Worker, Masken, Licht im Takt
  ml/       Gemeinsame Modell-Laufzeit und Worker-Start für beide Erkennungen
  export/   Export-Einstellungen und Offline-Encoder (mediabunny, lazy geladen)
  params/   Parameter-Schemas, Validierung, Zufallswerte
  ui/       Oberfläche (ohne Framework); ui/studio/ enthält die vier Schritte, die
            Schrittleiste mit Rückgängig-Verlauf und die Wiedergabeleiste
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
- Songtext- und Objekterkennung laden Modelle (`public/models`, per SHA-256 geprüft) und
  ONNX-Laufzeit von der eigenen Seite, nie von einem fremden Server. Die Worker starten nur
  über eine Trusted-Types-Regel, die genau die gebündelten Worker-Dateien zulässt.
- Die Modelle sind nicht im Repository: Ohne `npm run fetch-model` vor `npm run build`
  fehlen sie im Build, und die App sagt das beim Synchronisieren bzw. im Objekt-Licht. Mit
  Modellen ist `dist/` rund 180 MB groß; geladen wird ein Modell erst, wenn man die
  Funktion nutzt. Setzt das Hosting eine Content-Security-Policy als HTTP-Header, brauchen
  die Worker `script-src 'self' 'wasm-unsafe-eval'`.
- Modelle: Whisper base (MIT) für Songtexte, DETR ResNet-50 panoptic von Facebook AI
  (Apache-2.0) für Objekte, als ONNX von Hugging Face (Xenova / onnx-community).
- Hosting ohne Backend: `dist/` ist rein statisch. Falsche Dateitypen des Servers (z. B.
  `.wasm` oder `.mjs` als `text/plain`, wie beim Hostinger-CDN) stören nicht; für
  Apache/LiteSpeed liegt trotzdem eine `.htaccess` mit den richtigen Typen bei.

# Darts Zähler

Web-App zum Mitzählen beim Darts mit Freunden, ohne Konto, Werbung oder Build-Schritt.

- **Spielarten:** X01 (101 bis 1001, Single/Double/Master In, Single/Double/Master Out), Cricket (Standard, Cut-Throat), Rund um die Uhr
- **1 bis 8 Spieler**, Legs und Sätze, wechselnder Anwurf
- **Eingabe:** Dartscheibe antippen, Tasten oder Summe der Aufnahme (Summe nur X01)
- **Hilfen:** Checkout-Wege, unbegrenztes Rückgängig, Sprachansage, Bildschirm bleibt an
- **Letzte Aufnahmen** des Legs direkt beim Spieler, Tasten für „Überworfen“ und „Restliche Darts daneben“
- **Statistik und Verlauf**, gespeichert nur im Browser des Geräts

## Starten

`python3 -m http.server -d Darts 8000`, dann `http://localhost:8000` öffnen.

Liegt der Ordner auf einem HTTPS-Server (z. B. GitHub Pages), lässt sich die App in Chrome über
„Zum Startbildschirm hinzufügen“ installieren und läuft danach auch offline.

## Aufbau

- `game.js`: Spielregeln und Checkout-Berechnung, ohne Oberfläche
- `app.js`, `style.css`, `index.html`: Oberfläche
- `sw.js`, `manifest.webmanifest`: Offline-Betrieb und Installation
- `game.test.js`: Tests, Start mit `node --test Darts/game.test.js`

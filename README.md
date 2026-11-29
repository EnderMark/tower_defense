# GRIDFALL — Bunker Sci-Fi Tower Defense

Webapp 2D giocabile (ibrido **Tower Defense + Gestionale di sopravvivenza** in stile *Dungeon Keeper*) sviluppata in **TypeScript + HTML5 Canvas 2D + Web Audio API**, senza asset esterni.

- **Gioca online (GitHub Pages):** https://endermark.github.io/tower_defense/
- **Scarica APK Android:** https://endermark.github.io/tower_defense/gridfall.apk

## Sviluppo locale

```bash
npm install
npm run dev
```

## Build produzione

```bash
npm run build
```

## Esportazione APK Android

Il progetto include il wrapper nativo Android WebView in `android/` (fullscreen landscape, punta alla webapp su GitHub Pages) e lo script di build automatico:

```bash
npm run build:apk
```

Genera e firma l'APK installabile in `public/gridfall.apk` (usando `ANDROID_HOME` / Android SDK build-tools 35).
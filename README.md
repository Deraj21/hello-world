# Protein Tracker

A minimal single-page app to log food and track daily protein intake.

## Setup

1. Get a free API key from [api-ninjas.com](https://api-ninjas.com/api/nutrition)
2. Open the app — it will prompt you for your key on first launch
3. Your key and log are stored in your browser's localStorage only

## Deploy

Enable GitHub Pages on this repo (Settings → Pages → Source: main branch, root `/`).

The app will be available at `https://<your-username>.github.io/hello-world/`.

Add it to your phone's home screen from Safari/Chrome for an app-like experience that works offline.

## How it works

- Type what you ate (e.g. `2 eggs` or `150g chicken breast`) and tap Log
- The API looks up protein grams automatically
- Your log persists in localStorage and auto-resets at midnight
- The app shell loads offline; only new lookups require internet

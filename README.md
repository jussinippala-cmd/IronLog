# IronLog (Rautaloki)

> Your gym. Your rules.

**A minimalist Progressive Web App for tracking strength training — plain HTML, CSS and JavaScript with no frameworks, no backend, and no dependencies.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-gold?style=for-the-badge)](https://jussinippala-cmd.github.io/IronLog/)

---

## Live Demo

**[https://jussinippala-cmd.github.io/IronLog/](https://jussinippala-cmd.github.io/IronLog/)**

Open on mobile for the full experience — installable as a PWA directly from the browser.

---

## Features

- **Workout tracking** — Log sets, reps, and weights in real time during a session
- **Program management** — Create structured training blocks with multiple days and exercises
- **Free workout builder** — Build ad-hoc workouts outside of programs
- **Auto-progression** — Configurable weight/rep progression with fail streak tracking
- **Training history** — Review past sessions with progress charts, delete individual sessions
- **Rest timer** — Configurable rest timer between sets, with five alarm sounds
- **74 exercises with 3D animations** — See the movement and the working muscles; add your own exercises too
- **Warm-up sets, plate calculator and exercise notes**
- **Kilograms or pounds**
- **Export / Import** — Full backup as a file, or workout history as CSV
- **Offline-first** — Fully functional without internet via Service Worker
- **Bilingual** — English and Finnish UI
- **PWA** — Installable on iOS/Android home screen, runs fullscreen

---

## Tech Stack

| Layer | Choice | Reason |
|---|---|---|
| UI | Vanilla HTML/CSS/JS | Zero dependencies, maximum portability |
| Data | `localStorage` | No backend needed, offline-first by design |
| Offline | Service Worker | Full offline support and home screen install |
| i18n | Custom `t()` system | EN/FI without a library |
| Distribution | Static files | Deployable on any web server |

No build step. No npm install. No framework lock-in.

---

## Screenshots

![Onboarding](screenshots/onboarding.png)

---

## Getting Started

Clone and serve the folder (opening the file directly is not enough):

```bash
git clone https://github.com/jussinippala-cmd/IronLog.git
cd IronLog
python3 -m http.server 8765   # then open http://localhost:8765
```

For the full PWA experience on iOS: Safari → **Share → Add to Home Screen**.

---

## Project Structure

```
index.html      # Thin shell
logic.js        # Pure calculations (tested in Node)
sounds.js       # Rest alarm sounds, made by calculation
data.js         # Exercises, translations, program generation
platform.js     # Browser / Android differences
extras.js       # Units, own exercises, notes, warm-ups, workout editing
settings.js     # Settings page and its windows
app.js          # State and views
animations/     # Exercise videos
manifest.json   # PWA manifest
sw.js           # Service Worker (offline caching)
icons/          # App icons (192px, 512px, Apple touch)
```

---

## Data & Privacy

All data lives in the browser's `localStorage`. Nothing is sent to any server. Clearing browser data erases workout history — use **Settings → Backup** to save a copy.

---

## License

Personal use.

Get that pump going.

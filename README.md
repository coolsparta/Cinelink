# CineLink — Bollywood & Hollywood Trivia Battle

A fast-paced, turn-based movie trivia battle web app and installable Android app inspired by Cine2Nerdle Battle. Built strictly around **1980+ Hindi and English** films and powered by the **OMDb API** plus an indexed `src/data/eligible-movies.json` pool (expandable to Top 5,000 Hindi + Top 5,000 English).

## Key Rules

- **Opening Film:** Random post-1980 Hindi blockbuster from the curated starter pool (loads instantly with zero API calls).
- **Always-Visible Top 3 Cast:** First 3 names from OMDb's comma-separated `Actors` field are always shown on every card with live `0/3`–`3/3` link counters.
- **Deep Credits Reveal:** Unlocks the full `Director`, `Writer`, and remaining `Actors` (#4 onward) on the current card.
- **Strict Language & Era Cutoff:** Only movies with `parseInt(Year) >= 1980` and primary `Language` of **Hindi** or **English** are allowed.
- **3X Burn Rule:** Any shared normalized name across `Actors`, `Director`, and `Writer` can connect at most 3 times per match.
- **Turn Timer:** **25 seconds** per turn (urgent low-time warning at `<= 6s`).
- **Tactical Lifelines (Per Player):** Skip (`x1`), Extra Time `+15s` (`x2`, max once per turn), Deep Credits Reveal (`x2`).

## Run as a Web App

```bash
npm install
npm run dev       # Starts full-stack Express + Vite server on http://localhost:3000
npm run build     # Builds production bundle into dist/
npm start         # Runs production server
```

## Build the 10,000-Movie Index (`src/data/eligible-movies.json`)

```bash
# Streams official IMDb public datasets to build the Top 5,000 Hindi (1980+) +
# Top 5,000 English (1980+) movies sorted by numVotes with pre-indexed cast/crew:
npm run build:index

# Optionally pre-hydrate posters & exact OMDb metadata within a daily quota cap:
OMDB_API_KEY="your_omdb_api_key" node scripts/build-eligible-index.mjs --hydrate-omdb --limit=250
```

## Live OMDb API Setup

Add your free OMDb API key (from https://www.omdbapi.com/apikey.aspx) as a **server-side** environment variable (never prefix with `VITE_`):

```bash
OMDB_API_KEY="your_omdb_api_key"
```

- Autocomplete searches `src/data/eligible-movies.json` in `<5ms` with zero API calls, merged with live `/api/movies/search?q=<query>` results when `OMDB_API_KEY` is configured.
- Movie selection hydrates full details/posters from `/api/movies/:imdbID` (`?i=<imdbID>&plot=short`) and caches them in both server memory and browser `localStorage` so no IMDb ID is ever fetched twice.
- The **Smart AI Bot** queries the inverted person-name index across `Actors`, `Director`, and `Writer`, prioritizes already-cached movies first, and verifies/hydrates via OMDb only when needed.

## Package as an Android App (Capacitor)

```bash
npm run build
npx cap add android     # First time only
npx cap sync android
npx cap open android    # Opens Android Studio to build APK / AAB
```

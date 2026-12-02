# Tiny ORD

A tiny, live model of Chicago O'Hare: real flights land, taxi and take off over an illustrated airfield,
under real Chicago weather and daylight. Inspired by Tiny SFO.

## Run it

Needs Node 18 or newer. No dependencies to install.

```
npm start
```

Then open http://localhost:8080.

## Put it online

Any host that runs Node works. On Render.com: push this folder to a GitHub repo, then choose
New → Blueprint and pick the repo; `render.yaml` sets up a free web service running `npm start`.
(Or create a Web Service by hand with start command `npm start`.) Railway and Fly.io work the same way.

Optional: set `CTA_KEY` (a free key from transitchicago.com/developers) to show real Blue Line train
positions instead of timetable estimates.

## What's where

- `server.js`: serves the site and relays live feeds (planes from adsb.fi, KORD weather from
  aviationweather.gov, routes and aircraft photos from adsbdb), with caching.
- `public/app.js`: the map, plane tracking, runway detection, simulated tower calls, trains, weather and UI.
- `public/airlines.js`: airline liveries, radio callsigns and aircraft shapes.
- `public/ord-map.json`, `public/ord-sim.json`: O'Hare map data, built from OpenStreetMap by `build-map.py`
  (re-run it after downloading fresh data into `data/osm.json` to update the map).

## 3D

The map opens in 3D (Three.js, loaded from jsDelivr): drag to pan, right-drag or two-finger drag to tilt and
rotate, scroll or pinch to zoom. The 2D button switches to the flat map; `?view=2d` opens flat.

## Fun stuff

URL options: `?sky=night|dusk|day`, `?wx=snow|rain|fog|clear`, `?tv` (start in TV mode), `#UA1147` (jump to a flight).
Keys: `T` TV mode, `/` search, `Esc` back. There are easter eggs.

Map data © OpenStreetMap contributors.

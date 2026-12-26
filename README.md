# Lakeside Camp

Two 3D camping games on one website. Everything runs in the browser, no game server needed.

| Page | What it is |
| --- | --- |
| `/` | choose a game |
| `/were-here/` | **We're Here!** A motorhome with a working interior, a grill, beer, a heavy ball and cherkeska tricks. [Controls and code](were-here/README.md) |
| `/wild-camp/` | **Wild Camping.** A forest camp: furniture from the trunk, a campfire, cheeseburgers and a shashka sword. Has touch controls. [Controls and code](wild-camp/README.md) |

## Run it locally

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

The site opens at http://localhost:8420.

- `npm run build` builds the site into `dist/`
- `npm run preview` serves that build locally
- `npm test` checks the physics and rules of both games

## Deploy to Vercel

1. Choose this repository at [vercel.com/new](https://vercel.com/new).
2. Click Deploy. The build command and the `dist` folder are already set in `vercel.json`.

Vercel then rebuilds the site after every push.

Link previews need the full site address. On Vercel the build picks up the production domain by itself, elsewhere it falls back to `https://rvcamp.vercel.app`. To use another address, set the `SITE_URL` environment variable, for example `https://example.com`.

## Folders

- `index.html`, `home/` – the page where you choose a game
- `were-here/` – the first game (three.js 0.188, Rapier physics)
- `wild-camp/` – the second game (three.js 0.170). Its light and shadows are tuned for that version, so `vite.config.js` gives it a separate package, `three-170`
- `public/` – icons and link preview images
- `test/` – tests

# Black Rain: Requiem

English | [简体中文](./README.md)

**Black Rain: Requiem** is a first-person wave-survival shooter built with Solid.js, TypeScript, Three.js and ew-solid-ui.

The old city has been swallowed by a rainy night and the infected. Stationed on Old Post Office Street, you hold the line with a VXR-30 fully automatic rifle, a flashlight and limited supplies against increasingly dangerous waves. The environment, weapons, effects and audio are mostly generated in code. Zombie mesh data is bundled locally, and the game has no backend or external asset-CDN dependency.

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Solid.js 1.9 |
| Language | TypeScript 5.7 |
| 3D rendering | Three.js 0.170 |
| Build | Vite 6 + vite-plugin-solid |
| UI library | ew-solid-ui 0.0.13-beta.5 |
| Persistence | `useStorage` from `ew-solid-ui/headless` |
| Package manager | pnpm |

## Features

- **First-person combat**: full-auto rifle, iron/red-dot aiming, recoil, bullet spread, reload animation, muzzle flash and hit markers.
- **Wave survival**: enemy count, health and speed increase each wave, with a 9-second supply intermission after every cleared wave.
- **Infected enemies**: chasing, attacking, death reactions and headshot detection. Mesh data is decoded locally from `zombieVault.bin`.
- **Battlefield supplies**: medkits and ammunition crates are airdropped at random street locations after each cleared wave; walk over them to collect.
- **Survival moves**: sprint, crouch, jump, shove, heal and toggle the flashlight.
- **Rainy-night atmosphere**: procedural streets and buildings, neon signs, wet pavement, rain, lightning, fire, fog and procedural WebAudio sound effects.
- **HUD and results**: wave, remaining enemies, compass, health, healing count, ammunition, reload state, hit feedback, damage vignette and end-of-run statistics.
- **Settings and saves**: sensitivity, render quality, volume, reduced lightning, mute and fullscreen. Settings, best score and mute state persist in the browser.
- **Responsive interface**: menus and HUD adapt to desktop window sizes, but gameplay still requires a keyboard and mouse.

## Requirements

- Node.js 20+ (verified with Node.js 20.10 and pnpm 10)
- pnpm 10+
- A modern desktop browser with WebGL2 support
- Keyboard, mouse and Pointer Lock support

> This is a desktop first-person game and does not implement touch movement or shooting. Phones and tablets can open the page, but cannot play normally. Headphones are recommended, and the browser must be allowed to lock the mouse.

## Getting started

```bash
pnpm install
pnpm dev
```

The development server runs at <http://localhost:5190> by default.

Production build and local preview:

```bash
pnpm typecheck   # TypeScript type checking
pnpm build       # outputs to dist/
pnpm preview     # defaults to http://localhost:5191
```

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / Arrow keys | Move |
| Mouse movement | Look around |
| Left mouse button | Fire (hold for automatic fire) |
| Right mouse button | Aim |
| `R` | Reload |
| `Shift` | Sprint forward |
| `C` | Crouch |
| `Space` | Jump |
| `V` | Shove infected enemies in front of you |
| `Q` | Use a medkit to restore 45 health |
| `F` | Toggle flashlight |
| `H` | Hide/show the HUD |
| `Esc` | Pause and release the mouse |

Mute, fullscreen and rendering settings are available from the title screen and pause menu. Losing pointer lock automatically pauses the game.

## Survival rules

- Wave 1 contains 12 infected, and each later wave adds 4 more. Enemy health, speed and damage also grow with the wave.
- A normal kill awards 100 points and a headshot kill awards 150. Clearing wave N grants an additional `N × 150` points.
- You start with 2 medkits. Picking one up restores 28 health and adds one healing charge, up to a maximum of 5.
- Starting ammunition is 30/150, with a 270-round reserve cap. Ammo crates add 110 reserve rounds.
- The run ends when health reaches zero. The results screen shows the wave reached, kills, survival time, score and best score.
- Best score is stored only in the current browser and does not sync across devices.

## Project structure

```text
.
├── .github/workflows/deploy-pages.yml  # GitHub Pages continuous deployment
├── scripts/deploy-github.sh            # Optional commit/push/Pages setup script
├── src
│   ├── App.tsx                         # Game phases, HUD, dialogs, settings and saves
│   ├── main.tsx                        # Solid entry and on-demand component styles
│   ├── styles.css                      # Rain theme, HUD, title screen and responsive styles
│   ├── game
│   │   ├── Game.ts                     # Main loop, waves, scoring and HUD sync
│   │   ├── Input.ts                    # Keyboard/mouse input and pointer lock
│   │   ├── Player.ts                   # Movement, jumping, crouching, health and flashlight
│   │   ├── Weapon.ts                   # Rifle model, shooting, reload and shove
│   │   ├── Zombie.ts                   # Enemy behavior, hits and death
│   │   ├── World.ts                    # Street, buildings, lights, rain and collisions
│   │   ├── Effects.ts                  # Muzzle, tracer and blood effects
│   │   ├── Pickups.ts                  # Medkits and ammo crates
│   │   ├── Audio.ts                    # Procedural WebAudio sound effects
│   │   ├── textures.ts                 # Procedural textures
│   │   ├── zombieModel.ts              # Binary zombie model loading and decoding
│   │   ├── zombieVaultManifest.ts      # Model offsets and structure manifest
│   │   ├── zombieVault.bin             # Local zombie model data (~4 MB)
│   │   ├── zombieAnatomy.ts            # Hit-part-related zombie data
│   │   ├── zombieMaterial.ts           # Zombie materials and uniform updates
│   │   └── types.ts                    # Game settings, HUD, callbacks and other types
│   └── ui
│       ├── TitleScreen.tsx             # Title screen and mission briefing
│       ├── Hud.tsx                     # Combat HUD, compass and hit markers
│       ├── PauseModal.tsx              # Pause menu
│       ├── SettingsPanel.tsx           # Settings panel
│       ├── GameOverScreen.tsx          # Run statistics
│       ├── ControlsGuide.tsx           # Control list
│       └── Icons.tsx                   # Game-specific icons
├── esa.jsonc                           # ESA Pages build configuration
├── vite.config.ts                      # Vite and deployment base configuration
└── package.json
```

## Local storage

| localStorage key | Contents |
| --- | --- |
| `black-rain:settings` | Sensitivity, quality, volume and reduced lightning |
| `black-rain:best` | Historical best score |
| `black-rain:muted` | Mute state |

Clearing site data also removes these records.

## Deployment

### GitHub Pages

Repository: <https://github.com/ew-solid-ui/black-rain-requiem>

`.github/workflows/deploy-pages.yml` runs when code is pushed to `main` or the workflow is manually dispatched. It:

1. Installs pnpm 10 and Node.js 22;
2. Runs `pnpm install --frozen-lockfile`;
3. Builds with `VITE_BASE=/black-rain-requiem/` so JS, CSS and model assets work under the repository subpath;
4. Uploads `dist/` and deploys it to GitHub Pages.

For first-time setup, open **Settings → Pages → Build and deployment** in the repository and select **GitHub Actions** as the Source. After deployment, visit:

<https://ew-solid-ui.github.io/black-rain-requiem/>

You can also run the optional local script to commit, push and attempt Pages setup:

```bash
pnpm deploy:github "feat: update game"
```

The script reads `GITHUB_TOKEN` first. Otherwise it reads `GITHUB_CONFIG_FILE`, defaulting to the `git token` entry in the local `ew-color-picker-v2/.trae/.config` path used on the maintainer's machine. The token is used only for this Git push and Pages API request and is never written into the repository. You can ignore the script and push with ordinary Git commands instead.

### ESA Pages

`esa.jsonc` provides:

- Install command: `pnpm install --frozen-lockfile`
- Build command: `pnpm build`
- Assets directory: `./dist`
- Not-found strategy: `singlePageApplication`

Import the same repository into ESA Pages. ESA and local previews use the root path by default, so `VITE_BASE` is not required. When the same settings exist in the console, `esa.jsonc` overrides the corresponding build configuration.

## Notes

- `pnpm build` runs only the Vite production build; run `pnpm typecheck` separately for type checking.
- The zombie model file is large and may take a moment on first load. Zombies are not spawned until it is ready.
- Performance quality disables real-time shadows and limits pixel ratio. Switch to it from the pause menu on slower devices.
- Audio is synthesized with WebAudio and usually requires an initial click or key press before playback.
- This is a pure front-end game with no accounts, online multiplayer, backend saves or analytics.

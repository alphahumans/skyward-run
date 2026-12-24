# Skyward Run

Skyward Run is a browser-based 2D platform game built with HTML, CSS, and vanilla JavaScript. Run, jump, and dash through 50 stages across 10 themed worlds, collect coins, earn up to three stars per stage, buy upgrades, and take on multi-phase bosses.

## Play

Open `index.html` in a modern desktop or mobile browser. The game is self-contained and does not require a build step, package manager, or server. A local static server is also fine if your browser restricts local file features:

```bash
python3 -m http.server 8000
```

Then visit <http://localhost:8000> and select a level. The game requests the Inter font from Google Fonts; system fonts are used if it is unavailable.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `A` / `D` or `←` / `→` | Left and right buttons |
| Drop through a platform | `S` or `↓` | Down button when shown |
| Jump and double jump | `Space`, `W`, or `↑` | Jump button |
| Dash | `Shift`, `X`, or `K` | Dash button |
| Pause or resume | `P` or `Esc` | Pause button |
| Restart current level | `R` | Restart button in the pause menu |
| Mute or unmute sound | `M` | Sound button |

## Game features

- 10 worlds with distinct environments, hazards, enemies, and boss encounters.
- 50 platforming stages, with checkpoints, puzzles, coins, and optional enemies.
- A level select with per-stage star ratings and completion progress.
- A coin-funded upgrade shop for improving the player.
- Automatic progress saving in browser `localStorage` under `skyward_run_save_v5`.
- On-screen touch controls for mobile play.
- An in-game debug tool for previewing enemies and tuning upgrade values.

## Project structure

The game currently lives in a single file:

- `index.html` — markup, responsive styling, game engine, stage and enemy definitions, rendering, controls, save data, and menus.
- `README.md` — project overview and instructions.

There are no build scripts or external JavaScript dependencies. The game uses the browser Canvas API and Web Audio API.

## Development

Edit `index.html` and refresh the browser to see changes. For convenient local hosting, run `python3 -m http.server 8000` from the project directory. Game progress is stored in the current browser profile; clearing site data removes the save.

## License

No license is currently specified. Contact the repository owner before redistributing or reusing the project.

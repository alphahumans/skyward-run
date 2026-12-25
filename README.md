# Skyward Run + Perfectly Drawn

This public repository hosts two browser games:

- [Skyward Run](index.html) is a 2D platform game with 50 stages, 10 worlds, upgrades, and bosses.
- [Perfectly Drawn Tic Tac Toe](tictactoe.html) is a strategy game with an exact minimax engine and a trainable neural opponent.

## Pages

Play the published site at <https://alphahumans.github.io/skyward-run/>. Open the Tic Tac Toe page directly at <https://alphahumans.github.io/skyward-run/tictactoe.html>.

## Tic Tac Toe neural training

Open the **Training lab** slide-out on the Tic Tac Toe page, choose how many engine games to train on, then start or pause at any time. The browser trains a small neural policy using optimal moves supplied by the exact engine. It saves model weights and training count in a browser cookie. Choose **Play trained model** to start a game against those weights.

The learned neural policy is an approximation: its move quality depends on the amount of training. The perfect engine remains available as a separate opponent.

## Local play

Open `index.html` for Skyward Run or `tictactoe.html` for Tic Tac Toe. To use Tic Tac Toe's WebAssembly engine locally, compile it and serve this directory over HTTP:

```sh
clang --target=wasm32 -O3 -nostdlib \
  -Wl,--no-entry -Wl,--export=best_move -Wl,--export-memory \
  -Wl,--strip-all -o engine/minimax.wasm engine/minimax.c
python3 -m http.server 8000
```

The Pages workflow compiles the C engine to WebAssembly before deploying. Tic Tac Toe falls back to a matching JavaScript minimax engine in browsers without WebAssembly.

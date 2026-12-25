# Skyward Run + Perfectly Drawn

This public repository hosts two browser games:

- [Skyward Run](index.html) is the root homepage: a 2D platform game with 50 stages, 10 worlds, upgrades, and bosses.
- [Perfectly Drawn Tic Tac Toe](tictactoe.html) has a perfect minimax engine, a trainable neural model library, and a computer arena.

## Play online

- Skyward Run: <https://alphahumans.github.io/skyward-run/>
- Tic Tac Toe lab: <https://alphahumans.github.io/skyward-run/tictactoe.html>

## Neural model lab

Create named model files in the training lab, select one to continue training, and choose a game count. The C neural trainer runs in WebAssembly where available, with a JavaScript fallback for browsers without WebAssembly. It learns from optimal moves supplied by the exact minimax engine. Each model's weights and training count are kept in its own browser cookie.

The neural policy is learned from examples and can still make mistakes. The perfect engine is available separately.

## Computer arena

The Computer Arena tab runs engine-versus-engine, engine-versus-model, or model-versus-model matches. When a neural model is in the arena, turn on **Let networks learn in the arena** to train it from the exact engine's best move at each position.

## Local play

Open `index.html` for Skyward Run or `tictactoe.html` for Tic Tac Toe. To use the WebAssembly engine locally, compile it and serve this directory over HTTP:

```sh
clang --target=wasm32 -O3 -nostdlib \
  -Wl,--no-entry -Wl,--export=best_move -Wl,--export=nn_init \
  -Wl,--export=nn_predict -Wl,--export=nn_train_position \
  -Wl,--export=nn_weight_count -Wl,--export=nn_get_weight \
  -Wl,--export=nn_set_weight -Wl,--export-memory \
  -Wl,--strip-all -o engine/minimax.wasm engine/minimax.c
python3 -m http.server 8000
```

The Pages workflow compiles the C minimax engine and neural trainer to WebAssembly before deployment.

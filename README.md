# Perfectly Drawn

A small, responsive Tic Tac Toe game against an unbeatable engine. You play X; the engine plays O. With perfect play on both sides, Tic Tac Toe cannot be won: the result is a draw.

## Run locally

Open `index.html` in a browser. The game needs no framework, package installation, or server. Browsers with WebAssembly use the compiled C engine; browsers without WebAssembly use the equivalent exact minimax implementation in JavaScript. To exercise the WebAssembly path locally, compile the engine first and serve this folder over HTTP (some browsers block `fetch()` from `file://` pages).

## Engine

`engine/minimax.c` implements exhaustive minimax over the complete 3×3 game tree. It evaluates every legal move and chooses one with the best guaranteed result. The tree is small (at most 9! move orders), so the search completes immediately on ordinary devices.

GitHub Actions compiles this source to WebAssembly 1.0 MVP and deploys it with the site. To build locally with Clang and `wasm-ld` installed:

```sh
clang --target=wasm32 -O3 -nostdlib \
  -Wl,--no-entry -Wl,--export=best_move -Wl,--export-memory \
  -Wl,--strip-all -o engine/minimax.wasm engine/minimax.c
```

The exported `best_move(x_mask, o_mask, ai_is_x)` function returns a cell index from 0 through 8, or `-1` when no move remains. Bit zero represents the upper-left cell. The game uses the engine as O.

## Compatibility

The page is plain HTML, CSS, and classic JavaScript, with no framework or external assets. WebAssembly 1.0 browsers load `engine/minimax.wasm`; browsers without WebAssembly use the equivalent JavaScript minimax implementation. GitHub Pages deployment compiles the module before publishing the static site.

## License

MIT. See [LICENSE](LICENSE).

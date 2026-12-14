# Endrush

Run `npm ci` and `npm run dev`. The production build (`npm run build`) is a static site in `dist/`. Both `npm test` and `npm run benchmark` use locally installed Google Chrome.

## Stockfish replies

Stockfish searches up to five lines for 250 ms. From depth 8 onward, the trainer samples moves within 20 centipawns of the top score. Equal scores get equal weight. A move 10 centipawns behind gets about 37% of the top move’s weight. Only exact scores at the same depth in the latest update qualify. Forced mates, incomplete top scores and shallow searches use Stockfish’s best move. These are short search estimates, so a close score cannot guarantee the same game result.

## Maia developer panel

Press Cmd+D or Ctrl+D while the page has focus, or click the code icon. The first activation loads the bundled model and ONNX Runtime in a worker. Closing the panel releases it. WebGPU is preferred and WASM is the fallback.

The panel shows up to five predicted legal moves. The badge measures model inference. Total time also includes session initialization on first use, board encoding and legal move decoding. The selected rating is stored locally and used for both model inputs. This is a testing assumption. The model sees the current position repeated across its history slots and has no time input. The probabilities are estimates of human play, not engine evaluations. Maia does not affect the selection of Stockfish replies.

## Benchmark

`npm run benchmark` builds and serves the site on loopback and measures production workers in headless Chrome with a separate Stockfish search running. Each batch contains one, five or ten positions after distinct legal moves in a rook endgame. The script times the first request separately, warms each batch size three times and reports 30 samples per size. Round trips include serialization, board processing and inference. The first request includes local asset loading. Internet download time depends on hosting and connection speed.

## Model

The repository includes the optimized [Maia 3-5M FP32 ONNX export](https://huggingface.co/bqrio/maia3-onnx) under AGPLv3. See the [notice](public/maia-NOTICE.txt) and [license](public/maia-LICENSE.txt). To regenerate the static model from the checksum-pinned upstream file, run `uv run --with onnx scripts/prepare_maia.py`. Python is only used for regeneration.

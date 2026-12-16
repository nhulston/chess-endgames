# Endrush

Run `npm ci` and `npm run dev`. The production build (`npm run build`) is a static site in `dist/`. Both `npm test` and `npm run benchmark` use locally installed Google Chrome.

## Endgame library

Choose a position or start a random one. Each attempt shows the previous position for two seconds and plays the scripted opponent move. The board unlocks and your clock starts when the move lands. Custom FENs still wait for your first move. The default time is the hard preset. Retry keeps the selected time. Random skips the current position. No exercise results are saved.

Enter your blitz rating on the homepage or change it in Settings. A one-year cookie stores the platform and the rating you entered. Maia uses Chess.com ratings directly and estimates a Chess.com equivalent for Lichess by subtracting 200 points. Changing the developer panel rating sets a Chess.com rating.

Settings is available from the library and during play. The clock continues while Settings is open. Preferences are saved for one year. **Move sounds** defaults to on. **Show win/draw objective** defaults to on and controls the library badges, board objective and draw counter. Hiding these leaves the challenge rules unchanged. **Show evaluation bar** defaults to off. When enabled, a separate Stockfish worker evaluates the played moves for up to 350 ms per position. Positive scores favor you even when you play Black or flip the board. The Lichess link remains available with either setting.

### Adding exercises

Each JSON file in `src/positions/` is an array of exercises. Vite discovers the files automatically. The filename sets the category heading and sort order. For example, `01-pawn-endgames.json` displays as **Pawn endgames**. Array order sets the card order.

Copy an existing entry and give it a unique lowercase, hyphenated ID. Keep that ID when editing the title or moving the entry so shared links like `/#play/reti-study` keep working. The FEN is the position before the opponent plays `openingMove` in UCI notation. The trainer derives the playable board and player color from that move. Use `win` or `draw` for the goal and whole seconds for `times`, with `medium > hard > extreme > 0`.

`npm run build` checks IDs, titles, goals, clocks, FENs and opening moves. Verify the theoretical result separately.

### Imported endgames

The library includes 3,212 exercises adapted from [Chess Endgame Training](https://github.com/supertorpe/chessendgametraining/tree/20f1136e65ef223964319de140a629a4cc20140c). The original diagrams specify a goal. The importer constructs a legal preceding move and checks that replaying it restores the same board, turn, castling rights and en passant state. Titles show the player's material first, with kings omitted unless alone. For example, `R+2P vs R+P` means a rook and two pawns against a rook and one pawn.

After `npm ci`, run `uv run --with chess==1.11.2 scripts/import_endgames.py` from the repository root to regenerate the `cet-` entries. It downloads a pinned catalog and uses local Stockfish 19 Lite. Entries with other IDs are preserved. IDs are derived from the exercise position, so title and ordering changes keep existing links.

The import skips elementary finishes, known mates in eight or fewer, immediate draws, routine promotions and simple material conversions. Stockfish screens for incompatible goals at 35,000 nodes and rechecks questionable evaluations at 350,000 nodes. The filters and clocks are estimates for blitz training. There are no measured player ratings or exact tablebase guarantees for this collection.

See [the source notice](public/endgames-NOTICE.txt) and [GPLv3 license](public/endgames-LICENSE.txt). The production build includes the edited data in `endgames-source.json` alongside the importer and notices. No external database is queried during play.

## Win and draw challenges

Open **Load FEN** and choose **Free play**, **Win** or **Hold draw**. A win requires checkmate. Hold draw passes after 20 moves by each side without a pawn move or capture. The counter uses the FEN halfmove clock and resets on a pawn move or capture by either side. An actual draw or checkmate in your favor still passes immediately. Win and Free play keep the standard 50-move rule. Running out of time fails either challenge. Restart keeps the goal and initial position.

Stockfish checks the position after each player move, including premoves. In Win, a score below +1.00 triggers a one-second single-line search and a score below +0.30 on that search fails the challenge. In Hold draw, both searches must score below -1.50. Scores are from the player’s perspective. Unclear results allow play to continue. These estimates can miss mistakes or end a theoretically playable game. Choose a starting position suited to the goal. The FEN dialog checks legality and game-over status, without grading the starting advantage.

Try the Réti draw with `7K/8/k1P5/7p/8/8/8/8 w - - 0 1` or a pawn win with `8/4k3/8/4K3/8/4P3/8/8 w - - 0 1`.

## Stockfish replies

Stockfish searches up to five lines for 250 ms. From depth 8 onward, the trainer samples moves within 20 centipawns of the top score. Before practical adjustments, a move 10 centipawns behind gets about 37% of the top move’s weight. Only exact scores at the same depth in the latest update qualify. Forced mates, incomplete top scores and shallow searches use Stockfish’s best move. These are short search estimates, so a close score cannot guarantee the same game result.

For two or more eligible moves, Maia predicts your replies in a single batch. Stockfish spends 35 ms per candidate checking up to five replies, including its preferred continuation. The trainer favors moves that make likely replies costly. Unscored replies contribute no mistake cost. The weight on flagging rises from 15% at 30 seconds to 50% at 5 seconds, 65% at 2 seconds, 80% at 1 second and 95% in the final half-second. This favors a spread of plausible replies and lines that avoid early captures, promotions and game endings. These are heuristics. The bot gets the played position and move history, remaining time and rating. The premove queue, selection and drag state stay with the board.

The extra analysis targets a 680 ms total budget including the initial search. If Maia is still loading, fails or takes too long, the bot samples using the original evaluation weights. Once warm, the worker is shared across games.

## Maia developer panel

Press Cmd+D or Ctrl+D while the trainer has focus to toggle the developer panel. The first custom position, request for opponent analysis or panel activation loads Maia and ONNX Runtime in a worker. Closing the panel leaves it available for the opponent. WebGPU is preferred and WASM is the fallback.

The panel shows up to five predicted legal moves. The badge measures model inference. Total time also includes session initialization on first use, board encoding and legal move decoding. The selected rating is stored locally and used for both model inputs. This is a testing assumption. The model sees the current position repeated across its history slots and has no time input. The probabilities are estimates of human play, not engine evaluations. The last defense table shows evaluation in pawns from the bot’s perspective, estimated mistake cost (Risk), flagging score (Flag) and sampling probability (Pick). Risk and Flag are scores from zero to one, not calibrated probabilities.

## Benchmark

`npm run benchmark` builds and serves the site on loopback and measures production workers in headless Chrome with a separate Stockfish search running. Each batch contains one, five or ten positions after distinct legal moves in a rook endgame. The script times the first request separately, warms each batch size three times and reports 30 samples per size. Round trips include serialization, board processing and inference. The first request includes local asset loading. Internet download time depends on hosting and connection speed.

## Model

The repository includes the optimized [Maia 3-5M FP32 ONNX export](https://huggingface.co/bqrio/maia3-onnx) under AGPLv3. See the [notice](public/maia-NOTICE.txt) and [license](public/maia-LICENSE.txt). To regenerate the static model from the checksum-pinned upstream file, run `uv run --with onnx scripts/prepare_maia.py`. Python is only used for regeneration.

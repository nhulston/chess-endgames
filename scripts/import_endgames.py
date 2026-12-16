"""Run from the project root with uv run --with chess==1.11.2 scripts/import_endgames.py."""

import hashlib
import json
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

import chess.engine

SOURCE = "https://raw.githubusercontent.com/supertorpe/chessendgametraining/20f1136e65ef223964319de140a629a4cc20140c/code/src/static/endgamedatabase.json"
DIGEST = "99fb7d70ee04b0006b15fa8a07e8e982020a4fbe24af44e6356d2b53942800d7"
DIRECTORY = Path("library")
CATEGORY_IDS = {
    "Pawn": "pawn-endgames",
    "Rook-Pawn": "rook-endgames",
    "Knight-Bishop": "minor-pieces",
    "Queen": "queen-endgames",
    "Bishop": "bishop-endgames",
    "Knight": "knight-endgames",
    "Rook-Pieces": "rooks-and-pieces",
}


def lead(board):
    side = not board.turn
    for capture in [False, True]:
        for dst in chess.scan_forward(board.occupied_co[side]):
            piece = board.piece_at(dst)
            if piece.piece_type == chess.PAWN:
                origins = (
                    chess.BB_PAWN_ATTACKS[board.turn][dst]
                    if capture
                    else chess.BB_SQUARES[dst + (-8 if side else 8)]
                )
            else:
                origins = board.attacks_mask(dst)
            for src in chess.scan_forward(origins & ~board.occupied):
                prev = board.copy(stack=False)
                prev.turn = side
                prev.remove_piece_at(dst)
                prev.set_piece_at(src, piece)
                if capture:
                    kind = (
                        chess.KNIGHT if chess.square_rank(dst) in (0, 7) else chess.PAWN
                    )
                    prev.set_piece_at(dst, chess.Piece(kind, board.turn))
                move = chess.Move(src, dst)
                if (
                    not prev.is_valid()
                    or not prev.is_legal(move)
                    or prev.is_game_over()
                ):
                    continue
                after = prev.copy(stack=False)
                after.push(move)
                if after.epd() == board.epd():
                    return prev.fen(), move.uci()


def material(board, side):
    parts = []
    for kind in [chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT, chess.PAWN]:
        n = len(board.pieces(kind, side))
        if n:
            parts.append((str(n) if n > 1 else "") + chess.piece_symbol(kind).upper())
    return "+".join(parts) or "K"


def shortcut(board, goal):
    if (
        goal == "win"
        and board.occupied_co[not board.turn]
        == board.kings & board.occupied_co[not board.turn]
    ):
        if not (board.knights and board.bishops):
            return True
    for move in board.legal_moves:
        if move.promotion and move.promotion != chess.QUEEN:
            continue
        after = board.copy(stack=False)
        after.push(move)
        if goal == "draw" and after.is_game_over():
            return True
        if goal == "win" and (
            after.is_checkmate()
            or (
                move.promotion
                and not after.is_attacked_by(after.turn, move.to_square)
                and not after.queens & after.occupied_co[after.turn]
            )
        ):
            return True
        if board.is_capture(move) and after.occupied_co[after.turn].bit_count() == 1:
            if (after.queens or after.rooks) and not after.is_attacked_by(
                after.turn, move.to_square
            ):
                return True
    return False


def evaluate(engine, board, goal):
    for nodes in [35000, 350000]:
        score = engine.analyse(board, chess.engine.Limit(nodes=nodes), game=object())[
            "score"
        ].relative
        cp = score.score()
        if cp is None or (cp >= 30 if goal == "win" else abs(cp) <= 150):
            break
    return score.mate(), cp


def limits(board, goal, mate):
    if goal == "draw":
        hard = 40 if len(board.piece_map()) <= 5 else 55
    elif mate:
        hard = max(20, min(90, 5 * round((mate * 1.5 + 10) / 5)))
    else:
        hard = 45 if len(board.piece_map()) <= 5 else 60
    return dict(
        medium=5 * round(hard * 1.4 / 5), hard=hard, extreme=5 * round(hard * 0.6 / 5)
    )


def diagram(board):
    if board.castling_rights:
        return board.epd()
    mirror = board.mirror()
    return min(
        board.epd(),
        mirror.epd(),
        board.transform(chess.flip_horizontal).epd(),
        mirror.transform(chess.flip_horizontal).epd(),
    )


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def build(catalog, engine):
    positions = DIRECTORY / "positions"
    categories = json.loads((DIRECTORY / "categories.json").read_text())
    groups = {group["id"]: group["positions"] for group in categories}
    seen = {}
    numbers = Counter()
    for file in positions.glob("*.json"):
        entry = json.loads(file.read_text())
        board = chess.Board(entry["fen"])
        board.push_uci(entry["openingMove"])
        seen[diagram(board)] = entry["id"]
        label, _, number = entry["title"].rpartition(" · ")
        if number.isdecimal():
            numbers[label] = max(numbers[label], int(number))

    counts = Counter()
    for category in catalog["categories"]:
        name = category["name"]
        if name == "Basic":
            continue
        group = groups[CATEGORY_IDS[name]]
        for section in category["subcategories"]:
            for item in section["games"]:
                board = chess.Board(item["fen"])
                goal = "draw" if item["target"] == "draw" else "win"
                key = diagram(board)
                if key in seen:
                    if seen[key] not in group:
                        group.append(seen[key])
                    counts["duplicate"] += 1
                    continue
                if item.get("mateIn", 99) <= 8 or shortcut(board, goal):
                    counts["elementary"] += 1
                    continue
                intro = lead(board)
                if not intro:
                    counts["no legal lead-in"] += 1
                    continue
                mate, cp = evaluate(engine, board, goal)
                if mate and 0 < mate <= 8 and goal == "win":
                    counts["short mate"] += 1
                    continue
                if (mate and (mate < 0 or goal == "draw")) or (
                    cp is not None and (cp < 30 if goal == "win" else abs(cp) > 150)
                ):
                    counts["engine disagreement"] += 1
                    continue
                counts[goal] += 1
                label = (
                    material(board, board.turn)
                    + " vs "
                    + material(board, not board.turn)
                )
                numbers[label] += 1
                exercise_id = "cet-" + hashlib.sha256(board.epd().encode()).hexdigest()[:12]
                entry = dict(
                    id=exercise_id,
                    title=f"{label} · {numbers[label]:02}",
                    fen=intro[0],
                    openingMove=intro[1],
                    goal=goal,
                    difficulty="Hard",
                    times=limits(board, goal, item.get("mateIn") or mate),
                )
                write_json(positions / (exercise_id + ".json"), entry)
                seen[key] = exercise_id
                group.append(exercise_id)
    print(counts)
    write_json(DIRECTORY / "categories.json", categories)


def main():
    with urlopen(SOURCE) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected endgame database checksum")
    engine = chess.engine.SimpleEngine.popen_uci(
        ["node", "node_modules/stockfish/bin/stockfish-19-lite-single.js"]
    )
    try:
        build(json.loads(data), engine)
    finally:
        engine.quit()


if __name__ == "__main__":
    main()

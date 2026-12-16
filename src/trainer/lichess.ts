export function analysisUrl(
  startFen: string,
  moves: string[],
  currentFen: string,
  black: boolean,
) {
  const encode = (s: string) =>
    encodeURIComponent(s).replaceAll('%20', '_').replaceAll('%2F', '/')
  const color = black ? 'black' : 'white'
  const pgn = encode(`[SetUp "1"]\n[FEN "${startFen}"]\n\n${moves.join(' ')}`)
  // Lichess truncates the encoded PGN path at 5,000 characters.
  const path =
    moves.length && pgn.length <= 5000
      ? 'pgn/' + pgn
      : 'standard/' + encode(currentFen)
  return `https://lichess.org/analysis/${path}?color=${color}#last`
}

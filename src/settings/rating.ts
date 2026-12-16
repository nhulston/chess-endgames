export type Rating = { platform: 'chesscom' | 'lichess'; value: number }

export function savedRating(): Rating | undefined {
  const match = document.cookie.match(
    /(?:^|; *)maiaRating=(chesscom|lichess)-(\d+)(?:;|$)/,
  )
  if (!match) return
  const platform = match[1] === 'lichess' ? 'lichess' : 'chesscom'
  const value = Number(match[2])
  if (value >= (platform === 'lichess' ? 300 : 100) && value <= 4000)
    return { platform, value }
}

export function saveRating({ platform, value }: Rating) {
  document.cookie =
    'maiaRating=' +
    platform +
    '-' +
    value +
    '; Max-Age=31536000; Path=/; SameSite=Lax'
}

export function blitzRating() {
  const rating = savedRating()
  if (!rating) return 1800
  return rating.platform === 'lichess' ? rating.value - 200 : rating.value
}

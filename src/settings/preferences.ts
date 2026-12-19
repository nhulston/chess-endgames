import { difficulties } from '../positions/position'

export const basicMates = [
  { id: 'qq', label: 'Two queens', pieces: '♛♛', seconds: 5 },
  { id: 'qr', label: 'Queen + rook', pieces: '♛♜', seconds: 5 },
  { id: 'rr', label: 'Two rooks', pieces: '♜♜', seconds: 7 },
  { id: 'q', label: 'Queen', pieces: '♛', seconds: 10 },
  { id: 'r', label: 'Rook', pieces: '♜', seconds: 20 },
  { id: 'bb', label: 'Two bishops', pieces: '♝♝', seconds: 30 },
  { id: 'bn', label: 'Bishop + knight', pieces: '♝♞', seconds: 0 },
] as const

export function savedPreferences() {
  const cookies = document.cookie.split(/; */)
  const saved = cookies
    .find((c) => c.startsWith('shuffle='))
    ?.slice('shuffle='.length)
    .split('-')
  const selected = difficulties.filter((level) => saved?.includes(level))
  const mates = basicMates.map((rule) => {
    const key = 'mate-' + rule.id + '='
    const seconds = Number(
      cookies.find((c) => c.startsWith(key))?.slice(key.length),
    )
    return {
      ...rule,
      seconds:
        Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : rule.seconds,
    }
  })
  return {
    mates,
    shuffle: selected.length
      ? selected
      : difficulties.filter(
          (level) => level !== 'Beginner' && level !== 'Extreme',
        ),
    opponentClock: !cookies.includes('opponentClock=0'),
    sound: !cookies.includes('sound=0'),
    showObjective: !cookies.includes('showObjective=0'),
    showAnalysis: cookies.includes('showAnalysis=1'),
    showAfterDrill: !cookies.includes('showAfterDrill=0'),
  }
}

export type Preferences = ReturnType<typeof savedPreferences>

export function savePreferences({
  mates,
  shuffle,
  ...preferences
}: Preferences) {
  function save(name: string, value: number | string) {
    document.cookie = `${name}=${value}; Max-Age=31536000; Path=/; SameSite=Lax`
  }
  save('shuffle', shuffle.join('-'))
  for (const [name, enabled] of Object.entries(preferences))
    save(name, Number(enabled))
  for (const { id, seconds } of mates) save('mate-' + id, seconds)
}

export function savedPreferences() {
  const cookies = document.cookie.split(/; */)
  return {
    opponentClock: !cookies.includes('opponentClock=0'),
    sound: !cookies.includes('sound=0'),
    showObjective: !cookies.includes('showObjective=0'),
    showAnalysis: cookies.includes('showAnalysis=1'),
  }
}

export type Preferences = ReturnType<typeof savedPreferences>

export function savePreferences(preferences: Preferences) {
  for (const [name, enabled] of Object.entries(preferences)) {
    document.cookie = `${name}=${Number(enabled)}; Max-Age=31536000; Path=/; SameSite=Lax`
  }
}

import type { Backend, Response } from './maia'

const defaultBackend: Backend = 'gpu' in navigator ? 'webgpu' : 'wasm'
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

let worker: Worker | undefined
let backend = defaultBackend
let serial = 0
let pending: ((result: Response | undefined) => void) | undefined

function stop() {
  worker?.terminate()
  worker = undefined
  pending?.(undefined)
  pending = undefined
}

export function warmMaia(fen: string) {
  if (!worker) void predict([fen], blitzRating())
}

export function selectBackend(next: Backend) {
  if (next !== backend) stop()
  backend = next
}

export function currentBackend() {
  return backend
}

export function predict(
  fens: string[],
  rating: number,
): Promise<Response | undefined> {
  if (!worker) {
    worker = new Worker(new URL('./maia.worker.ts', import.meta.url), {
      type: 'module',
    })
  }
  const engine = worker
  pending?.(undefined)
  const id = ++serial
  return new Promise((resolve) => {
    pending = resolve
    function failed() {
      if (worker !== engine || id !== serial) return
      pending = undefined
      stop()
      if (backend === 'webgpu') {
        backend = 'wasm'
        resolve(predict(fens, rating))
      } else resolve(undefined)
    }
    engine.onerror = failed
    engine.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.id !== id) return
      if (data.error) return failed()
      pending = undefined
      resolve(data)
    }
    engine.postMessage({ id, backend, fens, rating })
  })
}

import { readdirSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { Chess } from 'chess.js'

const assets = readdirSync('dist/assets')
const asset = (start, end) =>
  '/assets/' +
  assets.find((name) => name.startsWith(start) && name.endsWith(end))
const stockfish =
  asset('stockfish', '.js') +
  '#' +
  encodeURIComponent(asset('stockfish', '.wasm'))
const maia = asset('maia.worker', '.js')
const game = new Chess('4r1k1/5pp1/7p/3P4/3K4/8/5PPP/4R3 b - - 0 34')
const fens = game.moves({ verbose: true }).map((m) => m.after)
if (fens.length < 10) throw new Error('Expected at least ten candidate replies')
const server = await preview({ preview: { host: '127.0.0.1', port: 4199 } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  console.log('Chrome', browser.version())
  const results = []
  for (const backend of ['webgpu', 'wasm']) {
    const page = await browser.newPage()
    await page.goto(server.resolvedUrls.local[0])
    const metrics = await page.evaluate(
      async ({ maia, stockfish, fens, backend }) => {
        const sf = new Worker(stockfish)
        await new Promise((resolve, reject) => {
          sf.onmessage = ({ data }) => {
            if (data === 'uciok') sf.postMessage('isready')
            if (data === 'readyok') {
              sf.postMessage('position startpos')
              sf.postMessage('go infinite')
            }
            if (data.startsWith('info depth ')) resolve()
          }
          sf.onerror = () => reject(new Error('Stockfish failed'))
          sf.postMessage('uci')
          setTimeout(() => reject(new Error('Stockfish timeout')), 10000)
        })
        const start = performance.now()
        const w = new Worker(maia, { type: 'module' })
        let id = 0
        function run(n) {
          return new Promise((resolve, reject) => {
            const timer = setTimeout(
              () => reject(new Error('Maia timeout')),
              20000,
            )
            w.onmessage = ({ data }) => {
              clearTimeout(timer)
              if (data.error) reject(new Error(data.error))
              else resolve(data)
            }
            w.onerror = (e) => reject(new Error(e.message))
            w.postMessage({
              backend,
              id: id++,
              rating: 1800,
              fens: fens.slice(0, n),
            })
          })
        }
        const first = await run(1)
        const cold = performance.now() - start
        const rows = []
        for (const n of [1, 5, 10]) {
          for (let i = 0; i < 3; i++) await run(n)
          const times = [],
            inference = []
          for (let i = 0; i < 30; i++) {
            const t = performance.now()
            const result = await run(n)
            times.push(performance.now() - t)
            inference.push(result.inference)
          }
          times.sort((a, b) => a - b)
          inference.sort((a, b) => a - b)
          rows.push({
            backend,
            n,
            firstMs: Math.round(cold),
            inferenceMs: ((inference[14] + inference[15]) / 2).toFixed(1),
            roundTripMs: ((times[14] + times[15]) / 2).toFixed(1),
            p95Ms: times[28].toFixed(1),
          })
        }
        const { predictions } = await run(10)
        w.terminate()
        sf.terminate()
        return { rows, predictions }
      },
      { maia, stockfish, fens, backend },
    )
    console.table(metrics.rows)
    results.push(
      metrics.predictions.flatMap((moves) =>
        moves
          .sort((a, b) => a.san.localeCompare(b.san))
          .map((m) => m.probability),
      ),
    )
    await page.close()
  }
  console.log(
    'Max absolute per-move probability difference',
    Math.max(...results[0].map((x, i) => Math.abs(x - results[1][i]))),
  )
} finally {
  await browser.close()
  server.httpServer.close()
}

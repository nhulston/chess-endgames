import * as ort from 'onnxruntime-web'
import binary from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { Chess } from 'chess.js'
import { encode, decode, type Request, type Response } from './model'

ort.env.logLevel = 'error'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(binary, location.href).href }
let session: ort.InferenceSession | undefined

async function predict({
  id,
  fens,
  rating,
  backend,
}: Request): Promise<Response> {
  const start = performance.now()
  session ??= await ort.InferenceSession.create('/maia3-5m.fp32.onnx', {
    executionProviders: [backend],
  })
  const load = performance.now() - start
  const n = fens.length
  const boards = fens.map((fen) => new Chess(fen))
  const tokens = new Float32Array(n * 768)
  boards.forEach((b, i) => encode(b, tokens, i * 768))
  const elo = new ort.Tensor('float32', new Float32Array(n).fill(rating), [n])
  const inputs = {
    tokens: new ort.Tensor('float32', tokens, [n, 64, 12]),
    elo_self: elo,
    elo_oppo: elo,
  }
  const t = performance.now()
  const output = await session.run(inputs, ['logits_move'])
  const inference = performance.now() - t
  const logits = output.logits_move.data as Float32Array
  const predictions = boards.map((b, i) =>
    decode(b, logits.subarray(i * 4352, (i + 1) * 4352)),
  )
  return { id, load, inference, predictions, total: performance.now() - start }
}
let pending: Request | undefined
let busy = false
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  pending = data
  if (busy) return
  busy = true
  while (pending) {
    const next: Request = pending
    pending = undefined
    try {
      self.postMessage(await predict(next))
    } catch (error) {
      self.postMessage({ id: next.id, error: String(error) })
    }
  }
  busy = false
}

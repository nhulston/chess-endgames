export type Tables = {
  memory: WebAssembly.Memory
  FEN: WebAssembly.Global
  probe: (length: number) => number
}

export function probe(tables: Tables, fen: string) {
  if (fen.length > 128) return
  const input = new Uint8Array(tables.memory.buffer, tables.FEN.value, 128)
  new TextEncoder().encodeInto(fen, input)
  const result = tables.probe(fen.length)
  if (result === -1 || result === 0 || result === 1) return result
}

// The thread that draws the 3D models. See host.ts.
//
// The models paint some of their own surfaces on a canvas (soil grain, windows, ripples) and were written for a page. A
// thread has no page, so the two or three things they ask of one are answered here, and nothing else has to change.
import type { ToHost } from './messages'

const scope = globalThis as unknown as { document?: unknown; window?: unknown; postMessage: (m: unknown, t?: Transferable[]) => void; onmessage: ((e: MessageEvent<ToHost>) => void) | null }
if (typeof document === 'undefined') {
  const make = (tag: string) => { if (tag === 'canvas') return new OffscreenCanvas(300, 150); throw new Error(`a drawing thread cannot make <${tag}>`) }
  scope.document = { createElement: make, createElementNS: (_: string, tag: string) => make(tag) }
}
scope.window ??= globalThis

const queue: ToHost[] = []
let host: ((m: ToHost) => void) | null = null
scope.onmessage = (e) => { if (host) host(e.data); else queue.push(e.data) }
// loaded after the lines above, because the 3D library looks for a page the moment it is read
void import('./host').then(({ createHost }) => {
  host = createHost((m, t) => scope.postMessage(m, t ?? []))
  for (const m of queue.splice(0)) host(m)
}).catch((err) => { for (const m of queue.splice(0)) scope.postMessage({ t: 'failed', id: m.id, why: String(err) }) })

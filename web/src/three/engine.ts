import { perfMeter, PHONE, startLevel, type Level } from './governor'
import type { FromHost, Look, ToHost } from './messages'

// The page's side of the 3D engine. The models are built and drawn in a thread of their own (host.ts says how); the page
// only sends it small messages and moves labels about. So the page never waits for a model: measured on a phone six
// times slower than a laptop, one model used to stop the page for four to seven seconds, in freezes of up to two and a
// half. A browser that cannot draw from a thread (Safari before 17) runs the same code in the page, as it always did.

type Listener = (m: FromHost) => void
type Port = { send: (m: ToHost, transfer?: Transferable[]) => void; thread: boolean }

const listeners = new Map<number, Listener>()
const hear = (m: FromHost) => { if ('id' in m) listeners.get(m.id)?.(m) }
let port: Promise<Port> | null = null
let nextId = 1

/** Can this browser draw 3D from a thread? Asked once, with a real try: Safari 16 has the parts but not the 3D. */
function canThread(): boolean {
  try {
    if (import.meta.env.VITE_ROUTES === 'hash') return false                  // the one-file preview has no second file to load
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch { return false }
}

const inPage = (): Promise<Port> => import('./host').then(({ createHost }) => { const host = createHost((m) => queueMicrotask(() => hear(m))); return { send: (m) => host(m), thread: false } })

function start(): Promise<Port> {
  if (!canThread()) return inPage()
  return new Promise((resolve) => {
    let w: Worker
    try { w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module', name: 'apfc-3d' }) } catch { resolve(inPage()); return }
    w.onmessage = (e: MessageEvent<FromHost>) => hear(e.data)
    // a thread that dies takes its models with it: each falls back to its picture
    w.onerror = (e) => { console.error('[3D] the drawing thread stopped:', e.message); for (const [id, f] of listeners) f({ t: 'failed', id, why: e.message || 'the drawing thread stopped' }) }
    resolve({ send: (m, t) => w.postMessage(m, t ?? []), thread: true })
  })
}

/** The engine is one thread the whole page shares. Whoever asks first starts it. */
export const loadEngine = () => (port ??= start())

export type Model = { send: (m: Omit<ToHost, 'id'> & { t: ToHost['t'] }) => void; end: () => void; thread: boolean }

/** Open a model on a canvas. `calls` names the functions in `params` the model may call back; they stay in the page. */
export async function openModel(o: { scene: string; params: object; canvas: HTMLCanvasElement; w: number; h: number; level: Level; floor: Level; mode: 'inline' | 'explore'; look: Look; reduced: boolean; light: boolean }, on: Listener): Promise<Model> {
  const p = await loadEngine(), id = nextId++
  const calls = Object.entries(o.params).filter(([, v]) => typeof v === 'function').map(([k]) => k)
  listeners.set(id, on)
  const canvas = p.thread ? o.canvas.transferControlToOffscreen() : o.canvas
  p.send({ t: 'open', id, scene: o.scene, params: plain(o.params), calls, canvas, w: o.w, h: o.h, dpr: window.devicePixelRatio || 1, level: o.level, floor: o.floor, mode: o.mode, look: o.look, reduced: o.reduced, light: o.light }, p.thread ? [canvas as OffscreenCanvas] : [])
  perfMeter.update({ live: listeners.size })
  return {
    thread: p.thread,
    send: (m) => p.send({ ...m, id } as ToHost),
    end: () => { listeners.delete(id); perfMeter.update({ live: listeners.size }) },
  }
}
/** What can cross to the thread: everything but the functions. */
export const plain = (params: object) => Object.fromEntries(Object.entries(params).filter(([, v]) => typeof v !== 'function'))

/** The page's theme, for the model's stand and accent. */
export function readLook(): Look {
  const cs = getComputedStyle(document.documentElement), g = (k: string, f: string) => cs.getPropertyValue(k).trim() || f
  return { dark: document.documentElement.classList.contains('dark'), accent: g('--chart-1', '#2563EB'), accent2: g('--chart-2', '#D2457F') }
}

/** Resolves when the page's own files have arrived (the load event): a chart's engine fetched before that competes with
 *  the page for the connection. */
let loaded: Promise<void> | null = null
export function afterLoad(): Promise<void> {
  return (loaded ??= new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve()
    else window.addEventListener('load', () => resolve(), { once: true })
  }))
}

/** True where fetching a model ahead of need would cost the reader: data saver is on, or the line is slow. */
export function sparing(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return !!c?.saveData || /(^|-)2g$/.test(c?.effectiveType ?? '')
}

/** Start the engine and fetch a model's files into the browser's own store, without drawing anything. Asked for when a
 *  reader's pointer is on the way to "Explore in 3D". Safe to call often. */
export async function prime(scene: string) {
  if (sparing()) return
  const p = await loadEngine()
  p.send({ t: 'prime', id: 0, scene, light: PHONE || startLevel() < 3 })
}

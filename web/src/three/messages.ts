import type { Level } from './governor'

// What the page and the drawing thread say to each other. Everything here is plain data, because it crosses from one
// thread to another: no functions, no page elements.

/** Where a label sits. `off` and `face`: how many metres away a reader who asks to stand there is put, and on which side (degrees from south, turning east). `from` names the spot itself instead, as x and z, and `look` what the reader faces there when it is not the label. */
export type Anchor = { id: string; x: number; y: number; z: number; off?: number; face?: number; from?: [number, number]; look?: [number, number, number] }
export type Look = { dark: boolean; accent: string; accent2: string }
/** The land's height on a coarse grid over the model's `w` by `d` top, so a hand never flies through a hill. */
export type Floor = { w: number; d: number; nx: number; ny: number; y: Float32Array
  /** Banks and walls a reader on foot goes over: a line of x, z pairs, half its width on top, the height of that top, and how far out a side runs for each step down. */
  solids?: { at: number[]; half: number; top: number; run: number
    /** A level step half way down each side: how far out it begins, and how wide it is. */
    shelf?: [from: number, wide: number]
    /** Not a line but the outline of a flat top, such as a quay. */
    flat?: boolean }[]
  /** Halls nobody walks through: outlines as x, z pairs. */
  shut?: number[][]
  /** Where houses stand, as a map of the place's top: one bit to a square of a few metres, row by row from the north. */
  homes?: { nx: number; ny: number; bits: Uint8Array } }
/** Where the reader's hand has put the camera: its position, and the point it looks at. */
export type Pose = [number, number, number, number, number, number]

export type ToHost =
  | { t: 'open'; id: number; scene: string; params: unknown; calls: string[]; canvas: OffscreenCanvas | HTMLCanvasElement; w: number; h: number; dpr: number; level: Level; floor: Level; mode: 'inline' | 'explore'; look: Look; reduced: boolean; light: boolean }
  /** Fetch a model's files, so that opening it finds them on the device. */
  | { t: 'prime'; id: number; scene: string; light: boolean }
  | { t: 'size'; id: number; w: number; h: number; dpr: number }
  | { t: 'params'; id: number; params: unknown }
  /** On screen and not covered: draw. Off screen: stop, and keep the last picture. */
  | { t: 'run'; id: number; on: boolean }
  | { t: 'pose'; id: number; p: Pose; fov?: number }
  | { t: 'pick' | 'hover'; id: number; x: number; y: number }
  /** Asks for a still picture of the model, then lets it go. */
  | { t: 'release'; id: number }
  | { t: 'close'; id: number }

export type FromHost =
  /** The model is on screen for the first time, framed as its maker meant it. */
  | { t: 'up'; id: number; pose: Pose; fov: number; bounds: [number, number, number, number, number, number]; floor: Floor | null; metre: number; ms: { load: number; build: number; first: number }; programs: [made: number, after: number] }
  /** (`programs`: how many were made in the background, and how many there were after the first frame. The two must agree.)
   *  A frame was drawn: the view it was drawn from (projection times view), and where the labels' points are. */
  | { t: 'frame'; id: number; m: number[]; anchors: Anchor[] | null }
  /** The model has come to rest: this is its finished picture, and nothing is drawn until something moves it. */
  | { t: 'rest'; id: number }
  | { t: 'level'; id: number; level: Level }
  | { t: 'lost'; id: number; level: Level }
  | { t: 'failed'; id: number; why: string }
  | { t: 'still'; id: number; blob: Blob | null }
  /** The model calls back: a district was tapped, a building was pointed at. */
  | { t: 'call'; id: number; name: string; args: unknown[] }
  | { t: 'work'; ms: number; live: number }

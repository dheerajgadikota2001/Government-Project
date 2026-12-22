import type { Place, Px } from '../place'

// What stands on each real place, traced by hand from the newest satellite picture (public/space).
//
// Every point is in the picture's own dots, 1200 across and 900 down, so anyone can lay this list over the picture and
// check it. Only what the picture shows is here. Two things a picture from above cannot give are drawn, not measured,
// and the note under the model says so: how high each thing stands, and how wide the slopes of a bank are.
// A gated spillway's number of gates is from the project's own papers (Polavaram: 48).

const row = (x0: number, y0: number, dx: number, dy: number, nx: number, ny: number) => Array.from({ length: nx * ny }, (_, i) => [x0 + (i % nx) * dx, y0 + Math.floor(i / nx) * dy] as Px)
/** Tower blocks 24 m square; the shadows on the picture say they are tall. */
const towers = (at: Px[], h: number) => at.map(([x, y]) => [x, y, 26, 24, h, 0] as [number, number, number, number, number, number])

export const PLACES: Record<string, Place> = {
  polavaram: {
    vert: 1.25,
    view: { az: -0.32, el: 0.62, box: [180, 210, 960, 760], top: 60 },
    structures: [
      { kind: 'gates', a: [262, 291], b: [447, 341], n: 48, top: 55, depth: 46 },
      // the upper outer bank, the wide bank across the gap, the lower outer bank
      { kind: 'bank', at: [[492, 400], [600, 387], [700, 379], [800, 372], [846, 372], [900, 404]], crest: 16, top: 44, slope: 2.2, look: 'earth', road: true, berm: true },
      { kind: 'bank', at: [[518, 452], [600, 470], [690, 490], [752, 499], [812, 492], [872, 474]], crest: 70, top: 34, slope: 2, look: 'earth', berm: true },
      { kind: 'bank', at: [[514, 503], [545, 550], [590, 595], [640, 629], [704, 657]], crest: 12, top: 31, slope: 2, look: 'earth', road: true, smooth: true },
      { kind: 'bank', at: [[402, 812], [450, 784], [500, 746], [548, 703]], crest: 9, top: 19, slope: 1.8, look: 'earth', road: true, smooth: true },
    ],
    pins: [{ id: 'spillway', at: [350, 312], up: 66 }, { id: 'middle', at: [690, 490], up: 40 }, { id: 'upper', at: [760, 374], up: 50 }, { id: 'lower', at: [600, 602], up: 36 }],
  },
  ramayapatnam: {
    vert: 2.2,
    view: { az: -0.42, el: 0.6, box: [230, 160, 930, 760], top: 26 },
    structures: [
      { kind: 'bank', at: [[345, 734], [440, 724], [560, 716], [670, 709], [728, 690], [770, 650], [795, 600], [815, 510], [840, 400], [863, 300], [889, 190]], crest: 11, top: 9, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[306, 372], [420, 360], [520, 350], [640, 338]], crest: 9, top: 8, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'slab', at: [[427, 462], [439, 462], [463, 688], [451, 690]], top: 7.5, look: 'quay' },
      { kind: 'bank', at: [[456, 695], [602, 684]], crest: 7, top: 4.5, slope: 1.4, look: 'rock' },
      { kind: 'boats', items: [[437, 417, 38, 80], [508, 386, 34, 20], [597, 414, 40, 95], [700, 515, 60, 92], [483, 645, 78, 20]] },
      { kind: 'blocks', look: 'shed', items: [[243, 628, 60, 34, 12, 0], [262, 664, 70, 38, 12, 0], [240, 703, 40, 40, 10, 0], [200, 684, 70, 20, 9, 0], [206, 630, 50, 18, 9, 0]] },
    ],
    pins: [{ id: 'south', at: [815, 510], up: 14 }, { id: 'north', at: [540, 349], up: 13 }, { id: 'berth', at: [446, 575], up: 14 }, { id: 'filled', at: [385, 500], up: 8 }],
  },
  machilipatnam: {
    vert: 2.4,
    view: { az: 0.5, el: 0.56, box: [380, 70, 1010, 640], top: 26 },
    structures: [
      { kind: 'bank', at: [[690, 458], [720, 468], [756, 465], [800, 445], [850, 412], [900, 372], [950, 325], [1000, 277]], crest: 14, top: 9, slope: 1.7, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[888, 99], [925, 127]], crest: 9, top: 8, slope: 1.6, look: 'rock', smooth: true, head: true },
      { kind: 'bank', at: [[566, 372], [610, 388], [654, 411]], crest: 10, top: 6, slope: 1.6, look: 'earth', road: true },
      { kind: 'slab', at: [[571, 376], [582, 380], [534, 488], [523, 484]], top: 6, look: 'quay' },
      { kind: 'slab', at: [[640, 411], [652, 415], [604, 503], [592, 499]], top: 6, look: 'quay' },
      { kind: 'boats', items: [[637, 318, 40, 70], [622, 372, 36, 30], [713, 275, 40, 45]] },
    ],
    pins: [{ id: 'south', at: [900, 372], up: 14 }, { id: 'basin', at: [650, 270], up: 6 }, { id: 'berth', at: [553, 432], up: 12 }],
  },
  mulapeta: {
    vert: 2.2,
    view: { az: 0.42, el: 0.6, box: [330, 190, 960, 690], top: 26 },
    structures: [
      { kind: 'bank', at: [[468, 498], [500, 570], [530, 600], [562, 616], [602, 620], [642, 605], [700, 567], [800, 503], [880, 455], [910, 437]], crest: 11, top: 9, slope: 1.7, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[778, 243], [820, 292], [858, 343]], crest: 9, top: 8, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'slab', at: [[477, 469], [534, 423], [542, 430], [485, 478]], top: 7, look: 'quay' },
      { kind: 'bank', at: [[480, 489], [509, 528]], crest: 6, top: 4, slope: 1.4, look: 'rock' },
      { kind: 'boats', items: [[524, 547, 36, 30], [503, 463, 40, -38]] },
    ],
    pins: [{ id: 'south', at: [760, 528], up: 14 }, { id: 'north', at: [820, 292], up: 13 }, { id: 'berth', at: [510, 450], up: 13 }],
  },
  veligonda: {
    vert: 2,
    view: { az: 0.8, el: 0.5, box: [540, 190, 850, 640], top: 300 },
    structures: [
      { kind: 'bank', at: [[688, 489], [717, 450]], crest: 14, top: 222, slope: 0.8, look: 'concrete', road: true },
      { kind: 'bank', at: [[769, 297], [762, 322]], crest: 14, top: 222, slope: 0.8, look: 'concrete', road: true },
    ],
    pins: [{ id: 'lake', at: [640, 420], up: 12 }, { id: 'dam', at: [703, 470], up: 40 }, { id: 'dam2', at: [766, 310], up: 40 }],
  },
  amaravati: {
    vert: 2,
    view: { az: -0.3, el: 0.56, box: [240, 160, 900, 640], top: 60 },
    structures: [
      { kind: 'blocks', look: 'tower', items: [
        ...towers(row(281, 203, 6.2, 5, 2, 4), 46), ...towers(row(349.5, 183, 6, 5, 2, 4), 48), ...towers(row(370, 184, 6, 5, 2, 4), 46),
        ...towers([...row(301, 532, 6.4, 6, 2, 3), ...row(301, 563, 6.4, 6, 2, 5)], 40), ...towers(row(321, 530, 6.6, 6, 2, 10), 40),
        ...towers(row(348, 603, 6, 5.2, 2, 3), 34), ...towers(row(368.5, 603, 6, 5.2, 2, 3), 34),
      ] },
      { kind: 'blocks', look: 'plain', items: [
        ...row(282.5, 224, 2.9, 4.1, 10, 11).map(([x, y]) => [x, y, 15, 15, 7, 0] as [number, number, number, number, number, number]),
        ...row(350, 231, 5.2, 4.2, 6, 5).map(([x, y]) => [x, y, 18, 16, 7, 0] as [number, number, number, number, number, number]),
        ...row(350, 255, 5.2, 4.2, 6, 4).map(([x, y]) => [x, y, 18, 16, 7, 0] as [number, number, number, number, number, number]),
        ...row(350, 430, 5, 4.1, 6, 8).map(([x, y]) => [x, y, 18, 16, 7, 0] as [number, number, number, number, number, number]),
        [314, 211, 60, 60, 14, 0], [303, 455, 80, 70, 16, 0], [303, 439, 60, 60, 14, 0], [324, 436, 100, 100, 12, 0], [327, 374, 130, 110, 12, 0], [316, 373, 120, 100, 12, 0], [338, 373, 110, 100, 10, 0], [287, 394, 110, 100, 14, 0], [325, 534, 90, 70, 12, 0],
      ] },
      { kind: 'bridge', at: [[985, 408], [1040, 312], [1078, 234], [1120, 162]], width: 32, top: 36, step: 60 },
    ],
    pins: [{ id: 'towers', at: [362, 190], up: 78 }, { id: 'homes', at: [296, 246], up: 30 }, { id: 'plots', at: [660, 330], up: 14 }, { id: 'bridge', at: [1050, 292], up: 46 }],
  },
  gandikota: {
    vert: 1.3,
    view: { az: -0.78, el: 0.5, box: [300, 300, 700, 640], top: 330 },
    structures: [{ kind: 'bank', at: [[437, 480], [461, 526]], crest: 12, top: 220, slope: 0.7, look: 'concrete', road: true }],
    pins: [{ id: 'dam', at: [449, 503], up: 60 }, { id: 'lake', at: [345, 610], up: 12 }, { id: 'gorge', at: [900, 268], up: 30 }],
  },
  'kadapa-steel': {
    vert: 1.6,
    view: { az: -0.3, el: 0.58, box: [180, 150, 1080, 760], top: 190 },
    structures: [{ kind: 'blocks', look: 'shed', items: [[281, 237, 60, 40, 9, 30], [424, 349, 70, 40, 9, 30], [981, 393, 34, 26, 7, 0]] }],
    pins: [{ id: 'cleared', at: [880, 440], up: 14 }, { id: 'old', at: [340, 420], up: 14 }],
  },
  odalarevu: {
    vert: 2,
    view: { az: -0.34, el: 0.6, box: [330, 240, 900, 700], top: 40 },
    structures: [
      { kind: 'tanks', items: [[634, 361, 26, 17], [647, 355, 24, 17], [627, 373, 16, 13], [611, 376, 18, 14], [600, 388, 18, 14], [609, 384, 18, 14], [674, 344, 17, 12], [681, 340, 18, 12], [689, 335, 18, 12], [702, 337, 14, 10], [677, 322, 15, 10], [713, 319, 10, 9], [718, 327, 12, 9],
        [731, 321, 11, 8], [739, 325, 11, 8], [727, 372, 13, 9], [735, 367, 13, 9], [552, 456, 22, 15], [568, 452, 16, 12], [573, 460, 17, 12], [558, 467, 20, 14], [526, 491, 17, 12], [530, 499, 17, 12], [487, 426, 13, 9], [502, 418, 13, 9], [530, 419, 13, 9], [634, 417, 13, 9]] },
      { kind: 'blocks', look: 'shed', items: [[702, 416, 82, 18, 10, 24], [628, 464, 18, 96, 11, 28], [521, 474, 82, 36, 12, 22], [592, 358, 62, 20, 10, 24], [650, 371, 70, 14, 9, 24], [500, 567, 56, 14, 7, 12], [513, 594, 44, 16, 7, 22], [560, 440, 60, 18, 10, 24], [506, 446, 74, 34, 11, 24], [541, 432, 60, 20, 10, 30]] },
      ...([[[440, 804], [452, 836]], [[529, 751], [545, 788]], [[604, 704], [618, 741]], [[754, 634], [767, 664]], [[852, 596], [867, 627]], [[942, 541], [958, 578]], [[1037, 499], [1052, 526]]] as Px[][]).map((at) => ({ kind: 'bank' as const, at, crest: 5, top: 3.5, slope: 1.3, look: 'rock' as const })),
    ],
    pins: [{ id: 'terminal', at: [600, 430], up: 34 }, { id: 'tanks', at: [640, 357], up: 30 }, { id: 'walls', at: [690, 660], up: 10 }],
  },
}

import type { Place, Px } from '../place'
import type { Six, Structure } from '../place-works'

// What stands on each real place, traced by hand from the newest satellite picture (public/3d/p).
//
// Every point is in the picture's own dots, 1200 across and 900 down, so anyone can lay this list over the picture and
// check it. Only what the picture shows is here. How high a thing stands cannot be seen from above: a dam's top is taken
// from the ground it was built against, which the elevation survey did measure, and the rest is drawn as such works are
// usually built. The note under each model says so. A gated spillway's number of gates is from the project's own papers
// where they print it (Polavaram: 48); elsewhere the gates are drawn evenly and no number is given in words.

/** The trees usual in each part of the state. */
/** At Polavaram (six metres to a picture dot): a concrete wall five metres thick that stands in the river, from one spot to another. */
const divide = ([[ax, ay], [bx, by]]: [Px, Px]): Structure => { const l = Math.hypot(bx - ax, by - ay), sx = (-(by - ay) / l) * 0.42, sy = ((bx - ax) / l) * 0.42; return { kind: 'slab', at: [[ax + sx, ay + sy], [bx + sx, by + sy], [bx - sx, by - sy], [ax - sx, ay - sy]], top: 32 } }
const DELTA = { broad: 5, palm: 2.4, airy: 2, old: 1 }, COAST = { palm: 4, airy: 3, broad: 3 }, NORTH = { broad: 5, palm: 1.6, airy: 2, old: 1 }, DRY = { airy: 5, broad: 3, old: 1.5, palm: 0.25 }

const row = (x0: number, y0: number, dx: number, dy: number, nx: number, ny: number) => Array.from({ length: nx * ny }, (_, i) => [x0 + (i % nx) * dx, y0 + Math.floor(i / nx) * dy] as Px)
/** A running track or its field: two straights and two half circles, `w` and `h` half its width and length. */
const oval = (x: number, y: number, w: number, h: number): Px[] => Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x + c * w, y + s * w + (s >= 0 ? 1 : -1) * (h - w)] as Px })
/** Tower blocks 24 m square; the shadows on the picture say they are tall. */
const towers = (at: Px[], h: number) => at.map(([x, y]) => [x, y, 26, 24, h, 0] as Six)

export const PLACES: Record<string, Place> = {
  polavaram: {
    view: { az: -0.32, el: 0.44, box: [200, 240, 900, 700], top: 60 },
    trees: DELTA,
    structures: [
      // on 10 December six of the gates were open: the picture shows the white water below them
      { kind: 'gates', a: [262, 291], b: [447, 341], n: 48, top: 55, depth: 46, open: [{ bays: [8], wide: 24, long: 42 }, { bays: [20], wide: 24, long: 42 }, { bays: [36, 37], wide: 54, long: 95 }, { bays: [41, 42], wide: 42, long: 125 }] },
      // the walls that divide the river below the gates, each some ninety metres long; their shadows make them some eighteen metres high above the water
      ...([[[299.9, 309], [296.1, 324.5]], [[326.6, 315.5], [324.6, 330.5]], [[359, 324.5], [356.4, 340]], [[383.6, 330], [380.6, 346.5]]] as [Px, Px][]).map(divide),
      // two islets of soil, and a low bund that reaches into the river
      { kind: 'bank', at: [[321.8, 342.5], [326, 343.5], [330.6, 344.7]], crest: 3, top: 16.2, slope: 3.6, look: 'earth', smooth: true, fall: [26, 26], islet: true },
      { kind: 'bank', at: [[306.6, 369], [310.2, 369.8]], crest: 3, top: 15.8, slope: 3.6, look: 'earth', smooth: true, fall: [11, 11], islet: true },
      { kind: 'bank', at: [[558, 889.5], [580, 889], [600, 887.6], [606, 887.3], [611, 890.5]], crest: 8, top: 15.6, slope: 2.6, look: 'earth', smooth: true, fall: [14, 20], islet: true },
      // the upper outer bank, the wide bank across the gap, the lower outer bank
      { kind: 'bank', at: [[492, 400], [600, 387], [700, 379], [800, 372], [846, 372], [900, 404]], crest: 16, top: 44, slope: 2.2, look: 'earth', road: true, berm: true },
      { kind: 'bank', at: [[518, 452], [600, 470], [690, 490], [752, 499], [812, 492], [872, 474]], crest: 70, top: 34, slope: 2, look: 'earth', berm: true },
      { kind: 'bank', at: [[514, 503], [545, 550], [590, 595], [640, 629], [704, 657]], crest: 12, top: 31, slope: 2, look: 'earth', road: true, smooth: true },
      { kind: 'bank', at: [[402, 812], [450, 784], [500, 746], [548, 703]], crest: 9, top: 19, slope: 1.8, look: 'earth', road: true, smooth: true },
    ],
    pins: [{ id: 'spillway', at: [350, 312], up: 66, off: 260, face: -15 }, { id: 'middle', at: [690, 490], up: 40, off: 230, face: -13 }, { id: 'upper', at: [760, 374], up: 50, along: 220 }, { id: 'lower', at: [600, 602], up: 36, along: 200 }],
  },
  ramayapatnam: {
    industry: true,
    view: { az: -0.42, el: 0.40, box: [250, 200, 900, 740], top: 20 },
    trees: COAST,
    structures: [
      { kind: 'bank', at: [[345, 734], [440, 724], [560, 716], [670, 709], [728, 690], [770, 650], [795, 600], [815, 510], [840, 400], [863, 300], [889, 190]], crest: 11, top: 9, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[306, 372], [420, 360], [520, 350], [640, 338]], crest: 9, top: 8, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'slab', at: [[427, 462], [439, 462], [463, 688], [451, 690]], top: 7.5 },
      { kind: 'bank', at: [[456, 695], [602, 684]], crest: 7, top: 4.5, slope: 1.4, look: 'rock' },
      { kind: 'boats', items: [[437, 417, 38, 80], [508, 386, 34, 20], [597, 414, 40, 95], [700, 515, 60, 92], [483, 645, 78, 20]] },
      { kind: 'blocks', look: 'shed', items: [[243, 628, 60, 34, 12, 0], [262, 664, 70, 38, 12, 0], [240, 703, 40, 40, 10, 0], [200, 684, 70, 20, 9, 0], [206, 630, 50, 18, 9, 0]] },
    ],
    pins: [{ id: 'south', at: [815, 510], up: 14, along: -190 }, { id: 'north', at: [540, 349], up: 13, along: -170 }, { id: 'berth', at: [446, 575], up: 14, off: 130, face: 6 }, { id: 'filled', at: [385, 500], up: 8, off: 150 }],
  },
  machilipatnam: {
    industry: true,
    view: { az: 0.5, el: 0.38, box: [420, 150, 980, 560], top: 20 },
    trees: COAST,
    structures: [
      { kind: 'bank', at: [[690, 458], [720, 468], [756, 465], [800, 445], [850, 412], [900, 372], [950, 325], [1000, 277]], crest: 14, top: 9, slope: 1.7, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[888, 99], [925, 127]], crest: 14, top: 8, slope: 1.6, look: 'rock', smooth: true, head: true },
      { kind: 'bank', at: [[920.5, 123.2], [929.5, 130]], crest: 46, top: 7.4, slope: 1.6, look: 'rock', smooth: true },      // it ends in a broad round head of pale stones, some ninety metres across
      { kind: 'bank', at: [[566, 372], [610, 388], [654, 411]], crest: 10, top: 6, slope: 1.6, look: 'earth', road: true },
      { kind: 'slab', at: [[571, 376], [582, 380], [534, 488], [523, 484]], top: 6 },
      { kind: 'slab', at: [[640, 411], [652, 415], [604, 503], [592, 499]], top: 6 },
      { kind: 'boats', items: [[637, 318, 40, 70], [622, 372, 36, 30], [713, 275, 40, 45]] },
    ],
    pins: [{ id: 'south', at: [900, 372], up: 14, along: -190 }, { id: 'basin', at: [650, 270], up: 6, from: [556, 424] }, { id: 'berth', at: [553, 432], up: 12, off: 130, face: -24 }],
  },
  mulapeta: {
    industry: true,
    view: { az: 0.42, el: 0.40, box: [380, 230, 900, 660], top: 20 },
    trees: COAST,
    structures: [
      { kind: 'bank', at: [[468, 498], [500, 570], [530, 600], [562, 616], [602, 620], [642, 605], [700, 567], [800, 503], [880, 455], [910, 437]], crest: 11, top: 9, slope: 1.7, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'bank', at: [[778, 243], [820, 292], [858, 343]], crest: 9, top: 8, slope: 1.6, look: 'rock', road: true, smooth: true, head: true },
      { kind: 'slab', at: [[477, 469], [534, 423], [542, 430], [485, 478]], top: 7 },
      { kind: 'bank', at: [[480, 489], [509, 528]], crest: 6, top: 4, slope: 1.4, look: 'rock' },
      { kind: 'boats', items: [[524, 547, 36, 30], [503, 463, 40, -38]] },
    ],
    pins: [{ id: 'south', at: [760, 528], up: 14, along: -190 }, { id: 'north', at: [820, 292], up: 13, along: -170 }, { id: 'berth', at: [510, 450], up: 13, off: 130, face: 130 }],
  },
  veligonda: {
    view: { az: 0.8, el: 0.33, box: [600, 250, 820, 560], top: 280 },
    trees: DRY,
    structures: [
      { kind: 'wall', at: [[685, 489.5], [718, 450]], crest: 9, top: 247, slope: 0.78 },
      { kind: 'wall', at: [[759, 324], [768.5, 299]], crest: 9, top: 247, slope: 0.78 },
    ],
    pins: [{ id: 'lake', at: [640, 420], up: 12, from: [701, 467.2] }, { id: 'dam', at: [703, 470], up: 40, off: 270, face: 50 }, { id: 'dam2', at: [766, 310], up: 40, off: 190, face: 69 }],
  },
  amaravati: {
    view: { az: -0.3, el: 0.38, box: [260, 170, 700, 560], top: 60 },
    trees: DELTA,
    structures: [
      { kind: 'blocks', look: 'tower', items: [
        ...towers(row(281, 203, 6.2, 5, 2, 4), 46), ...towers(row(349.5, 183, 6, 5, 2, 4), 48), ...towers(row(370, 184, 6, 5, 2, 4), 46),
        ...towers([...row(301, 532, 6.4, 6, 2, 3), ...row(301, 563, 6.4, 6, 2, 5)], 40), ...towers(row(321, 530, 6.6, 6, 2, 10), 40),
        ...towers(row(348, 603, 6, 5.2, 2, 3), 34), ...towers(row(368.5, 603, 6, 5.2, 2, 3), 34),
      ] },
      { kind: 'blocks', look: 'plain', items: [
        ...row(282.5, 224, 2.9, 4.1, 10, 11).map(([x, y]) => [x, y, 15, 15, 7, 0] as Six),
        ...row(350, 231, 5.2, 4.2, 6, 5).map(([x, y]) => [x, y, 18, 16, 7, 0] as Six),
        ...row(350, 255, 5.2, 4.2, 6, 4).map(([x, y]) => [x, y, 18, 16, 7, 0] as Six),
        ...row(350, 430, 5, 4.1, 6, 8).map(([x, y]) => [x, y, 18, 16, 7, 0] as Six),
        [314, 211, 60, 60, 14, 0], [303, 455, 80, 70, 16, 0], [303, 439, 60, 60, 14, 0], [324, 436, 100, 100, 12, 0], [327, 374, 130, 110, 12, 0], [316, 373, 120, 100, 12, 0], [338, 373, 110, 100, 10, 0], [287, 394, 110, 100, 14, 0], [325, 534, 90, 70, 12, 0],
      ] },
      { kind: 'bridge', at: [[985, 408], [1040, 312], [1078, 234], [1120, 162]], width: 32, top: 36, step: 60 },
    ],
    pins: [{ id: 'towers', at: [362, 190], up: 78, off: 200, face: -100 }, { id: 'homes', at: [296, 246], up: 30, off: 180, face: 200 }, { id: 'plots', at: [660, 330], up: 14, off: 140 }, { id: 'bridge', at: [1050, 292], up: 46, off: 220, face: 60 }],
  },
  gandikota: {
    view: { az: -0.78, el: 0.36, box: [340, 340, 640, 620], top: 280 },
    trees: DRY,
    structures: [{ kind: 'wall', at: [[458.5, 524], [439, 485]], crest: 9, top: 219, slope: 0.72 }],
    pins: [{ id: 'dam', at: [449, 503], up: 60, off: 230, face: 117 }, { id: 'lake', at: [345, 610], up: 12, off: 700, face: 40 }, { id: 'gorge', at: [900, 268], up: 30, off: 260, face: 0 }],
  },
  'kadapa-steel': {
    industry: true,
    view: { az: 0.5, el: 0.38, box: [330, 230, 960, 560], top: 175 },
    trees: DRY,
    structures: [{ kind: 'blocks', look: 'shed', items: [[281, 237, 60, 40, 9, 30], [424, 349, 70, 40, 9, 30], [981, 393, 34, 26, 7, 0]] }],
    pins: [{ id: 'cleared', at: [880, 440], up: 14, off: 170 }, { id: 'old', at: [340, 420], up: 14, off: 170 }],
  },
  odalarevu: {
    industry: true,
    view: { az: -0.34, el: 0.40, box: [400, 280, 860, 640], top: 30 },
    trees: { palm: 8, broad: 2, airy: 1 },
    structures: [
      { kind: 'tanks', items: [[634, 361, 26, 17], [647, 355, 24, 17], [627, 373, 16, 13], [611, 376, 18, 14], [600, 388, 18, 14], [609, 384, 18, 14], [674, 344, 17, 12], [681, 340, 18, 12], [689, 335, 18, 12], [702, 337, 14, 10], [677, 322, 15, 10], [713, 319, 10, 9], [718, 327, 12, 9],
        [731, 321, 11, 8], [739, 325, 11, 8], [727, 372, 13, 9], [735, 367, 13, 9], [552, 456, 22, 15], [568, 452, 16, 12], [573, 460, 17, 12], [558, 467, 20, 14], [526, 491, 17, 12], [530, 499, 17, 12], [487, 426, 13, 9], [502, 418, 13, 9], [530, 419, 13, 9], [634, 417, 13, 9]] },
      { kind: 'blocks', look: 'shed', items: [[702, 416, 82, 18, 10, 24], [628, 464, 18, 96, 11, 28], [521, 474, 82, 36, 12, 22], [592, 358, 62, 20, 10, 24], [650, 371, 70, 14, 9, 24], [500, 567, 56, 14, 7, 12], [513, 594, 44, 16, 7, 22], [560, 440, 60, 18, 10, 24], [506, 446, 74, 34, 11, 24], [541, 432, 60, 20, 10, 30]] },
      ...([[[433, 792], [440, 807], [452, 836]], [[525, 741], [531, 756], [545, 788]], [[600, 695], [607, 709], [618, 740]], [[752, 627], [757, 641], [768, 664]], [[846, 584], [852, 597], [867, 626]], [[937, 532], [943, 545], [958, 578]], [[1034, 489], [1038, 500], [1052, 526]]] as Px[][]).map((at) => ({ kind: 'bank' as const, at, crest: 5, top: 3.5, slope: 1.3, look: 'rock' as const })),
    ],
    pins: [{ id: 'terminal', at: [600, 430], up: 34, off: 170 }, { id: 'tanks', at: [640, 357], up: 30, off: 140 }, { id: 'walls', at: [761, 649], up: 7, from: [738, 638] }],
  },
  vamsadhara: {
    view: { az: 0.62, el: 0.36, box: [420, 300, 860, 740], top: 90 },
    trees: NORTH,
    structures: [
      { kind: 'bank', at: [[808, 306], [811, 420], [815, 545], [809, 585], [790, 612], [750, 633], [700, 655], [600, 688], [500, 722], [430, 748], [360, 775]], crest: 8, top: 67, slope: 2.4, look: 'earth', road: true, smooth: true },
      { kind: 'gates', a: [980, 215], b: [1045, 243], n: 30, top: 44, depth: 20, low: true },
    ],
    pins: [{ id: 'lake', at: [600, 430], up: 6, off: 900 }, { id: 'bank', at: [700, 655], up: 34, along: -260 }, { id: 'barrage', at: [1012, 229], up: 16, off: 160, face: 25 }],
  },
  'krishna-bridge': {
    view: { az: -0.55, el: 0.34, box: [420, 200, 720, 700], top: 40 },
    trees: DELTA,
    structures: [{ kind: 'bridge', at: [[716, 250], [686, 300.5], [640, 379], [606, 438], [560, 518], [510, 605], [470, 668], [442, 712], [415.5, 762]], width: 35, top: 31, step: 50, ramp: [260, 260], twin: true }],
    pins: [{ id: 'bridge', at: [606, 438], up: 20, off: 190, face: -70 }, { id: 'town', at: [1000, 330], up: 24, from: [884, 356] }, { id: 'capital', at: [150, 640], up: 12, off: 200 }],
  },
  // Both ends of the runway, the stands and the control tower are where the Airports Authority of India surveyed them
  // (AIP Supplement 80/2026); the satellite picture shows the same places to within a dot or two.
  bhogapuram: {
    view: { az: -2.5, el: 0.36, box: [470, 360, 760, 560], top: 100 },
    trees: { palm: 5, broad: 3, airy: 3 },
    structures: [
      { kind: 'hall', at: [[611, 374], [622, 373], [628, 377], [637, 376], [641, 372], [648, 381], [646, 397], [642, 415], [628, 421], [624.5, 428], [622.5, 448], [615, 448], [618, 422], [606, 410], [608, 392]], h: 21, arms: [[[616, 432], [609, 432]], [[615.4, 440], [608.4, 440]], [[624, 434], [630.5, 434]], [[623.2, 443], [629.6, 443]], [[606.5, 411], [595, 422]]] },
      { kind: 'runway', a: [190, 471.9], b: [892, 593], width: 45, aims: [[258, 483.6], [780.5, 573.8]] },
      { kind: 'tower', at: [492.5, 377], h: 44 },
      { kind: 'blocks', look: 'plain', items: [[498, 379, 30, 34, 9, 8], [501, 335.5, 26, 40, 8, 6], [492, 353, 22, 35, 6, 6], [607.5, 313.5, 84, 20, 5, -9], [599, 345, 148, 36, 9, -5], [553.5, 381, 40, 26, 7, -8], [562, 384, 30, 30, 7, -8], [566.5, 390, 26, 18, 6, -8], [589, 364, 22, 22, 6, 0], [768, 374, 45, 50, 10, 6], [801, 329, 52, 38, 8, 4], [768, 433, 40, 55, 9, -4], [749, 428, 45, 28, 7, 4], [757, 416, 36, 18, 5, -8], [757, 409, 34, 12, 5, -8], [772.5, 417, 30, 24, 6, -8], [777, 437, 22, 18, 5, 0], [790.5, 438, 28, 15, 5, -8], [654, 404, 24, 44, 6, 10], [657, 351, 50, 20, 5, -8]] },
    ],
    pins: [{ id: 'runway', at: [545, 533.1], up: 8, along: -420 }, { id: 'terminal', at: [628, 398], up: 30, off: 190, face: -150 }, { id: 'apron', at: [590, 440], up: 6, off: 120 }, { id: 'tower', at: [492.5, 377], up: 50, off: 150, face: 200 }, { id: 'coast', at: [1186, 874], up: 8, off: 300 }],
  },
  'vijayawada-airport': {
    view: { az: 2.62, el: 0.33, box: [500, 440, 760, 690], top: 40 },
    trees: DELTA,
    structures: [
      { kind: 'hall', at: [[593, 605.5], [684, 581.5], [688, 598], [659.5, 605.5], [669, 655], [634, 662.5], [624, 614], [597, 621]], h: 17, arms: [[[610, 602], [607, 589]], [[637, 595], [634, 583]], [[664.5, 588], [661.5, 575.5]]] },
      { kind: 'runway', a: [345, 441], b: [1200, 262], width: 45, ends: [[411, 427.3]], aims: [[518, 404.7]] },
    ],
    pins: [{ id: 'terminal', at: [646, 612], up: 24, off: 170, face: 165 }, { id: 'apron', at: [585, 535], up: 6, off: 120 }, { id: 'runway', at: [800, 345.7], up: 6, along: -420 }],
  },
  'rajahmundry-airport': {
    view: { az: -2.42, el: 0.34, box: [630, 440, 830, 610], top: 64 },
    trees: DELTA,
    structures: [
      { kind: 'hall', at: [[710.6, 541.8], [752.3, 513.4], [763.8, 529.8], [723, 559.5]], h: 16, arms: [[[719, 536.5], [711.5, 526.5]], [[730, 529], [722.5, 519]], [[741, 521.5], [733.5, 511.5]]] },
      { kind: 'hall', at: [[701, 582], [723, 560.5], [764, 530.5], [769.5, 527], [777, 538], [706, 589.5]], h: 11 },
      // the old terminal, the pale roof beside the new white one
      { kind: 'hall', at: [[702, 585], [725, 568], [704, 553], [702, 550], [692, 558], [686, 566]], h: 9 },
      { kind: 'runway', a: [800, 293.2], b: [0, 890], width: 45, ends: [[796, 296]], aims: [[731, 344.6], [77, 832.6]] },
    ],
    pins: [{ id: 'terminal', at: [738, 536], up: 24, off: 130, face: -140 }, { id: 'old', at: [706, 566], up: 14, off: 115, face: -128 }, { id: 'runway', at: [560, 472], up: 6, along: -420 }],
  },
  'iit-tirupati': {
    view: { az: 0.62, el: 0.34, box: [380, 260, 740, 700], top: 130 },
    trees: { broad: 5, airy: 3, old: 1, palm: 0.8 },
    structures: [],
    pins: [{ id: 'academic', at: [566, 362], up: 26, off: 160, face: -62 }, { id: 'hostels', at: [425, 288], up: 26, off: 150, face: -50 }, { id: 'lake', at: [704, 446], up: 5, from: [713, 461] }, { id: 'homes', at: [595, 592], up: 20, off: 125, face: -82 }],
  },
  'iiser-tirupati': {
    view: { az: -0.52, el: 0.36, box: [460, 280, 860, 600], top: 100 },
    trees: { broad: 5, airy: 3, old: 1, palm: 0.8 },
    structures: [
      { kind: 'blocks', look: 'plain', items: [[507, 437, 26, 92, 15, 0], [521, 447, 45, 28, 15, 0], [557, 452, 88, 60, 14, 0], [485, 536, 36, 62, 13, 0], [506, 528, 46, 50, 13, 0], [531, 502, 46, 42, 14, 0], [738, 408, 55, 50, 13, 0], [737, 450, 82, 56, 13, 0], [490, 381, 60, 40, 11, 0], [532, 471, 40, 30, 12, 35]] },
    ],
    paving: [{ kind: 4, rings: [oval(838.5, 387.5, 18, 35), oval(838.5, 387.5, 14.2, 31.2)] }, { kind: 3, rings: [oval(838.5, 387.5, 14.2, 31.2)] }],
    pins: [{ id: 'academic', at: [540, 446], up: 24, off: 140, face: -95 }, { id: 'track', at: [838, 385], up: 6, off: 46, face: -90 }, { id: 'blocks', at: [716, 312], up: 22, off: 140, face: -112 }],
  },
  'kurnool-coach': {
    industry: true,
    view: { az: 0.55, el: 0.33, box: [480, 370, 690, 680], top: 310 },
    trees: DRY,
    structures: [
      { kind: 'blocks', look: 'shed', items: [[607, 428, 100, 116, 14, 0], [619, 509, 62, 84, 13, 0], [618, 556, 60, 62, 9, 0], [625, 615, 140, 38, 12, 1], [541, 534, 40, 172, 11, 1], [571.5, 534, 25, 172, 11, 1], [560, 462, 48, 76, 11, 0], [645, 432, 20, 88, 9, 0], [664.5, 434, 26, 92, 9, 0], [613, 376, 56, 36, 9, 0], [645, 635, 78, 28, 9, 0], [649, 656, 48, 34, 9, 0], [507, 546, 36, 42, 8, 0], [592, 553, 24, 70, 9, 0]] },
    ],
    pins: [{ id: 'shed', at: [607, 428], up: 24, off: 150, face: -78 }, { id: 'long', at: [556, 534], up: 20, off: 110, face: -60 }, { id: 'ground', at: [470, 420], up: 5, off: 100 }],
  },
  orvakal: {
    industry: true,
    view: { az: -0.5, el: 0.44, box: [230, 330, 800, 690], top: 380 },
    trees: DRY,
    structures: [
      { kind: 'road', width: 26, at: [[644.8, 90], [605, 157], [562, 228], [526, 292], [490, 354]] },
      { kind: 'road', width: 24, at: [[454, 402], [424, 451], [394, 501], [362, 560], [328, 621], [287, 696]] },
      { kind: 'road', width: 26, at: [[133, 309], [151, 402], [167, 474], [172, 522], [181, 549], [229, 576], [331, 621], [400, 654], [529, 711], [580, 737], [598, 739], [650, 731], [694, 721], [709, 693], [754, 606], [787, 537], [793, 522]] },
      { kind: 'road', width: 19, at: [[167, 471], [225, 460], [283, 450], [322, 456], [394, 501], [463, 543], [523, 576], [583, 615], [616, 631], [703, 632]] },
      { kind: 'road', width: 17, at: [[439, 582], [502, 621], [556, 654], [601, 678], [682, 679], [707, 693]] },
      { kind: 'road', width: 14, at: [[483, 507], [440, 581], [397, 651], [376, 693], [364, 698], [307, 666]] },
      { kind: 'road', width: 17, at: [[622, 417], [592, 474], [523, 576], [501, 621]] },
      { kind: 'road', width: 19, at: [[671, 468], [647, 505], [609, 575], [556, 654], [529, 711], [547, 771], [559, 789]] },
      { kind: 'road', width: 16, at: [[609, 575], [628, 584], [712, 583], [736, 597], [754, 606]] },
      { kind: 'road', width: 12, at: [[727, 597], [682, 679]] },
      { kind: 'road', width: 12, at: [[145, 345], [253, 324], [249, 291], [229, 287], [191, 295], [195, 333]] },
      { kind: 'road', width: 14, at: [[253, 324], [262, 348], [274, 414], [282, 447]] },
      { kind: 'road', width: 12, at: [[262, 348], [278, 348], [331, 426], [327, 453]] },
      { kind: 'road', width: 13, at: [[214, 463], [247, 519], [352, 577]] },
      { kind: 'road', width: 13, at: [[592, 474], [647, 505]] },
      { kind: 'road', width: 10, at: [[226, 576], [191, 636]] },
      { kind: 'blocks', look: 'shed', items: [[665, 427, 85, 85, 10, -20], [956, 274, 110, 110, 12, 0]] },
    ],
    pins: [{ id: 'roads', at: [394, 501], up: 6, off: 130 }, { id: 'plant', at: [930, 362], up: 30, off: 260, face: -100 }, { id: 'site', at: [585, 460], up: 8, off: 130 }],
  },
  kopparthy: {
    industry: true,
    view: { az: 0.5, el: 0.36, box: [340, 350, 860, 690], top: 165 },
    trees: DRY,
    structures: [
      { kind: 'blocks', look: 'shed', items: [[372.5, 396, 130, 88, 12, 0], [408, 463, 92, 114, 11, 0], [440, 520, 118, 58, 11, 0], [340, 492, 90, 50, 10, 0], [340, 530, 90, 50, 10, 0], [371.5, 492, 90, 50, 10, 0], [371.5, 503.5, 90, 50, 10, 0], [407.5, 492, 88, 50, 10, 0], [426, 492, 90, 50, 10, 0], [417, 504, 92, 50, 10, 0], [437, 504, 92, 50, 10, 0],
        [828, 364.5, 128, 94, 12, -40], [688, 381.7, 145, 55, 13, -35], [681, 390.7, 145, 55, 13, -35], [707.3, 422, 75, 38, 10, -36], [777, 414.5, 50, 44, 9, -40], [626, 479, 110, 38, 9, -35], [704.5, 650.5, 92, 142, 13, 0], [670, 645.5, 72, 52, 12, 0], [686.5, 643, 72, 88, 12, 0], [679, 672, 86, 116, 12, 0], [667, 659, 56, 60, 11, 0]] },
    ],
    pins: [{ id: 'sheds', at: [417, 498], up: 20, off: 150, face: -60 }, { id: 'plant', at: [687, 655], up: 24, off: 170, face: -62 }, { id: 'plots', at: [735, 440], up: 6, off: 150 }, { id: 'cleared', at: [885, 330], up: 5, off: 150 }],
  },
  'nellore-barrage': {
    view: { az: 1.12, el: 0.30, box: [630, 350, 790, 520], top: 26 },
    trees: { broad: 4, palm: 2, airy: 3 },
    structures: [{ kind: 'gates', a: [747, 502], b: [652, 362], n: 51, top: 19, depth: 17, low: true }],
    pins: [{ id: 'barrage', at: [700, 432.7], up: 16, off: 130, face: 60 }, { id: 'lake', at: [560, 480], up: 5, off: 260 }, { id: 'sand', at: [900, 345], up: 5, off: 160 }],
  },
  sabbavaram: {
    view: { az: 0.36, el: 0.38, box: [700, 100, 1060, 700], top: 60 },
    trees: NORTH,
    structures: [{ kind: 'bridge', at: [[902, 118], [908, 138], [913, 154], [917, 168], [921, 184]], width: 13, top: 36, step: 32, ramp: [150, 130] }],
    pins: [{ id: 'junction', at: [908, 168], up: 16, off: 150 }, { id: 'nh16', at: [767, 360], up: 10, off: 110 }, { id: 'raipur', at: [884, 40], up: 10, from: [893.5, 88] }, { id: 'port', at: [860, 687], up: 8, from: [806, 655] }],
  },
  mahendratanaya: {
    view: { az: 1.0, el: 0.30, box: [500, 310, 720, 690], top: 62 },
    trees: NORTH,
    structures: [{ kind: 'bank', at: [[670, 324], [655, 362], [636, 418], [612, 490], [590, 555], [567, 618]], crest: 10, top: 54, slope: 2.6, look: 'earth', road: true, smooth: true, berm: true, fall: [0, 90] }],
    pins: [{ id: 'bank', at: [612, 490], up: 24, off: 170, face: 70 }, { id: 'end', at: [566, 616], up: 14, from: [555, 664] }, { id: 'dry', at: [480, 440], up: 6, from: [612, 490] }],
  },
  gorakallu: {
    view: { az: 1.02, el: 0.34, box: [560, 200, 950, 620], top: 275 },
    trees: DRY,
    structures: [
      { kind: 'canal', at: [[942, 148], [958, 124], [975, 98], [1010, 42], [1030, 10]], bed: 9 },
      { kind: 'bank', at: [[918, 186], [918.5, 270], [918, 345], [926, 360], [905, 420], [880, 490], [858, 552], [838, 608]], crest: 9, top: 254, slope: 2.4, look: 'earth', road: true },
      { kind: 'bridge', at: [[641, 283], [637, 366]], width: 5, top: 253, step: 24 },
    ],
    pins: [{ id: 'lake', at: [600, 460], up: 6, from: [880, 490] }, { id: 'bank', at: [880, 490], up: 30, off: 160, face: 80 }, { id: 'canal', at: [1008, 46], up: 6, from: [972, 104] }],
  },
  // The city the metro is planned for. Nothing is traced: every house, road and tree is the map's own.
  visakhapatnam: {
    view: { az: 0.72, el: 0.36, box: [470, 170, 1080, 720], top: 60 },
    trees: { broad: 5, airy: 2, old: 2, palm: 3 },
    structures: [],
    pins: [{ id: 'road', at: [530, 391], up: 24, from: [572.5, 350.5] }, { id: 'hill', at: [1030, 50], up: 14, from: [1062, 80], look: [1010, 420] }, { id: 'beach', at: [1068, 330], up: 14, from: [1062, 380], look: [1090, 200] }],
  },
  // The new railway at Darsi: the line is the map's, the platforms are the two long pale strips either side of it.
  'darsi-railway': {
    view: { az: -0.95, el: 0.28, box: [500, 270, 800, 560], top: 110 },
    trees: { broad: 5, airy: 3, old: 1, palm: 1 },
    structures: [
      { kind: 'rail', rise: 1.6, at: [[422, 900], [465, 790], [493, 718], [511, 678], [534, 635], [551, 606], [594, 540], [616, 506], [684, 406], [752, 306], [799, 238], [865, 133], [942, 23], [958, 0]],
        yard: { from: 1780, to: 2520, off: [-4.9, 5.3] }, platforms: [[1865, 2433, -11.6, 9.6], [1865, 2433, 12.2, 9.6]] },
    ],
    pins: [{ id: 'station', at: [690, 397], up: 9, from: [655.3, 442.6] }, { id: 'north', at: [865, 133], up: 9, from: [848.3, 161.1] }, { id: 'south', at: [511, 678], up: 9, from: [525.7, 648.8] }, { id: 'town', at: [220, 440], up: 20, from: [100, 384] }],
  },
  // One of the lakes of the Telugu Ganga scheme, held by two banks between the hills. The crest is the survey's.
  'brahmam-sagar': {
    view: { az: 3.0, el: 0.36, box: [420, 170, 900, 520], top: 230 },
    trees: DRY,
    structures: [
      { kind: 'bank', look: 'earth', crest: 8, top: 214.5, slope: 2.5, berm: true, road: true, smooth: true, at: [[434, 185], [483, 192], [523, 202], [565, 212], [606, 221.5], [647, 230], [692, 239]] },
      { kind: 'bank', look: 'earth', crest: 8, top: 214.5, slope: 2.5, berm: true, road: true, smooth: true, at: [[793, 256], [815, 262], [838, 269], [857, 277]] },
    ],
    pins: [{ id: 'bank', at: [580, 215], up: 22, along: 260 }, { id: 'lake', at: [600, 380], up: 12, along: 120 }, { id: 'second', at: [826, 265], up: 22, off: 170, face: 150 }, { id: 'rim', at: [640, 790], up: 12, from: [566, 752] }],
  },
}

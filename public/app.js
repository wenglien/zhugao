import { DxfWriter, parseDxf, decodeDxf, wallsFromSegs } from './lib/dxf.js';
import { defaultPlan, schedule, fromDate, toDate } from './lib/pm.js';
import { KEEP, snapshot, steps, phaseOf, impact, billing, seal, digest } from './lib/deal.js';
import { openStore, syncPlan } from './lib/store.js';
/* ============ helpers ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const fmt = n => Math.round(n).toLocaleString('en-US');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const GRID = 50;
function hexRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
const hexA = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
const mix = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

/* ============ catalogues ============ */
// Photo textures are CC0 scans from Poly Haven (polyhaven.com). s = real-world size of one tile in metres, n = has a normal map.
const TEXS = {
  laminate_floor_02: { s: 1.7, n: 1 }, wood_floor: { s: 1.7, n: 1 }, herringbone_parquet: { s: 3.4, n: 1 }, marble_01: { s: 1.5 },
  large_floor_tiles_02: { s: 3, n: 1 }, terrazzo_tiles: { s: 2, n: 1 }, granite_tile: { s: 2.3, n: 1 }, painted_plaster_wall: { s: 2, n: 1 },
  rough_linen: { s: .27 }, velour_velvet: { s: .28 }, long_white_tiles: { s: 1.27, n: 1 }, concrete_wall_004: { s: 2, n: 1 }, brushed_concrete: { s: 2.5 },
  oak_veneer_01: { s: 1.83 }, ash_veneer: { s: 1 }, grey_oak_veneer_01: { s: 1 }, cherry_veneer: { s: 1 }, american_walnut_veneer: { s: 1 }
};
// tex = photo, tint = recolour the photo's grain with c, k = grain contrast, r = roughness, m = metalness, g = picker group
const MATS = {
  oak: { name: '橡木', c: '#C29A6B', tex: 'oak_veneer_01', r: .6 }, walnut: { name: '胡桃木', c: '#6E4E38', tex: 'american_walnut_veneer', tint: 1, k: 1.2, r: .6 },
  white: { name: '白色烤漆', c: '#ECEAE4', r: .4 }, fabric: { name: '亞麻布', c: '#D3CABA', tex: 'rough_linen', tint: 1, k: .8, r: .95 },
  sage: { name: '灰綠布', c: '#9AA88E', tex: 'rough_linen', tint: 1, k: .8, r: .95 }, velvet: { name: '絨布', c: '#8C6A5E', tex: 'velour_velvet', tint: 1, k: .7, r: .9 },
  stone: { name: '石英石', c: '#E4E1DA', tex: 'marble_01', tint: 1, k: .5, r: .25 }, charcoal: { name: '炭灰', c: '#55554F', tex: 'velour_velvet', tint: 1, k: .6, r: .9 },
  steel: { name: '不鏽鋼', c: '#C4C8C7', r: .3, m: .85 }, ceramic: { name: '陶瓷白', c: '#F4F4F1', r: .15 },
  glass: { name: '清玻璃', c: '#CFE0E0' }, green: { name: '植栽', c: '#6E8B5E', r: .7 },
  sb_w01: { g: 'board', name: 'W01 雪白', c: '#EEEDE8', r: .5 }, sb_g02: { g: 'board', name: 'G02 淺灰', c: '#C3C2BC', r: .5 }, sb_k03: { g: 'board', name: 'K03 石墨黑', c: '#3B3B39', r: .45 },
  sb_o11: { g: 'board', name: 'O11 北歐白橡', c: '#D9C6A5', tex: 'ash_veneer', tint: 1, k: 1.1, r: .55 }, sb_o12: { g: 'board', name: 'O12 自然橡木', c: '#C29A6B', tex: 'oak_veneer_01', r: .55 },
  sb_o13: { g: 'board', name: 'O13 煙燻灰橡', c: '#9C8E7E', tex: 'grey_oak_veneer_01', tint: 1, k: 1.2, r: .55 }, sb_t21: { g: 'board', name: 'T21 柚木', c: '#A8734A', tex: 'cherry_veneer', tint: 1, k: 1.2, r: .55 },
  sb_n31: { g: 'board', name: 'N31 胡桃木', c: '#694832', tex: 'american_walnut_veneer', tint: 1, k: 1.2, r: .55 }, sb_c41: { g: 'board', name: 'C41 清水模', c: '#A5A39C', tex: 'concrete_wall_004', tint: 1, k: .8, r: .8 },
  sb_s51: { g: 'board', name: 'S51 石紋白', c: '#E6E3DD', tex: 'marble_01', tint: 1, k: .7, r: .4 }
};
const FLOORS = {
  oak: { name: '橡木地板', c: '#C49A6C', tex: 'laminate_floor_02', r: .5 }, teak: { name: '柚木地板', c: '#8A6440', tex: 'wood_floor', r: .45 },
  herring: { name: '人字拼地板', c: '#A87A4E', tex: 'herringbone_parquet', r: .45 }, tile: { name: '霧面磁磚', c: '#DEDCD6', tex: 'large_floor_tiles_02', tint: 1, k: .45, r: .6 },
  stone: { name: '米黃石材', c: '#D9C8A6', tex: 'marble_01', r: .22 }, slate: { name: '黑板岩磚', c: '#4B4D4F', tex: 'granite_tile', r: .55 },
  micro: { name: '礦物塗料', c: '#CCC7BC', tex: 'brushed_concrete', tint: 1, k: .5, r: .75 }, terrazzo: { name: '磨石子', c: '#D9D4C8', tex: 'terrazzo_tiles', tint: 1, k: 1.3, r: .35 }
};
const LIB_GROUPS = [
  ['客廳', ['sofa', 'armchair', 'coffee', 'tvstand', 'rug', 'plant']],
  ['臥室', ['bed', 'nightstand', 'wardrobe']],
  ['餐廚', ['counter', 'upper', 'island', 'fridge', 'table', 'chair', 'bench']],
  ['衛浴', ['toilet', 'vanity', 'bathtub', 'shower']],
  ['工作與收納', ['desk', 'shelf', 'cabinet']],
  ['樓梯', ['stair']]
];
const LIB = {
  sofa: { name: '三人沙發', w: 2200, d: 900, h: 800, p: 'L', mat: 'fabric' }, armchair: { name: '單椅', w: 800, d: 800, h: 800, p: 'L', mat: 'sage' },
  coffee: { name: '茶几', w: 1200, d: 600, h: 400, p: 'L', mat: 'walnut' }, tvstand: { name: '電視櫃', w: 1800, d: 400, h: 500, p: 'L', mat: 'oak' },
  rug: { name: '地毯', w: 2000, d: 1400, h: 10, p: 'L', mat: 'fabric' }, plant: { name: '植栽', w: 450, d: 450, h: 1200, p: 'L', mat: 'green' },
  bed: { name: '雙人床', w: 1520, d: 2000, h: 450, p: 'M', mat: 'oak' }, nightstand: { name: '床頭櫃', w: 450, d: 400, h: 500, p: 'M', mat: 'oak' },
  wardrobe: { name: '衣櫃', w: 1800, d: 600, h: 2200, p: 'M', mat: 'white' },
  counter: { name: '一字型廚具', w: 2400, d: 620, h: 900, p: 'K', mat: 'white' }, upper: { name: '吊櫃', w: 2400, d: 350, h: 700, p: 'K', mat: 'white', z: 1500 },
  island: { name: '中島', w: 1600, d: 1000, h: 900, p: 'I', mat: 'stone' }, fridge: { name: '冰箱', w: 750, d: 700, h: 1800, p: 'K', mat: 'steel' },
  table: { name: '餐桌', w: 1600, d: 900, h: 750, p: 'D', mat: 'oak' }, chair: { name: '餐椅', w: 450, d: 450, h: 820, p: 'D', mat: 'walnut' },
  bench: { name: '長凳', w: 1500, d: 360, h: 450, p: 'D', mat: 'oak' },
  toilet: { name: '馬桶', w: 400, d: 700, h: 750, p: 'B', mat: 'ceramic' }, vanity: { name: '面盆櫃', w: 800, d: 500, h: 850, p: 'B', mat: 'oak' },
  bathtub: { name: '浴缸', w: 1500, d: 750, h: 550, p: 'B', mat: 'ceramic' }, shower: { name: '淋浴間', w: 900, d: 900, h: 2000, p: 'B', mat: 'glass' },
  desk: { name: '書桌', w: 1400, d: 700, h: 750, p: 'W', mat: 'oak' }, shelf: { name: '書櫃', w: 1200, d: 350, h: 2000, p: 'W', mat: 'oak' },
  cabinet: { name: '收納櫃', w: 1200, d: 450, h: 900, p: 'S', mat: 'white' },
  stair: { name: '樓梯', w: 950, d: 4200, h: 3200, p: 'ST', mat: 'oak' }
};
const MEP = {
  outlet: { name: '插座', p: 'S', h: 300 }, light: { name: '燈具', p: 'L', h: 2700 }, switch: { name: '開關', p: 'SW', h: 1200 },
  water: { name: '給水', p: 'W', h: 500 }, drain: { name: '排水', p: 'D', h: 0 }, ac: { name: '冷氣', p: 'AC', h: 2400 }, data: { name: '弱電', p: 'T', h: 300 }
};
// Light fixtures: lm = luminous flux (per metre for strips), cct = colour temperature in K, beam = beam angle in degrees.
const FX = {
  down: { name: '筒燈', lm: 800, cct: 3000, beam: 60, h: 2700, price: 900 }, spot: { name: '投射燈', lm: 450, cct: 3000, beam: 30, h: 2700, price: 1400 },
  ceil: { name: '吸頂燈', lm: 2400, cct: 4000, h: 2700, price: 3800 }, pendant: { name: '吊燈', lm: 1100, cct: 2700, h: 1900, price: 6500 },
  wall: { name: '壁燈', lm: 400, cct: 2700, h: 1700, price: 2800 }, strip: { name: '間接燈條', lm: 800, cct: 3000, h: 2600, len: 2000, price: 1200 }
};
const CCTS = [2700, 3000, 3500, 4000, 5000, 6500];
const PIPES = { cold: { name: '冷水 1/2"', c: '#2F62B0' }, hot: { name: '熱水 1/2"+保溫', c: '#BC3A3A' }, drain: { name: '排水 Ø50', c: '#7B4E2E' }, power: { name: '電力迴路', c: '#7646B3', dash: true } };
const PEN_COLORS = [['#BC3A3A', '紅'], ['#2E4A37', '森綠'], ['#2F62B0', '藍'], ['#C7772B', '橘'], ['#23241F', '墨']];
const COL = { sheet: '#FCFCF9', wall: '#2A2A27', ink: '#23241F', muted: '#6B6B62', forest: '#2E4A37', sel: '#2E7D5B' };

/* ============ sample project ============ */
function sample() {
  const S = { name: '信義路林宅 三房改兩房', code: 'C06', walls: [], openings: [], rooms: [], items: [], mep: [], pipes: [], marks: [], texts: [], dims: [], views: [] };
  const W = (x1, y1, x2, y2, t = 120) => { const id = uid(); S.walls.push({ id, x1, y1, x2, y2, t, h: 2800 }); return id; };
  const ext = [W(0, 0, 11000, 0, 200), W(11000, 0, 11000, 9000, 200), W(11000, 9000, 0, 9000, 200), W(0, 9000, 0, 0, 200)];
  const wEB = W(5200, 2400, 7200, 2400), wB1 = W(5200, 2400, 5200, 4600), wM = W(7200, 0, 7200, 4600), wMid = W(5200, 4600, 11000, 4600);
  const wWW = W(5200, 4600, 5200, 9000), wWE = W(9000, 4600, 9000, 9000), wB2 = W(9000, 7200, 11000, 7200);
  const O = (wallId, type, pos, w, x = {}) => S.openings.push({ id: uid(), wallId, type, pos, w, h: type === 'door' ? 2100 : 1300, sill: type === 'window' ? 900 : 0, side: 1, hinge: 1, ...x });
  O(ext[0], 'door', 6200, 1000); O(wM, 'door', 1200, 900, { side: -1 }); O(wEB, 'door', 1500, 700); O(wWW, 'door', 1000, 900, { side: -1 });
  O(wWE, 'door', 800, 800, { side: -1 }); O(wWE, 'door', 3500, 800, { side: -1 });
  O(ext[0], 'window', 2000, 1500, { sill: 1100, h: 1000 }); O(ext[2], 'window', 8400, 2800, { sill: 400, h: 1900 }); O(ext[2], 'window', 3900, 2000, { sill: 800, h: 1500 });
  O(ext[1], 'window', 2300, 2000, { sill: 800, h: 1500 }); O(ext[3], 'window', 2400, 1800, { sill: 900, h: 1300 }); O(ext[1], 'window', 5900, 600, { sill: 1500, h: 600 });
  void wB1; void wMid; void wB2;
  const R = (name, x, y, w, h, floor, lx, ly) => S.rooms.push({ id: uid(), name, x, y, w, h, floor, ...(lx != null ? { lx, ly } : {}) });
  R('餐廚', 0, 0, 5200, 4200, 'oak', 3900, 1550); R('客廳', 0, 4200, 5200, 4800, 'oak', 2600, 5700); R('玄關', 5200, 0, 2000, 2400, 'terrazzo', 6100, 1150);
  R('浴室 1', 5200, 2400, 2000, 2200, 'tile', 6350, 3450); R('主臥', 7200, 0, 3800, 4600, 'oak', 9100, 2900); R('雙人工作區', 5200, 4600, 3800, 4400, 'oak', 7100, 6600);
  R('浴室 2', 9000, 4600, 2000, 2600, 'tile', 9900, 6000); R('儲藏室', 9000, 7200, 2000, 1800, 'micro', 10000, 7750);
  const CEILS = { 餐廚: { h: 2650 }, 客廳: { type: 'drop', h: 2750, drop: 300, band: 600, cove: true }, 玄關: { h: 2500 }, '浴室 1': { h: 2400 }, 主臥: { type: 'drop', h: 2700, drop: 250, band: 450, cove: true }, 雙人工作區: { h: 2700 }, '浴室 2': { h: 2400 }, 儲藏室: { type: 'open' } };
  for (const r of S.rooms) if (CEILS[r.name]) r.ceil = { ...CEILS[r.name] };
  for (const r of S.rooms) if (/浴室/.test(r.name)) r.tile = { w: 300, h: 600, j: 2, pat: 'half', org: 'center', rot: 0 };
  S.sections = [{ id: uid(), name: 'A', x1: -600, y1: 6600, x2: 11600, y2: 6600, look: -1 }, { id: uid(), name: 'B', x1: 8200, y1: -600, x2: 8200, y2: 9600, look: 1 }];
  const I = (kind, code, name, x, y, w, d, h, rot = 0, mat, z = 0, note = '') => S.items.push({ id: uid(), kind, code, name, x, y, w, d, h, rot, mat: mat || LIB[kind].mat, z, note });
  I('counter', 'K01', '一字型廚具', 1700, 410, 3030, 620, 900, 0, 'white', 0, '人造石檯面，水槽靠窗');
  I('upper', 'K02', '廚房吊櫃', 715, 275, 1060, 350, 700, 0, 'white', 1500);
  I('upper', 'K05', '廚房吊櫃', 2985, 275, 470, 350, 700, 0, 'white', 1500);
  I('fridge', 'K03', '雙門冰箱', 3700, 450, 750, 700, 1800, 0, 'steel');
  I('cabinet', 'I02', '電器高櫃', 4600, 400, 900, 600, 2100, 0, 'oak', 0, '預留蒸烤爐與咖啡機');
  I('island', 'I01', '國產石英石中島', 2000, 2200, 1680, 1000, 900, 0, 'stone', 0, '兩側瀑布收邊');
  I('table', 'D01', '橡木餐桌', 2000, 3650, 1800, 900, 750, 0, 'oak');
  I('chair', 'D03', '餐椅', 1550, 2950, 450, 450, 820, 0, 'walnut'); I('chair', 'D04', '餐椅', 2450, 2950, 450, 450, 820, 0, 'walnut');
  I('bench', 'D02', '餐桌長凳', 2000, 4250, 1700, 360, 450, 180, 'oak');
  I('rug', 'L04', '羊毛地毯', 2500, 7300, 2400, 1800, 10, 90, 'fabric');
  I('sofa', 'L01', '三人沙發', 550, 7300, 2200, 900, 800, 270, 'fabric');
  I('coffee', 'L02', '圓角茶几', 2300, 7300, 1200, 600, 400, 90, 'walnut');
  I('tvstand', 'L03', '懸空電視櫃', 4940, 7300, 2000, 400, 500, 90, 'oak');
  I('armchair', 'L05', '閱讀單椅', 2700, 8450, 800, 800, 800, 180, 'sage');
  I('plant', 'L06', '琴葉榕', 4700, 8600, 450, 450, 1400, 0, 'green');
  I('cabinet', 'E01', '玄關鞋櫃', 6950, 1995, 680, 380, 2100, 90, 'oak');
  I('bed', 'M01', '雙人床', 9100, 1100, 1520, 2000, 450, 0, 'oak');
  I('nightstand', 'M02', '床頭櫃', 8050, 300, 450, 400, 500, 0, 'oak'); I('nightstand', 'M03', '床頭櫃', 10150, 300, 450, 400, 500, 0, 'oak');
  I('wardrobe', 'M04', '系統衣櫃', 8700, 4240, 2400, 600, 2200, 180, 'white');
  I('shower', 'B01', '淋浴間', 5700, 2900, 900, 900, 2000, 0, 'glass');
  I('toilet', 'B02', '單體馬桶', 6050, 4190, 400, 700, 750, 180, 'ceramic');
  I('vanity', 'B03', '面盆櫃', 6750, 4290, 800, 500, 850, 180, 'oak');
  I('bathtub', 'B04', '獨立浴缸', 10150, 6765, 1500, 750, 550, 0, 'ceramic');
  I('toilet', 'B05', '壁掛馬桶', 10550, 5150, 400, 700, 750, 90, 'ceramic');
  I('desk', 'W01', '雙人書桌', 7100, 8550, 2400, 700, 750, 180, 'oak');
  I('chair', 'W02', '工作椅', 6500, 7950, 450, 450, 820, 180, 'charcoal'); I('chair', 'W03', '工作椅', 7700, 7950, 450, 450, 820, 180, 'charcoal');
  I('shelf', 'W04', '開放書櫃', 8765, 6800, 1800, 350, 2000, 90, 'oak');
  I('shelf', 'S01', '儲物層架', 10000, 8665, 1800, 450, 2000, 180, 'charcoal');
  const M = (kind, code, x, y, h, note = '') => S.mep.push({ id: uid(), kind, code, x, y, h: h ?? MEP[kind].h, note });
  M('light', 'L1', 2000, 2200, 2700, '中島吊燈 3 盞'); M('light', 'L2', 2000, 3650, 2700, '餐桌吊燈'); M('light', 'L3', 2600, 6500); M('light', 'L4', 6000, 1800);
  M('light', 'L5', 9100, 3450); M('light', 'L6', 7100, 7350); M('light', 'L7', 6500, 2950); M('light', 'L8', 10250, 5650); M('light', 'L9', 10000, 8250); M('light', 'L10', 1700, 1000, 2700, '廚房嵌燈');
  M('light', 'L11', 1300, 5900); M('light', 'L12', 3900, 5900); M('light', 'L13', 1300, 7700); M('light', 'L14', 3900, 7700); M('light', 'L15', 450, 6500, 2700, '洗牆投射燈');
  const FXS = { L1: { fx: 'pendant', h: 1900 }, L2: { fx: 'pendant', h: 1850, cct: 2700 }, L5: { fx: 'ceil', cct: 3000 }, L10: { beam: 40 }, L15: { fx: 'spot', rot: 180 } };
  for (const m of S.mep) if (FXS[m.code]) Object.assign(m, FXS[m.code]);
  M('outlet', 'S1', 600, 160, 1100, '檯面插座 雙聯'); M('outlet', 'S2', 2900, 160, 1100, '檯面插座 雙聯'); M('outlet', 'S3', 2000, 2200, 900, '咖啡機（檯面升降插座）');
  M('outlet', 'S4', 5120, 7300, 600, '電視插座'); M('outlet', 'S5', 8050, 160, 600, '床頭插座'); M('outlet', 'S6', 10150, 160, 600, '床頭插座');
  M('outlet', 'S7', 6500, 8880, 900, '書桌插座 附 USB'); M('outlet', 'S8', 7700, 8880, 900, '書桌插座 附 USB');
  M('switch', 'SW1', 5320, 300, 1200, '玄關總開關'); M('switch', 'SW2', 7300, 1800, 1200, '主臥雙切');
  { const id = c => S.mep.find(m => m.code === c)?.id, CTL = { SW1: ['L4', 'L11', 'L12', 'L13', 'L14', 'L15'], SW2: ['L5', 'L6'] }; for (const m of S.mep) if (CTL[m.code]) m.ctl = CTL[m.code].map(id).filter(Boolean); }
  M('water', 'W1', 1200, 200, 500, '廚房冷熱水'); M('water', 'W2', 6750, 4500, 500); M('water', 'W3', 10850, 6900, 500);
  M('drain', 'D1', 1200, 420, 0, '水槽排水'); M('drain', 'D2', 6050, 4420, 0); M('drain', 'D3', 10200, 6800, 0);
  M('ac', 'AC1', 150, 5200, 2400, '客廳 5.0 kW'); M('ac', 'AC2', 7300, 3000, 2400, '主臥 2.8 kW'); M('data', 'T1', 5300, 8000, 300, '網路 Cat6');
  const P = (kind, pts) => S.pipes.push({ id: uid(), kind, pts });
  P('cold', [[5280, 190], [1200, 190]]); P('cold', [[5280, 190], [5280, 2480], [6750, 2480], [6750, 4450]]);
  P('hot', [[5340, 250], [1300, 250]]); P('drain', [[1200, 420], [300, 420], [300, 1500]]); P('drain', [[6050, 4420], [5300, 4420]]);
  P('power', [[2000, 2200], [2000, 1150], [3100, 1150], [3100, 160]]);
  S.texts.push({ id: uid(), x: 3000, y: 2950, text: '中島預留升降插座 H90', size: 150, color: '#23241F', style: 'note' });
  S.texts.push({ id: uid(), x: 2850, y: 6050, text: '確認電視 65 或 75 吋', size: 160, color: '#BC3A3A', style: 'plain' });
  const circ = []; for (let a = 0; a <= Math.PI * 2.08; a += .12) circ.push([Math.round(4900 + Math.cos(a) * (520 + Math.sin(a * 3) * 30)), Math.round(7300 + Math.sin(a) * 1250)]);
  S.marks.push({ id: uid(), pts: circ, color: '#BC3A3A', width: 40 });
  S.dims.push({ id: uid(), x1: 3400, y1: 720, x2: 3400, y2: 1700 });
  const Vw = (name, sub, eye, look, night = false) => S.views.push({ id: uid(), name, sub, eye, look, night });
  Vw('主臥與浴室門口', '共用門片、衛浴入口與通行', [10300, 3900, 1500], [7300, 1300, 1100]);
  Vw('一字型廚具與插座', '吊櫃、檯面、設備與照明', [3500, 2900, 1600], [1500, 300, 950]);
  Vw('餐桌望向中島 · 夜間', '餐桌、長凳、中島與餐廚空調', [3900, 4700, 1450], [1700, 2100, 900], true);
  Vw('客廳與窗景', '沙發、電視牆與採光', [4500, 4900, 1500], [900, 7900, 800]);
  Vw('雙人工作區', '書桌、書櫃與弱電', [5700, 5000, 1600], [7700, 8400, 800]);
  const fin = (id, sd, k, c) => { const w = S.walls.find(x => x.id === id); w.fin = w.fin || {}; w.fin[sd] = { k, c }; };
  fin(wWW, 'a', 'wood', '#B88E62'); fin(wEB, 'a', 'tile', '#E4E2DC'); fin(wB1, 'b', 'tile', '#E4E2DC'); fin(wB2, 'b', 'tile', '#E4E2DC'); fin(wM, 'b', 'paint', '#B7C3CB');
  const bd = (name, list) => { const r = S.rooms.find(x => x.name === name); r.board = list.map(([c, n]) => ({ id: uid(), k: 'color', c, name: n })); };
  bd('客廳', [['#D3CABA', '亞麻沙發布'], ['#B88E62', '柚木皮電視牆'], ['#9AA88E', '灰綠單椅'], ['#CBAA80', '橡木地板']]);
  bd('餐廚', [['#E4E1DA', '石英石檯面'], ['#ECEAE4', '白色烤漆門板'], ['#C9A57A', '橡木餐桌']]);
  bd('主臥', [['#B7C3CB', '霧藍牆面'], ['#F1EFEA', '白色寢具'], ['#7B5B42', '胡桃木床頭']]);
  return S;
}
function sampleProject() {
  const pj = toProject(sample()), a = pj.sheets[0];
  const b = cloneSheet(a, 'shell', pj); b.title = '天花與燈具配置';
  b.mep = a.mep.filter(m => m.kind === 'light' || m.kind === 'ac').map(m => ({ ...clone(m), id: uid() }));
  b.texts = [{ id: uid(), x: 3000, y: 2950, text: '餐廚區降板 2600，間接照明', size: 160, color: '#23241F', style: 'note' }];
  pj.sheets.push(b); return pj;
}
function makePrev(proj) {
  const PJ = clone(proj); PJ.code = 'C05'; PJ.sheets = PJ.sheets.slice(0, 1); PJ.active = PJ.sheets[0].id;
  const P = PJ.sheets[0];
  P.items = P.items.filter(i => !['I02', 'L06'].includes(i.code));
  P.mep = P.mep.filter(m => m.code !== 'S3');
  const t = P.items.find(i => i.code === 'D01'); if (t) { t.w = 1600; t.mat = 'walnut'; }
  const b = P.items.find(i => i.code === 'D02'); if (b) b.w = 1500;
  P.items.push({ id: uid(), kind: 'cabinet', code: 'L07', name: '舊有展示櫃', x: 4700, y: 8500, w: 1200, d: 400, h: 1800, rot: 180, mat: 'walnut', z: 0, note: '' });
  P.marks = []; P.texts = P.texts.slice(0, 1);
  return { code: 'C05', date: '2026-10-20', note: '第一次屋主提案', data: PJ };
}

/* ============ state ============ */
const KEY = 'zhugao.project.v1';
let P, S, VERS = [];
const FIELDS = ['walls', 'openings', 'rooms', 'items', 'mep', 'pipes', 'marks', 'texts', 'dims', 'sections', 'views', 'comments'];
const blankSheet = (no, title) => ({ id: uid(), no, title, ...Object.fromEntries(FIELDS.map(f => [f, []])) });
function toProject(o) {
  if (o && Array.isArray(o.sheets)) { o.sheets.forEach(sh => FIELDS.forEach(f => { if (!Array.isArray(sh[f])) sh[f] = []; })); if (!o.sheets.length) o.sheets.push(blankSheet('A-01', '平面配置')); return o; }
  const sh = blankSheet('A-01', '平面配置'); FIELDS.forEach(f => { if (Array.isArray(o?.[f])) sh[f] = o[f]; });
  return { name: o?.name || '未命名專案', code: o?.code || 'C01', active: sh.id, sheets: [sh] };
}
function bindSheet() { S = P.sheets.find(x => x.id === P.active) || P.sheets[0]; P.active = S.id; }
function nextSheetNo(pj = P) { const n = Math.max(0, ...pj.sheets.map(x => +(/(\d+)$/.exec(x.no) || [0, 0])[1])); return 'A-' + String(n + 1).padStart(2, '0'); }
function cloneSheet(src, mode, pj = P) {
  const sh = blankSheet(nextSheetNo(pj), mode === 'full' ? `${src.title} 方案二` : '新圖面');
  if (mode === 'blank') return sh;
  const wmap = {};
  sh.walls = src.walls.map(w => { const n = { ...clone(w), id: uid() }; wmap[w.id] = n.id; return n; });
  sh.openings = src.openings.map(o => ({ ...clone(o), id: uid(), wallId: wmap[o.wallId] }));
  sh.rooms = src.rooms.map(o => ({ ...clone(o), id: uid() }));
  if (src.bg) sh.bg = { ...src.bg };
  if (src.level) sh.level = { ...src.level };
  if (mode === 'floor') {
    // the next floor up keeps the outside walls and their windows, nothing inside
    const b = withSheet(src, () => bounds()), lv = src.level || { name: '1F', z: 0, fh: 3200 };
    const keep = new Set(src.walls.filter(w => isExterior(w, b)).map(w => wmap[w.id]));
    sh.walls = sh.walls.filter(w => keep.has(w.id)); sh.openings = sh.openings.filter(o => keep.has(o.wallId) && o.type === 'window'); sh.rooms = [];
    const n = (parseInt(lv.name) || 1) + 1; sh.level = { name: `${n}F`, z: (lv.z || 0) + (lv.fh || 3200), fh: lv.fh || 3200 }; sh.title = `${n}F 平面配置`;
  }
  if (mode === 'full') for (const f of ['items', 'mep', 'pipes', 'marks', 'texts', 'dims', 'views']) sh[f] = src[f].map(o => ({ ...clone(o), id: uid() }));
  return sh;
}
function flat(pj, tag) {
  pj = toProject(pj); const o = { sheets: pj.sheets.map(x => ({ id: x.id, no: x.no, title: x.title })) };
  for (const k of ['items', 'mep', 'rooms', 'walls', 'openings']) o[k] = pj.sheets.flatMap(x => x[k].map(v => tag ? { ...v, _sh: x.no, _sid: x.id } : v));
  return o;
}
let hist = [], fut = [];
let sel = null, tool = 'select', mode = 'plan', tab = 'plan';
const L = { dims: true, furn: true, mep: true, pipes: true, notes: true, grid: true, comments: true, lux: false, ceil: false, auto: false, circ: true, tiles: false, rev: false, mepKinds: null };
const opt = { fx: 'down', wallT: 120, door: 900, win: 1500, furn: 'sofa', mep: 'outlet', pipe: 'cold', pen: '#BC3A3A', penW: 3, textStyle: 'plain', textSize: 170 };
// DB is the on-device database, PROJS its list of projects in memory. localStorage keeps only the project being edited, as a fast copy that survives closing the page mid-save
let DB = null, PROJS = [], imgSaved = new Set(), lastSaved = '', lastAt = 0, twin = null, saveBad = false;
const LIBK = 'zhugao.library', TAB = uid(), chan = 'BroadcastChannel' in window ? new BroadcastChannel('zhugao') : null;
function load() {
  try {
    const s = localStorage.getItem(KEY), last = localStorage.getItem(KEY + '.last'); let pj = null, vers = null;
    if (s) { try { pj = toProject(JSON.parse(s)); vers = JSON.parse(localStorage.getItem(KEY + '.v') || '[]'); } catch (e) { console.error(e); pj = null; } }
    const r = PROJS.find(x => x.lid === (last || pj?.lid));
    if (r && (!pj || pj.lid !== r.lid || (r.at || 0) > (pj.at || 0))) { try { pj = toProject(JSON.parse(r.data)); vers = JSON.parse(r.vers || '[]'); } catch (e) { console.error(e); } }
    if (pj) { P = pj; VERS = vers || []; bindSheet(); lastSaved = JSON.stringify(P) + JSON.stringify(VERS); lastAt = P.at; return; }
  } catch (e) { /* storage unavailable */ }
  P = sampleProject(); VERS = [makePrev(P)]; bindSheet(); lastSaved = '';
}
// opens the database and moves over what older versions kept in localStorage; the old copy goes only after the new one has committed
async function openDevice() {
  DB = await openStore();
  const old = (() => { try { return JSON.parse(localStorage.getItem(LIBK) || '[]'); } catch (e) { return []; } })();
  if (!DB) { PROJS = old; try { IMGS = JSON.parse(localStorage.getItem(IMG_KEY) || '{}'); } catch (e) { IMGS = {}; } return; }
  try {
    PROJS = await DB.projects();
    const add = old.filter(o => o.lid && !PROJS.some(x => x.lid === o.lid && (x.at || 0) >= (o.at || 0)));
    if (add.length) { await DB.putProjects(add); PROJS = await DB.projects(); }
    localStorage.removeItem(LIBK);
    const im = JSON.parse(localStorage.getItem(IMG_KEY) || '{}'); if (Object.keys(im).length) await DB.putImgs(im); localStorage.removeItem(IMG_KEY);
  } catch (e) { console.error(e); if (!PROJS.length) PROJS = old; }
}
let saveT;
function save() { if (cloud.pid) return; clearTimeout(saveT); scheduleBackup(); saveT = setTimeout(saveNow, 300); updLoc(); }
function record() { return { lid: P.lid, name: P.name, code: P.code, at: P.at || Date.now(), sheets: P.sheets.length, data: JSON.stringify(P), vers: JSON.stringify(VERS) }; }
async function saveNow() {
  clearTimeout(saveT); saveT = null; if (cloud.pid || twin) return true;
  if (P.edited && !P.lid) P.lid = uid(); if (P.edited && !P.at) P.at = Date.now();
  let r = record(), sig = r.data + r.vers; if (sig === lastSaved) return true;
  // small settings change without a new undo step; they still need a new time so other devices see them as newer
  if (P.edited && lastSaved && P.at === lastAt) { P.at = Date.now(); r = record(); sig = r.data + r.vers; }
  let quick = true; try { localStorage.setItem(KEY, r.data); localStorage.setItem(KEY + '.v', r.vers); if (P.lid) localStorage.setItem(KEY + '.last', P.lid); }
  catch (e) { quick = false; try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '.v'); if (P.lid) localStorage.setItem(KEY + '.last', P.lid); } catch (er) { /* ignore */ } }
  let ok = quick;
  if (P.edited) {
    PROJS = [r, ...PROJS.filter(x => x.lid !== r.lid)];
    if (DB) { try { await DB.putProjects([r]); ok = true; chan?.postMessage({ t: 'saved', lid: r.lid, tab: TAB }); } catch (e) { console.error(e); } }
    else { try { localStorage.setItem(LIBK, JSON.stringify(PROJS)); } catch (e) { ok = false; } }
  }
  if (ok) { lastSaved = sig; lastAt = r.at; }
  if (saveBad !== !ok) { saveBad = !ok; updLoc(); }
  return ok;
}
const histSnap = () => ({ j: JSON.stringify(P), r: cloud.ops.length });
function commit() { if (!P.edited) navigator.storage?.persist?.().catch(() => {}); P.edited = true; P.at = Date.now(); hist.push(histSnap()); if (hist.length > 150) hist.shift(); fut.length = 0; updUndo(); }
function restoreSnap(e) {
  const cm = new Map(P.sheets.map(x => [x.id, x.comments])); P = JSON.parse(e.j);
  if (e.r < cloud.ops.length) applyOps(P, cloud.ops.slice(e.r));
  P.sheets.forEach(x => { if (cm.has(x.id)) x.comments = cm.get(x.id); }); bindSheet(); afterSwap();
}
function undo() { if (!hist.length) return; fut.push(histSnap()); restoreSnap(hist.pop()); }
function redo() { if (!fut.length) return; hist.push(histSnap()); restoreSnap(fut.pop()); }
function afterSwap() { if (sel && !selObj()) sel = null; draft = null; changed(); }
let msel = [], guides = [], marq = null, hud = null;
const LAYER_OF = { walls: 'walls', openings: 'walls', rooms: 'walls', items: 'furn', mep: 'mep', pipes: 'pipes', texts: 'notes', marks: 'notes', dims: 'dims', sections: 'dims' };
const locked = type => !!(S.locks && S.locks[LAYER_OF[type]]);
function updUndo() { $('#undoBtn').disabled = !hist.length; $('#redoBtn').disabled = !fut.length; }
function syncMats() {
  for (const reg of [MATS, FLOORS, FIN]) for (const k of Object.keys(reg)) if (reg[k].custom) delete reg[k];
  for (const u of P.mats || []) { const e = { name: u.code ? `${u.code} ${u.name}` : u.name, c: u.c || '#cccccc', img: u.img, s: (u.w || 600) / 1000, r: .6, custom: u.id }; MATS['u_' + u.id] = e; FLOORS['u_' + u.id] = e; FIN['u_' + u.id] = e; }
}
function changed(opts = {}) {
  syncMats(); updFloorsChk(); updDeal(); draw(); dirty3d = true; save(); updUndo(); if (cloud.pid && !opts.remote) scheduleFlush();
  msel = msel.filter(h => (S[h.type] || []).some(o => o.id === h.id)); if (msel.length < 2) msel = [];
  if (!opts.keepInsp) renderInspector(); updLocks();
  $('#projName').textContent = P.name; $('#projCode').textContent = P.code;
  $('#sheetNo').textContent = S.no; $('#sheetTitle').textContent = S.title; if ($('#sheetMenu').classList.contains('open')) renderSheetMenu();
  if (tab === 'spec') renderSpec(); if (tab === 'ver') renderVer(); if (tab === 'est') renderEst(); if (tab === 'pm' && !opts.keepPm) renderPm();
  if (elevOpen()) drawElev();
  renderRoomChips(); updEmpty();
}
const selObj = () => sel ? (S[sel.type] || []).find(o => o.id === sel.id) : null;
const wallById = id => S.walls.find(w => w.id === id);
const rpts = r => r.pts || [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
function inPoly(x, y, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
const inRoom = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && (!r.pts || inPoly(x, y, r.pts));
function roomAt(x, y) { return S.rooms.find(r => inRoom(r, x, y)); }
function roomPerim(r) { const p = rpts(r); return p.reduce((a, q, i) => a + Math.hypot(p[(i + 1) % p.length][0] - q[0], p[(i + 1) % p.length][1] - q[1]), 0); }
function syncBox(r) { if (!r.pts) return; const xs = r.pts.map(q => q[0]), ys = r.pts.map(q => q[1]); r.x = Math.min(...xs); r.y = Math.min(...ys); r.w = Math.max(...xs) - r.x; r.h = Math.max(...ys) - r.y; }
function roomCenter(r) {
  if (r.lx != null) return [r.lx, r.ly]; if (!r.pts) return [r.x + r.w / 2, r.y + r.h / 2];
  const p = r.pts; let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], f = x0 * y1 - x1 * y0; a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f; }
  if (Math.abs(a) > 1) { cx /= 3 * a; cy /= 3 * a; if (inPoly(cx, cy, p)) return [cx, cy]; }
  for (let gy = .5; gy > .05; gy -= .1) for (let gx = .1; gx < 1; gx += .1) { const x = r.x + r.w * gx, y = r.y + r.h * gy; if (inPoly(x, y, p)) return [x, y]; }
  return [r.x + r.w / 2, r.y + r.h / 2];
}
function nextCode(prefix, list, pad) {
  let n = 0; const re = new RegExp('^' + prefix + '(\\d+)$');
  for (const o of list) { const m = re.exec(o.code || ''); if (m) n = Math.max(n, +m[1]); }
  return prefix + String(n + 1).padStart(pad, '0');
}
function bounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  S.walls.forEach(w => { add(w.x1, w.y1); add(w.x2, w.y2); if (w.arc) wallPts(w, 16).forEach(([x, y]) => add(x, y)); });
  S.rooms.forEach(r => { add(r.x, r.y); add(r.x + r.w, r.y + r.h); });
  if (!isFinite(x0)) S.items.forEach(i => { add(i.x - i.w / 2, i.y - i.d / 2); add(i.x + i.w / 2, i.y + i.d / 2); });
  if (!isFinite(x0) && S.bg) { add(S.bg.x, S.bg.y); add(S.bg.x + S.bg.iw * S.bg.s, S.bg.y + S.bg.ih * S.bg.s); }
  if (!isFinite(x0)) return { x: 0, y: 0, w: 8000, h: 6000, empty: true };
  return { x: x0, y: y0, w: Math.max(x1 - x0, 1000), h: Math.max(y1 - y0, 1000) };
}

/* ============ 2D plan ============ */
const cv = $('#plan'), ctx = cv.getContext('2d');
let V = { s: .06, x: 0, y: 0 }, dpr = 1;
let C = ctx, VV = V, DPR = 1;
let draft = null, hoverM = null, editing = null;
const toMM = (px, py) => ({ x: (px - V.x) / V.s, y: (py - V.y) / V.s });
const toPX = (x, y) => ({ x: x * V.s + V.x, y: y * V.s + V.y });
function resizePlan() {
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  if ((!V.fitted || !V.userMoved) && r.height > 120) fit(); else draw();
}
function fit() {
  const r = cv.getBoundingClientRect(); if (r.width < 120 || r.height < 120) return;
  const b = bounds(), pad = r.width < 500 ? 46 : 80;
  V.s = Math.max(.004, Math.min((r.width - pad * 2) / b.w, (r.height - pad * 2) / b.h)); V.fitted = true; V.userMoved = false;
  V.x = r.width / 2 - (b.x + b.w / 2) * V.s; V.y = r.height / 2 - (b.y + b.h / 2) * V.s; draw();
}
function zoomAt(f, px, py) {
  const m = toMM(px, py); V.s = clamp(V.s * f, .008, .6); V.x = px - m.x * V.s; V.y = py - m.y * V.s; V.userMoved = true; draw();
}
// redraws are batched to one per animation frame, so a burst of pointer moves on a large plan costs a single render
let drawQ = 0;
function draw() { if (!drawQ) drawQ = requestAnimationFrame(() => { drawQ = 0; drawNow(); }); }
function drawNow() { if (drawQ) { cancelAnimationFrame(drawQ); drawQ = 0; } if (!cv.width) return; C = ctx; VV = V; DPR = dpr; render(cv.width, cv.height, false); updScale(); }
let lastScale = 0;
function updScale() {
  if (lastScale === V.s) return; lastScale = V.s;
  const steps = [100, 200, 500, 1000, 2000, 5000, 10000, 20000], L = steps.find(n => n * V.s >= 44) || 20000;
  const sb = $('#scalebar'); sb.querySelector('span').textContent = L >= 1000 ? `${L / 1000} m` : `${L / 10} cm`; sb.querySelector('i').style.width = Math.round(L * V.s) + 'px';
}
const isMobile = () => matchMedia('(max-width: 743px)').matches;
const FLOAT_Q = '(min-width: 744px) and (max-width: 1100px), (min-width: 744px) and (max-width: 1366px) and (pointer: coarse)';
const floatInsp = () => matchMedia(FLOAT_Q).matches, sheetUI = () => isMobile() || floatInsp();
const coarse = matchMedia('(pointer: coarse)').matches;
function objCenter(o, t) {
  if (t === 'openings') { const g = opGeom(o); return g && { x: g.cx, y: g.cy }; }
  if (t === 'rooms') return { x: o.x + o.w / 2, y: o.y + o.h / 2 };
  if (o.x != null) return { x: o.x, y: o.y };
  if (o.x1 != null) return { x: (o.x1 + o.x2) / 2, y: (o.y1 + o.y2) / 2 };
  if (o.pts) return { x: o.pts.reduce((a, q) => a + q[0], 0) / o.pts.length, y: o.pts.reduce((a, q) => a + q[1], 0) / o.pts.length };
  return null;
}
function animatePan(dx, dy) {
  V.userMoved = true;
  if (reduced) { V.x += dx; V.y += dy; draw(); return; }
  const x0 = V.x, y0 = V.y, t0 = performance.now();
  const step = now => { const k = Math.min(1, (now - t0) / 240), e = 1 - (1 - k) ** 3; V.x = x0 + dx * e; V.y = y0 + dy * e; draw(); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function ensureVisible() {
  if (!isMobile() || !$('#insp').classList.contains('open')) return;
  const o = selObj(); const c = o && objCenter(o, sel.type); if (!c) return;
  const r = cv.getBoundingClientRect(), p = toPX(c.x, c.y), limit = innerHeight * .5 - r.top - 40;
  if (p.y > limit) animatePan(0, limit - p.y);
}
function render(W, H, exporting) {
  C.setTransform(1, 0, 0, 1, 0, 0); C.fillStyle = COL.sheet; C.fillRect(0, 0, W, H);
  C.setTransform(DPR * VV.s, 0, 0, DPR * VV.s, DPR * VV.x, DPR * VV.y);
  const px = 1 / VV.s;
  if (!exporting) { drawBg(); drawCad(px); }
  if (L.grid && !exporting) drawGrid(W, H, px);
  drawRooms(px);
  if (L.lux) drawLux(px);
  if (S.level) drawStairWells(px);
  if (L.ceil) drawCeil(px);
  if (L.tiles) drawTiles(px);
  if (L.pipes) drawPipes(px);
  drawWalls(); drawFinishes(px); drawOpenings(px);
  if (L.furn) drawItems(px);
  drawRoomLabels(px);
  if (L.mep && L.circ) drawCirc(px);
  if (L.mep) drawMep(px);
  if (L.rev && !exporting && P.deal) drawRev(px, dealDiff().rows, S.id);
  if (L.dims) { drawDims(px); drawOverall(px); if (L.auto) drawAutoDims(px); (S.sections || []).forEach(q => drawSectionMark(q, px, sel?.id === q.id ? COL.sel : '#23241F')); }
  if (L.notes) { drawMarks(px); drawTexts(px); }
  if (!exporting) { if (L.comments) drawComments(px); drawSel(px); drawPeers(px); drawDraft(px); }
}
function line(x1, y1, x2, y2) { C.beginPath(); C.moveTo(x1, y1); C.lineTo(x2, y2); C.stroke(); }
function txt(s, x, y, size, o = {}) {
  C.save(); C.translate(x, y); if (o.rot) C.rotate(o.rot);
  C.font = `${o.weight || 400} ${o.stretch ? 'condensed ' : ''}${size}px Archivo, "Noto Sans TC", sans-serif`;
  C.fillStyle = o.color || COL.ink; C.textAlign = o.align || 'center'; C.textBaseline = o.base || 'middle';
  if (o.halo) { C.lineWidth = size * .28; C.strokeStyle = COL.sheet; C.lineJoin = 'round'; C.strokeText(s, 0, 0); }
  C.fillText(s, 0, 0); C.restore();
}
function drawGrid(W, H, px) {
  const a = { x: -VV.x / VV.s, y: -VV.y / VV.s }, b = { x: (W / DPR - VV.x) / VV.s, y: (H / DPR - VV.y) / VV.s };
  for (const [step, col] of [[500, 'rgba(46,74,55,.06)'], [1000, 'rgba(46,74,55,.11)']]) {
    if (step * VV.s < 9) continue;
    C.beginPath();
    for (let x = Math.floor(a.x / step) * step; x <= b.x; x += step) { C.moveTo(x, a.y); C.lineTo(x, b.y); }
    for (let y = Math.floor(a.y / step) * step; y <= b.y; y += step) { C.moveTo(a.x, y); C.lineTo(b.x, y); }
    C.strokeStyle = col; C.lineWidth = px; C.stroke();
  }
}
function drawRooms() { for (const r of S.rooms) { C.fillStyle = hexA(FLOORS[r.floor]?.c || '#ddd', .2); if (r.pts) { C.beginPath(); r.pts.forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.closePath(); C.fill(); } else C.fillRect(r.x, r.y, r.w, r.h); } }
function roomArea(r) { if (!r.pts) return r.w * r.h / 1e6; const p = r.pts; let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2e6; }
function drawRoomLabels(px) {
  for (const r of S.rooms) {
    const [cx, cy] = roomCenter(r), a = roomArea(r);
    const room = Math.min(r.w, r.h) * VV.s; if (room < 30) continue;
    if (room < 84) { txt(r.name, cx, cy, 13 * px, { weight: 700, color: '#33342E', halo: true }); continue; }
    txt(r.name, cx, cy - 8 * px, 14 * px, { weight: 700, color: '#33342E', halo: true });
    txt(`${a.toFixed(1)} m²  ${(a / 3.3058).toFixed(1)} 坪`, cx, cy + 10 * px, 10.5 * px, { color: COL.muted, halo: true });
  }
}
/* arc walls: w.arc is the sagitta in mm, how far the wall's middle bulges from the straight chord (positive toward the wall's left side) */
function arcGeo(w) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (!w.arc || L < 1) return null;
  const s = w.arc, ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, nx = -uy, ny = ux, R = (L * L / 4 + s * s) / (2 * Math.abs(s)), mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, k = s - Math.sign(s) * R;
  return { L, R, s, cx: mx + nx * k, cy: my + ny * k, len: R * 4 * Math.atan(2 * Math.abs(s) / L), mid: { x: mx + nx * s, y: my + ny * s } };
}
function wallPts(w, n) {
  const a = arcGeo(w); if (!a) return [[w.x1, w.y1], [w.x2, w.y2]];
  n = n || clamp(Math.round(a.len / 250), 8, 48);
  const wrap = v => ((v % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI, a1 = Math.atan2(w.y1 - a.cy, w.x1 - a.cx);
  let d = wrap(Math.atan2(w.y2 - a.cy, w.x2 - a.cx) - a1); const dm = wrap(Math.atan2(a.mid.y - a.cy, a.mid.x - a.cx) - a1);
  if (Math.sign(dm) !== Math.sign(d) || Math.abs(dm) > Math.abs(d)) d += d > 0 ? -2 * Math.PI : 2 * Math.PI;
  return Array.from({ length: n + 1 }, (_, i) => { const t = a1 + d * i / n; return [a.cx + a.R * Math.cos(t), a.cy + a.R * Math.sin(t)]; });
}
const wallLen = w => arcGeo(w)?.len ?? Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
const wallDist = (m, w) => w.arc ? polyDist(m, wallPts(w)) : distSeg(m, w.x1, w.y1, w.x2, w.y2);
const wallMid = w => arcGeo(w)?.mid || { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
function offsetPts(w, off) { const a = arcGeo(w); if (!a) { const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L; return [[w.x1 + nx * off, w.y1 + ny * off], [w.x2 + nx * off, w.y2 + ny * off]]; } const sg = Math.sign(a.s); return wallPts(w).map(([x, y]) => [x + (x - a.cx) / a.R * sg * off, y + (y - a.cy) / a.R * sg * off]); }
// for 3D, an arc wall becomes short straight pieces that share its id and finishes
function wallParts() {
  const out = [];
  for (const w of S.walls) {
    if (!w.arc) { out.push(w); continue; }
    const p = wallPts(w), ops = S.openings.filter(o => o.wallId === w.id).map(o => ({ o, g: opGeom(o) })).filter(q => q.g); let s0 = 0;
    for (let i = 1; i < p.length; i++) {
      const len = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), s1 = s0 + len, pops = [];
      for (const { o, g } of ops) { const a = Math.max(s0, g.pos - o.w / 2), b = Math.min(s1, g.pos + o.w / 2); if (b - a > 1) pops.push({ ...o, w: b - a, pos: (a + b) / 2 - s0, noLeaf: true }); }
      out.push({ ...w, x1: p[i - 1][0], y1: p[i - 1][1], x2: p[i][0], y2: p[i][1], ext1: i === 1, ext2: i === p.length - 1, piece: true, pops }); s0 = s1;
    }
  }
  return out;
}
function startBend(w, p) {
  let started = false; const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
  act = {
    move(m2, p2) {
      if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); }
      let s = Math.round(((m2.x - mx) * nx + (m2.y - my) * ny) / 50) * 50; s = clamp(s, -L / 2, L / 2);
      if (Math.abs(s) < 80) delete w.arc; else w.arc = s; showHint(w.arc ? `弧形牆，拱高 ${fmt(Math.abs(s))} mm，弧長 ${fmt(wallLen(w))} mm` : '拖回中間可以改回直牆'); draw();
    },
    up() { if (started) changed(); }
  };
}
function drawWalls() {
  C.strokeStyle = COL.wall; C.lineCap = 'square';
  for (const w of S.walls) { C.lineWidth = w.t; if (w.arc) { C.lineCap = 'butt'; C.lineJoin = 'round'; C.beginPath(); wallPts(w).forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.stroke(); C.lineCap = 'square'; } else line(w.x1, w.y1, w.x2, w.y2); }
  C.lineCap = 'butt';
}
function arcParam(w) {
  const a = arcGeo(w); if (!a) return null;
  const wrap = v => ((v % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI, a1 = Math.atan2(w.y1 - a.cy, w.x1 - a.cx);
  let d = wrap(Math.atan2(w.y2 - a.cy, w.x2 - a.cx) - a1); const dm = wrap(Math.atan2(a.mid.y - a.cy, a.mid.x - a.cx) - a1);
  if (Math.sign(dm) !== Math.sign(d) || Math.abs(dm) > Math.abs(d)) d += d > 0 ? -2 * Math.PI : 2 * Math.PI;
  return { ...a, a1, d, wrap };
}
// distance along a wall (arc length for arc walls) of the point nearest to m
function wallPosAt(w, m) {
  const p = arcParam(w); if (!p) { const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1; return (m.x - w.x1) * (w.x2 - w.x1) / L + (m.y - w.y1) * (w.y2 - w.y1) / L; }
  const f = clamp(p.wrap(Math.atan2(m.y - p.cy, m.x - p.cx) - p.a1) / p.d, 0, 1); return f * p.len;
}
function opGeom(o) {
  const w = wallById(o.wallId); if (!w) return null;
  const p = arcParam(w);
  if (p) { const pos = clamp(o.pos, o.w / 2, Math.max(o.w / 2, p.len - o.w / 2)), t = p.a1 + p.d * pos / p.len, sg = Math.sign(p.d), ux = -Math.sin(t) * sg, uy = Math.cos(t) * sg; return { w, L: p.len, ux, uy, nx: -uy, ny: ux, cx: p.cx + p.R * Math.cos(t), cy: p.cy + p.R * Math.sin(t), pos }; }
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L;
  const pos = clamp(o.pos, o.w / 2, Math.max(o.w / 2, L - o.w / 2));
  return { w, L, ux, uy, nx: -uy, ny: ux, cx: w.x1 + ux * pos, cy: w.y1 + uy * pos, pos };
}
function doorPts(o, g) {
  const s = o.side || 1, hh = o.hinge || 1, hw = o.w / 2;
  const Hx = g.cx - g.ux * hw * hh, Hy = g.cy - g.uy * hw * hh;
  return { Hx, Hy, Ex: Hx + g.nx * s * o.w, Ey: Hy + g.ny * s * o.w, Cx: g.cx + g.ux * hw * hh, Cy: g.cy + g.uy * hw * hh };
}
function drawOpenings(px) {
  for (const o of S.openings) {
    const g = opGeom(o); if (!g) continue;
    const { ux, uy, nx, ny, cx, cy } = g, t = g.w.t, hw = o.w / 2;
    const ax = cx - ux * hw, ay = cy - uy * hw, bx = cx + ux * hw, by = cy + uy * hw;
    C.strokeStyle = COL.sheet; C.lineWidth = t + 2 * px; line(ax, ay, bx, by);
    C.strokeStyle = COL.wall; C.lineWidth = 1.2 * px;
    for (const [ex, ey] of [[ax, ay], [bx, by]]) line(ex - nx * t / 2, ey - ny * t / 2, ex + nx * t / 2, ey + ny * t / 2);
    if (o.type === 'window') {
      C.fillStyle = '#EEF3F4'; C.beginPath(); C.moveTo(ax - nx * t / 2, ay - ny * t / 2); C.lineTo(bx - nx * t / 2, by - ny * t / 2); C.lineTo(bx + nx * t / 2, by + ny * t / 2); C.lineTo(ax + nx * t / 2, ay + ny * t / 2); C.fill();
      C.strokeStyle = '#4E626C'; C.lineWidth = px;
      for (const k of [-t / 2, t / 2]) line(ax + nx * k, ay + ny * k, bx + nx * k, by + ny * k);
      C.lineWidth = 1.8 * px; line(ax, ay, bx, by);
    } else if (!o.noLeaf) {
      const d = doorPts(o, g);
      C.strokeStyle = COL.ink; C.lineWidth = 2 * px; line(d.Hx, d.Hy, d.Ex, d.Ey);
      const a1 = Math.atan2(d.Ey - d.Hy, d.Ex - d.Hx), a2 = Math.atan2(d.Cy - d.Hy, d.Cx - d.Hx);
      let df = a2 - a1; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
      C.lineWidth = px; C.setLineDash([4 * px, 3 * px]); C.beginPath(); C.arc(d.Hx, d.Hy, o.w, a1, a1 + df, df < 0); C.stroke(); C.setLineDash([]);
    }
  }
}
function itemDetail(it, px) {
  const w = it.w, d = it.d, x0 = -w / 2, y0 = -d / 2;
  C.lineWidth = px;
  switch (it.kind) {
    case 'bed':
      C.strokeRect(x0 + w * .07, y0 + d * .05, w * .38, d * .12); C.strokeRect(w * .05, y0 + d * .05, w * .38, d * .12);
      line(x0, y0 + d * .3, -x0, y0 + d * .3); line(x0, y0 + d * .3, -x0 * .2, y0 + d * .42); break;
    case 'sofa': case 'armchair':
      C.strokeRect(x0, y0, w, d * .24); C.strokeRect(x0, y0, w * .1, d); C.strokeRect(-x0 - w * .1, y0, w * .1, d);
      if (it.kind === 'sofa') { line(x0 + w * .1 + (w * .8) / 3, y0 + d * .24, x0 + w * .1 + (w * .8) / 3, -y0); line(x0 + w * .1 + (w * .8) * 2 / 3, y0 + d * .24, x0 + w * .1 + (w * .8) * 2 / 3, -y0); } break;
    case 'chair': C.strokeRect(x0, y0, w, d * .16); break;
    case 'counter':
      C.beginPath(); C.roundRect(x0 + w * .12, y0 + d * .2, Math.min(560, w * .3), d * .6, 40); C.stroke();
      for (const [cx, cy] of [[.6, .35], [.75, .35], [.6, .7], [.75, .7]]) { C.beginPath(); C.arc(x0 + w * cx, y0 + d * cy, Math.min(w, d) * .12, 0, 7); C.stroke(); }
      break;
    case 'island': C.strokeRect(x0 + 40, y0 + 40, w - 80, d - 80); break;
    case 'toilet':
      C.strokeRect(x0, y0, w, d * .26); C.beginPath(); C.ellipse(0, y0 + d * .6, w * .42, d * .34, 0, 0, 7); C.stroke(); break;
    case 'bathtub': C.beginPath(); C.roundRect(x0 + 70, y0 + 70, w - 140, d - 140, d * .3); C.stroke(); C.beginPath(); C.arc(x0 + w * .2, 0, 30, 0, 7); C.stroke(); break;
    case 'vanity': C.beginPath(); C.ellipse(0, d * .05, w * .3, d * .28, 0, 0, 7); C.stroke(); break;
    case 'shower': line(x0, y0, -x0, -y0); line(-x0, y0, x0, -y0); C.beginPath(); C.arc(0, 0, 40, 0, 7); C.stroke(); break;
    case 'wardrobe': C.setLineDash([8 * px, 5 * px]); line(x0 + 30, 0, -x0 - 30, 0); C.setLineDash([]); line(x0, -y0 - 30, -x0, -y0 - 30); break;
    case 'shelf': case 'cabinet': case 'tvstand': case 'nightstand': line(x0, -y0 - 25, -x0, -y0 - 25); break;
    case 'fridge': line(x0, -y0 - 40, -x0, -y0 - 40); line(x0, y0, -x0, -y0 - 40); break;
  }
}
// stairs: straight or U-turn; riser height comes from the item height (floor to floor)
function stairGeo(it) {
  const u = it.stair === 'u', n = Math.max(2, Math.round(it.h / 180)), rise = it.h / n;
  if (!u) return { u, n, rise, tread: it.d / n };
  const n1 = Math.ceil(n / 2), land = Math.min(it.w / 2, 1100); return { u, n, rise, n1, land, tread: (it.d - land) / n1 };
}
function drawStair(it, px) {
  const g = stairGeo(it), x0 = -it.w / 2, y0 = -it.d / 2, ink = 'rgba(42,42,39,.75)'; C.fillStyle = '#F4F1EA'; C.fillRect(x0, y0, it.w, it.d); C.strokeStyle = ink; C.lineWidth = 1.2 * px; C.strokeRect(x0, y0, it.w, it.d); C.lineWidth = px;
  const arrow = (x, ya, yb) => { line(x, ya, x, yb); const d = Math.sign(yb - ya) * 9 * px; C.beginPath(); C.moveTo(x, yb); C.lineTo(x - 5 * px, yb - d); C.lineTo(x + 5 * px, yb - d); C.closePath(); C.fillStyle = ink; C.fill(); };
  if (!g.u) { for (let i = 1; i < g.n; i++) line(x0, -y0 - i * g.tread, -x0, -y0 - i * g.tread); arrow(0, -y0 - g.tread / 2, y0 + g.tread / 2); C.setLineDash([6 * px, 4 * px]); line(x0, 0, -x0, -it.d * .12); C.setLineDash([]); txt('上', 0, -y0 - g.tread * 1.4, 11 * px, { weight: 700, halo: true }); return; }
  const half = it.w / 2, ly = y0 + g.land; line(0, ly, 0, -y0); line(x0, ly, -x0, ly);
  for (let i = 1; i < g.n1; i++) { const y = -y0 - i * g.tread; line(x0, y, 0, y); line(0, y, -x0, y); }
  arrow(x0 + half / 2, -y0 - g.tread / 2, ly + 40); arrow(-x0 - half / 2, ly + 40, -y0 - g.tread / 2); txt('上', x0 + half / 2, -y0 - g.tread * 1.4, 11 * px, { weight: 700, halo: true });
}
// stairs on the floor directly below this one cut an opening through this floor
function stairWells(sh = S) {
  if (!sh.level) return []; const z = sh.level.z || 0, out = [];
  for (const lo of P.sheets) {
    if (!lo.level || lo === sh || Math.abs((lo.level.z || 0) + (lo.level.fh || 3200) - z) > 50) continue;
    for (const it of lo.items) if (it.kind === 'stair') { const a = it.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), hw = it.w / 2, hd = it.d / 2; out.push([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [it.x + x * c - y * s, it.y + x * s + y * c])); }
  }
  return out;
}
function drawStairWells(px) {
  for (const q of stairWells()) {
    C.strokeStyle = '#3A3A36'; C.lineWidth = 1.3 * px; C.setLineDash([8 * px, 4 * px]); C.beginPath(); q.forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.closePath(); C.stroke(); C.setLineDash([]);
    C.lineWidth = px; line(q[0][0], q[0][1], q[2][0], q[2][1]); line(q[1][0], q[1][1], q[3][0], q[3][1]);
    txt('梯井開口', (q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, 11 * px, { weight: 700, halo: true });
  }
}
function stairInsp(o) {
  const g = stairGeo(o), ok = 2 * g.rise + g.tread >= 590 && 2 * g.rise + g.tread <= 660 && g.rise <= 200;
  return `<div class="sec"><h3>樓梯</h3><div class="seg seg-full" role="group" aria-label="樓梯形式"><button data-act="stairT" data-v="straight" aria-pressed="${o.stair !== 'u'}">直梯</button><button data-act="stairT" data-v="u" aria-pressed="${o.stair === 'u'}">U 型迴轉</button></div>
    <div class="kv" style="margin-top:10px"><span>階數</span><b>${g.n} 階</b></div><div class="kv"><span>級高</span><b>${g.rise.toFixed(0)} mm</b></div><div class="kv"><span>級深</span><b>${g.tread.toFixed(0)} mm</b></div>${g.u ? `<div class="kv"><span>迴轉平台</span><b>${fmt(g.land)} mm</b></div>` : ''}
    <p class="note" ${ok ? '' : 'style="color:#B4561C"'}>${ok ? '踏階尺寸舒適（2 × 級高 + 級深約 60 到 65 cm）。' : '踏階可能太陡或太緩：建議級高 20 cm 以下，2 × 級高 + 級深約 60 到 65 cm，可以調整樓梯深度或高度。'}高度請設成樓層高度${S.level?.fh ? `（目前 ${fmt(S.level.fh)} mm）` : ''}。</p></div>`;
}
function drawItems(px) {
  const list = [...S.items].sort((a, b) => (b.kind === 'rug') - (a.kind === 'rug'));
  for (const it of list) {
    const mc = MATS[it.mat]?.c || '#D9BC90';
    C.save(); C.translate(it.x, it.y); C.rotate(it.rot * Math.PI / 180);
    const x0 = -it.w / 2, y0 = -it.d / 2;
    if (it.kind === 'rug') {
      C.fillStyle = hexA(mc, .35); C.fillRect(x0, y0, it.w, it.d);
      C.setLineDash([6 * px, 4 * px]); C.strokeStyle = 'rgba(107,90,64,.55)'; C.lineWidth = px; C.strokeRect(x0 + 40, y0 + 40, it.w - 80, it.d - 80); C.setLineDash([]);
    } else if (it.kind === 'upper') {
      C.strokeStyle = 'rgba(60,60,55,.65)'; C.lineWidth = px; C.setLineDash([7 * px, 4 * px]); C.strokeRect(x0, y0, it.w, it.d); line(x0, y0, -x0, -y0); line(-x0, y0, x0, -y0); C.setLineDash([]);
    } else if (it.kind === 'stair') {
      drawStair(it, px);
    } else if (it.kind === 'plant') {
      C.fillStyle = hexA(mc, .35); C.strokeStyle = mix(mc, '#000000', .3); C.lineWidth = px;
      C.beginPath(); C.arc(0, 0, it.w / 2, 0, 7); C.fill(); C.stroke();
      for (let a = 0; a < 6.28; a += 1.05) line(0, 0, Math.cos(a) * it.w * .45, Math.sin(a) * it.w * .45);
    } else {
      C.fillStyle = it.mat === 'glass' ? 'rgba(207,224,224,.45)' : mix(mc, COL.sheet, .42);
      C.fillRect(x0, y0, it.w, it.d);
      C.strokeStyle = mix(mc, '#2A2A27', .55); C.lineWidth = 1.2 * px; C.strokeRect(x0, y0, it.w, it.d);
      itemDetail(it, px);
    }
    C.restore();
    if (VV.s * Math.min(it.w, it.d) > 22 && it.kind !== 'rug') txt(it.code, it.x, it.y, 9.5 * px, { weight: 600, color: '#4F4331', stretch: true, halo: true });
  }
}
function mepSym(m, px, color) {
  const r = 7 * px, { x, y } = m; C.lineWidth = 1.3 * px; C.strokeStyle = color || COL.ink;
  switch (m.kind) {
    case 'light': {
      const k = m.fx || 'down', a = (m.rot || 0) * Math.PI / 180;
      if (k === 'strip') { const L = (m.len ?? FX.strip.len) / 2, ux = Math.cos(a) * L, uy = Math.sin(a) * L; C.save(); C.lineWidth = 3.2 * px; C.strokeStyle = color || (m.off ? '#9a978f' : '#C7772B'); C.setLineDash([9 * px, 3 * px]); line(x - ux, y - uy, x + ux, y + uy); C.restore(); C.fillStyle = COL.sheet; C.beginPath(); C.arc(x, y, r * .45, 0, 7); C.fill(); C.stroke(); break; }
      const rr = k === 'ceil' ? r * 1.35 : r; C.fillStyle = m.off ? '#E2E0DA' : COL.sheet; C.beginPath(); C.arc(x, y, rr, 0, 7); C.fill(); C.stroke();
      if (k === 'ceil') { C.beginPath(); C.arc(x, y, rr * .6, 0, 7); C.stroke(); }
      else if (k === 'wall') { C.fillStyle = color || COL.ink; C.beginPath(); C.arc(x, y, rr, Math.PI, 0); C.fill(); }
      else { line(x - r * .7, y - r * .7, x + r * .7, y + r * .7); line(x + r * .7, y - r * .7, x - r * .7, y + r * .7); }
      if (k === 'pendant') { C.fillStyle = color || COL.ink; C.beginPath(); C.arc(x, y, r * .32, 0, 7); C.fill(); }
      if (k === 'spot') { const ex = x + Math.cos(a) * r * 2.1, ey = y + Math.sin(a) * r * 2.1; line(x + Math.cos(a) * r, y + Math.sin(a) * r, ex, ey); C.beginPath(); C.moveTo(ex, ey); C.lineTo(ex - Math.cos(a - .5) * r * .7, ey - Math.sin(a - .5) * r * .7); C.lineTo(ex - Math.cos(a + .5) * r * .7, ey - Math.sin(a + .5) * r * .7); C.closePath(); C.fillStyle = color || COL.ink; C.fill(); }
      break;
    }
    case 'outlet': C.fillStyle = '#fff'; C.beginPath(); C.arc(x, y, r, 0, 7); C.fill(); C.stroke(); line(x - r * .35, y - r * .45, x - r * .35, y + r * .45); line(x + r * .35, y - r * .45, x + r * .35, y + r * .45); break;
    case 'switch': C.fillStyle = '#fff'; C.beginPath(); C.arc(x, y, r, 0, 7); C.fill(); C.stroke(); txt('S', x, y + .5 * px, 9 * px, { weight: 700 }); break;
    case 'water': C.fillStyle = PIPES.cold.c; C.beginPath(); C.moveTo(x, y - r); C.lineTo(x + r, y + r * .8); C.lineTo(x - r, y + r * .8); C.closePath(); C.fill(); break;
    case 'drain': C.strokeStyle = PIPES.drain.c; C.lineWidth = 2 * px; C.fillStyle = '#fff'; C.beginPath(); C.arc(x, y, r * .9, 0, 7); C.fill(); C.stroke(); C.fillStyle = PIPES.drain.c; C.beginPath(); C.arc(x, y, r * .3, 0, 7); C.fill(); break;
    case 'ac': C.fillStyle = '#fff'; C.fillRect(x - r * 1.5, y - r * .8, r * 3, r * 1.6); C.strokeRect(x - r * 1.5, y - r * .8, r * 3, r * 1.6); txt('AC', x, y + .5 * px, 8 * px, { weight: 700, stretch: true }); break;
    case 'data': C.fillStyle = '#fff'; C.beginPath(); C.moveTo(x, y + r); C.lineTo(x + r, y - r * .8); C.lineTo(x - r, y - r * .8); C.closePath(); C.fill(); C.stroke(); break;
  }
}
function drawMep(px) {
  for (const m of S.mep) {
    if (L.mepKinds && !L.mepKinds.includes(m.kind)) continue;
    mepSym(m, px);
    if (VV.s > .03) txt(m.code, m.x + 9 * px, m.y - 8 * px, 9.5 * px, { align: 'left', weight: 600, color: '#3D4A41', stretch: true, halo: true });
  }
}
function drawPipes(px) {
  C.lineJoin = 'round'; C.lineCap = 'round';
  for (const p of S.pipes) {
    const k = PIPES[p.kind] || PIPES.cold; C.strokeStyle = k.c; C.lineWidth = 2.2 * px;
    if (k.dash) C.setLineDash([7 * px, 4 * px]);
    C.beginPath(); p.pts.forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.stroke(); C.setLineDash([]);
  }
  C.lineCap = 'butt';
}
function dimLine(x1, y1, x2, y2, px, label, col = '#4B4C45') {
  const Ln = Math.hypot(x2 - x1, y2 - y1); if (Ln < 1) return;
  const ux = (x2 - x1) / Ln, uy = (y2 - y1) / Ln, nx = -uy, ny = ux;
  C.strokeStyle = col; C.lineWidth = px; line(x1, y1, x2, y2);
  const tk = 5 * px;
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    line(x - nx * tk * 1.4, y - ny * tk * 1.4, x + nx * tk * 1.4, y + ny * tk * 1.4);
    C.lineWidth = 1.8 * px; line(x - (ux + nx) * tk * .7, y - (uy + ny) * tk * .7, x + (ux + nx) * tk * .7, y + (uy + ny) * tk * .7); C.lineWidth = px;
  }
  let a = Math.atan2(uy, ux); if (a > Math.PI / 2 + .01 || a < -Math.PI / 2 + .01) a += Math.PI;
  const ox = Math.sin(a) * 8 * px, oy = -Math.cos(a) * 8 * px;
  txt(label, (x1 + x2) / 2 + ox, (y1 + y2) / 2 + oy, 10.5 * px, { rot: a, color: col, weight: 500, stretch: true, halo: true });
}
function drawDims(px) { for (const d of S.dims) dimLine(d.x1, d.y1, d.x2, d.y2, px, fmt(Math.hypot(d.x2 - d.x1, d.y2 - d.y1))); }
// automatic chains: wall corners and opening edges along each outside face, and openings on interior walls
function drawAutoDims(px) {
  if (!S.walls.length) return;
  const b = bounds(), at0 = Math.max(600, 34 * px) * .55, ext = (x1, y1, x2, y2) => { C.strokeStyle = 'rgba(75,76,69,.3)'; C.lineWidth = px; line(x1, y1, x2, y2); };
  for (const [ax, v, sg] of [['y', b.y, -1], ['y', b.y + b.h, 1], ['x', b.x, -1], ['x', b.x + b.w, 1]]) {
    const al = ax === 'y' ? 'x' : 'y', pts = new Set();
    for (const w of S.walls) {
      if (w.arc || Math.abs(w[ax + '1'] - v) > 1 || Math.abs(w[ax + '2'] - v) > 1) continue;
      pts.add(Math.round(w[al + '1'])); pts.add(Math.round(w[al + '2']));
      for (const o of S.openings) if (o.wallId === w.id) { const g = opGeom(o); if (!g) continue; const c = al === 'x' ? g.cx : g.cy, d = Math.abs(al === 'x' ? g.ux : g.uy) * o.w / 2; pts.add(Math.round(c - d)); pts.add(Math.round(c + d)); }
    }
    const list = [...pts].sort((p, q) => p - q); if (list.length < 3) continue;
    const at = v + sg * at0;
    for (let i = 1; i < list.length; i++) { const p0 = list[i - 1], p1 = list[i]; if (p1 - p0 < 1) continue; if (ax === 'y') dimLine(p0, at, p1, at, px, fmt(p1 - p0)); else dimLine(at, p1, at, p0, px, fmt(p1 - p0)); }
    for (const q of list) if (ax === 'y') ext(q, v + sg * 140, q, at + sg * 4 * px); else ext(v + sg * 140, q, at + sg * 4 * px, q);
  }
  for (const w of S.walls) {
    if (w.arc || isExterior(w, b)) continue; const ops = S.openings.filter(o => o.wallId === w.id); if (!ops.length) continue;
    const Ln = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), ux = (w.x2 - w.x1) / Ln, uy = (w.y2 - w.y1) / Ln, nx = -uy, ny = ux, k = w.t / 2 + 220, ts = [0, Ln];
    ops.forEach(o => { const g = opGeom(o); if (g) ts.push(g.pos - o.w / 2, g.pos + o.w / 2); }); ts.sort((p, q) => p - q);
    for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] >= 1) dimLine(w.x1 + ux * ts[i - 1] + nx * k, w.y1 + uy * ts[i - 1] + ny * k, w.x1 + ux * ts[i] + nx * k, w.y1 + uy * ts[i] + ny * k, px, fmt(ts[i] - ts[i - 1]), '#6B6B62');
  }
}
function drawOverall(px) {
  if (!S.walls.length) return;
  const b = bounds(), off = Math.max(600, 34 * px);
  C.strokeStyle = 'rgba(75,76,69,.35)'; C.lineWidth = px;
  line(b.x, b.y - 140, b.x, b.y - off - 5 * px); line(b.x + b.w, b.y - 140, b.x + b.w, b.y - off - 5 * px);
  line(b.x - 140, b.y, b.x - off - 5 * px, b.y); line(b.x - 140, b.y + b.h, b.x - off - 5 * px, b.y + b.h);
  dimLine(b.x, b.y - off, b.x + b.w, b.y - off, px, fmt(b.w));
  dimLine(b.x - off, b.y + b.h, b.x - off, b.y, px, fmt(b.h));
}
function drawMarks() {
  C.lineJoin = 'round'; C.lineCap = 'round';
  for (const m of S.marks) {
    C.strokeStyle = m.color;
    if (m.pr && m.pr.length === m.pts.length) { for (let i = 1; i < m.pts.length; i++) { C.lineWidth = m.width * (.35 + (m.pr[i - 1] + m.pr[i]) * .6); line(m.pts[i - 1][0], m.pts[i - 1][1], m.pts[i][0], m.pts[i][1]); } continue; }
    C.lineWidth = m.width; C.beginPath(); m.pts.forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.stroke();
  }
  C.lineCap = 'butt';
}
function textBox(t) {
  C.font = `500 ${t.size}px Archivo, "Noto Sans TC", sans-serif`;
  const lines = String(t.text).split('\n'); const w = Math.max(...lines.map(l => C.measureText(l).width), t.size);
  const pad = t.style === 'note' ? t.size * .45 : 0;
  return { x: t.x - pad, y: t.y - t.size * .7 - pad, w: w + pad * 2, h: lines.length * t.size * 1.35 + pad * 2, lines, pad };
}
function drawTexts(px) {
  for (const t of S.texts) {
    if (editing && editing.id === t.id) continue;
    const b = textBox(t);
    if (t.style === 'note') {
      C.fillStyle = '#ECEFE3'; C.strokeStyle = '#B9C6AC'; C.lineWidth = px;
      C.beginPath(); C.roundRect(b.x, b.y, b.w, b.h, t.size * .3); C.fill(); C.stroke();
    }
    b.lines.forEach((l, i) => txt(l, t.x, t.y + i * t.size * 1.35, t.size, { align: 'left', color: t.color, weight: 500 }));
  }
}
function selBox(o, type) {
  const pad = 6 / VV.s;
  if (type === 'texts') { const b = textBox(o); return [b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2]; }
  const pts = type === 'marks' || type === 'pipes' ? o.pts : [[o.x1, o.y1], [o.x2, o.y2]];
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2];
}
function handle(x, y, px) { const s = 4.5 * px; C.fillStyle = '#fff'; C.strokeStyle = COL.sel; C.lineWidth = 1.5 * px; C.fillRect(x - s, y - s, s * 2, s * 2); C.strokeRect(x - s, y - s, s * 2, s * 2); }
function drawSel(px) {
  if (msel.length) {
    for (const h of msel) { const o = (S[h.type] || []).find(x => x.id === h.id); if (o) drawSelOne(o, h.type, px, false); }
    const b = unionBox(msel.map(h => { const o = (S[h.type] || []).find(x => x.id === h.id); return o && aabb(o, h.type); }).filter(Boolean));
    if (b) { C.strokeStyle = COL.sel; C.lineWidth = px; C.setLineDash([2 * px, 3 * px]); C.strokeRect(b.x0 - 14 * px, b.y0 - 14 * px, b.x1 - b.x0 + 28 * px, b.y1 - b.y0 + 28 * px); C.setLineDash([]); }
  } else { const o = selObj(); if (o) drawSelOne(o, sel.type, px, true); }
  if (guides.length) {
    const x0 = -VV.x / VV.s, x1 = (cv.width / DPR - VV.x) / VV.s, y0 = -VV.y / VV.s, y1 = (cv.height / DPR - VV.y) / VV.s;
    C.strokeStyle = '#D2416E'; C.lineWidth = px; C.setLineDash([4 * px, 3 * px]);
    for (const g of guides) g.ax === 'x' ? line(g.v, y0, g.v, y1) : line(x0, g.v, x1, g.v); C.setLineDash([]);
  }
  if (marq) {
    const x = Math.min(marq.a.x, marq.b.x), y = Math.min(marq.a.y, marq.b.y), w = Math.abs(marq.b.x - marq.a.x), h = Math.abs(marq.b.y - marq.a.y);
    C.fillStyle = 'rgba(46,125,91,.07)'; C.fillRect(x, y, w, h); C.strokeStyle = COL.sel; C.lineWidth = px; C.setLineDash([5 * px, 3 * px]); C.strokeRect(x, y, w, h); C.setLineDash([]);
  }
  if (hud) txt(hud.t, hud.x, hud.y - 22 * px, 12 * px, { weight: 700, color: COL.sel, halo: true });
}
function itemHandles(o, px) {
  const a = o.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), W = (lx, ly) => ({ x: o.x + lx * cs - ly * sn, y: o.y + lx * sn + ly * cs });
  const hs = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]].map(([k, sx, sy]) => ({ k, sx, sy, ...W(sx * o.w / 2, sy * o.d / 2) }));
  hs.push({ k: 'rot', ...W(0, -o.d / 2 - 30 * px), base: W(0, -o.d / 2) });
  return hs;
}
function drawSelOne(o, t, px, single) {
  C.strokeStyle = COL.sel; C.lineWidth = 1.5 * px; C.setLineDash([5 * px, 3 * px]);
  if (t === 'items') {
    C.save(); C.translate(o.x, o.y); C.rotate(o.rot * Math.PI / 180); const p = 5 * px;
    C.strokeRect(-o.w / 2 - p, -o.d / 2 - p, o.w + 2 * p, o.d + 2 * p); C.setLineDash([]);
    C.fillStyle = COL.sel; C.beginPath(); C.moveTo(-6 * px, -o.d / 2 - p - 3 * px); C.lineTo(6 * px, -o.d / 2 - p - 3 * px); C.lineTo(0, -o.d / 2 - p - 10 * px); C.closePath(); C.fill();
    C.restore();
    C.setLineDash([]);
    if (single && tool === 'select' && !locked('items') && !readOnly()) {
      const hs = itemHandles(o, px), r = coarse ? 6 : 4.5;
      const rh = hs.find(h => h.k === 'rot'); C.strokeStyle = COL.sel; C.lineWidth = 1.2 * px; line(rh.base.x, rh.base.y, rh.x, rh.y);
      C.fillStyle = '#fff'; C.beginPath(); C.arc(rh.x, rh.y, (r + 1.5) * px, 0, 7); C.fill(); C.stroke();
      for (const h of hs) if (h.k !== 'rot' && (h.sx && h.sy || Math.min(o.w, o.d) * VV.s > 40)) { const q = r * px; C.fillStyle = '#fff'; C.lineWidth = 1.4 * px; C.fillRect(h.x - q, h.y - q, q * 2, q * 2); C.strokeRect(h.x - q, h.y - q, q * 2, q * 2); }
    }
  } else if (t === 'walls') {
    C.setLineDash([]); C.lineWidth = 2 * px; if (o.arc) { C.beginPath(); wallPts(o).forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.stroke(); } else line(o.x1, o.y1, o.x2, o.y2); handle(o.x1, o.y1, px); handle(o.x2, o.y2, px);
    { const mp = wallMid(o), r = 6 * px; C.fillStyle = '#fff'; C.strokeStyle = COL.sel; C.lineWidth = 1.5 * px; C.beginPath(); C.moveTo(mp.x, mp.y - r); C.lineTo(mp.x + r, mp.y); C.lineTo(mp.x, mp.y + r); C.lineTo(mp.x - r, mp.y); C.closePath(); C.fill(); C.stroke(); }
    if (o.arc) { const mp = wallMid(o); txt(`弧長 ${fmt(wallLen(o))}`, mp.x, mp.y - o.t / 2 - 22 * px, 10.5 * px, { weight: 600, color: COL.sel, halo: true }); } else {
    const Ln = Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
    const ux = (o.x2 - o.x1) / Ln, uy = (o.y2 - o.y1) / Ln, off = o.t / 2 + 16 * px;
    dimLine(o.x1 - uy * off, o.y1 + ux * off, o.x2 - uy * off, o.y2 + ux * off, px, fmt(Ln), COL.sel); }
  } else if (t === 'openings') {
    const g = opGeom(o); if (g) { C.setLineDash([]); C.lineWidth = 2.5 * px; const hw = o.w / 2; line(g.cx - g.ux * hw, g.cy - g.uy * hw, g.cx + g.ux * hw, g.cy + g.uy * hw); handle(g.cx, g.cy, px); }
  } else if (t === 'rooms') {
    C.beginPath(); rpts(o).forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.closePath(); C.stroke();
  } else if (t === 'mep') {
    C.setLineDash([]); C.beginPath(); C.arc(o.x, o.y, 12 * px, 0, 7); C.stroke();
  } else {
    const [x, y, w, h] = selBox(o, t); C.strokeRect(x, y, w, h);
  }
  C.setLineDash([]);
}
function drawDraft(px) {
  if (draft && draft.kind === 'calib') {
    const a = draft.a, b = draft.b || draft.hover; C.fillStyle = COL.sel;
    for (const q of [a, b]) if (q) { C.beginPath(); C.arc(q.x, q.y, 5 * px, 0, 7); C.fill(); }
    if (b) { C.strokeStyle = COL.sel; C.lineWidth = 2 * px; C.setLineDash([6 * px, 4 * px]); line(a.x, a.y, b.x, b.y); C.setLineDash([]); txt(`目前 ${fmt(Math.hypot(b.x - a.x, b.y - a.y))} mm`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 14 * px, 11 * px, { weight: 600, color: COL.sel, halo: true }); }
    return;
  }
  if (tool === 'furn' && hoverM && !draft) {
    const k = LIB[opt.furn]; const p = snapGrid(hoverM);
    C.save(); C.globalAlpha = .45; C.fillStyle = MATS[k.mat].c; C.fillRect(p.x - k.w / 2, p.y - k.d / 2, k.w, k.d); C.restore();
    txt(k.name, p.x, p.y, 11 * px, { weight: 600, halo: true });
  }
  if (penHover && hoverM && !draft && (tool === 'sketch' || tool === 'pen' || tool === 'wall')) { C.strokeStyle = COL.sel; C.lineWidth = 1.2 * px; C.beginPath(); C.arc(hoverM.x, hoverM.y, 5 * px, 0, 7); C.stroke(); }
  if (!draft) return;
  if (draft.kind === 'sketch') {
    const pts = draft.pts; C.save(); C.lineCap = 'round'; C.lineJoin = 'round'; C.strokeStyle = 'rgba(46,74,55,.85)';
    for (let i = 1; i < pts.length; i++) { C.lineWidth = (1 + pts[i][2] * 3.2) * px; line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); }
    if (pts.length > 6) { C.strokeStyle = 'rgba(46,125,91,.6)'; C.lineWidth = 1.2 * px; C.setLineDash([4 * px, 4 * px]); C.beginPath(); C.arc(pts[0][0], pts[0][1], Math.max(350, 28 * px), 0, 7); C.stroke(); }
    C.restore(); return;
  }
  if (draft.kind === 'poly') {
    const pts = draft.pts, h = draft.hover;
    C.fillStyle = 'rgba(46,74,55,.08)'; C.beginPath(); pts.forEach((q, i) => i ? C.lineTo(q.x, q.y) : C.moveTo(q.x, q.y)); if (h) C.lineTo(h.x, h.y); C.closePath(); C.fill();
    C.strokeStyle = 'rgba(42,42,39,.5)'; C.lineWidth = opt.wallT; C.lineCap = 'square'; C.beginPath(); pts.forEach((q, i) => i ? C.lineTo(q.x, q.y) : C.moveTo(q.x, q.y)); if (h) C.lineTo(h.x, h.y); C.stroke(); C.lineCap = 'butt';
    C.strokeStyle = COL.sel; C.lineWidth = 1.5 * px; C.beginPath(); C.arc(pts[0].x, pts[0].y, 9 * px, 0, 7); C.stroke();
    if (h) { const l = pts[pts.length - 1], Ln = Math.hypot(h.x - l.x, h.y - l.y); if (Ln > 1) txt(fmt(Ln) + ' mm', (l.x + h.x) / 2, (l.y + h.y) / 2 - 16 * px, 11 * px, { weight: 600, color: COL.sel, halo: true }); }
    return;
  }
  if (draft.kind === 'wall' || draft.kind === 'pipe') {
    const last = draft.pts[draft.pts.length - 1], h = draft.hover; if (!h) return;
    if (draft.kind === 'wall') { C.strokeStyle = 'rgba(42,42,39,.45)'; C.lineWidth = opt.wallT; C.lineCap = 'square'; }
    else { C.strokeStyle = PIPES[opt.pipe].c; C.lineWidth = 2.2 * px; }
    line(last.x, last.y, h.x, h.y); C.lineCap = 'butt';
    const Ln = Math.hypot(h.x - last.x, h.y - last.y);
    if (Ln > 1) txt(fmt(Ln) + ' mm', (last.x + h.x) / 2, (last.y + h.y) / 2 - 16 * px, 11 * px, { weight: 600, color: COL.sel, halo: true });
    C.strokeStyle = COL.sel; C.lineWidth = px; C.beginPath(); C.arc(h.x, h.y, 5 * px, 0, 7); C.stroke();
  } else if (draft.kind === 'room') {
    const { a, b } = draft; if (!b) return; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    C.fillStyle = 'rgba(46,74,55,.08)'; C.fillRect(x, y, w, h); C.strokeStyle = 'rgba(42,42,39,.5)'; C.lineWidth = opt.wallT; C.lineCap = 'square'; C.strokeRect(x, y, w, h); C.lineCap = 'butt';
    txt(`${fmt(w)} × ${fmt(h)}`, x + w / 2, y + h / 2, 12 * px, { weight: 600, color: COL.sel, halo: true });
  } else if (draft.kind === 'section' && draft.b) {
    drawSectionMark({ name: '?', x1: draft.a.x, y1: draft.a.y, x2: draft.b.x, y2: draft.b.y, look: 1 }, px, COL.sel);
  } else if (draft.kind === 'dim' && draft.b) {
    dimLine(draft.a.x, draft.a.y, draft.b.x, draft.b.y, px, fmt(Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y)), COL.sel);
  }
}

/* ============ hit testing & snapping ============ */
function distSeg(p, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p.x - ax) * dx + (p.y - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy);
}
const polyDist = (p, pts) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, distSeg(p, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return pts.length === 1 ? Math.hypot(p.x - pts[0][0], p.y - pts[0][1]) : d; };
function hit(m) {
  const tol = (ptrType === 'touch' ? 14 : 8) / V.s;
  C = ctx; VV = V;
  if (L.comments) for (const c of [...(S.comments || [])].reverse()) { if (c.resolved && !(sel && sel.id === c.id)) continue; if (Math.hypot(m.x - c.x, m.y - (c.y - 17 / V.s)) < (ptrType === 'touch' ? 22 : 14) / V.s) return { type: 'comments', id: c.id }; }
  if (L.notes && !locked('texts')) for (const t of [...S.texts].reverse()) { const b = textBox(t); if (m.x >= b.x - tol && m.x <= b.x + b.w + tol && m.y >= b.y - tol && m.y <= b.y + b.h + tol) return { type: 'texts', id: t.id }; }
  if (L.mep && !locked('mep')) for (const x of [...S.mep].reverse()) if (Math.hypot(m.x - x.x, m.y - x.y) < (ptrType === 'touch' ? 18 : 11) / V.s) return { type: 'mep', id: x.id };
  if (!locked('openings')) for (const o of S.openings) {
    const g = opGeom(o); if (!g) continue;
    const along = (m.x - g.w.x1) * g.ux + (m.y - g.w.y1) * g.uy, perp = Math.abs((m.x - g.w.x1) * g.nx + (m.y - g.w.y1) * g.ny);
    if (Math.abs(along - g.pos) <= o.w / 2 && perp <= g.w.t / 2 + tol) return { type: 'openings', id: o.id };
  }
  if (L.furn && !locked('items')) {
    const list = [...S.items].reverse().sort((a, b) => (a.kind === 'rug') - (b.kind === 'rug'));
    for (const it of list) {
      const a = -it.rot * Math.PI / 180, dx = m.x - it.x, dy = m.y - it.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(lx) <= it.w / 2 + tol * .5 && Math.abs(ly) <= it.d / 2 + tol * .5) return { type: 'items', id: it.id };
    }
  }
  if (L.notes && !locked('marks')) for (const k of [...S.marks].reverse()) if (polyDist(m, k.pts) < Math.max(tol, k.width / 2)) return { type: 'marks', id: k.id };
  if (L.pipes && !locked('pipes')) for (const p of [...S.pipes].reverse()) if (polyDist(m, p.pts) < tol) return { type: 'pipes', id: p.id };
  if (L.dims && !locked('dims')) for (const q of S.sections || []) if (distSeg(m, q.x1, q.y1, q.x2, q.y2) < tol) return { type: 'sections', id: q.id };
  if (L.dims && !locked('dims')) for (const d of S.dims) if (distSeg(m, d.x1, d.y1, d.x2, d.y2) < tol) return { type: 'dims', id: d.id };
  if (!locked('walls')) for (const w of [...S.walls].reverse()) if (wallDist(m, w) < w.t / 2 + tol * .6) return { type: 'walls', id: w.id };
  if (!locked('rooms')) for (const r of [...S.rooms].reverse()) if (inRoom(r, m.x, m.y)) return { type: 'rooms', id: r.id };
  return null;
}
const snapGrid = m => ({ x: Math.round(m.x / GRID) * GRID, y: Math.round(m.y / GRID) * GRID });
let altDown = false;
function snap(m, from, skip) {
  const tol = 12 / V.s; let best = null, bd = tol;
  for (const w of S.walls) { if (w === skip) continue; for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]]) { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; best = { x, y }; } } }
  if (best) return best;
  { const cs = cadSnap(m, tol); if (cs) return cs; }
  let { x, y } = snapGrid(m);
  if (from && !altDown) { const dx = x - from.x, dy = y - from.y; if (Math.abs(dy) < Math.abs(dx) * .2) y = from.y; else if (Math.abs(dx) < Math.abs(dy) * .2) x = from.x; }
  return { x, y };
}
function nearestWall(m) {
  let best = null, bd = Infinity;
  for (const w of S.walls) { const d = wallDist(m, w) - w.t / 2; if (d < bd) { bd = d; best = w; } }
  return bd < 18 / V.s ? best : null;
}
function connected(w) {
  const res = [];
  for (const o of S.walls) { if (o === w) continue; for (const e of [1, 2]) for (const f of [1, 2]) if (Math.hypot(o['x' + e] - w['x' + f], o['y' + e] - w['y' + f]) < 1) res.push({ w: o, e, f }); }
  return res;
}

/* ============ tools ============ */
const TOOLS = [
  ['select', '選取', 'V', '<path d="M5 3l13 7.5-5.5 1.8L10 18z"/>'],
  ['pan', '平移', 'H', '<path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>'],
  '-',
  ['wall', '畫牆', 'W', '<path d="M4 6h16v4H4zM4 14h7v4H4zM13 14h7v4h-7z"/>'],
  ['sketch', '草圖描牆', 'S', '<path d="M4 17c2.5-.5 3-8 7-8s3.5 6 9 5"/><path d="M4 21h16" stroke-dasharray="2 2"/>'],
  ['room', '房間', 'B', '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h5M15 4v5"/>'],
  ['poly', '多邊形房間', 'G', '<path d="M4 20V4h9v7h7v9z"/>'],
  ['door', '門', 'D', '<path d="M4 20h16M6 20V6"/><path d="M6 6a14 14 0 0 1 14 14" stroke-dasharray="2 2"/>'],
  ['window', '窗', 'N', '<rect x="3" y="9" width="18" height="6"/><path d="M3 12h18"/>'],
  '-',
  ['furn', '家具', 'F', '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M3 11h18v6H3zM5 17v2M19 17v2"/>'],
  ['mep', '水電點位', 'E', '<circle cx="12" cy="12" r="7"/><path d="M9 8.5v7M15 8.5v7"/>'],
  ['pipe', '管線', 'P', '<path d="M4 6h9a4 4 0 0 1 4 4v10"/><circle cx="4" cy="6" r="1.5"/><circle cx="17" cy="20" r="1.5"/>'],
  '-',
  ['pen', '手繪標記', 'M', '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>'],
  ['text', '文字', 'T', '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'],
  ['comment', '留言', 'C', '<path d="M5 5h14v10h-8l-4 4v-4H5z"/><path d="M9 9h6M9 12h4"/>'],
  ['section', '剖面線', 'Y', '<path d="M4 12h16" stroke-dasharray="4 2"/><path d="M4 7v10M20 7v10M4 7l3 2M20 7l-3 2"/>'],
  ['dim', '尺寸標註', 'K', '<path d="M4 8v8M20 8v8M4 12h16M7 9.5L4 12l3 2.5M17 9.5l3 2.5-3 2.5"/>'],
  ['eraser', '刪除', 'X', '<path d="M8 20h12M4 15l9-9 6 6-7 7H8z"/>']
];
const HINTS = {
  select: '點選物件編輯，拖曳空白處框選多個物件，Shift 點選可加選；按住空白鍵或右鍵拖曳平移',
  pan: '拖曳平移圖面，滾輪縮放', wall: '點擊放置牆角，連續點擊畫出牆面，在同一點再點一次結束（按住 Alt 可畫斜牆）',
  sketch: '像在紙上一樣隨手畫牆，放開後自動拉直、對齊直角並接上既有牆角；畫回起點會自動形成房間',
  section: '拖曳畫出剖面線，箭頭指向觀看方向，點選後可以查看剖面圖', room: '拖曳畫出房間，會自動產生四面牆', poly: '依序點出每個牆角，點回第一個角就完成，適合 L 型或斜牆空間', door: '點擊牆面放置門', window: '點擊牆面放置窗',
  furn: '從家具庫選擇，再點擊平面放置', mep: '點擊放置點位，可連續放置', pipe: '點擊畫出管線轉折，同一點再點一次結束',
  calib: '在底圖上點兩個已知尺寸的端點，例如標著 4,600 的牆兩端', bgmove: '拖曳移動底圖，對齊已經畫好的牆', elev: '點選要看立面的牆，點在牆的哪一側，就從那一側看過去',
  comment: '點擊圖面放置留言，和家人或設計師討論', pen: '直接在圖面上手繪標記', text: '點擊圖面加入文字，Enter 完成，Shift+Enter 換行', dim: '拖曳量測距離並留下尺寸線', eraser: '點擊或拖過物件即可刪除'
};
if (coarse) Object.assign(HINTS, { select: '點選物件編輯，拖曳移動，雙指縮放與平移', wall: '點擊放置牆角，連續點擊畫出牆面，按「完成」結束', pipe: '點擊畫出管線轉折，按「完成」結束', text: '點擊圖面加入文字' });
const SHORT = { section: '剖面', mep: '水電', pen: '手繪', dim: '尺寸', poly: '多邊形', sketch: '草圖' };
const PHONE_MAIN = ['select', 'wall', 'sketch', 'room', 'furn', 'mep'];
function buildRail() {
  const btn = (t, cls = '') => `<button class="tool${cls}" data-tool="${t[0]}" aria-pressed="false" aria-label="${t[1]}（快速鍵 ${t[2]}）"><svg class="i" viewBox="0 0 24 24">${t[3]}</svg><span class="lbl" aria-hidden="true">${SHORT[t[0]] || t[1]}</span></button>`;
  $('#rail').innerHTML = TOOLS.map(t => t === '-' ? '<span class="sep" aria-hidden="true"></span>' : btn(t, PHONE_MAIN.includes(t[0]) ? '' : ' sec2')).join('')
    + '<button class="tool more" id="moreTool" aria-expanded="false" aria-controls="toolMore" aria-label="更多工具"><svg class="i" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg><span class="lbl" aria-hidden="true">更多</span></button>';
  $('#toolMore').innerHTML = TOOLS.filter(t => t !== '-' && !PHONE_MAIN.includes(t[0]) && t[0] !== 'pan').map(t => btn(t)).join('');
}
function setMore(open) { $('#toolMore').hidden = !open; $('#moreTool')?.setAttribute('aria-expanded', open); }
const tip = $('#tip');
function showTip(b) {
  if (coarse || isMobile()) return; const t = TOOLS.find(x => x[0] === b.dataset.tool); if (!t) return;
  tip.innerHTML = `${t[1]}<kbd>${t[2]}</kbd>`; const r = b.getBoundingClientRect();
  tip.style.left = r.right + 10 + 'px'; tip.style.top = r.top + r.height / 2 - tip.offsetHeight / 2 + 'px'; tip.classList.add('on');
}
const hideTip = () => tip.classList.remove('on');
let hintT;
function showHint(msg) { const h = $('#hint'); h.textContent = msg; h.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('show'), 3200); }
function updEmpty() { $('#emptyPlan').hidden = !(S.walls.length + S.rooms.length + S.items.length === 0 && tool === 'select'); }
function setLib(open) { $('#lib').classList.toggle('open', open); renderOpts(); }
function setSheet(open, full = false) { const el = $('#insp'); el.classList.toggle('open', open); el.classList.toggle('full', open && full); if (floatInsp()) $$('[data-panel]').forEach(b => b.setAttribute('aria-pressed', open)); }
function closeLayers() { $('#layers').classList.remove('open'); $('#layersBtn').setAttribute('aria-expanded', 'false'); }
function setTool(t) {
  if (draft) finishDraft(); if (t !== 'select') linking = null;
  tool = t; $$('#rail .tool[data-tool], #toolMore .tool').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t)); setMore(false);
  { const mb = $('#moreTool'), sec = !PHONE_MAIN.includes(t) && TOOLS.some(x => x[0] === t); if (mb) { mb.setAttribute('aria-pressed', sec); mb.querySelector('.lbl').textContent = sec ? SHORT[t] || TOOLS.find(x => x[0] === t)[1] : '更多'; } } $('#elevBtn').setAttribute('aria-pressed', t === 'elev' || elevOpen());
  cv.style.cursor = t === 'select' ? 'default' : t === 'pan' ? 'grab' : t === 'eraser' ? 'not-allowed' : 'crosshair';
  showHint(HINTS[t] || ''); hideTip();
  $('#lib').classList.toggle('open', t === 'furn');
  renderOpts(); updEmpty(); draw();
}
function renderOpts() {
  const o = $('#opts'); let h = '';
  const pills = (arr, cur, key) => arr.map(([v, l, dot]) => `<button class="pill" data-o="${key}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${dot ? `<i class="dot" style="background:${dot}"></i>` : ''}${l}</button>`).join('');
  if (tool === 'wall' || tool === 'room' || tool === 'poly') h = '<span class="cap">牆厚</span>' + pills([[100, '10 cm'], [120, '12 cm'], [150, '15 cm'], [200, '20 cm']], opt.wallT, 'wallT');
  if (tool === 'door') h = '<span class="cap">門寬</span>' + pills([[700, '70'], [800, '80'], [900, '90'], [1000, '100'], [1600, '160 雙開']], opt.door, 'door');
  if (tool === 'window') h = '<span class="cap">窗寬</span>' + pills([[600, '60'], [1200, '120'], [1500, '150'], [2000, '200'], [2800, '280']], opt.win, 'win');
  if (tool === 'mep') h = pills(Object.entries(MEP).map(([k, v]) => [k, v.name]), opt.mep, 'mep') + (opt.mep === 'light' ? '<span class="cap">燈具</span>' + pills(Object.entries(FX).map(([k, v]) => [k, v.name]), opt.fx, 'fx') : '');
  if (tool === 'pipe') h = pills(Object.entries(PIPES).map(([k, v]) => [k, v.name, v.c]), opt.pipe, 'pipe');
  if (tool === 'pen') h = pills(PEN_COLORS.map(([c, n]) => [c, n, c]), opt.pen, 'pen') + '<span class="cap">粗細</span>' + pills([[2, '細'], [3, '中'], [6, '粗']], opt.penW, 'penW');
  if (tool === 'text') h = pills([['plain', '一般文字'], ['note', '待確認標註']], opt.textStyle, 'textStyle') + pills([[130, '小'], [170, '中'], [260, '大']], opt.textSize, 'textSize');
  if (tool === 'furn') h = `<button class="pill lib-pill" data-o="lib" aria-expanded="${$('#lib').classList.contains('open')}">家具庫：<b>${LIB[opt.furn].name}</b></button><span class="cap">${LIB[opt.furn].w} × ${LIB[opt.furn].d} mm</span>`;
  if (tool === 'calib') h = draft && draft.b ? `<span class="cap">這兩點的實際距離</span><input class="calib-in" id="calibIn" type="number" inputmode="decimal" placeholder="例如 4600" aria-label="實際距離（mm）"><span class="cap">mm</span><button class="pill done" data-o="calibApply">套用比例</button><button class="pill" data-o="calibRedo">重新點選</button>` : `<span class="cap">${draft ? '再點第二個端點' : '點第一個端點'}</span><button class="pill" data-o="toSelect">取消</button>`;
  if (tool === 'bgmove' || tool === 'cadmove') h = `<span class="cap">拖曳${tool === 'cadmove' ? ' CAD ' : ''}底圖到正確位置</span><button class="pill done" data-o="toSelect">完成</button>`;
  if (draft && (draft.kind === 'wall' || draft.kind === 'pipe' || (draft.kind === 'poly' && draft.pts.length >= 3))) h += `<button class="pill done" data-o="finish">${draft.kind === 'poly' ? '完成房間' : '完成'}</button>`;
  o.innerHTML = h;
}
function buildLib() {
  $('#lib').innerHTML = `<div class="lib-head"><b>家具庫</b><button class="icon-btn" data-o="closeLib" aria-label="收合家具庫">${IC.close}</button></div><div class="lib-body">` +
    LIB_GROUPS.map(([g, ks]) => `<h4>${g}</h4>` + ks.map(k => `<button data-furn="${k}" aria-pressed="${opt.furn === k}"><span>${LIB[k].name}</span><small>${LIB[k].w}×${LIB[k].d}</small></button>`).join('')).join('') + '</div>';
}

/* ============ pointer handling ============ */
const ptrs = new Map(); let act = null, pinch = null, spaceDown = false;
const ppos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
let ptrType = 'mouse', gestureHist = 0;
const slop = () => ptrType === 'touch' ? 10 : ptrType === 'pen' ? 3 : 4;
// Apple Pencil: once a pencil is seen, the pencil draws and fingers pan, pinch and tap-select; touches during a stroke are treated as a resting palm
const ptrKind = new Map(); let penId = null, penHover = false;
const prefPen = k => { try { return localStorage.getItem('zhugao.' + k); } catch (e) { return null; } };
let penMode = prefPen('pen') === '1', penOnly = prefPen('penOnly') !== '0';
function notePen() {
  if (penMode) return; penMode = true; try { localStorage.setItem('zhugao.pen', '1'); } catch (e) { /* ignore */ }
  updPenBtn(); showHint('已偵測到 Apple Pencil：用筆畫圖，手指拖曳平移、雙指縮放。試試「草圖描牆」工具');
}
function updPenBtn() { const b = $('#penBtn'); b.hidden = !penMode; b.setAttribute('aria-pressed', penOnly); }
cv.addEventListener('pointerdown', e => {
  if (editing) commitText();
  const kind = e.pointerType || 'mouse';
  if (kind === 'pen') {
    notePen(); penId = e.pointerId; penHover = false;
    for (const [id, k] of ptrKind) if (k === 'touch') { ptrs.delete(id); ptrKind.delete(id); }
    pinch = null; if (act && act.touch) act = null;
  } else if (kind === 'touch' && penId != null) return;
  ptrType = kind;
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* the pointer was already released */ } ptrs.set(e.pointerId, ppos(e)); ptrKind.set(e.pointerId, kind);
  if (ptrs.size === 1) gestureHist = hist.length;
  if (ptrs.size === 2) {
    if (act && hist.length > gestureHist) { act = null; undo(); fut.pop(); updUndo(); }
    marq = null; hud = null; guides = [];
    act = null; if (draft && draft.kind !== 'wall' && draft.kind !== 'pipe') draft = null;
    const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; return;
  }
  const p = ppos(e), m = toMM(p.x, p.y);
  if (e.button === 1 || e.button === 2 || spaceDown || tool === 'pan') { act = { type: 'pan', sx: p.x, sy: p.y, vx: V.x, vy: V.y }; cv.style.cursor = 'grabbing'; return; }
  if (kind === 'touch' && penMode && penOnly && tool !== 'select') {
    const v0 = { x: V.x, y: V.y }; let moved = false;
    act = { touch: true, move(m2, p2) { if (!moved && Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; moved = true; V.x = v0.x + p2.x - p.x; V.y = v0.y + p2.y - p.y; V.userMoved = true; draw(); } };
    return;
  }
  if (e.button !== 0) return;
  if (tool === 'text' || tool === 'calib') e.preventDefault();
  if (readOnly() && !(tool === 'select' || tool === 'pan' || (tool === 'comment' && canComment()))) setTool('select');
  (down[tool] || down.select)(m, p, e);
});
cv.addEventListener('pointermove', e => {
  const p = ppos(e); if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
  const m = toMM(p.x, p.y); hoverM = m;
  if (e.pointerType === 'pen' && !ptrs.has(e.pointerId)) { penHover = true; if (!act && (tool === 'sketch' || tool === 'pen' || tool === 'wall')) draw(); }
  $('#coords').textContent = `X ${fmt(m.x)}  Y ${fmt(m.y)} mm`;
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    V.x += cx - pinch.cx; V.y += cy - pinch.cy; zoomAt(clamp(d / pinch.d, .85, 1.18), cx, cy); pinch = { d, cx, cy }; return;
  }
  if (act) { act.move ? act.move(m, p, e) : panMove(p); return; }
  if (draft && draft.kind === 'calib' && !draft.b) { draft.hover = m; draw(); }
  else if (draft && draft.kind === 'poly') { draft.hover = snap(m, draft.pts[draft.pts.length - 1]); draw(); }
  else if (draft && (draft.kind === 'wall' || draft.kind === 'pipe')) { const last = draft.pts[draft.pts.length - 1]; draft.hover = draft.kind === 'wall' ? snap(m, last) : snap(m, last, null); draw(); }
  else if (tool === 'furn') draw();
});
function panMove(p) { V.x = act.vx + p.x - act.sx; V.y = act.vy + p.y - act.sy; V.userMoved = true; draw(); }
function endPtr(e) {
  ptrs.delete(e.pointerId); ptrKind.delete(e.pointerId); if (e.pointerId === penId) penId = null;
  if (ptrs.size < 2) pinch = null;
  if (act) { const p = ppos(e); act.up && act.up(toMM(p.x, p.y), p, e); act = null; if (tool === 'pan') cv.style.cursor = 'grab'; else if (tool === 'select') cv.style.cursor = 'default'; setTimeout(afterBusy, 0); }
}
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', () => { hoverM = null; if (tool === 'furn' || penHover) { penHover = false; draw(); } });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault(); const p = ppos(e);
  if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 40 && (Math.abs(e.deltaX) > 0 || !Number.isInteger(e.deltaY))) { V.x -= e.deltaX; V.y -= e.deltaY; draw(); return; }
  zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .008 : .0015)), p.x, p.y);
}, { passive: false });
cv.addEventListener('dblclick', e => {
  if (tool !== 'select' || readOnly()) return; const p = ppos(e), h = hit(toMM(p.x, p.y));
  if (h && h.type === 'texts') startTextEdit(S.texts.find(t => t.id === h.id));
});

function select(h) {
  const pv = sel; msel = []; sel = h;
  if (pv && pv.type === 'comments' && (!h || h.id !== pv.id)) { const c = (S.comments || []).find(x => x.id === pv.id); if (c && !c.text) S.comments = S.comments.filter(x => x !== c); }
  presencePing(); renderInspector(); draw(); setSheet(!!h); if (elevOpen()) drawElev(); }
function aabb(o, t) {
  if (t === 'items') { const a = o.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), hw = (o.w * c + o.d * s) / 2, hd = (o.w * s + o.d * c) / 2; return { x0: o.x - hw, x1: o.x + hw, y0: o.y - hd, y1: o.y + hd }; }
  if (t === 'texts') { C = ctx; const b = textBox(o); return { x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h }; }
  if (t === 'rooms') return { x0: o.x, x1: o.x + o.w, y0: o.y, y1: o.y + o.h };
  if (o.pts) { const xs = o.pts.map(q => q[0]), ys = o.pts.map(q => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }
  if (o.x1 != null) return { x0: Math.min(o.x1, o.x2), x1: Math.max(o.x1, o.x2), y0: Math.min(o.y1, o.y2), y1: Math.max(o.y1, o.y2) };
  if (o.x != null) return { x0: o.x, x1: o.x, y0: o.y, y1: o.y };
  return null;
}
function unionBox(bs) { if (!bs.length) return null; return { x0: Math.min(...bs.map(b => b.x0)), x1: Math.max(...bs.map(b => b.x1)), y0: Math.min(...bs.map(b => b.y0)), y1: Math.max(...bs.map(b => b.y1)) }; }
function guideTargets(skip) {
  const xs = [], ys = [];
  for (const it of S.items) if (!skip.has(it.id)) { const b = aabb(it, 'items'); xs.push(b.x0, (b.x0 + b.x1) / 2, b.x1); ys.push(b.y0, (b.y0 + b.y1) / 2, b.y1); }
  for (const w of S.walls) { if (skip.has(w.id)) continue; if (Math.abs(w.x1 - w.x2) < 1) xs.push(w.x1 - w.t / 2, w.x1 + w.t / 2); else if (Math.abs(w.y1 - w.y2) < 1) ys.push(w.y1 - w.t / 2, w.y1 + w.t / 2); }
  for (const q of S.mep) if (!skip.has(q.id)) { xs.push(q.x); ys.push(q.y); }
  return { xs, ys };
}
function guideDelta(tg, box, rdx, rdy) {
  const tol = 7 / V.s; guides = [];
  const fit = (refs, ts, raw) => { let best = null; for (const r of refs) for (const t of ts) { const d = t - (r + raw); if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; } return best; };
  const bx = fit([box.x0, (box.x0 + box.x1) / 2, box.x1], tg.xs, rdx), by = fit([box.y0, (box.y0 + box.y1) / 2, box.y1], tg.ys, rdy);
  if (bx) guides.push({ ax: 'x', v: bx.t }); if (by) guides.push({ ax: 'y', v: by.t });
  return { dx: bx ? Math.round(rdx + bx.d) : Math.round(rdx / GRID) * GRID, dy: by ? Math.round(rdy + by.d) : Math.round(rdy / GRID) * GRID };
}
function applyDelta(t, o, orig, dx, dy) {
  if (t === 'items' || t === 'mep' || t === 'texts' || t === 'comments') { o.x = orig.x + dx; o.y = orig.y + dy; }
  else if (t === 'rooms') { o.x = orig.x + dx; o.y = orig.y + dy; if (orig.lx != null) { o.lx = orig.lx + dx; o.ly = orig.ly + dy; } if (orig.pts) o.pts = orig.pts.map(([x, y]) => [x + dx, y + dy]); }
  else if (t === 'walls' || t === 'dims' || t === 'sections') { o.x1 = orig.x1 + dx; o.y1 = orig.y1 + dy; o.x2 = orig.x2 + dx; o.y2 = orig.y2 + dy; }
  else if (t === 'marks' || t === 'pipes') { o.pts = orig.pts.map(([x, y]) => [x + dx, y + dy]); }
}
const curList = () => msel.length ? [...msel] : sel ? [sel] : [];
function setGroup(list) {
  if (list.length <= 1) { select(list[0] || null); return; }
  sel = null; msel = list; renderInspector(); draw(); setSheet(true); if (elevOpen()) drawElev(); presencePing();
}
function inRect(r) {
  const x0 = Math.min(r.a.x, r.b.x), x1 = Math.max(r.a.x, r.b.x), y0 = Math.min(r.a.y, r.b.y), y1 = Math.max(r.a.y, r.b.y);
  const In = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, out = [], add = (type, o) => { if (!locked(type)) out.push({ type, id: o.id }); };
  if (L.furn) S.items.forEach(o => In(o.x, o.y) && add('items', o));
  if (L.mep) S.mep.forEach(o => In(o.x, o.y) && add('mep', o));
  if (L.notes) { S.texts.forEach(o => In(o.x, o.y) && add('texts', o)); S.marks.forEach(o => o.pts.every(q => In(q[0], q[1])) && add('marks', o)); }
  if (L.pipes) S.pipes.forEach(o => o.pts.every(q => In(q[0], q[1])) && add('pipes', o));
  if (L.dims) S.dims.forEach(o => In(o.x1, o.y1) && In(o.x2, o.y2) && add('dims', o));
  S.walls.forEach(o => In(o.x1, o.y1) && In(o.x2, o.y2) && add('walls', o));
  S.rooms.forEach(o => rpts(o).every(q => In(q[0], q[1])) && add('rooms', o));
  return out;
}
function startGroupMove(m, p) {
  const objs = msel.map(h => ({ h, o: (S[h.type] || []).find(x => x.id === h.id) })).filter(q => q.o).map(q => ({ ...q, orig: clone(q.o) }));
  const wallsIn = new Set(objs.filter(q => q.h.type === 'walls').map(q => q.o)), links = [];
  for (const q of objs) if (q.h.type === 'walls') for (const l of connected(q.o)) if (!wallsIn.has(l.w)) links.push({ ...l, x: l.w['x' + l.e], y: l.w['y' + l.e] });
  const tg = guideTargets(new Set(objs.map(q => q.o.id))), box = unionBox(objs.map(q => aabb(q.o, q.h.type)).filter(Boolean)); let started = false;
  act = {
    move(m2, p2) {
      if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); }
      const { dx, dy } = guideDelta(tg, box, m2.x - m.x, m2.y - m.y);
      for (const q of objs) applyDelta(q.h.type, q.o, q.orig, dx, dy);
      links.forEach(l => { l.w['x' + l.e] = l.x + dx; l.w['y' + l.e] = l.y + dy; }); draw(); dirty3d = true;
    },
    up() { guides = []; if (started) changed(); else draw(); }
  };
}
function startItemHandle(o, hh, p) {
  const o0 = { ...o }, a = o0.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a); let started = false;
  act = {
    move(m2, p2, e) {
      if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); }
      if (hh.k === 'rot') {
        const deg = Math.atan2(m2.y - o0.y, m2.x - o0.x) * 180 / Math.PI + 90, st = e && e.shiftKey ? 1 : 15;
        o.rot = ((Math.round(deg / st) * st) % 360 + 360) % 360; hud = { x: o0.x, y: o0.y, t: `${o.rot}°` };
      } else {
        const dx = m2.x - o0.x, dy = m2.y - o0.y, lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
        let w = o0.w, d = o0.d, cx = 0, cy = 0;
        if (hh.sx) { w = Math.max(100, Math.round((hh.sx * lx + o0.w / 2) / 10) * 10); cx = hh.sx * (w - o0.w) / 2; }
        if (hh.sy) { d = Math.max(100, Math.round((hh.sy * ly + o0.d / 2) / 10) * 10); cy = hh.sy * (d - o0.d) / 2; }
        o.w = w; o.d = d; o.x = Math.round(o0.x + cx * cs - cy * sn); o.y = Math.round(o0.y + cx * sn + cy * cs); hud = { x: o.x, y: o.y - Math.max(w, d) / 2, t: `${fmt(w)} × ${fmt(d)} mm` };
      }
      draw(); dirty3d = true;
    },
    up() { hud = null; if (started) changed(); else draw(); }
  };
}
function deleteGroup() { if (!msel.length) return; commit(); msel.forEach(removeObj); msel = []; changed(); setSheet(false); }
function dupGroup() {
  const ok = ['items', 'mep', 'texts', 'marks', 'pipes', 'dims']; const src = msel.filter(h => ok.includes(h.type)); if (!src.length) return;
  commit(); const out = [];
  for (const h of src) {
    const o = S[h.type].find(x => x.id === h.id); if (!o) continue; const c = clone(o); c.id = uid();
    if (c.pts) c.pts = c.pts.map(([x, y]) => [x + 300, y + 300]); else if (c.x1 != null) { c.x1 += 300; c.x2 += 300; c.y1 += 300; c.y2 += 300; } else { c.x += 300; c.y += 300; }
    if (h.type === 'items') c.code = nextCode(LIB[c.kind]?.p || 'X', S.items, 2); if (h.type === 'mep') c.code = nextCode(MEP[c.kind].p, S.mep, 0);
    S[h.type].push(c); out.push({ type: h.type, id: c.id });
  }
  changed(); setGroup(out);
}
const ALIGN = [
  ['left', '靠左', '<path d="M4 4v16M8 7h10v4H8zM8 13h6v4H8z"/>'], ['hc', '水平置中', '<path d="M12 4v16M6 7h12v4H6zM8 13h8v4H8z"/>'], ['right', '靠右', '<path d="M20 4v16M6 7h10v4H6zM10 13h6v4h-6z"/>'], ['distH', '水平等距', '<path d="M4 4v16M20 4v16M10 8h4v8h-4z"/>'],
  ['top', '靠上', '<path d="M4 4h16M7 8v10h4V8zM13 8v6h4V8z"/>'], ['vc', '垂直置中', '<path d="M4 12h16M7 6v12h4V6zM13 8v8h4V8z"/>'], ['bottom', '靠下', '<path d="M4 20h16M7 6v10h4V6zM13 10v6h4v-6z"/>'], ['distV', '垂直等距', '<path d="M4 4h16M4 20h16M8 10h8v4H8z"/>']];
function doAlign(k) {
  const qs = msel.filter(h => ['items', 'mep', 'texts'].includes(h.type)).map(h => ({ h, o: S[h.type].find(x => x.id === h.id) })).filter(q => q.o).map(q => ({ ...q, b: aabb(q.o, q.h.type) }));
  if (qs.length < 2) return; commit();
  const U = unionBox(qs.map(q => q.b)), mv = (q, dx, dy) => { q.o.x += dx; q.o.y += dy; };
  for (const q of qs) {
    const b = q.b, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    if (k === 'left') mv(q, U.x0 - b.x0, 0); if (k === 'right') mv(q, U.x1 - b.x1, 0); if (k === 'hc') mv(q, (U.x0 + U.x1) / 2 - cx, 0);
    if (k === 'top') mv(q, 0, U.y0 - b.y0); if (k === 'bottom') mv(q, 0, U.y1 - b.y1); if (k === 'vc') mv(q, 0, (U.y0 + U.y1) / 2 - cy);
  }
  if (k === 'distH' || k === 'distV') {
    const H = k === 'distH', sz = q => H ? q.b.x1 - q.b.x0 : q.b.y1 - q.b.y0, st = q => H ? q.b.x0 : q.b.y0;
    const srt = [...qs].sort((p, q) => st(p) - st(q)), gap = ((H ? U.x1 - U.x0 : U.y1 - U.y0) - srt.reduce((a, q) => a + sz(q), 0)) / (srt.length - 1);
    let cur = H ? U.x0 : U.y0; for (const q of srt) { const d = cur - st(q); mv(q, H ? d : 0, H ? 0 : d); cur += sz(q) + gap; }
  }
  qs.forEach(q => { q.o.x = Math.round(q.o.x); q.o.y = Math.round(q.o.y); }); changed();
}
function updLocks() {
  const lk = S.locks || {}; let n = 0;
  $$('[data-lock]').forEach(b => { const on = !!lk[b.dataset.lock]; n += on; b.setAttribute('aria-pressed', on); b.innerHTML = on ? '<svg class="i s" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' : '<svg class="i s" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></svg>'; });
  $('#layersBtn').classList.toggle('has-lock', n > 0); $('#layersBtn').title = n ? `已鎖定 ${n} 個圖層` : '圖層顯示與鎖定';
}
$('#layers').addEventListener('click', e => {
  const b = e.target.closest('[data-lock]'); if (!b) return; e.stopPropagation();
  S.locks = S.locks || {}; S.locks[b.dataset.lock] = !S.locks[b.dataset.lock];
  if (sel && locked(sel.type)) select(null); msel = msel.filter(h => !locked(h.type)); if (msel.length < 2) msel = [];
  updLocks(); renderInspector(); draw(); save();
});
const down = {
  select(m, p, e) {
    if (linking) {
      const sw = S.mep.find(q => q.id === linking), h = hit(m), lt = h && h.type === 'mep' && S.mep.find(q => q.id === h.id);
      if (sw && lt && lt.kind === 'light') { commit(); const s2 = new Set(sw.ctl || []); s2.has(lt.id) ? s2.delete(lt.id) : s2.add(lt.id); sw.ctl = [...s2]; changed(); return; }
      setLinking(null); return;
    }
    const o = selObj();
    if (o && sel.type === 'items' && !locked('items') && !readOnly()) { const hh = itemHandles(o, 1 / V.s).find(q => Math.hypot(m.x - q.x, m.y - q.y) < (coarse ? 15 : 8) / V.s); if (hh) { startItemHandle(o, hh, p); return; } }
    if (o && sel.type === 'walls' && !readOnly()) {
      for (const e of [1, 2]) if (Math.hypot(m.x - o['x' + e], m.y - o['y' + e]) < 9 / V.s) { startEndpointDrag(o, e, p); return; }
      { const mp = wallMid(o); if (Math.hypot(m.x - mp.x, m.y - mp.y) < (coarse ? 16 : 10) / V.s) { startBend(o, p); return; } }
    }
    const h = hit(m), shift = e && e.shiftKey;
    if (readOnly() || e && e.pointerType === 'touch' && !(h && (sel?.id === h.id || msel.some(q => q.id === h.id)))) {
      const v0 = { x: V.x, y: V.y }; let moved = false;
      act = {
        move(m2, p2) { if (!moved && Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; moved = true; V.x = v0.x + p2.x - p.x; V.y = v0.y + p2.y - p.y; V.userMoved = true; draw(); },
        up() { if (!moved) select(h || null); }
      };
      return;
    }
    if (h && shift) { const cur = curList(), i = cur.findIndex(q => q.id === h.id); if (i >= 0) cur.splice(i, 1); else cur.push(h); setGroup(cur); return; }
    if (h && msel.some(q => q.id === h.id)) { startGroupMove(m, p); return; }
    const roomTap = h && h.type === 'rooms' && !(sel && sel.id === h.id);
    if (!h || roomTap) {
      const touch = coarse || (e && e.pointerType === 'touch');
      if (touch && !roomTap) { select(null); act = { type: 'pan', sx: p.x, sy: p.y, vx: V.x, vy: V.y }; cv.style.cursor = 'grabbing'; return; }
      const base = shift ? curList() : [], a = { x: m.x, y: m.y };
      act = {
        move(m2, p2) {
          if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return;
          if (touch) { if (!this.pan) this.pan = { sx: p.x, sy: p.y, vx: V.x, vy: V.y }; V.x = this.pan.vx + p2.x - p.x; V.y = this.pan.vy + p2.y - p.y; V.userMoved = true; draw(); return; }
          marq = { a, b: { x: m2.x, y: m2.y } }; draw();
        },
        up() {
          const r = marq; marq = null;
          if (!r) { if (this.pan) return; select(roomTap ? h : null); return; }
          const list = base.concat(inRect(r).filter(q => !base.some(x => x.id === q.id))); setGroup(list); if (list.length <= 1) draw();
        }
      };
      return;
    }
    if (!sel || sel.id !== h.id) select(h);
    startMove(h, m, p);
  },
  wall(m) {
    if (!draft) { draft = { kind: 'wall', pts: [snap(m)] }; draft.hover = draft.pts[0]; renderOpts(); draw(); return; }
    const last = draft.pts[draft.pts.length - 1], q = snap(m, last);
    if (Math.hypot(q.x - last.x, q.y - last.y) < 1) { finishDraft(); return; }
    commit(); S.walls.push({ id: uid(), x1: last.x, y1: last.y, x2: q.x, y2: q.y, t: opt.wallT, h: 2800 });
    draft.pts.push(q);
    if (Math.hypot(q.x - draft.pts[0].x, q.y - draft.pts[0].y) < 1 && draft.pts.length > 2) { finishDraft(); }
    changed();
  },
  sketch(m, p, e) {
    draft = { kind: 'sketch', pts: [[m.x, m.y, e && e.pointerType === 'pen' ? e.pressure : .5]] };
    const add = ev => { const q = ppos(ev), m3 = toMM(q.x, q.y), l = draft.pts[draft.pts.length - 1]; if (Math.hypot(m3.x - l[0], m3.y - l[1]) * V.s < 1.5) return; draft.pts.push([m3.x, m3.y, ev.pointerType === 'pen' ? ev.pressure : .5]); };
    act = {
      move(m2, p2, ev) { if (!draft || draft.kind !== 'sketch') return; coalesced(ev).forEach(add); draw(); },
      up() { const pts = draft && draft.kind === 'sketch' ? draft.pts : []; draft = null; sketchCommit(pts); }
    };
    draw();
  },
  pipe(m) {
    if (!draft) { draft = { kind: 'pipe', pts: [snapGrid(m)] }; draft.hover = draft.pts[0]; renderOpts(); draw(); return; }
    const last = draft.pts[draft.pts.length - 1], q = snap(m, last, null);
    if (Math.hypot(q.x - last.x, q.y - last.y) < 1) { finishDraft(); return; }
    draft.pts.push(q); draw();
  },
  poly(m) {
    if (!draft || draft.kind !== 'poly') { draft = { kind: 'poly', pts: [snap(m)] }; draft.hover = draft.pts[0]; renderOpts(); draw(); return; }
    const last = draft.pts[draft.pts.length - 1], q = snap(m, last), first = draft.pts[0];
    if (draft.pts.length >= 3 && Math.hypot(q.x - first.x, q.y - first.y) < 12 / V.s + 1) { finishDraft(); return; }
    if (Math.hypot(q.x - last.x, q.y - last.y) < 1) { if (draft.pts.length >= 3) finishDraft(); return; }
    draft.pts.push(q); renderOpts(); draw();
  },
  room(m) {
    draft = { kind: 'room', a: snap(m) };
    act = {
      move(m2) { draft.b = snap(m2); draw(); },
      up() {
        const { a, b } = draft || {}; draft = null;
        if (!b || Math.abs(b.x - a.x) < 400 || Math.abs(b.y - a.y) < 400) { draw(); return; }
        commit(); const r = addRectRoom(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        sel = { type: 'rooms', id: r.id }; changed(); setSheet(true);
        setTimeout(() => { const t = $('#insp .title-in'); t && t.select(); }, 30);
      }
    };
  },
  door(m) { placeOpening(m, 'door'); }, window(m) { placeOpening(m, 'window'); },
  furn(m) {
    const k = LIB[opt.furn], p = snapGrid(m); commit();
    const it = { id: uid(), kind: opt.furn, code: nextCode(k.p, P.sheets.flatMap(x => x.items).concat(VERS.flatMap(v => flat(v.data).items)), 2), name: k.name, x: p.x, y: p.y, w: k.w, d: k.d, h: opt.furn === 'stair' ? S.level?.fh || k.h : k.h, rot: 0, mat: k.mat, z: k.z || 0, note: '' };
    S.items.push(it); sel = { type: 'items', id: it.id }; changed(); flash(`已放置 ${it.code} ${it.name}`);
  },
  mep(m) {
    const k = MEP[opt.mep], p = snapGrid(m); commit();
    const it = { id: uid(), kind: opt.mep, code: nextCode(k.p, S.mep, 0), x: p.x, y: p.y, h: k.h, note: '' };
    if (opt.mep === 'light') { it.fx = opt.fx; it.h = FX[opt.fx].h; }
    if (opt.mep === 'switch') { const r = roomAt(p.x, p.y); it.ctl = r ? roomLights(r).map(l => l.id) : []; if (it.ctl.length) flash(`已連結${r.name}的 ${it.ctl.length} 盞燈，可在右側調整`); }
    S.mep.push(it); sel = { type: 'mep', id: it.id }; changed();
  },
  pen(m, p, e) {
    const pen = e && e.pointerType === 'pen';
    commit(); const mk = { id: uid(), pts: [[Math.round(m.x), Math.round(m.y)]], color: opt.pen, width: Math.round(opt.penW / V.s) }; if (pen) mk.pr = [+e.pressure.toFixed(2)]; S.marks.push(mk);
    const add = ev => { const q = ppos(ev), m3 = toMM(q.x, q.y), l = mk.pts[mk.pts.length - 1]; if (Math.hypot(m3.x - l[0], m3.y - l[1]) * V.s > (pen ? 1.2 : 2)) { mk.pts.push([Math.round(m3.x), Math.round(m3.y)]); if (mk.pr) mk.pr.push(+(ev.pressure || .5).toFixed(2)); } };
    act = {
      move(m2, p2, ev) { coalesced(ev).forEach(add); draw(); },
      up() { if (mk.pts.length < 2) mk.pts.push([mk.pts[0][0] + 1, mk.pts[0][1] + 1]); changed(); }
    };
  },
  text(m) {
    const h = hit(m);
    if (h && h.type === 'texts') { startTextEdit(S.texts.find(t => t.id === h.id)); return; }
    commit(); const t = { id: uid(), x: Math.round(m.x), y: Math.round(m.y), text: '', size: Math.round(opt.textSize * (0.06 / V.s) ** .5 * 1), color: opt.textStyle === 'note' ? '#23241F' : '#23241F', style: opt.textStyle, isNew: true };
    t.size = opt.textSize; S.texts.push(t); sel = { type: 'texts', id: t.id }; startTextEdit(t);
  },
  comment(m) {
    const c = { id: uid(), x: Math.round(m.x), y: Math.round(m.y), author: meName(), color: cloud.me.color, text: '', ts: Date.now(), resolved: false, replies: [] };
    S.comments = S.comments || []; S.comments.push(c); setTool('select');
    if (!sheetUI() && $('#work').classList.contains('no-insp')) setPanel(true);
    select({ type: 'comments', id: c.id }); setTimeout(() => $('#insp [data-ctext]')?.focus(), 60);
  },
  section(m) {
    draft = { kind: 'section', a: snapGrid(m) };
    act = {
      move(m2) { draft.b = snap(m2, draft.a, null); draw(); },
      up() { const { a, b } = draft; draft = null; if (b && Math.hypot(b.x - a.x, b.y - a.y) > 600) { commit(); S.sections = S.sections || []; const used = new Set(S.sections.map(q => q.name)), name = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('').find(c => !used.has(c)) || String(S.sections.length + 1); const sc = { id: uid(), name, x1: a.x, y1: a.y, x2: b.x, y2: b.y, look: 1 }; S.sections.push(sc); sel = { type: 'sections', id: sc.id }; setTool('select'); changed(); } else draw(); }
    };
  },
  dim(m) {
    draft = { kind: 'dim', a: snap(m) };
    act = {
      move(m2) { draft.b = snap(m2, draft.a); draw(); },
      up() { const { a, b } = draft; draft = null; if (b && Math.hypot(b.x - a.x, b.y - a.y) > 100) { commit(); S.dims.push({ id: uid(), x1: a.x, y1: a.y, x2: b.x, y2: b.y }); changed(); } else draw(); }
    };
  },
  calib(m) {
    if (!S.bg) { setTool('select'); return; }
    if (!draft || draft.kind !== 'calib' || draft.b) { draft = { kind: 'calib', a: { x: m.x, y: m.y } }; renderOpts(); draw(); return; }
    if (Math.hypot(m.x - draft.a.x, m.y - draft.a.y) * V.s < 6) return;
    draft.b = { x: m.x, y: m.y }; renderOpts(); draw(); $('#calibIn')?.focus(); setTimeout(() => $('#calibIn')?.focus(), 60);
  },
  cadmove(m, p) {
    if (!S.cad) { setTool('select'); return; }
    const o = { x: S.cad.x, y: S.cad.y }; let started = false;
    act = { move(m2, p2) { if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); } S.cad.x = Math.round(o.x + m2.x - m.x); S.cad.y = Math.round(o.y + m2.y - m.y); draw(); }, up() { if (started) changed(); } };
  },
  bgmove(m, p) {
    if (!S.bg) { setTool('select'); return; }
    const o = { x: S.bg.x, y: S.bg.y }; let started = false;
    act = { move(m2, p2) { if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); } S.bg.x = o.x + m2.x - m.x; S.bg.y = o.y + m2.y - m.y; draw(); }, up() { if (started) changed(); } };
  },
  elev(m) {
    const w = nearestWall(m); if (!w) { flash('請點在牆面上'); return; }
    const Ln = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, side = ((m.x - w.x1) * -(w.y2 - w.y1) / Ln + (m.y - w.y1) * (w.x2 - w.x1) / Ln) >= 0 ? 1 : -1;
    sel = { type: 'walls', id: w.id }; renderInspector(); ev.at = { x: m.x, y: m.y }; openElev(w.id, side, true);
  },
  eraser(m) {
    let committed = false;
    const kill = mm => { const h = hit(mm); if (!h) return; if (!committed) { commit(); committed = true; } removeObj(h); if (sel && sel.id === h.id) sel = null; changed(); };
    kill(m); act = { move: kill };
  }
};
function sameSeg(w, a, b) { const eq = (x, y, p) => Math.abs(x - p[0]) < 1 && Math.abs(y - p[1]) < 1; return (eq(w.x1, w.y1, a) && eq(w.x2, w.y2, b)) || (eq(w.x1, w.y1, b) && eq(w.x2, w.y2, a)); }
function placeOpening(m, type) {
  const w = nearestWall(m); if (!w) { flash('請點在牆面上'); return; }
  const Ln = wallLen(w), width = Math.min(type === 'door' ? opt.door : opt.win, Ln - 100);
  const pos = Math.round(clamp(wallPosAt(w, m), width / 2, Ln - width / 2) / 10) * 10;
  commit(); const o = { id: uid(), wallId: w.id, type, pos, w: width, h: type === 'door' ? 2100 : 1300, sill: type === 'window' ? 900 : 0, side: 1, hinge: 1 };
  S.openings.push(o); sel = { type: 'openings', id: o.id }; changed();
}
function startMove(h, m, p) {
  const o = selObj(); const orig = clone(o); let started = false;
  const links = h.type === 'walls' ? connected(o) : [];
  const linkOrig = links.map(l => ({ ...l, x: l.w['x' + l.e], y: l.w['y' + l.e] })); let tg = null, box = null;
  act = {
    move(m2, p2) {
      if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); }
      const t = h.type, useG = t === 'items' || t === 'mep' || t === 'texts';
      if (useG && !tg) { tg = guideTargets(new Set([o.id])); box = aabb(orig, t); }
      const { dx, dy } = useG ? guideDelta(tg, box, m2.x - m.x, m2.y - m.y) : { dx: Math.round((m2.x - m.x) / GRID) * GRID, dy: Math.round((m2.y - m.y) / GRID) * GRID };
      if (t !== 'openings') applyDelta(t, o, orig, dx, dy);
      if (t === 'walls') linkOrig.forEach(l => { l.w['x' + l.e] = l.x + dx; l.w['y' + l.e] = l.y + dy; });
      if (t === 'openings') { const g = opGeom(o); o.pos = Math.round(clamp(wallPosAt(g.w, m2), o.w / 2, g.L - o.w / 2) / 10) * 10; }
      draw(); dirty3d = true;
    },
    up() { guides = []; if (started) changed(); else ensureVisible(); }
  };
}
function startEndpointDrag(w, e, p) {
  const links = connected(w).filter(l => l.f === e); let started = false;
  act = {
    move(m2, p2) {
      if (!started) { if (Math.hypot(p2.x - p.x, p2.y - p.y) < slop()) return; started = true; commit(); }
      const other = { x: w['x' + (3 - e)], y: w['y' + (3 - e)] };
      const q = snap(m2, other, w); w['x' + e] = q.x; w['y' + e] = q.y;
      links.forEach(l => { l.w['x' + l.e] = q.x; l.w['y' + l.e] = q.y; }); draw();
    },
    up() { if (started) changed(); }
  };
}
/* sketch recognition: a freehand stroke becomes straight walls that meet at right angles and join existing corners */
const coalesced = ev => { const l = ev?.getCoalescedEvents?.(); return l && l.length ? l : ev ? [ev] : []; };
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1]; let dmax = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = distSeg({ x: pts[i][0], y: pts[i][1] }, a[0], a[1], b[0], b[1]); if (d > dmax) { dmax = d; idx = i; } }
  return dmax <= eps ? [a, b] : rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
}
function sketchShape(raw) {
  const px = 1 / V.s; if (raw.length < 2) return null;
  const total = raw.reduce((a, q, i) => i ? a + Math.hypot(q[0] - raw[i - 1][0], q[1] - raw[i - 1][1]) : 0, 0), closeTol = Math.max(350, 28 * px);
  if (total < Math.max(300, 24 * px)) return null;
  const closed = raw.length > 6 && total > closeTol * 4 && Math.hypot(raw[0][0] - raw.at(-1)[0], raw[0][1] - raw.at(-1)[1]) < closeTol;
  let pts = rdp(raw, Math.max(60, 9 * px)).map(q => ({ x: q[0], y: q[1] }));
  if (closed && pts.length > 3) pts.pop();
  const minSeg = Math.max(250, 18 * px), ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  for (let again = true; again && pts.length > (closed ? 3 : 2);) {
    again = false; const n = pts.length;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n]; let d = Math.abs(ang(b, c) - ang(a, b)); if (d > Math.PI) d = 2 * Math.PI - d;
      if (d < .35 || Math.min(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)) < minSeg) { pts.splice(i, 1); again = true; break; }
    }
  }
  const n = pts.length, segs = closed ? n : n - 1, lines = [];
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n]; let t = ang(a, b); const q90 = Math.round(t / (Math.PI / 2)) * Math.PI / 2, q45 = Math.round(t / (Math.PI / 4)) * Math.PI / 4;
    if (Math.abs(t - q90) < .25) t = q90; else if (Math.abs(t - q45) < .14) t = q45;
    lines.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dx: Math.cos(t), dy: Math.sin(t) });
  }
  const proj = (L, q) => { const k = (q.x - L.x) * L.dx + (q.y - L.y) * L.dy; return { x: L.x + L.dx * k, y: L.y + L.dy * k }; };
  const meet = (A, B, fallback) => { const den = A.dx * B.dy - A.dy * B.dx; if (Math.abs(den) < .17) return fallback; const k = ((B.x - A.x) * B.dy - (B.y - A.y) * B.dx) / den; return { x: A.x + A.dx * k, y: A.y + A.dy * k }; };
  const out = [];
  if (closed) for (let i = 0; i < segs; i++) out.push(meet(lines[(i - 1 + segs) % segs], lines[i], pts[i]));
  else { out.push(proj(lines[0], pts[0])); for (let i = 1; i < segs; i++) out.push(meet(lines[i - 1], lines[i], pts[i])); out.push(proj(lines[segs - 1], pts[n - 1])); }
  return { closed, pts: out.map(q => snap(q)) };
}
function addRectRoom(x, y, w, h, t = opt.wallT) {
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  corners.forEach((c, i) => { const d = corners[(i + 1) % 4]; if (!S.walls.some(wl => sameSeg(wl, c, d))) S.walls.push({ id: uid(), x1: c[0], y1: c[1], x2: d[0], y2: d[1], t, h: 2800 }); });
  const r = { id: uid(), name: '新房間', x, y, w, h, floor: 'oak' }; S.rooms.push(r); return r;
}
function sketchCommit(raw) {
  const sh = sketchShape(raw);
  if (!sh) { draw(); if (raw.length > 3) showHint('筆畫太短了，畫長一點，放開後會自動拉直成牆'); return; }
  const Q = sh.pts.map(q => [Math.round(q.x), Math.round(q.y)]); commit();
  if (sh.closed && Q.length >= 3) {
    const rect = Q.length === 4 && Q.every((q, i) => { const r = Q[(i + 1) % 4]; return Math.abs(q[0] - r[0]) < 1 || Math.abs(q[1] - r[1]) < 1; });
    const xs = Q.map(q => q[0]), ys = Q.map(q => q[1]);
    const r = rect ? addRectRoom(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) : addPolyRoom(Q);
    sel = { type: 'rooms', id: r.id }; changed(); setSheet(true); flash(`已辨識成 ${Q.length} 面牆的房間`);
    return;
  }
  let n = 0;
  for (let i = 1; i < Q.length; i++) { const a = Q[i - 1], b = Q[i]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 100 || S.walls.some(w => sameSeg(w, a, b))) continue; S.walls.push({ id: uid(), x1: a[0], y1: a[1], x2: b[0], y2: b[1], t: opt.wallT, h: 2800 }); n++; }
  changed(); flash(n ? `已辨識 ${n} 面牆` : '這幾面牆已經存在');
}
function addPolyRoom(pts, name = '新房間', t = opt.wallT) {
  pts.forEach((c, i) => { const d = pts[(i + 1) % pts.length]; if (!S.walls.some(wl => sameSeg(wl, c, d))) S.walls.push({ id: uid(), x1: c[0], y1: c[1], x2: d[0], y2: d[1], t, h: 2800 }); });
  const r = { id: uid(), name, pts: pts.map(q => [Math.round(q[0]), Math.round(q[1])]), floor: 'oak' }; syncBox(r); S.rooms.push(r); return r;
}
function finishDraft() {
  if (!draft) return;
  if (draft.kind === 'poly') { const pts = draft.pts.map(q => [q.x, q.y]); draft = null; if (pts.length >= 3) { commit(); const r = addPolyRoom(pts); sel = { type: 'rooms', id: r.id }; changed(); setSheet(true); setTimeout(() => $('#insp .title-in')?.select(), 30); } renderOpts(); draw(); return; }
  if (draft.kind === 'pipe' && draft.pts.length > 1) { commit(); const p = { id: uid(), kind: opt.pipe, pts: draft.pts.map(q => [q.x, q.y]) }; S.pipes.push(p); draft = null; changed(); }
  draft = null; renderOpts(); draw();
}
function removeObj(h) {
  S[h.type] = S[h.type].filter(o => o.id !== h.id);
  if (h.type === 'walls') S.openings = S.openings.filter(o => o.wallId !== h.id);
}
function deleteSel() { if (msel.length) return deleteGroup(); if (!sel) return; commit(); removeObj(sel); sel = null; changed(); setSheet(false); }
function duplicateSel() {
  if (msel.length) return dupGroup();
  const o = selObj(); if (!o || !['items', 'mep', 'texts', 'marks', 'pipes'].includes(sel.type)) return;
  commit(); const c = clone(o); c.id = uid();
  if (c.pts) c.pts = c.pts.map(([x, y]) => [x + 300, y + 300]); else { c.x += 300; c.y += 300; }
  if (sel.type === 'items') c.code = nextCode(LIB[c.kind]?.p || 'X', S.items, 2);
  if (sel.type === 'mep') c.code = nextCode(MEP[c.kind].p, S.mep, 0);
  S[sel.type].push(c); sel = { type: sel.type, id: c.id }; changed();
}
function rotateSel(deg = 90) { const o = selObj(); if (!o || sel.type !== 'items') return; commit(); o.rot = ((o.rot + deg) % 360 + 360) % 360; changed(); }

/* text editing */
function startTextEdit(t) {
  commitText(); editing = t; sel = { type: 'texts', id: t.id };
  const ta = document.createElement('textarea'); ta.className = 'txt-edit'; ta.value = t.text; ta.placeholder = '輸入文字';
  const p = toPX(t.x, t.y), fs = Math.max(isMobile() ? 16 : 13, t.size * V.s);
  Object.assign(ta.style, { left: p.x - 8 + 'px', top: p.y - fs * .9 + 'px', fontSize: fs + 'px', color: t.color });
  ta.rows = Math.max(1, t.text.split('\n').length);
  ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); } if (e.key === 'Escape') { ta.value = t.text; commitText(); } });
  ta.addEventListener('input', () => { ta.rows = ta.value.split('\n').length; });
  ta.addEventListener('blur', () => setTimeout(commitText, 0));
  $('#canvasBox').appendChild(ta); draw(); ta.focus(); setTimeout(() => ta.focus(), 0);
}
function commitText() {
  if (!editing) return; const ta = $('.txt-edit'); const t = editing; editing = null;
  if (ta) { const v = ta.value.trim(); if (v !== t.text) { if (!t.isNew) commit(); t.text = v; } ta.remove(); }
  delete t.isNew;
  if (!t.text) { S.texts = S.texts.filter(x => x !== t); if (sel && sel.id === t.id) sel = null; }
  changed(); setTimeout(afterBusy, 0);
}

/* ============ inspector ============ */
const IC = {
  rot: '<svg class="i" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></svg>',
  copy: '<svg class="i" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  del: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  close: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
};
const swCache = {};
function swI(m) {
  if (!m) return '<i></i>';
  if (m.img) return `<i style="background:${m.c} url(${IMGS[m.img] || ''}) center/cover"></i>`;
  if (!m.tex) return `<i style="background:${m.c}"></i>`;
  const key = m.tex + (m.tint ? m.c + (m.k ?? 1) : '');
  if (!swCache[key]) {
    swCache[key] = 'wait';
    loadImg(`tex/sw/${m.tex}.jpg`).then(im => { swCache[key] = m.tint ? tintCanvas(im, m.c, m.k ?? 1, 64).toDataURL('image/jpeg', .85) : `tex/sw/${m.tex}.jpg`; $$('i[data-swk]').forEach(el => { if (el.dataset.swk === key) el.style.background = `${m.c} url(${swCache[key]}) center/cover`; }); }).catch(() => { swCache[key] = ''; });
  }
  const u = swCache[key] && swCache[key] !== 'wait' ? swCache[key] : '';
  return `<i data-swk="${esc(key)}" style="background:${m.c}${u ? ` url(${u}) center/cover` : ''}"></i>`;
}
function matPicker(cur, act, reg) {
  const groups = [['基本材質', m => !m.g && !m.custom], ['系統板材色號', m => m.g === 'board'], ['自訂材質', m => m.custom]];
  return groups.map(([t, fn]) => { const list = Object.entries(reg).filter(([, m]) => fn(m)); if (!list.length && t !== '自訂材質') return ''; return `<h4 class="mg">${t}</h4><div class="swatches">${list.map(([k, m]) => `<button class="sw" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}">${swI(m)}${esc(m.name)}</button>`).join('')}${t === '自訂材質' ? `<button class="sw add" data-umat="${act}">${IC.plus}上傳色樣照片</button>` : ''}</div>`; }).join('')
    + '<p class="note sm">材質照片取自 Poly Haven（CC0）。系統板色號為築稿色票，也可以上傳板材廠的色樣照片建立自訂材質。</p>';
}
const numF = (label, f, v, unit = 'mm', step = 10) => `<div class="f"><label>${label}</label><div class="unit"><input type="number" data-f="${f}" value="${Math.round(v * 100) / 100}" step="${step}" inputmode="decimal"><em>${unit}</em></div></div>`;
const actions = (dup = true, rot = false) => `<div class="sec acts"><div class="row-btns">${rot ? `<button class="btn" data-act="rot">${IC.rot}旋轉 90°</button>` : ''}${dup ? `<button class="btn" data-act="dup">${IC.copy}複製</button>` : ''}<button class="btn danger" data-act="del">${IC.del}刪除</button></div></div>`;
let flatCache = { ref: null, val: null };
function statusOf(type, o) {
  const prev = VERS[VERS.length - 1]; if (!prev) return null;
  if (flatCache.ref !== prev) flatCache = { ref: prev, val: flat(prev.data) };
  const old = (flatCache.val[type] || []).find(x => x.id === o.id);
  if (!old) return ['new', '新增']; if (JSON.stringify(old) !== JSON.stringify(o)) return ['chg', '變更']; return ['', '沿用'];
}
function nearestWallDist(x, y) {
  let best = Infinity; for (const w of S.walls) best = Math.min(best, wallDist({ x, y }, w) - w.t / 2); return best;
}
function renderInspector() {
  renderInspectorBase();
  if (cloud.pid && readOnly()) $$('#insp input, #insp select, #insp textarea').forEach(el => { if (!(canComment() && el.matches('[data-ctext]'))) el.disabled = true; });
}
function renderInspectorBase() {
  const el = $('#insp'); const grab = `<div class="sheet-head"><button class="grab" aria-label="展開或縮小面板"><span></span></button><button class="sheet-x" aria-label="關閉面板">${IC.close}</button></div>`;
  if (mode === '3d') { el.innerHTML = grab + viewsPanel() + galleryPanel() + lightPanel(); return; }
  if (msel.length) {
    const cnt = {}, NM = { items: '家具', mep: '水電點位', texts: '文字', marks: '手繪標記', pipes: '管線', dims: '尺寸線', walls: '牆面', rooms: '房間' }; msel.forEach(h => cnt[h.type] = (cnt[h.type] || 0) + 1);
    const n = msel.filter(h => ['items', 'mep', 'texts'].includes(h.type)).length;
    el.innerHTML = grab + `<div class="sec"><div class="crumb">多選</div><div class="big-h"><b>${msel.length}</b><span>個物件已選取</span></div><p class="note">${Object.entries(cnt).map(([k, v]) => `${NM[k]} ${v}`).join('，')}。拖曳其中任一個就能一起移動，按住 Shift 點選可以加選或取消。</p></div>
      <div class="sec"><h3>${n < 2 ? '對齊需要兩個以上的家具、點位或文字' : '對齊與分布'}</h3><div class="align-grid">${ALIGN.map(([k, l, ic]) => `<button class="btn" data-align="${k}" ${n < 2 || (k.startsWith('dist') && n < 3) ? 'disabled' : ''}><svg class="i" viewBox="0 0 24 24">${ic}</svg>${l}</button>`).join('')}</div></div>
      <div class="sec acts"><div class="row-btns"><button class="btn" data-act="gdup">${IC.copy}複製</button><button class="btn danger" data-act="gdel">${IC.del}刪除 ${msel.length} 個</button></div></div>`;
    return;
  }
  const o = selObj();
  if (!o) { el.innerHTML = grab + overviewPanel(); return; }
  const t = sel.type; let h = grab;
  if (t === 'items') {
    const st = statusOf('items', o), room = roomAt(o.x, o.y);
    h += `<div class="sec"><div class="crumb">${esc(o.code)} / ${esc(room?.name || '未分區')}</div>
      <input class="title-in" data-f="name" value="${esc(o.name)}" aria-label="物件名稱">
      ${st ? `<span class="badge ${st[0]}">${st[1]}</span>` : ''}</div>
      <div class="sec"><h3>尺寸</h3><div class="fields">${numF('寬 W', 'w', o.w)}${numF('深 D', 'd', o.d)}${numF('高 H', 'h', o.h)}</div>
      <div class="fields" style="margin-top:10px">${numF('離地', 'z', o.z || 0)}${numF('旋轉', 'rot', o.rot, '°', 15)}<div class="f"><label>編號</label><input data-f="code" value="${esc(o.code)}"></div></div>
      ${PRESETS[o.kind] ? `<div class="f" style="margin-top:10px"><label>常見規格</label><select data-preset><option value="">選擇後直接套用尺寸</option>${PRESETS[o.kind].map((q, i) => `<option value="${i}" ${q[1] === o.w && q[2] === o.d ? 'selected' : ''}>${q[0]}（${q[1]} × ${q[2]}${q[3] ? ` × ${q[3]}` : ''}）</option>`).join('')}</select></div>` : ''}</div>
      ${CAB_KINDS.includes(o.kind) ? cabInsp(o) : o.kind === 'stair' ? stairInsp(o) : ''}
      <div class="sec"><h3>材質</h3>${matPicker(o.mat, 'mat', MATS)}</div>
      <div class="sec"><h3>備註</h3><div class="f"><textarea data-f="note" placeholder="例如：品牌型號、待實測、屋主偏好">${esc(o.note || '')}</textarea></div></div>` + actions(true, true);
  } else if (t === 'walls') {
    const Ln = Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
    h += `<div class="sec"><div class="crumb">牆面</div><div class="big-h"><b>${fmt(Ln)}</b><span>mm 長，中心線量測</span></div></div>
      <div class="sec"><h3>尺寸</h3><div class="fields">${numF(o.arc ? '弦長' : '長度', 'len', Ln)}${numF('厚度', 't', o.t)}${numF('高度', 'h', o.h)}</div>
        <div class="fields two" style="margin-top:10px">${numF('弧形拱高', 'arc', o.arc || 0, 'mm', 50)}${o.arc ? `<div class="f"><label>弧長</label><div class="ro-val">${fmt(wallLen(o))} mm</div></div>` : ''}</div>
        <p class="note">拖曳牆中間的菱形點可以彎成弧形牆，拱高 0 就是直牆。門窗會沿著弧線保留在原來的位置。</p></div>
      <div class="sec"><button class="btn btn-primary" data-act="elev" style="width:100%">${'<svg class="i" viewBox="0 0 24 24"><path d="M3 20h18M5 20V7h14v13M9 20v-6h4v6"/></svg>'}查看這面牆的立面圖</button></div>
      ${[['a', 1], ['b', -1]].map(([sd, sg]) => { const f = finOf(o, sd), rm = sideRoom(o, sg); return `<div class="sec"><h3>${rm ? `朝${esc(rm.name)}的牆面` : '室外側牆面'}</h3><div class="swatches">${Object.entries(FIN).map(([k, v]) => `<button class="sw" data-fin="${sd}" data-k="${k}" aria-pressed="${f.k === k}">${swI(finSpec({ k, c: f.c }))}${esc(v.name)}</button>`).join('')}<button class="sw add" data-umat="fin" data-side="${sd}">${IC.plus}自訂</button></div><div class="swatches" style="margin-top:10px">${WALL_COLORS.map(([c, n]) => `<button class="sw dot" data-fin="${sd}" data-c="${c}" aria-pressed="${f.c === c}" title="${n}" aria-label="${n}"><i style="background:${c}"></i></button>`).join('')}</div></div>`; }).join('')}
      <div class="sec"><h3>此牆上的門窗</h3>${S.openings.filter(x => x.wallId === o.id).map(x => `<div class="kv"><span>${x.type === 'door' ? '門' : '窗'}</span><b>${x.w} 寬</b></div>`).join('') || '<p class="crumb" style="margin:0">尚未加入門窗。使用門或窗工具點擊這面牆即可加入。</p>'}</div>` + actions(false);
  } else if (t === 'openings') {
    const door = o.type === 'door';
    h += `<div class="sec"><div class="crumb">${door ? '門' : '窗'}</div><div class="big-h"><b>${o.w}</b><span>mm 寬</span></div></div>
      <div class="sec"><h3>尺寸</h3><div class="fields">${numF('寬度', 'w', o.w)}${numF('高度', 'h', o.h)}${door ? '' : numF('窗台高', 'sill', o.sill)}</div></div>
      ${door ? `<div class="sec"><h3>開門方向</h3><div class="row-btns"><button class="btn" data-act="flipSide">內外翻轉</button><button class="btn" data-act="flipHinge">左右翻轉</button><button class="btn" data-act="leaf">${o.noLeaf ? '加上門片' : '改成無門片開口'}</button></div></div>` : ''}` + actions(false);
  } else if (t === 'rooms') {
    const a = roomArea(o);
    h += `<div class="sec"><div class="crumb">房間</div><input class="title-in" data-f="name" value="${esc(o.name)}" aria-label="房間名稱">
      <div class="big-h"><b>${a.toFixed(1)}</b><span>m²，約 ${(a / 3.3058).toFixed(1)} 坪</span></div></div>
      <div class="sec"><h3>範圍</h3>${o.pts ? `<div class="kv"><span>形狀</span><b>多邊形，${o.pts.length} 個角</b></div><div class="kv"><span>周長</span><b>${(roomPerim(o) / 1000).toFixed(2)} m</b></div><div class="kv"><span>外框</span><b>${fmt(o.w)} × ${fmt(o.h)}</b></div>` : `<div class="fields two">${numF('寬', 'w', o.w)}${numF('深', 'h', o.h)}</div>`}</div>
      <div class="sec"><h3>材質板</h3><div class="board">${(o.board || []).map(bd => `<div class="bd">${bd.k === 'photo' ? `<img src="${IMGS[bd.img] || ''}" alt="">` : `<input type="color" value="${bd.c}" data-bd="${bd.id}" data-bf="c" aria-label="${esc(bd.name)} 顏色">`}<input class="bd-n" value="${esc(bd.name)}" data-bd="${bd.id}" data-bf="name" aria-label="名稱"><button class="bd-x" data-bdel="${bd.id}" aria-label="移除 ${esc(bd.name)}">${IC.close}</button></div>`).join('')}</div>
        <div class="row-btns" style="margin-top:10px"><button class="btn" data-badd="color">${IC.plus}加色票</button><button class="btn" data-badd="photo">${IC.plus}加材料照片</button></div><p class="note">會一起出現在物件規格頁和 3D 預覽的空間視角。</p></div>
      ${ceilPanel(o)}
      <div class="sec"><h3>地坪材質</h3>${matPicker(o.floor, 'floor', FLOORS)}</div>
      ${tilePanel(o)}
      <div class="sec"><h3>此空間的物件</h3>${S.items.filter(i => roomAt(i.x, i.y) === o).map(i => `<button class="room-row" data-pick="items:${i.id}"><b style="font-weight:500">${esc(i.code)} ${esc(i.name)}</b><span>${i.w}×${i.d}×${i.h}</span></button>`).join('') || '<p class="crumb" style="margin:0">還沒有家具。</p>'}</div>` + actions(false);
  } else if (t === 'mep') {
    const room = roomAt(o.x, o.y), st = statusOf('mep', o), k = MEP[o.kind];
    h += `<div class="sec"><div class="crumb">${esc(o.code)} / ${esc(room?.name || '未分區')}</div>
      <input class="title-in" data-f="note" value="${esc(o.note || '')}" placeholder="${k.name}用途" aria-label="點位用途">
      ${st ? `<span class="badge ${st[0]}">${st[1]}</span>` : ''}
      <div class="big-h"><b>H ${Math.round(o.h / 10)}</b><span>cm，完成地坪起算</span></div></div>
      <div class="sec"><h3>點位</h3><div class="fields two"><div class="f"><label>類型</label><select data-f="kind">${Object.entries(MEP).map(([kk, v]) => `<option value="${kk}" ${kk === o.kind ? 'selected' : ''}>${v.name}</option>`).join('')}</select></div>${numF('安裝高度', 'h', o.h)}</div>
      <div class="fields two" style="margin-top:10px"><div class="f"><label>編號</label><input data-f="code" value="${esc(o.code)}"></div></div></div>
      ${o.kind === 'light' ? lightInsp(o, room) : o.kind === 'switch' ? switchInsp(o) : ''}
      <div class="sec"><h3>定位參考</h3><div class="kv"><span>距最近牆面</span><b>${fmt(Math.max(0, nearestWallDist(o.x, o.y)))} mm</b></div><div class="kv"><span>座標</span><b>${fmt(o.x)}, ${fmt(o.y)}</b></div></div>` + actions();
  } else if (t === 'pipes') {
    let Ln = 0; for (let i = 1; i < o.pts.length; i++) Ln += Math.hypot(o.pts[i][0] - o.pts[i - 1][0], o.pts[i][1] - o.pts[i - 1][1]);
    h += `<div class="sec"><div class="crumb">管線</div><div class="big-h"><b>${(Ln / 1000).toFixed(2)}</b><span>m 總長</span></div></div>
      <div class="sec"><h3>管線種類</h3><div class="swatches">${Object.entries(PIPES).map(([k, v]) => `<button class="sw" data-act="pipeKind" data-v="${k}" aria-pressed="${o.kind === k}"><i style="background:${v.c}"></i>${v.name}</button>`).join('')}</div></div>` + actions();
  } else if (t === 'marks') {
    h += `<div class="sec"><div class="crumb">手繪標記</div></div><div class="sec"><h3>顏色</h3><div class="swatches">${PEN_COLORS.map(([c, n]) => `<button class="sw" data-act="markColor" data-v="${c}" aria-pressed="${o.color === c}"><i style="background:${c}"></i>${n}</button>`).join('')}</div></div>
      <div class="sec"><h3>粗細</h3><div class="fields one">${numF('線寬', 'width', o.width)}</div></div>` + actions();
  } else if (t === 'texts') {
    h += `<div class="sec"><div class="crumb">文字</div><div class="f" style="margin-top:8px"><textarea data-f="text">${esc(o.text)}</textarea></div></div>
      <div class="sec"><h3>樣式</h3><div class="row-btns" style="margin-bottom:12px"><button class="sw" data-act="textStyle" data-v="plain" aria-pressed="${o.style !== 'note'}">一般文字</button><button class="sw" data-act="textStyle" data-v="note" aria-pressed="${o.style === 'note'}">待確認標註</button></div>
      <div class="fields one">${numF('字級（圖面尺寸）', 'size', o.size)}</div>
      <h3 style="margin-top:14px">顏色</h3><div class="swatches">${PEN_COLORS.map(([c, n]) => `<button class="sw" data-act="textColor" data-v="${c}" aria-pressed="${o.color === c}"><i style="background:${c}"></i>${n}</button>`).join('')}</div></div>` + actions();
  } else if (t === 'comments') {
    h += commentPanel(o);
  } else if (t === 'sections') {
    h += `<div class="sec"><div class="crumb">剖面線</div><div class="big-h"><b>${esc(o.name)}-${esc(o.name)}</b><span>剖面，長 ${fmt(Math.hypot(o.x2 - o.x1, o.y2 - o.y1))} mm</span></div></div>
      <div class="sec"><div class="f"><label>剖面代號</label><input data-f="name" value="${esc(o.name)}" maxlength="3"></div>
      <div class="row-btns" style="margin-top:12px"><button class="btn btn-primary" data-act="secView">查看剖面圖</button><button class="btn" data-act="secFlip">翻轉觀看方向</button></div>
      <p class="note">剖面會切過牆、門窗、天花與樓板，並畫出觀看方向 5 公尺內的家具與櫃體。出圖套組可以勾選「剖面圖」。</p></div>` + actions(false);
  } else if (t === 'dims') {
    h += `<div class="sec"><div class="crumb">尺寸線</div><div class="big-h"><b>${fmt(Math.hypot(o.x2 - o.x1, o.y2 - o.y1))}</b><span>mm</span></div></div>` + actions(false);
  }
  el.innerHTML = h;
}
/* switch circuits: a switch lists the light points it controls (ctl); two switches on one light make a two-way circuit */
const CIRC_COL = ['#C2571A', '#2F62B0', '#7646B3', '#B83A6B', '#2E7D5B', '#8A6A10'];
const ctlOf = sw => (sw.ctl || []).map(id => S.mep.find(m => m.id === id && m.kind === 'light')).filter(Boolean);
const switchesOf = lt => S.mep.filter(m => m.kind === 'switch' && (m.ctl || []).includes(lt.id));
let linking = null;
function drawCirc(px) {
  S.mep.filter(m => m.kind === 'switch').forEach((sw, i) => {
    const ls = ctlOf(sw); if (!ls.length) return; const col = CIRC_COL[i % CIRC_COL.length], hot = linking === sw.id || sel?.id === sw.id;
    C.strokeStyle = col; C.lineWidth = (hot ? 2 : 1.3) * px; C.setLineDash([5 * px, 3 * px]);
    for (const l of ls) { const mx = (sw.x + l.x) / 2, my = (sw.y + l.y) / 2, d = Math.hypot(l.x - sw.x, l.y - sw.y) || 1, k = Math.min(.25 * d, 900); C.beginPath(); C.moveTo(sw.x, sw.y); C.quadraticCurveTo(mx - (l.y - sw.y) / d * k, my + (l.x - sw.x) / d * k, l.x, l.y); C.stroke(); }
    C.setLineDash([]); if (VV.s > .03) txt(`${ls.length}`, sw.x - 10 * px, sw.y + 10 * px, 8.5 * px, { weight: 700, color: col, halo: true });
  });
  if (linking) { const sw = S.mep.find(m => m.id === linking); if (sw) { C.strokeStyle = COL.sel; C.lineWidth = 1.5 * px; C.beginPath(); C.arc(sw.x, sw.y, 14 * px, 0, 7); C.stroke(); } }
}
function switchInsp(o) {
  const ls = ctlOf(o), on = linking === o.id;
  return `<div class="sec"><h3>控制的燈具</h3>${ls.map(l => `<div class="kv"><span>${esc(l.code)} ${esc(l.note || fxOf(l).name)}${switchesOf(l).length > 1 ? '，雙切' : ''}</span><button class="link-x" data-unlink="${l.id}" aria-label="解除 ${esc(l.code)}">${IC.close}</button></div>`).join('') || '<p class="crumb" style="margin:0">還沒有連結燈具。</p>'}
    <div class="row-btns" style="margin-top:10px"><button class="btn ${on ? 'btn-primary' : ''}" data-act="linkMode">${on ? '完成連結' : '在圖上點選燈具'}</button>${ls.length ? '' : '<button class="btn" data-act="linkRoom">連結同空間的燈</button>'}</div>
    <p class="note">${on ? '點燈具加入或移除，點空白處或按 Esc 結束。' : '同一盞燈連到兩個開關就是雙切。平面圖與天花平面圖會畫出迴路線。'}</p></div>`;
}
function setLinking(id) { linking = id; showHint(id ? '點選燈具加入或移除這個開關的迴路，點空白處結束' : HINTS[tool] || ''); renderInspector(); draw(); }
function lightInsp(o, room) {
  const f = fxOf(o), k = o.fx || 'down', dim = o.dim ?? 100;
  return `<div class="sec"><h3>燈具</h3><div class="swatches">${Object.entries(FX).map(([kk, v]) => `<button class="sw" data-act="fx" data-v="${kk}" aria-pressed="${k === kk}">${v.name}</button>`).join('')}</div>
    <div class="fields two" style="margin-top:12px">${numF(k === 'strip' ? '光通量（每米）' : '光通量', 'lm', o.lm ?? f.lm, 'lm', 50)}<div class="f"><label>色溫</label><select data-f="cct">${CCTS.map(c => `<option value="${c}" ${(o.cct ?? f.cct) === c ? 'selected' : ''}>${c} K ${c <= 3000 ? '暖白' : c <= 4000 ? '自然白' : '晝白'}</option>`).join('')}</select></div></div>
    ${f.beam || k === 'strip' ? `<div class="fields two" style="margin-top:10px">${f.beam ? numF('光束角', 'beam', o.beam ?? f.beam, '°', 5) : numF('長度', 'len', o.len ?? f.len)}${k === 'spot' || k === 'strip' ? numF(k === 'spot' ? '投射方向' : '方向', 'rot', o.rot || 0, '°', 15) : ''}</div>` : ''}
    <div class="f" style="margin-top:12px"><label>調光 ${o.off ? '（已關燈）' : dim + '%'}</label><input type="range" min="0" max="100" step="5" value="${dim}" data-f="dim" aria-label="調光"></div>
    <div class="kv" style="margin-top:6px"><span>正下方工作面照度</span><b>${fmt(luxAt(o.x, o.y, 750, [o]))} lx</b></div>
    ${room ? `<div class="kv"><span>${esc(room.name)}平均照度</span><b>${fmt(roomLux(room))} lx，建議 ${luxRec(room.name).join('–')}</b></div>` : ''}
    <div class="row-btns" style="margin-top:10px"><button class="btn" data-act="lightOff">${o.off ? '開燈' : '關燈'}</button></div></div>`;
}
function diffSummary() {
  const prev = VERS[VERS.length - 1]; if (!prev) return null;
  const a = flat(prev.data, true), b = flat(P, true), d = diff(a, b);
  const had = new Set(a.sheets.map(x => x.id)), has = new Set(b.sheets.map(x => x.id));
  d.add = d.add.filter(e => e.key === 'sheets' || had.has(e.o._sid)); d.rem = d.rem.filter(e => e.key === 'sheets' || has.has(e.o._sid)); return { prev, d, notes: P.sheets.reduce((a, x) => a + x.texts.filter(t => t.style === 'note').length, 0) };
}
function noticeHtml() {
  const s = diffSummary(); if (!s) return '';
  return `<div class="notice"><b>${esc(P.code)} 相對 ${esc(s.prev.code)}</b>：移除 ${s.d.rem.length}、新增 ${s.d.add.length}、變更 ${s.d.chg.length} 項，待確認標註 ${s.notes} 處<br><button class="link" data-goto="ver">查看本版變更與定案清單</button></div>`;
}
function overviewPanel() {
  const total = S.rooms.reduce((a, r) => a + roomArea(r), 0);
  return `<div class="sec"><div class="crumb">專案</div><input class="title-in" data-proj="name" value="${esc(P.name)}" aria-label="專案名稱">
    <div class="big-h"><b>${(total / 3.3058).toFixed(1)}</b><span>坪室內，約 ${total.toFixed(1)} m²</span></div></div>
    <div class="sec">${noticeHtml()}</div>
    <div class="sec"><h3>目前圖面</h3><div class="fields" style="grid-template-columns:96px minmax(0,1fr)"><div class="f"><label>圖號</label><input data-sheetf="no" value="${esc(S.no)}"></div><div class="f"><label>名稱</label><input data-sheetf="title" value="${esc(S.title)}"></div></div>
      <div class="sheet-list">${P.sheets.map(x => `<button class="room-row" data-sheet="${x.id}" aria-current="${x.id === S.id}"><b>${esc(x.no)}　${esc(x.title)}</b><span>${x.id === S.id ? '編輯中' : `${x.items.length} 件，${x.mep.length} 點`}</span></button>`).join('')}</div>
      <div class="row-btns" style="margin-top:10px"><button class="btn" data-newsheet="shell">${IC.plus}沿用牆體新增</button><button class="btn" data-newsheet="full">${IC.copy}複製這張</button><button class="btn" data-newsheet="floor">${IC.plus}新增上一層樓</button></div></div>
    <div class="sec"><h3>樓層</h3>${S.level ? `<div class="fields"><div class="f"><label>樓層名稱</label><input data-levelf="name" value="${esc(S.level.name)}"></div>${['z', 'fh'].map(k => `<div class="f"><label>${k === 'z' ? '樓板高程' : '樓層高度'}</label><div class="unit"><input type="number" data-levelf="${k}" value="${S.level[k] ?? (k === 'z' ? 0 : 3200)}" step="10"><em>mm</em></div></div>`).join('')}</div><p class="note">同名樓層的圖面視為同一層，3D 勾選「所有樓層」就會依高程疊起來。</p>` : `<p class="note" style="margin-top:0">透天或樓中樓可以把這張圖設為一個樓層，再用「新增上一層樓」往上畫。</p><button class="btn" data-setlevel>設為 1F</button>`}</div>
    ${(S.comments || []).some(c => c.text && !c.resolved) ? `<div class="sec"><h3>未解決的留言</h3>${S.comments.filter(c => c.text && !c.resolved).map(c => `<button class="room-row" data-pick="comments:${c.id}"><b class="cm-row"><i class="av sm" style="background:${c.color || COL.forest}">${esc((c.author || '?').slice(0, 1))}</i>${esc(c.text.length > 20 ? c.text.slice(0, 20) + '…' : c.text)}</b><span>${(c.replies || []).length ? `${c.replies.length} 則回覆` : relTime(c.ts)}</span></button>`).join('')}</div>` : ''}
    <div class="sec"><h3>空間</h3>${S.rooms.map(r => `<button class="room-row" data-pick="rooms:${r.id}"><b style="font-weight:500">${esc(r.name)}</b><span>${roomArea(r).toFixed(1)} m²</span></button>`).join('') || '<p class="crumb" style="margin:0">用房間工具拖曳出第一個空間。</p>'}</div>
    <div class="sec"><h3>圖面內容</h3><div class="kv"><span>家具與櫃體</span><b>${S.items.length} 件</b></div><div class="kv"><span>水電點位</span><b>${S.mep.length} 處</b></div><div class="kv"><span>管線</span><b>${S.pipes.length} 條</b></div><div class="kv"><span>文字與手繪標記</span><b>${S.texts.length + S.marks.length} 則</b></div></div>
    <div class="sec"><h3>快速鍵</h3><div class="keys"><kbd>V</kbd>選取<kbd>W</kbd>畫牆<kbd>B</kbd>房間<kbd>F</kbd>家具<kbd>E</kbd>水電點位<kbd>T</kbd>文字<kbd>R</kbd>旋轉選取的家具<kbd>⌫</kbd>刪除<kbd>⌘D</kbd>複製<kbd>⌘Z</kbd>復原<kbd>空白鍵</kbd>按住拖曳平移<kbd>\\</kbd>顯示或隱藏右側面板</div></div>`;
}
function viewsPanel() {
  return `<div class="sec"><div class="crumb">3D 預覽</div><div class="big-h"><b>${S.views.length}</b><span>個已儲存視角</span></div>
    <p class="note">點選視角切換鏡頭。調整好畫面後按「儲存此視角」，就能在溝通時一鍵回到同一個角度。</p></div>
    <div class="sec" style="padding:10px 10px">${S.views.map((v, i) => `<div class="view-line"><button class="view-row" data-view="${i}" aria-current="${T.vi === i}"><span class="n">${String(i + 1).padStart(2, '0')}</span><span style="flex:1;min-width:0"><b>${esc(v.name)}</b><small>${esc(v.sub || '')}${vTod(v) !== 'day' ? `，${TOD[vTod(v)].name}光線` : ''}</small></span></button><button class="icon-btn" data-delview="${i}" aria-label="刪除視角 ${esc(v.name)}">${IC.del}</button></div>`).join('') || '<p class="crumb" style="padding:8px">還沒有視角。轉到想要的角度後按「儲存此視角」。</p>'}</div>
    <div class="sec">${noticeHtml()}</div>`;
}
const insp = $('#insp');
let inspCommitted = false, sheetDrag = null, sheetSwiped = false;
insp.addEventListener('pointerdown', e => { sheetSwiped = false; if (e.target.closest('.sheet-head') && !e.target.closest('.sheet-x')) sheetDrag = { y: e.clientY }; });
addEventListener('pointerup', e => {
  if (!sheetDrag) return; const dy = e.clientY - sheetDrag.y; sheetDrag = null;
  if (dy > 50) { sheetSwiped = true; insp.classList.contains('full') ? insp.classList.remove('full') : setSheet(false); }
  else if (dy < -40) { sheetSwiped = true; insp.classList.add('full'); }
});
insp.addEventListener('change', e => {
  const t = e.target; if (!t.matches('[data-levelf]') || !S.level) return; commit(); const k = t.dataset.levelf;
  S.level[k] = k === 'name' ? (t.value.trim() || S.level.name) : clamp(Math.round(+t.value || 0), k === 'fh' ? 2200 : -10000, k === 'fh' ? 9000 : 100000); changed(); updFloorsChk();
});
insp.addEventListener('focusin', e => { if (e.target.matches('[data-f],[data-proj],[data-sheetf]')) inspCommitted = false; });
function applyField(el, live) {
  if (el.dataset.proj) { if (!inspCommitted) { commit(); inspCommitted = true; } P[el.dataset.proj] = el.value; $('#projName').textContent = P.name; save(); return; }
  if (el.dataset.sheetf) { if (!inspCommitted) { commit(); inspCommitted = true; } S[el.dataset.sheetf] = el.value.trim() || S[el.dataset.sheetf]; $('#sheetNo').textContent = S.no; $('#sheetTitle').textContent = S.title; save(); return; }
  const o = selObj(); if (!o) return; const f = el.dataset.f;
  const numeric = el.type === 'number' || el.type === 'range' || f === 'cct';
  let v = numeric ? parseFloat(el.value) : el.value; if (numeric && !isFinite(v)) return;
  if (!inspCommitted) { commit(); inspCommitted = true; }
  if (sel.type === 'walls' && f === 'len') {
    const Ln = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) || 1, ux = (o.x2 - o.x1) / Ln, uy = (o.y2 - o.y1) / Ln, links = connected(o).filter(l => l.f === 2);
    o.x2 = Math.round(o.x1 + ux * v); o.y2 = Math.round(o.y1 + uy * v); links.forEach(l => { l.w['x' + l.e] = o.x2; l.w['y' + l.e] = o.y2; });
  } else if (['w', 'd', 'h', 't', 'z', 'sill', 'size', 'width'].includes(f)) o[f] = Math.max(f === 'z' || f === 'sill' ? 0 : 1, v);
  else if (f === 'arc') { const Ch = Math.hypot(o.x2 - o.x1, o.y2 - o.y1); if (Math.abs(v) < 1) delete o.arc; else o.arc = clamp(v, -Ch / 2, Ch / 2); }
  else if (['lm', 'beam', 'len', 'dim'].includes(f)) { o[f] = Math.max(f === 'dim' ? 0 : 1, f === 'beam' ? Math.min(v, 160) : v); if (f === 'dim') delete o.off; }
  else if (f === 'rot') o.rot = ((v % 360) + 360) % 360;
  else o[f] = v;
  changed({ keepInsp: live });
}
insp.addEventListener('input', e => { if (e.target.matches('[data-f],[data-proj],[data-sheetf]') && (e.target.tagName === 'TEXTAREA' || e.target.type === 'text' || !e.target.type || e.target.classList.contains('title-in'))) applyField(e.target, true); });
insp.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-f]')) { applyField(t, false); return; }
  if (t.dataset.bd) { const o = selObj(), bd = o && (o.board || []).find(x => x.id === t.dataset.bd); if (!bd) return; commit(); bd[t.dataset.bf] = t.value; changed(); return; }
  if (t.dataset.preset != null && t.value !== '') { const o = selObj(), pr = o && PRESETS[o.kind]?.[+t.value]; if (!pr) return; commit(); o.w = pr[1]; o.d = pr[2]; if (pr[3]) o.h = pr[3]; changed(); }
});
insp.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('grab')) { if (sheetSwiped) { sheetSwiped = false; return; } insp.classList.toggle('full'); return; }
  if (b.classList.contains('sheet-x')) { setSheet(false); return; }
  if (b.dataset.goto) { setTab(b.dataset.goto); return; }
  if (b.dataset.pick) { const [type, id] = b.dataset.pick.split(':'); select({ type, id }); centerOn(selObj(), type); return; }
  if (b.dataset.sheet) { switchSheet(b.dataset.sheet); return; }
  if (b.dataset.align) { doAlign(b.dataset.align); return; }
  if (b.dataset.cact) { handleComment(b); return; }
  if (b.dataset.fin) { const o = selObj(); if (!o) return; commit(); const cur = finOf(o, b.dataset.fin); o.fin = o.fin || {}; o.fin[b.dataset.fin] = { k: b.dataset.k || cur.k, c: b.dataset.c || cur.c }; changed(); return; }
  if (b.dataset.badd) { const o = selObj(); if (!o) return; if (b.dataset.badd === 'photo') { boardRoom = o.id; $('#boardFile').click(); return; } commit(); o.board = o.board || []; o.board.push({ id: uid(), k: 'color', c: '#C9B79C', name: '新色票' }); changed(); return; }
  if (b.dataset.bdel) { const o = selObj(); if (!o) return; commit(); o.board = (o.board || []).filter(x => x.id !== b.dataset.bdel); changed(); return; }
  if (b.dataset.newsheet) { addSheet(b.dataset.newsheet); return; }
  if (b.dataset.setlevel != null) { commit(); S.level = { name: '1F', z: 0, fh: 3200 }; changed(); updFloorsChk(); return; }
  if (b.dataset.view) { goView(+b.dataset.view); if (isMobile()) setSheet(false); return; }
  if (b.dataset.delview) { commit(); S.views.splice(+b.dataset.delview, 1); T.vi = -1; changed(); return; }
  const a = b.dataset.act; if (!a) return; const o = selObj();
  if (a === 'gdel') return deleteGroup(); if (a === 'gdup') return dupGroup();
  if (a === 'elev' && o) return openElev(o.id, bestSide(o));
  if (a === 'del') return deleteSel(); if (a === 'dup') return duplicateSel(); if (a === 'rot') return rotateSel(90);
  if (!o) return;
  if (a === 'linkMode') { setLinking(linking === o.id ? null : o.id); return; }
  if (a === 'cabEdit') { openCab(o.id); return; }
  if (a === 'secView') { openSection(o.id); return; }
  if (a === 'secFlip') { commit(); o.look = -(o.look || 1); changed(); return; }
  if (a === 'stairT') { commit(); o.stair = b.dataset.v === 'u' ? 'u' : undefined; if (o.stair === 'u' && o.w < 1900) { o.w = 2000; o.d = Math.min(o.d, 3000); } changed(); return; }
  commit();
  if (a === 'mat') o.mat = b.dataset.v; if (a === 'floor') o.floor = b.dataset.v; if (a === 'pipeKind') o.kind = b.dataset.v;
  if (a === 'markColor') o.color = b.dataset.v; if (a === 'textColor') o.color = b.dataset.v; if (a === 'textStyle') o.style = b.dataset.v;
  if (a === 'fx') { if ((o.fx || 'down') !== b.dataset.v) { o.fx = b.dataset.v; o.h = FX[o.fx].h; } }
  if (a === 'linkRoom') { const r = roomAt(o.x, o.y); o.ctl = r ? roomLights(r).map(l => l.id) : []; }
  if (a === 'lightOff') { if (o.off) delete o.off; else o.off = true; }
  if (a === 'leaf') o.noLeaf = !o.noLeaf; if (a === 'flipSide') o.side = -(o.side || 1); if (a === 'flipHinge') o.hinge = -(o.hinge || 1);
  changed();
});
let matTarget = null, matData = null;
insp.addEventListener('click', e => { const b = e.target.closest('[data-umat]'); if (!b || readOnly()) return; matTarget = { act: b.dataset.umat, side: b.dataset.side, sel: sel && { ...sel } }; $('#matFile').click(); });
$('#matFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const url = URL.createObjectURL(f);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sz = Math.min(im.naturalWidth, im.naturalHeight), out = Math.min(1024, sz), c = document.createElement('canvas'); c.width = c.height = out;
    const g = c.getContext('2d'); g.drawImage(im, (im.naturalWidth - sz) / 2, (im.naturalHeight - sz) / 2, sz, sz, 0, 0, out, out);
    const px = g.getImageData(0, 0, out, out).data; let r = 0, gg = 0, bb = 0, n = 0; for (let i = 0; i < px.length; i += 64) { r += px[i]; gg += px[i + 1]; bb += px[i + 2]; n++; }
    matData = { d: c.toDataURL('image/jpeg', .84), c: '#' + [r, gg, bb].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('') };
    $('#matPrev').src = matData.d; $('#matName').value = f.name.replace(/\.[^.]+$/, '').slice(0, 24); $('#matCode').value = ''; $('#matDlg').showModal();
  } catch (err) { alert('無法讀取這張照片。請改用 JPG 或 PNG 檔。'); } finally { URL.revokeObjectURL(url); }
});
$('#matDlg').addEventListener('close', () => {
  if ($('#matDlg').returnValue !== 'ok' || !matData) return;
  const id = uid(), img = uid(); IMGS[img] = matData.d; if (!saveImgs()) flash('照片太大，瀏覽器存不下，重新整理後需要重新加入');
  commit(); P.mats = P.mats || []; P.mats.push({ id, name: $('#matName').value.trim() || '自訂材質', code: $('#matCode').value.trim(), img, w: Math.max(20, +$('#matW').value || 600), c: matData.c });
  const t = matTarget, o = t?.sel && (S[t.sel.type] || []).find(x => x.id === t.sel.id), k = 'u_' + id;
  if (o) { if (t.act === 'mat') o.mat = k; if (t.act === 'floor') o.floor = k; if (t.act === 'fin') { o.fin = o.fin || {}; o.fin[t.side] = { k, c: finOf(o, t.side).c }; } }
  matData = null; changed(); flash('已加入自訂材質');
});
function centerOn(o, type) {
  if (!o) return; let x, y;
  if (type === 'rooms') { x = o.x + o.w / 2; y = o.y + o.h / 2; } else if (o.x != null) { x = o.x; y = o.y; } else return;
  const r = cv.getBoundingClientRect(); V.x = r.width / 2 - x * V.s; V.y = r.height / 2 - y * V.s; V.userMoved = true; draw();
}

/* ============ 3D ============ */
let THREE = null; const T = { vi: -1, fine: false, tod: 'day', ev: 0, cut: false };
const TOD = { day: { name: '日間', exp: .78, bg: '#E9E7E0', ground: '#DAD6CC' }, dusk: { name: '黃昏', exp: 1.3, bg: '#A99A90', ground: '#7E756D' }, night: { name: '夜間', exp: 1.9, bg: '#161C20', ground: '#22282B' } };
let dirty3d = true;
async function init3d() {
  if (T.r || T.loading) return; T.loading = true;
  try {
    THREE = await import('three');
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const { RectAreaLightUniformsLib } = await import('three/addons/lights/RectAreaLightUniformsLib.js'); RectAreaLightUniformsLib.init();
    ({ mergeGeometries: T.mergeGeos } = await import('three/addons/utils/BufferGeometryUtils.js'));
    const host = $('#v3box');
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(r.domElement);
    T.r = r; T.scene = new THREE.Scene(); T.cam = new THREE.PerspectiveCamera(55, 1, .05, 300);
    T.ctl = new OrbitControls(T.cam, r.domElement); T.ctl.enableDamping = true; T.ctl.dampingFactor = .08; T.ctl.maxPolarAngle = Math.PI * .495; T.ctl.minDistance = .2; T.ctl.maxDistance = 70;
    T.ctl.rotateSpeed = coarse ? .55 : .8; T.ctl.zoomSpeed = coarse ? .7 : .9; T.ctl.panSpeed = coarse ? .6 : .9;
    T.ctl.addEventListener('start', () => { T.fly = null; });
    bindWalk(r.domElement);
    const pm = new THREE.PMREMGenerator(r); T.env = pm.fromScene(new RoomEnvironment(r), .04).texture;
    new ResizeObserver(size3d).observe(host); size3d();
    $('#v3msg').remove();
    build3d(); overview(true); loop();
  } catch (err) {
    console.error(err); T.loading = false; $('#v3msg').textContent = /WebGL/i.test(String(err && err.message)) ? '瀏覽器暫停了這個網站的 3D 繪圖，通常是顯示卡剛重設過。請完全關閉瀏覽器再重新開啟，平面編輯不受影響。' : '3D 預覽需要網路連線來載入繪圖元件。請確認連線後重新整理頁面，平面編輯不受影響。';
  }
}
function size3d() { if (!T.r) return; const host = $('#v3box'), w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; T.r.setSize(w, h, false); T.cam.aspect = w / h; T.cam.updateProjectionMatrix(); T.need = true; }
// draw only when something changed: the camera moved, the scene was rebuilt, a texture arrived or the user touched a control
for (const t of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'input', 'change', 'click']) document.addEventListener(t, () => { T.need = true; }, { capture: true, passive: true });
document.addEventListener('pointermove', e => { if (e.buttons) T.need = true; }, { capture: true, passive: true });
function loop(now) {
  requestAnimationFrame(loop);
  const on = !T.ptOn && mode !== 'plan' && (tab === 'plan' || tab === '3d'); if (on && !T.on) T.need = true; T.on = on;
  if (!on) return;
  if (dirty3d) build3d();
  if (T.fly) {
    const k = clamp((performance.now() - T.fly.start) / T.fly.dur, 0, 1), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    T.cam.position.lerpVectors(T.fly.p0, T.fly.p1, e); T.ctl.target.lerpVectors(T.fly.t0, T.fly.t1, e); if (k >= 1) T.fly = null; T.need = true;
  }
  if (walk.on) { stepWalk(); T.r.render(T.scene, T.cam); return; }
  // a slow heartbeat covers any change that slipped past the flags above
  if (T.ctl.update() || T.need || now - (T.drawn || 0) > 1000) { T.need = false; T.drawn = now; T.r.render(T.scene, T.cam); }
}
/* photo materials: textures load in the background and swap in when ready */
const texStore = {}, texLoads = new Set();
function loadImg(url) { return texStore[url] || (texStore[url] = new Promise((res, rej) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = rej; im.src = url; })); }
function tintCanvas(im, hex, k = 1, size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size), a = d.data, [R, G, B] = hexRgb(hex); let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += a[i] * .2126 + a[i + 1] * .7152 + a[i + 2] * .0722;
  const mean = sum / (a.length / 4) || 1;
  for (let i = 0; i < a.length; i += 4) { const v = .95 * Math.max(0, 1 + ((a[i] * .2126 + a[i + 1] * .7152 + a[i + 2] * .0722) / mean - 1) * k); a[i] = Math.min(255, R * v); a[i + 1] = Math.min(255, G * v); a[i + 2] = Math.min(255, B * v); }
  g.putImageData(d, 0, 0); return c;
}
function photoTex(url, s, tint, k, norm) {
  const key = ['t', url.length > 200 ? url.slice(-120) + url.length : url, s, tint || '', k, norm ? 1 : 0].join('|'); if (texStore[key]) return texStore[key];
  const ph = document.createElement('canvas'); ph.width = ph.height = 2; const g = ph.getContext('2d'); g.fillStyle = norm ? '#8080ff' : tint || '#bdb8ae'; g.fillRect(0, 0, 2, 2);
  const t = new THREE.Texture(ph); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / s, 1 / s); t.anisotropy = Math.min(8, T.r.capabilities.getMaxAnisotropy());
  if (!norm) t.colorSpace = THREE.SRGBColorSpace; t.userData.keep = true; t.needsUpdate = true;
  const p = loadImg(url).then(im => { t.dispose(); t.image = tint ? tintCanvas(im, tint, k) : im; t.needsUpdate = true; T.need = true; }).catch(() => { /* keep the flat colour */ }).finally(() => texLoads.delete(p));
  texLoads.add(p);
  return (texStore[key] = t);
}
function texFor(m, norm) {
  if (m.img) return norm || !IMGS[m.img] ? null : photoTex(IMGS[m.img], m.s || .6, null, 1, false);
  const d = TEXS[m.tex]; if (!d || (norm && !d.n)) return null;
  return photoTex(`tex/${m.tex}${norm ? '_n' : ''}.jpg`, m.s || d.s, !norm && m.tint ? m.c : null, m.k ?? 1, norm);
}
const surfCache = {};
function surf(m, o = {}) {
  const key = JSON.stringify([m.tex, m.img, m.tint || (!m.tex && !m.img) ? m.c : '', m.k, m.s, m.r, m.m, o]);
  if (surfCache[key]) return surfCache[key];
  const map = m.tex || m.img ? texFor(m) : null, normalMap = m.tex ? texFor(m, true) : null;
  const mt = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : m.c, map, normalMap, roughness: m.r ?? .8, metalness: m.m || 0, envMapIntensity: .45, ...o });
  if (normalMap) mt.normalScale.set(.6, .6);
  mt.userData.keep = true; return (surfCache[key] = mt);
}
// BoxGeometry with UVs in metres so photo textures keep their real-world size; uo/vo shift the front and back faces so tiles line up across wall segments
function boxM(w, h, d, uo = 0, vo = 0) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i, u = uv.getX(j), v = uv.getY(j); uv.setXY(j, f === 5 ? (1 - u) * w + uo : u * dims[f][0] + (f === 4 ? uo : 0), v * dims[f][1] + (f >= 4 || f < 2 ? vo : 0)); }
  return g;
}
function disposeTree(o) { o.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) [].concat(c.material).forEach(m => { if (m.userData.keep) return; if (m.map && !m.map.userData.keep) m.map.dispose(); m.dispose(); }); }); }
function build3d() {
  dirty3d = false; if (!T.r) return;
  const { r, scene } = T, fine = T.fine, tod = T.tod, night = tod === 'night', day = tod === 'day';
  if (T.root) { scene.remove(T.root); disposeTree(T.root); }
  const root = new THREE.Group(); T.root = root; scene.add(root);
  r.shadowMap.enabled = fine; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = fine || !day || T.ev ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; r.toneMappingExposure = TOD[tod].exp * 2 ** T.ev;
  scene.environment = fine && day ? T.env : null;
  scene.background = new THREE.Color(TOD[tod].bg);
  const b = bounds(); const c = T.c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; T.b = b;
  const P = (x, y, h = 0) => new THREE.Vector3((x - c.x) / 1000, h / 1000, (y - c.y) / 1000);
  const mats = {};
  const mat = (col, o = {}) => { const k = col + JSON.stringify(o); return mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color: col, roughness: .82, metalness: 0, envMapIntensity: .35, ...o })); };
  const shade = m => { m.castShadow = fine; m.receiveShadow = fine; return m; };
  // lights
  root.add(new THREE.HemisphereLight(day ? 0xffffff : night ? 0x8796ad : 0xf0c3a0, day ? 0xcfc6b4 : 0x2a2622, day ? (fine ? .35 : 1.1) : night ? .05 : .2));
  if (!night) {
    const sun = new THREE.DirectionalLight(day ? 0xfff1dc : 0xffa064, day ? (fine ? 2.0 : 1.4) : .9); if (day) sun.position.set(-7, 13, 9); else sun.position.set(-15, 3.5, 7); root.add(sun); T.sun = sun;
    if (fine) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const s = Math.max(b.w, b.h) / 1000 * .8; Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 50 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; }
  } else T.sun = null;
  // ground and slab
  // with all floors shown, the ground sits under the lowest floor rather than the one being edited
  const gz = T.allFloors && S.level ? (Math.min(...floorSheets().map(sh => sh.level.z || 0)) - (S.level.z || 0)) / 1000 : 0;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(TOD[tod].ground)); g.rotation.x = -Math.PI / 2; g.position.y = gz - .06; g.receiveShadow = fine; root.add(g);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w / 1000 + .4, .06, b.h / 1000 + .4), mat('#C9C5BA')); slab.position.y = gz - .03; if (!gz) root.add(shade(slab));
  // floors
  const level = (root, main) => {
  T.coveQ = [];
  const ceilM = new THREE.MeshStandardMaterial({ color: '#F4F3EF', roughness: .95, side: THREE.BackSide }), ceils = new THREE.Group(); ceils.name = 'ceilings'; if (main) T.ceils = ceils;
  const ceilH = Math.max(2400, ...S.walls.map(w => w.h)); if (main) T.ceilH = ceilH;
  if (!main) { const bb = bounds(), toV = ([x, y]) => new THREE.Vector2((x - c.x) / 1000, -(y - c.y) / 1000), sh = new THREE.Shape([[bb.x - 150, bb.y - 150], [bb.x + bb.w + 150, bb.y - 150], [bb.x + bb.w + 150, bb.y + bb.h + 150], [bb.x - 150, bb.y + bb.h + 150]].map(toV)); stairWells().forEach(q => sh.holes.push(new THREE.Path(q.map(toV)))); const sl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .15, bevelEnabled: false }), mat('#C9C5BA')); sl.rotation.x = -Math.PI / 2; sl.position.y = -.155; root.add(shade(sl)); }
  for (const rm of S.rooms) {
    let geo;
    const wells = stairWells().filter(q => q.some(([x, y]) => inRoom(rm, x, y))), toV = ([x, y]) => new THREE.Vector2((x - c.x) / 1000, -(y - c.y) / 1000);
    if (rm.pts || wells.length) { const sh = new THREE.Shape(rpts(rm).map(toV)); wells.forEach(q => sh.holes.push(new THREE.Path(q.map(toV)))); geo = new THREE.ShapeGeometry(sh); }
    else { geo = new THREE.PlaneGeometry(rm.w / 1000, rm.h / 1000); const ps = geo.attributes.position, uv = geo.attributes.uv, ox = (rm.x + rm.w / 2 - c.x) / 1000, oy = -(rm.y + rm.h / 2 - c.y) / 1000; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) + ox, ps.getY(i) + oy); }
    const f = new THREE.Mesh(geo, surf(FLOORS[rm.floor] || FLOORS.oak));
    f.rotation.x = -Math.PI / 2; if (rm.pts || wells.length) f.position.set(0, .002, 0); else f.position.copy(P(rm.x + rm.w / 2, rm.y + rm.h / 2, 2)); f.receiveShadow = fine; root.add(f);
    // ceilings face down only, so the bird's-eye view still looks in from above
    if (!T.cut) buildCeil(rm, geo, f, ceils, ceilM, P, fine);
  }
  root.add(ceils);
  // walls
  const wallM = mat('#ECEAE3', { roughness: .92 }), capM = mat('#3A3B36'), glassM = new THREE.MeshStandardMaterial({ color: '#BCD3D6', transparent: true, opacity: .22, roughness: .05, metalness: .1 }), frameM = mat('#5E6461');
  const wallMats = 'wall';
  for (const w of wallParts()) {
    const Ln = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (Ln < 1) continue;
    const ux = (w.x2 - w.x1) / Ln, uy = (w.y2 - w.y1) / Ln, rotY = -Math.atan2(uy, ux);
    const H = T.cut ? Math.min(w.h, 1200) : w.h;
    const ops = w.piece ? (w.pops || []).map(o => ({ o, g: { pos: o.pos } })).sort((a, b2) => a.g.pos - b2.g.pos) : S.openings.filter(o => o.wallId === w.id).map(o => ({ o, g: opGeom(o) })).sort((a, b2) => a.g.pos - b2.g.pos);
    const segs = []; let cur = 0;
    const add = (a, bb, y0, y1, m = wallMats, dep = w.t) => { if (bb - a < 1 || y1 - y0 < 1) return; segs.push([a, bb, y0, y1, m, dep]); };
    for (const { o, g: gg } of ops) {
      const a = gg.pos - o.w / 2, bb = gg.pos + o.w / 2; add(cur, a, 0, H);
      if (o.type === 'door') add(a, bb, o.h, H);
      else { add(a, bb, 0, Math.min(o.sill, H)); add(a, bb, o.sill + o.h, H); if (o.sill < H) { add(a, bb, o.sill, Math.min(o.sill + o.h, H), glassM, 12); add(a, bb, o.sill - 1, o.sill + 30, frameM, w.t * .9); } }
      cur = Math.max(cur, bb);
    }
    add(cur, Ln, 0, H);
    for (let [a, bb, y0, y1, m, dep] of segs) {
      if (m === wallMats) { if (a < 1) a -= w.piece && !w.ext1 ? 12 : w.t / 2; if (bb > Ln - 1) bb += w.piece && !w.ext2 ? 12 : w.t / 2; }
      const sw = (bb - a) / 1000, sh = (y1 - y0) / 1000, sd = dep / 1000, mid = (a + bb) / 2;
      const mesh = new THREE.Mesh(boxM(sw, sh, sd, a / 1000, y0 / 1000), m === wallMats ? wallM : m);
      mesh.position.copy(P(w.x1 + ux * mid, w.y1 + uy * mid, (y0 + y1) / 2)); mesh.rotation.y = rotY;
      if (m !== glassM) shade(mesh); root.add(mesh);
      // finishes and the dark cut line are separate single-material skins: the path tracer mis-assigns materials on multi-material meshes
      if (m === wallMats) for (const [sd2, sg] of [['a', 1], ['b', -1], ['cap', 0]]) {
        const g2 = sg ? new THREE.PlaneGeometry(sw, sh) : new THREE.PlaneGeometry(sw, sd), uv = g2.attributes.uv;
        if (sg) for (let i = 0; i < uv.count; i++) uv.setXY(i, (sg > 0 ? uv.getX(i) : 1 - uv.getX(i)) * sw + a / 1000, uv.getY(i) * sh + y0 / 1000);
        const skin = new THREE.Mesh(g2, sg ? faceMat(w, sd2) : capM);
        if (sg) { skin.position.z = sg * (sd / 2 + .0006); if (sg < 0) skin.rotation.y = Math.PI; } else { skin.position.y = sh / 2 + .0006; skin.rotation.x = -Math.PI / 2; }
        if (sg) shade(skin); mesh.add(skin);
      }
    }
    for (const { o, g: gg } of ops) {
      if (o.type !== 'door' || o.noLeaf) continue;
      const d = doorPts(o, gg), dx = d.Ex - d.Hx, dy = d.Ey - d.Hy, h = Math.min(o.h, H) - 10;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(o.w / 1000, h / 1000, .035), mat('#D8C3A0'));
      leaf.position.copy(P(d.Hx + dx / 2, d.Hy + dy / 2, h / 2 + 5)); leaf.rotation.y = -Math.atan2(dy, dx); root.add(shade(leaf));
    }
  }
  // items
  for (const it of S.items) { const grp = itemMesh(it, mat); grp.position.copy(P(it.x, it.y, it.z || 0)); grp.rotation.y = -it.rot * Math.PI / 180; grp.traverse(m => m.isMesh && m.material !== glassM && shade(m)); root.add(grp); }
  addLights(root, P, fine, ceilH); addCoves(root, P);
  };
  level(root, true); const coveMain = T.coveQ;
  if (T.allFloors && S.level) {
    const keep = S, z0 = S.level.z || 0;
    for (const sh of floorSheets()) { if (sh.level.name === keep.level.name) continue; const g2 = new THREE.Group(); g2.position.y = ((sh.level.z || 0) - z0) / 1000; root.add(g2); S = sh; try { level(g2, false); } finally { S = keep; } }
    T.coveQ = coveMain;
  }
  mergeStatic(root); T.need = true;
}
// a large plan is thousands of small boxes; drawing them one by one costs more than the GPU work itself,
// so static meshes that share a material are baked into one. Lights, glass and the ceilings (hidden while rendering inside) stay separate.
function mergeStatic(root) {
  if (!T.mergeGeos) return;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), keep = o => o.isLight || o.name === 'ceilings' || (o.isMesh && (Array.isArray(o.material) || o.material.transparent));
  const fixed = new Set(); root.traverse(o => { if (keep(o)) for (let p = o; p && p !== root; p = p.parent) fixed.add(p); });
  const bins = new Map();
  root.traverse(o => {
    if (!o.isMesh || fixed.has(o)) return;
    for (let p = o.parent; p && p !== root; p = p.parent) if (p.name === 'ceilings') return;
    const g = o.geometry, k = [o.material.uuid, o.castShadow, o.receiveShadow, !!g.index, Object.keys(g.attributes).sort().join()].join('|');
    if (!bins.has(k)) bins.set(k, []); bins.get(k).push(o);
  });
  // every picked mesh is baked, even one with a material of its own, because a merged parent takes its children with it
  for (const list of bins.values()) {
    const geos = list.map(o => { const g = o.geometry.clone(); g.clearGroups(); return g.applyMatrix4(o.matrixWorld.clone().premultiply(inv)); }), merged = T.mergeGeos(geos);
    geos.forEach(g => g.dispose()); if (!merged) continue;
    const m = new THREE.Mesh(merged, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; root.add(m);
    for (const o of list) { o.geometry.dispose(); o.removeFromParent(); }
  }
}
function floorSheets() { const seen = new Set(); return P.sheets.filter(sh => sh.level && !seen.has(sh.level.name) && seen.add(sh.level.name)); }
function updFloorsChk() { const n = floorSheets().length; $('#floorsLbl').hidden = n < 2; if (n < 2 && T.allFloors) { T.allFloors = false; $('#floorsChk').checked = false; dirty3d = true; } }
function itemMesh(it, mat) {
  const grp = new THREE.Group(), W = it.w / 1000, D = it.d / 1000, H = it.h / 1000, mc = MATS[it.mat]?.c || '#ccc', body = surf(MATS[it.mat] || { c: mc });
  const dark = mix(mc, '#000000', .35), light = mix(mc, '#ffffff', .25);
  const B = (w, h, d, col, x = 0, y = 0, z = 0, o) => { const m = new THREE.Mesh(boxM(Math.max(w, .001), Math.max(h, .001), Math.max(d, .001)), col === mc ? body : typeof col === 'string' ? mat(col, o) : col); m.position.set(x, y + h / 2, z); grp.add(m); return m; };
  const Cy = (r, h, col, x = 0, y = 0, z = 0, sx = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat(col)); m.position.set(x, y + h / 2, z); m.scale.set(sx, 1, sz); grp.add(m); return m; };
  const legs = (h, inset, col, s = .04) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(s, h, s, col, sx * (W / 2 - inset), 0, sz * (D / 2 - inset)); };
  switch (it.kind) {
    case 'bed': {
      legs(.1, .1, dark, .05); B(W, .2, D, mc, 0, .1); B(W - .06, .22, D - .1, '#F3F1EC', 0, .3, .03);
      B(W - .02, .06, D * .6, '#B6C0AB', 0, .5, D * .19); B(W - .02, .075, .3, '#8C6F55', 0, .5, D / 2 - .2);
      B(W + .04, 1.05, .08, mc, 0, 0, -D / 2 + .04); B(W - .2, .45, .02, light, 0, .5, -D / 2 + .09);
      for (const s of [-1, 1]) { B(W * .38, .13, .34, '#FAFAF7', s * W * .22, .52, -D / 2 + .32); B(W * .3, .12, .1, '#D9CDB8', s * W * .2, .62, -D / 2 + .2); }
      break;
    }
    case 'sofa': case 'armchair': {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) Cy(.022, .1, '#6B4F37', sx * (W / 2 - .1), 0, sz * (D / 2 - .1));
      B(W, .2, D, mc, 0, .1); B(W, .5, .16, mc, 0, .3, -D / 2 + .08);
      for (const s of [-1, 1]) B(.15, .34, D, mc, s * (W / 2 - .075), .3);
      const n = it.kind === 'armchair' ? 1 : Math.max(2, Math.round((W - .3) / .7)), cw = (W - .3) / n;
      for (let i = 0; i < n; i++) { const x = -W / 2 + .15 + cw * (i + .5); B(cw - .015, .14, D - .28, light, x, .3, .1); B(cw - .03, .36, .16, light, x, .44, -D / 2 + .24); }
      if (it.kind === 'sofa') { B(.38, .34, .1, '#B6A38A', -W / 2 + .42, .44, -D / 2 + .36); B(.36, .32, .1, '#8E9A80', W / 2 - .42, .44, -D / 2 + .36); }
      break;
    }
    case 'coffee': case 'table': case 'desk': B(W, .035, D, mc, 0, H - .035); legs(H - .035, .07, dark, .045);
      if (it.kind === 'desk') { B(.42, .16, D - .08, mc, W / 2 - .28, H - .2, 0); B(.12, .012, .012, '#7a7a74', W / 2 - .28, H - .13, D / 2 - .03); }
      if (it.kind === 'table') { B(W - .2, .06, .03, dark, 0, H - .1, D / 2 - .1); B(W - .2, .06, .03, dark, 0, H - .1, -D / 2 + .1); }
      break;
    case 'chair':
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) Cy(.016, .44, dark, sx * (W / 2 - .04), 0, sz * (D / 2 - .04));
      B(W, .035, D, mc, 0, .44); for (const sx of [-1, 1]) B(.028, .4, .028, dark, sx * (W / 2 - .04), .47, -D / 2 + .03); B(W - .04, .17, .025, mc, 0, .68, -D / 2 + .03); break;
    case 'bench': B(W, .05, D, mc, 0, H - .05); for (const s of [-1, 1]) B(.04, H - .05, D - .04, mc, s * (W / 2 - .15)); break;
    case 'counter': B(W, .1, D - .08, '#3a3a36', 0, 0, -.03); B(W, H - .14, D - .02, mc, 0, .1, -.01); B(W, .04, D, '#E6E3DC', 0, H - .04); B(Math.min(.56, W * .3), .006, D * .6, '#8F9696', -W / 2 + W * .12 + Math.min(.56, W * .3) / 2, H, 0); B(.6, .006, D * .7, '#1d1d1d', W * .17, H, 0); { const sx = -W / 2 + W * .12 + Math.min(.56, W * .3) / 2; Cy(.014, .3, '#B9BDBD', sx, H, -D / 2 + .1); B(.022, .022, .17, '#B9BDBD', sx, H + .28, -D / 2 + .18); }
      for (let x = -W / 2 + .6; x < W / 2; x += .6) B(.004, H - .2, .004, '#bdbab2', x, .12, D / 2 - .02); break;
    case 'upper': cabMesh(it, B, mc, dark); break;
    case 'island': B(W - .1, H - .04, D - .24, it.mat === 'stone' ? '#ECEAE4' : mc, 0, 0, 0); B(W, .04, D, '#E6E3DC', 0, H - .04); for (const s of [-1, 1]) B(.04, H - .04, D, '#E6E3DC', s * (W / 2 - .02)); break;
    case 'fridge': B(W, H, D, mc, 0, 0, 0, { metalness: .5, roughness: .35 }); B(.006, H - .1, .006, '#888', 0, .05, D / 2); break;
    case 'shelf': for (const s of [-1, 1]) B(.025, H, D, mc, s * (W / 2 - .0125)); B(W, H, .012, dark, 0, 0, -D / 2 + .006); for (let i = 0; i <= 5; i++) B(W - .05, .025, D - .015, mc, 0, i * (H - .025) / 5, .007);
      for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) B(.03 + (k % 2) * .01, .2 + ((i + k) % 3) * .04, D * .7, ['#7d6a52', '#b7a58a', '#4f5a52', '#c9c2b4'][(i + k) % 4], -W / 2 + .15 + k * .05 + i * .07, i * (H - .025) / 5 + .025, 0); break;
    case 'wardrobe': case 'cabinet': case 'tvstand': case 'nightstand':
      cabMesh(it, B, mc, dark); if (it.kind === 'tvstand') B(Math.min(1.6, W * .8), .9, .04, '#151515', 0, .9, -D / 2 + .06); break;
    case 'vanity': B(W, H - .05, D, mc); B(W, .05, D, '#F4F4F1', 0, H - .05); B(W * .5, .01, D * .5, '#d9dcdc', 0, H, .02); B(.03, .25, .03, '#bfc3c3', 0, H, -D / 2 + .06); B(W * .6, .7, .02, '#cfd8d8', 0, H + .25, -D / 2 + .01, { metalness: .6, roughness: .1 }); break;
    case 'toilet': Cy(.17, .38, '#F4F4F1', 0, 0, .05, 1, 1.3); B(W * .9, .4, .18, '#F4F4F1', 0, .32, -D / 2 + .09); break;
    case 'bathtub': B(W, H, D, '#F4F4F1'); B(W - .14, .006, D - .14, '#d5e0e2', 0, H, 0); break;
    case 'shower': B(W, .04, D, '#e9e8e4'); { const gm = new THREE.MeshStandardMaterial({ color: '#cfe0e0', transparent: true, opacity: .25, roughness: .05 }); B(W, 1.95, .01, gm, 0, .04, D / 2 - .005); B(.01, 1.95, D, gm, W / 2 - .005, .04, 0); } Cy(.1, .01, '#c0c4c4', 0, 2.05, -D / 2 + .15); break;
    case 'rug': B(W, .012, D, mc); break;
    case 'stair': {
      const sg = stairGeo(it), r = sg.rise / 1000, td = sg.tread / 1000;
      if (!sg.u) { for (let i = 0; i < sg.n; i++) { B(W, .04, td + .02, mc, 0, (i + 1) * r - .04, D / 2 - td * (i + .5)); B(W - .02, (i + 1) * r - .04, td, '#D9D6CE', 0, 0, D / 2 - td * (i + .5)); } break; }
      const hw = W / 2, ld = sg.land / 1000;
      for (let i = 0; i < sg.n1; i++) { B(hw - .02, .04, td + .02, mc, -hw / 2, (i + 1) * r - .04, D / 2 - td * (i + .5)); B(hw - .04, (i + 1) * r - .04, td, '#D9D6CE', -hw / 2, 0, D / 2 - td * (i + .5)); }
      B(W, .06, ld, mc, 0, (sg.n1 + 1) * r - .06, -D / 2 + ld / 2); B(W - .02, (sg.n1 + 1) * r - .06, ld, '#D9D6CE', 0, 0, -D / 2 + ld / 2);
      for (let i = 0; i < sg.n - sg.n1 - 1; i++) { B(hw - .02, .04, td + .02, mc, hw / 2, (sg.n1 + 2 + i) * r - .04, -D / 2 + ld + td * (i + .5)); B(hw - .04, (sg.n1 + 2 + i) * r - .04, td, '#D9D6CE', hw / 2, 0, -D / 2 + ld + td * (i + .5)); }
      break;
    }
    case 'plant': Cy(W * .28, .42, '#d9d5cc'); { const fol = mat(mc); for (const [x, y, z, s] of [[0, .95, 0, .3], [.1, 1.2, .05, .24], [-.08, 1.3, -.05, .2]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s * W / .45, 1), fol); m.position.set(x, y * H / 1.4, z); grp.add(m); } } break;
    default: B(W, H, D, mc);
  }
  return grp;
}
const V3 = (x, y, h) => new THREE.Vector3((x - T.c.x) / 1000, h / 1000, (y - T.c.y) / 1000);
function flyTo(pos, tgt, instant) {
  if (!T.r) return;
  if (instant || reduced) { T.cam.position.copy(pos); T.ctl.target.copy(tgt); T.fly = null; return; }
  T.fly = { p0: T.cam.position.clone(), t0: T.ctl.target.clone(), p1: pos, t1: tgt, start: performance.now(), dur: 850 };
}
function setCard(t, s) { $('#viewCard').innerHTML = `<b>${esc(t)}</b><span>${esc(s)}</span>`; }
function updCount() { $('#viewCount').textContent = T.vi >= 0 ? `視角 ${String(T.vi + 1).padStart(2, '0')} / ${String(S.views.length).padStart(2, '0')}` : `${S.views.length} 個已儲存視角`; }
function overview(instant) {
  if (!T.r) return; stopWalk(true); show3dBoard(null); if (dirty3d) build3d();
  const b = T.b, s = Math.max(b.w, b.h) / 1000; T.vi = -1;
  const dir = new THREE.Vector3(-.32, 1, .8).normalize(), fov = T.cam.fov * Math.PI / 180;
  const dist = (s * .62) / Math.tan(fov / 2) / Math.min(1, T.cam.aspect || 1);
  flyTo(dir.multiplyScalar(dist), new THREE.Vector3(0, 0, 0), instant);
  setCard(`${S.no} 全屋鳥瞰`, coarse ? '單指旋轉，雙指縮放或平移' : '拖曳旋轉，滾輪縮放，右鍵平移'); updCount(); markChip(''); if (mode === '3d') renderInspector();
}
function setTod(t) { if (!TOD[t] || T.tod === t) return; T.tod = t; $$('[data-light]').forEach(b => b.setAttribute('aria-pressed', b.dataset.light === t)); dirty3d = true; if (mode === '3d') renderInspector(); }
const vTod = v => v.tod || (v.night ? 'night' : 'day');
function goView(i) {
  if (!S.views.length || !T.r) return; stopWalk(true); show3dBoard(null); if (dirty3d) build3d();
  T.vi = ((i % S.views.length) + S.views.length) % S.views.length; const v = S.views[T.vi];
  if (vTod(v) !== T.tod) { setTod(vTod(v)); build3d(); }
  flyTo(V3(...v.eye), V3(...v.look)); setCard(v.name, v.sub || ''); updCount(); markChip(''); if (mode === '3d') renderInspector();
}
function goRoom(id) {
  const r = S.rooms.find(x => x.id === id); if (!r || !T.r) return; stopWalk(true); if (dirty3d) build3d(); show3dBoard(r);
  T.vi = -1; const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  flyTo(V3(r.x + r.w * .1, r.y + r.h * .92, 1650), V3(cx + r.w * .1, cy - r.h * .1, 800));
  setCard(r.name, `${roomArea(r).toFixed(1)} m²，${FLOORS[r.floor]?.name || ''}`); updCount(); markChip(id); if (mode === '3d') renderInspector();
}
function renderRoomChips() { $('#roomChips').innerHTML = `<button data-room="" aria-pressed="false">全屋</button>` + S.rooms.map(r => `<button data-room="${r.id}" aria-pressed="false">${esc(r.name)}</button>`).join(''); }
function markChip(id) { $$('#roomChips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.room === id && (id !== '' || T.vi < 0))); }
let toastT; function flash(msg) { const t = $('#toast3d'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800); if (mode !== '3d') { showHint(msg); setTimeout(() => { if ($('#hint').textContent === msg) $('#hint').textContent = HINTS[tool] || ''; }, 2000); } }
function renderShot() {
  if (!T.r) return null; if (dirty3d) build3d(); T.ctl.update(); T.r.render(T.scene, T.cam); return T.r.domElement.toDataURL('image/png');
}
function download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }

/* ============ system cabinets ============ */
// Each cabinet splits into columns; a column is hanging space, shelves, drawers or open cubbies, behind doors or not.
// Sizes follow common Taiwanese system-board practice: 18 mm carcass and shelves, 8 mm back, 4' x 8' boards.
const CAB_KINDS = ['wardrobe', 'cabinet', 'upper', 'counter', 'tvstand', 'nightstand', 'shelf'];
const COL_T = { hang: '吊衣', shelf: '層板', drawer: '抽屜', open: '開放格' }, DOOR_T = { none: '無門', single: '單開門', double: '對開門', slide: '滑門' };
const BT = 18, BACK = 8, SHEET = 1220 * 2440 / 1e6;
function defCab(it) {
  const n = it.kind === 'nightstand' ? 1 : Math.max(1, Math.round(it.w / (it.kind === 'shelf' ? 800 : 600)));
  const pick = i => ({ wardrobe: i % 2 ? { type: 'shelf', n: 5, door: 'single' } : { type: 'hang', n: 0, door: 'single' }, cabinet: { type: 'shelf', n: 2, door: 'single' }, upper: { type: 'shelf', n: 1, door: 'single' },
    counter: i % 2 ? { type: 'shelf', n: 1, door: 'single' } : { type: 'drawer', n: 3, door: 'none' }, tvstand: i % 2 ? { type: 'open', n: 1, door: 'none' } : { type: 'drawer', n: 2, door: 'none' },
    nightstand: { type: 'drawer', n: 2, door: 'none' }, shelf: { type: 'open', n: 4, door: 'none' } }[it.kind] || { type: 'shelf', n: 2, door: 'single' });
  return { plinth: ['wardrobe', 'cabinet', 'counter', 'tvstand'].includes(it.kind) ? 80 : 0, board: it.mat, cols: Array.from({ length: n }, (_, i) => ({ ...pick(i) })) };
}
const cabOf = it => it.cab || defCab(it);
function cabLayout(it) {
  const c = cabOf(it), W = it.w, D = it.d, H = it.h, top = it.kind === 'counter' ? 40 : 0, pl = c.plinth || 0;
  const z0 = pl + BT, z1 = H - top - BT, n = c.cols.length, inner = W - 2 * BT - (n - 1) * BT;
  const fixed = c.cols.reduce((a, q) => a + (q.w || 0), 0), free = c.cols.filter(q => !q.w).length, k = fixed > inner || !free ? inner / Math.max(1, fixed) : 1;
  let x = BT; const cols = c.cols.map(q => { const w = q.w ? q.w * k : (inner - fixed * k) / free, x0 = x; x += w + BT; return { ...q, x0, x1: x0 + w, w }; });
  for (const q of cols) {
    const h = z1 - z0; q.shelves = []; q.drawers = []; q.rod = null;
    if (q.type === 'drawer') { const dh = h / Math.max(1, q.n); for (let i = 0; i < q.n; i++) q.drawers.push([z0 + i * dh, z0 + (i + 1) * dh]); }
    else if (q.type === 'hang') {
      const hat = z1 - Math.min(380, h * .2), dz = Math.min(q.n || 0, 4) * 200; q.shelves.push(hat); q.rod = hat - 60;
      for (let i = 0; i < Math.min(q.n || 0, 4); i++) q.drawers.push([z0 + i * 200, z0 + (i + 1) * 200]); if (dz) q.shelves.push(z0 + dz);
    } else for (let i = 1; i <= (q.n || 0); i++) q.shelves.push(z0 + h * i / ((q.n || 0) + 1));
  }
  return { W, D, H, top, pl, z0, z1, cols, board: c.board };
}
// g: 2D context, X(u)/Y(z): cabinet-local mm to canvas, s: px per mm, inside: draw with doors removed
function drawCab(g, it, X, Y, s, inside, dims) { g.save(); try { drawCabBody(g, it, X, Y, s, inside, dims); } finally { g.restore(); } }
function drawCabBody(g, it, X, Y, s, inside, dims) {
  const L = cabLayout(it), mc = MATS[L.board]?.c || MATS[it.mat]?.c || '#D9BC90', ln = mix(mc, '#2A2A27', .55), face = mix(mc, '#FFFFFF', .3), lw = Math.max(.6, s * 1.2);
  const R = (u0, z0, u1, z1, fill, stroke = ln) => { const x = X(u0), y = Y(z1), w = X(u1) - x, h = Y(z0) - y; if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.strokeRect(x, y, w, h); } };
  const Ln = (u0, z0, u1, z1, c = ln, w = lw) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(X(u0), Y(z0)); g.lineTo(X(u1), Y(z1)); g.stroke(); };
  if (L.pl) R(0, 0, L.W, L.pl, '#3A3A36', null);
  R(0, L.pl, L.W, L.H - L.top, inside ? mix(mc, '#FFFFFF', .55) : face);
  if (L.top) R(-10, L.H - L.top, L.W + 10, L.H, '#E4E1DA');
  for (const q of L.cols) {
    if (inside) {
      R(q.x0, L.z0, q.x1, L.z1, mix(mc, '#FFFFFF', .72));
      q.shelves.forEach(z => R(q.x0, z - BT / 2, q.x1, z + BT / 2, face));
      if (q.rod) { Ln(q.x0 + 20, q.rod, q.x1 - 20, q.rod, '#7A7D7C', Math.max(1.4, s * 25)); }
      q.drawers.forEach(([a, b]) => { R(q.x0 + 2, a + 2, q.x1 - 2, b - 2, face); Ln((q.x0 + q.x1) / 2 - Math.min(80, q.w * .2), (a + b) / 2, (q.x0 + q.x1) / 2 + Math.min(80, q.w * .2), (a + b) / 2, '#6D6A63', Math.max(1, s * 12)); });
      if (dims && q.type !== 'drawer') q.shelves.forEach(z => txt(`${fmt(z)}`, (X(q.x0) + X(q.x1)) / 2, Y(z) - 8, clamp(s * 70, 8, 12), { color: COL.muted }));
    } else {
      const fz0 = q.type === 'hang' && q.drawers.length && q.door === 'none' ? L.z0 : L.z0;
      if (q.type === 'drawer' || (q.door === 'none' && q.drawers.length)) q.drawers.forEach(([a, b]) => { R(q.x0 + 2, a + 2, q.x1 - 2, b - 2, face); Ln((q.x0 + q.x1) / 2 - Math.min(80, q.w * .2), b - 60, (q.x0 + q.x1) / 2 + Math.min(80, q.w * .2), b - 60, '#6D6A63', Math.max(1, s * 12)); });
      if (q.door === 'none' && q.type !== 'drawer') { R(q.x0, fz0, q.x1, L.z1, mix(mc, '#2A2A27', .25)); q.shelves.forEach(z => R(q.x0, z - BT / 2, q.x1, z + BT / 2, face)); if (q.rod) Ln(q.x0 + 20, q.rod, q.x1 - 20, q.rod, '#9A9D9C', Math.max(1.4, s * 25)); continue; }
      if (q.type === 'drawer') continue;
      const leaves = q.door === 'double' ? 2 : 1, lw2 = q.w / leaves;
      for (let i = 0; i < leaves; i++) {
        const u0 = q.x0 + i * lw2, u1 = u0 + lw2; R(u0 + 2, L.z0 - BT + 2, u1 - 2, L.z1 + BT - 2, face);
        const hu = q.door === 'slide' ? (i ? u0 + 40 : u1 - 40) : leaves === 2 ? (i ? u0 + 40 : u1 - 40) : (L.cols.indexOf(q) % 2 ? u0 + 40 : u1 - 40), hz = it.kind === 'upper' ? L.z0 + 120 : Math.min(L.z1 - 100, 1050);
        Ln(hu, hz - Math.min(150, (L.z1 - L.z0) * .2), hu, hz + Math.min(150, (L.z1 - L.z0) * .2), '#6D6A63', Math.max(1, s * 12));
        if (q.door !== 'slide' && inside === false && dims) { g.setLineDash([4, 4]); const hinge = leaves === 2 ? (i ? u1 : u0) : (L.cols.indexOf(q) % 2 ? u1 : u0), far = hinge === u0 ? u1 : u0; Ln(far, L.z0, hinge, (L.z0 + L.z1) / 2, '#A9A69C', lw); Ln(hinge, (L.z0 + L.z1) / 2, far, L.z1, '#A9A69C', lw); g.setLineDash([]); }
      }
    }
  }
  if (dims) {
    const fs = clamp(s * 80, 9, 14), yb = Y(0) + fs * 1.6, xl = X(0) - fs * 1.6, dl = (x1, y1, x2, y2, t) => { g.strokeStyle = '#4B4C45'; g.lineWidth = 1; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); for (const [x, y] of [[x1, y1], [x2, y2]]) { g.beginPath(); g.moveTo(x - 4, y + 4); g.lineTo(x + 4, y - 4); g.stroke(); } g.fillStyle = '#23241F'; g.font = `500 ${fs}px Archivo, "Noto Sans TC", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom'; if (y1 === y2) g.fillText(t, (x1 + x2) / 2, y1 - 3); else { g.save(); g.translate(x1 - 3, (y1 + y2) / 2); g.rotate(-Math.PI / 2); g.fillText(t, 0, 0); g.restore(); } };
    L.cols.forEach(q => dl(X(q.x0), yb, X(q.x1), yb, fmt(q.w)));
    dl(X(0), yb + fs * 1.8, X(L.W), yb + fs * 1.8, fmt(L.W)); dl(xl, Y(0), xl, Y(L.H), fmt(L.H));
    if (inside) L.cols.forEach(q => { if (q.rod) txt(`吊衣桿 H${fmt(q.rod)}`, (X(q.x0) + X(q.x1)) / 2, Y(q.rod) + fs * 1.1, fs * .9, { color: '#4B4C45', halo: true }); });
  }
}
function cabCut(it) {
  const L = cabLayout(it), rows = [], hw = { hinge: 0, slide: 0, rod: 0 }, add = (part, n, a, b, th) => { if (n > 0 && a > 0 && b > 0) rows.push({ part, n, a: Math.round(a), b: Math.round(b), th }); };
  const ch = L.H - L.top - L.pl, d = L.D - BACK;
  add('側板', 2, ch, d, BT); add('頂板／底板', 2, L.W - 2 * BT, d, BT); add('中隔板', L.cols.length - 1, ch - 2 * BT, d, BT); add('背板', 1, L.W, ch, BACK);
  if (L.pl) add('踢腳板', 1, L.W, L.pl, BT);
  for (const [i, q] of L.cols.entries()) {
    const tag = `第 ${i + 1} 欄`;
    add(`${tag} 層板`, q.shelves.length, q.w, d - 20, BT);
    if (q.drawers.length) { const dh = q.drawers[0][1] - q.drawers[0][0]; add(`${tag} 抽屜面板`, q.drawers.length, q.w - 4, dh - 4, BT); add(`${tag} 抽屜側板`, q.drawers.length * 2, d - 60, dh - 60, 15); add(`${tag} 抽屜前後板`, q.drawers.length * 2, q.w - 56, dh - 75, 15); add(`${tag} 抽屜底板`, q.drawers.length, q.w - 56, d - 60, BACK); hw.slide += q.drawers.length; }
    if (q.rod) hw.rod++;
    if (q.door !== 'none' && q.type !== 'drawer') { const leaves = q.door === 'double' ? 2 : 1, dh = L.z1 - L.z0 + 2 * BT - 4; add(`${tag} 門片`, leaves, q.w / leaves - 4, dh, BT); if (q.door !== 'slide') hw.hinge += leaves * (dh > 1800 ? 4 : dh > 1200 ? 3 : 2); }
  }
  const area = th => rows.filter(r => r.th === th).reduce((a, r) => a + r.n * r.a * r.b / 1e6, 0);
  const a18 = area(BT), a15 = area(15), a8 = area(BACK);
  return { rows, hw, a18, a15, a8, sheets: { 18: Math.ceil(a18 * 1.15 / SHEET), 15: Math.ceil(a15 * 1.15 / SHEET), 8: Math.ceil(a8 * 1.15 / SHEET) } };
}
const cabSummary = it => cabOf(it).cols.map(q => q.type === 'hang' ? '吊衣' : q.type === 'drawer' ? `${q.n} 抽` : q.type === 'shelf' ? `${q.n} 層板` : '開放格').join('、');
function cabInsp(o) {
  const c = cabCut(o);
  return `<div class="sec"><h3>櫃體內部</h3><div class="kv"><span>${cabOf(o).cols.length} 欄</span><b>${esc(cabSummary(o))}</b></div><div class="kv"><span>板材用量</span><b>18 mm ${c.a18.toFixed(1)} m²，約 ${c.sheets[18]} 片</b></div>
    <button class="btn wide" data-act="cabEdit" style="margin-top:8px">編輯櫃體內部與尺寸圖</button>${o.cab ? '' : '<p class="note">目前是依寬度自動配置，編輯後會固定下來。</p>'}</div>`;
}
/* cabinet editor dialog */
let cabId = null;
function openCab(id) { const it = S.items.find(x => x.id === id); if (!it) return; cabId = id; commit(); if (!it.cab) it.cab = clone(defCab(it)); renderCabDlg(); $('#cabDlg').showModal(); }
function renderCabDlg() {
  const it = S.items.find(x => x.id === cabId); if (!it) return; const c = it.cab, cut = cabCut(it), ro = readOnly();
  const boards = Object.entries(MATS).filter(([, m]) => m.g === 'board' || m.custom || ['white', 'oak', 'walnut'].includes(Object.keys(MATS).find(k => MATS[k] === m)));
  $('#cabBody').innerHTML = `<div class="dlg-in"><div class="cab-h"><h2>${esc(it.code)} ${esc(it.name)}</h2><span>${fmt(it.w)} × ${fmt(it.d)} × ${fmt(it.h)} mm</span></div>
    <div class="cab-views"><figure><canvas id="cabFront"></canvas><figcaption>正立面（門片關閉）</figcaption></figure><figure><canvas id="cabInner"></canvas><figcaption>內部配置（門片移除）</figcaption></figure></div>
    <div class="cab-ctl"><div class="f"><label>欄數</label><div class="stepper"><button data-cab="cols-">−</button><b>${c.cols.length}</b><button data-cab="cols+">＋</button></div></div>
      <div class="f"><label>踢腳高度</label><div class="unit"><input type="number" data-cabf="plinth" value="${c.plinth}" step="10"><em>mm</em></div></div>
      <div class="f"><label>箱體板材</label><select data-cabf="board">${boards.map(([k, m]) => `<option value="${k}" ${c.board === k ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div></div>
    <div class="cab-cols">${c.cols.map((q, i) => `<div class="cab-col"><b>第 ${i + 1} 欄</b>
      <div class="f"><label>用途</label><select data-cabc="${i}" data-k="type">${Object.entries(COL_T).map(([k, l]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="f"><label>${q.type === 'drawer' ? '抽屜數' : q.type === 'hang' ? '下方抽屜' : '層板數'}</label><input type="number" min="0" max="${q.type === 'hang' ? 4 : 8}" data-cabc="${i}" data-k="n" value="${q.n || 0}"></div>
      ${q.type === 'drawer' ? '' : `<div class="f"><label>門片</label><select data-cabc="${i}" data-k="door">${Object.entries(DOOR_T).map(([k, l]) => `<option value="${k}" ${q.door === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`}
      <div class="f"><label>寬度（空白為平均）</label><div class="unit"><input type="number" data-cabc="${i}" data-k="w" value="${q.w || ''}" placeholder="${fmt(cabLayout(it).cols[i].w)}" step="10"><em>mm</em></div></div></div>`).join('')}</div>
    <h3>板材用量</h3><div class="cab-sum"><span>18 mm 板 <b>${cut.a18.toFixed(2)} m²</b>，約 ${cut.sheets[18]} 片 4×8 尺</span>${cut.a15 ? `<span>15 mm 抽屜板 <b>${cut.a15.toFixed(2)} m²</b>，約 ${cut.sheets[15]} 片</span>` : ''}<span>8 mm 背板 <b>${cut.a8.toFixed(2)} m²</b>，約 ${cut.sheets[8]} 片</span><span>鉸鍊 ${cut.hw.hinge} 個，滑軌 ${cut.hw.slide} 組，吊衣桿 ${cut.hw.rod} 支</span></div>
    <p class="note">片數含 15% 損耗估算，實際以板材廠排板為準。完整裁切清單會列在出圖套組的「系統櫃詳圖」頁。</p>
    <div class="row-btns" style="justify-content:space-between"><button class="btn btn-ghost" data-cab="reset">改回自動配置</button><button class="btn btn-primary" data-cab="done">完成</button></div></div>`;
  if (ro) $$('#cabBody input, #cabBody select, #cabBody [data-cab="cols-"], #cabBody [data-cab="cols+"], #cabBody [data-cab="reset"]').forEach(el => { el.disabled = true; });
  requestAnimationFrame(() => { for (const [id, inside] of [['#cabFront', false], ['#cabInner', true]]) { const cv2 = $(id); if (!cv2) continue; const r = cv2.getBoundingClientRect(); paintCab(cv2, it, inside, r.width, r.height); } });
}
function paintCab(canvas, it, inside, w, h) {
  const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const s = Math.min((w - 70) / it.w, (h - 70) / it.h), ox = (w - it.w * s) / 2 + 14, oy = (h - it.h * s) / 2 - 18;
  const keep = C; C = g; drawCab(g, it, u => ox + u * s, z => oy + (it.h - z) * s, s, inside, true); C = keep;
}
$('#cabDlg').addEventListener('click', e => {
  const b = e.target.closest('[data-cab]'); if (!b) { if (e.target === $('#cabDlg')) $('#cabDlg').close(); return; }
  const it = S.items.find(x => x.id === cabId); if (!it) return; const k = b.dataset.cab;
  if (k === 'done') { $('#cabDlg').close(); return; }
  if (k === 'reset') it.cab = clone(defCab(it));
  if (k === 'cols+' && it.cab.cols.length < 8) it.cab.cols.push({ ...it.cab.cols[it.cab.cols.length - 1], w: 0 });
  if (k === 'cols-' && it.cab.cols.length > 1) it.cab.cols.pop();
  changed({ keepInsp: true }); renderCabDlg();
});
$('#cabDlg').addEventListener('change', e => {
  const t = e.target, it = S.items.find(x => x.id === cabId); if (!it) return;
  if (t.dataset.cabf === 'plinth') it.cab.plinth = clamp(+t.value || 0, 0, 200);
  if (t.dataset.cabf === 'board') it.cab.board = t.value;
  if (t.dataset.cabc != null) { const q = it.cab.cols[+t.dataset.cabc], f = t.dataset.k; if (f === 'type') { q.type = t.value; if (t.value === 'drawer') q.door = 'none'; q.n = { hang: 0, shelf: 3, drawer: 3, open: 3 }[t.value]; } else if (f === 'door') q.door = t.value; else if (f === 'n') q.n = clamp(Math.round(+t.value || 0), 0, q.type === 'hang' ? 4 : 8); else if (f === 'w') q.w = +t.value > 0 ? +t.value : 0; }
  changed({ keepInsp: true }); renderCabDlg();
});
$('#cabDlg').addEventListener('close', () => { cabId = null; renderInspector(); });
// 3D fronts follow the cabinet layout: door and drawer gaps, handles, and open cubbies
function cabMesh(it, B, mc, dark) {
  const Lc = cabLayout(it), W = it.w / 1000, D = it.d / 1000, gap = '#9a978f', hd = '#8a877f', X = u => -W / 2 + u / 1000, Z = z => z / 1000;
  if (Lc.pl) B(W, Lc.pl / 1000, D - .04, dark, 0, 0, -.02);
  B(W, (Lc.H - Lc.top - Lc.pl) / 1000, D, mc, 0, Lc.pl / 1000);
  const f = D / 2;
  for (const q of Lc.cols) {
    if (q !== Lc.cols[0]) B(.004, Z(Lc.z1 - Lc.z0), .004, gap, X(q.x0 - BT / 2), Z(Lc.z0), f);
    if (q.door === 'none' && q.type !== 'drawer') { B(q.w / 1000, Z(Lc.z1 - Lc.z0), .006, '#2F2E2B', X((q.x0 + q.x1) / 2), Z(Lc.z0), f - .01); q.shelves.forEach(z => B(q.w / 1000, BT / 1000, .03, mc, X((q.x0 + q.x1) / 2), Z(z - BT / 2), f - .01)); }
    q.drawers.forEach(([a, b]) => { if (q.door !== 'none' && q.type !== 'drawer') return; B(q.w / 1000, .004, .004, gap, X((q.x0 + q.x1) / 2), Z(b), f); B(Math.min(.16, q.w / 1000 * .4), .012, .02, hd, X((q.x0 + q.x1) / 2), Z(b - 60), f + .01); });
    if (q.door !== 'none' && q.type !== 'drawer') { const n = q.door === 'double' ? 2 : 1; for (let i = 1; i < n; i++) B(.004, Z(Lc.z1 - Lc.z0), .004, gap, X(q.x0 + q.w * i / n), Z(Lc.z0), f); for (let i = 0; i < n; i++) { const u = q.x0 + q.w * (i + (n === 2 ? (i ? .1 : .9) : (Lc.cols.indexOf(q) % 2 ? .1 : .9))) / n, hh = Math.min(.3, Z(Lc.z1 - Lc.z0) * .3), hz = it.kind === 'upper' ? Z(Lc.z0) + .05 : Math.min(Z(Lc.z1) - hh - .05, 1.05 - hh / 2); B(.012, hh, .02, hd, X(u), hz, f + .01); } }
  }
}

/* ============ CAD interchange (DXF) ============ */
// Export follows common AIA-style layer names so the drawing drops straight into an office's CAD standards.
const DXF_LAYERS = [['A-WALL', 7], ['A-DOOR', 3], ['A-GLAZ', 4], ['A-AREA', 8], ['A-AREA-IDEN', 2], ['A-FURN', 6], ['A-CASE', 30], ['A-STRS', 7], ['A-CLNG', 8], ['E-LITE', 2], ['E-POWR', 1], ['E-CIRC', 30], ['P-PIPE', 5], ['A-ANNO-DIMS', 140], ['A-ANNO-TEXT', 7], ['A-ANNO-NOTE', 1]];
function exportDxf() {
  const d = new DxfWriter(); DXF_LAYERS.forEach(([n, c]) => d.layer(n, c));
  const wrap = v => ((v % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  for (const w of S.walls) {
    const t = w.t / 2;
    if (w.arc) { const a = offsetPts(w, t), b = offsetPts(w, -t); d.poly('A-WALL', a); d.poly('A-WALL', b); d.line('A-WALL', a[0][0], a[0][1], b[0][0], b[0][1]); d.line('A-WALL', a.at(-1)[0], a.at(-1)[1], b.at(-1)[0], b.at(-1)[1]); continue; }
    const Ln = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (Ln < 1) continue;
    const ux = (w.x2 - w.x1) / Ln, uy = (w.y2 - w.y1) / Ln, nx = -uy, ny = ux, P2 = (s, k) => [w.x1 + ux * s + nx * k, w.y1 + uy * s + ny * k];
    const cuts = S.openings.filter(o => o.wallId === w.id).map(o => { const g = opGeom(o); return g ? [g.pos - o.w / 2, g.pos + o.w / 2] : null; }).filter(Boolean).sort((p, q) => p[0] - q[0]);
    let s0 = 0; const spans = []; for (const [a, b] of cuts) { if (a > s0) spans.push([s0, a]); s0 = Math.max(s0, b); } if (s0 < Ln) spans.push([s0, Ln]);
    spans.forEach(([a, b]) => d.poly('A-WALL', [P2(a, -t), P2(b, -t), P2(b, t), P2(a, t)], true));
  }
  for (const o of S.openings) {
    const g = opGeom(o); if (!g) continue; const t = g.w.t / 2, hw = o.w / 2, A = k => [g.cx - g.ux * hw + g.nx * k, g.cy - g.uy * hw + g.ny * k], B = k => [g.cx + g.ux * hw + g.nx * k, g.cy + g.uy * hw + g.ny * k];
    if (o.type === 'window') { for (const k of [-t, -t / 3, t / 3, t]) d.line('A-GLAZ', ...A(k), ...B(k)); d.line('A-GLAZ', ...A(-t), ...A(t)); d.line('A-GLAZ', ...B(-t), ...B(t)); continue; }
    if (o.noLeaf) continue;
    const p = doorPts(o, g); d.line('A-DOOR', p.Hx, p.Hy, p.Ex, p.Ey);
    const a1 = Math.atan2(p.Ey - p.Hy, p.Ex - p.Hx), a2 = Math.atan2(p.Cy - p.Hy, p.Cx - p.Hx), dl = wrap(a2 - a1);
    if (dl > 0) d.arc('A-DOOR', p.Hx, p.Hy, o.w, a1, a1 + dl); else d.arc('A-DOOR', p.Hx, p.Hy, o.w, a2, a2 - dl);
  }
  for (const r of S.rooms) {
    d.poly('A-AREA', rpts(r), true); const [cx, cy] = roomCenter(r), a = roomArea(r);
    d.text('A-AREA-IDEN', cx, cy - 120, 220, r.name, 0, 'center'); d.text('A-AREA-IDEN', cx, cy + 220, 140, `${a.toFixed(1)} m2  ${(a / 3.3058).toFixed(1)} 坪`, 0, 'center');
    const c = ceilOf(r);
    if (c.type === 'drop' && !r.pts) { const b = c.band; d.poly('A-CLNG', [[r.x + b, r.y + b], [r.x + r.w - b, r.y + b], [r.x + r.w - b, r.y + r.h - b], [r.x + b, r.y + r.h - b]], true, 'DASHED'); }
    d.text('A-CLNG', cx, cy - 420, 120, c.type === 'open' ? '不做天花' : `CH ${c.h}`, 0, 'center');
  }
  for (const it of S.items) {
    const a = it.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), R = (x, y) => [it.x + x * c - y * s, it.y + x * s + y * c], hw = it.w / 2, hd = it.d / 2;
    const lay = it.kind === 'stair' ? 'A-STRS' : CAB_KINDS.includes(it.kind) ? 'A-CASE' : 'A-FURN';
    d.poly(lay, [R(-hw, -hd), R(hw, -hd), R(hw, hd), R(-hw, hd)], true, it.kind === 'upper' ? 'DASHED' : undefined);
    if (it.kind === 'upper') { d.line(lay, ...R(-hw, -hd), ...R(hw, hd), 'DASHED'); d.line(lay, ...R(hw, -hd), ...R(-hw, hd), 'DASHED'); }
    if (it.kind === 'stair') { const g = stairGeo(it); for (let i = 1; i < (g.u ? g.n1 : g.n); i++) d.line(lay, ...R(-hw, hd - i * g.tread), ...R(g.u ? 0 : hw, hd - i * g.tread)); }
    d.text('A-ANNO-TEXT', it.x, it.y, 110, `${it.code} ${it.name}`, 0, 'center');
  }
  for (const m of S.mep) {
    const lay = m.kind === 'light' ? 'E-LITE' : m.kind === 'water' || m.kind === 'drain' ? 'P-PIPE' : 'E-POWR', r = m.kind === 'light' ? 110 : 80;
    d.circle(lay, m.x, m.y, r); if (m.kind === 'light') { d.line(lay, m.x - r * .7, m.y - r * .7, m.x + r * .7, m.y + r * .7); d.line(lay, m.x + r * .7, m.y - r * .7, m.x - r * .7, m.y + r * .7); }
    d.text(lay, m.x + r + 40, m.y - r, 100, m.code);
  }
  S.mep.filter(m => m.kind === 'switch').forEach(sw => ctlOf(sw).forEach(l => { const mx = (sw.x + l.x) / 2, my = (sw.y + l.y) / 2, dd = Math.hypot(l.x - sw.x, l.y - sw.y) || 1, k = Math.min(.25 * dd, 900), cx = mx - (l.y - sw.y) / dd * k, cy = my + (l.x - sw.x) / dd * k; d.poly('E-CIRC', Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [(1 - t) ** 2 * sw.x + 2 * (1 - t) * t * cx + t * t * l.x, (1 - t) ** 2 * sw.y + 2 * (1 - t) * t * cy + t * t * l.y]; }), false, 'DASHED'); }));
  for (const p of S.pipes) d.poly('P-PIPE', p.pts);
  const dim = (x1, y1, x2, y2) => { const L = Math.hypot(x2 - x1, y2 - y1); if (L < 1) return; const ux = (x2 - x1) / L, uy = (y2 - y1) / L, nx = -uy, ny = ux; d.line('A-ANNO-DIMS', x1, y1, x2, y2); for (const [x, y] of [[x1, y1], [x2, y2]]) d.line('A-ANNO-DIMS', x - nx * 80, y - ny * 80, x + nx * 80, y + ny * 80); d.text('A-ANNO-DIMS', (x1 + x2) / 2 + nx * 60, (y1 + y2) / 2 + ny * 60, 120, fmt(L), Math.atan2(uy, ux), 'center'); };
  S.dims.forEach(q => dim(q.x1, q.y1, q.x2, q.y2));
  if (S.walls.length) { const b = bounds(); dim(b.x, b.y - 700, b.x + b.w, b.y - 700); dim(b.x - 700, b.y + b.h, b.x - 700, b.y); }
  for (const t of S.texts) String(t.text).split('\n').forEach((ln, i) => d.text(t.style === 'note' ? 'A-ANNO-NOTE' : 'A-ANNO-TEXT', t.x, t.y + i * t.size * 1.3, t.size * .8, ln));
  for (const m of S.marks) d.poly('A-ANNO-NOTE', m.pts);
  download(URL.createObjectURL(new Blob([d.toString()], { type: 'application/dxf' })), `${P.code}-${S.no}-${S.title}.dxf`);
  flash('已匯出 DXF，單位 mm');
}
/* CAD underlay: imported DXF linework sits under the plan like a tracing sheet, and wall corners snap to it */
const cadCache = {};
function cadData() {
  const c = S.cad; if (!c || !IMGS[c.id]) return null; if (cadCache[c.id]) return cadCache[c.id];
  try {
    const j = JSON.parse(IMGS[c.id].slice(5)), grid = new Map(), cell = 600;
    for (let i = 0; i < j.s.length; i += 5) for (const [x, y] of [[j.s[i], j.s[i + 1]], [j.s[i + 2], j.s[i + 3]]]) { const k = Math.floor(x / cell) + ',' + Math.floor(y / cell); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(x, y); }
    return (cadCache[c.id] = { ...j, grid, cell });
  } catch (e) { return null; }
}
function cadSnap(m, tol) {
  const c = S.cad, d = c?.show && cadData(); if (!d) return null; const lx = m.x - c.x, ly = m.y - c.y; let best = null, bd = tol;
  for (let gx = Math.floor((lx - tol) / d.cell); gx <= Math.floor((lx + tol) / d.cell); gx++) for (let gy = Math.floor((ly - tol) / d.cell); gy <= Math.floor((ly + tol) / d.cell); gy++) {
    const a = d.grid.get(gx + ',' + gy); if (!a) continue; for (let i = 0; i < a.length; i += 2) { const dd = Math.hypot(a[i] - lx, a[i + 1] - ly); if (dd < bd) { bd = dd; best = { x: Math.round(a[i] + c.x), y: Math.round(a[i + 1] + c.y) }; } }
  }
  return best;
}
function drawCad(px) {
  const c = S.cad, d = c?.show && cadData(); if (!d) return; const off = new Set(c.off || []);
  C.save(); C.translate(c.x, c.y); C.strokeStyle = 'rgba(70,96,140,.55)'; C.lineWidth = px; C.beginPath();
  for (let i = 0; i < d.s.length; i += 5) { if (off.has(d.l[d.s[i + 4]])) continue; C.moveTo(d.s[i], d.s[i + 1]); C.lineTo(d.s[i + 2], d.s[i + 3]); }
  C.stroke();
  if (VV.s > .04) for (const [x, y, h, t, li] of d.t) { if (off.has(d.l[li]) || h * VV.s < 5) continue; C.fillStyle = 'rgba(70,96,140,.7)'; C.font = `${h}px "Noto Sans TC", sans-serif`; C.textBaseline = 'alphabetic'; C.fillText(t, x, y); }
  C.restore();
}
async function importDxf(file) {
  try {
    const text = decodeDxf(await file.arrayBuffer()), r = parseDxf(text);
    if (!r.segs.length) { alert('這個 DXF 沒有可以讀取的線條。請確認是平面圖，或在 AutoCAD 先把圖塊分解後再存成 DXF。'); return; }
    const layers = Object.keys(r.layers), li = new Map(layers.map((l, i) => [l, i])), b = r.bounds;
    const here = S.walls.length ? bounds() : { x: 0, y: 0, w: 0, h: 0 }, ox = Math.round(here.x - b.x), oy = Math.round(here.y - b.y);
    const s = []; for (const q of r.segs) s.push(Math.round(q[0]), Math.round(q[1]), Math.round(q[2]), Math.round(q[3]), li.get(q[4]));
    const t = r.texts.slice(0, 2000).map(q => [Math.round(q[0]), Math.round(q[1]), Math.round(q[2]), q[3], li.get(q[4]) ?? 0]);
    let data = 'cad1:' + JSON.stringify({ s, t, l: layers });
    if (data.length > 1040000) { flash('DXF 很大，只保留牆與門窗附近的圖層會比較順'); }
    commit(); const id = uid(); IMGS[id] = data; saveImgs();
    S.cad = { id, name: file.name.replace(/\.dxf$/i, ''), x: ox, y: oy, show: true, off: layers.filter(l => /dim|尺寸|標註|hatch|填充/i.test(l)) };
    changed(); fit();
    flash(`已匯入 ${fmt(r.segs.length)} 條線、${layers.length} 個圖層${r.truncated ? '（線條太多，只讀取前 60,000 條）' : ''}，單位 ${{ 1: '英吋', 4: 'mm', 5: 'cm', 6: 'm' }[r.units] || 'mm'}`);
    $('#bgPop').classList.add('open'); renderBgPop();
  } catch (err) { console.error(err); alert('無法讀取這個 DXF 檔。請在 AutoCAD 用「另存新檔 → DXF」重新輸出後再試。'); }
}
function cadToWalls() {
  const c = S.cad, d = cadData(); if (!d) return; const off = new Set(c.off || []), segs = [];
  for (let i = 0; i < d.s.length; i += 5) if (!off.has(d.l[d.s[i + 4]])) segs.push([d.s[i] + c.x, d.s[i + 1] + c.y, d.s[i + 2] + c.x, d.s[i + 3] + c.y]);
  const ws = wallsFromSegs(segs); if (!ws.length) { flash('沒有找到成對的牆線。請只勾選牆的圖層再試一次'); return; }
  commit(); let n = 0;
  for (const w of ws) { const a = [Math.round(w.x1), Math.round(w.y1)], b = [Math.round(w.x2), Math.round(w.y2)]; if (S.walls.some(x => sameSeg(x, a, b))) continue; S.walls.push({ id: uid(), x1: a[0], y1: a[1], x2: b[0], y2: b[1], t: clamp(w.t, 60, 400), h: 2800 }); n++; }
  changed(); flash(`已從 CAD 線條建立 ${n} 面牆，牆角接合處請再檢查`);
}

/* ============ tile layout ============ */
// room.tile = { w, h (tile size, mm), j (joint), pat: grid | half | third, org: center | corner, rot: 0 | 90 }
const TILE_SIZES = [[300, 600], [600, 600], [600, 1200], [800, 800], [750, 1500], [1000, 1000], [190, 1200]], TILE_PAT = { grid: '對縫', half: '1/2 錯縫', third: '1/3 錯縫' };
const tileDef = r => ({ ...{ w: r.floor === 'stone' ? 800 : ['oak', 'teak', 'herring'].includes(r.floor) ? 190 : 600, h: r.floor === 'stone' ? 800 : ['oak', 'teak', 'herring'].includes(r.floor) ? 1200 : 600, j: ['oak', 'teak', 'herring'].includes(r.floor) ? 0 : 2, pat: ['oak', 'teak', 'herring'].includes(r.floor) ? 'third' : 'grid', org: 'center', rot: 0 }, ...(r.tile || {}) });
function tileGrid(r) {
  const t = tileDef(r), rot = t.rot === 90, tw = (rot ? t.h : t.w) + t.j, th = (rot ? t.w : t.h) + t.j, x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h, [cx, cy] = roomCenter(r);
  const ox = t.org === 'center' ? cx - tw / 2 - Math.ceil((cx - tw / 2 - x0) / tw) * tw : x0, oy = t.org === 'center' ? cy - th / 2 - Math.ceil((cy - th / 2 - y0) / th) * th : y0;
  const shift = t.pat === 'half' ? .5 : t.pat === 'third' ? 1 / 3 : 0, rows = [];
  let full = 0, cut = 0;
  for (let y = oy, i = 0; y < y1; y += th, i++) {
    const sx = ox - (shift ? ((i * shift) % 1) * tw : 0) - tw, xs = [];
    for (let x = sx; x < x1; x += tw) {
      if (x + tw <= x0) continue; xs.push(x);
      const pts = [[x, y], [x + tw, y], [x, y + th], [x + tw, y + th], [x + tw / 2, y + th / 2]], inside = pts.filter(([px2, py2]) => inRoom(r, px2, py2)).length;
      if (inside === 5) full++; else if (inside > 0 || rpts(r).some(([px2, py2]) => px2 > x && px2 < x + tw && py2 > y && py2 < y + th)) cut++;
    }
    rows.push({ y, xs });
  }
  return { t, tw, th, rows, full, cut, total: Math.ceil((full + cut) * 1.05) };
}
function drawTiles(px) {
  for (const r of S.rooms) {
    if (!r.tile) continue; const g = tileGrid(r);
    C.save(); C.beginPath(); rpts(r).forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.closePath(); C.clip();
    C.strokeStyle = 'rgba(70,80,92,.45)'; C.lineWidth = Math.max(px * .8, g.t.j || px); C.beginPath();
    for (const row of g.rows) { C.moveTo(r.x - 10, row.y); C.lineTo(r.x + r.w + 10, row.y); for (const x of row.xs) { C.moveTo(x, row.y); C.lineTo(x, row.y + g.th); } }
    C.stroke(); C.restore();
    if (Math.min(r.w, r.h) * VV.s > 84) { const [cx, cy] = roomCenter(r); txt(`${g.t.w}×${g.t.h} ${TILE_PAT[g.t.pat]}　整片 ${g.full}、切片 ${g.cut}`, cx, cy + 56 * px, 9.5 * px, { color: '#46607A', weight: 600, halo: true }); }
  }
}
function tilePanel(o) {
  const t = tileDef(o), on = !!o.tile, g = on ? tileGrid(o) : null;
  return `<div class="sec"><h3>地坪分割</h3><label class="chk"><input type="checkbox" data-tilef="on" ${on ? 'checked' : ''}>畫出磁磚或地板分割線</label>
    ${on ? `<div class="fields two" style="margin-top:10px"><div class="f"><label>尺寸</label><select data-tilef="size">${TILE_SIZES.map(([w, h]) => `<option value="${w}x${h}" ${t.w === w && t.h === h ? 'selected' : ''}>${w} × ${h}${w === 190 ? '（木地板）' : ''}</option>`).join('')}</select></div><div class="f"><label>排法</label><select data-tilef="pat">${Object.entries(TILE_PAT).map(([k, v]) => `<option value="${k}" ${t.pat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <div class="fields" style="margin-top:10px"><div class="f"><label>起鋪</label><select data-tilef="org"><option value="center" ${t.org === 'center' ? 'selected' : ''}>置中</option><option value="corner" ${t.org === 'corner' ? 'selected' : ''}>從角落</option></select></div><div class="f"><label>方向</label><select data-tilef="rot"><option value="0" ${!t.rot ? 'selected' : ''}>橫向</option><option value="90" ${t.rot ? 'selected' : ''}>直向</option></select></div><div class="f"><label>縫寬</label><div class="unit"><input type="number" data-tilef="j" value="${t.j}" min="0" max="10" step="1"><em>mm</em></div></div></div>
      <div class="kv" style="margin-top:8px"><span>片數</span><b>整片 ${g.full}、切片 ${g.cut}，備料約 ${g.total} 片</b></div><p class="note">備料含 5% 損耗。置中起鋪可以讓房間兩側的切片寬度一致。</p>` : ''}</div>`;
}
insp.addEventListener('change', e => {
  const t = e.target; if (!t.matches('[data-tilef]')) return; const o = selObj(); if (!o || sel.type !== 'rooms') return; commit(); const k = t.dataset.tilef;
  if (k === 'on') { if (t.checked) o.tile = { ...tileDef(o) }; else delete o.tile; }
  else { o.tile = { ...tileDef(o) }; if (k === 'size') { const [w, h] = t.value.split('x').map(Number); o.tile.w = w; o.tile.h = h; } else if (k === 'j') o.tile.j = clamp(+t.value || 0, 0, 10); else if (k === 'rot') o.tile.rot = +t.value; else o.tile[k] = t.value; }
  if (o.tile && !L.tiles) { L.tiles = true; const cb = $('[data-layer="tiles"]'); if (cb) cb.checked = true; }
  changed();
});

/* ============ sections ============ */
function drawSectionMark(q, px, col) {
  const Ln = Math.hypot(q.x2 - q.x1, q.y2 - q.y1) || 1, ux = (q.x2 - q.x1) / Ln, uy = (q.y2 - q.y1) / Ln, s = q.look || 1, nx = -uy * s, ny = ux * s;
  C.strokeStyle = col; C.lineWidth = 1.6 * px; C.setLineDash([16 * px, 4 * px, 3 * px, 4 * px]); line(q.x1, q.y1, q.x2, q.y2); C.setLineDash([]);
  for (const [x, y] of [[q.x1, q.y1], [q.x2, q.y2]]) {
    C.lineWidth = 2.4 * px; line(x, y, x + nx * 22 * px, y + ny * 22 * px);
    C.fillStyle = col; C.beginPath(); C.moveTo(x + nx * 30 * px, y + ny * 30 * px); C.lineTo(x + nx * 18 * px - ux * 6 * px, y + ny * 18 * px - uy * 6 * px); C.lineTo(x + nx * 18 * px + ux * 6 * px, y + ny * 18 * px + uy * 6 * px); C.closePath(); C.fill();
    txt(q.name, x - ux * 14 * px + nx * 10 * px, y - uy * 14 * px + ny * 10 * px, 13 * px, { weight: 700, color: col, halo: true });
  }
}
function clipLine(P1, u, Ls, poly) {
  let t0 = 0, t1 = Ls; const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n], ex = bx - ax, ey = by - ay, nx = ey, ny = -ex, den = nx * u[0] + ny * u[1], num = nx * (P1[0] - ax) + ny * (P1[1] - ay);
    const side = Math.sign(nx * (poly[(i + 2) % n][0] - ax) + ny * (poly[(i + 2) % n][1] - ay)) || 1;
    if (Math.abs(den) < 1e-9) { if (num * side < 0) return null; continue; }
    const t = -num / den; if (den * side > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}
function sectionData(q) {
  const Ls = Math.hypot(q.x2 - q.x1, q.y2 - q.y1), u = [(q.x2 - q.x1) / Ls, (q.y2 - q.y1) / Ls], s = q.look || 1, nv = [-u[1] * s, u[0] * s], P1 = [q.x1, q.y1];
  const cuts = [];
  for (const w of wallParts()) {
    const L2 = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (L2 < 1) continue; const wx = (w.x2 - w.x1) / L2, wy = (w.y2 - w.y1) / L2, hx = -wy * w.t / 2, hy = wx * w.t / 2;
    const poly = [[w.x1 + hx, w.y1 + hy], [w.x2 + hx, w.y2 + hy], [w.x2 - hx, w.y2 - hy], [w.x1 - hx, w.y1 - hy]], iv = clipLine(P1, u, Ls, poly); if (!iv || iv[1] - iv[0] < 1) continue;
    const tm = (iv[0] + iv[1]) / 2, mx = P1[0] + u[0] * tm, my = P1[1] + u[1] * tm, along = (mx - w.x1) * wx + (my - w.y1) * wy;
    const op = w.piece ? (w.pops || []).find(o => Math.abs(along - o.pos) <= o.w / 2) : S.openings.find(o => { if (o.wallId !== w.id) return false; const g = opGeom(o); return g && Math.abs(along - g.pos) <= o.w / 2; });
    cuts.push({ t0: iv[0], t1: iv[1], h: w.h, op });
  }
  const runs = []; let cur = null;
  for (let t = 25; t < Ls; t += 50) {
    const x = P1[0] + u[0] * t, y = P1[1] + u[1] * t, r = roomAt(x, y), h = r ? ceilAt(x, y) : null, k = r ? r.id + ':' + h : '';
    if (!cur || cur.k !== k) { cur = { k, r, h, t0: t - 25, t1: t + 25 }; runs.push(cur); } else cur.t1 = t + 25;
  }
  const items = [];
  for (const it of S.items) {
    const a = it.rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), hw = it.w / 2, hd = it.d / 2;
    const cs = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [it.x + x * c - y * sn - P1[0], it.y + x * sn + y * c - P1[1]]);
    const ts = cs.map(([x, y]) => x * u[0] + y * u[1]), ds = cs.map(([x, y]) => x * nv[0] + y * nv[1]), dmin = Math.min(...ds), dmax = Math.max(...ds);
    if (dmax < 0 || dmin > 5000) continue; const t0 = Math.max(0, Math.min(...ts)), t1 = Math.min(Ls, Math.max(...ts)); if (t1 - t0 < 10) continue;
    items.push({ it, t0, t1, cut: dmin < 0, d: Math.max(0, dmin) });
  }
  items.sort((p, q2) => q2.d - p.d);
  const lights = S.mep.filter(m => m.kind === 'light').map(m => { const x = m.x - P1[0], y = m.y - P1[1]; return { m, t: x * u[0] + y * u[1], d: x * nv[0] + y * nv[1] }; }).filter(l => l.t > 0 && l.t < Ls && l.d > -400 && l.d < 3000);
  return { Ls, cuts, runs, items, lights, top: Math.max(2400, ...S.walls.map(w => w.h)) };
}
function drawSection(g, q, W, H, fixedS) {
  const d = sectionData(q), s = fixedS || Math.min((W - 140) / d.Ls, (H - 130) / (d.top + 900)), ox = Math.max(70, (W - d.Ls * s) / 2), oy = Math.min(H - 70, (H + (d.top + 600) * s) / 2 + 10), X = t => ox + t * s, Y = z => oy - (z + 300) * s;
  const keep = C; C = g; g.save(); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const R = (t0, z0, t1, z1, fill, stroke, lw = 1) => { const x = X(t0), y = Y(z1), w = (t1 - t0) * s, h = (z1 - z0) * s; if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.strokeRect(x, y, w, h); } };
  const hatch = (t0, z0, t1, z1) => { g.save(); g.beginPath(); g.rect(X(t0), Y(z1), (t1 - t0) * s, (z1 - z0) * s); g.clip(); g.strokeStyle = 'rgba(35,36,31,.35)'; g.lineWidth = .7; g.beginPath(); for (let k = X(t0) - (z1 - z0) * s; k < X(t1); k += 6) { g.moveTo(k, Y(z0)); g.lineTo(k + (z1 - z0) * s, Y(z1)); } g.stroke(); g.restore(); };
  // beyond: furniture and cabinets in the viewing direction, light outlines
  for (const e of d.items) { const z0 = e.it.z || 0; R(e.t0, z0, e.t1, z0 + e.it.h, e.cut ? '#F1EEE7' : '#FAF9F6', e.cut ? '#3A3A36' : '#A7A59C', e.cut ? 1.2 : .8); if ((e.t1 - e.t0) * s > 40) txt(e.it.code, X((e.t0 + e.t1) / 2), Y(z0 + e.it.h / 2), Math.max(9, Math.min(12, s * 90)), { color: '#6B6B62' }); }
  // slab and roof slab
  R(0, -150, d.Ls, 0, '#D9D6CE', '#23241F', 1.2); hatch(0, -150, d.Ls, 0);
  R(0, d.top, d.Ls, d.top + 150, '#D9D6CE', '#23241F', 1.2); hatch(0, d.top, d.Ls, d.top + 150);
  // ceilings and room names
  for (const r of d.runs) {
    if (!r.r) continue; const c = ceilOf(r.r);
    if (c.type !== 'open') { g.strokeStyle = '#23241F'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(r.t0), Y(r.h)); g.lineTo(X(r.t1), Y(r.h)); g.stroke(); }
    if ((r.t1 - r.t0) * s > 60 && r.h === Math.max(...d.runs.filter(x => x.r === r.r).map(x => x.h))) {
      txt(r.r.name, X((r.t0 + r.t1) / 2), Y(1500), Math.max(10, Math.min(14, s * 110)), { weight: 700, color: '#4B4C45', halo: true });
      const tx = X(r.t0 + Math.min(300, (r.t1 - r.t0) / 4)); g.strokeStyle = '#4B4C45'; g.lineWidth = .8; g.beginPath(); g.moveTo(tx, Y(0)); g.lineTo(tx, Y(r.h)); g.stroke();
      txt(`CH ${fmt(c.type === 'open' ? d.top : r.h)}`, tx + 4, Y(r.h / 2), Math.max(9, Math.min(12, s * 90)), { align: 'left', color: '#23241F', weight: 600, halo: true });
    }
  }
  // fascia where the ceiling steps, and cove LEDs
  for (let i = 1; i < d.runs.length; i++) {
    const a = d.runs[i - 1], b = d.runs[i]; if (!a.r || a.r !== b.r || a.h === b.h) continue; const c = ceilOf(a.r);
    g.strokeStyle = '#23241F'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(b.t0), Y(a.h)); g.lineTo(X(b.t0), Y(b.h)); g.stroke();
    if (c.cove) { const up = b.h > a.h, tt = b.t0 + (up ? 100 : -100); g.fillStyle = '#C7772B'; g.beginPath(); g.arc(X(tt), Y(Math.min(a.h, b.h) + 40), Math.max(2, 25 * s), 0, 7); g.fill(); }
  }
  for (const l of d.lights) { const h = lightH(l.m); g.fillStyle = '#23241F'; g.fillRect(X(l.t) - Math.max(2, 50 * s), Y(h), Math.max(4, 100 * s), Math.max(2, 25 * s)); }
  // cut walls
  for (const c of d.cuts) {
    const solid = (z0, z1) => { R(c.t0, z0, c.t1, z1, '#2A2A27', '#2A2A27'); };
    if (!c.op) solid(0, c.h);
    else if (c.op.type === 'door') solid(c.op.h, c.h);
    else { solid(0, c.op.sill); solid(c.op.sill + c.op.h, c.h); R(c.t0, c.op.sill, c.t1, c.op.sill + c.op.h, '#E6EEF0', '#4E626C', 1); g.strokeStyle = '#4E626C'; g.beginPath(); g.moveTo(X((c.t0 + c.t1) / 2), Y(c.op.sill)); g.lineTo(X((c.t0 + c.t1) / 2), Y(c.op.sill + c.op.h)); g.stroke(); }
    if (c.op) txt(c.op.type === 'door' ? `門高 ${fmt(c.op.h)}` : `窗台 ${fmt(c.op.sill)}`, X((c.t0 + c.t1) / 2), Y(c.op.type === 'door' ? c.op.h + 120 : c.op.sill - 140), Math.max(8, Math.min(11, s * 80)), { color: '#4E626C', halo: true });
  }
  // horizontal dimension chain under the floor
  const pts = [...new Set([0, d.Ls, ...d.cuts.flatMap(c => [(c.t0 + c.t1) / 2])].map(v => Math.round(v)))].sort((p, q2) => p - q2), yd = Y(-150) + 26;
  g.strokeStyle = '#4B4C45'; g.lineWidth = .8;
  for (let i = 1; i < pts.length; i++) { const a = X(pts[i - 1]), b = X(pts[i]); g.beginPath(); g.moveTo(a, yd); g.lineTo(b, yd); g.moveTo(a, yd - 5); g.lineTo(a, yd + 5); g.moveTo(b, yd - 5); g.lineTo(b, yd + 5); g.stroke(); if (b - a > 26) txt(fmt(pts[i] - pts[i - 1]), (a + b) / 2, yd - 8, Math.max(9, Math.min(11, s * 80)), { color: '#23241F', halo: true }); }
  const xl = X(0) - 34; g.beginPath(); g.moveTo(xl, Y(0)); g.lineTo(xl, Y(d.top)); g.stroke(); txt(fmt(d.top), xl - 4, Y(d.top / 2), 11, { rot: -Math.PI / 2, color: '#23241F', halo: true });
  txt(`${q.name}-${q.name} 剖面`, ox, Math.max(26, Y(d.top + 150) - 30), 16, { align: 'left', weight: 700 });
  g.restore(); C = keep;
  return d;
}
function openSection(id) {
  const q = (S.sections || []).find(x => x.id === id); if (!q) return;
  $('#secBody').innerHTML = `<div class="dlg-in"><div class="cab-h"><h2>${esc(q.name)}-${esc(q.name)} 剖面</h2><span>${S.no} ${esc(S.title)}</span></div><canvas id="secCv" style="width:100%;height:min(62vh,520px);display:block;border:1px solid var(--line);border-radius:var(--r-md);margin:12px 0"></canvas>
    <div class="row-btns" style="justify-content:space-between"><div class="row-btns"><button class="btn" data-sec="flip">翻轉觀看方向</button><button class="btn" data-sec="png">下載 PNG</button></div><button class="btn btn-primary" data-sec="close">關閉</button></div></div>`;
  $('#secDlg').dataset.id = id; $('#secDlg').showModal(); paintSection();
}
function paintSection() {
  const q = (S.sections || []).find(x => x.id === $('#secDlg').dataset.id), cv2 = $('#secCv'); if (!q || !cv2) return;
  const r = cv2.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); cv2.width = r.width * dpr; cv2.height = r.height * dpr; const g = cv2.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); drawSection(g, q, r.width, r.height);
}
$('#secDlg').addEventListener('click', e => {
  const b = e.target.closest('[data-sec]'); if (!b) { if (e.target === $('#secDlg')) $('#secDlg').close(); return; }
  const q = (S.sections || []).find(x => x.id === $('#secDlg').dataset.id); if (!q) return;
  if (b.dataset.sec === 'close') $('#secDlg').close();
  if (b.dataset.sec === 'flip') { commit(); q.look = -(q.look || 1); changed(); paintSection(); }
  if (b.dataset.sec === 'png') { const c = document.createElement('canvas'); c.width = 2400; c.height = 1300; drawSection(c.getContext('2d'), q, 2400, 1300); download(c.toDataURL('image/png'), `${P.code}-${S.no}-${q.name}剖面.png`); }
});

/* ============ standard details (大樣) ============ */
function detailCeil(g, X, Y, s, c) {
  const z = v => Y(v), R = (x0, y0, x1, y1, f, st = '#23241F') => { g.fillStyle = f; g.fillRect(X(x0), z(y1), (x1 - x0) * s, (y1 - y0) * s); g.strokeStyle = st; g.lineWidth = 1; g.strokeRect(X(x0), z(y1), (x1 - x0) * s, (y1 - y0) * s); };
  const drop = c.drop || 300, hi = 700, lo = hi - drop, board = 9;
  R(-50, hi + 150, 1500, hi + 300, '#D9D6CE'); // slab
  R(0, hi + 150, 120, hi + 150 + 0.1, '#fff'); // anchor
  g.strokeStyle = '#6B6B62'; g.lineWidth = 1; for (const x of [200, 900]) { g.beginPath(); g.moveTo(X(x), z(hi + 150)); g.lineTo(X(x), z(hi + board)); g.stroke(); }
  R(600, hi, 1500, hi + board, '#F4F1EA'); // raised ceiling board
  R(0, lo, 600, lo + board, '#F4F1EA'); R(600 - board, lo, 600, hi, '#F4F1EA'); // band and fascia
  R(-60, -200, 0, hi + 150, '#2A2A27'); // wall
  if (c.cove) { R(600 - board, lo + board, 600 + 90, lo + board + 12, '#F4F1EA'); R(600 + 90 - 12, lo + board, 600 + 90, lo + board + 60, '#F4F1EA'); g.fillStyle = '#C7772B'; g.beginPath(); g.arc(X(600 + 40), z(lo + board + 25), Math.max(2, 12 * s), 0, 7); g.fill(); }
  const note = (x, y, tx, ty, t) => { g.strokeStyle = '#4B4C45'; g.lineWidth = .8; g.beginPath(); g.moveTo(X(x), z(y)); g.lineTo(X(tx), z(ty)); g.stroke(); txt(t, X(tx) + 4, z(ty), Math.max(9, s * 40), { align: 'left', color: '#23241F', halo: true }); };
  note(1100, hi + 225, 1150, hi + 420, 'RC 樓板'); note(900, hi + 80, 1150, hi + 90, '吊筋與角材骨架'); note(1250, hi + 4, 1000, hi - 150, '9 mm 矽酸鈣板，批土油漆');
  note(300, lo + 4, 320, lo - 160, `降板 ${fmt(drop)}，寬 ${fmt(c.band || 600)}`); if (c.cove) note(640, lo + 35, 760, lo - 70, 'LED 燈條，藏於燈槽內');
  const dimV = (x, a, b) => { g.strokeStyle = '#4B4C45'; g.beginPath(); g.moveTo(X(x), z(a)); g.lineTo(X(x), z(b)); g.stroke(); txt(fmt(b - a), X(x) - 4, z((a + b) / 2), Math.max(9, s * 40), { align: 'right', color: '#23241F' }); };
  dimV(1640, lo, hi); if (c.cove) dimV(780, lo + board, lo + board + 60);
}
function detailFloor(g, X, Y, s, wood) {
  const z = v => Y(v), R = (x0, y0, x1, y1, f) => { g.fillStyle = f; g.fillRect(X(x0), z(y1), (x1 - x0) * s, (y1 - y0) * s); g.strokeStyle = '#23241F'; g.lineWidth = 1; g.strokeRect(X(x0), z(y1), (x1 - x0) * s, (y1 - y0) * s); };
  R(-80, -150, 1400, 0, '#D9D6CE');
  R(-80, 0, 0, 700, '#2A2A27');
  if (wood) { R(0, 0, 1400, 3, '#E9E6DE'); R(0, 3, 1400, 15, '#C49A6C'); R(0, 15, 12, 95, '#EEEDE8'); }
  else { R(0, 0, 1400, 30, '#CFCBC1'); for (let x = 0; x < 1400; x += 600) R(x + 2, 30, Math.min(x + 598, 1400), 40, '#E5E2DA'); R(0, 40, 12, 120, '#EEEDE8'); }
  const note = (x, y, tx, ty, t) => { g.strokeStyle = '#4B4C45'; g.lineWidth = .8; g.beginPath(); g.moveTo(X(x), z(y)); g.lineTo(X(tx), z(ty)); g.stroke(); txt(t, X(tx) + 4, z(ty), Math.max(9, s * 40), { align: 'left', color: '#23241F', halo: true }); };
  if (wood) { note(600, 9, 700, 260, '12 mm 超耐磨木地板'); note(900, 1, 1000, 180, '3 mm 防潮布'); note(6, 60, 160, 420, '80 mm 踢腳板，矽利康收邊'); }
  else { note(500, 15, 600, 260, '30 mm 水泥砂漿黏著層'); note(900, 36, 1000, 180, '10 mm 拋光石英磚，縫 2 mm'); note(6, 90, 160, 420, '80 mm 踢腳板'); }
  note(1200, -75, 1300, -300, 'RC 樓板');
}
function detailPage(paper, info) {
  const pg = newPage(paper), a = drawFrame(pg, { ...info, title: '大樣圖', no: 'DT-01', scale: '' }), g = pg.g, m = v => v * PD, keep = C; C = g;
  const cove = S.rooms.map(ceilOf).find(c => c.type === 'drop' && c.cove), drop = S.rooms.map(ceilOf).find(c => c.type === 'drop' && !c.cove);
  const cells = [['天花降板與間接燈槽大樣', (X, Y, s) => detailCeil(g, X, Y, s, cove || { drop: 300, band: 600, cove: true })], ['天花降板大樣', (X, Y, s) => detailCeil(g, X, Y, s, drop || { drop: 250, band: 450, cove: false })], ['地坪與踢腳：磁磚', (X, Y, s) => detailFloor(g, X, Y, s, false)], ['地坪與踢腳：木地板', (X, Y, s) => detailFloor(g, X, Y, s, true)]];
  const cw = (a.aw - 8) / 2, ch = (a.ah - 8) / 2, ext = [[-100, 1700, -250, 1050], [-100, 1700, -250, 1050], [-120, 1500, -350, 800], [-120, 1500, -350, 800]], used = new Set();
  cells.forEach(([t, fn], i) => {
    const x0 = a.ax + 4 + (i % 2) * cw, y0 = a.ay + 4 + Math.floor(i / 2) * ch, [ux0, ux1, vz0, vz1] = ext[i];
    const sc = [5, 10, 15, 20, 25].find(v => (ux1 - ux0) / v <= cw - 12 && (vz1 - vz0) / v <= ch - 20) || 30, s = PD / sc; used.add(sc);
    caption(pg, x0 + 2, y0 + 8, t, `1:${sc}`); const ox = m(x0 + 6) - ux0 * s, oy = m(y0 + 14) + vz1 * s;
    fn(u => ox + u * s, v => oy - v * s, s);
  });
  drawFrame(pg, { ...info, title: '大樣圖', no: 'DT-01', scale: [...used].map(v => `1:${v}`).join('、') });
  C = keep; return pg;
}
function sectionPages(sh, paper, startInfo) {
  return withSheet(sh, () => (S.sections || []).map(q => {
    const info = { ...startInfo, title: `${q.name}-${q.name} 剖面圖`, no: `${sh.no.replace('A', 'S')}-${q.name}` }, pg = newPage(paper), a = drawFrame(pg, info);
    const d = sectionData(q), sc = [20, 30, 50, 75, 100, 150].find(v => (d.Ls + 1500) / v <= a.aw - 10 && (d.top + 1400) / v <= a.ah - 14) || 200; info.scale = `1:${sc}`;
    const W = a.aw * PD, H = (a.ah - 10) * PD, off = document.createElement('canvas'); off.width = W; off.height = H; drawSection(off.getContext('2d'), q, W, H, PD / sc); pg.g.drawImage(off, a.ax * PD, a.ay * PD);
    drawFrame(pg, info); return pg;
  }));
}

/* ============ contract and change orders ============ */
// Once the contract is locked, every later edit is priced against the last signed drawings, and becomes binding only when the client signs a change order.
// P.deal: { date, client, sheets, calc, total, end, base: { prices, feePct, tax, sheets }, cos: [signed change orders], draft: { note, adj, days } }
let dealCache = null, dealT = null; const coOk = new Map();
const nts = n => (n < 0 ? '−' : n > 0 ? '+' : '') + 'NT$ ' + Math.abs(Math.round(n)).toLocaleString('en-US');
const rnd = n => Math.sign(n) * Math.round(Math.abs(n));
const dealTotal = () => P.deal ? P.deal.total + P.deal.cos.reduce((a, c) => a + c.net, 0) : null;
const coNo = () => 'CO-' + String((P.deal?.cos.length || 0) + 1).padStart(2, '0');
function priced(sh, prices) {
  const keep = P.prices; P.prices = prices;
  try { return withSheet(sh, () => { const e = estimate(); return { sub: e.sub, lines: new Map(e.lines.map(l => [l.key, { key: l.key, name: l.name, unit: l.unit, qty: l.off ? 0 : l.qty, amt: e.val(l) }])) }; }); } finally { P.prices = keep; }
}
function lineDiff(a, b) {
  const out = []; for (const k of new Set([...a.lines.keys(), ...b.lines.keys()])) { const p = a.lines.get(k), q = b.lines.get(k), amt = (q?.amt || 0) - (p?.amt || 0), dq = Math.round(((q?.qty || 0) - (p?.qty || 0)) * 100) / 100; if (amt || dq) out.push({ key: k, name: (q || p).name, unit: (q || p).unit, dq, amt }); }
  return out;
}
const ROW_COL = { items: 'items', mep: 'mep', rooms: 'rooms', walls: 'walls', openings: 'openings' };
function placeOf(st, sh) {
  const at = (x, y) => sh.rooms.find(r => inRoom(r, x, y))?.name, o = st.o;
  if (st.col === 'items' || st.col === 'mep') return at(o.x, o.y) || '';
  if (st.col === 'rooms') return o.name;
  const w = st.col === 'walls' ? o : st.col === 'openings' ? sh.walls.find(v => v.id === o.wallId) : null; if (!w) return '';
  const L0 = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, ux = (w.x2 - w.x1) / L0, uy = (w.y2 - w.y1) / L0, p = st.col === 'openings' ? o.pos : L0 / 2, x = w.x1 + ux * p, y = w.y1 + uy * p;
  return [...new Set([at(x - uy * 300, y + ux * 300), at(x + uy * 300, y - ux * 300)].filter(Boolean))].join('／');
}
function stepText(st) {
  if (st.col === 'layout') {
    const r = st.rooms.map(({ old, o }) => !old ? `新增${o.name} ${roomArea(o).toFixed(1)} m²` : !o ? `取消${old.name}` : `${o.name} ${roomArea(old).toFixed(1)} → ${roomArea(o).toFixed(1)} m²`), w = st.walls, n = (f, t) => { const c = w.filter(f).length; return c ? [`${t}牆面 ${c} 道`] : []; };
    return ['隔間與空間尺寸', [...r, ...n(x => !x.old, '新增'), ...n(x => !x.o, '拆除'), ...n(x => x.old && x.o, '調整')].join('，')];
  }
  if (st.col === 'pipes') return ['管線', '管線路徑調整']; if (st.col === 'estOff') return ['估價項目', '列入或不列入估價的項目有調整'];
  if (st.col === 'extras') return [st.o.name || '自訂工項', st.kind === 'chg' ? '數量或單價調整' : ''];
  const label = labelBase(ROW_COL[st.col], st.o); if (st.kind !== 'chg') return [label, ''];
  const o = st.o, p = st.old, d = chgDetail({ o, old: p }).split('，').filter(x => x !== '屬性調整'), dist = o.x != null && st.col !== 'rooms' ? Math.hypot(o.x - p.x, o.y - p.y) : 0;
  if (dist) d[d.indexOf('位置調整')] = `位置移動 ${fmt(dist)} mm`;
  if (st.col === 'rooms') { const a = ceilOf(p), b = ceilOf(o); if (JSON.stringify(a) !== JSON.stringify(b)) d.push(a.type !== b.type ? `天花 ${CEIL_T[a.type]} → ${CEIL_T[b.type]}` : a.h !== b.h ? `天花高 ${fmt(a.h)} → ${fmt(b.h)}` : '天花造型調整'); if (JSON.stringify(o.tile) !== JSON.stringify(p.tile)) d.push('地坪分割調整'); }
  if (st.col === 'walls') for (const s of ['a', 'b']) { const a = finOf(p, s).k, b = finOf(o, s).k; if (a !== b) d.push(`飾面 ${FIN[a]?.name || a} → ${FIN[b]?.name || b}`); }
  if (st.col === 'items' && o.cab && JSON.stringify(o.cab) !== JSON.stringify(p.cab)) d.push('櫃內配置調整');
  if (st.col === 'mep' && (o.fx || 'down') !== (p.fx || 'down')) d.push(`燈具 ${fxOf(p).name} → ${fxOf(o).name}`);
  return [label, d.join('，') || '設定調整'];
}
// only changes to the thing itself count as work on site; renaming or a new note does not
const bare = o => { const r = { ...o }; delete r.name; delete r.code; delete r.note; return JSON.stringify(r); }, physical = st => st.kind !== 'chg' || !st.old || bare(st.old) !== bare(st.o);
function boxesOf(st, a, b) {
  const pad = (x0, y0, x1, y1) => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], room = r => pad(...(r.pts ? [Math.min(...r.pts.map(q => q[0])), Math.min(...r.pts.map(q => q[1])), Math.max(...r.pts.map(q => q[0])), Math.max(...r.pts.map(q => q[1]))] : [r.x, r.y, r.x + r.w, r.y + r.h]));
  const wall = w => pad(w.x1 - w.t / 2, w.y1 - w.t / 2, w.x2 + w.t / 2, w.y2 + w.t / 2).map(Math.round);
  const box = (o, sh) => { if (!o) return null; if (st.col === 'items') { const q = aabb(o, 'items'); return [q.x0, q.y0, q.x1, q.y1]; } if (st.col === 'mep') return [o.x - 180, o.y - 180, o.x + 180, o.y + 180]; if (st.col === 'rooms') return room(o); if (st.col === 'walls') return wall(o);
    if (st.col === 'openings') { const w = sh.walls.find(v => v.id === o.wallId); if (!w) return null; const L0 = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, x = w.x1 + (w.x2 - w.x1) / L0 * o.pos, y = w.y1 + (w.y2 - w.y1) / L0 * o.pos; return [x - o.w / 2, y - o.w / 2, x + o.w / 2, y + o.w / 2]; } return null; };
  if (st.col === 'layout') return st.rooms.length ? st.rooms.map(r => room(r.o || r.old)) : st.walls.map(w => wall(w.o || w.old));
  return [box(st.kind === 'rem' ? null : st.o, b), st.kind === 'add' ? null : box(st.old, a)].filter(Boolean).filter((v, i, l) => !i || v.join() !== l[0].join()).map(v => v.map(Math.round));
}
// every change since the last signed drawings, each with its own price; the amounts add up to the exact difference between the two estimates
function dealDiff() {
  if (dealCache) return dealCache; const d = P.deal; if (!d) return null;
  const B = d.base, mix = { ...(P.prices || {}), ...B.prices }, rows = [], touched = new Set(), stats = [{}, {}], cur = P.prices || {}, priceParts = new Map(); let sub0 = 0, sub1 = 0;
  const addStats = (o, s) => { for (const k in s) o[k] = (o[k] || 0) + s[k]; };
  for (const id of d.sheets) {
    const a = B.sheets.find(s => s.id === id), live = P.sheets.find(s => s.id === id); if (!a) continue;
    const b = snapshot(live || { id, no: a.no, title: a.title }), work = { ...blankSheet(a.no, a.title), ...clone(a) }; let prev = priced(work, mix); sub0 += prev.sub;
    addStats(stats[0], pmStats({ ...blankSheet(a.no, a.title), ...a })); addStats(stats[1], pmStats({ ...blankSheet(a.no, a.title), ...b }));
    for (const st of steps(a, b)) {
      st.apply(work); const now = priced(work, mix), parts = lineDiff(prev, now), [label, detail] = stepText(st), ph = new Set();
      if (physical(st)) { if (st.col === 'mep') ph.add(st.o.kind === 'ac' ? 'ac' : 'mep'); if (st.col === 'layout' || st.col === 'openings') ph.add('wood'); if (st.col === 'items' && CAB_KINDS.includes(st.o.kind)) ph.add('cab'); }
      for (const p of parts) if (p.amt) { const k = phaseOf(p.key); if (k && k !== 'clean') ph.add(k); }
      if (st.col === 'rooms' && JSON.stringify(st.o.ceil) !== JSON.stringify(st.old.ceil)) ph.add('wood');
      ph.forEach(k => touched.add(k));
      rows.push({ key: st.key, sid: id, sheet: a.no, kind: st.kind, col: st.col, label, detail, room: placeOf(st, st.kind === 'rem' ? a : b), amt: now.sub - prev.sub, parts: parts.map(({ name, unit, dq, amt }) => ({ name, unit, dq, amt })), phases: [...ph], box: boxesOf(st, a, b), revert: live ? () => st.revert(live) : null }); prev = now;
    }
    const end = priced(work, cur); lineDiff(prev, end).forEach(p => { const q = priceParts.get(p.key); if (q) q.amt += p.amt; else priceParts.set(p.key, { ...p }); }); sub1 += end.sub;
  }
  const pp = [...priceParts.values()].filter(p => p.amt); if (pp.length) rows.push({ key: 'prices', kind: 'chg', col: 'prices', label: '單價調整', detail: pp.map(p => p.name).join('、'), room: '', amt: pp.reduce((a, p) => a + p.amt, 0), parts: pp.map(({ name, unit, amt }) => ({ name, unit, dq: 0, amt })), phases: [], box: [], revert: () => { P.prices = { ...P.prices, ...B.prices }; } });
  const dr = d.draft || {}, adj = (dr.adj || []).reduce((a, x) => a + (+x.amt || 0), 0), sub = sub1 - sub0 + adj, fee = rnd(sub * B.feePct / 100), tax = B.tax === false ? 0 : rnd((sub + fee) * .05);
  const imp = P.pm ? impact(P.pm, stats[0], stats[1], touched, dr.days || {}, coNo(), uid) : null;
  return (dealCache = { rows, adj, sub, fee, tax, net: sub + fee + tax, imp, touched, any: rows.length > 0 || adj !== 0 });
}
function updDeal() {
  dealCache = null; clearTimeout(dealT); const b = $('#dealChip'); if (!P.deal) { b.hidden = true; $('#revLyr').hidden = true; L.rev = false; return; } $('#revLyr').hidden = false;
  dealT = setTimeout(() => { const d = dealDiff(); if (!d) return; b.hidden = !d.any; b.classList.toggle('neg', d.net < 0); b.innerHTML = `<span>未簽認變更</span><b>${nts(d.net) || 'NT$ 0'}</b>${d.imp?.days ? `<em>${d.imp.days > 0 ? '+' : '−'}${Math.abs(d.imp.days)} 天</em>` : ''}`; if (L.rev) draw(); }, 120);
}
/* revision clouds: the usual way to mark what changed on a drawing */
const REV = '#C0392B';
function cloud2(x0, y0, x1, y1, px) {
  const r = 7 * px, m = 8 * px; x0 -= m; y0 -= m; x1 += m; y1 += m; C.beginPath();
  for (const [ax, ay, bx, by] of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]) {
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / (2 * r))), dx = (bx - ax) / n, dy = (by - ay) / n, an = Math.atan2(dy, dx), k = Math.hypot(dx, dy) / 2;
    for (let i = 0; i < n; i++) C.arc(ax + dx * (i + .5), ay + dy * (i + .5), k, an + Math.PI, an + Math.PI * 2);
  }
  C.stroke();
}
function drawRev(px, rows, sid) {
  C.save(); C.lineJoin = 'round'; const used = [];
  rows.forEach((r, i) => {
    if (r.sid !== sid || !r.box?.length) return; C.strokeStyle = REV; C.lineWidth = 1.5 * px;
    r.box.forEach((b, j) => { if (r.kind === 'rem' || j) { C.setLineDash([6 * px, 4 * px]); C.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); C.setLineDash([]); if (r.kind === 'rem') { line(b[0], b[1], b[2], b[3]); line(b[2], b[1], b[0], b[3]); } } if (!j) cloud2(...b, px); });
    // numbered triangle, nudged along when several land on the same corner
    const b = r.box[0]; let x = b[2] + 10 * px, y = b[1] - 10 * px; while (used.some(u => Math.abs(u[0] - x) < 17 * px && Math.abs(u[1] - y) < 15 * px)) x += 18 * px; used.push([x, y]);
    const s = 10 * px; C.beginPath(); C.moveTo(x, y - s * 1.15); C.lineTo(x + s, y + s * .6); C.lineTo(x - s, y + s * .6); C.closePath(); C.fillStyle = '#fff'; C.fill(); C.stroke(); txt(String(i + 1), x, y + px, 9 * px, { weight: 700, color: REV });
  });
  C.restore();
}
/* the section at the top of the project management page */
const kindTag = r => `<span class="badge ${r.kind === 'add' ? 'new' : r.kind === 'chg' ? 'chg' : ''}">${{ add: '新增', chg: '變更', rem: '取消' }[r.kind]}</span>`;
const amtHtml = n => `<b class="amt ${n < 0 ? 'neg' : n > 0 ? 'pos' : ''}">${n ? nts(n) : '不影響金額'}</b>`;
function dealRow(r, i, ro) {
  const doneP = P.pm ? r.phases.filter(k => P.pm.tasks.some(t => t.key === k && t.done && !t.co)).map(k => P.pm.tasks.find(t => t.key === k).name) : [];
  return `<div class="co-row"><i class="co-n">${i + 1}</i><div class="co-t"><div>${kindTag(r)}<b>${esc(r.label)}</b>${r.room && r.room !== r.label ? `<span class="crumb">${esc(r.room)}</span>` : ''}</div>${r.detail ? `<small>${esc(r.detail)}</small>` : ''}${doneP.length ? `<em class="co-warn">${esc(doneP.join('、'))}已完工，需要拆改</em>` : ''}
    ${r.parts.length > 1 || (r.parts.length === 1 && r.parts[0].dq) ? `<details data-codet="${esc(r.key)}" ${coOpen.has(r.key) ? 'open' : ''}><summary>怎麼算的</summary>${r.parts.map(p => `<div class="kv"><span>${esc(p.name)}${p.dq ? `　${p.dq > 0 ? '+' : '−'}${fq(Math.abs(p.dq))} ${esc(p.unit)}` : ''}</span><b>${p.amt ? nts(p.amt) : '—'}</b></div>`).join('')}</details>` : ''}</div>
    <div class="co-a">${amtHtml(r.amt)}${ro || !r.revert ? '' : `<button class="btn btn-ghost sm" data-deal="undo" data-key="${esc(r.key)}">撤回這項</button>`}</div></div>`;
}
const coOpen = new Set();
function dealHtml(ro) {
  const d = P.deal;
  if (!d) return `<h2 class="first">合約與變更</h2><div class="pm-empty"><b>簽約後，改圖就自動算追加減</b><span>把目前的圖面、數量和單價鎖定成合約版。之後每次改圖，系統會列出改了什麼、加減多少錢、完工日差幾天，屋主簽名後才生效，並另外列入請款。</span>${ro ? '' : '<button class="btn btn-primary" data-deal="lock">鎖定為合約版</button>'}</div>`;
  const x = dealDiff(), now = dealTotal(), money = x.rows.filter(r => r.amt), free = x.rows.filter(r => !r.amt), ix = r => x.rows.indexOf(r), dr = d.draft || {}, imp = x.imp, redo = imp ? imp.rows.filter(r => r.redo) : [];
  const signed = d.cos.length ? `<h3>已簽認的變更單</h3><div class="table co-list">${d.cos.map(c => { const ok = coOk.get(c.id)?.ok; return `<div class="tr"><span><b>${esc(c.no)}</b><small>${esc(c.date)}</small></span><span>${esc(c.note || c.rows.slice(0, 2).map(r => r.label).join('、') || c.adj.map(a => a.name).join('、'))}<small>${esc(c.sign.name)} ${c.sign.how === 'photo' ? '回簽' : '現場簽名'}，驗證碼 ${esc(shortHash(c.hash))}${ok === false ? '<em class="co-warn">內容與簽認時不同</em>' : ok ? '，內容相符' : ''}</small></span><span class="num">${amtHtml(c.net)}<small>${c.days ? `${c.days > 0 ? '+' : '−'}${Math.abs(c.days)} 天` : '工期不變'}</small></span><span><button class="btn sm" data-deal="pdf" data-co="${c.id}">下載 PDF</button></span></div>`; }).join('')}</div>` : '';
  const pend = !x.any ? '<div class="pm-empty"><b>圖面和簽認的內容相同</b><span>直接回平面圖修改，這裡會自動列出差異和金額。</span></div>' : `<div class="co-box">
      ${money.map(r => dealRow(r, ix(r), ro)).join('')}
      ${free.length ? `<details class="co-free" data-codet="free" ${coOpen.has('free') || !money.length ? 'open' : ''}><summary>不影響金額的調整 ${free.length} 項</summary>${free.map(r => dealRow(r, ix(r), ro)).join('')}</details>` : ''}
      ${(dr.adj || []).map(a => `<div class="co-row adj" data-adj="${a.id}"><i class="co-n">＋</i><div class="co-t"><input class="pm-in" data-adjf="name" value="${esc(a.name)}" placeholder="例如：水電拆改費" aria-label="項目名稱"></div><div class="co-a"><input class="pm-in num" type="number" inputmode="numeric" data-adjf="amt" value="${a.amt || ''}" placeholder="金額" aria-label="金額，減帳請填負數">${ro ? '' : `<button class="icon-btn" data-deal="adjdel" aria-label="刪除這項">${IC.close}</button>`}</div></div>`).join('')}
      ${ro ? '' : `<div class="co-add"><button class="btn sm" data-deal="adj">${IC.plus}加一筆費用或折讓</button>${redo.filter(r => !(dr.adj || []).some(a => a.name.startsWith(r.name))).map(r => `<button class="btn sm" data-deal="adj" data-name="${esc(r.name)}費">${IC.plus}${esc(r.name)}費</button>`).join('')}</div>`}
      ${imp && imp.rows.length ? `<div class="co-sch"><h4>工期影響</h4>${imp.rows.map(r => `<label><span>${esc(r.name)}${r.redo ? '<em class="co-warn">已完工</em>' : ''}</span><span>${r.from ? `${r.from} 天 → ` : ''}<input class="pm-in num" type="number" min="0" data-coday="${r.k}" value="${r.to}" aria-label="${esc(r.name)}天數"> 天</span></label>`).join('')}</div>` : ''}
      <div class="co-sum"><div class="kv"><span>小計</span><b>${nts(x.sub)}</b></div><div class="kv"><span>管理費 ${d.base.feePct}%${d.base.tax === false ? '' : '與營業稅 5%'}（依合約）</span><b>${nts(x.fee + x.tax)}</b></div><div class="kv big"><span>${x.net < 0 ? '追減' : '追加'}合計</span><b class="${x.net < 0 ? 'neg' : 'pos'}">${nts(x.net) || 'NT$ 0'}</b></div><div class="kv"><span>變更後總價</span><b>${nt(now + x.net)}</b></div>${imp ? `<div class="kv"><span>完工日</span><b>${imp.days ? `${md(imp.end0)} → ${md(imp.end1)}（${imp.days > 0 ? '延後' : '提前'} ${Math.abs(imp.days)} 天）` : `${md(imp.end0)}，不變`}</b></div>` : ''}</div>
      ${ro ? '' : `<input class="pm-in" data-dealf="note" value="${esc(dr.note || '')}" placeholder="變更原因，例如：屋主希望主臥加大衣櫃" aria-label="變更原因" maxlength="80">
      <div class="row-btns"><button class="btn btn-primary" data-deal="sign">請屋主簽認 ${coNo()}</button><button class="btn" data-deal="draftpdf">下載待簽 PDF</button><button class="btn btn-ghost" data-deal="undoall">全部撤回</button></div>`}</div>`;
  return `<h2 class="first">合約與變更</h2><div class="co-head"><div><span>合約金額</span><b>${nt(d.total)}</b><small>${esc(d.date)} ${esc(d.client || '')}</small></div><div><span>已簽變更 ${d.cos.length} 張</span><b>${nts(now - d.total) || 'NT$ 0'}</b><small>${d.cos.length ? `最近一次 ${esc(d.cos.at(-1).date)}` : '還沒有變更單'}</small></div><div class="hl"><span>目前總價</span><b>${nt(now)}</b><small>${x.any ? `另有未簽認 ${nts(x.net)}` : '圖面與簽認內容一致'}</small></div></div>
    ${x.any ? `<h3>還沒簽認的變更</h3>` : ''}${pend}${signed}${!ro && !d.cos.length ? '<div class="row-btns" style="margin-top:10px"><button class="btn btn-ghost" data-deal="unlock">解除合約鎖定</button></div>' : ''}`;
}
const shortHash = h => (h || '').slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1-');
// checks each signed change order against its fingerprint, including the signature and drawing if they are loaded
async function checkCos() {
  let news = false;
  for (const c of P.deal?.cos || []) {
    const sig = JSON.stringify([c.rows, c.net, c.sign, c.files, Object.keys(c.files || {}).filter(id => IMGS[id]).length]); if (coOk.get(c.id)?.sig === sig) continue;
    let ok = await seal(c) === c.hash; for (const [id, h] of Object.entries(c.files || {})) if (IMGS[id] && await digest(IMGS[id]) !== h) ok = false;
    coOk.set(c.id, { sig, ok }); news = true;
  }
  if (news && tab === 'pm' && !busy()) renderPm();
}
function openLock() {
  const lv = new Set(floorSheets().map(s => s.id)), first = pmSheet().id, sheets = P.sheets.filter(s => s.walls.length || s.rooms.length), pick = s => s.id === first || (lv.has(s.id) && s.level?.name !== pmSheet().level?.name && lv.has(first));
  $('#dealBody').innerHTML = `<div class="dlg-in"><h2>鎖定為合約版</h2><p>目前的圖面、數量和單價會成為之後計算追加減的基準。鎖定後仍然可以自由改圖。</p>
    <h3>哪些圖面屬於這份合約</h3><div class="pdf-opts">${sheets.map(s => `<label class="chk"><input type="checkbox" data-locksheet="${s.id}" ${pick(s) ? 'checked' : ''}>${esc(s.no)} ${esc(s.title)}　${nt(withSheet(s, () => estimate().total))}</label>`).join('')}</div><p class="note sm">同一層樓的平面和天花圖只勾一張，不同樓層才一起勾，避免重複計價。</p>
    <div class="fields two"><div class="f"><label for="lkClient">屋主姓名</label><input id="lkClient" maxlength="20" autocomplete="off"></div><div class="f"><label for="lkFirm">設計公司</label><input id="lkFirm" value="${esc(P.firm || '')}" maxlength="24" placeholder="顯示在圖框與變更單"></div></div>
    <div class="fields two" style="margin-top:10px"><div class="f"><label for="lkTotal">合約總價（議價後，含稅）</label><input id="lkTotal" type="number" inputmode="numeric" min="0"></div><div class="f"><label for="lkDate">簽約日</label><input id="lkDate" type="date" value="${fromDate(new Date())}"></div></div><p class="note sm" id="lkNote"></p>
    <div class="row-btns" style="margin-top:14px"><button class="btn btn-primary" data-dd="lock">鎖定</button><button class="btn" data-dd="close">取消</button></div></div>`;
  let typed = false; const upd = () => { const t = lockCalc(); if (!typed) $('#lkTotal').value = t; const v = +$('#lkTotal').value || 0; $('#lkNote').textContent = `依圖面計算 ${nt(t)}${v && v !== t ? `，議價差 ${nts(v - t)}` : ''}`; $('[data-dd="lock"]').disabled = !t || !v; };
  $('#dealBody').oninput = e => { if (e.target.id === 'lkTotal') typed = true; upd(); }; upd(); $('#dealDlg').showModal();
}
const lockIds = () => $$('[data-locksheet]').filter(c => c.checked).map(c => c.dataset.locksheet);
const lockCalc = () => { const sub = lockIds().reduce((a, id) => a + withSheet(P.sheets.find(s => s.id === id), () => estimate().sub), 0), fee = Math.round(sub * (P.feePct ?? 10) / 100); return sub + fee + (P.tax === false ? 0 : Math.round((sub + fee) * .05)); };
function baseNow(ids) {
  const used = {}; for (const id of ids) { const sh = P.sheets.find(s => s.id === id); if (sh) withSheet(sh, () => estimate().lines.forEach(l => { if (!l.x) used[l.key] = l.price; })); }
  // unit prices are written into the project, so a later change to the default price list cannot move a signed contract
  P.prices = { ...used, ...(P.prices || {}) };
  return { at: Date.now(), prices: { ...P.prices }, feePct: P.deal?.base.feePct ?? P.feePct ?? 10, tax: P.deal ? P.deal.base.tax : P.tax !== false, sheets: ids.map(id => P.sheets.find(s => s.id === id)).filter(Boolean).map(snapshot) };
}
function lockDeal() {
  const ids = lockIds(), calc = lockCalc(), total = Math.round(+$('#lkTotal').value || 0); if (!ids.length || !total) return; const client = $('#lkClient').value.trim(), date = $('#lkDate').value || fromDate(new Date()), firm = $('#lkFirm').value.trim();
  pmEdit(() => { P.firm = firm || P.firm; const base = baseNow(ids); P.deal = { date, client, sheets: ids, calc, total, base, cos: [], draft: { note: '', adj: [], days: {} } }; });
  $('#dealDlg').close(); flash('合約版已鎖定，之後改圖會自動算追加減');
}
/* signing */
const pad = { strokes: [], cur: null, photo: null, how: 'pen' };
function openSign() {
  const x = dealDiff(); if (!x?.any) return; Object.assign(pad, { strokes: [], cur: null, photo: null, how: 'pen' });
  $('#dealBody').innerHTML = `<div class="dlg-in"><h2 tabindex="-1" autofocus>變更單 ${coNo()}</h2><div class="sg-sum"><div><span>${x.net < 0 ? '追減' : '追加'}金額</span><b class="${x.net < 0 ? 'neg' : 'pos'}">${nts(x.net) || 'NT$ 0'}</b></div><div><span>變更後總價</span><b>${nt(dealTotal() + x.net)}</b></div>${x.imp ? `<div><span>完工日</span><b>${md(x.imp.end1)}${x.imp.days ? `（${x.imp.days > 0 ? '+' : '−'}${Math.abs(x.imp.days)} 天）` : ''}</b></div>` : ''}</div>
    <ol class="sg-list">${x.rows.map(r => `<li><span>${esc(r.label)}<small>${esc([r.room, r.detail].filter(Boolean).join('，'))}</small></span><b>${r.amt ? nts(r.amt) : '—'}</b></li>`).join('')}${(P.deal.draft.adj || []).filter(a => +a.amt).map(a => `<li><span>${esc(a.name || '其他費用')}</span><b>${nts(+a.amt)}</b></li>`).join('')}</ol><p class="note sm">項目金額未含管理費與稅。</p>
    <div class="seg seg-full" role="group" aria-label="簽認方式"><button data-how="pen" aria-pressed="true">現場簽名</button><button data-how="photo" aria-pressed="false">上傳回簽照片</button></div>
    <div id="sgPen"><canvas id="sgCv" aria-label="在這裡簽名"></canvas><button class="btn btn-ghost sm" data-dd="clear">清除重簽</button></div>
    <div id="sgPhoto" hidden><label class="btn">選擇照片<input type="file" id="sgFile" accept="image/*" hidden></label><img id="sgPrev" alt="回簽照片" hidden></div>
    <div class="f"><label for="sgName">簽認人姓名</label><input id="sgName" value="${esc(P.deal.client || '')}" maxlength="20" autocomplete="off"></div><p class="note sm">簽認後這張變更單的內容就固定下來。要再調整，請另開一張。</p><p class="note" id="sgMsg" role="alert"></p>
    <div class="row-btns"><button class="btn btn-primary" data-dd="sign">同意變更並簽認</button><button class="btn" data-dd="close">先不簽</button></div></div>`;
  $('#dealBody').oninput = null; $('#dealDlg').showModal(); padInit();
}
function padInit() {
  const c = $('#sgCv'), r = c.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); c.width = r.width * k; c.height = r.height * k; const g = c.getContext('2d'); g.scale(k, k);
  const at = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const paint = () => { g.clearRect(0, 0, r.width, r.height); g.strokeStyle = '#1B2A6B'; g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; for (const s of pad.strokes) { g.beginPath(); s.forEach(([x, y], i) => { const p = s[i - 1]; if (!p) g.moveTo(x, y); else g.quadraticCurveTo(p[0], p[1], (p[0] + x) / 2, (p[1] + y) / 2); }); if (s.length === 1) g.lineTo(s[0][0] + .1, s[0][1]); g.stroke(); } };
  c.onpointerdown = e => { e.preventDefault(); $('#sgMsg').textContent = ''; if (pad.cur) return; try { c.setPointerCapture(e.pointerId); } catch (er) { /* synthetic events have no capture */ } pad.cur = e.pointerId; pad.strokes.push([at(e)]); paint(); };
  c.onpointermove = e => { if (pad.cur !== e.pointerId) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) pad.strokes.at(-1).push(at(q)); paint(); };
  c.onpointerup = c.onpointercancel = e => { if (pad.cur === e.pointerId) pad.cur = null; }; pad.clear = () => { pad.strokes = []; paint(); };
}
function inkPng() {
  const c = $('#sgCv'), k = c.width / c.getBoundingClientRect().width, ps = pad.strokes.flat(), m = 6, x0 = Math.min(...ps.map(q => q[0])) - m, y0 = Math.min(...ps.map(q => q[1])) - m, w = Math.max(...ps.map(q => q[0])) + m - x0, h = Math.max(...ps.map(q => q[1])) + m - y0, o = document.createElement('canvas');
  o.width = Math.ceil(w * k); o.height = Math.ceil(h * k); o.getContext('2d').drawImage(c, -x0 * k, -y0 * k); return o.toDataURL('image/png');
}
const inkLen = () => pad.strokes.reduce((a, s) => a + s.reduce((b, q, i) => i ? b + Math.hypot(q[0] - s[i - 1][0], q[1] - s[i - 1][1]) : 0, 0), 0);
async function photoData(file, max = 1400) {
  const url = URL.createObjectURL(file);
  try { const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }), k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); } finally { URL.revokeObjectURL(url); }
}
// the change order as it stands: a draft while id is empty
function coDraft() {
  const x = dealDiff(), d = P.deal, dr = d.draft || {}, before = dealTotal();
  return { no: coNo(), date: fromDate(new Date()), note: dr.note || '', client: d.client || '', contract: d.total, before, rows: x.rows.map(({ revert, key, col, ...r }) => clone(r)), adj: (dr.adj || []).filter(a => +a.amt).map(a => ({ name: a.name || '其他費用', amt: +a.amt })), sub: x.sub, fee: x.fee, tax: x.tax, feePct: d.base.feePct, net: x.net, after: before + x.net,
    tasks: x.imp ? x.imp.rows.map(({ name, from, to, redo }) => ({ name, from, to, redo: !!redo })) : [], end0: x.imp?.end0 || '', end1: x.imp?.end1 || '', days: x.imp?.days || 0 };
}
async function signCo() {
  const msg = t => { $('#sgMsg').textContent = t; }, name = $('#sgName').value.trim(), btn = $('[data-dd="sign"]');
  if (pad.how === 'pen' && inkLen() < 40) return msg('請先在框內簽名。'); if (pad.how === 'photo' && !pad.photo) return msg('請先選擇回簽的照片。'); if (!name) { $('#sgName').focus(); return msg('請填寫簽認人姓名。'); }
  btn.disabled = true;
  try {
    const x = dealDiff(), co = { id: uid(), at: Date.now(), ...coDraft() }, sig = uid(), files = {}, add = {};
    add[sig] = pad.how === 'pen' ? inkPng() : pad.photo; await document.fonts?.ready;
    co.plans = [...new Set(co.rows.filter(r => r.box?.length).map(r => r.sid))].map(sid => { const id = uid(); add[id] = revPage(P.sheets.find(s => s.id === sid) || P.deal.base.sheets.find(s => s.id === sid), co).c.toDataURL('image/jpeg', .82); return id; });
    for (const id of Object.keys(add)) files[id] = await digest(add[id]);
    co.sign = { name, how: pad.how, img: sig, at: Date.now() }; co.files = files; co.hash = await seal(co);
    Object.assign(IMGS, add); saveImgs();
    P.edited = true; P.at = Date.now(); P.deal.cos.push(co); if (x.imp) P.pm = { ...P.pm, tasks: x.imp.plan.tasks };
    P.deal.base = baseNow(P.deal.sheets); P.deal.draft = { note: '', adj: [], days: {} };
    // a signature cannot be undone, so the undo history starts over from here
    hist.length = 0; fut.length = 0; coOpen.clear(); changed();
    const saved = cloud.pid || await saveNow(); $('#dealDlg').close(); if (saved === false) alert('變更單已簽認，但這台裝置存不下。請立刻用「匯出 → 儲存專案檔」備份。');
    flash(`${co.no} 已簽認`); renderPm(); $(`[data-co="${co.id}"]`)?.focus();
  } catch (e) { console.error(e); msg('簽認沒有完成，請再試一次。圖面和金額都沒有變動。'); btn.disabled = false; }
}
/* change order PDF: summary, itemised list, marked-up drawings */
function revPage(sh, co, info = {}) {
  const full = { ...blankSheet(sh.no, sh.title), ...sh };
  return planPage(full, 'a4', { title: `${co.no} 變更圖說`, no: `${co.no}-${sh.no}`, page: 1, total: 1, date: co.date.replaceAll('-', '/'), ...info }, false, false, px => drawRev(px, co.rows, sh.id));
}
function wrap(g, str, max) { const out = []; let cur = ''; for (const ch of String(str ?? '')) { if (cur && g.measureText(cur + ch).width > max) { out.push(cur); cur = ch.trim() ? ch : ''; } else cur += ch; } out.push(cur); return out; }
async function coPages(co) {
  const pages = [], m = v => v * PD, sigIm = co.sign && IMGS[co.sign.img] ? await loadImg(IMGS[co.sign.img]).catch(() => null) : null; let g, a, y, pg;
  const T0 = (s, x, yy, size, o = {}) => { g.font = `${o.w || 400} ${m(size)}px ${FONT}`; g.fillStyle = o.c || '#23241F'; g.textBaseline = 'alphabetic'; g.textAlign = o.r ? 'right' : 'left'; g.fillText(s, m(x), m(yy)); g.textAlign = 'left'; };
  const rule = (yy, c = '#DEDDD3') => { g.strokeStyle = c; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(a.ax + 2), m(yy)); g.lineTo(m(a.ax + a.aw - 2), m(yy)); g.stroke(); };
  const date = co.date.replaceAll('-', '/');
  const stamp = q => {
    g = q.g; const tx = q.w - 10 - 64, sy = q.h - 10 - 20;
    if (co.sign) { if (co.sign.how === 'photo') T0('見回簽影本', tx + 28, sy + 13, 3, { c: '#47483F' }); else if (sigIm) { const k = Math.min(m(38) / sigIm.naturalWidth, m(13) / sigIm.naturalHeight); g.drawImage(sigIm, m(tx + 22), m(sy + 5), sigIm.naturalWidth * k, sigIm.naturalHeight * k); } T0(fitText(g, co.sign.name, m(34)), tx + 3, sy + 11, 3); T0(co.date, tx + 3, sy + 16, 2.4, { c: '#6B6B62' }); }
  };
  const page = () => { pg = newPage('a4'); a = drawFrame(pg, { title: `變更單 ${co.no}`, no: co.no, scale: '無', page: 1, total: 1, date }); pages.push(pg); stamp(pg); };
  page(); T0(`變更單 ${co.no}`, a.ax + 2, a.ay + 9, 7, { w: 700 }); T0(co.sign ? '已簽認' : '待簽認', a.ax + a.aw - 2, a.ay + 9, 4.4, { w: 700, c: co.sign ? '#2E7D5B' : REV, r: true });
  T0(`${P.name}　業主 ${co.client || '＿＿＿＿＿＿'}　日期 ${co.date}`, a.ax + 2, a.ay + 16, 3.1, { c: '#47483F' }); y = a.ay + 20; if (co.note) { g.font = `400 ${m(3.1)}px ${FONT}`; for (const l of wrap(g, `變更原因：${co.note}`, m(a.aw - 4))) { T0(l, a.ax + 2, y + 2, 3.1); y += 5; } }
  const cells = [['原合約金額', nt(co.contract)], ['本次變更前總價', nt(co.before)], [co.net < 0 ? '本次追減' : '本次追加', nts(co.net) || 'NT$ 0'], ['變更後總價', nt(co.after)], ...(co.end1 ? [['完工日', co.days ? `${md(co.end1)}（${co.days > 0 ? '+' : '−'}${Math.abs(co.days)} 天）` : `${md(co.end1)} 不變`]] : [])], cw = (a.aw - 4) / cells.length;
  y += 2; g.fillStyle = '#ECEFE3'; g.fillRect(m(a.ax + 2), m(y), m(a.aw - 4), m(15)); cells.forEach(([l, v], i) => { T0(l, a.ax + 5 + i * cw, y + 5.4, 2.6, { c: '#6B6B62' }); T0(v, a.ax + 5 + i * cw, y + 11.4, 3.5, { w: 700, c: i === 2 ? co.net < 0 ? '#2E7D5B' : REV : undefined }); }); y += 21;
  const X = [a.ax + 4, a.ax + 13, a.ax + a.aw - 4], W = [a.aw - 60], room = h => { if (y + h > a.ay + a.ah - 6) { page(); y = a.ay + 8; head(); } };
  const head = () => { T0('項次', X[0] - 1, y, 2.6, { c: '#6B6B62' }); T0('變更內容', X[1], y, 2.6, { c: '#6B6B62' }); T0('金額（未含管理費與稅）', X[2], y, 2.6, { c: '#6B6B62', r: true }); y += 2; rule(y, '#23241F'); y += 1; };
  head();
  const item = (n, title, sub, amt) => { g.font = `400 ${m(2.7)}px ${FONT}`; const ls = sub ? wrap(g, sub, m(W[0])) : [], h = 6 + ls.length * 4; room(h); T0(n, X[0], y + 4.6, 3); T0(title, X[1], y + 4.6, 3.1, { w: 500 }); T0(amt, X[2], y + 4.6, 3.1, { r: true }); ls.forEach((l, i) => T0(l, X[1], y + 8.8 + i * 4, 2.7, { c: '#47483F' })); y += h + 1; rule(y); };
  const K = { add: '新增', chg: '變更', rem: '取消' };
  co.rows.forEach((r, i) => item(String(i + 1), `${K[r.kind]}　${r.label}${r.room && r.room !== r.label ? `（${r.room}）` : ''}`, [r.detail, r.amt ? r.parts.filter(p => p.amt).map(p => `${p.name}${p.dq ? ` ${p.dq > 0 ? '+' : '−'}${fq(Math.abs(p.dq))} ${p.unit}` : ''} ${nts(p.amt)}`).join('；') : ''].filter(Boolean).join('｜'), r.amt ? nts(r.amt) : '不影響金額'));
  co.adj.forEach((r, i) => item(String(co.rows.length + i + 1), r.name, '', nts(r.amt)));
  room(26); y += 2; for (const [l, v, b] of [['小計', nts(co.sub)], [`工程管理費 ${co.feePct}%`, nts(co.fee)], ...(co.tax ? [['營業稅 5%', nts(co.tax)]] : []), [co.net < 0 ? '追減合計' : '追加合計', nts(co.net) || 'NT$ 0', 1]]) { y += b ? 6 : 5; T0(l, X[2] - 60, y, b ? 3.6 : 3, { w: b ? 700 : 400 }); T0(v || 'NT$ 0', X[2], y, b ? 3.8 : 3, { w: b ? 700 : 400, r: true }); }
  if (co.tasks.length) { y += 9; room(10 + co.tasks.length * 5); T0('工期調整', X[1], y, 3.1, { w: 700 }); for (const t of co.tasks) { y += 5; T0(`${t.name}：${t.from ? `${t.from} 天 → ` : ''}${t.to} 天${t.redo ? '（原工項已完工，另排拆改）' : ''}`, X[1], y, 2.9); } }
  if (co.sign) T0(`${co.sign.how === 'photo' ? '回簽' : '現場簽名'}　${new Date(co.sign.at).toLocaleString('zh-TW', { hour12: false })}　驗證碼 ${shortHash(co.hash)}`, a.ax + 2, a.ay + a.ah - 1, 2.5, { c: '#6B6B62' });
  const pics = co.sign ? (co.plans || []).map(id => IMGS[id]).filter(Boolean) : null;
  if (pics) for (const d of pics) { const im = await loadImg(d), q = newPage('a4'); q.g.drawImage(im, 0, 0, q.c.width, q.c.height); stamp(q); pages.push(q); }
  else for (const sid of new Set(co.rows.filter(r => r.box?.length).map(r => r.sid))) { const sh = P.sheets.find(s => s.id === sid); if (sh) pages.push(revPage(sh, co)); }
  if (co.sign?.how === 'photo' && sigIm) { const q = newPage('a4'), b = drawFrame(q, { title: `${co.no} 回簽影本`, no: co.no, scale: '無', page: 1, total: 1, date }), k = Math.min(m(b.aw) / sigIm.naturalWidth, m(b.ah) / sigIm.naturalHeight); q.g.drawImage(sigIm, m(b.ax) + (m(b.aw) - sigIm.naturalWidth * k) / 2, m(b.ay), sigIm.naturalWidth * k, sigIm.naturalHeight * k); pages.push(q); }
  return pages;
}
async function saveCoPdf(co) {
  flash('正在產生變更單 PDF');
  try { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); await document.fonts?.ready; savePages(await coPages(co), 'a4', `${P.code}-變更單-${co.no}${co.sign ? '' : '-待簽'}.pdf`); }
  catch (e) { console.error(e); alert('產生 PDF 失敗，請確認網路連線後再試一次。'); }
}
$('#pmPage').addEventListener('click', e => {
  const b = e.target.closest('[data-deal]'); if (!b) return; const k = b.dataset.deal, d = P.deal;
  if (k === 'pdf') { saveCoPdf(d.cos.find(c => c.id === b.dataset.co)); return; } if (readOnly()) return;
  if (k === 'lock') openLock();
  if (k === 'sign') openSign();
  if (k === 'draftpdf') saveCoPdf(coDraft());
  if (k === 'unlock' && confirm('解除合約鎖定？圖面不會變動，但會停止計算追加減。')) pmEdit(() => { delete P.deal; });
  if (k === 'undo') { const r = dealDiff().rows.find(x => x.key === b.dataset.key); if (r?.revert) { pmEdit(() => { r.revert(); sel = null; }); flash(`已撤回「${r.label}」`); } }
  if (k === 'undoall' && confirm('把圖面還原成上次簽認的內容？可以用「復原」找回。')) pmEdit(() => { for (const s of d.base.sheets) { const live = P.sheets.find(x => x.id === s.id); if (live) { for (const f of [...KEEP, 'extras', 'estOff']) { if (s[f] == null) delete live[f]; else live[f] = clone(s[f]); } } else P.sheets.push({ ...blankSheet(s.no, s.title), ...clone(s) }); } P.prices = { ...P.prices, ...d.base.prices }; d.draft = { note: '', adj: [], days: {} }; sel = null; });
  if (k === 'adj') pmEdit(() => { const dr = (d.draft = d.draft || {}); (dr.adj = dr.adj || []).push({ id: uid(), name: b.dataset.name || '', amt: 0 }); });
  if (k === 'adj') { const rows = $$('[data-adj]'), i = rows.at(-1)?.querySelector(b.dataset.name ? '[data-adjf="amt"]' : '[data-adjf="name"]'); i?.focus(); }
  if (k === 'adjdel') { const id = b.closest('[data-adj]').dataset.adj; pmEdit(() => { d.draft.adj = d.draft.adj.filter(a => a.id !== id); }); }
});
$('#pmPage').addEventListener('change', e => {
  const i = e.target, d = P.deal; if (!d) return; const dr = (d.draft = d.draft || {});
  if (i.dataset.dealf) pmEdit(() => { dr.note = i.value.trim(); }, true);
  if (i.dataset.adjf) { const a = dr.adj.find(x => x.id === i.closest('[data-adj]').dataset.adj); pmEdit(() => { a[i.dataset.adjf] = i.dataset.adjf === 'amt' ? Math.round(+i.value || 0) : i.value.trim(); }, i.dataset.adjf === 'name'); }
  if (i.dataset.coday) pmEdit(() => { (dr.days = dr.days || {})[i.dataset.coday] = Math.max(0, Math.round(+i.value || 0)); });
});
$('#pmPage').addEventListener('toggle', e => { const k = e.target.dataset?.codet; if (k) e.target.open ? coOpen.add(k) : coOpen.delete(k); }, true);
$('#dealDlg').addEventListener('click', e => {
  const b = e.target.closest('[data-dd],[data-how]'); if (!b) return; const k = b.dataset.dd;
  if (b.dataset.how) { pad.how = b.dataset.how; $$('#dealDlg [data-how]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#sgPen').hidden = pad.how !== 'pen'; $('#sgPhoto').hidden = pad.how !== 'photo'; }
  if (k === 'close') $('#dealDlg').close(); if (k === 'lock') lockDeal(); if (k === 'clear') pad.clear(); if (k === 'sign') signCo();
});
$('#dealDlg').addEventListener('change', async e => { if (e.target.id !== 'sgFile' || !e.target.files[0]) return; try { pad.photo = await photoData(e.target.files[0]); const im = $('#sgPrev'); im.src = pad.photo; im.hidden = false; } catch (er) { $('#sgMsg').textContent = '無法讀取這張照片，請改用 JPG 或 PNG。'; } });
$('#dealChip').onclick = () => { setTab('pm'); $('#pmPage').scrollTop = 0; };

/* ============ project management ============ */
let pmOpen = null, pmPhotoFor = null;
const pmSheet = () => P.sheets.find(s => s.id === P.pm?.sheet) || P.sheets.find(s => s.walls.length) || P.sheets[0];
function pmStats(sh) {
  return withSheet(sh, () => ({ ping: S.rooms.reduce((a, r) => a + roomArea(r), 0) / PING, baths: S.rooms.filter(r => /浴|衛|廁/.test(r.name)).length, tileRooms: S.rooms.filter(r => r.tile || ['tile', 'stone', 'slate', 'terrazzo'].includes(r.floor)).length, ac: S.mep.filter(m => m.kind === 'ac').length, cabs: S.items.filter(i => CAB_KINDS.includes(i.kind)).length }));
}
const pctSum = pm => Math.round(pm.pays.reduce((a, p) => a + p.pct, 0) * 100) / 100;
const pmTotal = () => withSheet(pmSheet(), () => estimate().total);
const md = s => { const d = toDate(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
function renderPm() {
  const el = $('#pmIn'), ro = readOnly();
  if (!P.pm) {
    const st = pmStats(pmSheet());
    el.innerHTML = `<h1>工程管理</h1><p class="lede">鎖定合約、追蹤改圖造成的追加減，並依圖面排出工期、拍照驗收和請款。</p>
      ${dealHtml(ro)}<h2>工程進度</h2><div class="pm-empty"><b>依 ${esc(pmSheet().no)} ${esc(pmSheet().title)} 建立工程排程</b><span>${st.ping.toFixed(1)} 坪，${st.baths} 間浴室，${st.cabs} 座櫃體，${st.ac} 台冷氣。工期是常見住宅翻修的估算，建立後都可以調整。</span>
      ${ro ? '' : '<button class="btn btn-primary" data-pm="create">建立工程排程</button>'}</div>`;
    if (ro) $$('#pmIn input').forEach(i => { i.disabled = true; }); checkCos(); return;
  }
  const pm = P.pm, sc = schedule(pm, !!pm.sundays), t0 = toDate(sc.start), span = Math.max(1, (toDate(sc.end) - t0) / 864e5 + 1), x = s => ((toDate(s) - t0) / 864e5) / span * 100;
  const today = fromDate(new Date()), tx = today >= sc.start && today <= sc.end ? x(today) : null, deal = P.deal, total = deal ? deal.total : pmTotal(), bill = billing(pm.pays, total, deal?.cos), pays = bill.rows;
  const weeks = []; for (let d = new Date(t0); d <= toDate(sc.end); d.setDate(d.getDate() + 7)) weeks.push(fromDate(d));
  const doneN = pm.tasks.filter(t => t.done).length;
  el.innerHTML = `<h1>工程管理</h1>${dealHtml(ro)}<h2>工程進度</h2><p class="lede" style="margin-bottom:12px">施工順序依前置工項自動排定（週日${pm.sundays ? '照常' : '不'}施工）。點一個工項可以設定工班、勾選驗收項目並拍照存證。</p>
    <div class="pm-head">
      <div class="f"><label>開工日</label><input type="date" data-pmf="start" value="${pm.start}"></div>
      <div class="f"><label>估價依據</label><select data-pmf="sheet" ${deal ? 'disabled title="合約已鎖定"' : ''}>${P.sheets.map(s => `<option value="${s.id}" ${s === pmSheet() ? 'selected' : ''}>${esc(s.no)} ${esc(s.title)}</option>`).join('')}</select></div>
      <label class="chk"><input type="checkbox" data-pmf="sundays" ${pm.sundays ? 'checked' : ''}>週日施工</label>
      <div class="pm-sum"><b>${md(sc.start)} 開工，${md(sc.end)} 完工</b><span>共 ${sc.days} 天，完成 ${doneN} / ${pm.tasks.length} 項</span></div>
    </div>
    <div class="gantt" role="table" aria-label="工程進度">
      <div class="g-row g-headrow"><span class="g-name">工項</span><div class="g-track">${weeks.map(w => `<i class="g-week" style="left:${x(w)}%">${md(w)}</i>`).join('')}</div></div>
      ${sc.rows.map(({ t, start, end }) => { const ok = t.checks.filter(c => c.ok).length; return `<div class="g-row ${pmOpen === t.id ? 'open' : ''}" data-task="${t.id}" role="row"><button class="g-name" data-pmopen="${t.id}"><b>${t.done ? '✓ ' : ''}${esc(t.name)}</b><small>${esc(t.crew || '尚未指派工班')}</small></button>
        <div class="g-track">${tx != null ? `<i class="g-today" style="left:${tx}%"></i>` : ''}<i class="g-bar ${t.done ? 'done' : ''}" style="left:${x(start)}%;width:${Math.max(1.5, (toDate(end) - toDate(start)) / 864e5 + 1) / span * 100}%"></i><span class="g-dates">${md(start)}–${md(end)}，${t.days} 天，驗收 ${ok}/${t.checks.length}</span></div></div>
        ${pmOpen === t.id ? pmTaskHtml(t, ro) : ''}`; }).join('')}
    </div>
    ${ro ? '' : '<div class="row-btns" style="margin-top:12px"><button class="btn" data-pm="addTask">新增工項</button><button class="btn btn-ghost" data-pm="regen">依目前圖面重新產生</button></div>'}
    <h2>請款</h2><p class="lede" style="margin-bottom:12px">${deal ? `合約 ${nt(deal.total)} 依比例分期，每張簽認的變更單單獨請款。目前總價 ${nt(bill.total)}，已收 ${nt(bill.paid)}。` : `依 ${esc(pmSheet().no)} 估價總額 ${nt(total)}（含管理費與稅）分期。`}</p>
    <div class="table pm-pays"><div class="tr head"><span>期別</span><span>比例</span><span>請款時間點</span><span>金額</span><span>狀態</span></div>
      ${pays.map(p => { const at = sc.rows.find(r => r.t.id === p.after); const st = `<span class="num"><b>${nt(p.amount)}</b>${p.less ? `<small>已扣追減 ${nt(p.less)}</small>` : ''}</span><span><button class="pay-st ${p.paid ? 'paid' : ''}" data-paytoggle="${p.id}">${p.paid ? `已收款 ${p.paidAt ? md(p.paidAt) : ''}` : '未收款'}</button><button class="btn btn-ghost sm" data-payprint="${p.id}">請款單</button></span>`; if (p.co) return `<div class="tr"><span>${esc(p.name)}</span><span>追加</span><span>簽認後請款</span>${st}</div>`; return `<div class="tr" data-pay="${p.id}"><span><input class="pm-in" data-payf="name" value="${esc(p.name)}" aria-label="期別名稱"></span><span><input class="pm-in num" type="number" data-payf="pct" value="${p.pct}" min="0" max="100" aria-label="比例"> %</span>
        <span><select class="pm-in" data-payf="after"><option value="" ${!p.after ? 'selected' : ''}>簽約時</option>${pm.tasks.map(t => `<option value="${t.id}" ${p.after === t.id ? 'selected' : ''}>${esc(t.name)}完成</option>`).join('')}</select><small>${at ? `預計 ${md(at.end)}` : `預計 ${md(sc.start)}`}</small></span>
        ${st}</div>`; }).join('')}
    </div>
    ${pctSum(pm) !== 100 ? `<p class="note" style="color:#B4561C">各期比例加總是 ${pctSum(pm)}%，請調整成 100%。</p>` : ''}${bill.refund ? `<p class="note" style="color:#B4561C">各期都已收款，追減款 ${nt(bill.refund)} 需要退給屋主。</p>` : ''}
    ${ro ? '' : '<div class="row-btns" style="margin-top:10px"><button class="btn" data-pm="addPay">新增請款期別</button></div>'}`;
  if (ro) $$('#pmIn input, #pmIn select').forEach(i => { i.disabled = true; }); checkCos();
}
const billNow = () => billing(P.pm.pays, P.deal ? P.deal.total : pmTotal(), P.deal?.cos);
function pmTaskHtml(t, ro) {
  const others = P.pm.tasks.filter(o => o.id !== t.id);
  return `<div class="g-detail"><div class="fields">
      <div class="f"><label>工項</label><input data-taskf="name" value="${esc(t.name)}"></div><div class="f"><label>工期</label><div class="unit"><input type="number" min="1" data-taskf="days" value="${t.days}"><em>天</em></div></div><div class="f"><label>完成</label><label class="chk"><input type="checkbox" data-taskf="done" ${t.done ? 'checked' : ''}>已完成</label></div></div>
    <div class="fields two" style="margin-top:10px"><div class="f"><label>工班或負責人</label><input data-taskf="crew" value="${esc(t.crew || '')}" placeholder="例如：陳師傅水電"></div><div class="f"><label>聯絡電話</label><input data-taskf="phone" type="tel" value="${esc(t.phone || '')}"></div></div>
    ${t.phone ? `<p class="note"><a class="link" href="tel:${esc(t.phone)}">撥打 ${esc(t.phone)}</a></p>` : ''}
    <h4>前置工項</h4><div class="pm-deps">${others.map(o => `<label class="chk"><input type="checkbox" data-dep="${o.id}" ${t.after.includes(o.id) ? 'checked' : ''}>${esc(o.name)}</label>`).join('')}</div>
    <h4>現場驗收</h4><div class="pm-checks">${t.checks.map(c => `<div class="pm-check" data-check="${c.id}"><label class="chk"><input type="checkbox" data-checkf="ok" ${c.ok ? 'checked' : ''}>${esc(c.text)}</label>
      <input class="pm-in" data-checkf="note" value="${esc(c.note || '')}" placeholder="備註"><span class="pm-ph">${c.photo && IMGS[c.photo] ? `<img src="${IMGS[c.photo]}" alt="驗收照片" data-checkview>` : ''}${ro ? '' : `<button class="btn btn-ghost sm" data-checkphoto>${c.photo ? '換照片' : '拍照'}</button>`}</span>${ro ? '' : `<button class="icon-btn" data-checkdel aria-label="刪除這項">${IC.close}</button>`}</div>`).join('')}</div>
    ${ro ? '' : `<div class="row-btns" style="margin-top:8px"><input class="pm-in" id="newCheck" placeholder="新增驗收項目"><button class="btn" data-pm="addCheck">加入</button><button class="btn danger" data-pm="delTask">刪除工項</button></div>`}</div>`;
}
// keep: text being typed in place, so the page is not redrawn under the cursor
function pmEdit(fn, keep) { commit(); fn(); changed({ keepPm: keep }); }
$('#pmPage').addEventListener('click', async e => {
  const b = e.target.closest('button,img[data-checkview]'); if (!b) return; const k = b.dataset.pm;
  if (k === 'create') { const d = new Date(); d.setDate(d.getDate() + 7); pmEdit(() => { P.pm = { ...defaultPlan(pmStats(pmSheet()), fromDate(d)), sheet: pmSheet().id }; }); return; }
  if (k === 'regen') { if (!confirm('依目前圖面重新產生工項與請款期別？已填的工班與驗收紀錄會清除。')) return; pmEdit(() => { P.pm = { ...defaultPlan(pmStats(pmSheet()), P.pm.start), sheet: P.pm.sheet, sundays: P.pm.sundays }; }); return; }
  if (k === 'addTask') { const last = P.pm.tasks.at(-1); pmEdit(() => { const t = { id: uid(), name: '新工項', days: 2, after: last ? [last.id] : [], crew: '', phone: '', done: false, checks: [] }; P.pm.tasks.push(t); pmOpen = t.id; }); return; }
  if (k === 'addPay') { pmEdit(() => P.pm.pays.push({ id: uid(), name: '新期別', pct: 0, after: '', paid: false })); return; }
  if (b.dataset.pmopen) { pmOpen = pmOpen === b.dataset.pmopen ? null : b.dataset.pmopen; renderPm(); return; }
  if (b.dataset.paytoggle) { const id = b.dataset.paytoggle, p = P.pm.pays.find(q => q.id === id) || P.deal?.cos.find(q => q.id === id), row = billNow().rows.find(q => q.id === id); pmEdit(() => { p.paid = !p.paid; p.paidAt = p.paid ? fromDate(new Date()) : undefined; p.paidAmt = p.paid ? row.amount : undefined; }); return; }
  if (b.dataset.payprint) { printPay(b.dataset.payprint); return; }
  const t = P.pm?.tasks.find(x => x.id === pmOpen); if (!t) return;
  if (k === 'addCheck') { const v = $('#newCheck').value.trim(); if (!v) return; pmEdit(() => t.checks.push({ id: uid(), text: v, ok: false })); return; }
  if (k === 'delTask') { if (!confirm(`刪除「${t.name}」？`)) return; pmEdit(() => { P.pm.tasks = P.pm.tasks.filter(x => x !== t); P.pm.tasks.forEach(x => { x.after = x.after.filter(a => a !== t.id); }); P.pm.pays.forEach(p => { if (p.after === t.id) p.after = ''; }); pmOpen = null; }); return; }
  const row = b.closest('[data-check]'), c = row && t.checks.find(x => x.id === row.dataset.check); if (!c) return;
  if (b.dataset.checkphoto != null) { pmPhotoFor = [t.id, c.id]; $('#pmPhoto').click(); return; }
  if (b.dataset.checkdel != null) { pmEdit(() => { t.checks = t.checks.filter(x => x !== c); }); return; }
  if (b.dataset.checkview != null) window.open().document.write(`<img src="${IMGS[c.photo]}" style="max-width:100%">`);
});
$('#pmPage').addEventListener('change', e => {
  const i = e.target, pm = P.pm; if (!pm) return;
  if (i.dataset.pmf) { pmEdit(() => { if (i.dataset.pmf === 'sundays') pm.sundays = i.checked; else if (i.dataset.pmf === 'start') pm.start = i.value || pm.start; else pm.sheet = i.value; }); return; }
  const pay = i.closest('[data-pay]'); if (pay && i.dataset.payf) { const p = pm.pays.find(q => q.id === pay.dataset.pay); pmEdit(() => { p[i.dataset.payf] = i.dataset.payf === 'pct' ? clamp(+i.value || 0, 0, 100) : i.value; }); return; }
  const t = pm.tasks.find(x => x.id === pmOpen); if (!t) return;
  if (i.dataset.taskf) { pmEdit(() => { const f = i.dataset.taskf; t[f] = f === 'done' ? i.checked : f === 'days' ? Math.max(1, Math.round(+i.value || 1)) : i.value; }); return; }
  if (i.dataset.dep) { pmEdit(() => { const s = new Set(t.after); i.checked ? s.add(i.dataset.dep) : s.delete(i.dataset.dep); t.after = [...s]; }); return; }
  const row = i.closest('[data-check]'), c = row && t.checks.find(x => x.id === row.dataset.check); if (!c) return;
  pmEdit(() => { if (i.dataset.checkf === 'ok') c.ok = i.checked; else c.note = i.value; }, i.dataset.checkf === 'note');
});
$('#pmPhoto').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !pmPhotoFor) return; const url = URL.createObjectURL(f);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const id = uid(); IMGS[id] = c.toDataURL('image/jpeg', .78); saveImgs();
    const [tid, cid] = pmPhotoFor, t = P.pm.tasks.find(x => x.id === tid), ch = t?.checks.find(x => x.id === cid); if (!ch) return;
    pmEdit(() => { ch.photo = id; ch.ok = true; ch.at = Date.now(); }); flash('已存入驗收照片');
  } catch (err) { alert('無法讀取這張照片。'); } finally { URL.revokeObjectURL(url); }
});
async function printPay(id) {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); await document.fonts?.ready;
  const bill = billNow(), total = bill.total, pays = bill.rows, i = pays.findIndex(p => p.id === id), p = pays[i]; if (!p) return;
  const paper = 'a4', pg = newPage(paper), a = drawFrame(pg, { title: `請款單 第 ${i + 1} 期`, no: `PAY-${String(i + 1).padStart(2, '0')}`, scale: '無', page: 1, total: 1 }), g = pg.g, m = v => v * PD;
  const paidBefore = pays.slice(0, i).filter(q => q.paid).reduce((s, q) => s + q.amount, 0), sc = schedule(P.pm, !!P.pm.sundays), at = sc.rows.find(r => r.t.id === p.after);
  const line2 = (y, l, v, big) => { g.fillStyle = '#6B6B62'; g.font = `400 ${m(3.4)}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillText(l, m(a.ax + 10), m(y)); g.fillStyle = '#23241F'; g.font = `${big ? 700 : 500} ${m(big ? 6 : 3.8)}px ${FONT}`; g.textAlign = 'right'; g.fillText(v, m(a.ax + a.aw - 10), m(y)); g.textAlign = 'left'; g.strokeStyle = '#DEDDD3'; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(a.ax + 10), m(y + 3)); g.lineTo(m(a.ax + a.aw - 10), m(y + 3)); g.stroke(); };
  g.fillStyle = '#23241F'; g.font = `700 ${m(8)}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillText('請款單', m(a.ax + 10), m(a.ay + 22));
  g.font = `400 ${m(3.4)}px ${FONT}`; g.fillStyle = '#47483F'; g.fillText(`${P.name}（${P.code}）　開立日期 ${today()}`, m(a.ax + 10), m(a.ay + 32));
  let y = a.ay + 50;
  for (const [l, v, big] of [['請款期別', `第 ${i + 1} 期：${p.name}`], ['請款條件', p.co ? `變更單 ${p.co} 已簽認` : at ? `${at.t.name}完成（預計 ${at.end}）` : '簽約時'], [P.deal?.cos.length ? '目前總價（合約加已簽變更）' : '工程總價（含管理費與稅）', nt(total)], p.co ? ['合約金額', nt(P.deal.total)] : ['本期比例', `合約 ${p.pct}%${p.less ? `，已扣追減 ${nt(p.less)}` : ''}`], ['前期已收款', nt(paidBefore)], ['本期請款金額', nt(p.amount), true]]) { line2(y, l, v, big); y += big ? 16 : 12; }
  g.fillStyle = '#47483F'; g.font = `400 ${m(3)}px ${FONT}`; ['請於收到請款單後 7 日內付款。', '付款資訊與發票開立方式請依合約約定。'].forEach((t2, k) => g.fillText(t2, m(a.ax + 10), m(y + 8 + k * 6)));
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: paper, compress: true }), [w, h] = PAPER[paper];
  doc.addImage(pg.c.toDataURL('image/jpeg', .92), 'JPEG', 0, 0, w, h, undefined, 'FAST'); doc.save(`${P.code}-請款單-第${i + 1}期.pdf`);
}
function pmRows() {
  if (!P.pm) return null; const sc = schedule(P.pm, !!P.pm.sundays);
  return sc.rows.map(({ t, start, end }) => [t.name, t.crew || '', start, end, `${t.days}`, `${t.checks.filter(c => c.ok).length} / ${t.checks.length}${t.done ? '，已完成' : ''}`]);
}

/* ============ lighting ============ */
const LS = .01; // three.js light units per candela, so exposure stays in a comfortable range
const fxOf = m => FX[m.fx] || FX.down;
const lumOf = m => m.off ? 0 : (m.lm ?? fxOf(m).lm) * (m.fx === 'strip' ? (m.len ?? FX.strip.len) / 1000 : 1) * (m.dim ?? 100) / 100;
function kelvin(K) {
  const t = K / 100, r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -.1332), g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -.0755), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}
function candela(m) {
  const k = m.fx || 'down', lm = lumOf(m);
  if (k === 'down' || k === 'spot') { const half = (m.beam ?? fxOf(m).beam) * Math.PI / 360; return lm * .85 / (2 * Math.PI * (1 - Math.cos(half))); }
  return lm / (4 * Math.PI) * (k === 'ceil' ? 1.5 : 1);
}
// horizontal illuminance in lux at a point (mm): direct light only, walls are ignored
function luxAt(x, y, z, list) {
  let E = 0;
  for (const m of list) {
    const k = m.fx || 'down', lm = lumOf(m); if (!lm) continue;
    if (k === 'strip') { const r2 = ((x - m.x) ** 2 + (y - m.y) ** 2) / 1e6 + ((lightH(m) + 200 - z) / 1000) ** 2; E += lm * .35 / (4 * Math.PI) / r2; continue; }
    const h = (lightH(m) - z) / 1000; if (h <= .05) continue;
    const d2 = ((x - m.x) ** 2 + (y - m.y) ** 2) / 1e6 + h * h, cos = h / Math.sqrt(d2);
    let I = candela(m);
    if (k === 'down' || k === 'spot') { const th = Math.acos(cos) * 180 / Math.PI, half = (m.beam ?? fxOf(m).beam) / 2; I *= th <= half ? 1 : Math.max(0, 1 - (th - half) / (half * .6)); }
    E += I * cos / d2;
  }
  return E;
}
// ceilings: flat (平釘), a lowered perimeter band around a raised centre (四周降板, optionally with a cove light), or none (不做天花)
const CEIL_T = { flat: '平釘天花', drop: '四周降板', open: '不做天花' };
const ceilOf = r => ({ type: 'flat', h: 2700, drop: 300, band: 600, cove: false, coveLm: 600, ...(r.ceil || {}) });
const slabH = () => Math.max(2400, ...S.walls.map(w => w.h));
function ceilAt(x, y) {
  const r = roomAt(x, y); if (!r) return slabH(); const c = ceilOf(r);
  if (c.type === 'open') return slabH();
  if (c.type === 'drop' && !r.pts && (x < r.x + c.band || x > r.x + r.w - c.band || y < r.y + c.band || y > r.y + r.h - c.band)) return c.h - c.drop;
  return c.h;
}
const lightH = m => Math.min(m.h, ceilAt(m.x, m.y));
function drawCeil(px) {
  for (const r of S.rooms) {
    const c = ceilOf(r), [cx, cy] = roomCenter(r), big = Math.min(r.w, r.h) * VV.s > 84;
    if (c.type === 'drop' && !r.pts) {
      const b = c.band; C.fillStyle = 'rgba(120,118,108,.14)'; C.beginPath(); C.rect(r.x, r.y, r.w, r.h); C.rect(r.x + b, r.y + b, r.w - 2 * b, r.h - 2 * b); C.fill('evenodd');
      C.strokeStyle = 'rgba(60,60,55,.7)'; C.lineWidth = 1.2 * px; C.setLineDash([8 * px, 4 * px]); C.strokeRect(r.x + b, r.y + b, r.w - 2 * b, r.h - 2 * b); C.setLineDash([]);
      if (c.cove) { C.strokeStyle = '#C7772B'; C.lineWidth = 2 * px; C.setLineDash([2 * px, 3 * px]); C.strokeRect(r.x + b + 100, r.y + b + 100, r.w - 2 * b - 200, r.h - 2 * b - 200); C.setLineDash([]); }
      if (big) { txt(`CH ${fmt(c.h)}`, cx, cy - 30 * px, 10 * px, { weight: 600, color: '#4B4C45', halo: true }); txt(`CH ${fmt(c.h - c.drop)}${c.cove ? '　燈槽' : ''}`, cx, r.y + b / 2, 9.5 * px, { color: COL.muted, halo: true }); }
    } else if (big) txt(c.type === 'open' ? '不做天花' : `CH ${fmt(c.h)}`, cx, cy - 30 * px, 10 * px, { weight: 600, color: '#4B4C45', halo: true });
  }
}
function ceilPanel(o) {
  const c = ceilOf(o), poly = !!o.pts;
  return `<div class="sec"><h3>天花板</h3><div class="seg seg-full" role="group" aria-label="天花形式">${Object.entries(CEIL_T).map(([k, l]) => `<button data-ceilt="${k}" aria-pressed="${c.type === k}" ${k === 'drop' && poly ? 'disabled title="多邊形空間目前只支援平釘或不做天花"' : ''}>${l}</button>`).join('')}</div>
    ${c.type === 'open' ? '<p class="note">保留原始樓板，管線外露，3D 會以樓板高度呈現。</p>' : `<div class="fields ${c.type === 'drop' ? '' : 'two'}" style="margin-top:12px">${ceilF('天花高度', 'h', c.h)}${c.type === 'drop' ? ceilF('降板高差', 'drop', c.drop) + ceilF('降板寬度', 'band', c.band) : ''}</div>
    ${c.type === 'drop' ? `<label class="chk" style="margin-top:10px"><input type="checkbox" data-ceilf="cove" ${c.cove ? 'checked' : ''}>間接燈槽（藏在降板內緣，往上打亮天花）</label>${c.cove ? `<div class="fields two" style="margin-top:8px">${ceilF('燈條亮度', 'coveLm', c.coveLm, 'lm/m', 50)}</div>` : ''}` : ''}
    ${c.h < 2400 ? '<p class="note" style="color:#B4561C">天花低於 240 cm，站立時會有壓迫感，建議確認樑下高度。</p>' : ''}`}</div>`;
}
const ceilF = (label, f, v, unit = 'mm', step = 10) => `<div class="f"><label>${label}</label><div class="unit"><input type="number" data-ceilf="${f}" value="${v}" step="${step}" inputmode="decimal"><em>${unit}</em></div></div>`;
insp.addEventListener('click', e => {
  const u = e.target.closest('[data-unlink]'); if (!u || readOnly()) return; const o = selObj(); if (!o) return;
  commit(); o.ctl = (o.ctl || []).filter(id => id !== u.dataset.unlink); changed();
});
insp.addEventListener('click', e => {
  const b = e.target.closest('[data-ceilt]'); if (!b || b.disabled || readOnly()) return; const o = selObj(); if (!o || sel.type !== 'rooms') return;
  commit(); o.ceil = { ...ceilOf(o), type: b.dataset.ceilt }; changed();
});
insp.addEventListener('change', e => {
  const t = e.target; if (!t.matches('[data-ceilf]')) return; const o = selObj(); if (!o || sel.type !== 'rooms') return;
  const f = t.dataset.ceilf, c = ceilOf(o); commit();
  if (f === 'cove') c.cove = t.checked; else { const v = parseFloat(t.value); if (!isFinite(v)) return; c[f] = Math.round(clamp(v, f === 'h' ? 2000 : f === 'coveLm' ? 50 : 50, f === 'h' ? 6000 : f === 'band' ? Math.min(o.w, o.h) / 2 - 300 : f === 'coveLm' ? 3000 : 1500)); }
  o.ceil = c; changed();
});
const roomLights = r => S.mep.filter(m => m.kind === 'light' && roomAt(m.x, m.y) === r);
function luxGrid(r, st = 150) {
  const ls = roomLights(r).filter(m => lumOf(m) > 0), out = [];
  for (let x = r.x + st / 2; x < r.x + r.w; x += st) for (let y = r.y + st / 2; y < r.y + r.h; y += st) if (inRoom(r, x, y)) out.push([x, y, ls.length ? luxAt(x, y, 750, ls) * 1.2 : 0]);
  return out;
}
function roomLux(r) { const g = luxGrid(r, Math.max(200, Math.sqrt(r.w * r.h / 300))); return g.length ? g.reduce((a, q) => a + q[2], 0) / g.length : 0; }
const LUX_REC = [[/廚|料理/, 300, 500], [/書|工作|辦公/, 300, 500], [/餐/, 200, 300], [/客|起居/, 150, 300], [/臥|房/, 100, 200], [/浴|衛|廁/, 150, 300], [/玄關|走道|廊|梯/, 100, 150]];
const luxRec = name => (LUX_REC.find(([re]) => re.test(name || '')) || [0, 150, 300]).slice(1);
const LUX_RAMP = [[0, [40, 52, 90]], [50, [47, 98, 176]], [150, [46, 125, 91]], [300, [214, 178, 52]], [500, [199, 106, 36]], [900, [188, 58, 58]]];
function luxColor(e, a = .42) {
  let i = 1; while (i < LUX_RAMP.length - 1 && e > LUX_RAMP[i][0]) i++;
  const [e0, c0] = LUX_RAMP[i - 1], [e1, c1] = LUX_RAMP[i], t = clamp((e - e0) / (e1 - e0), 0, 1);
  return `rgba(${c0.map((v, j) => Math.round(v + (c1[j] - v) * t)).join(',')},${a})`;
}
let luxCache = { key: '', rooms: [] };
function drawLux(px) {
  const key = JSON.stringify([S.mep.filter(m => m.kind === 'light'), S.rooms.map(r => [r.id, r.name, r.x, r.y, r.w, r.h, r.pts])]);
  if (luxCache.key !== key) luxCache = { key, rooms: S.rooms.map(r => { const g = luxGrid(r); return { r, g, avg: g.length ? g.reduce((a, q) => a + q[2], 0) / g.length : 0 }; }) };
  for (const { g } of luxCache.rooms) for (const [x, y, e] of g) { C.fillStyle = luxColor(e); C.fillRect(x - 76, y - 76, 152, 152); }
  for (const { r, avg } of luxCache.rooms) {
    const [cx, cy] = roomCenter(r), [lo, hi] = luxRec(r.name); if (Math.min(r.w, r.h) * VV.s < 84) continue;
    txt(`平均 ${Math.round(avg)} lx`, cx, cy + 28 * px, 11 * px, { weight: 700, color: avg < lo ? '#B4561C' : avg > hi * 1.4 ? '#BC3A3A' : '#2E6B4C', halo: true });
    txt(`建議 ${lo}–${hi} lx`, cx, cy + 42 * px, 9.5 * px, { color: COL.muted, halo: true });
  }
}
function buildCeil(rm, geo, f, ceils, ceilM, P3, fine) {
  const c = ceilOf(rm), H = c.type === 'open' ? slabH() : c.h;
  const plane = (x0, y0, x1, y1, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) / 1000, (y1 - y0) / 1000), ceilM); m.rotation.x = -Math.PI / 2; m.position.copy(P3((x0 + x1) / 2, (y0 + y1) / 2, h)); m.receiveShadow = fine; ceils.add(m); };
  if (c.type !== 'drop' || rm.pts) { const cg = new THREE.Mesh(geo.clone(), ceilM); cg.rotation.x = -Math.PI / 2; cg.position.set(f.position.x, H / 1000, f.position.z); cg.receiveShadow = fine; ceils.add(cg); return; }
  const { x, y, w, h } = rm, b = c.band, lo = c.h - c.drop, fasc = ceils.userData.fasc || (ceils.userData.fasc = new THREE.MeshStandardMaterial({ color: '#F1F0EB', roughness: .95, side: THREE.DoubleSide }));
  plane(x + b, y + b, x + w - b, y + h - b, c.h);
  plane(x, y, x + w, y + b, lo); plane(x, y + h - b, x + w, y + h, lo); plane(x, y + b, x + b, y + h - b, lo); plane(x + w - b, y + b, x + w, y + h - b, lo);
  const edges = [[x + b, y + b, x + w - b, y + b], [x + w - b, y + b, x + w - b, y + h - b], [x + w - b, y + h - b, x + b, y + h - b], [x + b, y + h - b, x + b, y + b]];
  for (const [x0, y0, x1, y1] of edges) {
    const L = Math.hypot(x1 - x0, y1 - y0) / 1000, m = new THREE.Mesh(new THREE.PlaneGeometry(L, c.drop / 1000), fasc);
    m.position.copy(P3((x0 + x1) / 2, (y0 + y1) / 2, lo + c.drop / 2)); m.rotation.y = -Math.atan2(y1 - y0, x1 - x0); m.receiveShadow = fine; ceils.add(m);
    if (c.cove) T.coveQ.push({ x0, y0, x1, y1, z: lo + 40, lm: c.coveLm, cx: x + w / 2, cy: y + h / 2 });
  }
}
function addLights(root, P3, fine, ceilH) {
  const glow = T.tod === 'day' ? 1.2 : T.tod === 'dusk' ? 2.4 : 3.4, shell = new THREE.MeshStandardMaterial({ color: '#E9E7E1', roughness: .45 }), dark = new THREE.MeshStandardMaterial({ color: '#2F302C', roughness: .5, side: THREE.DoubleSide });
  let n = 0, shadows = 0;
  for (const m of S.mep) {
    if (m.kind !== 'light') continue;
    const f = fxOf(m), k = m.fx || 'down', lm = lumOf(m), col = new THREE.Color(kelvin(m.cct ?? f.cct)), hh = lightH(m), rot = -(m.rot || 0) * Math.PI / 180;
    const em = lm > 0 ? new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: col, emissiveIntensity: glow * clamp(lm / 900, .35, 1.6), roughness: .4, userData: { glow: 1 } }) : shell;
    const grp = new THREE.Group(); grp.position.copy(P3(m.x, m.y, hh)); grp.rotation.y = rot; root.add(grp);
    const add = (geo, mt, y = 0) => { const o = new THREE.Mesh(geo, mt); o.position.y = y; grp.add(o); return o; };
    if (k === 'down') { add(new THREE.CylinderGeometry(.055, .055, .008, 28), shell, -.002); add(new THREE.CylinderGeometry(.042, .042, .01, 28), em, -.006); }
    else if (k === 'spot') { add(new THREE.CylinderGeometry(.03, .03, .03, 16), dark, -.015); const c2 = add(new THREE.CylinderGeometry(.035, .03, .11, 20), dark, -.08); c2.rotation.z = .5; const l2 = add(new THREE.CircleGeometry(.03, 20), em, -.12); l2.rotation.x = Math.PI / 2; l2.rotation.y = -.5; }
    else if (k === 'ceil') add(new THREE.CylinderGeometry(.24, .26, .06, 40), em, -.03);
    else if (k === 'pendant') { const top = Math.max(.05, (ceilAt(m.x, m.y) - hh) / 1000); add(new THREE.CylinderGeometry(.003, .003, top, 6), dark, top / 2); add(new THREE.CylinderGeometry(.05, .19, .2, 36, 1, true), dark, -.08); add(new THREE.SphereGeometry(.045, 20, 14), em, -.12); }
    else if (k === 'wall') add(new THREE.BoxGeometry(.16, .22, .07), em, 0);
    else if (k === 'strip') add(new THREE.BoxGeometry((m.len ?? f.len) / 1000, .015, .03), em, 0);
    if (!lm || n >= 40) continue; n++;
    const cd = candela(m) * LS, pos = grp.position;
    if (k === 'down' || k === 'spot') {
      const half = (m.beam ?? f.beam) * Math.PI / 360, sl = new THREE.SpotLight(col, cd, 0, Math.min(1.45, half * 1.35), .55, 2), tgt = new THREE.Object3D();
      sl.position.set(pos.x, pos.y - .03, pos.z); tgt.position.set(pos.x, 0, pos.z);
      if (k === 'spot') { const reach = pos.y * Math.tan(.5); tgt.position.x += Math.cos(-rot) * reach; tgt.position.z += Math.sin(-rot) * reach; }
      sl.target = tgt; root.add(sl, tgt);
      if (fine && shadows < 6) { sl.castShadow = true; sl.shadow.mapSize.set(512, 512); sl.shadow.bias = -.0006; sl.shadow.normalBias = .02; sl.shadow.camera.near = .05; shadows++; }
    } else if (k === 'strip') {
      const Lm = (m.len ?? f.len) / 1000, w = .08, ra = new THREE.RectAreaLight(col, lm / (Math.PI * Lm * w) * LS, Lm, w);
      ra.position.set(pos.x, pos.y + .02, pos.z); ra.rotation.order = 'YXZ'; ra.rotation.set(Math.PI / 2, rot, 0); root.add(ra);
    } else { const pl = new THREE.PointLight(col, cd, 0, 2); pl.position.set(pos.x, pos.y - (k === 'ceil' ? .1 : k === 'pendant' ? .14 : 0), pos.z); root.add(pl); }
  }
}
function addCoves(root, P3) {
  const col = new THREE.Color(kelvin(3000));
  for (const q of T.coveQ || []) {
    const L = Math.hypot(q.x1 - q.x0, q.y1 - q.y0), mx = (q.x0 + q.x1) / 2, my = (q.y0 + q.y1) / 2, k = 100 / Math.max(1, Math.hypot(q.cx - mx, q.cy - my));
    const ra = new THREE.RectAreaLight(col, q.lm / (Math.PI * .08) * LS, L / 1000 - .1, .08);
    ra.position.copy(P3(mx + (q.cx - mx) * k, my + (q.cy - my) * k, q.z)); ra.rotation.order = 'YXZ'; ra.rotation.set(Math.PI / 2, -Math.atan2(q.y1 - q.y0, q.x1 - q.x0), 0); root.add(ra);
  }
}
const evLabel = () => (T.ev > 0 ? '+' : '') + T.ev.toFixed(2).replace(/\.?0+$/, '') + ' EV';
function lightPanel() {
  const ls = S.mep.filter(m => m.kind === 'light'), tot = ls.reduce((a, m) => a + lumOf(m), 0);
  const rooms = S.rooms.map(r => ({ r, ls: roomLights(r) })).filter(x => x.ls.length);
  return `<div class="sec"><h3>燈光模擬</h3><div class="seg seg-full" role="group" aria-label="時段">${Object.entries(TOD).map(([k, v]) => `<button data-tod="${k}" aria-pressed="${T.tod === k}">${v.name}</button>`).join('')}</div>
    <div class="f" style="margin-top:12px"><label>曝光 <b id="evOut">${evLabel()}</b></label><input type="range" min="-2" max="2" step=".25" value="${T.ev}" data-ev aria-label="曝光補償"></div>
    <div class="kv" style="margin-top:8px"><span>燈具</span><b>${ls.length} 盞，${fmt(tot)} lm</b></div>
    <p class="note">${ls.length ? '燈具點位會真的照亮場景，切到夜間就能看氛圍。下面可以依空間開關與調光，就像現場的情境開關。' : '在平面圖用「水電點位」放燈具，選筒燈、吊燈或間接燈條，就會出現在 3D 裡。'}</p></div>
    ${S.mep.some(m => m.kind === 'switch' && ctlOf(m).length) ? `<div class="sec"><h3>開關</h3>${S.mep.filter(m => m.kind === 'switch' && ctlOf(m).length).map(sw => { const ls = ctlOf(sw), on = ls.some(l => !l.off); return `<div class="dimrow sw-row"><button class="lsw" data-swon="${sw.id}" aria-pressed="${on}" aria-label="${esc(sw.code)} 開關"><i></i></button><span class="dn"><b>${esc(sw.code)} ${esc(sw.note || '開關')}</b><small>${ls.map(l => esc(l.code)).join('、')}</small></span></div>`; }).join('')}</div>` : ''}
    ${rooms.length ? `<div class="sec"><h3>依空間調光</h3>${rooms.map(({ r, ls }) => { const on = ls.some(m => !m.off), dim = Math.round(ls.reduce((a, m) => a + (m.dim ?? 100), 0) / ls.length); return `<div class="dimrow"><button class="lsw" data-rlight="${r.id}" aria-pressed="${on}" aria-label="${esc(r.name)} 燈光開關"><i></i></button><span class="dn"><b>${esc(r.name)}</b><small>${ls.length} 盞，工作面約 ${fmt(roomLux(r))} lx</small></span><input type="range" min="5" max="100" step="5" value="${dim}" data-rdim="${r.id}" aria-label="${esc(r.name)} 調光" ${on ? '' : 'disabled'}></div>`; }).join('')}</div>` : ''}`;
}
function setRoomLights(id, fn) { const r = S.rooms.find(x => x.id === id); if (!r) return; commit(); roomLights(r).forEach(fn); changed(); }
insp.addEventListener('click', e => {
  const sb = e.target.closest('[data-swon]');
  if (sb) { const sw = S.mep.find(m => m.id === sb.dataset.swon); if (!sw) return; const on = sb.getAttribute('aria-pressed') === 'true'; commit(); ctlOf(sw).forEach(l => { if (on) l.off = true; else delete l.off; }); changed(); return; }
  const b = e.target.closest('[data-tod],[data-rlight]'); if (!b) return;
  if (b.dataset.tod) { setTod(b.dataset.tod); return; }
  const on = b.getAttribute('aria-pressed') === 'true'; setRoomLights(b.dataset.rlight, m => { if (on) m.off = true; else delete m.off; });
});
insp.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('[data-ev]')) { T.ev = +t.value; if (T.r) T.r.toneMappingExposure = TOD[T.tod].exp * 2 ** T.ev; const o = $('#evOut'); if (o) o.textContent = evLabel(); if (T.r && T.r.toneMapping === THREE.NoToneMapping) dirty3d = true; }
});
insp.addEventListener('change', e => { const t = e.target; if (t.matches('[data-rdim]')) setRoomLights(t.dataset.rdim, m => { m.dim = +t.value; }); });

/* ============ photoreal renders ============ */
// Path tracing runs on this device's GPU; finished renders go to the project's album (IndexedDB locally, Firestore for shared projects).
const SPARK = '<svg class="i" viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>';
const PTQ = { size: [[1280, 720], [1920, 1080], [2560, 1440]], spp: [[40, '快速預覽', .5, 3], [140, '提案品質', .75, 4], [500, '精緻', 1, 6]] };
const ptOpt = { size: 1, spp: 1 };
let ptJob = null;
const RDB = {};
function idb() { return RDB.p || (RDB.p = new Promise((res, rej) => { const q = indexedDB.open('zhugao-renders', 1); q.onupgradeneeded = () => q.result.createObjectStore('r', { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })); }
async function idbDo(mode, fn) { const db = await idb(); return new Promise((res, rej) => { const q = fn(db.transaction('r', mode).objectStore('r')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
const galKey = () => cloud.pid ? 'c:' + cloud.pid : 'l:' + (P.lid || 'cur');
const GAL = { key: null, list: null };
async function loadGallery() {
  const key = galKey(); let list = [];
  try { list = (await idbDo('readonly', s => s.getAll())).filter(r => r.key === key).map(({ d, ...r }) => r); } catch (e) { /* storage blocked */ }
  if (cloud.pid && cloud.fs) {
    try { const s = await cloud.mod.getDocs(cloud.mod.collection(cloud.fs, 'projects', cloud.pid, 'renders')); const have = new Set(list.map(r => r.id)); s.docs.forEach(d => { if (!have.has(d.id)) list.push({ id: d.id, key, cloud: true, ...d.data() }); else list.find(r => r.id === d.id).cloud = true; }); } catch (e) { console.error(e); }
  }
  if (galKey() !== key) return;
  GAL.key = key; GAL.list = list.sort((p, q) => q.ts - p.ts); if (mode === '3d') renderInspector();
}
async function renderFull(r) {
  try { const v = await idbDo('readonly', s => s.get(r.id)); if (v && v.d) return v.d; } catch (e) { /* fall through */ }
  if (cloud.pid) { const s = await cloud.mod.getDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'renderData', r.id)); if (s.exists()) return s.data().d; }
  return null;
}
function galleryPanel() {
  if (GAL.key !== galKey()) { GAL.key = galKey(); GAL.list = null; loadGallery(); }
  const list = GAL.list;
  return `<div class="sec"><h3>渲染相簿</h3>${list == null ? '<p class="crumb" style="margin:0">讀取中…</p>' : list.length ? `<div class="rgal">${list.map(r => `<button class="rthumb" data-rid="${r.id}"><img src="${r.t}" alt=""><span>${esc(r.name)}</span></button>`).join('')}</div>` : '<p class="note" style="margin-top:0">還沒有渲染圖。調好視角後按「照片級渲染」，完成的圖會存在這裡，共用專案的協作者也看得到。</p>'}
    <button class="btn wide" data-pt="open" style="margin-top:10px">${SPARK}照片級渲染目前視角</button></div>`;
}
function ptMsg(t) { const el = $('#ptMsg'); if (el) el.textContent = t; }
async function openPt() {
  if (!T.r) { setTab('3d'); for (let i = 0; i < 60 && !T.r; i++) await new Promise(r => setTimeout(r, 100)); if (!T.r) { flash('3D 預覽還在載入，請稍後再試'); return; } await new Promise(r => setTimeout(r, 300)); }
  if (ptJob && !ptJob.done) { $('#ptDlg').showModal(); return; }
  const seg = (g, list, cur) => `<div class="seg" role="group" data-g="${g}">${list.map(([v, l], i) => `<button data-v="${g === 'tod' ? v : i}" aria-pressed="${g === 'tod' ? v === cur : i === cur}">${l}</button>`).join('')}</div>`;
  $('#ptBody').innerHTML = `<div class="dlg-in"><h2>照片級渲染</h2><p>用路徑追蹤計算光線反彈、柔和陰影和真實反射，效果接近相機實拍。會沿用目前的視角、燈光與材質。</p>
    <div class="pt-stage"><img src="${renderShot()}" alt="目前視角"></div>
    <div class="pt-grid"><div><h3>尺寸</h3>${seg('size', PTQ.size.map(([w, h]) => [0, `${w} × ${h}`]), ptOpt.size)}</div><div><h3>品質</h3>${seg('spp', PTQ.spp.map(([, l]) => [0, l]), ptOpt.spp)}</div><div><h3>時段</h3>${seg('tod', Object.entries(TOD).map(([k, v]) => [k, v.name]), T.tod)}</div></div>
    <p class="note">在這台裝置的顯示卡上計算，不會額外收費。${coarse ? '手機與平板較慢，可以先用快速預覽確認構圖。' : '快速預覽約 20 秒，提案品質約 1 分鐘，尺寸越大越久。'}開始後可以關掉這個視窗繼續工作，完成時會通知你。完成後可存到渲染相簿，也能放進出圖 PDF。</p>
    <div class="row-btns"><button class="btn btn-primary" data-pt="go">${SPARK}開始渲染</button><button class="btn" data-pt="close">取消</button></div></div>`;
  if (!$('#ptDlg').open) $('#ptDlg').showModal();
}
// one path tracing context per session: the shader compiles once and the GPU is not asked to rebuild it for every render
let PTR = null;
function ptFail(msg) { $('#ptBody .row-btns').innerHTML = `<button class="btn btn-primary" data-pt="go">再試一次</button><button class="btn" data-pt="again">改用較小的尺寸</button><button class="btn btn-ghost" data-pt="close">關閉</button>`; ptMsg(msg); }
async function runPt() {
  const [w, h] = PTQ.size[ptOpt.size], spp = PTQ.spp[ptOpt.spp][0], job = ptJob = { stop: false, cancel: false, done: false, w, h };
  $('#ptBody').innerHTML = `<div class="dlg-in"><h2>正在渲染</h2><div class="pt-stage" id="ptCv"></div><div class="pt-bar"><i id="ptBar"></i></div><p class="note" id="ptMsg" aria-live="polite">正在載入渲染元件…</p>
    <div class="row-btns"><button class="btn" data-pt="stop">提早結束，保留目前結果</button><button class="btn btn-ghost" data-pt="cancel">取消</button></div></div>`;
  let mod, FSQ; try { mod = await import('./vendor/pathtracer.js'); ({ FullScreenQuad: FSQ } = await import('three/addons/postprocessing/Pass.js')); } catch (e) { console.error(e); job.done = true; ptFail('無法載入渲染元件，請確認網路連線後再試一次。'); return; }
  if (job.cancel) return;
  // three r160 predates Scene.backgroundRotation/environmentRotation, which the path tracer reads
  for (const k of ['backgroundRotation', 'environmentRotation']) if (!(k in THREE.Scene.prototype) && !(k in T.scene)) Object.defineProperty(THREE.Scene.prototype, k, { get() { return this['_' + k] || (this['_' + k] = new THREE.Euler()); }, set(v) { this['_' + k] = v; }, configurable: true });
  if (!PTR || PTR.r.getContext().isContextLost()) {
    try {
      const canvas = document.createElement('canvas'), r = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' });
      PTR = { canvas, r, bad: false }; r.debug.onShaderError = () => { PTR.bad = true; };
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (PTR && PTR.canvas === canvas) PTR.bad = true; });
      r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
      PTR.pt = new mod.WebGLPathTracer(r); Object.assign(PTR.pt, { bounces: 5, transmissiveBounces: 4, filterGlossyFactor: .5, renderDelay: 0, fadeDuration: 0, minSamples: 0 }); PTR.pt.tiles.set(coarse ? 4 : 3, coarse ? 4 : 3);
    } catch (e) { console.error(e); PTR = null; job.done = true; ptFail('這台裝置的瀏覽器無法進行照片級渲染，請改用電腦版 Chrome 或 Safari。'); return; }
  }
  const { canvas, r, pt } = PTR;
  r.setSize(w, h, false); r.toneMappingExposure = (T.tod === 'day' ? .7 : TOD[T.tod].exp) * 2 ** T.ev; $('#ptCv').appendChild(canvas);
  { const q = PTQ.spp[ptOpt.spp]; pt.renderScale = q[2]; pt.bounces = q[3]; }
  const fine0 = T.fine; T.fine = true; T.ptOn = true; build3d();
  const cam = T.cam.clone(); cam.aspect = w / h; cam.updateProjectionMatrix(); const inside = cam.position.y < (T.ceilH || 2800) / 1000;
  const scene = T.scene, saved = { env: scene.environment, bg: scene.background, ei: scene.environmentIntensity, bi: scene.backgroundIntensity };
  const SK = { day: ['#8fb3df', '#f3eee6', inside ? 1.2 : .55], dusk: ['#39436f', '#f0a26c', .45], night: ['#0a0e1a', '#1c2029', .04] }[T.tod];
  const sky = new mod.GradientEquirectTexture(256); sky.topColor.set(SK[0]); sky.bottomColor.set(SK[1]); sky.exponent = 2.5; sky.update();
  scene.environment = sky; scene.background = sky; scene.environmentIntensity = SK[2]; scene.backgroundIntensity = SK[2];
  // at dusk and night the ceiling closes the room so fixtures bounce off it; by day it lets skylight in, and from above it is hidden
  // fixture glow meshes are tiny emitters that bounce rays rarely hit, which shows up as fireflies; their analytic lights already carry the light
  const glows = []; T.root.traverse(o => { if (o.isMesh && o.material.userData?.glow) { glows.push([o.material, o.material.emissiveIntensity]); o.material.emissiveIntensity = 0; } });
  // the tracer picks one light at random per bounce; in daylight the fixtures add almost nothing but would starve the sun of samples
  const hidden = []; if (T.tod === 'day') T.root.traverse(o => { if (o.isLight && o !== T.sun && !o.isHemisphereLight && o.visible) { hidden.push(o); o.visible = false; } });
  const ceilM = T.ceils?.children[0]?.material, side0 = ceilM?.side;
  if (T.ceils) T.ceils.visible = inside; if (ceilM && inside && T.tod !== 'day') ceilM.side = THREE.DoubleSide;
  const cleanup = () => { canvas.remove(); glows.forEach(([m, v]) => { m.emissiveIntensity = v; }); hidden.forEach(o => { o.visible = true; }); sky.dispose(); Object.assign(scene, { environment: saved.env, background: saved.bg }); scene.environmentIntensity = saved.ei; scene.backgroundIntensity = saved.bi; if (ceilM) ceilM.side = side0; if (T.ceils) T.ceils.visible = true; T.fine = fine0; T.ptOn = false; dirty3d = true; job.done = true; };
  // edge-aware smoothing of the accumulated image removes the leftover grain on walls lit only by bounce light
  const denoise = () => { if (!PTR.dq) PTR.dq = new FSQ(new mod.DenoiseMaterial({ sigma: 3.5, threshold: .12, kSigma: 1.5 })); PTR.dq.material.map = pt.target.texture; r.setRenderTarget(null); r.clear(); PTR.dq.render(r); };
  const broken = () => { cleanup(); try { pt.dispose(); r.dispose(); } catch (e) { /* context already gone */ } PTR = null; ptFail('顯示卡中斷了這次渲染，可能是畫面太大或記憶體不足。可以再試一次，或改用較小的尺寸。'); };
  try {
    ptMsg('正在等待材質照片…'); await Promise.all([...texLoads]);
    ptMsg('正在建立光線追蹤場景…'); await new Promise(res => setTimeout(res, 40)); if (job.cancel) { cleanup(); return; }
    pt.setScene(scene, cam); pt.reset();
  } catch (e) { console.error(e); broken(); return; }
  const t0 = performance.now(), gl = r.getContext(); let fence = null;
  const step = () => {
    if (job.cancel) { cleanup(); return; }
    if (PTR?.bad || gl.isContextLost()) { broken(); return; }
    // wait for the GPU to finish the previous tile; queueing work faster than it runs ends in a long stall or a GPU reset
    if (fence) { if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(step, 2); return; } gl.deleteSync(fence); fence = null; }
    try { pt.renderSample(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch (e) { console.error(e); broken(); return; }
    const n = pt.samples, k = Math.min(1, n / spp), el = (performance.now() - t0) / 1000, left = k > .02 ? el / k - el : 0;
    $('#ptBar') && ($('#ptBar').style.width = (k * 100).toFixed(1) + '%');
    ptChip(n < .01 ? '照片級渲染準備中' : `照片級渲染 ${Math.round(k * 100)}%`);
    ptMsg(n < .01 ? '正在編譯光線追蹤程式，第一次約需 10 到 30 秒…' : `已完成 ${Math.floor(n)} / ${spp} 次取樣${left ? `，約剩 ${left > 90 ? Math.ceil(left / 60) + ' 分鐘' : Math.ceil(left) + ' 秒'}` : ''}`);
    if (n >= spp || (job.stop && n >= 1)) { if (fence) { gl.deleteSync(fence); fence = null; } if (PTR?.bad || gl.isContextLost() || isBlack(canvas)) { broken(); return; } ptMsg('正在降噪…'); denoise(); const full = canvas.toDataURL('image/jpeg', .92); cleanup(); ptResult(job, full); ptChip($('#ptDlg').open ? '' : '渲染完成，點此查看', true); if (!$('#ptDlg').open) flash('照片級渲染完成'); return; }
    setTimeout(step, n < .01 ? 60 : 0);
  };
  setTimeout(step, 4);
}
function isBlack(src) { const c = document.createElement('canvas'); c.width = 48; c.height = 27; const g = c.getContext('2d'); g.drawImage(src, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 6) return false; return true; }
function thumbOf(url, W = 360) { return loadImg(url).then(im => { const c = document.createElement('canvas'); c.width = W; c.height = Math.round(W * im.naturalHeight / im.naturalWidth); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); }); }
// the render keeps going when the dialog is closed; a chip on the 3D view shows progress and reopens it
function ptChip(text, done) { const c = $('#ptChip'); if (!c) return; c.hidden = !text || $('#ptDlg').open; c.textContent = text || ''; c.classList.toggle('done', !!done); }
function ptResult(job, url) {
  job.url = url; const name = T.vi >= 0 ? S.views[T.vi].name : $('#viewCard b')?.textContent || '3D 視角';
  $('#ptBody').innerHTML = `<div class="dlg-in"><h2>渲染完成</h2><div class="pt-stage"><img src="${url}" alt="渲染結果"></div>
    <div class="f" style="margin-top:14px"><label for="ptName">圖名</label><input id="ptName" value="${esc(name)}${T.tod !== 'day' ? '・' + TOD[T.tod].name : ''}" maxlength="30"></div>
    <div class="row-btns" style="margin-top:14px"><button class="btn btn-primary" data-pt="save">${cloud.pid && canEdit() ? '存到雲端渲染相簿' : '存到渲染相簿'}</button><button class="btn" data-pt="dl">下載 JPG</button><button class="btn btn-ghost" data-pt="again">換個設定再渲染</button></div>
    <p class="note" id="ptMsg" aria-live="polite">${job.w} × ${job.h}，${cloud.pid ? '存到相簿後，共用這個專案的人都能看到。' : '存到相簿後，可以在出圖 PDF 加入效果圖頁。'}</p></div>`;
}
function fitJpeg(url, max) {
  return loadImg(url).then(im => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); let q = .9, d = c.toDataURL('image/jpeg', q); while (d.length > max && q > .45) { q -= .08; d = c.toDataURL('image/jpeg', q); } if (d.length > max) { const k = Math.sqrt(max / d.length) * .95, c2 = document.createElement('canvas'); c2.width = Math.round(c.width * k); c2.height = Math.round(c.height * k); c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); d = c2.toDataURL('image/jpeg', .8); } return d; });
}
async function saveRender(job, name) {
  if (!cloud.pid && !P.lid) { P.lid = uid(); save(); }
  const id = Date.now().toString(36) + uid(), t = await thumbOf(job.url), key = galKey();
  const meta = { name: name || '渲染圖', t, w: job.w, h: job.h, ts: Date.now(), tod: T.tod, by: meName() };
  try { await idbDo('readwrite', s => s.put({ id, key, d: job.url, ...meta })); } catch (e) { if (!cloud.pid) throw e; }
  if (cloud.pid && canEdit()) {
    const { doc, setDoc } = cloud.mod, d = await fitJpeg(job.url, 1000000);
    await setDoc(doc(cloud.fs, 'projects', cloud.pid, 'renderData', id), { d }); await setDoc(doc(cloud.fs, 'projects', cloud.pid, 'renders', id), meta);
  }
  GAL.list = [{ id, key, cloud: !!cloud.pid, ...meta }, ...(GAL.list || [])]; if (mode === '3d') renderInspector();
}
async function viewRender(id) {
  const r = (GAL.list || []).find(x => x.id === id); if (!r) return;
  $('#ptBody').innerHTML = `<div class="dlg-in"><h2>${esc(r.name)}</h2><div class="pt-stage"><img id="rvImg" src="${r.t}" alt="${esc(r.name)}"></div>
    <p class="note">${r.w} × ${r.h}，${esc(TOD[r.tod]?.name || '')}，${esc(r.by || '')} ${ago(r.ts)}</p>
    <div class="row-btns"><button class="btn btn-primary" data-pt="rdl" data-rid="${id}">下載 JPG</button>${!cloud.pid || canEdit() ? `<button class="btn danger" data-pt="rdel" data-rid="${id}">刪除</button>` : ''}<button class="btn btn-ghost" data-pt="close">關閉</button></div></div>`;
  $('#ptDlg').showModal();
  const d = await renderFull(r).catch(() => null); if (d && $('#rvImg')) $('#rvImg').src = d;
}
$('#ptDlg').addEventListener('click', async e => {
  if (e.target === $('#ptDlg')) { $('#ptDlg').close(); return; }
  const sb = e.target.closest('.seg[data-g] button');
  if (sb) { const g = sb.parentElement.dataset.g; if (g === 'tod') { setTod(sb.dataset.v); build3d(); const im = $('#ptBody .pt-stage img'); setTimeout(() => { if (im) im.src = renderShot(); }, 60); } else ptOpt[g] = +sb.dataset.v; $$(`#ptDlg .seg[data-g="${g}"] button`).forEach(b => b.setAttribute('aria-pressed', b === sb)); return; }
  const b = e.target.closest('[data-pt]'); if (!b) return; const a = b.dataset.pt;
  if (a === 'close') $('#ptDlg').close();
  if (a === 'go') runPt();
  if (a === 'stop' && ptJob) { ptJob.stop = true; ptMsg('正在結束，保留目前的結果…'); }
  if (a === 'cancel' && ptJob) { ptJob.cancel = true; $('#ptDlg').close(); }
  if (a === 'again') { ptJob = null; openPt(); }
  if (a === 'dl' && ptJob?.url) download(ptJob.url, `${P.code}-${$('#ptName').value.trim() || '渲染圖'}.jpg`);
  if (a === 'save' && ptJob?.url) { b.disabled = true; ptMsg('正在儲存…'); try { await saveRender(ptJob, $('#ptName').value.trim()); ptMsg('已存到渲染相簿。'); b.textContent = '已儲存'; } catch (er) { console.error(er); b.disabled = false; ptMsg('儲存失敗，請確認網路連線，或先下載 JPG 保存。'); } }
  if (a === 'rdl') { const r = GAL.list.find(x => x.id === b.dataset.rid), d = r && await renderFull(r); if (d) download(d, `${P.code}-${r.name}.jpg`); }
  if (a === 'rdel') {
    const id = b.dataset.rid; if (!confirm('刪除這張渲染圖？')) return;
    try { await idbDo('readwrite', s => s.delete(id)); } catch (er) { /* ignore */ }
    if (cloud.pid) { const { doc, deleteDoc } = cloud.mod; await Promise.all([deleteDoc(doc(cloud.fs, 'projects', cloud.pid, 'renders', id)), deleteDoc(doc(cloud.fs, 'projects', cloud.pid, 'renderData', id))]).catch(er => console.error(er)); }
    GAL.list = (GAL.list || []).filter(x => x.id !== id); $('#ptDlg').close(); if (mode === '3d') renderInspector();
  }
});
$('#ptDlg').addEventListener('close', () => { if (ptJob && !ptJob.done) { ptChip('照片級渲染進行中'); flash('渲染會在背景繼續，完成時會通知你'); } });
$('#ptChip').onclick = () => { $('#ptChip').hidden = true; $('#ptDlg').showModal(); };
insp.addEventListener('click', e => { const b = e.target.closest('[data-rid],[data-pt="open"]'); if (!b) return; if (b.dataset.rid) viewRender(b.dataset.rid); else openPt(); });
$('#ptBtn').onclick = openPt;

/* ============ modes & tabs ============ */
function setMode(m) {
  mode = m; const w = $('#work');
  w.classList.toggle('split', m === 'split'); w.classList.toggle('m3d', m === '3d');
  $('#splitBtn').setAttribute('aria-pressed', m === 'split');
  if (m !== 'plan') init3d();
  requestAnimationFrame(() => { resizePlan(); size3d(); });
  renderInspector();
}
let lastWorkMode = 'plan';
function setTab(t) {
  if (editing) commitText(); if (t !== 'plan' && document.body.classList.contains('focus')) setFocus(false);
  tab = t; $$('.tab').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  const isWork = t === 'plan' || t === '3d';
  $('#homePage').classList.toggle('on', t === 'home'); document.body.classList.toggle('at-home', t === 'home'); if (t === 'home') { renderHome(); $('#homePage').scrollTop = 0; }
  $('#work').classList.toggle('on', isWork); $('#specPage').classList.toggle('on', t === 'spec'); $('#verPage').classList.toggle('on', t === 'ver'); $('#estPage').classList.toggle('on', t === 'est'); $('#pmPage').classList.toggle('on', t === 'pm');
  if (t === 'plan') setMode(lastWorkMode === '3d' ? 'plan' : lastWorkMode);
  if (t === '3d') { setMode('3d'); }
  if (t === 'spec') renderSpec(); if (t === 'ver') renderVer(); if (t === 'est') renderEst(); if (t === 'pm') renderPm();
  closeBgPop(); setSheet(false); closeLayers(); if (t !== 'plan') $('#lib').classList.remove('open');
}

/* ============ spec page ============ */
let specRoom = '全部', specQ = '';
function itemRows() { return S.items.map(i => ({ i, room: roomAt(i.x, i.y)?.name || '未分區', st: statusOf('items', i) })); }
function renderSpec() {
  const rows = itemRows(); const rooms = ['全部', ...new Set(rows.map(r => r.room))];
  const q = specQ.trim().toLowerCase();
  const list = rows.filter(r => (specRoom === '全部' || r.room === specRoom) && (!q || (r.i.code + r.i.name + r.room + (r.i.note || '')).toLowerCase().includes(q))).sort((a, b) => a.i.code.localeCompare(b.i.code));
  const mepList = S.mep.filter(m => (specRoom === '全部' || (roomAt(m.x, m.y)?.name || '未分區') === specRoom) && (!q || (m.code + (m.note || '') + MEP[m.kind].name).toLowerCase().includes(q)));
  $('#specIn').innerHTML = `<h1>物件規格</h1><p class="lede">尺寸、材質與待確認事項集中在一份清單，可直接帶到工地或交給廠商報價。點選任一列即可在平面圖上找到它。目前顯示 ${esc(S.no)} ${esc(S.title)}。</p>
    ${noticeHtml()}
    <div class="doc-tools">${P.sheets.length > 1 ? `<select class="search sheet-sel" id="specSheet" aria-label="選擇圖面">${P.sheets.map(x => `<option value="${x.id}" ${x.id === S.id ? 'selected' : ''}>${esc(x.no)} ${esc(x.title)}</option>`).join('')}</select>` : ''}<input class="search" id="specSearch" type="search" placeholder="搜尋中島、桌、櫃…" value="${esc(specQ)}" aria-label="搜尋物件"><button class="btn" id="csvBtn">匯出 CSV</button></div>
    <div class="chips">${rooms.map(r => `<button data-sroom="${esc(r)}" aria-pressed="${r === specRoom}">${esc(r)}</button>`).join('')}</div>
    <div class="table"><div class="tr head"><span>編號 / 項目</span><span class="c-room">空間</span><span>尺寸 mm（寬 × 深 × 高）</span><span class="c-mat">材質</span><span>狀態</span></div>
    ${list.map(({ i, room, st }) => `<button class="tr" data-pick="items:${i.id}"><span class="c-name"><span class="code">${esc(i.code)}</span><b>${esc(i.name)}</b>${i.note ? `<span class="sub">${esc(i.note)}</span>` : ''}</span><span class="c-room">${esc(room)}</span><span class="num c-size"><span class="m-room">${esc(room)}</span>${fmt(i.w)} × ${fmt(i.d)} × ${fmt(i.h)}<span class="sub">${i.z ? `離地 ${fmt(i.z)}，` : ''}模型尺寸，待實測</span></span><span class="c-mat">${esc(MATS[i.mat]?.name || '')}</span><span class="c-st">${st ? `<span class="badge ${st[0]}">${st[1]}</span>` : ''}</span></button>`).join('') || '<div class="empty">沒有符合條件的物件。換個關鍵字，或切回「全部」。</div>'}</div>
    <h2>水電點位</h2>
    <div class="table"><div class="tr mep head"><span>編號 / 用途</span><span class="c-room">空間</span><span>安裝高度</span><span class="c-mat">類型</span><span>狀態</span></div>
    ${mepList.map(m => { const st = statusOf('mep', m); return `<button class="tr mep" data-pick="mep:${m.id}"><span class="c-name"><span class="code">${esc(m.code)}</span><b>${esc(m.note || MEP[m.kind].name)}</b></span><span class="c-room">${esc(roomAt(m.x, m.y)?.name || '未分區')}</span><span class="num c-size"><span class="m-room">${esc(roomAt(m.x, m.y)?.name || '未分區')}</span>H ${Math.round(m.h / 10)} cm<span class="sub">完成地坪起算</span></span><span class="c-mat">${MEP[m.kind].name}</span><span class="c-st">${st ? `<span class="badge ${st[0]}">${st[1]}</span>` : ''}</span></button>`; }).join('') || '<div class="empty">沒有符合條件的點位。</div>'}</div>${boardsSection()}`;
  $('#specSheet')?.addEventListener('change', e => switchSheet(e.target.value));
  const s = $('#specSearch'); s.addEventListener('input', () => { specQ = s.value; const pos = s.selectionStart; renderSpec(); const n = $('#specSearch'); n.focus(); n.setSelectionRange(pos, pos); });
}
$('#specPage').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sroom != null) { specRoom = b.dataset.sroom; renderSpec(); }
  if (b.id === 'csvBtn') exportCSV();
  if (b.dataset.goto) setTab(b.dataset.goto);
  if (b.dataset.pick) { const [type, id] = b.dataset.pick.split(':'); setTab('plan'); requestAnimationFrame(() => { select({ type, id }); centerOn(selObj(), type); }); }
});
function exportCSV() {
  const rows = [['編號', '項目', '空間', '寬', '深', '高', '離地', '材質', '狀態', '備註']];
  itemRows().sort((a, b) => a.i.code.localeCompare(b.i.code)).forEach(({ i, room, st }) => rows.push([i.code, i.name, room, i.w, i.d, i.h, i.z || 0, MATS[i.mat]?.name || '', st ? st[1] : '', i.note || '']));
  rows.push([]); rows.push(['點位編號', '用途', '空間', '類型', '安裝高度 mm']);
  S.mep.forEach(m => rows.push([m.code, m.note || '', roomAt(m.x, m.y)?.name || '', MEP[m.kind].name, m.h]));
  const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  download(URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), `${P.code}-${S.no}-物件清單.csv`);
}

/* ============ versions ============ */
function diff(a, b) {
  const res = { add: [], rem: [], chg: [] };
  for (const key of ['sheets', 'items', 'mep', 'rooms', 'walls', 'openings']) {
    const am = new Map((a[key] || []).map(o => [o.id, o])), bm = new Map((b[key] || []).map(o => [o.id, o]));
    for (const o of b[key] || []) { if (!am.has(o.id)) res.add.push({ key, o }); else if (JSON.stringify(am.get(o.id)) !== JSON.stringify(o)) res.chg.push({ key, o, old: am.get(o.id) }); }
    for (const o of a[key] || []) if (!bm.has(o.id)) res.rem.push({ key, o });
  }
  return res;
}
function labelOf(key, o) {
  if (key === 'sheets') return `圖面 ${o.no} ${o.title}`;
  const pre = o._sh && P.sheets.length > 1 ? `${o._sh}／` : '';
  return pre + labelBase(key, o);
}
function labelBase(key, o) {
  if (key === 'items') return `${o.code} ${o.name}`; if (key === 'mep') return `${o.code} ${o.note || MEP[o.kind].name}`;
  if (key === 'rooms') return `空間 ${o.name}`; if (key === 'walls') return `牆面 ${fmt(Math.hypot(o.x2 - o.x1, o.y2 - o.y1))} mm`;
  return o.type === 'door' ? `門 ${o.w} 寬` : `窗 ${o.w} 寬`;
}
function chgDetail(c) {
  const o = c.o, p = c.old, out = [];
  const F = { w: '寬', d: '深', h: '高', z: '離地', t: '厚度', sill: '窗台高' };
  for (const k in F) if (k in o && o[k] !== p[k]) out.push(`${F[k]} ${fmt(p[k])} → ${fmt(o[k])}`);
  if (o.mat !== p.mat && o.mat) out.push(`材質 ${MATS[p.mat]?.name} → ${MATS[o.mat]?.name}`);
  if (o.floor !== p.floor && o.floor) out.push(`地坪 ${FLOORS[p.floor]?.name} → ${FLOORS[o.floor]?.name}`);
  if (o.name !== p.name && o.name) out.push(`名稱 ${p.name} → ${o.name}`);
  if (o.title !== p.title && o.title) out.push(`名稱 ${p.title} → ${o.title}`);
  if (o.no !== p.no && o.no) out.push(`圖號 ${p.no} → ${o.no}`);
  if (o.x !== p.x || o.y !== p.y || o.x1 !== p.x1 || o.y1 !== p.y1 || o.pos !== p.pos) out.push('位置調整');
  if (o.rot !== p.rot && o.rot != null) out.push(`旋轉 ${p.rot}° → ${o.rot}°`);
  if (o.note !== p.note && 'note' in o) out.push('備註更新');
  return out.join('，') || '屬性調整';
}
function verStat(v) { const f = flat(v.data); return `${f.sheets.length} 張圖面，${f.items.length} 件物件，${f.mep.length} 處點位`; }
function nextVer(code) { const m = /^([A-Z]+)(\d+)$/.exec(code || 'C01'); return m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') : code + '-2'; }
function renderVer() {
  const s = diffSummary();
  const list = s ? [...s.d.add.map(x => ['new', '新增', x]), ...s.d.chg.map(x => ['chg', '變更', x]), ...s.d.rem.map(x => ['', '移除', x])] : [];
  const notes = P.sheets.flatMap(x => x.texts.filter(t => t.style === 'note').map(t => ({ ...t, no: x.no })));
  $('#verIn').innerHTML = `<h1>版本紀錄</h1><p class="lede">每次和屋主開會前存一個版本，系統會自動整理出這一版新增、變更和移除的項目。</p>
    ${noticeHtml().replace(/<br><button class="link"[^>]*>.*?<\/button>/, '')}
    <h2>${esc(P.code)} 尚未存檔的變更</h2>
    ${list.length ? `<ul class="chg-list">${list.map(([cls, lbl, x]) => `<li><span class="badge ${cls}">${lbl}</span><span>${esc(labelOf(x.key, x.o))}${lbl === '變更' ? `<small>${esc(chgDetail(x))}</small>` : ''}</span></li>`).join('')}</ul>` : '<p class="crumb">和上一版相同，目前沒有需要整理的變更。</p>'}
    ${notes.length ? `<h2>待屋主回覆</h2><ul class="chg-list">${notes.map(t => `<li><span class="badge">待確認</span><span>${P.sheets.length > 1 ? esc(t.no) + '／' : ''}${esc(t.text)}</span></li>`).join('')}</ul>` : ''}
    <div class="save-row"><input id="verNote" placeholder="這一版的說明，例如：第二次提案，調整餐桌與電器櫃" aria-label="版本說明"><button class="btn btn-primary" id="saveVer">儲存為 ${esc(P.code)}，接著編輯 ${esc(nextVer(P.code))}</button></div>
    <h2>已儲存的版本</h2>
    <div class="table">${[...VERS].reverse().map((v, i) => `<div class="ver"><b>${esc(v.code)}</b><span>${esc(v.note || '未填寫說明')}<small>${esc(v.date)}，${verStat(v)}</small></span><div class="row-btns"><button class="btn" data-restore="${VERS.length - 1 - i}">還原到這一版</button></div></div>`).join('') || '<div class="empty">還沒有存檔的版本。</div>'}</div>`;
}
$('#verPage').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'saveVer') {
    const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const { deal, pm, ...design } = P; VERS.push({ code: P.code, date, note: $('#verNote').value.trim(), data: clone(design) }); if (cloud.ready) { const v = VERS[VERS.length - 1]; cloud.mod.setDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'versions', 'v' + Date.now() + uid()), { code: v.code, date: v.date, note: v.note || '', data: JSON.stringify(v.data), ts: Date.now() }); } commit(); P.code = nextVer(P.code); changed(); renderVer(); flash(`已儲存 ${VERS[VERS.length - 1].code}`);
  }
  if (b.dataset.restore) { const v = VERS[+b.dataset.restore]; if (!v || !confirm(`還原到 ${v.code}？目前的編輯可以用「復原」找回。`)) return; commit(); const { code, lid, at, pm, deal } = P; P = toProject(clone(v.data)); Object.assign(P, { code, lid, at, edited: true, pm: pm ?? P.pm, deal }); bindSheet(); sel = null; changed(); fit(); renderVer(); }
});

/* ============ export ============ */
function exportPlan() {
  const b = bounds(), pad = 1600, scale = 3200 / (b.w + pad * 2);
  const c = document.createElement('canvas'); c.width = Math.round((b.w + pad * 2) * scale); c.height = Math.round((b.h + pad * 2) * scale + 140);
  const g = c.getContext('2d'); const saved = [C, VV, DPR];
  C = g; VV = { s: scale, x: (pad - b.x) * scale, y: (pad - b.y) * scale + 140 }; DPR = 1;
  render(c.width, c.height, true);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.ink; g.font = '700 44px Archivo, "Noto Sans TC", sans-serif'; g.textBaseline = 'top';
  g.fillText(`${P.code}  ${P.name}`, 60, 50); g.font = '400 26px Archivo, "Noto Sans TC", sans-serif'; g.fillStyle = COL.muted; g.fillText(`${S.no} ${S.title}，單位 mm，尺寸以現場實測為準`, 60, 106);
  [C, VV, DPR] = saved;
  download(c.toDataURL('image/png'), `${P.code}-${S.no}-${S.title}.png`);
}
async function exportRender() {
  if (!T.r) { setMode(mode === 'plan' ? 'split' : mode); await new Promise(r => setTimeout(r, 1200)); }
  const url = renderShot(); if (url) download(url, `${P.code}-${S.no}-${T.vi >= 0 ? S.views[T.vi].name : '3D'}.png`);
}
$('#exportBtn').addEventListener('click', e => { e.stopPropagation(); const m = $('#exportMenu'); m.classList.toggle('open'); $('#exportBtn').setAttribute('aria-expanded', m.classList.contains('open')); });
document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) { $('#exportMenu').classList.remove('open'); $('#exportBtn').setAttribute('aria-expanded', 'false'); } });
$('#exportMenu').addEventListener('click', e => {
  const b = e.target.closest('[data-exp]'); if (!b) return; $('#exportMenu').classList.remove('open'); const k = b.dataset.exp;
  if (k === 'plan') exportPlan(); if (k === 'render') exportRender(); if (k === 'csv') exportCSV(); if (k === 'dxf') exportDxf();
  if (k === 'json') download(URL.createObjectURL(new Blob([JSON.stringify({ project: P, versions: VERS, images: Object.fromEntries(allRefs(P, VERS).filter(id => IMGS[id]).map(id => [id, IMGS[id]])) }, null, 1)], { type: 'application/json' })), `${P.code}-${P.name}.json`);
  if (k === 'open' || k === 'scan') $('#fileIn').click();
  if (k === 'pdf') openPdfDlg();
  if (k === 'pt') openPt();
  if (k === 'sample') { if (!confirm('載入範例住宅會取代目前圖面（可用「復原」找回）。要繼續嗎？')) return; commit(); P = sampleProject(); VERS = [makePrev(P)]; bindSheet(); sel = null; changed(); fit(); }
  if (k === 'blank') { if (!confirm('開新空白專案會清空目前圖面（可用「復原」找回）。要繼續嗎？')) return; commit(); P = toProject({ name: '未命名專案', code: 'C01' }); bindSheet(); VERS = []; sel = null; changed(); fit(); setTool('room'); }
});
$('#fileIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const j = JSON.parse(await f.text()); if (j && j.format === 'zhugao-scan') { e.target.value = ''; importScan(j); return; } const p = j.project || j; if (!Array.isArray(p.walls) && !Array.isArray(p.sheets)) throw new Error('bad'); commit(); if (j.images) { Object.assign(IMGS, j.images); saveImgs(); } P = toProject(p); P.lid = uid(); P.edited = true; P.at = Date.now(); bindSheet(); VERS = j.versions || []; sel = null; changed(); fit(); }
  catch { alert('無法開啟這個檔案。請選擇由「儲存專案檔」匯出的 JSON 檔。'); }
  e.target.value = '';
});

/* ============ background tracing ============ */
const IMG_KEY = KEY + '.img';
let IMGS = {}; const imgEl = {};
const allRefs = (pj, vers) => [...new Set([pj, ...(vers || []).map(v => v.data)].flatMap(x => refImgs(toProject(x))))];
// brings the pictures the open project uses into memory
async function loadImgs() {
  if (!DB) return; const ids = allRefs(P, VERS).filter(id => !IMGS[id]); if (!ids.length) return;
  try { const got = await DB.imgs(ids); if (!Object.keys(got).length) return; Object.assign(IMGS, got); Object.keys(got).forEach(id => imgSaved.add(id)); }
  catch (e) { console.error(e); return; }
  draw(); dirty3d = true; if (tab === 'pm') renderPm(); if (tab === 'home') renderHome(); renderInspector();
}
function saveImgs() {
  if (!DB) { try { localStorage.setItem(IMG_KEY, JSON.stringify(IMGS)); return true; } catch (e) { return false; } }
  const add = Object.fromEntries(Object.entries(IMGS).filter(([id]) => !imgSaved.has(id))); if (!Object.keys(add).length) return true;
  Object.keys(add).forEach(id => imgSaved.add(id));
  DB.putImgs(add).catch(e => { console.error(e); Object.keys(add).forEach(id => imgSaved.delete(id)); alert('這台裝置的空間不足，剛加入的照片沒有存下來。請先釋出空間，再重新加入一次。'); });
  return true;
}
async function imgData(id) { if (IMGS[id]) return IMGS[id]; if (!DB) return null; try { return (await DB.imgs([id]))[id] || null; } catch (e) { return null; } }
function bgImage(id) {
  if (!id || !IMGS[id]) return null;
  if (!imgEl[id]) { const im = new Image(); im.onload = () => { draw(); }; im.src = IMGS[id]; imgEl[id] = im; }
  return imgEl[id].complete && imgEl[id].naturalWidth ? imgEl[id] : null;
}
function drawBg() {
  const b = S.bg; if (!b || !b.show) return; const im = bgImage(b.img); if (!im) return;
  C.save(); C.globalAlpha = b.op; C.imageSmoothingQuality = 'high'; C.drawImage(im, b.x, b.y, b.iw * b.s, b.ih * b.s); C.restore();
}
async function importBg(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const id = uid(); IMGS[id] = c.toDataURL('image/jpeg', .85);
    const has = S.walls.length || S.rooms.length, bb = bounds(), s = (has ? bb.w : 12000) / c.width;
    commit(); S.bg = { img: id, x: has ? bb.x : 0, y: has ? bb.y : 0, s, iw: c.width, ih: c.height, op: .5, show: true, cal: false };
    if (!saveImgs()) flash('圖片太大，瀏覽器存不下。這次可以照常描圖，但重新整理後要重新匯入');
    closeBgPop(); changed(); V.userMoved = false; fit(); setTool('calib');
  } catch (e) { alert('無法讀取這張圖片。請改用 JPG 或 PNG 檔。'); }
  finally { URL.revokeObjectURL(url); }
}
function renderBgPop() {
  const b = S.bg, el = $('#bgPop');
  if (!b) { el.innerHTML = `<h4>匯入底圖</h4><p>把建商平面圖、丈量草圖或照片放在圖面下方，校正比例後就能照著描牆。</p><div class="row-btns"><button class="btn btn-primary" data-bg="pick">選擇圖片</button></div>` + cadPopHtml(); return; }
  el.innerHTML = `<h4>底圖</h4><p>${b.cal ? `比例已校正，圖上 1 像素約 ${b.s.toFixed(1)} mm。` : '還沒校正比例，照著描出的尺寸可能不準。'}</p>
    <label class="chk" style="padding:0;margin-bottom:4px"><input type="checkbox" data-bg="show" ${b.show ? 'checked' : ''}>顯示底圖</label>
    <div class="range"><span>濃淡</span><input type="range" min="10" max="100" step="5" value="${Math.round(b.op * 100)}" data-bg="op" aria-label="底圖濃淡"><span id="bgOpV">${Math.round(b.op * 100)}%</span></div>
    <div class="row-btns"><button class="btn ${b.cal ? '' : 'btn-primary'}" data-bg="calib">校正比例</button><button class="btn" data-bg="move">移動底圖</button></div>
    <div class="row-btns" style="margin-top:8px"><button class="btn" data-bg="pick">更換圖片</button><button class="btn danger" data-bg="remove">移除底圖</button></div>` + cadPopHtml();
}
function cadPopHtml() {
  const c = S.cad, d = c && cadData();
  if (!c || !d) return `<hr><h4>CAD 底圖（DXF）</h4><p>匯入建築師或建商給的 DXF，牆角會自動吸附到 CAD 線條，也能把牆線轉成牆體。DWG 請先在 AutoCAD 另存成 DXF。</p><div class="row-btns"><button class="btn" data-bg="dxf">匯入 DXF</button></div>`;
  const cnt = {}; for (let i = 4; i < d.s.length; i += 5) cnt[d.l[d.s[i]]] = (cnt[d.l[d.s[i]]] || 0) + 1; const off = new Set(c.off || []);
  return `<hr><h4>CAD 底圖：${esc(c.name)}</h4><label class="chk" style="padding:0"><input type="checkbox" data-bg="cadshow" ${c.show ? 'checked' : ''}>顯示 CAD 底圖</label>
    <div class="cad-layers">${d.l.map((l, i) => `<label class="chk"><input type="checkbox" data-cadl="${esc(l)}" ${off.has(l) ? '' : 'checked'}>${esc(l)}<small>${cnt[l] || 0}</small></label>`).join('')}</div>
    <div class="row-btns"><button class="btn" data-bg="cadwalls" title="把勾選圖層中成對的平行線變成牆">勾選圖層轉成牆</button><button class="btn" data-bg="cadmove">移動</button><button class="btn danger" data-bg="cadremove">移除</button></div>`;
}
function closeBgPop() { $('#bgPop').classList.remove('open'); $('#bgBtn').setAttribute('aria-expanded', 'false'); }
$('#bgBtn').onclick = e => { e.stopPropagation(); const p = $('#bgPop'); if (p.classList.contains('open')) return closeBgPop(); renderBgPop(); p.classList.add('open'); $('#bgBtn').setAttribute('aria-expanded', 'true'); };
$('#bgFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importBg(f); e.target.value = ''; });
$('#bgPop').addEventListener('click', e => {
  const b = e.target.closest('button[data-bg]'); if (!b) return; const k = b.dataset.bg;
  if (k === 'pick') $('#bgFile').click();
  if (k === 'calib') { closeBgPop(); setTool('calib'); }
  if (k === 'move') { closeBgPop(); setTool('bgmove'); }
  if (k === 'remove') { commit(); delete S.bg; changed(); renderBgPop(); }
  if (k === 'dxf') $('#dxfFile').click();
  if (k === 'cadwalls') { closeBgPop(); cadToWalls(); }
  if (k === 'cadmove') { closeBgPop(); setTool('cadmove'); }
  if (k === 'cadremove') { commit(); delete S.cad; changed(); renderBgPop(); }
});
$('#dxfFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importDxf(f); e.target.value = ''; });
$('#bgPop').addEventListener('change', e => {
  const t = e.target; if (!S.cad) return;
  if (t.dataset.bg === 'cadshow') { S.cad.show = t.checked; draw(); save(); }
  if (t.dataset.cadl != null) { const off = new Set(S.cad.off || []); t.checked ? off.delete(t.dataset.cadl) : off.add(t.dataset.cadl); S.cad.off = [...off]; draw(); save(); }
});
$('#bgPop').addEventListener('input', e => {
  if (!S.bg) return;
  if (e.target.dataset.bg === 'op') { S.bg.op = +e.target.value / 100; $('#bgOpV').textContent = e.target.value + '%'; draw(); save(); }
  if (e.target.dataset.bg === 'show') { S.bg.show = e.target.checked; draw(); save(); }
});
function applyCalib() {
  const L = parseFloat($('#calibIn')?.value), d = draft;
  if (!d || !d.b || !(L > 0)) { $('#calibIn')?.focus(); return; }
  const cur = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y); if (cur < 1) return;
  const k = L / cur, b = S.bg; commit();
  b.s *= k; b.x = d.a.x + (b.x - d.a.x) * k; b.y = d.a.y + (b.y - d.a.y) * k; b.cal = true;
  draft = null; changed(); V.userMoved = false; fit();
  setTool(S.walls.length ? 'select' : 'wall'); flash('比例已校正，可以照著底圖描牆了');
}

/* ============ estimate ============ */
const CAB = { counter: 9000, upper: 4500, island: 15000, wardrobe: 7500, cabinet: 5500, shelf: 4800, tvstand: 4200 };
const FURN_PRICE = { stair: 180000, sofa: 48000, armchair: 15000, coffee: 9000, rug: 12000, plant: 3500, bed: 32000, nightstand: 6000, table: 28000, chair: 4800, bench: 9000, fridge: 45000, desk: 15000, toilet: 18000, vanity: 16000, bathtub: 38000, shower: 26000 };
const FLOOR_PRICE = { oak: 4500, teak: 6800, herring: 7800, tile: 6500, stone: 12000, slate: 8500, micro: 5800, terrazzo: 9500 };
const EST_CATS = ['保護與清潔', '地坪工程', '天花工程', '油漆工程', '牆面工程', '木作與系統櫃', '門窗工程', '水電工程', '空調工程', '衛浴設備', '家具與家電', '其他'];
const PING = 3.3058;
const plen = p => p.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) : 0, 0);
function isExterior(w, b) {
  const e = (v, t) => Math.abs(v - t) < 1;
  return (e(w.x1, b.x) && e(w.x2, b.x)) || (e(w.x1, b.x + b.w) && e(w.x2, b.x + b.w)) || (e(w.y1, b.y) && e(w.y2, b.y)) || (e(w.y1, b.y + b.h) && e(w.y2, b.y + b.h));
}
function takeoff() {
  const lines = [], bb = bounds();
  const add = (key, cat, name, qty, unit, price, note = '') => { qty = Math.round(qty * 100) / 100; if (qty > 0) lines.push({ key, cat, name, qty, unit, price, note }); };
  const area = S.rooms.reduce((a, r) => a + roomArea(r), 0), per = S.rooms.reduce((a, r) => a + roomPerim(r), 0) / 1000;
  add('misc.protect', '保護與清潔', '地面與門框保護', area / PING, '坪', 650);
  add('misc.clean', '保護與清潔', '完工細清', area / PING, '坪', 450);
  for (const [k, f] of Object.entries(FLOORS)) { const rs = S.rooms.filter(r => r.floor === k); add('floor.' + k, '地坪工程', f.name + '（含工）', rs.reduce((a, r) => a + roomArea(r), 0) / PING, '坪', FLOOR_PRICE[k] ?? 6000, rs.map(r => r.name).join('、')); }
  const cr = S.rooms.filter(r => ceilOf(r).type !== 'open'), carea = cr.reduce((a, r) => a + roomArea(r), 0), drops = S.rooms.filter(r => ceilOf(r).type === 'drop' && !r.pts);
  const inner = r => { const b = ceilOf(r).band; return 2 * (r.w + r.h - 4 * b) / 1000; };
  add('ceil.board', '天花工程', '平釘天花板（矽酸鈣板）', carea / PING, '坪', 3800, S.rooms.length > cr.length ? '不做天花的空間不計' : '');
  add('ceil.mold', '天花工程', '天花線板', cr.reduce((a, r) => a + roomPerim(r), 0) / 1000, 'm', 320, '依空間周長');
  add('ceil.drop', '天花工程', '四周降板造型（含側板）', drops.reduce((a, r) => a + inner(r), 0), 'm', 1800, drops.map(r => r.name).join('、'));
  add('ceil.cove', '天花工程', '間接燈槽（含 LED 燈條）', drops.filter(r => ceilOf(r).cove).reduce((a, r) => a + inner(r), 0), 'm', 2100, drops.filter(r => ceilOf(r).cove).map(r => r.name).join('、'));
  const fa = Object.fromEntries(Object.keys(FIN).map(k => [k, 0]));
  for (const w of S.walls) {
    let a = wallLen(w) * w.h / 1e6; for (const o of S.openings) if (o.wallId === w.id) a -= o.w * Math.min(o.h, w.h) / 1e6;
    const ext = isExterior(w, bb);
    for (const [sd, sg] of [['a', 1], ['b', -1]]) if (!ext || sideRoom(w, sg)) { const k = finOf(w, sd).k; fa[k] = (fa[k] || 0) + Math.max(0, a); }
  }
  add('paint.wall', '油漆工程', '牆面乳膠漆（批土、一底二度）', fa.paint / PING, '坪', 900, '已扣除門窗開口，外牆只計室內面');
  add('wall.paper', '牆面工程', '壁紙（含工）', fa.paper / PING, '坪', 1500);
  add('wall.tile', '牆面工程', '壁磚（含工）', fa.tile / PING, '坪', 7500);
  add('wall.wood', '牆面工程', '木皮造型牆板', fa.wood / PING, '坪', 9500);
  add('wall.concrete', '牆面工程', '仿清水模塗裝', fa.concrete / PING, '坪', 4800);
  add('wall.stone', '牆面工程', '石材牆面（含工）', fa.stone / PING, '坪', 18000);
  for (const [k, v] of Object.entries(FIN)) if (v.custom) add('wall.' + k, '牆面工程', v.name + '（自訂材質，含工）', fa[k] / PING, '坪', 6000);
  add('paint.ceil', '油漆工程', '天花板乳膠漆', carea / PING, '坪', 850);
  const doors = S.openings.filter(o => o.type === 'door'), ext = d => { const w = wallById(d.wallId); return w && isExterior(w, bb); };
  add('skirting', '木作與系統櫃', '踢腳板', per - doors.reduce((a, d) => a + d.w * (ext(d) ? 1 : 2), 0) / 1000, 'm', 380, '空間周長扣除門寬');
  for (const k of Object.keys(CAB)) { const its = S.items.filter(i => i.kind === k); add('cab.' + k, '木作與系統櫃', LIB[k].name, its.reduce((a, i) => a + i.w / 303, 0), '尺', CAB[k], its.map(i => i.code).join('、')); }
  { const hw = S.items.filter(i => CAB_KINDS.includes(i.kind)).map(i => cabCut(i).hw); add('cab.hinge', '木作與系統櫃', '緩衝鉸鍊', hw.reduce((a, h) => a + h.hinge, 0), '個', 180); add('cab.slide', '木作與系統櫃', '抽屜緩衝滑軌', hw.reduce((a, h) => a + h.slide, 0), '組', 950); add('cab.rod', '木作與系統櫃', '吊衣桿', hw.reduce((a, h) => a + h.rod, 0), '支', 450); }
  add('door.main', '門窗工程', '大門（防盜、含五金）', doors.filter(ext).length, '樘', 45000);
  add('door.room', '門窗工程', '室內門（含門框、五金）', doors.filter(d => !ext(d)).length, '樘', 16000);
  const wins = S.openings.filter(o => o.type === 'window');
  add('win', '門窗工程', '氣密窗', wins.reduce((a, o) => a + o.w * o.h / 1e6, 0) / .0918, '才', 950, `${wins.length} 樘，1 才 = 30.3 × 30.3 cm`);
  const MP = { outlet: ['插座出線口', '口', 1300], light: ['燈具出線口', '處', 1000], switch: ['開關', '處', 900], water: ['給水出口', '處', 2800], drain: ['排水口', '處', 3200], data: ['網路弱電出口', '處', 1800] };
  for (const [k, [n, u, pr]] of Object.entries(MP)) add('mep.' + k, '水電工程', n, S.mep.filter(m => m.kind === k).length, u, pr);
  for (const [k, f] of Object.entries(FX)) { const ls = S.mep.filter(m => m.kind === 'light' && (m.fx || 'down') === k); add('fx.' + k, '水電工程', f.name + '（燈具，含安裝）', k === 'strip' ? ls.reduce((a, m) => a + (m.len ?? f.len), 0) / 1000 : ls.length, k === 'strip' ? 'm' : '盞', f.price, ls.map(m => m.code).join('、')); }
  const PP = { cold: ['冷水管', 650], hot: ['熱水管（含保溫）', 900], drain: ['排水管', 1100], power: ['電力配線', 480] };
  for (const [k, [n, pr]] of Object.entries(PP)) add('pipe.' + k, '水電工程', n, S.pipes.filter(p => p.kind === k).reduce((a, p) => a + plen(p), 0) / 1000, 'm', pr, '依圖面管線長度');
  add('mep.ac', '空調工程', '分離式冷氣（含安裝）', S.mep.filter(m => m.kind === 'ac').length, '台', 38000);
  for (const k of Object.keys(FURN_PRICE)) { const its = S.items.filter(i => i.kind === k); add('furn.' + k, ['toilet', 'vanity', 'bathtub', 'shower'].includes(k) ? '衛浴設備' : '家具與家電', LIB[k].name, its.length, '件', FURN_PRICE[k], its.map(i => i.code).join('、')); }
  return lines;
}
function estimate() {
  const pr = P.prices || {}, off = S.estOff || {};
  const lines = takeoff().map(l => ({ ...l, price: pr[l.key] ?? l.price, off: !!off[l.key] }));
  for (const x of S.extras || []) lines.push({ key: 'x.' + x.id, x, cat: '其他', name: x.name, qty: +x.qty || 0, unit: x.unit, price: +x.price || 0, off: false });
  const val = l => l.off ? 0 : Math.round(l.qty * l.price);
  const sub = lines.reduce((a, l) => a + val(l), 0), fee = Math.round(sub * (P.feePct ?? 10) / 100), tax = P.tax === false ? 0 : Math.round((sub + fee) * .05);
  return { lines, val, sub, fee, tax, total: sub + fee + tax };
}
const nt = n => 'NT$ ' + Math.round(n).toLocaleString('en-US');
const fq = q => Number.isInteger(q) ? String(q) : q.toFixed(2);
function renderEst() {
  const a = document.activeElement, row = a?.closest?.('#estPage [data-key]'), sig = row && (a.dataset.est || a.dataset.xf) ? [row.dataset.key, a.dataset.est || a.dataset.xf] : null;
  const e = estimate(), area = S.rooms.reduce((s, r) => s + roomArea(r), 0) / PING;
  const cats = EST_CATS.map(c => ({ c, v: e.lines.filter(l => l.cat === c).reduce((s, l) => s + e.val(l), 0) })).filter(x => x.v > 0), max = Math.max(1, ...cats.map(x => x.v));
  const row1 = l => l.x
    ? `<div class="et custom" data-key="${l.key}"><button class="ck icon-btn" data-est="delx" aria-label="刪除這個工項">${IC.close}</button><span class="nm-c"><input class="nm" data-xf="name" value="${esc(l.x.name)}" placeholder="工項名稱，例如拆除工程" aria-label="工項名稱"></span><span class="q"><input class="qty" type="number" inputmode="decimal" data-xf="qty" value="${esc(l.x.qty)}" aria-label="數量"></span><span class="u"><input class="nm" data-xf="unit" value="${esc(l.x.unit)}" aria-label="單位"></span><span class="pr"><input class="price" type="number" inputmode="numeric" data-xf="price" value="${esc(l.x.price)}" aria-label="單價"></span><span class="st">${nt(e.val(l))}</span></div>`
    : `<div class="et ${l.off ? 'off' : ''}" data-key="${l.key}"><label class="ck"><input type="checkbox" data-est="on" ${l.off ? '' : 'checked'} aria-label="${esc(l.name)} 列入估價"></label><span class="nm-c">${esc(l.name)}${l.note ? `<small>${esc(l.note)}</small>` : ''}</span><span class="q">${fq(l.qty)}<span class="u-m"> ${l.unit}</span></span><span class="u">${l.unit}</span><span class="pr"><input class="price" type="number" inputmode="numeric" data-est="price" value="${l.price}" aria-label="${esc(l.name)} 單價"></span><span class="st sub-t">${nt(l.qty * l.price)}</span></div>`;
  $('#estIn').innerHTML = `<h1>估價單</h1><p class="lede">工程數量由 ${esc(S.no)} ${esc(S.title)} 自動計算：地坪與天花依空間面積，油漆扣除門窗開口，系統櫃以台尺（30.3 cm）計價。單價可以直接修改，取消勾選的項目不列入總價。</p>
    <div class="doc-tools no-print">${P.sheets.length > 1 ? `<select class="search sheet-sel" id="estSheet" aria-label="選擇圖面">${P.sheets.map(x => `<option value="${x.id}" ${x.id === S.id ? 'selected' : ''}>${esc(x.no)} ${esc(x.title)}</option>`).join('')}</select>` : ''}<button class="btn" id="estCsv">匯出 CSV</button><button class="btn" id="estPrint">列印或存成 PDF</button><button class="btn ${P.deal ? '' : 'btn-primary'}" id="estDeal">${P.deal ? '查看合約與變更' : '簽約後鎖定合約版'}</button></div>
    <div class="est-sum"><div class="est-total"><small>${esc(P.code)} ${esc(P.name)}，${esc(S.no)} ${esc(S.title)}</small><b>${nt(e.total)}</b><span>含工程管理費與營業稅${area ? `，室內 ${area.toFixed(1)} 坪，平均每坪 ${nt(e.total / area)}` : ''}</span></div>
      <div class="est-cats">${cats.map(x => `<div class="est-cat"><span>${x.c}</span><span class="bar"><i style="width:${(x.v / max * 100).toFixed(1)}%"></i></span><b>${nt(x.v)}</b></div>`).join('') || '<p class="crumb" style="margin:6px 0">圖面還沒有可計算的工項。</p>'}</div></div>
    <div class="table"><div class="et head"><span></span><span>工項</span><span class="q">數量</span><span class="u">單位</span><span class="pr">單價</span><span class="st">小計</span></div>
    ${EST_CATS.map(c => { const ls = e.lines.filter(l => l.cat === c); if (!ls.length && c !== '其他') return ''; return `<div class="et cat"><span>${c}</span><span class="st">${nt(ls.reduce((s, l) => s + e.val(l), 0))}</span></div>` + ls.map(row1).join('') + (c === '其他' ? `<div class="et addrow no-print"><button class="btn" data-est="addx">${IC.plus}新增自訂工項</button><span class="crumb">例如拆除、泥作、窗簾、設計費</span></div>` : ''); }).join('')}
    <div class="est-foot">
      <div class="kv2"><span>工程小計</span><b>${nt(e.sub)}</b></div>
      <div class="kv2"><span>工程管理費 <input class="pct" type="number" inputmode="decimal" data-est="fee" value="${P.feePct ?? 10}" aria-label="管理費百分比"> %</span><b>${nt(e.fee)}</b></div>
      <div class="kv2"><label class="chk" style="padding:0;min-height:0"><input type="checkbox" data-est="tax" ${P.tax === false ? '' : 'checked'}>營業稅 5%</label><b>${nt(e.tax)}</b></div>
      <div class="kv2 grand"><span>總計</span><b>${nt(e.total)}</b></div>
    </div></div>
    <p class="crumb" style="margin-top:14px">數量依圖面尺寸估算，正式報價前請現場丈量確認。預設單價為台灣一般住宅行情參考，可依你的配合廠商修改，修改後整個專案通用。</p>`;
  if (cloud.pid && readOnly()) $$('#estPage input').forEach(x => { x.disabled = true; });
  if (sig) { const n = $(`#estPage [data-key="${sig[0]}"] [data-est="${sig[1]}"], #estPage [data-key="${sig[0]}"] [data-xf="${sig[1]}"]`); if (n) n.focus(); }
}
function estEdit(fn) { commit(); fn(); setTimeout(() => changed(), 0); }
$('#estPage').addEventListener('change', e => {
  const t = e.target, row = t.closest('[data-key]'), key = row?.dataset.key;
  if (t.id === 'estSheet') return switchSheet(t.value);
  if (t.dataset.est === 'on') estEdit(() => { S.estOff = S.estOff || {}; if (t.checked) delete S.estOff[key]; else S.estOff[key] = true; });
  if (t.dataset.est === 'price') estEdit(() => { P.prices = P.prices || {}; P.prices[key] = Math.max(0, +t.value || 0); });
  if (t.dataset.est === 'fee') estEdit(() => { P.feePct = Math.max(0, +t.value || 0); });
  if (t.dataset.est === 'tax') estEdit(() => { P.tax = t.checked; });
  if (t.dataset.xf) estEdit(() => { const x = (S.extras || []).find(v => 'x.' + v.id === key); if (x) x[t.dataset.xf] = t.type === 'number' ? +t.value || 0 : t.value; });
});
$('#estPage').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'estPrint') window.print();
  if (b.id === 'estDeal') { setTab('pm'); $('#pmPage').scrollTop = 0; if (!P.deal && !readOnly()) openLock(); }
  if (b.id === 'estCsv') exportEstCSV();
  if (b.dataset.est === 'addx') { commit(); S.extras = S.extras || []; const x = { id: uid(), name: '', qty: 1, unit: '式', price: 0 }; S.extras.push(x); changed(); $(`#estPage [data-key="x.${x.id}"] [data-xf="name"]`)?.focus(); }
  if (b.dataset.est === 'delx') { const key = b.closest('[data-key]').dataset.key; estEdit(() => { S.extras = (S.extras || []).filter(v => 'x.' + v.id !== key); }); }
});
function exportEstCSV() {
  const e = estimate(), rows = [['類別', '工項', '數量', '單位', '單價', '小計', '備註']];
  for (const c of EST_CATS) for (const l of e.lines.filter(v => v.cat === c && !v.off)) rows.push([c, l.name, l.qty, l.unit, l.price, e.val(l), l.note || '']);
  rows.push([], ['', '工程小計', '', '', '', e.sub], ['', `工程管理費 ${P.feePct ?? 10}%`, '', '', '', e.fee], ['', '營業稅 5%', '', '', '', e.tax], ['', '總計', '', '', '', e.total]);
  const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  download(URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), `${P.code}-${S.no}-估價單.csv`);
}

/* ============ elevation ============ */
const ev = { wall: null, side: 1, hits: [] };
const ecv = $('#elevCv'), ectx = ecv.getContext('2d');
let edpr = 1;
const elevOpen = () => !$('#elev').hidden;
function wallFrame(w, side) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, nx = -uy, ny = ux;
  const dx = -side * nx, dy = -side * ny, rx = -dy, ry = dx;
  const pr = (x, y) => (x - w.x1) * rx + (y - w.y1) * ry, o = Math.min(pr(w.x1, w.y1), pr(w.x2, w.y2));
  return { L, nx, ny, dx, dy, H: (x, y) => pr(x, y) - o, off: (x, y) => ((x - w.x1) * nx + (y - w.y1) * ny) * side };
}
function elevData(wall = wallById(ev.wall), side = ev.side) {
  const w = wall; if (!w) return null; const f = wallFrame(w, side), t = w.t;
  const ops = S.openings.filter(o => o.wallId === w.id).map(o => {
    const g = opGeom(o), c = f.H(g.cx, g.cy), r = { o, a: c - o.w / 2, b: c + o.w / 2 };
    if (o.type === 'door') { const d = doorPts(o, g); r.hinge = f.H(d.Hx, d.Hy) < c ? 'l' : 'r'; }
    return r;
  });
  const items = [];
  for (const it of S.items) {
    if (it.kind === 'rug') continue;
    const a = it.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const lx = sx * it.w / 2, ly = sy * it.d / 2; return [it.x + lx * cs - ly * sn, it.y + lx * sn + ly * cs]; });
    const offs = pts.map(p => f.off(p[0], p[1])), hs = pts.map(p => f.H(p[0], p[1]));
    if (Math.max(...offs) <= t / 2 || Math.min(...offs) > t / 2 + 150) continue;
    const a0 = Math.min(...hs), b0 = Math.max(...hs); if (Math.min(b0, f.L) - Math.max(a0, 0) < 50) continue;
    items.push({ it, a: a0, b: b0, y0: it.z || 0, y1: (it.z || 0) + it.h, near: Math.min(...offs) });
  }
  items.sort((p, q) => p.near - q.near);
  const mep = S.mep.filter(m => { const d = f.off(m.x, m.y), h = f.H(m.x, m.y); return d > -t / 2 - 10 && d < t / 2 + 250 && h >= -50 && h <= f.L + 50; }).map(m => ({ m, h: f.H(m.x, m.y) }));
  return { w, f, ops, items, mep, Hw: w.h };
}
function elevTitle(d) {
  const { w, f } = d, k = w.t / 2 + 300, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
  const room = (ev.at && roomAt(ev.at.x, ev.at.y)) || roomAt(mx + f.nx * ev.side * k, my + f.ny * ev.side * k);
  const ang = Math.atan2(f.dx, -f.dy) * 180 / Math.PI, dirs = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
  const no = 'E-' + String(S.walls.indexOf(w) + 1).padStart(2, '0');
  return { t: `${no} ${room ? room.name : '未分區'}，${dirs[((Math.round(ang / 45) % 8) + 8) % 8]}側牆面`, s: `${S.no} ${S.title}，牆長 ${fmt(f.L)} mm，牆高 ${fmt(w.h)} mm，${d.items.length} 件櫃體家具，${d.mep.length} 處點位` };
}
function bestSide(w) {
  let best = 1, score = -1;
  for (const s of [1, -1]) {
    const d = elevData(w, s), f = d.f, k = w.t / 2 + 300;
    const room = roomAt((w.x1 + w.x2) / 2 + f.nx * s * k, (w.y1 + w.y2) / 2 + f.ny * s * k);
    const sc = d.items.length * 3 + d.mep.length + (room ? 1 : 0); if (sc > score) { score = sc; best = s; }
  }
  return best;
}
function drawElevItem(g, e, X, Y, s) {
  const it = e.it, mc = MATS[it.mat]?.c || '#D9BC90', a = e.a, b = e.b, z0 = e.y0, z1 = e.y1, ln = mix(mc, '#2A2A27', .55), body = mix(mc, COL.sheet, .35);
  const R = (u0, h0, u1, h1, fill, stroke = ln) => { const x = X(u0), y = Y(h1), w = (u1 - u0) * s, h = (h1 - h0) * s; if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.strokeRect(x, y, w, h); } };
  const doors = (u0, u1, h0, h1, n) => { g.strokeStyle = ln; g.lineWidth = .8; for (let i = 1; i < n; i++) { const u = u0 + (u1 - u0) * i / n; line(X(u), Y(h1), X(u), Y(h0)); } for (let i = 0; i < n; i++) { const u = u0 + (u1 - u0) * (i + (i % 2 ? .12 : .88)) / n; line(X(u), Y(h0 + (h1 - h0) * .45), X(u), Y(h0 + (h1 - h0) * .55)); } };
  const n = Math.max(1, Math.round((b - a) / 450));
  switch (it.kind) {
    case 'counter': R(a, 0, b, 100, '#3A3A36', null); R(a, 100, b, z1 - 40, body); doors(a, b, 100, z1 - 40, n); R(a - 10, z1 - 40, b + 10, z1, '#E4E1DA'); break;
    case 'upper': case 'wardrobe': case 'cabinet': case 'nightstand': { const sx = (b - a) / it.w; g.save(); drawCab(g, it, u => X(a + u * sx), z => Y(z0 + z), s, false, false); g.restore(); break; }
    case 'tvstand': { const sx = (b - a) / it.w; g.save(); drawCab(g, it, u => X(a + u * sx), z => Y(z0 + z), s, false, false); g.restore(); const tw = Math.min(1600, (b - a) * .8), c = (a + b) / 2; R(c - tw / 2, 900, c + tw / 2, 900 + tw * 9 / 16, '#262624', '#000'); break; }
    case 'island': R(a, 0, b, z1 - 40, body); R(a, z1 - 40, b, z1, '#E4E1DA'); break;
    case 'shelf': R(a, z0, b, z1, null); g.strokeStyle = ln; for (let i = 1; i < 5; i++) { const h = z0 + (z1 - z0) * i / 5; line(X(a), Y(h), X(b), Y(h)); } break;
    case 'vanity': R(a, 0, b, z1 - 50, body); doors(a, b, 0, z1 - 50, Math.min(2, n)); R(a, z1 - 50, b, z1, '#F4F4F1'); R((a + b) / 2 - (b - a) * .32, z1 + 250, (a + b) / 2 + (b - a) * .32, z1 + 950, '#DDE6E6'); break;
    case 'bed': R(a, 0, b, 1000, body); R(a, 0, b, 280, mix(mc, COL.sheet, .15)); R(a + 20, 280, b - 20, 480, '#F1EFEA'); break;
    case 'sofa': case 'armchair': R(a, 80, b, z1, body); g.strokeStyle = ln; line(X(a + 150), Y(420), X(b - 150), Y(420)); line(X(a + 150), Y(80), X(a + 150), Y(620)); line(X(b - 150), Y(80), X(b - 150), Y(620)); break;
    case 'table': case 'desk': case 'coffee': case 'bench': R(a, z1 - 40, b, z1, body); R(a + 40, 0, a + 90, z1 - 40, body); R(b - 90, 0, b - 40, z1 - 40, body); break;
    case 'fridge': R(a, 0, b, z1, '#D5D8D7'); g.strokeStyle = ln; line(X(a), Y(z1 * .62), X(b), Y(z1 * .62)); break;
    case 'toilet': R(a + (b - a) * .12, 0, b - (b - a) * .12, 400, '#F7F7F4'); R(a, 380, b, 780, '#F7F7F4'); break;
    case 'bathtub': R(a, 0, b, z1, '#F7F7F4'); g.strokeStyle = ln; line(X(a), Y(z1 - 60), X(b), Y(z1 - 60)); break;
    case 'shower': g.setLineDash([6, 4]); R(a, 0, b, 2000, 'rgba(207,224,224,.35)', '#7A9A9E'); g.setLineDash([]); break;
    case 'plant': R(a + (b - a) * .2, 0, b - (b - a) * .2, 420, '#D9D5CC'); g.fillStyle = hexA(mc, .45); g.strokeStyle = ln; g.beginPath(); g.arc(X((a + b) / 2), Y(z1 * .68), (b - a) * .55 * s, 0, 7); g.fill(); g.stroke(); break;
    default: R(a, z0, b, z1, body);
  }
  const hz = it.kind === 'bed' ? 1000 : it.kind === 'shower' ? 2000 : it.kind === 'vanity' ? z1 + 950 : z1;
  ev.hits.push({ x0: X(a), x1: X(b), y0: Y(hz), y1: Y(z0), id: it.id });
  if (sel && sel.type === 'items' && sel.id === it.id) { g.strokeStyle = COL.sel; g.lineWidth = 2; g.setLineDash([5, 3]); g.strokeRect(X(a) - 4, Y(hz) - 4, (b - a) * s + 8, (hz - z0) * s + 8); g.setLineDash([]); }
  if ((b - a) * s > 48 && (z1 - z0) * s > 30) {
    const cy = Y((z0 + Math.min(z1, z0 + 1400)) / 2);
    txt(it.code, X((a + b) / 2), cy - 7, 11, { weight: 600, stretch: true, halo: true, color: '#4F4331' });
    txt(`${fmt(b - a)} × ${fmt(it.h)}`, X((a + b) / 2), cy + 8, 10, { stretch: true, halo: true, color: COL.muted });
  }
}
function drawElevTo(g, W, Hc, dpr, exporting, fixedS) {
  const d = elevData(); if (!d) return null; const { f } = d, Lw = f.L, Hw = d.Hw;
  const saveC = C; C = g;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = COL.sheet; g.fillRect(0, 0, W, Hc);
  const padL = 40, padR = 80, padT = fixedS ? 30 : exporting ? 120 : 36, padB = 110;
  const s = fixedS || Math.max(.005, Math.min((W - padL - padR) / (Lw + 300), (Hc - padT - padB) / (Hw + 300)));
  const ox = padL + (W - padL - padR - Lw * s) / 2, oy = padT + (Hc - padT - padB + Hw * s) / 2;
  const X = u => ox + u * s, Y = z => oy - z * s;
  ev.hits = [];
  g.fillStyle = COL.wall;
  g.fillRect(X(-150), Y(0), (Lw + 300) * s, 120 * s);
  g.fillRect(X(-150), Y(Hw + 120), (Lw + 300) * s, 120 * s);
  g.fillRect(X(-150), Y(Hw), 150 * s, Hw * s); g.fillRect(X(Lw), Y(Hw), 150 * s, Hw * s);
  elevFace(g, d.w, X, Y, s, Lw, Hw);
  for (const op of d.ops) {
    const o = op.o, a = op.a, b = op.b;
    if (o.type === 'door') {
      const h = Math.min(o.h, Hw); g.fillStyle = '#FFFFFF'; g.fillRect(X(a), Y(h), (b - a) * s, h * s);
      g.strokeStyle = COL.ink; g.lineWidth = 1.2; g.strokeRect(X(a), Y(h), (b - a) * s, h * s);
      const hx = op.hinge === 'l' ? X(a) : X(b), lx = op.hinge === 'l' ? X(b) : X(a);
      if (!o.noLeaf) { g.lineWidth = .8; g.setLineDash([5, 4]); line(lx, Y(h), hx, Y(h / 2)); line(lx, Y(0), hx, Y(h / 2)); g.setLineDash([]); }
      txt(`門 ${o.w} × ${o.h}`, X((a + b) / 2), Y(h) + 14, 10, { stretch: true, halo: true, color: COL.ink });
    } else {
      const z0 = Math.min(o.sill, Hw), z1 = Math.min(o.sill + o.h, Hw); if (z1 <= z0) continue;
      g.fillStyle = '#E3ECEF'; g.fillRect(X(a), Y(z1), (b - a) * s, (z1 - z0) * s);
      g.strokeStyle = '#4E626C'; g.lineWidth = 1.2; g.strokeRect(X(a), Y(z1), (b - a) * s, (z1 - z0) * s);
      g.lineWidth = .8; g.strokeRect(X(a + 50), Y(z1 - 50), (b - a - 100) * s, (z1 - z0 - 100) * s); line(X((a + b) / 2), Y(z1 - 50), X((a + b) / 2), Y(z0 + 50));
      g.lineWidth = 2; line(X(a - 40), Y(z0), X(b + 40), Y(z0));
      txt(`窗 ${o.w} × ${o.h}，窗台 ${o.sill}`, X((a + b) / 2), Y(z0) + 13, 10, { stretch: true, halo: true, color: '#3E525C' });
    }
  }
  for (const e of d.items) drawElevItem(g, e, X, Y, s);
  for (const { m, h } of d.mep) {
    const x = X(h);
    if (m.kind === 'light') { const y = Y(Hw); g.fillStyle = '#55564F'; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.closePath(); g.fill(); txt(m.code, x + 10, y + 10, 10, { align: 'left', weight: 600, stretch: true, halo: true }); continue; }
    const y = Y(Math.min(m.h, Hw - 100)); mepSym({ ...m, x, y }, 1);
    txt(`${m.code}  H${Math.round(m.h / 10)}`, x + 11, y - 9, 10, { align: 'left', weight: 600, stretch: true, halo: true, color: '#3D4A41' });
  }
  const brk = [0, Lw]; d.ops.forEach(o => brk.push(o.a, o.b)); d.items.forEach(e => brk.push(e.a, e.b));
  const pts = [...new Set(brk.map(v => Math.round(clamp(v, 0, Lw))))].sort((p, q) => p - q).filter((v, i, arr) => i === 0 || (v - arr[i - 1]) * s > 12);
  if (pts[pts.length - 1] !== Math.round(Lw)) pts[pts.length - 1] = Math.round(Lw);
  const y1 = Y(0) + 120 * s + 32, y2 = y1 + 30;
  for (let i = 1; i < pts.length; i++) { const seg = pts[i] - pts[i - 1]; dimLine(X(pts[i - 1]), y1, X(pts[i]), y1, 1, seg * s > 36 ? fmt(seg) : ''); }
  dimLine(X(0), y2, X(Lw), y2, 1, fmt(Lw));
  const xr = X(Lw) + 150 * s + 30; dimLine(xr, Y(0), xr, Y(Hw), 1, fmt(Hw));
  txt('完成地坪', X(0) + 6, Y(0) - 10, 10, { align: 'left', color: COL.muted, halo: true });
  txt(`天花 ${fmt(Hw)}`, X(0) + 6, Y(Hw) + 12, 10, { align: 'left', color: COL.muted, halo: true });
  C = saveC;
  return d;
}
function resizeElev() {
  const r = $('#elev .elev-box').getBoundingClientRect(); if (!r.width) return;
  edpr = Math.min(devicePixelRatio || 1, 2); ecv.width = Math.round(r.width * edpr); ecv.height = Math.round(r.height * edpr); drawElev();
}
function drawElev() {
  if (!elevOpen()) return; if (!wallById(ev.wall)) return closeElev();
  const r = $('#elev .elev-box').getBoundingClientRect(); if (!r.width) return;
  const d = drawElevTo(ectx, r.width, r.height, edpr, false), t = elevTitle(d);
  $('#elevTitle').textContent = t.t; $('#elevSub').textContent = t.s;
}
function openElev(id, side, keepAt) {
  if (wallById(id)?.arc) { flash('弧形牆目前沒有立面圖'); return; }
  if (!keepAt) ev.at = null; ev.wall = id; ev.side = side; setSheet(false); closeSheetMenu(); closeBgPop(); closeLayers();
  if (tool !== 'select') setTool('select');
  $('#elev').hidden = false; $('#elevBtn').setAttribute('aria-pressed', 'true'); resizeElev();
}
function closeElev() { $('#elev').hidden = true; $('#elevBtn').setAttribute('aria-pressed', 'false'); draw(); }
new ResizeObserver(() => { if (elevOpen()) resizeElev(); }).observe($('#elev .elev-box'));
ecv.addEventListener('pointerdown', e => {
  const r = ecv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const h = [...ev.hits].reverse().find(q => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1);
  select(h ? { type: 'items', id: h.id } : { type: 'walls', id: ev.wall }); drawElev();
});
ecv.addEventListener('pointermove', e => { const r = ecv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; ecv.style.cursor = ev.hits.some(q => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1) ? 'pointer' : 'default'; });
$('#elevClose').onclick = closeElev;
$('#elevFlip').onclick = () => { ev.side = -ev.side; ev.at = null; drawElev(); };
const stepWall = k => { const i = S.walls.findIndex(w => w.id === ev.wall), w = S.walls[(i + k + S.walls.length) % S.walls.length]; ev.wall = w.id; ev.side = bestSide(w); ev.at = null; sel = { type: 'walls', id: w.id }; renderInspector(); draw(); drawElev(); };
$('#elevPrev').onclick = () => stepWall(-1); $('#elevNext').onclick = () => stepWall(1);
$('#elevBtn').onclick = () => { if (elevOpen()) closeElev(); else if (tool === 'elev') setTool('select'); else setTool('elev'); };
$('#elevDl').onclick = () => {
  const W = 2400, Hc = 1400, c = document.createElement('canvas'); c.width = W; c.height = Hc;
  const g = c.getContext('2d'), d = drawElevTo(g, W, Hc, 1, true); if (!d) return; const t = elevTitle(d);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.ink; g.textBaseline = 'top'; g.font = '700 36px Archivo, "Noto Sans TC", sans-serif'; g.fillText(`${P.code}  ${t.t}`, 48, 36);
  g.font = '400 22px Archivo, "Noto Sans TC", sans-serif'; g.fillStyle = COL.muted; g.fillText(`${t.s}，單位 mm，尺寸以現場實測為準`, 48, 84);
  download(c.toDataURL('image/png'), `${P.code}-${S.no}-${t.t.split(' ')[0]}-立面.png`);
};

/* ============ wall finishes ============ */
const FIN = {
  paint: { name: '油漆', tex: 'painted_plaster_wall', k: .3, r: .9 }, paper: { name: '壁紙', tex: 'rough_linen', s: .5, k: .9, r: .9 }, tile: { name: '磁磚', tex: 'long_white_tiles', k: 1, r: .25 },
  wood: { name: '木皮牆板', tex: 'oak_veneer_01', k: 1.2, r: .6 }, concrete: { name: '清水模', tex: 'concrete_wall_004', k: .9, r: .85 }, stone: { name: '石材', tex: 'marble_01', k: .8, r: .3 }
};
const WALL_COLORS = [['#ECEAE3', '白'], ['#E9E1D2', '米白'], ['#D8D2C7', '暖灰'], ['#B9C2AE', '灰綠'], ['#B7C3CB', '霧藍'], ['#C9A48C', '赭粉'], ['#46594A', '深綠'], ['#4C4D49', '炭灰'], ['#A5A39C', '清水灰'], ['#E6E3DD', '石白'], ['#B88E62', '柚木'], ['#7B5B42', '胡桃']];
const DEF_FIN = { k: 'paint', c: '#ECEAE3' };
const finOf = (w, side) => (w.fin && w.fin[side]) || DEF_FIN;
function sideRoom(w, sg) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L, k = w.t / 2 + 300;
  return roomAt((w.x1 + w.x2) / 2 + nx * sg * k, (w.y1 + w.y2) / 2 + ny * sg * k);
}
function drawFinishes(px) {
  for (const w of S.walls) {
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (L < 1) continue;
    const nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L;
    for (const [side, sg] of [['a', 1], ['b', -1]]) {
      const f = finOf(w, side); if (f.k === 'paint' && f.c === DEF_FIN.c) continue;
      const off = sg * (w.t / 2 - 2.4 * px);
      C.strokeStyle = f.c; C.lineWidth = 3 * px; C.setLineDash(f.k === 'paper' ? [7 * px, 3 * px] : f.k === 'tile' ? [2.5 * px, 2 * px] : f.k === 'concrete' ? [10 * px, 3 * px, 2 * px, 3 * px] : f.k === 'stone' ? [14 * px, 2 * px] : []);
      if (w.arc) { C.beginPath(); offsetPts(w, off).forEach(([x, y], i) => i ? C.lineTo(x, y) : C.moveTo(x, y)); C.stroke(); } else line(w.x1 + nx * off, w.y1 + ny * off, w.x2 + nx * off, w.y2 + ny * off);
    }
  }
  C.setLineDash([]);
}
function finSpec(f) { const d = FIN[f.k] || FIN.paint; return d.img ? d : { ...d, c: f.c, tint: 1 }; }
function faceMat(w, side) { return surf(finSpec(finOf(w, side))); }
function elevFace(g, w, X, Y, s, Lw, Hw) {
  const f = finOf(w, ev.side === 1 ? 'a' : 'b');
  g.fillStyle = f.k === 'paint' && f.c === DEF_FIN.c ? '#F1F0EA' : mix(f.c, COL.sheet, .25); g.fillRect(X(0), Y(Hw), Lw * s, Hw * s);
  g.strokeStyle = mix(f.c, '#3A3A36', .35); g.lineWidth = .6;
  if (f.k === 'tile') { for (let u = 300; u < Lw; u += 300) line(X(u), Y(0), X(u), Y(Hw)); for (let z = 600; z < Hw; z += 600) line(X(0), Y(z), X(Lw), Y(z)); }
  if (f.k === 'wood') for (let u = 150; u < Lw; u += 150) line(X(u), Y(0), X(u), Y(Hw));
  if (f.k === 'paper') { g.setLineDash([2, 6]); for (let u = 530; u < Lw; u += 530) line(X(u), Y(0), X(u), Y(Hw)); g.setLineDash([]); }
  if (f.k === 'concrete') { for (let u = 900; u < Lw; u += 900) line(X(u), Y(0), X(u), Y(Hw)); for (let z = 600; z < Hw; z += 600) line(X(0), Y(z), X(Lw), Y(z)); g.fillStyle = mix(f.c, '#3A3A36', .45); for (let u = 225; u < Lw; u += 450) for (let z = 150; z < Hw; z += 300) { g.beginPath(); g.arc(X(u), Y(z), Math.max(.8, 10 * s), 0, 7); g.fill(); } }
  if (f.k === 'stone') { for (let u = 1200; u < Lw; u += 1200) line(X(u), Y(0), X(u), Y(Hw)); for (let z = 2400; z < Hw; z += 2400) line(X(0), Y(z), X(Lw), Y(z)); }
}

/* ============ room material boards ============ */
let boardRoom = null;
function roomFinishes(r) {
  const out = [];
  for (const w of S.walls) for (const [side, sg] of [['a', 1], ['b', -1]]) if (sideRoom(w, sg) === r) { const f = finOf(w, side); if (!out.some(x => x.k === f.k && x.c === f.c)) out.push(f); }
  return out;
}
function boardHtml(r, list = r.board || []) {
  return `<div class="bchips"><span class="mchip">${swI(FLOORS[r.floor])}地坪 ${esc(FLOORS[r.floor]?.name || '')}</span>${roomFinishes(r).map(f => `<span class="mchip">${swI(finSpec(f))}牆面 ${esc(FIN[f.k]?.name || '')}</span>`).join('')}</div>
    ${list.length ? `<div class="btiles">${list.map(b => `<div class="btile">${b.k === 'photo' ? `<img class="sw-b" src="${IMGS[b.img] || ''}" alt="${esc(b.name)}">` : `<i class="sw-b" style="background:${b.c}"></i>`}<span>${esc(b.name)}</span></div>`).join('')}</div>` : ''}`;
}
function boardsSection() {
  if (!S.rooms.length) return '';
  return `<h2>空間材質板</h2><p class="lede" style="margin-bottom:12px">每個空間的地坪、牆面與材質色票，提案時可以直接給屋主看。到平面圖點選房間即可新增色票或材料照片。</p>
    <div class="boards">${S.rooms.map(r => `<button class="bcard" data-pick="rooms:${r.id}"><div class="bcard-h"><b>${esc(r.name)}</b><span>${roomArea(r).toFixed(1)} m²</span></div>${boardHtml(r)}</button>`).join('')}</div>`;
}
function show3dBoard(r) {
  const el = $('#board3d'); if (!r) { el.hidden = true; return; }
  const items = [...(r.board || [])].slice(0, 6);
  el.innerHTML = `<b>${esc(r.name)} 材質板</b>` + boardHtml(r, items); el.hidden = false;
}
$('#boardFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; const r = S.rooms.find(x => x.id === boardRoom); if (!f || !r) return;
  const url = URL.createObjectURL(f);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const id = uid(); IMGS[id] = c.toDataURL('image/jpeg', .82); if (!saveImgs()) flash('照片太大，瀏覽器存不下，重新整理後需要重新加入');
    commit(); r.board = r.board || []; r.board.push({ id: uid(), k: 'photo', img: id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 20) }); changed();
  } catch (err) { alert('無法讀取這張照片。請改用 JPG 或 PNG 檔。'); } finally { URL.revokeObjectURL(url); }
});

/* ============ size presets ============ */
const PRESETS = {
  bed: [['單人 3.5 × 6.2 尺', 1060, 1880], ['標準雙人 5 × 6.2 尺', 1520, 1880], ['加大雙人 6 × 6.2 尺', 1820, 1880], ['特大雙人 6 × 7 尺', 1820, 2120]],
  sofa: [['雙人座', 1800, 900, 800], ['三人座', 2200, 900, 800], ['四人座', 2600, 950, 800]],
  armchair: [['單椅', 800, 800, 800], ['主人椅', 900, 900, 900]],
  coffee: [['小茶几', 1000, 500, 400], ['標準茶几', 1200, 600, 400], ['圓茶几 Ø80', 800, 800, 400]],
  tvstand: [['5 尺', 1515, 400, 500], ['6 尺', 1818, 400, 500], ['8 尺', 2424, 400, 450]],
  table: [['4 人餐桌', 1200, 800, 750], ['6 人餐桌', 1600, 900, 750], ['8 人餐桌', 2000, 1000, 750]],
  chair: [['餐椅', 450, 450, 820], ['吧台椅', 400, 400, 750]],
  bench: [['4 尺長凳', 1212, 360, 450], ['5 尺長凳', 1515, 360, 450], ['6 尺長凳', 1818, 360, 450]],
  counter: [['6 尺一字型', 1818, 600, 860], ['7 尺一字型', 2121, 600, 860], ['8 尺一字型', 2424, 600, 860], ['10 尺一字型', 3030, 600, 860]],
  upper: [['4 尺吊櫃', 1212, 350, 700], ['6 尺吊櫃', 1818, 350, 700], ['8 尺吊櫃', 2424, 350, 700]],
  island: [['5 尺中島', 1515, 900, 900], ['6 尺中島', 1818, 1000, 900], ['7 尺中島', 2121, 1050, 900]],
  fridge: [['單門', 550, 600, 1450], ['雙門', 650, 700, 1700], ['對開門', 910, 740, 1790]],
  wardrobe: [['4 尺衣櫃', 1212, 600, 2400], ['6 尺衣櫃', 1818, 600, 2400], ['8 尺衣櫃', 2424, 600, 2400]],
  nightstand: [['小床頭櫃', 450, 400, 500], ['大床頭櫃', 600, 450, 550]],
  desk: [['4 尺書桌', 1200, 600, 750], ['140 書桌', 1400, 700, 750], ['160 書桌', 1600, 800, 750]],
  shelf: [['80 書櫃', 800, 350, 2000], ['120 書櫃', 1200, 350, 2000], ['160 書櫃', 1600, 350, 2000]],
  cabinet: [['3 尺矮櫃', 909, 450, 900], ['4 尺矮櫃', 1212, 450, 900], ['6 尺矮櫃', 1818, 450, 900]],
  toilet: [['單體馬桶', 400, 700, 750], ['短版馬桶', 370, 640, 750]],
  vanity: [['60 浴櫃', 600, 480, 850], ['80 浴櫃', 800, 500, 850], ['100 浴櫃', 1000, 500, 850]],
  bathtub: [['140 浴缸', 1400, 700, 550], ['150 浴缸', 1500, 750, 550], ['170 浴缸', 1700, 750, 580]],
  shower: [['90 方形', 900, 900, 2000], ['100 方形', 1000, 1000, 2000], ['120 × 90', 1200, 900, 2000]],
  rug: [['160 × 230', 1600, 2300, 10], ['200 × 300', 2000, 3000, 10]],
  plant: [['小盆栽', 300, 300, 600], ['中型植栽', 450, 450, 1200], ['大型植栽', 600, 600, 1800]]
};

/* ============ first-person walk ============ */
const walk = { on: false, yaw: 0, pitch: 0, keys: {}, last: 0, drag: null };
const WALKKEY = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'sl', d: 'sr', arrowleft: 'tl', q: 'tl', arrowright: 'tr', e: 'tr' };
function walkBlocked(x, y) {
  for (const w of S.walls) {
    if (distSeg({ x, y }, w.x1, w.y1, w.x2, w.y2) > w.t / 2 + 220) continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, along = ((x - w.x1) * (w.x2 - w.x1) + (y - w.y1) * (w.y2 - w.y1)) / L;
    if (!S.openings.some(o => o.wallId === w.id && o.type === 'door' && Math.abs(along - opGeom(o).pos) < o.w / 2 - 120)) return true;
  }
  return false;
}
function startWalk() {
  if (!T.r) return; if (dirty3d) build3d(); T.fly = null;
  const t = T.ctl.target, mx = t.x * 1000 + T.c.x, my = t.z * 1000 + T.c.y;
  let r = roomAt(mx, my); const pos = r && !walkBlocked(mx, my) ? new THREE.Vector3(t.x, 1.55, t.z) : null;
  if (!pos) { r = S.rooms.find(x => x.name.includes('客廳')) || S.rooms[0]; if (!r) { flash('先畫出空間才能走動'); return; } }
  const p = pos || V3(r.x + r.w / 2, r.y + r.h / 2, 1550);
  const dir = new THREE.Vector3(); T.cam.getWorldDirection(dir); walk.yaw = Math.atan2(-dir.x, -dir.z); walk.pitch = 0;
  T.cam.position.copy(p); walk.on = true; walk.keys = {}; walk.last = performance.now(); T.ctl.enabled = false;
  $('#walkpad').hidden = false; $('#walkBtn').setAttribute('aria-pressed', 'true'); show3dBoard(null);
  T.vi = -1; updCount(); markChip(''); setCard('第一人稱走動', coarse ? '拖曳畫面環顧四周，按住方向鍵前進或轉向' : '拖曳畫面環顧，WASD 或方向鍵移動，按住 Shift 加速，Esc 結束');
}
function stopWalk(silent) {
  if (!walk.on) return; walk.on = false; walk.keys = {}; T.ctl.enabled = true;
  $('#walkpad').hidden = true; $('#walkBtn').setAttribute('aria-pressed', 'false');
  const f = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)); T.ctl.target.copy(T.cam.position).add(f);
  if (!silent) overview();
}
function stepWalk() {
  const now = performance.now(), dt = Math.min(.05, (now - walk.last) / 1000), k = walk.keys; walk.last = now;
  walk.yaw += ((k.tl ? 1 : 0) - (k.tr ? 1 : 0)) * 1.7 * dt;
  const fwd = (k.f ? 1 : 0) - (k.b ? 1 : 0), str = (k.sr ? 1 : 0) - (k.sl ? 1 : 0);
  if (fwd || str) {
    const sp = 1.4 * dt * (k.run ? 2 : 1), fx = -Math.sin(walk.yaw), fz = -Math.cos(walk.yaw), dx = (fx * fwd - fz * str) * sp, dz = (fz * fwd + fx * str) * sp;
    const p = T.cam.position, mm = (x, z) => [x * 1000 + T.c.x, z * 1000 + T.c.y];
    if (!walkBlocked(...mm(p.x + dx, p.z + dz))) { p.x += dx; p.z += dz; } else if (!walkBlocked(...mm(p.x + dx, p.z))) p.x += dx; else if (!walkBlocked(...mm(p.x, p.z + dz))) p.z += dz;
  }
  T.cam.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
}
function bindWalk(el) {
  el.addEventListener('pointerdown', e => { if (!walk.on) return; walk.drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (!walk.on || !walk.drag) return; const k = e.pointerType === 'touch' ? .0028 : .004; walk.yaw -= (e.clientX - walk.drag.x) * k; walk.pitch = clamp(walk.pitch - (e.clientY - walk.drag.y) * k, -1.2, 1.2); walk.drag = { x: e.clientX, y: e.clientY }; });
  const end = () => { walk.drag = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
$('#walkBtn').onclick = () => walk.on ? stopWalk() : startWalk();
$('#walkpad').addEventListener('pointerdown', e => { const b = e.target.closest('[data-walk]'); if (!b) return; e.preventDefault(); if (b.dataset.walk === 'exit') return stopWalk(); walk.keys[b.dataset.walk] = true; b.setPointerCapture(e.pointerId); });
for (const ev2 of ['pointerup', 'pointercancel', 'lostpointercapture']) $('#walkpad').addEventListener(ev2, e => { const b = e.target.closest('[data-walk]'); if (b) walk.keys[b.dataset.walk] = false; });
addEventListener('keydown', e => {
  if (!walk.on || e.target.matches('input,textarea,select')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { stopWalk(); e.stopImmediatePropagation(); return; }
  if (k === 'shift') walk.keys.run = true;
  if (WALKKEY[k]) { walk.keys[WALKKEY[k]] = true; e.preventDefault(); e.stopImmediatePropagation(); }
});
addEventListener('keyup', e => { if (!walk.on) return; const k = e.key.toLowerCase(); if (k === 'shift') walk.keys.run = false; if (WALKKEY[k]) walk.keys[WALKKEY[k]] = false; });
addEventListener('blur', () => { walk.keys = {}; });

/* ============ cloud sync & collaboration ============ */
const FB_CONFIG = { apiKey: 'AIzaSyB4JtHtKwcCtYi153npzQ1DNHKHZTW_ows', authDomain: 'zhugao-design.firebaseapp.com', projectId: 'zhugao-design', storageBucket: 'zhugao-design.firebasestorage.app', messagingSenderId: '805354716189', appId: '1:805354716189:web:796ba8d18ea12ecb151af4' };
const FBV = '10.14.1';
const COLS = FIELDS.filter(f => f !== 'comments');
const META = ['no', 'title', 'bg', 'locks', 'estOff', 'extras', 'level', 'cad'];
const ROOTF = ['name', 'code', 'prices', 'feePct', 'tax', 'mats', 'pm', 'deal'];
const PEER_COLORS = ['#C2571A', '#2F62B0', '#7646B3', '#B83A6B', '#2E7D5B', '#8A6A10'];
function getMe() {
  let m = {}, cid; try { m = JSON.parse(localStorage.getItem('zhugao.me') || '{}'); } catch (e) { /* ignore */ }
  try { cid = sessionStorage.getItem('zhugao.cid'); if (!cid) { cid = uid() + uid(); sessionStorage.setItem('zhugao.cid', cid); } } catch (e) { cid = uid() + uid(); }
  return { id: cid, name: m.name || '', color: m.color || PEER_COLORS[parseInt(cid.slice(0, 4), 36) % PEER_COLORS.length] };
}
const cloud = { pid: null, fs: null, mod: null, ready: false, synced: null, rootDoc: null, sheetDocs: null, ops: [], uploaded: new Set(), fetching: new Set(), peers: [], unsub: [], me: getMe(), flushTimer: null, pendingRemote: false, hb: null };
const meName = () => cloud.me.name || '我';
const randId = n => { const a = new Uint8Array(n), c = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; crypto.getRandomValues(a); return [...a].map(v => c[v % c.length]).join(''); };
async function fbInit() {
  if (cloud.fs) return;
  if (cloud.initP) return cloud.initP;
  cloud.initP = (async () => {
    const [{ initializeApp }, F, A] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-firestore.js`), import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-auth.js`)]);
    const app = initializeApp(FB_CONFIG);
    let fs; try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (e) { fs = F.getFirestore(app); }
    cloud.mod = F; cloud.A = A; cloud.auth = A.getAuth(app); cloud.auth.languageCode = 'zh-TW';
    cloud.authReady = new Promise(res => {
      let first = true;
      A.onAuthStateChanged(cloud.auth, async u => {
        if (!u) { try { await A.signInAnonymously(cloud.auth); } catch (e) { console.error(e); cloud.authErr = e; cloud.authKnown = true; updLoc(); if (first) { first = false; res(null); } } return; }
        cloud.user = u; cloud.authKnown = true; updAccount(); if (first) { first = false; res(u); } else { fetchBackups(); }
      });
    });
    cloud.fs = fs;
  })();
  return cloud.initP;
}

/* diff / apply */
function diffOps(a, b) {
  const ops = [], J = v => JSON.stringify(v ?? null);
  for (const k of ROOTF) if (J(a[k]) !== J(b[k])) ops.push({ t: 'root', k, v: b[k] ?? null });
  const ao = a.sheets.map(s => s.id), bo = b.sheets.map(s => s.id);
  if (ao.join() !== bo.join()) ops.push({ t: 'root', k: 'sheetOrder', v: bo });
  const am = new Map(a.sheets.map(s => [s.id, s]));
  for (const sb of b.sheets) {
    const sa = am.get(sb.id);
    if (!sa) { ops.push({ t: 'sheetAdd', sh: clone(sb) }); continue; }
    for (const k of META) if (J(sa[k]) !== J(sb[k])) ops.push({ t: 'meta', sid: sb.id, k, v: sb[k] ?? null });
    for (const col of FIELDS) {
      const la = sa[col] || [], lb = sb[col] || [], ma = new Map(la.map(o => [o.id, o])), mb = new Map(lb.map(o => [o.id, o]));
      for (const [id, o] of mb) { const p = ma.get(id); if (!p || J(p) !== J(o)) ops.push({ t: 'obj', sid: sb.id, col, id, v: clone(o), prev: p ? clone(p) : null }); }
      for (const [id, p] of ma) if (!mb.has(id)) ops.push({ t: 'obj', sid: sb.id, col, id, v: null, prev: clone(p) });
      if (la.map(o => o.id).join() !== lb.map(o => o.id).join()) ops.push({ t: 'order', sid: sb.id, col, v: lb.map(o => o.id) });
    }
  }
  const bs = new Set(bo); for (const id of ao) if (!bs.has(id)) ops.push({ t: 'sheetDel', sid: id });
  return ops;
}
const opKey = op => op.t === 'root' ? 'r/' + op.k : op.t === 'obj' ? `${op.sid}/${op.col}/${op.id}` : op.t === 'meta' ? `${op.sid}/m/${op.k}` : op.t === 'order' ? `${op.sid}/o/${op.col}` : 's/' + (op.sid || op.sh.id);
function applyOps(pj, ops) {
  for (const op of ops) {
    if (op.t === 'root') { if (op.k === 'sheetOrder') { const m = new Map(pj.sheets.map(s => [s.id, s])); pj.sheets = [...op.v.map(id => m.get(id)).filter(Boolean), ...pj.sheets.filter(s => !op.v.includes(s.id))]; } else pj[op.k] = clone(op.v); continue; }
    if (op.t === 'sheetAdd') { if (!pj.sheets.some(s => s.id === op.sh.id)) pj.sheets.push(clone(op.sh)); continue; }
    if (op.t === 'sheetDel') { pj.sheets = pj.sheets.filter(s => s.id !== op.sid); continue; }
    const sh = pj.sheets.find(s => s.id === op.sid); if (!sh) continue;
    if (op.t === 'meta') { if (op.v == null) delete sh[op.k]; else sh[op.k] = clone(op.v); }
    else if (op.t === 'obj') { const arr = sh[op.col] = sh[op.col] || [], i = arr.findIndex(o => o.id === op.id); if (op.v == null) { if (i >= 0) arr.splice(i, 1); } else if (i >= 0) arr[i] = clone(op.v); else arr.push(clone(op.v)); }
    else if (op.t === 'order') { const arr = sh[op.col] || [], m = new Map(arr.map(o => [o.id, o])); sh[op.col] = [...op.v.map(id => m.get(id)).filter(Boolean), ...arr.filter(o => !op.v.includes(o.id))]; }
  }
  if (!pj.sheets.length) pj.sheets.push(blankSheet('A-01', '平面配置'));
}

/* firestore encoding */
const encComment = c => ({ x: c.x, y: c.y, author: c.author || '', color: c.color || '', text: c.text || '', ts: c.ts || 0, resolved: !!c.resolved, replies: Object.fromEntries((c.replies || []).map(r => [r.id, { author: r.author || '', color: r.color || '', text: r.text || '', ts: r.ts || 0 }])) });
const decComment = (id, m) => ({ id, x: m.x, y: m.y, author: m.author, color: m.color, text: m.text, ts: m.ts, resolved: !!m.resolved, replies: Object.entries(m.replies || {}).map(([rid, r]) => ({ id: rid, ...r })).sort((p, q) => p.ts - q.ts) });
function encSheet(sh) {
  const d = { order: {}, upd: cloud.mod.serverTimestamp() };
  for (const k of META) d['m_' + k] = JSON.stringify(sh[k] ?? null);
  for (const col of COLS) { d['c_' + col] = Object.fromEntries((sh[col] || []).map(o => [o.id, JSON.stringify(o)])); d.order[col] = (sh[col] || []).map(o => o.id); }
  d.c_comments = Object.fromEntries((sh.comments || []).map(c => [c.id, encComment(c)])); d.order.comments = (sh.comments || []).map(c => c.id);
  return d;
}
const orderBy = (list, ord) => { if (!ord) return list; const ix = new Map(ord.map((id, i) => [id, i])); return list.sort((p, q) => (ix.get(p.id) ?? 1e9) - (ix.get(q.id) ?? 1e9)); };
function decode() {
  const r = cloud.rootDoc; if (!r || !cloud.sheetDocs) return null;
  const pj = { name: r.name || '未命名專案', code: r.code || 'C01', prices: r.prices ? JSON.parse(r.prices) : null, feePct: r.feePct ?? null, tax: r.tax ?? null, mats: r.mats ? JSON.parse(r.mats) : null, pm: r.pm ? JSON.parse(r.pm) : null, deal: r.deal ? JSON.parse(r.deal) : null, sheets: [] };
  for (const d of cloud.sheetDocs) {
    const sh = { id: d.id };
    for (const k of META) { let v = null; try { v = d['m_' + k] != null ? JSON.parse(d['m_' + k]) : null; } catch (e) { /* ignore */ } if (v != null) sh[k] = v; }
    sh.no = sh.no || 'A-01'; sh.title = sh.title || '平面配置';
    for (const col of COLS) sh[col] = orderBy(Object.values(d['c_' + col] || {}).map(s => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean), d.order?.[col]);
    sh.comments = orderBy(Object.entries(d.c_comments || {}).map(([id, m]) => decComment(id, m)), d.order?.comments);
    pj.sheets.push(sh);
  }
  const ord = r.sheetOrder || []; pj.sheets.sort((p, q) => (ord.indexOf(p.id) + 1 || 1e9) - (ord.indexOf(q.id) + 1 || 1e9));
  if (!pj.sheets.length) pj.sheets.push(blankSheet('A-01', '平面配置'));
  return pj;
}
function describeOps(ops) {
  const o = ops.filter(x => x.t === 'obj'), NM = { walls: '牆面', openings: '門窗', rooms: '房間', mep: '水電點位', pipes: '管線', marks: '手繪標記', texts: '文字', dims: '尺寸線', views: '視角' };
  if (o.length === 1 && o[0].col === 'comments') return !o[0].v ? '刪除了留言' : !o[0].prev?.text ? '新增了留言' : (o[0].v.replies || []).length > (o[0].prev.replies || []).length ? '回覆了留言' : '更新了留言';
  if (ops.some(x => x.t === 'sheetAdd')) return '新增了圖面';
  if (o.length === 1) { const v = o[0].v || o[0].prev, nm = v?.code ? `${v.code} ${v.name || ''}`.trim() : v?.name || NM[o[0].col] || '物件'; return `${!o[0].v ? '刪除了' : o[0].prev ? '調整了' : '新增了'} ${nm}`; }
  return o.length ? `更新了 ${o.length} 個物件` : '更新了專案設定';
}
function flushOps(ops) {
  const { writeBatch, doc, deleteField, serverTimestamp } = cloud.mod, fs = cloud.fs, b = writeBatch(fs);
  const sref = id => doc(fs, 'projects', cloud.pid, 'sheets', id), rootUp = {}, sheetUp = {}, su = sid => (sheetUp[sid] = sheetUp[sid] || {});
  const whole = new Set(ops.filter(o => o.t === 'sheetAdd' || o.t === 'sheetDel').map(o => o.sid || o.sh.id));
  for (const op of ops) {
    if (op.t === 'root') rootUp[op.k] = ['prices', 'mats', 'pm', 'deal'].includes(op.k) ? JSON.stringify(op.v) : op.v;
    else if (op.t === 'sheetAdd') b.set(sref(op.sh.id), encSheet(op.sh));
    else if (op.t === 'sheetDel') b.delete(sref(op.sid));
    else if (whole.has(op.sid)) continue;
    else if (op.t === 'meta') su(op.sid)['m_' + op.k] = JSON.stringify(op.v);
    else if (op.t === 'order') su(op.sid)['order.' + op.col] = op.v;
    else if (op.col !== 'comments') su(op.sid)[`c_${op.col}.${op.id}`] = op.v == null ? deleteField() : JSON.stringify(op.v);
    else {
      const u = su(op.sid), base = `c_comments.${op.id}`;
      if (op.v == null) u[base] = deleteField();
      else if (!op.prev) u[base] = encComment(op.v);
      else {
        for (const k of ['x', 'y', 'text', 'resolved', 'ts']) if (op.prev[k] !== op.v[k]) u[`${base}.${k}`] = op.v[k] ?? null;
        const pr = new Set((op.prev.replies || []).map(r => r.id)), nr = new Set((op.v.replies || []).map(r => r.id));
        for (const r of op.v.replies || []) if (!pr.has(r.id)) u[`${base}.replies.${r.id}`] = { author: r.author || '', color: r.color || '', text: r.text || '', ts: r.ts || 0 };
        for (const id of pr) if (!nr.has(id)) u[`${base}.replies.${id}`] = deleteField();
      }
    }
  }
  for (const [sid, u] of Object.entries(sheetUp)) { u.upd = serverTimestamp(); b.update(sref(sid), u); }
  rootUp.lastEdit = { by: meName(), color: cloud.me.color, cid: cloud.me.id, what: describeOps(ops), at: Date.now() }; rootUp.updatedAt = serverTimestamp();
  b.update(doc(fs, 'projects', cloud.pid), rootUp);
  return b.commit().catch(err => { console.error(err); cloud.error = true; setCloudStatus(); flash('雲端同步失敗，請重新整理頁面'); });
}
function scheduleFlush() { if (!cloud.ready) return; clearTimeout(cloud.flushTimer); cloud.flushTimer = setTimeout(flushNow, 250); setCloudStatus(); }
function flushNow() {
  clearTimeout(cloud.flushTimer); cloud.flushTimer = null; if (!cloud.ready) return;
  const ops = diffOps(cloud.synced, P).filter(op => canEdit() || (canComment() && (op.t === 'obj' || op.t === 'order') && op.col === 'comments'));
  cloud.synced = clone(P); if (ops.length) { flushOps(ops); if (canEdit()) uploadImgs(); }
  setCloudStatus();
}
const busy = () => { const a = document.activeElement; return !!(act || editing || (draft && draft.kind !== 'calib') || (a && a.matches && a.matches('#insp input, #insp textarea, #insp select, #estPage input'))); };
function afterBusy() { if (cloud.pendingRemote && !busy()) { cloud.pendingRemote = false; onRemote(); } }
function onRemote() {
  const R = decode(); if (!R) return;
  if (!cloud.ready) {
    cloud.ready = true; cloud.synced = clone(R);
    const act0 = P.active; P = { ...R, active: R.sheets.some(s => s.id === act0) ? act0 : R.sheets[0].id }; bindSheet();
    hist.length = 0; fut.length = 0; sel = null; msel = []; T.vi = -1; dirty3d = true;
    $('#cloudOv').hidden = true; changed({ remote: true }); V.userMoved = false; fit(); fetchMissingImgs(); rememberRecent(cloud.pid, P.name); rememberShared(); setCloudStatus();
    if (!cloud.me.name) openShare('join');
    return;
  }
  if (busy()) { cloud.pendingRemote = true; setCloudStatus(); return; }
  const remote = diffOps(cloud.synced, R); if (!remote.length) { setCloudStatus(); return; }
  const mine = new Set(diffOps(cloud.synced, P).map(opKey)), apply = remote.filter(op => !mine.has(opKey(op)));
  cloud.synced = clone(R);
  if (apply.length) {
    applyOps(P, apply); cloud.ops.push(...apply); bindSheet();
    if (sel && !selObj()) sel = null; changed({ remote: true }); fetchMissingImgs();
    const le = cloud.rootDoc.lastEdit; if (le && le.cid !== cloud.me.id && Date.now() - le.at < 20000) flash(`${le.by} ${le.what}`);
  }
  if (mine.size) scheduleFlush();
  setCloudStatus();
}
function refImgs(pj = P) { return [...new Set([...(pj.mats || []).map(m => m.img), ...(pj.pm?.tasks || []).flatMap(t => (t.checks || []).map(c => c.photo)), ...(pj.deal?.cos || []).flatMap(c => [c.sign?.img, ...(c.plans || [])]), ...pj.sheets.flatMap(x => [x.bg?.img, x.cad?.id, ...(x.rooms || []).flatMap(r => (r.board || []).map(b => b.img))])].filter(Boolean))]; }
function uploadImgs() {
  if (!cloud.ready) return;
  for (const id of refImgs()) {
    if (cloud.uploaded.has(id) || !IMGS[id]) continue; cloud.uploaded.add(id);
    if (IMGS[id].length > 1040000) { flash('有一張圖片太大，協作者看不到，請改用較小的圖片'); continue; }
    cloud.mod.setDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'images', id), { d: IMGS[id] }).catch(() => cloud.uploaded.delete(id));
  }
}
function fetchMissingImgs() {
  for (const id of refImgs()) {
    if (IMGS[id] || cloud.fetching.has(id)) continue; cloud.fetching.add(id);
    cloud.mod.getDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'images', id)).then(s => { if (s.exists()) { IMGS[id] = s.data().d; cloud.uploaded.add(id); saveImgs(); draw(); dirty3d = true; if (tab === 'spec') renderSpec(); } }).finally(() => cloud.fetching.delete(id));
  }
}
let pingT = 0;
function presencePing(force) {
  if (!cloud.ready) return; const now = Date.now(); if (!force && now - pingT < 800) return; pingT = now;
  if (!cloud.user) return; cloud.mod.setDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'presence', cloud.user.uid), { name: meName(), color: cloud.me.color, sid: S.id, sheet: `${S.no} ${S.title}`, sel: sel?.id || msel[0]?.id || null, at: now }).catch(() => {});
}
function renderPeers() {
  const ps = cloud.peers.filter(p => Date.now() - (p.at || 0) < 75000);
  $('#peers').innerHTML = ps.slice(0, 4).map(p => `<i style="background:${p.color}" title="${esc(p.name)}，正在看 ${esc(p.sheet || '')}">${esc((p.name || '?').slice(0, 1))}</i>`).join('') + (ps.length > 4 ? `<i class="more">+${ps.length - 4}</i>` : '');
  if ($('#shareDlg').open && cloud.pid) { const el = $('#peopleList'); if (el) el.innerHTML = membersHtml(cloud.role === 'owner'); }
}
function setCloudStatus() {
  const dot = $('#syncDot'), lbl = $('#shareLbl');
  updLoc(); if (!cloud.pid) { dot.className = 'sdot'; lbl.textContent = '共用'; return; }
  const [c, t] = cloud.error ? ['off', '同步失敗'] : !navigator.onLine ? ['off', '離線中'] : !cloud.ready || cloud.flushTimer || cloud.pendingRemote || cloud.rootPend || cloud.sheetPend ? ['busy', '同步中'] : ['ok', '已同步'];
  dot.className = 'sdot ' + c; lbl.textContent = t; $('#shareBtn').title = cloud.ready ? `${t}，點擊邀請協作者` : t;
}
function rememberRecent(pid, name) {
  try { const l = JSON.parse(localStorage.getItem('zhugao.recent') || '[]').filter(x => x.pid !== pid); l.unshift({ pid, name, at: Date.now() }); localStorage.setItem('zhugao.recent', JSON.stringify(l.slice(0, 8))); } catch (e) { /* ignore */ }
}
function openShare(kind) { renderShare(kind); const d = $('#shareDlg'); if (!d.open) d.showModal(); }
function saveMe() { const v = ($('#meName')?.value || '').trim(); cloud.me.name = v || '訪客'; try { localStorage.setItem('zhugao.me', JSON.stringify({ name: cloud.me.name, color: cloud.me.color })); } catch (e) { /* ignore */ } presencePing(true); if (cloud.pid && cloud.user) cloud.mod.updateDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'members', cloud.user.uid), { name: cloud.me.name }).catch(() => {}); }
$('#shareBtn').onclick = () => openShare();
$('#shareDlg').addEventListener('close', () => { if (cloud.pid && !cloud.me.name) saveMe(); });
addEventListener('pagehide', () => { flushNow(); if (!cloud.pid) { saveNow(); backupAll(); } if (cloud.pid && cloud.fs && cloud.user) cloud.mod.deleteDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'presence', cloud.user.uid)).catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { flushNow(); if (!cloud.pid) { saveNow(); if (bk.timer) backupAll(); } } else presencePing(true); });
addEventListener('online', () => { setCloudStatus(); if (realUser() && !cloud.pid) backupAll(); }); addEventListener('offline', setCloudStatus);
$('#insp').addEventListener('focusout', () => setTimeout(afterBusy, 0));
$('#estPage').addEventListener('focusout', () => setTimeout(afterBusy, 0));

/* comments */
function relTime(ts) {
  const s = (Date.now() - ts) / 1000; if (s < 60) return '剛剛'; if (s < 3600) return `${Math.floor(s / 60)} 分鐘前`; if (s < 86400) return `${Math.floor(s / 3600)} 小時前`;
  const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function drawComments(px) {
  for (const c of S.comments || []) {
    const on = sel && sel.id === c.id;
    if (c.resolved && !on) { C.fillStyle = 'rgba(107,107,98,.55)'; C.beginPath(); C.arc(c.x, c.y, 4 * px, 0, 7); C.fill(); continue; }
    const r = 11 * px, cx = c.x, cy = c.y - 17 * px;
    C.fillStyle = c.color || COL.forest; C.beginPath(); C.moveTo(c.x, c.y); C.arc(cx, cy, r, Math.PI * .7, Math.PI * .3); C.closePath(); C.fill();
    C.strokeStyle = '#fff'; C.lineWidth = 1.6 * px; C.stroke();
    txt((c.author || '?').slice(0, 1), cx, cy + .5 * px, 11 * px, { weight: 700, color: '#fff' });
    const n = (c.replies || []).length; if (n) { C.fillStyle = COL.ink; C.beginPath(); C.arc(cx + r * .85, cy - r * .8, 6.5 * px, 0, 7); C.fill(); txt(String(n), cx + r * .85, cy - r * .8 + .5 * px, 8.5 * px, { weight: 700, color: '#fff' }); }
    if (on) { C.strokeStyle = COL.sel; C.lineWidth = 2 * px; C.beginPath(); C.arc(cx, cy, r + 4 * px, 0, 7); C.stroke(); }
  }
}
function findAny(id) { for (const t of ['items', 'mep', 'texts', 'walls', 'rooms', 'marks', 'pipes', 'dims', 'comments']) { const o = (S[t] || []).find(x => x.id === id); if (o) return { o, type: t }; } return null; }
function drawPeers(px) {
  for (const p of cloud.peers) {
    if (p.sid !== S.id || !p.sel || Date.now() - (p.at || 0) > 75000) continue; const f = findAny(p.sel), b = f && aabb(f.o, f.type); if (!b) continue;
    const pad = 9 * px; C.strokeStyle = p.color; C.lineWidth = 2 * px; C.setLineDash([]); C.strokeRect(b.x0 - pad, b.y0 - pad, b.x1 - b.x0 + 2 * pad, b.y1 - b.y0 + 2 * pad);
    C.font = `700 ${10 * px}px Archivo, "Noto Sans TC", sans-serif`; const w = C.measureText(p.name).width + 10 * px;
    C.fillStyle = p.color; C.fillRect(b.x0 - pad, b.y0 - pad - 16 * px, w, 16 * px); txt(p.name, b.x0 - pad + 5 * px, b.y0 - pad - 8 * px, 10 * px, { align: 'left', weight: 700, color: '#fff' });
  }
}
function commentPanel(o) {
  const room = roomAt(o.x, o.y), where = room ? `，${esc(room.name)}` : '';
  if (!o.text) return `<div class="sec"><div class="crumb">新留言${where}</div><div class="f" style="margin-top:8px"><textarea data-ctext placeholder="寫下想法，例如：沙發想往窗邊移 30 公分"></textarea></div><div class="row-btns" style="margin-top:10px"><button class="btn btn-primary" data-cact="send">送出留言</button><button class="btn" data-cact="cancel">取消</button></div><p class="note">按 ⌘ 或 Ctrl + Enter 也能送出。</p></div>`;
  return `<div class="sec"><div class="crumb">留言${where}${o.resolved ? '，已解決' : ''}</div><div class="thread">${[o, ...(o.replies || [])].map(m => `<div class="msg"><i class="av" style="background:${m.color || COL.forest}">${esc((m.author || '?').slice(0, 1))}</i><div><b>${esc(m.author || '訪客')}</b><time>${relTime(m.ts)}</time><p>${esc(m.text)}</p></div></div>`).join('')}</div>
    <div class="f" style="margin-top:6px"><textarea data-ctext placeholder="回覆…"></textarea></div><div class="row-btns" style="margin-top:10px"><button class="btn btn-primary" data-cact="reply">回覆</button><button class="btn" data-cact="resolve">${o.resolved ? '重新開啟' : '標為已解決'}</button></div></div>
    <div class="sec acts"><div class="row-btns"><button class="btn danger" data-act="del">${IC.del}刪除留言</button></div></div>`;
}
function handleComment(b) {
  const c = selObj(); if (!c || sel.type !== 'comments') return; const ta = $('#insp [data-ctext]'), v = ta ? ta.value.trim() : '', k = b.dataset.cact;
  if (k === 'cancel') { S.comments = S.comments.filter(x => x !== c); sel = null; changed(); setSheet(false); return; }
  if (k === 'send') { if (!v) return ta.focus(); c.text = v; c.ts = Date.now(); c.author = meName(); c.color = cloud.me.color; ta.blur(); changed(); flash('已送出留言'); return; }
  if (k === 'reply') { if (!v) return ta.focus(); c.replies = [...(c.replies || []), { id: uid(), author: meName(), color: cloud.me.color, text: v, ts: Date.now() }]; ta.blur(); changed(); return; }
  if (k === 'resolve') { c.resolved = !c.resolved; changed(); }
}
$('#insp').addEventListener('keydown', e => { if (e.target.matches('[data-ctext]') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('#insp [data-cact="send"], #insp [data-cact="reply"]')?.click(); } });

/* ============ home page & local project library ============ */
const libRead = () => PROJS;
async function libDel(lid) {
  const gone = PROJS.find(x => x.lid === lid); PROJS = PROJS.filter(x => x.lid !== lid);
  if (!DB) { try { localStorage.setItem(LIBK, JSON.stringify(PROJS)); } catch (e) { /* ignore */ } return; }
  try {
    await DB.delProject(lid); chan?.postMessage({ t: 'saved', lid, tab: TAB }); if (!gone) return;
    // its photos go too, unless another project still uses them
    const refs = r => { try { return allRefs(JSON.parse(r.data), JSON.parse(r.vers || '[]')); } catch (e) { return null; } }, mine = refs(gone), others = PROJS.map(refs); if (!mine || others.includes(null)) return;
    const keep = new Set([...others.flat(), ...allRefs(P, VERS)]), del = mine.filter(id => !keep.has(id)); if (del.length) await DB.delImgs(del); del.forEach(id => imgSaved.delete(id));
  } catch (e) { console.error(e); }
}
// the open project is already in the library after every save, so leaving it only needs the last edits written
function archiveCurrent() {
  if (cloud.pid || !P.edited) return true;
  if (twin) return confirm('這個專案在另一個分頁有較新的內容，這裡還沒存的修改會放棄。要繼續嗎？');
  saveNow(); if (!saveBad) return true;
  return confirm('這台裝置存不下目前的專案。建議先取消，用「匯出 → 儲存專案檔」備份。仍要離開嗎？');
}
function useProject(pj, vers) {
  P = pj; P.lid = P.lid || uid(); VERS = vers || []; bindSheet(); twin = null; lastSaved = '';
  hist.length = 0; fut.length = 0; sel = null; msel = []; T.vi = -1; dirty3d = true; pmOpen = null;
  saveNow(); loadImgs();
}
// another tab saved a project: refresh the list, and stop saving here if it is the one open in this tab
if (chan) chan.onmessage = async e => {
  const { t, lid, tab: from } = e.data || {}; if (t !== 'saved' || from === TAB || !DB) return;
  const r = await DB.project(lid).catch(() => null); PROJS = PROJS.filter(x => x.lid !== lid); if (r) PROJS.unshift(r);
  if (r && !cloud.pid && P.lid === lid && r.data !== JSON.stringify(P)) { twin = r; clearTimeout(saveT); updLoc(); }
  if (tab === 'home') renderHome();
};
function enterEditor(after) {
  setTab('plan'); changed(); requestAnimationFrame(() => { resizePlan(); V.userMoved = false; fit(); if (after) after(); maybeTour(); });
}
function goHome() { if (cloud.pid) leaveCloud(); setTab('home'); }
const thumbCache = new Map();
function thumb(pj, key, W = 520, H = 340) {
  if (key && thumbCache.has(key)) return thumbCache.get(key);
  const sh = pj.sheets.find(s => s.id === pj.active) || pj.sheets[0], keep = [C, VV, DPR, S, sel, msel, L.grid, L.comments];
  let url = '';
  try {
    S = sh; sel = null; msel = []; L.grid = false; L.comments = false;
    if (S.walls.length || S.rooms.length || S.items.length) {
      const b = bounds(), c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
      const s = Math.min((W - 56) / b.w, (H - 56) / b.h);
      C = c.getContext('2d'); DPR = 2; VV = { s, x: W / 2 - (b.x + b.w / 2) * s, y: H / 2 - (b.y + b.h / 2) * s };
      render(c.width, c.height, true); url = c.toDataURL('image/png');
    }
  } catch (e) { url = ''; }
  [C, VV, DPR, S, sel, msel, L.grid, L.comments] = keep;
  if (key) thumbCache.set(key, url);
  return url;
}
let sampleThumb = null;
const ago = ts => { if (!ts) return ''; const s = (Date.now() - ts) / 1000; if (s < 60) return '剛剛'; if (s < 3600) return `${Math.floor(s / 60)} 分鐘前`; if (s < 86400) return `${Math.floor(s / 3600)} 小時前`; const d = new Date(ts); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
const STEPS = [
  ['畫出格局', '拖曳畫房間會自動長出牆，也可以匯入建商平面圖照著描。'],
  ['擺家具與水電', '從家具庫放入家具，標好插座、燈具、給排水與管線。'],
  ['看 3D 與立面', '平面圖即時變成 3D，可以走進屋內看，也能出櫃體立面圖。'],
  ['估價與規格', '地坪、油漆、系統櫃與水電數量自動計算成估價單。'],
  ['一起討論', '傳連結給家人或設計師，同時修改、在圖上留言。']
];
function renderHome() {
  const cur = cloud.pid ? null : P, lib = libRead().filter(x => !cur || x.lid !== cur.lid);
  let recent = []; try { recent = JSON.parse(localStorage.getItem('zhugao.recent') || '[]'); } catch (e) { /* ignore */ }
  const curEdited = cur && cur.edited;
  if (!curEdited && !sampleThumb) sampleThumb = thumb(sampleProject());
  const heroImg = curEdited ? thumb(cur, 'cur' + (cur.at || 0)) : sampleThumb;
  // one card per project: the newer of this device's copy and the account's copy wins
  const acct = realUser() ? bk.list || [] : [], byLid = new Map();
  for (const o of lib) byLid.set(o.lid, { o, dev: true, inAcct: (bk.at[o.lid] || 0) >= (o.at || 0) && acct.some(x => x.lid === o.lid) });
  for (const x of acct) { if (cur && x.lid === cur.lid) continue; const h = byLid.get(x.lid); if (!h) byLid.set(x.lid, { o: x, cl: true, inAcct: true }); else if ((x.at || 0) > (h.o.at || 0)) byLid.set(x.lid, { o: x, cl: true, dev: true, inAcct: true }); }
  const curNewer = cur && acct.find(x => x.lid === cur.lid && (x.at || 0) > (cur.at || 0));
  const where = (inAcct, dev) => inAcct ? `<span class="badge acct" title="存在你的帳號，換裝置登入也看得到">帳號</span>` : `<span class="badge dev" title="${realUser() ? '還沒存到帳號' : '只存在這台裝置的瀏覽器'}">${realUser() ? '尚未存到帳號' : '僅此裝置'}</span>`;
  const card = (o, isCur, cl, inAcct) => {
    const pj = isCur ? cur : null; let img = '';
    if (isCur) img = thumb(cur, 'cur' + (cur.at || 0)); else { try { img = thumb(toProject(JSON.parse(o.data)), o.lid + o.at); } catch (e) { img = ''; } }
    const curAcct = isCur && realUser() && !bk.big.has(cur.lid) && (bk.at[cur.lid] || 0) >= (cur.at || 0);
    return `<article class="pcard">${img ? `<img src="${img}" alt="">` : '<div class="pthumb-empty">空白圖面</div>'}<div class="pcard-b"><b>${esc((pj || o).name)}</b><span>${esc((pj || o).code)}，${(pj ? pj.sheets.length : o.sheets) || 1} 張圖面${(pj ? pj.at : o.at) ? `，${ago(pj ? pj.at : o.at)}` : ''}</span><span>${where(isCur ? curAcct : inAcct)}${curNewer && isCur ? ' 其他裝置有較新的版本' : ''}</span></div>
      <div class="pcard-a">${isCur ? (curNewer ? `<button class="btn btn-primary" data-home="copen" data-lid="${cur.lid}">開啟最新版本</button><button class="btn" data-home="continue">這台的版本</button>` : '<button class="btn btn-primary" data-home="continue">繼續編輯</button>') : `<button class="btn" data-home="${cl ? 'copen' : 'open'}" data-lid="${o.lid}">開啟</button><button class="icon-btn" data-home="del" data-lid="${o.lid}" aria-label="刪除 ${esc(o.name)}">${IC.del}</button>`}</div></article>`;
  };
  const rest = [...byLid.values()].sort((a, b) => (b.o.at || 0) - (a.o.at || 0));
  const projects = (curEdited ? [card(null, true)] : []).concat(rest.map(h => card(h.o, false, h.cl, h.inAcct)));
  const shared = [...(realUser() && bk.shared ? bk.shared : [])]; for (const r of recent) if (!shared.some(x => x.pid === r.pid)) shared.push(r);
  const homeNote = realUser()
    ? `已登入 ${esc(cloud.user.email || cloud.user.displayName || '')}。專案會自動存到你的帳號，在任何裝置登入都看得到；這台裝置也保留一份，離線時照樣能編輯。`
    : '目前專案只存在這台裝置的瀏覽器，清除瀏覽資料或換裝置就看不到。<button class="link" data-home="login">登入</button>後會自動存到你的帳號，換手機或電腦也能接著做。';
  $('#homeIn').innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <h1>從格局草圖到施工估價，一個網頁完成</h1>
        <p>畫平面、擺家具、看 3D，自動整理立面圖、物件規格與估價單，還能邀家人或設計師一起即時修改。免安裝，手機、平板、電腦都能用。</p>
        <div class="row-btns">${curEdited ? `<button class="btn btn-primary btn-lg" data-home="continue">繼續編輯「${esc(cur.name)}」</button><button class="btn btn-lg" data-home="focusNew">開始新專案</button>` : `<button class="btn btn-primary btn-lg" data-home="focusNew">開始新專案</button><button class="btn btn-lg" data-home="sample">先看範例住宅</button>`}</div>
      </div>
      <figure class="hero-sheet"><figcaption><b>A-01</b><span>${curEdited ? esc(cur.name) : '範例：信義路林宅 三房改兩房'}</span></figcaption>${heroImg ? `<img src="${heroImg}" alt="平面圖預覽">` : ''}</figure>
    </section>
    <section class="hsec" id="startSec"><h2>開始一個專案</h2>
      <div class="starts">
        <div class="start"><svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h5M15 4v5"/></svg><b>從空白開始</b><p>輸入專案名稱，拖曳畫出第一個房間，牆面會自動長出來。</p>
          <div class="start-f"><input id="newName" placeholder="例如：信義路林宅" maxlength="30" aria-label="專案名稱"><button class="btn btn-primary" data-home="new">建立</button></div></div>
        <div class="start"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg><b>照著平面圖描</b><p>匯入建商平面圖或丈量草圖的照片，點兩點校正比例後照著描牆。</p><button class="btn" data-home="trace">選擇平面圖照片</button></div>
        <div class="start"><svg class="i" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M9 7h6M9 11h6M10 18h4"/></svg><b>匯入 iPhone 掃描</b><p>用「築稿掃描」App 以 LiDAR 掃描房間，匯出的檔案會自動變成牆、門窗與家具。</p><button class="btn" data-home="scan">選擇掃描檔</button></div>
        <div class="start"><svg class="i" viewBox="0 0 24 24"><path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M10 20v-6h4v6"/></svg><b>看範例住宅</b><p>30 坪三房改兩房，已經配好家具、水電、3D 視角與估價，適合先熟悉操作。</p><button class="btn" data-home="sample">開啟範例</button></div>
      </div>
    </section>
    <section class="hsec"><h2>我的專案</h2><p class="note hnote">${homeNote}</p>${projects.length ? `<div class="pgrid">${projects.join('')}</div>` : '<p class="note">還沒有專案，從上面選一種方式開始吧。</p>'}</section>
    ${shared.length ? `<section class="hsec"><h2>共用專案</h2><p class="note hnote">存在築稿的雲端，和成員即時同步。${realUser() ? '已記在你的帳號，換裝置登入也找得到。' : '登入後會記在你的帳號，換裝置也找得到。'}</p><div class="shared">${shared.map(r => `<a class="btn" href="?p=${esc(r.pid)}">${esc(r.name || '未命名專案')}<small>${r.role ? esc(ROLE_NAME[r.role] || '') + '・' : ''}${ago(r.at)}</small></a>`).join('')}</div></section>` : ''}
    <section class="hsec"><h2>五個步驟完成一個家</h2><ol class="steps">${STEPS.map(([t, d], i) => `<li><span>${i + 1}</span><b>${t}</b><p>${d}</p></li>`).join('')}</ol></section>
    <footer class="hfoot"><button class="btn btn-ghost" data-home="tour">重新看一次使用教學</button><p>${realUser() ? '專案存在你的帳號，並在這台裝置保留一份副本。也可以用「匯出 → 儲存專案檔」自己另外保存。' : '專案目前只存在這台裝置的瀏覽器裡；換裝置或清除瀏覽資料前，請先登入存到帳號，或用「匯出 → 儲存專案檔」備份。'}</p><p class="legal"><a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a><a href="terms.html" target="_blank" rel="noopener">使用條款</a></p></footer>`;
}
$('#homePage').addEventListener('click', e => {
  const b = e.target.closest('[data-home]'); if (!b) return; const k = b.dataset.home;
  if (k === 'continue') enterEditor();
  if (k === 'focusNew') { $('#startSec').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); setTimeout(() => $('#newName')?.focus(), 350); }
  if (k === 'new') {
    const name = ($('#newName').value || '').trim() || '未命名專案'; if (!archiveCurrent()) return;
    useProject(toProject({ name, code: 'C01' }), []); P.edited = true; P.at = Date.now(); enterEditor(() => setTool('room'));
  }
  if (k === 'trace') { if (!archiveCurrent()) return; useProject(toProject({ name: '描圖專案', code: 'C01' }), []); P.edited = true; P.at = Date.now(); enterEditor(); $('#bgFile').click(); }
  if (k === 'scan') { if (!archiveCurrent()) return; useProject(toProject({ name: '掃描專案', code: 'C01' }), []); P.edited = true; P.at = Date.now(); enterEditor(); $('#fileIn').click(); }
  if (k === 'sample') { if (!archiveCurrent()) return; const pj = sampleProject(); useProject(pj, [makePrev(pj)]); enterEditor(); }
  if (k === 'open') {
    const l = libRead(), o = l.find(x => x.lid === b.dataset.lid); if (!o) return;
    if ((bk.list || []).some(x => x.lid === o.lid && (x.at || 0) > (o.at || 0))) { openCloudProject(o.lid); return; }
    if (!archiveCurrent()) return;
    let pj, vers; try { pj = toProject(JSON.parse(o.data)); vers = JSON.parse(o.vers || '[]'); } catch (er) { alert('這個專案的資料損毀，無法開啟。'); return; }
    useProject(pj, vers); enterEditor();
  }
  if (k === 'del') { const o = libRead().find(x => x.lid === b.dataset.lid) || (bk.list || []).find(x => x.lid === b.dataset.lid); if (!o || !confirm(`刪除「${o.name}」？${realUser() ? '這台裝置和你帳號裡的專案都會刪除，' : ''}刪除後無法復原。`)) return; libDel(o.lid); deleteBackup(o.lid).then(renderHome); renderHome(); }
  if (k === 'copen') openCloudProject(b.dataset.lid);
  if (k === 'login') openAcct();
  if (k === 'tour') { try { localStorage.removeItem('zhugao.tour'); } catch (er) { /* ignore */ } enterEditor(); }
});
$('#homePage').addEventListener('keydown', e => { if (e.target.id === 'newName' && e.key === 'Enter') $('[data-home="new"]').click(); });
$('#homeBtn').onclick = goHome;

/* ============ first-time tour ============ */
const TOUR = [
  { el: () => $('#rail'), t: '工具列', d: '畫牆、房間、門窗、家具、水電和留言都在這裡。電腦上把滑鼠移到圖示上，可以看到名稱和快速鍵。' },
  { el: () => $('#canvasBox'), t: '平面圖', d: coarse ? '點一下選取物件，選取後再拖曳就能移動；單指拖曳平移畫面，雙指縮放。' : '點選物件編輯、拖曳移動；拖曳空白處可以框選多個物件，滾輪縮放。' },
  { el: () => isMobile() ? $('#inspBtn') : $('#insp'), t: '屬性面板', d: '選取物件後在這裡調整尺寸、材質和備註；沒選取時會顯示整個專案的總覽。' },
  { el: () => $('.tabs'), t: '切換工作區', d: '3D 預覽、物件規格、估價單和版本紀錄，都會跟著平面圖自動更新。' },
  { el: () => $('#shareBtn'), t: '一起編輯', d: '開啟共用後把連結傳給家人或設計師，就能即時一起修改、在圖上留言。' }
];
let tourI = -1;
function maybeTour() { let done = false; try { done = !!localStorage.getItem('zhugao.tour'); } catch (e) { done = true; } if (!done) setTimeout(() => startTour(), 450); }
function startTour() { tourI = 0; $('#tour').hidden = false; placeTour(); }
function endTour() { $('#tour').hidden = true; tourI = -1; try { localStorage.setItem('zhugao.tour', '1'); } catch (e) { /* ignore */ } }
function placeTour() {
  if (tourI < 0) return; const st = TOUR[tourI], el = st.el(); if (!el) return endTour();
  const r = el.getBoundingClientRect(), pad = 6, spot = $('#tour .tour-spot'), card = $('#tour .tour-card');
  Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  card.querySelector('.tour-step').textContent = `${tourI + 1} / ${TOUR.length}`; card.querySelector('b').textContent = st.t; card.querySelector('p').textContent = st.d;
  card.querySelector('[data-tour="next"]').textContent = tourI === TOUR.length - 1 ? '開始使用' : '下一步';
  const cw = Math.min(320, innerWidth - 24), ch = card.offsetHeight || 170; card.style.width = cw + 'px';
  let top = r.bottom + 14; if (top + ch > innerHeight - 12) top = r.top - ch - 14; if (top < 12) top = Math.max(12, Math.min(innerHeight - ch - 12, r.top + r.height / 2 - ch / 2));
  let left = r.left + r.width / 2 - cw / 2; if (r.width > innerWidth * .6) left = (innerWidth - cw) / 2; left = clamp(left, 12, innerWidth - cw - 12);
  if (r.height > innerHeight * .5 && r.width < innerWidth * .3) { left = clamp(r.right + 14, 12, innerWidth - cw - 12); top = clamp(r.top + 40, 12, innerHeight - ch - 12); }
  Object.assign(card.style, { left: left + 'px', top: top + 'px' }); card.querySelector('[data-tour="next"]').focus({ preventScroll: true });
}
$('#tour').addEventListener('click', e => { const b = e.target.closest('[data-tour]'); if (!b) return; if (b.dataset.tour === 'skip') return endTour(); tourI++; if (tourI >= TOUR.length) endTour(); else placeTour(); });
addEventListener('resize', () => { if (tourI >= 0) placeTour(); });
addEventListener('keydown', e => { if (tourI >= 0 && e.key === 'Escape') { endTour(); e.stopImmediatePropagation(); } }, true);

/* ============ iPhone scan import ============ */
const SCAN_KIND = { bed: 'bed', sofa: 'sofa', table: 'table', chair: 'chair', wardrobe: 'wardrobe', cabinet: 'cabinet', fridge: 'fridge', counter: 'counter', vanity: 'vanity', toilet: 'toilet', bathtub: 'bathtub', tvstand: 'tvstand' };
function chainPolygon(walls) {
  if (walls.length < 3) return null; const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 80;
  const segs = walls.map(w => [[w.x1, w.y1], [w.x2, w.y2]]), used = new Set([0]), pts = [segs[0][0], segs[0][1]];
  while (used.size < segs.length) {
    const last = pts[pts.length - 1]; let f = -1, rev = false;
    for (let i = 0; i < segs.length; i++) if (!used.has(i)) { if (eq(segs[i][0], last)) { f = i; break; } if (eq(segs[i][1], last)) { f = i; rev = true; break; } }
    if (f < 0) break; used.add(f); pts.push(rev ? segs[f][0] : segs[f][1]);
  }
  if (pts.length >= 4 && eq(pts[0], pts[pts.length - 1])) { pts.pop(); return pts.length >= 3 ? pts : null; }
  return null;
}
function importScan(j) {
  if (!Array.isArray(j.walls) || !j.walls.length) { alert('這個掃描檔沒有牆面資料，請重新掃描後再匯出。'); return; }
  commit();
  const empty = P.sheets.length === 1 && !S.walls.length && !S.rooms.length && !S.items.length;
  const sh = blankSheet(empty ? S.no : nextSheetNo(), (j.name || '掃描平面').slice(0, 30));
  const num = v => Math.round(+v || 0);
  sh.walls = j.walls.map(w => ({ id: uid(), x1: num(w.x1), y1: num(w.y1), x2: num(w.x2), y2: num(w.y2), t: num(w.t) || 120, h: num(w.h) || 2700 }));
  const ends = sh.walls.flatMap(w => [[w.x1, w.y1], [w.x2, w.y2]]), cx = ends.reduce((a, q) => a + q[0], 0) / ends.length, cy = ends.reduce((a, q) => a + q[1], 0) / ends.length;
  for (const o of j.openings || []) {
    const w = sh.walls[o.wall]; if (!w) continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
    const side = ((cx - mx) * -uy + (cy - my) * ux) >= 0 ? 1 : -1, isWin = o.type === 'window';
    sh.openings.push({ id: uid(), wallId: w.id, type: isWin ? 'window' : 'door', pos: clamp(num(o.pos), num(o.w) / 2, L - num(o.w) / 2), w: num(o.w) || 800, h: num(o.h) || (isWin ? 1200 : 2100), sill: isWin ? num(o.sill) : 0, side, hinge: 1, ...(o.type === 'opening' ? { noLeaf: true } : {}) });
  }
  const all = P.sheets.flatMap(x => x.items);
  for (const ob of j.objects || []) {
    const kind = SCAN_KIND[ob.kind] && LIB[SCAN_KIND[ob.kind]] ? SCAN_KIND[ob.kind] : 'cabinet', k = LIB[kind];
    const it = { id: uid(), kind, code: nextCode(k.p, all.concat(sh.items), 2), name: k.name, x: num(ob.x), y: num(ob.y), w: num(ob.w) || k.w, d: num(ob.d) || k.d, h: num(ob.h) || k.h, rot: ((num(ob.rot) % 360) + 360) % 360, mat: k.mat, z: 0, note: `掃描辨識：${ob.category || ob.kind || ''}` };
    sh.items.push(it);
  }
  const poly = chainPolygon(sh.walls), name = (j.name || '掃描空間').slice(0, 20);
  if (poly) { const r = { id: uid(), name, pts: poly.map(q => [Math.round(q[0]), Math.round(q[1])]), floor: 'oak' }; syncBox(r); sh.rooms.push(r); }
  else { const xs = ends.map(q => q[0]), ys = ends.map(q => q[1]); sh.rooms.push({ id: uid(), name, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), floor: 'oak' }); }
  if (empty) { sh.id = S.id; P.sheets = [sh]; P.active = sh.id; bindSheet(); sel = null; changed(); V.userMoved = false; fit(); }
  else { P.sheets.push(sh); switchSheet(sh.id); }
  if (tab !== 'plan') setTab('plan');
  flash(`已匯入「${sh.title}」：${sh.walls.length} 面牆、${sh.openings.length} 個門窗、${sh.items.length} 件家具`);
}

/* ============ PDF drawing set ============ */
const PAPER = { a3: [420, 297], a4: [297, 210] };
const PD = 5;   // canvas pixels per paper millimetre (~127 dpi)
const FONT = '"Noto Sans TC", "PingFang TC", Archivo, sans-serif';
function loadScript(src) { return new Promise((res, rej) => { if ([...document.scripts].some(s => s.src === src)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
const today = () => { const d = new Date(); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`; };
function fitText(g, str, max) { str = String(str ?? ''); if (g.measureText(str).width <= max) return str; while (str.length > 1 && g.measureText(str + '…').width > max) str = str.slice(0, -1); return str + '…'; }
function newPage(paper) { const [w, h] = PAPER[paper], c = document.createElement('canvas'); c.width = w * PD; c.height = h * PD; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return { c, g, w, h }; }
function drawFrame(pg, info) {
  const { g, w, h } = pg, m = v => v * PD, tbW = 64, x0 = 10, y0 = 10, x1 = w - 10, y1 = h - 10, tx = x1 - tbW;
  g.strokeStyle = '#23241F'; g.lineWidth = m(.5); g.strokeRect(m(x0), m(y0), m(x1 - x0), m(y1 - y0)); g.lineWidth = m(.3); g.beginPath(); g.moveTo(m(tx), m(y0)); g.lineTo(m(tx), m(y1)); g.stroke();
  const row = (y, hh, label, value, big) => {
    g.strokeStyle = '#23241F'; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(tx), m(y + hh)); g.lineTo(m(x1), m(y + hh)); g.stroke();
    g.fillStyle = '#6B6B62'; g.font = `400 ${m(2.4)}px ${FONT}`; g.textBaseline = 'top'; g.fillText(label, m(tx + 3), m(y + 2));
    g.fillStyle = '#23241F'; g.font = `${big ? 700 : 500} ${m(big ? 4.6 : 3.4)}px ${FONT}`; g.fillText(fitText(g, value, m(tbW - 6)), m(tx + 3), m(y + (big ? 6 : 5.6)));
  };
  // firm block with mark
  g.fillStyle = '#2E4A37'; g.beginPath(); g.roundRect(m(tx + 3), m(y0 + 4), m(12), m(12), m(2.6)); g.fill();
  g.strokeStyle = '#F3F2EC'; g.lineWidth = m(1); g.strokeRect(m(tx + 5.6), m(y0 + 6.6), m(6.8), m(6.8));
  g.fillStyle = '#23241F'; g.font = `700 ${m(4)}px ${FONT}`; g.textBaseline = 'top'; g.fillText(fitText(g, P.firm || '築稿 空間設計', m(tbW - 22)), m(tx + 18), m(y0 + 5));
  g.fillStyle = '#6B6B62'; g.font = `400 ${m(2.4)}px ${FONT}`; g.fillText('室內設計與施工圖', m(tx + 18), m(y0 + 11.5));
  g.lineWidth = m(.2); g.strokeStyle = '#23241F'; g.beginPath(); g.moveTo(m(tx), m(y0 + 20)); g.lineTo(m(x1), m(y0 + 20)); g.stroke();
  let y = y0 + 20;
  for (const [lab, val, hh, big] of [['專案名稱', P.name, 15, true], ['專案代碼／版次', P.code, 11], ['圖名', info.title, 15, true], ['圖號', info.no, 11], ['比例', info.scale, 11], ['日期', info.date || today(), 11], ['頁次', `${info.page} / ${info.total}`, 11]]) { row(y, hh, lab, val, big); y += hh; }
  g.fillStyle = '#6B6B62'; g.font = `400 ${m(2.3)}px ${FONT}`; g.fillText('備註', m(tx + 3), m(y + 2));
  g.fillStyle = '#23241F'; g.font = `400 ${m(2.6)}px ${FONT}`;
  ['尺寸單位為 mm。', '施工前請現場實測確認，', '如有不符以現場為準。'].forEach((t, i) => g.fillText(t, m(tx + 3), m(y + 6 + i * 4)));
  const sy = y1 - 40; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(tx), m(sy)); g.lineTo(m(x1), m(sy)); g.moveTo(m(tx), m(sy + 20)); g.lineTo(m(x1), m(sy + 20)); g.stroke();
  g.fillStyle = '#6B6B62'; g.font = `400 ${m(2.4)}px ${FONT}`; g.fillText('設計師簽章', m(tx + 3), m(sy + 2)); g.fillText('業主確認簽名', m(tx + 3), m(sy + 22));
  return { ax: x0 + 6, ay: y0 + 6, aw: tx - x0 - 12, ah: y1 - y0 - 12 };
}
function caption(pg, x, y, title, scale) {
  const { g } = pg, m = v => v * PD;
  g.fillStyle = '#23241F'; g.font = `700 ${m(4)}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillText(title, m(x), m(y));
  const tw = g.measureText(title).width; g.fillStyle = '#6B6B62'; g.font = `400 ${m(3)}px ${FONT}`; if (scale) g.fillText(scale, m(x) + tw + m(4), m(y));
  g.strokeStyle = '#23241F'; g.lineWidth = m(.5); g.beginPath(); g.moveTo(m(x), m(y + 2)); g.lineTo(m(x) + tw, m(y + 2)); g.stroke();
}
function scaleBar(pg, x, y, scale) {
  const { g } = pg, m = v => v * PD, seg = 1000 / scale; // 1 m on paper in mm
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#fff' : '#23241F'; g.fillRect(m(x + i * seg), m(y), m(seg), m(1.6)); }
  g.strokeStyle = '#23241F'; g.lineWidth = m(.25); g.strokeRect(m(x), m(y), m(seg * 4), m(1.6));
  g.fillStyle = '#23241F'; g.font = `400 ${m(2.4)}px ${FONT}`; g.textBaseline = 'top'; [0, 1, 2, 4].forEach(v => g.fillText(`${v}`, m(x + v * seg) - m(.6), m(y + 2.4))); g.fillText('m', m(x + seg * 4 + 2), m(y + 2.4));
}
function withSheet(sh, fn) {
  const keep = [S, sel, msel, C, VV, DPR, { ...L }, { ...ev }]; S = sh; sel = null; msel = [];
  Object.assign(L, { dims: true, furn: true, mep: true, pipes: true, notes: true, grid: false, comments: false, lux: false, ceil: false, auto: false, circ: false, tiles: false, rev: false, mepKinds: null });
  try { return fn(); } finally { [S, sel, msel, C, VV, DPR] = keep; Object.assign(L, keep[6]); Object.assign(ev, keep[7]); }
}
// ceiling plans keep walls, ceiling heights, lights and switch circuits, and leave out furniture and pipes
const CEIL_VIEW = { furn: false, pipes: false, notes: false, ceil: true, circ: true, mepKinds: ['light', 'switch', 'ac'] };
function planPage(sh, paper, info, ceilView, auto, extra) {
  const pg = newPage(paper), a = drawFrame(pg, info);
  withSheet(sh, () => {
    L.auto = !!auto; if (ceilView === 'tile') Object.assign(L, { furn: false, pipes: false, notes: false, mep: false, tiles: true }); else if (ceilView) Object.assign(L, CEIL_VIEW);
    const b = bounds(), need = (sc) => (b.w + 2600) / sc <= a.aw && (b.h + 2600) / sc <= a.ah - 14;
    const sc = [30, 50, 75, 100, 150, 200, 300].find(need) || 400; info.scale = `1:${sc}`;
    const k = PD / sc, cw = a.aw * PD, ch = (a.ah - 14) * PD, off = document.createElement('canvas'); off.width = cw; off.height = ch;
    C = off.getContext('2d'); DPR = 1; VV = { s: k, x: cw / 2 - (b.x + b.w / 2) * k, y: ch / 2 - (b.y + b.h / 2) * k };
    render(cw, ch, true); extra?.(1 / k); pg.g.drawImage(off, a.ax * PD, a.ay * PD);
  });
  drawFrame(pg, info); caption(pg, a.ax + 2, a.ay + a.ah - 4, ceilView === 'tile' ? `${sh.no} 地坪分割圖` : ceilView ? `${sh.no} 天花平面圖` : `${sh.no} ${sh.title}`, info.scale); scaleBar(pg, a.ax + a.aw - 4 * (1000 / +info.scale.split(':')[1]) - 8, a.ay + a.ah - 8, +info.scale.split(':')[1]);
  return pg;
}
function elevPages(sh, paper, startInfo) {
  return withSheet(sh, () => {
    const list = [];
    for (const w of S.walls) { const side = bestSide(w), d = elevData(w, side); if (d && (d.items.length || d.ops.length > 1)) list.push({ w, side, n: d.items.length }); }
    list.sort((p, q) => q.n - p.n); const pick = list.slice(0, 40), pages = [];
    for (let i = 0; i < pick.length; i += 2) {
      const pg = newPage(paper), info = { ...startInfo, title: `${sh.no} 立面圖`, no: `${sh.no.replace('A', 'E')}-${String(i / 2 + 1).padStart(2, '0')}` }, a = drawFrame(pg, info);
      const slotH = (a.ah - 4) / 2, scs = [];
      pick.slice(i, i + 2).forEach((e, j) => {
        ev.wall = e.w.id; ev.side = e.side; ev.at = null; const d = elevData(); if (!d) return;
        const sc = [30, 50, 75, 100, 150].find(v => (d.f.L + 900) / v <= a.aw - 10 && (d.Hw + 1600) / v <= slotH - 16) || 200; scs.push(sc);
        const s = PD / sc, W = Math.ceil(d.f.L * s + 160 + 300 * s), H = Math.ceil(d.Hw * s + 150 + 300 * s), off = document.createElement('canvas'); off.width = W; off.height = H;
        drawElevTo(off.getContext('2d'), W, H, 1, true, s);
        const y = a.ay + j * slotH; pg.g.drawImage(off, a.ax * PD, (y + 10) * PD);
        caption(pg, a.ax + 2, y + 7, elevTitle(d).t, `1:${sc}`);
      });
      info.scale = [...new Set(scs)].map(v => `1:${v}`).join('、'); drawFrame(pg, info); pages.push(pg);
    }
    return pages;
  });
}
function legendPage(paper, info) {
  const pg = newPage(paper), a = drawFrame(pg, { ...info, title: '圖例與符號說明', no: 'G-01', scale: '無' }), g = pg.g, m = v => v * PD;
  caption(pg, a.ax + 2, a.ay + 8, '圖例與符號說明');
  const keep = [C, VV, DPR]; C = g; VV = { s: 1, x: 0, y: 0 }; DPR = 1; g.setTransform(1, 0, 0, 1, 0, 0);
  const px = m(.5), sym = (x, y, draw) => { g.save(); draw(x, y); g.restore(); };
  const groups = [
    ['水電點位', Object.entries(MEP).filter(([k]) => k !== 'light').map(([k, v]) => [(x, y) => mepSym({ kind: k, x, y }, px), `${v.name}${v.h ? `，預設離地 ${v.h / 10} cm` : ''}`])],
    ['燈具', Object.entries(FX).map(([k, v]) => [(x, y) => mepSym({ kind: 'light', fx: k, x, y, len: m(14) }, px), `${v.name}，${fmt(v.lm)} lm${k === 'strip' ? '/m' : ''}，${v.cct} K`])],
    ['管線與迴路', [...Object.values(PIPES).map(v => [(x, y) => { g.strokeStyle = v.c; g.lineWidth = 2.2 * px; if (v.dash) g.setLineDash([7 * px, 4 * px]); line(x - m(7), y, x + m(7), y); g.setLineDash([]); }, v.name]),
      [(x, y) => { g.strokeStyle = '#C2571A'; g.lineWidth = 1.3 * px; g.setLineDash([5 * px, 3 * px]); g.beginPath(); g.moveTo(x - m(7), y + m(1.5)); g.quadraticCurveTo(x, y - m(4), x + m(7), y + m(1.5)); g.stroke(); g.setLineDash([]); }, '開關迴路（開關到受控燈具）']]],
    ['牆與門窗', [[(x, y) => { g.fillStyle = COL.wall; g.fillRect(x - m(7), y - m(1.2), m(14), m(2.4)); }, '牆體（實線為結構與隔間牆）'],
      [(x, y) => { g.strokeStyle = COL.ink; g.lineWidth = px; line(x - m(6), y + m(3), x - m(6), y - m(3)); g.beginPath(); g.arc(x - m(6), y + m(3), m(6), -Math.PI / 2, 0); g.setLineDash([2 * px, 2 * px]); g.stroke(); g.setLineDash([]); }, '門與開啟方向'],
      [(x, y) => { g.strokeStyle = COL.ink; g.lineWidth = px; g.strokeRect(x - m(7), y - m(1.2), m(14), m(2.4)); line(x - m(7), y, x + m(7), y); }, '窗'],
      ...Object.entries(FIN).filter(([, v]) => !v.custom).map(([k, v]) => [(x, y) => { g.strokeStyle = '#8B8576'; g.lineWidth = 3 * px; g.setLineDash(k === 'paper' ? [7 * px, 3 * px] : k === 'tile' ? [2.5 * px, 2 * px] : k === 'concrete' ? [10 * px, 3 * px, 2 * px, 3 * px] : k === 'stone' ? [14 * px, 2 * px] : []); line(x - m(7), y, x + m(7), y); g.setLineDash([]); }, `牆面：${v.name}`])]],
    ['天花與標註', [[(x, y) => { g.fillStyle = 'rgba(120,118,108,.2)'; g.fillRect(x - m(7), y - m(3), m(14), m(6)); g.setLineDash([3 * px, 2 * px]); g.strokeStyle = '#3C3C37'; g.lineWidth = px; g.strokeRect(x - m(4), y - m(1.5), m(8), m(3)); g.setLineDash([]); }, '降板範圍（虛線為降板內緣）'],
      [(x, y) => { g.strokeStyle = '#C7772B'; g.lineWidth = 2 * px; g.setLineDash([2 * px, 3 * px]); line(x - m(7), y, x + m(7), y); g.setLineDash([]); }, '間接燈槽'],
      [(x, y) => txt('CH 2,700', x, y, m(2.6), { weight: 600, color: '#4B4C45' }), 'CH：完成面天花高度（mm）'],
      [(x, y) => dimLine(x - m(7), y, x + m(7), y, px, '1,200'), '尺寸線，單位 mm'],
      [(x, y) => txt('H 120', x, y, m(2.6), { weight: 600 }), 'H：安裝高度，自完成地坪起算']]]
  ];
  const cols = 3, colW = (a.aw - 6) / cols, rowH = 9; let col = 0, y = a.ay + 18;
  const yMax = a.ay + a.ah - 6;
  for (const [title, rows] of groups) {
    if (y + rowH * 2 > yMax) { col++; y = a.ay + 18; }
    const x0 = a.ax + 3 + col * colW;
    g.fillStyle = '#23241F'; g.font = `700 ${m(3.2)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(title, m(x0), m(y)); y += 7;
    for (const [draw, label] of rows) {
      if (y > yMax) { col++; y = a.ay + 18 + 7; }
      const xs = a.ax + 3 + col * colW; sym(m(xs + 10), m(y), draw);
      g.fillStyle = '#23241F'; g.font = `400 ${m(2.8)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(fitText(g, label, m(colW - 26)), m(xs + 22), m(y)); y += rowH;
    }
    y += 4;
  }
  [C, VV, DPR] = keep;
  return pg;
}
function cabPages(sh, paper, startInfo) {
  return withSheet(sh, () => S.items.filter(i => CAB_KINDS.includes(i.kind) && i.kind !== 'shelf').map((it, idx) => {
    const info = { ...startInfo, title: `${it.code} ${it.name} 詳圖`, no: `${sh.no.replace('A', 'D')}-${String(idx + 1).padStart(2, '0')}` }, pg = newPage(paper), a = drawFrame(pg, info), g = pg.g, m = v => v * PD;
    const cut = cabCut(it), boxH = a.ah * .56, half = (a.aw - 8) / 2, sc = [10, 15, 20, 25, 30, 40, 50].find(v => (it.w + 500) / v <= half - 8 && (it.h + 500) / v <= boxH - 16) || 60, s = PD / sc;
    info.scale = `1:${sc}`;
    const keep = C; C = g;
    [[false, '正立面'], [true, '內部配置']].forEach(([inside, t], j) => {
      const x0 = a.ax + 4 + j * (half + 4), ox = m(x0) + (m(half) - it.w * s) / 2, oy = m(a.ay + 12) + (m(boxH - 16) - it.h * s) / 2;
      drawCab(g, it, u => ox + u * s, z => oy + (it.h - z) * s, s, inside, true); caption(pg, x0 + 2, a.ay + 8, `${t}`, `1:${sc}`);
    });
    C = keep;
    const ty = a.ay + boxH + 6, cols = [['部位', 54], ['數量', 14], ['尺寸 長 × 寬（mm）', 46], ['厚度', 14]], rh = 5.6, perCol = Math.floor((a.ah - boxH - 26) / rh) - 1;
    g.textAlign = 'left'; g.fillStyle = '#23241F'; g.font = `700 ${m(3.4)}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillText('板材裁切清單', m(a.ax + 4), m(ty));
    g.font = `400 ${m(2.6)}px ${FONT}`; g.fillStyle = '#47483F';
    g.fillText(`箱體板材：${MATS[cabLayout(it).board]?.name || ''}　18 mm ${cut.a18.toFixed(2)} m²（約 ${cut.sheets[18]} 片）　15 mm ${cut.a15.toFixed(2)} m²　8 mm ${cut.a8.toFixed(2)} m²　鉸鍊 ${cut.hw.hinge}、滑軌 ${cut.hw.slide}、吊衣桿 ${cut.hw.rod}`, m(a.ax + 4), m(ty + 5));
    const tw = cols.reduce((p, q) => p + q[1], 0), blockW = (a.aw - 12) / 2, k = blockW / tw;
    cut.rows.forEach((r, i) => {
      const blk = Math.floor(i / perCol); if (blk > 1) return; const x = a.ax + 4 + blk * (blockW + 4), y = ty + 9 + (i % perCol + 1) * rh;
      if (i % perCol === 0) { g.fillStyle = '#ECEFE3'; g.fillRect(m(x), m(y - rh), m(blockW), m(rh)); let cx = x; g.fillStyle = '#47483F'; g.font = `500 ${m(2.6)}px ${FONT}`; g.textBaseline = 'middle'; cols.forEach(([h, w]) => { g.fillText(h, m(cx + 1.5), m(y - rh / 2)); cx += w * k; }); }
      let cx = x; g.fillStyle = '#23241F'; g.font = `400 ${m(2.6)}px ${FONT}`; g.textBaseline = 'middle';
      [r.part, `${r.n}`, `${fmt(r.a)} × ${fmt(r.b)}`, `${r.th}`].forEach((v, j) => { g.fillText(fitText(g, v, m(cols[j][1] * k - 3)), m(cx + 1.5), m(y + rh / 2)); cx += cols[j][1] * k; });
      g.strokeStyle = '#DEDDD3'; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(x), m(y + rh)); g.lineTo(m(x + blockW), m(y + rh)); g.stroke();
    });
    drawFrame(pg, info); return pg;
  }));
}
function tablePages(paper, info, title, head, widths, rows) {
  const pages = []; let pg = null, a = null, y = 0; const m = v => v * PD, rh = 7.2;
  const start = () => { pg = newPage(paper); a = drawFrame(pg, info); caption(pg, a.ax + 2, a.ay + 8, title); y = a.ay + 14; drawRow(head, true); pages.push(pg); };
  const drawRow = (cells, isHead) => {
    const g = pg.g; let x = a.ax + 2; const tw = widths.reduce((p, q) => p + q, 0), sc = (a.aw - 4) / tw;
    if (isHead) { g.fillStyle = '#ECEFE3'; g.fillRect(m(a.ax + 2), m(y), m(a.aw - 4), m(rh)); }
    if (cells.group) { g.fillStyle = '#F3F2EC'; g.fillRect(m(a.ax + 2), m(y), m(a.aw - 4), m(rh)); g.fillStyle = '#23241F'; g.font = `700 ${m(3)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(cells.group, m(x + 2), m(y + rh / 2)); }
    else cells.forEach((v, i) => { const cw = widths[i] * sc; g.fillStyle = isHead ? '#47483F' : '#23241F'; g.font = `${isHead ? 500 : 400} ${m(2.9)}px ${FONT}`; g.textBaseline = 'middle'; const right = typeof v === 'number' || /^NT\$|^[\d,.]+( |$)/.test(String(v)); const t = fitText(g, typeof v === 'number' ? fmt(v) : v, m(cw - 3)); if (right && !isHead) { g.textAlign = 'right'; g.fillText(t, m(x + cw - 2), m(y + rh / 2)); g.textAlign = 'left'; } else g.fillText(t, m(x + 2), m(y + rh / 2)); x += cw; });
    g.strokeStyle = '#DEDDD3'; g.lineWidth = m(.2); g.beginPath(); g.moveTo(m(a.ax + 2), m(y + rh)); g.lineTo(m(a.ax + a.aw - 2), m(y + rh)); g.stroke(); y += rh;
  };
  start();
  for (const r of rows) { if (y + rh > a.ay + a.ah - 4) start(); drawRow(r, false); }
  return pages;
}
function specRows() {
  const rows = [];
  for (const sh of P.sheets) withSheet(sh, () => {
    if (!S.items.length && !S.mep.length) return; rows.push({ group: `${sh.no} ${sh.title}` });
    [...S.items].sort((p, q) => p.code.localeCompare(q.code)).forEach(i => rows.push([i.code, i.name, roomAt(i.x, i.y)?.name || '未分區', `${fmt(i.w)} × ${fmt(i.d)} × ${fmt(i.h)}`, i.z ? fmt(i.z) : '', MATS[i.mat]?.name || '', i.note || '']));
    S.mep.forEach(q => rows.push([q.code, q.note || MEP[q.kind].name, roomAt(q.x, q.y)?.name || '未分區', `安裝高度 ${fmt(q.h)}`, '', MEP[q.kind].name, q.kind === 'switch' && ctlOf(q).length ? `控制 ${ctlOf(q).map(l => l.code).join('、')}` : '']));
  });
  return rows;
}
function estRows(sh) {
  return withSheet(sh, () => {
    const e = estimate(), rows = [];
    for (const c of EST_CATS) { const ls = e.lines.filter(l => l.cat === c && !l.off); if (!ls.length) continue; rows.push({ group: `${c}　${nt(ls.reduce((a, l) => a + e.val(l), 0))}` }); ls.forEach(l => rows.push([l.name, fq(l.qty), l.unit, nt(l.price), nt(e.val(l)), l.note || ''])); }
    rows.push({ group: '合計' }); rows.push(['工程小計', '', '', '', nt(e.sub), '']); rows.push([`工程管理費 ${P.feePct ?? 10}%`, '', '', '', nt(e.fee), '']); rows.push(['營業稅 5%', '', '', '', nt(e.tax), '']); rows.push(['總計', '', '', '', nt(e.total), '含稅']);
    return rows;
  });
}
async function buildPdf(opts, progress) {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await document.fonts?.ready;
  const jobs = [], sheets = P.sheets.filter(sh => sh.walls.length || sh.rooms.length || sh.items.length);
  if (opts.legend) jobs.push(info => [legendPage(opts.paper, info)]);
  if (opts.plan) sheets.forEach(sh => jobs.push(info => [planPage(sh, opts.paper, { ...info, title: `${sh.no} ${sh.title}`, no: sh.no }, false, opts.auto)]));
  if (opts.ceil) sheets.filter(sh => sh.rooms.length).forEach(sh => jobs.push(info => [planPage(sh, opts.paper, { ...info, title: `${sh.no} 天花平面圖`, no: `${sh.no}-RC` }, true, opts.auto)]));
  if (opts.elev) sheets.forEach(sh => jobs.push(info => elevPages(sh, opts.paper, info)));
  if (opts.cab) sheets.forEach(sh => jobs.push(info => cabPages(sh, opts.paper, info)));
  if (opts.sec) sheets.forEach(sh => jobs.push(info => sectionPages(sh, opts.paper, info)));
  if (opts.tile) sheets.filter(sh => sh.rooms.some(r => r.tile)).forEach(sh => jobs.push(info => [planPage(sh, opts.paper, { ...info, title: `${sh.no} 地坪分割圖`, no: `${sh.no}-FL` }, 'tile', false)]));
  if (opts.detail) jobs.push(info => [detailPage(opts.paper, info)]);
  const coSet = []; if (opts.co) for (const c of P.deal?.cos || []) coSet.push(...await coPages(c));
  if (opts.pm && P.pm) jobs.push(info => tablePages(opts.paper, { ...info, title: '工程進度表', no: 'PM-01', scale: '無' }, '工程進度表', ['工項', '工班', '開始', '完成', '工期（天）', '驗收'], [40, 34, 22, 22, 16, 30], pmRows()));
  if (opts.spec) jobs.push(info => tablePages(opts.paper, { ...info, title: '物件規格表', no: 'S-01', scale: '無' }, '物件規格表', ['編號', '項目', '空間', '尺寸 W×D×H', '離地', '材質／類型', '備註'], [14, 34, 22, 34, 12, 20, 44], specRows()));
  if (opts.renders) { const rs = await pdfRenders(); rs.forEach((r, i) => jobs.push(info => [renderPage(r, i, opts.paper, info)])); }
  if (opts.est) sheets.filter(sh => sh.walls.length).forEach((sh, i) => jobs.push(info => tablePages(opts.paper, { ...info, title: `估價單 ${sh.no}`, no: `Q-${String(i + 1).padStart(2, '0')}`, scale: '無' }, `估價單：${sh.no} ${sh.title}`, ['工項', '數量', '單位', '單價', '小計', '備註'], [60, 16, 12, 24, 28, 50], estRows(sh))));
  const pages = [];
  for (let i = 0; i < jobs.length; i++) { progress(`正在產生內容 ${i + 1} / ${jobs.length}`); await new Promise(r => setTimeout(r, 0)); pages.push(...jobs[i]({ page: 0, total: 0, title: '', no: '', scale: '' })); }
  if (opts.paper === 'a4') pages.push(...coSet); else for (const q of coSet) { const pg = newPage(opts.paper); pg.g.drawImage(q.c, 0, 0, pg.c.width, pg.c.height); pages.push(pg); }
  if (!pages.length) throw new Error('empty');
  progress('正在儲存 PDF'); savePages(pages, opts.paper, `${P.code}-${P.name}-出圖.pdf`);
  return pages.length;
}
// fills in the page numbers and saves
function savePages(pages, paper, name) {
  const [w, h] = PAPER[paper], doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: paper, compress: true });
  pages.forEach((pg, i) => {
    const g = pg.g, m = v => v * PD, tx = w - 10 - 64, yy = 10 + 20 + 15 + 11 + 15 + 11 + 11 + 11;
    g.fillStyle = '#fff'; g.fillRect(m(tx + 1), m(yy + 5), m(62), m(5.6)); g.fillStyle = '#23241F'; g.font = `500 ${m(3.4)}px ${FONT}`; g.textBaseline = 'top'; g.fillText(`${i + 1} / ${pages.length}`, m(tx + 3), m(yy + 5.6));
    if (i) doc.addPage(paper, 'landscape'); doc.addImage(pg.c.toDataURL('image/jpeg', .9), 'JPEG', 0, 0, w, h, undefined, 'FAST');
  });
  doc.save(name);
}
async function pdfRenders() {
  if (GAL.key !== galKey() || !GAL.list) { GAL.key = galKey(); await loadGallery(); }
  const out = [];
  for (const r of (GAL.list || []).slice(0, 12).reverse()) { const d = await renderFull(r).catch(() => null); if (d) out.push({ r, im: await loadImg(d) }); }
  return out;
}
function renderPage({ r, im }, i, paper, info) {
  const pg = newPage(paper), a = drawFrame(pg, { ...info, title: `效果圖 ${r.name}`, no: `R-${String(i + 1).padStart(2, '0')}`, scale: '無' });
  const aw = a.aw * PD, ah = (a.ah - 12) * PD, k = Math.min(aw / im.naturalWidth, ah / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
  pg.g.drawImage(im, a.ax * PD + (aw - w) / 2, a.ay * PD + (ah - h) / 2, w, h);
  pg.g.fillStyle = '#23241F'; pg.g.font = `500 ${3.4 * PD}px ${FONT}`; pg.g.textBaseline = 'top'; pg.g.fillText(`效果圖　${r.name}`, a.ax * PD, (a.ay + a.ah - 9) * PD);
  pg.g.fillStyle = '#6B6B62'; pg.g.font = `400 ${2.6 * PD}px ${FONT}`; pg.g.fillText('示意圖，實際材質與光線以現場為準', a.ax * PD, (a.ay + a.ah - 4.4) * PD);
  return pg;
}
function openPdfDlg() {
  const d = $('#pdfDlg'), n = P.sheets.filter(sh => sh.walls.length || sh.rooms.length || sh.items.length).length;
  $('#pdfBody').innerHTML = `<div class="dlg-in"><h2>輸出出圖套組</h2><p>把 ${n} 張圖面整理成一份 PDF，每頁都有圖框、比例尺與簽名欄，印出時選「實際大小」即符合標示比例。</p>
    <div class="f"><label for="firmIn">事務所或設計師名稱（顯示在圖框）</label><input id="firmIn" value="${esc(P.firm || '')}" placeholder="例如：森林室內設計" maxlength="24"></div>
    <h3>紙張</h3><div class="seg" role="group" aria-label="紙張"><button data-paper="a3" aria-pressed="${(P.paper || 'a3') === 'a3'}">A3 橫式</button><button data-paper="a4" aria-pressed="${P.paper === 'a4'}">A4 橫式</button></div>
    <h3>內容</h3><div class="pdf-opts">${[['legend', '圖例與符號說明'], ['plan', '平面圖（含水電、標註）'], ['auto', '平面圖加上自動尺寸標註'], ['ceil', '天花平面圖（天花高度、燈具、開關迴路）'], ['elev', '立面圖（有櫃體或門窗的牆）'], ['cab', '系統櫃詳圖與板材裁切清單'], ['sec', '剖面圖（平面上畫的剖面線）'], ['tile', '地坪分割圖'], ['detail', '大樣圖（天花燈槽、地坪收邊）'], ['pm', '工程進度表'], ...(P.deal?.cos.length ? [['co', '已簽認的變更單']] : []), ['renders', '效果圖（渲染相簿）'], ['spec', '物件規格表'], ['est', '估價單']].map(([k, l]) => `<label class="chk"><input type="checkbox" data-pdf="${k}" checked>${l}</label>`).join('')}</div>
    <p class="note" id="pdfProg" aria-live="polite"></p>
    <div class="row-btns"><button class="btn btn-primary" id="pdfGo">產生 PDF</button><button class="btn" data-close>取消</button></div></div>`;
  if (!d.open) d.showModal();
}
$('#pdfDlg').addEventListener('click', async e => {
  if (e.target === $('#pdfDlg') || e.target.closest('[data-close]')) { $('#pdfDlg').close(); return; }
  const pb = e.target.closest('[data-paper]'); if (pb) { P.paper = pb.dataset.paper; $$('#pdfDlg [data-paper]').forEach(b => b.setAttribute('aria-pressed', b === pb)); return; }
  if (e.target.id === 'pdfGo') {
    const go = e.target, firm = $('#firmIn').value.trim(); if (firm !== (P.firm || '')) { P.firm = firm; save(); }
    const opts = { paper: P.paper || 'a3' }; $$('#pdfDlg [data-pdf]').forEach(c => { opts[c.dataset.pdf] = c.checked; });
    go.disabled = true; const prog = t => { $('#pdfProg').textContent = t; };
    try { const n = await buildPdf(opts, prog); prog(`完成，共 ${n} 頁。`); setTimeout(() => $('#pdfDlg').close(), 900); }
    catch (er) { console.error(er); prog(er.message === 'empty' ? '沒有可以輸出的內容，請至少勾選一項，並確認圖面上有牆或家具。' : '產生 PDF 失敗，請確認網路連線後再試一次。'); }
    finally { go.disabled = false; }
  }
});

/* ============ accounts, roles, backup ============ */
const ROLE_NAME = { owner: '擁有者', editor: '可編輯', commenter: '只能留言', viewer: '只能檢視' };
const ROLE_DESC = { editor: '可以修改圖面、家具、估價與留言', commenter: '可以查看與留言，不能修改圖面', viewer: '只能查看與下載，不能修改或留言' };
const realUser = () => !!(cloud.user && !cloud.user.isAnonymous);
const canEdit = () => !cloud.pid || cloud.role === 'owner' || cloud.role === 'editor';
const canComment = () => canEdit() || cloud.role === 'commenter';
const readOnly = () => !canEdit();
const pidOnly = () => `${location.origin}${location.pathname}?p=${cloud.pid}`;
const inviteUrl = t => `${pidOnly()}&i=${t}`;
function setRoleUI() {
  const r = cloud.pid ? cloud.role : null;
  document.body.classList.toggle('ro', !!r && !canEdit()); document.body.classList.toggle('ro-view', r === 'viewer');
  const chip = $('#roleChip'); chip.hidden = !r || canEdit(); chip.textContent = r === 'viewer' ? '只能檢視' : '只能留言';
  if (readOnly() && !['select', 'pan', 'comment'].includes(tool)) setTool('select');
  if (r === 'viewer' && tool === 'comment') setTool('select');
  renderInspector();
}
function noAccess(title, msg) {
  $('#cloudOv').hidden = false;
  $('#cloudOv').innerHTML = `<div><b>${esc(title)}</b><span>${esc(msg)}</span><a class="btn" href="${location.pathname}">回到首頁</a></div>`;
}
function updAccount() {
  const u = cloud.user, b = $('#acctBtn'); if (!b) return;
  if (realUser()) { const n = (u.displayName || u.email || '?').trim(); b.innerHTML = u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<i class="av" style="background:${COL.forest}">${esc(n.slice(0, 1).toUpperCase())}</i>`; b.title = `已登入：${u.email || n}`; }
  else { b.innerHTML = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>'; b.title = '登入'; }
  b.setAttribute('aria-label', b.title); updLoc();
}
function renderAcct(msg) {
  const u = cloud.user, body = realUser()
    ? `<h2>你的帳號</h2><div class="person"><i class="av" style="background:${COL.forest}">${esc((u.displayName || u.email || '?').slice(0, 1).toUpperCase())}</i><div><b>${esc(u.displayName || '已登入')}</b><span class="sub">${esc(u.email || '')}</span></div></div>
       <div class="kv"><span>存在帳號的專案</span><b>${bk.list ? `${bk.list.length} 個` : '讀取中…'}</b></div><div class="kv"><span>共用專案</span><b>${bk.shared ? `${bk.shared.length} 個` : '讀取中…'}</b></div><div class="kv"><span>最近一次儲存</span><b>${bk.savedAt ? ago(bk.savedAt) : '尚未儲存'}</b></div>
       <p class="note">你的專案會自動存到帳號，在其他手機、平板或電腦用同一個帳號登入，首頁「我的專案」就會出現。這台裝置也會保留一份，離線時照樣能編輯。</p>
       <div class="row-btns"><button class="btn" data-ac="backup">立即同步</button><button class="btn" data-ac="signout">登出</button><button class="btn" data-ac="close">關閉</button></div>
       <p class="note legal">需要刪除帳號與雲端資料，請參考<a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a>。</p>`
    : `<h2>登入築稿</h2><p>${esc(msg || '登入後，專案會自動存到你的帳號，換手機或電腦也能接著做；建立共用專案時，也能設定每個人的權限。')}</p>
       <button class="btn btn-primary wide" data-ac="google"><svg class="i" viewBox="0 0 24 24"><path d="M20 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.5a3.9 3.9 0 0 1-1.7 2.5v2h2.7c1.6-1.5 2.5-3.6 2.5-6.1z"/><path d="M12 20.5c2.3 0 4.2-.8 5.5-2.1l-2.7-2a5 5 0 0 1-7.5-2.7H4.5v2.1A8.5 8.5 0 0 0 12 20.5z"/><path d="M7.3 13.7a5 5 0 0 1 0-3.4V8.2H4.5a8.5 8.5 0 0 0 0 7.6z"/><path d="M12 6.9c1.3 0 2.5.4 3.4 1.3l2.4-2.4A8.5 8.5 0 0 0 4.5 8.2l2.8 2.1A5 5 0 0 1 12 6.9z"/></svg>使用 Google 帳號登入</button>
       <div class="or">或用 Email 登入，不需要密碼</div>
       <div class="linkrow"><input id="acctEmail" type="email" placeholder="you@example.com" autocomplete="email" aria-label="Email"><button class="btn" data-ac="email">寄送登入連結</button></div>
       <p class="note" id="acctMsg" aria-live="polite"></p><p class="note legal">登入即表示你同意<a href="terms.html" target="_blank" rel="noopener">使用條款</a>與<a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a>。</p><div class="row-btns"><button class="btn" data-ac="close">稍後再說</button></div>`;
  $('#acctBody').innerHTML = `<div class="dlg-in">${body}</div>`;
}
async function openAcct(msg) { renderAcct(msg); const d = $('#acctDlg'); if (!d.open) d.showModal(); fbInit().then(() => cloud.authReady).then(() => renderAcct(msg)).catch(() => {}); }
const authMsg = e => ({ 'auth/operation-not-allowed': '這個登入方式還沒在 Firebase 啟用，請聯絡網站管理者。', 'auth/popup-closed-by-user': '登入視窗已關閉，請再試一次。', 'auth/popup-blocked': '瀏覽器擋住了登入視窗，請允許彈出視窗後再試一次。', 'auth/invalid-email': 'Email 格式不正確。', 'auth/network-request-failed': '網路連線失敗，請稍後再試。', 'auth/unauthorized-domain': '這個網址還沒加入 Firebase 授權網域。' }[e?.code] || '登入失敗，請稍後再試。');
async function afterSignIn() {
  cloud.user = cloud.auth.currentUser; updAccount();
  if (!cloud.me.name && cloud.user.displayName) { cloud.me.name = cloud.user.displayName.slice(0, 16); try { localStorage.setItem('zhugao.me', JSON.stringify({ name: cloud.me.name, color: cloud.me.color })); } catch (e) { /* ignore */ } }
  renderAcct(); fetchBackups().then(() => backupAll()).then(n => { renderAcct(); if (tab === 'home') renderHome(); flash(n ? `已登入，這台裝置的 ${n} 個專案已存到你的帳號` : '已登入，專案會自動存到你的帳號'); }); rememberShared();
  if (cloud.afterLogin === 'share') { cloud.afterLogin = null; $('#acctDlg').close(); openShare(); }
}
$('#acctBtn').onclick = () => openAcct();
$('#acctDlg').addEventListener('click', async e => {
  if (e.target === $('#acctDlg')) { $('#acctDlg').close(); return; }
  const b = e.target.closest('[data-ac]'); if (!b) return; const k = b.dataset.ac, A = cloud.A, msg = t => { const el = $('#acctMsg'); if (el) el.textContent = t; };
  if (k === 'close') { $('#acctDlg').close(); return; }
  await fbInit(); await cloud.authReady;
  if (k === 'google') {
    const prov = new A.GoogleAuthProvider(); b.disabled = true;
    try { if (cloud.user?.isAnonymous) await A.linkWithPopup(cloud.user, prov); else await A.signInWithPopup(cloud.auth, prov); await afterSignIn(); }
    catch (er) {
      if (er.code === 'auth/credential-already-in-use') { try { await A.signInWithCredential(cloud.auth, A.GoogleAuthProvider.credentialFromError(er)); await afterSignIn(); } catch (e2) { msg(authMsg(e2)); } }
      else msg(authMsg(er));
    } finally { b.disabled = false; }
  }
  if (k === 'email') {
    const email = ($('#acctEmail').value || '').trim(); if (!email) { $('#acctEmail').focus(); return; }
    try { await A.sendSignInLinkToEmail(cloud.auth, email, { url: location.origin + location.pathname + (cloud.pid ? `?p=${cloud.pid}` : ''), handleCodeInApp: true }); localStorage.setItem('zhugao.emailForSignIn', email); msg(`登入連結已寄到 ${email}，請在這台裝置打開信件裡的連結。`); }
    catch (er) { msg(authMsg(er)); }
  }
  if (k === 'backup') { await backupAll(true); renderAcct(); }
  if (k === 'signout') { if (cloud.pid) leaveCloud(); bk.list = null; bk.shared = null; bk.at = {}; bk.savedAt = 0; await A.signOut(cloud.auth); $('#acctDlg').close(); flash('已登出'); if (tab === 'home') renderHome(); }
});
async function handleEmailLink() {
  const A = cloud.A; if (!A.isSignInWithEmailLink(cloud.auth, location.href)) return;
  let email = ''; try { email = localStorage.getItem('zhugao.emailForSignIn') || ''; } catch (e) { /* ignore */ }
  if (!email) email = prompt('請輸入你用來登入的 Email') || ''; if (!email) return;
  const keep = new URLSearchParams(location.search).get('p');
  try {
    const cred = A.EmailAuthProvider.credentialWithLink(email, location.href);
    if (cloud.user?.isAnonymous) { try { await A.linkWithCredential(cloud.user, cred); } catch (er) { if (/already-in-use/.test(er.code || '')) await A.signInWithEmailLink(cloud.auth, email, location.href); else throw er; } }
    else await A.signInWithEmailLink(cloud.auth, email, location.href);
    localStorage.removeItem('zhugao.emailForSignIn'); await afterSignIn();
  } catch (er) { console.error(er); alert('這個登入連結已失效或已使用過，請重新寄送一次。'); }
  history.replaceState(null, '', location.pathname + (keep ? `?p=${keep}` : ''));
}

/* projects saved to the account: users/{uid}/projects holds every personal project, users/{uid}/shared lists the shared ones you joined */
// base[lid] is the edit time this device and the account last agreed on, so an edit made on another device in between is noticed
let BASE = {}; try { BASE = JSON.parse(localStorage.getItem('zhugao.base') || '{}'); } catch (e) { /* ignore */ }
function setBase(lid, at) { BASE[lid] = at; try { localStorage.setItem('zhugao.base', JSON.stringify(BASE)); } catch (e) { /* ignore */ } }
const within = (p, ms = 20000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const bk = { list: null, shared: null, at: {}, timer: null, run: 0, err: false, big: new Set(), imgs: new Set() };
async function fetchBackups() {
  if (!realUser()) { bk.list = null; bk.shared = null; updLoc(); return; }
  const { collection, getDocs } = cloud.mod, me = cloud.user.uid;
  try { const s = await getDocs(collection(cloud.fs, 'users', me, 'projects')); bk.list = s.docs.map(d => ({ lid: d.id, ...d.data() })); bk.at = Object.fromEntries(bk.list.map(x => [x.lid, x.at || 0])); bk.err = false; }
  catch (e) { console.error(e); bk.err = true; }
  try { const s = await getDocs(collection(cloud.fs, 'users', me, 'shared')); bk.shared = s.docs.map(d => d.data()).sort((a, b) => (b.at || 0) - (a.at || 0)); } catch (e) { bk.shared = null; }
  updLoc(); if (tab === 'home') renderHome();
}
function scheduleBackup() { if (!realUser() || cloud.pid) return; clearTimeout(bk.timer); bk.timer = setTimeout(() => { bk.timer = null; backupAll(); }, 1500); }
async function backupAll(manual) {
  if (!realUser()) return 0; clearTimeout(bk.timer); bk.timer = null;
  const { doc, setDoc } = cloud.mod, me = cloud.user.uid; let n = 0, failed = false;
  const entries = [];
  if (!cloud.pid && P.edited) { P.lid = P.lid || uid(); entries.push({ lid: P.lid, name: P.name, code: P.code, at: P.at || Date.now(), sheets: P.sheets.length, data: JSON.stringify(P), vers: JSON.stringify(VERS) }); }
  entries.push(...libRead());
  if (!navigator.onLine) { updLoc(); return 0; }
  bk.run++; updLoc(); const kept = [];
  try {
    for (const e of entries) {
      const plan = syncPlan(e.at || 0, bk.at[e.lid], BASE[e.lid]); if (plan === 'same') { if (BASE[e.lid] !== e.at) setBase(e.lid, e.at); continue; } if (plan === 'pull') continue;
      if ((e.data || '').length + (e.vers || '').length > 950000) { if (!bk.big.has(e.lid)) flash(`「${e.name}」太大，無法存到帳號，請改用「儲存專案檔」備份`); bk.big.add(e.lid); continue; }
      bk.big.delete(e.lid);
      try {
        // photos first: the project counts as saved only once everything it shows is in the account
        for (const id of refImgs(toProject(JSON.parse(e.data)))) {
          if (bk.imgs.has(id)) continue; const d = await imgData(id); if (!d) continue;
          if (d.length >= 1040000) { flash(`「${e.name}」有一張圖片太大，只存在這台裝置`); bk.imgs.add(id); continue; }
          await within(setDoc(doc(cloud.fs, 'users', me, 'images', id), { d })); bk.imgs.add(id);
        }
        const row = { lid: e.lid, name: e.name, code: e.code, at: e.at || Date.now(), sheets: e.sheets || 1, data: e.data, vers: e.vers || '[]', updatedAt: Date.now() };
        const ref = doc(cloud.fs, 'users', me, 'projects', e.lid);
        const other = await within(cloud.mod.runTransaction(cloud.fs, async tx => {
          const cur = await tx.get(ref), r = cur.exists() ? cur.data() : null; let copy = null;
          if (r && syncPlan(row.at, r.at || 0, BASE[e.lid]) === 'conflict') {
            // both sides changed: keep the other device's version next to this one instead of replacing it
            const lid = `${e.lid}-${(r.at || 0).toString(36)}`, d = new Date(r.at || Date.now()), name = `${r.name}（另一台裝置 ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}）`;
            let data = r.data; try { data = JSON.stringify({ ...JSON.parse(r.data), lid, name }); } catch (er) { /* keep as is */ }
            copy = { ...r, lid, name, data }; tx.set(doc(cloud.fs, 'users', me, 'projects', lid), copy);
          }
          tx.set(ref, row); return copy;
        }));
        bk.at[e.lid] = row.at; setBase(e.lid, row.at); n++;
        if (other) { kept.push(other); bk.at[other.lid] = other.at; setBase(other.lid, other.at); }
        if (bk.list) bk.list = [...bk.list.filter(x => x.lid !== e.lid && x.lid !== other?.lid), row, ...(other ? [other] : [])];
      } catch (er) { console.error(er); failed = true; }
    }
  } finally { bk.run--; }
  bk.err = failed; bk.savedAt = Date.now(); clearTimeout(bk.retry); if (failed) bk.retry = setTimeout(() => backupAll(), 15000); updLoc(); if (n && tab === 'home') renderHome();
  if (kept.length) flash(`「${kept[0].name}」已另存一份，兩台裝置的修改都保留在首頁`);
  else if (manual) flash(failed ? '有專案沒有存到帳號，請確認網路連線後再試一次' : n ? `已把 ${n} 個專案存到帳號` : '所有專案都已存在帳號裡');
  return n;
}
async function openCloudProject(lid) {
  const o = (bk.list || []).find(x => x.lid === lid); if (!o || !archiveCurrent()) return;
  let pj, vers; try { pj = toProject(JSON.parse(o.data)); vers = JSON.parse(o.vers || '[]'); } catch (e) { alert('帳號裡這個專案的資料損毀，無法開啟。'); return; }
  for (const id of refImgs(pj)) if (!IMGS[id]) { try { const s = await cloud.mod.getDoc(cloud.mod.doc(cloud.fs, 'users', cloud.user.uid, 'images', id)); if (s.exists()) IMGS[id] = s.data().d; } catch (e) { /* ignore */ } }
  // the account copy replaces any older copy kept on this device
  saveImgs(); pj.edited = true; pj.lid = lid; pj.at = o.at; setBase(lid, o.at); useProject(pj, vers); enterEditor();
}
function rememberShared() {
  if (!realUser() || !cloud.pid) return;
  const row = { pid: cloud.pid, name: P.name, role: cloud.role || 'viewer', at: Date.now() };
  bk.shared = [row, ...(bk.shared || []).filter(x => x.pid !== row.pid)];
  cloud.mod.setDoc(cloud.mod.doc(cloud.fs, 'users', cloud.user.uid, 'shared', cloud.pid), row).catch(() => {});
}

/* where this project is saved: the chip under the project name and its dialog */
function locInfo() {
  if (cloud.pid) {
    const [d, t] = cloud.error ? ['off', '同步失敗'] : !navigator.onLine ? ['off', '離線中，連線後同步'] : !cloud.ready || cloud.flushTimer || cloud.pendingRemote || cloud.rootPend || cloud.sheetPend ? ['busy', '同步中…'] : ['ok', '已同步到雲端'];
    return { k: 'shared', d, t: `共用專案・${t}`, s: d === 'ok' ? '共用已同步' : d === 'busy' ? '同步中' : '未同步' };
  }
  if (!P.edited) return { k: 'none', d: 'dev', t: '尚未修改，還沒儲存', s: '未儲存' };
  if (twin) return { k: 'twin', d: 'off', t: '另一個分頁有較新的內容，這裡已暫停儲存', s: '暫停儲存' };
  if (!cloud.authKnown) return { k: 'wait', d: 'busy', t: '確認儲存位置…', s: '確認中' };
  if (!realUser()) return { k: 'device', d: 'dev', t: '只存在這台裝置', s: '僅此裝置' };
  if (saveBad && !realUser()) return { k: 'full', d: 'off', t: '這台裝置存不下，請下載專案檔', s: '未儲存' };
  if (bk.big.has(P.lid)) return { k: 'big', d: 'off', t: '專案太大，只存在這台裝置', s: '僅此裝置' };
  if (!navigator.onLine) return { k: 'offline', d: 'off', t: '離線中，連線後存到帳號', s: '離線中' };
  if (BASE[P.lid] === P.at && (bk.at[P.lid] || 0) > P.at) return { k: 'newer', d: 'off', t: '帳號裡有較新的版本，請回首頁開啟', s: '有新版本' };
  if (bk.run || BASE[P.lid] !== P.at) return { k: 'saving', d: 'busy', t: bk.err ? '無法存到帳號，重試中…' : '正在存到帳號…', s: '儲存中' };
  return { k: 'acct', d: 'ok', t: `已存到帳號・${ago(P.at) || '剛剛'}`, s: '已存帳號' };
}
function updLoc() {
  const b = $('#locBtn'); if (!b || !P) return; const i = locInfo();
  $('#locDot').className = 'sdot ' + i.d; $('#locTxt').textContent = i.t; $('#locShort').textContent = i.s; b.title = `儲存位置：${i.t}`; b.setAttribute('aria-label', b.title);
  if ($('#locDlg').open) renderLoc();
}
setInterval(updLoc, 30000);
function renderLoc() {
  const i = locInfo(), u = cloud.user, who = realUser() ? esc(u.email || u.displayName || '你的帳號') : '';
  const row = (on, dot, title, text, btns = '') => `<div class="locrow ${on ? '' : 'off'}"><i class="sdot ${dot}"></i><b>${title}</b><span>${text}</span>${btns ? `<div class="row-btns">${btns}</div>` : ''}</div>`;
  let rows;
  if (cloud.pid) {
    const n = (cloud.members || []).length;
    rows = row(true, i.d, '雲端共用專案', `存在築稿的雲端，${n ? `${n} 位成員` : '所有成員'}即時看到同一份。你的權限是「${esc(ROLE_NAME[cloud.role] || '檢視')}」。${realUser() ? `已記在 ${who} 的帳號，換裝置登入也找得到。` : ''}`, `<button class="btn" data-loc="share">成員與權限</button>`)
      + row(true, 'dev', '這台裝置', '離線時的修改會先暫存在瀏覽器，恢復連線後自動同步。');
  } else {
    const dev = twin ? row(false, 'off', '這台裝置的瀏覽器', '這個專案也在另一個分頁開著，而且那邊存了較新的內容。為了不互相蓋掉，這個分頁已暫停儲存。', '<button class="btn btn-primary" data-loc="twinload">載入較新的內容</button><button class="btn" data-loc="twincopy">把這裡另存成副本</button>')
      : saveBad ? row(false, 'off', '這台裝置的瀏覽器', '瀏覽器的儲存空間不足，最近的修改沒有存下來。請先下載專案檔，再到首頁刪除不需要的專案。', '<button class="btn btn-primary" data-loc="file">下載專案檔</button>')
      : row(P.edited, P.edited ? 'ok' : 'dev', '這台裝置的瀏覽器', P.edited ? '每次修改都會自動存在這台裝置，不需要按儲存。清除瀏覽資料或換裝置就看不到。' : '這個專案還沒有修改，開始編輯後就會自動儲存。');
    const acct = !realUser()
      ? row(false, 'dev', '你的帳號', '還沒登入。登入後專案會自動存到你的帳號，在其他手機、平板或電腦登入就能接著做。', `<button class="btn btn-primary" data-loc="login">登入並存到帳號</button>`)
      : row(i.k === 'acct', i.d, `你的帳號（${who}）`, i.k === 'acct' ? `已存到帳號，最後修改於 ${ago(P.at) || '剛剛'}。用同一個帳號登入其他裝置，在首頁「我的專案」就會看到。` : i.k === 'big' ? '這個專案超過帳號的單一專案容量（約 1 MB），通常是匯入的照片太大。請改用專案檔備份。' : i.k === 'offline' ? '目前離線，修改先存在這台裝置，恢復連線後會自動存到帳號。' : i.k === 'none' ? '開始編輯後就會自動存到帳號。' : '正在把最新的修改存到帳號。', i.k === 'acct' || i.k === 'none' ? '' : `<button class="btn" data-loc="sync">立即存到帳號</button>`);
    rows = dev + acct;
  }
  $('#locBody').innerHTML = `<div class="dlg-in"><h2>這個專案存在哪裡</h2><p class="note">${esc(P.name)}・${esc(P.code)}</p><div class="locs">${rows}</div>
    <p class="note sm">也可以下載專案檔自己保存，之後用「匯入」開啟。</p>
    <div class="row-btns"><button class="btn" data-loc="file">下載專案檔</button><button class="btn" data-loc="close">關閉</button></div></div>`;
}
$('#locBtn').onclick = () => { renderLoc(); $('#locDlg').showModal(); };
$('#locDlg').addEventListener('click', async e => {
  if (e.target === $('#locDlg')) { $('#locDlg').close(); return; }
  const b = e.target.closest('[data-loc]'); if (!b) return; const k = b.dataset.loc;
  if (k === 'close') $('#locDlg').close();
  if (k === 'twinload') { const r = twin; $('#locDlg').close(); useProject(toProject(JSON.parse(r.data)), JSON.parse(r.vers || '[]')); changed(); fit(); flash('已載入較新的內容'); }
  if (k === 'twincopy') { $('#locDlg').close(); twin = null; commit(); P.lid = uid(); P.name += '（副本）'; changed(); flash('已另存成副本，接下來的修改都存在副本裡'); }
  if (k === 'login') { $('#locDlg').close(); openAcct('登入後，這台裝置上的專案會自動存到你的帳號，換手機或電腦也能接著做。'); }
  if (k === 'sync') { b.disabled = true; await backupAll(true); renderLoc(); }
  if (k === 'file') { $('#locDlg').close(); $('[data-exp="json"]').click(); }
  if (k === 'share') { $('#locDlg').close(); openShare(); }
});
async function deleteBackup(lid) { if (!realUser()) return; try { await cloud.mod.deleteDoc(cloud.mod.doc(cloud.fs, 'users', cloud.user.uid, 'projects', lid)); } catch (e) { /* ignore */ } bk.list = (bk.list || []).filter(x => x.lid !== lid); delete bk.at[lid]; }

/* sharing (replaces the link-only version) */
async function connect(pid, token) {
  await fbInit(); const u = await cloud.authReady;
  if (!u) { noAccess('無法登入雲端', '請確認網路連線後重新整理頁面。'); return; }
  const { doc, getDoc, setDoc, collection, onSnapshot } = cloud.mod, fs = cloud.fs, mref = doc(fs, 'projects', pid, 'members', u.uid);
  let isMem = false; try { isMem = (await getDoc(mref)).exists(); } catch (e) { isMem = false; }
  if (!isMem) {
    let inv = null; if (token) { try { const s = await getDoc(doc(fs, 'projects', pid, 'invites', token)); inv = s.exists() ? s.data() : null; } catch (e) { inv = null; } }
    if (!inv || inv.revoked) { noAccess(token ? '這個共用連結已停用' : '你還不是這個專案的成員', token ? '請向專案擁有者索取新的連結。' : '請向專案擁有者索取邀請連結。'); return; }
    try { await setDoc(mref, { role: inv.role, name: meName(), token, joinedAt: Date.now() }); } catch (e) { noAccess('無法加入這個專案', '連結可能已停用，請向專案擁有者索取新的連結。'); return; }
  }
  if (token) history.replaceState(null, '', `?p=${pid}`);
  cloud.pid = pid; cloud.ready = false; cloud.rootDoc = cloud.sheetDocs = null; cloud.error = false; cloud.role = null; cloud.members = []; cloud.invites = [];
  const err = e => { console.error(e); if (!cloud.pid) return; const gone = e && e.code === 'permission-denied'; cloud.unsub.forEach(f => f()); cloud.unsub = []; noAccess(gone ? '你已不在這個專案中' : '無法連線到雲端專案', gone ? '專案擁有者可能已移除你的權限或停用了連結。' : '請確認網路連線後重新整理頁面。'); };
  cloud.unsub.push(onSnapshot(collection(fs, 'projects', pid, 'members'), s => {
    cloud.members = s.docs.map(d => ({ uid: d.id, ...d.data() }));
    const mine = cloud.members.find(m => m.uid === u.uid); if (!mine) { err({ code: 'permission-denied' }); return; }
    const was = cloud.role; cloud.role = mine.role;
    if (was !== cloud.role) { setRoleUI(); if (was) flash(`你的權限已變更為「${ROLE_NAME[cloud.role]}」`); }
    if (cloud.role === 'owner' && !cloud.invUnsub) { cloud.invUnsub = onSnapshot(collection(fs, 'projects', pid, 'invites'), s2 => { cloud.invites = s2.docs.map(d => ({ token: d.id, ...d.data() })); if ($('#shareDlg').open) renderShare(); }); cloud.unsub.push(() => { cloud.invUnsub?.(); cloud.invUnsub = null; }); }
    if ($('#shareDlg').open) renderShare();
  }, err));
  cloud.unsub.push(onSnapshot(doc(fs, 'projects', pid), { includeMetadataChanges: true }, s => {
    if (!s.exists()) { if (!s.metadata.fromCache) noAccess('找不到這個共用專案', '連結可能不完整，請對方重新傳送。'); return; }
    cloud.rootDoc = s.data(); cloud.rootPend = s.metadata.hasPendingWrites; onRemote();
  }, err));
  cloud.unsub.push(onSnapshot(collection(fs, 'projects', pid, 'sheets'), { includeMetadataChanges: true }, s => { cloud.sheetDocs = s.docs.map(d => ({ id: d.id, ...d.data() })); cloud.sheetPend = s.metadata.hasPendingWrites; onRemote(); }, err));
  cloud.unsub.push(onSnapshot(collection(fs, 'projects', pid, 'versions'), s => {
    VERS = s.docs.map(d => d.data()).sort((p, q) => (p.ts ?? 0) - (q.ts ?? 0)).map(v => { try { return { code: v.code, date: v.date, note: v.note, data: JSON.parse(v.data) }; } catch (e) { return null; } }).filter(Boolean);
    flatCache = { ref: null, val: null }; if (cloud.ready) changed({ remote: true });
  }, () => {}));
  cloud.unsub.push(onSnapshot(collection(fs, 'projects', pid, 'presence'), s => { cloud.peers = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.id !== u.uid); renderPeers(); draw(); }, () => {}));
  clearInterval(cloud.hb); cloud.hb = setInterval(() => { presencePing(true); renderPeers(); }, 25000);
  setTimeout(() => presencePing(true), 1500); setCloudStatus();
}
async function createShare() {
  await fbInit(); await cloud.authReady;
  if (!realUser()) { cloud.afterLogin = 'share'; $('#shareDlg').close(); openAcct('建立共用連結前請先登入，這樣你才能在其他裝置管理成員和權限。'); return; }
  const btn = $('[data-sh="create"]'); if (btn) { btn.disabled = true; btn.textContent = '建立中…'; }
  try {
    const { doc, writeBatch, serverTimestamp } = cloud.mod, fs = cloud.fs, pid = randId(24), b = writeBatch(fs), me = cloud.user.uid;
    b.set(doc(fs, 'projects', pid), { name: P.name, code: P.code, prices: JSON.stringify(P.prices ?? null), mats: JSON.stringify(P.mats ?? null), pm: JSON.stringify(P.pm ?? null), deal: JSON.stringify(P.deal ?? null), feePct: P.feePct ?? null, tax: P.tax ?? null, sheetOrder: P.sheets.map(s => s.id), ownerUid: me, ownerName: meName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(), lastEdit: { by: meName(), color: cloud.me.color, cid: cloud.me.id, what: '建立了共用專案', at: Date.now() } });
    b.set(doc(fs, 'projects', pid, 'members', me), { role: 'owner', name: meName(), email: cloud.user.email || '', joinedAt: Date.now() });
    b.set(doc(fs, 'projects', pid, 'invites', randId(20)), { role: 'editor', revoked: false, createdAt: Date.now(), by: me });
    for (const sh of P.sheets) b.set(doc(fs, 'projects', pid, 'sheets', sh.id), encSheet(sh));
    VERS.forEach((v, i) => b.set(doc(fs, 'projects', pid, 'versions', 'v' + i + uid()), { code: v.code, date: v.date, note: v.note || '', data: JSON.stringify(v.data), ts: i }));
    await b.commit();
    history.replaceState(null, '', '?p=' + pid); rememberRecent(pid, P.name);
    await connect(pid); const wait = setInterval(() => { if (cloud.ready) { clearInterval(wait); uploadImgs(); renderShare(); } }, 200);
  } catch (e) { console.error(e); alert('無法建立雲端共用，請確認網路連線後再試一次。'); if (btn) { btn.disabled = false; btn.textContent = '開啟雲端同步並建立連結'; } }
}
function leaveCloud() {
  flushNow(); cloud.unsub.forEach(u => u()); cloud.unsub = []; clearInterval(cloud.hb);
  if (cloud.fs && cloud.pid && cloud.user) cloud.mod.deleteDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'presence', cloud.user.uid)).catch(() => {});
  Object.assign(cloud, { pid: null, ready: false, synced: null, rootDoc: null, sheetDocs: null, peers: [], ops: [], pendingRemote: false, error: false, role: null, members: [], invites: [] });
  history.replaceState(null, '', location.pathname); load(); hist.length = 0; fut.length = 0; sel = null; msel = [];
  setRoleUI(); dirty3d = true; changed(); V.userMoved = false; fit(); renderPeers(); setCloudStatus();
}
const isOnline = m => m.uid === cloud.user?.uid || cloud.peers.some(p => p.id === m.uid && Date.now() - (p.at || 0) < 75000);
function membersHtml(owner) {
  return (cloud.members || []).slice().sort((a, b) => (a.role === 'owner' ? -1 : 0) - (b.role === 'owner' ? -1 : 0)).map(m => `<div class="person"><i class="av" style="background:${m.role === 'owner' ? COL.forest : PEER_COLORS[parseInt(m.uid.slice(0, 4), 36) % PEER_COLORS.length]}">${esc((m.name || '?').slice(0, 1))}</i><div><b>${esc(m.name || '未命名')}${m.uid === cloud.user?.uid ? '（你）' : ''}</b><span class="sub">${isOnline(m) ? '在線上' : '離線'}</span></div>
    ${owner && m.role !== 'owner' ? `<select data-role-of="${m.uid}" aria-label="${esc(m.name)} 的權限">${['editor', 'commenter', 'viewer'].map(r => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${ROLE_NAME[r]}</option>`).join('')}</select><button class="icon-btn" data-sh="kick" data-uid="${m.uid}" aria-label="移除 ${esc(m.name)}">${IC.close}</button>` : `<span class="badge">${ROLE_NAME[m.role] || ''}</span>`}</div>`).join('');
}
function renderShare(kind) {
  const me = cloud.me, colors = PEER_COLORS.map(c => `<button data-color="${c}" aria-pressed="${me.color === c}" style="background:${c}" aria-label="代表顏色"></button>`).join('');
  const nameF = `<div class="f"><label for="meName">你的名字（協作者會看到）</label><input id="meName" value="${esc(me.name)}" placeholder="例如：小美、陳設計師" maxlength="16" autocomplete="nickname"></div><div class="colors" role="group" aria-label="代表顏色">${colors}</div>`;
  let recent = []; try { recent = JSON.parse(localStorage.getItem('zhugao.recent') || '[]'); } catch (e) { /* ignore */ }
  let body;
  if (kind === 'join') body = `<h2>加入「${esc(P.name)}」</h2><p>你被邀請以「${esc(ROLE_NAME[cloud.role] || '協作者')}」的身分加入這個專案。輸入名字後，大家就知道是誰在看、在留言。</p>${nameF}<div class="row-btns"><button class="btn btn-primary" data-sh="join">開始</button></div>`;
  else if (!cloud.pid) body = `<h2>邀請家人或設計師一起編輯</h2><p>開啟雲端同步後，這個專案會存到雲端。你可以分別建立「可編輯」「只能留言」「只能檢視」的邀請連結，隨時調整或停用。</p>${realUser() ? '' : '<p class="note">需要先登入，才能管理成員與權限。</p>'}${nameF}<div class="row-btns"><button class="btn btn-primary" data-sh="create">${realUser() ? '開啟雲端同步' : '登入並開啟雲端同步'}</button><button class="btn" data-sh="close">取消</button></div>${recent.length ? `<h3>最近開啟的共用專案</h3><div class="recent">${recent.map(r => `<a href="?p=${esc(r.pid)}">${esc(r.name || '未命名專案')}</a>`).join('')}</div>` : ''}`;
  else {
    const owner = cloud.role === 'owner';
    const inv = owner ? ['editor', 'commenter', 'viewer'].map(r => { const i = (cloud.invites || []).find(x => x.role === r && !x.revoked); return `<div class="invite"><div class="inv-h"><b>${ROLE_NAME[r]}</b><span>${ROLE_DESC[r]}</span></div>${i ? `<div class="linkrow"><input readonly value="${esc(inviteUrl(i.token))}" aria-label="${ROLE_NAME[r]}邀請連結"><button class="btn btn-primary" data-sh="copy" data-token="${i.token}">複製</button><button class="btn" data-sh="revoke" data-token="${i.token}">停用</button></div>` : `<button class="btn" data-sh="mkinv" data-role="${r}">建立連結</button>`}</div>`; }).join('') : '';
    body = `<h2>${owner ? '共用與權限' : '共用專案'}：${esc(P.name)}</h2>
      ${owner ? `<p>依照對象傳送不同的連結。停用連結後，透過它加入的人也會一併失去權限。</p>${inv}` : `<p>你目前的權限是「${esc(ROLE_NAME[cloud.role] || '')}」。要邀請其他人，請聯絡專案擁有者 ${esc(cloud.rootDoc?.ownerName || '')}。</p>`}
      <h3>成員</h3><div id="peopleList">${membersHtml(owner)}</div>${nameF}
      <div class="row-btns"><button class="btn" data-sh="save">儲存名字</button>${owner ? '<button class="btn" data-sh="leave">回到我的本機專案</button>' : '<button class="btn" data-sh="quit">離開這個專案</button>'}<button class="btn" data-sh="close">關閉</button></div>`;
  }
  $('#shareBody').innerHTML = `<div class="dlg-in">${body}</div>`;
}
$('#shareDlg').addEventListener('change', async e => {
  const s = e.target.closest('[data-role-of]'); if (!s) return;
  try { await cloud.mod.updateDoc(cloud.mod.doc(cloud.fs, 'projects', cloud.pid, 'members', s.dataset.roleOf), { role: s.value }); flash('已更新權限'); } catch (er) { flash('無法更新權限'); }
});
$('#shareDlg').addEventListener('click', async e => {
  if (e.target === $('#shareDlg')) { $('#shareDlg').close(); return; }
  const c = e.target.closest('[data-color]'); if (c) { cloud.me.color = c.dataset.color; $$('#shareDlg [data-color]').forEach(b => b.setAttribute('aria-pressed', b === c)); return; }
  const b = e.target.closest('[data-sh]'); if (!b) return; const k = b.dataset.sh, F = cloud.mod;
  if (k === 'close') $('#shareDlg').close();
  if (k === 'create') { saveMe(); await createShare(); }
  if (k === 'join' || k === 'save') { saveMe(); if (k === 'join') $('#shareDlg').close(); else { renderShare(); flash('已更新名字'); } }
  if (k === 'copy') { const u = inviteUrl(b.dataset.token); try { await navigator.clipboard.writeText(u); } catch (er) { const inp = b.parentElement.querySelector('input'); inp.select(); document.execCommand('copy'); } b.textContent = '已複製'; setTimeout(() => { b.textContent = '複製'; }, 1600); }
  if (k === 'mkinv') { b.disabled = true; try { await F.setDoc(F.doc(cloud.fs, 'projects', cloud.pid, 'invites', randId(20)), { role: b.dataset.role, revoked: false, createdAt: Date.now(), by: cloud.user.uid }); } catch (er) { flash('無法建立連結'); b.disabled = false; } }
  if (k === 'revoke') {
    if (!confirm('停用這個連結？透過它加入的人也會失去權限。')) return;
    try { await F.updateDoc(F.doc(cloud.fs, 'projects', cloud.pid, 'invites', b.dataset.token), { revoked: true }); for (const m of cloud.members.filter(x => x.token === b.dataset.token && x.role !== 'owner')) await F.deleteDoc(F.doc(cloud.fs, 'projects', cloud.pid, 'members', m.uid)); flash('已停用連結'); } catch (er) { flash('無法停用連結'); }
  }
  if (k === 'kick') { const m = cloud.members.find(x => x.uid === b.dataset.uid); if (!m || !confirm(`移除「${m.name || '這位成員'}」？對方將無法再開啟這個專案。`)) return; try { await F.deleteDoc(F.doc(cloud.fs, 'projects', cloud.pid, 'members', m.uid)); } catch (er) { flash('無法移除成員'); } }
  if (k === 'leave') { $('#shareDlg').close(); leaveCloud(); }
  if (k === 'quit') { if (!confirm('離開這個專案？之後需要擁有者重新邀請才能再加入。')) return; $('#shareDlg').close(); const pid = cloud.pid, me = cloud.user.uid; leaveCloud(); try { await F.deleteDoc(F.doc(cloud.fs, 'projects', pid, 'members', me)); } catch (er) { /* ignore */ } }
});

/* ============ wiring ============ */
$('#rail').addEventListener('click', e => { if (e.target.closest('#moreTool')) { setMore($('#toolMore').hidden); return; } const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
$('#toolMore').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
document.addEventListener('pointerdown', e => { if (!$('#toolMore').hidden && !e.target.closest('#toolMore, #moreTool')) setMore(false); });
// focus mode hides the header and sheet bar so a phone or iPad gets the whole screen for drawing
function setFocus(on) { if (document.body.classList.contains('focus') === on) return; document.body.classList.toggle('focus', on); $('#focusBtn').setAttribute('aria-pressed', on); requestAnimationFrame(resizePlan); if (on) showHint('專注模式：只留下圖面與工具，點左上角的按鈕離開'); }
$('#focusBtn').onclick = () => setFocus(!document.body.classList.contains('focus'));
$('#focusBar').addEventListener('click', e => { const b = e.target.closest('[data-focus]'); if (!b) return; const k = b.dataset.focus; if (k === 'exit') setFocus(false); if (k === 'undo') undo(); if (k === 'redo') redo(); });
$('#opts').addEventListener('click', e => {
  const b = e.target.closest('[data-o]'); if (!b) return;
  if (b.dataset.o === 'finish') { finishDraft(); return; }
  if (b.dataset.o === 'lib') { setLib(!$('#lib').classList.contains('open')); return; }
  if (b.dataset.o === 'calibApply') { applyCalib(); return; }
  if (b.dataset.o === 'calibRedo') { draft = null; renderOpts(); draw(); return; }
  if (b.dataset.o === 'toSelect') { setTool('select'); return; }
  const k = b.dataset.o, v = b.dataset.v; opt[k] = isNaN(+v) ? v : +v; renderOpts();
});
$('#opts').addEventListener('keydown', e => { if (e.target.id === 'calibIn' && e.key === 'Enter') applyCalib(); if (e.key === 'Escape') setTool('select'); e.stopPropagation(); });
$('#lib').addEventListener('click', e => {
  if (e.target.closest('[data-o="closeLib"]')) { setLib(false); return; }
  const b = e.target.closest('[data-furn]'); if (!b) return; opt.furn = b.dataset.furn;
  $$('#lib [data-furn]').forEach(x => x.setAttribute('aria-pressed', x === b));
  if (isMobile()) setLib(false); else renderOpts();
  showHint(`點擊圖面放置${LIB[opt.furn].name}`);
});
$$('[data-layer]').forEach(c => c.addEventListener('change', () => { L[c.dataset.layer] = c.checked; $('#luxLegend').hidden = !L.lux; draw(); }));
$('#zoomIn').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); };
$('#zoomOut').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(.8, r.width / 2, r.height / 2); };
$('#fitBtn').onclick = fit; $('#dlPlan').onclick = exportPlan;
$('#splitBtn').onclick = () => { lastWorkMode = mode === 'split' ? 'plan' : 'split'; setMode(lastWorkMode); setTimeout(fit, 60); };
$('#inspBtn').onclick = () => setSheet(!$('#insp').classList.contains('open'));
$('#viewsBtn').onclick = () => { renderInspector(); setSheet(true); };
function setPanel(on) {
  $('#work').classList.toggle('no-insp', !on); $$('[data-panel]').forEach(b => b.setAttribute('aria-pressed', on));
  try { localStorage.setItem('zhugao.panel', on ? '1' : '0'); } catch (e) { /* ignore */ }
  requestAnimationFrame(() => { resizePlan(); size3d(); });
}
$$('[data-panel]').forEach(b => b.addEventListener('click', () => floatInsp() ? setSheet(!$('#insp').classList.contains('open')) : setPanel($('#work').classList.contains('no-insp'))));
$('#layersBtn').onclick = e => { e.stopPropagation(); const o = $('#layers').classList.toggle('open'); $('#layersBtn').setAttribute('aria-expanded', o); };
document.addEventListener('click', e => { if (!e.target.closest('#layers,#layersBtn')) closeLayers(); if (!e.target.closest('#sheetMenu,#sheetBtn')) closeSheetMenu(); if (!e.target.closest('#bgPop,#bgBtn')) closeBgPop(); });
function renderSheetMenu() {
  $('#sheetMenu').innerHTML = `<div class="sm-cap">這個專案的圖面（${P.sheets.length} 張）</div>` +
    P.sheets.map(x => `<button class="sm-row" data-sheet="${x.id}" aria-current="${x.id === S.id}" role="menuitem"><b>${esc(x.no)}</b><span>${esc(x.title)}<small>${x.rooms.length} 個空間，${x.items.length} 件家具，${x.mep.length} 處點位</small></span></button>`).join('') +
    `<hr><div class="sm-cap">新增圖面</div>
    <button data-newsheet="shell" role="menuitem">沿用目前牆體<small>複製牆面、門窗與空間，適合畫水電或天花圖</small></button>
    <button data-newsheet="full" role="menuitem">複製目前圖面<small>整張複製，適合比較不同配置方案</small></button>
    <button data-newsheet="floor" role="menuitem">新增上一層樓<small>沿用外牆與窗戶，設定樓層高度，3D 可以疊起來看</small></button>
    <button data-newsheet="blank" role="menuitem">空白圖面<small>從零開始</small></button>
    <button data-scanimport role="menuitem">匯入 iPhone 掃描<small>用築稿掃描 App 掃好的房間建立新圖面</small></button>
    <hr><button data-sheetact="rename" role="menuitem">重新命名目前圖面</button>
    <button data-sheetact="delete" class="danger" role="menuitem" ${P.sheets.length < 2 ? 'disabled' : ''}>刪除目前圖面${P.sheets.length < 2 ? '<small>專案至少要保留一張圖面</small>' : ''}</button>`;
}
function closeSheetMenu() { $('#sheetMenu').classList.remove('open'); $('#sheetBtn').setAttribute('aria-expanded', 'false'); }
$('#sheetBtn').onclick = e => { e.stopPropagation(); const m = $('#sheetMenu'); if (m.classList.contains('open')) return closeSheetMenu(); renderSheetMenu(); m.classList.add('open'); $('#sheetBtn').setAttribute('aria-expanded', 'true'); };
function switchSheet(id) {
  if (id === S.id) { closeSheetMenu(); return; }
  if (editing) commitText(); if (draft) finishDraft();
  P.active = id; bindSheet(); updFloorsChk(); if (/天花/.test(S.title)) { L.ceil = true; const cb = $('[data-layer="ceil"]'); if (cb) cb.checked = true; } sel = null; T.vi = -1; dirty3d = true; V.userMoved = false; closeElev(); closeBgPop();
  closeSheetMenu(); changed(); fit(); if (T.r && mode !== 'plan') overview(true);
  flash(`正在編輯 ${S.no} ${S.title}`);
}
function addSheet(kind) {
  commit(); if (kind === 'floor' && !S.level) S.level = { name: '1F', z: 0, fh: 3200 };
  const sh = cloneSheet(S, kind); P.sheets.push(sh);
  switchSheet(sh.id); startRename();
}
function startRename() {
  closeSheetMenu(); select(null);
  if (sheetUI()) setSheet(true); else if ($('#work').classList.contains('no-insp')) setPanel(true);
  setTimeout(() => { const t = $('[data-sheetf="title"]'); if (t) { t.focus(); t.select(); } }, 60);
}
$('#sheetMenu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.sheet) switchSheet(b.dataset.sheet);
  else if (b.dataset.newsheet) addSheet(b.dataset.newsheet);
  else if (b.dataset.scanimport != null) { closeSheetMenu(); $('#fileIn').click(); }
  else if (b.dataset.sheetact === 'rename') startRename();
  else if (b.dataset.sheetact === 'delete') {
    if (P.sheets.length < 2 || !confirm(`刪除 ${S.no} ${S.title}？可以用「復原」找回。`)) return;
    commit(); const i = P.sheets.indexOf(S); P.sheets.splice(i, 1); switchSheet(P.sheets[Math.max(0, i - 1)].id);
  }
});
$('#emptyPlan').addEventListener('click', e => {
  const b = e.target.closest('[data-empty]'); if (!b) return;
  if (b.dataset.empty === 'room') setTool('room'); else { commit(); P = sampleProject(); VERS = [makePrev(P)]; bindSheet(); sel = null; changed(); fit(); }
});
const rail = $('#rail');
rail.addEventListener('pointerover', e => { const b = e.target.closest('.tool'); if (b) showTip(b); });
rail.addEventListener('pointerout', hideTip);
rail.addEventListener('focusin', e => { const b = e.target.closest('.tool'); if (b && b.matches(':focus-visible')) showTip(b); });
rail.addEventListener('focusout', hideTip); rail.addEventListener('scroll', hideTip, { passive: true });
if (!document.fullscreenEnabled) $('#fsBtn').hidden = true;
$('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;
$('#penBtn').onclick = () => { penOnly = !penOnly; try { localStorage.setItem('zhugao.penOnly', penOnly ? '1' : '0'); } catch (e) { /* ignore */ } updPenBtn(); showHint(penOnly ? '手指只用來平移與縮放，用筆畫圖' : '手指也可以畫圖'); };
updPenBtn();
$$('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
$$('[data-q]').forEach(b => b.addEventListener('click', () => {
  T.fine = b.dataset.q === 'fine'; $$('[data-q]').forEach(x => x.setAttribute('aria-pressed', x === b)); dirty3d = true;
  if (T.fine) flash('已套用陰影、環境光與色調映射');
}));
$$('[data-light]').forEach(b => b.addEventListener('click', () => setTod(b.dataset.light)));
$('#cutChk').addEventListener('change', e => { T.cut = e.target.checked; dirty3d = true; });
$('#floorsChk').addEventListener('change', e => { T.allFloors = e.target.checked; dirty3d = true; });
$('#prevView').onclick = () => goView(T.vi < 0 ? S.views.length - 1 : T.vi - 1);
$('#nextView').onclick = () => goView(T.vi + 1);
$('#roomChips').addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (!b) return; b.dataset.room ? goRoom(b.dataset.room) : overview(); });
$('#saveView').onclick = () => {
  if (!T.r) return; const p = T.cam.position, t = T.ctl.target;
  const toPlan = v => [Math.round(v.x * 1000 + T.c.x), Math.round(v.z * 1000 + T.c.y), Math.round(v.y * 1000)];
  const name = prompt('為這個視角命名', `視角 ${S.views.length + 1}`); if (name === null) return;
  commit(); S.views.push({ id: uid(), name: name || `視角 ${S.views.length + 1}`, sub: '自訂視角', eye: toPlan(p), look: toPlan(t), night: T.tod === 'night', tod: T.tod });
  T.vi = S.views.length - 1; changed(); setCard(S.views[T.vi].name, '自訂視角'); updCount(); flash('已儲存視角');
};
$('#dlRender').onclick = exportRender;
$('#fsBtn').onclick = () => { const el = $('.v3-pane'); document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.(); };

addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || tab === 'home') return;
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
  if (cloud.pid && readOnly() && !['escape', 'v', 'h', ' ', 'arrowleft', 'arrowright'].includes(k) && !(k === 'c' && canComment())) return;
  if (k === 'alt') altDown = true;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (mod && k === 'a' && tab === 'plan' && mode !== '3d') { e.preventDefault(); setGroup(inRect({ a: { x: -1e9, y: -1e9 }, b: { x: 1e9, y: 1e9 } })); return; }
  if (tab !== 'plan' || mode === '3d') { if (tab === '3d' || mode === '3d') { if (k === 'arrowright') goView(T.vi + 1); if (k === 'arrowleft') goView(T.vi - 1); } return; }
  if (k === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (k === 'escape') { if (linking) { setLinking(null); return; } if (draft) finishDraft(); else if (tool === 'calib' || tool === 'bgmove' || tool === 'cadmove' || tool === 'elev') setTool('select'); else if (elevOpen()) closeElev(); else if ($('#bgPop').classList.contains('open')) closeBgPop(); else if ($('#sheetMenu').classList.contains('open')) closeSheetMenu(); else if ($('#layers').classList.contains('open')) closeLayers(); else if ($('#lib').classList.contains('open')) setLib(false); else select(null); return; }
  if (k === '\\') { setPanel($('#work').classList.contains('no-insp')); return; }
  if (k === 'enter' && draft) { finishDraft(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSel(); return; }
  if (k === 'r' && sel && sel.type === 'items') { rotateSel(e.shiftKey ? -90 : 90); return; }
  if (mod) return;
  const t = TOOLS.find(x => x !== '-' && x[2].toLowerCase() === k); if (t) setTool(t[0]);
  if (sel && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
    const o = selObj(); if (o && o.x != null && sel.type !== 'rooms') { e.preventDefault(); commit(); const s = e.shiftKey ? 500 : GRID; if (k === 'arrowup') o.y -= s; if (k === 'arrowdown') o.y += s; if (k === 'arrowleft') o.x -= s; if (k === 'arrowright') o.x += s; changed(); }
  }
});
addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; setTool(tool); } if (e.key === 'Alt') altDown = false; });

/* ============ error reports ============ */
// Crashes go to the write-only Firestore collection errlogs (no project content, deleted after 30 days); read them with scripts/errors.py.
const APP_VER = '2026.10.23', ERR = { n: 0, seen: new Set(), queue: [] };
function reportError(kind, msg, stack) {
  msg = String(msg || '').slice(0, 300); const key = kind + msg; if (!msg || ERR.n >= 8 || ERR.seen.has(key)) return; ERR.seen.add(key); ERR.n++;
  ERR.queue.push({ kind, msg, stack: String(stack || '').slice(0, 1800), path: location.pathname, ua: navigator.userAgent.slice(0, 200), v: APP_VER, ts: Date.now(), tab: String(tab), mode: String(mode), w: innerWidth, h: innerHeight });
  flushErr();
}
async function flushErr() {
  if (!cloud.fs || !cloud.user || ERR.busy) return; ERR.busy = true;
  const { addDoc, collection, Timestamp } = cloud.mod;
  while (ERR.queue.length) { const r = ERR.queue.shift(); try { await addDoc(collection(cloud.fs, 'errlogs'), { ...r, uid: cloud.user.uid, expireAt: Timestamp.fromMillis(Date.now() + 30 * 864e5) }); } catch (e) { break; } }
  ERR.busy = false;
}
addEventListener('error', e => { if (e.message) reportError('error', e.message, e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}`); });
addEventListener('unhandledrejection', e => { const r = e.reason; reportError('promise', r?.message || String(r), r?.stack); });
{ const ce = console.error.bind(console); console.error = (...a) => { ce(...a); const e = a.find(x => x instanceof Error); reportError('logged', e ? e.message : a.map(String).join(' '), e?.stack); }; }

/* ============ boot ============ */
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
await openDevice(); load(); loadImgs(); buildRail(); buildLib(); renderRoomChips();
{ let pn = '1'; try { pn = localStorage.getItem('zhugao.panel') ?? '1'; } catch (e) { /* ignore */ } if (pn === '0') $('#work').classList.add('no-insp'), $$('[data-panel]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
new ResizeObserver(resizePlan).observe($('#canvasBox'));
setTool('select'); changed(); updCount();
{ const qs = new URLSearchParams(location.search), qp = qs.get('p'); updAccount(); fbInit().then(() => cloud.authReady).then(async u => { if (!u) return; flushErr(); await handleEmailLink(); await fetchBackups(); if (!cloud.pid) backupAll(); }).catch(e => { console.error(e); cloud.authKnown = true; updLoc(); }); if (qp && qp.length >= 20) { $('#cloudOv').hidden = false; connect(qp, qs.get('i')).catch(() => { $('#cloudOv').innerHTML = `<div><b>無法載入雲端元件</b><span>請確認網路連線後重新整理頁面。</span><a class="btn" href="${location.pathname}">回到我的專案</a></div>`; }); } else setTab('home'); }
requestAnimationFrame(() => { resizePlan(); fit(); });
document.fonts?.ready.then(draw);

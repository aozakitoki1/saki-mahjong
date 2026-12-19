import type { AiDifficulty, MeldType, SeatWind } from './types';
import { isSimple, isTerminalOrHonor, type TileInstance } from './tiles';

export interface OpenMeld {
  id: string;
  type: MeldType;
  tiles: TileInstance[];
  /** 从他家鸣来的牌 id（副露展示时横放） */
  calledTileId?: string;
  /** 鸣牌来源相对偏移：1=下家，2=对家，3=上家 */
  fromOffset?: 1 | 2 | 3;
  /** 暗杠为 false（保持门前清），其余吃/碰/大明杠/加杠为 true */
  isOpen: boolean;
}

const KOKUSHI_KINDS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const GREEN_KINDS = new Set<number>([19, 20, 21, 23, 25, 32]);

function isPureTerminal(kind: number): boolean {
  return kind < 27 && (kind % 9 === 0 || kind % 9 === 8);
}

/** 判定是否为九莲宝灯（门清无副露、单花色数牌满足 1112345678999 + 同花色任意 1 张） */
function checkChuurenPoutou(
  counts: number[],
  winKind: number,
  meldsCount: number,
): 'none' | 'normal' | 'pure' {
  if (meldsCount > 0 || winKind >= 27) return 'none';
  const suit = Math.floor(winKind / 9);
  const base = suit * 9;
  // 必须全部牌属于同一数牌花色
  for (let k = 0; k < 34; k++) {
    if (counts[k] > 0 && (k >= 27 || Math.floor(k / 9) !== suit)) return 'none';
  }
  const req = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  for (let i = 0; i < 9; i++) {
    if (counts[base + i] < req[i]) return 'none';
  }
  // 若去掉和牌张后恰好等于 1112345678999，则为纯正九莲宝灯（九面听，双倍役满）
  const pure = req.every((r, i) => counts[base + i] - (base + i === winKind ? 1 : 0) === r);
  return pure ? 'pure' : 'normal';
}

function roundUp10(n: number): number {
  return Math.ceil(n / 10) * 10;
}

/** 精准计算标准四面子一雀头手牌的最高合法符数 */
function computeStandardFu(params: {
  d: HandDecomposition;
  winKind: number;
  isTsumo: boolean;
  isMenzen: boolean;
  isPinfu: boolean;
  seatWindKind: number;
  roundWindKind: number;
}): number {
  const { d, winKind, isTsumo, isMenzen, isPinfu, seatWindKind, roundWindKind } = params;
  if (isPinfu) {
    return isTsumo ? 20 : 30;
  }

  let pairFu = 0;
  if (d.pairKind >= 31) pairFu += 2;
  if (d.pairKind === seatWindKind) pairFu += 2;
  if (d.pairKind === roundWindKind) pairFu += 2;

  const baseFu = 20 + (isMenzen && !isTsumo ? 10 : 0) + (isTsumo ? 2 : 0) + pairFu;

  // 枚举和牌张可能落入的每个槽位（雀头单骑 / 顺子 / 刻子），取合法解释中的最大符数
  const candidateFus: number[] = [];

  const calcMeldFu = (ronOpenIdx: number): number => {
    let sum = 0;
    d.melds.forEach((m, idx) => {
      if (m.type !== 'koutsu') return;
      const yaochu = isTerminalOrHonor(m.kind);
      const treatedClosed = m.isClosed && idx !== ronOpenIdx;
      if (m.isKan) {
        sum += treatedClosed ? (yaochu ? 32 : 16) : yaochu ? 16 : 8;
      } else {
        sum += treatedClosed ? (yaochu ? 8 : 4) : yaochu ? 4 : 2;
      }
    });
    return sum;
  };

  // 1. 单骑听牌（和牌张构成雀头）
  if (d.pairKind === winKind) {
    candidateFus.push(baseFu + calcMeldFu(-1) + 2);
  }

  // 2. 和牌张落入某个暗顺子
  d.melds.forEach((m) => {
    if (m.type !== 'shuntsu' || !m.isClosed) return;
    if (winKind < m.kind || winKind > m.kind + 2) return;
    const num = m.kind % 9;
    const isKanchan = winKind === m.kind + 1;
    const isPenchan =
      (num === 0 && winKind === m.kind + 2) || (num === 6 && winKind === m.kind);
    const waitFu = isKanchan || isPenchan ? 2 : 0;
    candidateFus.push(baseFu + calcMeldFu(-1) + waitFu);
  });

  // 3. 和牌张落入某个暗刻（非杠）
  d.melds.forEach((m, idx) => {
    if (m.type !== 'koutsu' || !m.isClosed || m.isKan) return;
    if (m.kind !== winKind) return;
    candidateFus.push(baseFu + calcMeldFu(isTsumo ? -1 : idx));
  });

  const bestRaw = candidateFus.length > 0 ? Math.max(...candidateFus) : baseFu + calcMeldFu(-1);
  // 副露平和形（除底符 20 外无任何加符）依日麻标准强制进为 30 符
  if (!isMenzen && bestRaw === 20) return 30;
  return roundUp10(bestRaw);
}

function buildYakumanLabel(multiplier: number): string {
  if (multiplier <= 1) return '役满';
  if (multiplier === 2) return '双倍役满';
  if (multiplier === 3) return '三倍役满';
  if (multiplier === 4) return '四倍役满';
  return `${multiplier}倍役满`;
}

function calcBasePointsForRegular(han: number, fu: number): { basePoints: number; tierLabel: string } {
  if (han >= 13) return { basePoints: 8000, tierLabel: '累计役满' };
  if (han >= 11) return { basePoints: 6000, tierLabel: '三倍满' };
  if (han >= 8) return { basePoints: 4000, tierLabel: '倍满' };
  if (han >= 6) return { basePoints: 3000, tierLabel: '跳满' };
  if (han >= 5 || (han === 4 && fu >= 40) || (han === 3 && fu >= 70)) {
    return { basePoints: 2000, tierLabel: '满贯' };
  }
  const raw = fu * Math.pow(2, han + 2);
  if (raw >= 2000) return { basePoints: 2000, tierLabel: '满贯' };
  return { basePoints: raw, tierLabel: `${han} 番 ${fu} 符` };
}

export function tilesToCounts(tiles: TileInstance[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const t of tiles) {
    counts[t.kind]++;
  }
  return counts;
}

/** 校验某单一花色（9 长度数组）能否完全拆为若干面子 */
function canDecomposeSuit(arr: number[], idx = 0): boolean {
  while (idx < 9 && arr[idx] === 0) idx++;
  if (idx === 9) return true;

  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    if (canDecomposeSuit(arr, idx)) {
      arr[idx] += 3;
      return true;
    }
    arr[idx] += 3;
  }

  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    if (canDecomposeSuit(arr, idx)) {
      arr[idx]++;
      arr[idx + 1]++;
      arr[idx + 2]++;
      return true;
    }
    arr[idx]++;
    arr[idx + 1]++;
    arr[idx + 2]++;
  }

  return false;
}

/** 校验任意 3k+2 张暗手牌（2/5/8/11/14 张）能否构成 k 个面子 + 1 雀头 */
export function isStandardWin(counts: number[]): boolean {
  let honorPairKind = -1;
  for (let k = 27; k < 34; k++) {
    const c = counts[k];
    if (c === 1 || c === 4) return false;
    if (c === 2) {
      if (honorPairKind !== -1) return false;
      honorPairKind = k;
    }
  }

  const checkAllSuits = (): boolean => {
    for (let s = 0; s < 3; s++) {
      const slice = counts.slice(s * 9, s * 9 + 9);
      let sum = 0;
      for (const v of slice) sum += v;
      if (sum % 3 !== 0) return false;
      if (!canDecomposeSuit(slice)) return false;
    }
    return true;
  };

  if (honorPairKind !== -1) {
    return checkAllSuits();
  }

  let pairSuit = -1;
  for (let s = 0; s < 3; s++) {
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += counts[s * 9 + i];
    const mod = sum % 3;
    if (mod === 1) return false;
    if (mod === 2) {
      if (pairSuit !== -1) return false;
      pairSuit = s;
    }
  }
  if (pairSuit === -1) return false;

  for (let s = 0; s < 3; s++) {
    if (s === pairSuit) continue;
    if (!canDecomposeSuit(counts.slice(s * 9, s * 9 + 9))) return false;
  }

  const targetSlice = counts.slice(pairSuit * 9, pairSuit * 9 + 9);
  for (let i = 0; i < 9; i++) {
    if (targetSlice[i] >= 2) {
      targetSlice[i] -= 2;
      if (canDecomposeSuit(targetSlice)) {
        return true;
      }
      targetSlice[i] += 2;
    }
  }

  return false;
}

export function isChiitoiWin(counts: number[]): boolean {
  let pairs = 0;
  for (let k = 0; k < 34; k++) {
    if (counts[k] === 2) pairs++;
    else if (counts[k] !== 0) return false;
  }
  return pairs === 7;
}

export function isKokushiWin(counts: number[]): boolean {
  let hasPair = false;
  for (let k = 0; k < 34; k++) {
    if (KOKUSHI_KINDS.includes(k)) {
      if (counts[k] === 0) return false;
      if (counts[k] === 2) {
        if (hasPair) return false;
        hasPair = true;
      } else if (counts[k] > 2) {
        return false;
      }
    } else if (counts[k] > 0) {
      return false;
    }
  }
  return hasPair;
}

export function isCompleteHand(counts: number[], meldCount = 0): boolean {
  if (meldCount === 0) {
    return isStandardWin(counts) || isChiitoiWin(counts) || isKokushiWin(counts);
  }
  return isStandardWin(counts);
}

/** 计算当前暗手牌（13 - 3*melds.length 张）的所有听牌牌种（0..33） */
export function getTenpaiWaits(concealedTiles: TileInstance[], melds: OpenMeld[] = []): number[] {
  const expected = 13 - melds.length * 3;
  if (concealedTiles.length !== expected) return [];

  const counts = tilesToCounts(concealedTiles);
  const ownedTotal = [...counts];
  for (const m of melds) {
    for (const t of m.tiles) {
      ownedTotal[t.kind]++;
    }
  }

  const waits: number[] = [];
  for (let k = 0; k < 34; k++) {
    if (ownedTotal[k] >= 4) continue;
    counts[k]++;
    if (isCompleteHand(counts, melds.length)) {
      waits.push(k);
    }
    counts[k]--;
  }
  return waits;
}

function scanSuitGroups(arr: number[], idx: number, mentsu: number, taatsu: number, out: [number, number][]) {
  while (idx < 9 && arr[idx] === 0) idx++;
  if (idx === 9) {
    out.push([mentsu, taatsu]);
    return;
  }

  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    scanSuitGroups(arr, idx, mentsu + 1, taatsu, out);
    arr[idx] += 3;
  }
  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    scanSuitGroups(arr, idx, mentsu + 1, taatsu, out);
    arr[idx]++;
    arr[idx + 1]++;
    arr[idx + 2]++;
  }
  if (arr[idx] >= 2) {
    arr[idx] -= 2;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx] += 2;
  }
  if (idx <= 7 && arr[idx + 1] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx]++;
    arr[idx + 1]++;
  }
  if (idx <= 6 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 2]--;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx]++;
    arr[idx + 2]++;
  }
  const saved = arr[idx];
  arr[idx] = 0;
  scanSuitGroups(arr, idx + 1, mentsu, taatsu, out);
  arr[idx] = saved;
}

function bestSuitPairs(slice: number[]): [number, number][] {
  const raw: [number, number][] = [];
  scanSuitGroups([...slice], 0, 0, 0, raw);
  const bestByMentsu = new Map<number, number>();
  for (const [m, t] of raw) {
    const prev = bestByMentsu.get(m) ?? -1;
    if (t > prev) bestByMentsu.set(m, t);
  }
  return Array.from(bestByMentsu.entries());
}

function standardShantenFromCounts(counts: number[], fixedMelds = 0): number {
  let minShanten = 8;

  const evalWithoutPair = (hasHead: boolean) => {
    let honorM = 0;
    let honorT = 0;
    for (let k = 27; k < 34; k++) {
      if (counts[k] >= 3) honorM++;
      else if (counts[k] === 2) honorT++;
    }

    const s0 = bestSuitPairs(counts.slice(0, 9));
    const s1 = bestSuitPairs(counts.slice(9, 18));
    const s2 = bestSuitPairs(counts.slice(18, 27));

    for (const [m0, t0] of s0) {
      for (const [m1, t1] of s1) {
        for (const [m2, t2] of s2) {
          const totalM = fixedMelds + honorM + m0 + m1 + m2;
          const totalT = Math.min(4 - totalM, honorT + t0 + t1 + t2);
          const shanten = 8 - totalM * 2 - totalT - (hasHead ? 1 : 0);
          if (shanten < minShanten) minShanten = shanten;
        }
      }
    }
  };

  evalWithoutPair(false);

  for (let k = 0; k < 34; k++) {
    if (counts[k] >= 2) {
      counts[k] -= 2;
      evalWithoutPair(true);
      counts[k] += 2;
    }
  }

  return minShanten;
}

/** 计算手牌向听数（支持副露固定面子，-1=和牌，0=听牌，1=一向听...） */
export function calculateShanten(concealedTiles: TileInstance[], melds: OpenMeld[] = []): number {
  const counts = tilesToCounts(concealedTiles);
  const expectedComplete = 14 - melds.length * 3;
  if (concealedTiles.length === expectedComplete && isCompleteHand(counts, melds.length)) {
    return -1;
  }

  const std = standardShantenFromCounts(counts, melds.length);
  if (melds.length > 0) return std;

  let pairs = 0;
  let kinds = 0;
  for (let k = 0; k < 34; k++) {
    if (counts[k] >= 2) pairs++;
    if (counts[k] >= 1) kinds++;
  }
  const chiitoi = 6 - pairs + Math.max(0, 7 - kinds);

  let uniqueTerms = 0;
  let hasTermPair = false;
  for (const k of KOKUSHI_KINDS) {
    if (counts[k] >= 1) uniqueTerms++;
    if (counts[k] >= 2) hasTermPair = true;
  }
  const kokushi = 13 - uniqueTerms - (hasTermPair ? 1 : 0);

  return Math.min(std, chiitoi, kokushi);
}

/** 计算暗手牌有效进张枚数 */
export function countUkeire(
  concealedTiles: TileInstance[],
  melds: OpenMeld[] = [],
  visibleCounts?: number[],
): { shanten: number; ukeire: number } {
  const baseShanten = calculateShanten(concealedTiles, melds);
  const counts = tilesToCounts(concealedTiles);
  const meldCounts = new Array<number>(34).fill(0);
  for (const m of melds) {
    for (const t of m.tiles) meldCounts[t.kind]++;
  }

  let ukeire = 0;
  for (let k = 0; k < 34; k++) {
    const used = (visibleCounts ? visibleCounts[k] : 0) + counts[k] + meldCounts[k];
    const remain = Math.max(0, 4 - used);
    if (remain === 0) continue;
    counts[k]++;
    const nextShanten =
      baseShanten === 0
        ? isCompleteHand(counts, melds.length)
          ? -1
          : 0
        : standardShantenFromCounts(counts, melds.length);
    if (nextShanten < baseShanten) {
      ukeire += remain;
    }
    counts[k]--;
  }
  return { shanten: baseShanten, ukeire };
}

/** 基础牌效 AI：选择切出哪张牌（支持副露状态与食替禁止列表） */
export function chooseAiDiscard(
  hand: TileInstance[],
  drawn: TileInstance | null,
  melds: OpenMeld[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
  difficulty: AiDifficulty,
  forbiddenKinds: number[] = [],
): TileInstance {
  const all = drawn ? [...hand, drawn] : [...hand];
  if (all.length === 0) {
    throw new Error('AI hand is empty');
  }

  const allowed = all.filter((t) => !forbiddenKinds.includes(t.kind));
  const pool = allowed.length > 0 ? allowed : all;

  const windToKind: Record<SeatWind, number> = {
    east: 27,
    south: 28,
    west: 29,
    north: 30,
  };
  const valuableHonors = new Set<number>([
    windToKind[seatWind],
    windToKind[roundWind],
    31,
    32,
    33,
  ]);

  const candidates: { tile: TileInstance; score: number }[] = [];
  const seenKind = new Set<number>();

  for (const candidate of pool) {
    if (seenKind.has(candidate.kind) && !candidate.isRed) continue;
    seenKind.add(candidate.kind);

    const remaining = all.filter((t) => t.id !== candidate.id);
    const { shanten, ukeire } = countUkeire(remaining, melds);

    let tieBreaker = 0;
    if (candidate.kind >= 27) {
      tieBreaker += valuableHonors.has(candidate.kind) ? -1.5 : 2.5;
    } else {
      const n = candidate.kind % 9;
      if (n === 0 || n === 8) tieBreaker += 1.6;
      else if (n === 1 || n === 7) tieBreaker += 0.7;
      else tieBreaker -= 0.4;
    }
    if (candidate.isRed) tieBreaker -= 4;

    const score = -shanten * 1000 + ukeire * 10 + tieBreaker;
    candidates.push({ tile: candidate, score });
  }

  candidates.sort((a, b) => b.score - a.score);

  if (difficulty === 'easy' && candidates.length > 2 && Math.random() < 0.35) {
    return candidates[Math.min(2, candidates.length - 1)].tile;
  }
  return candidates[0].tile;
}

export interface YakuEntry {
  name: string;
  han: number;
}

export interface WinEvaluation {
  valid: boolean;
  yaku: YakuEntry[];
  totalHan: number;
  isYakuman: boolean;
  tierLabel: string;
  totalPoints: number;
  dealerPay: number;
  nonDealerPay: number;
}

interface MeldGroup {
  type: 'shuntsu' | 'koutsu';
  kind: number;
  isClosed: boolean;
  isKan: boolean;
}

interface HandDecomposition {
  pairKind: number;
  melds: MeldGroup[];
}

function collectSuitDecomps(arr: number[], base: number, idx: number, acc: MeldGroup[], out: MeldGroup[][]) {
  while (idx < 9 && arr[idx] === 0) idx++;
  if (idx === 9) {
    out.push([...acc]);
    return;
  }
  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    acc.push({ type: 'koutsu', kind: base + idx, isClosed: true, isKan: false });
    collectSuitDecomps(arr, base, idx, acc, out);
    acc.pop();
    arr[idx] += 3;
  }
  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    acc.push({ type: 'shuntsu', kind: base + idx, isClosed: true, isKan: false });
    collectSuitDecomps(arr, base, idx, acc, out);
    acc.pop();
    arr[idx]++;
    arr[idx + 1]++;
    arr[idx + 2]++;
  }
}

function getStandardDecompositions(counts: number[], openMeldGroups: MeldGroup[]): HandDecomposition[] {
  const results: HandDecomposition[] = [];
  for (let pairKind = 0; pairKind < 34; pairKind++) {
    if (counts[pairKind] < 2) continue;
    counts[pairKind] -= 2;

    const honorMelds: MeldGroup[] = [];
    let honorsOk = true;
    for (let k = 27; k < 34; k++) {
      if (counts[k] === 3) {
        honorMelds.push({ type: 'koutsu', kind: k, isClosed: true, isKan: false });
      } else if (counts[k] !== 0) {
        honorsOk = false;
        break;
      }
    }

    if (honorsOk) {
      const s0: MeldGroup[][] = [];
      const s1: MeldGroup[][] = [];
      const s2: MeldGroup[][] = [];
      collectSuitDecomps(counts.slice(0, 9), 0, 0, [], s0);
      collectSuitDecomps(counts.slice(9, 18), 9, 0, [], s1);
      collectSuitDecomps(counts.slice(18, 27), 18, 0, [], s2);

      for (const m0 of s0) {
        for (const m1 of s1) {
          for (const m2 of s2) {
            results.push({
              pairKind,
              melds: [...m0, ...m1, ...m2, ...honorMelds, ...openMeldGroups],
            });
          }
        }
      }
    }

    counts[pairKind] += 2;
  }
  return results;
}

function openMeldToGroup(m: OpenMeld): MeldGroup {
  if (m.type === 'chi') {
    const minKind = Math.min(...m.tiles.map((t) => t.kind));
    return { type: 'shuntsu', kind: minKind, isClosed: false, isKan: false };
  }
  const isKan = m.type === 'ankan' || m.type === 'daiminkan' || m.type === 'kakan';
  return {
    type: 'koutsu',
    kind: m.tiles[0].kind,
    isClosed: m.type === 'ankan',
    isKan,
  };
}

function roundUp100(val: number): number {
  return Math.ceil(val / 100) * 100;
}

/** 全面役种与点数算分（同时支持门前清、暗杠、吃碰明加杠副露、食断、岭上开花、抢杠） */
export function evaluateHandWin(params: {
  concealedTiles: TileInstance[];
  melds: OpenMeld[];
  winTile: TileInstance;
  isTsumo: boolean;
  isRiichi: boolean;
  isDoubleRiichi?: boolean;
  isIppatsu: boolean;
  isLastTile: boolean;
  isRinshan: boolean;
  isChankan: boolean;
  isTenhou?: boolean;
  isChihou?: boolean;
  openTanyao: boolean;
  isDealer: boolean;
  seatWind: SeatWind;
  roundWind: 'east' | 'south' | 'west';
  doraKinds: number[];
}): WinEvaluation {
  const {
    concealedTiles,
    melds,
    winTile,
    isTsumo,
    isRiichi,
    isDoubleRiichi,
    isIppatsu,
    isLastTile,
    isRinshan,
    isChankan,
    isTenhou,
    isChihou,
    openTanyao,
    isDealer,
    seatWind,
    roundWind,
    doraKinds,
  } = params;

  const counts = tilesToCounts(concealedTiles);
  if (!isCompleteHand(counts, melds.length)) {
    return {
      valid: false,
      yaku: [],
      totalHan: 0,
      isYakuman: false,
      tierLabel: '',
      totalPoints: 0,
      dealerPay: 0,
      nonDealerPay: 0,
    };
  }

  const isMenzen = melds.every((m) => !m.isOpen);
  const allTiles = [...concealedTiles, ...melds.flatMap((m) => m.tiles)];

  const makeFinalEvaluation = (
    yaku: YakuEntry[],
    totalHan: number,
    isYakuman: boolean,
    basePoints: number,
    tierLabel: string,
  ): WinEvaluation => {
    let totalPoints = 0;
    let dealerPay = 0;
    let nonDealerPay = 0;
    if (isTsumo) {
      if (isDealer) {
        nonDealerPay = roundUp100(basePoints * 2);
        dealerPay = nonDealerPay;
        totalPoints = nonDealerPay * 3;
      } else {
        dealerPay = roundUp100(basePoints * 2);
        nonDealerPay = roundUp100(basePoints);
        totalPoints = dealerPay + nonDealerPay * 2;
      }
    } else {
      totalPoints = roundUp100(basePoints * (isDealer ? 6 : 4));
    }
    return {
      valid: true,
      yaku,
      totalHan,
      isYakuman,
      tierLabel,
      totalPoints,
      dealerPay,
      nonDealerPay,
    };
  };

  // === 1. 全局役满（不依赖四面子拆解的部分） ===
  const globalYakumans: { name: string; mult: number }[] = [];
  if (isTenhou && isDealer && isTsumo && melds.length === 0) {
    globalYakumans.push({ name: '天和', mult: 1 });
  }
  if (isChihou && !isDealer && isTsumo && melds.length === 0) {
    globalYakumans.push({ name: '地和', mult: 1 });
  }

  // 国士无双 / 国士无双十三面（仅门前清无副露）
  if (melds.length === 0 && isKokushiWin(counts)) {
    const isThirteenWait = counts[winTile.kind] === 2;
    const list = [
      ...globalYakumans,
      isThirteenWait
        ? { name: '国士无双十三面', mult: 2 }
        : { name: '国士无双', mult: 1 },
    ];
    const mult = list.reduce((s, item) => s + item.mult, 0);
    return makeFinalEvaluation(
      list.map((item) => ({ name: item.name, han: item.mult * 13 })),
      mult * 13,
      true,
      8000 * mult,
      buildYakumanLabel(mult),
    );
  }

  // 牌型级全局役满：字一色 / 绿一色 / 清老头 / 九莲宝灯
  if (allTiles.every((t) => t.kind >= 27)) {
    globalYakumans.push({ name: '字一色', mult: 1 });
  }
  if (allTiles.every((t) => GREEN_KINDS.has(t.kind))) {
    globalYakumans.push({ name: '绿一色', mult: 1 });
  }
  if (allTiles.every((t) => isPureTerminal(t.kind))) {
    globalYakumans.push({ name: '清老头', mult: 1 });
  }
  const chuuren = checkChuurenPoutou(counts, winTile.kind, melds.length);
  if (chuuren === 'pure') {
    globalYakumans.push({ name: '纯正九莲宝灯', mult: 2 });
  } else if (chuuren === 'normal') {
    globalYakumans.push({ name: '九莲宝灯', mult: 1 });
  }

  const windKindMap: Record<SeatWind, number> = {
    east: 27,
    south: 28,
    west: 29,
    north: 30,
  };
  const seatWindKind = windKindMap[seatWind];
  const roundWindKind = windKindMap[roundWind];

  const openGroups = melds.map(openMeldToGroup);
  const kanCount = openGroups.filter((g) => g.isKan).length;
  if (kanCount === 4) {
    globalYakumans.push({ name: '四杠子', mult: 1 });
  }

  const decomps = getStandardDecompositions([...counts], openGroups);

  // 检查四面子一雀头专属役满（可与全局役满复合叠加为多倍役满！）
  let bestYakumanList: { name: string; mult: number }[] = [...globalYakumans];
  let bestYakumanMult = globalYakumans.reduce((s, item) => s + item.mult, 0);

  for (const d of decomps) {
    const list = [...globalYakumans];
    const koutsuList = d.melds.filter((m) => m.type === 'koutsu');

    // 四暗刻 / 四暗刻单骑
    const allClosedKoutsu = koutsuList.filter((m) => m.isClosed).length;
    if (isMenzen && allClosedKoutsu === 4) {
      if (d.pairKind === winTile.kind) {
        list.push({ name: '四暗刻单骑', mult: 2 });
      } else if (isTsumo) {
        list.push({ name: '四暗刻', mult: 1 });
      }
    }

    // 大三元
    const dragonKoutsu = koutsuList.filter((m) => m.kind >= 31 && m.kind <= 33).length;
    if (dragonKoutsu === 3) {
      list.push({ name: '大三元', mult: 1 });
    }

    // 大四喜 / 小四喜
    const windKoutsu = koutsuList.filter((m) => m.kind >= 27 && m.kind <= 30).length;
    const isWindPair = d.pairKind >= 27 && d.pairKind <= 30;
    if (windKoutsu === 4) {
      list.push({ name: '大四喜', mult: 2 });
    } else if (windKoutsu === 3 && isWindPair) {
      list.push({ name: '小四喜', mult: 1 });
    }

    const mult = list.reduce((s, item) => s + item.mult, 0);
    if (mult > bestYakumanMult) {
      bestYakumanMult = mult;
      bestYakumanList = list;
    }
  }

  if (bestYakumanMult > 0) {
    return makeFinalEvaluation(
      bestYakumanList.map((item) => ({ name: item.name, han: item.mult * 13 })),
      bestYakumanMult * 13,
      true,
      8000 * bestYakumanMult,
      buildYakumanLabel(bestYakumanMult),
    );
  }

  // === 2. 常规役种与精准符数计算 ===
  const baseYaku: YakuEntry[] = [];
  if (isRiichi && isMenzen) {
    baseYaku.push(isDoubleRiichi ? { name: '两立直', han: 2 } : { name: '立直', han: 1 });
  }
  if (isRiichi && isMenzen && isIppatsu) baseYaku.push({ name: '一发', han: 1 });
  if (isTsumo && isMenzen) baseYaku.push({ name: '门前清自摸和', han: 1 });
  if (isRinshan && isTsumo) baseYaku.push({ name: '岭上开花', han: 1 });
  if (isChankan && !isTsumo) baseYaku.push({ name: '抢杠', han: 1 });
  if (isLastTile && !isRinshan) {
    baseYaku.push({ name: isTsumo ? '海底摸月' : '河底捞鱼', han: 1 });
  }

  // 断幺九（受友人场「食断」规则控制）
  if ((isMenzen || openTanyao) && allTiles.every((t) => isSimple(t.kind))) {
    baseYaku.push({ name: '断幺九', han: 1 });
  }

  // 混一色 / 清一色（副露减 1 番）
  const presentSuits = new Set<number>();
  let hasHonors = false;
  let hasTerminals = false;
  for (const t of allTiles) {
    if (t.kind >= 27) hasHonors = true;
    else {
      presentSuits.add(Math.floor(t.kind / 9));
      if (isPureTerminal(t.kind)) hasTerminals = true;
    }
  }
  if (presentSuits.size === 1) {
    if (hasHonors) baseYaku.push({ name: '混一色', han: isMenzen ? 3 : 2 });
    else baseYaku.push({ name: '清一色', han: isMenzen ? 6 : 5 });
  }

  // 混老头（全幺九字牌且兼含老头与字牌；对对和与七对子均适用）
  const isHonroutou =
    hasHonors && hasTerminals && allTiles.every((t) => isTerminalOrHonor(t.kind));
  if (isHonroutou) {
    baseYaku.push({ name: '混老头', han: 2 });
  }

  // 提前算好宝牌（用于在不同拆法之间比较最终得分最高者）
  let doraCount = 0;
  let redCount = 0;
  for (const t of allTiles) {
    for (const dk of doraKinds) {
      if (t.kind === dk) doraCount++;
    }
    if (t.isRed) redCount++;
  }
  const totalDoraHan = doraCount + redCount;

  let bestCandidate: {
    yaku: YakuEntry[];
    han: number;
    fu: number;
    basePoints: number;
    tierLabel: string;
  } | null = null;

  const considerCandidate = (yakuNoDora: YakuEntry[], fu: number) => {
    const yakuHan = yakuNoDora.reduce((sum, item) => sum + item.han, 0);
    if (yakuHan <= 0) return; // 无役不可和
    const yaku = [...yakuNoDora];
    if (doraCount > 0) yaku.push({ name: '宝牌', han: doraCount });
    if (redCount > 0) yaku.push({ name: '赤宝牌', han: redCount });
    const totalHan = yakuHan + totalDoraHan;
    const { basePoints, tierLabel } = calcBasePointsForRegular(totalHan, fu);

    if (
      !bestCandidate ||
      basePoints > bestCandidate.basePoints ||
      (basePoints === bestCandidate.basePoints && totalHan > bestCandidate.han) ||
      (basePoints === bestCandidate.basePoints &&
        totalHan === bestCandidate.han &&
        fu > bestCandidate.fu)
    ) {
      bestCandidate = { yaku, han: totalHan, fu, basePoints, tierLabel };
    }
  };

  for (const d of decomps) {
    const y = [...baseYaku];
    const koutsuList = d.melds.filter((m) => m.type === 'koutsu');
    const shuntsuList = d.melds.filter((m) => m.type === 'shuntsu');

    // 暗刻计数（手牌内暗刻 + 暗杠；非自摸荣和顺便凑成的手牌刻子不算暗刻，除非和牌张也可解释为雀头或暗顺）
    let closedKoutsu = koutsuList.filter((m) => m.isClosed).length;
    const ronTouchesClosedKoutsu =
      !isTsumo && koutsuList.some((m) => m.isClosed && !m.isKan && m.kind === winTile.kind);
    const ronCanAvoidKoutsu =
      d.pairKind === winTile.kind ||
      shuntsuList.some(
        (m) => m.isClosed && winTile.kind >= m.kind && winTile.kind <= m.kind + 2,
      );
    if (ronTouchesClosedKoutsu && !ronCanAvoidKoutsu) {
      closedKoutsu -= 1;
    }

    if (kanCount === 3) y.push({ name: '三杠子', han: 2 });
    if (koutsuList.length === 4) y.push({ name: '对对和', han: 2 });
    if (closedKoutsu >= 3) y.push({ name: '三暗刻', han: 2 });

    // 三色同刻（万/筒/索同数字刻子各一）
    for (let n = 0; n <= 8; n++) {
      if (
        koutsuList.some((m) => m.kind === n) &&
        koutsuList.some((m) => m.kind === 9 + n) &&
        koutsuList.some((m) => m.kind === 18 + n)
      ) {
        y.push({ name: '三色同刻', han: 2 });
        break;
      }
    }

    // 小三元（2 组三元刻 + 1 组三元雀头）
    const dragonKoutsu = koutsuList.filter((m) => m.kind >= 31 && m.kind <= 33).length;
    if (dragonKoutsu === 2 && d.pairKind >= 31 && d.pairKind <= 33) {
      y.push({ name: '小三元', han: 2 });
    }

    // 役牌（门清与副露均有效）
    for (const m of koutsuList) {
      if (m.kind === seatWindKind) y.push({ name: '自风', han: 1 });
      if (m.kind === roundWindKind) y.push({ name: '场风', han: 1 });
      if (m.kind === 31) y.push({ name: '役牌·白', han: 1 });
      if (m.kind === 32) y.push({ name: '役牌·發', han: 1 });
      if (m.kind === 33) y.push({ name: '役牌·中', han: 1 });
    }

    // 平和（仅门前清）
    let isPinfu = false;
    const isValuablePair =
      d.pairKind === seatWindKind ||
      d.pairKind === roundWindKind ||
      d.pairKind >= 31;
    if (isMenzen && shuntsuList.length === 4 && !isValuablePair) {
      const hasRyanmen = shuntsuList.some((m) => {
        const num = m.kind % 9;
        const isLeftRyanmen = winTile.kind === m.kind && num !== 6;
        const isRightRyanmen = winTile.kind === m.kind + 2 && num !== 0;
        return isLeftRyanmen || isRightRyanmen;
      });
      if (hasRyanmen) {
        isPinfu = true;
        y.push({ name: '平和', han: 1 });
      }
    }

    // 一杯口 / 两杯口（仅门前清）
    if (isMenzen) {
      const shuntsuFreq = new Map<number, number>();
      for (const s of shuntsuList) {
        shuntsuFreq.set(s.kind, (shuntsuFreq.get(s.kind) ?? 0) + 1);
      }
      let identicalPairs = 0;
      for (const f of shuntsuFreq.values()) {
        identicalPairs += Math.floor(f / 2);
      }
      if (identicalPairs === 2) y.push({ name: '两杯口', han: 3 });
      else if (identicalPairs === 1) y.push({ name: '一杯口', han: 1 });
    }

    // 一气通贯（副露 1 番）
    for (let suit = 0; suit < 3; suit++) {
      const b = suit * 9;
      if (
        shuntsuList.some((m) => m.kind === b) &&
        shuntsuList.some((m) => m.kind === b + 3) &&
        shuntsuList.some((m) => m.kind === b + 6)
      ) {
        y.push({ name: '一气通贯', han: isMenzen ? 2 : 1 });
        break;
      }
    }

    // 三色同顺（副露 1 番）
    for (let n = 0; n <= 6; n++) {
      if (
        shuntsuList.some((m) => m.kind === n) &&
        shuntsuList.some((m) => m.kind === 9 + n) &&
        shuntsuList.some((m) => m.kind === 18 + n)
      ) {
        y.push({ name: '三色同顺', han: isMenzen ? 2 : 1 });
        break;
      }
    }

    // 纯全带幺九 / 混全带幺九（需含顺子，避免与混老头重复）
    const allGroupsHaveTerminal =
      isTerminalOrHonor(d.pairKind) &&
      d.melds.every((m) =>
        m.type === 'koutsu'
          ? isTerminalOrHonor(m.kind)
          : m.kind % 9 === 0 || m.kind % 9 === 6,
      );
    if (allGroupsHaveTerminal && shuntsuList.length > 0) {
      if (!hasHonors) {
        y.push({ name: '纯全带幺九', han: isMenzen ? 3 : 2 });
      } else {
        y.push({ name: '混全带幺九', han: isMenzen ? 2 : 1 });
      }
    }

    const fu = computeStandardFu({
      d,
      winKind: winTile.kind,
      isTsumo,
      isMenzen,
      isPinfu,
      seatWindKind,
      roundWindKind,
    });
    considerCandidate(y, fu);
  }

  // 七对子分支（仅无副露，固定 25 符）
  if (melds.length === 0 && isChiitoiWin(counts)) {
    const y = [...baseYaku, { name: '七对子', han: 2 }];
    considerCandidate(y, 25);
  }

  if (!bestCandidate) {
    return {
      valid: false,
      yaku: [],
      totalHan: 0,
      isYakuman: false,
      tierLabel: '无役',
      totalPoints: 0,
      dealerPay: 0,
      nonDealerPay: 0,
    };
  }

  const chosen = bestCandidate as {
    yaku: YakuEntry[];
    han: number;
    fu: number;
    basePoints: number;
    tierLabel: string;
  };
  return makeFinalEvaluation(
    chosen.yaku,
    chosen.han,
    chosen.han >= 13,
    chosen.basePoints,
    chosen.tierLabel,
  );
}

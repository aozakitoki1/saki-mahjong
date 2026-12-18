import type { AiDifficulty, SeatWind } from './types';
import { isSimple, isTerminalOrHonor, type TileInstance } from './tiles';

const KOKUSHI_KINDS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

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

  // 尝试刻子
  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    if (canDecomposeSuit(arr, idx)) {
      arr[idx] += 3;
      return true;
    }
    arr[idx] += 3;
  }

  // 尝试顺子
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

export function isStandardWin(counts: number[]): boolean {
  // 检查字牌：必须全是刻子或最多一个雀头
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

  // 雀头在数牌中：按模 3 锁定唯一可能包含雀头的花色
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

  // 先确认另外两门数牌可完全拆为面子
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

export function isCompleteHand(counts: number[]): boolean {
  return isStandardWin(counts) || isChiitoiWin(counts) || isKokushiWin(counts);
}

/** 计算 13 张手牌的所有听牌牌种（0..33） */
export function getTenpaiWaits(tiles13: TileInstance[]): number[] {
  if (tiles13.length !== 13) return [];
  const counts = tilesToCounts(tiles13);
  const waits: number[] = [];
  for (let k = 0; k < 34; k++) {
    if (counts[k] >= 4) continue;
    counts[k]++;
    if (isCompleteHand(counts)) {
      waits.push(k);
    }
    counts[k]--;
  }
  return waits;
}

/** 计算单门数牌最大（面子数, 搭子数）组合用于快速向听数估算 */
function scanSuitGroups(arr: number[], idx: number, mentsu: number, taatsu: number, out: [number, number][]) {
  while (idx < 9 && arr[idx] === 0) idx++;
  if (idx === 9) {
    out.push([mentsu, taatsu]);
    return;
  }

  // 1. 刻子
  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    scanSuitGroups(arr, idx, mentsu + 1, taatsu, out);
    arr[idx] += 3;
  }
  // 2. 顺子
  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    scanSuitGroups(arr, idx, mentsu + 1, taatsu, out);
    arr[idx]++;
    arr[idx + 1]++;
    arr[idx + 2]++;
  }
  // 3. 对子搭子
  if (arr[idx] >= 2) {
    arr[idx] -= 2;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx] += 2;
  }
  // 4. 两面/边张搭子
  if (idx <= 7 && arr[idx + 1] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx]++;
    arr[idx + 1]++;
  }
  // 5. 嵌张搭子
  if (idx <= 6 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 2]--;
    scanSuitGroups(arr, idx, mentsu, taatsu + 1, out);
    arr[idx]++;
    arr[idx + 2]++;
  }
  // 6. 跳过孤张
  const saved = arr[idx];
  arr[idx] = 0;
  scanSuitGroups(arr, idx + 1, mentsu, taatsu, out);
  arr[idx] = saved;
}

function bestSuitPairs(slice: number[]): [number, number][] {
  const raw: [number, number][] = [];
  scanSuitGroups([...slice], 0, 0, 0, raw);
  // 仅保留 Pareto 最优对（同一 mentsu 取最大 taatsu）
  const bestByMentsu = new Map<number, number>();
  for (const [m, t] of raw) {
    const prev = bestByMentsu.get(m) ?? -1;
    if (t > prev) bestByMentsu.set(m, t);
  }
  return Array.from(bestByMentsu.entries());
}

function standardShantenFromCounts(counts: number[]): number {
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
          const totalM = honorM + m0 + m1 + m2;
          const totalT = Math.min(4 - totalM, honorT + t0 + t1 + t2);
          const shanten = 8 - totalM * 2 - totalT - (hasHead ? 1 : 0);
          if (shanten < minShanten) minShanten = shanten;
        }
      }
    }
  };

  // 不指定雀头
  evalWithoutPair(false);

  // 枚举每种对子作为雀头
  for (let k = 0; k < 34; k++) {
    if (counts[k] >= 2) {
      counts[k] -= 2;
      evalWithoutPair(true);
      counts[k] += 2;
    }
  }

  return minShanten;
}

/** 计算手牌向听数（-1=和牌，0=听牌，1=一向听...） */
export function calculateShanten(tiles: TileInstance[]): number {
  const counts = tilesToCounts(tiles);
  if (tiles.length === 14 && isCompleteHand(counts)) return -1;

  // 七对子向听
  let pairs = 0;
  let kinds = 0;
  for (let k = 0; k < 34; k++) {
    if (counts[k] >= 2) pairs++;
    if (counts[k] >= 1) kinds++;
  }
  const chiitoi = 6 - pairs + Math.max(0, 7 - kinds);

  // 国士无双向听
  let uniqueTerms = 0;
  let hasTermPair = false;
  for (const k of KOKUSHI_KINDS) {
    if (counts[k] >= 1) uniqueTerms++;
    if (counts[k] >= 2) hasTermPair = true;
  }
  const kokushi = 13 - uniqueTerms - (hasTermPair ? 1 : 0);

  return Math.min(standardShantenFromCounts(counts), chiitoi, kokushi);
}

/** 计算 13 张手牌进张枚数（使向听数下降的剩余牌总数） */
export function countUkeire(tiles13: TileInstance[], visibleCounts?: number[]): { shanten: number; ukeire: number } {
  const baseShanten = calculateShanten(tiles13);
  const counts = tilesToCounts(tiles13);
  let ukeire = 0;
  for (let k = 0; k < 34; k++) {
    const used = (visibleCounts ? visibleCounts[k] : 0) + counts[k];
    const remain = Math.max(0, 4 - used);
    if (remain === 0) continue;
    counts[k]++;
    const nextShanten =
      baseShanten === 0
        ? isCompleteHand(counts)
          ? -1
          : 0
        : Math.min(standardShantenFromCounts(counts), 6);
    if (nextShanten < baseShanten) {
      ukeire += remain;
    }
    counts[k]--;
  }
  return { shanten: baseShanten, ukeire };
}

/** 基础牌效 AI：选择切出哪张牌 */
export function chooseAiDiscard(
  hand: TileInstance[],
  drawn: TileInstance | null,
  seatWind: SeatWind,
  roundWind: 'east' | 'south',
  difficulty: AiDifficulty,
): TileInstance {
  const all = drawn ? [...hand, drawn] : [...hand];
  if (all.length === 0) {
    throw new Error('AI hand is empty');
  }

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

  for (const candidate of all) {
    // 同牌种只需算一次（非赤牌优先切出）
    if (seenKind.has(candidate.kind) && !candidate.isRed) continue;
    seenKind.add(candidate.kind);

    const remaining = all.filter((t) => t.id !== candidate.id);
    const { shanten, ukeire } = countUkeire(remaining);

    // 越大越好：优先降低向听，其次最大化有效进张，再尽量保留中张与役牌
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
    acc.push({ type: 'koutsu', kind: base + idx });
    collectSuitDecomps(arr, base, idx, acc, out);
    acc.pop();
    arr[idx] += 3;
  }
  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    acc.push({ type: 'shuntsu', kind: base + idx });
    collectSuitDecomps(arr, base, idx, acc, out);
    acc.pop();
    arr[idx]++;
    arr[idx + 1]++;
    arr[idx + 2]++;
  }
}

function getStandardDecompositions(counts: number[]): HandDecomposition[] {
  const results: HandDecomposition[] = [];
  for (let pairKind = 0; pairKind < 34; pairKind++) {
    if (counts[pairKind] < 2) continue;
    counts[pairKind] -= 2;

    const honorMelds: MeldGroup[] = [];
    let honorsOk = true;
    for (let k = 27; k < 34; k++) {
      if (counts[k] === 3) honorMelds.push({ type: 'koutsu', kind: k });
      else if (counts[k] !== 0) {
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
              melds: [...m0, ...m1, ...m2, ...honorMelds],
            });
          }
        }
      }
    }

    counts[pairKind] += 2;
  }
  return results;
}

function roundUp100(val: number): number {
  return Math.ceil(val / 100) * 100;
}

export function evaluateClosedWin(params: {
  tiles14: TileInstance[];
  winTile: TileInstance;
  isTsumo: boolean;
  isRiichi: boolean;
  isIppatsu: boolean;
  isLastTile: boolean;
  isDealer: boolean;
  seatWind: SeatWind;
  roundWind: 'east' | 'south';
  doraKinds: number[];
}): WinEvaluation {
  const {
    tiles14,
    winTile,
    isTsumo,
    isRiichi,
    isIppatsu,
    isLastTile,
    isDealer,
    seatWind,
    roundWind,
    doraKinds,
  } = params;

  const counts = tilesToCounts(tiles14);
  if (!isCompleteHand(counts)) {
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

  // 国士无双（役满）
  if (isKokushiWin(counts)) {
    const totalPoints = isDealer ? 48000 : 32000;
    return {
      valid: true,
      yaku: [{ name: '国士无双', han: 13 }],
      totalHan: 13,
      isYakuman: true,
      tierLabel: '役满',
      totalPoints,
      dealerPay: isDealer ? 16000 : 16000,
      nonDealerPay: isDealer ? 16000 : 8000,
    };
  }

  const windKindMap: Record<SeatWind, number> = {
    east: 27,
    south: 28,
    west: 29,
    north: 30,
  };
  const seatWindKind = windKindMap[seatWind];
  const roundWindKind = windKindMap[roundWind];

  const baseYaku: YakuEntry[] = [];
  if (isRiichi) baseYaku.push({ name: '立直', han: 1 });
  if (isRiichi && isIppatsu) baseYaku.push({ name: '一发', han: 1 });
  if (isTsumo) baseYaku.push({ name: '门前清自摸和', han: 1 });
  if (isLastTile) {
    baseYaku.push({ name: isTsumo ? '海底摸月' : '河底捞鱼', han: 1 });
  }

  // 断幺九
  if (tiles14.every((t) => isSimple(t.kind))) {
    baseYaku.push({ name: '断幺九', han: 1 });
  }

  // 混一色 / 清一色
  const presentSuits = new Set<number>();
  let hasHonors = false;
  for (const t of tiles14) {
    if (t.kind >= 27) hasHonors = true;
    else presentSuits.add(Math.floor(t.kind / 9));
  }
  if (presentSuits.size === 1) {
    if (hasHonors) baseYaku.push({ name: '混一色', han: 3 });
    else baseYaku.push({ name: '清一色', han: 6 });
  }

  // 枚举所有拆法取最高番
  let bestYaku: YakuEntry[] = [];
  let bestHan = 0;
  let bestIsYakuman = false;

  const decomps = getStandardDecompositions([...counts]);
  for (const d of decomps) {
    const y = [...baseYaku];
    const koutsuList = d.melds.filter((m) => m.type === 'koutsu');
    const shuntsuList = d.melds.filter((m) => m.type === 'shuntsu');

    // 四暗刻（门清自摸4刻子，或单骑荣和）
    const closedKoutsu = koutsuList.length - (!isTsumo && koutsuList.some((m) => m.kind === winTile.kind) ? 1 : 0);
    if (closedKoutsu === 4) {
      bestYaku = [{ name: '四暗刻', han: 13 }];
      bestHan = 13;
      bestIsYakuman = true;
      break;
    }

    if (koutsuList.length === 4) y.push({ name: '对对和', han: 2 });
    if (closedKoutsu >= 3) y.push({ name: '三暗刻', han: 2 });

    // 役牌
    for (const m of koutsuList) {
      if (m.kind === seatWindKind) y.push({ name: '自风', han: 1 });
      if (m.kind === roundWindKind) y.push({ name: '场风', han: 1 });
      if (m.kind === 31) y.push({ name: '役牌·白', han: 1 });
      if (m.kind === 32) y.push({ name: '役牌·發', han: 1 });
      if (m.kind === 33) y.push({ name: '役牌·中', han: 1 });
    }

    // 平和（4顺子 + 非役牌雀头 + 两面听）
    const isValuablePair =
      d.pairKind === seatWindKind ||
      d.pairKind === roundWindKind ||
      d.pairKind >= 31;
    if (shuntsuList.length === 4 && !isValuablePair) {
      const hasRyanmen = shuntsuList.some((m) => {
        const num = m.kind % 9;
        // 123听3是边张，789听7是边张
        const isLeftRyanmen = winTile.kind === m.kind && num !== 6;
        const isRightRyanmen = winTile.kind === m.kind + 2 && num !== 0;
        return isLeftRyanmen || isRightRyanmen;
      });
      if (hasRyanmen) y.push({ name: '平和', han: 1 });
    }

    // 一杯口 / 两杯口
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

    // 一气通贯
    for (let suit = 0; suit < 3; suit++) {
      const b = suit * 9;
      if (
        shuntsuList.some((m) => m.kind === b) &&
        shuntsuList.some((m) => m.kind === b + 3) &&
        shuntsuList.some((m) => m.kind === b + 6)
      ) {
        y.push({ name: '一气通贯', han: 2 });
        break;
      }
    }

    // 三色同顺
    for (let n = 0; n <= 6; n++) {
      if (
        shuntsuList.some((m) => m.kind === n) &&
        shuntsuList.some((m) => m.kind === 9 + n) &&
        shuntsuList.some((m) => m.kind === 18 + n)
      ) {
        y.push({ name: '三色同顺', han: 2 });
        break;
      }
    }

    // 混全带幺九
    const allGroupsHaveTerminal =
      isTerminalOrHonor(d.pairKind) &&
      d.melds.every((m) =>
        m.type === 'koutsu'
          ? isTerminalOrHonor(m.kind)
          : m.kind % 9 === 0 || m.kind % 9 === 6,
      );
    if (allGroupsHaveTerminal && shuntsuList.length > 0 && hasHonors) {
      y.push({ name: '混全带幺九', han: 2 });
    }

    const hanSum = y.reduce((sum, item) => sum + item.han, 0);
    if (hanSum > bestHan) {
      bestHan = hanSum;
      bestYaku = y;
    }
  }

  // 七对子分支
  if (!bestIsYakuman && isChiitoiWin(counts)) {
    const y = [...baseYaku, { name: '七对子', han: 2 }];
    const hanSum = y.reduce((sum, item) => sum + item.han, 0);
    if (hanSum > bestHan) {
      bestHan = hanSum;
      bestYaku = y;
    }
  }

  // 无役不能和牌
  if (!bestIsYakuman && bestHan === 0) {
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

  // 叠加宝牌与赤宝牌（仅在有役时计入）
  if (!bestIsYakuman) {
    let doraCount = 0;
    let redCount = 0;
    for (const t of tiles14) {
      for (const dk of doraKinds) {
        if (t.kind === dk) doraCount++;
      }
      if (t.isRed) redCount++;
    }
    if (doraCount > 0) bestYaku.push({ name: '宝牌', han: doraCount });
    if (redCount > 0) bestYaku.push({ name: '赤宝牌', han: redCount });
    bestHan += doraCount + redCount;
  }

  // 简化标准符数（门清荣和40符、平和自摸20符、七对子25符、其余30符）
  const isChiitoi = bestYaku.some((y) => y.name === '七对子');
  const isPinfu = bestYaku.some((y) => y.name === '平和');
  const fu = isChiitoi ? 25 : isPinfu ? (isTsumo ? 20 : 30) : isTsumo ? 30 : 40;

  let basePoints = 0;
  let tierLabel = `${bestHan} 番 ${fu} 符`;
  if (bestIsYakuman || bestHan >= 13) {
    basePoints = 8000;
    tierLabel = bestIsYakuman ? '役满' : '累计役满';
  } else if (bestHan >= 11) {
    basePoints = 6000;
    tierLabel = '三倍满';
  } else if (bestHan >= 8) {
    basePoints = 4000;
    tierLabel = '倍满';
  } else if (bestHan >= 6) {
    basePoints = 3000;
    tierLabel = '跳满';
  } else if (bestHan >= 5 || (bestHan === 4 && fu >= 40) || (bestHan === 3 && fu >= 70)) {
    basePoints = 2000;
    tierLabel = '满贯';
  } else {
    basePoints = fu * Math.pow(2, bestHan + 2);
    if (basePoints >= 2000) {
      basePoints = 2000;
      tierLabel = '满贯';
    }
  }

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
    yaku: bestYaku,
    totalHan: bestHan,
    isYakuman: bestIsYakuman || bestHan >= 13,
    tierLabel,
    totalPoints,
    dealerPay,
    nonDealerPay,
  };
}

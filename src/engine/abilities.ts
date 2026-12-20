import {
  calculateShanten,
  countUkeire,
  evaluateHandWin,
  getTenpaiWaits,
  isCompleteHand,
  tilesToCounts,
  type OpenMeld,
} from './handEval';
import { isSimple, type TileInstance } from './tiles';
import type { CharacterId, RoomRules, SeatWind } from './types';

export interface SuperpowerCutIn {
  id: number;
  seatIndex: number;
  characterId: CharacterId;
  characterName: string;
  abilityName: string;
  quote: string;
  accentColor: string;
}

export type HandAuraLevel = 'none' | 'small' | 'mangan' | 'danger';

export interface HandAuraInfo {
  level: HandAuraLevel;
  label: string;
  estimatedHan: number;
}

export interface NodokaDiscardAdvice {
  bestDiscardIds: string[];
  bestShanten: number;
  bestUkeire: number;
  byTileId: Record<string, { shanten: number; ukeire: number; isBest: boolean }>;
}

/** 原村和【数字免疫】：绝对不受任何对手超能力负面影响 */
export function isImmuneToOpponentAbilities(characterId: CharacterId, rules: RoomRules): boolean {
  return rules.enableSuperpowers && characterId === 'nodoka';
}

/** 判定某位角色是否能看破/免疫东横桃子【稀薄存在 & 隐身立直】（原村和 + 睁眼福路美穗子） */
export function canSeeThroughMomokoStealth(
  characterId: CharacterId,
  mihokoRightEyeOpen: boolean,
  rules: RoomRules,
): boolean {
  if (!rules.enableSuperpowers) return true;
  if (isImmuneToOpponentAbilities(characterId, rules)) return true;
  return characterId === 'mihoko' && mihokoRightEyeOpen;
}

/** 判定一张牌是否为当前表宝牌或赤宝牌（用于松实玄【龙王之爱】与【破碎的祝福】） */
export function isTileDoraOrRed(tile: TileInstance, activeDoraKinds: number[]): boolean {
  return tile.isRed || activeDoraKinds.includes(tile.kind);
}

/** 龙门渕透华【治水透华】触发判定：新局开始时处于末位（第4位）且点数 < 13000 点 */
export function shouldActivateStillWater(
  players: { character: { id: CharacterId }; points: number }[],
  rules: RoomRules,
): number | null {
  if (!rules.enableSuperpowers) return null;
  const toukaIdx = players.findIndex((p) => p.character.id === 'touka');
  if (toukaIdx === -1) return null;

  const toukaPoints = players[toukaIdx].points;
  if (toukaPoints >= 13000) return null;

  const minPoints = Math.min(...players.map((p) => p.points));
  if (toukaPoints <= minPoints) {
    return toukaIdx;
  }
  return null;
}

/** 从现有牌池中抽取 1 张指定牌种（严格守恒，不凭空造牌） */
function pullKindFromPool(pool: TileInstance[], kind: number): TileInstance | null {
  const idx = pool.findIndex((t) => t.kind === kind);
  if (idx === -1) return null;
  return pool.splice(idx, 1)[0];
}

function pullRandomMeldFromPool(pool: TileInstance[]): TileInstance[] | null {
  const suitStarts: number[] = [];
  for (let s = 0; s < 3; s++) {
    for (let n = 0; n <= 6; n++) {
      suitStarts.push(s * 9 + n);
    }
  }
  // 随机打乱尝试顺序
  for (let i = suitStarts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [suitStarts[i], suitStarts[j]] = [suitStarts[j], suitStarts[i]];
  }

  for (const start of suitStarts) {
    const i0 = pool.findIndex((t) => t.kind === start);
    const i1 = pool.findIndex((t) => t.kind === start + 1);
    const i2 = pool.findIndex((t) => t.kind === start + 2);
    if (i0 !== -1 && i1 !== -1 && i2 !== -1) {
      const t0 = pullKindFromPool(pool, start)!;
      const t1 = pullKindFromPool(pool, start + 1)!;
      const t2 = pullKindFromPool(pool, start + 2)!;
      return [t0, t1, t2];
    }
  }
  return null;
}

function pullRandomPairFromPool(pool: TileInstance[], preferSimple = true): TileInstance[] | null {
  const kinds = Array.from({ length: 34 }, (_, i) => i).filter((k) =>
    preferSimple ? isSimple(k) : true,
  );
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  for (const k of kinds) {
    const matches = pool.filter((t) => t.kind === k);
    if (matches.length >= 2) {
      return [pullKindFromPool(pool, k)!, pullKindFromPool(pool, k)!];
    }
  }
  return null;
}

function pullRyanmenFromPool(pool: TileInstance[]): TileInstance[] | null {
  // 好形两面搭子：23, 34, 45, 56, 67, 78（避开 12 / 89 边张）
  const starts: number[] = [];
  for (let s = 0; s < 3; s++) {
    for (let n = 1; n <= 6; n++) {
      starts.push(s * 9 + n);
    }
  }
  for (let i = starts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [starts[i], starts[j]] = [starts[j], starts[i]];
  }
  for (const k of starts) {
    if (pool.some((t) => t.kind === k) && pool.some((t) => t.kind === k + 1)) {
      return [pullKindFromPool(pool, k)!, pullKindFromPool(pool, k + 1)!];
    }
  }
  return null;
}

/** 从剩余牌池构建「宫永咲开局起手必带至少两个对子」13 张手牌（严格 136 张守恒） */
export function buildSakiTwoPairsHandFromPool(pool: TileInstance[]): TileInstance[] | null {
  const backup = [...pool];
  const pair1 = pullRandomPairFromPool(pool, false);
  const pair2 = pullRandomPairFromPool(pool, false);
  if (!pair1 || !pair2 || pool.length < 9) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }
  const rest = pool.splice(0, 9);
  return [...pair1, ...pair2, ...rest];
}

/** 从剩余牌池构建精准「4 向听」13 张手牌（天江衣【魔王的威压】强制压制对手起手，严格 136 张守恒） */
export function buildFourShantenHandFromPool(pool: TileInstance[]): TileInstance[] | null {
  if (pool.length < 13) return null;
  const backup = [...pool];
  const hand: TileInstance[] = [];

  // 第一步：优先从牌池挑选分散、少相邻、少对子的牌，快速逼近 4 向听
  for (let slot = 0; slot < 13; slot++) {
    let bestIdx = 0;
    let bestIsolation = -999;
    const scanLimit = Math.min(pool.length, 48);

    for (let i = 0; i < scanLimit; i++) {
      const cand = pool[i];
      let penalty = 0;
      for (const existing of hand) {
        if (existing.kind === cand.kind) {
          penalty += 5;
        } else if (cand.kind < 27 && existing.kind < 27 && Math.floor(cand.kind / 9) === Math.floor(existing.kind / 9)) {
          const dist = Math.abs(cand.kind - existing.kind);
          if (dist === 1) penalty += 4;
          else if (dist === 2) penalty += 2;
        }
      }
      // 略微加入字牌/幺九分散倾向，避免凑成顺子
      const isolation = (cand.kind >= 27 ? 1 : 0) - penalty;
      if (isolation > bestIsolation) {
        bestIsolation = isolation;
        bestIdx = i;
      }
    }
    hand.push(pool.splice(bestIdx, 1)[0]);
  }

  // 第二步：做最多 24 次单牌微调，精准校准到 4 向听（既不过烂到 6 向听，也绝不优于 4 向听）
  let currentShanten = calculateShanten(hand);
  for (let iter = 0; iter < 24 && currentShanten !== 4; iter++) {
    let improved = false;
    const needWorse = currentShanten < 4;

    for (let hIdx = 0; hIdx < hand.length && !improved; hIdx++) {
      const removed = hand[hIdx];
      const probeLimit = Math.min(pool.length, 32);
      for (let pIdx = 0; pIdx < probeLimit; pIdx++) {
        hand[hIdx] = pool[pIdx];
        const nextSh = calculateShanten(hand);
        const isBetter = needWorse
          ? nextSh > currentShanten && nextSh <= 4
          : nextSh < currentShanten && nextSh >= 4;
        if (isBetter) {
          pool[pIdx] = removed;
          currentShanten = nextSh;
          improved = true;
          break;
        }
      }
      if (!improved) {
        hand[hIdx] = removed;
      }
    }
    if (!improved) break;
  }

  if (hand.length !== 13) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }
  return hand;
}

/** 从剩余牌池构建「好形两向听」13 张手牌（天江衣东4/南4海底领域起手，严格 136 张守恒） */
export function buildGoodShapeRyanshantenFromPool(pool: TileInstance[]): TileInstance[] | null {
  const backup = [...pool];
  const hand: TileInstance[] = [];

  const m1 = pullRandomMeldFromPool(pool);
  const pair = pullRandomPairFromPool(pool, true) ?? pullRandomPairFromPool(pool, false);
  const r1 = pullRyanmenFromPool(pool);
  const r2 = pullRyanmenFromPool(pool);

  if (!m1 || !pair || !r1 || !r2 || pool.length < 4) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }

  hand.push(...m1, ...pair, ...r1, ...r2); // 9 张（1面子 + 1雀头 + 2两面好形搭）

  // 逐张补入 4 张尽量保持向听为 2 的牌，确保最终精准两向听好形
  for (let step = 0; step < 4; step++) {
    let pickIdx = pool.findIndex((cand) => {
      const test = [...hand, cand];
      return calculateShanten(test) >= 2;
    });
    if (pickIdx === -1) pickIdx = 0;
    hand.push(pool.splice(pickIdx, 1)[0]);
  }

  // 若 13 张碰巧连成 1 向听或更低，尝试用牌池中 1 张孤张替换最后一张回落到 2 向听
  if (calculateShanten(hand) !== 2) {
    const last = hand.pop()!;
    const swapIdx = pool.findIndex((cand) => calculateShanten([...hand, cand]) === 2);
    if (swapIdx !== -1) {
      hand.push(pool.splice(swapIdx, 1)[0]);
      pool.push(last);
    } else {
      hand.push(last);
    }
  }

  return hand;
}

/** 从剩余牌池构建「好形一向听」13 张手牌（片冈优希东场 / 治水透华） */
export function buildGoodShapeIishantenFromPool(pool: TileInstance[]): TileInstance[] | null {
  const backup = [...pool];
  const hand: TileInstance[] = [];

  const m1 = pullRandomMeldFromPool(pool);
  const m2 = pullRandomMeldFromPool(pool);
  const pair = pullRandomPairFromPool(pool, true) ?? pullRandomPairFromPool(pool, false);
  const r1 = pullRyanmenFromPool(pool);
  const r2 = pullRyanmenFromPool(pool);

  if (!m1 || !m2 || !pair || !r1 || !r2) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }

  hand.push(...m1, ...m2, ...pair, ...r1, ...r2); // 12 张

  // 挑 1 张不会意外变成听牌的孤张补齐 13 张，确保精准一向听
  let fillerIdx = pool.findIndex((candidate) => {
    const test = [...hand, candidate];
    return calculateShanten(test) === 1;
  });
  if (fillerIdx === -1) fillerIdx = 0;

  if (pool.length === 0) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }

  hand.push(pool.splice(fillerIdx, 1)[0]);
  return hand;
}

/** 从剩余牌池构建 14 张「天和」配牌（片冈优希东场庄家极低概率彩蛋） */
export function buildTenhouHandFromPool(
  pool: TileInstance[],
): { hand13: TileInstance[]; drawn: TileInstance } | null {
  const backup = [...pool];
  const all14: TileInstance[] = [];

  for (let i = 0; i < 4; i++) {
    const m = pullRandomMeldFromPool(pool);
    if (!m) {
      pool.splice(0, pool.length, ...backup);
      return null;
    }
    all14.push(...m);
  }

  const pair = pullRandomPairFromPool(pool, false);
  if (!pair) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }
  all14.push(...pair);

  if (!isCompleteHand(tilesToCounts(all14), 0)) {
    pool.splice(0, pool.length, ...backup);
    return null;
  }

  const drawn = all14.pop()!;
  return { hand13: all14, drawn };
}

/** 宫永咲【对子成面】：从 liveWall 找出手中某对子的第 3 张并交换到牌山顶 */
export function trySakiPairToTripletSwap(
  hand: TileInstance[],
  liveWall: TileInstance[],
  reserveBottomTile: boolean,
): boolean {
  if (liveWall.length <= (reserveBottomTile ? 1 : 0)) return false;
  const counts = tilesToCounts(hand);
  const pairKinds: number[] = [];
  for (let k = 0; k < 34; k++) {
    if (counts[k] === 2) pairKinds.push(k);
  }
  if (pairKinds.length === 0) return false;

  const maxIdx = reserveBottomTile ? liveWall.length - 1 : liveWall.length;
  for (const pk of pairKinds) {
    const idx = liveWall.slice(0, maxIdx).findIndex((t) => t.kind === pk);
    if (idx !== -1) {
      [liveWall[0], liveWall[idx]] = [liveWall[idx], liveWall[0]];
      return true;
    }
  }
  return false;
}

/** 宫永咲【碰后补杠】：若存在已碰副露且牌山有第 4 张（且手中未持有），将该第 4 张换到牌山顶供加杠 */
export function trySakiKakanTileSwap(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  waits: number[],
  reserveBottomTile: boolean,
): boolean {
  if (liveWall.length <= (reserveBottomTile ? 1 : 0)) return false;
  // 若牌山顶本身已经是直接自摸和牌张，不覆盖天然自摸
  if (waits.length > 0 && waits.includes(liveWall[0].kind)) return false;

  const ponKinds = melds
    .filter((m) => m.type === 'pon')
    .map((m) => m.tiles[0].kind)
    .filter((k) => !hand.some((t) => t.kind === k));

  if (ponKinds.length === 0) return false;

  const maxIdx = reserveBottomTile ? liveWall.length - 1 : liveWall.length;
  for (const pk of ponKinds) {
    const idx = liveWall.slice(0, maxIdx).findIndex((t) => t.kind === pk);
    if (idx !== -1) {
      [liveWall[0], liveWall[idx]] = [liveWall[idx], liveWall[0]];
      return true;
    }
  }
  return false;
}

/** 宫永咲【岭上开花】：未听牌开杠补有效张；听牌开杠必定岭上开花 */
export function applySakiRinshanHook(params: {
  hand: TileInstance[];
  melds: OpenMeld[];
  deadWall: TileInstance[];
  liveWall: TileInstance[];
  totalKans: number;
}): { mode: 'win' | 'effective' | 'none' } {
  const { hand, melds, deadWall, liveWall, totalKans } = params;
  const targetSlot = deadWall[totalKans];
  if (!targetSlot) return { mode: 'none' };

  const waits = getTenpaiWaits(hand, melds);

  // 1. 听牌阶段开杠 -> 必定岭上开花
  if (waits.length > 0) {
    if (waits.includes(targetSlot.kind)) {
      return { mode: 'win' };
    }
    // 优先从活牌山中交换（非海底优先）
    const liveIdx = liveWall.findIndex((t) => waits.includes(t.kind));
    if (liveIdx !== -1) {
      [deadWall[totalKans], liveWall[liveIdx]] = [liveWall[liveIdx], deadWall[totalKans]];
      return { mode: 'win' };
    }
    // 再检查剩余未用的岭上牌位
    for (let i = totalKans + 1; i < 4; i++) {
      if (deadWall[i] && waits.includes(deadWall[i].kind)) {
        [deadWall[totalKans], deadWall[i]] = [deadWall[i], deadWall[totalKans]];
        return { mode: 'win' };
      }
    }
    return { mode: 'none' };
  }

  // 2. 未听牌阶段开杠 -> 必定摸到有效进张（降低向听或成刻）
  const baseShanten = calculateShanten(hand, melds);
  const currentShanten = calculateShanten([...hand, targetSlot], melds);
  if (currentShanten < baseShanten) {
    return { mode: 'effective' };
  }

  const pairCounts = tilesToCounts(hand);
  let bestIdx = -1;
  for (let i = 0; i < liveWall.length; i++) {
    const cand = liveWall[i];
    const nextShanten = calculateShanten([...hand, cand], melds);
    if (nextShanten < baseShanten) {
      bestIdx = i;
      break;
    }
    if (bestIdx === -1 && pairCounts[cand.kind] === 2) {
      bestIdx = i;
    }
  }

  if (bestIdx !== -1) {
    [deadWall[totalKans], liveWall[bestIdx]] = [liveWall[bestIdx], deadWall[totalKans]];
    return { mode: 'effective' };
  }
  return { mode: 'none' };
}

/** 原村和【牌效导航】：计算手牌中所有弃牌的向听数与有效进张枚数，标出最优解 */
export function analyzeNodokaDiscards(
  hand: TileInstance[],
  drawnTile: TileInstance | null,
  melds: OpenMeld[],
  visibleCounts: number[],
  forbiddenKinds: number[] = [],
): NodokaDiscardAdvice {
  const all = drawnTile ? [...hand, drawnTile] : [...hand];
  const byTileId: NodokaDiscardAdvice['byTileId'] = {};

  let bestShanten = 99;
  let bestUkeire = -1;

  const evals: { id: string; shanten: number; ukeire: number; allowed: boolean }[] = [];
  for (const tile of all) {
    const allowed = !forbiddenKinds.includes(tile.kind);
    const rem = all.filter((t) => t.id !== tile.id);
    const { shanten, ukeire } = countUkeire(rem, melds, visibleCounts);
    evals.push({ id: tile.id, shanten, ukeire, allowed });
    if (allowed) {
      if (shanten < bestShanten || (shanten === bestShanten && ukeire > bestUkeire)) {
        bestShanten = shanten;
        bestUkeire = ukeire;
      }
    }
  }

  const bestDiscardIds: string[] = [];
  for (const e of evals) {
    const isBest = e.allowed && e.shanten === bestShanten && e.ukeire === bestUkeire;
    if (isBest) bestDiscardIds.push(e.id);
    byTileId[e.id] = { shanten: e.shanten, ukeire: e.ukeire, isBest };
  }

  return { bestDiscardIds, bestShanten, bestUkeire, byTileId };
}

/** 天江衣【手牌感应】：从对手手牌气场感知大牌/小牌倾向 */
export function evaluateHandAura(params: {
  hand: TileInstance[];
  melds: OpenMeld[];
  isRiichi: boolean;
  doraKinds: number[];
}): HandAuraInfo {
  const { hand, melds, isRiichi, doraKinds } = params;
  const shanten = calculateShanten(hand, melds);
  const all = [...hand, ...melds.flatMap((m) => m.tiles)];

  let estHan = isRiichi ? 1 : 0;
  for (const t of all) {
    for (const dk of doraKinds) {
      if (t.kind === dk) estHan++;
    }
    if (t.isRed) estHan++;
  }

  // 检查是否明显在做染手（混一色/清一色）
  const suitCounts = [0, 0, 0];
  let honors = 0;
  for (const t of all) {
    if (t.kind >= 27) honors++;
    else suitCounts[Math.floor(t.kind / 9)]++;
  }
  const maxSuit = Math.max(...suitCounts);
  if (maxSuit + honors >= Math.max(10, all.length - 2)) {
    estHan += honors === 0 ? 5 : 2;
  }

  // 役牌刻子
  const counts = tilesToCounts(all);
  for (let k = 31; k <= 33; k++) {
    if (counts[k] >= 3) estHan += 1;
  }

  // 距离听牌还远且无大牌苗头
  if (shanten >= 3 && estHan < 3 && !isRiichi) {
    return { level: 'none', label: '气场平静', estimatedHan: estHan };
  }
  if (estHan >= 6) {
    return { level: 'danger', label: '高危大牌', estimatedHan: estHan };
  }
  if (estHan >= 4 || (isRiichi && estHan >= 3)) {
    return { level: 'mangan', label: '满贯气场', estimatedHan: estHan };
  }
  return { level: 'small', label: '小牌倾向', estimatedHan: Math.max(1, estHan) };
}

/** 竹井久【恶听】判定：嵌张 / 单骑 / 或全部听牌张未见总数 <= 2 枚 */
export function checkHisaBadWait(params: {
  hand: TileInstance[];
  melds: OpenMeld[];
  visibleCounts: number[];
}): { isBadWait: boolean; reason: string; waits: number[] } {
  const { hand, melds, visibleCounts } = params;
  const waits = getTenpaiWaits(hand, melds);
  if (waits.length === 0) return { isBadWait: false, reason: '', waits: [] };

  const handCounts = tilesToCounts(hand);

  // 1. 所听牌合计未见枚数 <= 2
  let totalRemain = 0;
  for (const w of waits) {
    const used = visibleCounts[w] + handCounts[w];
    totalRemain += Math.max(0, 4 - used);
  }
  if (totalRemain <= 2) {
    return { isBadWait: true, reason: `绝张恶听（余 ${totalRemain} 枚）`, waits };
  }

  // 2. 单张听牌时检测是否为单骑或嵌张
  if (waits.length === 1) {
    const w = waits[0];
    // 单骑：加上 w 后，减去 2 张 w 剩余牌能完全拆成面子（即 w 做雀头）
    const testCounts = [...handCounts];
    testCounts[w]++;
    if (testCounts[w] >= 2) {
      testCounts[w] -= 2;
      // 如果剩 0 牌（4副露裸单骑）或剩余全为面子
      const remainingSum = testCounts.reduce((a, b) => a + b, 0);
      if (remainingSum === 0 || isPureMelds(testCounts)) {
        return { isBadWait: true, reason: '单骑恶听', waits };
      }
    }

    // 嵌张：数牌 2..8 且手牌含有 w-1 与 w+1
    if (w < 27) {
      const n = w % 9;
      if (n >= 1 && n <= 7 && handCounts[w - 1] >= 1 && handCounts[w + 1] >= 1) {
        return { isBadWait: true, reason: '嵌张恶听', waits };
      }
    }
  }

  return { isBadWait: false, reason: '', waits };
}

function isPureMelds(counts: number[]): boolean {
  for (let k = 27; k < 34; k++) {
    if (counts[k] !== 0 && counts[k] !== 3) return false;
  }
  for (let s = 0; s < 3; s++) {
    const slice = counts.slice(s * 9, s * 9 + 9);
    const sum = slice.reduce((a, b) => a + b, 0);
    if (sum % 3 !== 0) return false;
    if (!canSplitMelds(slice, 0)) return false;
  }
  return true;
}

function canSplitMelds(arr: number[], idx: number): boolean {
  while (idx < 9 && arr[idx] === 0) idx++;
  if (idx === 9) return true;
  if (arr[idx] >= 3) {
    arr[idx] -= 3;
    if (canSplitMelds(arr, idx)) {
      arr[idx] += 3;
      return true;
    }
    arr[idx] += 3;
  }
  if (idx <= 6 && arr[idx + 1] > 0 && arr[idx + 2] > 0) {
    arr[idx]--;
    arr[idx + 1]--;
    arr[idx + 2]--;
    if (canSplitMelds(arr, idx)) {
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

/** 龙门渕透华【欢迎光临】判定：立直时（不含一发/自摸/里宝牌）确定最小番数 >= 4 番 */
export function isToukaWelcomeEligible(params: {
  hand13: TileInstance[];
  melds: OpenMeld[];
  seatWind: SeatWind;
  roundWind: 'east' | 'south' | 'west';
  doraKinds: number[];
  openTanyao: boolean;
  isDealer: boolean;
}): boolean {
  const { hand13, melds, seatWind, roundWind, doraKinds, openTanyao, isDealer } = params;
  const waits = getTenpaiWaits(hand13, melds);
  if (waits.length === 0) return false;

  let minGuaranteedHan = Infinity;
  for (const w of waits) {
    const dummyWin: TileInstance = { id: 'dummy', code: '1m', kind: w, isRed: false };
    const res = evaluateHandWin({
      concealedTiles: [...hand13, dummyWin],
      melds,
      winTile: dummyWin,
      isTsumo: false,
      isRiichi: true,
      isIppatsu: false,
      isLastTile: false,
      isRinshan: false,
      isChankan: false,
      openTanyao,
      isDealer,
      seatWind,
      roundWind,
      doraKinds,
    });
    if (res.valid) {
      minGuaranteedHan = Math.min(minGuaranteedHan, res.totalHan);
    }
  }
  return minGuaranteedHan !== Infinity && minGuaranteedHan >= 4;
}

/** 从 liveWall 中将一张有效进张换到牌山顶（供逆境进张 / 原村和微幅牌效 / 海底领域辅助） */
export function swapEffectiveTileToFront(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  reserveBottomTile: boolean,
): boolean {
  const maxIdx = reserveBottomTile ? liveWall.length - 1 : liveWall.length;
  if (maxIdx <= 0) return false;
  const baseShanten = calculateShanten(hand, melds);

  // 如果牌山顶本身已经是有效张则无需交换
  if (calculateShanten([...hand, liveWall[0]], melds) < baseShanten) {
    return true;
  }

  for (let i = 1; i < maxIdx; i++) {
    if (calculateShanten([...hand, liveWall[i]], melds) < baseShanten) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }
  return false;
}

/** 从 liveWall 中将一张听牌和牌张换到牌山顶（供竹井久恶听 / 透华一发 / 天江衣海底） */
export function swapWinningTileToFront(
  waits: number[],
  liveWall: TileInstance[],
  preferNonBottom: boolean,
): boolean {
  if (waits.length === 0 || liveWall.length === 0) return false;
  if (waits.includes(liveWall[0].kind)) return true;

  // 若海底锁了牌，优先拿非海底同名牌；若只剩海底那 1 张也允许先触发者取走
  const limit = preferNonBottom && liveWall.length > 1 ? liveWall.length - 1 : liveWall.length;
  let idx = liveWall.slice(0, limit).findIndex((t) => waits.includes(t.kind));
  if (idx === -1 && preferNonBottom) {
    idx = liveWall.findIndex((t) => waits.includes(t.kind));
  }
  if (idx !== -1) {
    [liveWall[0], liveWall[idx]] = [liveWall[idx], liveWall[0]];
    return true;
  }
  return false;
}

/** 天江衣【海底领域】压制：让对手摸牌尽量避开和牌张与有效进张 */
export function suppressOpponentDraw(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
): boolean {
  if (liveWall.length <= 2) return false;
  const baseShanten = calculateShanten(hand, melds);
  const waits = getTenpaiWaits(hand, melds);

  const top = liveWall[0];
  const topIsGood =
    waits.includes(top.kind) || calculateShanten([...hand, top], melds) < baseShanten;
  if (!topIsGood) return false;

  // 从牌山深处找一张不改善向听也不和牌的牌替换到顶部（避开海底最后1张）
  for (let i = liveWall.length - 2; i >= 1; i--) {
    const cand = liveWall[i];
    if (!waits.includes(cand.kind) && calculateShanten([...hand, cand], melds) >= baseShanten) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }
  return false;
}

/**
 * 天江衣【地狱一向听】：海底领域期间，受影响且仍为门前清的对手无法通过摸牌进入听牌（或和牌），
 * 会一直卡在一向听无法进张，必须通过吃/碰/明杠副露才能破局（原村和免疫）。
 * 严格遵守 136 张牌守恒：仅将牌山顶会令其听牌的牌与牌山深处非听牌张互换。
 */
export function enforceHellIishantenDraw(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
): boolean {
  if (liveWall.length <= 1) return false;
  if (calculateShanten([...hand, liveWall[0]], melds) > 0) return false;

  // 优先避开牌山末尾最后 1 张（留给天江衣的海底牌）
  for (let i = liveWall.length - 2; i >= 1; i--) {
    if (calculateShanten([...hand, liveWall[i]], melds) >= 1) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }
  // 兜底：若前面全是听牌张，再检查最后 1 张
  const lastIdx = liveWall.length - 1;
  if (lastIdx >= 1 && calculateShanten([...hand, liveWall[lastIdx]], melds) >= 1) {
    [liveWall[0], liveWall[lastIdx]] = [liveWall[lastIdx], liveWall[0]];
    return true;
  }
  return false;
}

/** 天江衣【地狱一向听】暗杠岭上拦截：门前清暗杠仍属门清，同样不能通过岭上牌进入听牌 */
export function enforceHellIishantenRinshan(
  hand: TileInstance[],
  melds: OpenMeld[],
  deadWall: TileInstance[],
  liveWall: TileInstance[],
  totalKans: number,
): boolean {
  const rinshan = deadWall[totalKans];
  if (!rinshan || liveWall.length === 0) return false;
  if (calculateShanten([...hand, rinshan], melds) > 0) return false;

  for (let i = liveWall.length - 2; i >= 0; i--) {
    if (calculateShanten([...hand, liveWall[i]], melds) >= 1) {
      [deadWall[totalKans], liveWall[i]] = [liveWall[i], deadWall[totalKans]];
      return true;
    }
  }
  return false;
}

/** 松实玄【龙王之爱】：起手从剩余牌山优先吸引 2~3 张表宝牌或赤宝牌（严格 136 张牌守恒） */
export function buildKuroDoraHandFromPool(
  pool: TileInstance[],
  activeDoraKinds: number[],
): TileInstance[] | null {
  if (pool.length < 13) return null;
  const targetDoras = Math.random() < 0.55 ? 3 : 2;
  const picked: TileInstance[] = [];

  for (let i = pool.length - 1; i >= 0 && picked.length < targetDoras; i--) {
    if (isTileDoraOrRed(pool[i], activeDoraKinds)) {
      picked.push(pool.splice(i, 1)[0]);
    }
  }

  while (picked.length < 13 && pool.length > 0) {
    picked.push(pool.shift()!);
  }
  return picked;
}

/** 松实玄【龙王之爱】：摸牌阶段从牌山优先吸取表宝牌 / 赤宝牌 */
export function tryKuroDoraDrawSwap(
  liveWall: TileInstance[],
  activeDoraKinds: number[],
  reserveBottom: boolean,
): boolean {
  if (liveWall.length <= 1) return false;
  if (isTileDoraOrRed(liveWall[0], activeDoraKinds)) return false;

  const limit = reserveBottom && liveWall.length > 1 ? liveWall.length - 1 : liveWall.length;
  for (let i = 1; i < limit; i++) {
    if (isTileDoraOrRed(liveWall[i], activeDoraKinds)) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }
  return false;
}

/** 福路美穗子【右眼睁开】：扫描其他三家（含隐身东横桃子！）当前所有听牌荣和危张 */
export function getOpponentDangerKinds(
  players: { seatIndex: number; hand: TileInstance[]; melds: OpenMeld[] }[],
  selfSeatIndex: number,
): Set<number> {
  const danger = new Set<number>();
  for (const opp of players) {
    if (opp.seatIndex === selfSeatIndex) continue;
    const expected = 13 - opp.melds.length * 3;
    if (opp.hand.length !== expected) continue;
    const waits = getTenpaiWaits(opp.hand, opp.melds);
    for (const w of waits) {
      danger.add(w);
    }
  }
  return danger;
}

/** 福路美穗子【右眼睁开】：摸牌时优先避开他家铳牌（优先换为安全有效张，其次任意安全牌） */
export function swapSafeTileToFront(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  dangerKinds: Set<number>,
  reserveBottom: boolean,
): boolean {
  if (dangerKinds.size === 0 || liveWall.length <= 1) return false;
  const myWaits = getTenpaiWaits(hand, melds);
  const top = liveWall[0];
  if (!dangerKinds.has(top.kind) || myWaits.includes(top.kind)) return false;

  const baseShanten = calculateShanten(hand, melds);
  const limit = reserveBottom && liveWall.length > 1 ? liveWall.length - 1 : liveWall.length;

  let fallbackSafeIdx = -1;
  for (let i = 1; i < limit; i++) {
    const cand = liveWall[i];
    if (dangerKinds.has(cand.kind)) continue;
    if (fallbackSafeIdx === -1) fallbackSafeIdx = i;
    if (calculateShanten([...hand, cand], melds) < baseShanten) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }

  if (fallbackSafeIdx !== -1) {
    [liveWall[0], liveWall[fallbackSafeIdx]] = [liveWall[fallbackSafeIdx], liveWall[0]];
    return true;
  }
  return false;
}

/**
 * 高鸭稳乃【深山夺牌】：剩余牌山 <= 28 枚进入深山，从牌山深处反向检索和牌张 / 有效张换至牌山顶。
 * 在有天江衣同桌的对局中（protectHaiteiBottom = true），严格不触碰最后 1 张海底牌！
 */
export function swapDeepMountainTileToFront(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  protectHaiteiBottom: boolean,
): boolean {
  if (liveWall.length <= 1) return false;
  const maxIdx = protectHaiteiBottom ? liveWall.length - 2 : liveWall.length - 1;
  if (maxIdx < 1) return false;

  const waits = getTenpaiWaits(hand, melds);
  if (waits.length > 0) {
    if (waits.includes(liveWall[0].kind)) return true;
    for (let i = maxIdx; i >= 1; i--) {
      if (waits.includes(liveWall[i].kind)) {
        [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
        return true;
      }
    }
    return false;
  }

  const baseShanten = calculateShanten(hand, melds);
  if (calculateShanten([...hand, liveWall[0]], melds) < baseShanten) return true;
  for (let i = maxIdx; i >= 1; i--) {
    if (calculateShanten([...hand, liveWall[i]], melds) < baseShanten) {
      [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
      return true;
    }
  }
  return false;
}

/**
 * 园城寺怜【二巡先 · 改写未来】：扫描牌山前方最多 6 枚牌，将最优和牌张或降向听最高牌效张锁定至下次摸牌位。
 * 严格遵守 136 张牌守恒，并保留天江衣海底牌边界。
 */
export function applyTokiFutureRewriteDraw(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  reserveBottom: boolean,
): boolean {
  if (liveWall.length <= 1) return false;
  const limit = reserveBottom && liveWall.length > 1 ? liveWall.length - 1 : liveWall.length;
  const scanLen = Math.min(6, limit);
  if (scanLen <= 1) return false;

  const waits = getTenpaiWaits(hand, melds);
  if (waits.length > 0) {
    for (let i = 0; i < scanLen; i++) {
      if (waits.includes(liveWall[i].kind)) {
        if (i !== 0) [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
        return true;
      }
    }
    return false;
  }

  const baseShanten = calculateShanten(hand, melds);
  let bestIdx = 0;
  let bestShanten = Infinity;

  for (let i = 0; i < scanLen; i++) {
    const sh = calculateShanten([...hand, liveWall[i]], melds);
    if (sh < bestShanten) {
      bestShanten = sh;
      bestIdx = i;
    }
  }

  if (bestIdx !== 0 && bestShanten <= baseShanten) {
    [liveWall[0], liveWall[bestIdx]] = [liveWall[bestIdx], liveWall[0]];
    return true;
  }
  return bestShanten < baseShanten;
}

/** 清水谷龙华【无极天】触发判定（方案 A：普通开局 35%；后半程 / 落后≥6000 点 85%；同桌园城寺怜 100%） */
export function evaluateRyuukaResonance(params: {
  players: readonly { character: { id: CharacterId }; points: number }[];
  seatIndex: number;
  matchLength: RoomRules['matchLength'];
  roundWind: 'east' | 'south' | 'west';
  roundNumber: number;
  rules: RoomRules;
}): { active: boolean; reason: string } {
  const { players, seatIndex, matchLength, roundWind, roundNumber, rules } = params;
  if (!rules.enableSuperpowers || players[seatIndex]?.character.id !== 'ryuuka') {
    return { active: false, reason: '' };
  }
  if (players.some((p, i) => i !== seatIndex && p.character.id === 'toki')) {
    return { active: true, reason: '同桌园城寺怜 · 膝枕共鸣' };
  }
  const isLateRound =
    (matchLength === 'east' && roundWind === 'east' && roundNumber >= 3) ||
    roundWind === 'south' ||
    roundWind === 'west';
  const maxPts = Math.max(...players.map((p) => p.points));
  const isBehind = maxPts - players[seatIndex].points >= 6000;
  if (isLateRound) {
    return Math.random() < 0.85
      ? { active: true, reason: '后半程觉醒' }
      : { active: false, reason: '' };
  }
  if (isBehind) {
    return Math.random() < 0.85
      ? { active: true, reason: '逆风觉醒' }
      : { active: false, reason: '' };
  }
  return Math.random() < 0.35
    ? { active: true, reason: '小学传承觉醒' }
    : { active: false, reason: '' };
}

const RYUUKA_KOKUSHI_KINDS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pullExactCountFromPool(
  pool: TileInstance[],
  kind: number,
  count: number,
): TileInstance[] | null {
  const matching = pool.filter((t) => t.kind === kind).length;
  if (matching < count) return null;
  const out: TileInstance[] = [];
  for (let i = 0; i < count; i++) {
    const t = pullKindFromPool(pool, kind);
    if (t) out.push(t);
  }
  if (out.length !== count) {
    pool.push(...out);
    return null;
  }
  return out;
}

function pullSuitSequenceFromPool(
  pool: TileInstance[],
  excludedKinds: Set<number>,
): TileInstance[] | null {
  const starts: number[] = [];
  for (const suitBase of [0, 9, 18]) {
    for (let offset = 0; offset <= 6; offset++) {
      starts.push(suitBase + offset);
    }
  }
  for (const s of shuffleArray(starts)) {
    if (excludedKinds.has(s) || excludedKinds.has(s + 1) || excludedKinds.has(s + 2)) continue;
    const t1 = pullKindFromPool(pool, s);
    const t2 = pullKindFromPool(pool, s + 1);
    const t3 = pullKindFromPool(pool, s + 2);
    if (t1 && t2 && t3) return [t1, t2, t3];
    if (t1) pool.push(t1);
    if (t2) pool.push(t2);
    if (t3) pool.push(t3);
  }
  return null;
}

function pullSuitTaatsuFromPool(
  pool: TileInstance[],
  excludedKinds: Set<number>,
): TileInstance[] | null {
  const candidates: [number, number][] = [];
  for (const suitBase of [0, 9, 18]) {
    for (let offset = 1; offset <= 6; offset++) {
      candidates.push([suitBase + offset, suitBase + offset + 1]);
    }
    for (let offset = 0; offset <= 7; offset += 7) {
      candidates.push([suitBase + offset, suitBase + offset + 1]);
    }
  }
  for (const [k1, k2] of shuffleArray(candidates)) {
    if (excludedKinds.has(k1) || excludedKinds.has(k2)) continue;
    const t1 = pullKindFromPool(pool, k1);
    const t2 = pullKindFromPool(pool, k2);
    if (t1 && t2) return [t1, t2];
    if (t1) pool.push(t1);
    if (t2) pool.push(t2);
  }
  return null;
}

function isIsolatedFromKinds(kind: number, existingKinds: Set<number>): boolean {
  if (existingKinds.has(kind)) return false;
  if (kind >= 27) return true;
  const suitBase = Math.floor(kind / 9) * 9;
  const rank = kind - suitBase;
  for (let delta = -2; delta <= 2; delta++) {
    const r = rank + delta;
    if (r >= 0 && r <= 8 && existingKinds.has(suitBase + r)) return false;
  }
  return true;
}

function pullIsolatedFiller(
  pool: TileInstance[],
  usedKinds: Set<number>,
  nonYaochuuOnly = false,
): TileInstance | null {
  const indices = shuffleArray(pool.map((_, i) => i));
  for (const idx of indices) {
    const k = pool[idx].kind;
    if (nonYaochuuOnly && RYUUKA_KOKUSHI_KINDS.includes(k)) continue;
    if (isIsolatedFromKinds(k, usedKinds)) {
      return pool.splice(idx, 1)[0];
    }
  }
  for (const idx of indices) {
    const k = pool[idx].kind;
    if (nonYaochuuOnly && RYUUKA_KOKUSHI_KINDS.includes(k)) continue;
    if (!usedKinds.has(k)) {
      return pool.splice(idx, 1)[0];
    }
  }
  return null;
}

function tryBuildDaisangenShanten(
  pool: TileInstance[],
  targetShanten: 1 | 2,
): TileInstance[] | null {
  const picked: TileInstance[] = [];
  const dragons = shuffleArray([31, 32, 33]);
  const countsNeeded = targetShanten === 1 ? [3, 3, 2] : [3, 2, 2];
  for (let i = 0; i < 3; i++) {
    const chunk = pullExactCountFromPool(pool, dragons[i], countsNeeded[i]);
    if (!chunk) {
      pool.push(...picked);
      return null;
    }
    picked.push(...chunk);
  }
  const used = new Set<number>([31, 32, 33]);

  // 1 组非三元牌雀头/对子（优先数牌便于搭子隔离）
  const pairCandidates = shuffleArray(Array.from({ length: 34 }, (_, k) => k)).filter(
    (k) => !used.has(k),
  );
  let pairAdded = false;
  for (const k of pairCandidates) {
    const pair = pullExactCountFromPool(pool, k, 2);
    if (pair) {
      picked.push(...pair);
      used.add(k);
      pairAdded = true;
      break;
    }
  }
  if (!pairAdded) {
    pool.push(...picked);
    return null;
  }

  // 1 组隔离两面/边张搭子
  const taatsuExclude = new Set<number>();
  for (const k of used) {
    if (k < 27) {
      const sb = Math.floor(k / 9) * 9;
      for (let d = -2; d <= 2; d++) {
        const nk = k + d;
        if (nk >= sb && nk <= sb + 8) taatsuExclude.add(nk);
      }
    } else {
      taatsuExclude.add(k);
    }
  }
  const taatsu = pullSuitTaatsuFromPool(pool, taatsuExclude);
  if (!taatsu) {
    pool.push(...picked);
    return null;
  }
  picked.push(...taatsu);
  for (const t of taatsu) used.add(t.kind);

  // 1 张（一向听）或 2 张（两向听）隔离孤张
  const fillerCount = targetShanten === 1 ? 1 : 2;
  for (let i = 0; i < fillerCount; i++) {
    const f = pullIsolatedFiller(pool, used);
    if (!f) {
      pool.push(...picked);
      return null;
    }
    picked.push(f);
    used.add(f.kind);
  }
  if (picked.length !== 13 || calculateShanten(picked) !== targetShanten) {
    pool.push(...picked);
    return null;
  }
  return picked;
}

function tryBuildSuuankouShanten(
  pool: TileInstance[],
  targetShanten: 1 | 2,
): TileInstance[] | null {
  const picked: TileInstance[] = [];
  const used = new Set<number>();
  const allKinds = shuffleArray(Array.from({ length: 34 }, (_, k) => k));
  const tripNeed = targetShanten === 1 ? 2 : 1;
  const pairNeed = targetShanten === 1 ? 3 : 4;
  let trips = 0;
  let pairs = 0;

  for (const k of allKinds) {
    if (trips >= tripNeed) break;
    const chunk = pullExactCountFromPool(pool, k, 3);
    if (chunk) {
      picked.push(...chunk);
      used.add(k);
      trips++;
    }
  }
  for (const k of allKinds) {
    if (pairs >= pairNeed) break;
    if (used.has(k)) continue;
    const chunk = pullExactCountFromPool(pool, k, 2);
    if (chunk) {
      picked.push(...chunk);
      used.add(k);
      pairs++;
    }
  }
  if (trips < tripNeed || pairs < pairNeed) {
    pool.push(...picked);
    return null;
  }

  const fillerCount = targetShanten === 1 ? 1 : 2;
  for (let i = 0; i < fillerCount; i++) {
    const f = pullIsolatedFiller(pool, used);
    if (!f) {
      pool.push(...picked);
      return null;
    }
    picked.push(f);
    used.add(f.kind);
  }
  // 四暗刻两向听（1暗刻+4对子+2孤张）虽然七对子向听为1，但标准/四暗刻向听严格为2，不能被误拒
  const sh = calculateShanten(picked);
  if (picked.length !== 13 || sh < 1 || sh > targetShanten) {
    pool.push(...picked);
    return null;
  }
  return picked;
}

function tryBuildFourWindsShanten(
  pool: TileInstance[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
  targetShanten: 1 | 2,
): TileInstance[] | null {
  const picked: TileInstance[] = [];
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const preferred = Array.from(
    new Set([windKindMap[seatWind], windKindMap[roundWind], ...shuffleArray([27, 28, 29, 30])]),
  );
  const countsNeeded = targetShanten === 1 ? [3, 3, 2, 1] : [3, 2, 2, 1];
  for (let i = 0; i < 4; i++) {
    const chunk = pullExactCountFromPool(pool, preferred[i], countsNeeded[i]);
    if (!chunk) {
      pool.push(...picked);
      return null;
    }
    picked.push(...chunk);
  }
  const used = new Set<number>([27, 28, 29, 30]);

  const meld = pullSuitSequenceFromPool(pool, used);
  if (!meld) {
    pool.push(...picked);
    return null;
  }
  picked.push(...meld);
  for (const t of meld) used.add(t.kind);

  const fillerCount = targetShanten === 1 ? 1 : 2;
  for (let i = 0; i < fillerCount; i++) {
    const f = pullIsolatedFiller(pool, used);
    if (!f) {
      pool.push(...picked);
      return null;
    }
    picked.push(f);
    used.add(f.kind);
  }
  if (picked.length !== 13 || calculateShanten(picked) !== targetShanten) {
    pool.push(...picked);
    return null;
  }
  return picked;
}

function tryBuildKokushiShanten(
  pool: TileInstance[],
  targetShanten: 1 | 2,
): TileInstance[] | null {
  const picked: TileInstance[] = [];
  const uniqueNeed = targetShanten === 1 ? 11 : 10;
  const shuffledYaochuu = shuffleArray(RYUUKA_KOKUSHI_KINDS);
  const chosenKinds: number[] = [];

  for (const k of shuffledYaochuu) {
    if (chosenKinds.length >= uniqueNeed) break;
    const t = pullKindFromPool(pool, k);
    if (t) {
      picked.push(t);
      chosenKinds.push(k);
    }
  }
  if (chosenKinds.length < uniqueNeed) {
    pool.push(...picked);
    return null;
  }

  let paired = false;
  for (const k of shuffleArray(chosenKinds)) {
    const dup = pullKindFromPool(pool, k);
    if (dup) {
      picked.push(dup);
      paired = true;
      break;
    }
  }
  if (!paired) {
    pool.push(...picked);
    return null;
  }

  const used = new Set<number>(chosenKinds);
  const fillerCount = targetShanten === 1 ? 1 : 2;
  for (let i = 0; i < fillerCount; i++) {
    const f = pullIsolatedFiller(pool, used, true);
    if (!f) {
      pool.push(...picked);
      return null;
    }
    picked.push(f);
    used.add(f.kind);
  }
  if (picked.length !== 13 || calculateShanten(picked) !== targetShanten) {
    pool.push(...picked);
    return null;
  }
  return picked;
}

/**
 * 清水谷龙华【无极天 · 役满天资】起手配牌：
 * 从真实牌池中严格构建 13 张役满一向听或两向听手牌（大三元 / 四暗刻 / 四喜和 / 国士无双）。
 * 所有失败尝试都会将牌完整归还牌池，保证 136 张牌绝对守恒。
 */
export function buildRyuukaMugenTenHandFromPool(
  pool: TileInstance[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
): TileInstance[] | null {
  if (pool.length < 13) return null;
  const preferredShanten: 1 | 2 = Math.random() < 0.5 ? 1 : 2;
  const shantenOrder: (1 | 2)[] = preferredShanten === 1 ? [1, 2] : [2, 1];
  const routes = shuffleArray<('daisangen' | 'suuankou' | 'winds' | 'kokushi')>([
    'daisangen',
    'suuankou',
    'winds',
    'kokushi',
  ]);

  for (const targetShanten of shantenOrder) {
    for (const route of routes) {
      let hand: TileInstance[] | null = null;
      if (route === 'daisangen') {
        hand = tryBuildDaisangenShanten(pool, targetShanten);
      } else if (route === 'suuankou') {
        hand = tryBuildSuuankouShanten(pool, targetShanten);
      } else if (route === 'winds') {
        hand = tryBuildFourWindsShanten(pool, seatWind, roundWind, targetShanten);
      } else {
        hand = tryBuildKokushiShanten(pool, targetShanten);
      }
      if (hand) return hand;
    }
  }
  return null;
}

/**
 * 清水谷龙华【无极天 · 役满天资】摸牌加速：
 * 优先推进国士无双、四喜和、大三元/役牌刻子与四暗刻成刻，否则回退标准有效进张。
 */
export function swapRyuukaYakumanTileToFront(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
  reserveBottom: boolean,
): boolean {
  if (liveWall.length <= 1) return false;
  const maxIdx = reserveBottom ? liveWall.length - 2 : liveWall.length - 1;
  if (maxIdx < 0) return false;

  const counts = tilesToCounts(hand);
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const dragonSet = new Set([31, 32, 33]);
  const valuableHonorSet = new Set([31, 32, 33, windKindMap[seatWind], windKindMap[roundWind]]);

  const swapWallIdxToFront = (idx: number): boolean => {
    if (idx < 0 || idx > maxIdx) return false;
    if (idx > 0) {
      const picked = liveWall.splice(idx, 1)[0];
      liveWall.unshift(picked);
    }
    return true;
  };

  // 0. 国士无双倾向：若门前清且幺九种数 >= 8，优先补缺幺九（或补雀头）
  if (melds.length === 0) {
    let uniqueYaochuu = 0;
    let hasYaochuuPair = false;
    const missingYaochuu: number[] = [];
    for (const k of RYUUKA_KOKUSHI_KINDS) {
      if (counts[k] >= 1) uniqueYaochuu++;
      else missingYaochuu.push(k);
      if (counts[k] >= 2) hasYaochuuPair = true;
    }
    if (uniqueYaochuu >= 8) {
      if (missingYaochuu.length > 0) {
        const idx = liveWall.findIndex(
          (t, i) => i <= maxIdx && missingYaochuu.includes(t.kind),
        );
        if (idx !== -1) return swapWallIdxToFront(idx);
      }
      if (!hasYaochuuPair) {
        const idx = liveWall.findIndex(
          (t, i) => i <= maxIdx && RYUUKA_KOKUSHI_KINDS.includes(t.kind) && counts[t.kind] === 1,
        );
        if (idx !== -1) return swapWallIdxToFront(idx);
      }
    }
  }

  // 1. 四喜和倾向：若东南西北合计 >= 6 张或已有多组风牌对子/刻子，优先凑风牌
  const windKinds = [27, 28, 29, 30];
  const windTotal = windKinds.reduce((sum, k) => sum + counts[k], 0);
  const windGroups = windKinds.filter((k) => counts[k] >= 2).length;
  if (windTotal >= 6 || windGroups >= 2) {
    const windNeedTriplet = windKinds.filter((k) => counts[k] === 2);
    if (windNeedTriplet.length > 0) {
      const idx = liveWall.findIndex(
        (t, i) => i <= maxIdx && windNeedTriplet.includes(t.kind),
      );
      if (idx !== -1) return swapWallIdxToFront(idx);
    }
    const windNeedPair = windKinds.filter((k) => counts[k] === 1);
    if (windNeedPair.length > 0) {
      const idx = liveWall.findIndex(
        (t, i) => i <= maxIdx && windNeedPair.includes(t.kind),
      );
      if (idx !== -1) return swapWallIdxToFront(idx);
    }
  }

  // 2. 优先把已有三元/役牌对子凑成暗刻
  const honorPairs = Array.from(valuableHonorSet).filter((k) => counts[k] === 2);
  if (honorPairs.length > 0) {
    const idx = liveWall.findIndex(
      (t, i) => i <= maxIdx && honorPairs.includes(t.kind),
    );
    if (idx !== -1) return swapWallIdxToFront(idx);
  }

  // 3. 大三元倾向：若已有至少 1 组三元牌对子/刻子，优先摸入其他三元牌
  const dragonGroups = [31, 32, 33].filter((k) => counts[k] >= 2).length;
  if (dragonGroups >= 1) {
    const idx = liveWall.findIndex(
      (t, i) => i <= maxIdx && dragonSet.has(t.kind) && counts[t.kind] < 3,
    );
    if (idx !== -1) return swapWallIdxToFront(idx);
  }

  // 4. 四暗刻 / 对对和倾向：手牌已有 >= 2 组对子/刻子时优先给对子补第 3 张成刻
  const allPairs: number[] = [];
  for (let k = 0; k < 34; k++) {
    if (counts[k] === 2) allPairs.push(k);
  }
  if (allPairs.length >= 2) {
    const idx = liveWall.findIndex(
      (t, i) => i <= maxIdx && allPairs.includes(t.kind),
    );
    if (idx !== -1) return swapWallIdxToFront(idx);
  }

  // 4. 混一色 / 清一色倾向：若某单一花色占比高，优先摸入该花色且不恶化向听的牌
  const suitCounts = [0, 0, 0];
  for (let k = 0; k < 27; k++) {
    suitCounts[Math.floor(k / 9)] += counts[k];
  }
  const bestSuit = suitCounts.indexOf(Math.max(...suitCounts));
  if (suitCounts[bestSuit] >= 6) {
    const baseShanten = calculateShanten(hand, melds);
    const minK = bestSuit * 9;
    const maxK = minK + 8;
    const idx = liveWall.findIndex((t, i) => {
      if (i > maxIdx || t.kind < minK || t.kind > maxK) return false;
      const tmp = [...hand, t];
      let best = baseShanten + 1;
      for (let d = 0; d < tmp.length; d++) {
        const s = calculateShanten(
          tmp.filter((_, j) => j !== d),
          melds,
        );
        if (s < best) best = s;
      }
      return best <= baseShanten;
    });
    if (idx !== -1) return swapWallIdxToFront(idx);
  }

  return swapEffectiveTileToFront(hand, melds, liveWall, reserveBottom);
}

export type KomakiGodType = 'fortune' | 'yakuhai' | 'wargod' | 'sleep';

export const KOMAKI_GOD_LABELS: Record<KomakiGodType, string> = {
  fortune: '强运之神',
  yakuhai: '役牌之神',
  wargod: '战神凭依',
  sleep: '安睡小憩',
};

/** 神代小莳【雾岛降神】开局随机抽神（若上局安睡蓄力，本局必降临三大强神之一且强化） */
export function rollKomakiGod(forceEmpowered: boolean): KomakiGodType {
  if (forceEmpowered) {
    const gods: KomakiGodType[] = ['fortune', 'yakuhai', 'wargod'];
    return gods[Math.floor(Math.random() * gods.length)];
  }
  const r = Math.random();
  if (r < 0.3) return 'fortune';
  if (r < 0.6) return 'yakuhai';
  if (r < 0.85) return 'wargod';
  return 'sleep';
}

/** 荒川憩 1 层【亚军之势】：起手偏良形（1 组顺子 + 2 组两面 + 1 对子 + 散张） */
export function buildKeiGoodShapeHandFromPool(pool: TileInstance[]): TileInstance[] | null {
  if (pool.length < 13) return null;
  const picked: TileInstance[] = [];
  const m1 = pullRandomMeldFromPool(pool);
  if (m1) picked.push(...m1);
  const r1 = pullRyanmenFromPool(pool);
  if (r1) picked.push(...r1);
  const r2 = pullRyanmenFromPool(pool);
  if (r2) picked.push(...r2);
  const pair = pullRandomPairFromPool(pool, true);
  if (pair) picked.push(...pair);
  while (picked.length < 13 && pool.length > 0) {
    // 优先补充中张数牌，减少孤张字牌
    const simpleIdx = pool.findIndex((t) => isSimple(t.kind));
    picked.push(simpleIdx !== -1 ? pool.splice(simpleIdx, 1)[0] : pool.shift()!);
  }
  return picked;
}

/** 神代小莳【强运之神】：起手 1 向听 + 优先含 1~2 张宝牌/赤宝牌 */
export function buildKomakiFortuneHandFromPool(
  pool: TileInstance[],
  activeDoraKinds: number[],
  empowered: boolean,
): TileInstance[] | null {
  if (pool.length < 13) return null;
  const targetDoras = empowered ? 2 : 1;
  const hand = buildGoodShapeIishantenFromPool(pool);
  if (!hand) return null;

  let currentDoras = hand.filter((t) => isTileDoraOrRed(t, activeDoraKinds)).length;
  for (let i = hand.length - 1; i >= 0 && currentDoras < targetDoras; i--) {
    if (isTileDoraOrRed(hand[i], activeDoraKinds)) continue;
    const doraIdx = pool.findIndex((t) => isTileDoraOrRed(t, activeDoraKinds));
    if (doraIdx === -1) break;
    const candidate = pool[doraIdx];
    const tmp = [...hand];
    tmp[i] = candidate;
    if (calculateShanten(tmp, []) <= 1) {
      pool[doraIdx] = hand[i];
      hand[i] = candidate;
      currentDoras++;
    }
  }
  return hand;
}

/** 神代小莳【役牌之神】：起手大概率自带 2 组三元/风牌对子 + 顺子底牌 */
export function buildKomakiYakuhaiHandFromPool(
  pool: TileInstance[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
): TileInstance[] | null {
  if (pool.length < 13) return null;
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const valuableHonors = Array.from(
    new Set([31, 32, 33, windKindMap[seatWind], windKindMap[roundWind]]),
  );
  // 随机打乱役牌顺序
  for (let i = valuableHonors.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [valuableHonors[i], valuableHonors[j]] = [valuableHonors[j], valuableHonors[i]];
  }

  const picked: TileInstance[] = [];
  let pairsPulled = 0;
  for (const k of valuableHonors) {
    if (pairsPulled >= 2) break;
    if (pool.filter((t) => t.kind === k).length >= 2) {
      picked.push(pullKindFromPool(pool, k)!, pullKindFromPool(pool, k)!);
      pairsPulled++;
    }
  }
  const m1 = pullRandomMeldFromPool(pool);
  if (m1) picked.push(...m1);
  while (picked.length < 13 && pool.length > 0) {
    picked.push(pool.shift()!);
  }
  return picked;
}

/** 神代小莳【役牌之神】摸牌加成：优先摸入手牌役牌对子的第 3 张成刻，或有效进张 */
export function tryKomakiYakuhaiDrawSwap(
  hand: TileInstance[],
  melds: OpenMeld[],
  liveWall: TileInstance[],
  seatWind: SeatWind,
  roundWind: 'east' | 'south' | 'west',
  reserveBottom: boolean,
): boolean {
  if (liveWall.length <= 1) return false;
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const valuableSet = new Set([31, 32, 33, windKindMap[seatWind], windKindMap[roundWind]]);
  const counts = tilesToCounts(hand);
  const targetHonorPairs = Array.from(valuableSet).filter((k) => counts[k] === 2);

  const limit = reserveBottom && liveWall.length > 1 ? liveWall.length - 1 : liveWall.length;
  if (targetHonorPairs.length > 0) {
    for (let i = 0; i < limit; i++) {
      if (targetHonorPairs.includes(liveWall[i].kind)) {
        if (i !== 0) [liveWall[0], liveWall[i]] = [liveWall[i], liveWall[0]];
        return true;
      }
    }
  }
  return swapEffectiveTileToFront(hand, melds, liveWall, reserveBottom);
}

/** 梦乃真帆【天赋临摹】：每局随机选取同桌其他对手之一作为临摹目标 */
export function pickMahoCopyTarget(
  players: readonly { seatIndex: number; character: { id: CharacterId } }[],
  selfSeatIndex: number,
): CharacterId {
  const candidates = players
    .filter((p) => p.seatIndex !== selfSeatIndex && p.character.id !== 'maho')
    .map((p) => p.character.id);
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  const seniors: CharacterId[] = ['saki', 'nodoka', 'hisa', 'yuuki'];
  return seniors[Math.floor(Math.random() * seniors.length)];
}

/** 获取角色当前实际发挥的超能力身份（梦乃真帆返回本局临摹到的角色 ID） */
export function getEffectiveCharacterId(player: {
  character: { id: CharacterId };
  mahoCopiedCharId?: CharacterId | null;
}): CharacterId {
  if (player.character.id === 'maho' && player.mahoCopiedCharId) {
    return player.mahoCopiedCharId;
  }
  return player.character.id;
}

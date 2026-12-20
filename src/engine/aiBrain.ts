import type { MatchState, PlayerRoundState } from './gameLoop';
import { countUkeire, getTenpaiWaits, type OpenMeld } from './handEval';
import type { TileInstance } from './tiles';
import type { AiDifficulty, SeatWind } from './types';

export interface SmartDiscardChoice {
  tile: TileInstance;
  declareRiichi: boolean;
  mode: 'push' | 'mawashi' | 'fold';
}

interface OpponentThreat {
  seatIndex: number;
  weight: number;
  isRiichi: boolean;
  isDealer: boolean;
  discardKinds: Set<number>;
  afterRiichiKinds: Set<number>;
  /** 若对手副露疑似染手（混一色 / 清一色），记录主花色 0=万 1=筒 2=索 */
  flushSuit: number | null;
}

const WIND_TO_KIND: Record<SeatWind, number> = {
  east: 27,
  south: 28,
  west: 29,
  north: 30,
};

function isTileDora(tile: TileInstance, doraKinds: number[]): boolean {
  return tile.isRed || doraKinds.includes(tile.kind);
}

/** 统计场上所有公开可见牌（四家牌河、公开副露、宝牌指示牌） */
export function buildPublicVisibleCounts(
  state: MatchState,
  activeDoraIndicators: TileInstance[] = [],
): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const p of state.players) {
    for (const d of p.discards) {
      counts[d.tile.kind]++;
    }
    for (const m of p.melds) {
      m.tiles.forEach((t, idx) => {
        if (m.type === 'ankan' && (idx === 0 || idx === 3)) return;
        counts[t.kind]++;
      });
    }
  }
  for (const ind of activeDoraIndicators) {
    counts[ind.kind]++;
  }
  return counts;
}

/** 结合自家手牌与公开信息，返回各牌种在牌山与他家手中仍可能剩余的真实枚数（0..4） */
function buildUnseenCounts(
  visibleCounts: number[],
  selfHand: TileInstance[],
): number[] {
  const unseen = new Array<number>(34).fill(4);
  for (let k = 0; k < 34; k++) {
    unseen[k] = Math.max(0, 4 - visibleCounts[k]);
  }
  for (const t of selfHand) {
    unseen[t.kind] = Math.max(0, unseen[t.kind] - 1);
  }
  return unseen;
}

/** 评估某对手对当前 AI 的真实威胁（尊重东横桃子【稀薄存在】隐身立直，识别染手与明杠/宝牌威胁） */
function assessThreats(
  state: MatchState,
  selfSeatIndex: number,
  selfEffectiveChar: string,
  selfMihokoOpen: boolean,
  doraKinds: number[],
): OpponentThreat[] {
  const threats: OpponentThreat[] = [];
  const immuneToStealth =
    selfEffectiveChar === 'nodoka' || (selfEffectiveChar === 'mihoko' && selfMihokoOpen);

  for (const opp of state.players) {
    if (opp.seatIndex === selfSeatIndex) continue;

    // 东横桃子【稀薄存在】：普通 AI 与未睁眼美穗子无法察觉其立直威胁
    const oppEff = opp.mahoCopiedCharId ?? opp.character.id;
    const isStealthHidden =
      state.rules.enableSuperpowers && oppEff === 'momoko' && !immuneToStealth;

    const isDealer = opp.seatWind === 'east';
    const hasKanMeld = opp.melds.some(
      (m) => m.type === 'ankan' || m.type === 'daiminkan' || m.type === 'kakan',
    );
    const exposedDoraCount = opp.melds.reduce(
      (sum, m) =>
        sum +
        m.tiles.filter((t, idx) => {
          if (m.type === 'ankan' && (idx === 0 || idx === 3)) return false;
          return isTileDora(t, doraKinds);
        }).length,
      0,
    );

    // 染手（混一色/清一色）识别：副露 >= 2 组且全集中在同一花色(+字牌)，且该花色弃牌很少
    let flushSuit: number | null = null;
    if (!isStealthHidden && opp.melds.length >= 2) {
      const meldSuits = new Set<number>();
      for (const m of opp.melds) {
        const k = m.tiles[0].kind;
        if (k < 27) meldSuits.add(Math.floor(k / 9));
      }
      if (meldSuits.size === 1) {
        const candidateSuit = Array.from(meldSuits)[0];
        const minK = candidateSuit * 9;
        const maxK = minK + 8;
        const suitDiscards = opp.discards.filter(
          (d) => d.tile.kind >= minK && d.tile.kind <= maxK,
        ).length;
        if (suitDiscards <= 1) {
          flushSuit = candidateSuit;
        }
      }
    }

    let weight = 0;
    if (opp.isRiichi && !isStealthHidden) {
      weight = (isDealer ? 1.5 : 1.08) + (opp.isDoubleRiichi ? 0.25 : 0);
    } else if (!isStealthHidden && (opp.melds.length >= 2 || hasKanMeld)) {
      weight =
        opp.melds.length >= 3 || (hasKanMeld && opp.melds.length >= 2)
          ? isDealer
            ? 1.2
            : 0.9
          : isDealer
            ? 0.78
            : 0.56;
    } else if (!isStealthHidden && opp.melds.length === 1 && state.liveWall.length <= 42) {
      weight = isDealer ? 0.38 : 0.28;
    }

    if (weight > 0) {
      weight += Math.min(0.65, exposedDoraCount * 0.24);
      if (flushSuit !== null) weight += 0.35;
    }

    if (weight <= 0) continue;

    const discardKinds = new Set<number>();
    const afterRiichiKinds = new Set<number>();
    let seenRiichi = false;
    for (const d of opp.discards) {
      discardKinds.add(d.tile.kind);
      if (d.isRiichiDeclare) seenRiichi = true;
      if (seenRiichi) afterRiichiKinds.add(d.tile.kind);
    }

    // 立直宣言后其他玩家切出过的牌（同巡振听/立直后振听）也视为现物安全
    if (opp.isRiichi) {
      const oppRiichiRound = opp.discards.findIndex((d) => d.isRiichiDeclare);
      if (oppRiichiRound >= 0) {
        for (const other of state.players) {
          for (let i = oppRiichiRound; i < other.discards.length; i++) {
            afterRiichiKinds.add(other.discards[i].tile.kind);
          }
        }
      }
    }

    threats.push({
      seatIndex: opp.seatIndex,
      weight,
      isRiichi: opp.isRiichi && !isStealthHidden,
      isDealer,
      discardKinds,
      afterRiichiKinds,
      flushSuit,
    });
  }

  return threats.sort((a, b) => b.weight - a.weight);
}

/** 计算单张牌面对单一对手的综合安全度（0=极度危险，100=绝对安全现物） */
function evaluateSafetyVsOpponent(
  kind: number,
  opp: OpponentThreat,
  visibleCounts: number[],
  selfKindCounts: number[],
  doraKinds: number[],
): number {
  // 1. 现物（Genbutsu）或立直后同巡/永久振听安全张
  if (opp.discardKinds.has(kind) || opp.afterRiichiKinds.has(kind)) {
    return 100;
  }

  const seenTotal = visibleCounts[kind] + Math.max(0, (selfKindCounts[kind] ?? 1) - 1);
  const doraRiskPenalty = doraKinds.includes(kind) ? 22 : 0;

  // 2. 字牌安全度分级（3枚见绝张 > 2枚见 > 1枚见 > 生张；染手警报下生张字牌极其危险）
  if (kind >= 27) {
    if (seenTotal >= 3) return 96;
    if (seenTotal === 2) return opp.flushSuit !== null ? 72 : 84;
    if (seenTotal === 1) return opp.flushSuit !== null ? 44 : 66;
    return Math.max(8, (opp.flushSuit !== null ? 24 : 44) - doraRiskPenalty);
  }

  const suit = Math.floor(kind / 9);
  const rank = (kind % 9) + 1; // 1..9
  const base = suit * 9;
  const isSeenWall = (r: number) =>
    r >= 1 && r <= 9 && visibleCounts[base + r - 1] + (selfKindCounts[base + r - 1] ?? 0) >= 4;

  // 染手（混一色/清一色）重罚主花色生牌，奖励他花色安全度
  const flushAdj =
    opp.flushSuit === null ? 0 : opp.flushSuit === suit ? -28 : 22;

  // 3. 壁牌（Kabe / No-chance）：阻断两面与嵌张
  if (rank === 1 && isSeenWall(2)) return Math.max(12, Math.min(92, 89 + flushAdj * 0.3 - doraRiskPenalty * 0.4));
  if (rank === 9 && isSeenWall(8)) return Math.max(12, Math.min(92, 89 + flushAdj * 0.3 - doraRiskPenalty * 0.4));
  if (rank === 2 && isSeenWall(3)) return Math.max(12, Math.min(90, 83 + flushAdj * 0.4 - doraRiskPenalty * 0.5));
  if (rank === 8 && isSeenWall(7)) return Math.max(12, Math.min(90, 83 + flushAdj * 0.4 - doraRiskPenalty * 0.5));

  // 4. 筋牌（Suji）与外侧牌（Sotogawa）判断：基于对手自己打出的牌
  const hasSuji = (r: number) => r >= 1 && r <= 9 && opp.discardKinds.has(base + r - 1);
  if (rank === 1 && hasSuji(4)) return Math.max(10, Math.min(90, 79 + flushAdj * 0.4 - doraRiskPenalty * 0.5));
  if (rank === 9 && hasSuji(6)) return Math.max(10, Math.min(90, 79 + flushAdj * 0.4 - doraRiskPenalty * 0.5));
  if (rank === 2 && hasSuji(5)) return Math.max(10, Math.min(88, 74 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 8 && hasSuji(5)) return Math.max(10, Math.min(88, 74 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 3 && hasSuji(6)) return Math.max(10, Math.min(86, 72 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 7 && hasSuji(4)) return Math.max(10, Math.min(86, 72 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 4 && hasSuji(1) && hasSuji(7)) return Math.max(10, Math.min(90, 82 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 5 && hasSuji(2) && hasSuji(8)) return Math.max(10, Math.min(90, 82 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 6 && hasSuji(3) && hasSuji(9)) return Math.max(10, Math.min(90, 82 + flushAdj * 0.5 - doraRiskPenalty * 0.6));
  if (rank === 4 && (hasSuji(1) || hasSuji(7))) return Math.max(8, 54 + flushAdj - doraRiskPenalty);
  if (rank === 5 && (hasSuji(2) || hasSuji(8))) return Math.max(8, 52 + flushAdj - doraRiskPenalty);
  if (rank === 6 && (hasSuji(3) || hasSuji(9))) return Math.max(8, 54 + flushAdj - doraRiskPenalty);

  // 5. 外侧牌加成（对手切过 3 时 1/2 较安全，切过 7 时 8/9 较安全）
  const sotoBoost =
    (rank <= 2 && hasSuji(3)) || (rank >= 8 && hasSuji(7)) ? 11 : 0;

  // 6. One-chance（相邻关键张已见 3 枚）
  const oneChanceBoost =
    (rank <= 2 && visibleCounts[base + 1] >= 3) ||
    (rank >= 8 && visibleCounts[base + 7] >= 3)
      ? 16
      : 0;

  // 7. 基础端张/中张风险
  const baseScore =
    rank === 1 || rank === 9
      ? 46
      : rank === 2 || rank === 8
        ? 32
        : rank === 3 || rank === 7
          ? 24
          : 16;
  return Math.max(4, Math.min(86, baseScore + oneChanceBoost + sotoBoost + flushAdj - doraRiskPenalty));
}

/** 计算面对全场多个威胁对手时的加权安全分（木桶效应：以最危险对手为主） */
function evaluateOverallSafety(
  kind: number,
  threats: OpponentThreat[],
  visibleCounts: number[],
  selfKindCounts: number[],
  doraKinds: number[],
): number {
  if (threats.length === 0) return 100;
  let worst = 100;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const opp of threats) {
    const s = evaluateSafetyVsOpponent(kind, opp, visibleCounts, selfKindCounts, doraKinds);
    if (s < worst) worst = s;
    weightedSum += s * opp.weight;
    weightTotal += opp.weight;
  }
  const avg = weightTotal > 0 ? weightedSum / weightTotal : 100;
  // 78% 最危险对手安全度 + 22% 全场平均安全度
  return worst * 0.78 + avg * 0.22;
}

/** 估算当前手牌期望番数潜力（用于 Push/Fold 权衡与立直/默听决策） */
function estimateHandValue(
  player: PlayerRoundState,
  allTiles: TileInstance[],
  roundWind: 'east' | 'south' | 'west',
  doraKinds: number[],
): number {
  let han = 0;
  for (const t of allTiles) {
    if (t.isRed) han += 1;
    if (doraKinds.includes(t.kind)) han += 1;
  }
  for (const m of player.melds) {
    for (const t of m.tiles) {
      if (t.isRed) han += 1;
      if (doraKinds.includes(t.kind)) han += 1;
    }
  }

  if (player.melds.every((m) => !m.isOpen)) {
    han += 1;
  }

  const counts = new Array<number>(34).fill(0);
  for (const t of allTiles) counts[t.kind]++;
  const valuableHonors = new Set<number>([
    WIND_TO_KIND[player.seatWind],
    WIND_TO_KIND[roundWind],
    31,
    32,
    33,
  ]);
  for (const hk of valuableHonors) {
    if (counts[hk] >= 3) han += 1;
    else if (counts[hk] === 2) han += 0.55;
  }
  for (const m of player.melds) {
    if (valuableHonors.has(m.tiles[0].kind)) han += 1;
  }

  const hasTerminalOrHonor =
    allTiles.some((t) => t.kind >= 27 || t.kind % 9 === 0 || t.kind % 9 === 8) ||
    player.melds.some((m) =>
      m.tiles.some((t) => t.kind >= 27 || t.kind % 9 === 0 || t.kind % 9 === 8),
    );
  if (!hasTerminalOrHonor) han += 1;

  const suitCounts = [0, 0, 0];
  let honorCount = 0;
  for (const t of allTiles) {
    if (t.kind < 27) suitCounts[Math.floor(t.kind / 9)]++;
    else honorCount++;
  }
  const maxSuit = Math.max(...suitCounts);
  if (maxSuit + honorCount >= 11) {
    han += player.melds.every((m) => !m.isOpen) ? 2.5 : 1.5;
  }

  return han;
}

/** 评估当前手牌面对场上威胁应该「进攻 (push) / 兜牌 (mawashi) / 弃和 (fold)」（按雀魂雀圣/魂天标准严格控铳） */
function decidePosture(
  state: MatchState,
  player: PlayerRoundState,
  shanten: number,
  handValue: number,
  bestUkeire: number,
  threats: OpponentThreat[],
  difficulty: AiDifficulty,
): 'push' | 'mawashi' | 'fold' {
  if (difficulty === 'easy' || difficulty === 'normal') return 'push';
  if (threats.length === 0) return 'push';

  // 神代小莳【战神凭依】护盾期间绝不点炮，无条件全力进攻
  if (state.rules.enableSuperpowers && player.komakiWarGodTurns > 0) {
    return 'push';
  }

  const maxThreat = threats[0].weight;
  const totalThreat = threats.reduce((acc, t) => acc + t.weight, 0);
  const riichiCount = threats.filter((t) => t.isRiichi).length;
  const vsDealerRiichi = threats.some((t) => t.isRiichi && t.isDealer);
  const remainTurns = Math.max(1, Math.ceil(state.liveWall.length / 4));
  const isOras =
    (state.rules.matchLength === 'east' && state.roundWind === 'east' && state.roundNumber === 4) ||
    (state.rules.matchLength === 'hanchan' &&
      (state.roundWind === 'south' || state.roundWind === 'west') &&
      state.roundNumber === 4);

  const sortedPts = [...state.players].sort((a, b) => b.points - a.points);
  const rank = sortedPts.findIndex((pl) => pl.seatIndex === player.seatIndex) + 1;
  const leadOver2nd = sortedPts[0].points - (sortedPts[1]?.points ?? sortedPts[0].points);
  const gapTo1st = sortedPts[0].points - player.points;

  // 荒川憩【不动心】提高对攻意愿，大落后位次适当放宽反攻阈值
  const eff = player.mahoCopiedCharId ?? player.character.id;
  const courageBonus =
    (state.rules.enableSuperpowers && eff === 'kei' ? 0.5 : 0) +
    (isOras && rank >= 3 && gapTo1st >= 8000 ? 0.65 : 0);

  // All Last 且领先 4000 点以上的一位：坚决避铳守住 1 位
  if (isOras && rank === 1 && leadOver2nd >= 4000 && shanten >= 1) {
    return 'fold';
  }

  // 面对两家以上立直 / 强威胁：除非大牌听牌或绝境 Oras，否则全面弃和
  if (riichiCount >= 2 || totalThreat >= 2.35) {
    if (shanten <= 0 && (handValue >= 3.2 || (isOras && rank >= 3))) return 'push';
    if (shanten <= 0 && handValue >= 2.0 && bestUkeire >= 4) return 'mawashi';
    return 'fold';
  }

  // 听牌（shanten === 0）
  if (shanten <= 0) {
    if (rank === 1 && isOras && handValue < 2.2 && totalThreat >= 1.0) return 'mawashi';
    if (
      difficulty === 'master' &&
      vsDealerRiichi &&
      handValue + courageBonus < 1.8 &&
      bestUkeire <= 2
    ) {
      return 'fold';
    }
    if (
      difficulty === 'master' &&
      riichiCount >= 1 &&
      handValue + courageBonus < 1.6 &&
      bestUkeire <= 2 &&
      remainTurns <= 8
    ) {
      return 'mawashi';
    }
    return 'push';
  }

  // 一向听（shanten === 1）：严格结合打点、好形进张与剩余巡目，不再盲目对攻！
  if (shanten === 1) {
    if (riichiCount >= 1) {
      const effectiveVal = handValue + courageBonus;
      const isGoodShape = bestUkeire >= 8;
      if (difficulty === 'master') {
        if (vsDealerRiichi) {
          if (effectiveVal >= 4.2 && isGoodShape && remainTurns >= 6) return 'push';
          if (effectiveVal >= 3.2 && remainTurns >= 8) return 'mawashi';
          return 'fold';
        }
        // 子家立直：廉价牌或愚形 1 向听直接弃和兜牌
        if (effectiveVal < 2.3 || (bestUkeire <= 5 && effectiveVal < 3.6)) return 'fold';
        if (remainTurns <= 5 && effectiveVal < 4.2) return 'fold';
        if (effectiveVal >= 3.6 && isGoodShape && remainTurns >= 7) return 'push';
        return 'mawashi';
      }
      // hard（进阶）
      if (effectiveVal < 2.0 || (vsDealerRiichi && effectiveVal < 2.8)) return 'fold';
      if (effectiveVal >= 3.2 && isGoodShape) return 'push';
      return 'mawashi';
    }

    // 仅面对副露大牌 / 庄家高威胁时适度兜牌
    if (maxThreat >= 1.0 && handValue + courageBonus < 2.0 && remainTurns <= 8) {
      return 'mawashi';
    }
    return 'push';
  }

  // 两向听及以上（shanten >= 2）面对任何立直：铁壁弃和（仅绝大牌前中盘考虑兜牌）
  if (riichiCount >= 1) {
    if (difficulty === 'master') {
      return handValue + courageBonus >= 5.2 && remainTurns >= 11 ? 'mawashi' : 'fold';
    }
    return handValue + courageBonus >= 4.2 && remainTurns >= 10 ? 'mawashi' : 'fold';
  }

  // 面对染手/多副露大牌威胁：慢速垃圾牌提前转兜牌防守
  if (maxThreat >= 1.05 && shanten >= 2 && handValue < 2.2) {
    return 'mawashi';
  }
  if (totalThreat >= 0.85 && shanten >= 3 && handValue < 2.2) {
    return 'mawashi';
  }
  return 'push';
}

function computeRealUkeire(
  remaining: TileInstance[],
  melds: OpenMeld[],
  unseenCounts: number[],
): { shanten: number; realUkeire: number } {
  const base = countUkeire(remaining, melds);
  if (base.shanten === 0) {
    const waits = getTenpaiWaits(remaining, melds);
    const total = waits.reduce((acc: number, k: number) => acc + (unseenCounts[k] ?? 0), 0);
    return { shanten: 0, realUkeire: total };
  }
  return { shanten: base.shanten, realUkeire: base.ukeire };
}

/**
 * 雀圣级 AI 主决策器：攻守兼备，同时支持真实未见枚数、打点保留、聪明立直/默听、以及 Push/Fold 弃和防守。
 */
export function chooseSmartAiDiscard(params: {
  state: MatchState;
  seatIndex: number;
  riichiDiscardableIds: string[];
  doraKinds: number[];
  visibleCounts: number[];
  forbiddenKinds: number[];
  badWaitPredicate?: (remaining: TileInstance[]) => boolean;
}): SmartDiscardChoice {
  const {
    state,
    seatIndex,
    riichiDiscardableIds,
    doraKinds,
    visibleCounts,
    forbiddenKinds,
    badWaitPredicate,
  } = params;

  const player = state.players[seatIndex];
  const all = player.drawnTile ? [...player.hand, player.drawnTile] : [...player.hand];
  const allowed = all.filter((t) => !forbiddenKinds.includes(t.kind));
  const pool = allowed.length > 0 ? allowed : all;

  const effChar = player.mahoCopiedCharId ?? player.character.id;
  const unseenCounts = buildUnseenCounts(visibleCounts, all);
  const selfKindCounts = new Array<number>(34).fill(0);
  for (const t of all) selfKindCounts[t.kind]++;

  const threats = assessThreats(state, seatIndex, effChar, player.mihokoRightEyeOpen, doraKinds);
  const handValue = estimateHandValue(player, all, state.roundWind, doraKinds);

  // 1. 可立直分支：挑最佳好形多枚听口；若面对立直威胁且宣言牌极度危险而牌值偏低，放弃立直转入兜牌/弃和！
  if (riichiDiscardableIds.length > 0) {
    let bestId = riichiDiscardableIds[0];
    let bestScore = -Infinity;
    let bestWaitCount = 0;
    let bestWaitKindLen = 0;
    let bestSafety = 100;

    for (const cid of riichiDiscardableIds) {
      const tile = all.find((x) => x.id === cid);
      if (!tile) continue;
      const rem = all.filter((t) => t.id !== cid);
      const waits = getTenpaiWaits(rem, player.melds);
      const unseenWaitSum = waits.reduce((acc: number, k: number) => acc + (unseenCounts[k] ?? 0), 0);
      const safety = evaluateOverallSafety(tile.kind, threats, visibleCounts, selfKindCounts, doraKinds);

      let score =
        unseenWaitSum * 18 +
        waits.length * 10 +
        safety * (threats.some((t) => t.isRiichi) ? 1.8 : 0.35);
      if (
        state.rules.enableSuperpowers &&
        effChar === 'kuro' &&
        !player.kuroSealedThisRound &&
        isTileDora(tile, doraKinds)
      ) {
        score -= 200;
      }
      if (
        state.rules.enableSuperpowers &&
        effChar === 'hisa' &&
        badWaitPredicate &&
        badWaitPredicate(rem)
      ) {
        score += 120;
      }
      if (isTileDora(tile, doraKinds)) {
        score -= 18;
      }

      if (score > bestScore) {
        bestScore = score;
        bestId = cid;
        bestWaitCount = unseenWaitSum;
        bestWaitKindLen = waits.length;
        bestSafety = safety;
      }
    }

    const chosenTile = all.find((x) => x.id === bestId) ?? pool[0];
    const posture = decidePosture(
      state,
      player,
      0,
      handValue,
      bestWaitCount,
      threats,
      state.rules.aiDifficulty,
    );

    const hasRiichiThreat = threats.some((t) => t.isRiichi);
    const hasDealerRiichi = threats.some((t) => t.isRiichi && t.isDealer);
    const komakiShield = state.rules.enableSuperpowers && player.komakiWarGodTurns > 0;

    // 关键雀圣级弃和：若只能切出极高危宣言牌去追立直（非大牌或愚形），坚决放弃听牌转入兜牌/弃和！
    const abortUnsafeRiichi =
      !komakiShield &&
      (state.rules.aiDifficulty === 'master' || state.rules.aiDifficulty === 'hard') &&
      hasRiichiThreat &&
      (posture === 'fold' ||
        (bestSafety < 45 &&
          (handValue < 3.4 || bestWaitCount <= 2 || (hasDealerRiichi && handValue < 4.5))));

    if (!abortUnsafeRiichi) {
      let declareRiichi = true;
      if (state.rules.aiDifficulty === 'master' || state.rules.aiDifficulty === 'hard') {
        const isOras =
          (state.rules.matchLength === 'east' &&
            state.roundWind === 'east' &&
            state.roundNumber === 4) ||
          (state.rules.matchLength === 'hanchan' &&
            (state.roundWind === 'south' || state.roundWind === 'west') &&
            state.roundNumber === 4);
        const sortedPts = [...state.players].sort((a, b) => b.points - a.points);
        const isLeading1st = sortedPts[0].seatIndex === seatIndex;
        const leadGap = sortedPts[0].points - (sortedPts[1]?.points ?? sortedPts[0].points);

        if (isOras && isLeading1st && leadGap >= 4000 && handValue >= 1.5) {
          declareRiichi = false;
        } else if (isLeading1st && leadGap >= 10000 && handValue >= 3.0) {
          declareRiichi = false;
        } else if (
          state.rules.aiDifficulty === 'master' &&
          handValue >= 4.0 &&
          bestWaitCount >= 3 &&
          hasRiichiThreat
        ) {
          declareRiichi = false;
        } else if (
          effChar !== 'hisa' &&
          bestWaitKindLen === 1 &&
          bestWaitCount <= 2 &&
          hasRiichiThreat
        ) {
          declareRiichi = false;
        } else if (posture === 'mawashi') {
          declareRiichi = false;
        }
      }

      if (state.rules.enableSuperpowers && effChar === 'touka' && handValue >= 3.5) {
        declareRiichi = true;
      }

      return { tile: chosenTile, declareRiichi, mode: posture };
    }
  }

  // 2. 非立直阶段（或放弃危险宣言牌后）：综合评估向听数、最大有效进张与攻守姿态
  let currentBestShanten = 8;
  let currentBestUkeire = 0;
  for (const t of pool) {
    const rem = all.filter((x) => x.id !== t.id);
    const { shanten, realUkeire } = computeRealUkeire(rem, player.melds, unseenCounts);
    if (shanten < currentBestShanten) {
      currentBestShanten = shanten;
      currentBestUkeire = realUkeire;
    } else if (shanten === currentBestShanten && realUkeire > currentBestUkeire) {
      currentBestUkeire = realUkeire;
    }
  }

  const posture = decidePosture(
    state,
    player,
    currentBestShanten,
    handValue,
    currentBestUkeire,
    threats,
    state.rules.aiDifficulty,
  );

  const valuableHonors = new Set<number>([
    WIND_TO_KIND[player.seatWind],
    WIND_TO_KIND[state.roundWind],
    31,
    32,
    33,
  ]);

  let bestTile = pool[0];
  let bestScore = -Infinity;
  const seenKey = new Set<string>();

  for (const candidate of pool) {
    const key = `${candidate.kind}_${candidate.isRed ? 'r' : 'n'}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);

    const remaining = all.filter((t) => t.id !== candidate.id);
    const { shanten, realUkeire } = computeRealUkeire(remaining, player.melds, unseenCounts);
    const safety = evaluateOverallSafety(candidate.kind, threats, visibleCounts, selfKindCounts, doraKinds);
    const isDora = isTileDora(candidate, doraKinds);

    let score = 0;

    if (posture === 'fold') {
      score = safety * 100 - shanten * 1.5 + realUkeire * 0.1;
      if (isDora && safety < 95) score -= 550;
      if (candidate.kind >= 27 && safety >= 96) score += 24;
    } else if (posture === 'mawashi') {
      score = safety * 22 - shanten * 340 + realUkeire * 10;
      if (isDora && safety < 90) score -= 320;
      // 兜牌阶段遇到极危险生牌大幅降权，避免“边兜边点炮”
      if (safety < 35) score -= 650;
    } else {
      score = -shanten * 1000 + realUkeire * 14 + safety * (threats.length > 0 ? 4.8 : 0.15);

      if (isDora) {
        score -=
          state.rules.enableSuperpowers && effChar === 'kuro' && !player.kuroSealedThisRound
            ? 2500
            : 48;
      }

      if (candidate.kind >= 27) {
        const cnt = selfKindCounts[candidate.kind];
        if (valuableHonors.has(candidate.kind)) {
          score -= cnt >= 2 ? 32 : 8;
        } else {
          score += cnt === 1 ? 18 : -6;
        }
      } else {
        const rank = (candidate.kind % 9) + 1;
        if (rank === 1 || rank === 9) score += 10;
        else if (rank === 2 || rank === 8) score += 4;
        else score -= 6;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTile = candidate;
    }
  }

  return { tile: bestTile, declareRiichi: false, mode: posture };
}

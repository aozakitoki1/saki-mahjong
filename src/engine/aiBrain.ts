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

/** 评估某对手对当前 AI 的真实威胁（尊重东横桃子【稀薄存在】隐身立直） */
function assessThreats(
  state: MatchState,
  selfSeatIndex: number,
  selfEffectiveChar: string,
  selfMihokoOpen: boolean,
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
    let weight = 0;
    if (opp.isRiichi && !isStealthHidden) {
      weight = isDealer ? 1.45 : 1.0;
    } else if (!isStealthHidden && (opp.melds.length >= 2 || hasKanMeld)) {
      weight =
        opp.melds.length >= 3 || (hasKanMeld && opp.melds.length >= 2)
          ? isDealer
            ? 1.15
            : 0.85
          : isDealer
            ? 0.72
            : 0.52;
    } else if (!isStealthHidden && opp.melds.length === 1 && state.liveWall.length <= 36) {
      weight = 0.25;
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
): number {
  // 1. 现物（Genbutsu）或立直后同巡/永久振听安全张
  if (opp.discardKinds.has(kind) || opp.afterRiichiKinds.has(kind)) {
    return 100;
  }

  const seenTotal = visibleCounts[kind] + Math.max(0, (selfKindCounts[kind] ?? 1) - 1);

  // 2. 字牌安全度分级（3枚见绝张 > 2枚见 > 1枚见 > 生张）
  if (kind >= 27) {
    if (seenTotal >= 3) return 96;
    if (seenTotal === 2) return 84;
    if (seenTotal === 1) return 66;
    return 44;
  }

  const suit = Math.floor(kind / 9);
  const rank = (kind % 9) + 1; // 1..9
  const base = suit * 9;
  const isSeenWall = (r: number) =>
    r >= 1 && r <= 9 && visibleCounts[base + r - 1] + (selfKindCounts[base + r - 1] ?? 0) >= 4;

  // 3. 壁牌（Kabe / No-chance）：阻断两面与嵌张
  if (rank === 1 && isSeenWall(2)) return 89;
  if (rank === 9 && isSeenWall(8)) return 89;
  if (rank === 2 && isSeenWall(3)) return 83;
  if (rank === 8 && isSeenWall(7)) return 83;

  // 4. 筋牌（Suji）判断：基于对手自己打出的牌
  const hasSuji = (r: number) => r >= 1 && r <= 9 && opp.discardKinds.has(base + r - 1);
  if (rank === 1 && hasSuji(4)) return 79;
  if (rank === 9 && hasSuji(6)) return 79;
  if (rank === 2 && hasSuji(5)) return 74;
  if (rank === 8 && hasSuji(5)) return 74;
  if (rank === 3 && hasSuji(6)) return 72;
  if (rank === 7 && hasSuji(4)) return 72;
  if (rank === 4 && hasSuji(1) && hasSuji(7)) return 82;
  if (rank === 5 && hasSuji(2) && hasSuji(8)) return 82;
  if (rank === 6 && hasSuji(3) && hasSuji(9)) return 82;
  if (rank === 4 && (hasSuji(1) || hasSuji(7))) return 54;
  if (rank === 5 && (hasSuji(2) || hasSuji(8))) return 52;
  if (rank === 6 && (hasSuji(3) || hasSuji(9))) return 54;

  // 5. One-chance（相邻关键张已见 3 枚）
  const oneChanceBoost =
    (rank <= 2 && visibleCounts[base + 1] >= 3) ||
    (rank >= 8 && visibleCounts[base + 7] >= 3)
      ? 16
      : 0;

  // 6. 基础端张/中张风险
  if (rank === 1 || rank === 9) return 46 + oneChanceBoost;
  if (rank === 2 || rank === 8) return 32 + oneChanceBoost;
  if (rank === 3 || rank === 7) return 24 + oneChanceBoost;
  return 18;
}

/** 计算面对全场多个威胁对手时的加权安全分（木桶效应：以最危险对手为主） */
function evaluateOverallSafety(
  kind: number,
  threats: OpponentThreat[],
  visibleCounts: number[],
  selfKindCounts: number[],
): number {
  if (threats.length === 0) return 100;
  let worst = 100;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const opp of threats) {
    const s = evaluateSafetyVsOpponent(kind, opp, visibleCounts, selfKindCounts);
    if (s < worst) worst = s;
    weightedSum += s * opp.weight;
    weightTotal += opp.weight;
  }
  const avg = weightTotal > 0 ? weightedSum / weightTotal : 100;
  // 70% 最危险对手安全度 + 30% 全场平均安全度
  return worst * 0.7 + avg * 0.3;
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

/** 评估当前手牌面对场上威胁应该「进攻 (push) / 兜牌 (mawashi) / 弃和 (fold)」 */
function decidePosture(
  state: MatchState,
  player: PlayerRoundState,
  shanten: number,
  handValue: number,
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
  const remainTurns = Math.max(1, Math.ceil(state.liveWall.length / 4));
  const isOras =
    (state.rules.matchLength === 'east' && state.roundWind === 'east' && state.roundNumber === 4) ||
    (state.rules.matchLength === 'hanchan' &&
      (state.roundWind === 'south' || state.roundWind === 'west') &&
      state.roundNumber === 4);

  const sortedPts = [...state.players].sort((a, b) => b.points - a.points);
  const rank = sortedPts.findIndex((pl) => pl.seatIndex === player.seatIndex) + 1;
  const leadOver2nd = sortedPts[0].points - (sortedPts[1]?.points ?? sortedPts[0].points);

  // 荒川憩【不动心】提高对攻意愿
  const eff = player.mahoCopiedCharId ?? player.character.id;
  const courageBonus = state.rules.enableSuperpowers && eff === 'kei' ? 0.55 : 0;

  // All Last 且领先 6000 点以上的一位：极度谨慎保守
  if (isOras && rank === 1 && leadOver2nd >= 6000 && shanten >= 1) {
    return 'fold';
  }

  if (shanten <= 0) {
    if (rank === 1 && isOras && handValue < 2 && totalThreat >= 1.4) return 'mawashi';
    if (difficulty === 'master' && totalThreat >= 2.2 && handValue < 1.5 && remainTurns <= 5) {
      return 'mawashi';
    }
    return 'push';
  }

  if (shanten === 1) {
    const pushIndex = handValue + courageBonus + (remainTurns >= 9 ? 1.0 : 0) - maxThreat * 1.65;
    if (pushIndex >= 1.6) return 'push';
    if (pushIndex >= 0.1) return 'mawashi';
    return 'fold';
  }

  if (threats.some((t) => t.isRiichi)) {
    if (difficulty === 'master') {
      return handValue >= 4.2 && remainTurns >= 10 ? 'mawashi' : 'fold';
    }
    return handValue >= 3.2 && remainTurns >= 9 ? 'mawashi' : 'fold';
  }

  if (totalThreat >= 0.9 && shanten >= 3 && handValue < 2) {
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

  const threats = assessThreats(state, seatIndex, effChar, player.mihokoRightEyeOpen);
  const handValue = estimateHandValue(player, all, state.roundWind, doraKinds);

  // 1. 可立直分支：挑最佳好形多枚听口，并智能决定立直还是默听
  if (riichiDiscardableIds.length > 0) {
    let bestId = riichiDiscardableIds[0];
    let bestScore = -Infinity;
    let bestWaitCount = 0;
    let bestWaitKindLen = 0;

    for (const cid of riichiDiscardableIds) {
      const tile = all.find((x) => x.id === cid);
      if (!tile) continue;
      const rem = all.filter((t) => t.id !== cid);
      const waits = getTenpaiWaits(rem, player.melds);
      const unseenWaitSum = waits.reduce((acc: number, k: number) => acc + (unseenCounts[k] ?? 0), 0);
      const safety = evaluateOverallSafety(tile.kind, threats, visibleCounts, selfKindCounts);

      let score = unseenWaitSum * 18 + waits.length * 10 + safety * 0.25;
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
      }
    }

    const chosenTile = all.find((x) => x.id === bestId) ?? pool[0];
    const posture = decidePosture(state, player, 0, handValue, threats, state.rules.aiDifficulty);
    let declareRiichi = true;

    if (state.rules.aiDifficulty === 'master' || state.rules.aiDifficulty === 'hard') {
      const isOras =
        (state.rules.matchLength === 'east' && state.roundWind === 'east' && state.roundNumber === 4) ||
        (state.rules.matchLength === 'hanchan' &&
          (state.roundWind === 'south' || state.roundWind === 'west') &&
          state.roundNumber === 4);
      const sortedPts = [...state.players].sort((a, b) => b.points - a.points);
      const isLeading1st = sortedPts[0].seatIndex === seatIndex;
      const leadGap = sortedPts[0].points - (sortedPts[1]?.points ?? sortedPts[0].points);

      if (isOras && isLeading1st && leadGap >= 6000 && handValue >= 1.5) {
        declareRiichi = false;
      } else if (
        state.rules.aiDifficulty === 'master' &&
        handValue >= 4.0 &&
        bestWaitCount >= 3 &&
        threats.some((t) => t.isRiichi)
      ) {
        declareRiichi = false;
      } else if (
        effChar !== 'hisa' &&
        bestWaitKindLen === 1 &&
        bestWaitCount <= 1 &&
        threats.some((t) => t.isRiichi && t.isDealer)
      ) {
        declareRiichi = false;
      }
    }

    if (state.rules.enableSuperpowers && effChar === 'touka' && handValue >= 3.5) {
      declareRiichi = true;
    }

    return { tile: chosenTile, declareRiichi, mode: posture };
  }

  // 2. 非立直阶段：综合评估当前向听数与攻守姿态
  const currentBestShanten = pool.reduce((minS, t) => {
    const rem = all.filter((x) => x.id !== t.id);
    const s = countUkeire(rem, player.melds).shanten;
    return Math.min(minS, s);
  }, 8);

  const posture = decidePosture(
    state,
    player,
    currentBestShanten,
    handValue,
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
    const safety = evaluateOverallSafety(candidate.kind, threats, visibleCounts, selfKindCounts);
    const isDora = isTileDora(candidate, doraKinds);

    let score = 0;

    if (posture === 'fold') {
      score = safety * 100 - shanten * 2 + realUkeire * 0.2;
      if (isDora && safety < 95) score -= 450;
      if (candidate.kind >= 27 && safety >= 96) score += 20;
    } else if (posture === 'mawashi') {
      score = safety * 14 - shanten * 380 + realUkeire * 12;
      if (isDora && safety < 90) score -= 240;
    } else {
      score = -shanten * 1000 + realUkeire * 14 + safety * (threats.length > 0 ? 1.8 : 0.1);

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

import {
  chooseAiDiscard,
  evaluateClosedWin,
  getTenpaiWaits,
  type WinEvaluation,
  type YakuEntry,
} from './handEval';
import {
  createFullDeck,
  doraKindFromIndicator,
  shuffleDeck,
  sortTiles,
  type TileInstance,
} from './tiles';
import type { RoomRules, SeatedPlayer, SeatWind } from './types';

export interface DiscardEntry {
  tile: TileInstance;
  /** true = 摸切（直接打出刚摸到的牌），false = 手切 */
  tsumogiri: boolean;
  /** true = 立直宣言牌（横放） */
  isRiichiDeclare: boolean;
}

export interface PlayerRoundState {
  seatIndex: number;
  seatWind: SeatWind;
  isHuman: boolean;
  displayName: string;
  character: SeatedPlayer['character'];
  points: number;
  hand: TileInstance[];
  drawnTile: TileInstance | null;
  discards: DiscardEntry[];
  isRiichi: boolean;
  ippatsuEligible: boolean;
  tempFuriten: boolean;
}

export type RoundPhase = 'awaiting_discard' | 'awaiting_ron' | 'round_over' | 'match_over';

export interface RoundResult {
  type: 'tsumo' | 'ron' | 'draw';
  winnerIndex: number | null;
  loserIndex: number | null;
  winTile: TileInstance | null;
  winningHand: TileInstance[];
  yaku: YakuEntry[];
  totalHan: number;
  tierLabel: string;
  baseWinPoints: number;
  pointDeltas: [number, number, number, number];
  tenpaiSeats: number[];
  doraIndicators: TileInstance[];
  uraDoraIndicators: TileInstance[];
  dealerContinues: boolean;
}

export interface MatchState {
  rules: RoomRules;
  roundWind: 'east' | 'south';
  /** 1..4 */
  roundNumber: number;
  honba: number;
  riichiSticks: number;
  dealerIndex: number;
  liveWall: TileInstance[];
  deadWall: TileInstance[];
  doraIndicatorCount: number;
  players: [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];
  currentTurn: number;
  phase: RoundPhase;
  lastDiscard: { seatIndex: number; tile: TileInstance } | null;
  pendingRonSeats: number[];
  lastResult: RoundResult | null;
}

const WIND_ORDER: SeatWind[] = ['east', 'south', 'west', 'north'];

export function getSeatWindFor(seatIndex: number, dealerIndex: number): SeatWind {
  return WIND_ORDER[(seatIndex - dealerIndex + 4) % 4];
}

export function getActiveDoraIndicators(state: MatchState): TileInstance[] {
  // 王牌索引 4, 6, 8, 10, 12 为表宝牌指示牌
  const indicators: TileInstance[] = [];
  for (let i = 0; i < state.doraIndicatorCount; i++) {
    const t = state.deadWall[4 + i * 2];
    if (t) indicators.push(t);
  }
  return indicators;
}

export function getUraDoraIndicators(state: MatchState): TileInstance[] {
  // 王牌索引 5, 7, 9, 11, 13 为里宝牌指示牌
  const indicators: TileInstance[] = [];
  for (let i = 0; i < state.doraIndicatorCount; i++) {
    const t = state.deadWall[5 + i * 2];
    if (t) indicators.push(t);
  }
  return indicators;
}

export function getActiveDoraKinds(state: MatchState, includeUra: boolean): number[] {
  const inds = getActiveDoraIndicators(state);
  const allInds = includeUra ? [...inds, ...getUraDoraIndicators(state)] : inds;
  return allInds.map((t) => doraKindFromIndicator(t.kind));
}

export function isPlayerFuriten(player: PlayerRoundState): boolean {
  if (player.tempFuriten) return true;
  const waits = getTenpaiWaits(player.hand);
  if (waits.length === 0) return false;
  const discardedKinds = new Set(player.discards.map((d) => d.tile.kind));
  return waits.some((w) => discardedKinds.has(w));
}

/** 查询当前行动玩家能否声明立直，以及声明立直时可选切出的牌 id 列表 */
export function getRiichiDiscardableIds(state: MatchState, seatIndex: number): string[] {
  const p = state.players[seatIndex];
  if (p.isRiichi) return [];
  if (p.points < 1000) return [];
  if (state.liveWall.length < 4) return [];
  const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
  if (all.length !== 14) return [];

  const validIds: string[] = [];
  for (const candidate of all) {
    const rem13 = all.filter((t) => t.id !== candidate.id);
    if (getTenpaiWaits(rem13).length > 0) {
      validIds.push(candidate.id);
    }
  }
  return validIds;
}

export function evaluateTsumoFor(state: MatchState, seatIndex: number): WinEvaluation | null {
  const p = state.players[seatIndex];
  if (!p.drawnTile) return null;
  const tiles14 = [...p.hand, p.drawnTile];
  if (tiles14.length !== 14) return null;

  const evalRes = evaluateClosedWin({
    tiles14,
    winTile: p.drawnTile,
    isTsumo: true,
    isRiichi: p.isRiichi,
    isIppatsu: p.ippatsuEligible,
    isLastTile: state.liveWall.length === 0,
    isDealer: seatIndex === state.dealerIndex,
    seatWind: p.seatWind,
    roundWind: state.roundWind,
    doraKinds: getActiveDoraKinds(state, p.isRiichi),
  });
  return evalRes.valid ? evalRes : null;
}

export function evaluateRonFor(
  state: MatchState,
  seatIndex: number,
  discardedTile: TileInstance,
): WinEvaluation | null {
  const p = state.players[seatIndex];
  if (p.hand.length !== 13) return null;
  if (isPlayerFuriten(p)) return null;

  const tiles14 = [...p.hand, discardedTile];
  const evalRes = evaluateClosedWin({
    tiles14,
    winTile: discardedTile,
    isTsumo: false,
    isRiichi: p.isRiichi,
    isIppatsu: p.ippatsuEligible,
    isLastTile: state.liveWall.length === 0,
    isDealer: seatIndex === state.dealerIndex,
    seatWind: p.seatWind,
    roundWind: state.roundWind,
    doraKinds: getActiveDoraKinds(state, p.isRiichi),
  });
  return evalRes.valid ? evalRes : null;
}

/** 初始化全新一整场对局（东 1 局 0 本场） */
export function createNewMatch(seats: SeatedPlayer[], rules: RoomRules): MatchState {
  const dealerIndex = Math.max(
    0,
    seats.findIndex((s) => s.seatWind === 'east'),
  );
  const initialPlayers = seats.map((s, idx) => ({
    seatIndex: idx,
    seatWind: getSeatWindFor(idx, dealerIndex),
    isHuman: s.isHuman,
    displayName: s.displayName,
    character: s.character,
    points: rules.startingPoints,
    hand: [] as TileInstance[],
    drawnTile: null as TileInstance | null,
    discards: [] as DiscardEntry[],
    isRiichi: false,
    ippatsuEligible: false,
    tempFuriten: false,
  })) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  return dealRound({
    rules,
    roundWind: 'east',
    roundNumber: 1,
    honba: 0,
    riichiSticks: 0,
    dealerIndex,
    liveWall: [],
    deadWall: [],
    doraIndicatorCount: 1,
    players: initialPlayers,
    currentTurn: dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingRonSeats: [],
    lastResult: null,
  });
}

/** 洗牌发 136 张牌并让庄家摸第 14 张 */
export function dealRound(base: MatchState): MatchState {
  const shuffled = shuffleDeck(createFullDeck(base.rules.redDora));
  const deadWall = shuffled.slice(0, 14);
  const liveWall = shuffled.slice(14);

  const players = base.players.map((p, idx) => {
    const rawHand = liveWall.splice(0, 13);
    return {
      ...p,
      seatWind: getSeatWindFor(idx, base.dealerIndex),
      hand: sortTiles(rawHand),
      drawnTile: null as TileInstance | null,
      discards: [] as DiscardEntry[],
      isRiichi: false,
      ippatsuEligible: false,
      tempFuriten: false,
    };
  }) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  // 庄家摸第 14 张牌（此时剩余牌山正好为 70 张！）
  const firstDraw = liveWall.shift() ?? null;
  players[base.dealerIndex] = {
    ...players[base.dealerIndex],
    drawnTile: firstDraw,
  };

  return {
    ...base,
    liveWall,
    deadWall,
    doraIndicatorCount: 1,
    players,
    currentTurn: base.dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingRonSeats: [],
    lastResult: null,
  };
}

function finishWithExhaustiveDraw(state: MatchState): MatchState {
  const tenpaiSeats: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (getTenpaiWaits(state.players[i].hand).length > 0) {
      tenpaiSeats.push(i);
    }
  }

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  if (tenpaiSeats.length > 0 && tenpaiSeats.length < 4) {
    const gain = 3000 / tenpaiSeats.length;
    const loss = 3000 / (4 - tenpaiSeats.length);
    for (let i = 0; i < 4; i++) {
      deltas[i] = tenpaiSeats.includes(i) ? gain : -loss;
    }
  }

  const nextPlayers = state.players.map((p, i) => ({
    ...p,
    points: p.points + deltas[i],
  })) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  const dealerContinues = tenpaiSeats.includes(state.dealerIndex);

  return {
    ...state,
    players: nextPlayers,
    phase: 'round_over',
    lastDiscard: null,
    pendingRonSeats: [],
    lastResult: {
      type: 'draw',
      winnerIndex: null,
      loserIndex: null,
      winTile: null,
      winningHand: [],
      yaku: [],
      totalHan: 0,
      tierLabel: '荒牌流局',
      baseWinPoints: 0,
      pointDeltas: deltas,
      tenpaiSeats,
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: [],
      dealerContinues,
    },
  };
}

/** 切牌并推进到荣和询问或下家摸牌 */
export function performDiscard(
  state: MatchState,
  seatIndex: number,
  tileId: string,
  options?: { declareRiichi?: boolean; autoSort?: boolean },
): MatchState {
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) {
    return state;
  }

  const p = state.players[seatIndex];
  const declareRiichi = Boolean(options?.declareRiichi && !p.isRiichi);
  const autoSort = options?.autoSort ?? true;

  let discardedTile: TileInstance | null = null;
  let tsumogiri = false;
  let nextHand = [...p.hand];

  if (p.drawnTile && p.drawnTile.id === tileId) {
    discardedTile = p.drawnTile;
    tsumogiri = true;
  } else {
    const idx = nextHand.findIndex((t) => t.id === tileId);
    if (idx === -1) return state;
    discardedTile = nextHand[idx];
    nextHand.splice(idx, 1);
    if (p.drawnTile) {
      nextHand.push(p.drawnTile);
    }
    tsumogiri = false;
  }

  if (autoSort || !p.isHuman) {
    nextHand = sortTiles(nextHand);
  }

  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  let nextRiichiSticks = state.riichiSticks;
  let nextPoints = p.points;
  let nextIsRiichi = p.isRiichi;
  let nextIppatsu = false;

  if (declareRiichi && p.points >= 1000) {
    nextPoints -= 1000;
    nextRiichiSticks += 1;
    nextIsRiichi = true;
    nextIppatsu = true;
  }

  nextPlayers[seatIndex] = {
    ...p,
    points: nextPoints,
    hand: nextHand,
    drawnTile: null,
    discards: [
      ...p.discards,
      {
        tile: discardedTile,
        tsumogiri,
        isRiichiDeclare: declareRiichi,
      },
    ],
    isRiichi: nextIsRiichi,
    ippatsuEligible: nextIppatsu,
    tempFuriten: false,
  };

  const afterDiscardState: MatchState = {
    ...state,
    players: nextPlayers,
    riichiSticks: nextRiichiSticks,
    lastDiscard: { seatIndex, tile: discardedTile },
  };

  // 按出牌顺位依次检查其余三家是否可荣和
  const ronCandidates: number[] = [];
  for (let offset = 1; offset <= 3; offset++) {
    const otherIdx = (seatIndex + offset) % 4;
    const evalRes = evaluateRonFor(afterDiscardState, otherIdx, discardedTile);
    if (evalRes) {
      ronCandidates.push(otherIdx);
    }
  }

  if (ronCandidates.length > 0) {
    return {
      ...afterDiscardState,
      phase: 'awaiting_ron',
      pendingRonSeats: ronCandidates,
    };
  }

  return drawForNextSeat(afterDiscardState, (seatIndex + 1) % 4);
}

export function drawForNextSeat(state: MatchState, nextSeatIndex: number): MatchState {
  if (state.liveWall.length === 0) {
    return finishWithExhaustiveDraw(state);
  }

  const nextWall = [...state.liveWall];
  const drawn = nextWall.shift()!;
  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  nextPlayers[nextSeatIndex] = {
    ...nextPlayers[nextSeatIndex],
    drawnTile: drawn,
    tempFuriten: nextPlayers[nextSeatIndex].isRiichi ? nextPlayers[nextSeatIndex].tempFuriten : false,
  };

  return {
    ...state,
    liveWall: nextWall,
    players: nextPlayers,
    currentTurn: nextSeatIndex,
    phase: 'awaiting_discard',
    pendingRonSeats: [],
  };
}

/** 声明自摸和牌 */
export function declareTsumo(state: MatchState, seatIndex: number): MatchState {
  const evalRes = evaluateTsumoFor(state, seatIndex);
  const p = state.players[seatIndex];
  if (!evalRes || !p.drawnTile) return state;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const isWinnerDealer = seatIndex === state.dealerIndex;
  const honbaEach = state.honba * 100;

  let totalReceived = 0;
  for (let i = 0; i < 4; i++) {
    if (i === seatIndex) continue;
    const pay = isWinnerDealer
      ? evalRes.nonDealerPay + honbaEach
      : (i === state.dealerIndex ? evalRes.dealerPay : evalRes.nonDealerPay) + honbaEach;
    deltas[i] = -pay;
    totalReceived += pay;
  }

  const riichiBonus = state.riichiSticks * 1000;
  deltas[seatIndex] = totalReceived + riichiBonus;

  const nextPlayers = state.players.map((pl, i) => ({
    ...pl,
    points: pl.points + deltas[i],
  })) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  return {
    ...state,
    players: nextPlayers,
    riichiSticks: 0,
    phase: 'round_over',
    lastResult: {
      type: 'tsumo',
      winnerIndex: seatIndex,
      loserIndex: null,
      winTile: p.drawnTile,
      winningHand: sortTiles(p.hand),
      yaku: evalRes.yaku,
      totalHan: evalRes.totalHan,
      tierLabel: evalRes.tierLabel,
      baseWinPoints: evalRes.totalPoints,
      pointDeltas: deltas,
      tenpaiSeats: [seatIndex],
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: p.isRiichi ? getUraDoraIndicators(state) : [],
      dealerContinues: isWinnerDealer,
    },
  };
}

/** 声明荣和 */
export function declareRon(state: MatchState, winnerIndex: number): MatchState {
  if (state.phase !== 'awaiting_ron' || !state.lastDiscard) return state;
  const { seatIndex: loserIndex, tile: winTile } = state.lastDiscard;
  const evalRes = evaluateRonFor(state, winnerIndex, winTile);
  if (!evalRes) return state;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const honbaBonus = state.honba * 300;
  const riichiBonus = state.riichiSticks * 1000;
  const pay = evalRes.totalPoints + honbaBonus;

  deltas[loserIndex] = -pay;
  deltas[winnerIndex] = pay + riichiBonus;

  const nextPlayers = state.players.map((pl, i) => ({
    ...pl,
    points: pl.points + deltas[i],
  })) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  const winner = state.players[winnerIndex];

  return {
    ...state,
    players: nextPlayers,
    riichiSticks: 0,
    phase: 'round_over',
    pendingRonSeats: [],
    lastResult: {
      type: 'ron',
      winnerIndex,
      loserIndex,
      winTile,
      winningHand: sortTiles(winner.hand),
      yaku: evalRes.yaku,
      totalHan: evalRes.totalHan,
      tierLabel: evalRes.tierLabel,
      baseWinPoints: evalRes.totalPoints,
      pointDeltas: deltas,
      tenpaiSeats: [winnerIndex],
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: winner.isRiichi ? getUraDoraIndicators(state) : [],
      dealerContinues: winnerIndex === state.dealerIndex,
    },
  };
}

/** 玩家跳过荣和 */
export function skipRon(state: MatchState, seatIndex: number): MatchState {
  if (state.phase !== 'awaiting_ron' || !state.lastDiscard) return state;

  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];
  // 跳过荣和触发同巡振听（立直状态则永久振听至局末）
  nextPlayers[seatIndex] = {
    ...nextPlayers[seatIndex],
    tempFuriten: true,
  };

  const remaining = state.pendingRonSeats.filter((idx) => idx !== seatIndex);
  if (remaining.length > 0) {
    return {
      ...state,
      players: nextPlayers,
      pendingRonSeats: remaining,
    };
  }

  return drawForNextSeat(
    { ...state, players: nextPlayers, pendingRonSeats: [] },
    (state.lastDiscard.seatIndex + 1) % 4,
  );
}

export type AiDecision =
  | { type: 'none' }
  | { type: 'ron'; seatIndex: number }
  | { type: 'tsumo'; seatIndex: number }
  | {
      type: 'discard';
      seatIndex: number;
      tileId: string;
      declareRiichi: boolean;
      tsumogiri: boolean;
      /** 手切时对应手牌中的下标（0..12），摸切时为 -1 */
      handIndex: number;
    };

/** 仅计算 AI 本步决策（不立即变更状态），方便 UI 先播放真实手切/摸切抽牌动画 */
export function decideAiAction(state: MatchState): AiDecision {
  if (state.phase === 'awaiting_ron') {
    const aiWinner = state.pendingRonSeats.find((idx) => !state.players[idx].isHuman);
    if (aiWinner !== undefined) {
      return { type: 'ron', seatIndex: aiWinner };
    }
    return { type: 'none' };
  }

  if (state.phase !== 'awaiting_discard') return { type: 'none' };
  const seatIndex = state.currentTurn;
  const p = state.players[seatIndex];
  if (p.isHuman) return { type: 'none' };

  if (evaluateTsumoFor(state, seatIndex)) {
    return { type: 'tsumo', seatIndex };
  }

  if (p.isRiichi && p.drawnTile) {
    return {
      type: 'discard',
      seatIndex,
      tileId: p.drawnTile.id,
      declareRiichi: false,
      tsumogiri: true,
      handIndex: -1,
    };
  }

  const riichiIds = getRiichiDiscardableIds(state, seatIndex);
  if (riichiIds.length > 0) {
    const chosenId = riichiIds[0];
    const isTsumogiri = p.drawnTile?.id === chosenId;
    return {
      type: 'discard',
      seatIndex,
      tileId: chosenId,
      declareRiichi: true,
      tsumogiri: isTsumogiri,
      handIndex: isTsumogiri ? -1 : p.hand.findIndex((t) => t.id === chosenId),
    };
  }

  const chosen = chooseAiDiscard(
    p.hand,
    p.drawnTile,
    p.seatWind,
    state.roundWind,
    state.rules.aiDifficulty,
  );
  const isTsumogiri = p.drawnTile?.id === chosen.id;
  return {
    type: 'discard',
    seatIndex,
    tileId: chosen.id,
    declareRiichi: false,
    tsumogiri: isTsumogiri,
    handIndex: isTsumogiri ? -1 : p.hand.findIndex((t) => t.id === chosen.id),
  };
}

/** 执行一次 AI 思考并出牌 / 立直 / 自摸 */
export function stepAiTurn(state: MatchState): MatchState {
  const decision = decideAiAction(state);
  if (decision.type === 'ron') return declareRon(state, decision.seatIndex);
  if (decision.type === 'tsumo') return declareTsumo(state, decision.seatIndex);
  if (decision.type === 'discard') {
    return performDiscard(state, decision.seatIndex, decision.tileId, {
      declareRiichi: decision.declareRiichi,
    });
  }
  return state;
}

/** 进入下一小局或终局 */
export function advanceToNextRound(state: MatchState): MatchState {
  if (state.phase !== 'round_over' || !state.lastResult) return state;

  // 击飞判定
  if (state.rules.bustEndsGame && state.players.some((p) => p.points < 0)) {
    return { ...state, phase: 'match_over' };
  }

  // 一局战结束
  if (state.rules.matchLength === 'one_hand') {
    return { ...state, phase: 'match_over' };
  }

  const { dealerContinues, type } = state.lastResult;

  if (dealerContinues) {
    return dealRound({
      ...state,
      honba: state.honba + 1,
    });
  }

  // 轮庄
  const nextDealer = (state.dealerIndex + 1) % 4;
  let nextWind = state.roundWind;
  let nextRoundNum = state.roundNumber + 1;

  if (nextRoundNum > 4) {
    if (state.rules.matchLength === 'east') {
      return { ...state, phase: 'match_over' };
    }
    if (state.roundWind === 'east') {
      nextWind = 'south';
      nextRoundNum = 1;
    } else {
      return { ...state, phase: 'match_over' };
    }
  }

  return dealRound({
    ...state,
    roundWind: nextWind,
    roundNumber: nextRoundNum,
    dealerIndex: nextDealer,
    honba: type === 'draw' ? state.honba + 1 : 0,
  });
}

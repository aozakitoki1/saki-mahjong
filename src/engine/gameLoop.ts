import {
  calculateShanten,
  chooseAiDiscard,
  evaluateHandWin,
  getTenpaiWaits,
  type OpenMeld,
  type WinEvaluation,
  type YakuEntry,
} from './handEval';
import {
  createFullDeck,
  doraKindFromIndicator,
  isSimple,
  kindToLabel,
  shuffleDeck,
  sortTiles,
  type TileInstance,
} from './tiles';
import type { RoomRules, SeatedPlayer, SeatWind } from './types';

export interface DiscardEntry {
  tile: TileInstance;
  tsumogiri: boolean;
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
  melds: OpenMeld[];
  discards: DiscardEntry[];
  isRiichi: boolean;
  ippatsuEligible: boolean;
  tempFuriten: boolean;
  /** 刚鸣牌后的食替禁切牌种列表，出牌后立即清空 */
  forbiddenDiscardKinds: number[];
}

export interface ChiOption {
  id: string;
  consumeTiles: [TileInstance, TileInstance];
  label: string;
  /** 吃牌后因食替禁止立刻打出的牌种 */
  forbiddenKinds: number[];
}

export interface SeatCallOption {
  seatIndex: number;
  canRon: boolean;
  canPon: boolean;
  canDaiminkan: boolean;
  chiOptions: ChiOption[];
}

export interface PendingCallOffer {
  fromSeatIndex: number;
  tile: TileInstance;
  isChankan: boolean;
  /** 若来自加杠抢杠询问，跳过后需为该座位执行岭上补牌 */
  pendingKakanSeat: number | null;
  options: SeatCallOption[];
}

export interface SelfKanOption {
  id: string;
  type: 'ankan' | 'kakan';
  kind: number;
  label: string;
  meldId?: string;
}

export type RoundPhase = 'awaiting_discard' | 'awaiting_call' | 'round_over' | 'match_over';

export interface RoundResult {
  type: 'tsumo' | 'ron' | 'draw';
  winnerIndex: number | null;
  loserIndex: number | null;
  winTile: TileInstance | null;
  winningHand: TileInstance[];
  winningMelds: OpenMeld[];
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
  roundNumber: number;
  honba: number;
  riichiSticks: number;
  dealerIndex: number;
  liveWall: TileInstance[];
  deadWall: TileInstance[];
  doraIndicatorCount: number;
  totalKans: number;
  lastDrawWasRinshan: boolean;
  players: [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];
  currentTurn: number;
  phase: RoundPhase;
  lastDiscard: { seatIndex: number; tile: TileInstance } | null;
  pendingCallOffer: PendingCallOffer | null;
  /** 最近一次吃/碰/杠/立直提示，便于玩家注意桌上动态 */
  lastAnnouncement: { seatIndex: number; text: string; seq: number } | null;
  lastResult: RoundResult | null;
}

const WIND_ORDER: SeatWind[] = ['east', 'south', 'west', 'north'];

let announcementSeq = 1;

function makeAnnouncement(seatIndex: number, text: string) {
  return { seatIndex, text, seq: announcementSeq++ };
}

export function getSeatWindFor(seatIndex: number, dealerIndex: number): SeatWind {
  return WIND_ORDER[(seatIndex - dealerIndex + 4) % 4];
}

export function isPlayerMenzen(player: PlayerRoundState): boolean {
  return player.melds.every((m) => !m.isOpen);
}

export function getActiveDoraIndicators(state: MatchState): TileInstance[] {
  const indicators: TileInstance[] = [];
  for (let i = 0; i < state.doraIndicatorCount; i++) {
    const t = state.deadWall[4 + i * 2];
    if (t) indicators.push(t);
  }
  return indicators;
}

export function getUraDoraIndicators(state: MatchState): TileInstance[] {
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
  const waits = getTenpaiWaits(player.hand, player.melds);
  if (waits.length === 0) return false;
  const discardedKinds = new Set(player.discards.map((d) => d.tile.kind));
  return waits.some((w) => discardedKinds.has(w));
}

/** 查询当前行动玩家能否声明立直（必须门清，允许暗杠），以及可选切出的牌 id */
export function getRiichiDiscardableIds(state: MatchState, seatIndex: number): string[] {
  const p = state.players[seatIndex];
  if (p.isRiichi || !isPlayerMenzen(p)) return [];
  if (p.points < 1000) return [];
  if (state.liveWall.length < 4) return [];

  const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
  const expected = 14 - p.melds.length * 3;
  if (all.length !== expected) return [];

  const validIds: string[] = [];
  for (const candidate of all) {
    const rem = all.filter((t) => t.id !== candidate.id);
    if (getTenpaiWaits(rem, p.melds).length > 0) {
      validIds.push(candidate.id);
    }
  }
  return validIds;
}

/** 查询当前行动玩家本回合可执行的暗杠 / 加杠选项 */
export function getSelfKanOptions(state: MatchState, seatIndex: number): SelfKanOption[] {
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) return [];
  if (state.totalKans >= 4 || state.liveWall.length === 0) return [];

  const p = state.players[seatIndex];
  const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
  const options: SelfKanOption[] = [];

  // 1. 暗杠检查
  const byKind = new Map<number, TileInstance[]>();
  for (const t of all) {
    const list = byKind.get(t.kind) ?? [];
    list.push(t);
    byKind.set(t.kind, list);
  }

  for (const [kind, tiles] of byKind.entries()) {
    if (tiles.length === 4) {
      if (p.isRiichi) {
        // 立直后仅允许对刚摸到的第 4 张暗杠，且不能改变听牌结构
        if (!p.drawnTile || p.drawnTile.kind !== kind) continue;
        const oldWaits = getTenpaiWaits(p.hand, p.melds);
        const remHand = all.filter((t) => t.kind !== kind);
        const dummyAnkan: OpenMeld = {
          id: 'test',
          type: 'ankan',
          tiles,
          isOpen: false,
        };
        const newWaits = getTenpaiWaits(remHand, [...p.melds, dummyAnkan]);
        const sameWaits =
          oldWaits.length === newWaits.length &&
          oldWaits.every((w, i) => w === newWaits[i]);
        if (!sameWaits) continue;
      }
      options.push({
        id: `ankan-${kind}`,
        type: 'ankan',
        kind,
        label: `暗杠 ${kindToLabel(kind)}`,
      });
    }
  }

  // 2. 加杠检查（仅非立直状态下）
  if (!p.isRiichi) {
    for (const meld of p.melds) {
      if (meld.type !== 'pon') continue;
      const k = meld.tiles[0].kind;
      if (all.some((t) => t.kind === k)) {
        options.push({
          id: `kakan-${meld.id}`,
          type: 'kakan',
          kind: k,
          label: `加杠 ${kindToLabel(k)}`,
          meldId: meld.id,
        });
      }
    }
  }

  return options;
}

export function evaluateTsumoFor(state: MatchState, seatIndex: number): WinEvaluation | null {
  const p = state.players[seatIndex];
  if (!p.drawnTile) return null;
  const concealed = [...p.hand, p.drawnTile];
  if (concealed.length !== 14 - p.melds.length * 3) return null;

  const evalRes = evaluateHandWin({
    concealedTiles: concealed,
    melds: p.melds,
    winTile: p.drawnTile,
    isTsumo: true,
    isRiichi: p.isRiichi,
    isIppatsu: p.ippatsuEligible,
    isLastTile: state.liveWall.length === 0,
    isRinshan: state.lastDrawWasRinshan,
    isChankan: false,
    openTanyao: state.rules.openTanyao,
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
  isChankan = false,
): WinEvaluation | null {
  const p = state.players[seatIndex];
  if (p.hand.length !== 13 - p.melds.length * 3) return null;
  if (isPlayerFuriten(p)) return null;

  const concealed = [...p.hand, discardedTile];
  const evalRes = evaluateHandWin({
    concealedTiles: concealed,
    melds: p.melds,
    winTile: discardedTile,
    isTsumo: false,
    isRiichi: p.isRiichi,
    isIppatsu: p.ippatsuEligible,
    isLastTile: state.liveWall.length === 0 && !isChankan,
    isRinshan: false,
    isChankan,
    openTanyao: state.rules.openTanyao,
    isDealer: seatIndex === state.dealerIndex,
    seatWind: p.seatWind,
    roundWind: state.roundWind,
    doraKinds: getActiveDoraKinds(state, p.isRiichi),
  });
  return evalRes.valid ? evalRes : null;
}

function findChiOptions(hand: TileInstance[], targetTile: TileInstance): ChiOption[] {
  if (targetTile.kind >= 27) return [];
  const k = targetTile.kind;
  const num = k % 9;
  const shapes: { a: number; b: number; forbidden: number[] }[] = [];

  if (num >= 2) {
    // [k-2, k-1] 吃 k；食替禁切 k 与 k-3（若存在）
    shapes.push({
      a: k - 2,
      b: k - 1,
      forbidden: num >= 3 ? [k, k - 3] : [k],
    });
  }
  if (num >= 1 && num <= 7) {
    // [k-1, k+1] 嵌张吃 k；食替禁切 k
    shapes.push({
      a: k - 1,
      b: k + 1,
      forbidden: [k],
    });
  }
  if (num <= 6) {
    // [k+1, k+2] 吃 k；食替禁切 k 与 k+3（若存在）
    shapes.push({
      a: k + 1,
      b: k + 2,
      forbidden: num <= 5 ? [k, k + 3] : [k],
    });
  }

  const options: ChiOption[] = [];
  for (const s of shapes) {
    // 优先选取普通牌，若只有赤 5 则用赤 5
    const tileA =
      hand.find((t) => t.kind === s.a && !t.isRed) ?? hand.find((t) => t.kind === s.a);
    const tileB =
      hand.find((t) => t.kind === s.b && !t.isRed) ?? hand.find((t) => t.kind === s.b);
    if (!tileA || !tileB) continue;

    // 确保吃完后手里仍有非食替牌可切
    const remaining = hand.filter((t) => t.id !== tileA.id && t.id !== tileB.id);
    if (!remaining.some((t) => !s.forbidden.includes(t.kind))) continue;

    options.push({
      id: `chi-${s.a}-${s.b}`,
      consumeTiles: [tileA, tileB],
      label: `${kindToLabel(s.a)}・${kindToLabel(s.b)}`,
      forbiddenKinds: s.forbidden,
    });
  }

  return options;
}

/** 初始化全新一整场对局 */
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
    melds: [] as OpenMeld[],
    discards: [] as DiscardEntry[],
    isRiichi: false,
    ippatsuEligible: false,
    tempFuriten: false,
    forbiddenDiscardKinds: [] as number[],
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
    totalKans: 0,
    lastDrawWasRinshan: false,
    players: initialPlayers,
    currentTurn: dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastAnnouncement: null,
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
      melds: [] as OpenMeld[],
      discards: [] as DiscardEntry[],
      isRiichi: false,
      ippatsuEligible: false,
      tempFuriten: false,
      forbiddenDiscardKinds: [] as number[],
    };
  }) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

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
    totalKans: 0,
    lastDrawWasRinshan: false,
    players,
    currentTurn: base.dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastAnnouncement: null,
    lastResult: null,
  };
}

function clearAllIppatsu(
  players: [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState],
): [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState] {
  return players.map((p) => (p.ippatsuEligible ? { ...p, ippatsuEligible: false } : p)) as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];
}

function finishWithExhaustiveDraw(state: MatchState): MatchState {
  const tenpaiSeats: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (getTenpaiWaits(state.players[i].hand, state.players[i].melds).length > 0) {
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

  return {
    ...state,
    players: nextPlayers,
    phase: 'round_over',
    lastDiscard: null,
    pendingCallOffer: null,
    lastResult: {
      type: 'draw',
      winnerIndex: null,
      loserIndex: null,
      winTile: null,
      winningHand: [],
      winningMelds: [],
      yaku: [],
      totalHan: 0,
      tierLabel: '荒牌流局',
      baseWinPoints: 0,
      pointDeltas: deltas,
      tenpaiSeats,
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: [],
      dealerContinues: tenpaiSeats.includes(state.dealerIndex),
    },
  };
}

/** 切牌并收集其余三家的荣和 / 碰 / 杠 / 吃响应 */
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
  const declareRiichi = Boolean(options?.declareRiichi && !p.isRiichi && isPlayerMenzen(p));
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
    // 校验食替禁切
    if (p.forbiddenDiscardKinds.includes(discardedTile.kind)) {
      return state;
    }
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
    forbiddenDiscardKinds: [],
  };

  const afterDiscard: MatchState = {
    ...state,
    players: nextPlayers,
    riichiSticks: nextRiichiSticks,
    lastDrawWasRinshan: false,
    lastDiscard: { seatIndex, tile: discardedTile },
    lastAnnouncement: declareRiichi ? makeAnnouncement(seatIndex, '立直！') : state.lastAnnouncement,
  };

  const callOptions: SeatCallOption[] = [];
  const canCallFromWall = afterDiscard.liveWall.length > 0;

  for (let offset = 1; offset <= 3; offset++) {
    const otherIdx = (seatIndex + offset) % 4;
    const other = afterDiscard.players[otherIdx];

    const canRon = Boolean(evaluateRonFor(afterDiscard, otherIdx, discardedTile, false));
    let canPon = false;
    let canDaiminkan = false;
    let chiOptions: ChiOption[] = [];

    if (canCallFromWall && !other.isRiichi) {
      const sameCount = other.hand.filter((t) => t.kind === discardedTile.kind).length;
      if (sameCount >= 2 && other.hand.some((t) => t.kind !== discardedTile.kind)) {
        canPon = true;
      }
      if (sameCount >= 3 && afterDiscard.totalKans < 4) {
        canDaiminkan = true;
      }
      // 仅下家（offset === 1）可以吃牌
      if (offset === 1) {
        chiOptions = findChiOptions(other.hand, discardedTile);
      }
    }

    if (canRon || canPon || canDaiminkan || chiOptions.length > 0) {
      callOptions.push({
        seatIndex: otherIdx,
        canRon,
        canPon,
        canDaiminkan,
        chiOptions,
      });
    }
  }

  if (callOptions.length > 0) {
    return {
      ...afterDiscard,
      phase: 'awaiting_call',
      pendingCallOffer: {
        fromSeatIndex: seatIndex,
        tile: discardedTile,
        isChankan: false,
        pendingKakanSeat: null,
        options: callOptions,
      },
    };
  }

  return drawForNextSeat(afterDiscard, (seatIndex + 1) % 4);
}

/** 岭上补牌并翻开新表宝牌指示牌（严格保持 136 张守恒） */
function drawRinshanForSeat(state: MatchState, seatIndex: number): MatchState {
  if (state.totalKans >= 4 || state.liveWall.length === 0) {
    return finishWithExhaustiveDraw(state);
  }

  const rinshanTile = state.deadWall[state.totalKans];
  if (!rinshanTile) {
    return finishWithExhaustiveDraw(state);
  }

  // 从活牌山尾部抽 1 张补入王牌边界，活牌山余牌数 -1
  const nextLiveWall = [...state.liveWall];
  nextLiveWall.pop();

  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  nextPlayers[seatIndex] = {
    ...nextPlayers[seatIndex],
    drawnTile: rinshanTile,
    forbiddenDiscardKinds: [],
  };

  return {
    ...state,
    liveWall: nextLiveWall,
    totalKans: state.totalKans + 1,
    doraIndicatorCount: Math.min(5, state.doraIndicatorCount + 1),
    lastDrawWasRinshan: true,
    players: nextPlayers,
    currentTurn: seatIndex,
    phase: 'awaiting_discard',
    pendingCallOffer: null,
  };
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
    forbiddenDiscardKinds: [],
  };

  return {
    ...state,
    liveWall: nextWall,
    lastDrawWasRinshan: false,
    players: nextPlayers,
    currentTurn: nextSeatIndex,
    phase: 'awaiting_discard',
    pendingCallOffer: null,
  };
}

/** 执行吃牌（消耗 2 张暗手牌 + 吃入上家弃牌，轮到自己出牌） */
export function executeChi(state: MatchState, seatIndex: number, chiOptionId: string): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer || offer.isChankan) return state;

  const seatOpt = offer.options.find((o) => o.seatIndex === seatIndex);
  const chosen = seatOpt?.chiOptions.find((c) => c.id === chiOptionId);
  if (!chosen) return state;

  const nextPlayers = clearAllIppatsu(state.players);
  const discarder = nextPlayers[offer.fromSeatIndex];
  nextPlayers[offer.fromSeatIndex] = {
    ...discarder,
    discards: discarder.discards.slice(0, -1),
  };

  const caller = nextPlayers[seatIndex];
  const consumeIds = new Set(chosen.consumeTiles.map((t) => t.id));
  const remHand = caller.hand.filter((t) => !consumeIds.has(t.id));

  const meldTiles = [offer.tile, ...chosen.consumeTiles].sort((a, b) => a.kind - b.kind);
  const newMeld: OpenMeld = {
    id: `meld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'chi',
    tiles: meldTiles,
    calledTileId: offer.tile.id,
    fromOffset: 3,
    isOpen: true,
  };

  nextPlayers[seatIndex] = {
    ...caller,
    hand: sortTiles(remHand),
    drawnTile: null,
    melds: [...caller.melds, newMeld],
    forbiddenDiscardKinds: chosen.forbiddenKinds,
  };

  return {
    ...state,
    players: nextPlayers,
    currentTurn: seatIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastDrawWasRinshan: false,
    lastAnnouncement: makeAnnouncement(seatIndex, '吃！'),
  };
}

/** 执行碰牌（消耗 2 张同种暗手牌 + 碰入弃牌，轮到自己出牌） */
export function executePon(state: MatchState, seatIndex: number): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer || offer.isChankan) return state;

  const seatOpt = offer.options.find((o) => o.seatIndex === seatIndex);
  if (!seatOpt?.canPon) return state;

  const nextPlayers = clearAllIppatsu(state.players);
  const discarder = nextPlayers[offer.fromSeatIndex];
  nextPlayers[offer.fromSeatIndex] = {
    ...discarder,
    discards: discarder.discards.slice(0, -1),
  };

  const caller = nextPlayers[seatIndex];
  const matching = caller.hand
    .filter((t) => t.kind === offer.tile.kind)
    // 尽量保留赤牌给后面或用普通牌，若仅 2 张则全用
    .sort((a, b) => (a.isRed === b.isRed ? 0 : a.isRed ? 1 : -1));
  const used = matching.slice(0, 2);
  const usedIds = new Set(used.map((t) => t.id));
  const remHand = caller.hand.filter((t) => !usedIds.has(t.id));

  const offset = ((offer.fromSeatIndex - seatIndex + 4) % 4) as 1 | 2 | 3;
  const newMeld: OpenMeld = {
    id: `meld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'pon',
    tiles: [offer.tile, ...used],
    calledTileId: offer.tile.id,
    fromOffset: offset,
    isOpen: true,
  };

  nextPlayers[seatIndex] = {
    ...caller,
    hand: sortTiles(remHand),
    drawnTile: null,
    melds: [...caller.melds, newMeld],
    forbiddenDiscardKinds: [offer.tile.kind],
  };

  return {
    ...state,
    players: nextPlayers,
    currentTurn: seatIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastDrawWasRinshan: false,
    lastAnnouncement: makeAnnouncement(seatIndex, '碰！'),
  };
}

/** 执行大明杠（消耗 3 张同种暗手牌 + 杠入弃牌 -> 岭上补牌 + 翻宝牌） */
export function executeDaiminkan(state: MatchState, seatIndex: number): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer || offer.isChankan) return state;

  const seatOpt = offer.options.find((o) => o.seatIndex === seatIndex);
  if (!seatOpt?.canDaiminkan) return state;

  const nextPlayers = clearAllIppatsu(state.players);
  const discarder = nextPlayers[offer.fromSeatIndex];
  nextPlayers[offer.fromSeatIndex] = {
    ...discarder,
    discards: discarder.discards.slice(0, -1),
  };

  const caller = nextPlayers[seatIndex];
  const matching = caller.hand.filter((t) => t.kind === offer.tile.kind).slice(0, 3);
  const usedIds = new Set(matching.map((t) => t.id));
  const remHand = caller.hand.filter((t) => !usedIds.has(t.id));

  const offset = ((offer.fromSeatIndex - seatIndex + 4) % 4) as 1 | 2 | 3;
  const newMeld: OpenMeld = {
    id: `meld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'daiminkan',
    tiles: [offer.tile, ...matching],
    calledTileId: offer.tile.id,
    fromOffset: offset,
    isOpen: true,
  };

  nextPlayers[seatIndex] = {
    ...caller,
    hand: sortTiles(remHand),
    drawnTile: null,
    melds: [...caller.melds, newMeld],
    forbiddenDiscardKinds: [],
  };

  return drawRinshanForSeat(
    {
      ...state,
      players: nextPlayers,
      lastDiscard: null,
      lastAnnouncement: makeAnnouncement(seatIndex, '杠！'),
    },
    seatIndex,
  );
}

/** 执行暗杠或加杠（加杠先校验抢杠荣和，无人抢杠则立刻岭上补牌） */
export function executeSelfKan(state: MatchState, seatIndex: number, optionId: string): MatchState {
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) return state;
  const opts = getSelfKanOptions(state, seatIndex);
  const chosen = opts.find((o) => o.id === optionId);
  if (!chosen) return state;

  const nextPlayers = clearAllIppatsu(state.players);
  const player = nextPlayers[seatIndex];
  const all = player.drawnTile ? [...player.hand, player.drawnTile] : [...player.hand];

  if (chosen.type === 'ankan') {
    const quad = all.filter((t) => t.kind === chosen.kind);
    if (quad.length !== 4) return state;
    const remHand = all.filter((t) => t.kind !== chosen.kind);

    const newMeld: OpenMeld = {
      id: `meld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'ankan',
      tiles: quad,
      isOpen: false,
    };

    nextPlayers[seatIndex] = {
      ...player,
      hand: sortTiles(remHand),
      drawnTile: null,
      melds: [...player.melds, newMeld],
    };

    return drawRinshanForSeat(
      {
        ...state,
        players: nextPlayers,
        lastAnnouncement: makeAnnouncement(seatIndex, '暗杠！'),
      },
      seatIndex,
    );
  }

  // 加杠分支
  const addedTile = all.find((t) => t.kind === chosen.kind);
  if (!addedTile) return state;
  const remHand = all.filter((t) => t.id !== addedTile.id);

  const updatedMelds = player.melds.map((m) =>
    m.id === chosen.meldId
      ? { ...m, type: 'kakan' as const, tiles: [...m.tiles, addedTile] }
      : m,
  );

  nextPlayers[seatIndex] = {
    ...player,
    hand: sortTiles(remHand),
    drawnTile: null,
    melds: updatedMelds,
  };

  const afterKakan: MatchState = {
    ...state,
    players: nextPlayers,
    lastAnnouncement: makeAnnouncement(seatIndex, '加杠！'),
  };

  // 抢杠荣和检查
  const chankanOptions: SeatCallOption[] = [];
  for (let offset = 1; offset <= 3; offset++) {
    const otherIdx = (seatIndex + offset) % 4;
    if (evaluateRonFor(afterKakan, otherIdx, addedTile, true)) {
      chankanOptions.push({
        seatIndex: otherIdx,
        canRon: true,
        canPon: false,
        canDaiminkan: false,
        chiOptions: [],
      });
    }
  }

  if (chankanOptions.length > 0) {
    return {
      ...afterKakan,
      phase: 'awaiting_call',
      pendingCallOffer: {
        fromSeatIndex: seatIndex,
        tile: addedTile,
        isChankan: true,
        pendingKakanSeat: seatIndex,
        options: chankanOptions,
      },
    };
  }

  return drawRinshanForSeat(afterKakan, seatIndex);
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
    pendingCallOffer: null,
    lastResult: {
      type: 'tsumo',
      winnerIndex: seatIndex,
      loserIndex: null,
      winTile: p.drawnTile,
      winningHand: sortTiles(p.hand),
      winningMelds: p.melds,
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

/** 声明荣和（支持普通荣和与抢杠荣和） */
export function declareRon(state: MatchState, winnerIndex: number): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  const evalRes = evaluateRonFor(state, winnerIndex, offer.tile, offer.isChankan);
  if (!evalRes) return state;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const honbaBonus = state.honba * 300;
  const riichiBonus = state.riichiSticks * 1000;
  const pay = evalRes.totalPoints + honbaBonus;

  deltas[offer.fromSeatIndex] = -pay;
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
    pendingCallOffer: null,
    lastResult: {
      type: 'ron',
      winnerIndex,
      loserIndex: offer.fromSeatIndex,
      winTile: offer.tile,
      winningHand: sortTiles(winner.hand),
      winningMelds: winner.melds,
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

/** 玩家跳过本次鸣牌/荣和询问，交由剩余 AI 按优先级决策或继续下一巡摸牌 */
export function skipCallOffer(state: MatchState, seatIndex: number): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  const seatOpt = offer.options.find((o) => o.seatIndex === seatIndex);
  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  // 跳过荣和触发同巡振听
  if (seatOpt?.canRon) {
    nextPlayers[seatIndex] = {
      ...nextPlayers[seatIndex],
      tempFuriten: true,
    };
  }

  const remaining = offer.options.filter((o) => o.seatIndex !== seatIndex);
  if (remaining.length === 0) {
    if (offer.pendingKakanSeat !== null) {
      return drawRinshanForSeat(
        { ...state, players: nextPlayers, pendingCallOffer: null },
        offer.pendingKakanSeat,
      );
    }
    return drawForNextSeat(
      { ...state, players: nextPlayers, pendingCallOffer: null },
      (offer.fromSeatIndex + 1) % 4,
    );
  }

  return resolveAiCallsOnOffer({
    ...state,
    players: nextPlayers,
    pendingCallOffer: { ...offer, options: remaining },
  });
}

/** 评估某 AI 是否愿意鸣牌（稳健逻辑：役牌碰 / 副露推进食断或混一色听牌） */
function shouldAiCallPon(state: MatchState, seatIndex: number, tile: TileInstance): boolean {
  const p = state.players[seatIndex];
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const isYakuhai =
    tile.kind >= 31 ||
    tile.kind === windKindMap[p.seatWind] ||
    tile.kind === windKindMap[state.roundWind];
  if (isYakuhai) return true;

  // 食断有效时，若全手牌倾向中张且碰后能大幅降低向听
  if (state.rules.openTanyao && isSimple(tile.kind)) {
    const simpleRatio = p.hand.filter((t) => isSimple(t.kind)).length / Math.max(1, p.hand.length);
    if (simpleRatio >= 0.78) {
      const before = calculateShanten(p.hand, p.melds);
      const rem = [...p.hand];
      let removed = 0;
      for (let i = rem.length - 1; i >= 0 && removed < 2; i--) {
        if (rem[i].kind === tile.kind) {
          rem.splice(i, 1);
          removed++;
        }
      }
      const after = calculateShanten(rem, [
        ...p.melds,
        { id: 'tmp', type: 'pon', tiles: [tile, tile, tile], isOpen: true },
      ]);
      if (after <= 1 && after < before) return true;
    }
  }
  return false;
}

function chooseAiChiOption(state: MatchState, seatIndex: number, seatOpt: SeatCallOption): ChiOption | null {
  if (seatOpt.chiOptions.length === 0) return null;
  const p = state.players[seatIndex];
  const alreadyHasYaku =
    p.melds.some((m) => m.type !== 'chi' && m.tiles[0].kind >= 27) ||
    (state.rules.openTanyao && p.hand.every((t) => isSimple(t.kind)));
  if (!alreadyHasYaku) return null;

  const before = calculateShanten(p.hand, p.melds);
  for (const chi of seatOpt.chiOptions) {
    const consumeIds = new Set(chi.consumeTiles.map((t) => t.id));
    const rem = p.hand.filter((t) => !consumeIds.has(t.id));
    const after = calculateShanten(rem, [
      ...p.melds,
      { id: 'tmp', type: 'chi', tiles: [state.pendingCallOffer!.tile, ...chi.consumeTiles], isOpen: true },
    ]);
    if (after === 0 && after < before) {
      return chi;
    }
  }
  return null;
}

/** 结算所有剩余 AI 对当前鸣牌/荣和询问的响应（优先级：荣和 > 碰/杠 > 吃 > 继续摸牌） */
export function resolveAiCallsOnOffer(state: MatchState): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  const aiOpts = offer.options.filter((o) => !state.players[o.seatIndex].isHuman);

  // 1. 荣和最高优先级
  const aiRon = aiOpts.find((o) => o.canRon);
  if (aiRon) {
    return declareRon(state, aiRon.seatIndex);
  }

  // 2. 碰 / 大明杠次之
  if (!offer.isChankan) {
    for (const opt of aiOpts) {
      if (opt.canDaiminkan && shouldAiCallPon(state, opt.seatIndex, offer.tile)) {
        return executeDaiminkan(state, opt.seatIndex);
      }
      if (opt.canPon && shouldAiCallPon(state, opt.seatIndex, offer.tile)) {
        return executePon(state, opt.seatIndex);
      }
    }

    // 3. 吃牌
    for (const opt of aiOpts) {
      const chi = chooseAiChiOption(state, opt.seatIndex, opt);
      if (chi) {
        return executeChi(state, opt.seatIndex, chi.id);
      }
    }
  }

  // 全部无人鸣牌
  if (offer.pendingKakanSeat !== null) {
    return drawRinshanForSeat(
      { ...state, pendingCallOffer: null },
      offer.pendingKakanSeat,
    );
  }

  return drawForNextSeat(
    { ...state, pendingCallOffer: null },
    (offer.fromSeatIndex + 1) % 4,
  );
}

export type AiDecision =
  | { type: 'none' }
  | { type: 'resolve_call' }
  | { type: 'tsumo'; seatIndex: number }
  | { type: 'self_kan'; seatIndex: number; optionId: string }
  | {
      type: 'discard';
      seatIndex: number;
      tileId: string;
      declareRiichi: boolean;
      tsumogiri: boolean;
      handIndex: number;
    };

/** 仅计算 AI 本步决策，方便 UI 播放手摸切动画 */
export function decideAiAction(state: MatchState): AiDecision {
  if (state.phase === 'awaiting_call') {
    return { type: 'resolve_call' };
  }

  if (state.phase !== 'awaiting_discard') return { type: 'none' };
  const seatIndex = state.currentTurn;
  const p = state.players[seatIndex];
  if (p.isHuman) return { type: 'none' };

  // 1. 能自摸直接自摸
  if (evaluateTsumoFor(state, seatIndex)) {
    return { type: 'tsumo', seatIndex };
  }

  // 2. 可暗杠/加杠时适度开杠（例如手握暗刻4张或已碰牌加杠）
  const kanOpts = getSelfKanOptions(state, seatIndex);
  if (kanOpts.length > 0 && !p.isRiichi) {
    return { type: 'self_kan', seatIndex, optionId: kanOpts[0].id };
  }

  // 3. 已立直只能摸切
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

  // 4. 满足立直条件宣告立直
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

  // 5. 按牌效选择切牌（遵守食替限制）
  const chosen = chooseAiDiscard(
    p.hand,
    p.drawnTile,
    p.melds,
    p.seatWind,
    state.roundWind,
    state.rules.aiDifficulty,
    p.forbiddenDiscardKinds,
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

/** 进入下一小局或终局 */
export function advanceToNextRound(state: MatchState): MatchState {
  if (state.phase !== 'round_over' || !state.lastResult) return state;

  if (state.rules.bustEndsGame && state.players.some((p) => p.points < 0)) {
    return { ...state, phase: 'match_over' };
  }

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

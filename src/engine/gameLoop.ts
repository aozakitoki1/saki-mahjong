import {
  analyzeNodokaDiscards,
  applySakiRinshanHook,
  applyTokiFutureRewriteDraw,
  buildGoodShapeIishantenFromPool,
  buildGoodShapeRyanshantenFromPool,
  buildKuroDoraHandFromPool,
  buildSakiTwoPairsHandFromPool,
  buildTenhouHandFromPool,
  canSeeThroughMomokoStealth,
  checkHisaBadWait,
  enforceHellIishantenDraw,
  enforceHellIishantenRinshan,
  evaluateRyuukaResonance,
  getOpponentDangerKinds,
  isImmuneToOpponentAbilities,
  isTileDoraOrRed,
  isToukaWelcomeEligible,
  shouldActivateStillWater,
  suppressOpponentDraw,
  swapDeepMountainTileToFront,
  swapEffectiveTileToFront,
  swapSafeTileToFront,
  swapWinningTileToFront,
  tryKuroDoraDrawSwap,
  trySakiKakanTileSwap,
  trySakiPairToTripletSwap,
  type SuperpowerCutIn,
} from './abilities';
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
  isTerminalOrHonor,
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
  /** 第一巡无鸣牌直接立直（两立直 / W立直，2 番） */
  isDoubleRiichi: boolean;
  ippatsuEligible: boolean;
  tempFuriten: boolean;
  /** 立直后错过荣和张导致的永久振听（持续至本局结束） */
  riichiFuriten: boolean;
  forbiddenDiscardKinds: number[];
  /** 宫永咲【对子成面】本局已触发次数（最多 3 次）与冷却巡数 */
  sakiTripletTriggers: number;
  sakiTripletCooldown: number;
  /** 原村和打出最优牌效后获得下巡进张加成 */
  nodokaOptimalBonus: boolean;
  /** 竹井久逆牌效蓄力层数（0..3） */
  hisaAdversityCharge: number;
  /** 龙门渕透华【欢迎光临】确定 4 番以上立直已激活 */
  toukaWelcomeActive: boolean;
  /** 东横桃子【隐身立直】剩余诱导巡数（立直后持续 3 巡） */
  momokoStealthTurns: number;
  /** 福路美穗子【右眼睁开】本局是否已睁眼（对手听牌/立直或中盘余牌<=44自动睁开） */
  mihokoRightEyeOpen: boolean;
  /** 松实玄【破碎的祝福】本局是否处于封印状态（切出表宝牌或赤宝牌后封印本局+接下来2小局） */
  kuroSealedThisRound: boolean;
  /** 高鸭稳乃【深山夺牌】本局是否已触发过进入深山演出 */
  shizunoDeepMountainAnnounced: boolean;
  /** 园城寺怜【二巡先 · 改写未来】本小局主动技能是否已使用 */
  tokiRewriteUsed: boolean;
  /** 园城寺怜【二巡先 · 改写未来】已激活，将在下一次自己摸牌时从前方 6 枚锁定最优牌 */
  tokiRewriteActive: boolean;
  /** 清水谷龙华【羁绊共鸣（怜的视线）】本局是否已觉醒 */
  ryuukaResonanceActive: boolean;
  /** 清水谷龙华【羁绊共鸣】触发原因说明 */
  ryuukaResonanceReason: string;
}

export interface ChiOption {
  id: string;
  consumeTiles: [TileInstance, TileInstance];
  label: string;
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

export interface TenpaiHandReveal {
  seatIndex: number;
  hand: TileInstance[];
  melds: OpenMeld[];
  waits: number[];
}

export interface MultiRonWinnerEntry {
  winnerIndex: number;
  winningHand: TileInstance[];
  winningMelds: OpenMeld[];
  yaku: YakuEntry[];
  totalHan: number;
  tierLabel: string;
  baseWinPoints: number;
  uraDoraIndicators: TileInstance[];
}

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
  /** 一炮多响（双响 / 三响）时的全部和牌家明细（按点炮者下家顺位排列） */
  multiRonEntries?: MultiRonWinnerEntry[];
  /** 荒牌流局时的听牌亮牌数据 */
  tenpaiHands?: TenpaiHandReveal[];
  /** 途中流局原因（如四杠散了） */
  abortiveReason?: string;
  doraIndicators: TileInstance[];
  uraDoraIndicators: TileInstance[];
  dealerContinues: boolean;
}

export interface MatchState {
  rules: RoomRules;
  roundWind: 'east' | 'south' | 'west';
  roundNumber: number;
  honba: number;
  riichiSticks: number;
  dealerIndex: number;
  liveWall: TileInstance[];
  deadWall: TileInstance[];
  doraIndicatorCount: number;
  totalKans: number;
  lastDrawWasRinshan: boolean;
  /** 天江衣【海底领域】当前小局领域持有者（东4/南4及连庄自动必定发动） */
  haiteiDomainOwner: number | null;
  /** 龙门渕透华【治水透华】本局开启者（全场禁吃/碰/明杠/加杠，暗杠不禁用，原村和免疫） */
  stillWaterOwner: number | null;
  /** 【治水透华】剩余生效小局数（触发时为 3，含本局；每进入新小局/连庄递减，归 0 取消） */
  stillWaterRemainingRounds: number;
  /** 本场对局是否已触发过【治水透华】，防止 3 局结束后立刻无限重触发 */
  stillWaterTriggered: boolean;
  /** 松实玄切出宝牌后【破碎的祝福】跨局剩余封印小局数（触发时设为 2，每新小局/连庄递减） */
  kuroSealNextRounds: number;
  /** 庄家起手第 1 巡是否处于天和窗口 */
  isFirstDealerDraw: boolean;
  /** 第一巡尚未发生任何吃/碰/杠（用于判定两立直、地和与九种九牌） */
  uninterruptedFirstTurn: boolean;
  players: [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];
  currentTurn: number;
  phase: RoundPhase;
  lastDiscard: { seatIndex: number; tile: TileInstance } | null;
  pendingCallOffer: PendingCallOffer | null;
  lastAnnouncement: { seatIndex: number; text: string; seq: number } | null;
  lastCutIn: SuperpowerCutIn | null;
  lastResult: RoundResult | null;
  /** 终局原因标签（正常完局 / 击飞终局 / 南入决胜 / 西入决胜等） */
  matchEndReason?: string;
}

const WIND_ORDER: SeatWind[] = ['east', 'south', 'west', 'north'];

let announcementSeq = 1;
let cutInSeq = 1;

function makeAnnouncement(seatIndex: number, text: string) {
  return { seatIndex, text, seq: announcementSeq++ };
}

function makeCutIn(
  player: PlayerRoundState,
  abilityName: string,
  quote?: string,
): SuperpowerCutIn {
  return {
    id: cutInSeq++,
    seatIndex: player.seatIndex,
    characterId: player.character.id,
    characterName: player.character.name,
    abilityName,
    quote: quote ?? player.character.quote,
    accentColor: player.character.accentColor,
  };
}

export function getSeatWindFor(seatIndex: number, dealerIndex: number): SeatWind {
  return WIND_ORDER[(seatIndex - dealerIndex + 4) % 4];
}

export function isPlayerMenzen(player: PlayerRoundState): boolean {
  return player.melds.every((m) => !m.isOpen);
}

function shouldMihokoOpenRightEye(
  players: readonly PlayerRoundState[],
  liveWallLength: number,
  seatIndex: number,
  rules: RoomRules,
): boolean {
  if (!rules.enableSuperpowers) return false;
  if (players[seatIndex]?.character.id !== 'mihoko') return false;
  if (liveWallLength <= 44) return true;
  for (let i = 0; i < 4; i++) {
    if (i === seatIndex) continue;
    const opp = players[i];
    if (opp.isRiichi) return true;
    if (
      opp.hand.length === 13 - opp.melds.length * 3 &&
      getTenpaiWaits(opp.hand, opp.melds).length > 0
    ) {
      return true;
    }
  }
  return false;
}

/** 高鸭稳乃进入深山状态判定（剩余牌山 <= 28 枚）：可挣脱【地狱一向听】并操控牌山深处 */
export function isShizunoInDeepMountain(
  characterId: PlayerRoundState['character']['id'],
  liveWallLength: number,
  rules: RoomRules,
): boolean {
  return rules.enableSuperpowers && characterId === 'shizuno' && liveWallLength <= 28;
}

/** 园城寺怜主动技能【二巡先 · 改写未来】（每小局限用 1 次，下一次自己摸牌从前 6 枚锁定最优张） */
export function activateTokiFutureRewrite(state: MatchState, seatIndex: number): MatchState {
  if (!state.rules.enableSuperpowers) return state;
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) return state;
  const p = state.players[seatIndex];
  if (p.character.id !== 'toki' || p.tokiRewriteUsed || state.liveWall.length < 2) {
    return state;
  }

  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];
  nextPlayers[seatIndex] = {
    ...p,
    tokiRewriteUsed: true,
    tokiRewriteActive: true,
  };

  return {
    ...state,
    players: nextPlayers,
    lastAnnouncement: makeAnnouncement(seatIndex, '二巡先！'),
    lastCutIn: makeCutIn(p, '二巡先 · 改写未来', '「二巡先……我看到了！这样就能改写未来！」'),
  };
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

/** 统计当前桌上所有公开可见的牌（牌河 + 公开副露 + 表宝牌指示牌） */
export function getPublicVisibleCounts(state: MatchState): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const p of state.players) {
    for (const d of p.discards) {
      counts[d.tile.kind]++;
    }
    for (const m of p.melds) {
      m.tiles.forEach((t, idx) => {
        const hiddenAnkan = m.type === 'ankan' && (idx === 0 || idx === 3);
        if (!hiddenAnkan) counts[t.kind]++;
      });
    }
  }
  for (const ind of getActiveDoraIndicators(state)) {
    counts[ind.kind]++;
  }
  return counts;
}

export function isPlayerFuriten(player: PlayerRoundState): boolean {
  if (player.tempFuriten || player.riichiFuriten) return true;
  const waits = getTenpaiWaits(player.hand, player.melds);
  if (waits.length === 0) return false;
  const discardedKinds = new Set(player.discards.map((d) => d.tile.kind));
  return waits.some((w) => discardedKinds.has(w));
}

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

/** 查询当前行动玩家可执行的暗杠 / 加杠选项（治水透华期间禁用加杠，暗杠不禁用，原村和免疫） */
export function getSelfKanOptions(state: MatchState, seatIndex: number): SelfKanOption[] {
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) return [];
  if (state.totalKans >= 4 || state.liveWall.length === 0) return [];

  const p = state.players[seatIndex];
  const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
  const options: SelfKanOption[] = [];

  // 1. 暗杠（治水透华不禁用暗杠）
  const byKind = new Map<number, TileInstance[]>();
  for (const t of all) {
    const list = byKind.get(t.kind) ?? [];
    list.push(t);
    byKind.set(t.kind, list);
  }

  for (const [kind, tiles] of byKind.entries()) {
    if (tiles.length === 4) {
      if (p.isRiichi) {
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

  // 2. 加杠（治水透华期间禁用加杠，原村和免疫）
  const kakanBlockedByStillWater =
    state.stillWaterOwner !== null &&
    !isImmuneToOpponentAbilities(p.character.id, state.rules);

  if (!p.isRiichi && !kakanBlockedByStillWater) {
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

/** 判定当前行动玩家是否满足「九种九牌」途中流局条件（第一巡无鸣牌且 14 张手牌含至少 9 种不同幺九字牌） */
export function canDeclareKyuushuKyuuhai(state: MatchState, seatIndex: number): boolean {
  if (state.phase !== 'awaiting_discard' || state.currentTurn !== seatIndex) return false;
  if (!state.uninterruptedFirstTurn) return false;
  const p = state.players[seatIndex];
  if (p.discards.length > 0 || !p.drawnTile || p.melds.length > 0) return false;
  const uniqueTerminals = new Set<number>();
  for (const t of [...p.hand, p.drawnTile]) {
    if (isTerminalOrHonor(t.kind)) {
      uniqueTerminals.add(t.kind);
    }
  }
  return uniqueTerminals.size >= 9;
}

/** 宣告九种九牌途中流局（庄家连庄、本场 +1、不计不听罚符） */
export function declareKyuushuKyuuhai(state: MatchState, seatIndex: number): MatchState {
  if (!canDeclareKyuushuKyuuhai(state, seatIndex)) return state;
  return finishWithAbortiveDraw(state, '九种九牌（途中流局）');
}

export function evaluateTsumoFor(state: MatchState, seatIndex: number): WinEvaluation | null {
  const p = state.players[seatIndex];
  if (!p.drawnTile) return null;
  const concealed = [...p.hand, p.drawnTile];
  if (concealed.length !== 14 - p.melds.length * 3) return null;

  const isKoromoDomainFinalDraw =
    state.rules.enableSuperpowers &&
    state.haiteiDomainOwner === seatIndex &&
    state.liveWall.length <= 3;

  const evalRes = evaluateHandWin({
    concealedTiles: concealed,
    melds: p.melds,
    winTile: p.drawnTile,
    isTsumo: true,
    isRiichi: p.isRiichi,
    isDoubleRiichi: p.isDoubleRiichi,
    isIppatsu: p.ippatsuEligible,
    isLastTile: state.liveWall.length === 0 || isKoromoDomainFinalDraw,
    isRinshan: state.lastDrawWasRinshan,
    isChankan: false,
    isTenhou: state.isFirstDealerDraw && seatIndex === state.dealerIndex,
    isChihou:
      state.uninterruptedFirstTurn &&
      p.discards.length === 0 &&
      seatIndex !== state.dealerIndex,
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
    isDoubleRiichi: p.isDoubleRiichi,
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
    shapes.push({ a: k - 2, b: k - 1, forbidden: num >= 3 ? [k, k - 3] : [k] });
  }
  if (num >= 1 && num <= 7) {
    shapes.push({ a: k - 1, b: k + 1, forbidden: [k] });
  }
  if (num <= 6) {
    shapes.push({ a: k + 1, b: k + 2, forbidden: num <= 5 ? [k, k + 3] : [k] });
  }

  const options: ChiOption[] = [];
  for (const s of shapes) {
    const tileA =
      hand.find((t) => t.kind === s.a && !t.isRed) ?? hand.find((t) => t.kind === s.a);
    const tileB =
      hand.find((t) => t.kind === s.b && !t.isRed) ?? hand.find((t) => t.kind === s.b);
    if (!tileA || !tileB) continue;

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
    isDoubleRiichi: false,
    ippatsuEligible: false,
    tempFuriten: false,
    riichiFuriten: false,
    forbiddenDiscardKinds: [] as number[],
    sakiTripletTriggers: 0,
    sakiTripletCooldown: 0,
    nodokaOptimalBonus: false,
    hisaAdversityCharge: 0,
    toukaWelcomeActive: false,
    momokoStealthTurns: 0,
    mihokoRightEyeOpen: false,
    kuroSealedThisRound: false,
    shizunoDeepMountainAnnounced: false,
    tokiRewriteUsed: false,
    tokiRewriteActive: false,
    ryuukaResonanceActive: false,
    ryuukaResonanceReason: '',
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
    haiteiDomainOwner: null,
    stillWaterOwner: null,
    stillWaterRemainingRounds: 0,
    stillWaterTriggered: false,
    kuroSealNextRounds: 0,
    isFirstDealerDraw: true,
    uninterruptedFirstTurn: true,
    players: initialPlayers,
    currentTurn: dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastAnnouncement: null,
    lastCutIn: null,
    lastResult: null,
    matchEndReason: undefined,
  });
}

/** 洗牌发 136 张牌（接入片冈优希东场配牌与龙门渕透华治水透华） */
export function dealRound(base: MatchState): MatchState {
  const shuffled = shuffleDeck(createFullDeck(base.rules.redDora));
  const deadWall = shuffled.slice(0, 14);
  const pool = shuffled.slice(14);

  // 龙门渕透华【治水透华】持续 3 小局管理（连庄同样计入小局，满 3 小局 / 3 本场后取消）
  let stillWaterOwner: number | null = null;
  let stillWaterRemainingRounds = 0;
  let stillWaterTriggered = base.stillWaterTriggered;

  if (base.rules.enableSuperpowers) {
    if (base.stillWaterOwner !== null && base.stillWaterRemainingRounds > 1) {
      // 上一局仍在持续期内 -> 递减 1 局继续生效
      stillWaterOwner = base.stillWaterOwner;
      stillWaterRemainingRounds = base.stillWaterRemainingRounds - 1;
    } else if (base.stillWaterOwner !== null && base.stillWaterRemainingRounds <= 1) {
      // 已满 3 小局（或连庄 3 本场）-> 效果取消
      stillWaterOwner = null;
      stillWaterRemainingRounds = 0;
    } else if (!base.stillWaterTriggered) {
      const triggeredSeat = shouldActivateStillWater(base.players, base.rules);
      if (triggeredSeat !== null) {
        stillWaterOwner = triggeredSeat;
        stillWaterRemainingRounds = 3;
        stillWaterTriggered = true;
      }
    }
  }

  // 天江衣【海底领域】：东 4 局与南 4 局（含连庄）自动必定发动
  const koromoIdx =
    base.rules.enableSuperpowers &&
    base.roundNumber === 4 &&
    (base.roundWind === 'east' || base.roundWind === 'south')
      ? base.players.findIndex((p) => p.character.id === 'koromo')
      : -1;
  const haiteiDomainOwner = koromoIdx !== -1 ? koromoIdx : null;

  // 松实玄【破碎的祝福】跨小局封印计数（切出宝牌后封印接下来 2 小局，含连庄）
  const kuroSealedThisRound = base.kuroSealNextRounds > 0;
  const nextKuroSealNextRounds = Math.max(0, base.kuroSealNextRounds - 1);
  const openingDoraKinds = deadWall[4] ? [doraKindFromIndicator(deadWall[4].kind)] : [];

  let openingCutIn: SuperpowerCutIn | null = null;
  let preDrawnForDealer: TileInstance | null = null;

  const dealtHands: TileInstance[][] = [[], [], [], []];

  // 按 东 -> 南 -> 西 -> 北 座位顺位依次构建起手牌，严格遵守 136 张牌守恒
  for (let offset = 0; offset < 4; offset++) {
    const seatIdx = (base.dealerIndex + offset) % 4;
    const p = base.players[seatIdx];

    if (base.rules.enableSuperpowers) {
      // 天江衣【海底领域 + 地狱一向听】：东 4 / 南 4（含连庄）自动发动，起手必定两向听好形
      if (haiteiDomainOwner === seatIdx) {
        const koromoHand = buildGoodShapeRyanshantenFromPool(pool);
        if (koromoHand) {
          dealtHands[seatIdx] = koromoHand;
          openingCutIn = makeCutIn(
            p,
            '海底领域 · 地狱一向听',
            `「${base.roundWind === 'east' ? '东' : '南'}4局满月升起……不副露的话，就永远卡在一向听吧！」`,
          );
          continue;
        }
      }

      // 片冈优希：东场起手必好形一向听，庄家 4% 概率天和（地狱一向听期间不直接起手天和）
      if (p.character.id === 'yuuki' && base.roundWind === 'east') {
        const blockedByHell =
          haiteiDomainOwner !== null && seatIdx !== haiteiDomainOwner;
        if (!blockedByHell && seatIdx === base.dealerIndex && Math.random() < 0.04) {
          const tenhou = buildTenhouHandFromPool(pool);
          if (tenhou) {
            dealtHands[seatIdx] = tenhou.hand13;
            preDrawnForDealer = tenhou.drawn;
            openingCutIn = makeCutIn(p, '东场爆发 · 天和！', '「东场可是我的天下哒！起手天和！」');
            continue;
          }
        }
        const goodHand = buildGoodShapeIishantenFromPool(pool);
        if (goodHand) {
          dealtHands[seatIdx] = goodHand;
          if (!openingCutIn) {
            openingCutIn = makeCutIn(p, '东场爆发', '「东场可是我的天下哒！」');
          }
          continue;
        }
      }

      // 宫永咲：开局起手必定带有至少两个对子，便于衔接【对子成面】与【岭上开花】
      if (p.character.id === 'saki') {
        const sakiHand = buildSakiTwoPairsHandFromPool(pool);
        if (sakiHand) {
          dealtHands[seatIdx] = sakiHand;
          continue;
        }
      }

      // 龙门渕透华【治水透华】：末位且低于 13000 点自动开启 -> 起手必定一向听 + 全场禁鸣
      if (stillWaterOwner === seatIdx) {
        const toukaHand = buildGoodShapeIishantenFromPool(pool);
        if (toukaHand) {
          dealtHands[seatIdx] = toukaHand;
          openingCutIn = makeCutIn(p, '治水透华', '「牌河波澜不惊……就由本小姐来终结此局吧！」');
          continue;
        }
      }

      // 松实玄【龙王之爱】：未处于封印状态时，起手从牌山优先吸取 2~3 张表宝牌 / 赤宝牌
      if (p.character.id === 'kuro' && !kuroSealedThisRound) {
        const kuroHand = buildKuroDoraHandFromPool(pool, openingDoraKinds);
        if (kuroHand) {
          dealtHands[seatIdx] = kuroHand;
          if (!openingCutIn) {
            openingCutIn = makeCutIn(
              p,
              '龙王之爱',
              '「宝牌们都聚到我手里来啦……绝对不能切掉它们！」',
            );
          }
          continue;
        }
      }
    }

    dealtHands[seatIdx] = pool.splice(0, 13);
  }

  // 【地狱一向听】起手保护：受影响对手若随机起手恰好 0 向听，与牌山换 1 张保证起手 >= 1 向听
  if (haiteiDomainOwner !== null) {
    for (let i = 0; i < 4; i++) {
      if (
        i === haiteiDomainOwner ||
        isImmuneToOpponentAbilities(base.players[i].character.id, base.rules)
      ) {
        continue;
      }
      if (calculateShanten(dealtHands[i], []) <= 0) {
        outer: for (let hi = 0; hi < dealtHands[i].length; hi++) {
          for (let pi = 0; pi < pool.length; pi++) {
            const tmp = [...dealtHands[i]];
            tmp[hi] = pool[pi];
            if (calculateShanten(tmp, []) >= 1) {
              const swapped = dealtHands[i][hi];
              dealtHands[i][hi] = pool[pi];
              pool[pi] = swapped;
              break outer;
            }
          }
        }
      }
    }
  }

  const players = base.players.map((p, idx) => {
    const ryuukaRes = evaluateRyuukaResonance({
      players: base.players,
      seatIndex: idx,
      matchLength: base.rules.matchLength,
      roundWind: base.roundWind,
      roundNumber: base.roundNumber,
      rules: base.rules,
    });
    if (ryuukaRes.active && !openingCutIn) {
      openingCutIn = makeCutIn(
        p,
        `羁绊共鸣 · ${ryuukaRes.reason}`,
        '「怜在看着我呢……千里山的大将，绝对不会输！」',
      );
    }
    return {
      ...p,
      seatWind: getSeatWindFor(idx, base.dealerIndex),
      hand: sortTiles(dealtHands[idx]),
      drawnTile: null as TileInstance | null,
      melds: [] as OpenMeld[],
      discards: [] as DiscardEntry[],
      isRiichi: false,
      isDoubleRiichi: false,
      ippatsuEligible: false,
      tempFuriten: false,
      riichiFuriten: false,
      forbiddenDiscardKinds: [] as number[],
      sakiTripletTriggers: 0,
      sakiTripletCooldown: 0,
      nodokaOptimalBonus: false,
      hisaAdversityCharge: 0,
      toukaWelcomeActive: false,
      momokoStealthTurns: 0,
      mihokoRightEyeOpen: false,
      kuroSealedThisRound: p.character.id === 'kuro' ? kuroSealedThisRound : false,
      shizunoDeepMountainAnnounced: false,
      tokiRewriteUsed: false,
      tokiRewriteActive: false,
      ryuukaResonanceActive: ryuukaRes.active,
      ryuukaResonanceReason: ryuukaRes.reason,
    };
  }) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  // 庄家若受【地狱一向听】压制，起手第 14 张摸牌同样不可门清直接听牌/和牌
  if (
    haiteiDomainOwner !== null &&
    base.dealerIndex !== haiteiDomainOwner &&
    !isImmuneToOpponentAbilities(players[base.dealerIndex].character.id, base.rules) &&
    !preDrawnForDealer
  ) {
    enforceHellIishantenDraw(players[base.dealerIndex].hand, [], pool);
  }

  const firstDraw = preDrawnForDealer ?? pool.shift() ?? null;
  players[base.dealerIndex] = {
    ...players[base.dealerIndex],
    drawnTile: firstDraw,
  };

  return {
    ...base,
    liveWall: pool,
    deadWall,
    doraIndicatorCount: 1,
    totalKans: 0,
    lastDrawWasRinshan: false,
    haiteiDomainOwner,
    stillWaterOwner,
    stillWaterRemainingRounds,
    stillWaterTriggered,
    kuroSealNextRounds: nextKuroSealNextRounds,
    isFirstDealerDraw: true,
    uninterruptedFirstTurn: true,
    players,
    currentTurn: base.dealerIndex,
    phase: 'awaiting_discard',
    lastDiscard: null,
    pendingCallOffer: null,
    lastAnnouncement:
      stillWaterOwner !== null
        ? makeAnnouncement(stillWaterOwner, '治水透华！')
        : haiteiDomainOwner !== null
          ? makeAnnouncement(haiteiDomainOwner, '海底领域！')
          : null,
    lastCutIn: openingCutIn,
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
  const tenpaiHands: TenpaiHandReveal[] = [];
  for (let i = 0; i < 4; i++) {
    const waits = getTenpaiWaits(state.players[i].hand, state.players[i].melds);
    if (waits.length > 0) {
      tenpaiSeats.push(i);
      tenpaiHands.push({
        seatIndex: i,
        hand: sortTiles(state.players[i].hand),
        melds: state.players[i].melds,
        waits,
      });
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
      tenpaiHands,
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: [],
      dealerContinues: tenpaiSeats.includes(state.dealerIndex),
    },
  };
}

/** 途中流局（例如两家及以上合计开出 4 杠触发「四杠散了」） */
function finishWithAbortiveDraw(state: MatchState, reason: string): MatchState {
  return {
    ...state,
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
      tierLabel: reason,
      baseWinPoints: 0,
      pointDeltas: [0, 0, 0, 0],
      tenpaiSeats: [],
      tenpaiHands: [],
      abortiveReason: reason,
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: [],
      dealerContinues: true,
    },
  };
}

/** 切牌并触发原村和牌效判定、竹井久逆境蓄力、透华【欢迎光临】与【治水透华】禁鸣校验 */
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

  // 在移除牌前分析原村和最优牌效 / 竹井久逆牌效
  let nodokaGotOptimal = false;
  let nextHisaCharge = p.hisaAdversityCharge;

  if (state.rules.enableSuperpowers && (p.character.id === 'nodoka' || p.character.id === 'hisa')) {
    const visible = getPublicVisibleCounts(state);
    const advice = analyzeNodokaDiscards(
      p.hand,
      p.drawnTile,
      p.melds,
      visible,
      p.forbiddenDiscardKinds,
    );
    const chosenEval = advice.byTileId[tileId];
    if (p.character.id === 'nodoka' && chosenEval?.isBest) {
      nodokaGotOptimal = true;
    }
    if (p.character.id === 'hisa' && chosenEval) {
      // 打出逆牌效（向听变差或进张大幅减少）时提升逆境蓄力
      if (
        chosenEval.shanten > advice.bestShanten ||
        chosenEval.ukeire <= advice.bestUkeire - 4
      ) {
        nextHisaCharge = Math.min(3, p.hisaAdversityCharge + 1);
      }
    }
  }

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
  let nextIsDoubleRiichi = p.isDoubleRiichi;
  let nextIppatsu = false;
  let nextToukaWelcome = p.toukaWelcomeActive;
  let nextMomokoStealthTurns = p.momokoStealthTurns;
  let nextKuroSealedThisRound = p.kuroSealedThisRound;
  let nextKuroSealNextRounds = state.kuroSealNextRounds;
  let nextCutIn = state.lastCutIn;

  // 松实玄【破碎的祝福】：一旦切出当前表宝牌或赤宝牌，立刻封印【龙王之爱】持续本局 + 接下来 2 小局
  if (
    state.rules.enableSuperpowers &&
    p.character.id === 'kuro' &&
    !p.kuroSealedThisRound &&
    isTileDoraOrRed(discardedTile, getActiveDoraKinds(state, false))
  ) {
    nextKuroSealedThisRound = true;
    nextKuroSealNextRounds = 2;
    nextCutIn = makeCutIn(
      p,
      '破碎的祝福',
      '「对不起……宝牌离开了我……（龙王之爱封印 2 小局）」',
    );
  }

  if (declareRiichi && p.points >= 1000) {
    nextPoints -= 1000;
    nextRiichiSticks += 1;
    nextIsRiichi = true;
    nextIsDoubleRiichi = state.uninterruptedFirstTurn && p.discards.length === 0;
    nextIppatsu = true;

    // 东横桃子【隐身立直】：立直后 3 巡静默诱导对手摸入桃子的和牌张
    if (state.rules.enableSuperpowers && p.character.id === 'momoko') {
      nextMomokoStealthTurns = 3;
      nextCutIn = makeCutIn(p, '隐身立直', '「……那个，其实桃子立直了的说。」');
    }

    // 龙门渕透华【欢迎光临】：确定 4 番以上立直 -> 一发自摸概率大幅提升
    if (state.rules.enableSuperpowers && p.character.id === 'touka') {
      const eligible = isToukaWelcomeEligible({
        hand13: nextHand,
        melds: p.melds,
        seatWind: p.seatWind,
        roundWind: state.roundWind,
        doraKinds: getActiveDoraKinds(state, false),
        openTanyao: state.rules.openTanyao,
        isDealer: seatIndex === state.dealerIndex,
      });
      if (eligible) {
        nextToukaWelcome = true;
        nextCutIn = makeCutIn(
          p,
          '欢迎光临',
          '「欢迎光临——请好好欣赏本小姐 4 番以上的立直吧！」',
        );
      }
    }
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
    isDoubleRiichi: nextIsDoubleRiichi,
    ippatsuEligible: nextIppatsu,
    tempFuriten: false,
    forbiddenDiscardKinds: [],
    nodokaOptimalBonus: nodokaGotOptimal,
    hisaAdversityCharge: nextHisaCharge,
    toukaWelcomeActive: nextToukaWelcome,
    momokoStealthTurns: nextMomokoStealthTurns,
    kuroSealedThisRound: nextKuroSealedThisRound,
  };

  // 福路美穗子【右眼睁开】即时触发检测（对手刚立直或进入听牌时立刻睁眼，可及时看破桃子隐身！）
  for (let i = 0; i < 4; i++) {
    if (
      !nextPlayers[i].mihokoRightEyeOpen &&
      shouldMihokoOpenRightEye(nextPlayers, state.liveWall.length, i, state.rules)
    ) {
      nextPlayers[i] = { ...nextPlayers[i], mihokoRightEyeOpen: true };
      nextCutIn = makeCutIn(
        nextPlayers[i],
        '右眼睁开',
        '「睁开右眼……牌桌上的风向，我已经看清了。」',
      );
    }
  }

  const isMomokoDiscard =
    state.rules.enableSuperpowers && nextPlayers[seatIndex].character.id === 'momoko';

  const afterDiscard: MatchState = {
    ...state,
    players: nextPlayers,
    riichiSticks: nextRiichiSticks,
    kuroSealNextRounds: nextKuroSealNextRounds,
    lastDrawWasRinshan: false,
    isFirstDealerDraw: false,
    lastDiscard: { seatIndex, tile: discardedTile },
    lastAnnouncement: declareRiichi
      ? makeAnnouncement(
          seatIndex,
          isMomokoDiscard ? '……立直' : nextIsDoubleRiichi ? '双立直！' : '立直！',
        )
      : state.lastAnnouncement,
    lastCutIn: nextCutIn,
  };

  const callOptions: SeatCallOption[] = [];
  const canCallFromWall = afterDiscard.liveWall.length > 0;
  let stealthFuritenTriggered = false;
  const playersAfterStealthCheck = [...afterDiscard.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  for (let offset = 1; offset <= 3; offset++) {
    const otherIdx = (seatIndex + offset) % 4;
    const other = afterDiscard.players[otherIdx];

    const canSeeMomoko =
      !isMomokoDiscard ||
      canSeeThroughMomokoStealth(other.character.id, other.mihokoRightEyeOpen, afterDiscard.rules);

    let canRon = Boolean(evaluateRonFor(afterDiscard, otherIdx, discardedTile, false));
    // 东横桃子【稀薄存在】：立直后对手（原村和与睁眼美穗子除外）无法荣和桃子的牌，且立直振听依然生效！
    if (!canSeeMomoko && other.isRiichi && canRon) {
      canRon = false;
      stealthFuritenTriggered = true;
      playersAfterStealthCheck[otherIdx] = {
        ...playersAfterStealthCheck[otherIdx],
        tempFuriten: true,
        riichiFuriten: true,
      };
    }

    let canPon = false;
    let canDaiminkan = false;
    let chiOptions: ChiOption[] = [];

    // 龙门渕透华【治水透华】禁鸣（原村和免疫） & 东横桃子【稀薄存在】禁鸣（原村和与睁眼美穗子免疫）
    const openCallsBlocked =
      (afterDiscard.stillWaterOwner !== null &&
        !isImmuneToOpponentAbilities(other.character.id, afterDiscard.rules)) ||
      !canSeeMomoko;

    if (canCallFromWall && !other.isRiichi && !openCallsBlocked) {
      const sameCount = other.hand.filter((t) => t.kind === discardedTile.kind).length;
      if (sameCount >= 2 && other.hand.some((t) => t.kind !== discardedTile.kind)) {
        canPon = true;
      }
      if (sameCount >= 3 && afterDiscard.totalKans < 4) {
        canDaiminkan = true;
      }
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

  const finalAfterDiscard: MatchState = stealthFuritenTriggered
    ? { ...afterDiscard, players: playersAfterStealthCheck }
    : afterDiscard;

  if (callOptions.length > 0) {
    return {
      ...finalAfterDiscard,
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

  return drawForNextSeat(finalAfterDiscard, (seatIndex + 1) % 4);
}

/** 岭上补牌（接入宫永咲【岭上开花】：未听牌补有效张，听牌必岭上开花） */
function drawRinshanForSeat(state: MatchState, seatIndex: number): MatchState {
  if (state.totalKans >= 4 || state.liveWall.length === 0) {
    return finishWithExhaustiveDraw(state);
  }

  const nextDeadWall = [...state.deadWall];
  const nextLiveWall = [...state.liveWall];
  const p = state.players[seatIndex];
  let nextCutIn = state.lastCutIn;

  // 宫永咲【岭上开花】钩子（136 张严格交换守恒）
  if (state.rules.enableSuperpowers && p.character.id === 'saki') {
    const res = applySakiRinshanHook({
      hand: p.hand,
      melds: p.melds,
      deadWall: nextDeadWall,
      liveWall: nextLiveWall,
      totalKans: state.totalKans,
    });
    if (res.mode === 'win') {
      nextCutIn = makeCutIn(p, '岭上开花', '「岭上……开花！」');
    } else if (res.mode === 'effective') {
      nextCutIn = makeCutIn(p, '岭上有效张', '「杠完之后，牌自然会飞过来……」');
    }
  }

  // 天江衣【地狱一向听】：若玩家仍是门前清（仅暗杠未副露），连暗杠岭上牌也不能直接进张听牌（原村和免疫，深山稳乃可挣脱）
  if (
    state.rules.enableSuperpowers &&
    state.haiteiDomainOwner !== null &&
    state.haiteiDomainOwner !== seatIndex &&
    !isImmuneToOpponentAbilities(p.character.id, state.rules) &&
    !isShizunoInDeepMountain(p.character.id, nextLiveWall.length, state.rules) &&
    isPlayerMenzen(p)
  ) {
    enforceHellIishantenRinshan(
      p.hand,
      p.melds,
      nextDeadWall,
      nextLiveWall,
      state.totalKans,
    );
  }

  const rinshanTile = nextDeadWall[state.totalKans];
  if (!rinshanTile) {
    return finishWithExhaustiveDraw(state);
  }

  // 从活牌山尾部抽 1 张维持王牌边界
  nextLiveWall.pop();

  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  nextPlayers[seatIndex] = {
    ...p,
    drawnTile: rinshanTile,
    forbiddenDiscardKinds: [],
  };

  return {
    ...state,
    liveWall: nextLiveWall,
    deadWall: nextDeadWall,
    totalKans: state.totalKans + 1,
    doraIndicatorCount: Math.min(5, state.doraIndicatorCount + 1),
    lastDrawWasRinshan: true,
    players: nextPlayers,
    currentTurn: seatIndex,
    phase: 'awaiting_discard',
    pendingCallOffer: null,
    lastCutIn: nextCutIn,
  };
}

/** 摸牌（严格按超能力优先级栈调度：海底必和 / 恶听必摸 / 透华一发 / 海底压制 / 咲对子成面 / 久逆境 / 和牌效） */
export function drawForNextSeat(state: MatchState, nextSeatIndex: number): MatchState {
  // 四杠散了：若 2 家及以上合计开出 4 杠，且第 4 杠后的切牌未被荣和，立刻途中流局
  if (state.totalKans >= 4) {
    const distinctKanPlayers = state.players.filter((pl) =>
      pl.melds.some((m) => m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan'),
    ).length;
    if (distinctKanPlayers >= 2) {
      return finishWithAbortiveDraw(state, '四杠散了（途中流局）');
    }
  }

  if (state.liveWall.length === 0) {
    return finishWithExhaustiveDraw(state);
  }

  const nextWall = [...state.liveWall];
  const nextPlayers = [...state.players] as [
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
    PlayerRoundState,
  ];

  let p = { ...nextPlayers[nextSeatIndex] };
  let nextCutIn = state.lastCutIn;

  // 东横桃子【隐身立直】每次轮到自己摸牌递减 1 巡
  if (p.momokoStealthTurns > 0) {
    p.momokoStealthTurns -= 1;
  }

  // 福路美穗子【右眼睁开】进入中盘（余牌 <= 44）或对手听牌时自动睁眼
  if (
    !p.mihokoRightEyeOpen &&
    shouldMihokoOpenRightEye(nextPlayers, nextWall.length, nextSeatIndex, state.rules)
  ) {
    p.mihokoRightEyeOpen = true;
    nextCutIn = makeCutIn(p, '右眼睁开', '「睁开右眼……牌桌上的风向，我已经看清了。」');
  }

  if (state.rules.enableSuperpowers) {
    const waits = getTenpaiWaits(p.hand, p.melds);
    const tableHasKoromo = nextPlayers.some((pl) => pl.character.id === 'koromo');
    const reserveBottom =
      (state.haiteiDomainOwner !== null && state.haiteiDomainOwner !== nextSeatIndex) ||
      (tableHasKoromo && p.character.id === 'shizuno');
    const shizunoDeep = isShizunoInDeepMountain(p.character.id, nextWall.length, state.rules);

    if (shizunoDeep && !p.shizunoDeepMountainAnnounced) {
      p.shizunoDeepMountainAnnounced = true;
      nextCutIn = makeCutIn(p, '深山夺牌', '「进入深山了——这里可是阿知贺的主场！」');
    }

    let priorityHandled = false;

    // Priority 2A：天江衣【海底领域】自己最后一摸（剩余 <= 4 枚）必自摸海底牌
    if (
      state.haiteiDomainOwner === nextSeatIndex &&
      nextWall.length <= 4 &&
      waits.length > 0
    ) {
      if (swapWinningTileToFront(waits, nextWall, false)) {
        nextCutIn = makeCutIn(p, '海底捞月', '「海底的月光，已经照在衣的手上了哦。」');
        priorityHandled = true;
      }
    }

    // Priority 2B：竹井久【恶听】嵌张/单骑/剩余<=2枚必定自摸
    if (!priorityHandled && p.character.id === 'hisa' && waits.length > 0) {
      const visible = getPublicVisibleCounts(state);
      const badWait = checkHisaBadWait({ hand: p.hand, melds: p.melds, visibleCounts: visible });
      if (badWait.isBadWait && swapWinningTileToFront(badWait.waits, nextWall, reserveBottom)) {
        nextCutIn = makeCutIn(
          p,
          `恶听 · ${badWait.reason}`,
          '「越是糟糕的听牌，反而越容易摸到哦。」',
        );
        priorityHandled = true;
      }
    }

    // Priority 3A：龙门渕透华【欢迎光临】确定 4 番以上立直 -> 一发自摸概率大幅提升（75%）
    if (
      !priorityHandled &&
      p.character.id === 'touka' &&
      p.toukaWelcomeActive &&
      p.ippatsuEligible &&
      waits.length > 0 &&
      Math.random() < 0.75
    ) {
      if (swapWinningTileToFront(waits, nextWall, reserveBottom)) {
        priorityHandled = true;
      }
    }

    // Priority 3B：天江衣【海底领域】压制其他三家和牌率（原村和绝对免疫，高鸭稳乃进入深山后同样免疫！）
    if (
      !priorityHandled &&
      state.haiteiDomainOwner !== null &&
      state.haiteiDomainOwner !== nextSeatIndex &&
      !isImmuneToOpponentAbilities(p.character.id, state.rules) &&
      !shizunoDeep
    ) {
      if (Math.random() < 0.78) {
        suppressOpponentDraw(p.hand, p.melds, nextWall);
        priorityHandled = true;
      }
    }

    // Priority 3C：宫永咲【对子成面】优先于【碰后摸加杠牌】
    if (!priorityHandled && p.character.id === 'saki') {
      let triggeredTriplet = false;
      if (waits.length === 0) {
        if (p.sakiTripletCooldown > 0) {
          p.sakiTripletCooldown -= 1;
        } else if (
          p.sakiTripletTriggers < 3 &&
          trySakiPairToTripletSwap(p.hand, nextWall, reserveBottom)
        ) {
          p.sakiTripletTriggers += 1;
          p.sakiTripletCooldown = 1;
          triggeredTriplet = true;
          priorityHandled = true;
        }
      }

      // 未触发摸刻子时，若有碰牌副露且未被治水透华禁用加杠、未达 4 杠上限，则摸入对应第 4 张供加杠
      if (
        !triggeredTriplet &&
        state.totalKans < 4 &&
        state.stillWaterOwner === null &&
        !p.isRiichi
      ) {
        if (trySakiKakanTileSwap(p.hand, p.melds, nextWall, waits, reserveBottom)) {
          priorityHandled = true;
        }
      }
    }

    // Priority 3D：竹井久【逆境进张】（处境越恶劣/逆牌效后越易进张）
    if (!priorityHandled && p.character.id === 'hisa' && waits.length === 0) {
      const shanten = calculateShanten(p.hand, p.melds);
      if (p.hisaAdversityCharge > 0 || shanten >= 3) {
        const prob = Math.min(0.85, 0.35 + p.hisaAdversityCharge * 0.2);
        if (Math.random() < prob && swapEffectiveTileToFront(p.hand, p.melds, nextWall, reserveBottom)) {
          p.hisaAdversityCharge = Math.max(0, p.hisaAdversityCharge - 1);
          priorityHandled = true;
        }
      }
    }

    // Priority 3E：原村和【牌效提升】（按最优牌效打牌时稳步提升下巡进张率）
    if (!priorityHandled && p.character.id === 'nodoka' && p.nodokaOptimalBonus && waits.length === 0) {
      p.nodokaOptimalBonus = false;
      if (Math.random() < 0.38) {
        swapEffectiveTileToFront(p.hand, p.melds, nextWall, false);
        priorityHandled = true;
      }
    }

    // Priority 3F：天江衣【海底领域】辅助自身在海底前进入听牌
    if (
      !priorityHandled &&
      state.haiteiDomainOwner === nextSeatIndex &&
      waits.length === 0 &&
      nextWall.length <= 28
    ) {
      if (Math.random() < 0.62) {
        swapEffectiveTileToFront(p.hand, p.melds, nextWall, false);
      }
    }

    // Priority 3G：福路美穗子【右眼睁开】摸牌避铳 + 稳健有效进张
    if (!priorityHandled && p.character.id === 'mihoko' && p.mihokoRightEyeOpen) {
      const dangerKinds = getOpponentDangerKinds(nextPlayers, nextSeatIndex);
      const dodged = swapSafeTileToFront(
        p.hand,
        p.melds,
        nextWall,
        dangerKinds,
        reserveBottom,
      );
      if (dodged) {
        priorityHandled = true;
      } else if (waits.length === 0 && Math.random() < 0.35) {
        if (swapEffectiveTileToFront(p.hand, p.melds, nextWall, reserveBottom)) {
          priorityHandled = true;
        }
      }
    }

    // Priority 3H：松实玄【龙王之爱】未封印时持续高概率吸取牌山剩余表宝牌/赤宝牌（65%）
    if (
      !priorityHandled &&
      p.character.id === 'kuro' &&
      !p.kuroSealedThisRound &&
      Math.random() < 0.65
    ) {
      if (tryKuroDoraDrawSwap(nextWall, getActiveDoraKinds(state, false), reserveBottom)) {
        priorityHandled = true;
      }
    }

    // Priority 3I：东横桃子【隐身立直】3 巡内诱导未看破隐身的对手摸入桃子和牌张（原村和与睁眼美穗子免疫）
    if (
      !priorityHandled &&
      !canSeeThroughMomokoStealth(p.character.id, p.mihokoRightEyeOpen, state.rules)
    ) {
      const stealthMomoko = nextPlayers.find(
        (other) =>
          other.seatIndex !== nextSeatIndex &&
          other.character.id === 'momoko' &&
          other.momokoStealthTurns > 0,
      );
      if (stealthMomoko && Math.random() < 0.45) {
        const momokoWaits = getTenpaiWaits(stealthMomoko.hand, stealthMomoko.melds);
        if (momokoWaits.length > 0 && swapWinningTileToFront(momokoWaits, nextWall, reserveBottom)) {
          priorityHandled = true;
        }
      }
    }

    // Priority 3J：园城寺怜【二巡先 · 改写未来】主动技已激活 -> 从前方 6 枚锁定最优牌
    if (!priorityHandled && p.character.id === 'toki' && p.tokiRewriteActive) {
      p.tokiRewriteActive = false;
      if (applyTokiFutureRewriteDraw(p.hand, p.melds, nextWall, reserveBottom || tableHasKoromo)) {
        priorityHandled = true;
      }
    }

    // Priority 3K：高鸭稳乃【深山夺牌】&【山道加速】（天江衣在场时严格不触碰最后 1 张海底牌）
    if (!priorityHandled && p.character.id === 'shizuno') {
      if (shizunoDeep) {
        const triggerProb = nextWall.length <= 24 ? (waits.length > 0 ? 0.58 : 0.68) : 0.48;
        if (Math.random() < triggerProb) {
          if (swapDeepMountainTileToFront(p.hand, p.melds, nextWall, tableHasKoromo)) {
            priorityHandled = true;
          }
        }
      } else if (nextWall.length <= 40 && waits.length === 0 && Math.random() < 0.35) {
        if (swapEffectiveTileToFront(p.hand, p.melds, nextWall, reserveBottom)) {
          priorityHandled = true;
        }
      }
    }

    // Priority 3L：清水谷龙华【王牌底力】&【羁绊共鸣】
    if (!priorityHandled && p.character.id === 'ryuuka') {
      if (p.ryuukaResonanceActive) {
        if (waits.length > 0 && Math.random() < 0.55) {
          if (swapWinningTileToFront(waits, nextWall, reserveBottom)) priorityHandled = true;
        } else if (waits.length === 0 && Math.random() < 0.45) {
          if (swapEffectiveTileToFront(p.hand, p.melds, nextWall, reserveBottom)) {
            priorityHandled = true;
          }
        }
      } else {
        if (waits.length > 0 && Math.random() < 0.3) {
          if (swapWinningTileToFront(waits, nextWall, reserveBottom)) priorityHandled = true;
        } else if (waits.length === 0 && Math.random() < 0.28) {
          if (swapEffectiveTileToFront(p.hand, p.melds, nextWall, reserveBottom)) {
            priorityHandled = true;
          }
        }
      }
    }

    // 终极防线：天江衣【地狱一向听】——海底领域期间，凡是仍处于门前清的受影响对手（原村和免疫，高鸭稳乃进入深山后挣脱），
    // 绝对无法通过摸牌进入听牌，会一直卡在一向听无法进张，必须通过吃/碰/明杠副露才能破局！
    if (
      state.haiteiDomainOwner !== null &&
      state.haiteiDomainOwner !== nextSeatIndex &&
      !isImmuneToOpponentAbilities(p.character.id, state.rules) &&
      !shizunoDeep &&
      isPlayerMenzen(p)
    ) {
      enforceHellIishantenDraw(p.hand, p.melds, nextWall);
    }
  }

  const drawn = nextWall.shift()!;
  p = {
    ...p,
    drawnTile: drawn,
    tempFuriten: p.isRiichi ? p.tempFuriten : false,
    forbiddenDiscardKinds: [],
  };
  nextPlayers[nextSeatIndex] = p;

  return {
    ...state,
    liveWall: nextWall,
    lastDrawWasRinshan: false,
    players: nextPlayers,
    currentTurn: nextSeatIndex,
    phase: 'awaiting_discard',
    pendingCallOffer: null,
    lastCutIn: nextCutIn,
  };
}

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
    uninterruptedFirstTurn: false,
    lastAnnouncement: makeAnnouncement(seatIndex, '吃！'),
  };
}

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
    uninterruptedFirstTurn: false,
    lastAnnouncement: makeAnnouncement(seatIndex, '碰！'),
  };
}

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
      uninterruptedFirstTurn: false,
      lastAnnouncement: makeAnnouncement(seatIndex, '杠！'),
    },
    seatIndex,
  );
}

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
        uninterruptedFirstTurn: false,
        lastAnnouncement: makeAnnouncement(seatIndex, '暗杠！'),
      },
      seatIndex,
    );
  }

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
    uninterruptedFirstTurn: false,
    lastAnnouncement: makeAnnouncement(seatIndex, '加杠！'),
  };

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

/** 统一结算单人荣和 / 一炮双响 / 一炮三响（场上立直棒归头跳顺位最靠前的和牌家，本场按各和牌家计） */
function settleRonWinners(state: MatchState, rawWinnerIndices: number[]): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  // 按点炮者下家 -> 对家 -> 上家顺位（头跳顺序）排序并去重
  const uniqueSorted = Array.from(new Set(rawWinnerIndices)).sort(
    (a, b) => ((a - offer.fromSeatIndex + 4) % 4) - ((b - offer.fromSeatIndex + 4) % 4),
  );

  const entries: MultiRonWinnerEntry[] = [];
  for (const wIdx of uniqueSorted) {
    const evalRes = evaluateRonFor(state, wIdx, offer.tile, offer.isChankan);
    if (!evalRes) continue;
    const winner = state.players[wIdx];
    entries.push({
      winnerIndex: wIdx,
      winningHand: sortTiles(winner.hand),
      winningMelds: winner.melds,
      yaku: evalRes.yaku,
      totalHan: evalRes.totalHan,
      tierLabel: evalRes.tierLabel,
      baseWinPoints: evalRes.totalPoints,
      uraDoraIndicators: winner.isRiichi ? getUraDoraIndicators(state) : [],
    });
  }

  if (entries.length === 0) return state;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const honbaBonus = state.honba * 300;
  const riichiBonus = state.riichiSticks * 1000;

  entries.forEach((entry, idx) => {
    const pay = entry.baseWinPoints + honbaBonus;
    deltas[offer.fromSeatIndex] -= pay;
    deltas[entry.winnerIndex] += pay + (idx === 0 ? riichiBonus : 0);
  });

  const nextPlayers = state.players.map((pl, i) => ({
    ...pl,
    points: pl.points + deltas[i],
  })) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];

  const primary = entries[0];
  const maxHan = Math.max(...entries.map((e) => e.totalHan));
  const multiLabel =
    entries.length === 2 ? '一炮双响' : entries.length >= 3 ? '一炮三响' : primary.tierLabel;

  return {
    ...state,
    players: nextPlayers,
    riichiSticks: 0,
    phase: 'round_over',
    pendingCallOffer: null,
    lastResult: {
      type: 'ron',
      winnerIndex: primary.winnerIndex,
      loserIndex: offer.fromSeatIndex,
      winTile: offer.tile,
      winningHand: primary.winningHand,
      winningMelds: primary.winningMelds,
      yaku: primary.yaku,
      totalHan: maxHan,
      tierLabel: multiLabel,
      baseWinPoints: primary.baseWinPoints,
      pointDeltas: deltas,
      tenpaiSeats: entries.map((e) => e.winnerIndex),
      multiRonEntries: entries.length > 1 ? entries : undefined,
      doraIndicators: getActiveDoraIndicators(state),
      uraDoraIndicators: primary.uraDoraIndicators,
      dealerContinues: entries.some((e) => e.winnerIndex === state.dealerIndex),
    },
  };
}

export function declareRon(state: MatchState, winnerIndex: number): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  // 若同时有其他 AI 也可荣和同一张牌，同步结算为一炮双响 / 三响
  const allWinners = [
    winnerIndex,
    ...offer.options
      .filter((o) => o.seatIndex !== winnerIndex && o.canRon && !state.players[o.seatIndex].isHuman)
      .map((o) => o.seatIndex),
  ];
  return settleRonWinners(state, allWinners);
}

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

  if (seatOpt?.canRon) {
    const targetPlayer = nextPlayers[seatIndex];
    nextPlayers[seatIndex] = {
      ...targetPlayer,
      tempFuriten: true,
      riichiFuriten: targetPlayer.isRiichi ? true : targetPlayer.riichiFuriten,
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

function shouldAiCallPon(state: MatchState, seatIndex: number, tile: TileInstance): boolean {
  const p = state.players[seatIndex];
  const windKindMap: Record<SeatWind, number> = { east: 27, south: 28, west: 29, north: 30 };
  const isYakuhai =
    tile.kind >= 31 ||
    tile.kind === windKindMap[p.seatWind] ||
    tile.kind === windKindMap[state.roundWind];
  if (isYakuhai) return true;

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

export function resolveAiCallsOnOffer(state: MatchState): MatchState {
  const offer = state.pendingCallOffer;
  if (state.phase !== 'awaiting_call' || !offer) return state;

  const aiOpts = offer.options.filter((o) => !state.players[o.seatIndex].isHuman);

  // 1. 荣和最高优先级（支持 2 家或 3 家 AI 同时一炮多响）
  const aiRons = aiOpts.filter((o) => o.canRon);
  if (aiRons.length > 0) {
    return settleRonWinners(
      state,
      aiRons.map((o) => o.seatIndex),
    );
  }

  // 2. 碰 / 大明杠（宫永咲 AI 见大明杠必定开杠以发动岭上开花！）
  if (!offer.isChankan) {
    for (const opt of aiOpts) {
      const charId = state.players[opt.seatIndex].character.id;
      if (
        opt.canDaiminkan &&
        ((state.rules.enableSuperpowers && charId === 'saki') ||
          shouldAiCallPon(state, opt.seatIndex, offer.tile))
      ) {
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
  | { type: 'toki_rewrite'; seatIndex: number }
  | {
      type: 'discard';
      seatIndex: number;
      tileId: string;
      declareRiichi: boolean;
      tsumogiri: boolean;
      handIndex: number;
    };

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

  // 2. 可暗杠 / 加杠时开杠（宫永咲立直后只要能暗杠也必开杠岭上开花）
  const kanOpts = getSelfKanOptions(state, seatIndex);
  if (
    kanOpts.length > 0 &&
    (!p.isRiichi || (state.rules.enableSuperpowers && p.character.id === 'saki'))
  ) {
    return { type: 'self_kan', seatIndex, optionId: kanOpts[0].id };
  }

  // 2.5 园城寺怜 AI 在一向听或听牌时主动发动一次【二巡先 · 改写未来】
  if (
    state.rules.enableSuperpowers &&
    p.character.id === 'toki' &&
    !p.tokiRewriteUsed &&
    state.liveWall.length >= 4 &&
    calculateShanten(p.hand, p.melds) <= 1
  ) {
    return { type: 'toki_rewrite', seatIndex };
  }

  // 4. 已立直只能摸切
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

  // 5. 满足立直条件宣告立直（竹井久 AI 优先挑能形成恶听的立直切牌）
  const riichiIds = getRiichiDiscardableIds(state, seatIndex);
  if (riichiIds.length > 0) {
    let chosenId = riichiIds[0];
    if (state.rules.enableSuperpowers && p.character.id === 'hisa' && riichiIds.length > 1) {
      const visible = getPublicVisibleCounts(state);
      const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
      const badWaitChoice = riichiIds.find((cid) => {
        const rem = all.filter((t) => t.id !== cid);
        return checkHisaBadWait({ hand: rem, melds: p.melds, visibleCounts: visible }).isBadWait;
      });
      if (badWaitChoice) chosenId = badWaitChoice;
    } else if (
      state.rules.enableSuperpowers &&
      p.character.id === 'kuro' &&
      !p.kuroSealedThisRound &&
      riichiIds.length > 1
    ) {
      // 松实玄 AI 立直时优先切非宝牌，保住【龙王之爱】
      const all = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
      const doraKinds = getActiveDoraKinds(state, false);
      const nonDoraRiichi = riichiIds.find((cid) => {
        const t = all.find((x) => x.id === cid);
        return t && !isTileDoraOrRed(t, doraKinds);
      });
      if (nonDoraRiichi) chosenId = nonDoraRiichi;
    }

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

  // 6. 按牌效选择切牌（结合松实玄护宝牌、福路美穗子右眼避铳）
  let aiForbidden = [...p.forbiddenDiscardKinds];
  if (state.rules.enableSuperpowers) {
    const allTiles = p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand];
    if (p.character.id === 'kuro' && !p.kuroSealedThisRound) {
      const doraKinds = getActiveDoraKinds(state, false);
      const hasNonDora = allTiles.some(
        (t) => !aiForbidden.includes(t.kind) && !isTileDoraOrRed(t, doraKinds),
      );
      if (hasNonDora) {
        for (const t of allTiles) {
          if (isTileDoraOrRed(t, doraKinds)) aiForbidden.push(t.kind);
        }
      }
    } else if (p.character.id === 'mihoko' && p.mihokoRightEyeOpen) {
      const danger = getOpponentDangerKinds(state.players, seatIndex);
      const hasSafe = allTiles.some(
        (t) => !aiForbidden.includes(t.kind) && !danger.has(t.kind),
      );
      if (hasSafe) {
        aiForbidden = [...aiForbidden, ...danger];
      }
    }
  }

  const chosen = chooseAiDiscard(
    p.hand,
    p.drawnTile,
    p.melds,
    p.seatWind,
    state.roundWind,
    state.rules.aiDifficulty,
    aiForbidden,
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

export interface FinalStandingRow {
  player: PlayerRoundState;
  rank: number;
  uma: number;
  finalScore: number;
}

/** 计算终局精算排名（雀魂/天凤标准 10-20 顺位马 + 返点精算） */
export function calculateFinalStandings(
  players: readonly PlayerRoundState[],
  returnPoints: number,
): FinalStandingRow[] {
  const sorted = [...players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    return a.seatIndex - b.seatIndex;
  });
  const umaTable = [20, 10, -10, -20];
  return sorted.map((player, idx) => {
    const uma = umaTable[idx] ?? 0;
    const rawDiff = (player.points - returnPoints) / 1000;
    const finalScore = Math.round((rawDiff + uma) * 10) / 10;
    return {
      player,
      rank: idx + 1,
      uma,
      finalScore,
    };
  });
}

function finalizeMatchOver(state: MatchState, reason: string): MatchState {
  let players = state.players;
  // 终局若有无人领走的场上供托立直棒，依日麻标准规则归第 1 位所有
  if (state.riichiSticks > 0) {
    const sorted = [...state.players].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return a.seatIndex - b.seatIndex;
    });
    const topSeat = sorted[0].seatIndex;
    const bonus = state.riichiSticks * 1000;
    players = state.players.map((p) =>
      p.seatIndex === topSeat ? { ...p, points: p.points + bonus } : p,
    ) as [PlayerRoundState, PlayerRoundState, PlayerRoundState, PlayerRoundState];
  }
  return {
    ...state,
    players,
    riichiSticks: 0,
    phase: 'match_over',
    matchEndReason: reason,
  };
}

export function advanceToNextRound(state: MatchState): MatchState {
  if (state.phase !== 'round_over' || !state.lastResult) return state;

  if (state.rules.bustEndsGame && state.players.some((p) => p.points < 0)) {
    return finalizeMatchOver(state, '击飞终局');
  }

  if (state.rules.matchLength === 'one_hand') {
    return finalizeMatchOver(state, '一局战结束');
  }

  const { dealerContinues, type } = state.lastResult;
  const anyReachedReturn = state.players.some((p) => p.points >= state.rules.returnPoints);

  const inExtension =
    (state.rules.matchLength === 'east' && state.roundWind === 'south') ||
    (state.rules.matchLength === 'hanchan' && state.roundWind === 'west');

  const isOras =
    (state.rules.matchLength === 'east' && state.roundWind === 'east' && state.roundNumber === 4) ||
    (state.rules.matchLength === 'hanchan' &&
      state.roundWind === 'south' &&
      state.roundNumber === 4);

  // 加赛阶段（南入 / 西入）：任意一小局结束后只要有人达到返点，立刻决胜完赛
  if (inExtension && anyReachedReturn) {
    return finalizeMatchOver(state, state.roundWind === 'south' ? '南入决胜' : '西入决胜');
  }

  // オーラス / 加赛期间庄家和牌或听牌连庄且稳居第 1 位并达到返点 -> 庄家领先终局（アガリ止め）
  if ((isOras || inExtension) && dealerContinues && !state.lastResult.abortiveReason) {
    const dealer = state.players[state.dealerIndex];
    const topPlayer = [...state.players].sort((a, b) =>
      b.points !== a.points ? b.points - a.points : a.seatIndex - b.seatIndex,
    )[0];
    if (topPlayer.seatIndex === dealer.seatIndex && dealer.points >= state.rules.returnPoints) {
      return finalizeMatchOver(state, '终局庄家领先完赛');
    }
  }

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
      if (state.roundWind === 'east') {
        if (state.rules.westRoundExtension && !anyReachedReturn) {
          nextWind = 'south';
          nextRoundNum = 1;
        } else {
          return finalizeMatchOver(state, '东风战完局');
        }
      } else {
        return finalizeMatchOver(state, '南入完局');
      }
    } else {
      // hanchan
      if (state.roundWind === 'east') {
        nextWind = 'south';
        nextRoundNum = 1;
      } else if (state.roundWind === 'south') {
        if (state.rules.westRoundExtension && !anyReachedReturn) {
          nextWind = 'west';
          nextRoundNum = 1;
        } else {
          return finalizeMatchOver(state, '半庄战完局');
        }
      } else {
        return finalizeMatchOver(state, '西入完局');
      }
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

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LogOut,
  Menu,
  MousePointerClick,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  analyzeNodokaDiscards,
  checkHisaBadWait,
  evaluateHandAura,
  getEffectiveCharacterId,
  getOpponentDangerKinds,
  isImmuneToOpponentAbilities,
  isTileDoraOrRed,
  KOMAKI_GOD_LABELS,
  type SuperpowerCutIn,
} from '../../engine/abilities';
import { CHARACTER_MAP, SEAT_WIND_LABELS } from '../../engine/characters';
import {
  activateTokiFutureRewrite,
  advanceToNextRound,
  calculateFinalStandings,
  canDeclareKyuushuKyuuhai,
  createNewMatch,
  decideAiAction,
  declareKyuushuKyuuhai,
  declareRon,
  declareTsumo,
  evaluateTsumoFor,
  executeChi,
  executeDaiminkan,
  executePon,
  executeSelfKan,
  getActiveDoraIndicators,
  getActiveDoraKinds,
  getPublicVisibleCounts,
  getRiichiDiscardableIds,
  getSelfKanOptions,
  isPlayerFuriten,
  performDiscard,
  resolveAiCallsOnOffer,
  skipCallOffer,
  type DiscardEntry,
  type MatchState,
  type PlayerRoundState,
} from '../../engine/gameLoop';
import { calculateShanten, getTenpaiWaits, type OpenMeld } from '../../engine/handEval';
import { MATCH_LENGTH_LABELS } from '../../engine/rules';
import { kindToLabel } from '../../engine/tiles';
import { Smile } from 'lucide-react';
import {
  MATCH_EMOTES,
  type ActiveEmoteBubble,
  type AiPullingBroadcast,
  type GameActionPayload,
} from '../../engine/multiplayerTypes';
import type { CharacterId, RoomRules, SeatedPlayer } from '../../engine/types';
import { CharacterPortrait } from './CharacterPortrait';
import { MahjongTile } from './MahjongTile';
import {
  getSoundVolume,
  isSoundMuted,
  playCall,
  playCallPrompt,
  playDrawRound,
  playRiichi,
  playShuffle,
  playSuperpower,
  playTileDiscard,
  playTileDraw,
  playUiClick,
  playWin,
  setSoundMuted,
  setSoundVolume,
  unlockAudio,
} from '../sound';

export interface OnlineSessionConfig {
  roomCode: string;
  viewerSeatIndex: number;
  isHost: boolean;
  match: MatchState;
  aiPulling: AiPullingBroadcast | null;
  activeEmotes?: Partial<Record<number, ActiveEmoteBubble>>;
  onAction: (action: GameActionPayload) => void;
  onSendEmote?: (emoteId: string) => void;
}

interface MatchPreviewTableProps {
  rules: RoomRules;
  seats: SeatedPlayer[];
  customPortraits: Partial<Record<CharacterId, string>>;
  onlineSession?: OnlineSessionConfig;
  onRerollAi: () => void;
  onChangeCharacter: () => void;
  onEditRules: () => void;
  onExitToLobby: () => void;
}

function chunkIntoRows<T>(list: T[], size = 6): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    rows.push(list.slice(i, i + size));
  }
  return rows;
}

type SeatPos = 'bottom' | 'top' | 'left' | 'right';

function MeldGroupView({
  meld,
  size = 'xs',
  seatPos = 'bottom',
  highlightedKind = null,
  onHoverKind,
}: {
  meld: OpenMeld;
  size?: 'xs' | 'sm';
  seatPos?: SeatPos;
  highlightedKind?: number | null;
  onHoverKind?: (kind: number | null) => void;
}) {
  const isVertical = seatPos === 'left' || seatPos === 'right';
  const normalRotate: 'none' | 'cw' | 'ccw' | 'upside' =
    seatPos === 'top'
      ? 'upside'
      : seatPos === 'left'
        ? 'cw'
        : seatPos === 'right'
          ? 'ccw'
          : 'none';
  const calledRotate: 'none' | 'cw' | 'ccw' | 'upside' =
    seatPos === 'top'
      ? 'ccw'
      : seatPos === 'left' || seatPos === 'right'
        ? 'none'
        : 'cw';

  return (
    <div
      className={`th-meld-group type-${meld.type} pos-${seatPos} ${
        isVertical ? 'is-vertical' : ''
      }`}
      title={meld.type}
    >
      {meld.tiles.map((t, idx) => {
        const isHiddenAnkan = meld.type === 'ankan' && (idx === 0 || idx === 3);
        const isCalledSide = meld.isOpen && t.id === meld.calledTileId;
        const isSame = !isHiddenAnkan && highlightedKind !== null && t.kind === highlightedKind;

        return (
          <div
            key={t.id}
            className={`th-meld-tile ${isCalledSide ? 'is-called' : ''} ${
              isSame ? 'is-same-highlight' : ''
            }`}
            onMouseEnter={!isHiddenAnkan && onHoverKind ? () => onHoverKind(t.kind) : undefined}
            onMouseLeave={!isHiddenAnkan && onHoverKind ? () => onHoverKind(null) : undefined}
          >
            <MahjongTile
              code={isHiddenAnkan ? 'back' : t.code}
              size={size}
              pose="flat"
              rotate={isCalledSide ? calledRotate : normalRotate}
            />
          </div>
        );
      })}
    </div>
  );
}

export function MatchPreviewTable({
  rules,
  seats,
  customPortraits,
  onlineSession,
  onRerollAi,
  onChangeCharacter,
  onEditRules,
  onExitToLobby,
}: MatchPreviewTableProps) {
  const [localMatch, setLocalMatch] = useState<MatchState>(() => createNewMatch(seats, rules));
  const match = onlineSession ? onlineSession.match : localMatch;
  const [menuOpen, setMenuOpen] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  /** 固定逻辑舞台 1440x760：中间 1120px 为完整牌桌，左右各 160px 独立头像通道，任何缩放下永不遮挡牌山与文字 */
  const [stageScale, setStageScale] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    return Math.min(window.innerWidth / 1440, window.innerHeight / 760);
  });

  useEffect(() => {
    const updateScale = () => {
      setStageScale(Math.min(window.innerWidth / 1440, window.innerHeight / 760));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);
  const [riichiSelecting, setRiichiSelecting] = useState(false);
  const [chiPicking, setChiPicking] = useState(false);
  /** 联机模式下记录本鸣牌窗口是否已提交响应，避免等待其他真人时重复点击 */
  const [submittedCallKey, setSubmittedCallKey] = useState<string | null>(null);
  /** 鼠标悬停选牌时高亮全场同种牌（牌河 + 副露 + 表宝牌）并统计已见枚数 */
  const [hoveredKind, setHoveredKind] = useState<number | null>(null);
  /** 鼠标悬停自家手牌时用于预览「切出此张后听什么牌及未见剩余枚数」 */
  const [hoveredHandTileId, setHoveredHandTileId] = useState<string | null>(null);
  /** 双击出牌防误触模式（持久化至本地，可在右上角菜单随时切换） */
  const [doubleClickDiscard, setDoubleClickDiscard] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('saki_mahjong_double_click_discard') === '1';
    } catch {
      return false;
    }
  });
  /** 双击模式下当前已选中待切的手牌 id */
  const [armedTileId, setArmedTileId] = useState<string | null>(null);
  /** 局内点击立绘弹出的角色技能与实时状态速查窗口（seatIndex） */
  const [inspectedSeat, setInspectedSeat] = useState<number | null>(null);
  const [zoomPortraitUrl, setZoomPortraitUrl] = useState<string | null>(null);

  /** 思考限时倒计时（仅当友人场规则选择 5+20 或 3+5 时启用） */
  const baseLimitSec =
    rules.thinkingTime === '5_20' ? 5 : rules.thinkingTime === '3_5' ? 3 : 0;
  const bankLimitSec =
    rules.thinkingTime === '5_20' ? 20 : rules.thinkingTime === '3_5' ? 5 : 0;
  const [turnSecLeft, setTurnSecLeft] = useState<number>(baseLimitSec);
  const [bankSecLeft, setBankSecLeft] = useState<number>(bankLimitSec);
  const [timedOutToken, setTimedOutToken] = useState<number>(0);

  const [localAiPulling, setLocalAiPulling] = useState<{
    seatIndex: number;
    handIndex: number;
    tsumogiri: boolean;
  } | null>(null);
  const aiPulling = onlineSession ? onlineSession.aiPulling : localAiPulling;

  /** 短暂显示在对应立绘上的吃/碰/杠/立直喊话 */
  const [activeBanner, setActiveBanner] = useState<{
    seatIndex: number;
    text: string;
    seq: number;
  } | null>(null);

  /** 超能力 Cut-in 演出横幅（2.1 秒后自动收起，不阻挡点击） */
  const [activeCutIn, setActiveCutIn] = useState<SuperpowerCutIn | null>(null);

  // 天凤风 4 个快捷开关
  const [autoSort, setAutoSort] = useState(true);
  const [autoWin, setAutoWin] = useState(false);
  const [noCall, setNoCall] = useState(false);
  const [autoTsumogiri, setAutoTsumogiri] = useState(false);

  // 音效开关与音量（持久化在浏览器本地，控制项收敛在右上角菜单内）
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => isSoundMuted());
  const [soundVol, setSoundVolState] = useState<number>(() => Math.round(getSoundVolume() * 100));

  const lastPlayedDiscardIdRef = useRef<string | null>(null);
  const lastPlayedAnnSeqRef = useRef<number>(0);
  const lastPlayedCutInIdRef = useRef<number>(0);
  const lastPlayedDrawIdRef = useRef<string | null>(null);
  const lastPlayedPromptIdRef = useRef<string | null>(null);
  const lastPlayedResultRef = useRef<MatchState['lastResult']>(null);
  const lastPlayedRoundKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const onFirstGesture = () => unlockAudio();
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, []);

  // 每开启新一小局时播放写实洗牌声（缺失音频文件时自动静默跳过）
  useEffect(() => {
    const roundKey = `${match.roundWind}-${match.roundNumber}-${match.honba}`;
    if (lastPlayedRoundKeyRef.current === roundKey) return;
    lastPlayedRoundKeyRef.current = roundKey;
    playShuffle();
  }, [match.roundWind, match.roundNumber, match.honba]);

  const handleToggleDoubleClick = () => {
    setDoubleClickDiscard((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('saki_mahjong_double_click_discard', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setArmedTileId(null);
    playUiClick();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomPortraitUrl(null);
        setInspectedSeat(null);
        setArmedTileId(null);
        setRiichiSelecting(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleMute = () => {
    const nextMuted = !soundMuted;
    setSoundMuted(nextMuted);
    setSoundMutedState(nextMuted);
    if (!nextMuted) {
      unlockAudio();
      playTileDiscard(false);
    }
  };

  const handleVolumeChange = (pct: number) => {
    setSoundVolState(pct);
    setSoundVolume(pct / 100);
    if (pct > 0 && soundMuted) {
      setSoundMuted(false);
      setSoundMutedState(false);
    }
  };

  useEffect(() => {
    if (onlineSession) return;
    setLocalMatch(createNewMatch(seats, rules));
    setRiichiSelecting(false);
    setChiPicking(false);
    setLocalAiPulling(null);
  }, [seats, rules, onlineSession]);

  // 喊话角标持续 1.2 秒后自动消失，并触发吃/碰/杠对应音效
  useEffect(() => {
    const ann = match.lastAnnouncement;
    if (!ann) return;
    setActiveBanner(ann);
    if (ann.seq !== lastPlayedAnnSeqRef.current) {
      lastPlayedAnnSeqRef.current = ann.seq;
      if (ann.text.includes('吃')) {
        playCall('chi');
      } else if (ann.text.includes('碰')) {
        playCall('pon');
      } else if (ann.text.includes('杠')) {
        playCall('kan');
      }
    }
    const timer = window.setTimeout(() => {
      setActiveBanner((curr) => (curr?.seq === ann.seq ? null : curr));
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [match.lastAnnouncement]);

  // 超能力 Cut-in 演出持续 2.1 秒后自动消失，并播放角色专属技能音效
  useEffect(() => {
    const cut = match.lastCutIn;
    if (!cut) return;
    setActiveCutIn(cut);
    if (cut.id !== lastPlayedCutInIdRef.current) {
      lastPlayedCutInIdRef.current = cut.id;
      playSuperpower(cut.characterId);
    }
    const timer = window.setTimeout(() => {
      setActiveCutIn((curr) => (curr?.id === cut.id ? null : curr));
    }, 2100);
    return () => window.clearTimeout(timer);
  }, [match.lastCutIn]);

  // 出牌与立直宣言音效（每打出一张新牌播放清脆「啪」声；立直宣言牌附带立直棒声）
  useEffect(() => {
    const ld = match.lastDiscard;
    if (!ld) {
      lastPlayedDiscardIdRef.current = null;
      return;
    }
    if (ld.tile.id === lastPlayedDiscardIdRef.current) return;
    lastPlayedDiscardIdRef.current = ld.tile.id;

    const seatDiscards = match.players[ld.seatIndex]?.discards;
    const latestEntry = seatDiscards?.[seatDiscards.length - 1];
    if (latestEntry?.tile.id === ld.tile.id && latestEntry.isRiichiDeclare) {
      playRiichi();
    } else {
      playTileDiscard(false);
    }
  }, [match.lastDiscard, match.players]);

  // 结算音效（自摸 / 荣和按番数分级播放，荒牌流局播放舒缓收尾音）
  useEffect(() => {
    const res = match.lastResult;
    if (!res) {
      lastPlayedResultRef.current = null;
      return;
    }
    if (res === lastPlayedResultRef.current) return;
    lastPlayedResultRef.current = res;

    if (res.type === 'tsumo' || res.type === 'ron') {
      playWin(res.type, res.totalHan);
    } else {
      playDrawRound();
    }
  }, [match.lastResult]);

  // 退出鸣牌阶段时自动收起吃牌组合面板，切换回合时清除手牌悬停与双击预选
  useEffect(() => {
    if (match.phase !== 'awaiting_call') {
      setChiPicking(false);
    }
    setHoveredHandTileId(null);
    setArmedTileId(null);
  }, [match.phase, match.currentTurn]);

  const humanIndex = useMemo(
    () =>
      onlineSession
        ? onlineSession.viewerSeatIndex
        : Math.max(0, match.players.findIndex((p) => p.isHuman)),
    [onlineSession, match.players],
  );

  const currentCallOfferKey =
    match.phase === 'awaiting_call' && match.pendingCallOffer
      ? `${match.pendingCallOffer.fromSeatIndex}-${match.pendingCallOffer.tile.id}-${match.pendingCallOffer.isChankan}`
      : null;

  useEffect(() => {
    if (!currentCallOfferKey) {
      setSubmittedCallKey(null);
    }
  }, [currentCallOfferKey]);

  const dispatchHumanAction = (action: GameActionPayload) => {
    if (onlineSession) {
      if (
        action.kind === 'ron' ||
        action.kind === 'pon' ||
        action.kind === 'daiminkan' ||
        action.kind === 'chi' ||
        action.kind === 'skip_call'
      ) {
        setSubmittedCallKey(currentCallOfferKey);
      }
      onlineSession.onAction(action);
      return;
    }

    switch (action.kind) {
      case 'discard':
        setLocalMatch((prev) =>
          performDiscard(prev, humanIndex, action.tileId, {
            declareRiichi: action.declareRiichi,
            autoSort: action.autoSort ?? autoSort,
          }),
        );
        break;
      case 'tsumo':
        setLocalMatch((prev) => declareTsumo(prev, humanIndex));
        break;
      case 'ron':
        setLocalMatch((prev) => declareRon(prev, humanIndex));
        break;
      case 'chi':
        setLocalMatch((prev) => executeChi(prev, humanIndex, action.chiOptionId));
        break;
      case 'pon':
        setLocalMatch((prev) => executePon(prev, humanIndex));
        break;
      case 'daiminkan':
        setLocalMatch((prev) => executeDaiminkan(prev, humanIndex));
        break;
      case 'self_kan':
        setLocalMatch((prev) => executeSelfKan(prev, humanIndex, action.optionId));
        break;
      case 'kyuushu':
        setLocalMatch((prev) => declareKyuushuKyuuhai(prev, humanIndex));
        break;
      case 'toki_rewrite':
        setLocalMatch((prev) => activateTokiFutureRewrite(prev, humanIndex));
        break;
      case 'skip_call':
        setLocalMatch((prev) => skipCallOffer(prev, humanIndex));
        break;
      case 'next_round':
        setLocalMatch((prev) => advanceToNextRound(prev));
        break;
      case 'rematch':
        setLocalMatch(createNewMatch(seats, rules));
        break;
    }
  };

  const bottomPlayer = match.players[humanIndex];
  const rightPlayer = match.players[(humanIndex + 1) % 4];
  const topPlayer = match.players[(humanIndex + 2) % 4];
  const leftPlayer = match.players[(humanIndex + 3) % 4];

  const isHumanTurn =
    match.phase === 'awaiting_discard' && match.currentTurn === humanIndex;
  const humanCanTsumo = isHumanTurn && Boolean(evaluateTsumoFor(match, humanIndex));
  const selfKanOptions = useMemo(
    () => (isHumanTurn ? getSelfKanOptions(match, humanIndex) : []),
    [match, humanIndex, isHumanTurn],
  );
  const riichiDiscardableIds = useMemo(
    () => (isHumanTurn ? getRiichiDiscardableIds(match, humanIndex) : []),
    [match, humanIndex, isHumanTurn],
  );
  const humanCanRiichi = isHumanTurn && riichiDiscardableIds.length > 0;
  const humanCanKyuushu = useMemo(
    () => (isHumanTurn ? canDeclareKyuushuKyuuhai(match, humanIndex) : false),
    [match, humanIndex, isHumanTurn],
  );

  const humanCallOption = useMemo(() => {
    if (match.phase !== 'awaiting_call' || !match.pendingCallOffer) return null;
    return (
      match.pendingCallOffer.options.find((o) => o.seatIndex === humanIndex) ?? null
    );
  }, [match.phase, match.pendingCallOffer, humanIndex]);

  // 如果 AI 可以荣和而玩家不能荣和，荣和优先级高于吃碰杠，不询问玩家吃碰杠
  const aiHasHigherPriorityRon = useMemo(() => {
    if (match.phase !== 'awaiting_call' || !match.pendingCallOffer) return false;
    const humanRon = Boolean(humanCallOption?.canRon);
    if (humanRon) return false;
    return match.pendingCallOffer.options.some(
      (o) => o.seatIndex !== humanIndex && o.canRon,
    );
  }, [match.phase, match.pendingCallOffer, humanCallOption, humanIndex]);

  const humanHasVisibleCall = useMemo(() => {
    if (!humanCallOption || aiHasHigherPriorityRon) return false;
    if (onlineSession && submittedCallKey && submittedCallKey === currentCallOfferKey) return false;
    if (humanCallOption.canRon) return true;
    if (noCall) return false;
    return (
      humanCallOption.canPon ||
      humanCallOption.canDaiminkan ||
      humanCallOption.chiOptions.length > 0
    );
  }, [
    humanCallOption,
    aiHasHigherPriorityRon,
    noCall,
    onlineSession,
    submittedCallKey,
    currentCallOfferKey,
  ]);

  // 玩家摸入新牌时的轻触音效（跳过起手配牌首帧，避免刚开局噪杂）
  useEffect(() => {
    const drawnId = bottomPlayer.drawnTile?.id ?? null;
    if (!drawnId) return;
    if (lastPlayedDrawIdRef.current === null) {
      lastPlayedDrawIdRef.current = drawnId;
      return;
    }
    if (drawnId !== lastPlayedDrawIdRef.current && match.phase === 'awaiting_discard') {
      lastPlayedDrawIdRef.current = drawnId;
      playTileDraw();
    }
  }, [bottomPlayer.drawnTile?.id, match.phase]);

  // 玩家出现可吃/碰/杠/荣和提示时播放轻微提示音
  useEffect(() => {
    if (!humanHasVisibleCall || !match.pendingCallOffer) return;
    const offerTileId = match.pendingCallOffer.tile.id;
    if (offerTileId === lastPlayedPromptIdRef.current) return;
    lastPlayedPromptIdRef.current = offerTileId;
    playCallPrompt(Boolean(humanCallOption?.canRon));
  }, [humanHasVisibleCall, match.pendingCallOffer, humanCallOption?.canRon]);

  const humanTenpaiWaits = useMemo(
    () =>
      bottomPlayer.hand.length === 13 - bottomPlayer.melds.length * 3
        ? getTenpaiWaits(bottomPlayer.hand, bottomPlayer.melds)
        : [],
    [bottomPlayer.hand, bottomPlayer.melds],
  );
  const humanFuriten = useMemo(
    () => humanTenpaiWaits.length > 0 && isPlayerFuriten(bottomPlayer),
    [humanTenpaiWaits, bottomPlayer],
  );

  const visibleCounts = useMemo(() => getPublicVisibleCounts(match), [match]);
  const activeDoraKinds = useMemo(() => getActiveDoraKinds(match, false), [match]);

  /** 计算某个牌种在场上 + 自家手牌之外的未见剩余枚数（0..4） */
  const unseenCountsByKind = useMemo(() => {
    const seen = [...visibleCounts];
    for (const t of bottomPlayer.hand) seen[t.kind]++;
    if (bottomPlayer.drawnTile) seen[bottomPlayer.drawnTile.kind]++;
    return seen.map((c) => Math.max(0, 4 - c));
  }, [visibleCounts, bottomPlayer.hand, bottomPlayer.drawnTile]);

  /** 轮到玩家出牌时，悬停或预选某张手牌实时预览「切这张听什么牌（含未见余数与竹井久恶听标识）」 */
  const previewTargetTileId = hoveredHandTileId ?? armedTileId;
  const discardTenpaiPreview = useMemo(() => {
    if (!isHumanTurn || !previewTargetTileId) return null;
    if (bottomPlayer.isRiichi && bottomPlayer.drawnTile?.id !== previewTargetTileId) return null;

    const all = bottomPlayer.drawnTile
      ? [...bottomPlayer.hand, bottomPlayer.drawnTile]
      : [...bottomPlayer.hand];
    const target = all.find((t) => t.id === previewTargetTileId);
    if (!target) return null;
    if (bottomPlayer.forbiddenDiscardKinds.includes(target.kind)) return null;
    if (riichiSelecting && !riichiDiscardableIds.includes(target.id)) return null;

    const remaining = all.filter((t) => t.id !== target.id);
    const waits = getTenpaiWaits(remaining, bottomPlayer.melds);
    if (waits.length === 0) return null;

    const isBadWait =
      rules.enableSuperpowers && bottomPlayer.character.id === 'hisa'
        ? checkHisaBadWait({
            hand: remaining,
            melds: bottomPlayer.melds,
            visibleCounts,
          }).isBadWait
        : false;

    return {
      discardLabel: kindToLabel(target.kind),
      waits: waits.map((w) => ({
        kind: w,
        label: kindToLabel(w),
        remain: unseenCountsByKind[w] ?? 0,
      })),
      isBadWait,
    };
  }, [
    isHumanTurn,
    previewTargetTileId,
    bottomPlayer.isRiichi,
    bottomPlayer.drawnTile,
    bottomPlayer.hand,
    bottomPlayer.melds,
    bottomPlayer.forbiddenDiscardKinds,
    bottomPlayer.character.id,
    riichiSelecting,
    riichiDiscardableIds,
    rules.enableSuperpowers,
    visibleCounts,
    unseenCountsByKind,
  ]);

  // 思考限时：每小局重置加时储备
  useEffect(() => {
    setBankSecLeft(bankLimitSec);
  }, [
    bankLimitSec,
    match.roundWind,
    match.roundNumber,
    match.honba,
    match.dealerIndex,
  ]);

  const humanNeedsTimer =
    rules.thinkingTime !== 'unlimited' &&
    match.phase !== 'round_over' &&
    match.phase !== 'match_over' &&
    ((isHumanTurn && !bottomPlayer.isRiichi && !autoTsumogiri) || humanHasVisibleCall);

  const timerTurnKey = `${match.phase}-${match.currentTurn}-${bottomPlayer.drawnTile?.id ?? ''}-${match.pendingCallOffer?.tile.id ?? ''}`;

  // 每次轮到玩家行动时重置本巡基础秒数并开始倒计时
  useEffect(() => {
    if (!humanNeedsTimer) return;
    setTurnSecLeft(baseLimitSec);

    const interval = window.setInterval(() => {
      setTurnSecLeft((prevTurn) => {
        if (prevTurn > 1) return prevTurn - 1;
        if (prevTurn === 1) {
          // 基础秒数用完，下一秒开始扣加时储备（若储备也为 0 则直接超时）
          setBankSecLeft((prevBank) => {
            if (prevBank <= 0) {
              setTimedOutToken((t) => t + 1);
            }
            return prevBank;
          });
          return 0;
        }
        setBankSecLeft((prevBank) => {
          if (prevBank > 1) return prevBank - 1;
          setTimedOutToken((t) => t + 1);
          return 0;
        });
        return 0;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [humanNeedsTimer, baseLimitSec, timerTurnKey]);

  // 超时自动执行：鸣牌窗口自动跳过，出牌窗口自动摸切/切最右合法牌
  useEffect(() => {
    if (timedOutToken === 0 || !humanNeedsTimer) return;
    if (humanHasVisibleCall) {
      setChiPicking(false);
      dispatchHumanAction({ kind: 'skip_call' });
      return;
    }
    if (isHumanTurn) {
      const drawn = bottomPlayer.drawnTile;
      const fallback =
        drawn && !bottomPlayer.forbiddenDiscardKinds.includes(drawn.kind)
          ? drawn
          : [...bottomPlayer.hand]
              .reverse()
              .find((t) => !bottomPlayer.forbiddenDiscardKinds.includes(t.kind)) ??
            bottomPlayer.hand[bottomPlayer.hand.length - 1];
      if (fallback) {
        setRiichiSelecting(false);
        dispatchHumanAction({ kind: 'discard', tileId: fallback.id, autoSort });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timedOutToken]);

  const bottomEffCharId = getEffectiveCharacterId(bottomPlayer);

  /** 原村和（含真帆临摹）【牌效导航】：轮到自家出牌时实时标注最高牌效切牌 */
  const nodokaAdvice = useMemo(() => {
    if (
      !rules.enableSuperpowers ||
      bottomEffCharId !== 'nodoka' ||
      !isHumanTurn ||
      bottomPlayer.isRiichi
    ) {
      return null;
    }
    return analyzeNodokaDiscards(
      bottomPlayer.hand,
      bottomPlayer.drawnTile,
      bottomPlayer.melds,
      visibleCounts,
      bottomPlayer.forbiddenDiscardKinds,
    );
  }, [
    rules.enableSuperpowers,
    bottomEffCharId,
    bottomPlayer.hand,
    bottomPlayer.drawnTile,
    bottomPlayer.melds,
    bottomPlayer.isRiichi,
    bottomPlayer.forbiddenDiscardKinds,
    isHumanTurn,
    visibleCounts,
  ]);

  const mihokoDangerKinds = useMemo(() => {
    if (
      !rules.enableSuperpowers ||
      bottomEffCharId !== 'mihoko' ||
      !bottomPlayer.mihokoRightEyeOpen
    ) {
      return new Set<number>();
    }
    return getOpponentDangerKinds(match.players, humanIndex);
  }, [
    rules.enableSuperpowers,
    bottomEffCharId,
    bottomPlayer.mihokoRightEyeOpen,
    match.players,
    humanIndex,
  ]);

  /** 园城寺怜（含真帆临摹）【一巡先】危张预警（不含隐身东横桃子，保留美穗子右眼的专属看破定位） */
  const tokiDangerKinds = useMemo(() => {
    if (!rules.enableSuperpowers || bottomEffCharId !== 'toki') {
      return new Set<number>();
    }
    const visibleOpps = match.players.filter(
      (pl) => pl.seatIndex === humanIndex || getEffectiveCharacterId(pl) !== 'momoko',
    );
    return getOpponentDangerKinds(visibleOpps, humanIndex);
  }, [rules.enableSuperpowers, bottomEffCharId, match.players, humanIndex]);

  /** 园城寺怜（含真帆临摹）【一巡先 / 二巡先】与觉醒清水谷龙华【羁绊共鸣】的下巡真实摸牌透视 */
  const futureSightInfo = useMemo(() => {
    if (!rules.enableSuperpowers) return null;
    const isToki = bottomEffCharId === 'toki';
    const isRyuukaBond =
      bottomEffCharId === 'ryuuka' && bottomPlayer.ryuukaResonanceActive;
    if (!isToki && !isRyuukaBond) return null;

    const stepsUntilHuman =
      match.currentTurn === humanIndex
        ? 4
        : (humanIndex - match.currentTurn + 4) % 4;
    const nextIdx = stepsUntilHuman - 1;
    const nextTile = match.liveWall[nextIdx] ?? null;
    const secondTile =
      isToki && bottomPlayer.tokiRewriteActive
        ? (match.liveWall[nextIdx + 4] ?? null)
        : null;
    const shizunoDisturbing = match.players.some(
      (pl) =>
        pl.seatIndex !== humanIndex &&
        getEffectiveCharacterId(pl) === 'shizuno' &&
        match.liveWall.length <= 28,
    );
    return {
      isToki,
      nextLabel: nextTile ? kindToLabel(nextTile.kind) : '牌山将尽',
      secondLabel: secondTile ? kindToLabel(secondTile.kind) : null,
      shizunoDisturbing,
    };
  }, [
    rules.enableSuperpowers,
    bottomEffCharId,
    bottomPlayer.ryuukaResonanceActive,
    bottomPlayer.tokiRewriteActive,
    match.currentTurn,
    match.liveWall,
    match.players,
    humanIndex,
  ]);

  const kuroHandDoraCount = useMemo(() => {
    if (!rules.enableSuperpowers || bottomEffCharId !== 'kuro') return 0;
    const all = [
      ...bottomPlayer.hand,
      ...(bottomPlayer.drawnTile ? [bottomPlayer.drawnTile] : []),
      ...bottomPlayer.melds.flatMap((m) => m.tiles),
    ];
    return all.reduce((sum, t) => sum + (isTileDoraOrRed(t, activeDoraKinds) ? 1 : 0), 0);
  }, [
    rules.enableSuperpowers,
    bottomEffCharId,
    bottomPlayer.hand,
    bottomPlayer.drawnTile,
    bottomPlayer.melds,
    activeDoraKinds,
  ]);

  const humanUnderHellIishanten = useMemo(() => {
    if (
      !rules.enableSuperpowers ||
      match.haiteiDomainOwner === null ||
      match.haiteiDomainOwner === humanIndex ||
      isImmuneToOpponentAbilities(bottomEffCharId, rules) ||
      (bottomEffCharId === 'shizuno' && match.liveWall.length <= 28)
    ) {
      return false;
    }
    const isMenzen = bottomPlayer.melds.every((m) => !m.isOpen);
    if (!isMenzen) return false;
    return calculateShanten(bottomPlayer.hand, bottomPlayer.melds) <= 1;
  }, [
    rules,
    match.haiteiDomainOwner,
    match.liveWall.length,
    humanIndex,
    bottomEffCharId,
    bottomPlayer.melds,
    bottomPlayer.hand,
  ]);
  const hisaBadWaitInfo = useMemo(() => {
    if (
      !rules.enableSuperpowers ||
      bottomEffCharId !== 'hisa' ||
      humanTenpaiWaits.length === 0
    ) {
      return null;
    }
    const res = checkHisaBadWait({
      hand: bottomPlayer.hand,
      melds: bottomPlayer.melds,
      visibleCounts,
    });
    return res.isBadWait ? res : null;
  }, [
    rules.enableSuperpowers,
    bottomEffCharId,
    bottomPlayer.hand,
    bottomPlayer.melds,
    humanTenpaiWaits.length,
    visibleCounts,
  ]);

  // 核心驱动：鸣牌询问处理 + 玩家快捷自动 + AI 两段式抽牌动画
  useEffect(() => {
    if (match.phase === 'round_over' || match.phase === 'match_over') return;

    // 1. 鸣牌 / 荣和询问阶段
    if (match.phase === 'awaiting_call') {
      if (
        humanCallOption &&
        !aiHasHigherPriorityRon &&
        !(onlineSession && submittedCallKey && submittedCallKey === currentCallOfferKey)
      ) {
        if (humanCallOption.canRon && autoWin) {
          const t = window.setTimeout(() => {
            dispatchHumanAction({ kind: 'ron' });
          }, 260);
          return () => window.clearTimeout(t);
        }
        // 若开启「鸣（不鸣牌）」且不能荣和，则自动跳过给 AI/下一巡
        if (!humanCallOption.canRon && noCall) {
          const t = window.setTimeout(() => {
            dispatchHumanAction({ kind: 'skip_call' });
          }, 120);
          return () => window.clearTimeout(t);
        }
        // 等待玩家手动点击吃/碰/杠/荣和/跳过
        return;
      }

      if (onlineSession) return;

      // 单机模式无需等待玩家：直接让 AI 决策是否荣和/鸣牌
      const t = window.setTimeout(() => {
        setLocalMatch((prev) => resolveAiCallsOnOffer(prev));
      }, 460);
      return () => window.clearTimeout(t);
    }

    // 2. 自家回合快捷操作
    if (match.phase === 'awaiting_discard' && match.currentTurn === humanIndex) {
      if (humanCanTsumo && autoWin) {
        const t = window.setTimeout(() => {
          dispatchHumanAction({ kind: 'tsumo' });
        }, 280);
        return () => window.clearTimeout(t);
      }

      if (
        bottomPlayer.drawnTile &&
        !humanCanTsumo &&
        (bottomPlayer.isRiichi || autoTsumogiri)
      ) {
        const drawnId = bottomPlayer.drawnTile.id;
        const t = window.setTimeout(() => {
          dispatchHumanAction({ kind: 'discard', tileId: drawnId, autoSort });
        }, 420);
        return () => window.clearTimeout(t);
      }
      return;
    }

    // 联机模式下由服务端驱动他家与 AI 回合
    if (onlineSession) return;

    // 3. 单机 AI 回合两段式出牌：思考 750ms -> 明显抽出要切的那张牌持续 520ms -> 落入牌河
    let commitTimer: number | undefined;
    const thinkTimer = window.setTimeout(() => {
      const decision = decideAiAction(match);
      if (decision.type === 'tsumo') {
        setLocalMatch((prev) => declareTsumo(prev, decision.seatIndex));
        return;
      }
      if (decision.type === 'self_kan') {
        setLocalMatch((prev) => executeSelfKan(prev, decision.seatIndex, decision.optionId));
        return;
      }
      if (decision.type === 'toki_rewrite') {
        setLocalMatch((prev) => activateTokiFutureRewrite(prev, decision.seatIndex));
        return;
      }
      if (decision.type === 'discard') {
        setLocalAiPulling({
          seatIndex: decision.seatIndex,
          handIndex: decision.handIndex,
          tsumogiri: decision.tsumogiri,
        });
        commitTimer = window.setTimeout(() => {
          setLocalAiPulling(null);
          setLocalMatch((prev) =>
            performDiscard(prev, decision.seatIndex, decision.tileId, {
              declareRiichi: decision.declareRiichi,
            }),
          );
        }, 520);
      }
    }, 750);

    return () => {
      window.clearTimeout(thinkTimer);
      if (commitTimer !== undefined) window.clearTimeout(commitTimer);
      setLocalAiPulling(null);
    };
  }, [
    match,
    humanIndex,
    humanCallOption,
    aiHasHigherPriorityRon,
    humanCanTsumo,
    autoWin,
    noCall,
    autoTsumogiri,
    autoSort,
    bottomPlayer.isRiichi,
    bottomPlayer.drawnTile,
  ]);

  const handleTileClick = (tileId: string, tileKind: number) => {
    if (!isHumanTurn) return;

    if (riichiSelecting) {
      if (!riichiDiscardableIds.includes(tileId)) return;
      if (doubleClickDiscard && armedTileId !== tileId) {
        setArmedTileId(tileId);
        playUiClick();
        return;
      }
      setArmedTileId(null);
      setRiichiSelecting(false);
      dispatchHumanAction({
        kind: 'discard',
        tileId,
        declareRiichi: true,
        autoSort,
      });
      return;
    }

    if (bottomPlayer.isRiichi && bottomPlayer.drawnTile?.id !== tileId) {
      return;
    }

    if (bottomPlayer.forbiddenDiscardKinds.includes(tileKind)) {
      return;
    }

    if (doubleClickDiscard && armedTileId !== tileId) {
      setArmedTileId(tileId);
      playUiClick();
      return;
    }

    setArmedTileId(null);
    dispatchHumanAction({ kind: 'discard', tileId, autoSort });
  };

  const handleRestartMatch = () => {
    setRiichiSelecting(false);
    setChiPicking(false);
    setLocalAiPulling(null);
    dispatchHumanAction({ kind: 'rematch' });
  };

  const activeDoras = getActiveDoraIndicators(match);
  const roundWindLabel =
    match.roundWind === 'east' ? '東' : match.roundWind === 'south' ? '南' : '西';
  const roundTitle = `${roundWindLabel}${match.roundNumber}局`;

  /** 统计当前悬停牌种在牌河、场上副露、表宝牌以及自家手牌中的可见枚数 */
  const hoveredStats = useMemo(() => {
    if (hoveredKind === null) return null;
    let riverCount = 0;
    let meldCount = 0;
    let doraIndCount = 0;
    let handCount = 0;

    for (const p of match.players) {
      for (const d of p.discards) {
        if (d.tile.kind === hoveredKind) riverCount++;
      }
      for (const m of p.melds) {
        m.tiles.forEach((t, idx) => {
          // 他家暗杠不计入公开副露可见（自家暗杠自己知道，计入副露）
          const isHiddenOtherAnkan =
            p.seatIndex !== humanIndex && m.type === 'ankan' && (idx === 0 || idx === 3);
          if (!isHiddenOtherAnkan && t.kind === hoveredKind) {
            meldCount++;
          }
        });
      }
    }

    for (const ind of activeDoras) {
      if (ind.kind === hoveredKind) doraIndCount++;
    }

    for (const t of bottomPlayer.hand) {
      if (t.kind === hoveredKind) handCount++;
    }
    if (bottomPlayer.drawnTile?.kind === hoveredKind) handCount++;

    const boardVisible = riverCount + meldCount + doraIndCount;
    const unseenRemain = Math.max(0, 4 - boardVisible - handCount);

    return {
      label: kindToLabel(hoveredKind),
      riverCount,
      meldCount,
      doraIndCount,
      boardVisible,
      unseenRemain,
    };
  }, [hoveredKind, match.players, activeDoras, bottomPlayer.hand, bottomPlayer.drawnTile]);

  const renderPortraitPane = (
    player: PlayerRoundState,
    seatTag: string,
    corner: 'top' | 'left' | 'right' | 'bottom',
  ) => {
    const isTurn =
      match.phase === 'awaiting_discard' && match.currentTurn === player.seatIndex;
    const shout =
      activeBanner && activeBanner.seatIndex === player.seatIndex ? activeBanner.text : null;

    // 天江衣（含真帆临摹）【手牌感应】：玩家选择天江衣或临摹到天江衣时，可感知其他三家手牌气场
    const isSelfSeat = player.seatIndex === humanIndex;
    const aura =
      rules.enableSuperpowers &&
      bottomEffCharId === 'koromo' &&
      !isSelfSeat
        ? evaluateHandAura({
            hand: player.hand,
            melds: player.melds,
            isRiichi: player.isRiichi,
            doraKinds: activeDoraKinds,
          })
        : null;
    const emote = onlineSession?.activeEmotes?.[player.seatIndex];

    return (
      <div
        role="button"
        tabIndex={0}
        title={`${seatTag} · ${player.character.name}（点击查看完整立绘与技能）`}
        className={`ba-table-portrait-slot ba-corner-card ba-corner-${corner} is-clickable ${
          isSelfSeat ? 'is-self' : ''
        } ${isTurn ? 'is-active-seat' : ''} ${
          aura && aura.level !== 'none' ? `aura-${aura.level}` : ''
        }`}
        onClick={() => {
          playUiClick();
          setInspectedSeat(player.seatIndex);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            playUiClick();
            setInspectedSeat(player.seatIndex);
          }
        }}
      >
        <div className="ba-corner-avatar">
          <CharacterPortrait
            character={player.character}
            customUrl={customPortraits[player.character.id]}
            variant="avatar"
          />
        </div>

        <div className="ba-corner-info">
          <div className="ba-corner-name-row">
            <strong>{player.character.name}</strong>
          </div>
          <div className="ba-corner-meta-row">
            <span className="ba-corner-wind-inline">{SEAT_WIND_LABELS[player.seatWind]}</span>
            <span className="ba-corner-pts">{player.points.toLocaleString()}</span>
          </div>
        </div>

        {(player.isRiichi || (aura && aura.level !== 'none')) && (
          <div className="ba-corner-badges">
            {player.isRiichi && (
              <span className="ba-corner-riichi-tag">
                {player.isDoubleRiichi ? '双立直' : '立直'}
              </span>
            )}
            {aura && aura.level !== 'none' && (
              <span
                className={`ba-corner-aura-badge aura-${aura.level}`}
                title={`预估约 ${aura.estimatedHan} 番`}
              >
                {aura.label}
              </span>
            )}
          </div>
        )}

        {shout && <div className="ba-call-shout-pill ba-corner-shout">{shout}</div>}
        {activeCutIn && activeCutIn.seatIndex === player.seatIndex && (
          <div
            key={activeCutIn.id}
            className={`ba-skill-speech-bubble ${
              corner === 'bottom'
                ? 'is-dir-up'
                : corner === 'left'
                  ? 'is-dir-right'
                  : 'is-dir-left'
            }`}
            style={{ '--cutin-accent': activeCutIn.accentColor } as React.CSSProperties}
            aria-live="polite"
          >
            <div className="ba-skill-speech-head">
              <strong>{activeCutIn.characterName}</strong>
              <span>【{activeCutIn.abilityName}】</span>
            </div>
            <p>{activeCutIn.quote}</p>
          </div>
        )}
        {emote && (
          <div key={emote.ts} className="ba-emote-bubble ba-corner-emote" role="status">
            <span>{emote.emoji}</span>
            <span>{emote.label}</span>
          </div>
        )}
      </div>
    );
  };

  const renderRiver = (
    discards: DiscardEntry[],
    seatIndex: number,
    position: 'top' | 'bottom' | 'left' | 'right',
  ) => {
    const rows = chunkIntoRows(discards, 6);
    const lastId =
      match.lastDiscard?.seatIndex === seatIndex ? match.lastDiscard.tile.id : null;

    return (
      <div className={`th-river th-river-${position}`}>
        {rows.map((row, rowIdx) => (
          <div key={rowIdx} className="th-river-line">
            {row.map((entry) => {
              const isLatest = entry.tile.id === lastId;
              const isSame = hoveredKind !== null && entry.tile.kind === hoveredKind;
              // 对家倒放(180°)，上家横放(cw 90°)，下家横放(ccw -90°)，自家正放；立直宣言牌与普通牌垂直
              const tileRotate: 'none' | 'cw' | 'ccw' | 'upside' =
                position === 'top'
                  ? entry.isRiichiDeclare
                    ? 'ccw'
                    : 'upside'
                  : position === 'left'
                    ? entry.isRiichiDeclare
                      ? 'none'
                      : 'cw'
                    : position === 'right'
                      ? entry.isRiichiDeclare
                        ? 'none'
                        : 'ccw'
                      : entry.isRiichiDeclare
                        ? 'cw'
                        : 'none';

              return (
                <div
                  key={entry.tile.id}
                  className={`th-discard-cell ${
                    entry.isRiichiDeclare ? 'is-riichi-tile' : ''
                  } ${isLatest ? 'is-latest-discard' : ''} ${
                    isSame ? 'is-same-highlight' : ''
                  }`}
                  onMouseEnter={() => setHoveredKind(entry.tile.kind)}
                  onMouseLeave={() => setHoveredKind(null)}
                >
                  <MahjongTile code={entry.tile.code} size="sm" pose="flat" rotate={tileRotate} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  const finalStandings = useMemo(
    () => calculateFinalStandings(match.players, rules.returnPoints),
    [match.players, rules.returnPoints],
  );

  return (
    <div className="ba-table-viewport is-compact-table">
      <div
        className="ba-table-stage-scaler"
        style={{ transform: `scale(${stageScale})` }}
      >
        {/* 雀魂/天凤式紧凑角标头像卡（锁定在 1280x760 固定舞台内，不受缩放变形） */}
        {renderPortraitPane(topPlayer, '对家', 'top')}
        {renderPortraitPane(leftPlayer, '上家', 'left')}
        {renderPortraitPane(rightPlayer, '下家', 'right')}
        {renderPortraitPane(bottomPlayer, '自家', 'bottom')}

        {/* 中间：深青蓝呢绒桌 + 暖金中心盘 */}
        <main className="ba-table-center-stage">
        <div
          className={`th-table-board ${
            match.haiteiDomainOwner !== null ? 'is-haitei-domain' : ''
          } ${match.stillWaterOwner !== null ? 'is-still-water' : ''}`}
        >
          {/* 顶部中央：领域 / 形态生效提示条 */}
          {(match.haiteiDomainOwner !== null || match.stillWaterOwner !== null) && (
            <div className="th-field-status-bar">
              {match.haiteiDomainOwner !== null && (
                <span className="th-field-pill is-domain">
                  <Sparkles size={13} /> 海底领域 · 地狱一向听（门清无法摸牌听牌，须副露破局·原村和免疫）
                </span>
              )}
              {match.stillWaterOwner !== null && (
                <span className="th-field-pill is-still-water">
                  <Sparkles size={13} /> 治水透华 · 余 {match.stillWaterRemainingRounds} 局（禁吃碰明加杠·暗杠可用·原村和免疫）
                </span>
              )}
            </div>
          )}

          {/* 超能力台词已改为从对应角色头像旁弹出的聊天气泡（不挡牌河） */}
          {/* 左上角：局数、本场与 5 枚宝牌指示槽 */}
          <div className="th-hud-tl">
            <div className="th-hud-round">
              <strong>{roundTitle}</strong>
              <span>
                {MATCH_LENGTH_LABELS[rules.matchLength]} · {match.honba}本場
              </span>
            </div>
            <div className="th-hud-dora">
              {Array.from({ length: 5 }).map((_, idx) => {
                const ind = activeDoras[idx];
                const isSame = ind && hoveredKind !== null && ind.kind === hoveredKind;
                return ind ? (
                  <div
                    key={ind.id}
                    className={isSame ? 'is-same-highlight' : ''}
                    onMouseEnter={() => setHoveredKind(ind.kind)}
                    onMouseLeave={() => setHoveredKind(null)}
                  >
                    <MahjongTile code={ind.code} size="xs" pose="flat" />
                  </div>
                ) : (
                  <MahjongTile key={`back-${idx}`} code="back" size="xs" />
                );
              })}
            </div>
          </div>

          {/* 右上角：快捷表情（联机）+ 极简菜单图标 */}
          <div className="ba-table-menu-anchor">
            <div className="ba-table-top-actions">
              {onlineSession?.onSendEmote && (
                <button
                  type="button"
                  className="ba-icon-square-btn"
                  aria-label="发送快捷表情"
                  aria-expanded={emoteOpen}
                  onClick={() => {
                    setEmoteOpen((v) => !v);
                    setMenuOpen(false);
                  }}
                >
                  <Smile size={18} />
                </button>
              )}
              <button
                type="button"
                className="ba-icon-square-btn"
                aria-label="对局菜单"
                aria-expanded={menuOpen}
                onClick={() => {
                  setMenuOpen((v) => !v);
                  setEmoteOpen(false);
                }}
              >
                {menuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
            </div>

            {emoteOpen && onlineSession?.onSendEmote && (
              <div className="ba-emote-popover" role="menu" aria-label="快捷互动表情">
                {MATCH_EMOTES.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    className="ba-emote-chip-btn"
                    onClick={() => {
                      playUiClick();
                      onlineSession.onSendEmote?.(em.id);
                      setEmoteOpen(false);
                    }}
                  >
                    <span>{em.emoji}</span>
                    <span>{em.label}</span>
                  </button>
                ))}
              </div>
            )}

            {menuOpen && (
              <div className="ba-floating-menu" role="menu">
                <div className="ba-floating-menu-head">
                  <span>
                    {onlineSession
                      ? `联机房 ${onlineSession.roomCode}`
                      : rules.enableSuperpowers
                        ? '超能力对战'
                        : '纯日麻模式'}
                  </span>
                  <small>起点 {rules.startingPoints}</small>
                </div>
                <div className="ba-menu-sound-box">
                  <button
                    type="button"
                    role="menuitem"
                    className="ba-menu-sound-toggle"
                    onClick={handleToggleMute}
                  >
                    {soundMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    <span>{soundMuted ? '音效：已静音' : `音效：${soundVol}%`}</span>
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={soundMuted ? 0 : soundVol}
                    aria-label="音效音量"
                    className="ba-menu-sound-slider"
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    onPointerUp={() => {
                      if (!isSoundMuted()) playUiClick();
                    }}
                  />
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleToggleDoubleClick}
                  title="开启后需先单击选中手牌，再点一次才切出，防止误触"
                >
                  <MousePointerClick size={15} />
                  {doubleClickDiscard ? '出牌：双击防误触' : '出牌：单击直接切'}
                </button>
                {(!onlineSession || onlineSession.isHost) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleRestartMatch();
                      setMenuOpen(false);
                    }}
                  >
                    <RefreshCw size={15} /> 重新发牌开局
                  </button>
                )}
                {!onlineSession && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onRerollAi();
                        setMenuOpen(false);
                      }}
                    >
                      <RefreshCw size={15} /> 重抽对手与风位
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onChangeCharacter();
                      }}
                    >
                      <Users size={15} /> 更换出战角色
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEditRules();
                      }}
                    >
                      <SlidersHorizontal size={15} /> 修改友人场规则
                    </button>
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onExitToLobby();
                  }}
                >
                  <LogOut size={15} /> 返回大厅
                </button>
              </div>
            )}
          </div>

          {/* 对家手牌 + 对家副露区 */}
          <div className="th-top-player-strip">
            <div className="th-opp-top" aria-label="对家手牌">
              <div
                className={`th-opp-top-drawn ${topPlayer.drawnTile ? '' : 'is-empty-slot'} ${
                  aiPulling?.seatIndex === topPlayer.seatIndex && aiPulling.tsumogiri
                    ? 'is-pulling-top'
                    : ''
                }`}
              >
                <MahjongTile code="back" size="xs" />
              </div>
              {topPlayer.hand.map((t, idx) => (
                <div
                  key={t.id}
                  className={`th-opp-top-tile ${
                    aiPulling?.seatIndex === topPlayer.seatIndex &&
                    !aiPulling.tsumogiri &&
                    aiPulling.handIndex === idx
                      ? 'is-pulling-top'
                      : ''
                  }`}
                >
                  <MahjongTile code="back" size="xs" />
                </div>
              ))}
            </div>
            {topPlayer.melds.length > 0 && (
              <div className="th-melds-strip is-top">
                {topPlayer.melds.map((m) => (
                  <MeldGroupView
                    key={m.id}
                    meld={m}
                    size="xs"
                    seatPos="top"
                    highlightedKind={hoveredKind}
                    onHoverKind={setHoveredKind}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 中部：上家竖立手牌/副露 + 四家真实牌河 + 天凤中央信息盒 + 下家竖立手牌/副露 */}
          <div className="th-mid-row">
            <div className="th-side-column col-left">
              <div className="th-side-hand side-left" aria-label="上家手牌">
                {leftPlayer.hand.map((t, idx) => (
                  <span
                    key={t.id}
                    className={`th-side-tile ${
                      aiPulling?.seatIndex === leftPlayer.seatIndex &&
                      !aiPulling.tsumogiri &&
                      aiPulling.handIndex === idx
                        ? 'is-pulling-left'
                        : ''
                    }`}
                  />
                ))}
                <span
                  className={`th-side-tile is-drawn ${leftPlayer.drawnTile ? '' : 'is-empty-slot'} ${
                    aiPulling?.seatIndex === leftPlayer.seatIndex && aiPulling.tsumogiri
                      ? 'is-pulling-left'
                      : ''
                  }`}
                />
              </div>
              {leftPlayer.melds.length > 0 && (
                <div className="th-side-melds">
                  {leftPlayer.melds.map((m) => (
                    <MeldGroupView
                      key={m.id}
                      meld={m}
                      size="xs"
                      seatPos="left"
                      highlightedKind={hoveredKind}
                      onHoverKind={setHoveredKind}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="th-center-grid">
              {renderRiver(topPlayer.discards, topPlayer.seatIndex, 'top')}
              {renderRiver(leftPlayer.discards, leftPlayer.seatIndex, 'left')}

              {/* 天凤经典正中极简信息方块 */}
              <div className="th-info-box">
                <div
                  className={`th-score-edge edge-top ${
                    match.currentTurn === topPlayer.seatIndex && match.phase === 'awaiting_discard'
                      ? 'is-active'
                      : ''
                  }`}
                >
                  <span className="th-w">{SEAT_WIND_LABELS[topPlayer.seatWind]}</span>
                  <span className="th-p">{topPlayer.points}</span>
                  {topPlayer.isRiichi && <span className="th-mini-riichi-bar" title="已立直" />}
                </div>

                <div className="th-info-mid">
                  <div
                    className={`th-score-edge edge-side ${
                      match.currentTurn === leftPlayer.seatIndex &&
                      match.phase === 'awaiting_discard'
                        ? 'is-active'
                        : ''
                    }`}
                  >
                    <span className="th-w">{SEAT_WIND_LABELS[leftPlayer.seatWind]}</span>
                    <span className="th-p">{leftPlayer.points}</span>
                    {leftPlayer.isRiichi && <span className="th-mini-riichi-bar" title="已立直" />}
                  </div>

                  <div className="th-info-core">
                    <strong>{roundTitle}</strong>
                    <span>余 {match.liveWall.length}</span>
                    <div className="th-sticks">
                      <em>立{match.riichiSticks}</em>
                      <em>本{match.honba}</em>
                    </div>
                  </div>

                  <div
                    className={`th-score-edge edge-side ${
                      match.currentTurn === rightPlayer.seatIndex &&
                      match.phase === 'awaiting_discard'
                        ? 'is-active'
                        : ''
                    }`}
                  >
                    <span className="th-w">{SEAT_WIND_LABELS[rightPlayer.seatWind]}</span>
                    <span className="th-p">{rightPlayer.points}</span>
                    {rightPlayer.isRiichi && <span className="th-mini-riichi-bar" title="已立直" />}
                  </div>
                </div>

                <div
                  className={`th-score-edge edge-bottom ${
                    match.currentTurn === bottomPlayer.seatIndex &&
                    match.phase === 'awaiting_discard'
                      ? 'is-active'
                      : ''
                  }`}
                >
                  <span className="th-w">{SEAT_WIND_LABELS[bottomPlayer.seatWind]}</span>
                  <span className="th-p">{bottomPlayer.points}</span>
                  {bottomPlayer.isRiichi && <span className="th-mini-riichi-bar" title="已立直" />}
                </div>
              </div>

              {renderRiver(rightPlayer.discards, rightPlayer.seatIndex, 'right')}
              {renderRiver(bottomPlayer.discards, bottomPlayer.seatIndex, 'bottom')}
            </div>

            <div className="th-side-column col-right">
              {rightPlayer.melds.length > 0 && (
                <div className="th-side-melds">
                  {rightPlayer.melds.map((m) => (
                    <MeldGroupView
                      key={m.id}
                      meld={m}
                      size="xs"
                      seatPos="right"
                      highlightedKind={hoveredKind}
                      onHoverKind={setHoveredKind}
                    />
                  ))}
                </div>
              )}
              <div className="th-side-hand side-right" aria-label="下家手牌">
                <span
                  className={`th-side-tile is-drawn ${rightPlayer.drawnTile ? '' : 'is-empty-slot'} ${
                    aiPulling?.seatIndex === rightPlayer.seatIndex && aiPulling.tsumogiri
                      ? 'is-pulling-right'
                      : ''
                  }`}
                />
                {rightPlayer.hand.map((t, idx) => (
                  <span
                    key={t.id}
                    className={`th-side-tile ${
                      aiPulling?.seatIndex === rightPlayer.seatIndex &&
                      !aiPulling.tsumogiri &&
                      aiPulling.handIndex === idx
                        ? 'is-pulling-right'
                        : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 底部：吃牌组合选择器 / 听牌与操作条 / 天凤 4 开关 / 自家手牌 + 自家副露 */}
          <div className="th-bottom-zone">
            {/* 若存在多种吃牌方式，弹出清爽组合选择条 */}
            {chiPicking && humanCallOption && humanCallOption.chiOptions.length > 1 && (
              <div className="th-chi-picker-bar">
                <span className="th-chi-picker-label">
                  选择用于吃「{kindToLabel(match.pendingCallOffer!.tile.kind)}」的两张手牌：
                </span>
                {humanCallOption.chiOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="th-chi-combo-btn"
                    onClick={() => {
                      setChiPicking(false);
                      dispatchHumanAction({ kind: 'chi', chiOptionId: opt.id });
                    }}
                  >
                    <MahjongTile code={opt.consumeTiles[0].code} size="xs" pose="flat" />
                    <MahjongTile code={opt.consumeTiles[1].code} size="xs" pose="flat" />
                  </button>
                ))}
                <button
                  type="button"
                  className="th-call-btn is-skip"
                  onClick={() => setChiPicking(false)}
                >
                  返回
                </button>
              </div>
            )}

            <div className="th-action-strip">
              {/* 左侧：选牌枚数统计 / 角色超能力状态 / 听牌与回合提示 */}
              <div className="th-status-hints">
                {humanNeedsTimer && (
                  <span
                    className={`th-hint-pill is-timer ${
                      turnSecLeft + bankSecLeft <= 3 ? 'is-urgent' : ''
                    }`}
                    title="本巡基础秒数 + 本局加时储备"
                  >
                    ⏱ {turnSecLeft}+{bankSecLeft}s
                  </span>
                )}
                {discardTenpaiPreview && (
                  <span className="th-hint-pill is-tenpai-preview">
                    切 <strong>{discardTenpaiPreview.discardLabel}</strong> 听：
                    {discardTenpaiPreview.waits
                      .map((w) => `${w.label}(余${w.remain})`)
                      .join(' · ')}
                    {discardTenpaiPreview.isBadWait && (
                      <em className="th-badwait-mini">恶听!</em>
                    )}
                  </span>
                )}
                {humanUnderHellIishanten && !hoveredStats && !discardTenpaiPreview && (
                  <span className="th-hint-pill is-warn">
                    受【地狱一向听】压制：门清无法摸牌听牌，请吃/碰副露破局
                  </span>
                )}
                {hoveredStats && (
                  <span className="th-hint-pill is-inspect">
                    <strong>{hoveredStats.label}</strong>
                    <span>
                      牌河 {hoveredStats.riverCount} · 副露 {hoveredStats.meldCount}
                      {hoveredStats.doraIndCount > 0 ? ` · 宝牌指示 ${hoveredStats.doraIndCount}` : ''}
                    </span>
                    <em className="th-remain-tag">未见余 {hoveredStats.unseenRemain} 枚</em>
                  </span>
                )}
                {!hoveredStats && rules.enableSuperpowers && bottomPlayer.character.id === 'saki' && (
                  <span className="th-hint-pill is-ability">
                    对子成面 余 {Math.max(0, 3 - bottomPlayer.sakiTripletTriggers)}/3 ·{' '}
                    {humanTenpaiWaits.length > 0 ? '听牌开杠必岭上开花' : '开杠补有效张'}
                  </span>
                )}
                {!hoveredStats && rules.enableSuperpowers && bottomPlayer.character.id === 'yuuki' && (
                  <span className="th-hint-pill is-ability">
                    {match.roundWind === 'east'
                      ? '东场爆发中'
                      : `${roundWindLabel}场（东场能力休眠）`}
                  </span>
                )}
                {!hoveredStats && rules.enableSuperpowers && nodokaAdvice && (
                  <span className="th-hint-pill is-ability">
                    牌效导航 · 最优进张 {nodokaAdvice.bestUkeire} 枚
                  </span>
                )}
                {!hoveredStats && rules.enableSuperpowers && hisaBadWaitInfo && (
                  <span className="th-hint-pill is-tenpai">
                    恶听生效（{hisaBadWaitInfo.reason}）· 下巡必摸
                  </span>
                )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'hisa' &&
                  !hisaBadWaitInfo &&
                  bottomPlayer.hisaAdversityCharge > 0 && (
                    <span className="th-hint-pill is-ability">
                      逆境蓄力 ×{bottomPlayer.hisaAdversityCharge}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'koromo' && (
                    <span className="th-hint-pill is-ability">
                      {match.haiteiDomainOwner === humanIndex
                        ? '海底领域生效中 · 三家受压/海底必和'
                        : match.roundWind === 'west'
                          ? '手牌感应中 · 海底领域仅东4/南4局生效'
                          : `手牌感应中 · 海底领域将于${roundWindLabel}4局自动发动`}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'touka' &&
                  bottomPlayer.toukaWelcomeActive && (
                    <span className="th-hint-pill is-tenpai">欢迎光临 · 一发自摸大幅提升</span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'momoko' && (
                    <span className="th-hint-pill is-ability">
                      {bottomPlayer.momokoStealthTurns > 0
                        ? `隐身立直诱导中 · 余 ${bottomPlayer.momokoStealthTurns} 巡`
                        : '稀薄存在生效 · 弃牌全员禁鸣 / 立直无法荣和'}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'mihoko' && (
                    <span className="th-hint-pill is-ability">
                      {bottomPlayer.mihokoRightEyeOpen
                        ? mihokoDangerKinds.size > 0
                          ? `右眼已睁开 · 洞察到 ${mihokoDangerKinds.size} 种危张`
                          : '右眼已睁开 · 识破隐身 / 稳健进张中'
                        : '右眼闭目蓄势（对手听牌或余≤44枚睁眼）'}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'kuro' && (
                    <span
                      className={`th-hint-pill ${
                        bottomPlayer.kuroSealedThisRound ? 'is-warn' : 'is-tenpai'
                      }`}
                    >
                      {bottomPlayer.kuroSealedThisRound
                        ? `祝福封印中（余 ${match.kuroSealNextRounds + 1} 小局含本局）`
                        : `龙王之爱生效中 · 手握 ${kuroHandDoraCount} 枚宝牌（切宝即封印2局）`}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'shizuno' && (
                    <span
                      className={`th-hint-pill ${
                        match.liveWall.length <= 28 ? 'is-tenpai' : 'is-ability'
                      }`}
                    >
                      {match.liveWall.length <= 24
                        ? '山巅状态 · 深山夺牌全力爆发中'
                        : match.liveWall.length <= 28
                          ? '深山夺牌生效 · 已挣脱地狱一向听'
                          : match.liveWall.length <= 40
                            ? '山道加速中 · 余≤28枚进入深山'
                            : '山道蓄力中 · 余≤40枚加速 / 余≤28枚入深山'}
                    </span>
                  )}
                {!hoveredStats && futureSightInfo && (
                  <span className="th-hint-pill is-ability">
                    {futureSightInfo.isToki ? '一巡先' : '无极天'} · 下巡将摸：
                    <strong>{futureSightInfo.nextLabel}</strong>
                    {futureSightInfo.secondLabel && ` → 再下巡：${futureSightInfo.secondLabel}`}
                    {bottomPlayer.tokiRewriteActive && '（已锁定二巡先改写）'}
                    {futureSightInfo.shizunoDisturbing && ' · 深山扰动'}
                  </span>
                )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'maho' &&
                  bottomPlayer.mahoCopiedCharId && (
                    <span className="th-hint-pill is-ability">
                      临摹【{CHARACTER_MAP[bottomPlayer.mahoCopiedCharId].name}】·{' '}
                      {Math.round(bottomPlayer.mahoMastery * 100)}%熟练
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomEffCharId === 'kei' && (
                    <span className="th-hint-pill is-ability">
                      亚军之势 {bottomPlayer.keiMomentum}/3 层
                      {match.players.some((pl) => pl.seatIndex !== humanIndex && pl.isRiichi)
                        ? ' · 不动心对攻 90%'
                        : ''}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomEffCharId === 'komaki' &&
                  bottomPlayer.komakiGod && (
                    <span
                      className={`th-hint-pill ${
                        bottomPlayer.komakiWarGodTurns > 0 ? 'is-tenpai' : 'is-ability'
                      }`}
                    >
                      {bottomPlayer.komakiWarGodTurns > 0
                        ? `战神护体 · 余 ${bottomPlayer.komakiWarGodTurns} 巡绝不点炮且快速进张`
                        : `雾岛降神：${bottomPlayer.komakiEmpowered ? '强化' : ''}${
                            KOMAKI_GOD_LABELS[bottomPlayer.komakiGod]
                          }`}
                    </span>
                  )}
                {!hoveredStats &&
                  rules.enableSuperpowers &&
                  bottomPlayer.character.id === 'ryuuka' &&
                  !bottomPlayer.ryuukaResonanceActive && (
                    <span className="th-hint-pill is-ability">
                      王牌底力生效中（开局35% / 逆风后盘85% / 同桌怜100%觉醒无极天）
                    </span>
                  )}
                {riichiSelecting && !discardTenpaiPreview && (
                  <span className="th-hint-pill is-warn">请选择一张高亮牌打出以宣告立直</span>
                )}
                {!riichiSelecting && bottomPlayer.forbiddenDiscardKinds.length > 0 && isHumanTurn && (
                  <span className="th-hint-pill is-warn">副露后请切出 1 张非食替牌</span>
                )}
                {!riichiSelecting && !discardTenpaiPreview && humanTenpaiWaits.length > 0 && (
                  <span className="th-hint-pill is-tenpai">
                    听牌：
                    {humanTenpaiWaits
                      .map((w) => `${kindToLabel(w)}(余${unseenCountsByKind[w] ?? 0})`)
                      .join(' · ')}
                    {humanFuriten && <strong className="th-furiten-badge">振听</strong>}
                  </span>
                )}
                {!riichiSelecting &&
                  !hoveredStats &&
                  isHumanTurn &&
                  humanTenpaiWaits.length === 0 &&
                  bottomPlayer.forbiddenDiscardKinds.length === 0 && (
                    <span className="th-hint-pill">轮到你出牌 · 悬停查枚数，点击切出</span>
                  )}
              </div>

              {/* 中右：仅在可操作时出现 吃 / 碰 / 杠 / 暗杠 / 加杠 / 立直 / 自摸 / 荣和 / 跳过 */}
              <div className="th-call-buttons">
                {/* 自己回合：暗杠 / 加杠 / 立直 / 自摸 */}
                {isHumanTurn &&
                  !riichiSelecting &&
                  selfKanOptions.map((kanOpt) => (
                    <button
                      key={kanOpt.id}
                      type="button"
                      className="th-call-btn is-kan"
                      onClick={() =>
                        dispatchHumanAction({ kind: 'self_kan', optionId: kanOpt.id })
                      }
                    >
                      {kanOpt.label}
                    </button>
                  ))}

                {isHumanTurn &&
                  !riichiSelecting &&
                  rules.enableSuperpowers &&
                  bottomEffCharId === 'toki' &&
                  !bottomPlayer.tokiRewriteUsed &&
                  match.liveWall.length >= 2 && (
                    <button
                      type="button"
                      className="th-call-btn is-skill"
                      title="每小局限 1 次：透视未来二巡，并从前方 6 枚牌中锁定最优牌至下次摸牌"
                      onClick={() => dispatchHumanAction({ kind: 'toki_rewrite' })}
                    >
                      二巡先
                    </button>
                  )}
                {humanCanKyuushu && !riichiSelecting && (
                  <button
                    type="button"
                    className="th-call-btn is-skip"
                    title="第一巡无鸣牌且手牌含 9 种以上幺九字牌，可宣告途中流局"
                    onClick={() => dispatchHumanAction({ kind: 'kyuushu' })}
                  >
                    九种九牌
                  </button>
                )}
                {humanCanRiichi && !riichiSelecting && (
                  <button
                    type="button"
                    className="th-call-btn is-riichi"
                    onClick={() => setRiichiSelecting(true)}
                  >
                    立直
                  </button>
                )}
                {riichiSelecting && (
                  <button
                    type="button"
                    className="th-call-btn is-skip"
                    onClick={() => setRiichiSelecting(false)}
                  >
                    取消立直
                  </button>
                )}
                {humanCanTsumo && (
                  <button
                    type="button"
                    className="th-call-btn is-win"
                    onClick={() => dispatchHumanAction({ kind: 'tsumo' })}
                  >
                    自摸
                  </button>
                )}

                {/* 他家舍牌或加杠响应：吃 / 碰 / 杠 / 荣和 / 跳过 */}
                {humanHasVisibleCall && humanCallOption && (
                  <>
                    {!noCall && humanCallOption.chiOptions.length > 0 && (
                      <button
                        type="button"
                        className="th-call-btn is-chi"
                        onClick={() => {
                          if (humanCallOption.chiOptions.length === 1) {
                            dispatchHumanAction({
                              kind: 'chi',
                              chiOptionId: humanCallOption.chiOptions[0].id,
                            });
                          } else {
                            setChiPicking((v) => !v);
                          }
                        }}
                      >
                        吃
                      </button>
                    )}
                    {!noCall && humanCallOption.canPon && (
                      <button
                        type="button"
                        className="th-call-btn is-pon"
                        onClick={() => dispatchHumanAction({ kind: 'pon' })}
                      >
                        碰
                      </button>
                    )}
                    {!noCall && humanCallOption.canDaiminkan && (
                      <button
                        type="button"
                        className="th-call-btn is-kan"
                        onClick={() => dispatchHumanAction({ kind: 'daiminkan' })}
                      >
                        杠
                      </button>
                    )}
                    {humanCallOption.canRon && (
                      <button
                        type="button"
                        className="th-call-btn is-win"
                        onClick={() => dispatchHumanAction({ kind: 'ron' })}
                      >
                        {match.pendingCallOffer?.isChankan ? '抢杠荣和' : '荣和'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="th-call-btn is-skip"
                      onClick={() => {
                        setChiPicking(false);
                        dispatchHumanAction({ kind: 'skip_call' });
                      }}
                    >
                      跳过
                    </button>
                  </>
                )}
              </div>

              {/* 右侧：天凤完整 4 个快捷开关 */}
              <div className="th-quick-toggles" aria-label="天凤快捷开关">
                <button
                  type="button"
                  className={`th-toggle-chip ${autoSort ? 'is-on' : ''}`}
                  title="自动理牌"
                  onClick={() => setAutoSort((v) => !v)}
                >
                  理
                </button>
                <button
                  type="button"
                  className={`th-toggle-chip ${autoWin ? 'is-on' : ''}`}
                  title="自动和牌（自摸/荣和）"
                  onClick={() => setAutoWin((v) => !v)}
                >
                  和
                </button>
                <button
                  type="button"
                  className={`th-toggle-chip ${noCall ? 'is-warn-on' : ''}`}
                  title="不鸣牌（自动跳过吃/碰/杠，不跳过荣和）"
                  onClick={() => setNoCall((v) => !v)}
                >
                  鸣
                </button>
                <button
                  type="button"
                  className={`th-toggle-chip ${autoTsumogiri ? 'is-on' : ''}`}
                  title="自动摸切"
                  onClick={() => setAutoTsumogiri((v) => !v)}
                >
                  切
                </button>
              </div>
            </div>

            {/* 自家手牌 + 固定第 14 摸牌槽 + 右侧副露展示区 */}
            <div className="th-self-hand-area">
              <div className="ba-hand-tiles" aria-label="自家手牌">
                {bottomPlayer.hand.map((tile) => {
                  const isForbidden = bottomPlayer.forbiddenDiscardKinds.includes(tile.kind);
                  const canClick =
                    isHumanTurn &&
                    !bottomPlayer.isRiichi &&
                    !isForbidden &&
                    (!riichiSelecting || riichiDiscardableIds.includes(tile.id));
                  const isRiichiTarget =
                    riichiSelecting && riichiDiscardableIds.includes(tile.id);
                  const isNodokaBest =
                    !riichiSelecting &&
                    Boolean(nodokaAdvice?.bestDiscardIds.includes(tile.id));
                  const isMihokoDanger = mihokoDangerKinds.has(tile.kind);
                  const isTokiDanger = tokiDangerKinds.has(tile.kind);
                  const isKuroKeepDora =
                    rules.enableSuperpowers &&
                    bottomEffCharId === 'kuro' &&
                    !bottomPlayer.kuroSealedThisRound &&
                    isTileDoraOrRed(tile, activeDoraKinds);
                  const isArmed = doubleClickDiscard && armedTileId === tile.id;
                  return (
                    <div
                      key={tile.id}
                      className={`th-hand-slot ${isArmed ? 'is-armed' : ''} ${
                        (riichiSelecting && !isRiichiTarget) || (isHumanTurn && isForbidden)
                          ? 'is-dimmed'
                          : ''
                      }`}
                      onMouseEnter={() => {
                        setHoveredKind(tile.kind);
                        setHoveredHandTileId(tile.id);
                      }}
                      onMouseLeave={() => {
                        setHoveredKind(null);
                        setHoveredHandTileId(null);
                      }}
                    >
                      {isNodokaBest && <span className="th-nodoka-best-tag">最优</span>}
                      {isMihokoDanger && <span className="th-danger-tile-tag">危</span>}
                      {!isMihokoDanger && isTokiDanger && (
                        <span className="th-toki-danger-tag" title="一巡先预警：本巡切出可能放铳">
                          预危
                        </span>
                      )}
                      {!isMihokoDanger && !isTokiDanger && isKuroKeepDora && (
                        <span className="th-dora-keep-tag" title="切出将触发【破碎的祝福】封印 2 小局">
                          宝
                        </span>
                      )}
                      <MahjongTile
                        code={tile.code}
                        size="lg"
                        pose="standing"
                        interactive={canClick}
                        highlighted={isRiichiTarget || isNodokaBest || isArmed}
                        onClick={() => handleTileClick(tile.id, tile.kind)}
                      />
                    </div>
                  );
                })}

                {/* 永久预留摸牌占位（仅在未鸣牌后等待切牌时占位），防止摸牌顶移 */}
                <div
                  className={`ba-drawn-spacer th-hand-slot th-drawn-fixed-slot ${
                    bottomPlayer.drawnTile &&
                    doubleClickDiscard &&
                    armedTileId === bottomPlayer.drawnTile.id
                      ? 'is-armed'
                      : ''
                  } ${
                    bottomPlayer.drawnTile &&
                    riichiSelecting &&
                    !riichiDiscardableIds.includes(bottomPlayer.drawnTile.id)
                      ? 'is-dimmed'
                      : ''
                  }`}
                  onMouseEnter={() => {
                    if (bottomPlayer.drawnTile) {
                      setHoveredKind(bottomPlayer.drawnTile.kind);
                      setHoveredHandTileId(bottomPlayer.drawnTile.id);
                    }
                  }}
                  onMouseLeave={() => {
                    setHoveredKind(null);
                    setHoveredHandTileId(null);
                  }}
                >
                  {bottomPlayer.drawnTile ? (
                    <>
                      {!riichiSelecting &&
                        Boolean(nodokaAdvice?.bestDiscardIds.includes(bottomPlayer.drawnTile.id)) && (
                          <span className="th-nodoka-best-tag">最优</span>
                        )}
                      {mihokoDangerKinds.has(bottomPlayer.drawnTile.kind) && (
                        <span className="th-danger-tile-tag">危</span>
                      )}
                      {!mihokoDangerKinds.has(bottomPlayer.drawnTile.kind) &&
                        tokiDangerKinds.has(bottomPlayer.drawnTile.kind) && (
                          <span className="th-toki-danger-tag" title="一巡先预警：本巡切出可能放铳">
                            预危
                          </span>
                        )}
                      {!mihokoDangerKinds.has(bottomPlayer.drawnTile.kind) &&
                        !tokiDangerKinds.has(bottomPlayer.drawnTile.kind) &&
                        rules.enableSuperpowers &&
                        bottomEffCharId === 'kuro' &&
                        !bottomPlayer.kuroSealedThisRound &&
                        isTileDoraOrRed(bottomPlayer.drawnTile, activeDoraKinds) && (
                          <span className="th-dora-keep-tag" title="切出将触发【破碎的祝福】封印 2 小局">
                            宝
                          </span>
                        )}
                      <MahjongTile
                        code={bottomPlayer.drawnTile.code}
                        size="lg"
                        pose="standing"
                        interactive={
                          isHumanTurn &&
                          (!riichiSelecting ||
                            riichiDiscardableIds.includes(bottomPlayer.drawnTile.id))
                        }
                        highlighted={
                          (riichiSelecting &&
                            riichiDiscardableIds.includes(bottomPlayer.drawnTile.id)) ||
                          (doubleClickDiscard && armedTileId === bottomPlayer.drawnTile.id) ||
                          (!riichiSelecting &&
                            Boolean(
                              nodokaAdvice?.bestDiscardIds.includes(bottomPlayer.drawnTile.id),
                            ))
                        }
                        onClick={() =>
                          handleTileClick(bottomPlayer.drawnTile!.id, bottomPlayer.drawnTile!.kind)
                        }
                      />
                    </>
                  ) : (
                    <div className="th-drawn-placeholder" aria-hidden="true" />
                  )}
                </div>
              </div>

              {bottomPlayer.melds.length > 0 && (
                <div className="th-self-melds" aria-label="自家副露">
                  {bottomPlayer.melds.map((m) => (
                    <MeldGroupView
                      key={m.id}
                      meld={m}
                      size="sm"
                      seatPos="bottom"
                      highlightedKind={hoveredKind}
                      onHoverKind={setHoveredKind}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
      </div>

      {/* 局末结算 / 技能速查 / 终局排名浮层：移出 stageScale 缩放容器，保证 100% 原生清晰度与字体锐度 */}
          {match.phase === 'round_over' && match.lastResult && (
            <div className="th-result-backdrop" role="dialog" aria-label="本局结算">
              <div className="th-result-card">
                <header className="th-result-head">
                  <span className="th-result-type">
                    {match.lastResult.abortiveReason
                      ? '途中流局'
                      : match.lastResult.multiRonEntries &&
                          match.lastResult.multiRonEntries.length > 1
                        ? match.lastResult.tierLabel
                        : match.lastResult.type === 'tsumo'
                          ? '自摸'
                          : match.lastResult.type === 'ron'
                            ? '荣和'
                            : '荒牌流局'}
                  </span>
                  {match.lastResult.multiRonEntries &&
                  match.lastResult.multiRonEntries.length > 1 ? (
                    <h3>
                      {match.lastResult.multiRonEntries
                        .map((e) => match.players[e.winnerIndex].character.name)
                        .join(' · ')}{' '}
                      同时荣和
                    </h3>
                  ) : match.lastResult.winnerIndex !== null ? (
                    <h3>
                      {match.players[match.lastResult.winnerIndex].character.name} 和牌 ·{' '}
                      {match.lastResult.tierLabel}
                    </h3>
                  ) : match.lastResult.abortiveReason ? (
                    <h3>{match.lastResult.abortiveReason}（庄家连庄 · 本场 +1）</h3>
                  ) : (
                    <h3>
                      {match.lastResult.tenpaiSeats.length === 0
                        ? '全员未听牌'
                        : match.lastResult.tenpaiSeats.length === 4
                          ? '全员听牌'
                          : `${match.lastResult.tenpaiSeats.length} 家听牌`}
                    </h3>
                  )}
                </header>

                <div className="th-result-doras">
                  <div className="th-dora-group">
                    <span>宝牌指示</span>
                    <div className="th-dora-row">
                      {match.lastResult.doraIndicators.map((t) => (
                        <MahjongTile key={t.id} code={t.code} size="xs" pose="flat" />
                      ))}
                    </div>
                  </div>
                  {match.lastResult.uraDoraIndicators.length > 0 && (
                    <div className="th-dora-group">
                      <span>里宝牌指示</span>
                      <div className="th-dora-row">
                        {match.lastResult.uraDoraIndicators.map((t) => (
                          <MahjongTile key={t.id} code={t.code} size="xs" pose="flat" />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {match.lastResult.multiRonEntries &&
                match.lastResult.multiRonEntries.length > 1 &&
                match.lastResult.winTile ? (
                  <div className="th-multiron-list">
                    {match.lastResult.multiRonEntries.map((entry) => {
                      const wp = match.players[entry.winnerIndex];
                      return (
                        <div key={entry.winnerIndex} className="th-multiron-card">
                          <div className="th-multiron-head">
                            <strong>
                              {SEAT_WIND_LABELS[wp.seatWind]} · {wp.character.name}
                            </strong>
                            <span>
                              {entry.tierLabel} · {entry.baseWinPoints.toLocaleString()} 点
                            </span>
                          </div>
                          <div className="th-tenpai-reveal-tiles">
                            {entry.winningHand.map((t) => (
                              <MahjongTile key={t.id} code={t.code} size="xs" pose="flat" />
                            ))}
                            <div className="th-result-win-gap">
                              <MahjongTile
                                code={match.lastResult!.winTile!.code}
                                size="xs"
                                pose="flat"
                              />
                            </div>
                            {entry.winningMelds.length > 0 && (
                              <div className="th-result-melds">
                                {entry.winningMelds.map((m) => (
                                  <MeldGroupView key={m.id} meld={m} size="xs" />
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="th-multiron-yaku">
                            {entry.yaku.map((y, idx) => (
                              <span key={`${y.name}-${idx}`}>
                                {y.name} {y.han}番
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {match.lastResult.winTile && (
                      <div className="th-result-hand">
                        {match.lastResult.winningHand.map((t) => (
                          <MahjongTile key={t.id} code={t.code} size="sm" pose="flat" />
                        ))}
                        <div className="th-result-win-gap">
                          <MahjongTile
                            code={match.lastResult.winTile.code}
                            size="sm"
                            pose="flat"
                          />
                        </div>
                        {match.lastResult.winningMelds.length > 0 && (
                          <div className="th-result-melds">
                            {match.lastResult.winningMelds.map((m) => (
                              <MeldGroupView key={m.id} meld={m} size="xs" />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {match.lastResult.type === 'draw' &&
                      match.lastResult.tenpaiHands &&
                      match.lastResult.tenpaiHands.length > 0 && (
                        <div className="th-tenpai-reveals">
                          {match.lastResult.tenpaiHands.map((th) => {
                            const tp = match.players[th.seatIndex];
                            return (
                              <div key={th.seatIndex} className="th-tenpai-reveal-row">
                                <div className="th-tenpai-reveal-meta">
                                  <strong>
                                    {SEAT_WIND_LABELS[tp.seatWind]} · {tp.character.name}
                                  </strong>
                                  <span>听：{th.waits.map(kindToLabel).join(' · ')}</span>
                                </div>
                                <div className="th-tenpai-reveal-tiles">
                                  {th.hand.map((t) => (
                                    <MahjongTile key={t.id} code={t.code} size="xs" pose="flat" />
                                  ))}
                                  {th.melds.length > 0 && (
                                    <div className="th-result-melds">
                                      {th.melds.map((m) => (
                                        <MeldGroupView key={m.id} meld={m} size="xs" />
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {match.lastResult.yaku.length > 0 && (
                      <div className="th-yaku-grid">
                        {match.lastResult.yaku.map((y, idx) => (
                          <div key={`${y.name}-${idx}`} className="th-yaku-row">
                            <span>{y.name}</span>
                            <strong>{y.han} 番</strong>
                          </div>
                        ))}
                        <div className="th-yaku-total">
                          <span>{match.lastResult.tierLabel}</span>
                          <strong>{match.lastResult.baseWinPoints.toLocaleString()} 点</strong>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="th-deltas-grid">
                  {match.players.map((p, idx) => {
                    const delta = match.lastResult!.pointDeltas[idx];
                    const isTenpai = match.lastResult!.tenpaiSeats.includes(idx);
                    return (
                      <div key={p.seatIndex} className="th-delta-cell">
                        <div className="th-delta-name">
                          <span>
                            {SEAT_WIND_LABELS[p.seatWind]} · {p.character.name}
                          </span>
                          {match.lastResult!.type === 'draw' && (
                            <small>{isTenpai ? '听牌' : '未听'}</small>
                          )}
                        </div>
                        <div className="th-delta-score">
                          <strong>{p.points.toLocaleString()}</strong>
                          {delta !== 0 && (
                            <em className={delta > 0 ? 'is-plus' : 'is-minus'}>
                              {delta > 0 ? `+${delta}` : delta}
                            </em>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="th-result-footer">
                  <button
                    type="button"
                    className="ba-primary-skew-btn"
                    onClick={() => dispatchHumanAction({ kind: 'next_round' })}
                  >
                    下一局
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 局内点击立绘速查角色技能与当前实时状态 */}
          {inspectedSeat !== null && match.players[inspectedSeat] && (() => {
            const target = match.players[inspectedSeat];
            const cid = target.character.id;
            const liveStatuses: string[] = [];
            if (!rules.enableSuperpowers) {
              liveStatuses.push('当前房间为纯日麻模式（超能力已关闭）');
            } else {
              if (cid === 'saki') {
                liveStatuses.push(`对子成面：已触发 ${target.sakiTripletTriggers}/3 次`);
                if (target.sakiTripletCooldown > 0) {
                  liveStatuses.push(`冷却中（余 ${target.sakiTripletCooldown} 巡）`);
                }
              } else if (cid === 'yuuki') {
                liveStatuses.push(
                  match.roundWind === 'east' ? '东场爆发：生效中' : '非东场（东场能力休眠）',
                );
              } else if (cid === 'nodoka') {
                liveStatuses.push('数字免疫：常驻生效（无视一切对手负面效果）');
                if (target.nodokaOptimalBonus) liveStatuses.push('牌效进张加成：下巡生效');
              } else if (cid === 'koromo') {
                liveStatuses.push(
                  match.haiteiDomainOwner === target.seatIndex
                    ? '海底领域 · 地狱一向听：本局生效中'
                    : '海底领域：将于东4/南4局（含连庄）自动发动',
                );
              } else if (cid === 'hisa') {
                liveStatuses.push(`逆境蓄力：${target.hisaAdversityCharge} 层`);
                liveStatuses.push('恶听条件：嵌张 / 单骑 / 剩余 ≤ 2 枚');
              } else if (cid === 'touka') {
                liveStatuses.push(
                  target.toukaWelcomeActive ? '欢迎光临：已激活（一发自摸大幅提升）' : '欢迎光临：4番以上立直触发',
                );
                liveStatuses.push(
                  match.stillWaterOwner === target.seatIndex
                    ? `治水透华：生效中（余 ${match.stillWaterRemainingRounds} 小局）`
                    : match.stillWaterTriggered
                      ? '治水透华：本场已触发完毕'
                      : '治水透华：末位且点数 < 13000 自动触发 3 小局',
                );
              } else if (cid === 'momoko') {
                liveStatuses.push('稀薄存在：弃牌禁鸣 / 立直无法荣和（原村和与睁眼美穗子免疫）');
                liveStatuses.push(
                  target.momokoStealthTurns > 0
                    ? `隐身立直诱导：生效中（余 ${target.momokoStealthTurns} 巡）`
                    : '隐身立直：立直后持续 3 巡诱导放铳',
                );
              } else if (cid === 'mihoko') {
                liveStatuses.push(
                  target.mihokoRightEyeOpen
                    ? '右眼已睁开：手牌危张透视 · 识破桃子隐身 · 稳健进张'
                    : '右眼待睁开：任意对手听牌/立直或余牌 ≤ 44 枚自动触发',
                );
              } else if (cid === 'kuro') {
                liveStatuses.push(
                  target.kuroSealedThisRound
                    ? `破碎的祝福：封印中（含本局余 ${match.kuroSealNextRounds + 1} 小局）`
                    : '龙王之爱：生效中（摸牌持续吸宝，切宝牌即封印 2 小局）',
                );
              } else if (cid === 'shizuno') {
                liveStatuses.push(
                  match.liveWall.length <= 24
                    ? '山巅状态：深山夺牌全力爆发中'
                    : match.liveWall.length <= 28
                      ? '深山夺牌：已进入深山（可挣脱地狱一向听，不动天江衣海底牌）'
                      : match.liveWall.length <= 40
                        ? '山道加速：中盘进张强化中'
                        : '山道蓄力：余牌 ≤ 40 加速 / ≤ 28 进入深山',
                );
              } else if (cid === 'toki') {
                liveStatuses.push('一巡先：常驻透视下巡真实摸牌与危张预警');
                liveStatuses.push(
                  target.tokiRewriteActive
                    ? '二巡先 · 改写未来：已锁定下一次摸牌优化'
                    : target.tokiRewriteUsed
                      ? '二巡先 · 改写未来：本小局已使用'
                      : '二巡先 · 改写未来：本小局可用（点击主动按钮发动）',
                );
              } else if (cid === 'ryuuka') {
                liveStatuses.push('王牌底力：全程稳健进张与自摸加成');
                liveStatuses.push(
                  target.ryuukaResonanceActive
                    ? `无极天已觉醒（${target.ryuukaResonanceReason}）· 役满一向听/两向听 + 一巡先`
                    : '无极天：开局35% / 后半程或落后≥6000点 85% / 同桌怜 100%',
                );
              } else if (cid === 'kei') {
                liveStatuses.push(`亚军之势：当前 ${target.keiMomentum}/3 层（和牌+1，放铳-1）`);
                liveStatuses.push(
                  match.players.some((pl) => pl.seatIndex !== target.seatIndex && pl.isRiichi)
                    ? '不动心：生效中（对手立直，进张与自摸 90%）'
                    : '不动心：对手宣告立直时自动触发抗压对攻加成',
                );
              } else if (cid === 'komaki') {
                liveStatuses.push(
                  target.komakiGod
                    ? `当前降神：${target.komakiEmpowered ? '强化' : ''}${KOMAKI_GOD_LABELS[target.komakiGod]}`
                    : '雾岛降神：每局开局随机降临',
                );
                if (target.komakiWarGodTurns > 0) {
                  liveStatuses.push(`战神凭依护盾：余 ${target.komakiWarGodTurns} 巡绝不点炮 + 快速进张`);
                }
              } else if (cid === 'maho') {
                liveStatuses.push(
                  target.mahoCopiedCharId
                    ? `本局临摹对象：【${CHARACTER_MAP[target.mahoCopiedCharId].name}】（熟练度 ${Math.round(target.mahoMastery * 100)}%）`
                    : '天赋临摹：每局随机复刻同桌 1 位对手核心能力',
                );
              }
            }
            return (
              <div
                className="th-result-backdrop"
                role="dialog"
                aria-label={`${target.character.name} 技能速查`}
                onClick={() => setInspectedSeat(null)}
              >
                <div
                  className="th-result-card th-skill-modal"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="th-skill-modal-layout">
                    {/* 左侧：独立完整大立绘展示框（点击可查看原图大图） */}
                    <div
                      className="th-skill-modal-portrait"
                      title="点击放大查看高清原图"
                      onClick={() =>
                        setZoomPortraitUrl(
                          customPortraits[cid] ?? `/assets/media/portraits_full/${cid}.webp`,
                        )
                      }
                    >
                      <CharacterPortrait
                        character={target.character}
                        customUrl={customPortraits[cid]}
                        variant="hero"
                      />
                      <span className="th-portrait-zoom-tip">点击看原图</span>
                    </div>

                    {/* 右侧：角色信息、本局实时状态与完整技能说明 */}
                    <div className="th-skill-modal-body">
                      <header className="th-skill-modal-head">
                        <div className="th-skill-modal-meta">
                          <div className="th-skill-modal-chips">
                            <span className="ba-school-chip">{target.character.school}</span>
                            <span className="th-skill-wind-chip">
                              {SEAT_WIND_LABELS[target.seatWind]}家 · {target.points.toLocaleString()} 点
                            </span>
                            {target.isRiichi && (
                              <span className="th-skill-riichi-chip">
                                {target.isDoubleRiichi ? '双立直' : '立直中'}
                              </span>
                            )}
                          </div>
                          <h3>
                            {target.character.name} {target.isHuman ? '（你）' : '（AI）'}
                          </h3>
                          <p>{target.character.quote}</p>
                        </div>
                        <button
                          type="button"
                          className="th-skill-close-btn"
                          aria-label="关闭技能面板"
                          onClick={() => setInspectedSeat(null)}
                        >
                          <X size={18} />
                        </button>
                      </header>

                      <div className="th-skill-live-box">
                        <span className="th-skill-live-label">
                          <Zap size={14} /> 本局实时状态
                        </span>
                        <div className="th-skill-live-pills">
                          {liveStatuses.map((s, idx) => (
                            <span key={idx}>{s}</span>
                          ))}
                        </div>
                      </div>

                      <div className="th-skill-ability-list">
                        {target.character.abilities.map((ab) => (
                          <div key={ab.id} className="th-skill-ability-card">
                            <div className="ba-ability-item-top">
                              <strong>【{ab.name}】</strong>
                              <span className="ba-ability-badge">{ab.badgeText}</span>
                            </div>
                            <p className="ba-ability-summary">{ab.summary}</p>
                            <p className="ba-ability-rule">{ab.ruleDetail}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {zoomPortraitUrl && (
            <div
              className="th-portrait-lightbox"
              role="dialog"
              aria-label="立绘高清原图预览"
              onClick={() => setZoomPortraitUrl(null)}
            >
              <img
                src={zoomPortraitUrl}
                alt="角色高清立绘原图"
                onError={(e) => {
                  const cid =
                    inspectedSeat !== null ? match.players[inspectedSeat]?.character.id : undefined;
                  if (!cid) {
                    setZoomPortraitUrl(null);
                    return;
                  }
                  const curr = e.currentTarget.getAttribute('src') ?? '';
                  const chain = [
                    `/assets/media/portraits_full/${cid}.webp`,
                    `/assets/media/portraits_full/${cid}.png`,
                    `/assets/media/portraits/${cid}.webp`,
                    `/assets/media/portraits/${cid}.png`,
                  ];
                  const idx = chain.indexOf(curr);
                  if (idx !== -1 && idx + 1 < chain.length) {
                    e.currentTarget.src = chain[idx + 1];
                  } else {
                    setZoomPortraitUrl(null);
                  }
                }}
              />
            </div>
          )}

          {/* 终局排名浮层 */}
          {match.phase === 'match_over' && (
            <div className="th-result-backdrop" role="dialog" aria-label="终局排名">
              <div className="th-result-card">
                <header className="th-result-head">
                  <span className="th-result-type">
                    <Trophy size={16} /> {match.matchEndReason ?? '对局结束'}
                  </span>
                  <h3>最终顺位精算（返点 {rules.returnPoints.toLocaleString()} · 顺位马 10-20）</h3>
                </header>

                <div className="th-ranking-list">
                  {finalStandings.map(({ player: p, rank, finalScore }) => (
                    <div
                      key={p.seatIndex}
                      className={`th-rank-row ${p.seatIndex === humanIndex ? 'is-self' : ''}`}
                    >
                      <span className="th-rank-num">第 {rank} 位</span>
                      <strong>
                        {p.character.name}{' '}
                        {p.seatIndex === humanIndex
                          ? '（你）'
                          : onlineSession && p.isHuman
                            ? `（${p.displayName}）`
                            : ''}
                      </strong>
                      <div className="th-rank-right">
                        <span className="th-rank-pts">{p.points.toLocaleString()} 点</span>
                        <em className={`th-rank-uma ${finalScore >= 0 ? 'is-plus' : 'is-minus'}`}>
                          {finalScore >= 0 ? `+${finalScore.toFixed(1)}` : finalScore.toFixed(1)}
                        </em>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="th-result-footer">
                  <button type="button" className="ba-back-btn" onClick={onExitToLobby}>
                    返回大厅
                  </button>
                  {(!onlineSession || onlineSession.isHost) && (
                    <button
                      type="button"
                      className="ba-primary-skew-btn"
                      onClick={handleRestartMatch}
                    >
                      再来一局
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
    </div>
  );
}

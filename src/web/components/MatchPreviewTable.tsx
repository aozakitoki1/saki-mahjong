import { useEffect, useMemo, useState } from 'react';
import { LogOut, Menu, RefreshCw, SlidersHorizontal, Trophy, Users, X } from 'lucide-react';
import { SEAT_WIND_LABELS } from '../../engine/characters';
import {
  advanceToNextRound,
  createNewMatch,
  decideAiAction,
  declareRon,
  declareTsumo,
  evaluateTsumoFor,
  getActiveDoraIndicators,
  getRiichiDiscardableIds,
  isPlayerFuriten,
  performDiscard,
  skipRon,
  stepAiTurn,
  type DiscardEntry,
  type MatchState,
  type PlayerRoundState,
} from '../../engine/gameLoop';
import { getTenpaiWaits } from '../../engine/handEval';
import { MATCH_LENGTH_LABELS } from '../../engine/rules';
import { kindToLabel } from '../../engine/tiles';
import type { CharacterId, RoomRules, SeatedPlayer } from '../../engine/types';
import { CharacterPortrait } from './CharacterPortrait';
import { MahjongTile } from './MahjongTile';

interface MatchPreviewTableProps {
  rules: RoomRules;
  seats: SeatedPlayer[];
  customPortraits: Partial<Record<CharacterId, string>>;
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

export function MatchPreviewTable({
  rules,
  seats,
  customPortraits,
  onRerollAi,
  onChangeCharacter,
  onEditRules,
  onExitToLobby,
}: MatchPreviewTableProps) {
  const [match, setMatch] = useState<MatchState>(() => createNewMatch(seats, rules));
  const [menuOpen, setMenuOpen] = useState(false);
  const [riichiSelecting, setRiichiSelecting] = useState(false);
  /** AI 正在抽出要打的那张牌，用于真实可见的手切/摸切动画 */
  const [aiPulling, setAiPulling] = useState<{
    seatIndex: number;
    handIndex: number;
    tsumogiri: boolean;
  } | null>(null);

  // 天凤风快捷开关
  const [autoSort, setAutoSort] = useState(true);
  const [autoWin, setAutoWin] = useState(false);
  const [autoTsumogiri, setAutoTsumogiri] = useState(false);

  // 当重抽对手或切换规则重新入座时重置对局
  useEffect(() => {
    setMatch(createNewMatch(seats, rules));
    setRiichiSelecting(false);
    setAiPulling(null);
  }, [seats, rules]);

  const humanIndex = useMemo(
    () => Math.max(0, match.players.findIndex((p) => p.isHuman)),
    [match.players],
  );

  const bottomPlayer = match.players[humanIndex];
  const rightPlayer = match.players[(humanIndex + 1) % 4];
  const topPlayer = match.players[(humanIndex + 2) % 4];
  const leftPlayer = match.players[(humanIndex + 3) % 4];

  const isHumanTurn =
    match.phase === 'awaiting_discard' && match.currentTurn === humanIndex;
  const humanCanTsumo = isHumanTurn && Boolean(evaluateTsumoFor(match, humanIndex));
  const humanCanRon =
    match.phase === 'awaiting_ron' && match.pendingRonSeats.includes(humanIndex);
  const riichiDiscardableIds = useMemo(
    () => (isHumanTurn ? getRiichiDiscardableIds(match, humanIndex) : []),
    [match, humanIndex, isHumanTurn],
  );
  const humanCanRiichi = isHumanTurn && riichiDiscardableIds.length > 0;

  const humanTenpaiWaits = useMemo(
    () => (bottomPlayer.hand.length === 13 ? getTenpaiWaits(bottomPlayer.hand) : []),
    [bottomPlayer.hand],
  );
  const humanFuriten = useMemo(
    () => humanTenpaiWaits.length > 0 && isPlayerFuriten(bottomPlayer),
    [humanTenpaiWaits, bottomPlayer],
  );

  // AI 自动步进 + 玩家自动和牌/立直自动摸切/「切」开关
  useEffect(() => {
    if (match.phase === 'round_over' || match.phase === 'match_over') return;

    // 1. 荣和询问阶段
    if (match.phase === 'awaiting_ron') {
      if (humanCanRon) {
        if (autoWin) {
          const timer = window.setTimeout(() => {
            setMatch((prev) => declareRon(prev, humanIndex));
          }, 260);
          return () => window.clearTimeout(timer);
        }
        return;
      }
      // 仅 AI 可荣和
      const timer = window.setTimeout(() => {
        setMatch((prev) => stepAiTurn(prev));
      }, 650);
      return () => window.clearTimeout(timer);
    }

    // 2. 自家回合自动快捷操作
    if (match.phase === 'awaiting_discard' && match.currentTurn === humanIndex) {
      if (humanCanTsumo && autoWin) {
        const timer = window.setTimeout(() => {
          setMatch((prev) => declareTsumo(prev, humanIndex));
        }, 280);
        return () => window.clearTimeout(timer);
      }

      // 已立直且不能自摸，或开启自动摸切且不能自摸：短暂展示摸到的牌后自动摸切
      if (
        bottomPlayer.drawnTile &&
        !humanCanTsumo &&
        (bottomPlayer.isRiichi || autoTsumogiri)
      ) {
        const drawnId = bottomPlayer.drawnTile.id;
        const timer = window.setTimeout(() => {
          setMatch((prev) => performDiscard(prev, humanIndex, drawnId, { autoSort }));
        }, 420);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    // 3. AI 回合两段式出牌：思考 750ms -> 明显抽出要切的那张牌（手切抽中段，摸切推末尾）持续 520ms -> 落入牌河
    let commitTimer: number | undefined;
    const thinkTimer = window.setTimeout(() => {
      const decision = decideAiAction(match);
      if (decision.type === 'tsumo') {
        setMatch((prev) => declareTsumo(prev, decision.seatIndex));
        return;
      }
      if (decision.type === 'discard') {
        setAiPulling({
          seatIndex: decision.seatIndex,
          handIndex: decision.handIndex,
          tsumogiri: decision.tsumogiri,
        });
        commitTimer = window.setTimeout(() => {
          setAiPulling(null);
          setMatch((prev) =>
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
      setAiPulling(null);
    };
  }, [
    match,
    humanIndex,
    humanCanRon,
    humanCanTsumo,
    autoWin,
    autoTsumogiri,
    autoSort,
    bottomPlayer.isRiichi,
    bottomPlayer.drawnTile,
  ]);

  const handleTileClick = (tileId: string) => {
    if (!isHumanTurn) return;

    // 立直宣言选牌模式
    if (riichiSelecting) {
      if (!riichiDiscardableIds.includes(tileId)) return;
      setRiichiSelecting(false);
      setMatch((prev) =>
        performDiscard(prev, humanIndex, tileId, {
          declareRiichi: true,
          autoSort,
        }),
      );
      return;
    }

    // 已立直只能切刚摸到的牌
    if (bottomPlayer.isRiichi && bottomPlayer.drawnTile?.id !== tileId) {
      return;
    }

    setMatch((prev) => performDiscard(prev, humanIndex, tileId, { autoSort }));
  };

  const handleRestartMatch = () => {
    setRiichiSelecting(false);
    setMatch(createNewMatch(seats, rules));
  };

  const activeDoras = getActiveDoraIndicators(match);
  const roundWindLabel = match.roundWind === 'east' ? '東' : '南';
  const roundTitle = `${roundWindLabel}${match.roundNumber}局`;

  const renderPortraitPane = (player: PlayerRoundState, seatTag: string) => {
    const isTurn =
      match.phase === 'awaiting_discard' && match.currentTurn === player.seatIndex;
    return (
      <div
        className={`ba-table-portrait-slot ${player.isHuman ? 'is-self' : ''} ${
          isTurn ? 'is-active-seat' : ''
        }`}
      >
        <CharacterPortrait
          character={player.character}
          customUrl={customPortraits[player.character.id]}
          variant="panel"
        />
        <div className="ba-slot-wind-badge">
          <span>{SEAT_WIND_LABELS[player.seatWind]}</span>
          <small>{seatTag}</small>
        </div>
        {player.isRiichi && <div className="ba-slot-riichi-tag">立直</div>}
        <div className="ba-slot-nameplate">
          <div className="ba-slot-name-row">
            <strong>{player.character.name}</strong>
            <span className="ba-slot-role">{player.isHuman ? '玩家' : 'AI'}</span>
          </div>
          <div className="ba-slot-skill-line">
            {player.character.abilities.map((ab) => ab.name).join(' · ')}
          </div>
        </div>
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
              // 左右家普通牌横放（cw/ccw），立直宣言牌转回竖放（与普通牌垂直）；上下家普通牌竖放，立直宣言牌横放（cw）
              const tileRotate: 'none' | 'cw' | 'ccw' =
                position === 'left'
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
                  } ${isLatest ? 'is-latest-discard' : ''}`}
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

  const rankedPlayers = useMemo(() => {
    return [...match.players].sort((a, b) => b.points - a.points);
  }, [match.players]);

  return (
    <div className="ba-table-viewport">
      {/* 左栏：对家（上） + 上家（下） */}
      <aside className="ba-side-portraits">
        {renderPortraitPane(topPlayer, '对家')}
        {renderPortraitPane(leftPlayer, '上家')}
      </aside>

      {/* 中间：天凤经典蓝桌（实时可玩） */}
      <main className="ba-table-center-stage">
        <div className="th-table-board">
          {/* 左上角：局数、本场与表宝牌指示牌 */}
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
                return ind ? (
                  <MahjongTile key={ind.id} code={ind.code} size="xs" pose="flat" />
                ) : (
                  <MahjongTile key={`back-${idx}`} code="back" size="xs" />
                );
              })}
            </div>
          </div>

          {/* 右上角：极简菜单图标 */}
          <div className="ba-table-menu-anchor">
            <button
              type="button"
              className="ba-icon-square-btn"
              aria-label="对局菜单"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>

            {menuOpen && (
              <div className="ba-floating-menu" role="menu">
                <div className="ba-floating-menu-head">
                  <span>{rules.enableSuperpowers ? '超能力对战' : '纯日麻模式'}</span>
                  <small>起点 {rules.startingPoints}</small>
                </div>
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

          {/* 对家手牌（固定预留摸牌位，清晰演示手切抽中段 / 摸切推末尾） */}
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

          {/* 中部：上家竖立手牌 + 四家真实牌河 + 天凤中央信息盒 + 下家竖立手牌 */}
          <div className="th-mid-row">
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
                      match.currentTurn === leftPlayer.seatIndex && match.phase === 'awaiting_discard'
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

          {/* 底部：听牌提示 / 动作按钮 / 天凤快捷开关 / 自家手牌 */}
          <div className="th-bottom-zone">
            <div className="th-action-strip">
              {/* 左侧：听牌与回合提示 */}
              <div className="th-status-hints">
                {riichiSelecting && (
                  <span className="th-hint-pill is-warn">请选择一张高亮牌打出以宣告立直</span>
                )}
                {!riichiSelecting && humanTenpaiWaits.length > 0 && (
                  <span className="th-hint-pill is-tenpai">
                    听牌：{humanTenpaiWaits.map(kindToLabel).join(' · ')}
                    {humanFuriten && <strong className="th-furiten-badge">振听</strong>}
                  </span>
                )}
                {!riichiSelecting && isHumanTurn && humanTenpaiWaits.length === 0 && (
                  <span className="th-hint-pill">轮到你出牌 · 点击手牌切出</span>
                )}
              </div>

              {/* 中右：仅在可操作时出现的 立直 / 自摸 / 荣和 / 跳过 按钮 */}
              <div className="th-call-buttons">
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
                    onClick={() => setMatch((prev) => declareTsumo(prev, humanIndex))}
                  >
                    自摸
                  </button>
                )}
                {humanCanRon && (
                  <>
                    <button
                      type="button"
                      className="th-call-btn is-win"
                      onClick={() => setMatch((prev) => declareRon(prev, humanIndex))}
                    >
                      荣和
                    </button>
                    <button
                      type="button"
                      className="th-call-btn is-skip"
                      onClick={() => setMatch((prev) => skipRon(prev, humanIndex))}
                    >
                      跳过
                    </button>
                  </>
                )}
              </div>

              {/* 右侧：天凤风格快捷开关 */}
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
                  className={`th-toggle-chip ${autoTsumogiri ? 'is-on' : ''}`}
                  title="自动摸切"
                  onClick={() => setAutoTsumogiri((v) => !v)}
                >
                  切
                </button>
              </div>
            </div>

            {/* 自家 13 + 1 手牌（点击切牌） */}
            <div className="ba-hand-tiles" aria-label="自家手牌">
              {bottomPlayer.hand.map((tile) => {
                const canClick =
                  isHumanTurn &&
                  !bottomPlayer.isRiichi &&
                  (!riichiSelecting || riichiDiscardableIds.includes(tile.id));
                const isRiichiTarget =
                  riichiSelecting && riichiDiscardableIds.includes(tile.id);
                return (
                  <div
                    key={tile.id}
                    className={`th-hand-slot ${
                      riichiSelecting && !isRiichiTarget ? 'is-dimmed' : ''
                    }`}
                  >
                    <MahjongTile
                      code={tile.code}
                      size="lg"
                      pose="standing"
                      interactive={canClick}
                      highlighted={isRiichiTarget}
                      onClick={() => handleTileClick(tile.id)}
                    />
                  </div>
                );
              })}

              {/* 永久预留第 14 张摸牌占位，防止摸牌时顶移前 13 张导致误切 */}
              <div
                className={`ba-drawn-spacer th-hand-slot th-drawn-fixed-slot ${
                  bottomPlayer.drawnTile &&
                  riichiSelecting &&
                  !riichiDiscardableIds.includes(bottomPlayer.drawnTile.id)
                    ? 'is-dimmed'
                    : ''
                }`}
              >
                {bottomPlayer.drawnTile ? (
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
                      riichiSelecting &&
                      riichiDiscardableIds.includes(bottomPlayer.drawnTile.id)
                    }
                    onClick={() => handleTileClick(bottomPlayer.drawnTile!.id)}
                  />
                ) : (
                  <div className="th-drawn-placeholder" aria-hidden="true" />
                )}
              </div>
            </div>
          </div>

          {/* 局末结算浮层（参考你的第三张图样式） */}
          {match.phase === 'round_over' && match.lastResult && (
            <div className="th-result-backdrop" role="dialog" aria-label="本局结算">
              <div className="th-result-card">
                <header className="th-result-head">
                  <span className="th-result-type">
                    {match.lastResult.type === 'tsumo'
                      ? '自摸'
                      : match.lastResult.type === 'ron'
                        ? '荣和'
                        : '荒牌流局'}
                  </span>
                  {match.lastResult.winnerIndex !== null && (
                    <h3>
                      {match.players[match.lastResult.winnerIndex].character.name} 和牌 ·{' '}
                      {match.lastResult.tierLabel}
                    </h3>
                  )}
                </header>

                {/* 宝牌与里宝牌 */}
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

                {/* 和牌手牌展示 */}
                {match.lastResult.winTile && (
                  <div className="th-result-hand">
                    {match.lastResult.winningHand.map((t) => (
                      <MahjongTile key={t.id} code={t.code} size="sm" pose="flat" />
                    ))}
                    <div className="th-result-win-gap">
                      <MahjongTile code={match.lastResult.winTile.code} size="sm" pose="flat" />
                    </div>
                  </div>
                )}

                {/* 役种与番数清单 */}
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

                {/* 四家点棒变动 */}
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
                    onClick={() => setMatch((prev) => advanceToNextRound(prev))}
                  >
                    下一局
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 终局排名浮层 */}
          {match.phase === 'match_over' && (
            <div className="th-result-backdrop" role="dialog" aria-label="终局排名">
              <div className="th-result-card">
                <header className="th-result-head">
                  <span className="th-result-type">
                    <Trophy size={16} /> 对局结束
                  </span>
                  <h3>最终顺位结算</h3>
                </header>

                <div className="th-ranking-list">
                  {rankedPlayers.map((p, rank) => (
                    <div
                      key={p.seatIndex}
                      className={`th-rank-row ${p.isHuman ? 'is-self' : ''}`}
                    >
                      <span className="th-rank-num">第 {rank + 1} 位</span>
                      <strong>
                        {p.character.name} {p.isHuman ? '（你）' : ''}
                      </strong>
                      <span className="th-rank-pts">{p.points.toLocaleString()} 点</span>
                    </div>
                  ))}
                </div>

                <div className="th-result-footer">
                  <button type="button" className="ba-back-btn" onClick={onExitToLobby}>
                    返回大厅
                  </button>
                  <button
                    type="button"
                    className="ba-primary-skew-btn"
                    onClick={handleRestartMatch}
                  >
                    再来一局
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 右栏：下家（上） + 自家（下） */}
      <aside className="ba-side-portraits">
        {renderPortraitPane(rightPlayer, '下家')}
        {renderPortraitPane(bottomPlayer, '自家')}
      </aside>
    </div>
  );
}

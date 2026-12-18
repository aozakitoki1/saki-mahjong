import { useState } from 'react';
import { LogOut, Menu, RefreshCw, SlidersHorizontal, Users, X } from 'lucide-react';
import { SEAT_WIND_LABELS } from '../../engine/characters';
import { MATCH_LENGTH_LABELS } from '../../engine/rules';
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

const PREVIEW_HAND = [
  '1m', '2m', '3m', '5p', '7p', '8p', '9p', '8s', '9s', '2z', '5z', '6z', '6z',
];
const PREVIEW_DRAWN = '7z';
const PREVIEW_RIVER_BOTTOM = ['9m', '1p', '9s', '4z', '2m', '8p'];
const PREVIEW_RIVER_TOP = ['1m', '9p', '3z', '7m', '2s', '5z'];
const PREVIEW_RIVER_LEFT = ['9p', '1s', '2z', '8m', '4p'];
const PREVIEW_RIVER_RIGHT = ['1s', '9m', '3z', '6m', '2p'];

export function MatchPreviewTable({
  rules,
  seats,
  customPortraits,
  onRerollAi,
  onChangeCharacter,
  onEditRules,
  onExitToLobby,
}: MatchPreviewTableProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const humanIndex = seats.findIndex((s) => s.isHuman);
  const bottomPlayer = seats[humanIndex] ?? seats[0];
  const rightPlayer = seats[(humanIndex + 1) % 4];
  const topPlayer = seats[(humanIndex + 2) % 4];
  const leftPlayer = seats[(humanIndex + 3) % 4];

  const renderPortraitPane = (player: SeatedPlayer, seatTag: string) => (
    <div className={`ba-table-portrait-slot ${player.isHuman ? 'is-self' : ''}`}>
      <CharacterPortrait
        character={player.character}
        customUrl={customPortraits[player.character.id]}
        variant="panel"
      />
      <div className="ba-slot-wind-badge">
        <span>{SEAT_WIND_LABELS[player.seatWind]}</span>
        <small>{seatTag}</small>
      </div>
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

  return (
    <div className="ba-table-viewport">
      {/* 左栏：对家（上） + 上家（下）大幅立绘 */}
      <aside className="ba-side-portraits">
        {renderPortraitPane(topPlayer, '对家')}
        {renderPortraitPane(leftPlayer, '上家')}
      </aside>

      {/* 中间：天凤经典标准蓝桌 */}
      <main className="ba-table-center-stage">
        <div className="th-table-board">
          {/* 左上角：天凤风紧凑局数与宝牌区 */}
          <div className="th-hud-tl">
            <div className="th-hud-round">
              <strong>東1局</strong>
              <span>{MATCH_LENGTH_LABELS[rules.matchLength]} · 0本場</span>
            </div>
            <div className="th-hud-dora">
              <MahjongTile code="0p" size="xs" pose="flat" />
              <MahjongTile code="back" size="xs" />
              <MahjongTile code="back" size="xs" />
              <MahjongTile code="back" size="xs" />
              <MahjongTile code="back" size="xs" />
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

          {/* 对家手牌（天凤风格紧排顶部牌墙） */}
          <div className="th-opp-top" aria-label="对家手牌">
            {Array.from({ length: 13 }).map((_, i) => (
              <MahjongTile key={i} code="back" size="xs" />
            ))}
          </div>

          {/* 中部：上家竖立手牌 + 四家牌河 + 天凤中央信息框 + 下家竖立手牌 */}
          <div className="th-mid-row">
            <div className="th-side-hand side-left" aria-label="上家手牌">
              {Array.from({ length: 13 }).map((_, i) => (
                <span key={i} className="th-side-tile" />
              ))}
              <span className="th-side-tile is-drawn" />
            </div>

            <div className="th-center-grid">
              <div className="th-river th-river-top">
                {PREVIEW_RIVER_TOP.map((t, i) => (
                  <MahjongTile key={i} code={t} size="sm" pose="flat" />
                ))}
              </div>

              <div className="th-river th-river-left">
                {PREVIEW_RIVER_LEFT.map((t, i) => (
                  <MahjongTile key={i} code={t} size="sm" pose="flat" rotate="cw" />
                ))}
              </div>

              {/* 天凤经典正中极简信息方块 */}
              <div className="th-info-box">
                <div className="th-score-edge edge-top">
                  <span className="th-w">{SEAT_WIND_LABELS[topPlayer.seatWind]}</span>
                  <span className="th-p">{topPlayer.points}</span>
                </div>

                <div className="th-info-mid">
                  <div className="th-score-edge edge-side">
                    <span className="th-w">{SEAT_WIND_LABELS[leftPlayer.seatWind]}</span>
                    <span className="th-p">{leftPlayer.points}</span>
                  </div>

                  <div className="th-info-core">
                    <strong>東1局</strong>
                    <span>余 70</span>
                    <div className="th-sticks">
                      <em>立0</em>
                      <em>本0</em>
                    </div>
                  </div>

                  <div className="th-score-edge edge-side">
                    <span className="th-w">{SEAT_WIND_LABELS[rightPlayer.seatWind]}</span>
                    <span className="th-p">{rightPlayer.points}</span>
                  </div>
                </div>

                <div className="th-score-edge edge-bottom is-active">
                  <span className="th-w">{SEAT_WIND_LABELS[bottomPlayer.seatWind]}</span>
                  <span className="th-p">{bottomPlayer.points}</span>
                </div>
              </div>

              <div className="th-river th-river-right">
                {PREVIEW_RIVER_RIGHT.map((t, i) => (
                  <MahjongTile key={i} code={t} size="sm" pose="flat" rotate="ccw" />
                ))}
              </div>

              <div className="th-river th-river-bottom">
                {PREVIEW_RIVER_BOTTOM.map((t, i) => (
                  <MahjongTile key={i} code={t} size="sm" pose="flat" />
                ))}
              </div>
            </div>

            <div className="th-side-hand side-right" aria-label="下家手牌">
              <span className="th-side-tile is-drawn" />
              {Array.from({ length: 13 }).map((_, i) => (
                <span key={i} className="th-side-tile" />
              ))}
            </div>
          </div>

          {/* 底部：天凤风右下快捷开关 + 自家清晰大号手牌 */}
          <div className="th-bottom-zone">
            <div className="th-quick-toggles" aria-label="天凤风快捷辅助开关（M2启用）">
              <span className="th-toggle-chip is-on">理</span>
              <span className="th-toggle-chip">和</span>
              <span className="th-toggle-chip">鸣</span>
              <span className="th-toggle-chip">切</span>
            </div>

            <div className="ba-hand-tiles" aria-label="自家手牌示意">
              {PREVIEW_HAND.map((code, idx) => (
                <MahjongTile
                  key={`${code}-${idx}`}
                  code={code}
                  size="lg"
                  pose="standing"
                  interactive
                  highlighted={code === '0p'}
                />
              ))}
              <div className="ba-drawn-spacer">
                <MahjongTile code={PREVIEW_DRAWN} size="lg" pose="standing" interactive />
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* 右栏：下家（上） + 自家（下）大幅立绘（对应参考图布局） */}
      <aside className="ba-side-portraits">
        {renderPortraitPane(rightPlayer, '下家')}
        {renderPortraitPane(bottomPlayer, '自家')}
      </aside>
    </div>
  );
}

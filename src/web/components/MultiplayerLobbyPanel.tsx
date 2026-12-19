import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  DoorOpen,
  Link2,
  Play,
  PlusCircle,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CHARACTERS, CHARACTER_MAP } from '../../engine/characters';
import type { RoomSnapshot } from '../../engine/multiplayerTypes';
import { MATCH_LENGTH_LABELS } from '../../engine/rules';
import type { CharacterId, RoomRules } from '../../engine/types';
import { CharacterPortrait } from './CharacterPortrait';

interface MultiplayerLobbyPanelProps {
  connected: boolean;
  slowConnect?: boolean;
  initialJoinCode?: string;
  clientId: string | null;
  room: RoomSnapshot | null;
  errorText: string | null;
  nickname: string;
  selectedChar: CharacterId;
  rules: RoomRules;
  customPortraits: Partial<Record<CharacterId, string>>;
  onChangeNickname: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onUpdateCharacter: (charId: CharacterId) => void;
  onUpdateRules: (rules: RoomRules) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onBack: () => void;
}

export function MultiplayerLobbyPanel({
  connected,
  slowConnect = false,
  initialJoinCode = '',
  clientId,
  room,
  errorText,
  nickname,
  selectedChar,
  rules,
  customPortraits,
  onChangeNickname,
  onCreateRoom,
  onJoinRoom,
  onUpdateCharacter,
  onUpdateRules,
  onStartMatch,
  onLeaveRoom,
  onBack,
}: MultiplayerLobbyPanelProps) {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [copiedMode, setCopiedMode] = useState<'none' | 'code' | 'link'>('none');

  const isHost = Boolean(room && clientId && room.hostClientId === clientId);

  const handleCopy = async (mode: 'code' | 'link') => {
    if (!room) return;
    const text =
      mode === 'code'
        ? room.roomCode
        : `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode('none'), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="ba-subpage">
      <header className="ba-subpage-bar">
        <button
          type="button"
          className="ba-back-btn"
          onClick={() => {
            if (room) onLeaveRoom();
            onBack();
          }}
        >
          <ArrowLeft size={18} /> 返回大厅
        </button>
        <div className="ba-subpage-title">
          <span className="ba-tag-en">MULTIPLAYER · 好友联机友人房</span>
          <h2>{room ? `联机房间 · ${room.roomCode}` : '创建或加入联机房间'}</h2>
        </div>
        <span className={`ba-ws-pill ${connected ? 'is-online' : 'is-offline'}`}>
          {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
          {connected ? '联机服务在线' : '等待联机服务…'}
        </span>
      </header>

      {!connected && slowConnect && (
        <div className="ba-mp-wakeup">
          正在连接 / 唤醒联机服务器… 如果部署在 Render / Zeabur 等免费云平台，休眠后首次唤醒通常需要 30～60 秒，请稍候片刻（会自动重连）。
        </div>
      )}

      {errorText && <div className="ba-mp-error">{errorText}</div>}

      {!room ? (
        <div className="ba-mp-entry-grid">
          {/* 左侧：个人联机名片与创建房间 */}
          <div className="ba-mp-card">
            <div className="ba-mp-card-head">
              <PlusCircle size={18} />
              <strong>创建新房间（当房主）</strong>
            </div>
            <label className="ba-mp-field">
              <span>你的联机昵称</span>
              <input
                type="text"
                maxLength={14}
                value={nickname}
                placeholder="输入昵称，如：清澄部长"
                onChange={(e) => onChangeNickname(e.target.value)}
              />
            </label>
            <div className="ba-mp-rule-preview">
              <span>
                当前规则：{MATCH_LENGTH_LABELS[rules.matchLength]} · {rules.startingPoints}点 ·{' '}
                {rules.enableSuperpowers ? '超能力开' : '纯日麻'}
              </span>
              <small>首发角色：{CHARACTER_MAP[selectedChar].name}（进房后仍可随时更换）</small>
            </div>
            <button
              type="button"
              className="ba-primary-skew-btn"
              disabled={!connected}
              onClick={onCreateRoom}
            >
              <PlusCircle size={18} /> 创建友人房
            </button>
          </div>

          {/* 右侧：输入 6 位房号加入好友房间 */}
          <div className="ba-mp-card">
            <div className="ba-mp-card-head">
              <DoorOpen size={18} />
              <strong>输入房号加入房间</strong>
            </div>
            <label className="ba-mp-field">
              <span>6 位房间号</span>
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                placeholder="例如：8K3M9P"
                className="ba-mp-code-input"
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
            </label>
            {initialJoinCode && joinCode === initialJoinCode && (
              <div className="ba-mp-invite-hint">
                已通过好友邀请链接自动填入房号「{initialJoinCode}」，点击下方按钮即可入座！
              </div>
            )}
            <p className="ba-mp-tip">
              把邀请链接或 6 位房号发给好友即可同桌超能力对战（支持局域网、内网穿透或免费云端部署）；不足 4 人时剩余空位自动由 AI 补齐！
            </p>
            <button
              type="button"
              className="ba-primary-skew-btn"
              disabled={!connected || joinCode.trim().length < 4}
              onClick={() => onJoinRoom(joinCode.trim())}
            >
              <DoorOpen size={18} /> 加入该房间
            </button>
          </div>
        </div>
      ) : (
        <div className="ba-mp-room-stage">
          <div className="ba-mp-room-banner">
            <div className="ba-mp-code-box">
              <span>房间号</span>
              <strong>{room.roomCode}</strong>
              <button
                type="button"
                className="ba-mp-copy-btn"
                onClick={() => handleCopy('code')}
              >
                {copiedMode === 'code' ? <Check size={14} /> : <Copy size={14} />}
                {copiedMode === 'code' ? '已复制房号' : '复制房号'}
              </button>
              <button
                type="button"
                className="ba-mp-copy-btn is-link"
                onClick={() => handleCopy('link')}
              >
                {copiedMode === 'link' ? <Check size={14} /> : <Link2 size={14} />}
                {copiedMode === 'link' ? '已复制链接' : '复制邀请链接'}
              </button>
            </div>
            <div className="ba-mp-room-rule-summary">
              <span>
                {MATCH_LENGTH_LABELS[room.rules.matchLength]} · 起点 {room.rules.startingPoints} ·{' '}
                {room.rules.enableSuperpowers ? '15角色超能力开启' : '纯日麻'}
              </span>
              <small>
                当前 {room.members.length}/4 位真人入座（开局时未满 4 人自动补齐 AI）
              </small>
            </div>
          </div>

          {isHost && (
            <div className="ba-mp-inline-rules" aria-label="房主快捷修改规则">
              <span className="ba-mp-inline-rules-title">房主规则调整</span>
              <label className="ba-mp-inline-rule-item">
                <span>局数</span>
                <select
                  value={room.rules.matchLength}
                  onChange={(e) =>
                    onUpdateRules({
                      ...room.rules,
                      matchLength: e.target.value as RoomRules['matchLength'],
                    })
                  }
                >
                  <option value="east">东风战</option>
                  <option value="hanchan">半庄战</option>
                  <option value="one_round">一局战</option>
                </select>
              </label>
              <label className="ba-mp-inline-rule-item">
                <span>起点</span>
                <select
                  value={
                    [20000, 25000, 30000, 50000, 100000].includes(room.rules.startingPoints)
                      ? room.rules.startingPoints
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value === 'custom') return;
                    const v = Number(e.target.value);
                    onUpdateRules({
                      ...room.rules,
                      startingPoints: v,
                      returnPoints: v === 25000 ? 30000 : v,
                    });
                  }}
                >
                  <option value={20000}>20000</option>
                  <option value={25000}>25000</option>
                  <option value={30000}>30000</option>
                  <option value={50000}>50000</option>
                  <option value={100000}>100000</option>
                  <option value="custom">自定义</option>
                </select>
                <input
                  type="number"
                  className="ba-mp-points-input"
                  min={1000}
                  max={500000}
                  step={1000}
                  aria-label="自定义起始点数"
                  value={room.rules.startingPoints}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    if (Number.isFinite(raw) && raw > 0) {
                      const next = Math.min(500000, Math.max(1000, Math.round(raw / 100) * 100));
                      onUpdateRules({
                        ...room.rules,
                        startingPoints: next,
                        returnPoints: next === 25000 ? 30000 : next,
                      });
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className={`ba-mp-rule-toggle-btn ${room.rules.enableSuperpowers ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateRules({
                    ...room.rules,
                    enableSuperpowers: !room.rules.enableSuperpowers,
                  })
                }
              >
                超能力：{room.rules.enableSuperpowers ? '开' : '关'}
              </button>
              <button
                type="button"
                className={`ba-mp-rule-toggle-btn ${room.rules.redDora ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateRules({
                    ...room.rules,
                    redDora: !room.rules.redDora,
                  })
                }
              >
                赤宝牌：{room.rules.redDora ? '开' : '关'}
              </button>
              <button
                type="button"
                className={`ba-mp-rule-toggle-btn ${room.rules.westRoundExtension ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateRules({
                    ...room.rules,
                    westRoundExtension: !room.rules.westRoundExtension,
                  })
                }
              >
                西入：{room.rules.westRoundExtension ? '开' : '关'}
              </button>
            </div>
          )}

          <div className="ba-mp-seats-grid">
            {[0, 1, 2, 3].map((slotIdx) => {
              const member = room.members[slotIdx];
              if (!member) {
                return (
                  <div key={slotIdx} className="ba-mp-seat-card is-ai-slot">
                    <span className="ba-mp-seat-badge">空位 {slotIdx + 1}</span>
                    <strong>AI 自动补位</strong>
                    <small>开局时将自动随机分配角色并补齐 4 人牌桌</small>
                  </div>
                );
              }
              const char = CHARACTER_MAP[member.characterId];
              const isMe = member.clientId === clientId;
              const isSlotHost = member.clientId === room.hostClientId;
              return (
                <div key={member.clientId} className={`ba-mp-seat-card ${isMe ? 'is-me' : ''}`}>
                  <div className="ba-mp-seat-thumb">
                    <CharacterPortrait
                      character={char}
                      customUrl={customPortraits[char.id]}
                      variant="card"
                    />
                  </div>
                  <div className="ba-mp-seat-info">
                    <div className="ba-mp-seat-name">
                      <strong>
                        {member.nickname} {isMe ? '（你）' : ''}
                      </strong>
                      {isSlotHost && (
                        <span className="ba-mp-host-tag">
                          <Crown size={12} /> 房主
                        </span>
                      )}
                    </div>
                    <span className="ba-mp-seat-char">
                      {char.name} · {char.school}
                    </span>
                    {isMe && (
                      <select
                        className="ba-mp-char-select"
                        value={member.characterId}
                        aria-label="切换本局出战角色"
                        onChange={(e) => onUpdateCharacter(e.target.value as CharacterId)}
                      >
                        {CHARACTERS.map((c) => (
                          <option key={c.id} value={c.id}>
                            切换角色：{c.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ba-mp-room-footer">
            <button type="button" className="ba-back-btn" onClick={onLeaveRoom}>
              离开房间
            </button>
            {isHost ? (
              <button
                type="button"
                className="ba-primary-skew-btn"
                disabled={!connected}
                onClick={onStartMatch}
              >
                <Play size={18} /> 开始联机对局（{room.members.length} 真人 + {4 - room.members.length} AI）
              </button>
            ) : (
              <span className="ba-mp-wait-hint">已入座准备就绪，等待房主点击开始…</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

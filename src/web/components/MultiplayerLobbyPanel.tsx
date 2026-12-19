import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  DoorOpen,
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
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onBack: () => void;
}

export function MultiplayerLobbyPanel({
  connected,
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
  onStartMatch,
  onLeaveRoom,
  onBack,
}: MultiplayerLobbyPanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const isHost = Boolean(room && clientId && room.hostClientId === clientId);

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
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
            <p className="ba-mp-tip">
              同一局域网或本机打开两个浏览器标签页，一侧点「创建友人房」，另一侧输入 6 位房号即可同桌超能力对战；不足 4 人时剩余空位自动由 AI 补齐！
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
              <button type="button" className="ba-mp-copy-btn" onClick={handleCopyCode}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? '已复制' : '复制房号'}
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

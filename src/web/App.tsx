import { useEffect, useRef, useState } from 'react';
import { Play, SlidersHorizontal, Users, Wifi } from 'lucide-react';
import {
  buildMatchSeats,
  CHARACTER_MAP,
  type AiOpponentSlot,
} from '../engine/characters';
import type { MatchState } from '../engine/gameLoop';
import type {
  ActiveEmoteBubble,
  AiPullingBroadcast,
  ClientMessage,
  GameActionPayload,
  RoomSnapshot,
  ServerMessage,
} from '../engine/multiplayerTypes';
import { AI_DIFFICULTY_LABELS, DEFAULT_ROOM_RULES, MATCH_LENGTH_LABELS } from '../engine/rules';
import type { CharacterId, RoomRules, SeatedPlayer } from '../engine/types';
import { CharacterPortrait } from './components/CharacterPortrait';
import { CharacterSelectPanel } from './components/CharacterSelectPanel';
import { IntroSplash } from './components/IntroSplash';
import { MatchPreviewTable } from './components/MatchPreviewTable';
import { MultiplayerLobbyPanel } from './components/MultiplayerLobbyPanel';
import { RuleSettingsPanel } from './components/RuleSettingsPanel';
import { playUiClick, unlockAudio } from './sound';

type Screen = 'lobby' | 'rules' | 'characters' | 'table' | 'multiplayer' | 'online_table';

const RECONNECT_STORAGE_KEY = 'saki_mahjong_reconnect';

function getOrCreateReconnectToken(): string {
  try {
    const raw = window.sessionStorage.getItem(RECONNECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { token?: string };
      if (parsed.token) return parsed.token;
    }
  } catch {
    // ignore
  }
  return `rt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function saveReconnectState(roomCode: string, token: string): void {
  try {
    window.sessionStorage.setItem(RECONNECT_STORAGE_KEY, JSON.stringify({ roomCode, token }));
  } catch {
    // ignore
  }
}

function clearReconnectState(): void {
  try {
    window.sessionStorage.removeItem(RECONNECT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function loadReconnectState(): { roomCode: string; token: string } | null {
  try {
    const raw = window.sessionStorage.getItem(RECONNECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roomCode?: string; token?: string };
    if (parsed.roomCode && parsed.token) {
      return { roomCode: parsed.roomCode, token: parsed.token };
    }
  } catch {
    // ignore
  }
  return null;
}

function readInitialInviteCode(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get('room') ?? '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

export default function App() {
  const [initialInviteCode] = useState<string>(() => readInitialInviteCode());
  const [showIntro, setShowIntro] = useState<boolean>(() => !initialInviteCode);
  const [screen, setScreen] = useState<Screen>(() => (initialInviteCode ? 'multiplayer' : 'lobby'));
  const [rules, setRules] = useState<RoomRules>({ ...DEFAULT_ROOM_RULES });
  const [selectedChar, setSelectedChar] = useState<CharacterId>('saki');
  const [aiOpponents, setAiOpponents] = useState<
    [AiOpponentSlot, AiOpponentSlot, AiOpponentSlot]
  >(['random', 'random', 'random']);
  const [customPortraits, setCustomPortraits] = useState<Partial<Record<CharacterId, string>>>({});
  const [seats, setSeats] = useState<SeatedPlayer[]>(() =>
    buildMatchSeats(
      'saki',
      DEFAULT_ROOM_RULES.startingPoints,
      DEFAULT_ROOM_RULES.allowDuplicateAiCharacters,
      ['random', 'random', 'random'],
    ),
  );

  // === M5 多人联机客户端状态 ===
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsSlowConnect, setWsSlowConnect] = useState(false);
  const [mpClientId, setMpClientId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomSnapshot | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpNickname, setMpNickname] = useState<string>(() => {
    try {
      return window.localStorage.getItem('saki_mahjong_nickname') || '清澄雀士';
    } catch {
      return '清澄雀士';
    }
  });
  const [onlineMatch, setOnlineMatch] = useState<{
    match: MatchState;
    viewerSeatIndex: number;
    aiPulling: AiPullingBroadcast | null;
  } | null>(null);
  const [activeEmotes, setActiveEmotes] = useState<Partial<Record<number, ActiveEmoteBubble>>>({});
  const emoteTimersRef = useRef<Partial<Record<number, number>>>({});
  const reconnectTokenRef = useRef<string>(getOrCreateReconnectToken());

  const sendWs = (msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const needWs = screen === 'multiplayer' || screen === 'online_table';

  // 进入联机大厅或联机牌桌时自动维护 WebSocket 连接（仅在 needWs 切换时建连/断开，避免进桌时误断开！）
  useEffect(() => {
    if (!needWs) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setWsSlowConnect(false);
      setMpRoom(null);
      setOnlineMatch(null);
      return;
    }

    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let cancelled = false;
    let reconnectTimer: number | undefined;
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setWsSlowConnect(true);
    }, 3500);

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        window.clearTimeout(slowTimer);
        setWsConnected(true);
        setWsSlowConnect(false);
        setMpError(null);
        // 若刷新前已在房间/对局中，自动凭令牌重连回到原座位
        const saved = loadReconnectState();
        if (saved) {
          ws.send(
            JSON.stringify({
              type: 'rejoin_room',
              roomCode: saved.roomCode,
              reconnectToken: saved.token,
            }),
          );
        }
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'welcome') {
            setMpClientId(msg.clientId);
          } else if (msg.type === 'room_state') {
            setMpRoom(msg.room);
            setMpError(null);
            if (msg.room) {
              saveReconnectState(msg.room.roomCode, reconnectTokenRef.current);
            } else {
              clearReconnectState();
              setOnlineMatch(null);
            }
          } else if (msg.type === 'match_state') {
            setOnlineMatch({
              match: msg.match,
              viewerSeatIndex: msg.viewerSeatIndex,
              aiPulling: msg.aiPulling,
            });
            setScreen('online_table');
          } else if (msg.type === 'emote') {
            const bubble: ActiveEmoteBubble = {
              seatIndex: msg.seatIndex,
              emoteId: msg.emoteId,
              label: msg.label,
              emoji: msg.emoji,
              ts: msg.ts,
            };
            setActiveEmotes((prev) => ({ ...prev, [msg.seatIndex]: bubble }));
            const prevTimer = emoteTimersRef.current[msg.seatIndex];
            if (prevTimer) window.clearTimeout(prevTimer);
            emoteTimersRef.current[msg.seatIndex] = window.setTimeout(() => {
              setActiveEmotes((prev) => {
                if (prev[msg.seatIndex]?.ts !== msg.ts) return prev;
                const next = { ...prev };
                delete next[msg.seatIndex];
                return next;
              });
            }, 2600);
          } else if (msg.type === 'error') {
            setMpError(msg.message);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        wsRef.current = null;
        reconnectTimer = window.setTimeout(connect, 2200);
      };
    };

    connect();

    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [needWs]);

  const handleChangeNickname = (name: string) => {
    setMpNickname(name);
    try {
      window.localStorage.setItem('saki_mahjong_nickname', name);
    } catch {
      // ignore
    }
  };

  const handleExitOnlineToLobby = () => {
    clearReconnectState();
    sendWs({ type: 'leave_room' });
    setMpRoom(null);
    setOnlineMatch(null);
    setActiveEmotes({});
    setScreen('lobby');
  };

  const activeChar = CHARACTER_MAP[selectedChar];

  const handleSelectChar = (id: CharacterId) => {
    setSelectedChar(id);
    // 若规则不允许重复角色，且某个 AI 槽位正好选了新切换的主角，自动重置该槽位为随机
    if (!rules.allowDuplicateAiCharacters) {
      setAiOpponents((prev) =>
        prev.map((slot) => (slot === id ? 'random' : slot)) as [
          AiOpponentSlot,
          AiOpponentSlot,
          AiOpponentSlot,
        ],
      );
    }
  };

  const handleUploadPortrait = (id: CharacterId, url: string) => {
    setCustomPortraits((prev) => ({ ...prev, [id]: url }));
  };

  const handleStartMatch = () => {
    unlockAudio();
    playUiClick();
    setSeats(
      buildMatchSeats(
        selectedChar,
        rules.startingPoints,
        rules.allowDuplicateAiCharacters,
        aiOpponents,
      ),
    );
    setScreen('table');
  };

  if (screen === 'online_table' && mpRoom && onlineMatch) {
    return (
      <div key="online_table" className="saki-table-enter">
        <MatchPreviewTable
          rules={mpRoom.rules}
          seats={seats}
          customPortraits={customPortraits}
          onlineSession={{
            roomCode: mpRoom.roomCode,
            viewerSeatIndex: onlineMatch.viewerSeatIndex,
            isHost: mpClientId === mpRoom.hostClientId,
            match: onlineMatch.match,
            aiPulling: onlineMatch.aiPulling,
            activeEmotes,
            onAction: (action: GameActionPayload) => sendWs({ type: 'game_action', action }),
            onSendEmote: (emoteId: string) => sendWs({ type: 'send_emote', emoteId }),
          }}
          onRerollAi={() => {}}
          onChangeCharacter={() => {}}
          onEditRules={() => {}}
          onExitToLobby={handleExitOnlineToLobby}
        />
      </div>
    );
  }

  if (screen === 'table') {
    return (
      <div key="table" className="saki-table-enter">
        <MatchPreviewTable
          rules={rules}
          seats={seats}
          customPortraits={customPortraits}
          onRerollAi={handleStartMatch}
          onChangeCharacter={() => setScreen('characters')}
          onEditRules={() => setScreen('rules')}
          onExitToLobby={() => setScreen('lobby')}
        />
      </div>
    );
  }

  return (
    <div className={`ba-shell ${screen === 'lobby' ? 'is-lobby-theme' : ''}`}>
      {showIntro && <IntroSplash onFinish={() => setShowIntro(false)} />}
      <div key={screen} className="saki-page-enter">
      {screen === 'lobby' && (
        <main className="ba-lobby ba-lobby-centered">
          {/* 顶部：《咲 -Saki-》徽章 + 标题 + 当前规则胶囊 */}
          <div className="ba-lobby-brand is-centered">
            <div className="ba-lobby-emblem" aria-hidden="true">
              <span>咲</span>
            </div>
            <span className="ba-tag-en">清澄高校麻雀部 · SUPERPOWER RIICHI MAHJONG</span>
            <h1>
              咲 <span>-Saki-</span>
            </h1>
            <div className="ba-lobby-status-pills is-centered">
              <span>{MATCH_LENGTH_LABELS[rules.matchLength]}</span>
              <span>{rules.startingPoints.toLocaleString()} 点</span>
              <span>{rules.enableSuperpowers ? '超能力开' : '纯日麻'}</span>
              <span>AI：{AI_DIFFICULTY_LABELS[rules.aiDifficulty]}</span>
            </div>
          </div>

          {/* 中部：精致小头像「当前出战角色铭牌」（点击直达雀士档案） */}
          <button
            type="button"
            className="ba-lobby-char-strip"
            onClick={() => {
              unlockAudio();
              playUiClick();
              setScreen('characters');
            }}
          >
            <div className="ba-lobby-char-avatar">
              <CharacterPortrait
                character={activeChar}
                customUrl={customPortraits[activeChar.id]}
                variant="avatar"
              />
            </div>
            <div className="ba-lobby-char-info">
              <div className="ba-lobby-char-top">
                <span className="ba-school-chip">{activeChar.school}</span>
                <strong>{activeChar.name}</strong>
                <span className="ba-lobby-skill-chips">
                  {activeChar.abilities.map((ab) => (
                    <em key={ab.id}>【{ab.name}】</em>
                  ))}
                </span>
              </div>
              <p>{activeChar.quote}</p>
            </div>
            <span className="ba-lobby-char-switch">切换角色 →</span>
          </button>

          {/* 底部：斜切动感主按钮 + 3 个功能入口 */}
          <div className="ba-menu-stack is-centered">
            <button
              type="button"
              className="ba-menu-primary"
              onClick={handleStartMatch}
            >
              <div className="ba-menu-label">
                <span className="ba-menu-en">MATCH START</span>
                <strong>开始 AI 对局</strong>
              </div>
              <Play size={28} />
            </button>

            <div className="ba-menu-row ba-menu-row-3">
              <button
                type="button"
                className="ba-menu-tile"
                onClick={() => {
                  unlockAudio();
                  playUiClick();
                  setScreen('multiplayer');
                }}
              >
                <Wifi size={22} />
                <strong>好友联机</strong>
                <span>开房 / 房号同桌对战</span>
              </button>

              <button
                type="button"
                className="ba-menu-tile"
                onClick={() => {
                  unlockAudio();
                  playUiClick();
                  setScreen('characters');
                }}
              >
                <Users size={22} />
                <strong>雀士档案</strong>
                <span>15 位角色 / 导入立绘</span>
              </button>

              <button
                type="button"
                className="ba-menu-tile"
                onClick={() => {
                  unlockAudio();
                  playUiClick();
                  setScreen('rules');
                }}
              >
                <SlidersHorizontal size={22} />
                <strong>友人场规则</strong>
                <span>局数 / 赤宝 / AI 设定</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {screen === 'characters' && (
        <CharacterSelectPanel
          selectedId={selectedChar}
          aiOpponents={aiOpponents}
          rules={rules}
          customPortraits={customPortraits}
          onUploadPortrait={handleUploadPortrait}
          onSelect={handleSelectChar}
          onChangeAiOpponents={setAiOpponents}
          onBack={() => setScreen('lobby')}
          onStartMatch={handleStartMatch}
        />
      )}

      {screen === 'multiplayer' && (
        <MultiplayerLobbyPanel
          connected={wsConnected}
          slowConnect={wsSlowConnect}
          initialJoinCode={initialInviteCode}
          clientId={mpClientId}
          room={mpRoom}
          errorText={mpError}
          nickname={mpNickname}
          selectedChar={selectedChar}
          rules={rules}
          customPortraits={customPortraits}
          onChangeNickname={handleChangeNickname}
          onCreateRoom={() => {
            unlockAudio();
            playUiClick();
            sendWs({
              type: 'create_room',
              nickname: mpNickname,
              characterId: selectedChar,
              rules,
              reconnectToken: reconnectTokenRef.current,
            });
          }}
          onJoinRoom={(code) => {
            unlockAudio();
            playUiClick();
            sendWs({
              type: 'join_room',
              roomCode: code,
              nickname: mpNickname,
              characterId: selectedChar,
              reconnectToken: reconnectTokenRef.current,
            });
          }}
          onUpdateRules={(nextRules) => {
            setRules(nextRules);
            sendWs({ type: 'update_rules', rules: nextRules });
          }}
          onUpdateCharacter={(charId) => {
            handleSelectChar(charId);
            sendWs({ type: 'update_member', characterId: charId });
          }}
          onStartMatch={() => {
            unlockAudio();
            playUiClick();
            sendWs({ type: 'start_match' });
          }}
          onLeaveRoom={() => {
            clearReconnectState();
            sendWs({ type: 'leave_room' });
            setMpRoom(null);
          }}
          onBack={() => {
            if (window.location.search.includes('room=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
            setScreen('lobby');
          }}
        />
      )}

      {screen === 'rules' && (
        <RuleSettingsPanel
          rules={rules}
          onChange={setRules}
          onBack={() => setScreen('lobby')}
        />
      )}
      </div>
    </div>
  );
}

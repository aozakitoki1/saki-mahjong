import { useState } from 'react';
import { Play, SlidersHorizontal, Users } from 'lucide-react';
import {
  buildMatchSeats,
  CHARACTER_MAP,
  type AiOpponentSlot,
} from '../engine/characters';
import { DEFAULT_ROOM_RULES, MATCH_LENGTH_LABELS } from '../engine/rules';
import type { CharacterId, RoomRules, SeatedPlayer } from '../engine/types';
import { CharacterPortrait } from './components/CharacterPortrait';
import { CharacterSelectPanel } from './components/CharacterSelectPanel';
import { MatchPreviewTable } from './components/MatchPreviewTable';
import { RuleSettingsPanel } from './components/RuleSettingsPanel';
import { playUiClick, unlockAudio } from './sound';

type Screen = 'lobby' | 'rules' | 'characters' | 'table';

export default function App() {
  const [screen, setScreen] = useState<Screen>('lobby');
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

  if (screen === 'table') {
    return (
      <MatchPreviewTable
        rules={rules}
        seats={seats}
        customPortraits={customPortraits}
        onRerollAi={handleStartMatch}
        onChangeCharacter={() => setScreen('characters')}
        onEditRules={() => setScreen('rules')}
        onExitToLobby={() => setScreen('lobby')}
      />
    );
  }

  return (
    <div className="ba-shell">
      {screen === 'lobby' && (
        <main className="ba-lobby">
          {/* 左侧：碧蓝档案风格大厅立绘主角区 */}
          <div className="ba-lobby-hero">
            <CharacterPortrait
              character={activeChar}
              customUrl={customPortraits[activeChar.id]}
              variant="hero"
            />
            <div className="ba-lobby-hero-plate">
              <span className="ba-school-chip">{activeChar.school}</span>
              <h2>{activeChar.name}</h2>
              <p>{activeChar.quote}</p>
            </div>
          </div>

          {/* 右侧：极简明亮导航（只保留 3 个核心入口，不堆按钮） */}
          <div className="ba-lobby-menu">
            <div className="ba-lobby-brand">
              <span className="ba-tag-en">SAKI · SUPERPOWER RIICHI MAHJONG</span>
              <h1>天才麻将少女</h1>
              <p className="ba-lobby-status">
                当前规则：{MATCH_LENGTH_LABELS[rules.matchLength]} · {rules.startingPoints} 点起步 ·{' '}
                {rules.enableSuperpowers ? '超能力开启' : '纯日麻模式'}
              </p>
            </div>

            <div className="ba-menu-stack">
              <button
                type="button"
                className="ba-menu-primary"
                onClick={handleStartMatch}
              >
                <div className="ba-menu-label">
                  <span className="ba-menu-en">MATCH START</span>
                  <strong>开始 AI 对局</strong>
                </div>
                <Play size={26} />
              </button>

              <div className="ba-menu-row">
                <button
                  type="button"
                  className="ba-menu-tile"
                  onClick={() => setScreen('characters')}
                >
                  <Users size={22} />
                  <strong>雀士档案</strong>
                  <span>切换出战角色 / 导入立绘</span>
                </button>

                <button
                  type="button"
                  className="ba-menu-tile"
                  onClick={() => setScreen('rules')}
                >
                  <SlidersHorizontal size={22} />
                  <strong>友人场规则</strong>
                  <span>局数 / 赤宝 / AI 设定</span>
                </button>
              </div>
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

      {screen === 'rules' && (
        <RuleSettingsPanel
          rules={rules}
          onChange={setRules}
          onBack={() => setScreen('lobby')}
        />
      )}
    </div>
  );
}

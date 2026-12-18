import { useRef } from 'react';
import { ArrowLeft, ImagePlus, Play, Zap } from 'lucide-react';
import { CHARACTERS, CHARACTER_MAP } from '../../engine/characters';
import type { CharacterId, RoomRules } from '../../engine/types';
import { CharacterPortrait } from './CharacterPortrait';

interface CharacterSelectPanelProps {
  selectedId: CharacterId;
  rules: RoomRules;
  customPortraits: Partial<Record<CharacterId, string>>;
  onUploadPortrait: (id: CharacterId, url: string) => void;
  onSelect: (id: CharacterId) => void;
  onBack: () => void;
  onStartMatch: () => void;
}

export function CharacterSelectPanel({
  selectedId,
  rules,
  customPortraits,
  onUploadPortrait,
  onSelect,
  onBack,
  onStartMatch,
}: CharacterSelectPanelProps) {
  const activeChar = CHARACTER_MAP[selectedId];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    onUploadPortrait(selectedId, objectUrl);
    e.target.value = '';
  };

  return (
    <section className="ba-subpage">
      <header className="ba-subpage-bar">
        <button type="button" className="ba-back-btn" onClick={onBack}>
          <ArrowLeft size={18} /> 返回大厅
        </button>
        <div className="ba-subpage-title">
          <span className="ba-tag-en">STUDENTS · 雀士档案</span>
          <h2>选择出战角色</h2>
        </div>
        <button
          type="button"
          className="ba-text-action"
          onClick={() => fileInputRef.current?.click()}
          title="仅本地预览，不会进入 Git"
        >
          <ImagePlus size={16} /> 预览本地立绘
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/webp,image/jpeg"
          hidden
          onChange={handleFileChange}
        />
      </header>

      <div className="ba-roster-stage">
        {/* 左侧：大幅明亮立绘展示 */}
        <div className="ba-hero-portrait-card">
          <CharacterPortrait
            character={activeChar}
            customUrl={customPortraits[activeChar.id]}
            variant="hero"
          />
          <div className="ba-hero-overlay-info">
            <span className="ba-school-chip">{activeChar.school}</span>
            <h3 className="ba-hero-title-name">{activeChar.name}</h3>
            <p className="ba-hero-quote">{activeChar.quote}</p>
          </div>
        </div>

        {/* 右侧：技能卡片 + 6 人紧凑切换列表 */}
        <div className="ba-roster-right">
          <div className="ba-ability-panel">
            <div className="ba-ability-header">
              <Zap size={16} />
              <span>专属超能力</span>
              {!rules.enableSuperpowers && <small>（当前房间已关闭超能力）</small>}
            </div>

            <div className="ba-ability-list">
              {activeChar.abilities.map((ab) => (
                <div key={ab.id} className="ba-ability-item">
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

          <div className="ba-student-grid" role="radiogroup" aria-label="出战角色选择">
            {CHARACTERS.map((char) => {
              const isSelected = char.id === selectedId;
              return (
                <button
                  key={char.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`ba-student-card ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => onSelect(char.id)}
                >
                  <div className="ba-student-thumb">
                    <CharacterPortrait
                      character={char}
                      customUrl={customPortraits[char.id]}
                      variant="card"
                    />
                  </div>
                  <div className="ba-student-meta">
                    <strong>{char.name}</strong>
                    <span>{char.school}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="ba-roster-footer">
            <button type="button" className="ba-primary-skew-btn" onClick={onStartMatch}>
              <Play size={18} /> 选定「{activeChar.name}」开始对局
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

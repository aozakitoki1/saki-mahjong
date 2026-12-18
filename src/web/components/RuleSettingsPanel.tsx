import { useState } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import type { RoomRules } from '../../engine/types';
import {
  AI_DIFFICULTY_LABELS,
  DEFAULT_ROOM_RULES,
  MATCH_LENGTH_LABELS,
  RULE_PRESETS,
  THINKING_TIME_LABELS,
} from '../../engine/rules';

interface RuleSettingsPanelProps {
  rules: RoomRules;
  onChange: (next: RoomRules) => void;
  onBack: () => void;
}

type RuleTab = 'basic' | 'advanced';

function Segmented<T extends string | number>({
  label,
  hint,
  value,
  options,
  onSelect,
}: {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; label: string }[];
  onSelect: (val: T) => void;
}) {
  return (
    <div className="ba-setting-row">
      <div className="ba-setting-text">
        <span className="ba-setting-label">{label}</span>
        {hint && <span className="ba-setting-hint">{hint}</span>}
      </div>
      <div className="ba-seg" role="radiogroup" aria-label={label}>
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={opt.value === value}
            className={`ba-seg-btn ${opt.value === value ? 'is-active' : ''}`}
            onClick={() => onSelect(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="ba-setting-row">
      <div className="ba-setting-text">
        <span className="ba-setting-label">{label}</span>
        <span className="ba-setting-hint">{hint}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`ba-switch ${checked ? 'is-on' : ''}`}
        onClick={() => onToggle(!checked)}
      >
        <span className="ba-switch-knob" />
      </button>
    </div>
  );
}

export function RuleSettingsPanel({ rules, onChange, onBack }: RuleSettingsPanelProps) {
  const [tab, setTab] = useState<RuleTab>('basic');

  const update = <K extends keyof RoomRules>(key: K, val: RoomRules[K]) => {
    onChange({ ...rules, [key]: val });
  };

  return (
    <section className="ba-subpage">
      <header className="ba-subpage-bar">
        <button type="button" className="ba-back-btn" onClick={onBack}>
          <ArrowLeft size={18} /> 返回大厅
        </button>
        <div className="ba-subpage-title">
          <span className="ba-tag-en">ROOM RULES</span>
          <h2>友人场规则设置</h2>
        </div>
        <button
          type="button"
          className="ba-text-action"
          onClick={() => onChange({ ...DEFAULT_ROOM_RULES })}
        >
          <RotateCcw size={15} /> 重置默认
        </button>
      </header>

      <div className="ba-rules-container">
        {/* 快捷预设条 */}
        <div className="ba-preset-strip">
          {RULE_PRESETS.map((preset) => {
            const matched = JSON.stringify(preset.rules) === JSON.stringify(rules);
            return (
              <button
                key={preset.id}
                type="button"
                className={`ba-preset-btn ${matched ? 'is-active' : ''}`}
                onClick={() => onChange({ ...preset.rules })}
              >
                <strong>{preset.label}</strong>
                <span>{preset.description}</span>
              </button>
            );
          })}
        </div>

        {/* 两个清爽分页，避免满屏堆满开关 */}
        <div className="ba-tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'basic'}
            className={`ba-tab-btn ${tab === 'basic' ? 'is-active' : ''}`}
            onClick={() => setTab('basic')}
          >
            基础对局规则
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'advanced'}
            className={`ba-tab-btn ${tab === 'advanced' ? 'is-active' : ''}`}
            onClick={() => setTab('advanced')}
          >
            超能力与 AI 设定
          </button>
        </div>

        <div className="ba-rules-card">
          {tab === 'basic' ? (
            <>
              <Segmented
                label="对局长度"
                hint="一局战适合快速测试技能效果"
                value={rules.matchLength}
                options={(['one_hand', 'east', 'hanchan'] as const).map((v) => ({
                  value: v,
                  label: MATCH_LENGTH_LABELS[v],
                }))}
                onSelect={(v) => update('matchLength', v)}
              />
              <Segmented
                label="起始点数"
                value={rules.startingPoints}
                options={[
                  { value: 20000 as const, label: '20000' },
                  { value: 25000 as const, label: '25000' },
                  { value: 30000 as const, label: '30000' },
                ]}
                onSelect={(v) => update('startingPoints', v)}
              />
              <Segmented
                label="返点（一位必要点）"
                value={rules.returnPoints}
                options={[
                  { value: 25000 as const, label: '25000' },
                  { value: 30000 as const, label: '30000' },
                  { value: 35000 as const, label: '35000' },
                ]}
                onSelect={(v) => update('returnPoints', v)}
              />
              <Toggle
                label="食断（喰いタン）"
                hint="副露后依然允许成立断幺九"
                checked={rules.openTanyao}
                onToggle={(v) => update('openTanyao', v)}
              />
              <Toggle
                label="赤宝牌（3 枚）"
                hint="5万 / 5筒 / 5索各加入 1 枚赤宝牌"
                checked={rules.redDora}
                onToggle={(v) => update('redDora', v)}
              />
              <Toggle
                label="击飞结束（箱下）"
                hint="任一角色点数小于 0 时立刻结束对局"
                checked={rules.bustEndsGame}
                onToggle={(v) => update('bustEndsGame', v)}
              />
              <Toggle
                label="西入延长"
                hint="南 4 局结束无人达到返点时进入西场"
                checked={rules.westRoundExtension}
                onToggle={(v) => update('westRoundExtension', v)}
              />
            </>
          ) : (
            <>
              <Toggle
                label="超能力模式"
                hint="开启 6 位首发角色的专属异能与演出"
                checked={rules.enableSuperpowers}
                onToggle={(v) => update('enableSuperpowers', v)}
              />
              <Toggle
                label="允许 AI 角色重复"
                hint="关闭时 3 位 AI 将从其余角色中不重复随机抽取"
                checked={rules.allowDuplicateAiCharacters}
                onToggle={(v) => update('allowDuplicateAiCharacters', v)}
              />
              <Segmented
                label="AI 思考难度"
                value={rules.aiDifficulty}
                options={(['easy', 'normal', 'hard'] as const).map((v) => ({
                  value: v,
                  label: AI_DIFFICULTY_LABELS[v],
                }))}
                onSelect={(v) => update('aiDifficulty', v)}
              />
              <Segmented
                label="单步思考时间"
                value={rules.thinkingTime}
                options={(['unlimited', '5_20', '3_5'] as const).map((v) => ({
                  value: v,
                  label: THINKING_TIME_LABELS[v],
                }))}
                onSelect={(v) => update('thinkingTime', v)}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

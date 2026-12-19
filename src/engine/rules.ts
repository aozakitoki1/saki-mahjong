import type { RoomRules } from './types';

export const DEFAULT_ROOM_RULES: RoomRules = {
  matchLength: 'east',
  startingPoints: 25000,
  returnPoints: 30000,
  openTanyao: true,
  redDora: true,
  bustEndsGame: true,
  westRoundExtension: false,
  thinkingTime: 'unlimited',
  enableSuperpowers: true,
  allowDuplicateAiCharacters: false,
  aiDifficulty: 'master',
};

export interface RulePreset {
  id: string;
  label: string;
  description: string;
  rules: RoomRules;
}

export const RULE_PRESETS: RulePreset[] = [
  {
    id: 'standard_east',
    label: '标准超能力东风战',
    description: '25000起点 · 食断有 · 赤宝3 · 击飞开',
    rules: { ...DEFAULT_ROOM_RULES },
  },
  {
    id: 'hanchan_battle',
    label: '半庄魔物激斗',
    description: '半庄全战 · 东/南场能力尽情发挥',
    rules: {
      ...DEFAULT_ROOM_RULES,
      matchLength: 'hanchan',
      westRoundExtension: true,
    },
  },
  {
    id: 'quick_one_hand',
    label: '快速一局测试',
    description: '一局定胜负 · 快速试玩角色能力',
    rules: {
      ...DEFAULT_ROOM_RULES,
      matchLength: 'one_hand',
    },
  },
  {
    id: 'pure_riichi',
    label: '纯正立直麻将',
    description: '关闭所有超能力 · 经典雀魂友人场体验',
    rules: {
      ...DEFAULT_ROOM_RULES,
      enableSuperpowers: false,
    },
  },
];

export const MATCH_LENGTH_LABELS: Record<RoomRules['matchLength'], string> = {
  one_hand: '一局战',
  east: '东风战',
  hanchan: '半庄战',
};

export const THINKING_TIME_LABELS: Record<RoomRules['thinkingTime'], string> = {
  unlimited: '不限时',
  '5_20': '5+20 秒',
  '3_5': '3+5 秒',
};

export const AI_DIFFICULTY_LABELS: Record<RoomRules['aiDifficulty'], string> = {
  easy: '休闲',
  normal: '标准',
  hard: '进阶',
  master: '雀圣',
};

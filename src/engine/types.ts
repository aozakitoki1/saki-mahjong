export type MatchLength = 'one_hand' | 'east' | 'hanchan';
export type ThinkingTime = 'unlimited' | '5_20' | '3_5';
export type AiDifficulty = 'easy' | 'normal' | 'hard';
export type SeatWind = 'east' | 'south' | 'west' | 'north';
export type MeldType = 'chi' | 'pon' | 'daiminkan' | 'ankan' | 'kakan';

export type CharacterId =
  | 'saki'
  | 'yuuki'
  | 'nodoka'
  | 'koromo'
  | 'hisa'
  | 'touka'
  | 'momoko'
  | 'mihoko'
  | 'kuro'
  | 'shizuno'
  | 'toki'
  | 'ryuuka'
  | 'kei'
  | 'komaki'
  | 'maho';

export type AbilityTriggerType = 'passive' | 'active' | 'conditional_form';

export interface RoomRules {
  matchLength: MatchLength;
  startingPoints: 20000 | 25000 | 30000;
  returnPoints: 25000 | 30000 | 35000;
  openTanyao: boolean;
  redDora: boolean;
  bustEndsGame: boolean;
  westRoundExtension: boolean;
  thinkingTime: ThinkingTime;
  enableSuperpowers: boolean;
  allowDuplicateAiCharacters: boolean;
  aiDifficulty: AiDifficulty;
}

export interface CharacterAbilitySpec {
  id: string;
  name: string;
  triggerType: AbilityTriggerType;
  badgeText: string;
  summary: string;
  ruleDetail: string;
}

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  rubyName: string;
  school: string;
  title: string;
  archetype: string;
  quote: string;
  accentColor: string;
  accentGlow: string;
  badgeBg: string;
  abilities: CharacterAbilitySpec[];
}

export interface SeatedPlayer {
  seatWind: SeatWind;
  isHuman: boolean;
  displayName: string;
  character: CharacterProfile;
  points: number;
}

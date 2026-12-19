import type { MatchState } from './gameLoop';
import type { CharacterId, RoomRules } from './types';

export interface RoomMember {
  clientId: string;
  nickname: string;
  characterId: CharacterId;
  ready: boolean;
  connected: boolean;
  seatIndex: number | null;
}

export interface RoomSnapshot {
  roomCode: string;
  hostClientId: string;
  rules: RoomRules;
  status: 'waiting' | 'playing';
  members: RoomMember[];
}

export interface AiPullingBroadcast {
  seatIndex: number;
  handIndex: number;
  tsumogiri: boolean;
}

export type GameActionPayload =
  | { kind: 'discard'; tileId: string; declareRiichi?: boolean; autoSort?: boolean }
  | { kind: 'tsumo' }
  | { kind: 'ron' }
  | { kind: 'chi'; chiOptionId: string }
  | { kind: 'pon' }
  | { kind: 'daiminkan' }
  | { kind: 'self_kan'; optionId: string }
  | { kind: 'kyuushu' }
  | { kind: 'toki_rewrite' }
  | { kind: 'skip_call' }
  | { kind: 'next_round' }
  | { kind: 'rematch' };

export const MATCH_EMOTES = [
  { id: 'nice', emoji: '✨', label: '好牌！' },
  { id: 'rinshan', emoji: '🌸', label: '岭上开花！' },
  { id: 'mercy', emoji: '🙏', label: '手下留情' },
  { id: 'calm', emoji: '☕', label: '稳住别慌' },
  { id: 'riichi', emoji: '⚡', label: '注意立直' },
  { id: 'gg', emoji: '🎉', label: '承让了！' },
] as const;

export type MatchEmoteId = (typeof MATCH_EMOTES)[number]['id'];

export interface ActiveEmoteBubble {
  seatIndex: number;
  emoteId: string;
  label: string;
  emoji: string;
  ts: number;
}

export type ClientMessage =
  | {
      type: 'create_room';
      nickname: string;
      characterId: CharacterId;
      rules: RoomRules;
      reconnectToken?: string;
    }
  | {
      type: 'join_room';
      roomCode: string;
      nickname: string;
      characterId: CharacterId;
      reconnectToken?: string;
    }
  | {
      type: 'rejoin_room';
      roomCode: string;
      reconnectToken: string;
    }
  | {
      type: 'send_emote';
      emoteId: string;
    }
  | {
      type: 'update_member';
      nickname?: string;
      characterId?: CharacterId;
      ready?: boolean;
    }
  | {
      type: 'update_rules';
      rules: RoomRules;
    }
  | {
      type: 'start_match';
    }
  | {
      type: 'leave_room';
    }
  | {
      type: 'game_action';
      action: GameActionPayload;
    };

export type ServerMessage =
  | {
      type: 'welcome';
      clientId: string;
    }
  | {
      type: 'room_state';
      room: RoomSnapshot | null;
    }
  | {
      type: 'match_state';
      match: MatchState;
      viewerSeatIndex: number;
      aiPulling: AiPullingBroadcast | null;
    }
  | {
      type: 'emote';
      seatIndex: number;
      emoteId: string;
      label: string;
      emoji: string;
      ts: number;
    }
  | {
      type: 'error';
      message: string;
    };

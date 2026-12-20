import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { WebSocketServer, WebSocket } from 'ws';
import { buildMultiplayerSeats, CHARACTER_MAP } from '../src/engine/characters';
import {
  activateTokiFutureRewrite,
  advanceToNextRound,
  createNewMatch,
  decideAiAction,
  declareKyuushuKyuuhai,
  declareTsumo,
  drawForNextSeat,
  drawRinshanForSeat,
  executeChi,
  executeDaiminkan,
  executePon,
  executeSelfKan,
  performDiscard,
  resolveAiCallsOnOffer,
  settleRonWinners,
  type MatchState,
} from '../src/engine/gameLoop';
import {
  MATCH_EMOTES,
  type AiPullingBroadcast,
  type ClientMessage,
  type GameActionPayload,
  type RoomMember,
  type RoomSnapshot,
  type ServerMessage,
} from '../src/engine/multiplayerTypes';
import { DEFAULT_ROOM_RULES } from '../src/engine/rules';
import type { CharacterId, RoomRules } from '../src/engine/types';

const PORT = Number(process.env.PORT ?? 8787);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(SERVER_DIR, '../dist');
const SERVER_START_TIME = Date.now();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  isAlive: boolean;
}

type HumanCallChoice =
  | { type: 'ron' }
  | { type: 'pon' }
  | { type: 'daiminkan' }
  | { type: 'chi'; chiOptionId: string }
  | { type: 'skip' };

interface ActiveRoom {
  roomCode: string;
  hostClientId: string;
  rules: RoomRules;
  status: 'waiting' | 'playing';
  members: RoomMember[];
  /** 断线重连令牌表（clientId -> token），不对外广播 */
  reconnectTokens: Map<string, string>;
  /** 快捷表情发送冷却（clientId -> lastTs） */
  emoteCooldowns: Map<string, number>;
  /** 全员短暂断线时保留房间的清理定时器（方便刷新页面秒回原座位） */
  expireTimer: NodeJS.Timeout | null;
  match: MatchState | null;
  aiPulling: AiPullingBroadcast | null;
  /** 本次鸣牌窗口内各真人玩家的响应缓存（支持 2~4 名真人同时抉择与一炮多响） */
  callOfferKey: string | null;
  callResponses: Map<number, HumanCallChoice>;
  thinkTimer: NodeJS.Timeout | null;
  commitTimer: NodeJS.Timeout | null;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, ActiveRoom>();

let clientSeq = 1;

function makeClientId(): string {
  return `p_${Date.now().toString(36)}_${clientSeq++}`;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `S${Date.now().toString().slice(-5)}`;
}

function sendMsg(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendError(ws: WebSocket, message: string): void {
  sendMsg(ws, { type: 'error', message });
}

function toRoomSnapshot(room: ActiveRoom): RoomSnapshot {
  return {
    roomCode: room.roomCode,
    hostClientId: room.hostClientId,
    rules: room.rules,
    status: room.status,
    members: room.members.map((m) => ({ ...m })),
  };
}

function broadcastRoomState(room: ActiveRoom): void {
  const snap = toRoomSnapshot(room);
  for (const member of room.members) {
    const cli = clients.get(member.clientId);
    if (cli) {
      sendMsg(cli.ws, { type: 'room_state', room: snap });
    }
  }
}

function broadcastEmote(
  room: ActiveRoom,
  seatIndex: number,
  emoteId: string,
  label: string,
  emoji: string,
): void {
  const ts = Date.now();
  for (const member of room.members) {
    if (!member.connected) continue;
    const cli = clients.get(member.clientId);
    if (cli) {
      sendMsg(cli.ws, {
        type: 'emote',
        seatIndex,
        emoteId,
        label,
        emoji,
        ts,
      });
    }
  }
}

function broadcastMatchState(room: ActiveRoom): void {
  if (!room.match) return;
  for (const member of room.members) {
    if (!member.connected || member.seatIndex === null) continue;
    const cli = clients.get(member.clientId);
    if (cli) {
      sendMsg(cli.ws, {
        type: 'match_state',
        match: room.match,
        viewerSeatIndex: member.seatIndex,
        aiPulling: room.aiPulling,
      });
    }
  }
}

function clearRoomTimers(room: ActiveRoom): void {
  if (room.thinkTimer) {
    clearTimeout(room.thinkTimer);
    room.thinkTimer = null;
  }
  if (room.commitTimer) {
    clearTimeout(room.commitTimer);
    room.commitTimer = null;
  }
  room.aiPulling = null;
}

function clearRoomExpireTimer(room: ActiveRoom): void {
  if (room.expireTimer) {
    clearTimeout(room.expireTimer);
    room.expireTimer = null;
  }
}

function resetCallBufferIfOfferChanged(room: ActiveRoom): void {
  const offer = room.match?.phase === 'awaiting_call' ? room.match.pendingCallOffer : null;
  const nextKey = offer ? `${offer.fromSeatIndex}-${offer.tile.id}-${offer.isChankan}` : null;
  if (nextKey !== room.callOfferKey) {
    room.callOfferKey = nextKey;
    room.callResponses.clear();
  }
}

function commitMatchUpdate(room: ActiveRoom, nextMatch: MatchState): void {
  clearRoomTimers(room);
  room.match = nextMatch;
  resetCallBufferIfOfferChanged(room);
  broadcastMatchState(room);
  scheduleServerAiTurn(room);
}

/** 解决所有真人已表态后的鸣牌 / 荣和窗口（严格遵守：一炮多响 > 碰/大明杠 > 吃 > 摸牌） */
function resolvePendingCallWindow(room: ActiveRoom): void {
  const match = room.match;
  if (!match || match.phase !== 'awaiting_call' || !match.pendingCallOffer) return;
  const offer = match.pendingCallOffer;

  // 若有真人玩家跳过荣和，先把振听状态落盘
  const nextPlayers = [...match.players] as MatchState['players'];
  let furitenUpdated = false;
  for (const opt of offer.options) {
    const choice = room.callResponses.get(opt.seatIndex);
    if (choice && choice.type !== 'ron' && opt.canRon) {
      const target = nextPlayers[opt.seatIndex];
      nextPlayers[opt.seatIndex] = {
        ...target,
        tempFuriten: true,
        riichiFuriten: target.isRiichi ? true : target.riichiFuriten,
      };
      furitenUpdated = true;
    }
  }
  const workingMatch: MatchState = furitenUpdated
    ? { ...match, players: nextPlayers }
    : match;

  // 1. 最高优先级：荣和（真人选荣和 + AI 凡可荣和均一起结算一炮多响）
  const ronWinners: number[] = [];
  for (const opt of offer.options) {
    const pl = workingMatch.players[opt.seatIndex];
    if (!opt.canRon) continue;
    if (pl.isHuman) {
      if (room.callResponses.get(opt.seatIndex)?.type === 'ron') {
        ronWinners.push(opt.seatIndex);
      }
    } else {
      ronWinners.push(opt.seatIndex);
    }
  }
  if (ronWinners.length > 0) {
    commitMatchUpdate(room, settleRonWinners(workingMatch, ronWinners));
    return;
  }

  // 2. 次优先级：真人碰 / 大明杠
  if (!offer.isChankan) {
    for (const opt of offer.options) {
      const choice = room.callResponses.get(opt.seatIndex);
      if (choice?.type === 'daiminkan' && opt.canDaiminkan) {
        commitMatchUpdate(room, executeDaiminkan(workingMatch, opt.seatIndex));
        return;
      }
      if (choice?.type === 'pon' && opt.canPon) {
        commitMatchUpdate(room, executePon(workingMatch, opt.seatIndex));
        return;
      }
    }

    // 3. 真人吃牌（若无 AI 要碰/大明杠，则执行真人吃；先让 AI 判断是否碰/杠）
    const aiOnlyOpts = offer.options.filter((o) => !workingMatch.players[o.seatIndex].isHuman);
    const humanChiEntry = offer.options.find(
      (o) => room.callResponses.get(o.seatIndex)?.type === 'chi',
    );
    if (humanChiEntry) {
      const chiChoice = room.callResponses.get(humanChiEntry.seatIndex) as {
        type: 'chi';
        chiOptionId: string;
      };
      // 如果有 AI 能碰/大明杠且想碰/杠，碰/杠优先级高于吃
      if (aiOnlyOpts.some((o) => o.canPon || o.canDaiminkan)) {
        const aiTried = resolveAiCallsOnOffer({
          ...workingMatch,
          pendingCallOffer: {
            ...offer,
            options: aiOnlyOpts.map((o) => ({ ...o, chiOptions: [] })),
          },
        });
        // 若 AI 真的执行了碰/杠（lastAnnouncement 变化或已进入 awaiting_discard 且非下家摸牌），直接采用
        if (
          aiTried.phase === 'awaiting_discard' &&
          aiTried.players[aiTried.currentTurn].melds.length >
            workingMatch.players[aiTried.currentTurn].melds.length
        ) {
          commitMatchUpdate(room, aiTried);
          return;
        }
      }
      commitMatchUpdate(room, executeChi(workingMatch, humanChiEntry.seatIndex, chiChoice.chiOptionId));
      return;
    }

    // 4. 所有真人都跳过了 -> 交给剩余 AI 决策（吃/碰/杠或进入下一巡摸牌）
    if (aiOnlyOpts.length > 0) {
      commitMatchUpdate(
        room,
        resolveAiCallsOnOffer({
          ...workingMatch,
          pendingCallOffer: { ...offer, options: aiOnlyOpts },
        }),
      );
      return;
    }
  }

  // 5. 全员跳过（包含加杠抢杠被跳过）
  if (offer.pendingKakanSeat !== null) {
    commitMatchUpdate(
      room,
      drawRinshanForSeat({ ...workingMatch, pendingCallOffer: null }, offer.pendingKakanSeat),
    );
    return;
  }
  commitMatchUpdate(
    room,
    drawForNextSeat(
      { ...workingMatch, pendingCallOffer: null },
      (offer.fromSeatIndex + 1) % 4,
    ),
  );
}

function scheduleServerAiTurn(room: ActiveRoom): void {
  clearRoomTimers(room);
  const match = room.match;
  if (!match || match.phase === 'round_over' || match.phase === 'match_over') return;

  // 1. 鸣牌询问阶段：若没有任何在线真人位于 options 中，延迟 460ms 由 AI 自动决策
  if (match.phase === 'awaiting_call' && match.pendingCallOffer) {
    const pendingHumans = match.pendingCallOffer.options.filter(
      (o) => match.players[o.seatIndex].isHuman && !room.callResponses.has(o.seatIndex),
    );
    if (pendingHumans.length === 0) {
      room.thinkTimer = setTimeout(() => {
        resolvePendingCallWindow(room);
      }, 420);
    }
    return;
  }

  // 2. 出牌阶段：若当前行动者是 AI（或已掉线由 AI 托管的座位）
  if (match.phase === 'awaiting_discard') {
    const actor = match.players[match.currentTurn];
    if (actor.isHuman) return;

    room.thinkTimer = setTimeout(() => {
      if (!room.match || room.match.phase !== 'awaiting_discard') return;
      const decision = decideAiAction(room.match);
      if (decision.type === 'tsumo') {
        commitMatchUpdate(room, declareTsumo(room.match, decision.seatIndex));
        return;
      }
      if (decision.type === 'self_kan') {
        commitMatchUpdate(room, executeSelfKan(room.match, decision.seatIndex, decision.optionId));
        return;
      }
      if (decision.type === 'toki_rewrite') {
        commitMatchUpdate(room, activateTokiFutureRewrite(room.match, decision.seatIndex));
        return;
      }
      if (decision.type === 'discard') {
        room.aiPulling = {
          seatIndex: decision.seatIndex,
          handIndex: decision.handIndex,
          tsumogiri: decision.tsumogiri,
        };
        broadcastMatchState(room);

        room.commitTimer = setTimeout(() => {
          if (!room.match) return;
          const next = performDiscard(room.match, decision.seatIndex, decision.tileId, {
            declareRiichi: decision.declareRiichi,
          });
          commitMatchUpdate(room, next);
        }, 500);
      }
    }, 720);
  }
}

function startRoomMatch(room: ActiveRoom): void {
  clearRoomTimers(room);
  const activeHumans = room.members.filter((m) => m.connected);
  if (activeHumans.length === 0) return;

  const { seats, seatByClientId } = buildMultiplayerSeats(
    activeHumans.map((m) => ({
      clientId: m.clientId,
      displayName: m.nickname,
      characterId: m.characterId,
    })),
    room.rules.startingPoints,
    room.rules.allowDuplicateAiCharacters,
  );

  for (const m of room.members) {
    m.seatIndex = seatByClientId[m.clientId] ?? null;
  }

  room.status = 'playing';
  room.match = createNewMatch(seats, room.rules);
  room.callOfferKey = null;
  room.callResponses.clear();

  broadcastRoomState(room);
  broadcastMatchState(room);
  scheduleServerAiTurn(room);
}

function handleGameAction(client: ConnectedClient, action: GameActionPayload): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  if (!room || !room.match) return;

  const member = room.members.find((m) => m.clientId === client.id);
  if (!member || member.seatIndex === null) return;
  const seatIdx = member.seatIndex;
  const match = room.match;

  if (action.kind === 'next_round') {
    if (match.phase === 'round_over') {
      commitMatchUpdate(room, advanceToNextRound(match));
    }
    return;
  }

  if (action.kind === 'rematch') {
    if (room.hostClientId !== client.id) {
      sendError(client.ws, '仅房主可以开启新一局联机对局');
      return;
    }
    startRoomMatch(room);
    return;
  }

  // 出牌阶段动作（仅当前行动座位合法）
  if (match.phase === 'awaiting_discard') {
    if (match.currentTurn !== seatIdx) return;

    if (action.kind === 'discard') {
      const next = performDiscard(match, seatIdx, action.tileId, {
        declareRiichi: action.declareRiichi,
        autoSort: action.autoSort ?? true,
      });
      if (next !== match) commitMatchUpdate(room, next);
      return;
    }
    if (action.kind === 'tsumo') {
      const next = declareTsumo(match, seatIdx);
      if (next !== match) commitMatchUpdate(room, next);
      return;
    }
    if (action.kind === 'self_kan') {
      const next = executeSelfKan(match, seatIdx, action.optionId);
      if (next !== match) commitMatchUpdate(room, next);
      return;
    }
    if (action.kind === 'kyuushu') {
      const next = declareKyuushuKyuuhai(match, seatIdx);
      if (next !== match) commitMatchUpdate(room, next);
      return;
    }
    if (action.kind === 'toki_rewrite') {
      const next = activateTokiFutureRewrite(match, seatIdx);
      if (next !== match) commitMatchUpdate(room, next);
      return;
    }
    return;
  }

  // 鸣牌 / 荣和响应阶段（支持多名真人同时操作）
  if (match.phase === 'awaiting_call' && match.pendingCallOffer) {
    const seatOpt = match.pendingCallOffer.options.find((o) => o.seatIndex === seatIdx);
    if (!seatOpt) return;

    if (action.kind === 'ron' && seatOpt.canRon) {
      room.callResponses.set(seatIdx, { type: 'ron' });
    } else if (action.kind === 'pon' && seatOpt.canPon) {
      room.callResponses.set(seatIdx, { type: 'pon' });
    } else if (action.kind === 'daiminkan' && seatOpt.canDaiminkan) {
      room.callResponses.set(seatIdx, { type: 'daiminkan' });
    } else if (action.kind === 'chi') {
      if (!seatOpt.chiOptions.some((c) => c.id === action.chiOptionId)) return;
      room.callResponses.set(seatIdx, { type: 'chi', chiOptionId: action.chiOptionId });
    } else if (action.kind === 'skip_call') {
      room.callResponses.set(seatIdx, { type: 'skip' });
    } else {
      return;
    }

    // 检查是否所有有资格响应的在线真人都已提交抉择
    const stillWaiting = match.pendingCallOffer.options.some(
      (o) => match.players[o.seatIndex].isHuman && !room.callResponses.has(o.seatIndex),
    );
    if (!stillWaiting) {
      resolvePendingCallWindow(room);
    }
  }
}

function removeClientFromRoom(client: ConnectedClient, explicitLeave = false): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  if (room.status === 'waiting') {
    room.members = room.members.filter((m) => m.clientId !== client.id);
    room.reconnectTokens.delete(client.id);
    room.emoteCooldowns.delete(client.id);
    if (room.members.length === 0) {
      clearRoomTimers(room);
      clearRoomExpireTimer(room);
      rooms.delete(room.roomCode);
      return;
    }
    if (room.hostClientId === client.id) {
      room.hostClientId = room.members[0].clientId;
      room.members[0].ready = true;
    }
    broadcastRoomState(room);
    return;
  }

  // 对局中：若为主动离开则清除令牌；若为意外断线/刷新，保留令牌以便回原座位
  const member = room.members.find((m) => m.clientId === client.id);
  if (member) {
    member.connected = false;
    if (explicitLeave) {
      room.reconnectTokens.delete(client.id);
    }
    if (room.match && member.seatIndex !== null) {
      const seatIdx = member.seatIndex;
      const nextPlayers = [...room.match.players] as MatchState['players'];
      const cleanName = nextPlayers[seatIdx].displayName.replace(/（AI托管）$/, '');
      nextPlayers[seatIdx] = {
        ...nextPlayers[seatIdx],
        isHuman: false,
        displayName: `${cleanName}（AI托管）`,
      };
      room.match = { ...room.match, players: nextPlayers };
    }
  }

  const remainingConnected = room.members.filter((m) => m.connected);
  if (remainingConnected.length === 0) {
    clearRoomTimers(room);
    if (explicitLeave || room.reconnectTokens.size === 0) {
      clearRoomExpireTimer(room);
      rooms.delete(room.roomCode);
      return;
    }
    // 保留 90 秒以便单人或全员刷新网页后立刻重连回到原座位
    clearRoomExpireTimer(room);
    room.expireTimer = setTimeout(() => {
      if (room.members.every((m) => !m.connected)) {
        clearRoomTimers(room);
        rooms.delete(room.roomCode);
      }
    }, 90000);
    room.expireTimer.unref?.();
    return;
  }

  if (room.hostClientId === client.id) {
    room.hostClientId = remainingConnected[0].clientId;
  }

  broadcastRoomState(room);
  broadcastMatchState(room);
  scheduleServerAiTurn(room);
}

function sanitizeCharacterId(id: string): CharacterId {
  return (id in CHARACTER_MAP ? id : 'saki') as CharacterId;
}

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const gzipCache = new Map<string, { mtimeMs: number; gz: Buffer; rawLen: number }>();

function getGzippedBuffer(filePath: string): { gz: Buffer; rawLen: number } {
  const stat = fs.statSync(filePath);
  const cached = gzipCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return { gz: cached.gz, rawLen: cached.rawLen };
  }
  const raw = fs.readFileSync(filePath);
  const gz = zlib.gzipSync(raw, { level: 6 });
  gzipCache.set(filePath, { mtimeMs: stat.mtimeMs, gz, rawLen: raw.length });
  return { gz, rawLen: raw.length };
}

function serveStaticOrStatus(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/healthz') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({
        ok: true,
        rooms: rooms.size,
        clients: clients.size,
        uptimeSec: Math.floor((Date.now() - SERVER_START_TIME) / 1000),
      }),
    );
    return;
  }

  if (pathname === '/ws') {
    res.writeHead(426, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Upgrade Required: please connect via WebSocket.');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>SakiPL 联机服务端</title>` +
        `<body style="font-family:system-ui,sans-serif;padding:32px;background:#f4f9ff;color:#1b2c44">` +
        `<h2>天才麻将少女 · 联机服务端运行中</h2>` +
        `<p>WebSocket 通道 <code>/ws</code> 与健康检查 <code>/healthz</code> 已就绪。</p>` +
        `<p>当前尚未构建生产静态网页：开发模式请访问 Vite 页面（<code>http://127.0.0.1:5173/</code>）；` +
        `公网或单端口运行请先执行 <code>npm run serve</code>。</p>` +
        `</body></html>`,
    );
    return;
  }

  let decodedPath = pathname;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const candidatePath = path.resolve(DIST_DIR, relPath);
  const insideDist = candidatePath === DIST_DIR || candidatePath.startsWith(`${DIST_DIR}${path.sep}`);

  let targetFile: string | null = null;
  if (insideDist && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
    targetFile = candidatePath;
  } else if (!path.extname(relPath) || relPath.endsWith('.html')) {
    targetFile = indexPath;
  }

  if (!targetFile) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const isMediaAsset = relPath.startsWith('assets/media/');
  const isImmutableAsset =
    targetFile !== indexPath && relPath.startsWith('assets/') && !isMediaAsset;
  const cacheControl = isImmutableAsset
    ? 'public, max-age=31536000, immutable'
    : isMediaAsset
      ? 'public, max-age=86400'
      : 'no-cache';
  const acceptEncoding = String(req.headers['accept-encoding'] ?? '');

  if (COMPRESSIBLE_EXTS.has(ext) && acceptEncoding.includes('gzip')) {
    const { gz } = getGzippedBuffer(targetFile);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Encoding': 'gzip',
      'Content-Length': String(gz.length),
      Vary: 'Accept-Encoding',
      'Cache-Control': cacheControl,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(gz);
    return;
  }

  const stat = fs.statSync(targetFile);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': String(stat.size),
    'Cache-Control': cacheControl,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(targetFile).pipe(res);
}

const httpServer = http.createServer(serveStaticOrStatus);
const wss = new WebSocketServer({ noServer: true });

httpServer.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (pathname !== '/ws' && pathname !== '/') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

// 25 秒心跳保活：防止 Render / Zeabur / Cloudflare Tunnel 代理静默断开空闲长连接
const heartbeatTimer = setInterval(() => {
  for (const client of clients.values()) {
    if (!client.isAlive) {
      client.ws.terminate();
      continue;
    }
    client.isAlive = false;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.ping();
    }
  }
}, 25000);
heartbeatTimer.unref?.();

const DEFAULT_MEDIA_BUNDLE_URL =
  'https://github.com/aozakitoki1/saki-mahjong/releases/download/media-v1/saki-media-v1.tar.gz';

function downloadToFile(url: string, dest: string, redirectsLeft = 5): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { timeout: 30000 }, (res) => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        downloadToFile(nextUrl, dest, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (code !== 200) {
        res.resume();
        reject(new Error(`HTTP ${code}`));
        return;
      }
      let bytes = 0;
      const MAX_BYTES = 50 * 1024 * 1024;
      const out = fs.createWriteStream(dest);
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) {
          req.destroy(new Error('Media bundle exceeded 50MB limit'));
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve()));
      out.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Download timed out')));
    req.on('error', reject);
  });
}

async function ensureRemoteMediaBundle(): Promise<void> {
  const mediaDir = path.join(DIST_DIR, 'assets', 'media');
  const hasLocalMedia =
    fs.existsSync(path.join(mediaDir, 'avatars', 'saki.webp')) ||
    fs.existsSync(path.join(mediaDir, 'avatars', 'saki.png'));
  if (hasLocalMedia) {
    console.log('[media] Local media assets already present.');
    return;
  }
  const bundleUrl = process.env.MEDIA_BUNDLE_URL ?? DEFAULT_MEDIA_BUNDLE_URL;
  if (!bundleUrl || bundleUrl === 'off') return;
  const tmpArchive = path.join(os.tmpdir(), 'saki-media-bundle.tar.gz');
  try {
    console.log(`[media] Downloading remote media bundle from ${bundleUrl} ...`);
    await downloadToFile(bundleUrl, tmpArchive);
    fs.mkdirSync(mediaDir, { recursive: true });
    await new Promise<void>((resolve, reject) => {
      execFile('tar', ['-xzf', tmpArchive, '-C', mediaDir], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    console.log('[media] Remote media bundle extracted into dist/assets/media/ successfully.');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[media] Skipped remote media bundle (${message}); using built-in fallbacks.`);
  } finally {
    fs.rmSync(tmpArchive, { force: true });
  }
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const hasDist = fs.existsSync(path.join(DIST_DIR, 'index.html'));
  console.log(
    `[saki-mahjong] Unified HTTP+WS server listening on http://0.0.0.0:${PORT} (ws: /ws, static dist: ${hasDist ? 'enabled' : 'not built'})`,
  );
  if (hasDist) {
    void ensureRemoteMediaBundle();
  }
});

wss.on('connection', (ws) => {
  const client: ConnectedClient = {
    id: makeClientId(),
    ws,
    roomCode: null,
    isAlive: true,
  };
  clients.set(client.id, client);
  ws.on('pong', () => {
    client.isAlive = true;
  });
  sendMsg(ws, { type: 'welcome', clientId: client.id });

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      sendError(ws, '消息格式无效');
      return;
    }

    if (msg.type === 'create_room') {
      removeClientFromRoom(client, true);
      const roomCode = generateRoomCode();
      const reconnectTokens = new Map<string, string>();
      if (msg.reconnectToken && msg.reconnectToken.trim()) {
        reconnectTokens.set(client.id, msg.reconnectToken.trim().slice(0, 64));
      }
      const room: ActiveRoom = {
        roomCode,
        hostClientId: client.id,
        rules: { ...DEFAULT_ROOM_RULES, ...msg.rules },
        status: 'waiting',
        members: [
          {
            clientId: client.id,
            nickname: (msg.nickname || '雀士1').trim().slice(0, 14) || '雀士1',
            characterId: sanitizeCharacterId(msg.characterId),
            ready: true,
            connected: true,
            seatIndex: null,
          },
        ],
        reconnectTokens,
        emoteCooldowns: new Map(),
        expireTimer: null,
        match: null,
        aiPulling: null,
        callOfferKey: null,
        callResponses: new Map(),
        thinkTimer: null,
        commitTimer: null,
      };
      rooms.set(roomCode, room);
      client.roomCode = roomCode;
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'join_room') {
      const code = (msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendError(ws, `未找到房间「${code || '空'}」，请检查 6 位房号`);
        return;
      }
      if (room.status !== 'waiting') {
        sendError(ws, '该房间对局已经开始，暂不可中途加入');
        return;
      }
      if (room.members.length >= 4) {
        sendError(ws, '房间已满（4/4）');
        return;
      }

      removeClientFromRoom(client, true);
      clearRoomExpireTimer(room);
      const fallbackNick = `雀士${room.members.length + 1}`;
      room.members.push({
        clientId: client.id,
        nickname: (msg.nickname || fallbackNick).trim().slice(0, 14) || fallbackNick,
        characterId: sanitizeCharacterId(msg.characterId),
        ready: true,
        connected: true,
        seatIndex: null,
      });
      if (msg.reconnectToken && msg.reconnectToken.trim()) {
        room.reconnectTokens.set(client.id, msg.reconnectToken.trim().slice(0, 64));
      }
      client.roomCode = code;
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'rejoin_room') {
      const code = (msg.roomCode || '').trim().toUpperCase();
      const token = (msg.reconnectToken || '').trim();
      const room = rooms.get(code);
      if (!room || !token) {
        sendMsg(ws, { type: 'room_state', room: null });
        return;
      }
      let matchedOldId: string | null = null;
      for (const [cid, t] of room.reconnectTokens.entries()) {
        if (t === token) {
          matchedOldId = cid;
          break;
        }
      }
      const member = matchedOldId
        ? room.members.find((m) => m.clientId === matchedOldId)
        : undefined;
      if (!member || !matchedOldId) {
        sendMsg(ws, { type: 'room_state', room: null });
        return;
      }

      clearRoomExpireTimer(room);
      member.clientId = client.id;
      member.connected = true;
      room.reconnectTokens.delete(matchedOldId);
      room.reconnectTokens.set(client.id, token);
      if (room.hostClientId === matchedOldId) {
        room.hostClientId = client.id;
      }
      client.roomCode = code;

      if (room.match && member.seatIndex !== null) {
        const seatIdx = member.seatIndex;
        const nextPlayers = [...room.match.players] as MatchState['players'];
        nextPlayers[seatIdx] = {
          ...nextPlayers[seatIdx],
          isHuman: true,
          displayName: nextPlayers[seatIdx].displayName.replace(/（AI托管）$/, ''),
        };
        room.match = { ...room.match, players: nextPlayers };
      }

      broadcastRoomState(room);
      if (room.match) {
        broadcastMatchState(room);
        scheduleServerAiTurn(room);
      }
      return;
    }

    if (msg.type === 'send_emote') {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || !room.match) return;
      const member = room.members.find((m) => m.clientId === client.id);
      if (!member || member.seatIndex === null) return;
      const emote = MATCH_EMOTES.find((e) => e.id === msg.emoteId);
      if (!emote) return;
      const now = Date.now();
      const last = room.emoteCooldowns.get(client.id) ?? 0;
      if (now - last < 900) return;
      room.emoteCooldowns.set(client.id, now);
      broadcastEmote(room, member.seatIndex, emote.id, emote.label, emote.emoji);
      return;
    }

    if (msg.type === 'update_member') {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.status !== 'waiting') return;
      const member = room.members.find((m) => m.clientId === client.id);
      if (!member) return;
      if (msg.characterId) member.characterId = sanitizeCharacterId(msg.characterId);
      if (typeof msg.ready === 'boolean') member.ready = msg.ready;
      if (typeof msg.nickname === 'string' && msg.nickname.trim()) {
        member.nickname = msg.nickname.trim().slice(0, 14);
      }
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'update_rules') {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.status !== 'waiting' || room.hostClientId !== client.id) return;
      room.rules = { ...DEFAULT_ROOM_RULES, ...msg.rules };
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'start_match') {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.status !== 'waiting') return;
      if (room.hostClientId !== client.id) {
        sendError(ws, '仅房主可以开始联机对局');
        return;
      }
      startRoomMatch(room);
      return;
    }

    if (msg.type === 'leave_room') {
      removeClientFromRoom(client, true);
      sendMsg(ws, { type: 'room_state', room: null });
      return;
    }

    if (msg.type === 'game_action') {
      handleGameAction(client, msg.action);
    }
  });

  ws.on('close', () => {
    removeClientFromRoom(client);
    clients.delete(client.id);
  });
});

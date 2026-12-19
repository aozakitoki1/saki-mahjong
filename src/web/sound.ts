/**
 * 纯代码 Web Audio 麻将音效合成器（零音频文件，完全符合 AGENTS.md 规范）
 * - 麻将出牌「啪」声、摸牌轻擦声、立直棒落桌声
 * - 吃 / 碰 / 杠 拍子木与牌击声
 * - 六角色超能力发动专属音色
 * - 自摸 / 荣和（按番数区分普通 / 满贯 / 役满）与流局音效
 */

const STORAGE_MUTE_KEY = 'saki_mahjong_sound_muted';
const STORAGE_VOL_KEY = 'saki_mahjong_sound_volume';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function readInitialVolume(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_VOL_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
    }
  } catch {
    // ignore storage errors
  }
  return 0.78;
}

let muted = typeof window !== 'undefined' ? readInitialMuted() : false;
let masterVolume = typeof window !== 'undefined' ? readInitialVolume() : 0.78;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function canPlay(): AudioContext | null {
  if (muted || masterVolume <= 0.001) return null;
  return getAudioContext();
}

export function unlockAudio(): void {
  if (muted) return;
  getAudioContext();
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(STORAGE_MUTE_KEY, next ? '1' : '0');
  } catch {
    // ignore
  }
}

export function getSoundVolume(): number {
  return masterVolume;
}

export function setSoundVolume(next: number): void {
  masterVolume = Math.max(0, Math.min(1, next));
  try {
    window.localStorage.setItem(STORAGE_VOL_KEY, String(masterVolume));
  } catch {
    // ignore
  }
}

function gainNode(ctx: AudioContext, level: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = Math.max(0.0001, level * masterVolume);
  g.connect(ctx.destination);
  return g;
}

/** 通用短音符（带自然起音和指数衰减） */
function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    startOffset?: number;
    duration: number;
    volume: number;
    attack?: number;
  },
): void {
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration);
  }

  const peak = Math.max(0.0001, opts.volume * masterVolume);
  const atk = Math.min(opts.attack ?? 0.006, opts.duration * 0.4);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(peak, now + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

/** 通用滤波噪声脉冲（用于模拟树脂牌碰击与绒布摩擦） */
function playNoiseBurst(
  ctx: AudioContext,
  opts: {
    startOffset?: number;
    duration: number;
    volume: number;
    filterType: BiquadFilterType;
    freq: number;
    q?: number;
    attack?: number;
  },
): void {
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.freq, now);
  if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, now);

  const g = ctx.createGain();
  const peak = Math.max(0.0001, opts.volume * masterVolume);
  const atk = Math.min(opts.attack ?? 0.002, opts.duration * 0.35);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(peak, now + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(now);
  src.stop(now + opts.duration + 0.015);
}

/** 1. 出牌清脆「啪」声（三层合成：树脂瞬态 + 牌体共鸣 + 绒布桌面低频） */
export function playTileDiscard(emphatic = false): void {
  const ctx = canPlay();
  if (!ctx) return;
  const jitter = 0.94 + Math.random() * 0.12;
  const boost = emphatic ? 1.28 : 1;

  // 树脂牌面脆响
  playNoiseBurst(ctx, {
    duration: emphatic ? 0.036 : 0.026,
    volume: 0.42 * boost,
    filterType: 'bandpass',
    freq: 2250 * jitter,
    q: 1.7,
    attack: 0.001,
  });

  // 高频清脆敲击边缘
  playTone(ctx, {
    freq: 1280 * jitter,
    endFreq: 460 * jitter,
    type: 'triangle',
    duration: 0.038,
    volume: 0.22 * boost,
    attack: 0.001,
  });

  // 麻将桌绒布背板沉稳低音
  playTone(ctx, {
    freq: 225 * jitter,
    endFreq: 88,
    type: 'sine',
    duration: emphatic ? 0.075 : 0.055,
    volume: 0.32 * boost,
    attack: 0.002,
  });
}

/** 2. 摸牌轻触与滑牌声 */
export function playTileDraw(): void {
  const ctx = canPlay();
  if (!ctx) return;
  const jitter = 0.95 + Math.random() * 0.1;

  playNoiseBurst(ctx, {
    duration: 0.034,
    volume: 0.12,
    filterType: 'highpass',
    freq: 2600 * jitter,
    attack: 0.006,
  });

  playTone(ctx, {
    freq: 1550 * jitter,
    endFreq: 980 * jitter,
    type: 'sine',
    startOffset: 0.012,
    duration: 0.022,
    volume: 0.06,
    attack: 0.002,
  });
}

/** 3. 立直宣言（重切牌 + 千点立直棒落桌双清脆声 + 紧张提示音） */
export function playRiichi(): void {
  const ctx = canPlay();
  if (!ctx) return;

  playTileDiscard(true);

  // 立直棒弹跳两下
  playTone(ctx, {
    freq: 2750,
    endFreq: 2100,
    type: 'sine',
    startOffset: 0.08,
    duration: 0.035,
    volume: 0.14,
    attack: 0.001,
  });
  playTone(ctx, {
    freq: 3250,
    endFreq: 2500,
    type: 'sine',
    startOffset: 0.135,
    duration: 0.028,
    volume: 0.1,
    attack: 0.001,
  });

  // 凛冽和风双音
  playTone(ctx, {
    freq: 880, // A5
    type: 'triangle',
    startOffset: 0.06,
    duration: 0.24,
    volume: 0.16,
    attack: 0.005,
  });
  playTone(ctx, {
    freq: 1318.5, // E6
    type: 'sine',
    startOffset: 0.13,
    duration: 0.36,
    volume: 0.14,
    attack: 0.008,
  });
}

/** 4. 吃 / 碰 / 杠 鸣牌音效 */
export function playCall(kind: 'chi' | 'pon' | 'kan'): void {
  const ctx = canPlay();
  if (!ctx) return;

  // 先来一声利落的麻将拍子木敲击
  playNoiseBurst(ctx, {
    duration: 0.03,
    volume: 0.34,
    filterType: 'bandpass',
    freq: kind === 'kan' ? 1650 : 2100,
    q: 2.2,
    attack: 0.001,
  });

  if (kind === 'chi') {
    playTone(ctx, { freq: 523.25, type: 'triangle', duration: 0.12, volume: 0.18 });
    playTone(ctx, {
      freq: 659.25,
      type: 'triangle',
      startOffset: 0.06,
      duration: 0.18,
      volume: 0.18,
    });
    return;
  }

  if (kind === 'pon') {
    playTone(ctx, { freq: 587.33, type: 'triangle', duration: 0.14, volume: 0.22 });
    playTone(ctx, {
      freq: 880,
      type: 'triangle',
      startOffset: 0.055,
      duration: 0.22,
      volume: 0.22,
    });
    playTone(ctx, {
      freq: 196,
      endFreq: 110,
      type: 'sine',
      duration: 0.11,
      volume: 0.24,
    });
    return;
  }

  // kan（明杠 / 暗杠 / 加杠）：厚重鼓点 + 岭上悬念上行和弦
  playTone(ctx, { freq: 165, endFreq: 72, type: 'sine', duration: 0.18, volume: 0.34 });
  [392, 587.33, 783.99, 1174.66].forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: idx < 2 ? 'triangle' : 'sine',
      startOffset: idx * 0.045,
      duration: 0.28,
      volume: 0.17,
      attack: 0.005,
    });
  });
}

/** 5. 玩家可鸣牌 / 可荣和时的轻量提示音 */
export function playCallPrompt(isRon: boolean): void {
  const ctx = canPlay();
  if (!ctx) return;

  if (isRon) {
    playTone(ctx, { freq: 987.77, type: 'sine', duration: 0.12, volume: 0.15 });
    playTone(ctx, {
      freq: 1479.98,
      type: 'sine',
      startOffset: 0.07,
      duration: 0.22,
      volume: 0.17,
    });
  } else {
    playTone(ctx, { freq: 783.99, type: 'sine', duration: 0.11, volume: 0.1 });
  }
}

/** 6. 超能力发动 Cut-in 音效（按角色微调音色气质） */
export function playSuperpower(characterId?: string): void {
  const ctx = canPlay();
  if (!ctx) return;

  // 轻柔的空气波动气场
  playNoiseBurst(ctx, {
    duration: 0.18,
    volume: 0.09,
    filterType: 'bandpass',
    freq: characterId === 'koromo' ? 900 : 1850,
    q: 1.4,
    attack: 0.04,
  });

  if (characterId === 'koromo') {
    // 天江衣：深邃海底钟鸣与魔王压迫低频
    playTone(ctx, { freq: 130.81, endFreq: 98, type: 'sine', duration: 0.55, volume: 0.28, attack: 0.02 });
    [329.63, 392.0, 493.88, 622.25].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.065,
        duration: 0.45,
        volume: 0.13,
        attack: 0.015,
      });
    });
    return;
  }

  if (characterId === 'touka') {
    // 龙门渕透华：清冽水滴琶音
    [587.33, 880, 1174.66, 1760].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.055,
        duration: 0.34,
        volume: 0.13,
        attack: 0.005,
      });
    });
    return;
  }

  if (characterId === 'hisa') {
    // 竹井久：神秘张力转清亮解决
    [466.16, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'triangle',
        startOffset: i * 0.05,
        duration: 0.32,
        volume: 0.12,
        attack: 0.008,
      });
    });
    return;
  }

  if (characterId === 'momoko') {
    // 东横桃子：极轻柔的隐身空气微鸣
    [523.25, 659.25, 783.99].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.075,
        duration: 0.36,
        volume: 0.08,
        attack: 0.02,
      });
    });
    return;
  }

  if (characterId === 'mihoko') {
    // 福路美穗子：清亮锐利的异色右眼聚焦音
    [659.25, 987.77, 1318.5, 1760].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.042,
        duration: 0.34,
        volume: 0.13,
        attack: 0.004,
      });
    });
    return;
  }

  if (characterId === 'kuro') {
    // 松实玄：温暖耀眼的金龙聚宝和弦
    [523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'triangle',
        startOffset: i * 0.05,
        duration: 0.38,
        volume: 0.13,
        attack: 0.006,
      });
    });
    return;
  }

  if (characterId === 'shizuno') {
    // 高鸭稳乃：深沉山林风势上扬三和弦
    playTone(ctx, { freq: 196, endFreq: 293.66, type: 'sine', duration: 0.35, volume: 0.2, attack: 0.02 });
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'triangle',
        startOffset: i * 0.052,
        duration: 0.34,
        volume: 0.13,
        attack: 0.008,
      });
    });
    return;
  }

  if (characterId === 'toki') {
    // 园城寺怜：未来视钟摆空灵高音回响
    [1318.5, 987.77, 1479.98, 1975.5].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.06,
        duration: 0.42,
        volume: 0.12,
        attack: 0.01,
      });
    });
    return;
  }

  if (characterId === 'ryuuka') {
    // 清水谷龙华：千里山王牌温厚共鸣和弦
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.048,
        duration: 0.4,
        volume: 0.13,
        attack: 0.008,
      });
    });
    return;
  }

  if (characterId === 'kei') {
    // 荒川憩：沉稳锐利的炽红上行节拍
    playTone(ctx, { freq: 220, endFreq: 330, type: 'triangle', duration: 0.25, volume: 0.22, attack: 0.005 });
    [440, 587.33, 659.25, 880].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'triangle',
        startOffset: i * 0.045,
        duration: 0.3,
        volume: 0.14,
        attack: 0.005,
      });
    });
    return;
  }

  if (characterId === 'komaki') {
    // 神代小莳：雾岛神乐铃与空灵神殿钟鸣
    [587.33, 880, 1174.66, 1760, 2349.32].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.055,
        duration: 0.46,
        volume: 0.12,
        attack: 0.008,
      });
    });
    return;
  }

  if (characterId === 'maho') {
    // 梦乃真帆：活泼俏皮的轻快模仿双音跃动
    [523.25, 659.25, 783.99, 1046.5, 987.77, 1318.5].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: 'sine',
        startOffset: i * 0.04,
        duration: 0.26,
        volume: 0.11,
        attack: 0.005,
      });
    });
    return;
  }

  // 宫永咲 / 片冈优希 / 原村和：清澈结晶光束琶音
  const notes =
    characterId === 'yuuki'
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : characterId === 'nodoka'
        ? [659.25, 987.77, 1318.5, 1975.5]
        : [587.33, 739.99, 880, 1174.66, 1479.98];

  notes.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      type: 'sine',
      startOffset: i * 0.048,
      duration: 0.36,
      volume: 0.13,
      attack: 0.006,
    });
  });
}

/** 7. 胡牌（自摸 / 荣和）庆祝音效，根据番数自动升级华丽度 */
export function playWin(kind: 'tsumo' | 'ron', totalHan: number): void {
  const ctx = canPlay();
  if (!ctx) return;

  // 开场定音一击（自摸是浑厚扣牌，荣和是凌厉截击）
  if (kind === 'tsumo') {
    playTileDiscard(true);
    playTone(ctx, { freq: 146.83, endFreq: 73.42, type: 'sine', duration: 0.24, volume: 0.32 });
  } else {
    playNoiseBurst(ctx, {
      duration: 0.045,
      volume: 0.36,
      filterType: 'bandpass',
      freq: 2400,
      q: 2.0,
    });
    playTone(ctx, { freq: 220, endFreq: 110, type: 'triangle', duration: 0.18, volume: 0.28 });
  }

  if (totalHan >= 11) {
    // 三倍满 / 役满 / 天和：盛大华丽和风凯旋号角 + 钟鸣
    const arpeggio = [293.66, 440, 587.33, 739.99, 880, 1174.66, 1479.98, 1760];
    arpeggio.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i % 2 === 0 ? 'triangle' : 'sine',
        startOffset: 0.08 + i * 0.065,
        duration: 0.65,
        volume: 0.18,
        attack: 0.01,
      });
    });
    // 终结大三和弦延音
    const chordGain = gainNode(ctx, 0.12);
    const now = ctx.currentTime + 0.56;
    [587.33, 880, 1174.66].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(chordGain);
      osc.start(now);
      osc.stop(now + 0.95);
    });
    chordGain.gain.setValueAtTime(0.14 * masterVolume, now);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
    return;
  }

  if (totalHan >= 5) {
    // 满贯 / 跳满 / 倍满：饱满和弦凯旋
    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 3 ? 'triangle' : 'sine',
        startOffset: 0.08 + i * 0.06,
        duration: 0.48,
        volume: 0.16,
        attack: 0.008,
      });
    });
    return;
  }

  // 1~4 番：利落明快的四音胜利提示
  const notes = [587.33, 739.99, 880, 1174.66];
  notes.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      type: 'triangle',
      startOffset: 0.07 + i * 0.065,
      duration: 0.32,
      volume: 0.15,
      attack: 0.006,
    });
  });
}

/** 8. 荒牌流局舒缓收尾音 */
export function playDrawRound(): void {
  const ctx = canPlay();
  if (!ctx) return;

  [440, 369.99, 293.66].forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      type: 'sine',
      startOffset: i * 0.11,
      duration: 0.34,
      volume: 0.13,
      attack: 0.01,
    });
  });
}

/** 9. 轻盈 UI 点击音（同时激活浏览器音频上下文） */
export function playUiClick(): void {
  const ctx = canPlay();
  if (!ctx) return;

  playTone(ctx, {
    freq: 1180,
    endFreq: 860,
    type: 'sine',
    duration: 0.026,
    volume: 0.06,
    attack: 0.002,
  });
}

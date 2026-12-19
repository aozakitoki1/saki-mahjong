import type { CharacterId, CharacterProfile, SeatWind, SeatedPlayer } from './types';

export const CHARACTERS: CharacterProfile[] = [
  {
    id: 'saki',
    name: '宫永咲',
    rubyName: 'Miyanaga Saki',
    school: '清澄高中',
    title: '岭上之魔女',
    archetype: '开杠爆发 · 暗刻成型',
    quote: '「岭上……开花！」',
    accentColor: '#60a5fa',
    accentGlow: 'rgba(96, 165, 250, 0.35)',
    badgeBg: 'rgba(37, 99, 235, 0.2)',
    abilities: [
      {
        id: 'saki_pair_to_triplet',
        name: '对子成面',
        triggerType: 'passive',
        badgeText: '被动',
        summary: '开局起手必带至少两个对子，且对子必定进张成刻。',
        ruleDetail:
          '起手配牌保底 2 个对子；单局最多触发 3 次成刻，每次成刻后间隔至少 1 巡（仅在剩余牌山仍有第 3 张同种牌时生效）。',
      },
      {
        id: 'saki_rinshan',
        name: '岭上开花',
        triggerType: 'passive',
        badgeText: '核心被动',
        summary: '未听牌开杠摸有效张，听牌后开杠必定岭上开花；碰牌后可摸到第 4 张加杠。',
        ruleDetail:
          '听牌状态下开杠，只要剩余牌山尚存和牌张必定岭上开花；碰牌后若牌山尚存第 4 张将摸入供加杠（与【对子成面】同时满足时优先摸刻子）。',
      },
    ],
  },
  {
    id: 'yuuki',
    name: '片冈优希',
    rubyName: 'Kataoka Yuuki',
    school: '清澄高中',
    title: '东场速攻先锋',
    archetype: '东场统治 · 极速和牌',
    quote: '「东场可是我的天下哒！」',
    accentColor: '#fb923c',
    accentGlow: 'rgba(251, 146, 60, 0.35)',
    badgeBg: 'rgba(234, 88, 12, 0.2)',
    abilities: [
      {
        id: 'yuuki_east_surge',
        name: '东场爆发',
        triggerType: 'passive',
        badgeText: '东场限定',
        summary: '东场起手必定好形一向听，并拥有极低概率直接天和。',
        ruleDetail:
          '仅东 1 ~ 东 4 局（含东场连庄）生效；庄家起手含 3%~5% 天和概率，进入南场后失效。',
      },
    ],
  },
  {
    id: 'nodoka',
    name: '原村和',
    rubyName: 'Haramura Nodoka',
    school: '清澄高中',
    title: '绝对数据领域',
    archetype: '能力免疫 · 牌效极致',
    quote: '「那种不科学的打法，对我没有用。」',
    accentColor: '#f472b6',
    accentGlow: 'rgba(244, 114, 182, 0.35)',
    badgeBg: 'rgba(219, 39, 119, 0.2)',
    abilities: [
      {
        id: 'nodoka_immunity',
        name: '数字免疫',
        triggerType: 'passive',
        badgeText: '绝对免疫',
        summary: '完全不受任何对手超能力的负面效果影响。',
        ruleDetail:
          '无视天江衣「海底领域」的和牌压制，亦无视龙门渕透华「治水透华」的禁鸣限制。',
      },
      {
        id: 'nodoka_efficiency',
        name: '牌效导航',
        triggerType: 'passive',
        badgeText: '辅助增益',
        summary: '出牌时实时标注最高牌效解，并获得牌效提升。',
        ruleDetail:
          '计算每张弃牌后的向听数与有效进张枚数，按最优解打牌时获得额外进张效率加成。',
      },
    ],
  },
  {
    id: 'koromo',
    name: '天江衣',
    rubyName: 'Amae Koromo',
    school: '龙门渕高中',
    title: '满月下的魔物',
    archetype: '手牌洞察 · 海底主宰',
    quote: '「衣，最喜欢海底捞月了……」',
    accentColor: '#a78bfa',
    accentGlow: 'rgba(167, 139, 250, 0.38)',
    badgeBg: 'rgba(124, 58, 237, 0.22)',
    abilities: [
      {
        id: 'koromo_aura_sense',
        name: '手牌感应',
        triggerType: 'passive',
        badgeText: '信息洞察',
        summary: '透过对手手牌气场，感知其正在做大牌还是小牌。',
        ruleDetail:
          '实时在对手手牌区显示气场等级（无威胁 / 小牌 / 满贯级大牌 / 跳满以上高危）。',
      },
      {
        id: 'koromo_haitei_domain',
        name: '海底领域',
        triggerType: 'conditional_form',
        badgeText: '东4/南4自动',
        summary: '东4局与南4局（含连庄）自动发动：起手必好形两向听，压制三家并自摸海底牌和牌。',
        ruleDetail:
          '在东4局与南4局必定自动生效，若连庄则继续生效；起手必配好形两向听，其他三家（原村和免疫）和牌率下降，自己锁定海底摸月和牌。',
      },
      {
        id: 'koromo_hell_iishanten',
        name: '地狱一向听',
        triggerType: 'conditional_form',
        badgeText: '海底领域联动',
        summary: '触发海底领域的回合发动：门前清对手无法通过摸牌听牌，一直卡在一向听，必须副露破局。',
        ruleDetail:
          '随【海底领域】在东4局与南4局（含连庄）同步生效：除原村和免疫外，其他三家在门前清状态下永远无法通过摸牌（含暗杠岭上）进张听牌，必须通过吃、碰或明杠副露才能打破枷锁进入听牌。',
      },
    ],
  },
  {
    id: 'hisa',
    name: '竹井久',
    rubyName: 'Takei Hisa',
    school: '清澄高中',
    title: '恶听的魔术师',
    archetype: '逆境进张 · 绝张自摸',
    quote: '「越是糟糕的听牌，反而越容易摸到哦。」',
    accentColor: '#34d399',
    accentGlow: 'rgba(52, 211, 153, 0.35)',
    badgeBg: 'rgba(5, 150, 105, 0.2)',
    abilities: [
      {
        id: 'hisa_bad_wait',
        name: '恶听',
        triggerType: 'passive',
        badgeText: '核心被动',
        summary: '逆牌效处境越恶劣越易进张；嵌张/单骑/余≤2枚必定自摸。',
        ruleDetail:
          '打出逆牌效弃牌后提升下巡进张概率；听牌为嵌张、单骑或所听牌总剩余 ≤ 2 枚时必定自摸。',
      },
    ],
  },
  {
    id: 'touka',
    name: '龙门渕透华',
    rubyName: 'Ryuuumonbuchi Touka',
    school: '龙门渕高中',
    title: '静水大小姐',
    archetype: '大牌一发 · 逆境封鸣',
    quote: '「欢迎光临——请好好欣赏本小姐的立直吧！」',
    accentColor: '#fbbf24',
    accentGlow: 'rgba(251, 191, 36, 0.36)',
    badgeBg: 'rgba(217, 119, 6, 0.22)',
    abilities: [
      {
        id: 'touka_welcome',
        name: '欢迎光临',
        triggerType: 'passive',
        badgeText: '大牌立直',
        summary: '确定 4 番以上立直时，一发自摸概率大幅提升。',
        ruleDetail:
          '立直时按确定番数（不含里宝牌）判定 ≥ 4 番，一发巡内自摸概率大幅拉升。',
      },
      {
        id: 'touka_still_water',
        name: '治水透华',
        triggerType: 'conditional_form',
        badgeText: '自动形态 · 3局',
        summary: '四位且低于 13000 点自动开启，持续 3 小局：禁鸣牌且起手一向听。',
        ruleDetail:
          '触发后持续 3 小局（若发生连庄同样按小局计数，3 本场后效果取消）：全场禁止吃/碰/明杠/加杠（暗杠不禁用，原村和免疫），且自身起手必定一向听。',
      },
    ],
  },
];

export const CHARACTER_MAP: Record<CharacterId, CharacterProfile> = CHARACTERS.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<CharacterId, CharacterProfile>,
);

const SEAT_WINDS: SeatWind[] = ['east', 'south', 'west', 'north'];

export const SEAT_WIND_LABELS: Record<SeatWind, string> = {
  east: '东',
  south: '南',
  west: '西',
  north: '北',
};

function shuffle<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export type AiOpponentSlot = CharacterId | 'random';

export function buildMatchSeats(
  playerCharacterId: CharacterId,
  startingPoints: number,
  allowDuplicateAiCharacters: boolean,
  aiOpponents: readonly [AiOpponentSlot, AiOpponentSlot, AiOpponentSlot] = [
    'random',
    'random',
    'random',
  ],
): SeatedPlayer[] {
  const playerChar = CHARACTER_MAP[playerCharacterId];
  const chosenAiChars: (CharacterProfile | null)[] = [null, null, null];
  const usedIds = new Set<CharacterId>(allowDuplicateAiCharacters ? [] : [playerCharacterId]);

  // 先填入玩家手动指定的 AI 角色
  aiOpponents.forEach((slot, idx) => {
    if (slot === 'random') return;
    if (!allowDuplicateAiCharacters && usedIds.has(slot)) return;
    const profile = CHARACTER_MAP[slot];
    if (profile) {
      chosenAiChars[idx] = profile;
      if (!allowDuplicateAiCharacters) usedIds.add(slot);
    }
  });

  // 其余设为「随机」的槽位从剩余角色池随机抽取
  const randomPool = shuffle(
    allowDuplicateAiCharacters
      ? [...CHARACTERS]
      : CHARACTERS.filter((c) => !usedIds.has(c.id)),
  );
  let poolCursor = 0;
  for (let i = 0; i < 3; i++) {
    if (chosenAiChars[i]) continue;
    if (allowDuplicateAiCharacters) {
      chosenAiChars[i] = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    } else {
      chosenAiChars[i] =
        randomPool[poolCursor++] ?? CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    }
  }

  const resolvedAi = chosenAiChars as CharacterProfile[];

  const randomizedWinds = shuffle(SEAT_WINDS);
  const rawPlayers: Omit<SeatedPlayer, 'seatWind'>[] = [
    {
      isHuman: true,
      displayName: '你（玩家）',
      character: playerChar,
      points: startingPoints,
    },
    ...resolvedAi.map((char, idx) => ({
      isHuman: false,
      displayName: `AI ${idx + 1} · ${char.name}`,
      character: char,
      points: startingPoints,
    })),
  ];

  const seated = rawPlayers.map((p, i) => ({
    ...p,
    seatWind: randomizedWinds[i],
  }));

  return SEAT_WINDS.map((wind) => seated.find((p) => p.seatWind === wind)!);
}

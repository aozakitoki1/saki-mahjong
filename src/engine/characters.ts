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
  {
    id: 'momoko',
    name: '东横桃子',
    rubyName: 'Touyoko Momoko',
    school: '鹤贺学园',
    title: '隐身幽灵',
    archetype: '全员禁鸣 · 隐身诱导',
    quote: '「……那个，前辈，桃子其实一直坐在这里的说。」',
    accentColor: '#94a3b8',
    accentGlow: 'rgba(148, 163, 184, 0.36)',
    badgeBg: 'rgba(100, 116, 139, 0.22)',
    abilities: [
      {
        id: 'momoko_stealth',
        name: '稀薄存在',
        triggerType: 'passive',
        badgeText: '全场隐身',
        summary: '打出的牌无法被吃、碰、杠；已立直对手无法荣和桃子的弃牌且振听依旧生效。',
        ruleDetail:
          '对所有 AI 与真人玩家均生效（仅原村和与睁眼福路美穗子免疫）：桃子切出的牌禁止被吃/碰/明杠；立直中对手若遇到桃子打出和牌张无法荣和并默默触发立直振听。',
      },
      {
        id: 'momoko_silent_riichi',
        name: '隐身立直',
        triggerType: 'passive',
        badgeText: '3巡诱导',
        summary: '静默立直后 3 巡内诱导对手摸入桃子和牌张，且 AI 不会因桃子立直弃和。',
        ruleDetail:
          '立直后持续 3 巡，其他三家（原村和与睁眼美穗子除外）有较高概率摸入桃子的听牌张作为废牌切出放铳。',
      },
    ],
  },
  {
    id: 'mihoko',
    name: '福路美穗子',
    rubyName: 'Fukuji Mihoko',
    school: '风越女子高中',
    title: '右眼守护者',
    archetype: '危张透视 · 识破隐身',
    quote: '「睁开右眼……牌桌上的风向，我已经看清了。」',
    accentColor: '#3b82f6',
    accentGlow: 'rgba(59, 130, 246, 0.35)',
    badgeBg: 'rgba(37, 99, 235, 0.2)',
    abilities: [
      {
        id: 'mihoko_right_eye',
        name: '右眼睁开',
        triggerType: 'conditional_form',
        badgeText: '中盘/立直睁眼',
        summary: '对手听牌/立直或进入中盘时自动睁眼：手牌标出危张，识破桃子隐身并稳健避铳进张。',
        ruleDetail:
          '剩余牌山 ≤ 44 枚或场上任意对手听牌/立直时睁开异色右眼：自家手牌高亮标注会点炮的「危」牌，完全看破东横桃子隐身，且摸牌避开铳牌并提升有效进张。',
      },
    ],
  },
  {
    id: 'kuro',
    name: '松实玄',
    rubyName: 'Matsumi Kuro',
    school: '阿知贺女子学院',
    title: '龙王之爱',
    archetype: '聚宝高打点 · 禁切宝牌',
    quote: '「宝牌们总是很喜欢跑到我手里来呢……绝对不能丢掉它们！」',
    accentColor: '#f59e0b',
    accentGlow: 'rgba(245, 158, 11, 0.38)',
    badgeBg: 'rgba(217, 119, 6, 0.22)',
    abilities: [
      {
        id: 'kuro_dragon_love',
        name: '龙王之爱',
        triggerType: 'passive',
        badgeText: '起手+摸牌聚宝',
        summary: '起手必定吸引 2~3 张宝牌/赤宝牌，摸牌阶段持续高概率吸取牌山剩余宝牌。',
        ruleDetail:
          '严格遵守 136 张牌守恒：开局从牌山优先抓取 2~3 枚表宝牌或赤宝牌，之后每次摸牌只要牌山仍有宝牌/赤宝牌即有 65% 概率优先摸入。',
      },
      {
        id: 'kuro_broken_blessing',
        name: '破碎的祝福',
        triggerType: 'passive',
        badgeText: '切宝封印 2 局',
        summary: '一旦打出任何一张表宝牌或赤宝牌，【龙王之爱】立刻封印失效，持续 2 小局。',
        ruleDetail:
          '切出表宝牌或赤宝牌后，本局剩余时间及接下来 2 小局（含连庄）均失去聚宝能力，满 2 小局后自动恢复祝福。',
      },
    ],
  },
  {
    id: 'shizuno',
    name: '高鸭稳乃',
    rubyName: 'Takakamo Shizuno',
    school: '阿知贺女子学院',
    title: '山道之主',
    archetype: '后盘爆发 · 深山夺牌',
    quote: '「进入深山了——这里可是阿知贺的主场！」',
    accentColor: '#14b8a6',
    accentGlow: 'rgba(20, 184, 166, 0.36)',
    badgeBg: 'rgba(13, 148, 136, 0.22)',
    abilities: [
      {
        id: 'shizuno_mountain_run',
        name: '山道加速',
        triggerType: 'passive',
        badgeText: '中后盘强化',
        summary: '余牌 ≤ 40 枚开始加速进张，余牌 ≤ 24 枚进入山巅状态大幅提升有效张与自摸率。',
        ruleDetail:
          '越接近牌山深处越强：剩余 ≤ 40 枚获得有效进张加成，剩余 ≤ 24 枚时大幅提升摸入有效张与听牌后自摸概率。',
      },
      {
        id: 'shizuno_deep_mountain',
        name: '深山夺牌',
        triggerType: 'conditional_form',
        badgeText: '余≤28枚深山',
        summary: '余牌 ≤ 28 枚进入深山操控牌山深处，可挣脱【地狱一向听】，但无法影响天江衣的海底牌。',
        ruleDetail:
          '进入深山后优先从牌山深处抓取好牌并挣脱天江衣【地狱一向听】与普通压制；在天江衣同桌对局中严格保留最后 1 张海底牌不被触碰。',
      },
    ],
  },
  {
    id: 'toki',
    name: '园城寺怜',
    rubyName: 'Onjouji Toki',
    school: '千里山女子高中',
    title: '未来视少女',
    archetype: '未来一巡 · 改写牌流',
    quote: '「一巡之后……我看到了，下一张摸到的是那张牌。」',
    accentColor: '#8b5cf6',
    accentGlow: 'rgba(139, 92, 246, 0.36)',
    badgeBg: 'rgba(124, 58, 237, 0.22)',
    abilities: [
      {
        id: 'toki_one_turn_ahead',
        name: '一巡先',
        triggerType: 'passive',
        badgeText: '未来透视',
        summary: '实时透视自己下一巡将摸到的真实牌张，并预警本巡切出即放铳的危险牌。',
        ruleDetail:
          '玩家视角在底部状态条直接剧透下巡摸牌（严格读取真实牌山，不作弊）；若同桌高鸭稳乃进入深山，未来牌序可能产生扰动。',
      },
      {
        id: 'toki_two_turns_ahead',
        name: '二巡先 · 改写未来',
        triggerType: 'active',
        badgeText: '主动 · 每局1次',
        summary: '每小局限主动发动 1 次：透视未来二巡，并从前方 6 枚牌中锁定最优牌至下次摸牌。',
        ruleDetail:
          '轮到自家出牌时可点击「二巡先」按钮发动：透视下两巡并锁定牌山前 6 枚中最利于和牌或降向听的牌，扭转死局。',
      },
    ],
  },
  {
    id: 'ryuuka',
    name: '清水谷龙华',
    rubyName: 'Shimizudani Ryuuka',
    school: '千里山女子高中',
    title: '千里山大将',
    archetype: '王牌底力 · 膝枕羁绊',
    quote: '「怜在看着我呢……千里山的大将，绝对不会输！」',
    accentColor: '#ec4899',
    accentGlow: 'rgba(236, 72, 153, 0.36)',
    badgeBg: 'rgba(219, 39, 119, 0.2)',
    abilities: [
      {
        id: 'ryuuka_ace',
        name: '王牌底力',
        triggerType: 'passive',
        badgeText: '正统稳健',
        summary: '全程保持顺滑进张与稳定和牌率，无副作用的重装王牌打法。',
        ruleDetail:
          '未听牌时温和提升有效进张权重，听牌后稳定提升自摸率，下限极高。',
      },
      {
        id: 'ryuuka_bond',
        name: '无极天',
        triggerType: 'conditional_form',
        badgeText: '开局35% / 逆风后盘85% / 怜100%',
        summary: '觉醒【无极天】发动役满天资：起手必为役满一向听或两向听，摸牌向役满靠拢并大幅提升自摸率。',
        ruleDetail:
          '每小局开局 35% 概率觉醒（后半程或落后第 1 位 ≥ 6000 点提升至 85%，同桌有园城寺怜时 100% 觉醒）。觉醒期间起手直接构建大三元 / 四暗刻 / 四喜和 / 国士无双的一向听或两向听牌型，获得役满向摸牌加速、大幅提升自摸率，并共享园城寺怜的「一巡先」透视。',
      },
    ],
  },
  {
    id: 'kei',
    name: '荒川憩',
    rubyName: 'Arakawa Kei',
    school: '三箇牧高中',
    title: '个人战亚军',
    archetype: '连击蓄势 · 立直对攻',
    quote: '「节奏已经握在手里了——接下来，一口气拉开分差吧。」',
    accentColor: '#ef4444',
    accentGlow: 'rgba(239, 68, 68, 0.36)',
    badgeBg: 'rgba(220, 38, 38, 0.2)',
    abilities: [
      {
        id: 'kei_momentum',
        name: '亚军之势',
        triggerType: 'passive',
        badgeText: '跨局蓄势 0~3 层',
        summary: '每和牌 1 次叠加 1 层「势」（放铳减 1 层，流局保留）：逐层强化起手向听与进张。',
        ruleDetail:
          '1层起手良形，2层起手必≤2向听，3层起手必1向听且大幅提升摸牌进张、宝牌亲和与自摸率。',
      },
      {
        id: 'kei_unshakable',
        name: '不动心',
        triggerType: 'passive',
        badgeText: '抗压对攻',
        summary: '只要场上有任意对手宣告立直，憩自身的有效进张与自摸概率直接提升至 90%。',
        ruleDetail:
          '面对对手立直施压毫不退缩，对攻阶段进张与听牌自摸概率逆势提升至 90%（真帆临摹按熟练度折算）。',
      },
    ],
  },
  {
    id: 'komaki',
    name: '神代小莳',
    rubyName: 'Jindai Komaki',
    school: '永水女子高中',
    title: '雾岛神女',
    archetype: '随机降神 · 战神护体',
    quote: '「雾岛的神明大人……今天也请借给我力量吧。」',
    accentColor: '#a855f7',
    accentGlow: 'rgba(168, 85, 247, 0.38)',
    badgeBg: 'rgba(147, 51, 234, 0.22)',
    abilities: [
      {
        id: 'komaki_possession',
        name: '雾岛降神',
        triggerType: 'conditional_form',
        badgeText: '开局随机降临',
        summary: '每局随机降临强运之神/役牌之神/战神凭依，或 15% 概率安睡小憩强化下局大神。',
        ruleDetail:
          '【强运之神】起手1向听+宝牌；【役牌之神】起手双役牌对子+成刻加成；【战神凭依】他人立直时触发快速进张且接下来 5 巡打出的牌绝不点炮；【安睡小憩】本局无能力但下局必降临强化大神。',
      },
    ],
  },
  {
    id: 'maho',
    name: '梦乃真帆',
    rubyName: 'Yumeno Maho',
    school: '清澄高中',
    title: '临摹新星',
    archetype: '复刻强敌 · 成长熟练',
    quote: '「哇！前辈的打法好厉害，真帆也试着照样学一次！」',
    accentColor: '#fb7185',
    accentGlow: 'rgba(251, 113, 133, 0.36)',
    badgeBg: 'rgba(225, 29, 72, 0.2)',
    abilities: [
      {
        id: 'maho_mimicry',
        name: '天赋临摹',
        triggerType: 'conditional_form',
        badgeText: '复刻同桌角色',
        summary: '每小局从同桌 3 位对手中随机临摹 1 人的核心超能力（首次 80% 熟练，再次临摹 100%）。',
        ruleDetail:
          '可完整体验被临摹角色的核心机制与专属提示（如原村和最优标、美穗子红危标、园城寺怜一巡先/二巡先、天江衣气场感应等）；同一场内第 2 次临摹同一角色熟练度拉满至 100%！',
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

/** 联机开房专用：将 1~4 位真人玩家与空位 AI 组合成 4 人随机风位牌桌 */
export function buildMultiplayerSeats(
  humanPlayers: { clientId: string; displayName: string; characterId: CharacterId }[],
  startingPoints: number,
  allowDuplicateAiCharacters: boolean,
): { seats: SeatedPlayer[]; seatByClientId: Record<string, number> } {
  const clampedHumans = humanPlayers.slice(0, 4);
  const usedIds = new Set<CharacterId>(
    allowDuplicateAiCharacters ? [] : clampedHumans.map((h) => h.characterId),
  );
  const aiNeeded = Math.max(0, 4 - clampedHumans.length);
  const availableAi = shuffle(
    allowDuplicateAiCharacters
      ? [...CHARACTERS]
      : CHARACTERS.filter((c) => !usedIds.has(c.id)),
  );

  const aiChars: CharacterProfile[] = [];
  for (let i = 0; i < aiNeeded; i++) {
    aiChars.push(
      availableAi[i] ?? CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)],
    );
  }

  const randomizedWinds = shuffle(SEAT_WINDS);
  const rawPlayers: (Omit<SeatedPlayer, 'seatWind'> & { clientId?: string })[] = [
    ...clampedHumans.map((h) => ({
      clientId: h.clientId,
      isHuman: true,
      displayName: h.displayName,
      character: CHARACTER_MAP[h.characterId],
      points: startingPoints,
    })),
    ...aiChars.map((char, idx) => ({
      isHuman: false,
      displayName: `AI ${idx + 1} · ${char.name}`,
      character: char,
      points: startingPoints,
    })),
  ];

  const withWinds = rawPlayers.map((p, idx) => ({
    ...p,
    seatWind: randomizedWinds[idx],
  }));

  const ordered = SEAT_WINDS.map((w) => withWinds.find((p) => p.seatWind === w)!);
  const seatByClientId: Record<string, number> = {};
  ordered.forEach((entry, seatIdx) => {
    if (entry.clientId) {
      seatByClientId[entry.clientId] = seatIdx;
    }
  });

  const seats: SeatedPlayer[] = ordered.map(({ clientId: _cid, ...rest }) => rest);
  return { seats, seatByClientId };
}

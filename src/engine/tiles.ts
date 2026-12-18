export interface TileInstance {
  /** 136 张牌的唯一编号 */
  id: string;
  /** 渲染用牌面编码，例如 1m, 0p(赤5p), 7z(中) */
  code: string;
  /** 0..33 标准化牌种索引: 0-8萬, 9-17筒, 18-26索, 27-33東南西北白發中 */
  kind: number;
  /** 是否为赤宝牌 */
  isRed: boolean;
}

const SUITS = ['m', 'p', 's'] as const;
const KANJI_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_LABELS = ['東', '南', '西', '北', '白', '發', '中'];

export function kindToCode(kind: number, isRed = false): string {
  if (kind >= 27) {
    return `${kind - 26}z`;
  }
  const suit = SUITS[Math.floor(kind / 9)];
  const num = (kind % 9) + 1;
  if (isRed && num === 5) {
    return `0${suit}`;
  }
  return `${num}${suit}`;
}

export function kindToLabel(kind: number): string {
  if (kind >= 27) {
    return HONOR_LABELS[kind - 27] ?? '?';
  }
  const suitIdx = Math.floor(kind / 9);
  const num = kind % 9;
  const suitName = suitIdx === 0 ? '萬' : suitIdx === 1 ? '筒' : '索';
  return `${KANJI_NUMS[num]}${suitName}`;
}

export function isTerminalOrHonor(kind: number): boolean {
  if (kind >= 27) return true;
  const num = kind % 9;
  return num === 0 || num === 8;
}

export function isSimple(kind: number): boolean {
  return !isTerminalOrHonor(kind);
}

/** 宝牌指示牌 -> 实际宝牌牌种 */
export function doraKindFromIndicator(indicatorKind: number): number {
  if (indicatorKind < 27) {
    const suitBase = Math.floor(indicatorKind / 9) * 9;
    const num = indicatorKind % 9;
    return suitBase + ((num + 1) % 9);
  }
  // 东南西北循环 (27..30)
  if (indicatorKind <= 30) {
    return 27 + ((indicatorKind - 27 + 1) % 4);
  }
  // 白发中循环 (31..33)
  return 31 + ((indicatorKind - 31 + 1) % 3);
}

/** 生成标准 136 张立直麻将牌山 */
export function createFullDeck(useRedDora: boolean): TileInstance[] {
  const deck: TileInstance[] = [];
  for (let kind = 0; kind < 34; kind++) {
    const isFiveSuit = kind === 4 || kind === 13 || kind === 22;
    for (let copy = 0; copy < 4; copy++) {
      const isRed = useRedDora && isFiveSuit && copy === 0;
      const code = kindToCode(kind, isRed);
      deck.push({
        id: `${kind}_${copy}_${isRed ? 'r' : 'n'}`,
        code,
        kind,
        isRed,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck: TileInstance[]): TileInstance[] {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sortTiles(tiles: TileInstance[]): TileInstance[] {
  return [...tiles].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind - b.kind;
    if (a.isRed !== b.isRed) return a.isRed ? 1 : -1;
    return a.id.localeCompare(b.id);
  });
}

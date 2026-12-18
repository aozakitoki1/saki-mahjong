import type { CSSProperties } from 'react';

export interface MahjongTileProps {
  /** 如 1m..9m, 0m(赤5m), 1p..9p, 0p, 1s..9s, 0s, 1z(東)..7z(中), 或 'back' */
  code: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** standing: 自家立起的手牌（露出顶部三层厚边）; flat: 平放在牌河/宝牌区的牌 */
  pose?: 'standing' | 'flat';
  /** 用于上家/下家牌河横放及对家倒放 */
  rotate?: 'none' | 'cw' | 'ccw' | 'upside';
  interactive?: boolean;
  highlighted?: boolean;
  onClick?: () => void;
  style?: CSSProperties;
}

const KANJI_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const INK_BLACK = '#16181c';
const INK_RED = '#b01c1c';
const INK_GREEN = '#146b3a';

/** 天凤高清晰筒子：大牌与小牌都保证极高辨识度 */
function renderPinCircle(
  cx: number,
  cy: number,
  r: number,
  color: string,
  key: string,
  compact: boolean,
) {
  if (compact) {
    return (
      <g key={key}>
        <circle cx={cx} cy={cy} r={r} fill={color} />
        <circle cx={cx} cy={cy} r={r * 0.64} fill="#ffffff" />
        <circle cx={cx} cy={cy} r={r * 0.4} fill={color} />
      </g>
    );
  }
  return (
    <g key={key}>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.72} fill="#ffffff" />
      <circle cx={cx} cy={cy} r={r * 0.54} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.24} fill="#ffffff" />
      <circle cx={cx} cy={cy} r={r * 0.11} fill={color} />
    </g>
  );
}

/** 传统写实大一筒 */
function renderOnePin(isRed: boolean) {
  const ring = isRed ? INK_RED : INK_BLACK;
  const petals = Array.from({ length: 8 }, (_, i) => {
    const a = (i * 45 * Math.PI) / 180;
    const x = 24 + Math.cos(a) * 11.4;
    const y = 31 + Math.sin(a) * 11.4;
    return <circle key={i} cx={x} cy={y} r={2.2} fill="#f3f4f6" />;
  });
  return (
    <g>
      <circle cx={24} cy={31} r={16.5} fill={ring} />
      <circle cx={24} cy={31} r={14.5} fill="none" stroke="#f3f4f6" strokeWidth={1.2} />
      <circle cx={24} cy={31} r={12.8} fill={isRed ? INK_RED : INK_GREEN} />
      {petals}
      <circle cx={24} cy={31} r={8.2} fill="#f3f4f6" />
      <circle cx={24} cy={31} r={6.5} fill={INK_RED} />
      <circle cx={24} cy={31} r={3.6} fill="none" stroke="#f3f4f6" strokeWidth={1.1} />
      <circle cx={24} cy={31} r={1.4} fill="#f3f4f6" />
    </g>
  );
}

/** 严格按日本传统麻将黑红配色（与参考图完全一致） */
const PIN_LAYOUTS: Record<number, { x: number; y: number; color: string; r: number }[]> = {
  2: [
    { x: 24, y: 17.5, color: INK_BLACK, r: 9.2 },
    { x: 24, y: 44.5, color: INK_BLACK, r: 9.2 },
  ],
  3: [
    { x: 13.5, y: 13.5, color: INK_BLACK, r: 7.5 },
    { x: 24, y: 31, color: INK_RED, r: 7.5 },
    { x: 34.5, y: 48.5, color: INK_BLACK, r: 7.5 },
  ],
  4: [
    { x: 14.5, y: 17.5, color: INK_BLACK, r: 8.1 },
    { x: 33.5, y: 17.5, color: INK_BLACK, r: 8.1 },
    { x: 14.5, y: 44.5, color: INK_BLACK, r: 8.1 },
    { x: 33.5, y: 44.5, color: INK_BLACK, r: 8.1 },
  ],
  5: [
    { x: 13.5, y: 14.5, color: INK_BLACK, r: 7.2 },
    { x: 34.5, y: 14.5, color: INK_BLACK, r: 7.2 },
    { x: 24, y: 31, color: INK_RED, r: 7.2 },
    { x: 13.5, y: 47.5, color: INK_BLACK, r: 7.2 },
    { x: 34.5, y: 47.5, color: INK_BLACK, r: 7.2 },
  ],
  6: [
    { x: 14.5, y: 13.5, color: INK_GREEN, r: 7 },
    { x: 33.5, y: 13.5, color: INK_GREEN, r: 7 },
    { x: 14.5, y: 33.5, color: INK_RED, r: 7 },
    { x: 33.5, y: 33.5, color: INK_RED, r: 7 },
    { x: 14.5, y: 49.5, color: INK_RED, r: 7 },
    { x: 33.5, y: 49.5, color: INK_RED, r: 7 },
  ],
  7: [
    { x: 12.2, y: 10.5, color: INK_BLACK, r: 6.1 },
    { x: 24, y: 15.8, color: INK_BLACK, r: 6.1 },
    { x: 35.8, y: 21.1, color: INK_BLACK, r: 6.1 },
    { x: 14.5, y: 35.5, color: INK_RED, r: 6.7 },
    { x: 33.5, y: 35.5, color: INK_RED, r: 6.7 },
    { x: 14.5, y: 50.2, color: INK_RED, r: 6.7 },
    { x: 33.5, y: 50.2, color: INK_RED, r: 6.7 },
  ],
  8: [
    { x: 14.5, y: 10.5, color: INK_BLACK, r: 6.2 },
    { x: 33.5, y: 10.5, color: INK_BLACK, r: 6.2 },
    { x: 14.5, y: 24.2, color: INK_BLACK, r: 6.2 },
    { x: 33.5, y: 24.2, color: INK_BLACK, r: 6.2 },
    { x: 14.5, y: 37.8, color: INK_BLACK, r: 6.2 },
    { x: 33.5, y: 37.8, color: INK_BLACK, r: 6.2 },
    { x: 14.5, y: 51.5, color: INK_BLACK, r: 6.2 },
    { x: 33.5, y: 51.5, color: INK_BLACK, r: 6.2 },
  ],
  9: [
    { x: 11.2, y: 12.8, color: INK_BLACK, r: 6.1 },
    { x: 24, y: 12.8, color: INK_BLACK, r: 6.1 },
    { x: 36.8, y: 12.8, color: INK_BLACK, r: 6.1 },
    { x: 11.2, y: 31, color: INK_RED, r: 6.1 },
    { x: 24, y: 31, color: INK_RED, r: 6.1 },
    { x: 36.8, y: 31, color: INK_RED, r: 6.1 },
    { x: 11.2, y: 49.2, color: INK_BLACK, r: 6.1 },
    { x: 24, y: 49.2, color: INK_BLACK, r: 6.1 },
    { x: 36.8, y: 49.2, color: INK_BLACK, r: 6.1 },
  ],
};

/** 参考图同款：白芯双节镂空竹杠（外色描边 + 白芯高光 + 中节凸环） */
function renderBamboo(x: number, y: number, h: number, color: string, key: string) {
  const mid = y + h / 2;
  return (
    <g key={key}>
      {/* 竹体轮廓 */}
      <rect x={x - 3} y={y + 0.5} width={6} height={h - 1} rx={2.4} fill={color} />
      {/* 上下节凸帽 */}
      <rect x={x - 3.6} y={y} width={7.2} height={2.4} rx={1.1} fill={color} />
      <rect x={x - 3.6} y={y + h - 2.4} width={7.2} height={2.4} rx={1.1} fill={color} />
      {/* 中节凸环 */}
      <rect x={x - 3.8} y={mid - 1.3} width={7.6} height={2.6} rx={1.1} fill={color} />
      {/* 白芯镂空竹腔 */}
      <rect x={x - 1.15} y={y + 2.4} width={2.3} height={Math.max(2, h / 2 - 4)} rx={0.9} fill="#f4f5f7" />
      <rect x={x - 1.15} y={mid + 1.6} width={2.3} height={Math.max(2, h / 2 - 4)} rx={0.9} fill="#f4f5f7" />
      <line x1={x - 2.2} y1={mid} x2={x + 2.2} y2={mid} stroke="#f4f5f7" strokeWidth={0.9} />
    </g>
  );
}

/** 参考图同款：八索上 W 下 M 镂空竹纹 */
function renderEightSou(color: string) {
  return (
    <g>
      {renderBamboo(10.5, 7, 20.5, color, 'tl')}
      {renderBamboo(37.5, 7, 20.5, color, 'tr')}
      {/* 上 W 折竹（白芯描边） */}
      <path d="M13 24 L24 14 L35 24" fill="none" stroke={color} strokeWidth={5.2} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 24 L24 14 L35 24" fill="none" stroke="#f4f5f7" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      {/* 下 M 折竹（白芯描边） */}
      <path d="M13 38 L24 48 L35 38" fill="none" stroke={color} strokeWidth={5.2} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 38 L24 48 L35 38" fill="none" stroke="#f4f5f7" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      {renderBamboo(10.5, 34.5, 20.5, color, 'bl')}
      {renderBamboo(37.5, 34.5, 20.5, color, 'br')}
    </g>
  );
}

/** 清晰传统一索鸟纹 */
function renderOneSou() {
  return (
    <g>
      <circle cx={24} cy={14} r={5.2} fill={INK_GREEN} />
      <path d="M28.5 13 L34 14.8 L28.2 16.8 Z" fill={INK_RED} />
      <circle cx={25.8} cy={13.2} r={1.2} fill="#f4f5f7" />
      <path d="M12 27.5 Q18 19 24 21 Q30 19 36 27.5 Q31 36 24 37.5 Q17 36 12 27.5 Z" fill={INK_GREEN} />
      <path d="M16 27.5 Q24 23 32 27.5" fill="none" stroke="#f4f5f7" strokeWidth={1.8} strokeLinecap="round" />
      <path d="M24 35 L11.5 52 Q18 55 24 53 Q30 55 36.5 52 Z" fill={INK_GREEN} />
      <circle cx={17.5} cy={47.5} r={2.4} fill={INK_RED} />
      <circle cx={24} cy={49.5} r={2.6} fill={INK_RED} />
      <circle cx={30.5} cy={47.5} r={2.4} fill={INK_RED} />
    </g>
  );
}

function renderSou(num: number, isRed: boolean) {
  const g = isRed ? INK_RED : INK_GREEN;
  const r = INK_RED;

  if (num === 1) return renderOneSou();
  if (num === 8) return renderEightSou(g);
  if (num === 2) {
    return (
      <g>
        {renderBamboo(24, 8, 20, g, 'a')}
        {renderBamboo(24, 34, 20, g, 'b')}
      </g>
    );
  }
  if (num === 3) {
    return (
      <g>
        {renderBamboo(24, 8, 20, g, 'a')}
        {renderBamboo(14.5, 34, 20, g, 'b')}
        {renderBamboo(33.5, 34, 20, g, 'c')}
      </g>
    );
  }
  if (num === 4) {
    return (
      <g>
        {renderBamboo(14.5, 8, 20, g, 'a')}
        {renderBamboo(33.5, 8, 20, g, 'b')}
        {renderBamboo(14.5, 34, 20, g, 'c')}
        {renderBamboo(33.5, 34, 20, g, 'd')}
      </g>
    );
  }
  if (num === 5) {
    return (
      <g>
        {renderBamboo(12, 8, 20, g, 'a')}
        {renderBamboo(36, 8, 20, g, 'b')}
        {renderBamboo(24, 21, 20, r, 'c')}
        {renderBamboo(12, 34, 20, g, 'd')}
        {renderBamboo(36, 34, 20, g, 'e')}
      </g>
    );
  }
  if (num === 6) {
    return (
      <g>
        {renderBamboo(11.5, 8, 20, g, 'a')}
        {renderBamboo(24, 8, 20, g, 'b')}
        {renderBamboo(36.5, 8, 20, g, 'c')}
        {renderBamboo(11.5, 34, 20, g, 'd')}
        {renderBamboo(24, 34, 20, g, 'e')}
        {renderBamboo(36.5, 34, 20, g, 'f')}
      </g>
    );
  }
  if (num === 7) {
    return (
      <g>
        {renderBamboo(24, 5.5, 14, r, 'a')}
        {renderBamboo(11.5, 23, 15, g, 'b')}
        {renderBamboo(24, 23, 15, g, 'c')}
        {renderBamboo(36.5, 23, 15, g, 'd')}
        {renderBamboo(11.5, 41, 15, g, 'e')}
        {renderBamboo(24, 41, 15, g, 'f')}
        {renderBamboo(36.5, 41, 15, g, 'g')}
      </g>
    );
  }
  /* 九索：与参考图一致，左绿中红右绿三列白芯竹节 */
  return (
    <g>
      {renderBamboo(11, 6, 14.5, g, 'a')}
      {renderBamboo(24, 6, 14.5, r, 'b')}
      {renderBamboo(37, 6, 14.5, g, 'c')}
      {renderBamboo(11, 23.7, 14.5, g, 'd')}
      {renderBamboo(24, 23.7, 14.5, r, 'e')}
      {renderBamboo(37, 23.7, 14.5, g, 'f')}
      {renderBamboo(11, 41.5, 14.5, g, 'g')}
      {renderBamboo(24, 41.5, 14.5, r, 'h')}
      {renderBamboo(37, 41.5, 14.5, g, 'i')}
    </g>
  );
}

const CALLIGRAPHY_FONT = "'Noto Serif SC', 'STZhongsong', 'Songti SC', serif";
const MANZU_FONT = "'STLiti', 'FZShuTi', 'STXingkai', serif";

function renderTileFace(code: string, compact: boolean) {
  const isRed = code.startsWith('0');
  const suit = code.slice(-1);
  const num = isRed ? 5 : Number(code.slice(0, -1));

  if (suit === 'm') {
    return (
      <g>
        <text
          x={24}
          y={26.5}
          textAnchor="middle"
          fontSize={compact ? 28 : 27}
          fontWeight={400}
          fill={isRed ? INK_RED : INK_BLACK}
          fontFamily={MANZU_FONT}
        >
          {KANJI_NUMS[num]}
        </text>
        <text
          x={24}
          y={55}
          textAnchor="middle"
          fontSize={compact ? 31 : 30}
          fontWeight={400}
          fill={INK_RED}
          fontFamily={MANZU_FONT}
        >
          萬
        </text>
      </g>
    );
  }

  if (suit === 'p') {
    if (num === 1) return renderOnePin(isRed);
    const dots = PIN_LAYOUTS[num] ?? [];
    return (
      <g>
        {dots.map((d, idx) =>
          renderPinCircle(d.x, d.y, d.r, isRed ? INK_RED : d.color, `p-${idx}`, compact),
        )}
      </g>
    );
  }

  if (suit === 's') {
    return renderSou(num, isRed);
  }

  if (suit === 'z') {
    /* 纯净无框日麻白板 */
    if (num === 5) return null;

    const honors: Record<number, { char: string; color: string }> = {
      1: { char: '東', color: INK_BLACK },
      2: { char: '南', color: INK_BLACK },
      3: { char: '西', color: INK_BLACK },
      4: { char: '北', color: INK_BLACK },
      6: { char: '發', color: INK_GREEN },
      7: { char: '中', color: INK_RED },
    };
    const h = honors[num] ?? { char: '?', color: INK_BLACK };
    return (
      <text
        x={24}
        y={44.5}
        textAnchor="middle"
        fontSize={compact ? 35 : 34}
        fontWeight={900}
        fill={h.color}
        fontFamily={CALLIGRAPHY_FONT}
      >
        {h.char}
      </text>
    );
  }

  return null;
}

export function MahjongTile({
  code,
  size = 'md',
  pose = 'flat',
  rotate = 'none',
  interactive = false,
  highlighted = false,
  onClick,
  style,
}: MahjongTileProps) {
  const isBack = code === 'back';
  const isRed = code.startsWith('0');
  const compact = size === 'xs' || size === 'sm';
  const classNames = [
    'mj-tile',
    `mj-size-${size}`,
    `mj-pose-${pose}`,
    rotate !== 'none' ? `mj-rot-${rotate}` : '',
    isBack ? 'is-back' : 'is-front',
    isRed ? 'is-aka' : '',
    interactive ? 'is-interactive' : '',
    highlighted ? 'is-highlighted' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const inner = isBack ? (
    <span className="mj-back-surface" aria-hidden="true">
      <span className="mj-back-frame" />
    </span>
  ) : (
    <>
      {pose === 'standing' && <span className="mj-standing-top-bevel" aria-hidden="true" />}
      <span className="mj-face-surface">
        <svg className="mj-svg" viewBox="0 0 48 62" aria-hidden="true">
          {renderTileFace(code, compact)}
          {isRed && (
            <g>
              <circle cx={42} cy={6.5} r={2.4} fill="#dc2626" />
              <circle cx={41.3} cy={5.8} r={0.8} fill="#fef08a" />
            </g>
          )}
        </svg>
      </span>
      {pose === 'flat' && <span className="mj-flat-depth-wall" aria-hidden="true" />}
    </>
  );

  if (interactive) {
    return (
      <button type="button" className={classNames} onClick={onClick} style={style} title={code}>
        {inner}
      </button>
    );
  }

  return (
    <div className={classNames} style={style} aria-label={isBack ? '背面麻将牌' : code}>
      {inner}
    </div>
  );
}

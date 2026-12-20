import { useEffect, useState } from 'react';
import type { CharacterProfile } from '../../engine/types';

interface CharacterPortraitProps {
  character: CharacterProfile;
  customUrl?: string;
  customAvatarUrl?: string;
  variant?: 'panel' | 'hero' | 'card' | 'avatar';
}

const PORTRAIT_THEMES: Record<
  CharacterProfile['id'],
  { bg: string; ribbon: string; kanji: string; sub: string }
> = {
  saki: {
    bg: 'linear-gradient(160deg, #e0f2fe 0%, #bae6fd 52%, #dbeafe 100%)',
    ribbon: '#0284c7',
    kanji: '咲',
    sub: 'KIYOSUMI · 01',
  },
  yuuki: {
    bg: 'linear-gradient(160deg, #ffedd5 0%, #fed7aa 52%, #fef3c7 100%)',
    ribbon: '#ea580c',
    kanji: '優',
    sub: 'KIYOSUMI · 02',
  },
  nodoka: {
    bg: 'linear-gradient(160deg, #fce7f3 0%, #fbcfe8 52%, #ede9fe 100%)',
    ribbon: '#db2777',
    kanji: '和',
    sub: 'KIYOSUMI · 03',
  },
  koromo: {
    bg: 'linear-gradient(160deg, #ede9fe 0%, #ddd6fe 52%, #e0e7ff 100%)',
    ribbon: '#7c3aed',
    kanji: '衣',
    sub: 'RYUUMONBUCHI · 04',
  },
  hisa: {
    bg: 'linear-gradient(160deg, #d1fae5 0%, #a7f3d0 52%, #e0f2fe 100%)',
    ribbon: '#059669',
    kanji: '久',
    sub: 'KIYOSUMI · 05',
  },
  touka: {
    bg: 'linear-gradient(160deg, #fef3c7 0%, #fde68a 52%, #e0f2fe 100%)',
    ribbon: '#d97706',
    kanji: '透',
    sub: 'RYUUMONBUCHI · 06',
  },
  momoko: {
    bg: 'linear-gradient(160deg, #f1f5f9 0%, #e2e8f0 52%, #ede9fe 100%)',
    ribbon: '#64748b',
    kanji: '桃',
    sub: 'TSURUGA · 07',
  },
  mihoko: {
    bg: 'linear-gradient(160deg, #dbeafe 0%, #bfdbfe 52%, #fef9c3 100%)',
    ribbon: '#2563eb',
    kanji: '美',
    sub: 'KAZEKOSHI · 08',
  },
  kuro: {
    bg: 'linear-gradient(160deg, #fef3c7 0%, #fde68a 52%, #ffedd5 100%)',
    ribbon: '#d97706',
    kanji: '玄',
    sub: 'ACHIGA · 09',
  },
  shizuno: {
    bg: 'linear-gradient(160deg, #ccfbf1 0%, #99f6e4 52%, #e0f2fe 100%)',
    ribbon: '#0d9488',
    kanji: '穩',
    sub: 'ACHIGA · 10',
  },
  toki: {
    bg: 'linear-gradient(160deg, #ede9fe 0%, #ddd6fe 52%, #f5f3ff 100%)',
    ribbon: '#7c3aed',
    kanji: '怜',
    sub: 'SENRIYAMA · 11',
  },
  ryuuka: {
    bg: 'linear-gradient(160deg, #fce7f3 0%, #fbcfe8 52%, #ffe4e6 100%)',
    ribbon: '#db2777',
    kanji: '華',
    sub: 'SENRIYAMA · 12',
  },
  kei: {
    bg: 'linear-gradient(160deg, #fee2e2 0%, #fecaca 52%, #ffedd5 100%)',
    ribbon: '#dc2626',
    kanji: '憩',
    sub: 'SANGAMAKI · 13',
  },
  komaki: {
    bg: 'linear-gradient(160deg, #f3e8ff 0%, #e9d5ff 52%, #fce7f3 100%)',
    ribbon: '#9333ea',
    kanji: '蒔',
    sub: 'EISUI · 14',
  },
  maho: {
    bg: 'linear-gradient(160deg, #ffe4e6 0%, #fecdd3 52%, #e0f2fe 100%)',
    ribbon: '#e11d48',
    kanji: '帆',
    sub: 'KIYOSUMI · 15',
  },
};

const EXTENSIONS = ['webp', 'png', 'jpg'] as const;

export function CharacterPortrait({
  character,
  customUrl,
  customAvatarUrl,
  variant = 'panel',
}: CharacterPortraitProps) {
  const [extIndex, setExtIndex] = useState(0);
  const [localFailed, setLocalFailed] = useState(false);
  /** avatar / card 变体优先查找独立 /assets/media/avatars/{id}.*，不存在时自动回退到立绘并裁切头部特写 */
  const preferAvatar = variant === 'avatar' || variant === 'card';
  const [avatarDirDone, setAvatarDirDone] = useState(!preferAvatar);

  useEffect(() => {
    setExtIndex(0);
    setLocalFailed(false);
    setAvatarDirDone(!preferAvatar);
  }, [character.id, customUrl, customAvatarUrl, preferAvatar]);

  const theme = PORTRAIT_THEMES[character.id];
  const usingDedicatedAvatar =
    preferAvatar && (Boolean(customAvatarUrl) || !avatarDirDone);

  const candidateSrc =
    preferAvatar && customAvatarUrl
      ? customAvatarUrl
      : preferAvatar && !avatarDirDone
        ? `/assets/media/avatars/${character.id}.${EXTENSIONS[extIndex]}`
        : customUrl
          ? customUrl
          : !localFailed
            ? `/assets/media/portraits/${character.id}.${EXTENSIONS[extIndex]}`
            : undefined;

  const handleImgError = () => {
    if (preferAvatar && customAvatarUrl) {
      setAvatarDirDone(true);
      setExtIndex(0);
      return;
    }
    if (preferAvatar && !avatarDirDone) {
      if (extIndex + 1 < EXTENSIONS.length) {
        setExtIndex((prev) => prev + 1);
      } else {
        setAvatarDirDone(true);
        setExtIndex(0);
      }
      return;
    }
    if (customUrl) {
      setLocalFailed(true);
      return;
    }
    if (extIndex + 1 < EXTENSIONS.length) {
      setExtIndex((prev) => prev + 1);
    } else {
      setLocalFailed(true);
    }
  };

  const imgClassName =
    preferAvatar && !usingDedicatedAvatar
      ? 'ba-portrait-img is-avatar-headcrop'
      : 'ba-portrait-img';

  return (
    <div
      className={`ba-portrait ba-portrait-${variant}`}
      style={{ background: theme.bg }}
    >
      {/* 碧蓝档案风极简斜线与光环背景纹理 */}
      <svg className="ba-portrait-bg-art" viewBox="0 0 240 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <circle cx="120" cy="112" r="78" fill="none" stroke="#ffffff" strokeOpacity="0.72" strokeWidth="2" />
        <circle cx="120" cy="112" r="62" fill="none" stroke={theme.ribbon} strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="6 6" />
        <line x1="16" y1="265" x2="224" y2="215" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.5" />
      </svg>

      {candidateSrc ? (
        <img
          src={candidateSrc}
          alt={variant === 'avatar' ? `${character.name}头像` : `${character.name}立绘`}
          className={imgClassName}
          onError={handleImgError}
        />
      ) : (
        <div className="ba-portrait-placeholder" aria-hidden="true">
          <div className="ba-halo-glyph" style={{ borderColor: theme.ribbon }}>
            <span style={{ color: theme.ribbon }}>{theme.kanji}</span>
          </div>
          <svg className="ba-silhouette" viewBox="0 0 180 200">
            <circle cx="90" cy="64" r="32" fill="#ffffff" fillOpacity="0.88" />
            <path
              d="M34 196 C36 138, 60 112, 90 112 C120 112, 144 138, 146 196 Z"
              fill="#ffffff"
              fillOpacity="0.88"
            />
            <path
              d="M72 114 L90 144 L108 114"
              fill="none"
              stroke={theme.ribbon}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {variant === 'hero' && (
            <span className="ba-placeholder-tip">
              放入 portraits/{character.id}.png 显示立绘
            </span>
          )}
        </div>
      )}

      {variant === 'hero' && (
        <span className="ba-portrait-code" style={{ color: theme.ribbon }}>
          {theme.sub}
        </span>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';

interface IntroSplashProps {
  onFinish: () => void;
}

/** 《咲 -Saki-》风格纯 CSS/SVG 开场入场动画（零图片视频依赖，点击任意处可跳过） */
export function IntroSplash({ onFinish }: IntroSplashProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 1750);
    const doneTimer = window.setTimeout(() => onFinish(), 2250);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  const handleSkip = () => {
    if (fading) return;
    setFading(true);
    window.setTimeout(() => onFinish(), 320);
  };

  return (
    <div
      className={`saki-intro ${fading ? 'is-fading' : ''}`}
      role="dialog"
      aria-label="咲 -Saki- 开场动画"
      onClick={handleSkip}
    >
      <div className="saki-intro-rays" aria-hidden="true" />
      <div className="saki-intro-ring" aria-hidden="true" />

      <div className="saki-intro-center">
        <div className="saki-intro-diamond">
          <span>咲</span>
        </div>
        <h1 className="saki-intro-title">
          咲 <em>-Saki-</em>
        </h1>
        <p className="saki-intro-sub">清澄高校麻雀部 · 超能力立直麻将</p>
      </div>

      <span className="saki-intro-skip">点击任意处跳过</span>
    </div>
  );
}

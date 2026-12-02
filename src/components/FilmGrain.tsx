import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

/**
 * Film grain bằng SVG feTurbulence, đổi seed mỗi khung hình.
 * Vẽ ở nửa độ phân giải rồi phóng lên để hạt mềm, giống phim hơn.
 */
export const FilmGrain: React.FC<{intensity: number}> = ({intensity}) => {
  const frame = useCurrentFrame();
  if (intensity <= 0) return null;
  const seed = frame % 48;
  const id = `grain-${seed}`;
  return (
    <AbsoluteFill style={{mixBlendMode: 'overlay', opacity: intensity * 4, pointerEvents: 'none'}}>
      <svg width="100%" height="100%" viewBox="0 0 540 960" preserveAspectRatio="none">
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="540" height="960" filter={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};

import React from 'react';
import {AbsoluteFill, Easing, interpolate} from 'remotion';
import type {CameraMove} from '../types';

/**
 * Chuyển động máy quay tinh tế: biên độ nhỏ, easing mềm, không giật.
 * progress: 0 → 1 trong suốt thời gian cảnh hiển thị.
 */
const ease = Easing.bezier(0.37, 0, 0.63, 1);

export const cameraTransform = (move: CameraMove, progress: number): string => {
  const p = ease(Math.min(1, Math.max(0, progress)));
  const lerp = (a: number, b: number) => interpolate(p, [0, 1], [a, b]);
  switch (move) {
    case 'push-in':
      return `scale(${lerp(1.04, 1.13)})`;
    case 'pull-out':
      return `scale(${lerp(1.13, 1.04)})`;
    case 'pan-left':
      return `scale(1.12) translateX(${lerp(3, -3)}%)`;
    case 'pan-right':
      return `scale(1.12) translateX(${lerp(-3, 3)}%)`;
    case 'pan-up':
      return `scale(1.12) translateY(${lerp(2.5, -2.5)}%)`;
    case 'pan-down':
      return `scale(1.12) translateY(${lerp(-2.5, 2.5)}%)`;
    case 'parallax':
      return `scale(${lerp(1.08, 1.14)}) translateX(${lerp(-1.6, 1.6)}%)`;
    case 'static':
    default:
      return 'scale(1.04)';
  }
};

export const CameraMotion: React.FC<{
  move: CameraMove;
  progress: number;
  children: React.ReactNode;
}> = ({move, progress, children}) => {
  const p = ease(Math.min(1, Math.max(0, progress)));
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: cameraTransform(move, progress), transformOrigin: '50% 45%'}}>
        {children}
      </AbsoluteFill>
      {move === 'parallax' ? (
        // Lớp tiền cảnh: vệt sáng mềm trôi ngược chiều, tạo cảm giác chiều sâu.
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(ellipse 60% 40% at 50% 50%, rgba(255,226,180,0.16), rgba(255,226,180,0) 70%)',
            transform: `translateX(${interpolate(p, [0, 1], [8, -8])}%) scale(1.3)`,
            mixBlendMode: 'screen',
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

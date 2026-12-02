import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {TimelineGrade} from '../types';

/** Bộ lọc CSS áp lên footage: ấm, trầm, giảm bão hòa nhẹ. */
export const gradeFilter = (grade: TimelineGrade): string =>
  grade.preset === 'warm-muted'
    ? 'contrast(1.05) saturate(0.82) sepia(0.14) brightness(0.97)'
    : 'contrast(1.03) saturate(0.9) brightness(0.99)';

/** Lớp phủ sau footage: tông ấm ở vùng sáng + vignette. */
export const ColorGradingOverlay: React.FC<{grade: TimelineGrade}> = ({grade}) => (
  <>
    <AbsoluteFill
      style={{
        background:
          grade.preset === 'warm-muted'
            ? 'linear-gradient(180deg, rgba(255,214,170,0.10) 0%, rgba(120,90,60,0.06) 55%, rgba(40,30,25,0.18) 100%)'
            : 'linear-gradient(180deg, rgba(0,0,0,0) 60%, rgba(0,0,0,0.15) 100%)',
        mixBlendMode: 'soft-light',
      }}
    />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 85% 70% at 50% 45%, rgba(0,0,0,0) 55%, rgba(15,10,8,${grade.vignette}) 100%)`,
      }}
    />
  </>
);

/** Lớp tối rất mềm ở vùng phụ đề để chữ trắng luôn đọc được trên footage sáng. */
export const SubtitleScrim: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'linear-gradient(180deg, rgba(12,9,7,0) 52%, rgba(12,9,7,0.42) 70%, rgba(12,9,7,0.46) 78%, rgba(12,9,7,0.2) 92%, rgba(12,9,7,0.1) 100%)',
    }}
  />
);

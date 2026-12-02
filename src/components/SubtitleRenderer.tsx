import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {COLORS, FONTS, SAFE_ZONE, SUBTITLE} from '../styles/tokens';
import type {SubtitleCue} from '../types';

/**
 * Phụ đề nằm trọn trong vùng an toàn: neo đáy tại SAFE_ZONE.bottom,
 * dòng chữ mọc lên trên, không bao giờ tràn sang cột nút bên phải.
 * plain=true: bỏ bóng đổ (dùng cho QC đo pixel).
 */
export const SubtitleRenderer: React.FC<{cues: SubtitleCue[]; plain?: boolean}> = ({cues, plain}) => {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const f = SUBTITLE.fadeFrames;
  const opacity = interpolate(
    frame,
    [cue.startFrame, cue.startFrame + f, cue.endFrame - f, cue.endFrame],
    [0, 1, 1, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const rise = interpolate(frame, [cue.startFrame, cue.startFrame + f * 2], [10, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        style={{
          position: 'absolute',
          left: SAFE_ZONE.left,
          right: SAFE_ZONE.right,
          bottom: SAFE_ZONE.bottom,
          display: 'flex',
          justifyContent: 'center',
          opacity,
          transform: `translateY(${rise}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.body,
            fontWeight: 600,
            fontSize: SUBTITLE.fontSize,
            lineHeight: SUBTITLE.lineHeight,
            color: COLORS.subtitle,
            textAlign: 'center',
            maxWidth: '100%',
            overflowWrap: 'break-word',
            whiteSpace: 'pre-line', // xuống dòng do pipeline chọn theo cụm từ tiếng Việt
            letterSpacing: 0.2,
            textShadow: plain
              ? 'none'
              : '0 2px 10px rgba(0,0,0,0.55), 0 0 2px rgba(0,0,0,0.6)',
          }}
        >
          {cue.text}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Khung hiển thị vùng an toàn (chỉ để xem trong Studio). */
export const SafeZoneGuide: React.FC = () => (
  <AbsoluteFill style={{pointerEvents: 'none'}}>
    <div
      style={{
        position: 'absolute',
        top: SAFE_ZONE.top,
        bottom: SAFE_ZONE.bottom,
        left: SAFE_ZONE.left,
        right: SAFE_ZONE.right,
        border: `3px dashed ${COLORS.green}`,
      }}
    />
  </AbsoluteFill>
);

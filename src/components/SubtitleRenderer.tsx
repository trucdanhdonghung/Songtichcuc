import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {COLORS, FONTS, SAFE_ZONE, SUBTITLE} from '../styles/tokens';
import type {SubtitleVariant} from '../styles/presets';
import type {SubtitleCue} from '../types';

/**
 * Kiểu có tấm nền theo dòng (plate/paper/band): lùi vào bằng đúng phần đệm ngang của tấm nền
 * để nền không tràn khỏi vùng an toàn, và thu nhỏ chữ tương ứng để câu vừa 2 dòng như kiểu mặc định.
 */
const PLATE_PAD_X = 16;
const PLATE_FONT = Math.floor((SUBTITLE.fontSize * (1080 - SAFE_ZONE.left - SAFE_ZONE.right - 2 * PLATE_PAD_X)) / (1080 - SAFE_ZONE.left - SAFE_ZONE.right));
const isPlate = (v: SubtitleVariant) => v === 'plate' || v === 'paper' || v === 'band';

const variantStyle = (variant: SubtitleVariant, accent: string, plain?: boolean): {box: React.CSSProperties; text: React.CSSProperties} => {
  const shadow = plain ? 'none' : '0 2px 10px rgba(0,0,0,0.55), 0 0 2px rgba(0,0,0,0.6)';
  const plate = (background: string): React.CSSProperties => ({
    background,
    fontSize: PLATE_FONT,
    padding: `4px ${PLATE_PAD_X}px 6px`,
    borderRadius: 8,
    boxDecorationBreak: 'clone',
    WebkitBoxDecorationBreak: 'clone',
  });
  switch (variant) {
    case 'strip':
      return {
        box: {width: '100%', background: 'rgba(10,9,8,0.86)', borderTop: '2px solid #e9e1cf', borderBottom: '2px solid #e9e1cf', padding: '14px 0 16px'},
        text: {color: '#f3eee4'},
      };
    case 'plate':
      return {box: {}, text: {...plate('rgba(12,10,8,0.74)'), color: COLORS.subtitle}};
    case 'paper':
      return {box: {}, text: {...plate('rgba(243,240,232,0.95)'), color: COLORS.ink}};
    case 'band':
      return {box: {}, text: {...plate(accent), borderRadius: 2, color: '#EDE4D0'}};
    case 'rule':
      return {box: {borderTop: `5px solid ${accent}`, paddingTop: 16}, text: {color: COLORS.subtitle, textShadow: shadow}};
    case 'soft':
    default:
      return {box: {}, text: {color: COLORS.subtitle, textShadow: shadow}};
  }
};

/**
 * Phụ đề nằm trọn trong vùng an toàn: neo đáy tại SAFE_ZONE.bottom,
 * dòng chữ mọc lên trên, không bao giờ tràn sang cột nút bên phải.
 * variant: kiểu phụ đề theo preset style. plain=true: bỏ bóng đổ (dùng cho QC đo pixel).
 */
export const SubtitleRenderer: React.FC<{cues: SubtitleCue[]; plain?: boolean; variant?: SubtitleVariant; accent?: string}> = ({
  cues,
  plain,
  variant = 'soft',
  accent = COLORS.green,
}) => {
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
  const inset = isPlate(variant) ? PLATE_PAD_X : 0;
  const v = variantStyle(variant, accent, plain);
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        style={{
          position: 'absolute',
          left: SAFE_ZONE.left + inset,
          right: SAFE_ZONE.right + inset,
          bottom: SAFE_ZONE.bottom + (isPlate(variant) ? 8 : 0),
          display: 'flex',
          justifyContent: 'center',
          opacity,
          transform: `translateY(${rise}px)`,
        }}
      >
        <div style={{maxWidth: '100%', textAlign: 'center', ...v.box}}>
          <span
            style={{
              fontFamily: FONTS.body,
              fontWeight: 600,
              fontSize: SUBTITLE.fontSize,
              lineHeight: SUBTITLE.lineHeight,
              overflowWrap: 'break-word',
              whiteSpace: 'pre-line', // xuống dòng do pipeline chọn theo cụm từ tiếng Việt
              letterSpacing: 0.2,
              ...v.text,
            }}
          >
            {cue.text}
          </span>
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

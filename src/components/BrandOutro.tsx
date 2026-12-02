import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {COLORS, FONTS, SAFE_ZONE} from '../styles/tokens';
import type {TimelineOutro} from '../types';

/** Tách theo dấu gạch "–" hoặc theo câu để mỗi ý nằm trọn một dòng. */
const splitDash = (s: string) => s.split(/\s+[–-]\s+/).map((x) => x.trim()).filter(Boolean);
const splitSentences = (s: string) => s.match(/[^.!?…]+[.!?…]?/g)?.map((x) => x.trim()).filter(Boolean) ?? [s];

/**
 * Lời kết thương hiệu: footage tan dần vào nền kem, tên kênh viết tay,
 * đường kẻ xanh mảnh, khẩu hiệu. Mỗi ý một dòng, không để trình duyệt tự ngắt.
 */
export const BrandOutro: React.FC<{outro: TimelineOutro}> = ({outro}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const ease = Easing.bezier(0.33, 0, 0.2, 1);
  const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
  const bg = interpolate(frame, [0, fps * 0.9], [0, 1], {...clamp, easing: ease});
  const appear = (delay: number) => interpolate(frame, [delay, delay + fps * 0.8], [0, 1], {...clamp, easing: ease});
  const lift = (delay: number) => (1 - appear(delay)) * 18;
  const line = appear(fps * 1.0);

  const brandLines = splitDash(outro.brandName);
  const messageLines = splitDash(outro.message.replace(/\.$/, ''));
  const taglineLines = splitSentences(outro.tagline);

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{backgroundColor: COLORS.bgCream, opacity: bg}} />
      <AbsoluteFill
        style={{
          opacity: bg,
          background: `radial-gradient(ellipse 75% 55% at 45% 45%, rgba(255,255,255,0.55), rgba(217,216,212,0.4) 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: SAFE_ZONE.top,
          bottom: SAFE_ZONE.bottom - 100,
          left: SAFE_ZONE.left,
          right: SAFE_ZONE.right,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontFamily: FONTS.body,
            fontSize: 34,
            lineHeight: 1.55,
            letterSpacing: 1,
            color: COLORS.brown,
            opacity: appear(fps * 0.4),
            transform: `translateY(${lift(fps * 0.4)}px)`,
            marginBottom: 64,
          }}
        >
          {messageLines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        <div
          style={{
            fontFamily: FONTS.script,
            fontWeight: 600,
            fontSize: 96,
            lineHeight: 1.12,
            color: COLORS.ink,
            opacity: appear(fps * 0.75),
            transform: `translateY(${lift(fps * 0.75)}px)`,
            whiteSpace: 'nowrap',
          }}
        >
          {brandLines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        <div style={{width: 200 * line, height: 3, backgroundColor: COLORS.green, borderRadius: 2, margin: '44px 0 40px'}} />
        <div
          style={{
            fontFamily: FONTS.body,
            fontSize: 32,
            lineHeight: 1.6,
            color: COLORS.brown,
            opacity: appear(fps * 1.2),
            whiteSpace: 'nowrap',
          }}
        >
          {taglineLines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

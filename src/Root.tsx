import React from 'react';
import {Composition} from 'remotion';
import {CinematicReel} from './compositions/CinematicReel';
import {BRAND, VIDEO} from './styles/tokens';
import type {CinematicReelProps, Timeline} from './types';

/**
 * Timeline mặc định chỉ để mở Remotion Studio khi chưa chọn video.
 * Khi render thật, scripts/render.ts truyền timeline.json qua inputProps.
 */
const studioTimeline: Timeline = {
  version: 1,
  videoId: 'studio-demo',
  title: 'Studio demo',
  fps: VIDEO.fps,
  width: VIDEO.width,
  height: VIDEO.height,
  durationInFrames: 300,
  scenes: [
    {
      id: 's01',
      startFrame: 0,
      durationInFrames: 180,
      asset: {src: 'brand/studio-backdrop.svg', type: 'image', trimStartSeconds: 0, playbackRate: 1, placeholder: true},
      camera: 'push-in',
      transitionIn: 'cut',
      transitionFrames: 0,
    },
  ],
  voice: [],
  voiceProvider: 'none',
  subtitles: [{text: 'Có những bữa cơm, người ta nấu chỉ để chờ một người về.', startFrame: 15, endFrame: 165}],
  music: null,
  outro: {startFrame: 165, durationInFrames: 135, brandName: BRAND.name, message: BRAND.message, tagline: BRAND.tagline},
  grade: {preset: 'warm-muted', grain: 0.06, vignette: 0.45},
  style: 'cinematic-doc',
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="CinematicReel"
    component={CinematicReel}
    width={VIDEO.width}
    height={VIDEO.height}
    fps={VIDEO.fps}
    durationInFrames={studioTimeline.durationInFrames}
    defaultProps={{timeline: studioTimeline, qcMode: 'none', showSafeZone: false} satisfies CinematicReelProps}
    calculateMetadata={({props}) => ({
      durationInFrames: props.timeline.durationInFrames,
      fps: props.timeline.fps,
      width: props.timeline.width,
      height: props.timeline.height,
    })}
  />
);

import React from 'react';
import {Audio, Sequence, interpolate, staticFile} from 'remotion';
import type {TimelineMusic, TimelineVoiceClip} from '../types';

/** VoiceTrack: mỗi cảnh một file lời đọc, đặt đúng khung hình bắt đầu. */
export const VoiceTrack: React.FC<{clips: TimelineVoiceClip[]}> = ({clips}) => (
  <>
    {clips.map((c) => (
      <Sequence key={c.sceneId} name={`Giọng ${c.sceneId}`} from={c.startFrame} durationInFrames={c.durationInFrames}>
        <Audio src={staticFile(c.src)} />
      </Sequence>
    ))}
  </>
);

/**
 * BackgroundMusic: nhạc nền tự hạ âm lượng (ducking) khi có lời đọc,
 * fade-in đầu video và fade-out cuối video.
 */
export const BackgroundMusic: React.FC<{
  music: TimelineMusic;
  voice: TimelineVoiceClip[];
  durationInFrames: number;
  fps: number;
}> = ({music, voice, durationInFrames, fps}) => {
  const ramp = Math.round(fps * 0.4);
  const volumeAt = (f: number) => {
    // Khoảng cách tới đoạn lời đọc gần nhất → nội suy giữa volume và duckedVolume.
    let duck = 0;
    for (const v of voice) {
      const s = v.startFrame;
      const e = v.startFrame + v.durationInFrames;
      if (f >= s && f <= e) {
        duck = 1;
        break;
      }
      const dist = f < s ? s - f : f - e;
      if (dist < ramp) duck = Math.max(duck, 1 - dist / ramp);
    }
    const base = music.volume + (music.duckedVolume - music.volume) * duck;
    const fade = interpolate(f, [0, fps * 1.2, durationInFrames - fps * 1.5, durationInFrames], [0, 1, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    return base * fade;
  };
  return <Audio src={staticFile(music.src)} volume={volumeAt} loop />;
};

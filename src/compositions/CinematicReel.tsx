import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Sequence, cancelRender, continueRender, delayRender} from 'remotion';
import {BackgroundMusic, VoiceTrack} from '../components/AudioTracks';
import {BrandOutro} from '../components/BrandOutro';
import {ColorGradingOverlay, SubtitleScrim} from '../components/ColorGrading';
import {FilmGrain} from '../components/FilmGrain';
import {SceneRenderer} from '../components/SceneRenderer';
import {SafeZoneGuide, SubtitleRenderer} from '../components/SubtitleRenderer';
import {loadFonts} from '../styles/fonts';
import type {CinematicReelProps} from '../types';

const useFonts = () => {
  const [handle] = useState(() => delayRender('Nạp font tiếng Việt'));
  useEffect(() => {
    loadFonts()
      .then(() => continueRender(handle))
      .catch((err) => cancelRender(err));
  }, [handle]);
};

export const CinematicReel: React.FC<CinematicReelProps> = ({timeline, qcMode = 'none', showSafeZone = false}) => {
  useFonts();

  if (qcMode === 'subtitles-only') {
    return (
      <AbsoluteFill style={{backgroundColor: '#000'}}>
        <SubtitleRenderer cues={timeline.subtitles} plain />
      </AbsoluteFill>
    );
  }

  const {outro} = timeline;
  return (
    <AbsoluteFill style={{backgroundColor: '#0b0907'}}>
      <SceneRenderer scenes={timeline.scenes} grade={timeline.grade} fps={timeline.fps} />
      <ColorGradingOverlay grade={timeline.grade} />
      <SubtitleScrim />
      <SubtitleRenderer cues={timeline.subtitles} />
      <Sequence name="Lời kết thương hiệu" from={outro.startFrame} durationInFrames={outro.durationInFrames}>
        <BrandOutro outro={outro} />
      </Sequence>
      <FilmGrain intensity={timeline.grade.grain} />
      <VoiceTrack clips={timeline.voice} />
      {timeline.music ? (
        <BackgroundMusic
          music={timeline.music}
          voice={timeline.voice}
          durationInFrames={timeline.durationInFrames}
          fps={timeline.fps}
        />
      ) : null}
      {showSafeZone ? <SafeZoneGuide /> : null}
    </AbsoluteFill>
  );
};

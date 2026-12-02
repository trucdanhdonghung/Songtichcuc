import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Sequence, cancelRender, continueRender, delayRender} from 'remotion';
import {BackgroundMusic, VoiceTrack} from '../components/AudioTracks';
import {BrandOutro} from '../components/BrandOutro';
import {ColorGradingOverlay, SubtitleScrim, gradeFilter} from '../components/ColorGrading';
import {FilmGrain} from '../components/FilmGrain';
import {SceneRenderer} from '../components/SceneRenderer';
import {StyleFilterDefs, StyleOverlay, StyledFootage} from '../components/StyleLayer';
import {SafeZoneGuide, SubtitleRenderer} from '../components/SubtitleRenderer';
import {loadFonts} from '../styles/fonts';
import {DEFAULT_STYLE, getStyle} from '../styles/presets';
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

  const preset = getStyle(timeline.style);
  const isDefault = preset.id === DEFAULT_STYLE;

  if (qcMode === 'subtitles-only') {
    return (
      <AbsoluteFill style={{backgroundColor: '#000'}}>
        <SubtitleRenderer cues={timeline.subtitles} plain variant={preset.subtitle} accent={preset.accent} />
      </AbsoluteFill>
    );
  }

  const {outro, fps} = timeline;
  const grain = preset.grain ?? timeline.grade.grain;
  const vignette = preset.vignette ?? timeline.grade.vignette;
  return (
    <AbsoluteFill style={{backgroundColor: '#0b0907'}}>
      {isDefault ? (
        <>
          <SceneRenderer scenes={timeline.scenes} filter={gradeFilter(timeline.grade)} fps={fps} />
          <ColorGradingOverlay grade={timeline.grade} />
        </>
      ) : (
        <>
          <StyleFilterDefs preset={preset} fps={fps} />
          <StyledFootage preset={preset} fps={fps}>
            <SceneRenderer scenes={timeline.scenes} fps={fps} />
          </StyledFootage>
          <StyleOverlay preset={preset} vignette={vignette} fps={fps} />
        </>
      )}
      {preset.scrim ? <SubtitleScrim /> : null}
      <SubtitleRenderer cues={timeline.subtitles} variant={preset.subtitle} accent={preset.accent} />
      <Sequence name="Lời kết thương hiệu" from={outro.startFrame} durationInFrames={outro.durationInFrames}>
        <BrandOutro outro={outro} />
      </Sequence>
      <FilmGrain intensity={grain} />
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

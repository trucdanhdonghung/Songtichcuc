import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import type {TimelineGrade, TimelineScene} from '../types';
import {CameraMotion} from './CameraMotion';
import {gradeFilter} from './ColorGrading';

const SceneLayer: React.FC<{scene: TimelineScene; grade: TimelineGrade; fps: number}> = ({scene, grade, fps}) => {
  const frame = useCurrentFrame(); // tính từ lúc lớp cảnh xuất hiện (kể cả phần chồng lấn)
  const total = scene.durationInFrames + scene.transitionFrames;
  const progress = frame / Math.max(1, total);

  // Crossfade: cảnh mới hiện dần đè lên cảnh cũ.
  const opacity =
    scene.transitionIn === 'crossfade' && scene.transitionFrames > 0
      ? interpolate(frame, [0, scene.transitionFrames], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : 1;

  const media =
    scene.asset.type === 'video' ? (
      <OffthreadVideo
        src={staticFile(scene.asset.src)}
        muted
        trimBefore={Math.round(scene.asset.trimStartSeconds * fps)}
        playbackRate={scene.asset.playbackRate}
        style={{width: '100%', height: '100%', objectFit: 'cover'}}
      />
    ) : (
      <Img src={staticFile(scene.asset.src)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
    );

  return (
    <AbsoluteFill style={{opacity, filter: gradeFilter(grade)}}>
      <CameraMotion move={scene.camera} progress={progress}>
        {media}
      </CameraMotion>
    </AbsoluteFill>
  );
};

/** Lớp đen mờ dần ở ranh giới cảnh khi dùng dip-to-black. */
const DipToBlack: React.FC<{frames: number}> = ({frames}) => {
  const frame = useCurrentFrame();
  const half = frames / 2;
  const opacity = interpolate(frame, [0, half, frames], [0, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return <AbsoluteFill style={{backgroundColor: '#0b0907', opacity}} />;
};

export const SceneRenderer: React.FC<{scenes: TimelineScene[]; grade: TimelineGrade; fps: number}> = ({
  scenes,
  grade,
  fps,
}) => (
  <AbsoluteFill style={{backgroundColor: '#0b0907'}}>
    {scenes.map((scene) => {
      const overlap = scene.transitionIn === 'crossfade' ? scene.transitionFrames : 0;
      return (
        <Sequence
          key={scene.id}
          name={`Cảnh ${scene.id}`}
          from={scene.startFrame - overlap}
          durationInFrames={scene.durationInFrames + overlap}
        >
          <SceneLayer scene={{...scene, transitionFrames: overlap}} grade={grade} fps={fps} />
        </Sequence>
      );
    })}
    {scenes
      .filter((s) => s.transitionIn === 'dip-to-black' && s.transitionFrames > 0)
      .map((s) => (
        <Sequence
          key={`dip-${s.id}`}
          name={`Dip ${s.id}`}
          from={s.startFrame - Math.round(s.transitionFrames / 2)}
          durationInFrames={s.transitionFrames}
        >
          <DipToBlack frames={s.transitionFrames} />
        </Sequence>
      ))}
  </AbsoluteFill>
);

import React from 'react';
import {AbsoluteFill, Freeze, useCurrentFrame} from 'remotion';
import type {Look, StylePreset} from '../styles/presets';
import {VIDEO} from '../styles/tokens';

/**
 * Lớp style áp lên footage (xem src/styles/presets.ts).
 * - StyleFilterDefs: định nghĩa SVG filter cho chất liệu (tram, chấm, mực, giấy…).
 * - StyledFootage: bọc footage, áp lọc + rung khung + nhấp nháy + lấy mẫu chuyển động.
 * - StyleOverlay: lớp phủ màu, vignette, vạch quét, mờ tilt-shift, vết xước, khung chiếu.
 * Mọi thứ là hàm thuần của số khung hình → render lặp lại cho kết quả giống hệt.
 */

/** Số giả ngẫu nhiên ổn định theo đầu vào. */
const rand = (n: number) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
};
const f3 = (n: number) => n.toFixed(3);
const mix = (a: string, b: string, t: number) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);

const LUM = '0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0 0 0 1 0';
const RED_TO_GREY_OPAQUE = '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1';
const svgUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

/** Ô ma trận Bayer 4×4 (lưu 1 − ngưỡng). */
const bayerTile = (cell: number) => {
  const m = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const rects = m
    .map((v, i) => {
      const g = Math.round((1 - (v + 0.5) / 16) * 255);
      return `<rect x="${(i % 4) * cell}" y="${Math.floor(i / 4) * cell}" width="${cell}" height="${cell}" fill="rgb(${g},${g},${g})"/>`;
    })
    .join('');
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell * 4}" height="${cell * 4}" shape-rendering="crispEdges">${rects}</svg>`);
};
/** Ô chấm tram tròn: tâm đen → góc trắng (chấm mực lớn dần khi vùng tối hơn). */
const dotTile = (cell: number) =>
  svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${cell}"><defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.71"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient></defs><rect width="${cell}" height="${cell}" fill="url(#g)"/></svg>`,
  );
/** Ô tram đường ngang. */
const lineTile = (period: number) =>
  svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="4" height="${period}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="0.5" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="4" height="${period}" fill="url(#g)"/></svg>`,
  );

/** Hai màu ink/paper theo từng kênh cho feFuncX type=discrete|table. */
const Channels: React.FC<{type: 'discrete' | 'table'; values: number[][]}> = ({type, values}) => (
  <>
    <feFuncR type={type} tableValues={values.map((v) => f3(v[0])).join(' ')} />
    <feFuncG type={type} tableValues={values.map((v) => f3(v[1])).join(' ')} />
    <feFuncB type={type} tableValues={values.map((v) => f3(v[2])).join(' ')} />
  </>
);

/** Nền giấy: nhiễu tĩnh rất nhẹ, nhân vào ảnh. */
const PaperTexture: React.FC<{input: string; result: string}> = ({input, result}) => (
  <>
    <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={4} seed={7} result={`${result}-n`} />
    <feColorMatrix in={`${result}-n`} type="matrix" values={RED_TO_GREY_OPAQUE} result={`${result}-g`} />
    <feComponentTransfer in={`${result}-g`} result={`${result}-t`}>
      <feFuncR type="linear" slope={0.16} intercept={0.86} />
      <feFuncG type="linear" slope={0.16} intercept={0.86} />
      <feFuncB type="linear" slope={0.16} intercept={0.86} />
    </feComponentTransfer>
    <feBlend in={input} in2={`${result}-t`} mode="multiply" result={result} />
  </>
);

/** Đường viền từ độ sáng (Laplacian) → 1 = không có nét, nhỏ hơn = nét mực. */
const EdgeLines: React.FC<{input: string; result: string; strength: number; blur?: number}> = ({input, result, strength, blur = 1}) => (
  <>
    <feGaussianBlur in={input} stdDeviation={blur} result={`${result}-b`} />
    <feConvolveMatrix
      in={`${result}-b`}
      order={3}
      kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1"
      preserveAlpha
      edgeMode="duplicate"
      result={`${result}-e`}
    />
    <feComponentTransfer in={`${result}-e`} result={result}>
      <feFuncR type="linear" slope={-strength} intercept={1} />
      <feFuncG type="linear" slope={-strength} intercept={1} />
      <feFuncB type="linear" slope={-strength} intercept={1} />
    </feComponentTransfer>
  </>
);

/** Dither theo ô mẫu: s = L + q − 0,5 → ngưỡng 0,5 → ink | paper. */
const Screened: React.FC<{input: string; tile: string; tileW: number; tileH: number; result: string; ink: string; paper: string}> = ({
  input,
  tile,
  tileW,
  tileH,
  result,
  ink,
  paper,
}) => (
  <>
    <feImage href={tile} x={0} y={0} width={tileW} height={tileH} preserveAspectRatio="none" result={`${result}-t`} />
    <feTile in={`${result}-t`} result={`${result}-q`} />
    <feComposite in={input} in2={`${result}-q`} operator="arithmetic" k1={0} k2={1} k3={1} k4={-0.5} result={`${result}-s`} />
    <feComponentTransfer in={`${result}-s`} result={result}>
      <Channels type="discrete" values={[rgb(ink), rgb(paper)]} />
    </feComponentTransfer>
  </>
);

const lookPrimitives = (look: Look, seed: number): React.ReactNode => {
  switch (look.kind) {
    case 'none':
      return null;
    case 'dither':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L" />
          <Screened input="L" tile={bayerTile(look.cell)} tileW={look.cell * 4} tileH={look.cell * 4} result="out" ink={look.ink} paper={look.paper} />
        </>
      );
    case 'halftone':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L" />
          <Screened input="L" tile={dotTile(look.cell)} tileW={look.cell} tileH={look.cell} result="dots" ink={look.ink} paper={look.paper} />
          <PaperTexture input="dots" result="out" />
        </>
      );
    case 'line-screen':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <feGaussianBlur in="L0" stdDeviation={0.6} result="L" />
          <Screened input="L" tile={lineTile(look.period)} tileW={4} tileH={look.period} result="lines" ink={look.ink} paper={look.paper} />
          <PaperTexture input="lines" result="out" />
        </>
      );
    case 'threshold': {
      const k4 = 0.5 - look.level - 0.125;
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <feGaussianBlur in="L0" stdDeviation={0.9} result="L" />
          <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.09" numOctaves={2} seed={3} result="n0" />
          <feColorMatrix in="n0" type="matrix" values={RED_TO_GREY_OPAQUE} result="n" />
          <feComposite in="L" in2="n" operator="arithmetic" k1={0} k2={1} k3={0.25} k4={k4} result="s" />
          <feComponentTransfer in="s" result="cut">
            <Channels type="discrete" values={[rgb(look.ink), rgb(look.paper)]} />
          </feComponentTransfer>
          <PaperTexture input="cut" result="out" />
        </>
      );
    }
    case 'riso': {
      const tile = bayerTile(look.cell);
      const w = look.cell * 4;
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L" />
          {/* Bản A (mực đậm): chỉ vùng tối. */}
          <feComponentTransfer in="L" result="LA">
            <Channels type="table" values={[[0, 0, 0], [0.62, 0.62, 0.62], [1, 1, 1], [1, 1, 1]]} />
          </feComponentTransfer>
          <Screened input="LA" tile={tile} tileW={w} tileH={w} result="A" ink={look.inkA} paper="#ffffff" />
          {/* Bản B (mực tươi): vùng tối + trung gian, lệch bản. */}
          <feComponentTransfer in="L" result="LB">
            <Channels type="table" values={[[0, 0, 0], [0.42, 0.42, 0.42], [0.9, 0.9, 0.9], [1, 1, 1]]} />
          </feComponentTransfer>
          <Screened input="LB" tile={tile} tileW={w} tileH={w} result="B0" ink={look.inkB} paper="#ffffff" />
          <feOffset in="B0" dx={look.offset[0]} dy={look.offset[1]} result="B1" />
          <feFlood floodColor="#ffffff" result="white" />
          <feMerge result="B">
            <feMergeNode in="white" />
            <feMergeNode in="B1" />
          </feMerge>
          <feBlend in="A" in2="B" mode="multiply" result="AB" />
          <feFlood floodColor={look.paper} result="paper" />
          <feBlend in="AB" in2="paper" mode="multiply" result="printed" />
          <PaperTexture input="printed" result="out" />
        </>
      );
    }
    case 'gradient-map':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <feGaussianBlur in="L0" stdDeviation={look.blur} result="L" />
          <feComponentTransfer in="L" result="out">
            <Channels type={look.discrete ? 'discrete' : 'table'} values={look.stops.map(rgb)} />
          </feComponentTransfer>
        </>
      );
    case 'wash': {
      const bands = Array.from({length: look.bands}, (_, i) => i / (look.bands - 1));
      return look.mono ? (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <feGaussianBlur in="L0" stdDeviation={look.blur} result="L" />
          <feComponentTransfer in="L" result="wash0">
            <Channels type="discrete" values={bands.map((t) => mix(look.ink, look.paper, Math.pow(t, 0.65)))} />
          </feComponentTransfer>
          <feGaussianBlur in="wash0" stdDeviation={0.9} result="wash" />
          <EdgeLines input="L0" result="edges" strength={5} blur={1.2} />
          <feBlend in="wash" in2="edges" mode="multiply" result="inked" />
          <PaperTexture input="inked" result="out" />
        </>
      ) : (
        <>
          <feGaussianBlur in="SourceGraphic" stdDeviation={look.blur} result="soft" />
          <feComponentTransfer in="soft" result="poster">
            <Channels type="discrete" values={bands.map((t) => [t, t, t])} />
          </feComponentTransfer>
          <feFlood floodColor={look.paper} result="paperc" />
          <feComposite in="poster" in2="paperc" operator="arithmetic" k2={0.78} k3={0.22} result="lifted" />
          <feGaussianBlur in="lifted" stdDeviation={0.8} result="wash" />
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <EdgeLines input="L0" result="edges" strength={3.5} blur={1.4} />
          <feBlend in="wash" in2="edges" mode="multiply" result="inked" />
          <PaperTexture input="inked" result="out" />
        </>
      );
    }
    case 'pop':
      return (
        <>
          <feComponentTransfer in="SourceGraphic" result="poster">
            <Channels type="discrete" values={[[0.08, 0.08, 0.08], [0.55, 0.5, 0.45], [0.97, 0.95, 0.9]]} />
          </feComponentTransfer>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <EdgeLines input="L0" result="e0" strength={9} blur={1.3} />
          <feComponentTransfer in="e0" result="key">
            <Channels type="discrete" values={[[0.08, 0.08, 0.08], [1, 1, 1], [1, 1, 1], [1, 1, 1]]} />
          </feComponentTransfer>
          <feBlend in="poster" in2="key" mode="multiply" result="keyed" />
          <feFlood floodColor={look.paper} result="paperc" />
          <feBlend in="keyed" in2="paperc" mode="multiply" result="out" />
        </>
      );
    case 'scratch':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values={LUM} result="L0" />
          <feGaussianBlur in="L0" stdDeviation={1.3} result="L" />
          <feConvolveMatrix in="L" order={3} kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha edgeMode="duplicate" result="e" />
          <feComponentTransfer in="e" result="e2">
            <feFuncR type="linear" slope={7} intercept={0} />
            <feFuncG type="linear" slope={7} intercept={0} />
            <feFuncB type="linear" slope={7} intercept={0} />
          </feComponentTransfer>
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves={2} seed={seed} result="boil" />
          <feDisplacementMap in="e2" in2="boil" scale={4} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feComponentTransfer in="d" result="out">
            <Channels type="table" values={[rgb(look.ground), rgb(look.line)]} />
          </feComponentTransfer>
        </>
      );
    case 'chroma-shift':
      return (
        <>
          <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="R" />
          <feOffset in="R" dx={look.shift} dy={0} result="Ro" />
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0" result="GB" />
          <feOffset in="GB" dx={-look.shift / 2} dy={0} result="GBo" />
          <feComposite in="Ro" in2="GBo" operator="arithmetic" k1={0} k2={1} k3={1} k4={0} result="out" />
        </>
      );
  }
};

const filterId = (preset: StylePreset) => `look-${preset.id}`;

/** Bước thời gian khi style lấy mẫu chuyển động thưa (quay tay, time-lapse). */
const useStep = (preset: StylePreset, fps: number) => {
  const frame = useCurrentFrame();
  const stepFps = preset.motion.stepFps;
  const step = stepFps ? Math.floor((frame * stepFps) / fps) : frame;
  const sampled = stepFps ? Math.round((step * fps) / stepFps) : frame;
  return {frame, step, sampled};
};

export const StyleFilterDefs: React.FC<{preset: StylePreset; fps: number}> = ({preset, fps}) => {
  const {step} = useStep(preset, fps);
  if (preset.look.kind === 'none') return null;
  return (
    <svg width={0} height={0} style={{position: 'absolute'}} aria-hidden>
      <defs>
        <filter
          id={filterId(preset)}
          x="0"
          y="0"
          width="100%"
          height="100%"
          filterUnits="objectBoundingBox"
          colorInterpolationFilters="sRGB"
        >
          {lookPrimitives(preset.look, step % 97)}
        </filter>
      </defs>
    </svg>
  );
};

export const StyledFootage: React.FC<{preset: StylePreset; fps: number; children: React.ReactNode}> = ({preset, fps, children}) => {
  const {frame, step, sampled} = useStep(preset, fps);
  const {weave, flicker, stepFps} = preset.motion;
  const filters: string[] = [];
  if (preset.css) filters.push(preset.css);
  if (flicker) {
    const b = 1 + (rand(step * 2.71) - 0.5) * 2 * flicker + 0.4 * flicker * Math.sin((2 * Math.PI * 3 * frame) / fps);
    filters.push(`brightness(${b.toFixed(4)})`);
  }
  if (preset.extras.whiteBalanceDrift) {
    filters.push(`hue-rotate(${(Math.sin((frame / fps) * 0.35) * preset.extras.whiteBalanceDrift).toFixed(2)}deg)`);
  }
  if (preset.look.kind !== 'none') filters.push(`url(#${filterId(preset)})`);
  const dx = weave ? (rand(step * 1.37 + 0.1) - 0.5) * 2 * weave : 0;
  const dy = weave ? (rand(step * 3.11 + 0.7) - 0.5) * 2 * weave * 1.3 : 0;
  const scale = weave ? 1 + (4 * weave) / VIDEO.width : 1;
  return (
    <AbsoluteFill
      style={{
        filter: filters.length ? filters.join(' ') : undefined,
        transform: weave ? `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${scale.toFixed(4)})` : undefined,
      }}
    >
      {stepFps ? <Freeze frame={sampled}>{children}</Freeze> : children}
    </AbsoluteFill>
  );
};

/** Vết xước dọc (sống ~9 khung) + bụi (1 khung) như phim chiếu cũ. */
const FilmDamage: React.FC<{preset: StylePreset; fps: number}> = ({preset, fps}) => {
  const {frame, step} = useStep(preset, fps);
  const {scratches, dust, tone} = preset.damage;
  if (!scratches && !dust) return null;
  const W = VIDEO.width;
  const H = VIDEO.height;
  const color = (k: number) => {
    const light = tone === 'light' || (tone === 'mixed' && rand(k * 5.3) > 0.5);
    return light ? 'rgba(255,250,235,0.55)' : 'rgba(20,16,12,0.5)';
  };
  const epoch = Math.floor(frame / 9);
  const lines = Array.from({length: scratches}, (_, k) => {
    if (rand(epoch * 7.1 + k * 3.3) < 0.45) return null;
    const x = rand(epoch * 13.7 + k) * W + (rand(frame * 0.9 + k) - 0.5) * 6;
    const w = 1 + rand(epoch * 2.2 + k) * 2;
    return <rect key={`s${k}`} x={x} y={0} width={w} height={H} fill={color(epoch + k)} />;
  });
  const specks = Array.from({length: Math.floor(rand(step * 3.1) * (dust + 1))}, (_, k) => {
    const r = 2 + rand(step * 1.9 + k) * 5;
    return (
      <ellipse
        key={`d${k}`}
        cx={rand(step * 4.7 + k * 1.1) * W}
        cy={rand(step * 6.3 + k * 2.9) * H}
        rx={r}
        ry={r * (0.5 + rand(step + k))}
        fill={color(step * 3 + k)}
      />
    );
  });
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {lines}
        {specks}
      </svg>
    </AbsoluteFill>
  );
};

export const StyleOverlay: React.FC<{preset: StylePreset; vignette: number; fps: number}> = ({preset, vignette, fps}) => {
  const {extras, gate} = preset;
  return (
    <>
      {preset.tints.map((t, i) => (
        <AbsoluteFill key={i} style={{background: t.background, mixBlendMode: t.blend, opacity: t.opacity ?? 1, pointerEvents: 'none'}} />
      ))}
      {extras.tiltShift ? (
        <>
          {(['top', 'bottom'] as const).map((side) => (
            <div
              key={side}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                [side]: 0,
                height: '42%',
                backdropFilter: 'blur(9px)',
                WebkitMaskImage: `linear-gradient(${side === 'top' ? '180deg' : '0deg'}, #000 0%, #000 35%, transparent 100%)`,
                maskImage: `linear-gradient(${side === 'top' ? '180deg' : '0deg'}, #000 0%, #000 35%, transparent 100%)`,
              }}
            />
          ))}
        </>
      ) : null}
      {extras.benDay ? (
        <AbsoluteFill
          style={{
            backgroundImage: `radial-gradient(circle, ${extras.benDay} 0 27%, transparent 31%)`,
            backgroundSize: '14px 14px',
            mixBlendMode: 'multiply',
            WebkitMaskImage: 'linear-gradient(180deg, #000, rgba(0,0,0,0.4))',
          }}
        />
      ) : null}
      {extras.scanlines ? (
        <AbsoluteFill
          style={{
            background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, transparent 2px, transparent 5px)',
            mixBlendMode: 'multiply',
          }}
        />
      ) : null}
      {vignette > 0 ? (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse 85% 70% at 50% 45%, rgba(0,0,0,0) 50%, rgba(12,9,7,${vignette}) 100%)`,
          }}
        />
      ) : null}
      <FilmDamage preset={preset} fps={fps} />
      {gate ? (
        <div
          style={{
            position: 'absolute',
            inset: gate.inset,
            borderRadius: gate.radius,
            boxShadow: `0 0 0 ${VIDEO.height}px #000, inset 0 0 ${gate.radius * 1.5}px ${gate.radius / 2}px rgba(0,0,0,0.55)`,
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </>
  );
};

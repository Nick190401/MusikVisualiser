/**
 * Built-in looks. Only values that differ from the defaults are listed; everything goes
 * through sanitizeScene like any other preset, and a test checks every value is valid.
 */
export interface PresetDefinition {
  readonly name: string;
  readonly scene: {
    readonly background?: Readonly<Record<string, string | number | boolean>>;
    readonly effects?: Readonly<Record<string, string | number | boolean>>;
    readonly audio?: Readonly<Record<string, string | number | boolean>>;
    readonly layers: readonly { readonly type: string; readonly params?: Readonly<Record<string, string | number | boolean>> }[];
  };
}

export const BUILT_IN_PRESETS: readonly PresetDefinition[] = [
  {
    name: 'Neon-Balken',
    scene: {
      background: { mode: 'radial', color1: '#141821', color2: '#05060a' },
      effects: { bloom: 0.8, bloomRadius: 18, vignette: 0.4 },
      layers: [
        {
          type: 'bars',
          params: {
            bands: 72,
            height: 42,
            gap: 0.3,
            roundness: 0.6,
            reflection: 0.35,
            color1: '#22d3ee',
            color2: '#f472b6',
            y: 14,
          },
        },
      ],
    },
  },
  {
    name: 'Kreis-Puls',
    scene: {
      background: { mode: 'radial', color1: '#22141f', color2: '#08060a', pulse: 0.35, pulseColor: '#4a1d36' },
      effects: { bloom: 0.9, bloomRadius: 22, vignette: 0.45 },
      layers: [
        {
          type: 'particles',
          params: { count: 350, size: 2, colorMode: 'solid', color1: '#ffd6e7', opacity: 0.6, bassReact: 1.5 },
        },
        {
          type: 'rings',
          params: { colorMode: 'solid', color1: '#fb7185', startRadius: 17, growth: 30, lifetime: 1.2, lineWidth: 2, opacity: 0.7 },
        },
        {
          type: 'radial',
          params: {
            bands: 140,
            radius: 17,
            length: 18,
            barWidth: 0.55,
            color1: '#fb7185',
            color2: '#fbbf24',
            bassPulse: 0.2,
            spin: 8,
          },
        },
        { type: 'text', params: { size: 4.5, y: -40, glow: 14, color1: '#fff1f2' } },
      ],
    },
  },
  {
    name: 'Oszilloskop',
    scene: {
      background: { mode: 'solid', color1: '#020604' },
      effects: { trails: 0.7, bloom: 1.2, bloomRadius: 14, vignette: 0.55 },
      layers: [
        {
          type: 'waveform',
          params: { window: 30, amplitude: 1.4, lineWidth: 2.5, height: 40, colorMode: 'solid', color1: '#4ade80' },
        },
      ],
    },
  },
  {
    name: 'Sternenflug',
    scene: {
      background: { mode: 'solid', color1: '#000000' },
      effects: { trails: 0.6, zoom: 0.3, bloom: 0.7, vignette: 0.3 },
      layers: [
        {
          type: 'particles',
          params: {
            mode: 'warp',
            count: 900,
            size: 1.5,
            sizeVariance: 0.5,
            speed: 0.8,
            bassReact: 2,
            beatBoost: 1.5,
            color1: '#e0f2fe',
            color2: '#7dd3fc',
          },
        },
        {
          type: 'radial',
          params: {
            style: 'line',
            bands: 180,
            radius: 12,
            length: 10,
            lineWidth: 2,
            colorMode: 'solid',
            color1: '#bae6fd',
            opacity: 0.8,
            spin: -10,
          },
        },
      ],
    },
  },
  {
    name: 'Glut',
    scene: {
      background: { mode: 'linear', color1: '#0c0603', color2: '#2a0d04' },
      effects: { bloom: 1, bloomRadius: 20, vignette: 0.5 },
      layers: [
        {
          type: 'particles',
          params: {
            mode: 'rise',
            count: 600,
            size: 2,
            sizeVariance: 0.7,
            speed: 1.2,
            color1: '#fde047',
            color2: '#ef4444',
            blend: 'lighter',
          },
        },
        {
          type: 'bars',
          params: {
            anchor: 'center',
            bands: 96,
            height: 30,
            gap: 0.45,
            roundness: 1,
            symmetric: true,
            peaks: false,
            colorAxis: 'vertical',
            color1: '#f97316',
            color2: '#fde68a',
          },
        },
      ],
    },
  },
  {
    name: 'Aurora',
    scene: {
      background: { mode: 'linear', color1: '#03131a', color2: '#020409' },
      effects: { trails: 0.82, zoom: 0.15, spin: 8, bloom: 0.9, vignette: 0.4 },
      layers: [
        {
          type: 'waveform',
          params: {
            style: 'mirror',
            window: 40,
            amplitude: 1.6,
            height: 26,
            color1: '#34d399',
            color2: '#22d3ee',
            opacity: 0.85,
          },
        },
      ],
    },
  },
  {
    name: 'Tunnel',
    scene: {
      background: { mode: 'solid', color1: '#050507' },
      effects: { trails: 0.85, zoom: 0.5, spin: 15, bloom: 1, vignette: 0.5 },
      layers: [
        {
          type: 'rings',
          params: {
            shape: '6',
            startRadius: 4,
            growth: 60,
            lifetime: 2,
            lineWidth: 4,
            spin: 30,
            maxRings: 16,
            colorMode: 'rainbow',
            color1: '#ff5f6d',
            hueSpeed: 30,
          },
        },
        {
          type: 'radial',
          params: {
            style: 'filled',
            bands: 90,
            radius: 6,
            length: 12,
            colorMode: 'rainbow',
            color1: '#ff5f6d',
            hueSpeed: 30,
            opacity: 0.7,
          },
        },
      ],
    },
  },
  {
    name: 'Retro-Pegel',
    scene: {
      background: { mode: 'solid', color1: '#0b0b0b' },
      effects: { bloom: 0.4, vignette: 0.3 },
      layers: [
        {
          type: 'bars',
          params: {
            bands: 32,
            width: 80,
            height: 60,
            gap: 0.2,
            roundness: 0,
            peakFall: 0.4,
            colorAxis: 'vertical',
            color1: '#22c55e',
            color2: '#ef4444',
            y: 10,
          },
        },
      ],
    },
  },
  {
    name: 'Minimal',
    scene: {
      background: { mode: 'solid', color1: '#0a0a0a' },
      effects: { bloom: 0, vignette: 0 },
      layers: [
        {
          type: 'bars',
          params: {
            anchor: 'center',
            bands: 48,
            width: 70,
            height: 30,
            gap: 0.5,
            roundness: 0,
            peaks: false,
            colorMode: 'solid',
            color1: '#fafafa',
          },
        },
      ],
    },
  },
  {
    name: 'Mandala',
    scene: {
      background: { mode: 'radial', color1: '#170f1f', color2: '#050308' },
      effects: { segments: 8, symmetrySpin: 12, trails: 0.3, bloom: 0.5, bloomRadius: 14, vignette: 0.45 },
      layers: [
        {
          type: 'geometry',
          params: {
            shape: 'flower',
            inner: 0.35,
            count: 10,
            size: 5,
            spread: 22,
            lineWidth: 2.5,
            amount: 0.8,
            orbit: 6,
            spin: 30,
            color1: '#f472b6',
            color2: '#fbbf24',
            x: 6,
            y: 4,
          },
        },
        {
          type: 'radial',
          params: { bands: 96, radius: 10, length: 10, style: 'line', lineWidth: 2, colorMode: 'solid', color1: '#fde68a', opacity: 0.6 },
        },
      ],
    },
  },
  {
    name: 'Kristall',
    scene: {
      background: { mode: 'radial', color1: '#0b1622', color2: '#020407' },
      effects: { bloom: 1.1, bloomRadius: 22, vignette: 0.45 },
      layers: [
        {
          type: 'particles',
          params: { shape: 'triangle', spin: 40, count: 160, size: 2.5, colorMode: 'solid', color1: '#7dd3fc', opacity: 0.45 },
        },
        {
          type: 'solid',
          params: {
            copies: 3,
            size: 30,
            perspective: 0.6,
            deform: 0.45,
            explode: 0.4,
            dots: true,
            dotSize: 3,
            color1: '#a5f3fc',
            color2: '#818cf8',
          },
        },
      ],
    },
  },
  {
    name: 'Hyperwürfel',
    scene: {
      background: { mode: 'solid', color1: '#05050a' },
      effects: { trails: 0.6, bloom: 1, vignette: 0.4 },
      layers: [
        {
          type: 'solid',
          params: {
            solid: 'tesseract',
            size: 34,
            rot4d: 35,
            rotX: 10,
            rotY: 16,
            perspective: 0.4,
            lineWidth: 2.5,
            dots: true,
            dotSize: 4,
            deform: 0.2,
            colorMode: 'rainbow',
            color1: '#ff5f6d',
            hueSpeed: 20,
          },
        },
        {
          type: 'rings',
          params: { shape: '4', startRadius: 20, growth: 45, lifetime: 1.4, lineWidth: 2, colorMode: 'solid', color1: '#f9a8d4', opacity: 0.6 },
        },
      ],
    },
  },
  {
    name: 'Spirograph',
    scene: {
      background: { mode: 'solid', color1: '#07070b' },
      effects: { trails: 0.85, bloom: 0.8, vignette: 0.35 },
      layers: [
        {
          type: 'curves',
          params: {
            curve: 'spirograph',
            ringTeeth: 105,
            wheelTeeth: 40,
            pen: 0.9,
            points: 4000,
            size: 36,
            lineWidth: 1.5,
            phaseSpeed: 25,
            wiggle: 0.25,
            pulse: 0.35,
            colorMode: 'rainbow',
            color1: '#22d3ee',
            hueSpeed: 25,
          },
        },
      ],
    },
  },
  {
    name: 'Lissajous',
    scene: {
      background: { mode: 'solid', color1: '#020604' },
      effects: { trails: 0.75, bloom: 1.2, bloomRadius: 14, vignette: 0.5 },
      layers: [
        {
          type: 'curves',
          params: {
            freqA: 5,
            freqB: 4,
            size: 34,
            phaseSpeed: 30,
            wiggle: 0.4,
            pulse: 0.2,
            lineWidth: 2,
            colorMode: 'solid',
            color1: '#4ade80',
          },
        },
      ],
    },
  },
  {
    name: 'Synthwave',
    scene: {
      background: { mode: 'linear', color1: '#12051f', color2: '#2b0a3d' },
      effects: { bloom: 1, bloomRadius: 20, vignette: 0.35 },
      layers: [
        {
          type: 'geometry',
          params: {
            arrangement: 'single',
            shape: 'circle',
            size: 22,
            style: 'fill',
            react: 'bass',
            amount: 0.15,
            colorMode: 'solid',
            color1: '#fb7185',
            y: 12,
          },
        },
        {
          type: 'landscape',
          params: {
            mode: 'terrain',
            rows: 40,
            height: 10,
            speed: 16,
            horizon: 55,
            fill: '#12051f',
            color1: '#f0abfc',
            color2: '#22d3ee',
          },
        },
      ],
    },
  },
  {
    name: 'Kammlinien',
    scene: {
      background: { mode: 'solid', color1: '#000000' },
      effects: { bloom: 0.3, vignette: 0.3 },
      layers: [
        {
          type: 'landscape',
          params: {
            rows: 40,
            points: 120,
            height: 14,
            speed: 10,
            width: 60,
            depth: 70,
            fill: '#000000',
            colorMode: 'solid',
            color1: '#f5f5f5',
          },
        },
      ],
    },
  },
  {
    name: 'Polygon-Wirbel',
    scene: {
      background: { mode: 'solid', color1: '#06060a' },
      effects: { trails: 0.8, zoom: 0.25, spin: 10, bloom: 0.9, vignette: 0.45 },
      layers: [
        {
          type: 'geometry',
          params: {
            arrangement: 'nested',
            count: 18,
            size: 48,
            twist: 6,
            spin: 15,
            lineWidth: 2.5,
            amount: 0.35,
            wave: 0.4,
            waveSpeed: 0.8,
            colorMode: 'rainbow',
            color1: '#f43f5e',
            hueSpeed: 20,
          },
        },
      ],
    },
  },
  {
    name: 'Sternenkranz',
    scene: {
      background: { mode: 'radial', color1: '#141821', color2: '#05060a' },
      effects: { bloom: 0.8, vignette: 0.4 },
      layers: [
        {
          type: 'geometry',
          params: {
            shape: 'star',
            inner: 0.45,
            sides: 5,
            count: 32,
            size: 2.5,
            spread: 24,
            style: 'fill',
            target: 'distance',
            amount: 0.9,
            spin: 90,
            color1: '#22d3ee',
            color2: '#f472b6',
          },
        },
        {
          type: 'geometry',
          params: {
            arrangement: 'single',
            shape: 'superformula',
            sides: 8,
            n1: 0.5,
            n2: 1.6,
            size: 15,
            morph: 0.5,
            style: 'both',
            react: 'bass',
            amount: 0.3,
            colorMode: 'solid',
            color1: '#fde68a',
          },
        },
        { type: 'text', params: { size: 4, y: -40, glow: 12, overlay: true } },
      ],
    },
  },
  {
    name: 'Nordlicht',
    scene: {
      background: { mode: 'aurora', shaderColor1: '#34d399', shaderColor2: '#020617', shaderGlow: 0.8, shaderSpeed: 0.8, shaderReact: 0.8 },
      effects: { bloom: 0.7, vignette: 0.45, grain: 0.15 },
      layers: [
        {
          type: 'waveform',
          params: { style: 'mirror', window: 40, amplitude: 1.3, height: 16, color1: '#a7f3d0', color2: '#67e8f9', opacity: 0.85, y: -30 },
        },
        { type: 'particles', params: { count: 220, size: 1.5, sizeVariance: 0.6, colorMode: 'solid', color1: '#ecfeff', opacity: 0.5 } },
      ],
    },
  },
  {
    name: 'Nebel-Mandala',
    scene: {
      background: { mode: 'nebula', shaderGlow: 0.6, shaderSpeed: 0.6 },
      effects: { segments: 6, symmetrySpin: 8, trails: 0.4, bloom: 0.7, vignette: 0.5, hueDrift: 6 },
      layers: [
        {
          type: 'radial',
          params: { style: 'line', bands: 120, radius: 14, length: 14, lineWidth: 2, color1: '#f0abfc', color2: '#67e8f9', opacity: 0.85 },
        },
        {
          type: 'geometry',
          params: { shape: 'flower', inner: 0.35, count: 8, size: 4, spread: 26, lineWidth: 2, spin: 20, color1: '#fde68a', color2: '#f472b6', x: 5, y: 3 },
        },
      ],
    },
  },
  {
    name: 'Plasma-Puls',
    scene: {
      background: { mode: 'plasma', shaderColor1: '#db2777', shaderColor2: '#0a0310', shaderGlow: 0.5, shaderDetail: 1.6, shaderReact: 1 },
      effects: { bloom: 0.8, vignette: 0.5, beatZoom: 0.5, beatSplit: 0.4 },
      layers: [
        {
          type: 'rings',
          params: { shape: 'circle', startRadius: 8, growth: 55, lifetime: 1.6, lineWidth: 3, colorMode: 'solid', color1: '#fdf2f8', opacity: 0.8 },
        },
        {
          type: 'radial',
          params: { style: 'filled', bands: 96, radius: 10, length: 12, color1: '#f9a8d4', color2: '#c4b5fd', opacity: 0.8 },
        },
      ],
    },
  },
  {
    name: 'Röhren-TV',
    scene: {
      background: { mode: 'radial', color1: '#0d1a14', color2: '#020403' },
      effects: { bloom: 0.9, bloomRadius: 16, vignette: 0.6, scanlines: 0.6, curvature: 0.5, chroma: 0.35, grain: 0.2, saturation: 1.15 },
      layers: [
        {
          type: 'bars',
          params: { bands: 40, width: 76, height: 50, gap: 0.25, roundness: 0, colorAxis: 'vertical', color1: '#4ade80', color2: '#facc15', y: 6 },
        },
        { type: 'text', params: { size: 4, y: -38 } },
      ],
    },
  },
  {
    name: 'Pixel-Pegel',
    scene: {
      background: { mode: 'waves', shaderColor1: '#0ea5e9', shaderColor2: '#020b14', shaderGlow: 0.45, shaderDetail: 2 },
      effects: { bloom: 0.4, vignette: 0.3, pixelate: 6, posterize: 5, saturation: 1.2 },
      layers: [
        {
          type: 'bars',
          params: { bands: 24, width: 80, height: 55, gap: 0.2, roundness: 0, colorAxis: 'vertical', color1: '#22d3ee', color2: '#f472b6', y: 8 },
        },
      ],
    },
  },
  {
    // Built on the user's own picture: the objects in it light up one after another on the beat.
    name: 'KI-Objektlicht',
    scene: {
      background: {
        mode: 'image',
        color1: '#05060a',
        imageDim: 0.6,
        imageZoom: 0.02,
        objectMode: 'cycle',
        objectBoost: 0.7,
        objectGlow: 1,
        objectAfterglow: 0.45,
      },
      effects: { bloom: 0.5, bloomRadius: 20, vignette: 0.45 },
      layers: [
        {
          type: 'particles',
          params: { count: 160, size: 1.5, colorMode: 'solid', color1: '#fff3d6', opacity: 0.45, bassReact: 1.2 },
        },
      ],
    },
  },
];

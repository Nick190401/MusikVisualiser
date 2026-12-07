import { describe, expect, test } from 'vitest';
import { analysisSchema } from '../../audio/analysis';
import { sanitizeParams } from '../../params/schema';
import { BUILT_IN_PRESETS } from '../../scene/presets';
import { MAX_LAYERS, cloneScene, sanitizeScene, type Scene } from '../../scene/scene';
import { FILTER_LOOKS } from '../catalog';
import {
  activeStyle,
  applyColors,
  applyStyle,
  BACKGROUND_STYLES,
  backgroundStyle,
  carryContent,
  COLOR_SETS,
  hasLayer,
  reactionLevel,
  REACTIONS,
  setLayer,
  setReaction,
  showsColors,
} from './quick';

const preset = (name: string): Scene => sanitizeScene(BUILT_IN_PRESETS.find((p) => p.name === name)?.scene);
const neon = COLOR_SETS[0].colors;

describe('simple controls', () => {
  test('colours reach graphics, background and text, and survive saving', () => {
    const scene = preset('Kreis-Puls');
    setLayer(scene, 'text', true);
    setLayer(scene, 'lyrics', true);
    applyColors(scene, neon);
    const radial = scene.layers.find((layer) => layer.type === 'radial');
    expect([radial?.params.color1, radial?.params.color2]).toEqual([neon.primary, neon.secondary]);
    expect(scene.layers.find((layer) => layer.type === 'text')?.params.color1).toBe(neon.light);
    expect(scene.layers.find((layer) => layer.type === 'lyrics')?.params.color1).toBe(neon.light);
    expect([scene.background.shaderColor1, scene.background.color1]).toEqual([neon.primary, neon.dark]);
    expect(showsColors(scene, neon)).toBe(true);
    expect(showsColors(scene, COLOR_SETS[1].colors)).toBe(false);
    // Every value is one the schemas accept unchanged.
    expect(cloneScene(scene)).toMatchObject({ background: scene.background, effects: scene.effects });
    expect(cloneScene(scene).layers.map((layer) => layer.params)).toEqual(scene.layers.map((layer) => layer.params));
  });

  test('a landscape hides its back lines with the background colour; rings keep their fill switch', () => {
    const scene = preset('Synthwave');
    applyColors(scene, neon);
    const landscape = scene.layers.find((layer) => layer.type === 'landscape');
    expect(landscape?.params.fill).toBe(neon.dark);
    const rings = preset('Kreis-Puls');
    applyColors(rings, neon);
    expect(typeof rings.layers.find((layer) => layer.type === 'rings')?.params.fill).toBe('boolean');
  });

  test('pale dust stays pale, a rainbow takes the chosen colours', () => {
    const scene = preset('Kreis-Puls');
    applyColors(scene, neon);
    expect(scene.layers.find((layer) => layer.type === 'particles')?.params.color1).toBe(neon.light);
    const rainbow = preset('Kreis-Puls');
    const bars = rainbow.layers.find((layer) => layer.type === 'radial');
    if (!bars) throw new Error('missing layer');
    bars.params.colorMode = 'rainbow';
    bars.params.hueSpeed = 40;
    applyColors(rainbow, neon);
    expect([bars.params.colorMode, bars.params.hueSpeed, bars.params.color1]).toEqual(['gradient', 0, neon.primary]);
  });

  test('every preset in every colour set stays valid', () => {
    for (const definition of BUILT_IN_PRESETS) {
      for (const set of COLOR_SETS) {
        const scene = sanitizeScene(definition.scene);
        applyColors(scene, set.colors);
        expect(cloneScene(scene).layers.map((layer) => layer.params), definition.name).toEqual(scene.layers.map((layer) => layer.params));
        expect(cloneScene(scene).background).toEqual(scene.background);
        expect(showsColors(scene, set.colors)).toBe(true);
      }
    }
  });

  test('background styles are recognised, a linear gradient counts as gradient', () => {
    const scene = preset('Neon-Balken');
    expect(backgroundStyle(scene).id).toBe('gradient');
    scene.background.mode = 'linear';
    expect(backgroundStyle(scene).id).toBe('gradient');
    for (const style of BACKGROUND_STYLES) {
      scene.background.mode = style.mode;
      expect(backgroundStyle(scene).id).toBe(style.id);
    }
  });

  test('a style sets every filter and is recognised again', () => {
    const scene = preset('Röhren-TV');
    const film = FILTER_LOOKS.find((look) => look.name === 'Film');
    if (!film) throw new Error('missing look');
    applyStyle(scene, film);
    expect(activeStyle(scene)?.name).toBe('Film');
    applyStyle(scene, FILTER_LOOKS[0]);
    expect(activeStyle(scene)?.name).toBe('Neutral');
  });

  test('reaction levels are valid analysis values and found again', () => {
    const scene = preset('Minimal');
    expect(REACTIONS[reactionLevel(scene)].name).toBe('Normal');
    REACTIONS.forEach((_, level) => {
      setReaction(scene, level);
      expect(sanitizeParams(analysisSchema, scene.audio)).toEqual(scene.audio);
      expect(reactionLevel(scene)).toBe(level);
    });
    scene.audio.gain = 2.5;
    expect(REACTIONS[reactionLevel(scene)].name).toBe('Stark');
  });

  test('title, lyrics and picture switch on in front and off again, keeping their settings', () => {
    const scene = preset('Neon-Balken');
    expect(setLayer(scene, 'text', true)).toBe(true);
    const title = scene.layers.at(-1);
    expect(title?.type).toBe('text');
    expect(title?.params.overlay).toBe(true);
    expect(setLayer(scene, 'text', true)).toBe(true);
    expect(scene.layers.filter((layer) => layer.type === 'text')).toHaveLength(1);
    setLayer(scene, 'text', false);
    expect(hasLayer(scene, 'text')).toBe(false);
    expect(scene.layers.at(-1)).toBe(title);
    setLayer(scene, 'text', true);
    expect(scene.layers.filter((layer) => layer.type === 'text')).toHaveLength(1);
    expect(hasLayer(scene, 'text')).toBe(true);
  });

  test('with lyrics shown, a low title moves to the top', () => {
    const scene = preset('Neon-Balken');
    setLayer(scene, 'text', true);
    setLayer(scene, 'lyrics', true);
    expect(scene.layers.find((layer) => layer.type === 'text')?.params.y).toBeGreaterThan(0);
  });

  test('a new look keeps the title and lyrics that were shown', () => {
    const before = preset('Neon-Balken');
    setLayer(before, 'text', true);
    const title = before.layers.find((layer) => layer.type === 'text');
    if (!title) throw new Error('missing title');
    title.params.text = 'Mein Song';
    const after = preset('Minimal');
    const carried = carryContent(before, after);
    expect(carried.map(({ to }) => to.type)).toEqual(['text']);
    expect(after.layers.at(-1)?.params.text).toBe('Mein Song');
    expect(carryContent(before, after)).toEqual([]);
  });

  test('no layer is added beyond the limit', () => {
    const scene = preset('Neon-Balken');
    while (scene.layers.length < MAX_LAYERS) scene.layers.push({ ...scene.layers[0], id: `x${scene.layers.length}` });
    expect(setLayer(scene, 'image', true)).toBe(false);
    expect(hasLayer(scene, 'image')).toBe(false);
  });
});

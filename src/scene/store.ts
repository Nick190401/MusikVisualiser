import type { LayerConfig, Scene } from './scene';

/**
 * 'params': values changed in place. 'structure': layers or the whole scene changed.
 * 'view': only the editor presentation changed (e.g. essentials vs. all options).
 */
export type ChangeKind = 'params' | 'structure' | 'view';

export class SceneStore extends EventTarget {
  selectedId: string | null;

  constructor(public scene: Scene) {
    super();
    this.selectedId = scene.layers.at(-1)?.id ?? null;
  }

  get selected(): LayerConfig | null {
    return this.scene.layers.find((layer) => layer.id === this.selectedId) ?? null;
  }

  changed(kind: ChangeKind): void {
    this.dispatchEvent(new CustomEvent<ChangeKind>('change', { detail: kind }));
  }

  /** Replaces the scene and returns the previous one, for undo. */
  replace(scene: Scene): Scene {
    const previous = this.scene;
    this.scene = scene;
    this.selectedId = scene.layers.at(-1)?.id ?? null;
    this.changed('structure');
    return previous;
  }
}

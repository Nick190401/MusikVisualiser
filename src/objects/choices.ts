import { isHexColor } from '../params/schema';
import type { BackgroundSettings } from '../render/schemas';
import type { ObjectReaction } from './light';

/** What the user chose for one object of a picture. */
export interface ObjectChoice {
  /** Whether it lights up; null lets the automatic choice ("Was leuchtet", "Höchstens") decide. */
  readonly lit: boolean | null;
  readonly reaction: ObjectReaction;
  /** Its own light colour; null uses the picture's light colour. */
  readonly color: string | null;
}

export const AUTOMATIC: ObjectChoice = { lit: null, reaction: 'inherit', color: null };

/** Changes part of an object's choice; a choice that is all automatic again is dropped. */
export function setChoice(choices: Map<number, ObjectChoice>, index: number, change: Partial<ObjectChoice>): void {
  const next = { ...(choices.get(index) ?? AUTOMATIC), ...change };
  if (next.lit === null && next.reaction === 'inherit' && next.color === null) choices.delete(index);
  else choices.set(index, next);
}

/** Never more lit objects than this, whatever was chosen: it bounds the work per frame. */
export const MAX_LIT = 12;

export interface LitObject {
  /** Index in the picture's objects. */
  readonly index: number;
  readonly reaction: ObjectReaction;
  readonly color: string | null;
}

/**
 * Which objects light up, largest first: an object the user switched on or off keeps that
 * choice; the others follow the automatic choice by kind, up to `objectCount` of them.
 */
export function selectObjects(
  objects: readonly { readonly thing: boolean }[],
  settings: Pick<BackgroundSettings, 'objectKinds' | 'objectCount'>,
  choices: ReadonlyMap<number, ObjectChoice>,
): LitObject[] {
  const lit: LitObject[] = [];
  let automatic = 0;
  for (let index = 0; index < objects.length && lit.length < MAX_LIT; index++) {
    const choice = choices.get(index) ?? AUTOMATIC;
    let on = choice.lit;
    if (on === null) {
      const kind = settings.objectKinds === 'all' || (settings.objectKinds === 'things') === objects[index].thing;
      on = kind && automatic < settings.objectCount;
      if (on) automatic++;
    }
    // The colour comes from a colour input today, but it is checked like any other value.
    if (on) lit.push({ index, reaction: choice.reaction, color: isHexColor(choice.color) ? choice.color : null });
  }
  return lit;
}

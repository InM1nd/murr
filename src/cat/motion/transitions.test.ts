import { describe, expect, it } from 'vitest';
import { transitionFor } from './transitions';

const all = () => true;

describe('transitions between poses', () => {
  it('standing to sitting sits down; sitting to standing gets up', () => {
    expect(transitionFor('stand', 'sit', all)).toEqual({ clip: 'sitdown', lands: 'sit' });
    expect(transitionFor('sit', 'stand', all)).toEqual({ clip: 'standup', lands: 'stand' });
  });

  it('chosen by family: going to watch the window from standing sits down first', () => {
    expect(transitionFor('stand', 'watch', all)).toEqual({ clip: 'sitdown', lands: 'sit' });
    expect(transitionFor('groom', 'lie', all)).toEqual({ clip: 'sit2lie', lands: 'lie' });
  });

  it('within a family, or to a pose with no family, it just blends', () => {
    expect(transitionFor('sit', 'beg', all)).toBeNull();
    expect(transitionFor('stand', 'bow', all)).toBeNull();
  });

  it('a clip the cat does not have is not chosen', () => {
    expect(transitionFor('stand', 'sleep', (c) => c !== 'curlup')).toBeNull();
    expect(transitionFor('stand', 'sleep', all)).toEqual({ clip: 'curlup', lands: 'sleep' });
  });
});

describe('by way of another pose', () => {
  it('standing to belly up: lies down first, then rolls over', () => {
    expect(transitionFor('stand', 'belly', all)).toEqual({ clip: 'liedown', lands: 'lie' });
    expect(transitionFor('lie', 'belly', all)).toEqual({ clip: 'roll', lands: 'belly' });
    expect(transitionFor('belly', 'stand', all)).toEqual({ clip: 'unroll', lands: 'lie' });
  });

  it('the loaf is lying: from standing it lies down and then blends', () => {
    expect(transitionFor('stand', 'loaf', all)).toEqual({ clip: 'liedown', lands: 'lie' });
    expect(transitionFor('lie', 'loaf', all)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { revealTarget } from '../src/keyboard';

describe('revealTarget', () => {
  it('brings the whole form up when it fits above the keyboard', () => expect(revealTarget(220, 600)).toBe('form'));
  it('only the field when the form is taller than what is left', () => expect(revealTarget(900, 600)).toBe('field'));
  it('only the field when it is not in a form', () => expect(revealTarget(undefined, 600)).toBe('field'));
  it('leaves a margin so buttons are not flush with the keyboard', () => expect(revealTarget(590, 600)).toBe('field'));
});

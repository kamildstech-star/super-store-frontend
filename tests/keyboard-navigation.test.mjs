import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directionalTarget, keepsNativeArrows } from '../src/keyboard-navigation.mjs';

function control(left, top, width = 40, height = 30) {
  return { getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) };
}

test('arrows stick to the same visual row or column in a two-column grid', () => {
  const a = control(0, 0), b = control(50, 0), c = control(0, 40), d = control(50, 40);
  const items = [a, b, c, d];
  const aligned = { alignedOnly: true };
  assert.equal(directionalTarget(a, items, 'ArrowRight', aligned), b);
  assert.equal(directionalTarget(b, items, 'ArrowDown', aligned), d);
  assert.equal(directionalTarget(d, items, 'ArrowLeft', aligned), c);
  assert.equal(directionalTarget(c, items, 'ArrowUp', aligned), a);
  assert.equal(directionalTarget(b, items, 'ArrowRight', aligned), undefined);
});

test('Down reaches the next row even if its actions are at the other side of a table', () => {
  const search = control(0, 0, 220), edit = control(900, 60), pager = control(0, 160);
  assert.equal(directionalTarget(search, [pager, edit], 'ArrowDown'), edit);
  assert.equal(directionalTarget(edit, [pager, search], 'ArrowUp'), search);
});

test('a same-row control with different dimensions is not treated as a lower row', () => {
  const small = control(0, 0, 40, 30), tall = control(50, 0, 40, 52), nextRow = control(50, 56);
  assert.equal(directionalTarget(small, [tall, nextRow], 'ArrowDown'), nextRow);
});

test('native dropdown arrows and the text caret are not hijacked', () => {
  const select = { matches: selector => selector.startsWith('select,') };
  const text = { matches: selector => selector.startsWith('input:not') };
  const button = { matches: () => false };
  assert.equal(keepsNativeArrows(select, 'ArrowDown'), true);
  assert.equal(keepsNativeArrows(text, 'ArrowLeft'), true);
  assert.equal(keepsNativeArrows(text, 'ArrowDown'), false);
  assert.equal(keepsNativeArrows(button, 'ArrowLeft'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { roadMask } from '../src/roads.js';
import { idx } from '../src/logic.js';
import { stateWith } from './helpers.js';

const tilesWith = (terrain) => stateWith({ terrain }).tiles;

test('road masks: straight, corner, T, cross', () => {
  assert.equal(roadMask(tilesWith({ '5,5': 'road', '6,5': 'road', '4,5': 'road' }), 5, 5), 1 | 2);
  assert.equal(roadMask(tilesWith({ '5,5': 'road', '6,5': 'road', '5,6': 'road' }), 5, 5), 1 | 4);
  assert.equal(roadMask(tilesWith({ '5,5': 'road', '6,5': 'road', '4,5': 'road', '5,4': 'road' }), 5, 5), 1 | 2 | 8);
  assert.equal(roadMask(tilesWith({ '5,5': 'road', '6,5': 'road', '4,5': 'road', '5,4': 'road', '5,6': 'road' }), 5, 5), 15);
});

test('road masks: map edge and buildings', () => {
  assert.equal(roadMask(tilesWith({ '0,0': 'road', '1,0': 'road' }), 0, 0), 1);
  assert.equal(roadMask(tilesWith({ '5,5': 'road', '6,5': 'city' }), 5, 5), 1, 'roads join buildings');
  assert.equal(roadMask(tilesWith({ '5,5': 'city', '6,5': 'city' }), 5, 5), 0, 'buildings do not join each other');
  assert.equal(roadMask(tilesWith({ '5,5': 'city', '5,4': 'road' }), 5, 5), 8);
  assert.equal(idx(5, 5), 65);
});

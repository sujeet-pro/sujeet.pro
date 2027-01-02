// The "Image description" note under a figure (lib/figures.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { addDescription, scanFigures, stripDescriptions } from '../lib/figures.mjs';

const image = '![Alt](./_assets/flow.desktop.dark.png "Caption")';
const note = '> [!NOTE]\n> **Image description**\n>\n> Two boxes.\n>\n> - A\n> - B';

test('a note directly after an image belongs to it', () => {
  const { figures, orphans } = scanFigures(`Intro\n\n${image}\n\n${note}\n\nMore`);
  assert.equal(figures[0].id, 'flow');
  assert.equal(figures[0].caption, 'Caption');
  assert.equal(figures[0].note.text, 'Two boxes.\n\n- A\n- B');
  assert.deepEqual(orphans, []);
});

test('a note anywhere else is an orphan; code fences are ignored', () => {
  assert.deepEqual(scanFigures(`${image}\n\nText\n\n${note}`).orphans, [5]);
  assert.deepEqual(scanFigures(`\`\`\`markdown\n${image}\n\n${note}\n\`\`\``), { figures: [], orphans: [] });
});

test('stripping a note gives back the body without it', () => {
  assert.equal(stripDescriptions(`${image}\n\n${note}\n\nMore`), `${image}\n\nMore`);
});

test('a missing note is added once and never replaced', () => {
  const added = addDescription(`${image}\nMore`, 'flow', 'Two boxes.\n\n- A\n- B');
  assert.equal(added, `${image}\n\n${note}\n\nMore`);
  assert.equal(addDescription(added, 'flow', 'Other'), null);
  assert.equal(addDescription('no image', 'flow', 'Other'), null);
});

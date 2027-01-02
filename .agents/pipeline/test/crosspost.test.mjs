import assert from 'node:assert/strict';
import test from 'node:test';
import { bannedIn, hashtags, xWeighted } from '../lib/crosspost-count.mjs';
import { copyBlock, measure, settings } from '../lib/crosspost-preview.mjs';
import { alertsToQuotes } from '../steps/crosspost.mjs';

const post = { url: 'https://sujeet.pro/engineering/x/', dir: '/nowhere', data: { status: 'published' } };
const cfg = settings();
const fenced = (text) => `\`\`\`text\n${text}\n\`\`\``;

test('X weighted count: URLs are 23, emoji 2, CJK 2', () => {
  assert.equal(xWeighted('hello'), 5);
  assert.equal(xWeighted('👨‍👩‍👧‍👦'), 2);
  assert.equal(xWeighted('🇮🇳'), 2);
  assert.equal(xWeighted('漢字'), 4);
  assert.equal(xWeighted('é'.normalize('NFD')), 1);
  assert.equal(xWeighted('https://sujeet.pro/engineering/javascript-string-length/'), 23);
  assert.equal(xWeighted('see sujeet.pro.'), 4 + 23 + 1);
  assert.equal(xWeighted('Node.js'), 7);
});

test('hashtags ignore URL fragments and numbers', () => {
  assert.deepEqual(hashtags('#Unicode is #1, see https://a.b/#x and &#39; #web_dev'), ['#Unicode', '#web_dev']);
});

test('limits and link placement are reported', () => {
  const long = measure('linkedin-post', fenced('a'.repeat(3001)), post, cfg);
  assert.match(long.problems.join(), /over 3000/);
  assert.match(measure('linkedin-post', fenced(`read ${post.url}`), post, cfg).problems.join(), /remove the link/);
  assert.match(measure('instagram', fenced('#a #b #c #d #e #f'), post, cfg).problems.join(), /6 hashtags/);
  const x = measure('x-post', `### Single post\n\n${fenced(`short ${post.url}`)}\n\n### Thread\n\n${fenced('b'.repeat(281))}\n\n${fenced(post.url)}`, post, cfg);
  assert.deepEqual(x.problems, ['thread 1/2: 281 is over 280']);
  assert.equal(measure('x-post', fenced('WRITE: the post'), post, cfg).todo, true);
});

test('banned filler and bait', () => {
  assert.equal(bannedIn("I'm thrilled to announce this").length, 1);
  assert.equal(bannedIn('Link in comments 👇').length, 1);
  assert.equal(bannedIn('Which unit does your limit use?').length, 0);
});

test('copy markers survive a round trip', () => {
  assert.equal(copyBlock('a\n<!-- sp:copy x -->\n\nbody\n\n<!-- /sp:copy -->\nb'), 'body');
  assert.equal(copyBlock('no markers'), null);
});

test('image description alerts take the platform form', () => {
  const md = '![a](b)\n\n> [!NOTE]\n> **Image description**\n>\n> Three boxes in order.\n\nnext';
  assert.equal(alertsToQuotes(md), '![a](b)\n\n> *Image description:* Three boxes in order.\n\nnext');
  assert.equal(alertsToQuotes(md, 'devto'), '![a](b)\n\n{% details Image description %}\n\nThree boxes in order.\n\n{% enddetails %}\n\nnext');
  assert.match(alertsToQuotes('> [!NOTE]\n> **Sujeet\'s Notes**\n>\n> text'), /^> \*\*Sujeet's Notes\*\*/);
});

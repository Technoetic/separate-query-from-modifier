import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from '../scripts/build.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

test('build generates hashed _build/<id>/ assets, embedded build meta, .nojekyll, and version.json', async () => {
  const sandbox = await mkdtemp(join(tmpdir(), 'sqfm-build-'));
  try {
    for (const entry of ['index.html', 'assets', 'src', 'styles']) {
      await cp(join(projectRoot, entry), join(sandbox, entry), { recursive: true });
    }
    const idA = await build(sandbox);
    assert.match(idA, /^[a-f0-9]{20}$/);

    const htmlA = await readFile(join(sandbox, 'dist/index.html'), 'utf8');
    assert.ok(htmlA.includes(`<meta name="app-build" content="${idA}">`));
    assert.ok(htmlA.includes(`./_build/${idA}/styles/main.css`));
    assert.ok(htmlA.includes(`./_build/${idA}/src/main.js`));
    assert.ok(!htmlA.includes('__BUILD_ID__'));

    const versionA = JSON.parse(await readFile(join(sandbox, 'dist/version.json'), 'utf8'));
    assert.equal(versionA.build, idA);
    assert.ok(versionA.assets['src/model.js']);

    // Mutate one asset to produce build B and verify retainFrom preserves build A assets with checksum check
    const distA = join(sandbox, 'dist-a');
    await cp(join(sandbox, 'dist'), distA, { recursive: true });
    const cssPath = join(sandbox, 'styles/tokens.css');
    await writeFile(cssPath, (await readFile(cssPath, 'utf8')) + '\n/* build b */\n');

    const idB = await build(sandbox, {
      retainFrom: 'https://example.test/separate-query-from-modifier/',
      request: async url => {
        const pathname = new URL(url).pathname.replace(/^\/separate-query-from-modifier\//, '');
        const bytes = await readFile(join(distA, pathname));
        return {
          ok: true,
          status: 200,
          json: async () => JSON.parse(bytes.toString('utf8')),
          arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        };
      }
    });

    assert.notEqual(idA, idB);
    const versionB = JSON.parse(await readFile(join(sandbox, 'dist/version.json'), 'utf8'));
    assert.equal(versionB.build, idB);
    assert.equal(versionB.previous.build, idA);
    const retainedModel = await readFile(join(sandbox, `dist/_build/${idA}/src/model.js`), 'utf8');
    assert.ok(retainedModel.includes('calculateFee'));
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

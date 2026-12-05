// Bundles ui-entry.ts for the demo-video stage page, with the extension's storage module
// swapped for storage-stub.ts so the real Deep View reads records from web/src/data/subjects.json.
// Usage: bun extension/scripts/demo-video/build-ui.ts <outfile.js>
import path from 'node:path';

const here = import.meta.dir;
const outfile = process.argv[2];
if (!outfile) throw new Error('usage: bun build-ui.ts <outfile.js>');

const result = await Bun.build({
  entrypoints: [path.join(here, 'ui-entry.ts')],
  format: 'iife',
  target: 'browser',
  plugins: [
    {
      name: 'opencred-storage-stub',
      setup(build) {
        build.onResolve({ filter: /lib\/storage$/ }, () => ({ path: path.join(here, 'storage-stub.ts') }));
      },
    },
  ],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
await Bun.write(outfile, await result.outputs[0].text());

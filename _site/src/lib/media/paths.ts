// Where generated image renditions live before they reach the site. Shared by the page renderer (writes)
// and the post-assets integration (dev: serves, build: copies into dist/).
import path from 'node:path';

export type ImageMode = 'dev' | 'build';

const cacheRoot = (siteDir: string) => path.join(siteDir, 'node_modules', '.cache', 'sp-images');

/** Content-addressed renditions, kept across builds. */
export const renditionCacheDir = (siteDir: string) => path.join(cacheRoot(siteDir), 'renditions');

/** Mirrors public URL paths, e.g. `<dir>/engineering/x/_assets/_opt/<file>`. */
export const stagingDir = (siteDir: string, mode: ImageMode) => path.join(cacheRoot(siteDir), mode);

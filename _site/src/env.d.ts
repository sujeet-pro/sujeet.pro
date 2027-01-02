interface ImportMetaEnv {
  /** Absolute repo root (parent of _site), injected by astro.config.mjs. */
  readonly SP_REPO_ROOT: string;
  readonly PUBLIC_GA_MEASUREMENT_ID?: string;
  readonly PUBLIC_CF_ANALYTICS_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Type-only contract shared by the build (search-index.ts) and the browser palette. */
export interface SearchIndex {
  schemaVersion: 1;
  posts: Array<{
    title: string;
    description: string;
    url: string;
    /** Section and folder titles above the post, e.g. ["Engineering", "Decisions"]. */
    trail: string[];
    tags: string[];
    sections: Array<{ id: string; title: string }>;
  }>;
}

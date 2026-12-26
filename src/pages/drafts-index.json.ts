import type { APIRoute } from 'astro';
import { getDraftIndex } from '../lib/articles/drafts-index';

// Unlisted tier (§3): this index and the noindex /drafts/ catalog are the only draft discovery surfaces.
// The homepage fetches this file only for `/?drafts=true` in production.
export const GET: APIRoute = () => {
  const body = getDraftIndex();
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};

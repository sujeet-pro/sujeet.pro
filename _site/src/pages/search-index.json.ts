import type { APIRoute } from 'astro';
import { buildSearchIndex } from '../lib/search-index';

export const GET: APIRoute = async () =>
  new Response((await buildSearchIndex()).body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });

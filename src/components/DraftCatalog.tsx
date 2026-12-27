import { useState } from 'react';
import type { z } from 'astro/zod';
import type { DraftsIndexSchema } from '../lib/articles/schema';

type DraftsIndex = z.infer<typeof DraftsIndexSchema>;

interface Props {
  data: DraftsIndex;
  className: string;
}

export default function DraftCatalog({ data, className }: Props) {
  const [query, setQuery] = useState('');
  const [seriesFilter, setSeriesFilter] = useState('');
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const seriesOptions = Array.from(
    new Map(data.drafts.flatMap((draft) => draft.series.map((series) => [series.slug, series] as const))).values(),
  ).sort((a, b) => a.title.localeCompare(b.title));
  const filteredDrafts = data.drafts.filter((draft) => {
    const matchesSeries = !seriesFilter
      ? true
      : seriesFilter === 'unassigned'
        ? draft.series.length === 0
        : draft.series.some((series) => series.slug === seriesFilter);
    const searchable = [draft.title, draft.slug, draft.archetype, draft.phase, ...draft.series.map((series) => series.title)]
      .join(' ')
      .toLocaleLowerCase();
    return matchesSeries && (!normalizedQuery || searchable.includes(normalizedQuery));
  });

  return (
    <section className={className} aria-label="Unlisted drafts and prototypes">
      <div className="sp-section-title" style={{ margin: 0 }}>
        Unlisted drafts &amp; prototypes · noindex
      </div>
      <p style={{ margin: '8px 0 0', color: 'var(--sp-ink-secondary)' }}>
        Developed drafts contain substantive prose and cited sources but still need owner review. Outline entries are
        planning material. All remain unlisted and excluded from search indexing.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 14 }}>
        <label htmlFor="sp-drafts-search" style={{ display: 'grid', gap: 5, fontSize: '0.78rem', fontWeight: 600, color: 'var(--sp-ink-secondary)' }}>
          Search drafts
          <input
            id="sp-drafts-search"
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            style={{ width: '100%', minHeight: 40, padding: '7px 10px', border: '1px solid var(--sp-border-strong)', borderRadius: 'var(--sp-radius-sm)', background: 'var(--sp-surface)', color: 'var(--sp-ink)', font: 'inherit' }}
          />
        </label>
        <label htmlFor="sp-drafts-series" style={{ display: 'grid', gap: 5, fontSize: '0.78rem', fontWeight: 600, color: 'var(--sp-ink-secondary)' }}>
          Filter drafts by series
          <select
            id="sp-drafts-series"
            value={seriesFilter}
            onChange={(event) => setSeriesFilter(event.currentTarget.value)}
            style={{ width: '100%', minHeight: 40, padding: '7px 10px', border: '1px solid var(--sp-border-strong)', borderRadius: 'var(--sp-radius-sm)', background: 'var(--sp-surface)', color: 'var(--sp-ink)', font: 'inherit' }}
          >
            <option value="">All series</option>
            {seriesOptions.map((series) => <option key={series.slug} value={series.slug}>{series.title}</option>)}
            {data.drafts.some((draft) => draft.series.length === 0) && <option value="unassigned">Unassigned</option>}
          </select>
        </label>
      </div>
      <p role="status" aria-live="polite" style={{ margin: '12px 0 0', fontSize: '0.78rem', color: 'var(--sp-ink-muted)' }}>
        Showing {filteredDrafts.length} of {data.drafts.length} drafts
      </p>
      <ul className="sp-drafts-list" data-sp-drafts-list>
        {filteredDrafts.map((draft) => (
          <li key={draft.url} data-sp-draft-item>
            <strong>
              {draft.phase === 'review'
                ? 'Draft · Needs review'
                : draft.contentStatus === 'developed'
                  ? 'Developed draft'
                  : 'Outline'}{' '}
              · {draft.phase}
            </strong>{' '}
            <a href={draft.url}>{draft.title}</a>
            {draft.series.length > 0 && <span style={{ marginLeft: 8, color: 'var(--sp-ink-secondary)', fontSize: '0.8rem' }}>{draft.series.map((series) => series.title).join(' · ')}</span>}{' '}
            <span className="sp-mono">{draft.url}</span>
          </li>
        ))}
        {filteredDrafts.length === 0 && <li>No drafts match these filters.</li>}
      </ul>
      {data.prototypes.length > 0 && (
        <>
          <h3 style={{ margin: '18px 0 0', fontSize: '0.9rem' }}>Prototypes</h3>
          <ul className="sp-drafts-list">
            {data.prototypes.map((prototype) => (
              <li key={prototype.url} data-sp-prototype-item>
                <strong>Prototype v{prototype.version}{prototype.latest ? ' (latest)' : ''}</strong>{' '}
                <a href={prototype.url}>{prototype.slug}</a>{' '}
                <span className="sp-mono">{prototype.url}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.drafts.length + data.prototypes.length === 0 && <p>Nothing unlisted right now.</p>}
    </section>
  );
}
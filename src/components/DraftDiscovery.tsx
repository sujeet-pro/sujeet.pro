import { useEffect, useState } from 'react';
import DraftCatalog from './DraftCatalog';
import { spConfig } from '../../sp.config.ts';
import type { z } from 'astro/zod';
import type { DraftsIndexSchema } from '../lib/articles/schema';

type DraftsIndex = z.infer<typeof DraftsIndexSchema>;

interface Props {
  showInDev: boolean;
  initialData?: DraftsIndex;
}

export default function DraftDiscovery({ showInDev, initialData }: Props) {
  const [data, setData] = useState<DraftsIndex | null>(initialData ?? null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(showInDev);

  useEffect(() => {
    const on = showInDev || new URLSearchParams(window.location.search).get(spConfig.features.draftDiscoveryParam) === 'true';
    if (!on) return;
    setVisible(true);
    if (data) return;
    let live = true;
    fetch('/drafts-index.json')
      .then((r) => (r.ok ? (r.json() as Promise<DraftsIndex>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [data, showInDev]);

  if (!visible) return null;
  if (failed) return <aside className="sp-drafts-tray">Could not load the drafts index.</aside>;
  if (!data) return <aside className="sp-drafts-tray">Loading drafts index…</aside>;
  return (
    <div>
      <p style={{ margin: '20px 0 -12px', fontSize: '0.86rem', color: 'var(--sp-ink-secondary)' }}>
        Local draft discovery is enabled. <a href="/drafts/">Browse all draft outlines and prototypes</a>.
      </p>
      <DraftCatalog data={data} className="sp-drafts-tray" />
    </div>
  );
}

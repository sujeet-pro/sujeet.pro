import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';

interface FactPayload {
  claim: string;
  sourceTitle: string;
  sourceUrl?: string;
  sourceCategory?: 'spec' | 'docs' | 'blog' | 'paper' | 'article';
  checkedAt?: string;
  method?: string;
  statement?: string;
  status?: 'verified' | 'assumption' | 'caveat';
}

const STATUS_LABEL: Record<string, string> = {
  verified: 'Verified fact',
  assumption: 'Design assumption',
  caveat: 'Verification caveat',
};

const CAT_LABEL: Record<string, string> = {
  spec: 'RFC / Spec',
  docs: 'Official Docs',
  blog: 'Official Blog',
  paper: 'Paper',
  article: 'Article',
};

/**
 * Single Radix Dialog shared across all <FactCheck /> badges on an article page.
 * Opens on delegated click of `[data-sp-fact]`; closes on Esc / backdrop / button and restores focus to opener.
 */
export default function FactCheckModal() {
  const [open, setOpen] = useState(false);
  const [fact, setFact] = useState<FactPayload | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-sp-fact]');
      if (!btn) return;
      ev.preventDefault();
      try {
        const parsed = JSON.parse(btn.dataset.spFact ?? '{}') as FactPayload;
        if (!parsed.claim || !parsed.sourceTitle) return;
        openerRef.current = btn;
        setFact(parsed);
        setOpen(true);
      } catch {
        // Ignore malformed payloads
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const status = fact?.status ?? 'verified';
  const cat = fact?.sourceCategory ?? 'docs';

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="sp-dialog-overlay" />
        <Dialog.Content
          className="sp-dialog-content sp-fact-dialog"
          onCloseAutoFocus={(e) => {
            if (openerRef.current?.isConnected) {
              e.preventDefault();
              openerRef.current.focus();
            }
          }}
        >
          <div className="sp-modal-header">
            <div className="sp-fact-dialog-titlewrap">
              <span className={`sp-fact-status sp-fact-status-${status}`}>
                {STATUS_LABEL[status] ?? 'Verified fact'}
              </span>
              {fact?.sourceCategory && (
                <span className={`sp-src-pill sp-src-pill-${cat}`}>{CAT_LABEL[cat] ?? cat}</span>
              )}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="sp-icon-btn" aria-label="Close verification details">
                ✕
              </button>
            </Dialog.Close>
          </div>

          {fact && (
            <div className="sp-modal-body sp-fact-dialog-body">
              <Dialog.Title className="sp-fact-dialog-claim">{fact.claim}</Dialog.Title>
              <Dialog.Description className="sp-sr-only">
                Verification record showing source, method, and check date.
              </Dialog.Description>

              {fact.statement && (
                <blockquote className="sp-fact-dialog-quote">
                  {fact.statement}
                </blockquote>
              )}

              <dl className="sp-fact-dl">
                <div>
                  <dt>Source</dt>
                  <dd>{fact.sourceTitle}</dd>
                </div>
                {fact.checkedAt && (
                  <div>
                    <dt>Verified on</dt>
                    <dd className="sp-mono">{fact.checkedAt}</dd>
                  </div>
                )}
                {fact.method && (
                  <div>
                    <dt>How verified</dt>
                    <dd>{fact.method}</dd>
                  </div>
                )}
              </dl>

              {fact.sourceUrl && (
                <div className="sp-fact-dialog-actions">
                  <a
                    className="sp-xp-open"
                    href={fact.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open primary source ↗
                  </a>
                </div>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

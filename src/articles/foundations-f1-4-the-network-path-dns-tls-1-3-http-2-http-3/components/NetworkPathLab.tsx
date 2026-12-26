import { type CSSProperties, useId, useMemo, useState } from 'react';

type ProtocolId = 'http1-tls12' | 'http2-tls13' | 'http3-quic';
type ConnectionState = 'cold' | 'warm' | '0rtt';
type DnsState = 'cached' | 'cold';
type LossState = 'none' | 'single-loss';

interface StageRow {
  id: string;
  phase: string;
  layer: 'DNS' | 'Transport' | 'TLS' | 'HTTP' | 'Loss';
  rtts: number;
  detail: string;
  tone: 'healthy' | 'degraded' | 'failed' | 'fallback' | 'neutral';
}

interface StreamOutcome {
  stream: string;
  asset: string;
  status: 'delivered' | 'stalled' | 'retransmitting';
  extraRtts: number;
  note: string;
}

interface ProtocolSpec {
  id: ProtocolId;
  label: string;
  shortLabel: string;
  transport: string;
  rfcs: string;
  supportsZeroRtt: boolean;
  alpn: string;
  connectionsNote: string;
}

const PROTOCOLS: readonly ProtocolSpec[] = [
  {
    id: 'http1-tls12',
    label: 'HTTP/1.1 + TLS 1.2',
    shortLabel: 'H1 / TLS 1.2',
    transport: 'TCP (up to 6 sockets/origin)',
    rfcs: 'RFC 9112 · RFC 5246',
    supportsZeroRtt: false,
    alpn: 'http/1.1',
    connectionsNote: 'Up to 6 parallel TCP sockets per origin (browser convention, not spec). Each cold socket pays its own handshake and IW10 slow start.',
  },
  {
    id: 'http2-tls13',
    label: 'HTTP/2 + TLS 1.3',
    shortLabel: 'H2 / TLS 1.3',
    transport: 'TCP (1 multiplexed socket)',
    rfcs: 'RFC 9113 · RFC 8446 · RFC 7541',
    supportsZeroRtt: true,
    alpn: 'h2',
    connectionsNote: '1 multiplexed TCP connection carries interleaved binary streams with HPACK header compression. Kernel enforces single ordered byte delivery.',
  },
  {
    id: 'http3-quic',
    label: 'HTTP/3 + QUIC',
    shortLabel: 'H3 / QUIC',
    transport: 'UDP + fused TLS 1.3',
    rfcs: 'RFC 9114 · RFC 9000 · RFC 9001 · RFC 9204',
    supportsZeroRtt: true,
    alpn: 'h3',
    connectionsNote: '1 UDP-based QUIC connection with per-stream loss recovery, Connection IDs for network migration, and QPACK header compression.',
  },
];

// ASSUMPTION: illustrative hop count for a cold iterative walk (root -> TLD -> authoritative)
// assuming the stub shares or sits adjacent to the recursive resolver. Real paths vary widely.
const COLD_DNS_RTTS = 3;
// ASSUMPTION: single lost packet modeled as +1 RTT recovery (fast retransmit / PTO-free ACK loss path).
// Severe loss, tail loss, or RTO backoff can add multiple RTTs.
const SINGLE_LOSS_RECOVERY_RTTS = 1;

function computeSimulation(
  protocol: ProtocolId,
  conn: ConnectionState,
  dns: DnsState,
  loss: LossState,
  baseRttMs: number,
) {
  const effectiveConn: ConnectionState = protocol === 'http1-tls12' && conn === '0rtt' ? 'warm' : conn;
  const stages: StageRow[] = [];

  // 1. DNS stage
  if (dns === 'cached') {
    stages.push({
      id: 'dns-hit',
      phase: 'DNS lookup (cached)',
      layer: 'DNS',
      rtts: 0,
      detail: 'Browser HostCache or OS resolver hit; no iterative query sent on the wire.',
      tone: 'healthy',
    });
  } else {
    stages.push({
      id: 'dns-miss',
      phase: 'DNS iterative walk (cold)',
      layer: 'DNS',
      rtts: COLD_DNS_RTTS,
      detail: 'ASSUMPTION: 3 sequential referrals/queries (root -> TLD -> authoritative) assuming cached hints.',
      tone: 'degraded',
    });
  }

  // 2. Transport + TLS stages
  let handshakeRtts = 0;
  let reqResRtts = 1;
  let replayRisk: 'none' | 'early-data' = 'none';
  let forwardSecrecy = '';
  let replayNote = '';

  if (protocol === 'http1-tls12') {
    if (effectiveConn === 'cold') {
      stages.push({
        id: 'tcp-hs',
        phase: 'TCP 3-way handshake',
        layer: 'Transport',
        rtts: 1,
        detail: 'SYN -> SYN-ACK -> ACK establishes one kernel byte stream (per socket, up to 6 sockets).',
        tone: 'neutral',
      });
      stages.push({
        id: 'tls12-full',
        phase: 'TLS 1.2 full handshake',
        layer: 'TLS',
        rtts: 2,
        detail: 'Negotiates cipher before key exchange: ClientHello/ServerHello (RTT 1), ClientKeyExchange/Finished (RTT 2).',
        tone: 'degraded',
      });
      handshakeRtts = 3;
      forwardSecrecy = 'Depends on cipher suite (ECDHE required; static RSA lacks FS).';
      replayNote = 'Replay-safe: fresh randoms exchanged before application bytes are sent.';
    } else {
      stages.push({
        id: 'tcp-hs',
        phase: 'TCP 3-way handshake',
        layer: 'Transport',
        rtts: 1,
        detail: 'New TCP socket still pays 1 RTT SYN -> SYN-ACK -> ACK before TLS resumes.',
        tone: 'neutral',
      });
      stages.push({
        id: 'tls12-abbr',
        phase: 'TLS 1.2 abbreviated resume',
        layer: 'TLS',
        rtts: 1,
        detail: 'Session ID/ticket resumption skips certificate and key exchange; exchanges Finished in 1 RTT.',
        tone: 'healthy',
      });
      handshakeRtts = 2;
      forwardSecrecy = 'No fresh DH exchange in abbreviated resume; relies on prior master secret / STEK.';
      replayNote = 'Replay-safe: fresh client/server randoms protect application data.';
    }
    stages.push({
      id: 'http-req',
      phase: 'HTTP/1.1 request + response',
      layer: 'HTTP',
      rtts: 1,
      detail: 'Plain-text headers sent; response arrives after 1 RTT (plus server think time, excluded here).',
      tone: 'neutral',
    });
  } else if (protocol === 'http2-tls13') {
    if (effectiveConn === 'cold') {
      stages.push({
        id: 'tcp-hs',
        phase: 'TCP 3-way handshake',
        layer: 'Transport',
        rtts: 1,
        detail: 'SYN -> SYN-ACK -> ACK establishes one shared multiplexed TCP connection.',
        tone: 'neutral',
      });
      stages.push({
        id: 'tls13-full',
        phase: 'TLS 1.3 full handshake + ALPN h2',
        layer: 'TLS',
        rtts: 1,
        detail: 'Speculative (EC)DHE key_share in ClientHello cuts TLS setup to 1 RTT; certs encrypted after ServerHello.',
        tone: 'healthy',
      });
      handshakeRtts = 2;
      forwardSecrecy = 'Mandatory ephemeral (EC)DHE forward secrecy (RFC 8446).';
      replayNote = 'Replay-safe: fresh server random and ephemeral keys bind the transcript.';
    } else if (effectiveConn === 'warm') {
      stages.push({
        id: 'tcp-hs',
        phase: 'TCP 3-way handshake',
        layer: 'Transport',
        rtts: 1,
        detail: 'New TCP connection still requires 1 RTT before TLS 1.3 PSK messages cross the wire (TFO omitted due to middlebox drops).',
        tone: 'neutral',
      });
      stages.push({
        id: 'tls13-psk',
        phase: 'TLS 1.3 PSK-(EC)DHE resume',
        layer: 'TLS',
        rtts: 1,
        detail: 'Resumes session ticket in 1 RTT without sending early data; avoids cert chain and verifies fresh key_share.',
        tone: 'healthy',
      });
      handshakeRtts = 2;
      forwardSecrecy = 'Forward-secret in PSK-(EC)DHE mode; ticket lifetime capped at 7 days (604,800 s).';
      replayNote = 'Replay-safe: request waits until handshake completes (no 0-RTT early data).';
    } else {
      stages.push({
        id: 'tcp-hs',
        phase: 'TCP 3-way handshake',
        layer: 'Transport',
        rtts: 1,
        detail: 'TCP SYN -> SYN-ACK -> ACK still precedes ClientHello on a new socket.',
        tone: 'neutral',
      });
      stages.push({
        id: 'tls13-0rtt',
        phase: 'TLS 1.3 0-RTT flight + HTTP/2 req',
        layer: 'TLS',
        rtts: 1,
        detail: 'Idempotent GET rides inside ClientHello (0 extra TLS wait); server responds with Finished + HTTP data in 1 RTT.',
        tone: 'fallback',
      });
      handshakeRtts = 1;
      reqResRtts = 0; // folded into the combined 1-RTT 0-RTT flight
      replayRisk = 'early-data';
      forwardSecrecy = '0-RTT early data is NOT forward secret (encrypted under PSK only, RFC 8446 §2.3). Post-handshake 1-RTT traffic keeps FS.';
      replayNote = 'REPLAYABLE: Early data lacks server randomness. Restrict to idempotent GET/HEAD/OPTIONS; emit Early-Data: 1 and return 425 Too Early on unsafe methods (RFC 8470).';
    }
    if (reqResRtts > 0) {
      stages.push({
        id: 'http2-req',
        phase: 'HTTP/2 request + response',
        layer: 'HTTP',
        rtts: 1,
        detail: '24-octet preface + SETTINGS overlap client request; binary frames + HPACK carry 3 multiplexed streams.',
        tone: 'healthy',
      });
    }
  } else {
    // http3-quic
    if (effectiveConn === 'cold') {
      stages.push({
        id: 'quic-full',
        phase: 'QUIC + TLS 1.3 fused handshake',
        layer: 'TLS',
        rtts: 1,
        detail: 'UDP datagrams carry TLS 1.3 CRYPTO frames directly; transport and ALPN h3 finish together in 1 RTT.',
        tone: 'healthy',
      });
      stages.push({
        id: 'http3-req',
        phase: 'HTTP/3 request + response',
        layer: 'HTTP',
        rtts: 1,
        detail: '3 independent bidirectional QUIC streams (IDs 0, 4, 8) + QPACK header coding.',
        tone: 'healthy',
      });
      handshakeRtts = 1;
      forwardSecrecy = 'Mandatory ephemeral (EC)DHE forward secrecy for 1-RTT application keys (RFC 9001).';
      replayNote = 'Replay-safe: full 1-RTT handshake completes before application request is sent.';
    } else if (effectiveConn === 'warm') {
      stages.push({
        id: 'quic-psk',
        phase: 'QUIC + TLS 1.3 PSK resume (no early data)',
        layer: 'TLS',
        rtts: 1,
        detail: '1-RTT resumed handshake over UDP with fresh (EC)DHE share; skips certificate chain.',
        tone: 'healthy',
      });
      stages.push({
        id: 'http3-req',
        phase: 'HTTP/3 request + response',
        layer: 'HTTP',
        rtts: 1,
        detail: 'Request sent after 1-RTT confirmation; avoids replay surface completely.',
        tone: 'healthy',
      });
      handshakeRtts = 1;
      forwardSecrecy = 'Forward-secret in PSK-(EC)DHE mode; ticket lifetime capped at 7 days (RFC 8446).';
      replayNote = 'Replay-safe: early data disabled; non-idempotent requests remain protected.';
    } else {
      stages.push({
        id: 'quic-0rtt',
        phase: 'QUIC 0-RTT early data + HTTP/3 req',
        layer: 'TLS',
        rtts: 1,
        detail: 'Client ships HTTP/3 GET alongside Initial + 0-RTT packets immediately (0 RTT setup wait); response arrives in 1 RTT.',
        tone: 'fallback',
      });
      handshakeRtts = 0;
      reqResRtts = 0;
      replayRisk = 'early-data';
      forwardSecrecy = '0-RTT early data is NOT forward secret (RFC 8446 §2.3; PSK-derived keys). 1-RTT response keys retain FS.';
      replayNote = 'REPLAYABLE: RFC 9001 §9.2 places replay defense on HTTP. Allow idempotent GET/HEAD/OPTIONS only; forward Early-Data: 1 and return 425 Too Early for unsafe methods (RFC 8470).';
    }
  }

  // 3. Packet loss & Head-of-Line blocking stage
  let lossPenaltyRtts = 0;
  let holSummary = '';
  let streams: StreamOutcome[];

  if (loss === 'none') {
    holSummary = 'No loss — all 3 streams complete without retransmission stalls.';
    streams = [
      { stream: 'Stream A', asset: 'style.css', status: 'delivered', extraRtts: 0, note: 'On time' },
      { stream: 'Stream B', asset: 'hero.webp', status: 'delivered', extraRtts: 0, note: 'On time' },
      { stream: 'Stream C', asset: 'catalog.json', status: 'delivered', extraRtts: 0, note: 'On time' },
    ];
  } else {
    lossPenaltyRtts = SINGLE_LOSS_RECOVERY_RTTS;
    if (protocol === 'http1-tls12') {
      holSummary = 'Isolated to socket A (+1 RTT on Stream A only). Separate TCP connections avoid cross-stream stalls at the cost of extra handshakes and independent slow starts.';
      streams = [
        { stream: 'Socket A', asset: 'style.css', status: 'retransmitting', extraRtts: 1, note: 'Segment lost; waits +1 RTT retransmit' },
        { stream: 'Socket B', asset: 'hero.webp', status: 'delivered', extraRtts: 0, note: 'Unaffected (separate TCP socket)' },
        { stream: 'Socket C', asset: 'catalog.json', status: 'delivered', extraRtts: 0, note: 'Unaffected (separate TCP socket)' },
      ];
      stages.push({
        id: 'loss-h1',
        phase: 'Single packet loss (Socket A)',
        layer: 'Loss',
        rtts: 1,
        detail: 'ASSUMPTION: +1 RTT recovery for Stream A only; B and C finish on separate TCP sockets.',
        tone: 'degraded',
      });
    } else if (protocol === 'http2-tls13') {
      holSummary = 'TCP HEAD-OF-LINE BLOCKING: All 3 streams stall (+1 RTT) in the kernel receive buffer until Stream A\'s missing segment arrives.';
      streams = [
        { stream: 'Stream 1 (A)', asset: 'style.css', status: 'retransmitting', extraRtts: 1, note: 'Lost segment triggers retransmit' },
        { stream: 'Stream 3 (B)', asset: 'hero.webp', status: 'stalled', extraRtts: 1, note: 'STALLED behind A in TCP byte queue' },
        { stream: 'Stream 5 (C)', asset: 'catalog.json', status: 'stalled', extraRtts: 1, note: 'STALLED behind A in TCP byte queue' },
      ];
      stages.push({
        id: 'loss-h2',
        phase: 'TCP HoL blocking (all streams)',
        layer: 'Loss',
        rtts: 1,
        detail: 'ASSUMPTION: +1 RTT retransmit stalls Streams A, B, and C together because TCP enforces single-stream ordering.',
        tone: 'failed',
      });
    } else {
      holSummary = 'Per-stream recovery: only Stream A waits (+1 RTT). Streams B and C continue advancing over UDP (assuming no missing QPACK encoder-stream insert).';
      streams = [
        { stream: 'Stream 0 (A)', asset: 'style.css', status: 'retransmitting', extraRtts: 1, note: 'Lost STREAM frame retransmitted independently' },
        { stream: 'Stream 4 (B)', asset: 'hero.webp', status: 'delivered', extraRtts: 0, note: 'Delivered immediately (no TCP HoL)' },
        { stream: 'Stream 8 (C)', asset: 'catalog.json', status: 'delivered', extraRtts: 0, note: 'Delivered immediately (no TCP HoL)' },
      ];
      stages.push({
        id: 'loss-h3',
        phase: 'QUIC stream-scoped loss (Stream A)',
        layer: 'Loss',
        rtts: 1,
        detail: 'ASSUMPTION: +1 RTT recovery for Stream A only; B and C bypass the gap in user space.',
        tone: 'degraded',
      });
    }
  }

  const dnsRtts = dns === 'cold' ? COLD_DNS_RTTS : 0;
  const totalRtts = stages.reduce((sum, s) => sum + s.rtts, 0);
  const totalMs = totalRtts * baseRttMs;
  const transportFirstByteRtts = totalRtts - dnsRtts;

  return {
    effectiveConn,
    dnsRtts,
    handshakeRtts,
    transportFirstByteRtts,
    lossPenaltyRtts,
    totalRtts,
    totalMs,
    replayRisk,
    forwardSecrecy,
    replayNote,
    holSummary,
    streams,
    stages,
  };
}

const labBoxStyle: CSSProperties = {
  margin: '1.5rem 0',
  padding: '18px 20px',
  border: '1px solid var(--sp-border-strong)',
  borderRadius: 'var(--sp-radius-lg)',
  background: 'var(--sp-surface)',
  boxShadow: 'var(--sp-shadow-sm)',
};

const controlsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 12,
  margin: '12px 0 14px',
};

const controlGroupStyle: CSSProperties = {
  border: '1px solid var(--sp-border)',
  borderRadius: 'var(--sp-radius-md)',
  padding: '10px 12px',
  background: 'var(--sp-surface-subtle)',
  margin: 0,
  display: 'grid',
  gap: 6,
  alignContent: 'start',
};

const btnRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
};

const pillStyle: CSSProperties = {
  padding: '6px 10px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border-strong)',
  background: 'var(--sp-surface)',
  color: 'var(--sp-ink)',
  fontSize: '0.82rem',
  fontWeight: 600,
};

const activePillStyle: CSSProperties = {
  ...pillStyle,
  borderColor: 'var(--sp-accent)',
  background: 'var(--sp-accent)',
  color: 'var(--sp-bg)',
};

const statGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 8,
  margin: '0 0 12px',
};

const statCardStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-bg)',
};

const statusBarStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--sp-radius-sm)',
  border: '1px solid var(--sp-border)',
  background: 'var(--sp-surface-subtle)',
  fontSize: '0.88rem',
  margin: '0 0 12px',
};

function badgeStyle(tone: 'healthy' | 'degraded' | 'failed' | 'fallback' | 'neutral'): CSSProperties {
  const palette = {
    healthy: { color: 'var(--sp-diff-add-ink)', bg: 'var(--sp-status-healthy-soft)', border: 'var(--sp-status-healthy)' },
    degraded: { color: 'var(--sp-ink)', bg: 'var(--sp-status-degraded-soft)', border: 'var(--sp-status-degraded)' },
    failed: { color: 'var(--sp-diff-rm-ink)', bg: 'var(--sp-status-failed-soft)', border: 'var(--sp-status-failed)' },
    fallback: { color: 'var(--sp-ink)', bg: 'var(--sp-status-fallback-soft)', border: 'var(--sp-status-fallback)' },
    neutral: { color: 'var(--sp-ink-secondary)', bg: 'var(--sp-surface-subtle)', border: 'var(--sp-border-strong)' },
  }[tone];
  return {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 999,
    fontSize: '0.74rem',
    fontWeight: 600,
    color: palette.color,
    background: palette.bg,
    border: `1px solid ${palette.border}`,
    whiteSpace: 'nowrap',
  };
}

function layerBarStyle(layer: StageRow['layer']): { bg: string; border: string } {
  switch (layer) {
    case 'DNS':
      return { bg: 'var(--sp-status-degraded-soft)', border: 'var(--sp-status-degraded)' };
    case 'Transport':
      return { bg: 'var(--sp-surface)', border: 'var(--sp-border-strong)' };
    case 'TLS':
      return { bg: 'var(--sp-accent-soft)', border: 'var(--sp-accent)' };
    case 'HTTP':
      return { bg: 'var(--sp-status-healthy-soft)', border: 'var(--sp-status-healthy)' };
    case 'Loss':
      return { bg: 'var(--sp-status-failed-soft)', border: 'var(--sp-status-failed)' };
  }
}

export default function NetworkPathLab() {
  const titleId = useId();
  const sliderId = useId();
  const [protocol, setProtocol] = useState<ProtocolId>('http2-tls13');
  const [conn, setConn] = useState<ConnectionState>('cold');
  const [dns, setDns] = useState<DnsState>('cached');
  const [loss, setLoss] = useState<LossState>('none');
  const [baseRttMs, setBaseRttMs] = useState<number>(40);

  const spec = useMemo(
    () => PROTOCOLS.find((p) => p.id === protocol) ?? PROTOCOLS[1],
    [protocol],
  );

  const sim = useMemo(
    () => computeSimulation(protocol, conn, dns, loss, baseRttMs),
    [protocol, conn, dns, loss, baseRttMs],
  );

  const stalledCount = sim.streams.filter((s) => s.status !== 'delivered').length;

  function selectProtocol(next: ProtocolId) {
    setProtocol(next);
    if (next === 'http1-tls12' && conn === '0rtt') {
      setConn('warm');
    }
  }

  return (
    <section
      className="sp-lab sp-network-path-lab"
      data-sp-network-lab
      aria-labelledby={titleId}
      style={labBoxStyle}
    >
      <h3 id={titleId} style={{ marginTop: 0, marginBottom: 6 }}>
        Handshake &amp; RTT path simulator
      </h3>
      <p style={{ marginTop: 0, marginBottom: 10, fontSize: '0.92rem', color: 'var(--sp-ink-secondary)' }}>
        Offline deterministic model comparing round-trip stages, replay exposure, and single-packet loss across HTTP/1.1 + TLS 1.2, HTTP/2 + TLS 1.3, and HTTP/3 + QUIC.
      </p>

      <div style={{ ...btnRowStyle, marginBottom: 10 }} aria-label="Quick scenarios">
        <button
          type="button"
          style={pillStyle}
          onClick={() => {
            setProtocol('http1-tls12');
            setConn('cold');
            setDns('cold');
            setLoss('none');
          }}
        >
          Preset: Legacy cold
        </button>
        <button
          type="button"
          style={pillStyle}
          onClick={() => {
            setProtocol('http2-tls13');
            setConn('cold');
            setDns('cached');
            setLoss('single-loss');
          }}
        >
          Preset: H2 TCP HoL stall
        </button>
        <button
          type="button"
          style={pillStyle}
          onClick={() => {
            setProtocol('http3-quic');
            setConn('cold');
            setDns('cached');
            setLoss('single-loss');
          }}
        >
          Preset: H3 loss isolation
        </button>
        <button
          type="button"
          style={pillStyle}
          onClick={() => {
            setProtocol('http3-quic');
            setConn('0rtt');
            setDns('cached');
            setLoss('none');
          }}
        >
          Preset: H3 0-RTT resume
        </button>
      </div>

      <div style={controlsGridStyle}>
        <fieldset style={controlGroupStyle} className="sp-net-control-group">
          <legend style={{ fontWeight: 600, fontSize: '0.82rem', padding: '0 4px' }}>
            Protocol stack
          </legend>
          <div style={btnRowStyle} role="group" aria-label="Protocol stack">
            {PROTOCOLS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-sp-net-protocol={p.id}
                aria-pressed={protocol === p.id}
                style={protocol === p.id ? activePillStyle : pillStyle}
                onClick={() => selectProtocol(p.id)}
              >
                {p.shortLabel}
              </button>
            ))}
          </div>
          <span style={{ fontSize: '0.76rem', color: 'var(--sp-ink-secondary)' }}>
            {spec.transport} · {spec.rfcs}
          </span>
        </fieldset>

        <fieldset style={controlGroupStyle} className="sp-net-control-group">
          <legend style={{ fontWeight: 600, fontSize: '0.82rem', padding: '0 4px' }}>
            Connection state
          </legend>
          <div style={btnRowStyle} role="group" aria-label="Connection state">
            <button
              type="button"
              data-sp-net-conn="cold"
              aria-pressed={sim.effectiveConn === 'cold'}
              style={sim.effectiveConn === 'cold' ? activePillStyle : pillStyle}
              onClick={() => setConn('cold')}
            >
              Cold
            </button>
            <button
              type="button"
              data-sp-net-conn="warm"
              aria-pressed={sim.effectiveConn === 'warm'}
              style={sim.effectiveConn === 'warm' ? activePillStyle : pillStyle}
              onClick={() => setConn('warm')}
            >
              Warm / Resumed
            </button>
            <button
              type="button"
              data-sp-net-conn="0rtt"
              aria-pressed={sim.effectiveConn === '0rtt'}
              disabled={!spec.supportsZeroRtt}
              aria-disabled={!spec.supportsZeroRtt}
              style={{
                ...(sim.effectiveConn === '0rtt' ? activePillStyle : pillStyle),
                opacity: spec.supportsZeroRtt ? 1 : 0.45,
                cursor: spec.supportsZeroRtt ? 'pointer' : 'not-allowed',
              }}
              onClick={() => {
                if (spec.supportsZeroRtt) setConn('0rtt');
              }}
            >
              0-RTT Early Data
            </button>
          </div>
          <span style={{ fontSize: '0.76rem', color: 'var(--sp-ink-secondary)' }}>
            {spec.supportsZeroRtt
              ? 'Models a new transport connection (not an already-open keep-alive socket, which is 1 RTT).'
              : 'TLS 1.2 has no standard 0-RTT early-data mode; choose TLS 1.3 or QUIC.'}
          </span>
        </fieldset>

        <fieldset style={controlGroupStyle} className="sp-net-control-group">
          <legend style={{ fontWeight: 600, fontSize: '0.82rem', padding: '0 4px' }}>
            DNS cache &amp; packet loss
          </legend>
          <div style={btnRowStyle} role="group" aria-label="DNS cache state">
            <button
              type="button"
              data-sp-net-dns="cached"
              aria-pressed={dns === 'cached'}
              style={dns === 'cached' ? activePillStyle : pillStyle}
              onClick={() => setDns('cached')}
            >
              DNS: Cached (0 RTT)
            </button>
            <button
              type="button"
              data-sp-net-dns="cold"
              aria-pressed={dns === 'cold'}
              style={dns === 'cold' ? activePillStyle : pillStyle}
              onClick={() => setDns('cold')}
            >
              DNS: Cold (+3 RTT)
            </button>
          </div>
          <div style={btnRowStyle} role="group" aria-label="Packet loss state">
            <button
              type="button"
              data-sp-net-loss="none"
              aria-pressed={loss === 'none'}
              style={loss === 'none' ? activePillStyle : pillStyle}
              onClick={() => setLoss('none')}
            >
              Loss: 0%
            </button>
            <button
              type="button"
              data-sp-net-loss="single-loss"
              aria-pressed={loss === 'single-loss'}
              style={loss === 'single-loss' ? activePillStyle : pillStyle}
              onClick={() => setLoss('single-loss')}
            >
              Loss: 1 packet (Stream A)
            </button>
          </div>
        </fieldset>

        <div style={controlGroupStyle} className="sp-net-control-group">
          <label htmlFor={sliderId} style={{ fontWeight: 600, fontSize: '0.82rem' }}>
            Base RTT (illustrative): <span className="sp-mono">{baseRttMs} ms</span>
          </label>
          <input
            id={sliderId}
            data-sp-net-rtt-slider
            type="range"
            min={10}
            max={250}
            step={5}
            value={baseRttMs}
            onChange={(e) => setBaseRttMs(Number(e.currentTarget.value))}
            style={{ width: '100%', accentColor: 'var(--sp-accent)' }}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--sp-ink-secondary)' }}>
            ASSUMPTION: multiplies geometric RTT count only; NOT a production latency measurement.
          </span>
        </div>
      </div>

      <div style={statGridStyle}>
        <div style={statCardStyle}>
          <div style={{ fontSize: '0.72rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
            TOTAL ROUND-TRIPS
          </div>
          <div data-sp-net-total-rtts style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            {sim.totalRtts} RTT
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)' }}>
            Handshake only: {sim.handshakeRtts} RTT
          </div>
        </div>
        <div style={statCardStyle}>
          <div style={{ fontSize: '0.72rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
            ILLUSTRATIVE TOTAL
          </div>
          <div data-sp-net-total-ms style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            {sim.totalMs} ms
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)' }}>
            ASSUMPTION: {sim.totalRtts} × {baseRttMs} ms
          </div>
        </div>
        <div style={statCardStyle}>
          <div style={{ fontSize: '0.72rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
            STREAMS DELAYED
          </div>
          <div
            data-sp-net-stalled-count
            style={{
              fontSize: '1.3rem',
              fontWeight: 700,
              color: stalledCount === 3 ? 'var(--sp-diff-rm-ink)' : stalledCount > 0 ? 'var(--sp-ink)' : 'var(--sp-diff-add-ink)',
            }}
          >
            {stalledCount} / 3
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)' }}>
            {stalledCount === 3 ? 'TCP HoL stall' : stalledCount === 1 ? 'Single stream' : 'No stall'}
          </div>
        </div>
        <div style={statCardStyle}>
          <div style={{ fontSize: '0.72rem', color: 'var(--sp-ink-muted)', fontFamily: 'var(--sp-font-mono)' }}>
            REPLAY EXPOSURE
          </div>
          <div style={{ marginTop: 4 }}>
            {sim.replayRisk === 'early-data' ? (
              <span style={badgeStyle('fallback')}>0-RTT replayable</span>
            ) : (
              <span style={badgeStyle('healthy')}>Replay-safe</span>
            )}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--sp-ink-secondary)', marginTop: 4 }}>
            ALPN: <code>{spec.alpn}</code>
          </div>
        </div>
      </div>

      <p role="status" aria-live="polite" data-sp-net-summary style={statusBarStyle}>
        <strong>{spec.label}</strong> ({sim.effectiveConn}, DNS {dns}, loss {loss === 'none' ? '0%' : '1 packet on Stream A'}):{' '}
        <strong>{sim.totalRtts} RTT</strong> total ({sim.dnsRtts} DNS + {sim.transportFirstByteRtts} transport/TLS/HTTP/loss) ={' '}
        <strong>{sim.totalMs} ms</strong> illustrative at {baseRttMs} ms base RTT. Streams delayed: {stalledCount}/3.{' '}
        {sim.replayRisk === 'early-data' ? 'Replay risk: 0-RTT early data active.' : 'Replay-safe.'}
      </p>

      {/* Proportional RTT bar breakdown */}
      <div style={{ margin: '0 0 14px' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--sp-ink-secondary)', marginBottom: 6 }}>
          Cumulative RTT timeline ({sim.totalRtts} RTT)
        </div>
        <div
          aria-hidden="true"
          style={{
            display: 'flex',
            width: '100%',
            minHeight: 28,
            borderRadius: 'var(--sp-radius-sm)',
            overflow: 'hidden',
            border: '1px solid var(--sp-border-strong)',
            background: 'var(--sp-surface-subtle)',
          }}
        >
          {sim.stages
            .filter((s) => s.rtts > 0)
            .map((s) => {
              const colors = layerBarStyle(s.layer);
              return (
                <div
                  key={s.id}
                  title={`${s.phase}: ${s.rtts} RTT (${s.rtts * baseRttMs} ms illustrative)`}
                  style={{
                    flexGrow: s.rtts,
                    flexBasis: 0,
                    background: colors.bg,
                    color: 'var(--sp-ink)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px 6px',
                    borderRight: `2px solid ${colors.border}`,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {s.layer} ({s.rtts})
                </div>
              );
            })}
        </div>
      </div>

      {/* Stage breakdown table */}
      <div
        role="region"
        aria-label="RTT stage breakdown"
        tabIndex={0}
        style={{ overflowX: 'auto', marginBottom: 14 }}
      >
        <table style={{ width: '100%' }}>
          <caption style={{ textAlign: 'left', fontSize: '0.8rem', color: 'var(--sp-ink-muted)', paddingBottom: 4 }}>
            RTT stage breakdown (first response byte, excluding server think time)
          </caption>
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Layer</th>
              <th scope="col">RTTs</th>
              <th scope="col">Illustrative ms</th>
              <th scope="col">Mechanism</th>
            </tr>
          </thead>
          <tbody>
            {sim.stages.map((s) => (
              <tr key={s.id} data-sp-net-stage={s.id}>
                <th scope="row" style={{ whiteSpace: 'nowrap' }}>
                  {s.phase}
                </th>
                <td>
                  <span style={badgeStyle(s.tone)}>{s.layer}</span>
                </td>
                <td className="sp-mono" style={{ whiteSpace: 'nowrap' }}>
                  {s.rtts} RTT
                </td>
                <td className="sp-mono" style={{ whiteSpace: 'nowrap' }}>
                  {s.rtts * baseRttMs} ms
                </td>
                <td style={{ fontSize: '0.84rem' }}>{s.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stream-level HoL blocking panel */}
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 'var(--sp-radius-md)',
          border: '1px solid var(--sp-border)',
          background: 'var(--sp-bg)',
          marginBottom: 12,
        }}
      >
        <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: 4 }}>
          3-stream delivery impact
        </div>
        <p style={{ margin: '0 0 8px', fontSize: '0.84rem', color: 'var(--sp-ink-secondary)' }} data-sp-net-hol-summary>
          {sim.holSummary}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
          {sim.streams.map((st) => (
            <div
              key={st.stream}
              data-sp-net-stream={st.stream}
              data-sp-net-stream-status={st.status}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--sp-radius-sm)',
                border: '1px solid var(--sp-border)',
                background: 'var(--sp-surface-subtle)',
                fontSize: '0.82rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <strong>{st.stream}</strong>
                <span
                  style={badgeStyle(
                    st.status === 'delivered' ? 'healthy' : st.status === 'stalled' ? 'failed' : 'degraded',
                  )}
                >
                  {st.status === 'delivered' ? 'Delivered' : st.status === 'stalled' ? 'HoL stalled' : `+${st.extraRtts} RTT`}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--sp-ink-secondary)' }}>
                <code>{st.asset}</code> — {st.note}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Security & replay note */}
      <div
        data-sp-net-security
        style={{
          padding: '10px 12px',
          borderRadius: 'var(--sp-radius-sm)',
          borderLeft: `3px solid ${sim.replayRisk === 'early-data' ? 'var(--sp-status-fallback)' : 'var(--sp-status-healthy)'}`,
          background: 'var(--sp-surface-subtle)',
          fontSize: '0.84rem',
          marginBottom: 10,
        }}
      >
        <div>
          <strong>Replay posture:</strong> {sim.replayNote}
        </div>
        <div style={{ marginTop: 4 }}>
          <strong>Forward secrecy:</strong> {sim.forwardSecrecy}
        </div>
        <div style={{ marginTop: 4, color: 'var(--sp-ink-secondary)' }}>
          <strong>Connection model:</strong> {spec.connectionsNote}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--sp-ink-muted)' }}>
        <strong>ASSUMPTION:</strong> Illustrative geometric RTT model only — NOT a production latency benchmark. Uses a
        fixed 3-RTT cold DNS iterative walk (root → TLD → authoritative), equal RTT on every leg, and +1 RTT recovery
        for a single lost packet. Excludes stub-to-recursive RTT, server processing time, TLS CPU cost, TCP initial
        window (IW10) slow-start flights, HelloRetryRequest, QUIC Retry packets, QPACK dynamic-table stalls, and RTO
        exponential backoff. An already-open keep-alive connection takes 1 RTT for the request/response on all three stacks.
      </p>
    </section>
  );
}

import React from 'react';

interface Props {
  latencyData: { stt: number; llm: number; tts: number; total: number; };
}

export const LatencyDashboard: React.FC<Props> = ({ latencyData }) => {
  const computed = latencyData.stt + latencyData.llm + latencyData.tts;
  const display = latencyData.total > 0 ? latencyData.total : computed;
  const isGood = display < 450;
  const hasData = display > 0;
  const maxBar = Math.max(display, 500);

  const pct = (v: number) => `${Math.min(100, (v / maxBar) * 100)}%`;

  return (
    <div className="card">
      <div className="card-inner">
        <div className="card-head">
          <div className="card-title">
            <div className="card-title-icon icon-blue">📊</div>
            E2E Latency Waterfall
          </div>
          {hasData && (
            <span className={`status-badge ${isGood ? 'booked' : 'rescheduled'}`}>
              {isGood ? '🔥 Under 450ms' : '⚠️ Over budget'}
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '16px', alignItems: 'center' }}>
          {/* Speedometer */}
          <div className="latency-speedometer">
            <div className="latency-label">Total E2E</div>
            <div className={`latency-value ${!hasData ? 'zero' : isGood ? 'good' : 'warn'}`}>
              {hasData ? display.toFixed(0) : '—'}
            </div>
            <div className="latency-unit">milliseconds</div>
            <div className={`latency-status ${isGood ? 'good' : 'warn'}`}>
              {!hasData ? 'Waiting…' : isGood ? '✓ Target Met' : '! Above 450ms'}
            </div>
          </div>

          {/* Breakdown bars */}
          <div className="metric-list">
            <div className="metric-row">
              <div className="metric-top">
                <span className="metric-name">
                  <span style={{ color: 'var(--green)' }}>●</span> STT Transcribe
                </span>
                <span className="metric-val text-green">{latencyData.stt > 0 ? `${latencyData.stt.toFixed(0)} ms` : '—'}</span>
              </div>
              <div className="bar-track">
                <div className="bar-fill stt" style={{ width: pct(latencyData.stt) }} />
              </div>
            </div>

            <div className="metric-row">
              <div className="metric-top">
                <span className="metric-name">
                  <span style={{ color: 'var(--amber)' }}>●</span> LLM Reasoning (TTFT)
                </span>
                <span className="metric-val text-amber">{latencyData.llm > 0 ? `${latencyData.llm.toFixed(0)} ms` : '—'}</span>
              </div>
              <div className="bar-track">
                <div className="bar-fill llm" style={{ width: pct(latencyData.llm) }} />
              </div>
            </div>

            <div className="metric-row">
              <div className="metric-top">
                <span className="metric-name">
                  <span style={{ color: 'var(--cyan)' }}>●</span> TTS First Chunk
                </span>
                <span className="metric-val text-cyan">{latencyData.tts > 0 ? `${latencyData.tts.toFixed(0)} ms` : '—'}</span>
              </div>
              <div className="bar-track">
                <div className="bar-fill tts" style={{ width: pct(latencyData.tts) }} />
              </div>
            </div>
          </div>
        </div>

        <div className="latency-insight">
          💡 <strong>How we hit &lt;450 ms:</strong> Client VAD cuts silence transfer → persistent WebSocket skips TCP handshake → sentence chunking streams TTS for sentence 1 while LLM generates sentence 2.
        </div>
      </div>
    </div>
  );
};

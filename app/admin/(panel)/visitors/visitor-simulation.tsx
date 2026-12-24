'use client';

import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type Snapshot = {
  actual: number;
  testers: number;
  simulated: number;
  combined: number;
  date: string;
  minute: number;
  serverTime: number;
  readings: number[];
};

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', timeStyle: 'medium' });

function minuteLabel(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
}

async function readSnapshot(participating: boolean, signal: AbortSignal): Promise<Snapshot> {
  const ping = () => fetch(participating ? '/api/live/test' : '/api/live/test?monitor=1', {
    method: 'POST', headers: { 'X-Storefront': 'live' }, signal,
  });
  let response = await ping();
  if (response.status === 204) response = await ping(); // Confirm the shared browser cookie.
  if (response.status !== 200) throw new Error('Visitor test unavailable');
  const result: Snapshot = await response.json();
  if (result.readings?.length !== 1440 || result.readings[result.minute] !== result.simulated) {
    throw new Error('Missing simulation readings');
  }
  return result;
}

function downloadReadings({ date, readings, minute }: Snapshot) {
  const rows = readings.map((value, index) =>
    [date, minuteLabel(index), value, index <= minute ? 'simulated' : 'projected'].join(',')
  );
  const csv = ['Date,Time (Asia/Colombo),Simulated visitors,Status', ...rows].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `visitor-simulation-${date}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function ReadingsChart({ snapshot }: { snapshot: Snapshot }) {
  const { readings, minute } = snapshot;
  const data = readings.map((value, index) => ({
    minute: index,
    simulated: index <= minute ? value : null,
    projected: index >= minute ? value : null,
  }));
  return (
    <section className="a-card">
      <div className="a-head">
        <div>
          <h2 className="a-h2" style={{ marginBottom: 0 }}>Simulated visitors by minute</h2>
          <p className="a-small">{snapshot.date} · Solid through {minuteLabel(minute)} · Dashed projections assume no future test activity.</p>
        </div>
        <button type="button" className="a-btn ghost small" onClick={() => downloadReadings(snapshot)}>Download CSV</button>
      </div>
      <ResponsiveContainer width="100%" height={245}>
        <LineChart data={data} margin={{ right: 12, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--a-line)" />
          <XAxis dataKey="minute" ticks={[0, 360, 720, 1080, 1439]}
            tickFormatter={minuteLabel} tickLine={false} axisLine={false} fontSize={11} />
          <YAxis domain={[0, 12]} ticks={[0, 3, 6, 9, 12]} tickLine={false} axisLine={false} width={24} fontSize={12} />
          <ReferenceLine x={minute} stroke="var(--a-good)" />
          <Tooltip content={({ active, payload }) => {
            const index = payload?.[0]?.payload?.minute;
            if (!active || index == null) return null;
            return (
              <div className="a-card a-small" style={{ padding: '8px 12px' }}>
                {minuteLabel(index)} · {index > minute ? 'Projected' : 'Simulated'} <strong>{readings[index]}</strong>
              </div>
            );
          }} />
          <Line dataKey="projected" stroke="var(--a-muted)" strokeDasharray="3 3" dot={false} isAnimationActive={false} />
          <Line dataKey="simulated" stroke="var(--a-ink)" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}

export function VisitorSimulation() {
  const [participating, setParticipating] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // A refresh in monitor mode must not accidentally register another test heartbeat.
    try {
      setParticipating(sessionStorage.getItem('cl-test-mode') !== 'monitor');
    } catch {
      setParticipating(false);
    }
  }, []);

  function changeParticipation(enabled: boolean) {
    setParticipating(enabled);
    try {
      sessionStorage.setItem('cl-test-mode', enabled ? 'participate' : 'monitor');
    } catch { /* The selection still applies to this view. */ }
  }

  useEffect(() => {
    if (participating === null) return;
    const active = participating;
    const stop = new AbortController();
    let pending = false;
    let timer: number;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      window.clearTimeout(timer);
      let delay = 15000;
      try {
        const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]);
        const read = () => readSnapshot(active, signal);
        const latest = navigator.locks ? await navigator.locks.request('cl-live', { signal }, read) : await read();
        if (!stop.signal.aborted) {
          // Align the poll to the server's quarter-minute so we catch each new reading.
          delay -= latest.serverTime % 15000;
          setSnapshot(latest);
          setFailed(false);
        }
      } catch {
        if (!stop.signal.aborted) {
          setSnapshot(null);
          setFailed(true);
        }
      } finally {
        pending = false;
        if (!stop.signal.aborted) timer = window.setTimeout(refresh, delay);
      }
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stop.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [participating]);

  return (
    <>
      <div className="a-head">
        <div>
          <label className="a-check">
            <input type="checkbox" disabled={participating === null} checked={participating === true}
              onChange={e => changeParticipation(e.target.checked)} />
            Participate as a test visitor
          </label>
          <p className="a-small">Test activity affects the next daytime simulation on the storefront. After you stop, your test session expires within 45 seconds.</p>
        </div>
        {snapshot && <span className="a-small a-muted">Updated {clock.format(snapshot.serverTime)}</span>}
      </div>
      {failed && <p className="a-notice error" role="alert">Couldn’t load visitor counts. Retrying every 15 seconds.</p>}
      {!failed && !snapshot && <p role="status" className="a-muted">Loading visitor counts…</p>}
      {snapshot && (
        <>
          <div className="a-stats">
            <div className="a-stat">
              <div className="a-stat-label">Live storefront visitors</div>
              <div className="a-stat-value">{snapshot.actual}<small>Browsers active in the shop in the last 45 seconds</small></div>
            </div>
            <div className="a-stat">
              <div className="a-stat-label">Simulated visitors</div>
              <div className="a-stat-value">{snapshot.simulated}<small>{snapshot.testers} active test {snapshot.testers === 1 ? 'visitor' : 'visitors'}</small></div>
            </div>
            <div className="a-stat">
              <div className="a-stat-label">Storefront total</div>
              <div className="a-stat-value">{snapshot.combined}<small>Live + simulated</small></div>
            </div>
          </div>
          <ReadingsChart snapshot={snapshot} />
        </>
      )}
    </>
  );
}

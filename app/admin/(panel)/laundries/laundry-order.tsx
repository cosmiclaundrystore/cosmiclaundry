'use client';

import Link from 'next/link';
import { startTransition, useActionState, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { saveLaundryOrderForm } from '@/lib/admin/actions';

export type LaundryOrderRow = {
  id: string;
  name: string;
  note: string;
  thumb: string | null;
  live: number;
  hidden: number;
  onHome: boolean;
  isActive: boolean;
  /** Set for Laundries grouped under a category, which moves as one block. */
  category: string | null;
};

type Block = { key: string; category: string | null; rows: LaundryOrderRow[] };

/** One block per Laundry, except a category's Laundries share a block where the first of them comes. */
function toBlocks(rows: LaundryOrderRow[]): Block[] {
  const blocks = new Map<string, Block>();
  for (const row of rows) {
    const key = row.category ? `category:${row.category}` : row.id;
    const block = blocks.get(key);
    if (block) block.rows.push(row);
    else blocks.set(key, { key, category: row.category, rows: [row] });
  }
  return [...blocks.values()];
}

/** `list` with the item matching `isMoved` taken out and put back at position `to`. */
function movedTo<T>(list: T[], isMoved: (item: T) => boolean, to: number): T[] {
  const item = list.find(isMoved);
  if (!item) return list;
  const next = list.filter((x) => x !== item);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

/** A block, or one series inside a category's block. */
type Item = { block: string; series?: string };

/** Drag with a mouse or finger. With the keyboard, focus it and press the up or down key. */
function Handle({ label, onDragStart, onStep }: { label: string; onDragStart: (e: PointerEvent) => void; onStep: (step: number) => void }) {
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    onStep(e.key === 'ArrowUp' ? -1 : 1);
  }
  return (
    <button type="button" className="a-drag" aria-label={`Reorder ${label}: drag, or press the up and down keys`} title="Drag to reorder"
      onPointerDown={onDragStart} onKeyDown={onKeyDown}>
      <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
        {[3, 9, 15].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
      </svg>
    </button>
  );
}

export function LaundryOrder({ rows }: { rows: LaundryOrderRow[] }) {
  const [state, formAction, pending] = useActionState(saveLaundryOrderForm, null);
  // The unsaved order; null until something is moved.
  const [draft, setDraft] = useState<Block[] | null>(null);
  const saved = toBlocks(rows);
  const blocks = draft ?? saved;
  const idsOf = (list: Block[]) => list.flatMap((b) => b.rows.map((r) => r.id));
  const changed = idsOf(blocks).join() !== idsOf(saved).join();

  const [dragging, setDragging] = useState<Item | null>(null);
  const table = useRef<HTMLTableElement>(null);

  function moveItem(item: Item, to: number) {
    setDraft((current) => {
      const list = current ?? saved;
      if (!item.series) return movedTo(list, (b) => b.key === item.block, to);
      return list.map((b) => (b.key === item.block ? { ...b, rows: movedTo(b.rows, (r) => r.id === item.series, to) } : b));
    });
  }

  function step(item: Item, by: number) {
    const block = blocks.find((b) => b.key === item.block)!;
    const from = item.series ? block.rows.findIndex((r) => r.id === item.series) : blocks.indexOf(block);
    moveItem(item, from + by);
  }

  /** Follows the pointer until it is let go, scrolling the page when it nears the top or bottom. */
  function startDrag(event: PointerEvent, item: Item) {
    if (event.button !== 0 || pending) return;
    event.preventDefault();
    let y = event.clientY;
    let frame = 0;
    const follow = () => {
      const bodies = [...table.current!.querySelectorAll<HTMLElement>('tbody[data-block]')];
      const others = item.series
        ? [...bodies.find((b) => b.dataset.block === item.block)!.querySelectorAll<HTMLElement>('tr[data-series]')].filter((r) => r.dataset.series !== item.series)
        : bodies.filter((b) => b.dataset.block !== item.block);
      // The new position is the number of other items whose middle is above the pointer.
      moveItem(item, others.filter((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 < y; }).length);
    };
    const tick = () => {
      const by = y < 70 ? -10 : y > window.innerHeight - 70 ? 10 : 0;
      if (by) { window.scrollBy(0, by); follow(); }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (e: globalThis.PointerEvent) => { y = e.clientY; follow(); };
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setDragging(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    frame = requestAnimationFrame(tick);
    setDragging(item);
  }

  const handle = (label: string, item: Item) => (
    <Handle label={label} onDragStart={(e) => startDrag(e, item)} onStep={(by) => step(item, by)} />
  );
  const isDragging = (block: string, series?: string) => dragging?.block === block && dragging.series === series;

  function save() {
    const fd = new FormData();
    for (const id of idsOf(blocks)) fd.append('id', id);
    startTransition(() => formAction(fd));
  }

  function row(l: LaundryOrderRow, grip: React.ReactNode, series?: { block: string }) {
    return (
      <tr key={l.id} data-series={series ? l.id : undefined} className={series && isDragging(series.block, l.id) ? 'a-dragging' : undefined}>
        <td style={{ width: 1, whiteSpace: 'nowrap', paddingLeft: series ? 34 : undefined }}>{grip}</td>
        <td style={{ width: 60 }}>{l.thumb ? <img className="a-thumb" src={l.thumb} alt="" loading="lazy" /> : <div className="a-thumb" />}</td>
        <td><Link className="row-link" href={`/admin/laundries/${l.id}`}>{l.name}</Link><div className="a-small a-muted">{l.note}</div></td>
        <td className="num">{l.live}{l.hidden > 0 && <span className="a-muted"> +{l.hidden} hidden</span>}</td>
        <td className="a-hide-sm">{l.onHome ? 'Yes' : <span className="a-muted">No</span>}</td>
        <td><span className={`a-badge ${l.isActive ? 'live' : ''}`}>{l.isActive ? 'Live' : 'Hidden'}</span></td>
        <td className="num"><Link className="a-btn ghost small" href={`/admin/products/new?collection=${l.id}`}>Add a tee</Link></td>
      </tr>
    );
  }

  return (
    <>
      <div className="a-table-wrap">
        <table className="a-table" ref={table}>
          <thead>
            <tr><th>Order</th><th></th><th>Laundry</th><th className="num">Tees</th><th className="a-hide-sm">Home strip</th><th>On the shop</th><th></th></tr>
          </thead>
          {blocks.map((block) => (
            <tbody key={block.key} data-block={block.key} className={isDragging(block.key) ? 'a-dragging' : undefined}>
              {!block.category ? row(block.rows[0], handle(block.rows[0].name, { block: block.key })) : (
                <>
                  <tr>
                    <td>{handle(block.category, { block: block.key })}</td>
                    <td colSpan={6}><strong>{block.category}</strong> <span className="a-small a-muted">one button on the shop, with these series under it</span></td>
                  </tr>
                  {block.rows.map((l) => row(l, handle(l.name, { block: block.key, series: l.id }), { block: block.key }))}
                </>
              )}
            </tbody>
          ))}
        </table>
      </div>
      {state?.error && <p className="a-notice error" role="alert" style={{ marginTop: 14 }}>{state.error}</p>}
      {state?.ok && !changed && <p className="a-notice ok" role="status" style={{ marginTop: 14 }}>{state.ok}</p>}
      <div className="a-actions" style={{ marginTop: 14 }}>
        <button type="button" className="a-btn" onClick={save} disabled={!changed || pending}>{pending ? 'Saving…' : 'Save order'}</button>
        {changed && !pending && <button type="button" className="a-btn ghost" onClick={() => setDraft(null)}>Undo changes</button>}
      </div>
    </>
  );
}

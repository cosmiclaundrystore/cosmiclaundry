import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

// Small pieces shared by the Analytics pages (server-rendered).

/** Change from the previous period of the same length, as a small badge. Neutral when there's nothing to compare. */
export function Delta({ now, before, invert = false }: { now: number; before: number; invert?: boolean }) {
  if (before === 0 && now === 0) return <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Minus className="size-3" aria-hidden />No change</span>;
  if (before === 0) return <span className="text-xs text-muted-foreground">New this period</span>;
  const pct = ((now - before) / before) * 100;
  const up = pct >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums', Math.abs(pct) < 0.5 ? 'bg-muted text-muted-foreground' : good ? 'bg-good-bg text-good' : 'bg-bad-bg text-bad')}>
      <Icon className="size-3" aria-hidden />
      {Math.abs(pct) >= 1000 ? '999+' : Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%
      <span className="sr-only">{up ? 'up' : 'down'} on the previous period</span>
    </span>
  );
}

export function StatCard({ label, value, sub, delta, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; delta?: React.ReactNode; href?: string }) {
  const body = (
    <Card className={cn('gap-2 py-4 shadow-none', href && 'transition-colors hover:border-foreground')}>
      <CardHeader className="px-5">
        <CardDescription className="text-xs">{label}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 px-5">
        <div className="text-[26px] leading-none font-medium tracking-[-0.04em] tabular-nums">{value}</div>
        <div className="flex min-h-5 flex-wrap items-center gap-2 text-xs text-muted-foreground">{delta}{sub}</div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href} className="no-underline">{body}</Link> : body;
}

export function Panel({ title, description, action, children, className }: { title: string; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('gap-4 py-5 shadow-none', className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-5">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-[17px] font-medium tracking-[-0.02em]">{title}</CardTitle>
          {description && <CardDescription className="text-xs">{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="px-5">{children}</CardContent>
    </Card>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-8 text-center text-muted-foreground">{children}</p>;
}

/** Hours as "5 h" or "2.5 days". */
export function duration(hours: number): string {
  return hours < 48 ? `${Math.round(hours)} h` : `${(hours / 24).toFixed(1)} days`;
}

export const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');

import { Suspense } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AnalyticsTabs } from '@/components/admin/analytics-tabs';

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div className="ui flex flex-col gap-6 font-sans text-sm text-foreground">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[30px] leading-tight font-medium tracking-[-0.045em]">Analytics</h1>
            <p className="mt-1.5 text-muted-foreground">What’s selling, which sizes and colours, and how many plain tees are left. Sri Lanka time.</p>
          </div>
          <Suspense><AnalyticsTabs /></Suspense>
        </div>
        {children}
      </div>
      <Toaster position="bottom-right" richColors closeButton />
    </TooltipProvider>
  );
}

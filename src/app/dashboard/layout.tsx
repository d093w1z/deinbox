import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';
import { Suspense } from 'react';

export const metadata: Metadata = { title: 'Dashboard' };

export default function DashboardLayout({
    children,
    analytics,
    dataview,
}: {
    children: ReactNode;
    analytics: ReactNode;
    dataview: ReactNode;
}) {
    return (
        <PageShell
            title='Dashboard'
            description='The state of your synced inbox and what to clean next.'
        >
            {analytics}
            <Suspense>{children}</Suspense>
            {dataview}
        </PageShell>
    );
}

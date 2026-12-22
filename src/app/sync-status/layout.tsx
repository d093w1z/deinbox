import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';
import { Suspense } from 'react';

export const metadata: Metadata = { title: 'Sync status' };

export default function SyncStatusLayout({
    children,
}: {
    children: ReactNode;
}) {
    return (
        <PageShell
            title='Sync status'
            description='Keep your local copy of Gmail up to date.'
        >
            <Suspense>{children}</Suspense>
        </PageShell>
    );
}

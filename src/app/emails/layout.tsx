import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'All emails' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='All emails'
            description='Search, filter and bulk-manage your synced mail.'
        >
            {children}
        </PageShell>
    );
}

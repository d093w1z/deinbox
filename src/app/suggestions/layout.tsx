import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Suggestions' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Suggestions'
            description='Reviewed suggestions for what to archive or delete.'
        >
            {children}
        </PageShell>
    );
}

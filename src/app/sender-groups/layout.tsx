import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Senders' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Senders'
            description='See who sends you the most mail.'
        >
            {children}
        </PageShell>
    );
}

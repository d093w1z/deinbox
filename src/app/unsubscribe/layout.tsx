import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Unsubscribe' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Unsubscribe'
            description='Leave mailing lists found in your recent promotional mail.'
        >
            {children}
        </PageShell>
    );
}

import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Settings' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell title='Settings' description='Account and data controls.'>
            {children}
        </PageShell>
    );
}

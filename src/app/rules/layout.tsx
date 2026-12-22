import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Rules' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Rules'
            description='Saved cleanups you run yourself. Rules never delete mail.'
        >
            {children}
        </PageShell>
    );
}

import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Categories' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Categories'
            description='Review and clean up mail by category.'
        >
            {children}
        </PageShell>
    );
}

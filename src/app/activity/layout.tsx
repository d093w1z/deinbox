import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Activity' };

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <PageShell
            title='Activity'
            description='What this app has done to your mail in the last 90 days.'
        >
            {children}
        </PageShell>
    );
}

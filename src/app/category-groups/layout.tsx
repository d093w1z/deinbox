import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Category Groups' };

export default function Layout({ children }: { children: ReactNode }) {
    return <PageShell title='Category Groups'>{children}</PageShell>;
}

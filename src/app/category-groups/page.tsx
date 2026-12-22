'use client';

import { runBulkAction } from '@/lib/bulk-action-client';
import { formatBytes } from '@/lib/format-bytes';
import { Badge } from '@/components/ui/badge';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { NoSyncedData } from '@/components/no-synced-data';
import { IconArchive, IconLoader, IconTrash } from '@tabler/icons-react';
import { useSession } from 'next-auth/react';
import { redirect } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

const CATEGORY_LABELS: Record<string, string> = {
    primary: 'Primary',
    social: 'Social',
    promotions: 'Promotions',
    updates: 'Updates',
    forums: 'Forums',
    spam: 'Spam',
    trash: 'Trash',
};

interface CategoryGroup {
    category: string;
    count: number;
    unread_count: number;
    total_size_bytes: number;
}

export default function CategoryGroupsPage() {
    const { status } = useSession();
    const [groups, setGroups] = useState<CategoryGroup[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState<string | null>(null);

    if (status === 'unauthenticated') {
        redirect('/login');
    }

    const load = useCallback(() => {
        fetch('/api/analytics/categories')
            .then((r) => r.json())
            .then((json: { categories: CategoryGroup[] }) =>
                setGroups(json.categories ?? []),
            )
            .catch(() => setError('Failed to load categories.'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        if (status === 'authenticated') load();
    }, [status, load]);

    const handleAction = async (
        action: 'delete' | 'archive',
        group: CategoryGroup,
    ) => {
        setBusy(group.category);
        const count = Number(group.count);
        const target = { filter: { category: group.category }, count };
        await runBulkAction(action, target, {
            onDone: (done) => {
                if (done.length < count) return load();
                setGroups((prev) =>
                    prev.filter((g) => g.category !== group.category),
                );
            },
            onUndone: load,
        });
        setBusy(null);
    };

    if (loading) {
        return (
            <div className='text-muted-foreground flex items-center justify-center gap-2 py-20 text-sm'>
                <IconLoader className='size-4 animate-spin' />
                Loading categories…
            </div>
        );
    }

    if (error) {
        return (
            <LoadError
                message={error}
                onRetry={() => {
                    setError('');
                    setLoading(true);
                    load();
                }}
            />
        );
    }

    if (groups.length === 0) {
        return (
            <NoSyncedData description='Category groups are built from your synced inbox. Run a sync to see categories here.' />
        );
    }

    return (
        <div className='px-4 lg:px-6'>
            <p className='text-muted-foreground mb-4 text-sm'>
                {groups.length} categories
            </p>
            <div className='overflow-hidden rounded-lg border'>
                <Table>
                    <TableHeader className='bg-muted sticky top-0 z-10'>
                        <TableRow>
                            <TableHead>Category</TableHead>
                            <TableHead className='text-right'>Emails</TableHead>
                            <TableHead className='text-right'>Unread</TableHead>
                            <TableHead className='text-right'>
                                Total Size
                            </TableHead>
                            <TableHead className='text-right'>
                                Actions
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {groups.map((group) => (
                            <TableRow key={group.category}>
                                <TableCell>
                                    <span className='font-medium capitalize'>
                                        {CATEGORY_LABELS[group.category] ??
                                            group.category}
                                    </span>
                                </TableCell>
                                <TableCell className='text-right'>
                                    <Badge variant='secondary'>
                                        {group.count}
                                    </Badge>
                                </TableCell>
                                <TableCell className='text-right'>
                                    {group.unread_count > 0 && (
                                        <Badge variant='outline'>
                                            {group.unread_count}
                                        </Badge>
                                    )}
                                </TableCell>
                                <TableCell className='text-muted-foreground text-right text-sm'>
                                    {formatBytes(group.total_size_bytes)}
                                </TableCell>
                                <TableCell className='text-right'>
                                    <div className='flex justify-end gap-1'>
                                        <Button
                                            variant='outline'
                                            size='sm'
                                            disabled={busy === group.category}
                                            onClick={() =>
                                                void handleAction(
                                                    'archive',
                                                    group,
                                                )
                                            }
                                        >
                                            <IconArchive className='size-3.5' />
                                            <span className='sr-only'>
                                                Archive
                                            </span>
                                        </Button>
                                        <Button
                                            variant='destructive'
                                            size='sm'
                                            disabled={busy === group.category}
                                            onClick={() =>
                                                void handleAction(
                                                    'delete',
                                                    group,
                                                )
                                            }
                                        >
                                            <IconTrash className='size-3.5' />
                                            <span className='sr-only'>
                                                Delete
                                            </span>
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}

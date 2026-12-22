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
import {
    IconArchive,
    IconLoader,
    IconShieldCheck,
    IconTrash,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

interface SenderGroup {
    sender_email: string;
    sender_name: string | null;
    total_emails: number;
    unread_count: number;
    total_size_bytes: number;
    last_email_date: string;
    categories: Record<string, number> | null;
    excluded: boolean;
}

export default function SenderGroupsPage() {
    const { status } = useSession();
    const [groups, setGroups] = useState<SenderGroup[]>([]);
    const [total, setTotal] = useState(0);
    const [limit, setLimit] = useState(100);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState<string | null>(null);

    if (status === 'unauthenticated') {
        redirect('/login');
    }

    const load = useCallback(() => {
        fetch(`/api/analytics/senders?limit=${limit}`)
            .then((r) => r.json())
            .then((json: { senders: SenderGroup[]; total: number }) => {
                setGroups(json.senders ?? []);
                setTotal(json.total ?? 0);
            })
            .catch(() => setError('Failed to load senders.'))
            .finally(() => setLoading(false));
    }, [limit]);

    useEffect(() => {
        if (status === 'authenticated') load();
    }, [status, load]);

    const handleAction = async (
        action: 'delete' | 'archive',
        group: SenderGroup,
    ) => {
        setBusy(group.sender_email);
        const count = Number(group.total_emails);
        const target = { filter: { sender: group.sender_email }, count };
        await runBulkAction(action, target, {
            onDone: (done) => {
                if (done.length < count) return load();
                setGroups((prev) =>
                    prev.filter((g) => g.sender_email !== group.sender_email),
                );
            },
            onUndone: load,
        });
        setBusy(null);
    };

    // Excluded senders are skipped by suggestions, and their archive and
    // delete buttons stay off until they are included again.
    const toggleExcluded = async (group: SenderGroup) => {
        setBusy(group.sender_email);
        const res = await fetch('/api/exclusions', {
            method: group.excluded ? 'DELETE' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sender: group.sender_email }),
        }).catch(() => null);
        if (res?.ok) {
            setGroups((prev) =>
                prev.map((g) =>
                    g.sender_email === group.sender_email
                        ? { ...g, excluded: !g.excluded }
                        : g,
                ),
            );
            toast.success(
                group.excluded
                    ? `${group.sender_email} can be suggested for cleanup again`
                    : `${group.sender_email} is excluded from cleanup suggestions`,
            );
        } else {
            toast.error('Could not change the exclusion');
        }
        setBusy(null);
    };

    if (loading) {
        return (
            <div className='text-muted-foreground flex items-center justify-center gap-2 py-20 text-sm'>
                <IconLoader className='size-4 animate-spin' />
                Loading senders…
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
            <NoSyncedData description='Sender groups are built from your synced inbox. Run a sync to see senders here.' />
        );
    }

    return (
        <div className='px-4 lg:px-6'>
            <p className='text-muted-foreground mb-4 text-sm'>
                {groups.length} of {total} senders
            </p>
            <div className='overflow-hidden rounded-lg border'>
                <Table>
                    <TableHeader className='bg-muted sticky top-0 z-10'>
                        <TableRow>
                            <TableHead>Sender</TableHead>
                            <TableHead className='text-right'>Emails</TableHead>
                            <TableHead className='text-right'>Unread</TableHead>
                            <TableHead className='hidden md:table-cell'>
                                Categories
                            </TableHead>
                            <TableHead className='text-right'>Size</TableHead>
                            <TableHead className='text-right'>Last</TableHead>
                            <TableHead className='text-right'>
                                Actions
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {groups.map((group) => (
                            <TableRow key={group.sender_email}>
                                <TableCell>
                                    <Link
                                        href={`/emails?sender=${encodeURIComponent(group.sender_email)}`}
                                        className='font-medium hover:underline'
                                    >
                                        {group.sender_name ||
                                            group.sender_email}
                                    </Link>
                                    <div className='text-muted-foreground truncate text-xs'>
                                        {group.sender_email}
                                    </div>
                                    {group.excluded && (
                                        <Badge
                                            variant='outline'
                                            className='mt-1'
                                        >
                                            Excluded from cleanup
                                        </Badge>
                                    )}
                                </TableCell>
                                <TableCell className='text-right'>
                                    <Badge variant='secondary'>
                                        {group.total_emails}
                                    </Badge>
                                </TableCell>
                                <TableCell className='text-right'>
                                    {group.unread_count > 0 && (
                                        <Badge variant='outline'>
                                            {group.unread_count}
                                        </Badge>
                                    )}
                                </TableCell>
                                <TableCell className='text-muted-foreground hidden text-sm md:table-cell'>
                                    {Object.entries(group.categories ?? {})
                                        .sort((a, b) => b[1] - a[1])
                                        .map(([c, n]) => `${n} ${c}`)
                                        .join(' · ')}
                                </TableCell>
                                <TableCell className='text-muted-foreground text-right text-sm'>
                                    {formatBytes(group.total_size_bytes)}
                                </TableCell>
                                <TableCell className='text-muted-foreground text-right text-sm'>
                                    {new Date(
                                        group.last_email_date,
                                    ).toLocaleDateString('en-US')}
                                </TableCell>
                                <TableCell className='text-right'>
                                    <div className='flex justify-end gap-1'>
                                        <Button
                                            variant={
                                                group.excluded
                                                    ? 'secondary'
                                                    : 'outline'
                                            }
                                            size='sm'
                                            aria-pressed={group.excluded}
                                            title={
                                                group.excluded
                                                    ? 'Include in cleanup again'
                                                    : 'Exclude from cleanup'
                                            }
                                            disabled={
                                                busy === group.sender_email
                                            }
                                            onClick={() =>
                                                void toggleExcluded(group)
                                            }
                                        >
                                            <IconShieldCheck className='size-3.5' />
                                            <span className='sr-only'>
                                                {group.excluded
                                                    ? 'Include in cleanup'
                                                    : 'Exclude from cleanup'}
                                            </span>
                                        </Button>
                                        <Button
                                            variant='outline'
                                            size='sm'
                                            disabled={
                                                busy === group.sender_email ||
                                                group.excluded
                                            }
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
                                            disabled={
                                                busy === group.sender_email ||
                                                group.excluded
                                            }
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
            {groups.length < total && (
                <Button
                    variant='outline'
                    size='sm'
                    className='mt-4'
                    onClick={() => setLimit((n) => n + 100)}
                >
                    Show more
                </Button>
            )}
        </div>
    );
}

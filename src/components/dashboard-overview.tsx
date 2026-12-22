import { formatBytes } from '@/lib/format-bytes';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { MonthlyEmailChart } from '@/components/monthly-email-chart';
import { IconSparkles } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

interface OverviewStats {
    total_emails: string | number;
    unread_count: string | number;
    total_size_bytes: string | number;
    unique_senders: string | number;
}

interface TopSender {
    sender_email: string;
    sender_name: string | null;
    total_emails: number;
    unread_count: number;
}

interface CategoryBreakdown {
    category: string;
    count: string | number;
    size_bytes: string | number;
    unread_count: string | number;
    oldest: string | null;
}

interface StorageByCategoryRow {
    month: string | Date;
    category: string;
    count: string | number;
}

export interface DashboardOverviewData {
    overview: OverviewStats;
    topSenders: TopSender[];
    categoryBreakdown: CategoryBreakdown[];
    storageByCategory: StorageByCategoryRow[];
}

const CATEGORY_LABELS: Record<string, string> = {
    primary: 'Primary',
    social: 'Social',
    promotions: 'Promotions',
    updates: 'Updates',
    forums: 'Forums',
};

// What to do with each kind of mail. Primary is conversation, so it is only
// ever offered for review, never for cleanup.
const SUGGESTED_ACTION: Record<string, string> = {
    promotions: 'Review, then archive or delete',
    social: 'Archive in bulk',
    updates: 'Review',
    forums: 'Review',
    primary: 'Keep',
};

export function DashboardOverview({ data }: { data: DashboardOverviewData }) {
    const { overview, topSenders, categoryBreakdown, storageByCategory } = data;
    const total = Number(overview.total_emails);
    const unread = Number(overview.unread_count);

    const opportunities = categoryBreakdown.slice().sort((a, b) => {
        // Cleanable mail first, biggest first; Primary last.
        if ((a.category === 'primary') !== (b.category === 'primary')) {
            return a.category === 'primary' ? 1 : -1;
        }
        return Number(b.size_bytes) - Number(a.size_bytes);
    });

    return (
        <div className='flex flex-col gap-6 px-4 lg:px-6'>
            <section className='flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg border px-4 py-3'>
                <Stat label='Emails' value={total.toLocaleString('en-US')} />
                <Stat label='Unread' value={unread.toLocaleString('en-US')} />
                <Stat
                    label='Storage'
                    value={formatBytes(Number(overview.total_size_bytes))}
                />
                <Stat
                    label='Senders'
                    value={Number(overview.unique_senders).toLocaleString(
                        'en-US',
                    )}
                />
                <Button asChild className='ml-auto'>
                    <Link href='/suggestions'>
                        <IconSparkles />
                        Review suggestions
                    </Link>
                </Button>
            </section>

            <section className='flex flex-col gap-2'>
                <div>
                    <h2 className='text-sm font-medium'>
                        Cleanup opportunities
                    </h2>
                    <p className='text-muted-foreground text-sm'>
                        Largest first. Nothing is changed until you review it.
                    </p>
                </div>
                <div className='overflow-hidden rounded-lg border'>
                    <table className='w-full text-sm'>
                        <thead className='bg-muted text-muted-foreground text-left'>
                            <tr>
                                <th className='px-3 py-2 font-medium'>Group</th>
                                <th className='px-3 py-2 text-right font-medium'>
                                    Emails
                                </th>
                                <th className='hidden px-3 py-2 text-right font-medium sm:table-cell'>
                                    Size
                                </th>
                                <th className='hidden px-3 py-2 text-right font-medium md:table-cell'>
                                    Oldest
                                </th>
                                <th className='hidden px-3 py-2 font-medium lg:table-cell'>
                                    Suggested action
                                </th>
                                <th className='px-3 py-2'>
                                    <span className='sr-only'>Review</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className='divide-y tabular-nums'>
                            {opportunities.map((c) => (
                                <tr key={c.category}>
                                    <td className='px-3 py-2 font-medium'>
                                        {CATEGORY_LABELS[c.category] ??
                                            c.category}
                                    </td>
                                    <td className='px-3 py-2 text-right'>
                                        {Number(c.count).toLocaleString(
                                            'en-US',
                                        )}
                                    </td>
                                    <td className='text-muted-foreground hidden px-3 py-2 text-right sm:table-cell'>
                                        {formatBytes(Number(c.size_bytes))}
                                    </td>
                                    <td className='text-muted-foreground hidden px-3 py-2 text-right md:table-cell'>
                                        {c.oldest
                                            ? new Date(
                                                  c.oldest,
                                              ).toLocaleDateString('en-US')
                                            : '–'}
                                    </td>
                                    <td className='text-muted-foreground hidden px-3 py-2 lg:table-cell'>
                                        {SUGGESTED_ACTION[c.category] ??
                                            'Review'}
                                    </td>
                                    <td className='px-3 py-2 text-right'>
                                        <Button
                                            asChild
                                            variant='outline'
                                            size='sm'
                                        >
                                            <Link
                                                href={`/emails?category=${c.category}`}
                                            >
                                                Review
                                                <span className='sr-only'>
                                                    {' '}
                                                    {
                                                        CATEGORY_LABELS[
                                                            c.category
                                                        ]
                                                    }
                                                </span>
                                            </Link>
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            <div className='grid grid-cols-1 gap-4 @2xl/main:grid-cols-2'>
                <MonthlyEmailChart storageByCategory={storageByCategory} />

                <Card>
                    <CardHeader>
                        <CardTitle>Top senders</CardTitle>
                        <CardDescription>
                            Who fills up your inbox most
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ul className='flex flex-col gap-2'>
                            {topSenders.slice(0, 5).map((sender) => (
                                <li key={sender.sender_email}>
                                    <Link
                                        href={`/emails?sender=${encodeURIComponent(sender.sender_email)}`}
                                        className='hover:bg-accent flex items-center justify-between gap-2 rounded-md px-1 py-0.5 text-sm'
                                    >
                                        <span className='truncate'>
                                            {sender.sender_name ||
                                                sender.sender_email}
                                        </span>
                                        <span className='text-muted-foreground shrink-0 tabular-nums'>
                                            {sender.total_emails.toLocaleString(
                                                'en-US',
                                            )}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <p className='text-muted-foreground text-xs'>{label}</p>
            <p className='text-xl font-semibold tabular-nums'>{value}</p>
        </div>
    );
}

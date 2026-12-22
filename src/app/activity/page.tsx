import { Badge } from '@/components/ui/badge';
import { describeActivity } from '@/lib/activity-log';
import { db } from '@/lib/db';
import { getUserId } from '@/lib/user-id';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

interface Entry {
    id: string;
    action: string;
    requested: number;
    succeeded: number;
    failed: number;
    categories: Record<string, number>;
    created_at: Date;
}

export default async function ActivityPage() {
    const session = await getServerSession();
    if (!session?.user?.email) redirect('/login');
    const userId = await getUserId(session.user.email);
    const { rows } = userId
        ? await db.query<Entry>(
              `SELECT id, action, requested, succeeded, failed, categories, created_at
               FROM activity_log WHERE user_id = $1
               ORDER BY created_at DESC LIMIT 200`,
              [userId],
          )
        : { rows: [] };

    if (rows.length === 0) {
        return (
            <p className='text-muted-foreground px-4 py-16 text-center text-sm lg:px-6'>
                No cleanup has been done yet. Archive or delete something and it
                will be listed here.
            </p>
        );
    }

    return (
        <div className='flex flex-col gap-3 px-4 lg:px-6'>
            <ul className='divide-y rounded-lg border'>
                {rows.map((entry) => (
                    <li
                        key={entry.id}
                        className='flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm'
                    >
                        <span className='font-medium'>
                            {describeActivity(entry.action, entry.succeeded)}
                        </span>
                        {entry.failed > 0 && (
                            <Badge variant='destructive'>
                                {entry.failed.toLocaleString('en-US')} failed
                            </Badge>
                        )}
                        <span className='text-muted-foreground'>
                            {Object.entries(entry.categories)
                                .map(
                                    ([c, n]) =>
                                        `${n.toLocaleString('en-US')} ${c}`,
                                )
                                .join(' · ')}
                        </span>
                        <time
                            className='text-muted-foreground ml-auto tabular-nums'
                            dateTime={entry.created_at.toISOString()}
                        >
                            {entry.created_at.toLocaleString('en-US')}
                        </time>
                    </li>
                ))}
            </ul>
            <p className='text-muted-foreground text-xs'>
                Only counts are kept, not which emails. To undo an action, use
                the Undo button that appears for 15 seconds afterwards; mail in
                Trash can be restored from Gmail for 30 days.
            </p>
        </div>
    );
}

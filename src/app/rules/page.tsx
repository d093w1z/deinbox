'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { RuleConditionsSchema } from '@/lib/bulk-action-schema';
import {
    describePreview,
    fetchPreview,
    runBulkAction,
} from '@/lib/bulk-action-client';
import {
    ACTION_LABELS,
    describeConditions,
    ruleRunFilter,
    type RuleAction,
    type RuleConditions,
} from '@/lib/cleanup-rule';
import { confirmAction } from '@/lib/confirm-dialog';
import { useSession } from 'next-auth/react';
import { redirect } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

interface Rule {
    id: string;
    name: string;
    action: RuleAction;
    conditions: RuleConditions;
    enabled: boolean;
}

const CATEGORIES = ['promotions', 'social', 'updates', 'forums', 'primary'];

const emails = (n: number) =>
    `${n.toLocaleString('en-US')} email${n === 1 ? '' : 's'}`;

export default function RulesPage() {
    const { status } = useSession();
    const [rules, setRules] = useState<Rule[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);

    const [name, setName] = useState('');
    const [action, setAction] = useState<RuleAction>('archive');
    const [sender, setSender] = useState('');
    const [category, setCategory] = useState('any');
    const [days, setDays] = useState('');
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [hasAttachment, setHasAttachment] = useState(false);
    const [q, setQ] = useState('');
    // Remembers which form state a preview was for, so a stale one is hidden.
    const [previewed, setPreviewed] = useState<{
        key: string;
        text: string;
    } | null>(null);

    if (status === 'unauthenticated') redirect('/login');

    const load = useCallback(async () => {
        const res = await fetch('/api/rules').catch(() => null);
        const json = (await res?.json().catch(() => null)) as {
            rules?: Rule[];
        } | null;
        setRules(json?.rules ?? []);
        setLoaded(true);
    }, []);

    useEffect(() => {
        if (status !== 'authenticated') return;
        fetch('/api/rules')
            .then((res) => res.json())
            .then((json: { rules?: Rule[] }) => setRules(json.rules ?? []))
            .catch(() => undefined)
            .finally(() => setLoaded(true));
    }, [status]);

    const conditions = RuleConditionsSchema.safeParse({
        ...(sender.trim() && { sender: sender.trim() }),
        ...(category !== 'any' && { category }),
        ...(/^\d+$/.test(days) && { days, direction: 'older' as const }),
        ...(unreadOnly && { unreadOnly }),
        ...(hasAttachment && { hasAttachment }),
        ...(q.trim() && { q: q.trim() }),
    });

    const formKey = JSON.stringify([action, conditions]);

    const preview = async () => {
        if (!conditions.success) return;
        setBusy(true);
        const result = await fetchPreview({
            filter: ruleRunFilter(action, conditions.data),
            count: 0,
        });
        setPreviewed({
            key: formKey,
            text: `${emails(result?.total ?? 0)} would be ${action === 'archive' ? 'archived' : 'marked as read'} now.`,
        });
        setBusy(false);
    };

    const save = async () => {
        if (!conditions.success || !name.trim()) return;
        setBusy(true);
        const res = await fetch('/api/rules', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name.trim(),
                action,
                conditions: conditions.data,
            }),
        }).catch(() => null);
        if (res?.ok) {
            setName('');
            await load();
            toast.success('Rule saved');
        } else {
            const body = (await res?.json().catch(() => null)) as {
                error?: string;
            } | null;
            toast.error(body?.error ?? 'Could not save the rule');
        }
        setBusy(false);
    };

    const toggle = async (rule: Rule) => {
        await fetch(`/api/rules/${rule.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: !rule.enabled }),
        });
        await load();
    };

    const remove = async (rule: Rule) => {
        await fetch(`/api/rules/${rule.id}`, { method: 'DELETE' });
        await load();
    };

    const run = async (rule: Rule) => {
        setBusy(true);
        const filter = ruleRunFilter(rule.action, rule.conditions);
        const result = await fetchPreview({ filter, count: 0 });
        if (!result || result.total === 0) {
            toast.info(`“${rule.name}” matches nothing right now`);
        } else {
            const verb = ACTION_LABELS[rule.action];
            const ok = await confirmAction({
                title: `${verb} ${emails(result.total)}?`,
                description: `Rule “${rule.name}”. Excluded senders are skipped, and nothing is deleted.`,
                details: describePreview(result),
                confirmLabel: `${verb} ${emails(result.total)}`,
            });
            if (ok) {
                await runBulkAction(
                    rule.action,
                    { filter, count: result.total },
                    { onDone: () => undefined },
                );
            }
        }
        setBusy(false);
    };

    return (
        <div className='flex flex-col gap-6 px-4 lg:px-6'>
            <section className='flex flex-col gap-3 rounded-lg border p-4'>
                <h2 className='text-sm font-medium'>New rule</h2>
                <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
                    <Field label='Name'>
                        <Input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            maxLength={80}
                            placeholder='Old promotions'
                        />
                    </Field>
                    <Field label='Action'>
                        <Select
                            value={action}
                            onValueChange={(v) => setAction(v as RuleAction)}
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='archive'>Archive</SelectItem>
                                <SelectItem value='markRead'>
                                    Mark as read
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field label='From sender (exact address)'>
                        <Input
                            value={sender}
                            onChange={(e) => setSender(e.target.value)}
                            placeholder='news@example.com'
                        />
                    </Field>
                    <Field label='Category'>
                        <Select value={category} onValueChange={setCategory}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='any'>Any</SelectItem>
                                {CATEGORIES.map((c) => (
                                    <SelectItem key={c} value={c}>
                                        <span className='capitalize'>{c}</span>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field label='Older than (days)'>
                        <Input
                            value={days}
                            onChange={(e) => setDays(e.target.value)}
                            inputMode='numeric'
                            placeholder='90'
                        />
                    </Field>
                    <Field label='Search text or operators'>
                        <Input
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder='larger:5m'
                        />
                    </Field>
                </div>
                <div className='flex flex-wrap gap-4 text-sm'>
                    <Label className='gap-2'>
                        <Checkbox
                            checked={unreadOnly}
                            onCheckedChange={(v) => setUnreadOnly(!!v)}
                        />
                        Unread only
                    </Label>
                    <Label className='gap-2'>
                        <Checkbox
                            checked={hasAttachment}
                            onCheckedChange={(v) => setHasAttachment(!!v)}
                        />
                        Has an attachment
                    </Label>
                </div>
                <div className='flex flex-wrap items-center gap-2'>
                    <Button
                        variant='outline'
                        disabled={busy || !conditions.success}
                        onClick={() => void preview()}
                    >
                        Preview matches
                    </Button>
                    <Button
                        disabled={busy || !conditions.success || !name.trim()}
                        onClick={() => void save()}
                    >
                        Save rule
                    </Button>
                    <span
                        className='text-muted-foreground text-sm'
                        role='status'
                    >
                        {conditions.success
                            ? previewed?.key === formKey
                                ? previewed.text
                                : null
                            : 'Add at least one condition.'}
                    </span>
                </div>
            </section>

            <section className='flex flex-col gap-2'>
                <h2 className='text-sm font-medium'>Your rules</h2>
                {loaded && rules.length === 0 && (
                    <p className='text-muted-foreground text-sm'>
                        No rules yet. A rule is a saved search plus one safe
                        action, which you run when you choose.
                    </p>
                )}
                <ul className='divide-y rounded-lg border empty:hidden'>
                    {rules.map((rule) => (
                        <li
                            key={rule.id}
                            className='flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm'
                        >
                            <div className='min-w-0 flex-1'>
                                <p className='font-medium'>
                                    {rule.name}{' '}
                                    <Badge variant='secondary'>
                                        {ACTION_LABELS[rule.action]}
                                    </Badge>
                                    {!rule.enabled && (
                                        <Badge
                                            variant='outline'
                                            className='ml-1'
                                        >
                                            Off
                                        </Badge>
                                    )}
                                </p>
                                <p className='text-muted-foreground'>
                                    {describeConditions(rule.conditions)}
                                </p>
                            </div>
                            <Button
                                size='sm'
                                disabled={busy || !rule.enabled}
                                onClick={() => void run(rule)}
                            >
                                Run now
                                <span className='sr-only'> {rule.name}</span>
                            </Button>
                            <Button
                                size='sm'
                                variant='outline'
                                onClick={() => void toggle(rule)}
                            >
                                {rule.enabled ? 'Turn off' : 'Turn on'}
                                <span className='sr-only'> {rule.name}</span>
                            </Button>
                            <Button
                                size='sm'
                                variant='ghost'
                                onClick={() => void remove(rule)}
                            >
                                Delete rule
                                <span className='sr-only'> {rule.name}</span>
                            </Button>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

function Field({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    // Wrapping the control is what ties the label to it.
    return (
        <Label className='flex flex-col items-stretch gap-1.5'>
            <span className='text-muted-foreground text-xs'>{label}</span>
            {children}
        </Label>
    );
}

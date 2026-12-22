'use client';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { registerConfirmHost } from '@/lib/confirm-dialog';
import type { ConfirmRequest } from '@/lib/confirm-dialog';
import { useEffect, useState } from 'react';

type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

export function ConfirmHost() {
    const [pending, setPending] = useState<Pending | null>(null);

    useEffect(() => {
        registerConfirmHost(setPending);
        return () => registerConfirmHost(null);
    }, []);

    const close = (ok: boolean) => {
        pending?.resolve(ok);
        setPending(null);
    };

    return (
        <Dialog open={!!pending} onOpenChange={(open) => !open && close(false)}>
            {pending && (
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{pending.title}</DialogTitle>
                        <DialogDescription>
                            {pending.description}
                        </DialogDescription>
                    </DialogHeader>
                    {pending.details && pending.details.length > 0 && (
                        <ul className='bg-muted flex flex-col gap-1 rounded-md p-3 text-sm tabular-nums'>
                            {pending.details.map((line) => (
                                <li key={line}>{line}</li>
                            ))}
                        </ul>
                    )}
                    <DialogFooter>
                        <Button variant='outline' onClick={() => close(false)}>
                            Cancel
                        </Button>
                        <Button
                            variant={
                                pending.destructive ? 'destructive' : 'default'
                            }
                            onClick={() => close(true)}
                        >
                            {pending.confirmLabel}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            )}
        </Dialog>
    );
}

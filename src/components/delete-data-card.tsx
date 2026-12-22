'use client';

import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { signOut } from 'next-auth/react';
import { useState } from 'react';
import { toast } from 'sonner';

export function DeleteDataCard() {
    const [deleting, setDeleting] = useState(false);

    const handleDelete = async () => {
        setDeleting(true);
        const res = await fetch('/api/user', { method: 'DELETE' }).catch(
            () => null,
        );
        if (!res?.ok) {
            toast.error('Failed to delete your data.');
            setDeleting(false);
            return;
        }
        const { revoked } = (await res.json()) as { revoked: boolean };
        if (!revoked) {
            window.alert(
                'Your data was deleted, but Google access could not be revoked. Remove it at https://myaccount.google.com/permissions',
            );
        }
        await signOut({ callbackUrl: '/login' });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Your data</CardTitle>
                <CardDescription>
                    Delete everything DeInbox has stored about you and revoke
                    its access to Gmail. Your emails in Gmail are not touched.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Dialog>
                    <DialogTrigger asChild>
                        <Button variant='destructive'>Delete my data</Button>
                    </DialogTrigger>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Delete your DeInbox data?</DialogTitle>
                            <DialogDescription>
                                This removes synced messages, statistics and
                                tokens, then signs you out. It cannot be undone.
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button variant='outline'>Cancel</Button>
                            </DialogClose>
                            <Button
                                variant='destructive'
                                disabled={deleting}
                                onClick={() => void handleDelete()}
                            >
                                Delete everything
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </CardContent>
        </Card>
    );
}

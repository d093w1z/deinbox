import { authOptions } from '@/lib/auth';
import { deleteUser } from '@/lib/delete-user';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';

export async function DELETE() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        return NextResponse.json(await deleteUser(session.user.email));
    } catch (error) {
        console.error('Failed to delete user data:', error);
        return NextResponse.json(
            { error: 'Failed to delete your data' },
            { status: 500 },
        );
    }
}

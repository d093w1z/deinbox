'use client';

import { SessionProvider, signOut, useSession } from 'next-auth/react';
import { useEffect } from 'react';

// Google access was revoked or expired: nothing works until a new sign-in.
function ExpiredSessionGuard() {
    const { data } = useSession();
    useEffect(() => {
        if (data?.error) {
            void signOut({ callbackUrl: '/login?error=SessionExpired' });
        }
    }, [data?.error]);
    return null;
}

export default function Providers({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <SessionProvider>
            <ExpiredSessionGuard />
            {children}
        </SessionProvider>
    );
}

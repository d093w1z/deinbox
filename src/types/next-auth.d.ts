import type { AdapterUser } from 'next-auth/adapters';

declare module 'next-auth' {
    interface Session {
        user: AdapterUser;
        error?: string;
    }
}

declare module 'next-auth/jwt' {
    interface JWT {
        accessToken?: string;
        refreshToken?: string;
        accessTokenExpires?: number;
        error?: string;
        id?: string;
    }
}

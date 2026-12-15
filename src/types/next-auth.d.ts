import type { AdapterUser } from 'next-auth/adapters';

declare module 'next-auth' {
    interface Session {
        user: AdapterUser;
    }
}

declare module 'next-auth/jwt' {
    interface JWT {
        accessToken?: string;
        refreshToken?: string;
        accessTokenExpires?: number;
        id?: string;
    }
}

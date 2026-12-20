import crypto from 'crypto';

const key = process.env.ENCRYPTION_KEY;
if (!key) {
    throw new Error('ENCRYPTION_KEY is not set in environment variables.');
}
if (!/^[0-9a-f]{64}$/i.test(key)) {
    throw new Error('ENCRYPTION_KEY must be 64 hex characters.');
}

const ENCRYPTION_KEY = Buffer.from(key, 'hex');

// AES-256-GCM, stored as v2:iv:tag:ciphertext. The tag makes decryption fail
// if the value was altered.
export function encrypt(text: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);

    return [
        'v2',
        ...[iv, cipher.getAuthTag(), data].map((b) => b.toString('hex')),
    ].join(':');
}

export function decrypt(text: string): string {
    const parts = text.split(':');

    if (parts[0] !== 'v2') {
        // Written before the switch to GCM: iv:ciphertext, AES-256-CBC.
        // Each is replaced the next time the token is refreshed.
        const decipher = crypto.createDecipheriv(
            'aes-256-cbc',
            ENCRYPTION_KEY,
            Buffer.from(parts[0], 'hex'),
        );
        return (
            decipher.update(parts[1], 'hex', 'utf8') + decipher.final('utf8')
        );
    }

    const [iv, tag, data] = parts.slice(1).map((p) => Buffer.from(p, 'hex'));
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        ENCRYPTION_KEY,
        iv,
        {
            authTagLength: 16,
        },
    );
    decipher.setAuthTag(tag);
    return decipher.update(data, undefined, 'utf8') + decipher.final('utf8');
}

import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from './encryption';

describe('encryption', () => {
    it('round-trips a plaintext string', () => {
        const plaintext = 'ya29.a0-example-refresh-token';
        const encrypted = encrypt(plaintext);
        expect(decrypt(encrypted)).toBe(plaintext);
    });

    it('produces different ciphertext for the same input on each call', () => {
        const plaintext = 'same-input';
        expect(encrypt(plaintext)).not.toBe(encrypt(plaintext));
    });

    it('rejects a value that was altered', () => {
        const encrypted = encrypt('hello');
        const last = encrypted.at(-1) === '0' ? '1' : '0';
        expect(() => decrypt(encrypted.slice(0, -1) + last)).toThrow();
    });

    it('still reads values written with the old cipher', () => {
        const iv = Buffer.alloc(16, 1);
        const cipher = crypto.createCipheriv(
            'aes-256-cbc',
            Buffer.from(process.env.ENCRYPTION_KEY!, 'hex'),
            iv,
        );
        const old = cipher.update('old', 'utf8', 'hex') + cipher.final('hex');

        expect(decrypt(`${iv.toString('hex')}:${old}`)).toBe('old');
    });
});

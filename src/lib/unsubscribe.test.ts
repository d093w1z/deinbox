import { describe, expect, it } from 'vitest';
import {
    isPublicAddress,
    parseUnsubscribeHeaders,
    sendOneClickUnsubscribe,
} from './unsubscribe';

describe('isPublicAddress', () => {
    it.each([
        '127.0.0.1',
        '10.1.2.3',
        '172.18.0.4',
        '192.168.1.10',
        '169.254.169.254',
        '100.64.0.1',
        '0.0.0.0',
        '255.255.255.255',
        '::1',
        '::',
        'fd00::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '64:ff9b::a00:1',
        '2002:7f00:1::',
        'localhost',
    ])('rejects %s', (address) => {
        expect(isPublicAddress(address)).toBe(false);
    });

    it.each(['1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])(
        'allows %s',
        (address) => {
            expect(isPublicAddress(address)).toBe(true);
        },
    );
});

describe('sendOneClickUnsubscribe', () => {
    it.each([
        'http://example.com/unsubscribe',
        'https://127.0.0.1/',
        'https://2130706433/',
        'https://[::1]/',
        'https://[::ffff:10.0.0.1]/',
        'https://localhost/',
    ])('refuses %s', async (url) => {
        await expect(sendOneClickUnsubscribe(url)).rejects.toThrow(
            /not allowed|not public/,
        );
    });
});

describe('parseUnsubscribeHeaders', () => {
    const post = {
        name: 'List-Unsubscribe-Post',
        value: 'List-Unsubscribe=One-Click',
    };
    const link = (value: string) => ({ name: 'List-Unsubscribe', value });

    it('reads the link, address and one-click support', () => {
        expect(
            parseUnsubscribeHeaders([
                link('<mailto:out@news.com>, <https://news.com/u?id=1>'),
                post,
            ]),
        ).toEqual({
            unsubscribeUrl: 'https://news.com/u?id=1',
            unsubscribeEmail: 'out@news.com',
            oneClick: true,
        });
    });

    it('needs both https and the post header for one-click', () => {
        const oneClick = (...h: { name: string; value: string }[]) =>
            parseUnsubscribeHeaders(h).oneClick;
        expect(oneClick(link('<https://news.com/u>'))).toBe(false);
        expect(oneClick(link('<http://news.com/u>'), post)).toBe(false);
        expect(oneClick(link('<mailto:out@news.com>'), post)).toBe(false);
    });
});

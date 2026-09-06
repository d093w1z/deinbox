import { lookup } from 'dns';
import { request } from 'https';
import type { LookupFunction } from 'net';
import { BlockList, isIP } from 'net';
import type { gmail_v1 } from 'googleapis';

const TIMEOUT_MS = 10_000;

const privateV4 = new BlockList();
for (const [network, prefix] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['224.0.0.0', 3],
] as const) {
    privateV4.addSubnet(network, prefix, 'ipv4');
}

// Everything publicly routable in IPv6 lives in 2000::/3. 2002::/16 (6to4)
// is inside it but can wrap a private IPv4 address.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const tunnelledV6 = new BlockList();
tunnelledV6.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(address: string): boolean {
    switch (isIP(address)) {
        case 4:
            return !privateV4.check(address, 'ipv4');
        case 6:
            return (
                globalV6.check(address, 'ipv6') &&
                !tunnelledV6.check(address, 'ipv6')
            );
        default:
            return false;
    }
}

export function parseUnsubscribeHeaders(
    headers: gmail_v1.Schema$MessagePartHeader[],
) {
    const get = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name)?.value ?? '';
    const value = get('list-unsubscribe');

    const url = value.match(/<(https?:\/\/[^>]+)>/i)?.[1];
    return {
        unsubscribeUrl: url,
        unsubscribeEmail: value.match(/<mailto:([^>]+)>/i)?.[1],
        // RFC 8058: the sender promises a plain POST is enough.
        oneClick:
            !!url?.toLowerCase().startsWith('https:') &&
            /List-Unsubscribe=One-Click/i.test(get('list-unsubscribe-post')),
    };
}

// The check happens on the address we're about to connect to, so a hostname
// can't pass and then resolve to something else.
const publicLookup: LookupFunction = (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (err, addresses) => {
        if (err) return callback(err, []);
        if (
            addresses.length === 0 ||
            !addresses.every((a) => isPublicAddress(a.address))
        ) {
            return callback(new Error('Address is not public'), []);
        }
        if (options.all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
    });
};

// The URL comes from an email, i.e. from whoever sent it. Only talk to
// public https hosts, and don't follow redirects (RFC 8058 forbids them).
export function sendOneClickUnsubscribe(rawUrl: string): Promise<boolean> {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || (isIP(host) && !isPublicAddress(host))) {
        return Promise.reject(new Error('Unsubscribe URL is not allowed'));
    }

    return new Promise((resolve, reject) => {
        const req = request(
            url,
            {
                method: 'POST',
                lookup: publicLookup,
                signal: AbortSignal.timeout(TIMEOUT_MS),
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
            },
            (res) => {
                res.destroy();
                const status = res.statusCode ?? 0;
                resolve(status >= 200 && status < 300);
            },
        );
        req.on('error', reject);
        req.end('List-Unsubscribe=One-Click');
    });
}

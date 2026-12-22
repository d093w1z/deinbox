import { createServer } from 'http';

// Three messages from one sender, enough others to make a sync cancellable.
const messages = new Map<string, { from: string; labels: string[] }>();
for (let i = 0; i < 3; i++) {
    messages.set(`news${i}`, { from: 'news@example.com', labels: ['INBOX'] });
}
for (let i = 0; i < 300; i++) {
    messages.set(`other${i}`, {
        from: `p${i}@example.com`,
        labels: ['INBOX'],
    });
}

// Changed by tests through POST /__control.
const control = { delayMs: 0, expireHistory: false };

export const fakeGmail = createServer((req, res) => {
    void (async () => {
        let text = '';
        for await (const chunk of req) text += String(chunk);
        const body = (text ? JSON.parse(text) : {}) as {
            ids?: string[];
            addLabelIds?: string[];
            removeLabelIds?: string[];
        };
        const path = new URL(req.url!, 'http://x').pathname;
        const reply = (data: unknown, status = 200) => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        };

        if (path === '/__control') {
            Object.assign(control, body);
            return reply({});
        }
        if (path === '/__messages') return reply(Object.fromEntries(messages));

        const route = path.replace('/gmail/v1/users/me/', '');
        if (route === 'profile') {
            return reply({ messagesTotal: messages.size, historyId: '500' });
        }
        if (route === 'history') {
            return control.expireHistory
                ? reply({ error: { code: 404, message: 'Not found' } }, 404)
                : reply({ historyId: '500' });
        }
        if (route === 'messages') {
            return reply({
                messages: [...messages.keys()].map((id) => ({ id })),
            });
        }
        if (route === 'messages/batchModify') {
            for (const id of body.ids ?? []) {
                const message = messages.get(id)!;
                message.labels = message.labels
                    .filter((l) => !body.removeLabelIds?.includes(l))
                    .concat(body.addLabelIds ?? []);
            }
            return reply({});
        }

        const id = route.replace('messages/', '');
        const message = messages.get(id);
        if (!message) return reply({ error: { code: 404 } }, 404);
        await new Promise((r) => setTimeout(r, control.delayMs));
        return reply({
            id,
            threadId: id,
            labelIds: message.labels,
            internalDate: '1700000000000',
            sizeEstimate: 100,
            snippet: '',
            payload: {
                headers: [
                    { name: 'From', value: message.from },
                    { name: 'Subject', value: id },
                ],
            },
        });
    })();
});

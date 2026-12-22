export interface ConfirmRequest {
    title: string;
    description: string;
    // What the action covers, one fact per line.
    details?: string[];
    confirmLabel: string;
    destructive?: boolean;
}

type Listener = (
    request: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null,
) => void;

let listener: Listener | null = null;

// Registered by <ConfirmHost />. Lets plain functions (runBulkAction) ask
// for confirmation without being React components.
export function registerConfirmHost(next: Listener | null) {
    listener = next;
}

export function confirmAction(request: ConfirmRequest): Promise<boolean> {
    if (!listener) {
        // No dialog mounted (tests, or before hydration): fall back to the
        // browser's own, which fails safe by refusing outside a browser.
        return Promise.resolve(
            typeof window !== 'undefined' &&
                window.confirm(`${request.title}\n\n${request.description}`),
        );
    }
    const show = listener;
    return new Promise((resolve) => show({ ...request, resolve }));
}

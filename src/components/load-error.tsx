import { Button } from '@/components/ui/button';

export function LoadError({
    message,
    onRetry,
}: {
    message: string;
    onRetry: () => void;
}) {
    return (
        <div
            role='alert'
            className='flex flex-wrap items-center gap-3 px-4 text-sm lg:px-6'
        >
            <span className='text-destructive'>{message}</span>
            <Button variant='outline' size='sm' onClick={onRetry}>
                Try again
            </Button>
        </div>
    );
}

import { Skeleton } from '@/components/ui/skeleton';

// Placeholder rows shaped like the list that is loading, so the page does not
// jump when it arrives. The label is for screen readers.
export function ListSkeleton({
    label,
    rows = 8,
}: {
    label: string;
    rows?: number;
}) {
    return (
        <div role='status' className='flex flex-col gap-2 px-4 lg:px-6'>
            <span className='sr-only'>{label}</span>
            <Skeleton className='h-4 w-32' />
            <div className='flex flex-col divide-y rounded-lg border'>
                {Array.from({ length: rows }, (_, i) => (
                    <div key={i} className='flex items-center gap-3 p-3'>
                        <Skeleton className='size-4 shrink-0' />
                        <div className='flex flex-1 flex-col gap-1.5'>
                            <Skeleton className='h-3.5 w-1/3' />
                            <Skeleton className='h-3 w-2/3' />
                        </div>
                        <Skeleton className='h-3 w-12' />
                    </div>
                ))}
            </div>
        </div>
    );
}

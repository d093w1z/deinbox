import { AppSidebar } from '@/components/app-sidebar';
import { Separator } from '@/components/ui/separator';
import {
    SidebarInset,
    SidebarProvider,
    SidebarTrigger,
} from '@/components/ui/sidebar';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

export async function PageShell({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    const cookieStore = await cookies();
    const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';

    return (
        <SidebarProvider defaultOpen={defaultOpen}>
            <a
                href='#main-content'
                className='bg-background focus:ring-ring sr-only z-50 rounded-md px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2'
            >
                Skip to content
            </a>
            <AppSidebar />
            <SidebarInset
                id='main-content'
                tabIndex={-1}
                className='outline-none'
            >
                <header className='flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12'>
                    <div className='flex items-center gap-2 px-4'>
                        <SidebarTrigger className='-ml-1' />
                        <Separator
                            orientation='vertical'
                            className='mr-2 h-4'
                        />
                        <h1 className='text-sm font-medium'>{title}</h1>
                        {description && (
                            <p className='text-muted-foreground hidden truncate text-sm md:block'>
                                {description}
                            </p>
                        )}
                    </div>
                </header>
                <div className='@container/main flex flex-1 flex-col gap-2'>
                    <div className='flex flex-col gap-4 py-4 md:gap-6 md:py-6'>
                        {children}
                    </div>
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}

'use client';

import * as React from 'react';
import {
    FolderSync,
    History,
    Inbox,
    LayoutDashboardIcon,
    Layers,
    Mail,
    ListFilter,
    Settings2,
    Sparkles,
    Users,
} from 'lucide-react';

import { NavMain, type NavGroup } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenuButton,
    SidebarRail,
} from '@/components/ui/sidebar';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Logo } from './logo';

const navGroups: NavGroup[] = [
    {
        label: 'Overview',
        items: [
            {
                title: 'Dashboard',
                url: '/dashboard',
                icon: LayoutDashboardIcon,
            },
            { title: 'Sync status', url: '/sync-status', icon: FolderSync },
        ],
    },
    {
        label: 'Email management',
        items: [
            { title: 'All emails', url: '/emails', icon: Inbox },
            { title: 'Suggestions', url: '/suggestions', icon: Sparkles },
            { title: 'Senders', url: '/sender-groups', icon: Users },
            { title: 'Categories', url: '/category-groups', icon: Layers },
            { title: 'Unsubscribe', url: '/unsubscribe', icon: Mail },
            { title: 'Rules', url: '/rules', icon: ListFilter },
        ],
    },
    {
        label: 'System',
        items: [
            { title: 'Activity', url: '/activity', icon: History },
            { title: 'Settings', url: '/settings', icon: Settings2 },
        ],
    },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
    const { data: session, status } = useSession();
    const [avatarUrl, setAvatarUrl] = React.useState<string>('');

    React.useEffect(() => {
        if (status === 'authenticated' && !session.user?.image) {
            fetch('/api/user/avatar')
                .then((res) => res.json())
                .then((data: { image?: string }) => {
                    if (data.image) {
                        setAvatarUrl(data.image);
                    }
                })
                .catch(() => {});
        }
    }, [status, session]);

    const user = React.useMemo(() => {
        if (status !== 'authenticated') {
            return { name: '', email: '', avatar: '' };
        }
        return {
            name: session.user?.name || 'User',
            email: session.user?.email || '',
            avatar: session.user?.image || avatarUrl,
        };
    }, [status, session, avatarUrl]);
    return (
        <Sidebar collapsible='icon' {...props}>
            <SidebarHeader>
                <SidebarMenuButton size='lg' asChild>
                    <Link href='/dashboard'>
                        <div className='bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg'>
                            <Logo className='size-auto' />
                        </div>
                        <span className='truncate font-medium'>DeInbox</span>
                    </Link>
                </SidebarMenuButton>
            </SidebarHeader>
            <SidebarContent>
                <NavMain groups={navGroups} />
            </SidebarContent>
            <SidebarFooter>
                <NavUser user={user} />
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    );
}

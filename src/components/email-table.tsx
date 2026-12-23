'use client';

import { runBulkAction, type BulkTarget } from '@/lib/bulk-action-client';
import type { BulkFilter } from '@/lib/bulk-action-schema';
import * as React from 'react';
import {
    IconArrowsSort,
    IconChevronDown,
    IconChevronLeft,
    IconChevronRight,
    IconChevronsLeft,
    IconChevronsRight,
    IconCircleCheckFilled,
    IconDotsVertical,
    IconLayoutColumns,
    IconLoader,
    IconPaperclip,
    IconSortAscending,
    IconSortDescending,
    IconTrash,
    IconArchive,
    IconMail,
    IconMailOpened,
    IconX,
} from '@tabler/icons-react';
import type {
    Column,
    ColumnDef,
    ColumnFiltersState,
    OnChangeFn,
    PaginationState,
    Row,
    Table as ReactTable,
    SortingState,
    VisibilityState,
} from '@tanstack/react-table';
import {
    flexRender,
    getCoreRowModel,
    getFacetedRowModel,
    getFacetedUniqueValues,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from '@tanstack/react-table';
import type { z } from 'zod';

import { useIsMobile } from '@/hooks/use-mobile';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
} from '@/components/ui/drawer';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { EmailSchema } from '@/types/EmailSchema';

type Email = z.infer<typeof EmailSchema>;

function SortableHeader({
    column,
    children,
    align = 'left',
}: {
    column: Column<Email, unknown>;
    children: React.ReactNode;
    align?: 'left' | 'right';
}) {
    const sorted = column.getIsSorted();
    return (
        <Button
            variant='ghost'
            size='sm'
            className={`h-8 ${align === 'right' ? '-mr-3 ml-auto flex w-full justify-end' : '-ml-3'}`}
            onClick={column.getToggleSortingHandler()}
        >
            {children}
            {sorted === 'asc' ? (
                <IconSortAscending className='ml-1 size-3.5' />
            ) : sorted === 'desc' ? (
                <IconSortDescending className='ml-1 size-3.5' />
            ) : (
                <IconArrowsSort className='ml-1 size-3.5 opacity-40' />
            )}
        </Button>
    );
}

function buildColumns(
    onDelete: (id: string) => void,
    onArchive: (id: string) => void,
    onSelectClick: (shift: boolean) => void,
    onSelect: (table: ReactTable<Email>, id: string, value: boolean) => void,
): ColumnDef<Email>[] {
    return [
        {
            id: 'select',
            header: ({ table }) => (
                <div className='flex items-center justify-center'>
                    <Checkbox
                        checked={
                            table.getIsAllPageRowsSelected() ||
                            (table.getIsSomePageRowsSelected() &&
                                'indeterminate')
                        }
                        onCheckedChange={(value) =>
                            table.toggleAllPageRowsSelected(!!value)
                        }
                        aria-label='Select all'
                    />
                </div>
            ),
            cell: ({ row, table }) => (
                <div className='flex items-center justify-center'>
                    <Checkbox
                        checked={row.getIsSelected()}
                        onClick={(e) => onSelectClick(e.shiftKey)}
                        onCheckedChange={(value) =>
                            onSelect(table, row.id, !!value)
                        }
                        aria-label='Select row'
                    />
                </div>
            ),
            enableSorting: false,
            enableHiding: false,
        },
        {
            accessorKey: 'from',
            header: ({ column }) => (
                <SortableHeader column={column}>From</SortableHeader>
            ),
            cell: ({ row }) => <TableCellViewer item={row.original} />,
            enableHiding: false,
        },
        {
            accessorKey: 'subject',
            header: ({ column }) => (
                <SortableHeader column={column}>Subject</SortableHeader>
            ),
            cell: ({ row }) => (
                <div className='max-w-40 min-w-32 truncate sm:max-w-md sm:min-w-48'>
                    <span
                        className={
                            row.original.isUnread ? 'font-semibold' : undefined
                        }
                    >
                        {row.original.subject || '(No subject)'}
                    </span>
                    {row.original.snippet && (
                        <span className='text-muted-foreground'>
                            {' · '}
                            {row.original.snippet}
                        </span>
                    )}
                </div>
            ),
        },
        {
            accessorKey: 'category',
            header: ({ column }) => (
                <SortableHeader column={column}>Category</SortableHeader>
            ),
            cell: ({ row }) => (
                <Badge
                    variant='outline'
                    className='text-muted-foreground px-1.5 capitalize'
                >
                    {row.original.category}
                </Badge>
            ),
        },
        {
            accessorKey: 'isUnread',
            header: ({ column }) => (
                <SortableHeader column={column}>Status</SortableHeader>
            ),
            cell: ({ row }) => (
                <Badge
                    variant='outline'
                    className='text-muted-foreground px-1.5'
                >
                    {row.original.isUnread ? (
                        <IconLoader className='text-blue-500' />
                    ) : (
                        <IconCircleCheckFilled className='fill-green-500 dark:fill-green-400' />
                    )}
                    {row.original.isUnread ? 'Unread' : 'Read'}
                </Badge>
            ),
        },
        {
            accessorKey: 'date',
            header: ({ column }) => (
                <SortableHeader column={column} align='right'>
                    Date
                </SortableHeader>
            ),
            cell: ({ row }) => (
                <div className='text-muted-foreground text-right text-sm'>
                    {new Date(row.original.date).toLocaleDateString('en-US')}
                </div>
            ),
        },
        {
            accessorKey: 'size',
            header: ({ column }) => (
                <SortableHeader column={column} align='right'>
                    Size
                </SortableHeader>
            ),
            cell: ({ row }) => (
                <div className='text-muted-foreground text-right text-sm'>
                    {(row.original.size / 1024).toFixed(1)} KB
                </div>
            ),
        },
        {
            accessorKey: 'hasAttachment',
            header: 'Attachment',
            cell: ({ row }) =>
                row.original.hasAttachment ? (
                    <IconPaperclip className='text-muted-foreground size-4' />
                ) : null,
        },
        {
            id: 'actions',
            cell: ({ row }) => (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant='ghost'
                            className='data-[state=open]:bg-muted text-muted-foreground flex size-8'
                            size='icon'
                        >
                            <IconDotsVertical />
                            <span className='sr-only'>Open menu</span>
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align='end' className='w-32'>
                        <DropdownMenuItem
                            onClick={() => onArchive(row.original.id)}
                        >
                            Archive
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            variant='destructive'
                            onClick={() => onDelete(row.original.id)}
                        >
                            Delete
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ),
        },
    ];
}

// Below md the list is shown as cards. They reuse the table's own cells for
// the checkbox, the sender (which opens the details drawer) and the menu.
function EmailCard({ row }: { row: Row<Email> }) {
    const cell = (id: string) => {
        const c = row.getVisibleCells().find((c) => c.column.id === id);
        return c ? flexRender(c.column.columnDef.cell, c.getContext()) : null;
    };
    const email = row.original;
    return (
        <li
            data-state={row.getIsSelected() && 'selected'}
            className='data-[state=selected]:bg-muted flex items-start gap-3 p-3'
        >
            <div className='pt-2.5'>{cell('select')}</div>
            <div className='min-w-0 flex-1'>
                <div className='flex items-center justify-between gap-2'>
                    <div className='min-w-0 truncate text-sm'>
                        {cell('from')}
                    </div>
                    <span className='text-muted-foreground shrink-0 text-xs'>
                        {new Date(email.date).toLocaleDateString('en-US')}
                    </span>
                </div>
                <p
                    className={`truncate text-sm ${email.isUnread ? 'font-semibold' : ''}`}
                >
                    {email.subject || '(No subject)'}
                </p>
                {email.snippet && (
                    <p className='text-muted-foreground line-clamp-2 text-xs'>
                        {email.snippet}
                    </p>
                )}
                <div className='text-muted-foreground mt-1.5 flex items-center gap-2 text-xs'>
                    <Badge variant='outline' className='px-1.5 capitalize'>
                        {email.category}
                    </Badge>
                    {email.hasAttachment && (
                        <IconPaperclip
                            className='size-3.5'
                            aria-label='Has attachment'
                        />
                    )}
                    <span>{(email.size / 1024).toFixed(1)} KB</span>
                </div>
            </div>
            <div className='pt-0.5'>{cell('actions')}</div>
        </li>
    );
}

function EmailRow({ row, isCursor }: { row: Row<Email>; isCursor: boolean }) {
    return (
        <TableRow
            data-state={row.getIsSelected() && 'selected'}
            data-row-id={row.id}
            data-cursor={isCursor}
            className='data-[cursor=true]:shadow-[inset_3px_0_0_0_var(--primary)]'
        >
            {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
            ))}
        </TableRow>
    );
}

const TAB_CATEGORY_MAP: Record<string, string | null> = {
    all: null,
    inbox: 'primary',
    updates: 'updates',
    promotions: 'promotions',
    social: 'social',
};

export function EmailTable({
    data: initialData,
    showCategoryTabs = true,
    manualPagination = false,
    pageCount,
    pagination: controlledPagination,
    onPaginationChange: onPaginationChangeProp,
    manualSorting = false,
    sorting: controlledSorting,
    onSortingChange: onSortingChangeProp,
    filter,
    matchingCount,
    onMutated,
}: {
    data: Email[] | undefined;
    // Callers that already filter by category themselves (server-side,
    // URL-synced) should pass false — otherwise this table's own tabs
    // silently re-filter on top with a different, narrower set of
    // categories (no "forums"), which is confusing and easy to get out of
    // sync with the caller's own filter.
    showCategoryTabs?: boolean;
    // Server-driven mode: caller fetches one page of already-sorted data at
    // a time (e.g. /emails, which needs to reach every message in a large
    // mailbox, not just whatever fits in one bounded client-side fetch).
    // When these are set, `data` is assumed to be exactly the current page
    // and this table stops slicing/sorting it locally — the caller's
    // fetch is the source of truth. Omit them (the default) to keep the
    // existing fully client-side behavior used by the dashboard widget.
    manualPagination?: boolean;
    pageCount?: number;
    pagination?: PaginationState;
    onPaginationChange?: OnChangeFn<PaginationState>;
    manualSorting?: boolean;
    sorting?: SortingState;
    onSortingChange?: OnChangeFn<SortingState>;
    // The server-side filter behind `data`, and how many messages match it
    // across all pages. Together they allow "select all N matching". The
    // server resolves the filter itself, so it acts on the same set the
    // list shows rather than on whatever this page happens to hold.
    filter?: BulkFilter;
    matchingCount?: number;
    // Called after a change made through the filter, because rows on other
    // pages changed too.
    onMutated?: () => void;
}) {
    const [data, setData] = React.useState<Email[]>(() => initialData ?? []);
    const [activeTab, setActiveTab] = React.useState('all');
    const [rowSelection, setRowSelection] = React.useState({});
    const [columnVisibility, setColumnVisibility] =
        React.useState<VisibilityState>({});
    const [columnFilters, setColumnFilters] =
        React.useState<ColumnFiltersState>([]);
    const [internalSorting, setInternalSorting] = React.useState<SortingState>(
        [],
    );
    const [internalPagination, setInternalPagination] =
        React.useState<PaginationState>({
            pageIndex: 0,
            pageSize: 10,
        });
    const sorting = manualSorting ? (controlledSorting ?? []) : internalSorting;
    const pagination = manualPagination
        ? (controlledPagination ?? { pageIndex: 0, pageSize: 10 })
        : internalPagination;
    const [isBusy, setIsBusy] = React.useState(false);

    const tabData = React.useMemo(() => {
        const category = TAB_CATEGORY_MAP[activeTab];
        if (!category) return data;
        return data.filter((e) => e.category === category);
    }, [data, activeTab]);

    const [allMatching, setAllMatching] = React.useState(false);
    const [cursor, setCursor] = React.useState<string | null>(null);
    const shiftRef = React.useRef(false);
    const lastClickedRef = React.useRef<string | null>(null);

    const handleAction = React.useCallback(
        async (
            action: 'delete' | 'archive' | 'markRead' | 'markUnread',
            target: BulkTarget,
        ) => {
            if (isBusy || (Array.isArray(target) && !target.length)) return;
            setIsBusy(true);
            let removed: Email[] = [];
            await runBulkAction(action, target, {
                onDone: (done) => {
                    if (action === 'markRead' || action === 'markUnread') {
                        setData((prev) =>
                            prev.map((e) =>
                                done.includes(e.id)
                                    ? {
                                          ...e,
                                          isUnread: action === 'markUnread',
                                      }
                                    : e,
                            ),
                        );
                    } else {
                        setData((prev) => {
                            removed = prev.filter((e) => done.includes(e.id));
                            return prev.filter((e) => !done.includes(e.id));
                        });
                    }
                    setRowSelection({});
                    setAllMatching(false);
                    if (!Array.isArray(target)) onMutated?.();
                },
                onUndone: () => {
                    setData((prev) => [
                        ...removed,
                        ...prev.filter((e) => !removed.includes(e)),
                    ]);
                    if (!Array.isArray(target)) onMutated?.();
                },
            });
            setIsBusy(false);
        },
        [isBusy, onMutated],
    );

    const onSelectClick = React.useCallback((shift: boolean) => {
        shiftRef.current = shift;
    }, []);

    // Shift-click selects (or clears) everything between the last row
    // clicked and this one, as in Gmail.
    const onSelect = React.useCallback(
        (t: ReactTable<Email>, id: string, value: boolean) => {
            const rows = t.getRowModel().rows;
            const from = rows.findIndex((r) => r.id === lastClickedRef.current);
            const to = rows.findIndex((r) => r.id === id);
            const span =
                shiftRef.current && from >= 0 && to >= 0
                    ? rows.slice(Math.min(from, to), Math.max(from, to) + 1)
                    : rows.filter((r) => r.id === id);
            setRowSelection((prev) => {
                const next: Record<string, boolean> = { ...prev };
                for (const r of span) {
                    if (value) next[r.id] = true;
                    else delete next[r.id];
                }
                return next;
            });
            setAllMatching(false);
            lastClickedRef.current = id;
            shiftRef.current = false;
        },
        [],
    );

    const columns = React.useMemo(
        () =>
            buildColumns(
                (id) => void handleAction('delete', [id]),
                (id) => void handleAction('archive', [id]),
                onSelectClick,
                onSelect,
            ),
        [handleAction, onSelectClick, onSelect],
    );

    const table = useReactTable({
        data: tabData,
        columns,
        state: {
            sorting,
            columnVisibility,
            rowSelection,
            columnFilters,
            pagination,
        },
        getRowId: (row) => row.id,
        enableRowSelection: true,
        onRowSelectionChange: setRowSelection,
        onSortingChange: manualSorting
            ? onSortingChangeProp
            : setInternalSorting,
        onColumnFiltersChange: setColumnFilters,
        onColumnVisibilityChange: setColumnVisibility,
        onPaginationChange: manualPagination
            ? onPaginationChangeProp
            : setInternalPagination,
        manualSorting,
        manualPagination,
        pageCount: manualPagination ? (pageCount ?? -1) : undefined,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: manualPagination
            ? undefined
            : getPaginationRowModel(),
        getSortedRowModel: manualSorting ? undefined : getSortedRowModel(),
        getFacetedRowModel: getFacetedRowModel(),
        getFacetedUniqueValues: getFacetedUniqueValues(),
    });

    const selectedIds = table
        .getSelectedRowModel()
        .rows.map((r) => r.original.id);
    const pageRows = table.getRowModel().rows;
    const canSelectAllMatching =
        !!filter &&
        !!matchingCount &&
        matchingCount > pageRows.length &&
        table.getIsAllPageRowsSelected();
    // What an action applies to: every match of the filter, or the ticked rows.
    const target: BulkTarget =
        allMatching && filter && matchingCount
            ? { filter, count: matchingCount }
            : selectedIds;
    const selectedCount = Array.isArray(target) ? target.length : target.count;

    React.useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement | null;
            if (
                e.metaKey ||
                e.altKey ||
                el?.closest(
                    'input,textarea,select,[contenteditable],[role=dialog],[role=menu],[role=listbox]',
                )
            ) {
                return;
            }
            const index = pageRows.findIndex((r) => r.id === cursor);
            const current = index >= 0 ? pageRows[index] : undefined;
            const key = e.key.toLowerCase();

            if (e.ctrlKey) {
                if (key === 'a' && pageRows.length) {
                    e.preventDefault();
                    table.toggleAllPageRowsSelected(true);
                }
                return;
            }
            if (key === '/') {
                const search = document.getElementById('email-search');
                if (search) {
                    e.preventDefault();
                    search.focus();
                }
            } else if (key === 'j' || key === 'k') {
                if (!pageRows.length) return;
                const next =
                    key === 'j'
                        ? Math.min(index + 1, pageRows.length - 1)
                        : Math.max(index - 1, 0);
                setCursor(pageRows[next].id);
                document
                    .querySelector(`[data-row-id="${pageRows[next].id}"]`)
                    ?.scrollIntoView({ block: 'nearest' });
            } else if (key === 'x' && current) {
                current.toggleSelected();
                setAllMatching(false);
            } else if (key === 'e') {
                if (selectedIds.length) void handleAction('archive', target);
                else if (current) void handleAction('archive', [current.id]);
            } else if (key === 'delete' || key === '#') {
                // Only ever what is ticked, never just the highlighted row.
                if (selectedCount) void handleAction('delete', target);
            } else if (key === 'escape') {
                setRowSelection({});
                setAllMatching(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    return (
        <Tabs
            value={activeTab}
            onValueChange={(v) => {
                setActiveTab(v);
                setRowSelection({});
                if (!manualPagination) {
                    setInternalPagination((p) => ({ ...p, pageIndex: 0 }));
                }
            }}
            className='w-full flex-col justify-start gap-6'
        >
            <div className='flex items-center justify-between px-4 lg:px-6'>
                {showCategoryTabs && (
                    <>
                        <Label htmlFor='view-selector' className='sr-only'>
                            View
                        </Label>
                        <Select value={activeTab} onValueChange={setActiveTab}>
                            <SelectTrigger
                                className='flex w-fit @4xl/main:hidden'
                                size='sm'
                                id='view-selector'
                            >
                                <SelectValue placeholder='Select a view' />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='all'>All</SelectItem>
                                <SelectItem value='inbox'>Inbox</SelectItem>
                                <SelectItem value='updates'>Updates</SelectItem>
                                <SelectItem value='promotions'>
                                    Promotions
                                </SelectItem>
                                <SelectItem value='social'>Social</SelectItem>
                            </SelectContent>
                        </Select>
                        <TabsList className='**:data-[slot=badge]:bg-muted-foreground/30 hidden **:data-[slot=badge]:size-5 **:data-[slot=badge]:rounded-full **:data-[slot=badge]:px-1 @4xl/main:flex'>
                            <TabsTrigger value='all'>All</TabsTrigger>
                            <TabsTrigger value='inbox'>Inbox</TabsTrigger>
                            <TabsTrigger value='updates'>Updates</TabsTrigger>
                            <TabsTrigger value='promotions'>
                                Promotions
                            </TabsTrigger>
                            <TabsTrigger value='social'>Social</TabsTrigger>
                        </TabsList>
                    </>
                )}
                <div className='ml-auto flex flex-wrap items-center justify-end gap-2'>
                    {selectedCount > 0 && (
                        <>
                            <span className='text-muted-foreground mr-1 text-sm whitespace-nowrap tabular-nums'>
                                {selectedCount.toLocaleString('en-US')} selected
                            </span>
                            <Button
                                variant='outline'
                                size='sm'
                                disabled={isBusy}
                                title='Mark as read'
                                aria-label='Mark as read'
                                onClick={() =>
                                    void handleAction('markRead', target)
                                }
                            >
                                <IconMailOpened className='size-4' />
                                <span className='hidden xl:inline'>Read</span>
                            </Button>
                            <Button
                                variant='outline'
                                size='sm'
                                disabled={isBusy}
                                title='Mark as unread'
                                aria-label='Mark as unread'
                                onClick={() =>
                                    void handleAction('markUnread', target)
                                }
                            >
                                <IconMail className='size-4' />
                                <span className='hidden xl:inline'>Unread</span>
                            </Button>
                            <Button
                                variant='outline'
                                size='sm'
                                disabled={isBusy}
                                title='Archive (E)'
                                onClick={() =>
                                    void handleAction('archive', target)
                                }
                            >
                                <IconArchive className='mr-1 size-4' />
                                Archive
                            </Button>
                            <Button
                                variant='destructive'
                                size='sm'
                                disabled={isBusy}
                                title='Move to Trash (Delete)'
                                onClick={() =>
                                    void handleAction('delete', target)
                                }
                            >
                                <IconTrash className='mr-1 size-4' />
                                Delete
                            </Button>
                            <Button
                                variant='ghost'
                                size='icon'
                                className='size-8'
                                title='Clear selection (Esc)'
                                onClick={() => {
                                    setRowSelection({});
                                    setAllMatching(false);
                                }}
                            >
                                <IconX className='size-4' />
                                <span className='sr-only'>Clear selection</span>
                            </Button>
                        </>
                    )}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant='outline'
                                size='sm'
                                className='hidden md:inline-flex'
                            >
                                <IconLayoutColumns />
                                <span className='hidden lg:inline'>
                                    Customize Columns
                                </span>
                                <span className='lg:hidden'>Columns</span>
                                <IconChevronDown />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end' className='w-56'>
                            {table
                                .getAllColumns()
                                .filter(
                                    (column) =>
                                        typeof column.accessorFn !==
                                            'undefined' && column.getCanHide(),
                                )
                                .map((column) => (
                                    <DropdownMenuCheckboxItem
                                        key={column.id}
                                        className='capitalize'
                                        checked={column.getIsVisible()}
                                        onCheckedChange={(value) =>
                                            column.toggleVisibility(!!value)
                                        }
                                    >
                                        {column.id}
                                    </DropdownMenuCheckboxItem>
                                ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
            <TabsContent
                value={activeTab}
                className='relative flex flex-col gap-4 overflow-auto px-4 lg:px-6'
            >
                {(canSelectAllMatching || allMatching) && (
                    <div className='bg-muted flex flex-wrap items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm'>
                        {allMatching ? (
                            <>
                                All {matchingCount?.toLocaleString('en-US')}{' '}
                                emails matching these filters are selected.
                                <Button
                                    variant='link'
                                    size='sm'
                                    className='h-auto p-0'
                                    onClick={() => {
                                        setAllMatching(false);
                                        setRowSelection({});
                                    }}
                                >
                                    Clear selection
                                </Button>
                            </>
                        ) : (
                            <>
                                All {pageRows.length} emails on this page are
                                selected.
                                <Button
                                    variant='link'
                                    size='sm'
                                    className='h-auto p-0'
                                    onClick={() => setAllMatching(true)}
                                >
                                    Select all{' '}
                                    {matchingCount?.toLocaleString('en-US')}{' '}
                                    matching these filters
                                </Button>
                            </>
                        )}
                    </div>
                )}
                <ul className='divide-y rounded-lg border md:hidden'>
                    {table.getRowModel().rows.length ? (
                        table
                            .getRowModel()
                            .rows.map((row) => (
                                <EmailCard key={row.id} row={row} />
                            ))
                    ) : (
                        <li className='text-muted-foreground p-6 text-center text-sm'>
                            No results.
                        </li>
                    )}
                </ul>
                <div className='hidden overflow-hidden rounded-lg border md:block'>
                    <Table>
                        <TableHeader className='bg-muted sticky top-0 z-10'>
                            {table.getHeaderGroups().map((headerGroup) => (
                                <TableRow key={headerGroup.id}>
                                    {headerGroup.headers.map((header) => (
                                        <TableHead
                                            key={header.id}
                                            colSpan={header.colSpan}
                                        >
                                            {header.isPlaceholder
                                                ? null
                                                : flexRender(
                                                      header.column.columnDef
                                                          .header,
                                                      header.getContext(),
                                                  )}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            ))}
                        </TableHeader>
                        <TableBody className='**:data-[slot=table-cell]:first:w-8'>
                            {table.getRowModel().rows?.length ? (
                                table
                                    .getRowModel()
                                    .rows.map((row) => (
                                        <EmailRow
                                            key={row.id}
                                            row={row}
                                            isCursor={row.id === cursor}
                                        />
                                    ))
                            ) : (
                                <TableRow>
                                    <TableCell
                                        colSpan={columns.length}
                                        className='h-24 text-center'
                                    >
                                        No results.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
                <p className='text-muted-foreground hidden text-xs lg:block'>
                    Shortcuts: <kbd>/</kbd> search · <kbd>J</kbd>/<kbd>K</kbd>{' '}
                    move · <kbd>X</kbd> select · <kbd>E</kbd> archive ·{' '}
                    <kbd>Delete</kbd> trash selected · <kbd>Esc</kbd> clear
                </p>
                <div className='flex items-center justify-between px-4'>
                    <div className='text-muted-foreground hidden flex-1 text-sm lg:flex'>
                        {table.getFilteredSelectedRowModel().rows.length} of{' '}
                        {table.getFilteredRowModel().rows.length} row(s)
                        selected.
                    </div>
                    <div className='flex w-full items-center gap-8 lg:w-fit'>
                        <div className='hidden items-center gap-2 lg:flex'>
                            <Label
                                htmlFor='rows-per-page'
                                className='text-sm font-medium'
                            >
                                Rows per page
                            </Label>
                            <Select
                                value={`${table.getState().pagination.pageSize}`}
                                onValueChange={(value) => {
                                    table.setPageSize(Number(value));
                                }}
                            >
                                <SelectTrigger
                                    size='sm'
                                    className='w-20'
                                    id='rows-per-page'
                                >
                                    <SelectValue
                                        placeholder={
                                            table.getState().pagination.pageSize
                                        }
                                    />
                                </SelectTrigger>
                                <SelectContent side='top'>
                                    {[10, 20, 30, 40, 50].map((pageSize) => (
                                        <SelectItem
                                            key={pageSize}
                                            value={`${pageSize}`}
                                        >
                                            {pageSize}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className='flex w-fit items-center justify-center text-sm font-medium'>
                            Page {table.getState().pagination.pageIndex + 1} of{' '}
                            {table.getPageCount()}
                        </div>
                        <div className='ml-auto flex items-center gap-2 lg:ml-0'>
                            <Button
                                variant='outline'
                                className='hidden h-8 w-8 p-0 lg:flex'
                                onClick={() => table.setPageIndex(0)}
                                disabled={!table.getCanPreviousPage()}
                            >
                                <span className='sr-only'>
                                    Go to first page
                                </span>
                                <IconChevronsLeft />
                            </Button>
                            <Button
                                variant='outline'
                                className='size-8'
                                size='icon'
                                onClick={() => table.previousPage()}
                                disabled={!table.getCanPreviousPage()}
                            >
                                <span className='sr-only'>
                                    Go to previous page
                                </span>
                                <IconChevronLeft />
                            </Button>
                            <Button
                                variant='outline'
                                className='size-8'
                                size='icon'
                                onClick={() => table.nextPage()}
                                disabled={!table.getCanNextPage()}
                            >
                                <span className='sr-only'>Go to next page</span>
                                <IconChevronRight />
                            </Button>
                            <Button
                                variant='outline'
                                className='hidden size-8 lg:flex'
                                size='icon'
                                onClick={() =>
                                    table.setPageIndex(table.getPageCount() - 1)
                                }
                                disabled={!table.getCanNextPage()}
                            >
                                <span className='sr-only'>Go to last page</span>
                                <IconChevronsRight />
                            </Button>
                        </div>
                    </div>
                </div>
            </TabsContent>
        </Tabs>
    );
}

function TableCellViewer({ item }: { item: Email }) {
    const isMobile = useIsMobile();

    return (
        <Drawer direction={isMobile ? 'bottom' : 'right'}>
            <DrawerTrigger asChild>
                <Button variant='link' className='w-fit px-0 text-left'>
                    {item.from || '(Unknown sender)'}
                </Button>
            </DrawerTrigger>

            <DrawerContent>
                <DrawerHeader className='gap-1'>
                    <DrawerTitle>{item.subject || '(No subject)'}</DrawerTitle>
                    <DrawerDescription>
                        {item.from} → {item.to}
                    </DrawerDescription>
                </DrawerHeader>

                <div className='flex flex-col gap-6 overflow-y-auto px-4 text-sm'>
                    <div className='flex flex-col gap-1'>
                        <div className='text-muted-foreground text-xs'>
                            From
                        </div>
                        <div>{item.from}</div>

                        <div className='text-muted-foreground mt-3 text-xs'>
                            To
                        </div>
                        <div>{item.to}</div>

                        <div className='text-muted-foreground mt-3 text-xs'>
                            Date
                        </div>
                        <div>{new Date(item.date).toLocaleString('en-US')}</div>
                    </div>

                    <div className='flex flex-wrap items-center gap-2'>
                        <Badge variant='outline'>{item.category}</Badge>
                        {item.isUnread && (
                            <Badge variant='secondary'>Unread</Badge>
                        )}
                        {item.hasAttachment && (
                            <Badge
                                variant='secondary'
                                className='flex items-center gap-1'
                            >
                                <IconPaperclip className='size-3' /> Attachment
                            </Badge>
                        )}
                    </div>

                    {item.labels.length > 0 && (
                        <div>
                            <div className='text-muted-foreground mb-1 text-xs'>
                                Labels
                            </div>
                            <div className='flex flex-wrap gap-1'>
                                {item.labels.map((label) => (
                                    <Badge
                                        key={label}
                                        variant='secondary'
                                        className='capitalize'
                                    >
                                        {label}
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    )}

                    <div>
                        <div className='text-muted-foreground mb-1 text-xs'>
                            Preview
                        </div>
                        <p className='text-muted-foreground whitespace-pre-line'>
                            {item.snippet || 'No preview available.'}
                        </p>
                    </div>

                    <div className='text-muted-foreground space-y-1 rounded-md border p-3 text-xs'>
                        <div>
                            <strong>ID:</strong> {item.id}
                        </div>
                        <div>
                            <strong>Thread:</strong> {item.threadId}
                        </div>
                        <div>
                            <strong>History:</strong> {item.historyId}
                        </div>
                        <div>
                            <strong>Internal Date:</strong> {item.internalDate}
                        </div>
                        <div>
                            <strong>Size:</strong>{' '}
                            {(item.size / 1024).toFixed(1)} KB
                        </div>
                    </div>
                </div>

                <DrawerFooter>
                    <DrawerClose asChild>
                        <Button variant='outline'>Close</Button>
                    </DrawerClose>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
}

import type {WorkbookWithPermissions} from 'shared/schema/us/types/workbooks';

import type {WorkbookUnionEntry} from 'ui/units/workbooks/types/index';

import type {EntryRelationsMap} from './hooks/useEntryRelations';

interface WorkbookEntriesTableProps<T extends WorkbookUnionEntry> {
    workbook: WorkbookWithPermissions;
    relations?: EntryRelationsMap;
    onRenameEntry?: (data: T) => void;
    onDeleteEntry?: (data: T) => void;
    onDuplicateEntry?: (data: T) => void;
    onCopyEntry?: (data: T) => void;
    onShowRelatedClick?: (data: T) => void;
    onCopyId?: (data: T) => void;
    onUpdateSharedEntryBindings?: (data: T) => void;
}

export {WorkbookEntriesTableProps};

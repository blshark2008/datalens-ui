import React from 'react';

import block from 'bem-cn-lite';
import {I18n} from 'i18n';
import {useDispatch} from 'react-redux';
import {EntryScope} from 'shared';
import {getUserId} from 'shared/modules/user';

import {DIALOG_COPY_ENTRIES_TO_WORKBOOK} from 'ui/components/CopyEntriesToWorkbookDialog';
import {DIALOG_SHARED_ENTRY_PERMISSIONS} from 'ui/components/DialogSharedEntryPermissions/DialogSharedEntryPermissions';
import {DIALOG_SHARED_RELATED_ENTITIES} from 'ui/components/DialogSharedRelatedEntities/DialogSharedRelatedEntities';
import {EntryDialogName, EntryDialogues} from 'ui/components/EntryDialogues';
import {DL} from 'ui/constants/common';
import {getSdk} from 'ui/libs/schematic-sdk';
import {showToast} from 'ui/store/actions/toaster';
import {getResolveUsersByIdsAction} from 'ui/store/actions/usersByIds';
import {copyTextWithToast} from 'ui/utils/copyText';

import type {
    WorkbookEntryBase,
    WorkbookWithPermissions,
} from '../../../../../../shared/schema/us/types';
import {registry} from '../../../../../registry';
import type {AppDispatch} from '../../../../../store';
import {closeDialog, openDialog} from '../../../../../store/actions/dialog';
import type {
    ChunkItem,
    WorkbookEntry,
    WorkbookSharedEntry,
    WorkbookUnionEntry,
} from '../../../types';
import {DIALOG_DELETE_ENTRY_IN_NEW_WORKBOOK} from '../../DeleteEntryDialog/DeleteEntryDialog';
import {DIALOG_DUPLICATE_ENTRY_IN_WORKBOOK} from '../../DuplicateEntryDialog/DuplicateEntryDialog';
import {DIALOG_RENAME_ENTRY_IN_NEW_WORKBOOK} from '../../RenameEntryDialog/RenameEntryDialog';

import {ChunkGroup} from './ChunkGroup/ChunkGroup';
import {defaultRowStyle} from './constants';
import type {EntryRelationsMap, RelationsFilters} from './hooks/useEntryRelations';
import {getEntryRelations, useEntryRelations} from './hooks/useEntryRelations';
import {RELATIONS_COLUMN_TITLE_KEYS, getRelationsColumns} from './utils';

import './WorkbookEntriesTable.scss';

const i18n = I18n.keyset('new-workbooks');
const contextMenuI18n = I18n.keyset('component.entry-context-menu.view');

const b = block('dl-workbook-entries-table');

type WorkbookEntriesTableProps = {
    workbook: WorkbookWithPermissions;
    entries: WorkbookEntryBase[];
    refreshEntries: (scope: EntryScope) => void;
    refreshSharedEntries: (scope?: EntryScope) => void;
    loadMoreEntries?: (entryScope: EntryScope) => void;
    loadMoreSharedEntries?: (entryScope?: EntryScope) => void;
    retryLoadSharedEntries?: (entryScope?: EntryScope) => void;
    sharedToken?: string;
    sharedError?: boolean;
    sharedLoader?: boolean;
    sharedChunks: ChunkItem<WorkbookSharedEntry>[][];
    retryLoadEntries?: (entryScope: EntryScope) => void;
    scope?: EntryScope;
    mapTokens?: Record<string, string>;
    mapErrors?: Record<string, boolean>;
    mapLoaders?: Record<string, boolean>;
    chunks: ChunkItem<WorkbookEntry>[][];
    availableScopes?: EntryScope[];
    relationsFilters?: RelationsFilters;
};

export const WorkbookEntriesTable = React.memo<WorkbookEntriesTableProps>(
    ({
        workbook,
        entries,
        refreshEntries,
        retryLoadEntries,
        loadMoreEntries,
        scope,
        mapTokens,
        mapErrors,
        mapLoaders,
        chunks,
        availableScopes,
        relationsFilters,
        sharedChunks,
        loadMoreSharedEntries,
        retryLoadSharedEntries,
        sharedError,
        sharedLoader,
        sharedToken,
        refreshSharedEntries,
    }) => {
        const dispatch: AppDispatch = useDispatch();
        const entryDialoguesRef = React.useRef<EntryDialogues>(null);

        const relationEntryIds = React.useMemo(
            () =>
                entries
                    .filter(
                        (entry) =>
                            entry.scope === EntryScope.Dataset ||
                            entry.scope === EntryScope.Widget ||
                            entry.scope === EntryScope.Dash,
                    )
                    .map((entry) => entry.entryId),
            [entries],
        );

        const relations: EntryRelationsMap = useEntryRelations(relationEntryIds);
        const relationsColumns = getRelationsColumns(scope);

        const dashboardQuery = (relationsFilters?.dashboardName ?? '').trim().toLowerCase();
        const datasetQuery = (relationsFilters?.datasetName ?? '').trim().toLowerCase();
        const hasRelationsFilter = Boolean(dashboardQuery || datasetQuery);

        const matchesRelationsFilter = React.useCallback(
            (entry: WorkbookUnionEntry): boolean => {
                if (!dashboardQuery && !datasetQuery) {
                    return true;
                }

                const rel = getEntryRelations(relations, entry.entryId);
                const isDataset = entry.scope === EntryScope.Dataset;
                const isWidget = entry.scope === EntryScope.Widget;

                if (dashboardQuery) {
                    const matched =
                        isWidget &&
                        rel.dashboards.some((dashboard) =>
                            dashboard.title.toLowerCase().includes(dashboardQuery),
                        );
                    if (!matched) {
                        return false;
                    }
                }

                if (datasetQuery) {
                    const matched =
                        (isDataset && entry.name.toLowerCase().includes(datasetQuery)) ||
                        (isWidget &&
                            rel.datasets.some((dataset) =>
                                dataset.title.toLowerCase().includes(datasetQuery),
                            ));
                    if (!matched) {
                        return false;
                    }
                }

                return true;
            },
            [relations, dashboardQuery, datasetQuery],
        );

        const visibleChunks = React.useMemo(() => {
            if (!hasRelationsFilter) {
                return chunks;
            }

            return chunks.map((chunk) =>
                chunk.filter((chunkItem) =>
                    chunkItem.type === 'entry' ? matchesRelationsFilter(chunkItem.item) : true,
                ),
            );
        }, [chunks, hasRelationsFilter, matchesRelationsFilter]);

        React.useEffect(() => {
            const resolveUsersByIds = getResolveUsersByIdsAction();
            const userIds = new Set<string>();
            entries.forEach((entry) => {
                userIds.add(getUserId(entry.createdBy));
            });

            dispatch(resolveUsersByIds(Array.from(userIds)));
        }, [dispatch, entries]);

        const onRenameEntry = React.useCallback(
            (entity: WorkbookEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_RENAME_ENTRY_IN_NEW_WORKBOOK,
                        props: {
                            open: true,
                            data: entity,
                            onClose: () => dispatch(closeDialog()),
                        },
                    }),
                );
            },
            [dispatch],
        );

        const onDeleteEntry = React.useCallback(
            (entity: WorkbookEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_DELETE_ENTRY_IN_NEW_WORKBOOK,
                        props: {
                            open: true,
                            data: entity,
                            onClose: () => dispatch(closeDialog()),
                        },
                    }),
                );
            },
            [dispatch],
        );

        const onApplyDuplicate = React.useCallback(
            (entryScope: EntryScope) => {
                refreshEntries(entryScope);
            },
            [refreshEntries],
        );

        const onDuplicateEntry = React.useCallback(
            (entity: WorkbookEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_DUPLICATE_ENTRY_IN_WORKBOOK,
                        props: {
                            open: true,
                            onClose: () => dispatch(closeDialog()),
                            onApply: () => onApplyDuplicate(entity.scope as EntryScope),
                            initName: entity.name,
                            entryId: entity.entryId,
                        },
                    }),
                );
            },
            [dispatch, onApplyDuplicate],
        );

        const onDeleteSharedEntry = React.useCallback(
            (entity: WorkbookSharedEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_SHARED_RELATED_ENTITIES,
                        props: {
                            open: true,
                            onClose: () => dispatch(closeDialog()),
                            entry: entity,
                            workbookId: workbook.workbookId,
                            isDeleteDialog: true,
                            onDeleteSuccess: () => {
                                dispatch(closeDialog());
                                refreshSharedEntries(scope);
                            },
                        },
                    }),
                );
            },
            [dispatch, workbook, refreshSharedEntries, scope],
        );

        const onUpdateSharedEntryBindings = React.useCallback(
            (entity: WorkbookSharedEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_SHARED_ENTRY_PERMISSIONS,
                        props: {
                            open: true,
                            onClose: () => dispatch(closeDialog()),
                            entry: entity,
                            delegation: entity.isDelegated,
                            onApply: async (delegation) => {
                                if (delegation === entity.isDelegated) {
                                    dispatch(closeDialog());
                                    return;
                                }
                                try {
                                    await getSdk().sdk.us.updateSharedEntryBinding({
                                        sourceId: entity.entryId,
                                        targetId: workbook.workbookId,
                                        delegation,
                                    });
                                    dispatch(closeDialog());
                                    refreshSharedEntries(scope);
                                } catch (error) {
                                    dispatch(
                                        showToast({
                                            title: error.message,
                                            error,
                                        }),
                                    );
                                }
                            },
                        },
                    }),
                );
            },
            [dispatch, workbook, refreshSharedEntries, scope],
        );

        const onCopyEntry = React.useCallback(
            (entity: WorkbookEntry) => {
                dispatch(
                    openDialog({
                        id: DIALOG_COPY_ENTRIES_TO_WORKBOOK,
                        props: {
                            open: true,
                            initialCollectionId: workbook.collectionId,
                            onClose: () => dispatch(closeDialog()),
                            entryId: entity.entryId,
                        },
                    }),
                );
            },
            [dispatch, workbook.collectionId],
        );

        const onShowRelated = async (entity: WorkbookEntry) => {
            await entryDialoguesRef.current?.open({
                dialog: EntryDialogName.ShowRelatedEntities,
                dialogProps: {
                    entry: entity,
                },
            });
        };

        const onCopyId = (entity: WorkbookEntry) => {
            copyTextWithToast({
                successText: contextMenuI18n('toast_copy-id-success'),
                errorText: contextMenuI18n('toast_copy-error'),
                toastName: 'toast-menu-copy-id',
                copyText: entity.entryId,
            });
        };

        const {WorkbookEntriesTableTabs, WorkbookEntryExtended} =
            registry.common.components.getAll();

        return (
            <React.Fragment>
                <div className={b()}>
                    <div className={b('table')}>
                        {!DL.IS_MOBILE && (
                            <div className={b('header')} style={defaultRowStyle}>
                                <div className={b('header-cell', {title: true})}>
                                    {i18n('label_title')}
                                </div>
                                <div className={b('header-cell', {author: true})}>
                                    {i18n('label_author')}
                                </div>
                                <div className={b('header-cell', {date: true})}>
                                    {i18n('label_last-modified')}
                                </div>
                                {relationsColumns.map((column) => (
                                    <div
                                        key={column}
                                        className={b('header-cell', {relations: true})}
                                    >
                                        {i18n(RELATIONS_COLUMN_TITLE_KEYS[column])}
                                    </div>
                                ))}
                                <div className={b('header-cell', {controls: true})} />
                            </div>
                        )}
                        {scope &&
                            visibleChunks
                                .filter((chunk) => chunk.length > 0)
                                .map((chunk) => (
                                    <ChunkGroup
                                        key={chunk[0].key}
                                        workbook={workbook}
                                        chunk={chunk}
                                        relations={relations}
                                        relationsColumns={relationsColumns}
                                        onRenameEntry={onRenameEntry}
                                        onDeleteEntry={onDeleteEntry}
                                        onDuplicateEntry={onDuplicateEntry}
                                        onCopyEntry={onCopyEntry}
                                        onShowRelatedClick={onShowRelated}
                                        onCopyId={onCopyId}
                                    />
                                ))}
                    </div>
                </div>
                {scope && (
                    <WorkbookEntryExtended
                        sharedChunks={sharedChunks}
                        loadMoreSharedEntries={() => loadMoreSharedEntries?.(scope)}
                        retryLoadSharedEntries={() => retryLoadSharedEntries?.(scope)}
                        onDeleteSharedEntry={onDeleteSharedEntry}
                        onUpdateSharedEntryBindings={onUpdateSharedEntryBindings}
                        sharedError={sharedError}
                        sharedLoader={sharedLoader}
                        sharedToken={sharedToken}
                        workbook={workbook}
                    />
                )}
                <WorkbookEntriesTableTabs
                    workbook={workbook}
                    retryLoadEntries={retryLoadEntries}
                    loadMoreEntries={loadMoreEntries}
                    scope={scope}
                    mapTokens={mapTokens}
                    mapErrors={mapErrors}
                    mapLoaders={mapLoaders}
                    chunks={visibleChunks}
                    relations={relations}
                    sharedChunks={sharedChunks}
                    sharedToken={sharedToken}
                    sharedError={sharedError}
                    sharedLoader={sharedLoader}
                    retryLoadSharedEntries={retryLoadSharedEntries}
                    loadMoreSharedEntries={loadMoreSharedEntries}
                    availableScopes={availableScopes}
                    onRenameEntry={onRenameEntry}
                    onDeleteEntry={onDeleteEntry}
                    onDeleteSharedEntry={onDeleteSharedEntry}
                    onUpdateSharedEntryBindings={onUpdateSharedEntryBindings}
                    onDuplicateEntry={onDuplicateEntry}
                    onCopyEntry={onCopyEntry}
                    onShowRelated={onShowRelated}
                    onCopyId={onCopyId}
                />
                <EntryDialogues ref={entryDialoguesRef} />
            </React.Fragment>
        );
    },
);

WorkbookEntriesTable.displayName = 'WorkbookEntriesTable';

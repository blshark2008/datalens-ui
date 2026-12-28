import React from 'react';

export type EntryRelationItem = {
    entryId: string;
    title: string;
};

export type EntryRelations = {
    charts: EntryRelationItem[];
    dashboards: EntryRelationItem[];
    datasets: EntryRelationItem[];
};

export type EntryRelationsMap = Record<string, EntryRelations>;

export type RelationsFilters = {
    dashboardName: string;
    datasetName: string;
};

export const EMPTY_RELATIONS: EntryRelations = {
    charts: [],
    dashboards: [],
    datasets: [],
};

export const DEFAULT_RELATIONS_FILTERS: RelationsFilters = {
    dashboardName: '',
    datasetName: '',
};

export const getEntryRelations = (relations: EntryRelationsMap, entryId: string): EntryRelations =>
    relations[entryId] ?? EMPTY_RELATIONS;

export const formatRelationTitles = (list: EntryRelationItem[]): string =>
    list.map((item) => item.title).join('; ');

/**
 * Загружает связи объектов (чарты/дашборды/датасеты) для переданных entry id
 * через внутренний эндпоинт /api/internal/v1/entry-relations.
 */
export const useEntryRelations = (entryIds: string[]): EntryRelationsMap => {
    const [relations, setRelations] = React.useState<EntryRelationsMap>({});

    const idsKey = entryIds.join(',');

    React.useEffect(() => {
        if (!idsKey) {
            setRelations({});
            return undefined;
        }

        let cancelled = false;

        fetch(`/api/internal/v1/entry-relations?entryIds=${encodeURIComponent(idsKey)}`, {
            credentials: 'include',
        })
            .then((response) => (response.ok ? response.json() : {relations: {}}))
            .then((data) => {
                if (!cancelled) {
                    setRelations(data?.relations ?? {});
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setRelations({});
                }
            });

        return () => {
            cancelled = true;
        };
    }, [idsKey]);

    return relations;
};

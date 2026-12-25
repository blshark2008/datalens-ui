import React, {useCallback, useEffect, useMemo, useState} from 'react';

import {FileArrowUp} from '@gravity-ui/icons';
import {Button, Card, Select, Text, TextInput} from '@gravity-ui/uikit';

type TableName = 'planmp' | 'planvmpfb' | 'plane_other';

type ColumnType = 'text' | 'number';

type ColumnDef = {
    key: string;
    label: string;
    type: ColumnType;
};

type Row = {
    id?: number;
    prev_count?: number | null;
    [key: string]: any;
};

type Message = {
    type: 'success' | 'error';
    text: string;
};

type ConnectionOption = {
    entry_id: string;
    name: string;
};

const TABLE_CONFIG: Record<TableName, {label: string; columns: ColumnDef[]}> = {
    planmp: {
        label: 'План МП',
        columns: [
            {key: 'items_list_vmp', label: 'Позиция (items_list_vmp)', type: 'text'},
            {key: 'p_count', label: 'Количество', type: 'number'},
        ],
    },
    planvmpfb: {
        label: 'План МП ФБ',
        columns: [
            {key: 'group_vmp', label: 'Группа ВМП', type: 'number'},
            {key: 'type_vmp', label: 'Вид ВМП', type: 'text'},
            {key: 'list_vmp', label: 'Список', type: 'text'},
            {key: 'p_count', label: 'Количество', type: 'number'},
        ],
    },
    plane_other: {
        label: 'План остальные',
        columns: [
            {key: 'name', label: 'Наименование', type: 'text'},
            {key: 'type_plane', label: 'Тип плана', type: 'text'},
            {key: 'p_count', label: 'Количество', type: 'number'},
        ],
    },
};

const TABLE_ORDER: TableName[] = ['planmp', 'planvmpfb', 'plane_other'];

const KEY_FIELDS: Record<TableName, string[]> = {
    planmp: ['items_list_vmp'],
    planvmpfb: ['group_vmp', 'type_vmp', 'list_vmp'],
    plane_other: ['name', 'type_plane'],
};

const thStyle: React.CSSProperties = {
    textAlign: 'left',
    padding: '8px',
    borderBottom: '1px solid #e5e5e5',
    fontWeight: 600,
    whiteSpace: 'nowrap',
};

const tdStyle: React.CSSProperties = {
    padding: '6px 8px',
    borderBottom: '1px solid #f0f0f0',
    verticalAlign: 'middle',
};

function normalizeKeyPart(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }
    return String(value).trim();
}

function rowKey(table: TableName, row: Row): string {
    return KEY_FIELDS[table].map((key) => normalizeKeyPart(row[key])).join('\u0001');
}

async function api<T = any>(url: string, options?: RequestInit): Promise<T> {
    const resp = await fetch(url, options);
    let data: any = null;
    try {
        data = await resp.json();
    } catch {
        data = null;
    }
    if (!resp.ok) {
        const message =
            (data && (data.message || (Array.isArray(data.errors) && data.errors.join('; ')))) ||
            `Ошибка запроса (${resp.status})`;
        throw new Error(message);
    }
    return data as T;
}

const apiBase = (table: TableName) => `/api/internal/v1/data-loader/plans/${table}`;

const withConnection = (connectionId: string) =>
    connectionId ? `connectionId=${encodeURIComponent(connectionId)}` : '';

// Запоминаем выбранное подключение, чтобы подставлять его по умолчанию в следующий раз.
const CONNECTION_STORAGE_KEY = 'dl-plans-connection';

const readStoredConnection = (): string => {
    try {
        return window.localStorage.getItem(CONNECTION_STORAGE_KEY) || '';
    } catch {
        return '';
    }
};

const storeConnection = (connectionId: string) => {
    try {
        window.localStorage.setItem(CONNECTION_STORAGE_KEY, connectionId);
    } catch {
        // игнорируем недоступность localStorage
    }
};

export const PlansApp: React.FC = () => {
    const currentYear = new Date().getFullYear();

    const [table, setTable] = useState<TableName>('planmp');
    const [year, setYear] = useState<number>(currentYear);
    const [connectionId, setConnectionId] = useState<string>(() => readStoredConnection());
    const [connections, setConnections] = useState<ConnectionOption[]>([]);
    const [rows, setRows] = useState<Row[]>([]);
    const [prevRows, setPrevRows] = useState<Row[]>([]);
    const [nextYearHasData, setNextYearHasData] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<Message | null>(null);

    const config = TABLE_CONFIG[table];

    const yearOptions = useMemo(() => {
        const years: number[] = [];
        for (let y = currentYear - 2; y <= currentYear + 3; y += 1) {
            years.push(y);
        }
        if (!years.includes(year)) {
            years.push(year);
        }
        return years
            .sort((a, b) => a - b)
            .map((y) => ({value: String(y), content: String(y)}));
    }, [currentYear, year]);

    const connectionOptions = useMemo(
        () => connections.map((c) => ({value: c.entry_id, content: c.name})),
        [connections],
    );

    const prevKeyMap = useMemo(() => {
        const map = new Map<string, number | null>();
        prevRows.forEach((r) => map.set(rowKey(table, r), r.p_count));
        return map;
    }, [prevRows, table]);

    const applyResponse = useCallback((data: any) => {
        setRows(data.rows || []);
        setPrevRows(data.prev_rows || []);
        setNextYearHasData(Boolean(data.next_year_has_data));
    }, []);

    const load = useCallback(
        async (t: TableName, y: number, conn: string) => {
            setLoading(true);
            setMessage(null);
            try {
                const qs = [`year=${y}`];
                const connQs = withConnection(conn);
                if (connQs) {
                    qs.push(connQs);
                }
                const data = await api(`${apiBase(t)}?${qs.join('&')}`);
                applyResponse(data);
            } catch (e: any) {
                setRows([]);
                setPrevRows([]);
                setNextYearHasData(false);
                setMessage({type: 'error', text: e.message});
            } finally {
                setLoading(false);
            }
        },
        [applyResponse],
    );

    useEffect(() => {
        load(table, year, connectionId);
    }, [table, year, connectionId, load]);

    useEffect(() => {
        api<{connections: ConnectionOption[]}>('/api/v1/connections')
            .then((data) => setConnections(data.connections || []))
            .catch(() => undefined);
    }, []);

    // Единый серверный дефолт подключения (если пользователь ещё ничего не выбирал).
    useEffect(() => {
        api<{connectionId: string}>('/api/internal/v1/default-connection')
            .then((data) => {
                const def = data.connectionId || '';
                if (def) {
                    setConnectionId((prev) => prev || def);
                }
            })
            .catch(() => undefined);
    }, []);

    const updateCell = useCallback((index: number, field: string, value: string) => {
        setRows((prev) => prev.map((row, i) => (i === index ? {...row, [field]: value} : row)));
    }, []);

    const addRow = useCallback(() => {
        const empty: Row = {prev_count: null};
        config.columns.forEach((c) => {
            empty[c.key] = '';
        });
        setRows((prev) => [...prev, empty]);
    }, [config]);

    const removeRow = useCallback(
        async (index: number) => {
            const row = rows[index];
            if (row && row.id) {
                try {
                    const connQs = withConnection(connectionId);
                    const suffix = connQs ? `?${connQs}` : '';
                    await api(`${apiBase(table)}/${row.id}${suffix}`, {method: 'DELETE'});
                } catch (e: any) {
                    setMessage({type: 'error', text: e.message});
                    return;
                }
            }
            setRows((prev) => prev.filter((_, i) => i !== index));
        },
        [rows, table, connectionId],
    );

    const save = useCallback(async () => {
        setSaving(true);
        setMessage(null);
        try {
            const data = await api(apiBase(table), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({year, rows, connectionId: connectionId || undefined}),
            });
            applyResponse(data);
            setMessage({type: 'success', text: data.message || 'План сохранён'});
        } catch (e: any) {
            setMessage({type: 'error', text: e.message});
        } finally {
            setSaving(false);
        }
    }, [table, year, rows, connectionId, applyResponse]);

    const copyToNextYear = useCallback(async () => {
        setSaving(true);
        setMessage(null);
        try {
            const data = await api(`${apiBase(table)}/copy`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    from_year: year,
                    connectionId: connectionId || undefined,
                }),
            });
            setYear(data.to_year);
            setMessage({
                type: 'success',
                text: `${data.message} (${data.from_year} → ${data.to_year})`,
            });
        } catch (e: any) {
            setMessage({type: 'error', text: e.message});
        } finally {
            setSaving(false);
        }
    }, [table, year, connectionId]);

    const copyDisabled = loading || saving || nextYearHasData;

    return (
        <div style={{padding: '24px', maxWidth: '1100px', margin: '0 auto'}}>
            <Text variant="header-1">Установление планов</Text>
            <Text variant="body-2" color="secondary" style={{display: 'block', marginTop: '8px'}}>
                Заполнение планов по позициям с просмотром плана предыдущего года
            </Text>

            <div style={{display: 'flex', gap: '8px', marginTop: '16px', flexWrap: 'wrap'}}>
                {TABLE_ORDER.map((t) => (
                    <Button
                        key={t}
                        view={t === table ? 'action' : 'normal'}
                        onClick={() => setTable(t)}
                    >
                        {TABLE_CONFIG[t].label}
                    </Button>
                ))}
            </div>

            <Card style={{padding: '20px', marginTop: '16px'}}>
                <div
                    style={{
                        display: 'flex',
                        gap: '12px',
                        flexWrap: 'wrap',
                        alignItems: 'flex-end',
                        marginBottom: '16px',
                    }}
                >
                    <div style={{minWidth: '260px', flex: '1 1 260px'}}>
                        <Text variant="body-1" style={{display: 'block', marginBottom: '4px'}}>
                            Подключение
                        </Text>
                        <Select
                            value={connectionId ? [connectionId] : []}
                            placeholder={
                                connectionOptions.length
                                    ? 'Выберите подключение'
                                    : 'Подключения не найдены'
                            }
                            filterable
                            options={connectionOptions}
                            onUpdate={(val) => {
                                const next = val[0] || '';
                                setConnectionId(next);
                                storeConnection(next);
                            }}
                        />
                    </div>

                    <div style={{minWidth: '120px'}}>
                        <Text variant="body-1" style={{display: 'block', marginBottom: '4px'}}>
                            Год
                        </Text>
                        <Select
                            value={[String(year)]}
                            onUpdate={(val) => setYear(Number(val[0]))}
                            options={yearOptions}
                        />
                    </div>

                    <Button onClick={addRow}>Добавить строку</Button>

                    <Button view="action" onClick={save} loading={saving} disabled={loading}>
                        Сохранить
                    </Button>

                    <Button
                        onClick={copyToNextYear}
                        loading={saving}
                        disabled={copyDisabled}
                        title={
                            nextYearHasData
                                ? `На ${year + 1} год уже есть данные — копирование отключено`
                                : undefined
                        }
                    >
                        <FileArrowUp /> Перекопировать на {year + 1}
                    </Button>
                </div>

                {message && (
                    <div
                        style={{
                            marginBottom: '12px',
                            padding: '10px 12px',
                            borderRadius: '6px',
                            background: message.type === 'success' ? '#edf6ef' : '#fde7e9',
                        }}
                    >
                        <Text variant="body-2" style={{fontWeight: 600}}>
                            {message.type === 'success' ? '✓ ' : '✕ '}
                            {message.text}
                        </Text>
                    </div>
                )}

                {nextYearHasData && (
                    <div
                        style={{
                            marginBottom: '12px',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            background: '#fff8e1',
                        }}
                    >
                        <Text variant="body-2" color="secondary">
                            На {year + 1} год уже есть данные — кнопка перекопирования недоступна.
                        </Text>
                    </div>
                )}

                <div style={{overflowX: 'auto'}}>
                    <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '13px'}}>
                        <thead>
                            <tr>
                                {config.columns.map((c) => (
                                    <th key={c.key} style={thStyle}>
                                        {c.label}
                                    </th>
                                ))}
                                <th style={thStyle}>План {year - 1}</th>
                                <th style={thStyle} />
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, index) => (
                                <tr key={row.id ?? `new-${index}`}>
                                    {config.columns.map((c) => (
                                        <td key={c.key} style={tdStyle}>
                                            <TextInput
                                                value={
                                                    row[c.key] === null || row[c.key] === undefined
                                                        ? ''
                                                        : String(row[c.key])
                                                }
                                                type={c.type === 'number' ? 'number' : 'text'}
                                                onUpdate={(v) => updateCell(index, c.key, v)}
                                            />
                                        </td>
                                    ))}
                                    <td style={tdStyle}>
                                        <Text color="secondary">
                                            {prevKeyMap.get(rowKey(table, row)) ?? '—'}
                                        </Text>
                                    </td>
                                    <td style={tdStyle}>
                                        <Button view="flat" onClick={() => removeRow(index)}>
                                            Удалить
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                            {!loading && rows.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={config.columns.length + 2}
                                        style={{...tdStyle, textAlign: 'center', color: '#888'}}
                                    >
                                        Нет данных за {year} год. Добавьте позиции или
                                        перекопируйте с {year - 1}.
                                    </td>
                                </tr>
                            )}
                            {loading && (
                                <tr>
                                    <td
                                        colSpan={config.columns.length + 2}
                                        style={{...tdStyle, textAlign: 'center', color: '#888'}}
                                    >
                                        Загрузка…
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
};

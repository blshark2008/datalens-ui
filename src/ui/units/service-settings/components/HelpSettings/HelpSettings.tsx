import React, {useEffect, useState} from 'react';

import {Button, Flex, Text, TextArea, TextInput} from '@gravity-ui/uikit';
import block from 'bem-cn-lite';

import './HelpSettings.scss';

const b = block('service-settings-help');

export type HelpItem = {
    id: string;
    title: string;
    url?: string;
    content?: string;
};

const DEFAULT_HELP_ITEMS: HelpItem[] = [
    {
        id: 'github',
        title: 'GitHub',
        url: 'https://github.com/datalens-tech/datalens',
    },
    {
        id: 'about',
        title: 'О программе',
        url: 'https://datalens.ru/opensource',
    },
    {
        id: 'docs',
        title: 'Документация',
        url: 'https://datalens.ru/opensource/docs',
    },
];

const generateId = () => `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const HelpSettings: React.FC = () => {
    const [items, setItems] = useState<HelpItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const loadConfig = React.useCallback(async () => {
        try {
            const res = await fetch('/api/v1/app-settings/help-config');
            const data = res.ok ? await res.json() : {result: {items: []}};
            const loaded: HelpItem[] = Array.isArray(data?.result?.items) ? data.result.items : [];
            setItems(loaded.length ? loaded : DEFAULT_HELP_ITEMS);
        } catch (e) {
            setItems(DEFAULT_HELP_ITEMS);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadConfig();
    }, [loadConfig]);

    const handleAdd = () => {
        setItems((prev) => [
            ...prev,
            {id: generateId(), title: 'Новый пункт', url: '', content: ''},
        ]);
    };

    const handleRemove = (id: string) => {
        setItems((prev) => prev.filter((item) => item.id !== id));
    };

    const handleChange = (id: string, field: keyof HelpItem, value: string) => {
        setItems((prev) => prev.map((item) => (item.id === id ? {...item, [field]: value} : item)));
    };

    const handleMove = (index: number, direction: -1 | 1) => {
        setItems((prev) => {
            const next = [...prev];
            const target = index + direction;
            if (target < 0 || target >= next.length) {
                return prev;
            }
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
    };

    const handleSave = async () => {
        setSaving(true);
        setError(null);
        try {
            const response = await fetch('/api/v1/app-settings/help-config', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({items}),
            });
            if (response.ok) {
                setSaved(true);
                setTimeout(() => setSaved(false), 3000);
            } else {
                setError('Не удалось сохранить настройки');
            }
        } catch (e) {
            setError('Ошибка соединения с сервером');
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setItems(DEFAULT_HELP_ITEMS);
    };

    if (loading) {
        return (
            <div className={b()} style={{maxWidth: '720px', padding: '24px'}}>
                <Text variant="body-2">Загрузка…</Text>
            </div>
        );
    }

    return (
        <div className={b()} style={{maxWidth: '720px', padding: '24px'}}>
            <Text variant="subheader-2" style={{marginBottom: '8px'}}>
                Подменю раздела «Помощь»
            </Text>
            <Text
                variant="body-2"
                color="secondary"
                style={{marginBottom: '20px', display: 'block'}}
            >
                Настройте пункты, которые отображаются в меню «Помощь». Пункты с ссылкой открываются
                в новой вкладке, остальные показывают текст.
            </Text>

            <Flex direction="column" gap={4}>
                {items.map((item, index) => (
                    <div key={item.id} className={b('item')}>
                        <Flex direction="column" gap={2} className={b('item-fields')}>
                            <TextInput
                                value={item.title}
                                onUpdate={(value) => handleChange(item.id, 'title', value)}
                                placeholder="Название пункта"
                            />
                            <TextInput
                                value={item.url || ''}
                                onUpdate={(value) => handleChange(item.id, 'url', value)}
                                placeholder="Ссылка (https://…)"
                            />
                            <TextArea
                                value={item.content || ''}
                                onUpdate={(value) => handleChange(item.id, 'content', value)}
                                placeholder="Содержимое / описание (необязательно)"
                                minRows={3}
                                maxRows={12}
                            />
                        </Flex>
                        <Flex direction="column" gap={2} className={b('item-actions')}>
                            <Button
                                view="flat"
                                size="s"
                                disabled={index === 0}
                                onClick={() => handleMove(index, -1)}
                            >
                                ↑
                            </Button>
                            <Button
                                view="flat"
                                size="s"
                                disabled={index === items.length - 1}
                                onClick={() => handleMove(index, 1)}
                            >
                                ↓
                            </Button>
                            <Button
                                view="outlined-danger"
                                size="s"
                                onClick={() => handleRemove(item.id)}
                            >
                                Удалить
                            </Button>
                        </Flex>
                    </div>
                ))}
            </Flex>

            <Flex gap={3} style={{marginTop: '20px'}}>
                <Button view="normal" onClick={handleAdd}>
                    Добавить пункт
                </Button>
            </Flex>

            <div style={{display: 'flex', gap: '12px', alignItems: 'center', marginTop: '24px'}}>
                <Button view="action" onClick={handleSave} disabled={saving}>
                    {saving ? 'Сохранение...' : 'Сохранить'}
                </Button>
                <Button view="flat" onClick={handleReset}>
                    Сбросить к стандартному
                </Button>
                {saved && (
                    <Text variant="body-2" color="positive">
                        Сохранено для всех пользователей
                    </Text>
                )}
                {error && (
                    <Text variant="body-2" color="danger">
                        {error}
                    </Text>
                )}
            </div>
        </div>
    );
};

export default HelpSettings;

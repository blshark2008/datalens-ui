import React, {useCallback, useEffect, useState} from 'react';

import {Button, Switch, Text, TextArea, TextInput} from '@gravity-ui/uikit';
import block from 'bem-cn-lite';

const b = block('service-settings-ad');

type AdConfig = {
    enabled: boolean;
    url: string;
    bindDn: string;
    bindPasswordSet: boolean;
    searchBase: string;
    searchFilter: string;
    searchAttributes: string;
    tlsEnabled: boolean;
    caCert: string;
    loginAttribute: string;
    emailAttribute: string;
    firstNameAttribute: string;
    lastNameAttribute: string;
    idAttribute: string;
};

const EMPTY_CONFIG: AdConfig = {
    enabled: false,
    url: '',
    bindDn: '',
    bindPasswordSet: false,
    searchBase: '',
    searchFilter: '',
    searchAttributes: '',
    tlsEnabled: false,
    caCert: '',
    loginAttribute: '',
    emailAttribute: '',
    firstNameAttribute: '',
    lastNameAttribute: '',
    idAttribute: '',
};

const AD_CONFIG_URL = '/api/v1/app-settings/ad-config';

type FieldProps = {
    label: string;
    value: string;
    placeholder?: string;
    hint?: string;
    onChange: (value: string) => void;
};

const Field: React.FC<FieldProps> = ({label, value, placeholder, hint, onChange}) => (
    <div className={b('field')}>
        <Text variant="body-2" className={b('field-label')}>
            {label}
        </Text>
        <TextInput value={value} onUpdate={onChange} placeholder={placeholder} />
        {hint ? (
            <Text variant="caption-2" color="secondary" className={b('field-hint')}>
                {hint}
            </Text>
        ) : null}
    </div>
);

export const AdSettings: React.FC = () => {
    const [config, setConfig] = useState<AdConfig>(EMPTY_CONFIG);
    const [bindPassword, setBindPassword] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const loadConfig = useCallback(async () => {
        try {
            const res = await fetch(AD_CONFIG_URL);
            const data = (await res.json()) as {result?: Partial<AdConfig>};
            setConfig({...EMPTY_CONFIG, ...(data.result || {})});
            setBindPassword('');
        } catch (err) {
            // Оставляем значения по умолчанию, если настройки ещё не заданы.
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadConfig();
    }, [loadConfig]);

    const update = <K extends keyof AdConfig>(key: K, value: AdConfig[K]) => {
        setConfig((prev) => ({...prev, [key]: value}));
        setSaved(false);
    };

    const handleSave = async () => {
        setSaving(true);
        setError(null);
        try {
            const response = await fetch(AD_CONFIG_URL, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    enabled: config.enabled,
                    url: config.url,
                    bindDn: config.bindDn,
                    // Пустой пароль означает «оставить прежний».
                    bindPassword: bindPassword || undefined,
                    searchBase: config.searchBase,
                    searchFilter: config.searchFilter,
                    searchAttributes: config.searchAttributes,
                    tlsEnabled: config.tlsEnabled,
                    caCert: config.caCert,
                    loginAttribute: config.loginAttribute,
                    emailAttribute: config.emailAttribute,
                    firstNameAttribute: config.firstNameAttribute,
                    lastNameAttribute: config.lastNameAttribute,
                    idAttribute: config.idAttribute,
                }),
            });

            if (response.ok) {
                setSaved(true);
                setBindPassword('');
                await loadConfig();
                setTimeout(() => setSaved(false), 3000);
            } else {
                setError('Не удалось сохранить настройки');
            }
        } catch (err) {
            setError('Ошибка соединения с сервером');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className={b()} style={{padding: '24px'}}>
                <Text variant="body-2" color="secondary">
                    Загрузка настроек…
                </Text>
            </div>
        );
    }

    return (
        <div className={b()} style={{maxWidth: '560px', padding: '24px'}}>
            <Text variant="subheader-2" style={{marginBottom: '8px'}}>
                Авторизация через Active Directory (LDAP / LDAPS)
            </Text>
            <Text variant="body-2" color="secondary" style={{marginBottom: '20px'}}>
                Настройки хранятся на сервере и применяются без перезапуска сервисов. При включении
                пользователи смогут входить по учётным данным каталога AD.
            </Text>

            <div className={b('toggle')}>
                <Switch
                    checked={config.enabled}
                    onUpdate={(checked) => update('enabled', checked)}
                    content="Включить авторизацию через AD"
                />
            </div>

            <Field
                label="Адрес сервера"
                value={config.url}
                placeholder="ldaps://dc.example.org:636"
                hint="Для защищённого соединения используйте схему ldaps:// и порт 636."
                onChange={(value) => update('url', value)}
            />

            <Field
                label="DN сервисной учётной записи (bind DN)"
                value={config.bindDn}
                placeholder="cn=svc-datalens,ou=service,dc=example,dc=org"
                onChange={(value) => update('bindDn', value)}
            />

            <div className={b('field')}>
                <Text variant="body-2" className={b('field-label')}>
                    Пароль сервисной учётной записи
                </Text>
                <TextInput
                    type="password"
                    value={bindPassword}
                    onUpdate={(value) => {
                        setBindPassword(value);
                        setSaved(false);
                    }}
                    placeholder={
                        config.bindPasswordSet
                            ? 'Пароль задан. Введите новый, чтобы изменить.'
                            : 'Введите пароль'
                    }
                />
            </div>

            <Field
                label="База поиска (search base)"
                value={config.searchBase}
                placeholder="ou=users,dc=example,dc=org"
                onChange={(value) => update('searchBase', value)}
            />

            <Field
                label="Фильтр поиска (search filter)"
                value={config.searchFilter}
                placeholder="(sAMAccountName={{username}})"
                hint="Плейсхолдер {{username}} подставляется из введённого логина."
                onChange={(value) => update('searchFilter', value)}
            />

            <Field
                label="Запрашиваемые атрибуты (через запятую)"
                value={config.searchAttributes}
                placeholder="sAMAccountName,mail,givenName,sn,cn,memberOf"
                onChange={(value) => update('searchAttributes', value)}
            />

            <div className={b('toggle')}>
                <Switch
                    checked={config.tlsEnabled}
                    onUpdate={(checked) => update('tlsEnabled', checked)}
                    content="Проверять сертификат TLS (CA)"
                />
            </div>

            <div className={b('field')}>
                <Text variant="body-2" className={b('field-label')}>
                    Корневой сертификат CA (PEM)
                </Text>
                <TextArea
                    value={config.caCert}
                    onUpdate={(value) => update('caCert', value)}
                    minRows={3}
                    placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                />
                <Text variant="caption-2" color="secondary" className={b('field-hint')}>
                    Нужен, если сертификат сервера AD самоподписанный.
                </Text>
            </div>

            <Text variant="subheader-1" style={{margin: '8px 0'}}>
                Сопоставление атрибутов
            </Text>

            <Field
                label="Атрибут логина"
                value={config.loginAttribute}
                placeholder="sAMAccountName"
                onChange={(value) => update('loginAttribute', value)}
            />
            <Field
                label="Атрибут e-mail"
                value={config.emailAttribute}
                placeholder="mail"
                onChange={(value) => update('emailAttribute', value)}
            />
            <Field
                label="Атрибут имени"
                value={config.firstNameAttribute}
                placeholder="givenName"
                onChange={(value) => update('firstNameAttribute', value)}
            />
            <Field
                label="Атрибут фамилии"
                value={config.lastNameAttribute}
                placeholder="sn"
                onChange={(value) => update('lastNameAttribute', value)}
            />
            <Field
                label="Атрибут уникального идентификатора"
                value={config.idAttribute}
                placeholder="objectGUID (или dn)"
                onChange={(value) => update('idAttribute', value)}
            />

            <div className={b('actions')} style={{display: 'flex', gap: '12px', alignItems: 'center'}}>
                <Button view="action" onClick={handleSave} disabled={saving}>
                    {saving ? 'Сохранение…' : 'Сохранить'}
                </Button>
                {saved && (
                    <Text variant="body-2" color="positive">
                        Сохранено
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

export default AdSettings;

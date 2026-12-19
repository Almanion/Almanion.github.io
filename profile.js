(() => {
    'use strict';

    const byId = id => document.getElementById(id);
    const api = window.AlmanionAccount;
    const gate = byId('profileGate');
    const editor = byId('profileEditor');
    const form = byId('profileForm');
    const fields = byId('profileFields');
    const nickname = byId('profileNickname');
    const telegram = byId('profileTelegram');
    const monogram = byId('profileMonogram');
    const restoreIcon = byId('profileRestoreIcon');
    const art = window.AlmanionProfileCovers;
    const status = byId('profileStatus');
    const card = byId('profileCard');
    const compact = byId('profileShowPreview');
    const tabs = [...form.querySelectorAll('[role=tab]')];
    const tabList = form.querySelector('[role=tablist]');
    const defaults = {
        nickname: '', telegram: '', avatar: 'initial', avatarImage: '', color: 'iris',
        background: 'solid', cover: 'orbit', coverImage: '', monogram: '', rankVisible: false
    };
    const fieldLabels = {
        nickname: 'ник', telegram: 'Telegram', avatar: 'значок', avatarImage: 'фото аватара',
        color: 'цвет', background: 'фон', cover: 'обложка', coverImage: 'фото обложки',
        monogram: 'инициалы', rankVisible: 'видимость в рейтинге'
    };
    let session = null;
    let accountVersion = 0;
    let renderedCover = null;
    let activeTab = 'data';

    function warnBeforeLeave(event) {
        event.preventDefault();
        event.returnValue = '';
    }

    function showGate(message, label, action) {
        editor.hidden = true;
        gate.hidden = false;
        byId('profileGateMessage').textContent = message;
        const button = byId('profileGateAction');
        button.hidden = !label;
        button.textContent = label || '';
        button.onclick = action || null;
    }

    if (!api) {
        showGate('Не удалось подключиться к аккаунту.', 'Повторить', () => location.reload());
        return;
    }
    if (!art) {
        showGate('Не удалось загрузить оформление профиля.', 'Повторить', () => location.reload());
        return;
    }

    const groups = {
        avatar: [byId('profileIcons'), api.profile.icons],
        color: [byId('profileColors'), api.profile.colors],
        background: [byId('profileBackgrounds'), api.profile.backgrounds || { solid: 'Однотонный' }],
        cover: [byId('profileCovers'), art.entries]
    };
    const samples = [];
    const paintedMarks = new WeakMap();
    const coverArt = byId('profileCoverArt');
    const compactCover = byId('profileCompactCover');
    const largeAvatar = byId('profilePreviewAvatar');
    const smallAvatar = byId('profileCompactAvatar');
    const rankAvatar = byId('profileRankAvatar');
    const imageControls = Object.fromEntries([...form.querySelectorAll('[data-image-kind]')].map(group => {
        const kind = group.dataset.imageKind;
        const prefix = 'profile' + kind[0].toUpperCase() + kind.slice(1);
        const upload = byId(prefix + 'Upload');
        return [kind, {
            group, file: byId(prefix + 'File'), upload, remove: byId(prefix + 'Remove'),
            crop: byId(prefix + 'Crop'), restore: byId(prefix + 'Restore'),
            caption: upload.querySelector('span'),
            error: byId(prefix + 'ImageError'), initialLabel: upload.textContent.trim(), pickerVersion: null
        }];
    }));
    const imageUrl = (value, kind) => api.profile.imageUrl?.(value, kind) || '';
    if (typeof IntersectionObserver === 'function') {
        const coverVisibility = new IntersectionObserver(entries => {
            entries.forEach(entry => entry.target.toggleAttribute('data-cover-paused', !entry.isIntersecting));
        });
        coverVisibility.observe(coverArt);
        const previewVisibility = new IntersectionObserver(([entry]) => {
            form.toggleAttribute('data-preview-away', !entry.isIntersecting);
        });
        previewVisibility.observe(largeAvatar);
    }

    function selectTab(name, { focus = false, reveal = false } = {}) {
        activeTab = name;
        if (name === 'cover') {
            for (const sample of groups.cover[0].querySelectorAll('[data-cover]:empty')) {
                sample.innerHTML = art.markup(sample.dataset.cover);
            }
        }
        const selected = tabs.find(tab => tab.dataset.tab === name);
        for (const tab of tabs) {
            const active = tab === selected;
            tab.tabIndex = active ? 0 : -1;
            tab.setAttribute('aria-selected', String(active));
            byId(tab.getAttribute('aria-controls')).hidden = !active;
        }
        if (focus) selected.focus({ preventScroll: true });
        if (reveal) {
            const { top } = form.getBoundingClientRect();
            if (top < 0 || top > window.innerHeight * .5) form.scrollIntoView({ block: 'start' });
        }
    }

    tabList.addEventListener('keydown', event => {
        const index = tabs.indexOf(event.target);
        if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
        const targets = {
            ArrowLeft: (index + tabs.length - 1) % tabs.length,
            ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1
        };
        if (!Object.hasOwn(targets, event.key)) return;
        event.preventDefault();
        selectTab(tabs[targets[event.key]].dataset.tab, { focus: true, reveal: true });
    });
    for (const tab of tabs) {
        tab.addEventListener('click', () => selectTab(tab.dataset.tab, { reveal: true }));
    }
    for (const button of card.querySelectorAll('[data-edit]')) {
        button.addEventListener('click', () => selectTab(button.dataset.edit, { focus: true, reveal: true }));
    }

    function normalizeTelegram(value) {
        const text = value.trim();
        if (!text) return '';
        const direct = text.match(/^(?:https?:\/\/)?t\.me\/([^/?#]+)\/?$/i);
        const subdomain = text.match(/^(?:https?:\/\/)?([a-z0-9_]+)\.t\.me\/?$/i);
        const handle = direct?.[1] || subdomain?.[1] || text.replace(/^@/, '');
        return /^[a-z][a-z0-9_]{0,30}[a-z0-9]$/i.test(handle) ? handle : null;
    }

    function readProfile(record) {
        const identity = record?.identity || {};
        return {
            nickname: typeof identity.nickname === 'string' ? identity.nickname : '',
            telegram: typeof record?.telegram === 'string' ? record.telegram : '',
            avatar: api.profile.hasIcon(identity.avatar) ? identity.avatar : defaults.avatar,
            avatarImage: imageUrl(identity.avatarImage, 'avatar') ? identity.avatarImage : '',
            color: Object.hasOwn(api.profile.colors, identity.color) ? identity.color : defaults.color,
            background: Object.hasOwn(groups.background[1], identity.background) ? identity.background : defaults.background,
            cover: Object.hasOwn(art.entries, record?.cover) ? record.cover : defaults.cover,
            coverImage: imageUrl(record?.coverImage, 'cover') ? record.coverImage : '',
            monogram: identity.monogram || '', rankVisible: record?.rankVisible === true
        };
    }

    function buildOptions(container, group, entries) {
        for (const [value, description] of Object.entries(entries)) {
            const name = group === 'avatar' ? description[0] : description;
            const label = document.createElement('label');
            label.className = 'profile-choice';
            label.title = name;
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = group;
            input.value = value;
            input.setAttribute('aria-label', name);
            const face = document.createElement('span');
            face.className = 'profile-choice-face';
            face.setAttribute('aria-hidden', 'true');
            const sample = document.createElement('span');
            sample.className = 'profile-choice-sample';
            face.append(sample);
            if (group === 'color') {
                sample.classList.add('profile-choice-swatch');
                sample.dataset.profileColor = value;
            } else if (group === 'cover') {
                sample.classList.add('profile-cover-sample');
                sample.dataset.cover = value;
            } else {
                samples.push({ sample, group, value });
            }
            const caption = document.createElement('span');
            caption.className = 'profile-choice-name';
            caption.textContent = name;
            face.append(caption);
            label.append(input, face);
            container.append(label);
        }
    }

    for (const [group, [container, entries]] of Object.entries(groups)) buildOptions(container, group, entries);

    function paintMark(container, value, name) {
        const markup = api.profile.avatarMarkup(value, name);
        if (paintedMarks.get(container) === markup && container.firstChild) return;
        container.innerHTML = markup;
        paintedMarks.set(container, markup);
    }

    function paintCover(draft) {
        if (renderedCover?.preset === draft.cover && renderedCover.image === draft.coverImage) return;
        renderedCover = { preset: draft.cover, image: draft.coverImage };
        card.dataset.cover = compact.dataset.cover = draft.cover;
        const source = imageUrl(draft.coverImage, 'cover');
        card.toggleAttribute('data-custom-cover', !!source);
        for (const container of [coverArt, compactCover]) {
            if (!source) {
                container.innerHTML = art.markup(draft.cover);
                continue;
            }
            const photo = document.createElement('img');
            photo.className = 'profile-cover-photo';
            photo.alt = '';
            photo.decoding = 'async';
            photo.src = source;
            container.replaceChildren(photo);
        }
    }

    function paintPreview(draft, name) {
        for (const target of [card, compact, byId('profileCovers')]) target.dataset.profileColor = draft.color;
        paintCover(draft);
        paintMark(largeAvatar, draft, name);
        paintMark(smallAvatar, draft, name);
        byId('profilePreviewName').textContent = name;
        const publicName = draft.rankVisible ? draft.nickname.trim() : '';
        const rankName = publicName || api.profile.rankAlias(session.account.uid);
        if (byId('profileRankName').textContent !== rankName) byId('profileRankName').textContent = rankName;
        paintMark(rankAvatar, draft.rankVisible ? draft : null, publicName || 'И');
        for (const { sample, group, value } of samples) {
            const appearance = { ...draft, [group]: value, avatarImage: '' };
            paintMark(sample, appearance, name);
        }
    }

    function fieldError(field, message) {
        const input = form.elements.namedItem(field);
        const error = byId(field + 'Error');
        error.textContent = message;
        error.hidden = !message;
        if (message) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
    }

    function normalized(field, value) {
        if (field === 'nickname') return value.trim();
        if (field === 'telegram') return normalizeTelegram(value);
        if (field === 'monogram') return value.trim().toUpperCase();
        return value;
    }

    function validateField(field) {
        const value = normalized(field, session.draft[field]);
        let message = '';
        if (field === 'telegram' && value === null) message = 'Введите @username или ссылку на профиль Telegram.';
        if (field === 'monogram' && value && !/^[А-ЯЁA-Z0-9]{1,2}$/.test(value)) message = 'Введите одну или две русские или латинские буквы либо цифры.';
        if (field === 'nickname' && (value.length > 32 || /[<>\x00-\x1f\x7f]/.test(value))) {
            message = 'Ник может содержать до 32 символов. Уберите угловые скобки и управляющие знаки.';
        }
        fieldError(field, message);
        return !message;
    }

    function editField(field, value) {
        session.draft[field] = value;
        if (normalized(field, value) === session.stored[field]) {
            session.changed.delete(field);
            session.conflicts.delete(field);
        } else session.changed.add(field);
        session.message = '';
        session.failed = false;
    }

    function clearInvalidInitials() {
        const { draft, stored } = session;
        if (draft.avatar === 'initial' && !draft.avatarImage) return;
        if (!validateField('monogram')) {
            editField('monogram', stored.monogram);
            fieldError('monogram', '');
        }
    }

    function imageError(kind, message) {
        const error = imageControls[kind].error;
        error.textContent = message;
        error.hidden = !message;
    }

    function showImageControls(draft) {
        for (const [kind, control] of Object.entries(imageControls)) {
            const custom = !!draft[kind + 'Image'];
            control.group.toggleAttribute('data-custom', custom);
            control.caption.textContent = custom ? 'Заменить' : control.initialLabel;
            if (custom) control.upload.setAttribute('aria-label', kind === 'avatar' ? 'Заменить фото аватара' : 'Заменить фото обложки');
            else control.upload.removeAttribute('aria-label');
            control.remove.hidden = !custom;
            control.crop.hidden = !custom;
            control.restore.hidden = custom || !session?.photos[kind]?.value;
        }
    }

    function displayForm() {
        const { account, draft, changed, saving, connected, message } = session;
        if (changed.size) window.addEventListener('beforeunload', warnBeforeLeave);
        else window.removeEventListener('beforeunload', warnBeforeLeave);
        if (nickname.value !== draft.nickname) nickname.value = draft.nickname;
        if (telegram.value !== draft.telegram) telegram.value = draft.telegram;
        if (monogram.value !== draft.monogram) monogram.value = draft.monogram;
        nickname.placeholder = account.displayName || account.email?.split('@')[0] || 'Ваш ник';
        for (const [group, [container]] of Object.entries(groups)) {
            const retiredIcon = group === 'avatar' && !Object.hasOwn(api.profile.icons, draft.avatar);
            if (draft[group + 'Image'] || retiredIcon) {
                for (const option of container.querySelectorAll('input:checked')) option.checked = false;
                continue;
            }
            const options = form.elements.namedItem(group);
            if (options instanceof HTMLInputElement) options.checked = options.value === draft[group];
            else options.value = draft[group];
        }
        byId('rankVisible').checked = draft.rankVisible;
        byId('profileMonogramField').hidden = draft.avatar !== 'initial' || !!draft.avatarImage;
        byId('profilePalette').hidden = byId('profileTextures').hidden = !!draft.avatarImage;
        byId('profilePhotoPrivacy').hidden = !(draft.rankVisible && draft.avatarImage);
        byId('profileNickCount').textContent = draft.nickname.length + ' / ' + nickname.maxLength;
        const name = draft.nickname.trim() || nickname.placeholder;
        const handle = normalizeTelegram(draft.telegram);
        paintPreview(draft, name);
        showImageControls(draft);
        byId('profileRankHint').textContent = draft.rankVisible && !draft.nickname.trim()
            ? 'Без ника видны аватар и игровой псевдоним'
            : 'Показывать ник и аватар';
        monogram.placeholder = (Array.from(name)[0] || 'А').toLocaleUpperCase('ru');
        byId('profileEmail').textContent = account.email || '';
        const contact = byId('profilePreviewTelegram');
        contact.hidden = !handle;
        contact.textContent = handle ? '@' + handle + ' ↗' : '';
        if (handle) contact.href = 'https://t.me/' + handle;
        else contact.removeAttribute('href');
        byId('profileColorName').textContent = api.profile.colors[draft.color];
        byId('profileBackgroundName').textContent = groups.background[1][draft.background];
        byId('profileIconName').textContent = draft.avatarImage ? 'Своё фото' : api.profile.iconName(draft.avatar);
        const savedIcon = session.stored.avatar;
        // An older icon can be kept even though it no longer has a radio button.
        restoreIcon.hidden = Object.hasOwn(api.profile.icons, savedIcon) || savedIcon === draft.avatar || !!draft.avatarImage;
        if (!restoreIcon.hidden) restoreIcon.textContent = 'Вернуть «' + api.profile.iconName(savedIcon) + '»';
        fields.disabled = saving;
        form.setAttribute('aria-busy', String(saving));
        form.toggleAttribute('data-dirty', changed.size > 0);
        byId('profileConflict').hidden = !session.conflicts.size;
        if (session.conflicts.size) {
            const names = [...session.conflicts].map(key => fieldLabels[key]);
            const incoming = session.conflicts.has('nickname') && session.stored.nickname;
            byId('profileConflictText').textContent = incoming && names.length === 1
                ? 'В другом окне ник изменён на «' + incoming + '». Какую версию оставить?'
                : 'В другом окне изменены те же настройки (' + names.join(', ') + '). Какую версию оставить?';
        }
        byId('profileSave').disabled = saving || !changed.size || !connected || !!session.conflicts.size;
        byId('profileSave').textContent = saving ? 'Сохраняем…' : 'Сохранить';
        byId('profileReset').hidden = !changed.size || saving;
        compact.hidden = !changed.size;
        status.dataset.state = session.failed || !connected ? 'error' : message ? 'success' : '';
        const feedback = message || (changed.size && !saving ? 'Есть изменения' : '');
        const text = !connected ? (saving ? 'Ждём соединения для сохранения…' : 'Нет связи. Сохранить можно после подключения.') : feedback;
        if (status.textContent !== text) status.textContent = text;
    }

    function setAccount(account) {
        const usable = account && !account.isAnonymous ? account : null;
        if (usable && session?.account.uid === usable.uid) {
            session.account = usable;
            if (session.loaded) displayForm();
            return;
        }
        accountVersion++;
        if (session) {
            session.ref.off('value', session.onRecord);
            session.connection.off('value', session.onConnection);
        }
        session = null;
        window.AlmanionProfileCrop?.close?.();
        window.removeEventListener('beforeunload', warnBeforeLeave);
        form.reset();
        selectTab('data');
        fields.disabled = true;
        for (const field of ['nickname', 'telegram', 'monogram']) fieldError(field, '');
        for (const id of ['profilePreviewName', 'profileRankName', 'profileEmail', 'profilePreviewTelegram',
            'profileStatus', 'profileConflictText', 'profileIconName', 'profileNickCount']) byId(id).replaceChildren();
        form.removeAttribute('data-dirty');
        form.removeAttribute('aria-busy');
        byId('profileConflict').hidden = true;
        restoreIcon.hidden = true;
        restoreIcon.textContent = '';
        for (const avatar of [largeAvatar, smallAvatar, rankAvatar]) {
            avatar.replaceChildren();
            paintedMarks.delete(avatar);
        }
        renderedCover = null;
        coverArt.replaceChildren();
        compactCover.replaceChildren();
        card.removeAttribute('data-custom-cover');
        for (const { sample } of samples) {
            sample.replaceChildren();
            paintedMarks.delete(sample);
        }
        showImageControls(defaults);
        for (const kind of Object.keys(imageControls)) imageError(kind, '');
        byId('profilePreviewTelegram').removeAttribute('href');
        byId('profilePreviewTelegram').hidden = true;
        nickname.placeholder = '';
        monogram.placeholder = '';
        if (!usable) {
            showGate('Войдите, чтобы открыть свой профиль.', 'Войти', api.openLogin);
            return;
        }
        showGate('Загружаем профиль…');
        const current = {
            account: usable, ref: api.database.ref('accountProfiles/' + usable.uid),
            connection: api.database.ref('.info/connected'), connected: false, loaded: false,
            draft: { ...defaults }, stored: { ...defaults }, changed: new Set(), conflicts: new Set(),
            photos: {}, saving: false, message: '', failed: false
        };
        session = current;
        current.onConnection = snap => {
            if (session !== current) return;
            current.connected = snap.val() === true;
            if (current.loaded) displayForm();
            else if (!current.connected) showGate('Подключаемся к профилю…', 'Повторить', listen);
        };
        current.onRecord = snap => {
            if (session !== current) return;
            const previous = current.stored;
            current.stored = readProfile(snap.val());
            for (const key of Object.keys(defaults)) {
                const next = current.stored[key];
                if (!current.changed.has(key)) {
                    current.draft[key] = next;
                } else if (!current.saving && next !== previous[key]) {
                    // A local Firebase write also fires 'value' before the server replies.
                    // Resolve only independent updates here. An unconfirmed write can roll back.
                    if (normalized(key, current.draft[key]) === next) {
                        current.changed.delete(key);
                        current.conflicts.delete(key);
                    } else {
                        current.conflicts.add(key);
                    }
                }
            }
            for (const kind of Object.keys(imageControls)) {
                const key = kind + 'Image';
                if (!current.changed.has(key) && current.stored[key] !== previous[key]) delete current.photos[kind];
            }
            const firstLoad = !current.loaded;
            current.loaded = true;
            clearInvalidInitials();
            gate.hidden = true;
            editor.hidden = false;
            displayForm();
            if (firstLoad && location.hash === '#email') byId('email').scrollIntoView({ block: 'nearest' });
        };
        function listen() {
            if (session !== current) return;
            // Retry the same subscription so unsaved edits can be merged on reconnect.
            current.ref.off('value', current.onRecord);
            if (current.connected) showGate('Загружаем профиль…');
            else showGate('Подключаемся к профилю…', 'Повторить', listen);
            current.ref.on('value', current.onRecord, () => {
                if (session !== current) return;
                current.loaded = false;
                showGate('Не удалось загрузить профиль.', 'Повторить', listen);
            });
        }
        current.connection.on('value', current.onConnection);
        listen();
    }

    form.addEventListener('input', event => {
        const field = event.target.name;
        if (!session?.loaded || session.saving || !Object.hasOwn(defaults, field)) return;
        const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
        editField(field, value);
        if (Object.hasOwn(imageControls, field)) removePhoto(field);
        if (field === 'avatar') clearInvalidInitials();
        if (event.target.hasAttribute('aria-invalid')) validateField(field);
        displayForm();
        if (field === 'rankVisible') form.querySelector('.profile-rank-preview').scrollIntoView({ block: 'nearest' });
    });

    restoreIcon.addEventListener('click', () => {
        if (!session?.loaded || session.saving || restoreIcon.hidden) return;
        editField('avatar', session.stored.avatar);
        clearInvalidInitials();
        displayForm();
        byId('profileAvatarTab').focus({ preventScroll: true });
    });

    // Retain a selected file only in the current draft. The database receives the
    // cropped JPEG, never the source file. Switching presets is reversible until save.
    function removePhoto(kind) {
        const key = kind + 'Image';
        const value = session.draft[key];
        if (value) {
            session.photos[kind] ??= { value };
            editField(key, '');
        }
        imageError(kind, '');
    }

    function savedPhotoFile(value) {
        const bytes = Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
        return new File([bytes], 'profile.jpg', { type: 'image/jpeg' });
    }

    async function cropPhoto(kind, file, trigger, savedValue) {
        const current = session;
        if (!current?.loaded || current.saving || current.editingImage) return;
        const crop = window.AlmanionProfileCrop;
        if (!crop) {
            imageError(kind, 'Не удалось открыть кадрирование. Обновите страницу и попробуйте ещё раз.');
            return;
        }
        current.editingImage = true;
        imageError(kind, '');
        try {
            const key = kind + 'Image';
            const original = current.stored[key];
            const encoded = await crop.open({ file, kind, trigger, savedValue });
            if (!encoded || current !== session || !current.loaded) return;
            if (!imageUrl(encoded, kind)) {
                imageError(kind, 'Не удалось подготовить фотографию. Выберите другой файл.');
                return;
            }
            current.photos[kind] = { file, value: encoded, savedValue };
            editField(key, encoded);
            if (original !== current.stored[key] && current.changed.has(key)) current.conflicts.add(key);
            if (kind === 'avatar') clearInvalidInitials();
            displayForm();
        } catch (error) {
            if (current === session) imageError(kind, error?.message || 'Не удалось подготовить фотографию.');
        } finally {
            current.editingImage = false;
        }
    }

    for (const [kind, control] of Object.entries(imageControls)) {
        const key = kind + 'Image';
        control.upload.addEventListener('click', () => {
            if (!session?.loaded || session.saving || session.editingImage) return;
            control.pickerVersion = accountVersion;
            imageError(kind, '');
            control.file.click();
        });
        control.file.addEventListener('cancel', () => { control.pickerVersion = null; });
        control.file.addEventListener('change', () => {
            const pickedFor = control.pickerVersion;
            control.pickerVersion = null;
            const file = control.file.files[0];
            control.file.value = '';
            if (!file || (pickedFor !== null && pickedFor !== accountVersion)) return;
            cropPhoto(kind, file, control.upload);
        });
        control.crop.addEventListener('click', () => {
            if (!session?.draft[key]) return;
            const previous = session.photos[kind];
            const file = previous?.file || savedPhotoFile(session.draft[key]);
            cropPhoto(kind, file, control.crop, previous?.file ? previous.savedValue : session.draft[key]);
        });
        control.remove.addEventListener('click', () => {
            if (!session?.loaded || session.saving) return;
            removePhoto(kind);
            displayForm();
            control.upload.focus({ preventScroll: true });
        });
        control.restore.addEventListener('click', () => {
            if (!session?.loaded || session.saving || !session.photos[kind]?.value) return;
            editField(key, session.photos[kind].value);
            imageError(kind, '');
            if (kind === 'avatar') clearInvalidInitials();
            displayForm();
            control.crop.focus({ preventScroll: true });
        });
    }

    for (const input of [nickname, telegram, monogram]) {
        input.addEventListener('blur', () => { if (session?.loaded && session.changed.has(input.name)) validateField(input.name); });
    }

    function resolveConflicts(keepDraft) {
        if (!session?.loaded || session.saving) return;
        if (!keepDraft) {
            for (const key of session.conflicts) {
                session.draft[key] = session.stored[key];
                session.changed.delete(key);
                if (['nickname', 'telegram', 'monogram'].includes(key)) fieldError(key, '');
                if (key.endsWith('Image')) delete session.photos[key.slice(0, -5)];
            }
        }
        session.conflicts.clear();
        clearInvalidInitials();
        displayForm();
        selectTab(activeTab, { focus: true, reveal: true });
    }

    byId('profileUseRemote').addEventListener('click', () => resolveConflicts(false));
    byId('profileKeepDraft').addEventListener('click', () => resolveConflicts(true));

    byId('profileReset').addEventListener('click', () => {
        if (!session?.loaded || session.saving) return;
        session.draft = { ...session.stored };
        session.changed.clear();
        session.conflicts.clear();
        session.photos = {};
        session.message = '';
        session.failed = false;
        for (const field of ['nickname', 'telegram', 'monogram']) fieldError(field, '');
        for (const kind of Object.keys(imageControls)) imageError(kind, '');
        displayForm();
        selectTab(activeTab, { focus: true });
    });

    byId('profileShowPreview').addEventListener('click', () => {
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: 'start' });
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const current = session;
        if (!current?.loaded || current.saving || current.editingImage || !current.connected ||
            !current.changed.size || current.conflicts.size) return;
        const invalid = ['nickname', 'telegram', 'monogram'].filter(key => !validateField(key));
        if (invalid.length) {
            selectTab(invalid[0] === 'monogram' ? 'avatar' : 'data');
            displayForm();
            const input = form.elements.namedItem(invalid[0]);
            input.focus({ preventScroll: true });
            input.scrollIntoView({ block: 'center' });
            return;
        }
        const patch = {};
        for (const key of current.changed) {
            const value = normalized(key, current.draft[key]);
            const path = ['telegram', 'cover', 'coverImage', 'rankVisible'].includes(key) ? key : 'identity/' + key;
            patch[path] = value === defaults[key] ? null : value;
        }
        current.saving = true;
        current.failed = false;
        current.message = '';
        displayForm();
        try {
            await current.ref.update(patch);
            if (session !== current) return;
            current.changed.clear();
            current.photos = {};
            current.draft = { ...current.stored };
            current.message = 'Изменения сохранены';
        } catch (_) {
            if (session !== current) return;
            current.failed = true;
            current.message = 'Не удалось сохранить. Попробуйте ещё раз.';
        } finally {
            if (session === current) { current.saving = false; displayForm(); }
        }
    });

    window.addEventListener('almanion-before-sign-out', event => {
        if (session?.saving) {
            event.detail.message = 'Дождитесь сохранения профиля.';
            event.preventDefault();
        } else if (session?.changed.size && !window.confirm('Выйти без сохранения изменений профиля?')) {
            event.preventDefault();
        }
    });
    window.addEventListener('almanion-account-ready', event => setAccount(event.detail.user));
    if (api.isReady()) setAccount(api.getUser());
})();

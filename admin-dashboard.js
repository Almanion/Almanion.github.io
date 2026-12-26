(function () {
    'use strict';

    const ANALYTICS_DAYS = 14;
    let analyticsLoading = false;
    let accountDirectoryLoading = false;
    let accountDirectory = {};
    let adminRoles = {};
    let rolesLoaded = false;
    let contestShareGeneration = 0;
    let contestShareBusy = false;
    let dashboardGeneration = 0;
    const viewScroll = new Map();
    let activeView = 'overview';
    let forecasts = null;
    let forecastOwner = false;
    let reviews = null;
    let reviewOwner = false;

    function byId(id) { return document.getElementById(id); }

    function selectView(name, options = {}) {
        if (!byId('view-' + name) || (name === 'forecasts' && !forecastOwner) || (name === 'reviews' && !reviewOwner)) name = 'overview';
        viewScroll.set(activeView, window.scrollY);
        activeView = name;
        document.querySelectorAll('.admin-view').forEach(panel => {
            panel.hidden = panel.id !== 'view-' + name;
        });
        document.querySelectorAll('[role="tab"][data-admin-view]').forEach(tab => {
            const selected = tab.dataset.adminView === name;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        });
        if (options.history && location.hash !== '#' + name) history.pushState(null, '', '#' + name);
        if (options.scroll) window.scrollTo({ top: viewScroll.get(name) || 0, behavior: 'instant' });
        if (options.focus) byId('view-' + name).querySelector('h1').focus({ preventScroll: true });
        reviews?.setVisible(name === 'reviews');
        refreshVisibleStats();
        if (name === 'forecasts') {
            forecasts ??= window.createAdminForecasts({
                database: db, currentUser: () => auth.currentUser,
                accountName: uid => accountDirectory[uid]?.displayName || accountDirectory[uid]?.email
            });
            forecasts.start();
        } else if (forecasts) {
            forecasts.stop();
        }
    }

    function initNavigation() {
        const tablist = document.querySelector('.admin-nav-tabs');
        const mobile = matchMedia('(max-width: 760px)');
        const orientation = () => tablist.setAttribute('aria-orientation', mobile.matches ? 'horizontal' : 'vertical');
        orientation();
        mobile.addEventListener('change', orientation);
        byId('adminDate').textContent = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
        selectView(location.hash.slice(1));
        window.addEventListener('hashchange', () => selectView(location.hash.slice(1), { scroll: true }));
        document.addEventListener('click', event => {
            const button = event.target.closest('[data-admin-view]');
            if (!button) return;
            event.preventDefault();
            selectView(button.dataset.adminView, { history: true, scroll: true, focus: button.getAttribute('role') !== 'tab' });
        });
        tablist.addEventListener('keydown', event => {
            const tabs = [...tablist.querySelectorAll('[role="tab"][data-admin-view]:not([hidden])')];
            const index = tabs.indexOf(event.target);
            if (index < 0) return;
            let next;
            if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % tabs.length;
            else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index + tabs.length - 1) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            else return;
            event.preventDefault();
            tabs[next].focus();
            selectView(tabs[next].dataset.adminView, { history: true, scroll: true });
        });
    }

    function setButtonPending(button, pending, pendingLabel) {
        if (!button) return;
        if (pending) {
            if (!button.dataset.idleMarkup) button.dataset.idleMarkup = button.innerHTML;
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
            button.textContent = pendingLabel || 'Загрузка…';
            return;
        }
        button.disabled = false;
        button.removeAttribute('aria-busy');
        if (button.dataset.idleMarkup) {
            button.innerHTML = button.dataset.idleMarkup;
            delete button.dataset.idleMarkup;
        }
    }

    function showAdminToast(message, isError) {
        if (window.AdminUI && typeof window.AdminUI.notify === 'function') {
            window.AdminUI.notify(message, { tone: isError ? 'error' : 'success' });
            return;
        }
        let stack = byId('adminToastStack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'adminToastStack';
            stack.className = 'admin-toast-stack';
            stack.setAttribute('aria-live', 'polite');
            document.body.appendChild(stack);
        }
        const toast = document.createElement('div');
        toast.className = 'admin-toast' + (isError ? ' is-error' : '');
        toast.textContent = message;
        stack.appendChild(toast);
        window.setTimeout(function () { toast.remove(); }, 4200);
    }

    // Keep only account-day counts for the six completed days. Refreshing
    // today's totals should not download or retain last week's page records.
    let weekBase = null;
    function renderOverview(sessions, end, refreshWeek) {
        const raw = { analyticsSessions: sessions };
        if (refreshWeek) {
            AdminStatistics.summarize(raw, end - 6, end - 1, accounts => {
                weekBase = { day: end, accounts, returning: [...accounts.values()].filter(days => days > 1).length };
            });
        }
        let total = weekBase.accounts.size;
        let returning = weekBase.returning;
        const today = AdminStatistics.summarize(raw, end, end, accounts => {
            for (const id of accounts.keys()) {
                const prior = weekBase.accounts.get(id);
                if (!prior) total++;
                if (prior === 1) returning++;
            }
        }).metrics;
        byId('pagesCount').textContent = String(today.views);
        byId('avgDuration').textContent = AdminReports.duration(today.duration);
        byId('returningRate').textContent = total ? Math.round(returning * 100 / total) + '%' : '—';
    }

    // Existing site administrators keep their 14-day traffic report. They
    // never request the owner-only event tree or receive its cached results.
    function renderLegacyReport(result) {
        const model = AdminStatistics;
        renderTrend(result.days);
        renderBreakdown('deviceBreakdown', result.devices, model.DEVICES);
        renderBreakdown('trafficSources', result.sources, model.SOURCES);
        renderBreakdown('identityBreakdown', result.identities, model.IDENTITIES);
        renderBreakdown('browserContextBreakdown', result.contexts, model.CONTEXTS);
        const pages = Object.fromEntries(result.pages.map(row => [model.PAGES[row.key], row.views]));
        renderTopPages(pages);
        const lines = byId('webVitalsSummary');
        lines.replaceChildren();
        const fields = { ...model.VITALS, failedResources: 'Ошибки ресурсов' };
        for (const [key, label] of Object.entries(fields)) {
            const row = document.createElement('div');
            row.className = 'usage-breakdown-row';
            const name = document.createElement('span');
            name.textContent = label;
            const value = document.createElement('strong');
            value.textContent = result.metrics[key] ?? '—';
            row.append(name, value);
            lines.appendChild(row);
        }
    }

    function renderTrend(days) {
        const root = byId('usageTrend');
        if (!root) return;
        root.replaceChildren();
        const maxViews = Math.max(1, ...days.map(function (day) { return day.views; }));
        days.forEach(function (day) {
            const column = document.createElement('div');
            column.className = 'usage-trend-day';
            column.title = day.key + ': ' + day.views;

            const wrap = document.createElement('div');
            wrap.className = 'usage-trend-bar-wrap';
            const bar = document.createElement('div');
            bar.className = 'usage-trend-bar';
            bar.style.height = Math.max(3, Math.round(day.views / maxViews * 100)) + '%';
            wrap.appendChild(bar);

            const value = document.createElement('span');
            value.className = 'usage-trend-value';
            value.textContent = String(day.views);
            const label = document.createElement('span');
            label.className = 'usage-trend-label';
            label.textContent = day.key.slice(-2);
            column.append(wrap, value, label);
            root.appendChild(column);
        });
    }

    function renderBreakdown(rootId, entries, labels) {
        const root = byId(rootId);
        if (!root) return;
        root.replaceChildren();
        const list = document.createElement('div');
        list.className = 'usage-breakdown-list';
        const sorted = Object.entries(entries).sort(function (a, b) { return b[1] - a[1]; });
        const total = sorted.reduce(function (sum, item) { return sum + item[1]; }, 0);
        if (!total) {
            const empty = document.createElement('div');
            empty.className = 'no-data';
            empty.textContent = 'Данных пока нет';
            root.appendChild(empty);
            return;
        }
        sorted.slice(0, 7).forEach(function (item) {
            const row = document.createElement('div');
            row.className = 'usage-breakdown-row';
            const name = document.createElement('span');
            name.textContent = (labels && labels[item[0]]) || item[0];
            const value = document.createElement('strong');
            value.textContent = item[1] + ' · ' + Math.round(item[1] / total * 100) + '%';
            const track = document.createElement('div');
            track.className = 'usage-breakdown-track';
            const fill = document.createElement('div');
            fill.className = 'usage-breakdown-fill';
            fill.style.width = (item[1] / total * 100) + '%';
            track.appendChild(fill);
            row.append(name, value, track);
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    function renderTopPages(entries) {
        const root = byId('topPages');
        if (!root) return;
        root.replaceChildren();
        const sorted = Object.entries(entries).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
        if (!sorted.length) {
            const empty = document.createElement('div');
            empty.className = 'no-data';
            empty.textContent = 'Данных пока нет';
            root.appendChild(empty);
            return;
        }
        const list = document.createElement('div');
        list.className = 'usage-page-list';
        sorted.forEach(function (item) {
            const row = document.createElement('div');
            row.className = 'usage-page-row';
            const name = document.createElement('span');
            name.textContent = item[0];
            name.title = String(item[0]);
            const value = document.createElement('strong');
            value.textContent = String(item[1]);
            row.append(name, value);
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    let analyticsAccess = false;
    let statisticsOwner = false;
    let overviewUpdatedAt = 0;
    let overviewGeneration = 0;
    function clearOverview() {
        overviewGeneration++;
        weekBase = null;
        overviewUpdatedAt = 0;
        analyticsLoading = false;
        for (const id of ['pagesCount', 'avgDuration', 'returningRate']) byId(id).textContent = '—';
    }
    const reports = AdminReports.create({
        database: db, now: () => Date.now() + presenceClockOffset,
        allowed: () => analyticsAccess && statisticsOwner && isOwner(auth.currentUser),
        notify: showAdminToast
    });

    async function loadUsageAnalytics(showFeedback) {
        if (!analyticsAccess || analyticsLoading || !auth.currentUser) return;
        const current = overviewGeneration;
        const end = AdminStatistics.dayNo(Date.now() + presenceClockOffset);
        const legacy = !statisticsOwner;
        const start = legacy ? end - ANALYTICS_DAYS + 1 : weekBase?.day === end ? end : end - 6;
        const button = byId('refreshUsageBtn');
        analyticsLoading = true;
        if (legacy) setButtonPending(button, true, 'Обновление…');
        try {
            const [sessions, vitals] = await Promise.all([
                AdminReports.read(db, 'analyticsSessions', start, end),
                legacy ? AdminReports.read(db, 'webVitals', start, end) : null
            ]);
            if (current !== overviewGeneration || !analyticsAccess) return;
            renderOverview(sessions, end, start < end);
            if (legacy) renderLegacyReport(AdminStatistics.summarize({ analyticsSessions: sessions, webVitals: vitals }, start, end));
            overviewUpdatedAt = Date.now();
            if (showFeedback) showAdminToast('Аналитика обновлена');
        } catch (_) {
            if (current === overviewGeneration) showAdminToast('Статистику посещений не удалось обновить', true);
        } finally {
            if (current === overviewGeneration) {
                analyticsLoading = false;
                if (legacy) setButtonPending(button, false);
            }
        }
    }

    function refreshVisibleStats() {
        if (document.hidden || !analyticsAccess) return;
        if (activeView === 'overview' && (Date.now() - overviewUpdatedAt >= 60000
            || weekBase?.day !== AdminStatistics.dayNo(Date.now() + presenceClockOffset))) loadUsageAnalytics(false);
        if (activeView === 'analytics' && statisticsOwner) reports.show();
    }

    function isOwner(user) {
        return !!user && user.uid === SITE_OWNER_UID;
    }

    function formatAccountDate(value) {
        const timestamp = Number(value);
        if (!Number.isFinite(timestamp) || timestamp <= 0) return 'Время входа неизвестно';
        return 'Последний вход: ' + new Date(timestamp).toLocaleString('ru-RU', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function updateAccountDatalist() {
        const datalist = byId('accountDirectoryOptions');
        if (!datalist) return;
        datalist.replaceChildren();
        Object.keys(accountDirectory).forEach(function (uid) {
            const account = accountDirectory[uid] || {};
            if (!account.email) return;
            const option = document.createElement('option');
            option.value = account.email;
            option.label = (account.displayName ? account.displayName + ' · ' : '') + uid;
            datalist.appendChild(option);
        });
    }

    function renderRegisteredAccounts() {
        forecasts?.refreshNames();
        const root = byId('registeredAccountsList');
        const count = byId('registeredAccountsCount');
        const search = byId('registeredAccountsSearch');
        if (!root) return;

        const query = String(search && search.value || '').trim().toLowerCase();
        const allEntries = Object.keys(accountDirectory).map(function (uid) {
            return { uid: uid, account: accountDirectory[uid] || {} };
        }).filter(function (entry) {
            return !!entry.account.email;
        }).sort(function (a, b) {
            return (Number(b.account.lastSeen) || 0) - (Number(a.account.lastSeen) || 0);
        });
        const entries = query ? allEntries.filter(function (entry) {
            const haystack = [entry.account.email, entry.account.displayName, entry.uid].join(' ').toLowerCase();
            return haystack.includes(query);
        }) : allEntries;

        if (count) count.textContent = String(allEntries.length);
        root.replaceChildren();
        if (!entries.length) {
            const empty = document.createElement('div');
            empty.className = 'no-data';
            empty.textContent = allEntries.length ? 'По этому запросу ничего не найдено' : 'Зарегистрированных аккаунтов пока нет';
            root.appendChild(empty);
            return;
        }

        const list = document.createElement('div');
        list.className = 'registered-accounts-list';
        entries.forEach(function (entry) {
            const row = document.createElement('div');
            row.className = 'registered-account-row';

            const avatar = document.createElement('span');
            avatar.className = 'registered-account-avatar';
            avatar.setAttribute('aria-hidden', 'true');
            avatar.textContent = String(entry.account.displayName || entry.account.email || '?').trim().charAt(0).toUpperCase() || '?';

            const identity = document.createElement('div');
            identity.className = 'registered-account-identity';
            const email = document.createElement('b');
            email.textContent = entry.account.email;
            const name = document.createElement('span');
            name.textContent = entry.account.displayName || 'Имя не указано';
            identity.append(email, name);

            const meta = document.createElement('div');
            meta.className = 'registered-account-meta';
            const lastSeen = document.createElement('span');
            lastSeen.textContent = formatAccountDate(entry.account.lastSeen);
            const uid = document.createElement('code');
            uid.textContent = entry.uid;
            uid.title = 'Firebase UID';
            meta.append(lastSeen, uid);

            row.append(avatar, identity, meta);
            if (isOwner(auth.currentUser) && entry.uid !== SITE_OWNER_UID) {
                const edit = document.createElement('button');
                edit.type = 'button';
                edit.className = 'btn btn-outline btn-sm account-access-button';
                edit.textContent = 'Доступ';
                edit.disabled = !rolesLoaded;
                edit.setAttribute('aria-label', 'Настроить доступ: ' + entry.account.email);
                edit.addEventListener('click', () => fillRoleForm(entry.uid));
                row.appendChild(edit);
            }
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    async function loadAccountDirectory(showFeedback) {
        if (accountDirectoryLoading) return;
        const current = dashboardGeneration;
        accountDirectoryLoading = true;
        const button = byId('refreshRegisteredAccountsBtn');
        setButtonPending(button, true, 'Обновление…');
        try {
            const snapshot = await db.ref('accountDirectory').once('value');
            if (current !== dashboardGeneration) return;
            accountDirectory = snapshot.val() || {};
            renderRegisteredAccounts();
            updateAccountDatalist();
            if (showFeedback) showAdminToast('Список аккаунтов обновлён');
        } catch (error) {
            if (current !== dashboardGeneration) return;
            console.error('Account directory:', error);
            const root = byId('registeredAccountsList');
            if (root) root.innerHTML = '<div class="no-data">Не удалось загрузить аккаунты</div>';
            showAdminToast('Не удалось загрузить список аккаунтов', true);
        } finally {
            if (current === dashboardGeneration) {
                accountDirectoryLoading = false;
                setButtonPending(button, false);
            }
        }
    }

    function findAccount(value) {
        const query = String(value || '').trim();
        if (!query) return null;
        if (accountDirectory[query]) return { uid: query, account: accountDirectory[query] };
        const lower = query.toLowerCase();
        const uid = Object.keys(accountDirectory).find(function (key) {
            return String(accountDirectory[key].email || '').trim().toLowerCase() === lower;
        });
        return uid ? { uid: uid, account: accountDirectory[uid] } : null;
    }

    function fillRoleForm(uid) {
        if (!isOwner(auth.currentUser) || !rolesLoaded) return;
        const account = accountDirectory[uid] || {};
        const role = adminRoles[uid] || {};
        byId('adminRoleAccount').value = account.email || uid;
        byId('siteAdminRole').checked = role.siteAdmin === true;
        byId('matcenterAdminRole').checked = role.matcenterAdmin === true;
        byId('contentEditorRole').checked = role.contentEditor === true;
        byId('dutyEditorRole').checked = role.dutyEditor === true;
        byId('tourEditorRole').checked = role.tourEditor === true;
        byId('englishAccessRole').checked = role.englishAccess === true;
        byId('contestsAccessRole').checked = role.contestsAccess === true;
        byId('forecastCreatorRole').checked = role.forecastCreator === true;
        byId('adminRoleSelection').textContent = account.email || uid;
        byId('adminRolesSection').classList.add('is-editing');
        byId('adminRolesSection').scrollIntoView({ block: 'start', behavior: 'instant' });
        byId('adminRoleAccount').focus({ preventScroll: true });
    }

    function roleBadge(text, owner) {
        const badge = document.createElement('span');
        badge.className = 'admin-role-badge' + (owner ? ' is-owner' : '');
        badge.textContent = text;
        return badge;
    }

    function renderAdminRoles() {
        const root = byId('adminRolesList');
        if (!root) return;
        root.replaceChildren();
        const list = document.createElement('div');
        list.className = 'admin-roles-list';

        const ownerRow = document.createElement('div');
        ownerRow.className = 'admin-role-row';
        const ownerIdentity = document.createElement('div');
        ownerIdentity.className = 'admin-role-identity';
        const ownerEmail = document.createElement('b');
        ownerEmail.textContent = SITE_OWNER_EMAIL;
        const ownerCaption = document.createElement('small');
        ownerCaption.textContent = 'Владелец — доступ нельзя отозвать из панели';
        ownerIdentity.append(ownerEmail, ownerCaption);
        const ownerBadges = document.createElement('div');
        ownerBadges.className = 'admin-role-badges';
        ownerBadges.append(roleBadge('Владелец', true), roleBadge('Сайт'), roleBadge('Матцентр'), roleBadge('Редактор'), roleBadge('Дежурство'), roleBadge('Турслёт'), roleBadge('Английский'), roleBadge('Контесты'), roleBadge('Автор прогнозов'));
        ownerRow.append(ownerIdentity, ownerBadges);
        list.appendChild(ownerRow);

        Object.keys(adminRoles).sort(function (a, b) {
            return String((adminRoles[a] || {}).email || '').localeCompare(String((adminRoles[b] || {}).email || ''), 'ru');
        }).forEach(function (uid) {
            const role = adminRoles[uid] || {};
            if (!role.siteAdmin && !role.matcenterAdmin && !role.contentEditor && !role.dutyEditor && !role.tourEditor && !role.englishAccess && !role.contestsAccess && !role.forecastCreator) return;
            if (uid === SITE_OWNER_UID) return;
            const account = accountDirectory[uid] || {};
            const row = document.createElement('div');
            row.className = 'admin-role-row';
            const identity = document.createElement('div');
            identity.className = 'admin-role-identity';
            const email = document.createElement('b');
            email.textContent = account.email || role.email || uid;
            const details = document.createElement('small');
            details.textContent = (account.displayName ? account.displayName + ' · ' : '') + uid;
            identity.append(email, details);
            const badges = document.createElement('div');
            badges.className = 'admin-role-badges';
            if (role.siteAdmin) badges.appendChild(roleBadge('Сайт'));
            if (role.matcenterAdmin) badges.appendChild(roleBadge('Матцентр'));
            if (role.contentEditor) badges.appendChild(roleBadge('Редактор'));
            if (role.dutyEditor) badges.appendChild(roleBadge('Дежурство'));
            if (role.tourEditor) badges.appendChild(roleBadge('Турслёт'));
            if (role.englishAccess) badges.appendChild(roleBadge('Английский'));
            if (role.contestsAccess) badges.appendChild(roleBadge('Контесты'));
            if (role.forecastCreator) badges.appendChild(roleBadge('Автор прогнозов'));
            const edit = document.createElement('button');
            edit.type = 'button';
            edit.className = 'btn btn-outline btn-sm';
            edit.textContent = 'Изменить';
            edit.addEventListener('click', function () { fillRoleForm(uid); });
            row.append(identity, badges, edit);
            list.appendChild(row);
        });
        root.appendChild(list);
    }

    const authorSearch = byId('forecastAuthorSearch'), authorList = byId('forecastAuthorList');
    const authorStatus = byId('forecastAuthorStatus'), moreAuthors = byId('moreForecastAuthors');
    let authorLimit = 12, changingAuthor = false;

    function renderAuthors() {
        const owner = forecastOwner && isOwner(auth.currentUser);
        authorList.replaceChildren();
        moreAuthors.hidden = true;
        byId('forecastAuthorsCount').textContent = '';
        authorStatus.textContent = '';
        authorSearch.disabled = !rolesLoaded;
        byId('refreshForecastAuthors').disabled = changingAuthor;
        if (!owner || !rolesLoaded) {
            if (owner) authorStatus.textContent = 'Загружаем права…';
            return;
        }
        const query = authorSearch.value.trim().toLowerCase();
        const authors = Object.keys(adminRoles).filter(uid => uid !== SITE_OWNER_UID && adminRoles[uid]?.forecastCreator === true);
        byId('forecastAuthorsCount').textContent = authors.length;
        const matches = [...new Set([...authors, ...(query ? Object.keys(accountDirectory) : [])])]
            .filter(uid => uid !== SITE_OWNER_UID)
            .map(uid => {
                const account = accountDirectory[uid] || {};
                return { uid, name: account.displayName || '', email: account.email || adminRoles[uid]?.email || '',
                    granted: adminRoles[uid]?.forecastCreator === true };
            })
            .filter(item => [item.name, item.email, item.uid].some(value => value.toLowerCase().includes(query)))
            .sort((a,b) => Number(b.granted) - Number(a.granted) || (a.name || a.email).localeCompare(b.name || b.email, 'ru'));
        authorStatus.textContent = query ? (matches.length ? 'Найдено аккаунтов · ' + matches.length : 'Аккаунтов не найдено.')
            : authors.length ? 'Могут создавать прогнозы' : 'Пока создавать прогнозы можете только вы.';
        for (const item of matches.slice(0, authorLimit)) {
            const row = document.createElement('li'), identity = document.createElement('div');
            const title = document.createElement('strong'), detail = document.createElement('small');
            title.textContent = item.name || item.email || item.uid;
            detail.textContent = item.name && item.email ? item.email : item.uid;
            identity.append(title, detail);
            const action = document.createElement('button');
            action.type = 'button';
            action.disabled = changingAuthor;
            action.className = item.granted ? 'forecast-secondary' : 'forecast-primary';
            action.textContent = item.granted ? 'Отозвать' : 'Выдать право';
            action.addEventListener('click', () => changeAuthor(item));
            row.append(identity, action);
            authorList.append(row);
        }
        moreAuthors.hidden = matches.length <= authorLimit;
    }

    async function changeAuthor({uid, name, email, granted}) {
        const session = dashboardGeneration;
        const valid = () => session === dashboardGeneration && forecastOwner && isOwner(auth.currentUser);
        if (!valid() || !rolesLoaded || changingAuthor || uid === SITE_OWNER_UID || activeView !== 'forecasts') return;
        changingAuthor = true;
        try {
            const confirmed = await window.AdminUI.confirm([name, email, uid].filter(Boolean).join(' · ') + '. ' +
                (granted ? 'Существующие прогнозы и сделки сохранятся.' : 'Пользователь сможет сразу публиковать события. Остальные права не изменятся.'),
                { title: granted ? 'Отозвать право создания?' : 'Разрешить создавать прогнозы?',
                    confirmLabel: granted ? 'Отозвать' : 'Выдать право', danger: granted });
            if (!confirmed || !valid() || activeView !== 'forecasts' || !rolesLoaded) return;
            renderAuthors();
            const prefix = 'adminRoles/' + uid + '/';
            const current = (await db.ref('adminRoles/' + uid).once('value')).val() || {};
            if (!valid() || activeView !== 'forecasts') return;
            if ((current.forecastCreator === true) !== granted) {
                await loadRoleManager(auth.currentUser);
                return;
            }
            const stamp = firebase.database.ServerValue.TIMESTAMP;
            const updates = {
                [prefix + 'forecastCreator']: !granted,
                [prefix + 'updatedBy']: SITE_OWNER_UID,
                [prefix + 'updatedAt']: stamp,
                ['auditLog/' + db.ref('auditLog').push().key]: {
                    actorUid: SITE_OWNER_UID, action: 'admin_roles_updated', targetUid: uid,
                    summary: granted ? 'forecastCreator revoked' : 'forecastCreator granted', timestamp: stamp
                }
            };
            // Only fill missing required fields. Never replace unrelated grants on this account.
            for (const key of ['siteAdmin','matcenterAdmin','contentEditor','dutyEditor','tourEditor','englishAccess']) {
                if (current[key] === undefined) updates[prefix + key] = false;
            }
            if (current.email === undefined) updates[prefix + 'email'] = email;
            await db.ref().update(updates);
            if (!valid()) return;
            if (findAccount(byId('adminRoleAccount').value)?.uid === uid) byId('forecastCreatorRole').checked = !granted;
            showAdminToast(granted ? 'Право создания отозвано' : 'Теперь пользователь может создавать прогнозы');
            await loadRoleManager(auth.currentUser);
        } catch {
            if (valid()) showAdminToast('Не удалось изменить права. Обновите список и повторите.', true);
        } finally {
            if (valid()) {
                changingAuthor = false;
                renderAuthors();
            }
        }
    }

    function setRolesReady(ready) {
        rolesLoaded = ready;
        renderAuthors();
        byId('adminRoleForm').querySelectorAll('input, button').forEach(control => {
            control.disabled = !ready;
        });
        document.querySelectorAll('.account-access-button').forEach(button => {
            button.disabled = !ready;
        });
    }

    async function loadRoleManager(user) {
        const current = dashboardGeneration;
        const section = byId('adminRolesSection');
        if (!section) return;
        if (!isOwner(user)) {
            section.hidden = true;
            return;
        }
        section.hidden = false;
        setRolesReady(false);
        try {
            const results = await Promise.all([
                db.ref('accountDirectory').once('value'),
                db.ref('adminRoles').once('value')
            ]);
            if (current !== dashboardGeneration || !isOwner(auth.currentUser)) return;
            accountDirectory = results[0].val() || {};
            adminRoles = results[1].val() || {};
            setRolesReady(true);
            updateAccountDatalist();
            renderRegisteredAccounts();
            renderAdminRoles();
        } catch (error) {
            if (current !== dashboardGeneration) return;
            authorStatus.textContent = 'Не удалось загрузить права. Обновите список.';
            console.error('Admin roles:', error);
            byId('adminRolesList').textContent = 'Не удалось загрузить права. Обновите список аккаунтов.';
            showAdminToast('Не удалось загрузить список администраторов', true);
        }
    }

    async function saveAdminRoles(event) {
        event.preventDefault();
        const current = dashboardGeneration;
        const user = auth.currentUser;
        if (!isOwner(user) || !rolesLoaded) return;
        const target = findAccount(byId('adminRoleAccount').value);
        if (!target) {
            showAdminToast('Аккаунт не найден. Пользователю нужно хотя бы один раз войти на сайт.', true);
            return;
        }
        if (target.uid === SITE_OWNER_UID) {
            showAdminToast('Права владельца заданы системой и не требуют изменения');
            return;
        }
        const siteAdmin = byId('siteAdminRole').checked;
        const matcenterAdmin = byId('matcenterAdminRole').checked;
        const contentEditor = byId('contentEditorRole').checked;
        const dutyEditor = byId('dutyEditorRole').checked;
        const tourEditor = byId('tourEditorRole').checked;
        const englishAccess = byId('englishAccessRole').checked;
        const contestsAccess = byId('contestsAccessRole').checked;
        const forecastCreator = byId('forecastCreatorRole').checked;
        const saveButton = event.currentTarget.querySelector('button[type="submit"]');
        setButtonPending(saveButton, true, 'Сохранение…');
        try {
            const roles = {
                email: String(target.account.email || '').trim(),
                siteAdmin: siteAdmin,
                matcenterAdmin: matcenterAdmin,
                contentEditor: contentEditor,
                dutyEditor: dutyEditor,
                tourEditor: tourEditor,
                englishAccess: englishAccess,
                contestsAccess: contestsAccess,
                forecastCreator: forecastCreator,
                updatedAt: firebase.database.ServerValue.TIMESTAMP,
                updatedBy: user.uid
            };
            const enabledRoleNames = [
                siteAdmin && 'siteAdmin',
                matcenterAdmin && 'matcenterAdmin',
                contentEditor && 'contentEditor',
                dutyEditor && 'dutyEditor',
                tourEditor && 'tourEditor',
                englishAccess && 'englishAccess',
                contestsAccess && 'contestsAccess',
                forecastCreator && 'forecastCreator'
            ].filter(Boolean);
            const auditKey = db.ref('auditLog').push().key;
            const updates = {};
            updates['adminRoles/' + target.uid] = enabledRoleNames.length ? roles : null;
            updates['auditLog/' + auditKey] = {
                actorUid: user.uid,
                action: 'admin_roles_updated',
                targetUid: target.uid,
                summary: enabledRoleNames.length ? enabledRoleNames.join(', ') : 'all roles revoked',
                timestamp: firebase.database.ServerValue.TIMESTAMP
            };
            await db.ref().update(updates);
            if (current !== dashboardGeneration) return;
            byId('adminRoleForm').reset();
            byId('adminRoleSelection').textContent = '';
            byId('adminRolesSection').classList.remove('is-editing');
            showAdminToast(siteAdmin || matcenterAdmin || contentEditor || dutyEditor || tourEditor || englishAccess || contestsAccess || forecastCreator ? 'Роли пользователя сохранены' : 'Все дополнительные роли отозваны');
            await loadRoleManager(user);
        } catch (error) {
            if (current !== dashboardGeneration) return;
            console.error('Save admin roles:', error);
            showAdminToast('Не удалось сохранить права', true);
        } finally {
            if (current === dashboardGeneration) {
                setButtonPending(saveButton, false);
                saveButton.disabled = !rolesLoaded;
            }
        }
    }

    function clearContestSharing() {
        contestShareGeneration++;
        contestShareBusy = false;
        byId('contestSharingSection').querySelectorAll('button').forEach(button => { button.disabled = false; });
        byId('contestSharingSection').hidden = true;
        byId('contestShareUrl').value = '';
    }

    async function loadContestSharing() {
        const user = auth.currentUser;
        if (!isOwner(user)) { clearContestSharing(); return; }
        const current = ++contestShareGeneration;
        byId('contestSharingSection').hidden = false;
        try {
            const snapshot = await db.ref('contestSharing').once('value');
            if (current !== contestShareGeneration || !isOwner(auth.currentUser)) return;
            const state = snapshot.val() || {};
            const active = state.enabled === true && /^[a-f0-9]{64}$/.test(state.token || '');
            byId('contestShareStatus').textContent = active ? 'Включён — просмотр без входа' : 'Выключен';
            byId('contestShareUrl').value = active ? 'https://almanion.github.io/contests.html#access=' + state.token : '';
            byId('contestShareField').hidden = !active;
            byId('contestShareEnable').hidden = active;
            byId('contestShareRotate').hidden = !active;
            byId('contestShareDisable').hidden = !active;
        } catch (_) {
            if (current !== contestShareGeneration) return;
            byId('contestShareStatus').textContent = 'Не удалось проверить ссылку';
            byId('contestShareUrl').value = '';
            showAdminToast('Не удалось загрузить настройки ссылки', true);
        }
    }

    async function changeContestSharing(enabled) {
        if (contestShareBusy || !isOwner(auth.currentUser)) return;
        const current = dashboardGeneration;
        contestShareBusy = true;
        const user = auth.currentUser;
        const buttons = byId('contestSharingSection').querySelectorAll('button');
        buttons.forEach(button => { button.disabled = true; });
        try {
            const [previous, source] = await Promise.all([
                db.ref('contestSharing').once('value'),
                enabled ? db.ref('contestTable').once('value') : Promise.resolve(null)
            ]);
            if (current !== dashboardGeneration || !isOwner(auth.currentUser) || auth.currentUser.uid !== user.uid) return;
            const old = previous.val() || {};
            const updates = {};
            if (/^[a-f0-9]{64}$/.test(old.token || '')) updates['contestLinks/' + old.token] = null;
            let token = old.token || '';
            if (enabled) {
                const config = source.val();
                if (!config?.spreadsheetId) throw new Error('Source not configured');
                token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
                updates['contestLinks/' + token] = config;
            }
            updates.contestSharing = { enabled, token, updatedAt: firebase.database.ServerValue.TIMESTAMP, updatedBy: user.uid };
            const auditKey = db.ref('auditLog').push().key;
            updates['auditLog/' + auditKey] = {
                actorUid: user.uid, action: enabled ? 'contest_link_created' : 'contest_link_disabled',
                targetUid: user.uid, summary: enabled ? 'Contest link enabled or replaced' : 'Contest link revoked',
                timestamp: firebase.database.ServerValue.TIMESTAMP
            };
            await db.ref().update(updates);
            if (current !== dashboardGeneration) return;
            await loadContestSharing();
            if (current !== dashboardGeneration) return;
            showAdminToast(enabled ? 'Новая ссылка готова' : 'Доступ по ссылке отключён');
        } catch (_) {
            if (current === dashboardGeneration) showAdminToast('Не удалось изменить доступ по ссылке', true);
        } finally {
            if (current === dashboardGeneration) {
                contestShareBusy = false;
                buttons.forEach(button => { button.disabled = false; });
            }
        }
    }

    async function copyContestLink() {
        await loadContestSharing();
        const input = byId('contestShareUrl');
        if (!input.value || !isOwner(auth.currentUser)) return;
        try {
            await navigator.clipboard.writeText(input.value);
            showAdminToast('Ссылка скопирована');
        } catch (_) {
            input.focus();
            input.select();
            showAdminToast(document.execCommand('copy') ? 'Ссылка скопирована' : 'Скопируйте выделенную ссылку');
        }
    }

    function initControls() {
        initNavigation();
        authorSearch.addEventListener('input', () => { authorLimit = 12; renderAuthors(); });
        moreAuthors.addEventListener('click', () => { authorLimit += 24; renderAuthors(); });
        byId('refreshForecastAuthors').addEventListener('click', () => {
            if (forecastOwner && !changingAuthor) loadRoleManager(auth.currentUser);
        });
        byId('adminRoleReset').addEventListener('click', () => {
            byId('adminRoleForm').reset();
            byId('adminRoleSelection').textContent = '';
            byId('adminRolesSection').classList.remove('is-editing');
            byId('adminRoleAccount').focus();
        });
        byId('contestShareEnable').addEventListener('click', () => changeContestSharing(true));
        byId('contestShareRotate').addEventListener('click', () => changeContestSharing(true));
        byId('contestShareDisable').addEventListener('click', () => changeContestSharing(false));
        byId('contestShareCopy').addEventListener('click', copyContestLink);
        const refresh = byId('refreshUsageBtn');
        if (refresh) refresh.addEventListener('click', () => {
            if (statisticsOwner) reports.refresh();
            else loadUsageAnalytics(true);
        });
        document.addEventListener('visibilitychange', refreshVisibleStats);
        window.setInterval(refreshVisibleStats, 60000);
        window.addEventListener('almanion:analytics-cleared', () => {
            reports.reset();
            if (statisticsOwner) reports.enable();
            clearOverview();
            refreshVisibleStats();
        });
        const refreshAccounts = byId('refreshRegisteredAccountsBtn');
        if (refreshAccounts) refreshAccounts.addEventListener('click', function () {
            loadAccountDirectory(true);
            if (isOwner(auth.currentUser) && !rolesLoaded) loadRoleManager(auth.currentUser);
        });
        const accountSearch = byId('registeredAccountsSearch');
        if (accountSearch) accountSearch.addEventListener('input', renderRegisteredAccounts);
        const roleForm = byId('adminRoleForm');
        if (roleForm) roleForm.addEventListener('submit', saveAdminRoles);
        const roleAccount = byId('adminRoleAccount');
        if (roleAccount) roleAccount.addEventListener('change', function () {
            const target = findAccount(roleAccount.value);
            if (target) fillRoleForm(target.uid);
        });
    }

    initControls();
    auth.onAuthStateChanged(async function (user) {
        const current = ++dashboardGeneration;
        analyticsAccess = false;
        statisticsOwner = false;
        clearOverview();
        reports.reset();
        byId('legacyAnalytics').hidden = true;
        if (changingAuthor) window.AdminUI.dismiss();
        changingAuthor = false;
        authorSearch.value = '';
        authorLimit = 12;
        byId('forecastAuthors').open = false;
        forecastOwner = isOwner(user) && !user.isAnonymous;
        byId('tab-forecasts').hidden = !forecastOwner;
        forecasts?.stop();
        reviewOwner = forecastOwner && typeof window.createAdminReviews === 'function' && typeof window.NoteReview?.create === 'function';
        byId('tab-reviews').hidden = !reviewOwner;
        reviews?.stop();
        if (reviewOwner) {
            reviews ??= window.createAdminReviews({
                database: db, currentUser: () => auth.currentUser, ownerUid: SITE_OWNER_UID,
                accountName: uid => accountDirectory[uid]?.displayName || accountDirectory[uid]?.email
            });
            reviews.start();
        }
        selectView(location.hash.slice(1));
        accountDirectoryLoading = false;
        accountDirectory = {};
        adminRoles = {};
        ['refreshUsageBtn', 'refreshRegisteredAccountsBtn'].forEach(id => setButtonPending(byId(id), false));
        setButtonPending(byId('adminRoleForm').querySelector('button[type="submit"]'), false);
        setRolesReady(false);
        byId('adminRolesSection').hidden = true;
        byId('adminRolesSection').classList.remove('is-editing');
        byId('registeredAccountsCount').textContent = '—';
        byId('registeredAccountsSearch').value = '';
        byId('adminRoleForm').reset();
        byId('adminRoleSelection').textContent = '';
        ['registeredAccountsList', 'adminRolesList', 'accountDirectoryOptions', 'usageTrend', 'deviceBreakdown', 'trafficSources', 'identityBreakdown', 'browserContextBreakdown', 'topPages', 'webVitalsSummary'].forEach(id => byId(id).replaceChildren());
        clearContestSharing();
        if (!user) return;
        let hasSiteAccess = isOwner(user);
        if (!hasSiteAccess) {
            try {
                const snapshot = await db.ref('adminRoles/' + user.uid + '/siteAdmin').once('value');
                hasSiteAccess = snapshot.val() === true;
            } catch (_) {
                hasSiteAccess = false;
            }
        }
        if (current !== dashboardGeneration || !hasSiteAccess || !auth.currentUser || auth.currentUser.uid !== user.uid) return;
        analyticsAccess = true;
        statisticsOwner = isOwner(user) && !user.isAnonymous;
        byId('legacyAnalytics').hidden = statisticsOwner;
        if (statisticsOwner) reports.enable();
        if (!statisticsOwner) loadUsageAnalytics(false);
        refreshVisibleStats();
        loadAccountDirectory(false);
        loadRoleManager(user);
        if (isOwner(user)) loadContestSharing();
    });
})();

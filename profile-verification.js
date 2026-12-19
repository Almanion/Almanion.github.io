(() => {
    'use strict';
    const api = window.AlmanionAccount;
    if (!api?.auth) return;
    const byId = id => document.getElementById(id);
    const panel = byId('email'), form = byId('emailCodeForm'), input = byId('emailCode');
    const send = byId('emailSend'), haveCode = byId('emailHaveCode'), error = byId('emailError');
    const changePassword = byId('profilePasswordToggle'), resetPanel = byId('profilePassword');
    const resetButton = byId('profilePasswordSend'), resetStatus = byId('profilePasswordStatus');
    const endpoint = api.auth.emulatorConfig || api.auth.app?.options?.projectId !== 'almanion-70120'
        ? '/__account/email-code'
        : 'https://script.google.com/macros/s/AKfycbyR_Iz_fyg2s-bviRtkvF1Zz_KMdRCUgpoIVT1CF-lG6UiNkVfvor_nMXILPzk8xslA/exec';
    const messages = {
        session: 'Сессия истекла. Войдите снова.', no_email: 'У аккаунта нет адреса почты.',
        unavailable: 'Сервис подтверждения временно недоступен. Попробуйте ещё раз.',
        network: 'Сервис не ответил. Проверьте подключение и попробуйте снова.',
        delivery: 'Письмо не удалось отправить. Попробуйте ещё раз.',
        mail_quota: 'Сегодня лимит писем исчерпан. Попробуйте завтра.',
        wrong_code: 'Код не подошёл. Проверьте шесть цифр из последнего письма.',
        expired: 'Срок кода истёк. Получите новый код.',
        attempts: 'Лимит попыток исчерпан. Получите новый код.',
        rate: 'Новый код можно будет запросить позже.',
        busy: 'Предыдущий запрос ещё обрабатывается. Попробуйте чуть позже.'
    };
    const lifetime = 10 * 60 * 1000;
    let session, timer;

    function showAccess() {
        const providers = session?.user.providerData?.map(provider => provider.providerId) || [];
        const methods = { password: 'Почта и пароль', 'google.com': 'Google', 'apple.com': 'Apple' };
        const labels = Object.keys(methods).filter(key => providers.includes(key)).map(key => methods[key]);
        byId('profileAccess').hidden = !labels.length;
        byId('profileProviders').textContent = labels.join(' · ');
        changePassword.hidden = !providers.includes('password');
        changePassword.setAttribute('aria-expanded', 'false');
        resetPanel.hidden = true;
        resetButton.disabled = false;
        resetButton.textContent = 'Отправить ссылку';
        resetStatus.textContent = '';
        byId('profilePasswordHint').textContent = changePassword.hidden ? ''
            : 'Ссылка для смены пароля придёт на ' + session.address + '.';
    }

    changePassword.addEventListener('click', () => {
        resetPanel.hidden = !resetPanel.hidden;
        changePassword.setAttribute('aria-expanded', String(!resetPanel.hidden));
        if (!resetPanel.hidden) resetPanel.scrollIntoView({ block: 'nearest' });
    });
    resetButton.addEventListener('click', async () => {
        const state = session;
        const account = api.auth.currentUser;
        if (!state || resetButton.disabled || resetPanel.hidden || state.user.uid !== account?.uid ||
            state.address !== account.email || !account.providerData.some(provider => provider.providerId === 'password')) return;
        resetButton.disabled = true;
        resetButton.textContent = 'Отправляем…';
        resetStatus.textContent = '';
        try {
            await api.auth.sendPasswordResetEmail(state.address);
            if (session !== state) return;
            resetButton.textContent = 'Ссылка отправлена';
            resetStatus.dataset.state = 'success';
            resetStatus.textContent = 'Проверьте входящие и папку «Спам».';
            state.resetTimer = setTimeout(() => {
                if (state !== session) return;
                resetButton.disabled = false;
                resetButton.textContent = 'Отправить ещё раз';
            }, 60000);
        } catch (error) {
            if (session !== state) return;
            resetStatus.dataset.state = 'error';
            resetStatus.textContent = api.profile.passwordResetMessage(error);
            resetButton.disabled = false;
            resetButton.textContent = 'Повторить';
        }
        if (!resetPanel.hidden) resetPanel.scrollIntoView({ block: 'nearest' });
    });

    function persist(state) {
        try { sessionStorage.setItem(state.key, JSON.stringify([state.until, state.sentAt])); } catch {}
    }
    function showError(message, invalidCode = false) {
        error.textContent = message;
        error.hidden = !message;
        if (invalidCode && !form.hidden) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
    }
    function render() {
        clearTimeout(timer);
        panel.hidden = !session;
        if (!session) { byId('emailState').textContent = ''; return; }
        const { user, entering, busy, until, sentAt } = session;
        const verified = user.emailVerified;
        const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        byId('emailTitle').textContent = verified ? 'Почта подтверждена' : 'Подтверждение почты';
        panel.dataset.verified = String(verified);
        const status = byId('emailState');
        const remaining = sentAt + lifetime - Date.now();
        status.hidden = verified || !sentAt;
        const message = status.hidden ? '' : remaining <= 0 ? messages.expired
            : 'Письмо отправлено на ' + user.email + '. Код действует 10 минут.';
        if (status.textContent !== message) status.textContent = message;
        form.hidden = verified || !entering;
        input.disabled = !!busy;
        form.querySelector('button').disabled = !!busy || !/^[0-9]{6}$/.test(input.value);
        form.querySelector('button').textContent = busy === 'confirmEmailCode' ? 'Проверяем…' : 'Подтвердить';
        send.hidden = verified;
        send.disabled = !!busy || seconds > 0;
        send.textContent = busy === 'requestEmailCode' ? 'Отправляем…' : seconds
            ? 'Повторить через ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
            : sentAt ? 'Получить новый код' : 'Получить код';
        haveCode.hidden = verified || entering;
        haveCode.disabled = !!busy;
        if (!verified && seconds) timer = setTimeout(render, 1000);
        else if (!verified && sentAt && remaining > 0) timer = setTimeout(render, remaining);
    }
    function bind(user) {
        const key = user?.email && !user.isAnonymous ? 'almanion:email:' + user.uid : '';
        if (session?.key === key && session.address === user.email) { session.user = user; render(); return; }
        if (session) { try { sessionStorage.removeItem(session.key); } catch {} }
        session?.controller?.abort();
        clearTimeout(session?.resetTimer);
        session = null;
        input.value = '';
        showError('');
        if (key) {
            let stored;
            try { stored = JSON.parse(sessionStorage.getItem(key)); } catch {}
            const [until, sentAt] = Array.isArray(stored) ? stored : [];
            const lastSent = Number(sentAt) || 0;
            session = { user, key, address: user.email, until: Number(until) || 0, sentAt: lastSent, entering: Date.now() < lastSent + lifetime, busy: '' };
        }
        showAccess();
        render();
    }
    async function submit(action) {
        const state = session;
        if (!state || state.busy || state.user.emailVerified) return;
        const controller = new AbortController();
        state.controller = controller;
        state.busy = action;
        const code = input.value;
        const timeout = setTimeout(() => controller.abort(), 25000);
        showError(''); render();
        try {
            const idToken = await state.user.getIdToken();
            if (state !== session) return;
            const response = await fetch(endpoint, {
                method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                body: JSON.stringify({ action, idToken, ...(action === 'confirmEmailCode' ? { code } : {}) }),
                credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal
            });
            if (!response.ok) throw new Error('unavailable');
            const result = await response.json();
            if (state !== session) return;
            if (result.retryAfter) state.until = Date.now() + Math.min(3600, Number(result.retryAfter)) * 1000;
            if (!result.success) {
                if (['attempts', 'expired'].includes(result.reason)) { state.sentAt = 0; input.value = ''; }
                throw new Error(result.reason || 'unavailable');
            }
            if (result.verified) {
                await state.user.reload();
                if (state !== session) return;
                await state.user.getIdToken(true);
                if (state !== session) return;
                if (!state.user.emailVerified) throw new Error('unavailable');
                state.until = state.sentAt = 0;
                input.value = '';
            } else if (action === 'requestEmailCode' && result.retryAfter) {
                state.entering = true;
                state.sentAt = Date.now();
                input.value = '';
            } else { throw new Error('unavailable'); }
        } catch (err) {
            if (state === session) {
                const fallback = err instanceof TypeError || err.name === 'AbortError' ? messages.network : messages.unavailable;
                showError(messages[err.message] || fallback, ['wrong_code', 'expired', 'attempts'].includes(err.message));
                if (err.message === 'wrong_code') input.value = '';
            }
        } finally {
            clearTimeout(timeout);
            if (state === session) {
                state.busy = ''; state.controller = null;
                persist(state); render();
                if (!form.hidden && (!input.value || error.hidden)) input.focus();
            }
        }
    }
    // Some email apps copy a grouped code with a space or a dash. Normalize
    // the whole clipboard string before maxlength can discard the last digit.
    input.addEventListener('paste', event => {
        const code = event.clipboardData?.getData('text').replace(/[\s-]/g, '');
        if (!/^[0-9]{6}$/.test(code)) return;
        event.preventDefault();
        input.value = code;
        showError('');
        render();
    });
    input.addEventListener('input', () => { input.value = input.value.replace(/[^0-9]/g, '').slice(0, 6); showError(''); render(); });
    haveCode.addEventListener('click', () => { session.entering = true; render(); input.focus(); });
    send.addEventListener('click', () => submit('requestEmailCode'));
    form.addEventListener('submit', event => { event.preventDefault(); if (/^[0-9]{6}$/.test(input.value)) submit('confirmEmailCode'); });
    api.auth.onAuthStateChanged(bind);
})();

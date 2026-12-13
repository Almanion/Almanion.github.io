/**
 * matcenter — Google Apps Script backend.
 *
 * Что делает:
 *  - Возвращает задачи со всех листов таблицы, где есть колонка Number или NumberText.
 *  - Один раз подтверждает Firebase-аккаунт паролем Матцентра.
 *  - После подтверждения принимает Firebase ID token, а пароль больше не передаётся.
 *  - Изменение статуса и подсказки доступно только аккаунтам с ролью admin.
 *
 * Как подключить — см. в самом конце файла (INSTRUCTIONS).
 */

const AUTH_VERSION = 3;
const ACCESS_PREFIX = 'MATCENTER_ACCESS_';
const FAILED_PREFIX = 'MATCENTER_FAILED_';
const SITE_OWNER_UID = '2M2ZdLQcJAhluPjUVFNJ6MyQrdH2';
const DEFAULT_FIREBASE_DATABASE_URL = 'https://almanion-70120-default-rtdb.europe-west1.firebasedatabase.app';
const PLANNER_TELEGRAM_TRIGGER_HANDLER = 'runPlannerTelegramReminders';
const PLANNER_TELEGRAM_QUEUE_PREFIX = 'PLANNER_TELEGRAM_QUEUE_CHUNK_';
const PLANNER_TELEGRAM_QUEUE_META = 'PLANNER_TELEGRAM_QUEUE_META';
const PLANNER_TELEGRAM_SENT = 'PLANNER_TELEGRAM_SENT';
const PLANNER_TELEGRAM_ENABLED = 'PLANNER_TELEGRAM_ENABLED';
const PLANNER_TELEGRAM_LAST_ERROR = 'PLANNER_TELEGRAM_LAST_ERROR';
const PLANNER_TELEGRAM_LAST_SEND_AT = 'PLANNER_TELEGRAM_LAST_SEND_AT';
const PLANNER_TELEGRAM_MAX_REMINDERS = 500;
const PLANNER_TELEGRAM_MAX_QUEUE_BYTES = 150000;
const PLANNER_TELEGRAM_CHUNK_BYTES = 7500;
const PLANNER_TELEGRAM_MAX_FUTURE_MS = 45 * 24 * 60 * 60 * 1000;
const PLANNER_TELEGRAM_MAX_LEAD_MS = 14 * 24 * 60 * 60 * 1000;
const PLANNER_TELEGRAM_LATE_WINDOW_MS = 30 * 60 * 1000;

// Ожидаемые заголовки колонок (первая строка листа):
// TaskId (рекомендуется) | Number | NumberText | Description | Status | Hint | Grade

function doGet(e) {
  return handle(e, 'GET');
}

function doPost(e) {
  return handle(e, 'POST');
}

function handle(e, method) {
  try {
    const params = requestParams(e);
    const action = params.action || '';

    if (action === 'requestEmailCode' || action === 'confirmEmailCode') {
      if (method !== 'POST' || e.queryString || !e.postData || !e.postData.contents) {
        return json({ success: false, reason: 'invalid_request' });
      }
      return json(accountEmailCode(action, params));
    }

    if (action === 'capabilities') {
      const scriptProperties = PropertiesService.getScriptProperties();
      return json({
        success: true,
        authVersion: AUTH_VERSION,
        accountConfirmation: true,
        legacyAuth: false,
        multiSheetTasks: true,
        taskSubjects: true,
        campTasks: true,
        camp2026Ready: !!scriptProperties.getProperty('MATCENTER_CAMP_2026_SPREADSHEET_ID'),
        academicYearTasks: true,
        taskParts: true,
        academicYearsReady: !!scriptProperties.getProperty('MATCENTER_ACADEMIC_YEAR_SPREADSHEET_IDS'),
        notePublisher: true,
        noteDeletion: true,
        noteReviewBaseCheck: true,
        plannerTelegram: true,
        deeplTranslate: true,
        deeplReady: !!scriptProperties.getProperty('DEEPL_API_KEY')
      });
    }

    // Публикация конспектов не зависит от доступа в Матцентр. Firebase-токен
    // проверяется отдельно, а изменять GitHub может только владелец сайта.
    if (action === 'publisherCapabilities') {
      const publisherIdentity = requireSiteOwner(params.idToken || '');
      return json({
        success: true,
        owner: publisherIdentity.email,
        ready: !!PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN'),
        noteDeletion: true,
        noteReviewBaseCheck: true
      });
    }

    if (action === 'publishNotes') {
      const publisherIdentity = requireSiteOwner(params.idToken || '');
      return publishNoteFiles(publisherIdentity, params);
    }

    if (action === 'deleteNotes') {
      const publisherIdentity = requireSiteOwner(params.idToken || '');
      return deleteNoteFiles(publisherIdentity, params);
    }

    // Перевод английских конспектов не зависит от доступа к Матцентру.
    // Проверяем отдельную роль englishAccess и держим ключ DeepL только на сервере.
    if (action === 'translateEnglish') {
      return translateEnglish(params);
    }

    // Telegram-напоминания принадлежат личному планировщику и не зависят от роли
    // в Матцентре. Каждый запрос отдельно проверяет Firebase ID token владельца.
    if (action === 'plannerTelegramStatus') {
      requireSiteOwner(params.idToken || '');
      return json(plannerTelegramStatus());
    }

    if (action === 'plannerTelegramSync') {
      requireSiteOwner(params.idToken || '');
      return json(plannerTelegramSync(params.reminders));
    }

    if (action === 'plannerTelegramTest') {
      requireSiteOwner(params.idToken || '');
      return json(plannerTelegramTest());
    }

    if (action === 'plannerTelegramEnable') {
      requireSiteOwner(params.idToken || '');
      return json(plannerTelegramEnable());
    }

    if (action === 'plannerTelegramDisable') {
      requireSiteOwner(params.idToken || '');
      return json(plannerTelegramDisable());
    }

    if (action === 'authorizeAccount') {
      return authorizeAccount(params.idToken || '', params.password || '');
    }

    if (action === 'accessStatus') {
      const identity = verifyFirebaseToken(params.idToken || '');
      const role = getAccountRole(identity, params.idToken || '');
      return json({
        success: true,
        authVersion: AUTH_VERSION,
        allowed: !!role,
        isAdmin: role === 'admin'
      });
    }

    const access = resolveAccess(params);
    if (!access.allowed) {
      return json({ success: false, authVersion: AUTH_VERSION, error: 'Аккаунт не подтверждён для Матцентра' });
    }
    const isAdmin = access.role === 'admin';

    if (action === 'changeSubject') {
      if (!isAdmin) return json({ success: false, error: 'Недостаточно прав' });
      if (!e.postData || !e.postData.contents || e.queryString) return json({ success: false, error: 'Требуется POST' });
      return changeSubject(params);
    }

    if (action === 'changeStatus') {
      if (!isAdmin) return json({ success: false, error: 'Недостаточно прав' });
      return changeStatus(params.taskNumber, params.newStatus, params.grade, params.taskId);
    }

    if (action === 'setHint') {
      if (!isAdmin) return json({ success: false, error: 'Недостаточно прав' });
      return setHint(params.taskNumber, params.hintText || '', params.grade, params.taskId);
    }

    if (action === 'campTasks') {
      return getTasks(isAdmin, getCamp2026Sheets());
    }
    if (action === 'academicYearTasks') {
      return getTasks(isAdmin, getAcademicYearSheets());
    }

    if (action) {
      return json({ success: false, authVersion: AUTH_VERSION, error: 'Неизвестное действие: ' + action });
    }

    return getTasks(isAdmin);
  } catch (err) {
    return json({ success: false, error: String(err && err.message || err) });
  }
}

// === Чтение задач =========================================================
function getTasks(isAdmin, selectedSheets) {
  const tasks = [];
  const sheets = selectedSheets || getTaskSheets();

  sheets.forEach(function (sheet) {
    const values = getSheetValues(sheet);
    if (values.length < 2) return;

    const headers = values[0].map(function (h) { return String(h || '').trim(); });
    const headerKeys = headers.map(headerToKey);
    const inferredGrade = inferGradeFromSheetName(sheet.getName());

    const sheetTasks = [];
    const legacyHints = {};

    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      const task = {};

      headerKeys.forEach(function (key, j) {
        if (!key) return;
        const val = row[j];
        task[key] = (val === '' || val === null || val === undefined) ? '' : String(val).trim();
      });

      // В старых таблицах номер иногда находился только в NumberText.
      const taskNumber = task.number || task.numberText;
      if (!taskNumber) continue;

      const description = String(task.description || '').trim();
      const status = String(task.status || '').trim();

      // В таблице 2025/2026 ниже основного массива находится небольшой
      // справочник «номер → подсказка». Его строки используют первые две
      // колонки и раньше ошибочно становились пустыми задачами. Сохраняем
      // содержательные строки как подсказки, а все строки без условия не
      // включаем в выдачу.
      if (!description) {
        if (isLegacyHintValue(status)) legacyHints[String(taskNumber).trim()] = status;
        continue;
      }

      task.number = taskNumber;
      if (!task.numberText) task.numberText = taskNumber;
      task.grade = normalizeGrade(task.grade, inferredGrade);
      task.sourceSheet = sheet.getName();
      sheetTasks.push(task);
    }

    sheetTasks.forEach(function (task) {
      const legacyHint = legacyHints[String(task.number || task.numberText || '').trim()];
      if (!task.hint && legacyHint) task.hint = legacyHint;
      tasks.push(task);
    });
  });

  return json({
    success: true,
    count: tasks.length,
    isAdmin: isAdmin,
    sheets: sheets.map(function (sheet) { return sheet.getName(); }),
    tasks: tasks
  });
}

// === Изменение типа задачи =================================================
function changeSubject(params) {
  const subject = params.newSubject;
  if (['Г', 'КГ', 'К', 'АТЧ', 'МатАн', 'ЛА', 'Др', ''].indexOf(subject) === -1 ||
      !params.taskNumber || !params.grade || !params.sourceSheet) {
    return json({ success: false, error: 'Проверьте тип и номер задачи' });
  }

  // Serialize header creation and reject ambiguous rows, including legacy hint rows.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    let sheets;
    if (params.source === 'academicYearTasks') sheets = getAcademicYearSheets();
    else if (params.source === 'campTasks') sheets = getCamp2026Sheets();
    else if (params.source === 'tasks') sheets = getTaskSheets();
    else return json({ success: false, error: 'Неизвестный источник задач' });

    const matches = [];
    sheets.forEach(function (sheet) {
      if (sheet.getName() !== params.sourceSheet) return;
      const rows = getSheetValues(sheet);
      if (rows.length < 2) return;
      const keys = rows[0].map(headerToKey);
      const inferred = inferGradeFromSheetName(sheet.getName());
      for (let i = 1; i < rows.length; i++) {
        const read = key => String(rows[i][keys.indexOf(key)] || '').trim();
        if (!read('description') || read('taskId') !== (params.taskId || '')) continue;
        if ((read('numberText') || read('number')) !== String(params.taskNumber)) continue;
        if (normalizeGrade(read('grade'), inferred) !== params.grade) continue;
        matches.push({ sheet: sheet, row: i + 1, keys: keys });
      }
    });
    if (matches.length !== 1) return json({ success: false, error: 'Не удалось однозначно определить строку задачи' });

    const { sheet, row, keys } = matches[0];
    let column = keys.indexOf('subject') + 1;
    if (!column) {
      column = sheet.getLastColumn() + 1;
      if (column > sheet.getMaxColumns()) sheet.insertColumnAfter(column - 1);
      sheet.getRange(1, column).setValue('Тип задачи');
    } else if (column !== keys.lastIndexOf('subject') + 1) {
      return json({ success: false, error: 'Несколько колонок типа задачи' });
    }
    const cell = sheet.getRange(row, column);
    if (cell.getFormula()) return json({ success: false, error: 'В ячейке типа задачи находится формула' });
    cell.setValue(subject);
    SpreadsheetApp.flush();
    const saved = cell.getDisplayValue();
    return json({ success: saved === subject, subject: saved });
  } finally {
    lock.releaseLock();
  }
}

// === Изменение статуса =====================================================
function changeStatus(taskNumber, newStatus, grade, taskId) {
  if (!taskNumber) return json({ success: false, error: 'taskNumber обязателен' });

  const found = findTaskLocation(taskNumber, grade, taskId);
  if (found.error) return json({ success: false, error: found.error });

  const statusCol = findColumnByKey(found.headers, 'status');
  if (statusCol === -1) return json({ success: false, error: 'Колонка Status не найдена' });

  found.sheet.getRange(found.rowIndex + 1, statusCol + 1).setValue(newStatus || '');
  return json({ success: true });
}

function requestParams(e) {
  const params = Object.assign({}, (e && e.parameter) ? e.parameter : {});
  const raw = e && e.postData && e.postData.contents;
  if (!raw) return params;
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === 'object') Object.assign(params, body);
  } catch (_) {}
  return params;
}

function authorizeAccount(idToken, password) {
  const identity = verifyFirebaseToken(idToken);
  const cache = CacheService.getScriptCache();
  const failedKey = FAILED_PREFIX + identity.uid;
  const failed = Number(cache.get(failedKey) || 0);
  if (failed >= 8) throw new Error('Слишком много попыток. Повторите через 15 минут');

  const properties = PropertiesService.getScriptProperties();
  const userPassword = properties.getProperty('MATCENTER_USER_PASSWORD') || '';
  const adminPassword = properties.getProperty('MATCENTER_ADMIN_PASSWORD') || '';
  let role = '';
  if (adminPassword && secureEqual(password, adminPassword)) role = 'admin';
  else if (userPassword && secureEqual(password, userPassword)) role = 'user';

  if (!role) {
    cache.put(failedKey, String(failed + 1), 900);
    throw new Error('Неверный пароль');
  }

  cache.remove(failedKey);
  properties.setProperty(ACCESS_PREFIX + identity.uid, role);
  role = getAccountRole(identity, idToken) || role;
  return json({
    success: true,
    authVersion: AUTH_VERSION,
    allowed: true,
    isAdmin: role === 'admin'
  });
}

function resolveAccess(params) {
  if (!params.idToken) return { allowed: false, role: '' };
  const identity = verifyFirebaseToken(params.idToken);
  const role = getAccountRole(identity, params.idToken);
  return { allowed: !!role, role: role, uid: identity.uid };
}

function getAccountRole(identityOrUid, idToken) {
  const identity = typeof identityOrUid === 'object'
    ? identityOrUid
    : { uid: String(identityOrUid || ''), email: '' };
  // Владелец проекта всегда имеет обе административные роли. Это правило
  // дублируется в Firebase Rules, поэтому одной клиентской проверки недостаточно.
  if (identity.uid === SITE_OWNER_UID) return 'admin';
  if (idToken && hasFirebaseMatcenterAdminRole(identity.uid, idToken)) return 'admin';

  return PropertiesService.getScriptProperties().getProperty(ACCESS_PREFIX + identity.uid) || '';
}

function hasFirebaseMatcenterAdminRole(uid, idToken) {
  if (!uid || !idToken) return false;
  const properties = PropertiesService.getScriptProperties();
  const databaseUrl = String(
    properties.getProperty('FIREBASE_DATABASE_URL') || DEFAULT_FIREBASE_DATABASE_URL
  ).replace(/\/$/, '');

  try {
    const response = UrlFetchApp.fetch(
      databaseUrl + '/adminRoles/' + encodeURIComponent(uid) + '/matcenterAdmin.json?auth=' + encodeURIComponent(idToken),
      { method: 'get', muteHttpExceptions: true }
    );
    return response.getResponseCode() === 200 && JSON.parse(response.getContentText() || 'false') === true;
  } catch (_) {
    // Сбой проверки роли не должен лишать пользователя обычного доступа.
    return false;
  }
}

/**
 * Запустите эту функцию один раз вручную из редактора Apps Script после
 * перехода на v2. Так Google покажет владельцу диалог для выдачи разрешения
 * script.external_request, которое нужно для проверки Firebase ID token.
 */
function authorizeExternalRequests() {
  const apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_WEB_API_KEY');
  if (!apiKey) throw new Error('Сначала задайте FIREBASE_WEB_API_KEY в Script properties');

  const response = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: 'permission-check' }),
      muteHttpExceptions: true
    }
  );
  Logger.log('Разрешение внешних запросов выдано. Проверочный HTTP-код: ' + response.getResponseCode());
  return 'Готово: внешние запросы разрешены';
}

function verifyFirebaseToken(idToken) {
  if (!idToken) throw new Error('Сначала войдите в аккаунт');
  const apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_WEB_API_KEY');
  if (!apiKey) throw new Error('На сервере не задан FIREBASE_WEB_API_KEY');

  const response = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: idToken }),
      muteHttpExceptions: true
    }
  );
  if (response.getResponseCode() !== 200) throw new Error('Сессия аккаунта истекла. Войдите снова');
  const payload = JSON.parse(response.getContentText() || '{}');
  const user = payload.users && payload.users[0];
  if (!user || !user.localId) throw new Error('Не удалось проверить аккаунт');
  return {
    uid: user.localId,
    email: user.email || '',
    emailVerified: user.emailVerified === true
  };
}

// The short code proves access to the mailbox. Firebase owns and consumes the
// underlying single-use verification token. Neither code is returned to the browser.
function accountEmailCode(action, params) {
  let identity;
  try { identity = verifyFirebaseToken(params.idToken); }
  catch (_) { return { success: false, reason: 'session' }; }
  if (!identity.email) return { success: false, reason: 'no_email' };
  if (identity.emailVerified) return { success: true, verified: true };
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, identity.email.toLowerCase());
  const key = 'account-email:' + Utilities.base64EncodeWebSafe(digest);
  try {
    return action === 'requestEmailCode'
      ? requestAccountEmailCode(key, identity)
      : confirmAccountEmailCode(key, identity, params.code, params.idToken);
  } catch (_) {
    return { success: false, reason: 'unavailable' };
  }
}

// Script Properties keep an unexpired challenge through cache eviction or a
// cold start. Only verification records are inspected during hourly cleanup.
function editEmailChallenge(key, edit) {
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const properties = PropertiesService.getScriptProperties();
    const now = Date.now();
    const sweep = 'ACCOUNT_EMAIL_NEXT_CLEANUP';
    if (Number(properties.getProperty(sweep) || 0) <= now) {
      properties.getKeys().filter(function (name) { return name.indexOf('account-email:') === 0; }).forEach(function (name) {
        const saved = JSON.parse(properties.getProperty(name) || '{}');
        if (!(saved.keepUntil > now)) properties.deleteProperty(name);
      });
      properties.setProperty(sweep, String(now + 3600000));
    }
    const previous = properties.getProperty(key);
    const record = JSON.parse(previous || '{}');
    if (record.challenge && record.challenge.expires <= now) delete record.challenge;
    const result = edit(record, now);
    if (record.sends && record.sends.length) {
      record.keepUntil = record.sends[record.sends.length - 1] + 3600000;
      if (record.keepUntil <= now) properties.deleteProperty(key);
      else if (previous !== JSON.stringify(record)) properties.setProperty(key, JSON.stringify(record));
    }
    return result;
  } finally { lock.releaseLock(); }
}

function verificationApi(action, payload, privileged) {
  const properties = PropertiesService.getScriptProperties();
  const project = properties.getProperty('FIREBASE_PROJECT_ID') || 'almanion-70120';
  const base = 'https://identitytoolkit.googleapis.com/v1/';
  const url = privileged
    ? base + 'projects/' + encodeURIComponent(project) + '/accounts:' + action
    : base + 'accounts:' + action + '?key=' + encodeURIComponent(properties.getProperty('FIREBASE_WEB_API_KEY'));
  const response = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: privileged ? { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': project } : {},
    payload: JSON.stringify(payload)
  });
  if (response.getResponseCode() !== 200) throw new Error('Identity service unavailable');
  return JSON.parse(response.getContentText());
}

function mailboxDigits(secret, identity) {
  const bytes = Utilities.computeHmacSha256Signature(identity.uid + '|' + identity.email.toLowerCase(), secret);
  const value = bytes.slice(0, 4).reduce(function (sum, byte) { return sum * 256 + (byte & 255); }, 0);
  return ('000000' + (value % 1000000)).slice(-6);
}

function verificationMailConnection() {
  const properties = PropertiesService.getScriptProperties();
  const url = properties.getProperty('ALMANION_MAIL_URL') || '';
  const key = properties.getProperty('ALMANION_MAIL_KEY') || '';
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) && key.length >= 32 ? { url, key } : null;
}

function contactVerificationMailer(connection, fields) {
  const message = JSON.stringify(Object.assign({ version: 1, time: Date.now() }, fields));
  const signature = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(message, connection.key)).replace(/=+$/, '');
  const response = UrlFetchApp.fetch(connection.url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ message, signature })
  });
  if (response.getResponseCode() !== 200) throw new Error('Mail service unavailable');
  return JSON.parse(response.getContentText());
}

function requestAccountEmailCode(key, identity) {
  const connection = verificationMailConnection();
  if (!connection) return { success: false, reason: 'unavailable' };
  const reservation = Utilities.getUuid();
  const held = editEmailChallenge(key, function (record, now) {
    if (record.checking && record.checking > now) return { success: false, reason: 'busy' };
    const sends = (record.sends || []).filter(function (time) { return time > now - 3600000; });
    const waitUntil = Math.max((sends[sends.length - 1] || 0) + 60000, sends.length >= 5 ? sends[0] + 3600000 : 0);
    if (waitUntil > now) return { success: false, reason: 'rate', retryAfter: Math.ceil((waitUntil - now) / 1000) };
    record.sends = sends.concat(now);
    record.reservation = reservation;
    return { success: true };
  });
  if (!held.success) return held;
  const generated = verificationApi('sendOobCode', { requestType: 'VERIFY_EMAIL', email: identity.email, returnOobLink: true }, true);
  const match = /[?&]oobCode=([^&#]+)/.exec(generated.oobLink || '');
  if (!match) throw new Error('Missing email action');
  const secret = decodeURIComponent(match[1]);
  const code = mailboxDigits(secret, identity);
  const stored = editEmailChallenge(key, function (record, now) {
    if (record.reservation !== reservation || record.checking > now) return null;
    const previous = record.challenge;
    record.challenge = { uid: identity.uid, secret: secret, expires: now + 600000, attempts: 0 };
    return { previous };
  });
  if (!stored) return { success: false, reason: 'busy' };
  let delivery;
  try {
    delivery = contactVerificationMailer(connection, { action: 'send', id: reservation, to: identity.email, code });
  } catch (_) {
    // The mailer may already have sent the code if its response was lost.
    return { success: false, reason: 'delivery' };
  }
  if (delivery.success === true) return { success: true, retryAfter: 60 };
  editEmailChallenge(key, function (record, now) {
    if (!record.challenge || record.challenge.secret !== secret || record.checking > now) return;
    if (stored.previous && stored.previous.expires > now) record.challenge = stored.previous;
    else delete record.challenge;
  });
  return { success: false, reason: delivery.reason === 'mail_quota' ? 'mail_quota' : 'delivery' };
}

function confirmAccountEmailCode(key, identity, code, idToken) {
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) return { success: false, reason: 'wrong_code' };
  const check = editEmailChallenge(key, function (record, now) {
    const challenge = record.challenge;
    if (!challenge || challenge.uid !== identity.uid || challenge.expires <= now) return { success: false, reason: 'expired' };
    if (record.checking > now) return { success: false, reason: 'busy' };
    if (code !== mailboxDigits(challenge.secret, identity)) {
      if (++challenge.attempts < 5) return { success: false, reason: 'wrong_code' };
      delete record.challenge;
      return { success: false, reason: 'attempts' };
    }
    record.checking = now + 60000;
    return { success: true, secret: challenge.secret };
  });
  if (!check.success) return check;
  let applied = false;
  try {
    const updated = verificationApi('update', { oobCode: check.secret }, false);
    if (updated.localId !== identity.uid || updated.emailVerified !== true) {
      const actual = verifyFirebaseToken(idToken);
      if (actual.uid !== identity.uid || actual.email !== identity.email || !actual.emailVerified) throw new Error('Email verification failed');
    }
    applied = true;
    return { success: true, verified: true };
  } finally {
    editEmailChallenge(key, function (record) {
      if (record.challenge && record.challenge.secret === check.secret) {
        delete record.checking;
        if (applied) delete record.challenge;
      }
    });
  }
}

function requireSiteOwner(idToken) {
  const identity = verifyFirebaseToken(idToken);
  if (identity.uid !== SITE_OWNER_UID) {
    throw new Error('Действие доступно только владельцу сайта');
  }
  return identity;
}

function requireEnglishAccess(idToken) {
  const identity = verifyFirebaseToken(idToken);
  if (identity.uid === SITE_OWNER_UID) return identity;

  const uid = String(identity.uid || '');
  const properties = PropertiesService.getScriptProperties();
  const databaseUrl = String(
    properties.getProperty('FIREBASE_DATABASE_URL') || DEFAULT_FIREBASE_DATABASE_URL
  ).replace(/\/$/, '');
  const response = UrlFetchApp.fetch(
    databaseUrl + '/adminRoles/' + encodeURIComponent(uid) + '/englishAccess.json?auth=' + encodeURIComponent(idToken),
    { method: 'get', muteHttpExceptions: true }
  );
  const allowed = response.getResponseCode() === 200
    && JSON.parse(response.getContentText() || 'false') === true;
  if (!allowed) throw new Error('English section access has not been granted for this account');
  return identity;
}

function translateEnglish(params) {
  const idToken = String(params.idToken || '');
  const identity = requireEnglishAccess(idToken);
  const text = String(params.text || '').trim();
  if (!text) throw new Error('Enter English text to translate');
  if (text.length > 5000) throw new Error('The text is too long. The limit is 5,000 characters');

  const properties = PropertiesService.getScriptProperties();
  const authKey = String(properties.getProperty('DEEPL_API_KEY') || '').trim();
  if (!authKey) throw new Error('DeepL has not been configured on the server yet');

  // Простое серверное ограничение защищает личную квоту от случайного цикла
  // запросов на клиенте. Счётчик живёт десять минут и не хранит текст.
  const cache = CacheService.getScriptCache();
  const rateKey = 'DEEPL_REQUESTS_' + identity.uid;
  const requestCount = Number(cache.get(rateKey) || 0);
  if (requestCount >= 45) throw new Error('Too many translation requests. Try again in a few minutes');
  cache.put(rateKey, String(requestCount + 1), 600);

  const configuredBase = String(properties.getProperty('DEEPL_API_URL') || '').trim().replace(/\/$/, '');
  const apiBase = configuredBase || (/\:fx$/i.test(authKey)
    ? 'https://api-free.deepl.com'
    : 'https://api.deepl.com');
  if (!/^https:\/\/api(?:-free)?\.deepl\.com$/i.test(apiBase)) {
    throw new Error('DEEPL_API_URL must point to the official DeepL API');
  }

  const response = fetchDeepLWithRetry(apiBase + '/v2/translate', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'DeepL-Auth-Key ' + authKey },
    payload: JSON.stringify({
      text: [text],
      source_lang: 'EN',
      target_lang: 'RU',
      preserve_formatting: true
    }),
    muteHttpExceptions: true
  });
  const responseCode = response.getResponseCode();
  let payload = {};
  try { payload = JSON.parse(response.getContentText() || '{}'); } catch (_) {}
  const translated = payload.translations && payload.translations[0] && payload.translations[0].text;
  if (responseCode < 200 || responseCode >= 300 || !translated) {
    if (responseCode === 403) throw new Error('DeepL rejected the API key or plan');
    if (responseCode === 456) throw new Error('The DeepL character quota has been reached');
    if (responseCode === 429) throw new Error('DeepL is temporarily limiting requests. Wait a minute and try again');
    throw new Error('DeepL translation failed (HTTP ' + responseCode + ')');
  }

  return json({
    success: true,
    translation: String(translated),
    detectedSourceLanguage: String(payload.translations[0].detected_source_language || 'EN')
  });
}

function fetchDeepLWithRetry(url, options) {
  const retryDelays = [500, 1500, 3500];
  let response = null;

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();
    // DeepL рекомендует повторять 429 и временные 5xx с экспоненциальной
    // задержкой. Ошибки ключа и квоты, напротив, повторять бессмысленно.
    if (code !== 429 && (code < 500 || code >= 600)) return response;
    if (attempt === retryDelays.length) return response;

    let delay = retryDelays[attempt];
    try {
      const headers = response.getAllHeaders ? response.getAllHeaders() : {};
      const retryAfter = Number(headers['Retry-After'] || headers['retry-after'] || 0);
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        delay = Math.min(8000, Math.max(delay, retryAfter * 1000));
      }
    } catch (_) {}
    Utilities.sleep(delay);
  }
  return response;
}

// === Telegram-напоминания личного планировщика ================================
// Токен бота и chat ID хранятся только в Script Properties. Браузер передаёт
// ограниченный снимок ближайших напоминаний после проверки Firebase ID token.
// Пятиминутный trigger работает без открытой вкладки и не получает доступ к Firebase.

function plannerTelegramStatus() {
  const properties = PropertiesService.getScriptProperties();
  const config = plannerTelegramConfig(false);
  let queueData = { reminders: [], lastSyncAt: 0 };
  let queueError = '';
  try {
    queueData = readPlannerTelegramQueue();
  } catch (err) {
    queueError = safePlannerTelegramError(err);
  }
  const sent = readPlannerTelegramSent();
  const pendingCount = queueData.reminders.filter(function (item) { return !sent[item.key]; }).length;
  return {
    success: true,
    ready: config.ready,
    enabled: properties.getProperty(PLANNER_TELEGRAM_ENABLED) === 'true',
    triggerInstalled: hasPlannerTelegramTrigger(),
    pendingCount: pendingCount,
    lastSyncAt: Number(queueData.lastSyncAt || 0),
    lastSendAt: Number(properties.getProperty(PLANNER_TELEGRAM_LAST_SEND_AT) || 0),
    lastError: queueError || String(properties.getProperty(PLANNER_TELEGRAM_LAST_ERROR) || '')
  };
}

function plannerTelegramSync(reminders) {
  if (!Array.isArray(reminders)) throw new Error('reminders должен быть массивом');
  if (reminders.length > PLANNER_TELEGRAM_MAX_REMINDERS) {
    throw new Error('Слишком много напоминаний. Максимум: ' + PLANNER_TELEGRAM_MAX_REMINDERS);
  }

  return withPlannerTelegramLock(function () {
    const now = Date.now();
    const unique = {};
    reminders.forEach(function (raw, index) {
      const item = normalizePlannerTelegramReminder(raw, index, now);
      if (item && !unique[item.key]) unique[item.key] = item;
    });
    const sent = readPlannerTelegramSent();
    const normalized = Object.keys(unique).map(function (key) { return unique[key]; })
      .filter(function (item) { return !sent[item.key]; })
      .sort(function (left, right) { return left.sendAt - right.sendAt || left.title.localeCompare(right.title, 'ru'); });
    if (plannerTelegramUtf8Bytes(JSON.stringify(normalized)) > PLANNER_TELEGRAM_MAX_QUEUE_BYTES) {
      throw new Error('Снимок напоминаний слишком велик');
    }

    savePlannerTelegramQueue(normalized, now);
    PropertiesService.getScriptProperties().deleteProperty(PLANNER_TELEGRAM_LAST_ERROR);
    return Object.assign(plannerTelegramStatus(), {
      synced: true,
      acceptedCount: normalized.length
    });
  });
}

function plannerTelegramTest() {
  return withPlannerTelegramLock(function () {
    plannerTelegramConfig(true);
    sendPlannerTelegramMessage(
      '✅ Telegram подключён к Almanion.\n\nТестовое сообщение доставлено; напоминания можно включать в планировщике.'
    );
    PropertiesService.getScriptProperties().deleteProperty(PLANNER_TELEGRAM_LAST_ERROR);
    return Object.assign(plannerTelegramStatus(), { tested: true });
  });
}

function plannerTelegramEnable() {
  return withPlannerTelegramLock(function () {
    plannerTelegramConfig(true);
    ensureSinglePlannerTelegramTrigger();
    PropertiesService.getScriptProperties().setProperty(PLANNER_TELEGRAM_ENABLED, 'true');
    return plannerTelegramStatus();
  });
}

function plannerTelegramDisable() {
  return withPlannerTelegramLock(function () {
    const properties = PropertiesService.getScriptProperties();
    properties.setProperty(PLANNER_TELEGRAM_ENABLED, 'false');
    removePlannerTelegramTriggers();
    clearPlannerTelegramQueue();
    properties.deleteProperty(PLANNER_TELEGRAM_SENT);
    properties.deleteProperty(PLANNER_TELEGRAM_LAST_ERROR);
    return plannerTelegramStatus();
  });
}

/**
 * Ручная запасная установка. Её можно один раз запустить из редактора Apps Script,
 * если Google попросит отдельно разрешить создание временных триггеров.
 */
function installPlannerTelegramTrigger() {
  plannerTelegramConfig(true);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSinglePlannerTelegramTrigger();
    PropertiesService.getScriptProperties().setProperty(PLANNER_TELEGRAM_ENABLED, 'true');
    return plannerTelegramStatus();
  } finally {
    lock.releaseLock();
  }
}

/** Запускается единственным time-driven trigger каждые пять минут. */
function runPlannerTelegramReminders() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty(PLANNER_TELEGRAM_ENABLED) !== 'true') return;
    plannerTelegramConfig(true);

    const queueData = readPlannerTelegramQueue();
    const sent = readPlannerTelegramSent();
    const now = Date.now();
    const due = [];
    const future = [];
    queueData.reminders.forEach(function (item) {
      if (sent[item.key]) return;
      if (item.sendAt < now - PLANNER_TELEGRAM_LATE_WINDOW_MS) return;
      if (item.sendAt <= now) due.push(item);
      else future.push(item);
    });

    if (!due.length) {
      if (future.length !== queueData.reminders.length) {
        savePlannerTelegramQueue(future, queueData.lastSyncAt);
        savePlannerTelegramSent(sent, now);
      }
      return;
    }

    due.sort(function (left, right) { return left.eventAt - right.eventAt || left.title.localeCompare(right.title, 'ru'); });
    sendPlannerTelegramMessage(formatPlannerTelegramReminderMessage(due));
    due.forEach(function (item) { sent[item.key] = now; });
    savePlannerTelegramSent(sent, now);
    savePlannerTelegramQueue(future, queueData.lastSyncAt);
    properties.deleteProperty(PLANNER_TELEGRAM_LAST_ERROR);
  } catch (err) {
    PropertiesService.getScriptProperties().setProperty(
      PLANNER_TELEGRAM_LAST_ERROR,
      safePlannerTelegramError(err)
    );
    console.error('Planner Telegram reminder failed: ' + safePlannerTelegramError(err));
  } finally {
    lock.releaseLock();
  }
}

function normalizePlannerTelegramReminder(raw, index, now) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Некорректное напоминание №' + (index + 1));
  }
  const id = String(raw.id || '').trim();
  const title = String(raw.title || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sendAt = Number(raw.sendAt);
  const eventAt = Number(raw.eventAt);
  if (!/^[a-zA-Z0-9_.:@-]{1,220}$/.test(id)) throw new Error('Некорректный id напоминания №' + (index + 1));
  if (!title || title.length > 160) throw new Error('Некорректное название напоминания №' + (index + 1));
  if (!Number.isSafeInteger(sendAt) || !Number.isSafeInteger(eventAt)) {
    throw new Error('Некорректное время напоминания №' + (index + 1));
  }
  if (sendAt > now + PLANNER_TELEGRAM_MAX_FUTURE_MS) {
    throw new Error('Напоминание №' + (index + 1) + ' находится слишком далеко в будущем');
  }
  if (eventAt < sendAt || eventAt - sendAt > PLANNER_TELEGRAM_MAX_LEAD_MS) {
    throw new Error('Некорректный интервал напоминания №' + (index + 1));
  }
  // Уже безнадёжно просроченные записи не возвращаем в новую полную очередь.
  if (sendAt < now - PLANNER_TELEGRAM_LATE_WINDOW_MS) return null;
  return {
    id: id,
    title: title,
    sendAt: sendAt,
    eventAt: eventAt,
    key: plannerTelegramFingerprint(id + '\n' + title + '\n' + sendAt + '\n' + eventAt)
  };
}

function plannerTelegramConfig(requireReady) {
  const properties = PropertiesService.getScriptProperties();
  const token = String(properties.getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
  const chatId = String(properties.getProperty('TELEGRAM_CHAT_ID') || '').trim();
  const validToken = /^\d{5,20}:[a-zA-Z0-9_-]{20,}$/.test(token);
  const validChatId = /^-?\d{5,20}$/.test(chatId);
  if (requireReady && (!validToken || !validChatId)) {
    throw new Error('Задайте корректные TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в Script Properties');
  }
  return { ready: validToken && validChatId, token: token, chatId: chatId };
}

function sendPlannerTelegramMessage(text) {
  const config = plannerTelegramConfig(true);
  const properties = PropertiesService.getScriptProperties();
  const lastSendAt = Number(properties.getProperty(PLANNER_TELEGRAM_LAST_SEND_AT) || 0);
  const waitMs = 1100 - (Date.now() - lastSendAt);
  if (waitMs > 0) Utilities.sleep(waitMs);

  let response;
  try {
    response = UrlFetchApp.fetch('https://api.telegram.org/bot' + config.token + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: config.chatId,
        text: String(text || '').slice(0, 4096),
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
  } catch (err) {
    // Не позволяем UrlFetch-исключению вернуть URL с токеном в ответ Web app.
    throw new Error('Telegram недоступен: ' + safePlannerTelegramError(err));
  }
  const code = response.getResponseCode();
  let payload = {};
  try { payload = JSON.parse(response.getContentText() || '{}'); } catch (_) {}
  if (code < 200 || code >= 300 || payload.ok !== true) {
    const retryAfter = Number(payload.parameters && payload.parameters.retry_after || 0);
    const reason = String(payload.description || ('HTTP ' + code)).slice(0, 180);
    throw new Error(safePlannerTelegramError(
      'Telegram: ' + reason + (retryAfter > 0 ? ' (повтор через ' + retryAfter + ' с)' : '')
    ));
  }
  properties.setProperty(PLANNER_TELEGRAM_LAST_SEND_AT, String(Date.now()));
  return payload.result || true;
}

function formatPlannerTelegramReminderMessage(items) {
  const heading = items.length === 1 ? '🔔 Напоминание' : '🔔 Напоминания';
  const lines = [heading, ''];
  let shown = 0;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const when = Utilities.formatDate(new Date(item.eventAt), 'Europe/Moscow', 'dd.MM в HH:mm');
    const line = '• ' + when + ' — ' + item.title;
    if (lines.join('\n').length + line.length + 32 > 3800) break;
    lines.push(line);
    shown += 1;
  }
  if (shown < items.length) lines.push('• …и ещё ' + (items.length - shown));
  lines.push('', 'Открыть план: https://almanion.github.io/planner.html');
  return lines.join('\n');
}

function readPlannerTelegramQueue() {
  const properties = PropertiesService.getScriptProperties();
  const rawMeta = properties.getProperty(PLANNER_TELEGRAM_QUEUE_META);
  if (!rawMeta) return { reminders: [], lastSyncAt: 0 };
  let meta;
  try { meta = JSON.parse(rawMeta); } catch (_) { throw new Error('Повреждены метаданные очереди Telegram'); }
  if (
    !meta || !/^[a-f0-9]{12}$/.test(String(meta.generation || '')) ||
    !Number.isInteger(meta.chunks) || meta.chunks < 0 || meta.chunks > 100
  ) throw new Error('Повреждены метаданные очереди Telegram');

  let reminders = [];
  for (let index = 0; index < meta.chunks; index++) {
    const rawChunk = properties.getProperty(plannerTelegramChunkKey(meta.generation, index));
    if (!rawChunk) throw new Error('Не найден фрагмент очереди Telegram');
    let chunk;
    try { chunk = JSON.parse(rawChunk); } catch (_) { throw new Error('Повреждён фрагмент очереди Telegram'); }
    if (!Array.isArray(chunk)) throw new Error('Повреждён фрагмент очереди Telegram');
    reminders = reminders.concat(chunk);
  }
  if (reminders.length !== Number(meta.count || 0) || reminders.length > PLANNER_TELEGRAM_MAX_REMINDERS) {
    throw new Error('Нарушена целостность очереди Telegram');
  }
  return { reminders: reminders, lastSyncAt: Number(meta.lastSyncAt || 0) };
}

function savePlannerTelegramQueue(reminders, lastSyncAt) {
  const properties = PropertiesService.getScriptProperties();
  const chunks = packPlannerTelegramQueue(reminders);
  const generation = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toLowerCase();
  const values = {};
  chunks.forEach(function (chunk, index) {
    values[plannerTelegramChunkKey(generation, index)] = chunk;
  });
  if (Object.keys(values).length) properties.setProperties(values, false);
  properties.setProperty(PLANNER_TELEGRAM_QUEUE_META, JSON.stringify({
    version: 1,
    generation: generation,
    chunks: chunks.length,
    count: reminders.length,
    lastSyncAt: Number(lastSyncAt || Date.now())
  }));

  // Метаданные уже указывают на новое поколение, поэтому старые фрагменты
  // можно удалить без риска оставить trigger с частично записанной очередью.
  properties.getKeys().forEach(function (key) {
    if (key.indexOf(PLANNER_TELEGRAM_QUEUE_PREFIX) === 0 && key.indexOf(PLANNER_TELEGRAM_QUEUE_PREFIX + generation + '_') !== 0) {
      properties.deleteProperty(key);
    }
  });
}

function packPlannerTelegramQueue(reminders) {
  const chunks = [];
  let current = [];
  reminders.forEach(function (item) {
    const candidate = current.concat([item]);
    if (plannerTelegramUtf8Bytes(JSON.stringify(candidate)) <= PLANNER_TELEGRAM_CHUNK_BYTES) {
      current = candidate;
      return;
    }
    if (!current.length) throw new Error('Напоминание не помещается в безопасный фрагмент очереди');
    chunks.push(JSON.stringify(current));
    current = [item];
  });
  if (current.length) chunks.push(JSON.stringify(current));
  return chunks;
}

function clearPlannerTelegramQueue() {
  const properties = PropertiesService.getScriptProperties();
  properties.deleteProperty(PLANNER_TELEGRAM_QUEUE_META);
  properties.getKeys().forEach(function (key) {
    if (key.indexOf(PLANNER_TELEGRAM_QUEUE_PREFIX) === 0) properties.deleteProperty(key);
  });
}

function plannerTelegramChunkKey(generation, index) {
  return PLANNER_TELEGRAM_QUEUE_PREFIX + generation + '_' + index;
}

function readPlannerTelegramSent() {
  const raw = PropertiesService.getScriptProperties().getProperty(PLANNER_TELEGRAM_SENT);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function savePlannerTelegramSent(sent, now) {
  const cutoff = Number(now || Date.now()) - 7 * 24 * 60 * 60 * 1000;
  const entries = Object.keys(sent || {}).map(function (key) { return [key, Number(sent[key] || 0)]; })
    .filter(function (entry) { return /^[a-f0-9]{16}$/.test(entry[0]) && entry[1] >= cutoff; })
    .sort(function (left, right) { return right[1] - left[1]; });
  const compact = {};
  for (let index = 0; index < entries.length; index++) {
    compact[entries[index][0]] = entries[index][1];
    if (plannerTelegramUtf8Bytes(JSON.stringify(compact)) > PLANNER_TELEGRAM_CHUNK_BYTES) {
      delete compact[entries[index][0]];
      break;
    }
  }
  PropertiesService.getScriptProperties().setProperty(PLANNER_TELEGRAM_SENT, JSON.stringify(compact));
}

function plannerTelegramFingerprint(value) {
  return Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value || ''),
    Utilities.Charset.UTF_8
  ).slice(0, 8).map(function (byte) { return ('0' + ((byte + 256) % 256).toString(16)).slice(-2); }).join('');
}

function plannerTelegramUtf8Bytes(value) {
  return Utilities.newBlob(String(value || ''), 'text/plain').getBytes().length;
}

function hasPlannerTelegramTrigger() {
  return ScriptApp.getProjectTriggers().some(function (trigger) {
    return trigger.getHandlerFunction() === PLANNER_TELEGRAM_TRIGGER_HANDLER;
  });
}

function ensureSinglePlannerTelegramTrigger() {
  const matching = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === PLANNER_TELEGRAM_TRIGGER_HANDLER;
  });
  matching.slice(1).forEach(function (trigger) { ScriptApp.deleteTrigger(trigger); });
  if (!matching.length) {
    ScriptApp.newTrigger(PLANNER_TELEGRAM_TRIGGER_HANDLER).timeBased().everyMinutes(5).create();
  }
}

function removePlannerTelegramTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === PLANNER_TELEGRAM_TRIGGER_HANDLER) ScriptApp.deleteTrigger(trigger);
  });
}

function withPlannerTelegramLock(callback) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Сервис напоминаний занят. Повторите через несколько секунд');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function safePlannerTelegramError(error) {
  const config = plannerTelegramConfig(false);
  let message = String(error && error.message || error || 'Неизвестная ошибка');
  if (config.token) message = message.split(config.token).join('[token]');
  if (config.chatId) message = message.split(config.chatId).join('[chat]');
  return message.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300);
}

// === Публикация конспектов в GitHub =======================================
function noteManifestEntryId(entry) {
  return typeof entry === 'string' ? entry : entry && entry.id;
}

function validateNoteManifest(manifest, subject) {
  if (!manifest || manifest.subject !== subject || !Array.isArray(manifest.sections)) {
    throw new Error('Manifest does not match the selected subject');
  }
  const ids = manifest.sections.map(noteManifestEntryId);
  if (ids.some(function (id) { return !/^[a-z0-9][a-z0-9-]{1,63}$/.test(String(id || '')); })) {
    throw new Error('Manifest contains an invalid section id');
  }
  if (new Set(ids).size !== ids.length) throw new Error('Manifest contains duplicate section ids');
  return manifest;
}

function mergeNoteManifest(currentManifest, requestedManifest, subject, sectionId, section) {
  validateNoteManifest(currentManifest, subject);
  validateNoteManifest(requestedManifest, subject);
  if (!section || section.id !== sectionId || section.subject !== subject) throw new Error('Section file does not match publication request');

  const requestedIds = requestedManifest.sections.map(noteManifestEntryId);
  const requestedEntry = requestedManifest.sections.find(function (entry) { return noteManifestEntryId(entry) === sectionId; });
  if (!requestedEntry) throw new Error('Published section is missing from manifest');

  const nextEntry = {
    id: sectionId,
    title: String(section.title || ''),
    navTitle: String(section.navTitle || section.title || ''),
    updatedAt: Number(section.updatedAt) || Date.now()
  };
  const entries = currentManifest.sections.filter(function (entry) { return noteManifestEntryId(entry) !== sectionId; });
  const targetIndex = requestedIds.indexOf(sectionId);
  let insertAt = entries.length;
  let anchored = false;
  for (let index = targetIndex - 1; index >= 0; index -= 1) {
    const previousIndex = entries.findIndex(function (entry) { return noteManifestEntryId(entry) === requestedIds[index]; });
    if (previousIndex !== -1) {
      insertAt = previousIndex + 1;
      anchored = true;
      break;
    }
  }
  if (!anchored) {
    for (let index = targetIndex + 1; index < requestedIds.length; index += 1) {
      const nextIndex = entries.findIndex(function (entry) { return noteManifestEntryId(entry) === requestedIds[index]; });
      if (nextIndex !== -1) {
        insertAt = nextIndex;
        break;
      }
    }
  }
  entries.splice(insertAt, 0, nextEntry);
  return Object.assign({}, currentManifest, { sections: entries });
}

function removeNoteManifestSection(currentManifest, subject, sectionId) {
  validateNoteManifest(currentManifest, subject);
  return Object.assign({}, currentManifest, {
    sections: currentManifest.sections.filter(function (entry) { return noteManifestEntryId(entry) !== sectionId; })
  });
}

function readGithubJsonFile(repository, path, ref, token, allowMissing) {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const payload = githubRequest('get', repository, '/contents/' + encodedPath + '?ref=' + encodeURIComponent(ref), token, undefined, allowMissing);
  if (payload === null && allowMissing) return null;
  if (!payload || payload.encoding !== 'base64' || !payload.content) throw new Error('GitHub did not return ' + path);
  const text = Utilities.newBlob(Utilities.base64Decode(String(payload.content).replace(/\s/g, ''))).getDataAsString('UTF-8');
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error(path + ' contains invalid JSON');
  }
}

function noteReviewHash(section) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(section), Utilities.Charset.UTF_8)
    .map(function (byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
}

function alreadyPublishedReview(repository, path, parentSha, reviewId, token) {
  const commits = githubRequest('get', repository, '/commits?sha=' + encodeURIComponent(parentSha) +
    '&path=' + encodeURIComponent(path) + '&per_page=50', token);
  const trailer = 'Note-Review: ' + reviewId;
  if (!Array.isArray(commits)) throw new Error('GitHub не вернул историю раздела');
  const previous = commits.find(function (commit) {
    return String(commit.commit && commit.commit.message || '').split('\n').includes(trailer);
  });
  return previous && previous.sha || '';
}

function reviewAssetFiles(files, section, manifestPath, sectionPath) {
  if (section.sourceFormat === 'html-fragment-v1') throw new Error('Проверка принимает только разделы конструктора');
  if (new Set(files.map(function (file) { return file.path; })).size !== files.length) {
    throw new Error('Файлы отправленной версии повторяются');
  }
  const references = new Set();
  const visit = function (blocks) {
    if (!Array.isArray(blocks)) return;
    blocks.forEach(function (block) {
      if (!block || typeof block !== 'object') return;
      if (block.type === 'image') references.add(String(block.src || '').replace(/\\/g, '/'));
      visit(block.children);
    });
  };
  visit(section.blocks);
  (Array.isArray(section.subsections) ? section.subsections : []).forEach(function (item) { visit(item && item.children); });
  return files.filter(function (file) { return file.path !== sectionPath && file.path !== manifestPath; }).map(function (file) {
    const extension = file.path.split('.').pop().toLowerCase();
    if (file.encoding !== 'base64' || !references.has(file.path) || !/^(?:png|jpe?g|webp|gif|svg)$/.test(extension)) {
      throw new Error('В версию можно включить только изображения, используемые в её разделе');
    }
    const bytes = Utilities.base64Decode(file.content);
    if (bytes.length === 0 || bytes.length > 2621440) throw new Error('Некорректный размер изображения');
    if (extension === 'svg') validateReviewSvg(bytes);
    else validateReviewRaster(bytes, extension);
    const header = Utilities.newBlob('blob ' + bytes.length + '\0').getBytes();
    const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, header.concat(bytes))
      .map(function (byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
    return { path: file.path, sha: sha };
  });
}

function validateReviewRaster(bytes, extension) {
  const matches = function (offset, signature) {
    return signature.every(function (byte, index) {
      return offset + index < bytes.length && (bytes[offset + index] & 255) === byte;
    });
  };
  const valid = extension === 'png' ? matches(0, [137, 80, 78, 71, 13, 10, 26, 10]) :
    extension === 'gif' ? matches(0, [71, 73, 70, 56]) :
    extension === 'webp' ? matches(0, [82, 73, 70, 70]) && matches(8, [87, 69, 66, 80]) :
    matches(0, [255, 216, 255]);
  if (!valid) throw new Error('Формат изображения не соответствует имени файла');
}

function validateReviewSvg(bytes) {
  const text = Utilities.newBlob(bytes).getDataAsString('UTF-8');
  if (/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(text)) throw new Error('SVG должен содержать только статическое изображение');
  const root = XmlService.parse(text).getRootElement();
  const allowed = new Set('svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath clipPath mask pattern linearGradient radialGradient stop marker filter feBlend feColorMatrix feComponentTransfer feComposite feFlood feGaussianBlur feMerge feMergeNode feOffset feFuncR feFuncG feFuncB feFuncA'.split(' '));
  const pending = [root];
  if (root.getName() !== 'svg') throw new Error('Некорректное изображение SVG');
  while (pending.length) {
    const element = pending.pop();
    if (element.getNamespace().getURI() !== 'http://www.w3.org/2000/svg' || !allowed.has(element.getName())) {
      throw new Error('SVG должен содержать только статическое изображение');
    }
    element.getAttributes().forEach(function (attribute) {
      const name = attribute.getName().toLowerCase();
      const value = attribute.getValue();
      const withoutLocalReferences = value.replace(/url\(\s*["']?#[\w:.-]+["']?\s*\)/gi, '');
      if (name === 'base' || /^on/.test(name) || (name === 'href' && !/^#[\w:.-]+$/.test(value)) ||
          /url\s*\(/i.test(withoutLocalReferences) || (name === 'style' && /[@\\]|\/\*/.test(value))) {
        throw new Error('SVG должен содержать только статическое изображение');
      }
    });
    element.getChildren().forEach(function (child) { pending.push(child); });
  }
}

function checkReviewAssets(repository, assets, parentSha, token) {
  assets.forEach(function (asset) {
    const path = asset.path.split('/').map(encodeURIComponent).join('/');
    const existing = githubRequest('get', repository, '/contents/' + path + '?ref=' + encodeURIComponent(parentSha),
      token, undefined, true);
    if (existing && existing.sha !== asset.sha) throw new Error('Имя изображения уже занято. Загрузите его под новым именем.');
  });
}

function publishNoteFiles(identity, params) {
  const attempt = { updatingRef: false };
  try {
    return publishNoteFilesAtHead(identity, params, attempt);
  } catch (error) {
    if (params.reviewId && !attempt.updatingRef) {
      return json({ success: false, code: 'review-rejected', error: String(error && error.message || error) });
    }
    throw error;
  }
}

function publishNoteFilesAtHead(identity, params, attempt) {
  const files = Array.isArray(params.files) ? params.files : [];
  if (!files.length || files.length > 24) throw new Error('Некорректный набор файлов публикации');

  const subject = String(params.subject || '');
  const sectionId = String(params.sectionId || '');
  if (!/^(physics|math|geometry|chemistry|likbez|physics-10|chemistry-10|literature-10)$/.test(subject)) throw new Error('Неизвестный предмет');
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(sectionId)) throw new Error('Некорректный адрес раздела');
  const expectedBaseHash = params.expectedBaseHash === undefined ? null : String(params.expectedBaseHash);
  const reviewId = params.reviewId === undefined ? '' : String(params.reviewId);
  if (expectedBaseHash !== null && !/^(none|[0-9a-f]{64})$/.test(expectedBaseHash)) {
    throw new Error('Некорректный отпечаток исходной версии');
  }
  if (reviewId && (expectedBaseHash === null || !/^[-_A-Za-z0-9]{20}$/.test(reviewId))) {
    throw new Error('Некорректный адрес версии на проверке');
  }

  let totalLength = 0;
  const normalizedFiles = files.map(function (file) {
    const path = String(file && file.path || '').replace(/\\/g, '/');
    const content = String(file && file.content || '');
    const encoding = file && file.encoding === 'base64' ? 'base64' : 'utf-8';
    if (!isAllowedNotePath(path, subject, sectionId)) throw new Error('Публикация пути запрещена: ' + path);
    if (encoding === 'base64' && !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) throw new Error('Некорректное изображение');
    totalLength += content.length;
    return { path: path, content: content, encoding: encoding };
  });
  const manifestPath = 'content/' + subject + '/manifest.json';
  const sectionPath = 'content/' + subject + '/sections/' + sectionId + '.json';
  const manifestFiles = normalizedFiles.filter(function (file) { return file.path === manifestPath && file.encoding === 'utf-8'; });
  const sectionFiles = normalizedFiles.filter(function (file) { return file.path === sectionPath && file.encoding === 'utf-8'; });
  if (manifestFiles.length !== 1 || sectionFiles.length !== 1) throw new Error('Publication requires exactly one manifest and one section file');
  let requestedManifest;
  let requestedSection;
  try {
    requestedManifest = JSON.parse(manifestFiles[0].content);
    requestedSection = JSON.parse(sectionFiles[0].content);
  } catch (_) {
    throw new Error('Manifest or section file contains invalid JSON');
  }
  validateNoteManifest(requestedManifest, subject);
  if (!requestedSection || requestedSection.id !== sectionId || requestedSection.subject !== subject) {
    throw new Error('Section file does not match publication request');
  }
  if (totalLength > 9 * 1024 * 1024) throw new Error('Пакет публикации слишком велик');
  const assets = reviewId ? reviewAssetFiles(normalizedFiles, requestedSection, manifestPath, sectionPath) : [];

  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty('GITHUB_TOKEN') || '';
  if (!token) throw new Error('На сервере не задан GITHUB_TOKEN');
  const repository = properties.getProperty('GITHUB_REPOSITORY') || 'Almanion/Almanion.github.io';
  const branch = properties.getProperty('GITHUB_BRANCH') || 'main';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('Некорректный GITHUB_REPOSITORY');
  if (!/^[A-Za-z0-9._\/-]+$/.test(branch)) throw new Error('Некорректный GITHUB_BRANCH');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ref = githubRequest('get', repository, '/git/ref/heads/' + branch, token);
    const parentSha = ref.object && ref.object.sha;
    if (!parentSha) throw new Error('GitHub не вернул текущий commit');
    if (expectedBaseHash !== null) {
      // A timeout can follow a successful ref update. Use the immutable review id
      // even if an intervening revert put the original section bytes back.
      const previousCommit = reviewId && alreadyPublishedReview(repository, sectionPath, parentSha, reviewId, token);
      if (previousCommit) return json({ success: true, commitSha: previousCommit, alreadyPublished: true });
      const currentSection = readGithubJsonFile(repository, sectionPath, parentSha, token, true);
      const currentHash = currentSection === null ? 'none' : noteReviewHash(currentSection);
      if (currentHash !== expectedBaseHash) {
        return json({ success: false, code: 'stale-base', error: 'Опубликованный раздел изменился после подготовки версии.' });
      }
    }
    const parentCommit = githubRequest('get', repository, '/git/commits/' + parentSha, token);
    const baseTreeSha = parentCommit.tree && parentCommit.tree.sha;
    if (!baseTreeSha) throw new Error('GitHub не вернул дерево файлов');

    const currentManifest = readGithubJsonFile(repository, manifestPath, parentSha, token);
    checkReviewAssets(repository, assets, parentSha, token);
    manifestFiles[0].content = JSON.stringify(
      mergeNoteManifest(currentManifest, requestedManifest, subject, sectionId, requestedSection),
      null,
      2
    ) + '\n';

    const treeItems = normalizedFiles.map(function (file) {
      const blob = githubRequest('post', repository, '/git/blobs', token, {
        content: file.content,
        encoding: file.encoding
      });
      return { path: file.path, mode: '100644', type: 'blob', sha: blob.sha };
    });
    const tree = githubRequest('post', repository, '/git/trees', token, {
      base_tree: baseTreeSha,
      tree: treeItems
    });
    const commit = githubRequest('post', repository, '/git/commits', token, {
      message: 'Publish ' + subject + ' notes: ' + sectionId + (reviewId ? '\n\nNote-Review: ' + reviewId : ''),
      tree: tree.sha,
      parents: [parentSha],
      author: { name: 'Конструктор конспектов', email: identity.email }
    });
    attempt.updatingRef = true;
    githubRequest('patch', repository, '/git/refs/heads/' + branch, token, {
      sha: commit.sha,
      force: false
    });
    return json({ success: true, commitSha: commit.sha, files: normalizedFiles.length });
  } finally {
    lock.releaseLock();
  }
}

function deleteNoteFiles(identity, params) {
  const subject = String(params.subject || '');
  const sectionId = String(params.sectionId || '');
  if (!/^(physics|math|geometry|chemistry|likbez|physics-10|chemistry-10|literature-10)$/.test(subject)) throw new Error('Неизвестный предмет');
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(sectionId)) throw new Error('Некорректный адрес раздела');

  const files = Array.isArray(params.files) ? params.files : [];
  if (files.length !== 1) throw new Error('Для удаления требуется обновлённый манифест');
  const manifestPath = 'content/' + subject + '/manifest.json';
  const manifestFile = files[0] || {};
  if (String(manifestFile.path || '').replace(/\\/g, '/') !== manifestPath) throw new Error('Некорректный файл манифеста');
  const manifestContent = String(manifestFile.content || '');
  if (!manifestContent || manifestContent.length > 1024 * 1024) throw new Error('Некорректный манифест');
  let manifest;
  try {
    manifest = JSON.parse(manifestContent);
  } catch (error) {
    throw new Error('Манифест содержит некорректный JSON');
  }
  if (!manifest || manifest.subject !== subject || !Array.isArray(manifest.sections)) {
    throw new Error('Манифест не соответствует выбранному предмету');
  }
  const manifestSectionIds = manifest.sections.map(function (entry) {
    return typeof entry === 'string' ? entry : entry && entry.id;
  });
  if (manifestSectionIds.includes(sectionId)) throw new Error('Удаляемый раздел остался в манифесте');
  if (manifestSectionIds.some(function (id) { return !/^[a-z0-9][a-z0-9-]{1,63}$/.test(String(id || '')); })) {
    throw new Error('Манифест содержит некорректный адрес раздела');
  }
  if (new Set(manifestSectionIds).size !== manifestSectionIds.length) throw new Error('Манифест содержит повторяющиеся разделы');

  const requestedDeletes = Array.isArray(params.deletePaths) ? params.deletePaths : [];
  const deletePaths = Array.from(new Set(requestedDeletes.map(function (path) {
    return String(path || '').replace(/\\/g, '/');
  }).filter(Boolean)));
  const sectionPath = 'content/' + subject + '/sections/' + sectionId + '.json';
  if (!deletePaths.includes(sectionPath)) throw new Error('Не указан файл удаляемого раздела');
  if (!deletePaths.length || deletePaths.length > 64) throw new Error('Некорректный набор удаляемых файлов');
  deletePaths.forEach(function (path) {
    if (!isAllowedNoteDeletePath(path, subject, sectionId)) throw new Error('Удаление пути запрещено: ' + path);
  });

  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty('GITHUB_TOKEN') || '';
  if (!token) throw new Error('На сервере не задан GITHUB_TOKEN');
  const repository = properties.getProperty('GITHUB_REPOSITORY') || 'Almanion/Almanion.github.io';
  const branch = properties.getProperty('GITHUB_BRANCH') || 'main';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('Некорректный GITHUB_REPOSITORY');
  if (!/^[A-Za-z0-9._\/-]+$/.test(branch)) throw new Error('Некорректный GITHUB_BRANCH');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ref = githubRequest('get', repository, '/git/ref/heads/' + branch, token);
    const parentSha = ref.object && ref.object.sha;
    if (!parentSha) throw new Error('GitHub не вернул текущий commit');
    const parentCommit = githubRequest('get', repository, '/git/commits/' + parentSha, token);
    const baseTreeSha = parentCommit.tree && parentCommit.tree.sha;
    if (!baseTreeSha) throw new Error('GitHub не вернул дерево файлов');

    const currentManifest = readGithubJsonFile(repository, manifestPath, parentSha, token);
    const finalManifestContent = JSON.stringify(removeNoteManifestSection(currentManifest, subject, sectionId), null, 2) + '\n';
    const manifestBlob = githubRequest('post', repository, '/git/blobs', token, {
      content: finalManifestContent,
      encoding: 'utf-8'
    });
    const treeItems = [{ path: manifestPath, mode: '100644', type: 'blob', sha: manifestBlob.sha }]
      .concat(deletePaths.map(function (path) {
        return { path: path, mode: '100644', type: 'blob', sha: null };
      }));
    const tree = githubRequest('post', repository, '/git/trees', token, {
      base_tree: baseTreeSha,
      tree: treeItems
    });
    const commit = githubRequest('post', repository, '/git/commits', token, {
      message: 'Delete ' + subject + ' notes: ' + sectionId,
      tree: tree.sha,
      parents: [parentSha],
      author: { name: 'Конструктор конспектов', email: identity.email }
    });
    githubRequest('patch', repository, '/git/refs/heads/' + branch, token, {
      sha: commit.sha,
      force: false
    });
    return json({ success: true, commitSha: commit.sha, deleted: deletePaths.length });
  } finally {
    lock.releaseLock();
  }
}

function isAllowedNotePath(path, subject, sectionId) {
  if (path === 'content/' + subject + '/manifest.json') return true;
  if (path === 'content/' + subject + '/sections/' + sectionId + '.json') return true;
  return new RegExp('^images/notes/' + subject + '/[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$').test(path);
}

function isAllowedNoteDeletePath(path, subject, sectionId) {
  if (path === 'content/' + subject + '/sections/' + sectionId + '.json') return true;
  return new RegExp('^images/notes/' + subject + '/[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$').test(path);
}

function githubRequest(method, repository, resource, token, body, allowMissing) {
  const options = {
    method: method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    muteHttpExceptions: true
  };
  if (body !== undefined) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  const response = UrlFetchApp.fetch('https://api.github.com/repos/' + repository + resource, options);
  const code = response.getResponseCode();
  if (code === 404 && allowMissing) return null;
  const text = response.getContentText() || '{}';
  let payload;
  try { payload = JSON.parse(text); } catch (_) { payload = {}; }
  if (code < 200 || code >= 300) {
    const message = payload && payload.message ? payload.message : 'HTTP ' + code;
    throw new Error('GitHub: ' + message);
  }
  return payload;
}

function secureEqual(left, right) {
  const a = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(left), Utilities.Charset.UTF_8);
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(right), Utilities.Charset.UTF_8);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// === Изменение подсказки ==================================================
function setHint(taskNumber, hintText, grade, taskId) {
  if (!taskNumber) return json({ success: false, error: 'taskNumber обязателен' });

  const found = findTaskLocation(taskNumber, grade, taskId);
  if (found.error) return json({ success: false, error: found.error });

  const hintCol = findColumnByKey(found.headers, 'hint');
  if (hintCol === -1) return json({ success: false, error: 'Колонка Hint не найдена' });

  found.sheet.getRange(found.rowIndex + 1, hintCol + 1).setValue(hintText || '');
  return json({ success: true });
}

// === Утилиты ==============================================================
function headerToKey(h) {
  const normalized = String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_.\-]+/g, '');
  const aliases = {
    taskid: 'taskId',
    id: 'taskId',
    number: 'number',
    num: 'number',
    numbertext: 'numberText',
    description: 'description',
    condition: 'description',
    status: 'status',
    subject: 'subject',
    tasksubject: 'subject',
    типзадачи: 'subject',
    hint: 'hint',
    grade: 'grade',
    class: 'grade',
    seriesid: 'seriesId',
    seriestitle: 'seriesTitle',
    seriesdate: 'seriesDate',
    academicyear: 'academicYear',
    идсерии: 'seriesId',
    названиесерии: 'seriesTitle',
    датасерии: 'seriesDate',
    учебныйгод: 'academicYear',
    parts: 'parts',
    пункты: 'parts',
    номер: 'number',
    текстномера: 'numberText',
    текстзадачи: 'description',
    условие: 'description',
    статус: 'status',
    подсказка: 'hint',
    класс: 'grade'
  };
  return aliases[normalized] || '';
}

function isLegacyHintValue(value) {
  const normalized = String(value || '').trim();
  if (!normalized) return false;
  return !/^(?:Р|Н|П|От|\?)$/i.test(normalized);
}

function getSheetValues(sheet) {
  const range = sheet.getDataRange();
  return typeof range.getDisplayValues === 'function'
    ? range.getDisplayValues()
    : range.getValues();
}

function findColumnByKey(headers, key) {
  for (let i = 0; i < headers.length; i++) {
    if (headerToKey(headers[i]) === key) return i;
  }
  return -1;
}

function getTaskSheets() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const allSheets = spreadsheet.getSheets();
  const configured = String(
    PropertiesService.getScriptProperties().getProperty('MATCENTER_SHEET_NAMES') || ''
  ).trim();

  if (configured) {
    const requestedNames = configured.split(',').map(function (name) { return name.trim(); }).filter(Boolean);
    const selected = requestedNames.map(function (name) { return spreadsheet.getSheetByName(name); });
    const missing = requestedNames.filter(function (_name, index) { return !selected[index]; });
    if (missing.length) throw new Error('Не найдены листы MATCENTER_SHEET_NAMES: ' + missing.join(', '));
    return selected;
  }

  const detected = allSheets.filter(function (sheet) {
    if (sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return false;
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    return findColumnByKey(headers, 'number') !== -1 || findColumnByKey(headers, 'numberText') !== -1;
  });

  if (!detected.length) {
    throw new Error('Не найден ни один лист с колонкой Number или NumberText');
  }
  return detected;
}

// Camp data lives in a separate private spreadsheet. Its ID is a server property,
// and every read/write uses the same Firebase access check as existing archives.
function getCamp2026Sheets() {
  const id = String(PropertiesService.getScriptProperties()
    .getProperty('MATCENTER_CAMP_2026_SPREADSHEET_ID') || '').trim();
  if (!id) throw new Error('Таблица «Лагерь 2026» ещё не подключена');
  const sheet = SpreadsheetApp.openById(id).getSheetByName('Лагерь 2026');
  if (!sheet) throw new Error('В таблице лагеря не найден лист «Лагерь 2026»');
  if (sheet.getLastRow() < 2) throw new Error('Лист «Лагерь 2026» не содержит задач');
  return [sheet];
}

// Private future-year workbooks share the existing account/admin access rules.
// Append workbook IDs to the property for later years; never renumber existing tasks.
function getAcademicYearSheets() {
  const configured = String(PropertiesService.getScriptProperties()
    .getProperty('MATCENTER_ACADEMIC_YEAR_SPREADSHEET_IDS') || '').trim();
  if (!configured) throw new Error('Таблицы учебных годов ещё не подключены');
  const ids = configured.split(',').map(function (id) { return id.trim(); }).filter(Boolean);
  const sheets = [];
  ids.forEach(function (id) {
    SpreadsheetApp.openById(id).getSheets().forEach(function (sheet) {
      if (!sheet.getLastRow() || !sheet.getLastColumn()) return;
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      if (findColumnByKey(headers, 'number') !== -1 && findColumnByKey(headers, 'academicYear') !== -1)
        sheets.push(sheet);
    });
  });
  if (!sheets.length) throw new Error('В таблицах учебных годов не найдены листы задач');
  return sheets;
}

// Run once in the Apps Script editor to connect the verified camp workbook.
// Other script properties, roles and deployments are left unchanged.
function connectCamp2026Spreadsheet() {
  const id = '1mUZyK3PHBjYD3_6ouI7PeVrtt7S3e3zVMNC-u6pUAOU';
  const sheet = SpreadsheetApp.openById(id).getSheetByName('Лагерь 2026');
  if (!sheet || sheet.getLastRow() !== 135) {
    throw new Error('Ожидался лист «Лагерь 2026» с заголовком и 134 задачами');
  }
  PropertiesService.getScriptProperties().setProperty('MATCENTER_CAMP_2026_SPREADSHEET_ID', id);
  console.log('Лагерь 2026 подключён: 134 задачи. Остальные настройки сохранены.');
}

function connectAcademicYear2026Spreadsheet() {
  const id = '1NoZ1Qg128CE4IwDoGG5Gc7iOSfJh02XKXlolFULnB1c';
  const sheet = SpreadsheetApp.openById(id).getSheetByName('10 класс 2026-2027');
  if (!sheet || sheet.getLastRow() !== 84) throw new Error('Ожидался заголовок и 83 задачи 2026/2027');
  const headers = getSheetValues(sheet)[0];
  if (findColumnByKey(headers, 'academicYear') === -1 || findColumnByKey(headers, 'parts') === -1)
    throw new Error('Нет колонок учебного года и пунктов');
  const properties = PropertiesService.getScriptProperties();
  const ids = String(properties.getProperty('MATCENTER_ACADEMIC_YEAR_SPREADSHEET_IDS') || '')
    .split(',').map(function (value) { return value.trim(); }).filter(Boolean);
  if (ids.indexOf(id) === -1) ids.push(id);
  properties.setProperty('MATCENTER_ACADEMIC_YEAR_SPREADSHEET_IDS', ids.join(','));
  console.log('Матцентр 2026/2027 подключён: 83 задачи. Старые архивы и настройки сохранены.');
}

function normalizeGrade(value, fallback) {
  const raw = String(value || '').trim().toLowerCase();
  const compact = raw.replace(/[—–]/g, '-').replace(/ё/g, 'е').replace(/\s+/g, '');
  const aliases = {
    '9': 'grade-9',
    '9класс': 'grade-9',
    'grade9': 'grade-9',
    'grade-9': 'grade-9',
    '10': 'grade-10',
    '10класс': 'grade-10',
    'grade10': 'grade-10',
    'grade-10': 'grade-10',
    '11': 'grade-11',
    '11класс': 'grade-11',
    'grade11': 'grade-11',
    'grade-11': 'grade-11',
    'лето9-10': 'grade-summer-9-10',
    'summer9-10': 'grade-summer-9-10',
    'grade-summer-9-10': 'grade-summer-9-10',
    'лето10-11': 'grade-summer-10-11',
    'summer10-11': 'grade-summer-10-11',
    'grade-summer-10-11': 'grade-summer-10-11',
    'лагерь2026': 'grade-camp-2026',
    'camp2026': 'grade-camp-2026',
    'grade-camp-2026': 'grade-camp-2026'
  };
  return aliases[compact] || fallback || 'grade-9';
}

function inferGradeFromSheetName(name) {
  const raw = String(name || '').trim().toLowerCase().replace(/[—–]/g, '-');
  if (/(лагерь|camp).*2026/.test(raw)) return 'grade-camp-2026';
  if (/(лето|summer).*10\D*11/.test(raw)) return 'grade-summer-10-11';
  if (/(лето|summer).*9\D*10/.test(raw)) return 'grade-summer-9-10';
  if (/(^|\D)11(\D|$)/.test(raw)) return 'grade-11';
  if (/(^|\D)10(\D|$)/.test(raw)) return 'grade-10';
  if (/(^|\D)9(\D|$)/.test(raw)) return 'grade-9';
  return '';
}

function findColumn(headers, candidates) {
  for (let i = 0; i < candidates.length; i++) {
    const idx = headers.indexOf(candidates[i]);
    if (idx !== -1) return idx;
  }
  return -1;
}

function findTaskLocation(taskNumber, grade, taskId) {
  const locations = [];
  let ambiguousError = '';

  const yearlyId = /^g(?:9|10|11)-20\d\d-t\d+$/.test(String(taskId || ''));
  const taskSheets = grade === 'grade-camp-2026' ? getCamp2026Sheets()
    : yearlyId ? getAcademicYearSheets() : getTaskSheets();
  taskSheets.forEach(function (sheet) {
    const values = getSheetValues(sheet);
    if (values.length < 2) return;
    const headers = values[0].map(function (h) { return String(h || '').trim(); });
    if (taskId && findColumnByKey(headers, 'taskId') === -1) return;
    const inferredGrade = inferGradeFromSheetName(sheet.getName());
    if (
      grade &&
      findColumnByKey(headers, 'grade') === -1 &&
      inferredGrade &&
      normalizeGrade(inferredGrade, '') !== normalizeGrade(grade, '')
    ) return;
    const found = findTaskRow(values, headers, taskNumber, grade, taskId);
    if (found.rowIndex !== undefined) {
      locations.push({ sheet: sheet, values: values, headers: headers, rowIndex: found.rowIndex });
    } else if (/Найдено несколько/.test(found.error || '')) {
      ambiguousError = found.error;
    }
  });

  if (ambiguousError) return { error: ambiguousError };
  if (locations.length === 1) return locations[0];
  if (locations.length === 0) {
    return { error: 'Задача №' + taskNumber + (grade ? ' (' + grade + ')' : '') + ' не найдена' };
  }
  return { error: 'Задача №' + taskNumber + ' найдена на нескольких листах. Добавьте уникальную колонку TaskId.' };
}

function findTaskRow(values, headers, taskNumber, grade, taskId) {
  const numCol = findColumnByKey(headers, 'number');
  const numberTextCol = findColumnByKey(headers, 'numberText');
  const gradeCol = findColumnByKey(headers, 'grade');
  const taskIdCol = findColumnByKey(headers, 'taskId');

  if (taskId && taskIdCol !== -1) {
    const idTarget = String(taskId).trim();
    const idMatches = [];
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][taskIdCol]).trim() === idTarget) idMatches.push(i);
    }
    if (idMatches.length === 1) return { rowIndex: idMatches[0] };
    if (idMatches.length > 1) {
      return { error: 'TaskId должен быть уникальным: найдено строк ' + idMatches.length };
    }
    return { error: 'Задача с TaskId ' + idTarget + ' не найдена' };
  }

  if (numCol === -1 && numberTextCol === -1) return { error: 'Колонка Number или NumberText не найдена' };

  const numberTarget = String(taskNumber || '').trim();
  const gradeTarget = String(grade || '').trim();
  const matches = [];
  for (let i = 1; i < values.length; i++) {
    const rowNumber = numCol !== -1 && String(values[i][numCol] || '').trim()
      ? String(values[i][numCol]).trim()
      : String(values[i][numberTextCol] || '').trim();
    if (rowNumber !== numberTarget) continue;
    if (gradeTarget && gradeCol !== -1 && normalizeGrade(values[i][gradeCol], '') !== normalizeGrade(gradeTarget, '')) continue;
    matches.push(i);
  }

  if (matches.length === 1) return { rowIndex: matches[0] };
  if (matches.length === 0) {
    return { error: 'Задача №' + taskNumber + (gradeTarget ? ' (' + gradeTarget + ')' : '') + ' не найдена' };
  }
  return {
    error: 'Найдено несколько задач №' + taskNumber + '. Добавьте уникальную колонку TaskId или передайте Grade.'
  };
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
   INSTRUCTIONS — подключение

   1) Откройте таблицу:
      https://docs.google.com/spreadsheets/d/1JhJHikEjeU9_bMYEasf7VlqyAsJW9FRyUo4ef-6nCV4/edit

   2) Меню Extensions → Apps Script.
      Откроется редактор скрипта, привязанный к таблице.

   3) Удалите всё содержимое файла Code.gs и вставьте содержимое ЭТОГО файла.

   4) Project Settings → Script properties. Добавьте:
         FIREBASE_WEB_API_KEY          API key из firebase-config.js
         FIREBASE_DATABASE_URL         databaseURL из firebase-config.js
         MATCENTER_USER_PASSWORD       пароль доступа учеников
         MATCENTER_ADMIN_PASSWORD      отдельный пароль администратора
         GITHUB_TOKEN                  fine-grained token с Contents: Read and write
         DEEPL_API_KEY                 ключ DeepL API для встроенного перевода
      Для Telegram-напоминаний личного планировщика:
         TELEGRAM_BOT_TOKEN            токен бота от BotFather (никогда не добавляйте его на сайт)
         TELEGRAM_CHAT_ID              числовой chat ID владельца
      Необязательно:
        MATCENTER_SHEET_NAMES         имена листов с задачами через запятую
        GITHUB_REPOSITORY             по умолчанию Almanion/Almanion.github.io
        GITHUB_BRANCH                 по умолчанию main
        DEEPL_API_URL                 https://api-free.deepl.com для старого API Free;
                                      https://api.deepl.com для остальных планов
      Без MATCENTER_SHEET_NAMES backend сам найдёт все листы, где в первой
      строке есть Number или NumberText.
      Пароли больше не хранятся в репозитории и не попадают в URL.

   5) Сохраните проект (Ctrl/Cmd+S). При первом сохранении даст имя — например
      «matcenter-backend».

      Для шестизначных кодов почты в appsscript.json сохраните действующие
      oauthScopes и добавьте https://www.googleapis.com/auth/identitytoolkit. Привяжите скрипт
      к стандартному Google Cloud проекту с включённым Identity Toolkit API.
      Если scopes раньше определялись автоматически, сохраните также доступ
      к таблицам, внешним запросам и триггерам существующего скрипта:
        https://www.googleapis.com/auth/spreadsheets
        https://www.googleapis.com/auth/script.external_request
        https://www.googleapis.com/auth/script.scriptapp
      У выполняющего скрипт аккаунта должно быть право firebaseauth.users.sendEmail
      в Firebase-проекте almanion-70120. После смены scopes авторизуйте скрипт заново.
      Отправитель — отдельный проект из tools/account-mailer под almanion.mail@gmail.com.
      В его Script Properties и в свойствах Матцентра задайте одинаковый ALMANION_MAIL_KEY
      (32 случайных байта в Base64). В Матцентре задайте ALMANION_MAIL_URL — адрес /exec
      развёрнутого почтового проекта. Право script.send_mail требуется только отправителю.

   6) В верхнем списке функций выберите authorizeExternalRequests и нажмите Run.
      Подтвердите запрошенные Google разрешения. Этот шаг нужно выполнить один
      раз в КАЖДОМ из двух Apps Script проектов до публикации Web app.

      Для Telegram после добавления TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID выберите
      installPlannerTelegramTrigger и нажмите Run. Функция оставит ровно один
      пяти-минутный trigger. Для проверки можно один раз вручную запустить
      plannerTelegramTest. Токен и chat ID остаются только в Script Properties.

   7) Deploy → New deployment.
        - Тип: Web app
        - Description: matcenter v3 + planner Telegram
        - Execute as: Me (ваш гугл-аккаунт)
        - Who has access: Anyone   ← важно, иначе фронт не сможет дёргать
      Нажмите Deploy. Google попросит подтвердить разрешения — соглашайтесь.

   8) После деплоя появится Web app URL вида:
        https://script.google.com/macros/s/AKfycb.../exec
      Скопируйте его.

   9) В matcenter/00-core.js замените значение API_ENDPOINT на этот URL.

   10) Повторите обновление для ОБОИХ endpoint из matcenter/00-core.js. Оба
       deployment должны работать на v3: старый вход с паролем в URL удалён.

   11) Войдите в обычный аккаунт сайта и один раз введите пароль Матцентра.
       UID получит постоянную роль user/admin в Script properties каждого endpoint.

   Дальше при изменении кода Apps Script нужно делать НОВЫЙ deploy (или Manage
   deployments → редактировать существующий и нажать Deploy). URL может остаться
   тем же — это от настройки зависит.

   Если хотите добавить ещё классы (9, 10, 11 и т.д.), можно продолжать
   добавлять строки на один лист с колонкой Grade или создать отдельные листы.
   В названии отдельного листа укажите класс (например, «9 класс») либо заполните
   Grade. Apps Script объединит все найденные листы, а фронтенд разложит задачи
   по разделам.
   ========================================================================== */

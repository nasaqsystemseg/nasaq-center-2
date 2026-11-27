const api = window.keygen;
const $ = (id) => document.getElementById(id);

const state = {
  status: null,
  records: [],
  selected: null,
  filter: 'all',
  search: '',
  modal: null,
};

const ERROR_TEXT = {
  WRONG_PASSPHRASE: 'كلمة سر المفتاح غير صحيحة',
  INVALID_PASSPHRASE: 'أدخل كلمة سر المفتاح',
  WEAK_PASSPHRASE: 'كلمة السر يجب ألا تقل عن 8 أحرف',
  KEY_ALREADY_EXISTS: 'يوجد ملف مفتاح خاص بالفعل',
  KEY_NOT_FOUND: 'ملف المفتاح الخاص غير موجود',
  KEY_FILE_MISMATCH: 'ملف المفتاح لا يطابق المفتاح العام',
  INVALID_KEY_FILE: 'الملف ليس مفتاحًا خاصًا مشفّرًا صالحًا',
  KEY_PAIR_NOT_FOR_BUILD:
    'ملف المفتاح هذا لا يطابق مفتاح برنامج نسق سنتر المثبّت — لن يقبل البرنامج أي مفتاح يصدر منه. استورد ملف المفتاح الصحيح المرفق مع البرنامج.',
  NEW_PAIR_DISABLED:
    'لا يمكن إنشاء زوج مفاتيح جديد داخل الأداة لأن البرنامج المثبّت لا يحتوي مفتاحه العام. استورد ملف المفتاح المرفق مع البرنامج.',
  LOCKED: 'افتح الأداة بكلمة السر أولًا',
  INVALID_DEVICE_ID: 'كود الجهاز يجب أن يكون 24 خانة hex (6 مجموعات × 4)',
  INVALID_NAME: 'اسم المفتاح مطلوب',
  INVALID_DURATION: 'مدة التفعيل غير صحيحة',
  INVALID_EXPIRY: 'تاريخ الانتهاء يجب أن يكون بعد اليوم',
  INVALID_DATE: 'تاريخ الانتهاء غير صحيح',
  INVALID_KEY: 'المفتاح غير صالح',
  INVALID_INPUT: 'البيانات المدخلة غير صحيحة',
  NOT_FOUND: 'المفتاح غير موجود في السجل',
  DATABASE_NOT_READY: 'قاعدة بيانات الأداة غير جاهزة',
  INTERNAL: 'حدث خطأ غير متوقع، حاول مرة أخرى',
};

function errorText(error) {
  const code = error instanceof Error ? error.message : String(error);
  return ERROR_TEXT[code] ?? code ?? 'حدث خطأ غير متوقع';
}

function show(view) {
  $('lockView').classList.toggle('hidden', view !== 'lock');
  $('mainView').classList.toggle('hidden', view !== 'main');
}

let toastTimer = null;
function toast(message, type = 'info') {
  const el = $('toast');
  el.textContent = message;
  el.className = `toast${type === 'error' ? ' error' : ''}`;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add('hidden'), 3200);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDate(dateOnly) {
  if (!dateOnly) return '—';
  const [y, m, d] = dateOnly.slice(0, 10).split('-');
  return `${y}/${m}/${d}`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hours = d.getHours();
  const suffix = hours >= 12 ? 'م' : 'ص';
  const h12 = hours % 12 || 12;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(h12)}:${pad(d.getMinutes())} ${suffix}`;
}

function formatDeviceId(value) {
  const clean = value.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  return (clean.match(/.{1,4}/g) ?? []).join(' ');
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

/* ---------------- lock / unlock ---------------- */

function renderKeyCheck() {
  const el = $('keyCheck');
  const status = state.status;
  if (!status) return el.classList.add('hidden');
  const fingerprint = status.appKeyFingerprint || '—';
  if (status.hasKey && status.keyMatchesBuild === false) {
    el.className = 'notice error';
    el.textContent = `المفتاح الخاص المحمّل لا يطابق مفتاح برنامج نسق سنتر المثبّت (بصمة البرنامج ${fingerprint}). أي مفتاح يصدر منه سيرفضه البرنامج. استورد ملف المفتاح الصحيح من الزر أدناه.`;
    el.classList.remove('hidden');
    return;
  }
  if (status.hasKey && status.keyMatchesBuild === true) {
    el.className = 'notice success';
    el.textContent = `المفتاح الخاص مطابق للبرنامج (بصمة ${fingerprint}).`;
    el.classList.remove('hidden');
    return;
  }
  el.className = 'notice';
  el.textContent = `بصمة مفتاح البرنامج: ${fingerprint}`;
  el.classList.remove('hidden');
}

function showLock() {
  show('lock');
  const hasKey = Boolean(state.status?.hasKey);
  $('unlockForm').classList.toggle('hidden', !hasKey);
  $('createKeyForm').classList.add('hidden');
  $('noKeyNote').classList.toggle('hidden', hasKey);
  $('lockHint').textContent =
    'أدخل كلمة سر المفتاح الخاص للمتابعة. كلمة السر موجودة في ملف app-pair.passphrase المرفق مع ملف المفتاح. المفتاح لا يغادر هذا الجهاز.';
  $('unlockPassphrase').value = '';
  $('unlockError').classList.add('hidden');
  renderKeyCheck();
  if (hasKey) window.setTimeout(() => $('unlockPassphrase').focus(), 50);
}

function showCreateKey() {
  show('lock');
  $('unlockForm').classList.add('hidden');
  $('createKeyForm').classList.remove('hidden');
  $('noKeyNote').classList.add('hidden');
  $('lockHint').textContent = 'أنشئ المفتاح الخاص أول مرة. احتفظ بالملف وكلمة السر في مكانين منفصلين.';
  renderKeyCheck();
  window.setTimeout(() => $('createPassphrase').focus(), 50);
}

async function unlock(event) {
  event.preventDefault();
  const button = $('unlockBtn');
  const error = $('unlockError');
  error.classList.add('hidden');
  button.disabled = true;
  try {
    await api.unlock($('unlockPassphrase').value);
    state.status = await api.status();
    await showMain();
  } catch (err) {
    error.textContent = errorText(err);
    error.classList.remove('hidden');
  } finally {
    button.disabled = false;
  }
}

async function importKey() {
  try {
    const result = await api.importKey();
    if (result.canceled) return;
    toast('تم استيراد المفتاح — أدخل كلمة السر لفتحه');
    state.status = await api.status();
    showLock();
  } catch (err) {
    toast(errorText(err), 'error');
  }
}

async function createKey(event) {
  event.preventDefault();
  const first = $('createPassphrase').value;
  const second = $('createPassphrase2').value;
  const error = $('createError');
  error.classList.add('hidden');
  if (first.length < 8) {
    error.textContent = 'كلمة السر يجب ألا تقل عن 8 أحرف';
    error.classList.remove('hidden');
    return;
  }
  if (first !== second) {
    error.textContent = 'كلمتا السر غير متطابقتين';
    error.classList.remove('hidden');
    return;
  }
  const button = $('createBtn');
  button.disabled = true;
  try {
    const created = await api.createKey(first);
    state.status = await api.status();
    await showMain();
    const banner = $('keyBanner');
    banner.textContent = `تم إنشاء مفتاح خاص جديد. المفتاح العام الجديد: ${created.publicKey}. أعد بناء برنامج السنتر بهذا المفتاح قبل توزيع أي مفاتيح.`;
    banner.classList.remove('hidden');
  } catch (err) {
    error.textContent = errorText(err);
    error.classList.remove('hidden');
  } finally {
    button.disabled = false;
  }
}

/* ---------------- main ---------------- */

async function showMain() {
  show('main');
  $('keyBanner').classList.add('hidden');
  const fingerprint = state.status?.appKeyFingerprint ?? '—';
  $('mainKeyLine').textContent = `مفتاح البرنامج المتوافق: ${fingerprint}`;
  await loadList();
  $('keyName').focus();
}

async function loadList() {
  try {
    state.records = await api.list({ search: state.search, status: state.filter });
    renderTable();
  } catch (err) {
    toast(errorText(err), 'error');
  }
}

function renderTable() {
  const body = $('keysBody');
  body.replaceChildren();
  const records = state.records;
  $('emptyState').classList.toggle('hidden', records.length > 0);
  $('countLabel').textContent = `عرض ${records.length} من ${records.length} مفتاح`;

  for (const record of records) {
    const tr = document.createElement('tr');

    const name = document.createElement('td');
    name.className = 'name-cell';
    name.textContent = record.name;
    tr.appendChild(name);

    const device = document.createElement('td');
    device.className = 'device-cell';
    device.textContent = record.deviceId;
    tr.appendChild(device);

    const created = document.createElement('td');
    created.className = 'num-cell';
    created.textContent = formatDateTime(record.createdAt);
    tr.appendChild(created);

    const expiry = document.createElement('td');
    expiry.className = 'num-cell';
    expiry.textContent = formatDate(record.expiryDate);
    tr.appendChild(expiry);

    const days = document.createElement('td');
    days.className = `days-cell ${record.status}`;
    days.textContent = record.status === 'expired' ? 'منتهي' : `${record.daysLeft} يوم`;
    tr.appendChild(days);

    const status = document.createElement('td');
    const chip = document.createElement('span');
    chip.className = `chip ${record.status}`;
    chip.textContent = record.statusLabel;
    status.appendChild(chip);
    tr.appendChild(status);

    const actions = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'row-actions';

    wrap.appendChild(actionButton('copy', 'نسخ المفتاح', () => copyRecord(record)));
    wrap.appendChild(actionButton('renew', 'تجديد بنفس Device ID', () => openRenew(record)));
    wrap.appendChild(actionButton('delete', 'حذف من السجل', () => openDelete(record), true));

    actions.appendChild(wrap);
    tr.appendChild(actions);
    body.appendChild(tr);
  }
}

const ICONS = {
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  renew: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>',
  delete: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13"/></svg>',
};

function actionButton(kind, title, onClick, danger = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = title;
  button.setAttribute('aria-label', title);
  if (danger) button.className = 'danger';
  button.innerHTML = ICONS[kind];
  button.addEventListener('click', onClick);
  return button;
}

async function copyRecord(record) {
  const ok = await copyText(record.activationKey);
  toast(ok ? 'تم نسخ المفتاح' : 'تعذر النسخ', ok ? 'info' : 'error');
}

/* ---------------- generation ---------------- */

async function generate(event) {
  event.preventDefault();
  const error = $('generateError');
  error.classList.add('hidden');
  const deviceId = $('deviceId').value.trim();
  const name = $('keyName').value.trim();
  const manualDate = $('manualDate').value;
  const days = document.querySelector('input[name="duration"]:checked')?.value ?? '365';

  if (!deviceId) {
    error.textContent = 'أدخل كود الجهاز';
    error.classList.remove('hidden');
    return;
  }
  if (!name) {
    error.textContent = 'أدخل اسم المفتاح';
    error.classList.remove('hidden');
    return;
  }

  const button = $('generateBtn');
  button.disabled = true;
  try {
    const record = await api.generate({ deviceId, name, days: Number(days), manualDate });
    state.selected = record;
    $('resultKey').value = record.activationKey;
    $('copyKeyBtn').disabled = false;
    $('saveNsqlicBtn').disabled = false;
    $('successBox').classList.remove('hidden');
    $('keyName').value = '';
    await loadList();
    toast('تم إنشاء المفتاح بنجاح');
  } catch (err) {
    error.textContent = errorText(err);
    error.classList.remove('hidden');
  } finally {
    button.disabled = false;
  }
}

async function copySelected() {
  if (!state.selected) return;
  const ok = await copyText(state.selected.activationKey);
  toast(ok ? 'تم نسخ المفتاح' : 'تعذر النسخ', ok ? 'info' : 'error');
}

async function saveNsqlic() {
  if (!state.selected) return;
  try {
    const result = await api.saveNsqlic({ key: state.selected.activationKey, name: state.selected.name });
    if (!result.canceled) toast('تم حفظ ملف التفعيل');
  } catch (err) {
    toast(errorText(err), 'error');
  }
}

/* ---------------- modal ---------------- */

function closeModal() {
  $('modalBackdrop').classList.add('hidden');
  state.modal = null;
}

function openModal(title, bodyNodes, confirmLabel, onConfirm) {
  $('modalTitle').textContent = title;
  const body = $('modalBody');
  body.replaceChildren(...bodyNodes);
  $('modalConfirm').textContent = confirmLabel;
  state.modal = { onConfirm };
  $('modalBackdrop').classList.remove('hidden');
}

function durationFields(defaultDays = 365) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('span');
  label.textContent = 'مدة التجديد';
  wrap.appendChild(label);

  const options = document.createElement('div');
  options.className = 'duration-options';
  for (const days of [30, 90, 180, 365]) {
    const item = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'renewDuration';
    radio.value = String(days);
    if (days === defaultDays) radio.checked = true;
    const text = document.createElement('span');
    text.textContent = `${days} يوم`;
    item.append(radio, text);
    options.appendChild(item);
  }
  wrap.appendChild(options);

  const dateLabel = document.createElement('span');
  dateLabel.textContent = 'أو تاريخ انتهاء يدوي (اختياري)';
  const date = document.createElement('input');
  date.type = 'date';
  date.id = 'renewManualDate';
  wrap.append(dateLabel, date);
  return wrap;
}

function openRenew(record) {
  const info = document.createElement('p');
  info.textContent = `سيتم توليد مفتاح جديد لنفس الجهاز: ${record.name} — ${record.deviceId}`;
  const fields = durationFields(365);
  openModal('تجديد المفتاح', [info, fields], 'تجديد', async () => {
    const days = document.querySelector('input[name="renewDuration"]:checked')?.value ?? '365';
    const manualDate = $('renewManualDate')?.value ?? '';
    try {
      const renewed = await api.renew({ id: record.id, days: Number(days), manualDate });
      state.selected = renewed;
      $('resultKey').value = renewed.activationKey;
      $('copyKeyBtn').disabled = false;
      $('saveNsqlicBtn').disabled = false;
      $('successBox').classList.remove('hidden');
      closeModal();
      await loadList();
      toast('تم تجديد المفتاح');
    } catch (err) {
      toast(errorText(err), 'error');
    }
  });
}

function openDelete(record) {
  const info = document.createElement('p');
  info.textContent = `سيتم حذف «${record.name}» من سجل الأداة فقط. المفتاح الذي بيد العميل يبقى صالحًا ولا يتأثر.`;
  openModal('حذف من السجل', [info], 'حذف', async () => {
    try {
      await api.remove(record.id);
      closeModal();
      await loadList();
      toast('تم الحذف من السجل');
    } catch (err) {
      toast(errorText(err), 'error');
    }
  });
}

/* ---------------- wiring ---------------- */

function wire() {
  $('unlockForm').addEventListener('submit', unlock);
  $('createKeyForm').addEventListener('submit', createKey);
  $('importKeyBtn').addEventListener('click', importKey);
  $('generateForm').addEventListener('submit', generate);
  $('copyKeyBtn').addEventListener('click', copySelected);
  $('saveNsqlicBtn').addEventListener('click', saveNsqlic);

  $('pasteDeviceBtn').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      $('deviceId').value = formatDeviceId(text);
    } catch {
      toast('تعذر اللصق — استخدم Ctrl+V', 'error');
    }
  });

  $('deviceId').addEventListener('blur', () => {
    const clean = $('deviceId').value.replace(/[^0-9a-fA-F]/g, '');
    if (clean.length === 24) $('deviceId').value = formatDeviceId(clean);
  });

  $('searchInput').addEventListener('input', () => {
    state.search = $('searchInput').value;
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(loadList, 180);
  });

  $('statusFilter').addEventListener('change', () => {
    state.filter = $('statusFilter').value;
    void loadList();
  });

  $('refreshBtn').addEventListener('click', () => void loadList());
  $('exportBtn').addEventListener('click', async () => {
    try {
      const result = await api.exportLog();
      if (!result.canceled) toast(`تم تصدير ${result.rows} مفتاح`);
    } catch (err) {
      toast(errorText(err), 'error');
    }
  });

  $('backupKeyBtn').addEventListener('click', async () => {
    try {
      const result = await api.backupKey();
      if (!result.canceled) toast('تم حفظ نسخة المفتاح');
    } catch (err) {
      toast(errorText(err), 'error');
    }
  });

  $('modalClose').addEventListener('click', closeModal);
  $('modalCancel').addEventListener('click', closeModal);
  $('modalBackdrop').addEventListener('mousedown', (event) => {
    if (event.target === $('modalBackdrop')) closeModal();
  });
  $('modalConfirm').addEventListener('click', () => void state.modal?.onConfirm?.());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeModal();
  });

  document.querySelectorAll('[data-window]').forEach((button) => {
    button.addEventListener('click', () => api.window(button.dataset.window));
  });
}

async function boot() {
  wire();
  try {
    state.status = await api.status();
    if (state.status.unlocked) await showMain();
    else if (state.status.hasKey) showLock();
    else if (state.status.allowNewPair) showCreateKey();
    else showLock();
  } catch (err) {
    show('lock');
    $('unlockError').textContent = errorText(err);
    $('unlockError').classList.remove('hidden');
  }
}

void boot();

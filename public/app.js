'use strict';

const STORAGE_KEY = 'questify_testbench_session_v1';
const VERCEL_SAFE_PDF_BYTES = 4 * 1024 * 1024; // 4 MB warning (batas Vercel 4.5 MB)
const DEMO_ACCOUNTS = {
    ADMIN: { email: 'admin@questify.ac.id', password: 'admin123' },
    DOSEN: { email: 'dosen@questify.ac.id', password: 'dosen123' },
    MAHASISWA: { email: 'mahasiswa@questify.ac.id', password: 'mhs123' },
};
const PREDIKAT_KEYS = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'];

const state = {
    accessToken: null,
    refreshToken: null,
    user: null,
    activeTab: null,
    usersCache: [],
    modulsCache: [],
    challengesCache: [],
    refreshPromise: null,
};

// ===== Helpers =====
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const escapeHtml = (value) =>
    String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const formatDateTime = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
    });
};

const formatFileSize = (bytes) => {
    if (!Number.isFinite(bytes)) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const getUserDisplayName = (user) => {
    if (!user) return '-';
    const p = user.profile || {};
    return p.nama_tu || p.nama_dosen || p.nama_mhs || user.email || '-';
};

const getUserNomorInduk = (user) => {
    if (!user) return '-';
    const p = user.profile || {};
    return p.nip || p.nidn || p.nim || '-';
};

const debounce = (fn, wait = 260) => {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    };
};

const toast = (message, type = 'info') => {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
        el.remove();
    }, 3600);
};

const saveSession = () => {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
            accessToken: state.accessToken,
            refreshToken: state.refreshToken,
            user: state.user,
        })
    );
};

const loadSession = () => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!parsed?.accessToken || !parsed?.user) return false;
        state.accessToken = parsed.accessToken;
        state.refreshToken = parsed.refreshToken || null;
        state.user = parsed.user;
        return true;
    } catch {
        return false;
    }
};

const clearSession = () => {
    state.accessToken = null;
    state.refreshToken = null;
    state.user = null;
    state.activeTab = null;
    state.usersCache = [];
    state.modulsCache = [];
    state.challengesCache = [];
    localStorage.removeItem(STORAGE_KEY);
};

// ===== Modal =====
const openModal = ({ title, html, wide = false, onMount = null }) => {
    const overlay = $('#modal-overlay');
    const dialog = $('#modal-dialog');
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = html;
    dialog.classList.toggle('wide', Boolean(wide));
    overlay.classList.remove('hidden');
    document.body.classList.add('modal-open');
    if (typeof onMount === 'function') {
        onMount($('#modal-body'));
    }
};

const closeModal = () => {
    $('#modal-overlay').classList.add('hidden');
    $('#modal-body').innerHTML = '';
    document.body.classList.remove('modal-open');
};

// ===== API Client (with single-flight token refresh) =====
const refreshTokensSilently = async () => {
    if (!state.refreshToken) return false;
    if (state.refreshPromise) return state.refreshPromise;

    state.refreshPromise = (async () => {
        try {
            const res = await fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refreshToken: state.refreshToken }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.data?.accessToken) {
                return false;
            }
            state.accessToken = json.data.accessToken;
            state.refreshToken = json.data.refreshToken;
            saveSession();
            return true;
        } catch {
            return false;
        } finally {
            state.refreshPromise = null;
        }
    })();

    return state.refreshPromise;
};

const apiFetch = async (url, options = {}) => {
    const {
        method = 'GET',
        body = undefined,
        headers = {},
        skipAuth = false,
        skipRefresh = false,
        rawResponse = false,
    } = options;

    const finalHeaders = { ...headers };
    if (!skipAuth && state.accessToken) {
        finalHeaders.Authorization = `Bearer ${state.accessToken}`;
    }

    let finalBody = body;
    if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
        finalHeaders['Content-Type'] = 'application/json';
        finalBody = JSON.stringify(body);
    }

    const res = await fetch(url, {
        method,
        headers: finalHeaders,
        body: finalBody,
    });

    if (res.status === 401 && !skipAuth && !skipRefresh && state.refreshToken) {
        const refreshed = await refreshTokensSilently();
        if (refreshed) {
            return apiFetch(url, { ...options, skipRefresh: true });
        }
        clearSession();
        showLoginView('Sesi Anda telah berakhir. Silakan login kembali.');
        throw new Error('Sesi berakhir.');
    }

    if (rawResponse) {
        if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            const err = new Error(errJson?.message || `HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }
        return res;
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
        const err = new Error(json?.message || `Terjadi kesalahan (HTTP ${res.status}).`);
        err.status = res.status;
        err.payload = json;
        throw err;
    }
    return json;
};

// ===== Health Check =====
const checkHealth = async () => {
    const loginPill = $('#login-health-pill');
    const topbarHealth = $('#topbar-health');
    try {
        const res = await fetch('/api/health');
        const json = await res.json();
        if (res.ok && json?.status === 'success') {
            loginPill.textContent = 'API Online';
            loginPill.className = 'pill pill-ok';
            topbarHealth.textContent = 'API: Online';
            topbarHealth.className = 'status-inline ok';
            return;
        }
        throw new Error('Unexpected status');
    } catch {
        loginPill.textContent = 'API Offline';
        loginPill.className = 'pill pill-fail';
        topbarHealth.textContent = 'API: Offline';
        topbarHealth.className = 'status-inline fail';
    }
};

// ===== Views =====
const getTabsForRole = (role) => {
    if (role === 'ADMIN') {
        return [{ id: 'users', label: 'Manajemen Pengguna' }];
    }
    if (role === 'DOSEN') {
        return [
            { id: 'moduls', label: 'Modul (PDF)' },
            { id: 'challenges', label: 'Challenge & Soal' },
            { id: 'analytics', label: 'Analitik Kelas' },
        ];
    }
    return [
        { id: 'moduls', label: 'Modul (PDF)' },
        { id: 'challenges', label: 'Kerjakan Challenge' },
        { id: 'my-progress', label: 'Progres Saya' },
    ];
};

const showLoginView = (errorMsg = '') => {
    $('#app-view').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
    const errEl = $('#login-error');
    if (errorMsg) {
        errEl.textContent = errorMsg;
        errEl.classList.remove('hidden');
    } else {
        errEl.classList.add('hidden');
    }
};

const showAppView = () => {
    $('#login-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');

    const role = state.user.role;
    const badge = $('#topbar-role-badge');
    badge.textContent = role;
    badge.className = `role-badge role-${role}`;
    $('#topbar-user-name').textContent = getUserDisplayName(state.user);

    const tabs = getTabsForRole(role);
    if (!state.activeTab || !tabs.some((t) => t.id === state.activeTab)) {
        state.activeTab = tabs[0].id;
    }

    renderNavTabs(tabs);
    renderActiveTab();
};

const renderNavTabs = (tabs) => {
    const nav = $('#app-nav');
    nav.innerHTML = tabs
        .map(
            (t) =>
                `<button type="button" class="nav-tab ${t.id === state.activeTab ? 'active' : ''}" data-tab="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`
        )
        .join('');
};

const renderActiveTab = () => {
    const tabs = getTabsForRole(state.user.role);
    renderNavTabs(tabs);
    switch (state.activeTab) {
        case 'users':
            renderAdminUsersTab();
            break;
        case 'moduls':
            renderModulsTab();
            break;
        case 'challenges':
            renderChallengesTab();
            break;
        case 'analytics':
            renderDosenAnalyticsTab();
            break;
        case 'my-progress':
            renderMhsProgressTab();
            break;
        default:
            $('#workspace').innerHTML = '';
    }
};

// ===== Shared UI Renderers =====
const renderDistribusiBars = (dist) => {
    const values = PREDIKAT_KEYS.map((k) => Number(dist?.[k] || 0));
    const maxVal = Math.max(1, ...values);
    return `
    <div class="dist-box">
      <h3>Distribusi Predikat</h3>
      <div class="dist-list">
        ${PREDIKAT_KEYS.map((k) => {
        const count = Number(dist?.[k] || 0);
        const pct = Math.round((count / maxVal) * 100);
        return `
            <div class="dist-row">
              <span class="grade-badge grade-${k}">${k}</span>
              <div class="bar-track"><div class="bar-fill" data-pct="${pct}"></div></div>
              <strong>${count}</strong>
            </div>
          `;
    }).join('')}
      </div>
    </div>
  `;
};

const applyBarWidths = (root) => {
    $$('.bar-fill[data-pct]', root).forEach((el) => {
        const pct = Number(el.getAttribute('data-pct') || 0);
        el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    });
};

// ===== Profile / Token Modal =====
const openProfileModal = async () => {
    openModal({
        title: 'Profil Aktif (/api/auth/me)',
        html: '<p class="muted">Memuat profil terbaru...</p>',
    });

    try {
        const res = await apiFetch('/api/auth/me');
        const me = res.data;
        state.user = me;
        saveSession();
        $('#topbar-user-name').textContent = getUserDisplayName(me);

        const p = me.profile || {};
        openModal({
            title: 'Profil Aktif (/api/auth/me)',
            html: `
        <div class="kv-grid">
          <div class="kv-item"><span>ID Akun</span><strong>${escapeHtml(me.id_akun)}</strong></div>
          <div class="kv-item"><span>Role</span><strong>${escapeHtml(me.role)}</strong></div>
          <div class="kv-item"><span>Email</span><strong>${escapeHtml(me.email)}</strong></div>
          <div class="kv-item"><span>Nomor Induk</span><strong>${escapeHtml(getUserNomorInduk(me))}</strong></div>
          <div class="kv-item"><span>Nama Lengkap</span><strong>${escapeHtml(getUserDisplayName(me))}</strong></div>
          ${p.kelas ? `<div class="kv-item"><span>Kelas</span><strong>${escapeHtml(p.kelas)}</strong></div>` : ''}
        </div>
        <div class="field">
          <label>Response JSON</label>
          <pre class="code-box">${escapeHtml(JSON.stringify(res, null, 2))}</pre>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal="1">Tutup</button>
        </div>
      `,
        });
    } catch (err) {
        openModal({
            title: 'Profil Aktif',
            html: `<div class="alert alert-error">${escapeHtml(err.message)}</div>`,
        });
    }
};

// ===== TAB 1: ADMIN - USERS (CRUDS) =====
const renderAdminUsersTab = () => {
    const ws = $('#workspace');
    ws.innerHTML = `
    <section class="glass panel">
      <div class="section-header">
        <div>
          <h2>Manajemen Pengguna (CRUDS)</h2>
          <p>Kelola akun pengguna lintas role melalui endpoint <code>/api/users</code> khusus ADMIN.</p>
        </div>
        <div class="action-group">
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-user">+ Tambah (/api/users)</button>
        </div>
      </div>

      <div class="toolbar">
        <input id="users-search" type="search" placeholder="Cari email, nama, atau NIP/NIDN/NIM..." />
        <select id="users-role" class="narrow-input">
          <option value="">Semua Role</option>
          <option value="ADMIN">ADMIN</option>
          <option value="DOSEN">DOSEN</option>
          <option value="MAHASISWA">MAHASISWA</option>
        </select>
        <button type="button" class="btn btn-ghost btn-sm" id="users-reload">Muat Ulang</button>
      </div>

      <div id="users-results"><p class="muted">Memuat daftar pengguna...</p></div>
    </section>
  `;

    const loadUsers = async () => {
        const results = $('#users-results');
        const search = ($('#users-search')?.value || '').trim();
        const role = $('#users-role')?.value || '';
        const qs = new URLSearchParams();
        if (search) qs.set('search', search);
        if (role) qs.set('role', role);

        try {
            const res = await apiFetch(`/api/users${qs.toString() ? `?${qs}` : ''}`);
            const list = Array.isArray(res.data) ? res.data : [];
            state.usersCache = list;

            if (!list.length) {
                results.innerHTML = '<div class="empty-state">Tidak ada pengguna yang sesuai filter.</div>';
                return;
            }

            results.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Role</th>
                <th>Nama Lengkap</th>
                <th>Email</th>
                <th>Nomor Induk</th>
                <th>Kelas</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${list
                    .map((u) => {
                        const isSelf = Number(u.id_akun) === Number(state.user.id_akun);
                        return `
                    <tr>
                      <td>${escapeHtml(u.id_akun)}</td>
                      <td><span class="role-badge role-${escapeHtml(u.role)}">${escapeHtml(u.role)}</span></td>
                      <td>${escapeHtml(u.nama_lengkap || '-')}${isSelf ? ' <span class="pill pill-muted">Anda</span>' : ''}</td>
                      <td>${escapeHtml(u.email)}</td>
                      <td>${escapeHtml(u.nomor_induk || '-')}</td>
                      <td>${escapeHtml(u.kelas || '-')}</td>
                      <td>
                        <div class="table-actions">
                          <button type="button" class="btn btn-ghost btn-sm" data-action="edit-user" data-id="${escapeHtml(u.id_akun)}">Edit</button>
                          <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete-user" data-id="${escapeHtml(u.id_akun)}" ${isSelf ? 'disabled title="Tidak dapat menghapus akun sendiri"' : ''}>Hapus</button>
                        </div>
                      </td>
                    </tr>
                  `;
                    })
                    .join('')}
            </tbody>
          </table>
        </div>
      `;
        } catch (err) {
            results.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
    };

    $('#users-search').addEventListener('input', debounce(loadUsers));
    $('#users-role').addEventListener('change', loadUsers);
    $('#users-reload').addEventListener('click', loadUsers);
    $('#btn-add-user').addEventListener('click', () => openUserFormModal({ user: null, onDone: loadUsers }));

    ws.onclick = async (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const id = Number(btn.getAttribute('data-id'));
        const action = btn.getAttribute('data-action');
        const targetUser = state.usersCache.find((u) => Number(u.id_akun) === id);

        if (action === 'edit-user' && targetUser) {
            openUserFormModal({ user: targetUser, onDone: loadUsers });
        } else if (action === 'delete-user' && targetUser) {
            if (!confirm(`Hapus akun ${targetUser.email} (${targetUser.role})?`)) return;
            try {
                await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
                toast('Pengguna berhasil dihapus.', 'success');
                loadUsers();
            } catch (err) {
                toast(err.message, 'error');
            }
        }
    };

    loadUsers();
};

const openUserFormModal = ({ user = null, onDone }) => {
  const isEdit = Boolean(user);
  const initialRole = isEdit ? user.role : 'MAHASISWA';

  const title = isEdit
    ? `Edit Pengguna #${user.id_akun} (/api/users/${user.id_akun})`
    : 'Tambah Pengguna (/api/users)';

  const renderRoleFieldsHtml = (role) => {
    const sameRole = isEdit && user.role === role;
    const initNomor = sameRole ? user.nomor_induk || '' : '';
    const initNama = sameRole ? user.nama_lengkap || '' : '';
    const initKelas = sameRole ? user.kelas || '' : '';

    if (role === 'ADMIN') {
      return `
        <div class="form-grid-2">
          <div class="field">
            <label for="uf-nip">NIP (maks 18 digit)</label>
            <input id="uf-nip" type="text" maxlength="18" required value="${escapeHtml(initNomor)}" />
          </div>
          <div class="field">
            <label for="uf-nama-tu">Nama TU</label>
            <input id="uf-nama-tu" type="text" maxlength="100" required value="${escapeHtml(initNama)}" placeholder="Huruf & spasi tunggal" />
          </div>
        </div>
      `;
    }
    if (role === 'DOSEN') {
      return `
        <div class="form-grid-2">
          <div class="field">
            <label for="uf-nidn">NIDN (maks 10 digit)</label>
            <input id="uf-nidn" type="text" maxlength="10" required value="${escapeHtml(initNomor)}" />
          </div>
          <div class="field">
            <label for="uf-nama-dosen">Nama Dosen</label>
            <input id="uf-nama-dosen" type="text" maxlength="100" required value="${escapeHtml(initNama)}" placeholder="Tanpa gelar/tanda baca" />
          </div>
        </div>
      `;
    }
    return `
      <div class="form-grid-2">
        <div class="field">
          <label for="uf-nim">NIM (maks 11 digit)</label>
          <input id="uf-nim" type="text" maxlength="11" required value="${escapeHtml(initNomor)}" />
        </div>
        <div class="field">
          <label for="uf-nama-mhs">Nama Mahasiswa</label>
          <input id="uf-nama-mhs" type="text" maxlength="100" required value="${escapeHtml(initNama)}" placeholder="Huruf & spasi tunggal" />
        </div>
      </div>
      <div class="field">
        <label for="uf-kelas">Kelas (1 huruf kapital A-Z)</label>
        <input id="uf-kelas" type="text" maxlength="1" required value="${escapeHtml(initKelas)}" placeholder="A" />
      </div>
    `;
  };

  openModal({
    title,
    html: `
      <div id="uf-error" class="alert alert-error hidden"></div>
      <div class="alert alert-info small">
        Memakai field spesifik per role (<code>nip/nama_tu</code>, <code>nidn/nama_dosen</code>, <code>nim/nama_mhs/kelas</code>).
      </div>
      <form id="user-form" class="form-stack">
        <div class="form-grid-2">
          <div class="field">
            <label for="uf-email">Email</label>
            <input id="uf-email" type="email" maxlength="100" required value="${escapeHtml(isEdit ? user.email : '')}" />
          </div>
          <div class="field">
            <label for="uf-role">Role</label>
            <select id="uf-role">
              <option value="MAHASISWA" ${initialRole === 'MAHASISWA' ? 'selected' : ''}>MAHASISWA</option>
              <option value="DOSEN" ${initialRole === 'DOSEN' ? 'selected' : ''}>DOSEN</option>
              <option value="ADMIN" ${initialRole === 'ADMIN' ? 'selected' : ''}>ADMIN</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="uf-password">Password ${isEdit ? '(opsional — kosongkan jika tidak diubah)' : '(6-72 karakter)'}</label>
          <input id="uf-password" type="password" ${isEdit ? '' : 'required'} minlength="6" maxlength="72" placeholder="${isEdit ? 'Biarkan kosong agar tetap sama' : 'Minimal 6 karakter'}" />
        </div>
        <div id="uf-role-fields">${renderRoleFieldsHtml(initialRole)}</div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal="1">Batal</button>
          <button type="submit" class="btn btn-primary" id="uf-submit">Simpan</button>
        </div>
      </form>
    `,
    onMount: (root) => {
      const roleSelect = $('#uf-role', root);
      const roleFields = $('#uf-role-fields', root);
      roleSelect.addEventListener('change', () => {
        roleFields.innerHTML = renderRoleFieldsHtml(roleSelect.value);
      });

      $('#user-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = $('#uf-error', root);
        errBox.classList.add('hidden');
        const submitBtn = $('#uf-submit', root);
        submitBtn.disabled = true;

        const role = roleSelect.value;
        const email = $('#uf-email', root).value.trim();
        const password = $('#uf-password', root).value;

        const payload = { email, role };
        if (password) payload.password = password;

        if (role === 'ADMIN') {
          payload.nip = $('#uf-nip', root).value.trim();
          payload.nama_tu = $('#uf-nama-tu', root).value.trim();
        } else if (role === 'DOSEN') {
          payload.nidn = $('#uf-nidn', root).value.trim();
          payload.nama_dosen = $('#uf-nama-dosen', root).value.trim();
        } else {
          payload.nim = $('#uf-nim', root).value.trim();
          payload.nama_mhs = $('#uf-nama-mhs', root).value.trim();
          payload.kelas = $('#uf-kelas', root).value.trim().toUpperCase();
        }

        try {
          const url = isEdit ? `/api/users/${user.id_akun}` : '/api/users';
          const method = isEdit ? 'PUT' : 'POST';
          await apiFetch(url, { method, body: payload });
          toast(isEdit ? 'Data pengguna diperbarui.' : 'Pengguna berhasil ditambahkan.', 'success');
          closeModal();
          onDone?.();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        } finally {
          submitBtn.disabled = false;
        }
      });
    },
  });
};

// ===== TAB 2: MODULS (DOSEN & MAHASISWA) =====
const downloadModulPdf = async (id, fallbackName) => {
    try {
        toast('Mengunduh PDF dari Supabase Storage...', 'info');
        const res = await apiFetch(`/api/moduls/${id}/download`, { rawResponse: true });
        const disposition = res.headers.get('Content-Disposition') || '';
        let filename = fallbackName || `modul-${id}.pdf`;

        const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
        const asciiMatch = disposition.match(/filename="([^"]+)"/i);
        if (utfMatch) {
            filename = decodeURIComponent(utfMatch[1]);
        } else if (asciiMatch) {
            filename = asciiMatch[1];
        }

        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
        toast(`Berhasil mengunduh ${filename}`, 'success');
    } catch (err) {
        toast(err.message, 'error');
    }
};

const renderModulsTab = () => {
    const isDosen = state.user.role === 'DOSEN';
    const myNidn = state.user.profile?.nidn || '';
    const ws = $('#workspace');

    ws.innerHTML = `
    <section class="glass panel">
      <div class="section-header">
        <div>
          <h2>Daftar Modul Pembelajaran</h2>
          <p>File PDF tersimpan aman di bucket privat Supabase Storage dan diunduh lewat JWT.</p>
        </div>
        ${isDosen ? '<button type="button" class="btn btn-primary btn-sm" id="btn-add-modul">+ Tambah Modul (PDF)</button>' : ''}
      </div>

      <div class="toolbar">
        <input id="moduls-search" type="search" placeholder="Cari judul, deskripsi, nama file, atau dosen..." />
        <input id="moduls-nidn" type="text" class="narrow-input" placeholder="Filter NIDN" />
        <button type="button" class="btn btn-ghost btn-sm" id="moduls-reload">Muat Ulang</button>
      </div>

      <div id="moduls-results"><p class="muted">Memuat modul...</p></div>
    </section>
  `;

    const loadModuls = async () => {
        const results = $('#moduls-results');
        const search = ($('#moduls-search')?.value || '').trim();
        const nidn = ($('#moduls-nidn')?.value || '').trim();
        const qs = new URLSearchParams();
        if (search) qs.set('search', search);
        if (nidn) qs.set('nidn', nidn);

        try {
            const res = await apiFetch(`/api/moduls${qs.toString() ? `?${qs}` : ''}`);
            const list = Array.isArray(res.data) ? res.data : [];
            state.modulsCache = list;

            if (!list.length) {
                results.innerHTML = '<div class="empty-state">Belum ada modul yang ditemukan.</div>';
                return;
            }

            results.innerHTML = `
        <div class="cards-grid">
          ${list
                    .map((m) => {
                        const isOwner = isDosen && m.nidn === myNidn;
                        return `
                <article class="item-card">
                  <div class="item-card-top">
                    <h3>${escapeHtml(m.judul_modul)}</h3>
                    <span class="pill pill-muted">${escapeHtml(m.jumlah_challenge)} Challenge</span>
                  </div>
                  <p>${escapeHtml(m.deskripsi)}</p>
                  <div class="meta-row">
                    <span>Dosen: <strong>${escapeHtml(m.nama_dosen || m.nidn)}</strong></span>
                    <span>File: <code>${escapeHtml(m.nama_file)}</code></span>
                    <span>ID #${escapeHtml(m.id_modul)}</span>
                  </div>
                  <div class="card-actions">
                    <button type="button" class="btn btn-teal btn-sm" data-action="dl-modul" data-id="${escapeHtml(m.id_modul)}">Unduh PDF</button>
                    ${isOwner ? `<button type="button" class="btn btn-ghost btn-sm" data-action="edit-modul" data-id="${escapeHtml(m.id_modul)}">Edit</button>` : ''}
                    ${isOwner ? `<button type="button" class="btn btn-danger-soft btn-sm" data-action="del-modul" data-id="${escapeHtml(m.id_modul)}">Hapus</button>` : ''}
                  </div>
                </article>
              `;
                    })
                    .join('')}
        </div>
      `;
        } catch (err) {
            results.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
    };

    $('#moduls-search').addEventListener('input', debounce(loadModuls));
    $('#moduls-nidn').addEventListener('input', debounce(loadModuls));
    $('#moduls-reload').addEventListener('click', loadModuls);
    if (isDosen) {
        $('#btn-add-modul').addEventListener('click', () => openModulFormModal({ modul: null, onDone: loadModuls }));
    }

    ws.onclick = async (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const id = Number(btn.getAttribute('data-id'));
        const modul = state.modulsCache.find((m) => Number(m.id_modul) === id);
        if (!modul) return;

        if (action === 'dl-modul') {
            await downloadModulPdf(id, modul.nama_file);
        } else if (action === 'edit-modul') {
            openModulFormModal({ modul, onDone: loadModuls });
        } else if (action === 'del-modul') {
            if (!confirm(`Hapus modul "${modul.judul_modul}" beserta file PDF di Supabase Storage?`)) return;
            try {
                await apiFetch(`/api/moduls/${id}`, { method: 'DELETE' });
                toast('Modul berhasil dihapus.', 'success');
                loadModuls();
            } catch (err) {
                toast(err.message, 'error');
            }
        }
    };

    loadModuls();
};

const openModulFormModal = ({ modul, onDone }) => {
    const isEdit = Boolean(modul);
    openModal({
        title: isEdit ? `Edit Modul #${modul.id_modul}` : 'Tambah Modul Baru (Upload PDF)',
        html: `
      <div id="mf-error" class="alert alert-error hidden"></div>
      <div id="mf-size-warn" class="alert alert-warn hidden"></div>
      <form id="modul-form" class="form-stack">
        <div class="field">
          <label for="mf-judul">Judul Modul (maks 100 karakter)</label>
          <input id="mf-judul" type="text" maxlength="100" required value="${escapeHtml(isEdit ? modul.judul_modul : '')}" />
        </div>
        <div class="field">
          <label for="mf-deskripsi">Deskripsi</label>
          <textarea id="mf-deskripsi" required>${escapeHtml(isEdit ? modul.deskripsi : '')}</textarea>
        </div>
        <div class="field">
          <label for="mf-file">File PDF ${isEdit ? '(opsional — unggah jika ingin mengganti)' : '(wajib .pdf)'}</label>
          <input id="mf-file" type="file" accept="application/pdf,.pdf" ${isEdit ? '' : 'required'} />
          <span class="field-hint" id="mf-file-info">
            ${isEdit ? `File saat ini: ${escapeHtml(modul.nama_file)}. ` : ''}Disarankan &lt; 4 MB agar aman dengan batas payload serverless Vercel (4,5 MB).
          </span>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal="1">Batal</button>
          <button type="submit" class="btn btn-primary" id="mf-submit">${isEdit ? 'Simpan Perubahan' : 'Unggah Modul'}</button>
        </div>
      </form>
    `,
        onMount: (root) => {
            const fileInput = $('#mf-file', root);
            const sizeWarn = $('#mf-size-warn', root);
            const fileInfo = $('#mf-file-info', root);

            fileInput.addEventListener('change', () => {
                sizeWarn.classList.add('hidden');
                const f = fileInput.files?.[0];
                if (!f) return;
                fileInfo.textContent = `Dipilih: ${f.name} (${formatFileSize(f.size)})`;
                if (f.size > VERCEL_SAFE_PDF_BYTES) {
                    sizeWarn.textContent = `Ukuran file ${formatFileSize(f.size)} melebihi 4 MB. Di deployment Vercel Serverless, request > 4,5 MB dapat ditolak (413 Payload Too Large).`;
                    sizeWarn.classList.remove('hidden');
                }
            });

            $('#modul-form', root).addEventListener('submit', async (e) => {
                e.preventDefault();
                const errBox = $('#mf-error', root);
                errBox.classList.add('hidden');
                const submitBtn = $('#mf-submit', root);
                submitBtn.disabled = true;

                const judul = $('#mf-judul', root).value.trim();
                const deskripsi = $('#mf-deskripsi', root).value.trim();
                const file = fileInput.files?.[0];

                try {
                    if (isEdit && !file) {
                        await apiFetch(`/api/moduls/${modul.id_modul}`, {
                            method: 'PUT',
                            body: { judul_modul: judul, deskripsi },
                        });
                    } else {
                        const fd = new FormData();
                        fd.append('judul_modul', judul);
                        fd.append('deskripsi', deskripsi);
                        if (file) fd.append('file', file);
                        await apiFetch(isEdit ? `/api/moduls/${modul.id_modul}` : '/api/moduls', {
                            method: isEdit ? 'PUT' : 'POST',
                            body: fd,
                        });
                    }

                    toast(isEdit ? 'Modul berhasil diperbarui.' : 'Modul berhasil diunggah.', 'success');
                    closeModal();
                    onDone?.();
                } catch (err) {
                    errBox.textContent = err.message;
                    errBox.classList.remove('hidden');
                } finally {
                    submitBtn.disabled = false;
                }
            });
        },
    });
};

// ===== TAB 3: CHALLENGES (DOSEN & MAHASISWA) =====
const ensureModulsOptions = async () => {
    try {
        const res = await apiFetch('/api/moduls');
        state.modulsCache = Array.isArray(res.data) ? res.data : [];
    } catch {
        // Abaikan jika gagal memuat opsi dropdown
    }
    return state.modulsCache;
};

const renderChallengesTab = async () => {
    const isDosen = state.user.role === 'DOSEN';
    const myNidn = state.user.profile?.nidn || '';
    const ws = $('#workspace');

    ws.innerHTML = `
    <section class="glass panel">
      <div class="section-header">
        <div>
          <h2>${isDosen ? 'Challenge & Bank Soal' : 'Daftar Challenge'}</h2>
          <p>${isDosen ? 'Kelola challenge beserta soal pilihan ganda dan kunci jawaban.' : 'Kunci jawaban disembunyikan dari mahasiswa. Percobaan ulang akan memicu penalti skor otomatis dari trigger PostgreSQL.'}</p>
        </div>
        ${isDosen ? '<button type="button" class="btn btn-primary btn-sm" id="btn-add-challenge">+ Buat Challenge</button>' : ''}
      </div>

      <div class="toolbar">
        <input id="challenges-search" type="search" placeholder="Cari judul challenge, modul, atau dosen..." />
        <select id="challenges-modul">
          <option value="">Semua Modul</option>
        </select>
        <button type="button" class="btn btn-ghost btn-sm" id="challenges-reload">Muat Ulang</button>
      </div>

      <div id="challenges-results"><p class="muted">Memuat daftar challenge...</p></div>
    </section>
  `;

    const moduls = await ensureModulsOptions();
    const modulSelect = $('#challenges-modul');
    if (modulSelect) {
        modulSelect.innerHTML =
            '<option value="">Semua Modul</option>' +
            moduls.map((m) => `<option value="${escapeHtml(m.id_modul)}">${escapeHtml(m.judul_modul)}</option>`).join('');
    }

    const loadChallenges = async () => {
        const results = $('#challenges-results');
        const search = ($('#challenges-search')?.value || '').trim();
        const idModul = $('#challenges-modul')?.value || '';
        const qs = new URLSearchParams();
        if (search) qs.set('search', search);
        if (idModul) qs.set('id_modul', idModul);

        try {
            const res = await apiFetch(`/api/challenges${qs.toString() ? `?${qs}` : ''}`);
            const list = Array.isArray(res.data) ? res.data : [];
            state.challengesCache = list;

            if (!list.length) {
                results.innerHTML = '<div class="empty-state">Belum ada challenge yang ditemukan.</div>';
                return;
            }

            results.innerHTML = `
        <div class="cards-grid">
          ${list
                    .map((c) => {
                        const isOwner = isDosen && c.nidn === myNidn;
                        const h = c.hasil_saya;
                        return `
                <article class="item-card">
                  <div class="item-card-top">
                    <h3>${escapeHtml(c.judul_challenge)}</h3>
                    <span class="pill pill-muted">${escapeHtml(c.jumlah_soal)} Soal</span>
                  </div>
                  <div class="meta-row">
                    <span>Modul: <strong>${escapeHtml(c.judul_modul || `#${c.id_modul}`)}</strong></span>
                    <span>Dosen: ${escapeHtml(c.nama_dosen || c.nidn)}</span>
                  </div>
                  ${!isDosen
                                ? h
                                    ? `<div class="meta-row">
                             <span class="grade-badge grade-${escapeHtml(h.predikat)}">Predikat ${escapeHtml(h.predikat)}</span>
                             <span>Skor Akhir: <strong>${escapeHtml(h.skor_akhir)}</strong></span>
                             <span>Percobaan: <strong>${escapeHtml(h.jumlah_percobaan)}x</strong></span>
                           </div>`
                                    : '<div><span class="pill pill-warn">Belum Dikerjakan</span></div>'
                                : ''
                            }
                  <div class="card-actions">
                    ${isDosen
                                ? `<button type="button" class="btn btn-teal btn-sm" data-action="view-challenge" data-id="${escapeHtml(c.id_challenge)}">Lihat Soal</button>
                           ${isOwner ? `<button type="button" class="btn btn-ghost btn-sm" data-action="edit-challenge" data-id="${escapeHtml(c.id_challenge)}">Edit</button>` : ''}
                           ${isOwner ? `<button type="button" class="btn btn-danger-soft btn-sm" data-action="del-challenge" data-id="${escapeHtml(c.id_challenge)}">Hapus</button>` : ''}`
                                : `<button type="button" class="btn btn-primary btn-sm" data-action="take-challenge" data-id="${escapeHtml(c.id_challenge)}">${h ? 'Ulangi (Uji Penalti)' : 'Kerjakan Challenge'}</button>`
                            }
                  </div>
                </article>
              `;
                    })
                    .join('')}
        </div>
      `;
        } catch (err) {
            results.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
    };

    $('#challenges-search').addEventListener('input', debounce(loadChallenges));
    $('#challenges-modul').addEventListener('change', loadChallenges);
    $('#challenges-reload').addEventListener('click', loadChallenges);
    if (isDosen) {
        $('#btn-add-challenge').addEventListener('click', () => openChallengeFormModal({ challenge: null, onDone: loadChallenges }));
    }

    ws.onclick = async (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const id = Number(btn.getAttribute('data-id'));

        if (action === 'view-challenge') {
            await openViewChallengeModal(id);
        } else if (action === 'edit-challenge') {
            try {
                const res = await apiFetch(`/api/challenges/${id}`);
                openChallengeFormModal({ challenge: res.data, onDone: loadChallenges });
            } catch (err) {
                toast(err.message, 'error');
            }
        } else if (action === 'del-challenge') {
            const target = state.challengesCache.find((c) => Number(c.id_challenge) === id);
            if (!confirm(`Hapus challenge "${target?.judul_challenge || `#${id}`}" beserta semua soalnya?`)) return;
            try {
                await apiFetch(`/api/challenges/${id}`, { method: 'DELETE' });
                toast('Challenge berhasil dihapus.', 'success');
                loadChallenges();
            } catch (err) {
                toast(err.message, 'error');
            }
        } else if (action === 'take-challenge') {
            await openQuizModal(id, loadChallenges);
        }
    };

    loadChallenges();
};

const openViewChallengeModal = async (id) => {
    openModal({
        title: `Detail Challenge #${id}`,
        wide: true,
        html: '<p class="muted">Memuat soal...</p>',
    });
    try {
        const res = await apiFetch(`/api/challenges/${id}`);
        const c = res.data;
        const soal = Array.isArray(c.soal) ? c.soal : [];
        openModal({
            title: `${c.judul_challenge} (Mode Dosen)`,
            wide: true,
            html: `
        <div class="meta-row" style="margin-bottom:14px;">
          <span>Modul: <strong>${escapeHtml(c.judul_modul || `#${c.id_modul}`)}</strong></span>
          <span>Jumlah Soal: <strong>${escapeHtml(soal.length)}</strong></span>
        </div>
        <div class="form-stack">
          ${soal
                    .map(
                        (s) => `
              <div class="soal-block">
                <strong>${escapeHtml(s.nomor_soal)}. ${escapeHtml(s.pertanyaan)}</strong>
                ${['A', 'B', 'C', 'D']
                                .map((k) => {
                                    const text = s[`opsi_${k.toLowerCase()}`];
                                    const isKey = s.kunci_jawaban === k;
                                    return `<div class="quiz-option ${isKey ? 'correct-view' : ''}"><strong>${k}.</strong> <span>${escapeHtml(text)} ${isKey ? '&nbsp;<span class="pill pill-ok">Kunci</span>' : ''}</span></div>`;
                                })
                                .join('')}
              </div>
            `
                    )
                    .join('')}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal="1">Tutup</button>
        </div>
      `,
        });
    } catch (err) {
        openModal({
            title: 'Detail Challenge',
            html: `<div class="alert alert-error">${escapeHtml(err.message)}</div>`,
        });
    }
};

const openChallengeFormModal = async ({ challenge, onDone }) => {
    const isEdit = Boolean(challenge);
    const moduls = await ensureModulsOptions();
    if (!isEdit && !moduls.length) {
        toast('Buat minimal 1 Modul terlebih dahulu sebelum membuat Challenge.', 'error');
        return;
    }

    let draftSoal = isEdit && Array.isArray(challenge.soal) && challenge.soal.length
        ? challenge.soal.map((s) => ({
            pertanyaan: s.pertanyaan || '',
            opsi_a: s.opsi_a || '',
            opsi_b: s.opsi_b || '',
            opsi_c: s.opsi_c || '',
            opsi_d: s.opsi_d || '',
            kunci_jawaban: s.kunci_jawaban || 'A',
        }))
        : [
            {
                pertanyaan: '',
                opsi_a: '',
                opsi_b: '',
                opsi_c: '',
                opsi_d: '',
                kunci_jawaban: 'A',
            },
        ];

    const renderSoalInputs = () =>
        draftSoal
            .map(
                (s, idx) => `
        <div class="soal-block" data-soal-idx="${idx}">
          <div class="soal-block-head">
            <strong>Soal #${idx + 1}</strong>
            ${draftSoal.length > 1
                        ? `<button type="button" class="btn btn-danger-soft btn-sm" data-remove-soal="${idx}">Hapus Soal</button>`
                        : ''
                    }
          </div>
          <div class="field">
            <label>Pertanyaan</label>
            <textarea data-field="pertanyaan" required>${escapeHtml(s.pertanyaan)}</textarea>
          </div>
          <div class="form-grid-2">
            <div class="field"><label>Opsi A</label><input data-field="opsi_a" maxlength="255" required value="${escapeHtml(s.opsi_a)}" /></div>
            <div class="field"><label>Opsi B</label><input data-field="opsi_b" maxlength="255" required value="${escapeHtml(s.opsi_b)}" /></div>
            <div class="field"><label>Opsi C</label><input data-field="opsi_c" maxlength="255" required value="${escapeHtml(s.opsi_c)}" /></div>
            <div class="field"><label>Opsi D</label><input data-field="opsi_d" maxlength="255" required value="${escapeHtml(s.opsi_d)}" /></div>
          </div>
          <div class="field">
            <label>Kunci Jawaban</label>
            <select data-field="kunci_jawaban">
              ${['A', 'B', 'C', 'D']
                        .map((k) => `<option value="${k}" ${s.kunci_jawaban === k ? 'selected' : ''}>Opsi ${k}</option>`)
                        .join('')}
            </select>
          </div>
        </div>
      `
            )
            .join('');

    openModal({
        title: isEdit ? `Edit Challenge #${challenge.id_challenge}` : 'Buat Challenge Baru',
        wide: true,
        html: `
      <div id="cf-error" class="alert alert-error hidden"></div>
      <form id="challenge-form" class="form-stack">
        <div class="form-grid-2">
          <div class="field">
            <label for="cf-modul">Modul Terkait</label>
            <select id="cf-modul" required>
              ${moduls
                .map(
                    (m) =>
                        `<option value="${escapeHtml(m.id_modul)}" ${isEdit && Number(challenge.id_modul) === Number(m.id_modul) ? 'selected' : ''}>${escapeHtml(m.judul_modul)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label for="cf-judul">Judul Challenge (huruf, angka, spasi tunggal)</label>
            <input id="cf-judul" type="text" maxlength="100" required value="${escapeHtml(isEdit ? challenge.judul_challenge : '')}" placeholder="Contoh: Kuis Normalisasi Basis Data 1" />
          </div>
        </div>

        <div id="cf-soal-list" class="form-stack">${renderSoalInputs()}</div>

        <div>
          <button type="button" class="btn btn-teal btn-sm" id="cf-add-soal">+ Tambah Soal</button>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal="1">Batal</button>
          <button type="submit" class="btn btn-primary" id="cf-submit">${isEdit ? 'Simpan Perubahan' : 'Buat Challenge'}</button>
        </div>
      </form>
    `,
        onMount: (root) => {
            const soalContainer = $('#cf-soal-list', root);

            const syncDraftFromDom = () => {
                draftSoal = $$('.soal-block', soalContainer).map((block) => ({
                    pertanyaan: $('[data-field="pertanyaan"]', block).value,
                    opsi_a: $('[data-field="opsi_a"]', block).value,
                    opsi_b: $('[data-field="opsi_b"]', block).value,
                    opsi_c: $('[data-field="opsi_c"]', block).value,
                    opsi_d: $('[data-field="opsi_d"]', block).value,
                    kunci_jawaban: $('[data-field="kunci_jawaban"]', block).value,
                }));
            };

            $('#cf-add-soal', root).addEventListener('click', () => {
                syncDraftFromDom();
                draftSoal.push({ pertanyaan: '', opsi_a: '', opsi_b: '', opsi_c: '', opsi_d: '', kunci_jawaban: 'A' });
                soalContainer.innerHTML = renderSoalInputs();
            });

            soalContainer.addEventListener('click', (e) => {
                const rmBtn = e.target.closest('[data-remove-soal]');
                if (!rmBtn) return;
                syncDraftFromDom();
                const idx = Number(rmBtn.getAttribute('data-remove-soal'));
                draftSoal.splice(idx, 1);
                soalContainer.innerHTML = renderSoalInputs();
            });

            $('#challenge-form', root).addEventListener('submit', async (e) => {
                e.preventDefault();
                syncDraftFromDom();
                const errBox = $('#cf-error', root);
                errBox.classList.add('hidden');
                const submitBtn = $('#cf-submit', root);
                submitBtn.disabled = true;

                const payload = {
                    id_modul: Number($('#cf-modul', root).value),
                    judul_challenge: $('#cf-judul', root).value.trim(),
                    soal: draftSoal.map((s, idx) => ({
                        nomor_soal: idx + 1,
                        pertanyaan: s.pertanyaan.trim(),
                        opsi_a: s.opsi_a.trim(),
                        opsi_b: s.opsi_b.trim(),
                        opsi_c: s.opsi_c.trim(),
                        opsi_d: s.opsi_d.trim(),
                        kunci_jawaban: s.kunci_jawaban,
                    })),
                };

                try {
                    await apiFetch(isEdit ? `/api/challenges/${challenge.id_challenge}` : '/api/challenges', {
                        method: isEdit ? 'PUT' : 'POST',
                        body: payload,
                    });
                    toast(isEdit ? 'Challenge berhasil diperbarui.' : 'Challenge berhasil dibuat.', 'success');
                    closeModal();
                    onDone?.();
                } catch (err) {
                    errBox.textContent = err.message;
                    errBox.classList.remove('hidden');
                } finally {
                    submitBtn.disabled = false;
                }
            });
        },
    });
};

const openQuizModal = async (challengeId, onDone) => {
    openModal({
        title: 'Memuat Challenge...',
        wide: true,
        html: '<p class="muted">Mengambil daftar soal...</p>',
    });

    try {
        const res = await apiFetch(`/api/challenges/${challengeId}`);
        const c = res.data;
        const soal = Array.isArray(c.soal) ? c.soal : [];

        if (!soal.length) {
            openModal({
                title: c.judul_challenge,
                html: '<div class="alert alert-warn">Challenge ini belum memiliki soal.</div><div class="modal-footer"><button type="button" class="btn btn-ghost" data-close-modal="1">Tutup</button></div>',
            });
            return;
        }

        openModal({
            title: c.judul_challenge,
            wide: true,
            html: `
        <div id="quiz-error" class="alert alert-error hidden"></div>
        ${c.hasil_saya
                    ? `<div class="alert alert-warn small">Ini percobaan ulang ke-<strong>${escapeHtml(Number(c.hasil_saya.jumlah_percobaan) + 1)}</strong>. Nilai akhir sebelumnya: <strong>${escapeHtml(c.hasil_saya.skor_akhir)}</strong> (Predikat ${escapeHtml(c.hasil_saya.predikat)}).</div>`
                    : '<div class="alert alert-info small">Jawab semua soal di bawah ini. Kunci jawaban tidak dikirim ke browser mahasiswa.</div>'
                }
        <form id="quiz-form" class="form-stack">
          ${soal
                    .map(
                        (s) => `
              <div class="soal-block">
                <strong>${escapeHtml(s.nomor_soal)}. ${escapeHtml(s.pertanyaan)}</strong>
                ${['A', 'B', 'C', 'D']
                                .map(
                                    (k) => `
                    <label class="quiz-option">
                      <input type="radio" name="soal_${escapeHtml(s.id_soal)}" value="${k}" required />
                      <span><strong>${k}.</strong> ${escapeHtml(s[`opsi_${k.toLowerCase()}`])}</span>
                    </label>
                  `
                                )
                                .join('')}
              </div>
            `
                    )
                    .join('')}
          <div class="modal-footer">
            <button type="button" class="btn btn-ghost" data-close-modal="1">Batal</button>
            <button type="submit" class="btn btn-primary" id="quiz-submit">Kirim Jawaban</button>
          </div>
        </form>
      `,
            onMount: (root) => {
                root.addEventListener('change', (e) => {
                    if (e.target.type === 'radio') {
                        const name = e.target.name;
                        $$(`input[name="${name}"]`, root).forEach((input) => {
                            input.closest('.quiz-option').classList.toggle('selected', input.checked);
                        });
                    }
                });

                $('#quiz-form', root).addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const errBox = $('#quiz-error', root);
                    errBox.classList.add('hidden');
                    const submitBtn = $('#quiz-submit', root);
                    submitBtn.disabled = true;

                    const jawaban = soal.map((s) => {
                        const picked = $(`input[name="soal_${s.id_soal}"]:checked`, root);
                        return { id_soal: s.id_soal, jawaban: picked ? picked.value : '' };
                    });

                    try {
                        const submitRes = await apiFetch(`/api/challenges/${challengeId}/submit`, {
                            method: 'POST',
                            body: { jawaban },
                        });
                        const d = submitRes.data;
                        onDone?.();
                        openQuizResultModal(d, () => openQuizModal(challengeId, onDone));
                    } catch (err) {
                        errBox.textContent = err.message;
                        errBox.classList.remove('hidden');
                    } finally {
                        submitBtn.disabled = false;
                    }
                });
            },
        });
    } catch (err) {
        openModal({
            title: 'Gagal Memuat Challenge',
            html: `<div class="alert alert-error">${escapeHtml(err.message)}</div>`,
        });
    }
};

const openQuizResultModal = (d, onRetry) => {
    const isPenalty = Number(d.jumlah_percobaan) > 1;
    const delta = (Number(d.skor_mentah) - Number(d.skor_akhir)).toFixed(2);

    openModal({
        title: 'Hasil Penilaian Challenge',
        html: `
      <div class="result-hero">
        <span class="grade-badge grade-${escapeHtml(d.predikat)}">Predikat ${escapeHtml(d.predikat)} ${d.label_predikat ? `&bull; ${escapeHtml(d.label_predikat)}` : ''}</span>
        <div class="result-score">${escapeHtml(d.skor_akhir)}</div>
        <div class="muted small">${escapeHtml(d.judul_challenge)} &bull; Percobaan ke-${escapeHtml(d.jumlah_percobaan)}</div>
      </div>

      ${isPenalty
                ? `<div class="alert alert-warn small">Penalti percobaan ke-${escapeHtml(d.jumlah_percobaan)} aktif: Skor mentah <strong>${escapeHtml(d.skor_mentah)}</strong> &rarr; Skor akhir <strong>${escapeHtml(d.skor_akhir)}</strong> (selisih -${escapeHtml(delta)}).</div>`
                : ''
            }

      <div class="kv-grid">
        <div class="kv-item"><span>Jawaban Benar</span><strong>${escapeHtml(d.jumlah_benar)} / ${escapeHtml(d.total_soal)}</strong></div>
        <div class="kv-item"><span>Skor Mentah</span><strong>${escapeHtml(d.skor_mentah)}</strong></div>
        <div class="kv-item"><span>Skor Akhir</span><strong>${escapeHtml(d.skor_akhir)}</strong></div>
        <div class="kv-item"><span>Bobot Nilai</span><strong>${escapeHtml(d.bobot_nilai)}</strong></div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-teal" id="btn-retry-quiz">Coba Ulang (Uji Penalti)</button>
        <button type="button" class="btn btn-primary" data-close-modal="1">Selesai</button>
      </div>
    `,
        onMount: (root) => {
            $('#btn-retry-quiz', root).addEventListener('click', () => onRetry?.());
        },
    });
};

// ===== TAB 4: DOSEN ANALYTICS =====
const renderDosenAnalyticsTab = async () => {
    const ws = $('#workspace');
    ws.innerHTML = `
    <section class="glass panel">
      <div class="section-header">
        <div>
          <h2>Analitik Progres Kelas</h2>
          <p>Ringkasan hasil pengerjaan mahasiswa pada challenge milik Anda (<code>/api/analytics/progress</code>).</p>
        </div>
      </div>

      <div class="toolbar">
        <input id="an-search" type="search" placeholder="Cari NIM, nama mhs, challenge, atau modul..." />
        <select id="an-modul"><option value="">Semua Modul</option></select>
        <select id="an-challenge"><option value="">Semua Challenge</option></select>
        <input id="an-kelas" type="text" class="narrow-input" maxlength="1" placeholder="Kelas (A-Z)" />
        <select id="an-predikat" class="narrow-input">
          <option value="">Semua Predikat</option>
          ${PREDIKAT_KEYS.map((k) => `<option value="${k}">${k}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-ghost btn-sm" id="an-reload">Muat Ulang</button>
      </div>

      <div id="analytics-results"><p class="muted">Memuat analitik kelas...</p></div>
    </section>
  `;

    try {
        const [modRes, chRes] = await Promise.all([apiFetch('/api/moduls'), apiFetch('/api/challenges')]);
        $('#an-modul').innerHTML =
            '<option value="">Semua Modul</option>' +
            (modRes.data || []).map((m) => `<option value="${escapeHtml(m.id_modul)}">${escapeHtml(m.judul_modul)}</option>`).join('');
        $('#an-challenge').innerHTML =
            '<option value="">Semua Challenge</option>' +
            (chRes.data || []).map((c) => `<option value="${escapeHtml(c.id_challenge)}">${escapeHtml(c.judul_challenge)}</option>`).join('');
    } catch {
        // Filter tetap bisa dipakai tanpa opsi lengkap
    }

    const loadAnalytics = async () => {
        const results = $('#analytics-results');
        const qs = new URLSearchParams();
        const search = ($('#an-search')?.value || '').trim();
        const idModul = $('#an-modul')?.value || '';
        const idChallenge = $('#an-challenge')?.value || '';
        const kelas = ($('#an-kelas')?.value || '').trim().toUpperCase();
        const predikat = $('#an-predikat')?.value || '';

        if (search) qs.set('search', search);
        if (idModul) qs.set('id_modul', idModul);
        if (idChallenge) qs.set('id_challenge', idChallenge);
        if (kelas) qs.set('kelas', kelas);
        if (predikat) qs.set('predikat', predikat);

        try {
            const res = await apiFetch(`/api/analytics/progress${qs.toString() ? `?${qs}` : ''}`);
            const d = res.data || {};
            const r = d.ringkasan_keseluruhan || {};
            const perChallenge = Array.isArray(d.ringkasan_per_challenge) ? d.ringkasan_per_challenge : [];
            const details = Array.isArray(d.detail_progres) ? d.detail_progres : [];

            results.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Total Pengumpulan</div><div class="kpi-value">${escapeHtml(r.total_pengumpulan ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Mahasiswa Unik</div><div class="kpi-value">${escapeHtml(r.total_mahasiswa_unik ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Rata-rata Skor Akhir</div><div class="kpi-value">${escapeHtml(r.rata_rata_skor_akhir ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Rata-rata Bobot</div><div class="kpi-value">${escapeHtml(r.rata_rata_bobot ?? 0)}</div></div>
        </div>

        ${renderDistribusiBars(r.distribusi_predikat)}

        <h3 class="sub-heading">Ringkasan per Challenge</h3>
        ${perChallenge.length
                    ? `<div class="table-wrap" style="margin-bottom:18px;">
                <table>
                  <thead>
                    <tr>
                      <th>Challenge</th>
                      <th>Modul</th>
                      <th>Peserta</th>
                      <th>Rata-rata Skor</th>
                      <th>Tertinggi</th>
                      <th>Terendah</th>
                      <th>Rata-rata Percobaan</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${perChallenge
                        .map(
                            (p) => `
                        <tr>
                          <td>${escapeHtml(p.judul_challenge)}</td>
                          <td>${escapeHtml(p.judul_modul || '-')}</td>
                          <td>${escapeHtml(p.jumlah_peserta)}</td>
                          <td><strong>${escapeHtml(p.rata_rata_skor_akhir)}</strong></td>
                          <td>${escapeHtml(p.skor_tertinggi)}</td>
                          <td>${escapeHtml(p.skor_terendah)}</td>
                          <td>${escapeHtml(p.rata_rata_percobaan)}x</td>
                        </tr>
                      `
                        )
                        .join('')}
                  </tbody>
                </table>
              </div>`
                    : '<div class="empty-state" style="margin-bottom:18px;">Belum ada data ringkasan per challenge.</div>'
                }

        <h3 class="sub-heading">Detail Pengumpulan Mahasiswa</h3>
        ${details.length
                    ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>NIM</th>
                      <th>Mahasiswa</th>
                      <th>Kelas</th>
                      <th>Challenge</th>
                      <th>Mentah</th>
                      <th>Akhir</th>
                      <th>Percobaan</th>
                      <th>Predikat</th>
                      <th>Bobot</th>
                      <th>Diperbarui</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${details
                        .map(
                            (item) => `
                        <tr>
                          <td>${escapeHtml(item.nim)}</td>
                          <td>${escapeHtml(item.nama_mhs || '-')}</td>
                          <td>${escapeHtml(item.kelas || '-')}</td>
                          <td>${escapeHtml(item.judul_challenge || '-')}</td>
                          <td>${escapeHtml(item.skor_mentah)}</td>
                          <td><strong>${escapeHtml(item.skor_akhir)}</strong></td>
                          <td>${escapeHtml(item.jumlah_percobaan)}x</td>
                          <td><span class="grade-badge grade-${escapeHtml(item.predikat)}">${escapeHtml(item.predikat)}</span></td>
                          <td>${escapeHtml(item.bobot_nilai)}</td>
                          <td class="small muted">${escapeHtml(formatDateTime(item.updated_at))}</td>
                        </tr>
                      `
                        )
                        .join('')}
                  </tbody>
                </table>
              </div>`
                    : '<div class="empty-state">Belum ada mahasiswa yang mengumpulkan challenge pada filter ini.</div>'
                }
      `;

            applyBarWidths(results);
        } catch (err) {
            results.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
    };

    $('#an-search').addEventListener('input', debounce(loadAnalytics));
    $('#an-kelas').addEventListener('input', debounce(loadAnalytics));
    $('#an-modul').addEventListener('change', loadAnalytics);
    $('#an-challenge').addEventListener('change', loadAnalytics);
    $('#an-predikat').addEventListener('change', loadAnalytics);
    $('#an-reload').addEventListener('click', loadAnalytics);

    loadAnalytics();
};

// ===== TAB 5: MAHASISWA MY PROGRESS =====
const renderMhsProgressTab = async () => {
    const ws = $('#workspace');
    ws.innerHTML = `
    <section class="glass panel">
      <div class="section-header">
        <div>
          <h2>Progres & Riwayat Nilai Saya</h2>
          <p>Ringkasan performa pribadi Anda (<code>/api/analytics/my-progress</code>).</p>
        </div>
      </div>

      <div class="toolbar">
        <input id="mp-search" type="search" placeholder="Cari judul challenge atau modul..." />
        <select id="mp-modul"><option value="">Semua Modul</option></select>
        <select id="mp-challenge"><option value="">Semua Challenge</option></select>
        <button type="button" class="btn btn-ghost btn-sm" id="mp-reload">Muat Ulang</button>
      </div>

      <div id="my-progress-results"><p class="muted">Memuat riwayat nilai...</p></div>
    </section>
  `;

    try {
        const [modRes, chRes] = await Promise.all([apiFetch('/api/moduls'), apiFetch('/api/challenges')]);
        $('#mp-modul').innerHTML =
            '<option value="">Semua Modul</option>' +
            (modRes.data || []).map((m) => `<option value="${escapeHtml(m.id_modul)}">${escapeHtml(m.judul_modul)}</option>`).join('');
        $('#mp-challenge').innerHTML =
            '<option value="">Semua Challenge</option>' +
            (chRes.data || []).map((c) => `<option value="${escapeHtml(c.id_challenge)}">${escapeHtml(c.judul_challenge)}</option>`).join('');
    } catch {
        // Filter tetap berjalan
    }

    const loadProgress = async () => {
        const results = $('#my-progress-results');
        const qs = new URLSearchParams();
        const search = ($('#mp-search')?.value || '').trim();
        const idModul = $('#mp-modul')?.value || '';
        const idChallenge = $('#mp-challenge')?.value || '';
        if (search) qs.set('search', search);
        if (idModul) qs.set('id_modul', idModul);
        if (idChallenge) qs.set('id_challenge', idChallenge);

        try {
            const res = await apiFetch(`/api/analytics/my-progress${qs.toString() ? `?${qs}` : ''}`);
            const d = res.data || {};
            const r = d.ringkasan || {};
            const riwayat = Array.isArray(d.riwayat) ? d.riwayat : [];

            results.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Challenge Dikerjakan</div><div class="kpi-value">${escapeHtml(r.total_challenge_dikerjakan ?? 0)} / ${escapeHtml(r.total_challenge_tersedia ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Rata-rata Skor Akhir</div><div class="kpi-value">${escapeHtml(r.rata_rata_skor_akhir ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Rata-rata Bobot</div><div class="kpi-value">${escapeHtml(r.rata_rata_bobot ?? 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Skor Tertinggi</div><div class="kpi-value">${escapeHtml(r.skor_tertinggi ?? 0)}</div></div>
        </div>

        ${renderDistribusiBars(r.distribusi_predikat)}

        <h3 class="sub-heading">Riwayat Pengerjaan</h3>
        ${riwayat.length
                    ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Challenge</th>
                      <th>Modul</th>
                      <th>Mentah</th>
                      <th>Akhir</th>
                      <th>Percobaan</th>
                      <th>Predikat</th>
                      <th>Bobot</th>
                      <th>Waktu Submit</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${riwayat
                        .map(
                            (item) => `
                        <tr>
                          <td>${escapeHtml(item.judul_challenge || '-')}</td>
                          <td>${escapeHtml(item.judul_modul || '-')}</td>
                          <td>${escapeHtml(item.skor_mentah)}</td>
                          <td><strong>${escapeHtml(item.skor_akhir)}</strong></td>
                          <td>${escapeHtml(item.jumlah_percobaan)}x</td>
                          <td><span class="grade-badge grade-${escapeHtml(item.predikat)}">${escapeHtml(item.predikat)}</span></td>
                          <td>${escapeHtml(item.bobot_nilai)}</td>
                          <td class="small muted">${escapeHtml(formatDateTime(item.updated_at))}</td>
                        </tr>
                      `
                        )
                        .join('')}
                  </tbody>
                </table>
              </div>`
                    : '<div class="empty-state">Anda belum menyelesaikan challenge pada filter ini.</div>'
                }
      `;

            applyBarWidths(results);
        } catch (err) {
            results.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
    };

    $('#mp-search').addEventListener('input', debounce(loadProgress));
    $('#mp-modul').addEventListener('change', loadProgress);
    $('#mp-challenge').addEventListener('change', loadProgress);
    $('#mp-reload').addEventListener('click', loadProgress);

    loadProgress();
};

// ===== Global Events & Bootstrap =====
const initEvents = () => {
    // Quick-fill akun demo
    $$('[data-demo-role]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const creds = DEMO_ACCOUNTS[btn.getAttribute('data-demo-role')];
            if (!creds) return;
            $('#login-email').value = creds.email;
            $('#login-password').value = creds.password;
            toast(`Form diisi akun demo ${btn.getAttribute('data-demo-role')}`, 'info');
        });
    });

    // Login submit
    $('#login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = $('#login-error');
        errEl.classList.add('hidden');
        const submitBtn = $('#login-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Memproses...';

        try {
            const res = await apiFetch('/api/auth/login', {
                method: 'POST',
                skipAuth: true,
                skipRefresh: true,
                body: {
                    email: $('#login-email').value.trim(),
                    password: $('#login-password').value,
                },
            });
            state.accessToken = res.data.accessToken;
            state.refreshToken = res.data.refreshToken;
            state.user = res.data.user;
            state.activeTab = null;
            saveSession();
            toast(`Selamat datang, ${getUserDisplayName(state.user)}`, 'success');
            showAppView();
        } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Masuk';
        }
    });

    // Nav tabs
    $('#app-nav').addEventListener('click', (e) => {
        const tabBtn = e.target.closest('[data-tab]');
        if (!tabBtn) return;
        state.activeTab = tabBtn.getAttribute('data-tab');
        renderActiveTab();
    });

    // Topbar actions
    $('#btn-profile').addEventListener('click', openProfileModal);
    $('#btn-refresh-token').addEventListener('click', async () => {
        const ok = await refreshTokensSilently();
        if (ok) {
            toast('Access Token & Refresh Token berhasil dirotasi.', 'success');
        } else {
            clearSession();
            showLoginView('Refresh token sudah tidak berlaku. Silakan login kembali.');
        }
    });

    $('#btn-logout').addEventListener('click', async () => {
        try {
            await apiFetch('/api/auth/logout', {
                method: 'POST',
                skipRefresh: true,
                body: state.refreshToken ? { refreshToken: state.refreshToken } : {},
            });
        } catch {
            // Tetap bersihkan sesi lokal walau token sudah kedaluwarsa
        } finally {
            clearSession();
            showLoginView();
            toast('Berhasil keluar.', 'info');
        }
    });

    // Modal close
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-overlay').addEventListener('click', (e) => {
        if (e.target === $('#modal-overlay') || e.target.closest('[data-close-modal]')) {
            closeModal();
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !$('#modal-overlay').classList.contains('hidden')) {
            closeModal();
        }
    });
};

const bootstrap = async () => {
    initEvents();
    checkHealth();

    if (!loadSession()) {
        showLoginView();
        return;
    }

    try {
        const res = await apiFetch('/api/auth/me');
        state.user = res.data;
        saveSession();
        showAppView();
    } catch {
        clearSession();
        showLoginView();
    }
};

bootstrap();
const API_URL = 'https://api.badipro.ru:8000';
const tg = window.Telegram.WebApp;
tg.expand();
tg.ready();

let currentUser = null;
let isAdmin = false;

// Инициализация
document.addEventListener('DOMContentLoaded', async () => {
    // Проверка авторизации
    const telegramUser = tg.initDataUnsafe?.user;
    if (!telegramUser) {
        window.location.href = 'index.html';
        return;
    }

    // Проверка прав админа
    try {
        const response = await fetch(`${API_URL}/users/by-telegram/${telegramUser.id}`);
        if (!response.ok) {
            window.location.href = 'index.html';
            return;
        }
        currentUser = await response.json();
        
        if (!currentUser.is_admin) {
            window.location.href = 'index.html';
            return;
        }
        isAdmin = true;
    } catch (error) {
        window.location.href = 'index.html';
        return;
    }

    // Навигация
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => switchSection(btn.dataset.section));
    });

    // Загрузка данных
    loadDashboard();
});

// Переключение секций
function switchSection(section) {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
    
    document.querySelector(`.nav-btn[data-section="${section}"]`).classList.add('active');
    document.getElementById(`section-${section}`).classList.add('active');

    switch(section) {
        case 'dashboard': loadDashboard(); break;
        case 'users': loadUsers(); break;
        case 'professions': loadProfessions(); break;
        case 'courses': loadCourses(); break;
        case 'questions': loadQuestions(); break;
    }
}

// Назад в приложение
function backToApp() {
    window.location.href = 'index.html';
}

// ===== ОБЗОР =====
async function loadDashboard() {
    try {
        const [users, professions, courses, questions] = await Promise.all([
            fetch(`${API_URL}/admin/users`).then(r => r.json()),
            fetch(`${API_URL}/professions`).then(r => r.json()),
            fetch(`${API_URL}/courses`).then(r => r.json()),
            fetch(`${API_URL}/questions`).then(r => r.json())
        ]);

        document.getElementById('stat-users').textContent = users.length;
        document.getElementById('stat-professions').textContent = professions.length;
        document.getElementById('stat-courses').textContent = courses.length;
        document.getElementById('stat-questions').textContent = questions.length;
    } catch (error) {
        console.error('Error loading dashboard:', error);
    }
}

// ===== ПОЛЬЗОВАТЕЛИ =====
async function loadUsers() {
    const list = document.getElementById('users-list');
    list.innerHTML = '<div class="loader-container"><div class="loader"></div></div>';

    try {
        const users = await fetch(`${API_URL}/admin/users`).then(r => r.json());
        list.innerHTML = '';

        users.forEach(user => {
            const card = document.createElement('div');
            card.className = 'data-card';
            card.innerHTML = `
                <div class="user-card">
                    <div class="user-info">
                        <h4>${user.full_name || '—'} ${user.is_admin ? '<span class="badge badge-admin">ADMIN</span>' : '<span class="badge badge-user">USER</span>'}</h4>
                        <div class="meta">TG: ${user.telegram_id} | Возраст: ${user.age || '—'} | Тест: ${user.test_completed ? '✅' : '❌'}</div>
                    </div>
                    <div class="actions">
                        <button class="btn-edit" onclick="toggleAdmin('${user.id}', ${user.is_admin})">
                            ${user.is_admin ? 'Убрать админа' : 'Сделать админом'}
                        </button>
                        <button class="btn-delete" onclick="deleteUser('${user.id}', '${(user.full_name || '—').replace(/'/g, "\\'")}')">Удалить</button>
                    </div>
                </div>
            `;
            list.appendChild(card);
        });
    } catch (error) {
        list.innerHTML = '<p>Ошибка загрузки</p>';
    }
}

async function toggleAdmin(userId, currentStatus) {
    try {
        await fetch(`${API_URL}/admin/users/${userId}/admin`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_admin: !currentStatus })
        });
        loadUsers();
    } catch (error) {
        tg.showAlert('Ошибка');
    }
}

async function deleteUser(userId, name) {
    tg.showConfirm(`Удалить пользователя "${name}"?`, async function(confirmed) {
        if (!confirmed) return;
        try {
            await fetch(`${API_URL}/admin/users/${userId}`, { method: 'DELETE' });
            loadUsers();
        } catch (error) {
            tg.showAlert('Ошибка');
        }
    });
}

// ===== ПРОФЕССИИ =====
async function loadProfessions() {
    const list = document.getElementById('professions-list');
    list.innerHTML = '<div class="loader-container"><div class="loader"></div></div>';

    try {
        const professions = await fetch(`${API_URL}/professions`).then(r => r.json());
        list.innerHTML = '';

        professions.forEach(prof => {
            const card = document.createElement('div');
            card.className = 'data-card';
            card.innerHTML = `
                <h4>${prof.name}</h4>
                <p>${prof.description || 'Нет описания'}</p>
                <div class="meta">Мин. возраст: ${prof.min_age || '—'} | Категория: ${prof.category || '—'}</div>
                <div class="actions">
                    <button class="btn-edit" onclick="editProfession('${prof.id}')">Редактировать</button>
                    <button class="btn-delete" onclick="deleteProfession('${prof.id}', '${prof.name.replace(/'/g, "\\'")}')">Удалить</button>
                </div>
            `;
            list.appendChild(card);
        });
    } catch (error) {
        list.innerHTML = '<p>Ошибка загрузки</p>';
    }
}

async function editProfession(id) {
    try {
        const [professions, allReqs, allSkills] = await Promise.all([
            fetch(`${API_URL}/professions`).then(r => r.json()),
            fetch(`${API_URL}/admin/requirements`).then(r => r.json()),
            fetch(`${API_URL}/admin/skills`).then(r => r.json())
        ]);
        const prof = professions.find(p => p.id === id);
        if (!prof) return;

        const [currentReqs, currentSkills] = await Promise.all([
            fetch(`${API_URL}/admin/professions/${id}/requirements`).then(r => r.json()),
            fetch(`${API_URL}/admin/professions/${id}/skills`).then(r => r.json())
        ]);

        const modal = document.getElementById('modalContent');
        modal.innerHTML = `
            <h3>Редактировать профессию</h3>
            <div class="form-group">
                <label>Название</label>
                <input type="text" id="prof-name" value="${prof.name}">
            </div>
            <div class="form-group">
                <label>Описание</label>
                <textarea id="prof-desc">${prof.description || ''}</textarea>
            </div>
            <div class="form-group">
                <label>Минимальный возраст</label>
                <input type="number" id="prof-age" value="${prof.min_age || ''}">
            </div>
            <div class="form-group">
                <label>Категория</label>
                <input type="text" id="prof-category" value="${prof.category || ''}">
            </div>

            <div style="display:flex; gap:12px; margin-top:16px; flex-wrap:wrap;">
                <div style="flex:1; min-width:140px;">
                    <h4 style="font-size:14px; margin-bottom:8px;">Требования</h4>
                    <div id="req-list" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; min-height:24px;"></div>
                    <div style="display:flex; gap:6px;">
                        <select id="req-select" style="flex:1; padding:6px; border-radius:8px; border:1px solid var(--bg-secondary); background:var(--bg); color:var(--text); font-size:12px;">
                            <option value="">Выбрать...</option>
                        </select>
                        <button class="btn-save" onclick="addProfRequirement('${id}')" style="padding:6px 10px; font-size:12px; min-width:32px;">+</button>
                    </div>
                </div>
                <div style="flex:1; min-width:140px;">
                    <h4 style="font-size:14px; margin-bottom:8px;">Навыки</h4>
                    <div id="skill-list" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; min-height:24px;"></div>
                    <div style="display:flex; gap:6px;">
                        <select id="skill-select" style="flex:1; padding:6px; border-radius:8px; border:1px solid var(--bg-secondary); background:var(--bg); color:var(--text); font-size:12px;">
                            <option value="">Выбрать...</option>
                        </select>
                        <button class="btn-save" onclick="addProfSkill('${id}')" style="padding:6px 10px; font-size:12px; min-width:32px;">+</button>
                    </div>
                </div>
            </div>

            <div class="modal-actions" style="margin-top:20px;">
                <button class="btn-cancel" onclick="closeModal()">Отмена</button>
                <button class="btn-save" onclick="updateProfession('${id}')">Сохранить</button>
            </div>
        `;
        document.getElementById('modalOverlay').style.display = 'flex';

        // Сохраняем состояние для динамического обновления UI
        window._editProfData = { id, currentReqs, currentSkills, allReqs, allSkills };
        renderProfRelations();
    } catch (error) {
        console.error(error);
        tg.showAlert('Ошибка загрузки данных');
    }
}

async function updateProfession(id) {
    try {
        await fetch(`${API_URL}/admin/professions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: document.getElementById('prof-name').value,
                description: document.getElementById('prof-desc').value,
                min_age: parseInt(document.getElementById('prof-age').value) || null,
                category: document.getElementById('prof-category').value
            })
        });
        closeModal();
        loadProfessions();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ РЕДАКТИРОВАНИЯ СВЯЗЕЙ =====

function renderProfRelations() {
    const { currentReqs, currentSkills, allReqs, allSkills } = window._editProfData;
    const reqList = document.getElementById('req-list');
    const skillList = document.getElementById('skill-list');
    const reqSelect = document.getElementById('req-select');
    const skillSelect = document.getElementById('skill-select');

    if (!reqList) return;

    reqList.innerHTML = currentReqs.map(r => `
        <span style="background:var(--bg-secondary); padding:4px 8px; border-radius:8px; font-size:12px; display:flex; align-items:center; gap:4px;">
            ${r.name}
            <button onclick="removeProfRelation('req', '${r.id}')" style="background:none; border:none; color:var(--danger); cursor:pointer; font-weight:bold; line-height:1;">×</button>
        </span>
    `).join('');

    skillList.innerHTML = currentSkills.map(s => `
        <span style="background:var(--bg-secondary); padding:4px 8px; border-radius:8px; font-size:12px; display:flex; align-items:center; gap:4px;">
            ${s.name}
            <button onclick="removeProfRelation('skill', '${s.id}')" style="background:none; border:none; color:var(--danger); cursor:pointer; font-weight:bold; line-height:1;">×</button>
        </span>
    `).join('');

    reqSelect.innerHTML = `<option value="">Выбрать...</option>` +
        allReqs.filter(r => !currentReqs.find(cr => cr.id === r.id)).map(r => `<option value="${r.id}">${r.name}</option>`).join('');
    
    skillSelect.innerHTML = `<option value="">Выбрать...</option>` +
        allSkills.filter(s => !currentSkills.find(cs => cs.id === s.id)).map(s => `<option value="${s.id}">${s.name}</option>`).join('');
}

async function addProfRequirement(profId) {
    const select = document.getElementById('req-select');
    const id = select.value;
    if (!id) return;
    try {
        await fetch(`${API_URL}/admin/professions/${profId}/requirements?req_id=${id}`, { method: 'POST' });
        const newItem = window._editProfData.allReqs.find(r => r.id === id);
        if (newItem) window._editProfData.currentReqs.push(newItem);
        renderProfRelations();
    } catch(e) { tg.showAlert('Ошибка добавления'); }
}

async function addProfSkill(profId) {
    const select = document.getElementById('skill-select');
    const id = select.value;
    if (!id) return;
    try {
        await fetch(`${API_URL}/admin/professions/${profId}/skills?skill_id=${id}`, { method: 'POST' });
        const newItem = window._editProfData.allSkills.find(s => s.id === id);
        if (newItem) window._editProfData.currentSkills.push(newItem);
        renderProfRelations();
    } catch(e) { tg.showAlert('Ошибка добавления'); }
}

async function removeProfRelation(type, id) {
    const { id: profId } = window._editProfData;
    const url = type === 'req' 
        ? `${API_URL}/admin/professions/${profId}/requirements/${id}`
        : `${API_URL}/admin/professions/${profId}/skills/${id}`;
        
    try {
        await fetch(url, { method: 'DELETE' });
        if (type === 'req') window._editProfData.currentReqs = window._editProfData.currentReqs.filter(r => r.id !== id);
        else window._editProfData.currentSkills = window._editProfData.currentSkills.filter(s => s.id !== id);
        renderProfRelations();
    } catch(e) { tg.showAlert('Ошибка удаления'); }
}

function showAddProfession() {
    const modal = document.getElementById('modalContent');
    modal.innerHTML = `
        <h3>Добавить профессию</h3>
        <div class="form-group">
            <label>Название</label>
            <input type="text" id="prof-name">
        </div>
        <div class="form-group">
            <label>Описание</label>
            <textarea id="prof-desc"></textarea>
        </div>
        <div class="form-group">
            <label>Минимальный возраст</label>
            <input type="number" id="prof-age">
        </div>
        <div class="form-group">
            <label>Категория</label>
            <input type="text" id="prof-category">
        </div>
        <div class="modal-actions">
            <button class="btn-cancel" onclick="closeModal()">Отмена</button>
            <button class="btn-save" onclick="saveProfession()">Сохранить</button>
        </div>
    `;
    document.getElementById('modalOverlay').style.display = 'flex';
}

async function saveProfession() {
    try {
        await fetch(`${API_URL}/admin/professions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: document.getElementById('prof-name').value,
                description: document.getElementById('prof-desc').value,
                min_age: parseInt(document.getElementById('prof-age').value) || null,
                category: document.getElementById('prof-category').value
            })
        });
        closeModal();
        loadProfessions();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

async function deleteProfession(id, name) {
    tg.showConfirm(`Удалить профессию "${name}"?`, async function(confirmed) {
        if (!confirmed) return;
        try {
            await fetch(`${API_URL}/admin/professions/${id}`, { method: 'DELETE' });
            loadProfessions();
        } catch (error) {
            tg.showAlert('Ошибка');
        }
    });
}

// ===== КУРСЫ =====
async function loadCourses() {
    const list = document.getElementById('courses-list');
    list.innerHTML = '<div class="loader-container"><div class="loader"></div></div>';

    try {
        const courses = await fetch(`${API_URL}/courses`).then(r => r.json());
        list.innerHTML = '';

        courses.forEach(course => {
            const card = document.createElement('div');
            card.className = 'data-card';
            card.innerHTML = `
                <h4>${course.name}</h4>
                <p>${course.description || 'Нет описания'}</p>
                <div class="meta">Провайдер: ${course.provider_name || '—'} | Длительность: ${course.duration || '—'} мес.</div>
                <div class="actions">
                    <button class="btn-edit" onclick="editCourse('${course.id}')">Редактировать</button>
                    <button class="btn-delete" onclick="deleteCourse('${course.id}', '${course.name.replace(/'/g, "\\'")}')">Удалить</button>
                </div>
            `;
            list.appendChild(card);
        });
    } catch (error) {
        list.innerHTML = '<p>Ошибка загрузки</p>';
    }
}

async function editCourse(id) {
    try {
        const courses = await fetch(`${API_URL}/courses`).then(r => r.json());
        const course = courses.find(c => c.id === id);
        if (!course) return;

        const modal = document.getElementById('modalContent');
        modal.innerHTML = `
            <h3>Редактировать курс</h3>
            <div class="form-group">
                <label>Название</label>
                <input type="text" id="course-name" value="${course.name}">
            </div>
            <div class="form-group">
                <label>Описание</label>
                <textarea id="course-desc">${course.description || ''}</textarea>
            </div>
            <div class="form-group">
                <label>Длительность (мес.)</label>
                <input type="number" id="course-duration" value="${course.duration || ''}">
            </div>
            <div class="form-group">
                <label>Ссылка</label>
                <input type="url" id="course-url" value="${course.url || ''}">
            </div>
            <div class="modal-actions">
                <button class="btn-cancel" onclick="closeModal()">Отмена</button>
                <button class="btn-save" onclick="updateCourse('${id}')">Сохранить</button>
            </div>
        `;
        document.getElementById('modalOverlay').style.display = 'flex';
    } catch (error) {
        tg.showAlert('Ошибка загрузки');
    }
}

async function updateCourse(id) {
    try {
        await fetch(`${API_URL}/admin/courses/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: document.getElementById('course-name').value,
                description: document.getElementById('course-desc').value,
                duration: parseInt(document.getElementById('course-duration').value) || null,
                url: document.getElementById('course-url').value
            })
        });
        closeModal();
        loadCourses();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

function showAddCourse() {
    const modal = document.getElementById('modalContent');
    modal.innerHTML = `
        <h3>Добавить курс</h3>
        <div class="form-group">
            <label>Название</label>
            <input type="text" id="course-name">
        </div>
        <div class="form-group">
            <label>Описание</label>
            <textarea id="course-desc"></textarea>
        </div>
        <div class="form-group">
            <label>Длительность (мес.)</label>
            <input type="number" id="course-duration">
        </div>
        <div class="form-group">
            <label>Ссылка</label>
            <input type="url" id="course-url">
        </div>
        <div class="modal-actions">
            <button class="btn-cancel" onclick="closeModal()">Отмена</button>
            <button class="btn-save" onclick="saveCourse()">Сохранить</button>
        </div>
    `;
    document.getElementById('modalOverlay').style.display = 'flex';
}

async function saveCourse() {
    try {
        await fetch(`${API_URL}/admin/courses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: document.getElementById('course-name').value,
                description: document.getElementById('course-desc').value,
                duration: parseInt(document.getElementById('course-duration').value) || null,
                url: document.getElementById('course-url').value
            })
        });
        closeModal();
        loadCourses();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

async function deleteCourse(id, name) {
    tg.showConfirm(`Удалить курс "${name}"?`, async function(confirmed) {
        if (!confirmed) return;
        try {
            await fetch(`${API_URL}/admin/courses/${id}`, { method: 'DELETE' });
            loadCourses();
        } catch (error) {
            tg.showAlert('Ошибка');
        }
    });
}

// ===== ВОПРОСЫ =====
async function loadQuestions() {
    const list = document.getElementById('questions-list');
    list.innerHTML = '<div class="loader-container"><div class="loader"></div></div>';

    try {
        const questions = await fetch(`${API_URL}/questions`).then(r => r.json());
        list.innerHTML = '';

        questions.forEach(q => {
            const card = document.createElement('div');
            card.className = 'data-card';
            card.innerHTML = `
                <h4>${q.text}</h4>
                <div class="meta">Вариантов: ${q.options?.length || 0} | Категория: ${q.category || '—'}</div>
                <div class="actions">
                    <button class="btn-edit" onclick="editQuestion('${q.id}')">Редактировать</button>
                    <button class="btn-delete" onclick="deleteQuestion('${q.id}', '${q.text.replace(/'/g, "\\'").substring(0, 30)}...')">Удалить</button>
                </div>
            `;
            list.appendChild(card);
        });
    } catch (error) {
        list.innerHTML = '<p>Ошибка загрузки</p>';
    }
}

async function editQuestion(id) {
    try {
        const questions = await fetch(`${API_URL}/questions`).then(r => r.json());
        const q = questions.find(q => q.id === id);
        if (!q) return;

        const optionsText = (q.options || []).map(o => o.text).join('\n');

        const modal = document.getElementById('modalContent');
        modal.innerHTML = `
            <h3>Редактировать вопрос</h3>
            <div class="form-group">
                <label>Текст вопроса</label>
                <textarea id="q-text">${q.text}</textarea>
            </div>
            <div class="form-group">
                <label>Категория</label>
                <input type="text" id="q-category" value="${q.category || ''}">
            </div>
            <div class="form-group">
                <label>Варианты ответов (по одному на строку)</label>
                <textarea id="q-options" rows="4">${optionsText}</textarea>
            </div>
            <div class="modal-actions">
                <button class="btn-cancel" onclick="closeModal()">Отмена</button>
                <button class="btn-save" onclick="updateQuestion('${id}')">Сохранить</button>
            </div>
        `;
        document.getElementById('modalOverlay').style.display = 'flex';
    } catch (error) {
        tg.showAlert('Ошибка загрузки');
    }
}

async function updateQuestion(id) {
    try {
        const options = document.getElementById('q-options').value.split('\n').filter(o => o.trim());
        await fetch(`${API_URL}/admin/questions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: document.getElementById('q-text').value,
                category: document.getElementById('q-category').value,
                options: options
            })
        });
        closeModal();
        loadQuestions();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

function showAddQuestion() {
    const modal = document.getElementById('modalContent');
    modal.innerHTML = `
        <h3>Добавить вопрос</h3>
        <div class="form-group">
            <label>Текст вопроса</label>
            <textarea id="q-text"></textarea>
        </div>
        <div class="form-group">
            <label>Категория</label>
            <input type="text" id="q-category">
        </div>
        <div class="form-group">
            <label>Варианты ответов (по одному на строку)</label>
            <textarea id="q-options" rows="4" placeholder="Вариант 1&#10;Вариант 2&#10;Вариант 3&#10;Вариант 4"></textarea>
        </div>
        <div class="modal-actions">
            <button class="btn-cancel" onclick="closeModal()">Отмена</button>
            <button class="btn-save" onclick="saveQuestion()">Сохранить</button>
        </div>
    `;
    document.getElementById('modalOverlay').style.display = 'flex';
}

async function saveQuestion() {
    try {
        const options = document.getElementById('q-options').value.split('\n').filter(o => o.trim());
        await fetch(`${API_URL}/admin/questions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: document.getElementById('q-text').value,
                category: document.getElementById('q-category').value,
                options: options
            })
        });
        closeModal();
        loadQuestions();
    } catch (error) {
        tg.showAlert('Ошибка сохранения');
    }
}

async function deleteQuestion(id, name) {
    tg.showConfirm(`Удалить вопрос "${name}"?`, async function(confirmed) {
        if (!confirmed) return;
        try {
            await fetch(`${API_URL}/admin/questions/${id}`, { method: 'DELETE' });
            loadQuestions();
        } catch (error) {
            tg.showAlert('Ошибка');
        }
    });
}

// Модалка
function closeModal() {
    document.getElementById('modalOverlay').style.display = 'none';
}

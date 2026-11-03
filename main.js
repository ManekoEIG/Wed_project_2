'use strict';

/* =========================================================
   Пит-лист — ToDo-приложение на чистом JavaScript.
   В index.html только каркас и подключение этого скрипта:
   стили, разметка и вся логика создаются здесь через DOM API.
   ========================================================= */

const STORAGE_KEY = 'pitlist-tasks';
const UI_KEY = 'pitlist-ui';

const FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'active', label: 'Активные' },
  { value: 'done', label: 'Выполненные' },
];

const SORTS = [
  { value: 'manual', label: 'Мой порядок' },
  { value: 'asc', label: 'Сначала ранние' },
  { value: 'desc', label: 'Сначала поздние' },
];

/* =========================================================
   Утилиты для создания элементов
   ========================================================= */

// el('button', { className, text, attrs, dataset, on }, ...дочерние элементы)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { className, text, attrs, dataset, on } = props;

  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) {
    Object.entries(attrs).forEach(([name, value]) => {
      if (value === true) node.setAttribute(name, '');
      else if (value !== false && value !== null && value !== undefined) node.setAttribute(name, value);
    });
  }
  if (dataset) Object.assign(node.dataset, dataset);
  if (on) Object.entries(on).forEach(([type, handler]) => node.addEventListener(type, handler));

  node.append(...children.filter(Boolean));
  return node;
}

const ICONS = {
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  check: 'M5 12.5l4.5 4.5L19 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.2-4.2',
  plus: 'M12 5v14M5 12h14',
};

function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon icon--${name}`);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

function plural(n, forms) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

const shorten = (text, max = 40) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const createId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* =========================================================
   Даты (храним в формате ГГГГ-ММ-ДД, как у <input type="date">)
   ========================================================= */

const toISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const todayISO = () => toISO(new Date());

function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISO(d);
}

function describeDate(iso, done) {
  if (!iso) return { text: 'Без срока', state: 'none' };

  const date = parseISO(iso);
  const diff = Math.round((date - parseISO(todayISO())) / 86400000);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const formatted = date.toLocaleDateString('ru-RU', sameYear
    ? { day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' });

  if (diff === 0) return { text: `Сегодня, ${formatted}`, state: 'today' };
  if (diff === 1) return { text: `Завтра, ${formatted}`, state: 'soon' };
  if (diff < 0 && !done) return { text: `Просрочено: ${formatted}`, state: 'overdue' };
  return { text: formatted, state: 'future' };
}

// Задачи без срока всегда в конце; при равных датах сохраняется ручной порядок
const compareByDate = (direction) => (a, b) => {
  if (!a.date && !b.date) return 0;
  if (!a.date) return 1;
  if (!b.date) return -1;
  return direction === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
};

/* =========================================================
   Задачи
   ========================================================= */

function makeTask(title, date = '', done = false) {
  return { id: createId(), title, date, done, createdAt: Date.now() };
}

/* =========================================================
   Хранилище
   ========================================================= */

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null; // первый запуск
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string' && t.title.trim())
      .map((t) => ({
        id: t.id,
        title: t.title.slice(0, 200),
        date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : '',
        done: Boolean(t.done),
        createdAt: Number(t.createdAt) || Date.now(),
      }));
  } catch {
    return [];
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    showToast('Не удалось сохранить: хранилище браузера недоступно');
  }
}

function loadUI() {
  try {
    const data = JSON.parse(localStorage.getItem(UI_KEY)) || {};
    return {
      filter: FILTERS.some((f) => f.value === data.filter) ? data.filter : 'all',
      sort: SORTS.some((s) => s.value === data.sort) ? data.sort : 'manual',
    };
  } catch {
    return { filter: 'all', sort: 'manual' };
  }
}

function saveUI() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  } catch {
    /* не критично */
  }
}

// Примеры при самом первом открытии, чтобы сразу было видно, как всё работает
function demoTasks() {
  return [
    makeTask('Сдать лабораторную To-Do List', addDays(3)),
    makeTask('Залить проект на GitHub Pages', addDays(1)),
    makeTask('Разобраться с Drag and Drop API', addDays(-1)),
    makeTask('Собрать вёрстку магазина', addDays(-4), true),
  ];
}

/* =========================================================
   Состояние
   ========================================================= */

let tasks = loadTasks();
if (tasks === null) {
  tasks = demoTasks();
  saveTasks();
}

const ui = loadUI();
let query = '';
let editingId = null;
let pendingFocus = null; // { id, selector } — куда вернуть фокус после перерисовки
let justAddedId = null;
let refs = null; // ссылки на элементы, заполняются в buildLayout()

/* =========================================================
   Подключение стилей и построение страницы
   ========================================================= */

function connectStyles() {
  const links = [
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: true },
    {
      rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,400;0,500;0,600;0,700;1,800;1,900&display=swap',
    },
    { rel: 'stylesheet', href: 'style.css' },
  ];
  links.forEach((attrs) => document.head.append(el('link', { attrs })));
  document.head.append(el('meta', { attrs: { name: 'theme-color', content: '#15151e' } }));
}

function buildLayout() {
  /* ---------- Шапка ---------- */
  const counter = el('p', { className: 'app-header__counter', attrs: { 'aria-live': 'polite' } });
  const progressBar = el('span', { className: 'progress__bar' });

  const headerInner = el('div', { className: 'app-header__inner' },
    el('p', { className: 'brand' },
      el('span', { className: 'brand__mark', attrs: { 'aria-hidden': 'true' } }),
      el('span', { className: 'brand__text', text: 'Пит-лист' })),
    el('h1', { className: 'app-title', text: 'Мои задачи' }),
    counter);
  headerInner.append(el('div', { className: 'progress', attrs: { 'aria-hidden': 'true' } }, progressBar));

  const header = el('header', { className: 'app-header' },
    headerInner,
    el('div', { className: 'kerb', attrs: { 'aria-hidden': 'true' } }));

  /* ---------- Новая задача ---------- */
  const titleInput = el('input', {
    className: 'field__input',
    attrs: {
      id: 'new-title', name: 'title', type: 'text', placeholder: 'Что нужно сделать?',
      maxlength: '120', autocomplete: 'off', required: true, 'aria-describedby': 'new-title-error',
    },
  });
  const dateInput = el('input', { className: 'field__input', attrs: { id: 'new-date', name: 'date', type: 'date' } });
  const composerError = el('p', { className: 'field__error', attrs: { id: 'new-title-error', 'aria-live': 'polite' } });

  const composer = el('form', { className: 'composer', attrs: { novalidate: true } },
    el('div', { className: 'field field--grow' },
      el('label', { className: 'field__label', text: 'Задача', attrs: { for: 'new-title' } }),
      titleInput,
      composerError),
    el('div', { className: 'field field--date' },
      el('label', { className: 'field__label', text: 'Срок', attrs: { for: 'new-date' } }),
      dateInput),
    el('button', { className: 'button button--primary composer__submit', attrs: { type: 'submit' } },
      icon('plus'), el('span', { text: 'Добавить' })));

  const composerSection = el('section', { className: 'panel', attrs: { 'aria-labelledby': 'composer-title' } },
    el('h2', { className: 'visually-hidden', text: 'Новая задача', attrs: { id: 'composer-title' } }),
    composer);

  /* ---------- Поиск ---------- */
  const searchInput = el('input', {
    className: 'search__input',
    attrs: { id: 'search', type: 'search', placeholder: 'Поиск по названию', autocomplete: 'off' },
  });
  const search = el('div', { className: 'search', attrs: { role: 'search' } },
    el('label', { className: 'visually-hidden', text: 'Поиск по названию', attrs: { for: 'search' } }),
    icon('search'),
    searchInput);

  /* ---------- Фильтр по статусу ---------- */
  const filterButtons = FILTERS.map((f) => el('button', {
    className: 'segmented__button',
    attrs: { type: 'button', 'aria-pressed': String(ui.filter === f.value) },
    dataset: { filter: f.value },
  }, el('span', { text: f.label }), el('span', { className: 'segmented__count' })));

  const filters = el('div', { className: 'segmented', attrs: { role: 'group', 'aria-label': 'Фильтр по статусу' } },
    ...filterButtons);

  /* ---------- Сортировка ---------- */
  const sortSelect = el('select', { className: 'sort__select', attrs: { id: 'sort' } },
    ...SORTS.map((s) => el('option', { text: s.label, attrs: { value: s.value } })));
  sortSelect.value = ui.sort;

  const sort = el('div', { className: 'sort' },
    el('label', { className: 'sort__label', text: 'Сортировка по дате', attrs: { for: 'sort' } }),
    sortSelect);

  const toolbar = el('section', { className: 'toolbar', attrs: { 'aria-label': 'Работа со списком' } });
  toolbar.append(search);
  toolbar.append(filters);
  toolbar.append(sort);

  /* ---------- Список ---------- */
  const list = el('ul', { className: 'task-list', attrs: { id: 'task-list', 'aria-labelledby': 'list-title' } });
  const empty = el('div', { className: 'empty', attrs: { hidden: true } });
  const hint = el('p', { className: 'hint' });

  const listSection = el('section', { className: 'tasks' },
    el('h2', { className: 'visually-hidden', text: 'Список задач', attrs: { id: 'list-title' } }),
    list,
    empty);
  listSection.append(hint);

  /* ---------- Подвал ---------- */
  const footerText = 'Задачи сохраняются в этом браузере.';
  const footerInner = el('div', { className: 'app-footer__inner' }, el('p', { text: footerText }));
  const clearDoneButton = el('button', { className: 'link-button', text: 'Удалить выполненные', attrs: { type: 'button' } });
  footerInner.append(clearDoneButton);
  const footer = el('footer', { className: 'app-footer' }, footerInner);

  const toast = el('div', { className: 'toast', attrs: { role: 'status', 'aria-live': 'polite' } });

  const main = el('main', { className: 'app' }, composerSection);
  main.append(toolbar);
  main.append(listSection);

  document.body.append(header, main, footer);
  document.body.append(toast);

  return {
    counter, composer, titleInput, dateInput, composerError, list, empty,
    toast,
    progressBar,
    sortSelect,
    filterButtons,
    searchInput,
    hint,
    clearDoneButton,
  };
}

/* =========================================================
   Отрисовка
   ========================================================= */

function getVisibleTasks() {
  let list = tasks.filter((t) => ui.filter === 'all' || (ui.filter === 'done') === t.done);

  const needle = query.trim().toLowerCase();
  if (needle) list = list.filter((t) => t.title.toLowerCase().includes(needle));

  if (ui.sort !== 'manual') list = [...list].sort(compareByDate(ui.sort));
  return list;
}

const visibleIds = () => [...refs.list.children].map((li) => li.dataset.id);

// Подсветка найденного текста через <mark>
function highlight(text) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [document.createTextNode(text)];

  const parts = [];
  const lower = text.toLowerCase();
  let index = 0;
  let found = lower.indexOf(needle);
  while (found !== -1) {
    if (found > index) parts.push(document.createTextNode(text.slice(index, found)));
    parts.push(el('mark', { text: text.slice(found, found + needle.length) }));
    index = found + needle.length;
    found = lower.indexOf(needle, index);
  }
  if (index < text.length) parts.push(document.createTextNode(text.slice(index)));
  return parts;
}

function createTaskItem(task) {
  const isEditing = editingId === task.id;
  const info = describeDate(task.date, task.done);

  const classes = ['task'];
  if (task.done) classes.push('task--done');
  if (isEditing) classes.push('task--editing');
  if (info.state === 'overdue') classes.push('task--overdue');
  if (task.id === justAddedId) classes.push('task--new');

  const item = el('li', { className: classes.join(' '), dataset: { id: task.id } });
  item.draggable = !isEditing;

  if (isEditing) {
    item.append(createEditForm(task));
    return item;
  }

  const handle = el('button', {
    className: 'task__handle',
    attrs: {
      type: 'button',
      title: 'Перетащите, чтобы изменить порядок',
      'aria-label': `Переместить «${task.title}». Стрелки вверх и вниз меняют порядок`,
    },
  }, icon('grip'));

  const checkbox = el('input', {
    className: 'task__checkbox',
    attrs: { type: 'checkbox', 'aria-label': `Выполнено: ${task.title}` },
    dataset: { action: 'toggle' },
  });
  checkbox.checked = task.done;

  const check = el('label', { className: 'task__check' },
    checkbox,
    el('span', { className: 'task__checkmark', attrs: { 'aria-hidden': 'true' } }, icon('check')));

  const title = el('p', { className: 'task__title' }, ...highlight(task.title));
  title.title = 'Дважды щёлкните, чтобы изменить';

  const date = el(task.date ? 'time' : 'span', {
    className: `task__date task__date--${info.state}`,
    text: info.text,
    attrs: task.date ? { datetime: task.date } : {},
  });

  const body = el('div', { className: 'task__body' }, title, date);

  const actions = el('div', { className: 'task__actions' });
  actions.append(el('button', {
    className: 'icon-button',
    attrs: { type: 'button', title: 'Изменить', 'aria-label': `Изменить «${task.title}»` },
    dataset: { action: 'edit' },
  }, icon('edit')));
  actions.append(el('button', {
    className: 'icon-button icon-button--danger',
    attrs: { type: 'button', title: 'Удалить', 'aria-label': `Удалить «${task.title}»` },
    dataset: { action: 'delete' },
  }, icon('trash')));

  item.append(handle);
  item.append(check);
  item.append(body, actions);
  return item;
}

function createEditForm(task) {
  const titleId = `edit-title-${task.id}`;
  const dateId = `edit-date-${task.id}`;
  const errorId = `edit-error-${task.id}`;

  const titleInput = el('input', {
    className: 'field__input',
    attrs: { id: titleId, type: 'text', maxlength: '120', required: true, autocomplete: 'off', 'aria-describedby': errorId },
  });
  titleInput.value = task.title;

  const dateInput = el('input', { className: 'field__input', attrs: { id: dateId, type: 'date' } });
  dateInput.value = task.date;

  const error = el('p', { className: 'field__error', attrs: { id: errorId, 'aria-live': 'polite' } });

  const form = el('form', {
    className: 'task__edit',
    attrs: { novalidate: true, 'aria-label': `Редактирование задачи «${task.title}»` },
  },
    el('div', { className: 'field field--grow' },
      el('label', { className: 'field__label', text: 'Название', attrs: { for: titleId } }),
      titleInput,
      error),
    el('div', { className: 'field field--date' },
      el('label', { className: 'field__label', text: 'Срок', attrs: { for: dateId } }),
      dateInput),
    el('div', { className: 'task__edit-actions' },
      el('button', { className: 'button button--primary', text: 'Сохранить', attrs: { type: 'submit' } }),
      el('button', { className: 'button button--ghost', text: 'Отмена', attrs: { type: 'button' }, dataset: { action: 'cancel' } })));

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      error.textContent = 'Название не может быть пустым';
      titleInput.setAttribute('aria-invalid', 'true');
      titleInput.focus();
      return;
    }
    updateTask(task.id, { title, date: dateInput.value });
    editingId = null;
    pendingFocus = { id: task.id, selector: '[data-action="edit"]' };
    render();
    showToast('Изменения сохранены');
  });

  titleInput.addEventListener('input', () => {
    error.textContent = '';
    titleInput.removeAttribute('aria-invalid');
  });

  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit(task.id);
    }
  });

  return form;
}

function renderEmptyState(visibleCount) {
  if (visibleCount > 0) {
    refs.empty.hidden = true;
    refs.empty.replaceChildren();
    return;
  }

  refs.empty.hidden = false;
  if (tasks.length === 0) {
    refs.empty.replaceChildren(
      el('p', { className: 'empty__title', text: 'Список пуст' }),
      el('p', { text: 'Добавьте первую задачу в форме выше.' }));
    return;
  }

  const filterNames = { active: 'активных ', done: 'выполненных ' };
  let text = 'Нет задач, подходящих под условия.';
  if (ui.filter !== 'all') text = `Нет ${filterNames[ui.filter]}задач.`;
  if (query.trim()) text = `Нет ${filterNames[ui.filter] || ''}задач со словом «${query.trim()}».`;

  refs.empty.replaceChildren(
    el('p', { className: 'empty__title', text: 'Ничего не найдено' }),
    el('p', { text }),
    el('button', {
      className: 'button button--ghost',
      text: 'Показать все задачи',
      attrs: { type: 'button' },
      on: { click: resetView },
    }));
}

function renderHeader() {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const active = total - done;

  if (total === 0) refs.counter.textContent = 'Задач пока нет';
  else if (active === 0) refs.counter.textContent = `Всё выполнено: ${total} ${plural(total, ['задача', 'задачи', 'задач'])}`;
  else refs.counter.textContent = `Осталось ${active} из ${total}`;

  // Ширина полосы прогресса задаётся из JS
  refs.progressBar.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;

  const counts = { all: total, active, done };
  refs.filterButtons.forEach((button) => {
    const { filter } = button.dataset;
    button.setAttribute('aria-pressed', String(ui.filter === filter));
    button.querySelector('.segmented__count').textContent = counts[filter];
  });

  refs.clearDoneButton.hidden = done === 0;
}

function render() {
  const visible = getVisibleTasks();
  refs.list.replaceChildren(...visible.map(createTaskItem));
  justAddedId = null;

  renderEmptyState(visible.length);
  renderHeader();

  refs.hint.textContent = visible.length > 1
    ? 'Порядок меняется перетаскиванием задачи. На телефоне тяните за значок слева, с клавиатуры — стрелками на нём.'
    : '';

  if (pendingFocus) {
    const { id, selector } = pendingFocus;
    pendingFocus = null;
    const target = refs.list.querySelector(`[data-id="${id}"] ${selector}`);
    if (target) {
      target.focus();
      if (target.select && target.type === 'text') target.select();
    }
  }
}

/* =========================================================
   Действия с задачами
   ========================================================= */

function addTask(title, date) {
  const task = makeTask(title, date);
  tasks.unshift(task);
  justAddedId = task.id;

  // Чтобы новая задача не пропала из вида
  if (ui.filter === 'done') ui.filter = 'all';
  if (query && !title.toLowerCase().includes(query.trim().toLowerCase())) {
    query = '';
    refs.searchInput.value = '';
  }

  saveTasks();
  saveUI();
  render();
  showToast('Задача добавлена');
}

function updateTask(id, changes) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  Object.assign(task, changes);
  saveTasks();
}

function toggleTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  task.done = !task.done;
  saveTasks();
  pendingFocus = { id, selector: '[data-action="toggle"]' };
  render();
  if (task.done) showToast('Задача выполнена');
}

function deleteTask(id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return;

  // Фокус переходит на соседнюю задачу
  const ids = visibleIds();
  const position = ids.indexOf(id);
  const neighbourId = ids[position + 1] ?? ids[position - 1];
  if (neighbourId) pendingFocus = { id: neighbourId, selector: '[data-action="delete"]' };

  const [removed] = tasks.splice(index, 1);
  if (editingId === id) editingId = null;
  saveTasks();
  render();

  showToast(`Задача «${shorten(removed.title)}» удалена`, {
    label: 'Отменить',
    run: () => {
      tasks.splice(Math.min(index, tasks.length), 0, removed);
      saveTasks();
      pendingFocus = { id: removed.id, selector: '[data-action="delete"]' };
      render();
    },
  });
}

function clearDone() {
  const doneCount = tasks.filter((t) => t.done).length;
  if (!doneCount) return;
  const snapshot = tasks.slice();
  tasks = tasks.filter((t) => !t.done);
  saveTasks();
  render();
  showToast(`Удалено выполненных: ${doneCount}`, {
    label: 'Отменить',
    run: () => {
      tasks = snapshot;
      saveTasks();
      render();
    },
  });
}

function startEdit(id) {
  editingId = id;
  pendingFocus = { id, selector: 'input[type="text"]' };
  render();
}

function cancelEdit(id) {
  editingId = null;
  pendingFocus = { id, selector: '[data-action="edit"]' };
  render();
}

function resetView() {
  query = '';
  refs.searchInput.value = '';
  ui.filter = 'all';
  saveUI();
  render();
  refs.searchInput.focus();
}

/* =========================================================
   Изменение порядка
   ========================================================= */

// Применяет новый порядок видимых задач к общему списку.
// Скрытые фильтром или поиском задачи остаются на своих местах.
function commitOrder(newVisibleOrder) {
  const base = ui.sort === 'manual' ? tasks : [...tasks].sort(compareByDate(ui.sort));
  const visibleSet = new Set(newVisibleOrder);
  const queue = newVisibleOrder.map((id) => tasks.find((t) => t.id === id));

  tasks = base.map((task) => (visibleSet.has(task.id) ? queue.shift() : task));

  if (ui.sort !== 'manual') {
    ui.sort = 'manual';
    refs.sortSelect.value = 'manual';
    saveUI();
    showToast('Порядок задан вручную, сортировка по дате выключена');
  }

  saveTasks();
  render();
}

function finishReorder(dropped, before) {
  const after = visibleIds();
  const changed = after.some((id, i) => id !== before[i]);
  if (dropped && changed) commitOrder(after);
  else render(); // вернуть элементы на место, если бросили мимо списка
}

// Ставит перетаскиваемую задачу перед той, над серединой которой находится курсор
function placeDragged(item, clientY) {
  const others = [...refs.list.querySelectorAll('.task:not(.task--dragging)')];
  const next = others.find((other) => {
    const box = other.getBoundingClientRect();
    return clientY < box.top + box.height / 2;
  });

  if (next) {
    if (next !== item.nextElementSibling) refs.list.insertBefore(item, next);
  } else if (refs.list.lastElementChild !== item) {
    refs.list.append(item);
  }
}

function setupDragAndDrop() {
  const { list } = refs;
  let drag = null;

  /* --- Мышь: HTML Drag and Drop API --- */
  list.addEventListener('dragstart', (event) => {
    const item = event.target.closest?.('.task');
    if (!item || item.classList.contains('task--editing')) return;

    drag = { item, before: visibleIds(), dropped: false };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', item.dataset.id);
    requestAnimationFrame(() => item.classList.add('task--dragging'));
  });

  list.addEventListener('dragover', (event) => {
    if (!drag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    placeDragged(drag.item, event.clientY);
  });

  list.addEventListener('drop', (event) => {
    if (!drag) return;
    event.preventDefault();
    drag.dropped = true;
  });

  list.addEventListener('dragend', () => {
    if (!drag) return;
    const { item, before, dropped } = drag;
    drag = null;
    item.classList.remove('task--dragging');
    finishReorder(dropped, before);
  });

  /* --- Палец и стилус: Pointer Events за значок слева --- */
  list.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('.task__handle');
    if (!handle || event.pointerType === 'mouse') return;

    event.preventDefault();
    const item = handle.closest('.task');
    const before = visibleIds();
    const { pointerId } = event;
    item.classList.add('task--dragging');

    // Слушаем весь документ: при перестановке элемента в DOM
    // браузер сбрасывает захват указателя на самом значке
    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      placeDragged(item, moveEvent.clientY);
      // Прокрутка страницы, когда палец у края экрана
      if (moveEvent.clientY < 70) window.scrollBy(0, -12);
      else if (moveEvent.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
    };

    const onEnd = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
      item.classList.remove('task--dragging');
      finishReorder(endEvent.type === 'pointerup', before);
    };

    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
  });

  /* --- Клавиатура: стрелки на значке --- */
  list.addEventListener('keydown', (event) => {
    const handle = event.target.closest('.task__handle');
    if (!handle || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;

    event.preventDefault();
    const ids = visibleIds();
    const id = handle.closest('.task').dataset.id;
    const from = ids.indexOf(id);
    const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;

    [ids[from], ids[to]] = [ids[to], ids[from]];
    pendingFocus = { id, selector: '.task__handle' };
    commitOrder(ids);
  });
}

/* =========================================================
   Уведомления
   ========================================================= */

let toastTimer;

function hideToast() {
  refs.toast.classList.remove('toast--visible');
}

function showToast(message, action) {
  if (!refs) return;
  const children = [el('span', { text: message })];
  if (action) {
    children.push(el('button', {
      className: 'toast__action',
      text: action.label,
      attrs: { type: 'button' },
      on: {
        click: () => {
          hideToast();
          action.run();
        },
      },
    }));
  }
  refs.toast.replaceChildren(...children);
  refs.toast.classList.add('toast--visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 5000 : 2200);
}

/* =========================================================
   Обработчики
   ========================================================= */

function setupEvents() {
  // Новая задача
  refs.composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = refs.titleInput.value.trim();
    if (!title) {
      refs.composerError.textContent = 'Введите название задачи';
      refs.titleInput.setAttribute('aria-invalid', 'true');
      refs.titleInput.focus();
      return;
    }
    addTask(title, refs.dateInput.value);
    refs.composer.reset();
    refs.titleInput.focus();
  });

  refs.titleInput.addEventListener('input', () => {
    refs.composerError.textContent = '';
    refs.titleInput.removeAttribute('aria-invalid');
  });

  // Кнопки внутри задач (делегирование)
  refs.list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    const item = event.target.closest('.task');
    if (!button || !item) return;
    const { id } = item.dataset;

    if (button.dataset.action === 'edit') startEdit(id);
    if (button.dataset.action === 'delete') deleteTask(id);
    if (button.dataset.action === 'cancel') cancelEdit(id);
  });

  // Отметка «выполнено»
  refs.list.addEventListener('change', (event) => {
    if (event.target.matches('[data-action="toggle"]')) toggleTask(event.target.closest('.task').dataset.id);
  });

  // Редактирование двойным щелчком по названию
  refs.list.addEventListener('dblclick', (event) => {
    const title = event.target.closest('.task__title');
    if (title) startEdit(title.closest('.task').dataset.id);
  });

  // Поиск
  refs.searchInput.addEventListener('input', () => {
    query = refs.searchInput.value;
    render();
  });

  refs.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && refs.searchInput.value) {
      refs.searchInput.value = '';
      query = '';
      render();
    }
  });

  // Фильтр
  refs.filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      ui.filter = button.dataset.filter;
      saveUI();
      render();
    });
  });

  // Сортировка
  refs.sortSelect.addEventListener('change', () => {
    ui.sort = refs.sortSelect.value;
    saveUI();
    render();
  });

  refs.clearDoneButton.addEventListener('click', clearDone);

  // Синхронизация между вкладками
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      tasks = loadTasks() || [];
      render();
    }
  });

  setupDragAndDrop();
}

/* =========================================================
   Запуск
   ========================================================= */

connectStyles();
refs = buildLayout();
setupEvents();
render();

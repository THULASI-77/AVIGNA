import { escapeHtml } from '../markdown.js';

export function renderProductivityView(container, ctx) {
  const { state, actions } = ctx;
  const filter = state.ui.taskFilter || 'all';
  const search = (state.ui.taskSearch || '').toLowerCase();

  const tasks = state.tasks.filter((t) => {
    const matchStatus =
      filter === 'all' ||
      (filter === 'active' && t.data.status !== 'done') ||
      (filter === 'done' && t.data.status === 'done');
    const matchSearch =
      !search ||
      (t.data.title || '').toLowerCase().includes(search) ||
      (t.data.category || '').toLowerCase().includes(search);
    return matchStatus && matchSearch;
  });

  const doneCount = state.tasks.filter((t) => t.data.status === 'done').length;
  const pct = state.tasks.length ? Math.round((doneCount / state.tasks.length) * 100) : 0;

  container.innerHTML = `
    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card"><small style="color:var(--text-secondary);">Total Tasks</small><h2 style="margin:4px 0 0;font-family:var(--font-display);">${state.tasks.length}</h2></div>
      <div class="card"><small style="color:var(--text-secondary);">Completed</small><h2 style="margin:4px 0 0;font-family:var(--font-display);color:var(--emerald);">${doneCount}</h2></div>
      <div class="card"><small style="color:var(--text-secondary);">Completion Rate</small><h2 style="margin:4px 0 0;font-family:var(--font-display);color:var(--cyan);">${pct}%</h2></div>
      <div class="card"><small style="color:var(--text-secondary);">Reminders</small><h2 style="margin:4px 0 0;font-family:var(--font-display);color:var(--purple);">${state.reminders.filter((r) => !r.data.dismissed).length}</h2></div>
    </div>

    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Create Encrypted Task</h3></div>
        <form id="task-add-form" style="display:flex;flex-direction:column;gap:10px;">
          <input id="task-title-input" type="text" class="glass-input" placeholder="Task title (e.g., Finish AI architecture notes)" required />
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input id="task-cat-input" type="text" class="glass-input" placeholder="Category (Study, Work...)" value="General" style="flex:1;min-width:120px;" />
            <select id="task-prio-input" class="glass-select" style="width:130px;">
              <option value="low">Low</option>
              <option value="medium" selected>Medium</option>
              <option value="high">High</option>
            </select>
            <input id="task-due-input" type="date" class="glass-input" style="width:160px;" />
          </div>
          <button type="submit" class="btn btn-primary">Add Task</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Create Encrypted Reminder</h3></div>
        <form id="rem-add-form" style="display:flex;flex-direction:column;gap:10px;">
          <input id="rem-title-input" type="text" class="glass-input" placeholder="Reminder title (e.g., Mock interview at 6 PM)" required />
          <input id="rem-due-input" type="datetime-local" class="glass-input" required />
          <button type="submit" class="btn btn-secondary">Schedule Reminder</button>
        </form>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;">
          <h3 class="card-title">Task Board</h3>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-sm ${filter === 'all' ? 'btn-outline-cyan' : 'btn-ghost'} task-filter-btn" data-filter="all">All</button>
            <button class="btn btn-sm ${filter === 'active' ? 'btn-outline-cyan' : 'btn-ghost'} task-filter-btn" data-filter="active">Active</button>
            <button class="btn btn-sm ${filter === 'done' ? 'btn-outline-cyan' : 'btn-ghost'} task-filter-btn" data-filter="done">Done</button>
          </div>
        </div>
        <input id="task-search-input" type="search" class="glass-input" placeholder="Filter tasks..." value="${escapeHtml(state.ui.taskSearch || '')}" style="margin-bottom:12px;" />
        <div class="item-list">
          ${
            tasks.length === 0
              ? `<p style="color:var(--text-secondary);font-size:0.86rem;margin:0;">No tasks match your filter.</p>`
              : tasks
                  .map(
                    (t) => `
              <div class="list-row">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;flex:1;">
                  <input type="checkbox" class="task-toggle-chk" data-id="${escapeHtml(t.id)}" ${t.data.status === 'done' ? 'checked' : ''} />
                  <div class="list-row-main">
                    <div class="list-row-title" style="${t.data.status === 'done' ? 'text-decoration:line-through;opacity:0.6;' : ''}">${escapeHtml(t.data.title)}</div>
                    <div class="list-row-meta">${escapeHtml(t.data.category || 'General')} ${t.data.dueDate ? '• ' + escapeHtml(t.data.dueDate) : ''}</div>
                  </div>
                </label>
                <span class="badge ${t.data.priority === 'high' ? 'badge-rose' : t.data.priority === 'medium' ? 'badge-amber' : 'badge-cyan'}">${escapeHtml(t.data.priority || 'medium')}</span>
                <button class="btn btn-sm btn-ghost task-edit-btn" data-id="${escapeHtml(t.id)}">Edit</button>
                <button class="btn btn-sm btn-danger task-del-btn" data-id="${escapeHtml(t.id)}">Delete</button>
              </div>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Reminders</h3></div>
        <div class="item-list">
          ${
            state.reminders.length === 0
              ? `<p style="color:var(--text-secondary);font-size:0.86rem;margin:0;">No reminders yet.</p>`
              : state.reminders
                  .map(
                    (r) => `
              <div class="list-row">
                <div class="list-row-main">
                  <div class="list-row-title" style="${r.data.dismissed ? 'opacity:0.5;text-decoration:line-through;' : ''}">${escapeHtml(r.data.title)}</div>
                  <div class="list-row-meta">${r.data.dueAt ? new Date(r.data.dueAt).toLocaleString() : ''}</div>
                </div>
                <div style="display:flex;gap:6px;">
                  ${!r.data.dismissed ? `<button class="btn btn-sm btn-ghost rem-dismiss-btn" data-id="${escapeHtml(r.id)}">Done</button>` : ''}
                  <button class="btn btn-sm btn-danger rem-del-btn" data-id="${escapeHtml(r.id)}">Delete</button>
                </div>
              </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    </div>
  `;

  container.querySelector('#task-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const titleEl = container.querySelector('#task-title-input');
    const title = titleEl.value.trim();
    if (!title) return;
    await actions.createTask({
      title,
      category: container.querySelector('#task-cat-input').value.trim() || 'General',
      priority: container.querySelector('#task-prio-input').value,
      dueDate: container.querySelector('#task-due-input').value,
    });
    titleEl.value = '';
  });

  container.querySelector('#rem-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const titleEl = container.querySelector('#rem-title-input');
    const dueEl = container.querySelector('#rem-due-input');
    if (!titleEl.value.trim() || !dueEl.value) return;
    await actions.createReminder(titleEl.value.trim(), dueEl.value);
    titleEl.value = '';
  });

  container.querySelectorAll('.task-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ui.taskFilter = btn.dataset.filter;
      renderProductivityView(container, ctx);
    });
  });

  const searchInput = container.querySelector('#task-search-input');
  searchInput?.addEventListener('input', (e) => {
    state.ui.taskSearch = e.target.value;
    renderProductivityView(container, ctx);
    const next = container.querySelector('#task-search-input');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll('.task-toggle-chk').forEach((chk) => {
    chk.addEventListener('change', () => actions.toggleTaskDone(chk.dataset.id));
  });

  container.querySelectorAll('.task-edit-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const t = state.tasks.find((item) => item.id === btn.dataset.id);
      if (!t) return;
      const newTitle = prompt('Edit task title:', t.data.title);
      if (newTitle && newTitle.trim()) {
        await actions.updateTask(t.id, { ...t.data, title: newTitle.trim() });
      }
    });
  });

  container.querySelectorAll('.task-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => actions.deleteTask(btn.dataset.id));
  });

  container.querySelectorAll('.rem-dismiss-btn').forEach((btn) => {
    btn.addEventListener('click', () => actions.dismissReminder(btn.dataset.id));
  });

  container.querySelectorAll('.rem-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => actions.deleteReminder(btn.dataset.id));
  });
}

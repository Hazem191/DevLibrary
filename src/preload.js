const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, payload) {
  const res = await ipcRenderer.invoke(channel, payload);
  if (!res || res.ok !== true) throw new Error((res && res.error) || 'Operation failed');
  return res.data;
}

const api = {
  info: () => call('app:info'),
  getSettings: () => call('settings:get'),
  setSettings: (obj) => call('settings:set', obj),

  tree: () => call('tree'),
  stats: () => call('stats'),
  search: (query, limit) => call('search', { query, limit }),

  createLibrary: (p) => call('library:create', p),
  updateLibrary: (id, patch) => call('library:update', { id, patch }),
  deleteLibrary: (id) => call('library:delete', { id }),
  createCategory: (p) => call('category:create', p),
  updateCategory: (id, patch) => call('category:update', { id, patch }),
  deleteCategory: (id) => call('category:delete', { id }),
  moveCategory: (id, target) => call('category:move', { id, target }),
  createTopic: (p) => call('topic:create', p),
  updateTopic: (id, patch) => call('topic:update', { id, patch }),
  deleteTopic: (id) => call('topic:delete', { id }),
  moveTopic: (id, target) => call('topic:move', { id, target }),
  duplicateTopic: (id) => call('topic:duplicate', { id }),

  listLessons: (topicId) => call('lessons:list', { topicId }),
  createLesson: (p) => call('lesson:create', p),
  getLesson: (id) => call('lesson:get', { id }),
  updateLesson: (id, patch) => call('lesson:update', { id, patch }),
  deleteLesson: (id) => call('lesson:delete', { id }),
  duplicateLesson: (id) => call('lesson:duplicate', { id }),
  moveLesson: (id, target) => call('lesson:move', { id, target }),
  setStatus: (id, status) => call('lesson:status', { id, status }),
  touchLesson: (id) => call('lesson:touch', { id }),

  listSnippets: () => call('snippets:list'),
  saveSnippet: (p) => call('snippets:save', p),
  deleteSnippet: (id) => call('snippets:delete', { id }),

  revisionOverview: () => call('revision:overview'),
  completeRevision: (p) => call('revision:complete', p),
  scheduleRevision: (lessonId, date) => call('revision:schedule', { lessonId, date }),

  listCaptures: (includeDone) => call('captures:list', { includeDone }),
  saveCapture: (p) => call('captures:save', p),
  deleteCapture: (id) => call('captures:delete', { id }),
  markCaptureProcessed: (id, linkedId) => call('captures:processed', { id, linkedId }),
  createStudySession: (p) => call('study:create', p),
  listStudySessions: (p) => call('study:list', p || {}),
  deleteStudySession: (id) => call('study:delete', { id }),
  studySummary: () => call('study:summary'),
  studyStageOptions: () => call('study:stages'),


  saveAttachment: (p) => call('attachments:save', p),
  markdownToHtml: (text) => call('markdown:toHtml', { text }),

  templates: () => call('export:templates'),
  previewExport: (p) => call('export:preview', p),
  exportPdf: (p) => call('export:pdf', p),
  exportHtml: (p) => call('export:html', p),
  exportMarkdown: (p) => call('export:markdown', p),
  exportDocx: (p) => call('export:docx', p),

  backupCreate: () => call('backup:create'),
  backupRestore: () => call('backup:restore'),
  backupList: () => call('backup:list'),
  openDataFolder: () => call('data:openFolder'),
  openPath: (p) => call('shell:open', { path: p }),
  showItem: (p) => call('shell:showItem', { path: p }),
  copyText: (text) => call('clipboard:write', { text }),
};

contextBridge.exposeInMainWorld('api', api);

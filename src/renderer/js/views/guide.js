// In-app guide: the best way to use DevLibrary, written for the person using it.
import { esc, nav, STATUS, STATUS_ORDER } from '../ui.js';
import { getLang } from '../locale.js';

const AR = {
  title: 'دليل الاستخدام',
  sub: 'أفضل طريقة للاستخدام، من أول درس إلى كتاب مطبوع.',
  ideaTitle: 'الفكرة في ثلاث خطوات',
  idea: [
    ['١', 'أنشئ مكتبة للمجال', 'مكتبة واحدة لكل مجال كبير: «C# و .NET»، «قواعد البيانات»، «الشبكات». لا تخلط المجالات في مكتبة واحدة.'],
    ['٢', 'قسّم إلى أقسام ثم مواضيع', 'القسم يجمع ما يشبه بعضه (أساسيات اللغة، LINQ، غير المتزامن)، والموضوع هو المفهوم الواحد مثل «المندوبين Delegates».'],
    ['٣', 'اكتب الدرس والصق ما تعلمته', 'كل موضوع يحمل عدة دروس. الدرس هو الملاحظة نفسها: المحتوى + فهمك + الأمثلة + أسئلة المقابلات.'],
  ],
  pasteTitle: 'اللصق من ChatGPT',
  pasteBody: 'انسخ الإجابة المنسّقة من ChatGPT والصقها داخل المحتوى مباشرة (Ctrl+V). العناوين والقوائم والجداول وبلوكات الكود تبقى كما هي، وبلوك الكود يحتفظ بلغته وتنسيقه. لا تلصق الكود كنص عادي: استخدم زر «بلوك كود» واختر اللغة، أو الصقه من ChatGPT كما هو.',
  pasteTips: [
    'الصق الشرح في «المحتوى»، ثم اكتب فهمك أنت في «الفهم الشخصي» بكلماتك — هذا أهم جزء للحفظ.',
    'ضع أي كود تريد إعادة استخدامه في «مكتبة الأكواد» أيضًا، لتجده بضغطة.',
    'أضف وصفًا في سطر واحد لكل درس: يساعدك في البحث ويظهر في التصدير.',
  ],
  statusTitle: 'حالة الدرس: متى تنقلها',
  statusBody: 'الحالة لا تتغيّر تلقائيًا أبدًا؛ أنت الذي تحدّدها. هذا معنى كل حالة:',
  statuses: {
    not_started: 'قرأته قراءة سريعة فقط، أو لم أبدأ.',
    in_progress: 'أقرأ فيه الآن أو لم أكمل فهمه.',
    understood: 'فهمت الشرح وأستطيع إعادة صياغته.',
    practiced: 'طبّقته بيدي مرة على الأقل (كود أو تمرين).',
    mastered: 'أستطيع شرحه وكتابته من الصفر دون مساعدة.',
    needs_revision: 'فهمته سابقًا لكني نسيت أجزاء منه.',
  },
  revisionTitle: 'المراجعة المتباعدة',
  revisionBody: 'عندما تضع درسًا «متقَن» أو «يحتاج مراجعة»، يحدّد التطبيق موعد المراجعة التالية على فواصل متزايدة: ١ ثم ٣ ثم ٧ ثم ١٦ ثم ٣٥ يومًا. كل مرة تفتح «مركز المراجعة» وتراجع، اضغط «تمّت المراجعة اليوم» ليُسجّل التاريخ ويُجدول الموعد القادم.',
  routineTitle: 'روتين أسبوعي مقترح',
  routine: [
    'عشر دقائق في بداية الأسبوع: افتح «مركز المراجعة» وراجع ما تأخّر فقط.',
    'بعد كل درس تشاهده: الصقه في التطبيق فورًا، واكتب الفهم الشخصي قبل أن تنسى.',
    'نهاية الأسبوع: ابحث عن درس واحد حوّلته إلى «متقَن» دون أن تطبقه، ثم طبّقه أو أعده إلى «قيد التقدّم».',
    'مرة كل شهر: صدّر مكتبة كاملة PDF واقرأها ككتاب — هذا أفضل اختبار لما فهمته فعلًا.',
  ],
  exportTitle: 'من ملاحظات إلى كتاب',
  exportBody: '«مركز التصدير» يبني مستندًا جاهزًا للطباعة: غلاف، جدول محتويات بأرقام صفحات حقيقية، ترويسة باسم الفصل، أرقام صفحات، وترقيم للفصول. القوالب أربعة: ملاحظات مختصرة، ملاحظات قياسية، كتاب دراسي احترافي، ودليل مراجعة المقابلات. العربية تُضبط من اليمين إلى اليسار تلقائيًا داخل المستند الإنجليزي.',
  backupTitle: 'بياناتك ونسخها الاحتياطي',
  backupBody: 'كل شيء محلي على جهازك. الإعدادات ← البيانات يفتح مجلد البيانات، وزر واحد ينسخ كل شيء في ملف zip واحد (قاعدة البيانات + الصور). خُذ نسخة كل فترة، وقبل أي تحديث.',
  mistakesTitle: 'أخطاء شائعة تجنّبها',
  mistakes: [
    'كل شيء في مكتبة واحدة: يصبح البحث أسوأ من جوجل.',
    'درس بلا «فهم شخصي»: يتحول إلى نسخ ولصق لا يثبت.',
    'وضع «متقَن» من غير تطبيق: يعطيك إحساسًا زائفًا بالتقدّم.',
    'نسيان النسخ الاحتياطي: بياناتك ملف واحد، خُذه معك.',
  ],
  goLibraries: 'اذهب إلى مكتباتي',
  goCapture: 'التقاط سريع',
  goExport: 'مركز التصدير',
  shortcuts: 'اختصارات',
};

const EN = {
  title: 'How to use DevLibrary',
  sub: 'The best way to use it, from the first lesson to a printed book.',
  ideaTitle: 'The idea in three steps',
  idea: [
    ['1', 'One library per subject', 'A library is a broad field: C# and .NET, Databases, Networking. Do not mix fields in one library.'],
    ['2', 'Split into categories, then topics', 'A category groups related material (language basics, LINQ, async); a topic is one concept such as Delegates.'],
    ['3', 'Write the lesson, paste what you learned', 'Each topic holds several lessons. The lesson is the note itself: content, your understanding, examples, interview questions.'],
  ],
  pasteTitle: 'Pasting from ChatGPT',
  pasteBody: 'Copy a formatted answer from ChatGPT and paste it straight into the content (Ctrl+V). Headings, lists, tables and code blocks keep their formatting, and a code block keeps its language. Do not paste code as plain text: use the code block button and pick the language, or paste it from ChatGPT as it is.',
  pasteTips: [
    'Paste the explanation into Content, then write your own words in Personal Understanding. That is the part that makes it stick.',
    'Keep reusable code in Code Snippets as well, so it is one click away.',
    'Give every lesson a one-line description: it helps search and shows up in exports.',
  ],
  statusTitle: 'Learning status: when to move it',
  statusBody: 'Status never changes by itself; you set it. What each one means:',
  statuses: {
    not_started: 'I have only skimmed it, or not started.',
    in_progress: 'I am reading it now or do not follow it yet.',
    understood: 'I understand the explanation and can restate it.',
    practiced: 'I applied it by hand at least once (code or exercise).',
    mastered: 'I can explain it and write it from scratch unaided.',
    needs_revision: 'I knew it but have forgotten parts.',
  },
  revisionTitle: 'Spaced revision',
  revisionBody: 'When you mark a lesson Mastered or Needs Revision, the app schedules the next revision on growing intervals: 1, 3, 7, 16, 35 days. Each time you review it in the Revision Centre, press "Mark revised today" to record it and schedule the next date.',
  routineTitle: 'A weekly routine that works',
  routine: [
    'Ten minutes at the start of the week: open the Revision Centre and review only what is overdue.',
    'After every lesson you study: paste it in and write the personal understanding before you forget.',
    'End of the week: find one lesson marked Mastered that you never practised, then practise it or move it back to In Progress.',
    'Once a month: export a whole library to PDF and read it as a book. It is the best test of what you actually know.',
  ],
  exportTitle: 'From notes to a book',
  exportBody: 'The Export Centre builds a print-ready document: cover, contents page with real page numbers, running header with the chapter name, page numbers, numbered chapters. Four templates: Compact Notes, Standard Notes, Professional Study Book, Interview Revision Guide. Arabic is set right-to-left inside the English document automatically.',
  backupTitle: 'Your data and its backup',
  backupBody: 'Everything is local. Settings, then Data opens the data folder, and one button writes everything into a single zip (database plus images). Take a copy now and then, and before any update.',
  mistakesTitle: 'Common mistakes to avoid',
  mistakes: [
    'Everything in one library: search becomes worse than Google.',
    'Lessons with no personal understanding: they turn into copy-paste that never sticks.',
    'Marking Mastered without practising: it gives false confidence.',
    'Skipping backups: your whole base is one file.',
  ],
  goLibraries: 'Go to My Libraries',
  goCapture: 'Quick capture',
  goExport: 'Export Center',
  shortcuts: 'Shortcuts',
};

function card(title, inner, tone) {
  const div = document.createElement('div');
  div.className = 'card';
  div.style.marginBottom = '14px';
  if (tone) div.style.borderColor = tone;
  div.innerHTML = `<div style="font-size:15px;font-weight:650;margin-bottom:10px">${esc(title)}</div>${inner}`;
  return div;
}

export async function renderGuide(ctx) {
  const ar = getLang() === 'ar';
  const S = ar ? AR : EN;
  ctx.setCrumbs([{ label: S.title }]);
  ctx.setActions([{ label: S.goLibraries, icon: 'i-book', kind: 'primary', onClick: () => nav.go({ name: 'libraries' }) }]);

  const page = document.createElement('div');
  page.className = 'page';
  view_reset(ctx.view, page);

  page.innerHTML = `
    <h1 class="page-title">${esc(S.title)}</h1>
    <div class="page-sub">${esc(S.sub)}</div>
    <div id="g-body" style="margin-top:18px"></div>
  `;
  const body = page.querySelector('#g-body');

  // three steps
  body.appendChild(card(S.ideaTitle, `<div class="grid c3">${S.idea.map(([n, t, d]) => `
    <div style="background:var(--panel-2);border:1px solid var(--border);border-radius:10px;padding:14px">
      <div style="width:26px;height:26px;border-radius:8px;background:var(--accent-soft);color:var(--accent-2);display:grid;place-items:center;font-weight:700;margin-bottom:8px">${esc(n)}</div>
      <div style="font-weight:650;margin-bottom:4px">${esc(t)}</div>
      <div class="hint" style="line-height:1.6">${esc(d)}</div>
    </div>`).join('')}</div>`));

  // paste
  body.appendChild(card(S.pasteTitle, `
    <p style="margin:0 0 10px;color:var(--text-2);line-height:1.75">${esc(S.pasteBody)}</p>
    <ul style="margin:0;padding-inline-start:20px;color:var(--text-2);line-height:1.8">${S.pasteTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`));

  // statuses
  const stRows = STATUS_ORDER.map((k) => `
    <div class="row" style="padding:7px 0;border-bottom:1px solid var(--border)">
      <span class="badge-dot" style="background:${STATUS[k].color}"></span>
      <b style="min-width:110px;font-size:13px">${esc(ar ? statusAr(k) : STATUS[k].label)}</b>
      <span class="hint" style="flex:1;line-height:1.6">${esc(S.statuses[k])}</span>
    </div>`).join('');
  body.appendChild(card(S.statusTitle, `<p style="margin:0 0 8px;color:var(--text-2);line-height:1.7">${esc(S.statusBody)}</p>${stRows}`));

  body.appendChild(card(S.revisionTitle, `<p style="margin:0;color:var(--text-2);line-height:1.8">${esc(S.revisionBody)}</p>`));

  body.appendChild(card(S.routineTitle, `<ol style="margin:0;padding-inline-start:20px;color:var(--text-2);line-height:1.85">${S.routine.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`));

  body.appendChild(card(S.exportTitle, `<p style="margin:0 0 12px;color:var(--text-2);line-height:1.8">${esc(S.exportBody)}</p>
    <button class="btn" id="g-export"><svg><use href="#i-export"/></svg><span>${esc(S.goExport)}</span></button>`));

  body.appendChild(card(S.backupTitle, `<p style="margin:0;color:var(--text-2);line-height:1.8">${esc(S.backupBody)}</p>`));

  body.appendChild(card(S.mistakesTitle, `<ul style="margin:0;padding-inline-start:20px;color:var(--text-2);line-height:1.85">${S.mistakes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`, 'rgba(229,100,92,0.35)'));

  const sc = ar
    ? [['Ctrl K', 'بحث في كل شيء'], ['Ctrl Shift K', 'التقاط سريع'], ['Ctrl S', 'حفظ الآن'], ['Ctrl B / I / U', 'عريض، مائل، تسطير'], ['Ctrl Alt 1/2/3', 'مستوى العنوان'], ['Ctrl \\', 'إخفاء القائمة الجانبية']]
    : [['Ctrl K', 'Search everything'], ['Ctrl Shift K', 'Quick capture'], ['Ctrl S', 'Save now'], ['Ctrl B / I / U', 'Bold, italic, underline'], ['Ctrl Alt 1/2/3', 'Heading level'], ['Ctrl \\', 'Collapse sidebar']];
  body.appendChild(card(S.shortcuts, `<div class="grid c2">${sc.map(([k, d]) => `<div class="rp-item"><kbd>${esc(k)}</kbd><span style="flex:1"></span><span class="hint">${esc(d)}</span></div>`).join('')}</div>`));

  body.querySelector('#g-export').addEventListener('click', () => nav.go({ name: 'export' }));

  ctx.setRight(null);
}

function statusAr(k) {
  return { not_started: 'لم يبدأ', in_progress: 'قيد التقدّم', understood: 'مفهوم', practiced: 'تم التطبيق', mastered: 'متقَن', needs_revision: 'يحتاج مراجعة' }[k] || k;
}

function view_reset(view, page) {
  view.innerHTML = '';
  view.appendChild(page);
}

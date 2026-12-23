'use strict';
// Automated end-to-end check used while building the app. Not part of normal use:
// it only runs when the app is started with --capture.
const fs = require('fs');
const path = require('path');
const { clipboard } = require('electron');

const OUT = '/tmp/shots';
const report = [];
function log(...args) { console.log('[selftest]', ...args); report.push(args.join(' ')); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHATGPT_HTML = `<meta charset='utf-8'><p data-start="0" data-end="120">In C#, a <strong>delegate</strong> is a type that represents references to methods with a particular parameter list and return type. Use a delegate to pass methods as <em>arguments</em> and to define <a href="https://learn.microsoft.com/dotnet/csharp/programming-guide/delegates/">callbacks</a>.</p>
<h2 data-start="120" data-end="160">Why delegates matter</h2>
<ul data-start="160" data-end="400"><li data-start="160" data-end="230"><p data-start="162" data-end="230">They let you inject behaviour instead of hard-coding it.</p></li><li data-start="230" data-end="320"><p data-start="232" data-end="320">They are the foundation of <code data-start="270" data-end="279">events</code>, LINQ and lambda expressions.</p></li><li data-start="320" data-end="400"><p data-start="322" data-end="400">Multicast delegates call several methods in order.</p></li></ul>
<h3>Declaring and using one</h3>
<pre class="overflow-visible!" data-start="400" data-end="620"><div class="contain-inline-size rounded-2xl"><div class="flex items-center justify-between h-9"><div class="flex gap-1"><span class="">C#</span></div><div><button class="copy">Copy code</button></div></div><div class="overflow-y-auto p-4" dir="ltr"><code class="whitespace-pre! language-csharp"><span class="hljs-comment">// declare the delegate type</span>
<span class="hljs-keyword">public</span> <span class="hljs-keyword">delegate</span> <span class="hljs-keyword">void</span> <span class="hljs-title">Notify</span>(<span class="hljs-keyword">string</span> message);

<span class="hljs-keyword">public</span> <span class="hljs-keyword">class</span> <span class="hljs-title">Publisher</span>
{
    <span class="hljs-keyword">public</span> Notify? OnPublish;
    <span class="hljs-keyword">public</span> <span class="hljs-keyword">void</span> <span class="hljs-title">Publish</span>(<span class="hljs-keyword">string</span> msg) =&gt; OnPublish?.Invoke(msg);
}</code></div></div></pre>
<h3>Comparison</h3>
<table><thead><tr><th>Approach</th><th>Type safe</th><th>Use when</th></tr></thead><tbody><tr><td><code>delegate</code></td><td>Yes</td><td>You need a named contract</td></tr><tr><td><code>Action&lt;T&gt;</code></td><td>Yes</td><td>You need no return value</td></tr><tr><td><code>Func&lt;T,TResult&gt;</code></td><td>Yes</td><td>You need a return value</td></tr></tbody></table>
<blockquote><p>Rule of thumb: prefer <code>Action</code> or <code>Func</code> unless the delegate name carries meaning.</p></blockquote>
<ol><li><p>Define the delegate signature.</p></li><li><p>Create an instance pointing at a method.</p></li><li><p>Invoke it.</p></li></ol>
<p dir="rtl">المندوب (Delegate) هو نوع يمثل مرجعًا إلى دالة، ويستخدم لتمرير الدوال كمعاملات. هذا النص بالعربية لاختبار العرض من اليمين إلى اليسار داخل نفس المستند.</p>
<h2 dir="rtl">متى نستخدم المندوب؟</h2>
<ul dir="rtl"><li><p>عند بناء نظام أحداث (Events).</p></li><li><p>عند تمرير دالة كمعامل إلى دالة أخرى.</p></li></ul>
<p>Done.</p>`;

const CODE_CSharp = `public static IEnumerable<IGrouping<TKey, T>> GroupByKey<T, TKey>(IEnumerable<T> source, Func<T, TKey> keySelector)
{
    var map = new Dictionary<TKey, List<T>>();
    foreach (var item in source)
    {
        var key = keySelector(item);
        if (!map.TryGetValue(key, out var list))
            map[key] = list = new List<T>();
        list.Add(item);
    }
    return map.Select(kv => new Grouping<TKey, T>(kv.Key, kv.Value));
}`;

const LESSON_HTML = `<h2>What a delegate is</h2><p>A <strong>delegate</strong> is a type-safe pointer to a method. It describes a signature and holds a reference to any method that matches it.</p><h3>Declaring one</h3><pre><code class="language-csharp">public delegate void Notify(string message);

var n = new Notify(Console.WriteLine);
n("hello");</code></pre><h3>When to use which</h3><table><thead><tr><th>Tool</th><th>Best for</th></tr></thead><tbody><tr><td>delegate</td><td>Named contracts, events</td></tr><tr><td>Action / Func</td><td>Short callbacks</td></tr><tr><td>Expression</td><td>Query translation (LINQ to SQL)</td></tr></tbody></table><ul><li>Events are multicast delegates.</li><li>Delegates support covariance for reference types.</li></ul><blockquote><p>Prefer <code>Func</code> when the meaning is obvious from the parameter names.</p></blockquote><p dir="rtl">المندوب هو نوع يمثل إشارة إلى دالة، ويُستخدم لتمرير الدوال كوسائط.</p>`;

const ARABIC_LESSON = `<h2>مقدمة إلى الفهارس في SQL</h2><p>الفهرس (Index) بنية بيانات تُسرّع عمليات البحث في الجداول، لكنه يبطئ عمليات الإدراج والتحديث لأن الفهرس يجب أن يُحدَّث معها.</p><h3>متى ننشئ فهرسًا؟</h3><ul><li>عند البحث المتكرر في عمود معين.</li><li>عند الربط بين جدولين (JOIN) على أعمدة مفتاحية.</li><li>عند الترتيب (ORDER BY) على أعمدة كبيرة.</li></ul><table><thead><tr><th>النوع</th><th>الاستخدام</th></tr></thead><tbody><tr><td>Clustered</td><td>ترتيب فعلي للبيانات، واحد لكل جدول</td></tr><tr><td>Nonclustered</td><td>نسخة إضافية مع مؤشرات للصفوف</td></tr></tbody></table><pre><code class="language-sql">CREATE NONCLUSTERED INDEX IX_Orders_CustomerId
ON Orders (CustomerId) INCLUDE (OrderDate);</code></pre><p>Remember: an index is a trade-off between read speed and write cost.</p>`;

function seed(repo) {
  const lib = repo.createLibrary({ name: 'C# and .NET', description: 'Language fundamentals, LINQ, async and the runtime.', color: '#5b8def' });
  const catLang = repo.createCategory({ libraryId: lib.id, parentId: null, name: 'Language Basics' });
  const catAdv = repo.createCategory({ libraryId: lib.id, parentId: null, name: 'Advanced C#' });
  const catNested = repo.createCategory({ libraryId: lib.id, parentId: catAdv.id, name: 'LINQ Internals' });

  const tDelegates = repo.createTopic({ libraryId: lib.id, categoryId: catLang.id, name: 'Delegates and Events', description: 'Type-safe method references, multicast delegates and the event pattern.', tags: 'csharp, delegates, events' });
  const tGenerics = repo.createTopic({ libraryId: lib.id, categoryId: catLang.id, name: 'Generics', description: 'Type parameters, constraints and generic collections.', tags: 'csharp, generics' });
  const tLinq = repo.createTopic({ libraryId: lib.id, categoryId: catNested.id, name: 'LINQ Query Operators', description: 'Deferred execution, expression trees and the standard query operators.', tags: 'linq, csharp, ienumerable' });
  const tAsync = repo.createTopic({ libraryId: lib.id, categoryId: catAdv.id, name: 'Async and Await', description: 'Task-based asynchronous programming and the state machine behind await.', tags: 'csharp, async, tasks' });
  repo.updateTopic(tLinq.id, { favorite: 1 });

  const l1 = repo.createLesson({ topicId: tDelegates.id, title: 'Delegates, Action and Func' });
  repo.updateLesson(l1.id, {
    description: 'What a delegate really is, and when to reach for Action or Func instead.',
    content: LESSON_HTML,
    sections: {
      personal: '<p>Think of a delegate as a variable whose value is a <em>method</em>. The type system checks the signature, so I cannot pass a method with the wrong parameters.</p>',
      examples: '<p>A payment service that takes a <code>Func&lt;Order, bool&gt;</code> validation rule, so the caller decides what makes an order valid without the service knowing.</p>',
      code: `<pre><code class="language-csharp">${CODE_CSharp.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre>`,
      interview: '<p><strong>Q:</strong> What is the difference between a delegate and an event?<br><strong>A:</strong> An event is a delegate field with restricted access: outside code can only subscribe or unsubscribe, never invoke or overwrite the list.</p><p><strong>Q:</strong> Why do delegates allow covariance?<br><strong>A:</strong> A method returning a more derived type still satisfies a delegate returning a base type.</p>',
      notes: '<p>Multicast delegates return only the value of the <b>last</b> invoked method. That surprises people with <code>Func</code>.</p>',
      weak: '<p>I keep forgetting that removing a handler requires an equal delegate instance (same target and method).</p>',
      refs: '<p><a href="https://learn.microsoft.com/dotnet/csharp/programming-guide/delegates/">Microsoft Learn: Delegates</a></p>',
    },
    tags: 'delegates, csharp, events',
    understanding: 4,
  });
  repo.setLessonStatus(l1.id, 'practiced');

  const l2 = repo.createLesson({ topicId: tDelegates.id, title: 'Events and the publisher/subscriber pattern' });
  repo.updateLesson(l2.id, { content: '<h2>The pattern</h2><p>The publisher exposes an event, subscribers attach handlers, and the publisher raises the event when something happens.</p><pre><code class="language-csharp">public event EventHandler&lt;OrderEventArgs&gt;? OrderPlaced;\n\nprotected virtual void OnOrderPlaced(Order o) => OrderPlaced?.Invoke(this, new OrderEventArgs(o));</code></pre>', tags: 'events, csharp' });
  repo.setLessonStatus(l2.id, 'in_progress');

  const l3 = repo.createLesson({ topicId: tLinq.id, title: 'Deferred execution explained' });
  repo.updateLesson(l3.id, { content: '<h2>Nothing runs until you iterate</h2><p>A LINQ query is a description of work, not the work itself. <code>Where</code> and <code>Select</code> build a pipeline; enumeration drives it.</p><pre><code class="language-csharp">var query = numbers.Where(n =&gt; n % 2 == 0); // nothing happens yet\nforeach (var n in query) { /* now it runs */ }</code></pre><h3>Traps</h3><ul><li>Capturing a mutable variable in a closure.</li><li>Enumerating the same query twice against a live source.</li></ul>', tags: 'linq, deferred', understanding: 3 });
  repo.setLessonStatus(l3.id, 'needs_revision');

  const l4 = repo.createLesson({ topicId: tAsync.id, title: 'async/await without the myths' });
  repo.updateLesson(l4.id, { content: '<h2>What await does</h2><p><code>await</code> does not start a thread. It suspends the method and returns control to the caller until the awaited task completes.</p><pre><code class="language-csharp">public async Task&lt;Order&gt; LoadAsync(int id)\n{\n    var order = await _db.Orders.FindAsync(id);\n    return order ?? throw new NotFoundException(id);\n}</code></pre><blockquote><p>Never block on async code with <code>.Result</code> in a UI application.</p></blockquote>', tags: 'async, tasks', understanding: 2 });

  const lib2 = repo.createLibrary({ name: 'SQL and Databases', description: 'Query tuning, indexing and transactions.', color: '#34b3a0' });
  const catSql = repo.createCategory({ libraryId: lib2.id, parentId: null, name: 'Performance' });
  const tIndex = repo.createTopic({ libraryId: lib2.id, categoryId: catSql.id, name: 'Indexing', description: 'الفهارس وكيفية استخدامها', tags: 'sql, index, أداء' });
  const lAr = repo.createLesson({ topicId: tIndex.id, title: 'الفهارس: مقدمة عملية' });
  repo.updateLesson(lAr.id, { description: 'متى نستخدم الفهرس ومتى يضرّ', content: ARABIC_LESSON, tags: 'sql, أداء', understanding: 3 });
  repo.setLessonStatus(lAr.id, 'understood');

  const sn = repo.saveSnippet({ title: 'Group a sequence by key', language: 'csharp', code: CODE_CSharp, description: 'Manual grouping when you need full control over the grouping object.', tags: 'linq, group', topic_id: tLinq.id });
  repo.saveSnippet({ title: 'Read a file line by line (async)', language: 'csharp', code: 'await foreach (var line in File.ReadLinesAsync(path))\n{\n    Console.WriteLine(line);\n}', description: 'Streams a file without loading it into memory.', tags: 'io, async', topic_id: tAsync.id });
  repo.saveSnippet({ title: 'Find missing indexes (SQL Server)', language: 'sql', code: "SELECT OBJECT_NAME(mid.object_id) AS TableName,\n       migs.avg_total_user_cost * migs.avg_user_impact AS Impact\nFROM sys.dm_db_missing_index_details mid\nJOIN sys.dm_db_missing_index_groups mig ON mid.index_handle = mig.index_handle\nJOIN sys.dm_db_missing_index_group_stats migs ON mig.index_group_handle = migs.group_handle\nORDER BY Impact DESC;", description: 'Rank candidate indexes by estimated impact.', tags: 'sql, tuning', topic_id: tIndex.id });

  repo.saveCapture({ kind: 'question', title: 'Why does EF Core translate GroupBy so poorly before 7?', body: 'Look into the client-evaluation rules and the SQL generated for grouped aggregates.' });
  repo.saveCapture({ kind: 'reference', title: 'EF Core performance docs', body: 'https://learn.microsoft.com/ef/core/performance/' });

  // revision schedule: one overdue, one today, one upcoming
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString(); };
  repo.scheduleRevision(l3.id, d(-2));
  repo.scheduleRevision(l1.id, d(0));
  repo.scheduleRevision(l2.id, d(6));
  repo.scheduleRevision(l4.id, d(12));

  return { lib: lib.id, lib2: lib2.id, l1: l1.id, l2: l2.id, l3: l3.id, l4: l4.id, lAr: lAr.id, tDelegates: tDelegates.id, tLinq: tLinq.id, sn: sn.id };
}

async function run(env) {
  const { mainWin, repo, exporter, formats } = env;
  fs.mkdirSync(OUT, { recursive: true });
  log('clipboard methods: ' + Object.keys(clipboard).join(','));
  const wc = mainWin.webContents;
  const js = (code) => wc.executeJavaScript(code, true);
  const shot = async (name) => {
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    log('screenshot', name);
  };
  const waitReady = async () => {
    for (let i = 0; i < 120; i++) {
      try {
        const ok = await js('!!document.querySelector("#main-nav .nav-item") && !!window.__test');
        if (ok) return true;
      } catch (e) {}
      await sleep(250);
    }
    return false;
  };

  mainWin.show();
  mainWin.focus();
  const ready = await waitReady();
  if (process.argv.includes('--timer-test')) {
    await sleep(1000);
    const withNotes = repo.getAll('lessons').find((l) => (l.content || '').trim());
    if (withNotes) { await js(`window.__test.go({name:'lesson', id:'${withNotes.id}'})`); await sleep(900); }
    log('timer mounted', await js(`!!document.getElementById('study-timer')`));
    await shot('tm-00-idle');
    await js(`document.getElementById('st-play').click()`);
    await sleep(3000);
    log('running', await js(`JSON.stringify({elapsed:document.getElementById('st-elapsed').innerText, cls:document.getElementById('study-timer').className, finishHidden:document.getElementById('st-finish').hidden, label:document.getElementById('st-label').innerText})`));
    await shot('tm-01-running');
    await js(`document.getElementById('st-target-btn').click()`);
    await sleep(500);
    await js(`(function(){const i=document.getElementById('tg-min'); if(i) i.value='15'; const b=[...document.querySelectorAll('.modal .btn')]; const s=b.find(x=>/Save|حفظ/.test(x.innerText)); if(s) s.click(); return true;})()`);
    await sleep(700);
    log('target', await js(`JSON.stringify({chip:document.getElementById('st-target-btn').innerText, remain:document.getElementById('st-remain').innerText})`));
    await shot('tm-02-target');
    await js(`document.getElementById('st-play').click()`);
    await sleep(800);
    const paused = await js(`document.getElementById('st-elapsed').innerText`);
    await sleep(1600);
    const stillPaused = await js(`document.getElementById('st-elapsed').innerText`);
    log('paused holds', JSON.stringify({ paused, stillPaused, same: paused === stillPaused }));
    await js(`document.getElementById('st-play').click()`);
    await sleep(2200);
    await js(`document.getElementById('st-finish').click()`);
    await sleep(800);
    log('finish dialog', await js(`!!document.querySelector('.modal')`));
    await shot('tm-03-finish');
    await js(`(function(){const i=document.getElementById('f_label'); if(i) i.value='درس تجريبي'; const b=[...document.querySelectorAll('.modal .btn')]; const s=b.find(x=>/Save|حفظ/.test(x.innerText)); if(s) s.click(); return true;})()`);
    await sleep(1400);
    const sum = repo.studySummary();
    log('summary', JSON.stringify({ count: sum.sessionCount, today: sum.todaySeconds, total: sum.totalSeconds, stages: sum.stages.map((x) => [x.label, x.seconds]) }));
    log('idle again', await js(`JSON.stringify({elapsed:document.getElementById('st-elapsed').innerText, finishHidden:document.getElementById('st-finish').hidden})`));
    await js(`window.__test.go({name:'study'})`);
    await sleep(1000);
    await shot('tm-04-log');
    log('log rows', await js(`document.querySelectorAll('#sl-recent .sl-row').length`));
    log('timer test done');
    await sleep(200);
    env.app.exit(0);
    return;
  }
  if (process.argv.includes('--manual-test')) {
    await sleep(1000);
    await js(`window.__test.go({name:'study'})`);
    await sleep(1200);
    log('add button', await js(`!!document.getElementById('sl-add')`));
    await js(`document.getElementById('sl-add').click()`);
    await sleep(700);
    log('form open', await js(`!!document.querySelector('.modal #as-stage')`));
    log('stage options', await js(`document.querySelectorAll('#as-stage-list option').length`));
    // Fill it the way he would: pick a real lesson, a past day, two and a half hours.
    const past = (() => { const d = new Date(); d.setDate(d.getDate() - 5); const p2 = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); })();
    await js(`(function(){
      const st=document.getElementById('as-stage');
      const opts=[...document.querySelectorAll('#as-stage-list option')].map(o=>o.value).filter(v=>v && v.trim());
      st.value=opts[opts.length-1] || 'مراجعة قديمة'; st.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('as-date').value='${past}';
      document.getElementById('as-hours').value='2';
      document.getElementById('as-minutes').value='30';
      return st.value;
    })()`);
    log('form filled', await js(`JSON.stringify({stage:document.getElementById('as-stage').value, day:document.getElementById('as-date').value, h:document.getElementById('as-hours').value, m:document.getElementById('as-minutes').value, hint:document.getElementById('as-stage-hint').innerText})`));
    await shot('mn-00-form');
    await js(`(function(){const b=[...document.querySelectorAll('.modal .btn')]; const s=b.find(x=>/Save|حفظ/.test(x.innerText)); if(s) s.click(); return true;})()`);
    await sleep(1600);
    const sum = repo.studySummary();
    log('after manual', JSON.stringify({ count: sum.sessionCount, total: sum.totalSeconds, today: sum.todaySeconds, week: sum.weekSeconds, days: sum.days.map((d) => [d.day, d.seconds]), stages: sum.stages.map((x) => [x.label, x.seconds]), manualRows: sum.recent.filter((r) => r.manual).length }));
    await shot('mn-01-log');
    log('log rows', await js(`document.querySelectorAll('#sl-recent .sl-row').length`));
    log('manual badge', await js(`document.querySelectorAll('#sl-recent .chip.manual').length`));
    // Delete it again the same way as any other session.
    await js(`document.querySelector('#sl-recent [data-del]').click()`);
    await sleep(700);
    await js(`(function(){const b=[...document.querySelectorAll('.modal .btn')]; const s=b.find(x=>/Delete|حذف/.test(x.innerText)); if(s) s.click(); return true;})()`);
    await sleep(1400);
    log('after delete', JSON.stringify({ count: repo.studySummary().sessionCount, total: repo.studySummary().totalSeconds }));
    log('manual test done');
    await sleep(200);
    env.app.exit(0);
    return;
  }
  if (process.argv.includes('--status-test')) {
    await sleep(900);
    const lessonId = (repo.getAll('lessons')[0] || {}).id;
    const probe = async (tag) => {
      const r = await js(`(function(){const nav=document.querySelector('#main-nav .nav-item');const rp=document.querySelector('#right');const b=[...document.querySelectorAll('[data-status]')];return JSON.stringify({lang:(window.__test.getLang&&window.__test.getLang()),dir:document.documentElement.dir,htmlLang:document.documentElement.lang,nav:nav?nav.innerText.trim():'',rpTitle:rp?(rp.innerText.substring(0,60)||'').trim():'',statusBtns:b.length?b.map(x=>x.innerText.trim()):[],bodyAr:/[\u0600-\u06FF]/.test(document.body.innerText),tab:(document.querySelector('.tab')||{}).innerText});})()`);
      log(tag, r);
      return r;
    };
    await js(`window.__test.go({name:'lesson', id:'${lessonId}'})`);
    await sleep(900);
    await probe('before-ar');
    const clicked = await js(`(function(){const b=document.querySelectorAll('[data-status]'); if(!b.length) return 'no-buttons'; b[1].click(); return b[1].innerText.trim();})()`);
    log('clicked', clicked);
    await sleep(1000);
    await probe('after-ar');
    await shot('st-01-after-status-ar');
    const toastTxt = await js(`(function(){const el=document.querySelector('.toast span'); return el?el.innerText.trim():'no-toast';})()`);
    log('toast', toastTxt);
    await js(`(function(){const b=document.querySelectorAll('[data-status]'); if(b.length>2) b[2].click();})()`);
    await sleep(1000);
    await probe('after-ar-2');
    await js(`(function(){const b=document.querySelectorAll('[data-und]'); if(b.length>2) b[2].click();})()`);
    await sleep(900);
    await probe('after-understanding');
    await js(`(function(){const el=document.getElementById('rp-tags'); if(!el) return 'no-tags'; el.value='وسم-تجربة'; el.dispatchEvent(new Event('change')); return 'tags';})()`);
    await sleep(900);
    await probe('after-tags');
    await js(`window.__test.setLang('en'); window.__test.applyLocale(); window.__test.go({name:'lesson', id:'${lessonId}'})`);
    await sleep(900);
    await probe('before-en');
    await js(`(function(){const b=document.querySelectorAll('[data-status]'); if(b.length>3) b[3].click();})()`);
    await sleep(1000);
    await probe('after-en');
    await shot('st-02-after-status-en');
    await js(`window.__test.setLang('ar'); window.__test.applyLocale(); window.__test.go({name:'lesson', id:'${lessonId}'})`);
    await sleep(900);
    await probe('back-to-ar');
    await shot('st-03-back-to-ar');
    log('status test done');
    await sleep(200);
    env.app.exit(0);
    return;
  }
  if (process.argv.includes('--demo-shot')) {
    mainWin.setContentSize(1280, 920);
    await sleep(700);
    const zoomArg = (process.argv.find((a) => a.startsWith('--zoom=')) || '').split('=')[1];
    if (zoomArg) wc.setZoomFactor(Number(zoomArg));
    const demo = require('./demo').seed(repo);
    await js('window.__test.refreshAll()');
    await sleep(800);
    await js(`window.__test.go({name:'library', id:'${demo.libraryId}'})`);
    await sleep(1000);
    const lessons = repo.getAll('lessons').filter((l) => l.library_id === demo.libraryId);
    const topics = repo.getAll('topics').filter((t) => t.library_id === demo.libraryId);
    const cats = repo.getAll('categories').filter((c) => c.library_id === demo.libraryId);
    const byStatus = {};
    for (const l of lessons) byStatus[l.status] = (byStatus[l.status] || 0) + 1;
    log('demo counts', JSON.stringify({ categories: cats.length, topics: topics.length, lessons: lessons.length, byStatus }));
    // nothing but the demo library in this throwaway profile
    for (const l of repo.getAll('libraries')) if (l.id !== demo.libraryId) repo.deleteLibrary(l.id);
    await js('window.__test.refreshAll()');
    await sleep(600);
    let clicked = await js(`(function(){const b=document.getElementById('collapse-sidebar'); if(!b) return 'no-button'; b.click(); return 'clicked';})()`);
    await sleep(700);
    const stillOpen = await js(`Math.round(document.getElementById('main').getBoundingClientRect().width) < window.innerWidth - 100`);
    if (stillOpen) {
      clicked = await js(`(function(){const b=document.getElementById('collapse-sidebar'); if(!b) return 'no-button'; b.click(); return 'clicked-again';})()`);
      await sleep(700);
    }
    await js(`window.__test.applyLocale && window.__test.applyLocale()`);
    await sleep(400);
    const tabs = await js(`JSON.stringify([...document.querySelectorAll('.tab')].map((t) => t.innerText.replace(/\s+/g, ' ').trim()))`);
    log('tabs', tabs);
    await shot('demo-library');
    const m = await js(`(function(){const v=document.getElementById('view');const el=document.getElementById('main');return JSON.stringify({main:Math.round(el.getBoundingClientRect().width),view:Math.round(v.getBoundingClientRect().width),sidebar:!!document.querySelector('.sidebar'),collapse:${JSON.stringify(clicked)},overflow:document.body.scrollWidth>window.innerWidth+1});})()`);
    log('demo layout', m);
    await sleep(200);
    env.app.exit(0);
    return;
  }
  if (process.argv.includes('--collapse-test')) {
    const info = async (tag) => {
      const m = await js(`(function(){const el=document.getElementById('main');const v=document.getElementById('view');return {main:Math.round(el.getBoundingClientRect().width), view:Math.round(v.getBoundingClientRect().width), sidebar:!!document.querySelector('.sidebar'), collapsed:document.getElementById('app').className, toggle:!!document.querySelector('#topbar-persist .icon-btn')};})()`);
      log(tag, JSON.stringify(m));
      return m;
    };
    await sleep(900);
    await info('initial-ar');
    await shot('c-ar-0-initial');
    await js(`document.getElementById('collapse-sidebar').click()`);
    await sleep(500);
    await info('collapsed-ar');
    await shot('c-ar-1-collapsed');
    await js(`document.querySelectorAll('#topbar-persist .icon-btn')[0].click()`);
    await sleep(500);
    await info('restored-ar');
    await shot('c-ar-2-restored');
    await js(`window.__test.setLang('en'); window.__test.applyLocale(); window.__test.go({name:'dashboard'})`);
    await sleep(700);
    await info('initial-en');
    await js(`document.getElementById('collapse-sidebar').click()`);
    await sleep(500);
    await info('collapsed-en');
    await shot('c-en-1-collapsed');
    await js(`document.querySelectorAll('#topbar-persist .icon-btn')[0].click()`);
    await sleep(400);
    await info('restored-en');
    await shot('c-en-2-restored');
    // persistence: store collapsed, reload the window, check the app is usable
    await js(`document.getElementById('collapse-sidebar').click()`);
    await sleep(400);
    wc.reload();
    await sleep(600);
    await waitReady();
    await sleep(900);
    const after = await info('after-reload-collapsed');
    await shot('c-ar-3-reload-collapsed');
    log('after reload main width > 400:', after.main > 400);
    await sleep(200);
    env.app.exit(0);
    return;
  }
      if (process.argv.includes('--shots-only')) {
    await sleep(900);
    await shot('ar-01-dashboard');
    await js(`window.__test.go({name:'guide'})`); await sleep(700); await shot('ar-02-guide');
    await js(`window.__test.go({name:'libraries'})`); await sleep(600); await shot('ar-03-libraries');
    await js(`window.__test.go({name:'settings'})`); await sleep(600); await shot('ar-04-settings');
    await js(`window.__test.go({name:'export'})`); await sleep(700); await shot('ar-05-export');
    const first = repo.getAll('lessons')[0];
    if (first) { await js(`window.__test.go({name:'lesson', id:'${first.id}'})`); await sleep(800); await shot('ar-06-lesson'); }
    await js(`document.documentElement.setAttribute('data-theme','light')`); await sleep(300); await shot('ar-07-light');
    log('shots done');
    await sleep(200);
    env.app.exit(0);
    return;
  }
  log('renderer ready:', ready);
  await sleep(700);
  await shot('01-dashboard-first-run');

  // fresh database for a deterministic run
  const existing = repo.getAll('libraries').length;
  log('existing libraries:', existing);

  const ids = seed(repo);
  log('seeded library', ids.lib);
  wc.reload();
  await sleep(500);
  await waitReady();
  await sleep(900);
  await shot('02-dashboard');

  // ---- library page
  await js(`window.__test.go({name:'library', id:'${ids.lib}'})`);
  await sleep(800);
  await shot('03-library');

  // ---- lesson page + real paste through the OS clipboard
  await js(`window.__test.go({name:'lesson', id:'${ids.l3}'})`);
  await sleep(900);
  await shot('04-lesson-before-paste');

  let clipboardRoute = 'none';
  try {
    const ok = await js(`(async () => {
      try {
        const html = ${JSON.stringify(CHATGPT_HTML)};
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob(['In C#, a delegate is a type that represents references to methods...'], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        return 'navigator.clipboard';
      } catch (e) { return 'ERR ' + e.message; }
    })()`);
    clipboardRoute = ok;
    log('clipboard write route:', ok);
  } catch (e) { log('clipboard write error:', e.message); }
  const focused = await js(`(function(){ const el=document.querySelector('#main-editor'); if(!el) return false; el.focus(); const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r); return document.activeElement===el || el.contains(document.activeElement); })()`);
  log('editor focused:', focused);
  wc.paste();
  await sleep(900);
  const pasteInfo = await js(`(function(){
    const el = document.querySelector('#main-editor');
    return {
      h2: el.querySelectorAll('h2').length,
      h3: el.querySelectorAll('h3').length,
      tables: el.querySelectorAll('table').length,
      rows: el.querySelectorAll('tr').length,
      pre: el.querySelectorAll('pre').length,
      codeText: (el.querySelector('pre code')||{}).textContent || '',
      li: el.querySelectorAll('li').length,
      strong: el.querySelectorAll('strong').length,
      links: el.querySelectorAll('a').length,
      rtl: el.querySelectorAll('[dir="rtl"]').length,
      copyButtons: el.querySelectorAll('button').length,
      hasHljsSpans: el.querySelectorAll('pre code span').length,
      codeLines: ((el.querySelectorAll('pre code')[1]||{}).textContent||'').split(String.fromCharCode(10)).length,
      codeSample: ((el.querySelectorAll('pre code')[1]||{}).textContent||'').slice(0,120),
      text: el.innerText.slice(0, 160)
    };
  })()`);
  log('paste result:', JSON.stringify(pasteInfo));
  await sleep(1600);
  const savedLesson = repo.getLesson(ids.l3);
  log('saved content length:', (savedLesson.content || '').length, 'contains table:', (savedLesson.content || '').includes('<table'), 'contains arabic:', /[\u0600-\u06FF]/.test(savedLesson.content || ''));
  await shot('05-lesson-after-paste');

  // scroll to the table so the screenshot shows it
  await js(`(function(){ const t=document.querySelector('#main-editor table'); if(t) t.scrollIntoView({block:'center'}); })()`);
  await sleep(400);
  await shot('06-lesson-pasted-table');

  // ---- sections editor
  await js(`(function(){ const secs=document.querySelectorAll('#sections > div'); if(secs[0]) secs[0].querySelector('.sec-heading').click(); })()`);
  await sleep(500);
  await shot('07-lesson-sections');

  // ---- snippets, revision, analytics, settings, search, capture
  await js(`window.__test.go({name:'snippets'})`);
  await sleep(700);
  await shot('08-snippets');

  await js(`window.__test.go({name:'revision'})`);
  await sleep(700);
  await shot('09-revision');

  await js(`window.__test.go({name:'analytics'})`);
  await sleep(700);
  await shot('10-analytics');

  await js(`window.__test.go({name:'export'})`);
  await sleep(900);
  await shot('11-export-center');

  await js(`window.__test.go({name:'all-topics'})`);
  await sleep(600);
  await shot('12-all-topics');

  await js(`window.__test.openPalette('delegate')`);
  await sleep(900);
  await shot('13-search-palette');
  await js(`window.ui.closeModal()`);

  await js(`window.__test.go({name:'capture'})`);
  await sleep(600);
  await shot('14-quick-capture');

  await js(`window.__test.go({name:'settings'})`);
  await sleep(700);
  await shot('15-settings');

  await js(`document.documentElement.setAttribute('data-theme','light'); document.getElementById('hljs-theme').href='vendor/hljs-light.css';`);
  await js(`window.__test.go({name:'lesson', id:'${ids.l1}'})`);
  await sleep(900);
  await shot('16-light-theme-lesson');
  await js(`document.documentElement.setAttribute('data-theme','dark'); document.getElementById('hljs-theme').href='vendor/hljs-dark.css';`);

  // ---- exports
  const exports = {};
  for (const [name, tpl, scope] of [
    ['study-book', 'book', { type: 'library', id: ids.lib }],
    ['standard-notes', 'standard', { type: 'library', id: ids.lib }],
    ['compact-notes', 'compact', { type: 'library', id: ids.lib }],
    ['interview-guide', 'interview', { type: 'library', id: ids.lib }],
    ['arabic-topic', 'book', { type: 'topic', id: (repo.getAll('topics').find((t) => t.name === 'Indexing') || {}).id }],
  ]) {
    const t0 = Date.now();
    try {
      const out = await require('./pdf').buildPdf(env.createPrintWindow, { scope, template: tpl, options: {} });
      const file = path.join(OUT, name + '.pdf');
      fs.writeFileSync(file, out.buffer);
      exports[name] = { pages: out.pageCount, toc: out.toc.slice(0, 6), ms: Date.now() - t0 };
      log('pdf', name, 'pages', out.pageCount, 'in', Date.now() - t0, 'ms');
    } catch (e) {
      exports[name] = { error: e.message };
      log('pdf FAILED', name, e.message, e.stack);
    }
  }

  // markdown / html / docx
  try {
    const md = formats.buildMarkdown({ scope: { type: 'library', id: ids.lib }, template: 'standard' });
    fs.writeFileSync(path.join(OUT, 'export.md'), md);
    log('markdown bytes', md.length, 'has headings', /^## /m.test(md), 'has code fence', md.includes('```'));
  } catch (e) { log('markdown FAILED', e.message); }
  try {
    const html = formats.buildHtmlFile({ scope: { type: 'library', id: ids.lib }, template: 'standard', options: {} });
    fs.writeFileSync(path.join(OUT, 'export.html'), html);
    log('html bytes', html.length);
  } catch (e) { log('html FAILED', e.message); }
  try {
    const docx = await formats.buildDocx({ scope: { type: 'library', id: ids.lib }, template: 'standard' });
    fs.writeFileSync(path.join(OUT, 'export.docx'), docx);
    log('docx bytes', docx.length);
  } catch (e) { log('docx FAILED', e.message, e.stack); }

  // backup
  try {
    const backup = require('./backup');
    const zip = await backup.createZip();
    fs.writeFileSync(path.join(OUT, 'backup.zip'), zip);
    log('backup zip bytes', zip.length);
  } catch (e) { log('backup FAILED', e.message); }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ report, exports, pasteInfo }, null, 2));
  log('DONE');
  await sleep(300);
  env.app.exit(0);
}

module.exports = { run };

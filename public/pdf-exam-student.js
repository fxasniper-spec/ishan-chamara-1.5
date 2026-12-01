/* =====================================================================
   CLASSPRO - PDF MCQ EXAM | STUDENT SIDE (STAGE 2)
   Requires pdf-exam-stage1.sql + pdf-exam-stage2.sql and pdf-exam-admin.js.
   ===================================================================== */
(function () {
  'use strict';
  var sb = function () { return window.__classproSb; };
  var S = { exams: [], loading: false, attempt: null, exam: null, answers: {}, flagged: {}, currentQ: 1, page: 1, pdf: null,
    pdfUrl: '', busy: false, seconds: 0, timer: null, review: null, result: null, message: '' };
  var LETTERS = 'ABCDEF';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var getState = function () { return window.__classproGetState ? window.__classproGetState() : (typeof state !== 'undefined' ? state : null); };
  var isStudent = function () { var st = getState(); return !!(st && st.currentUser && st.currentUser.role === 'student'); };
  var card = 'bg-white rounded-2xl border border-slate-200 shadow-sm';
  var blue = 'bg-blue-600 hover:bg-blue-700 text-white';

  function toast(msg, type) {
    if (typeof window.showToast === 'function') showToast(msg, type || 'info');
  }
  function fmtTime(n) { n = Math.max(0, n | 0); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }
  function stopTimer() { if (S.timer) clearInterval(S.timer); S.timer = null; }
  function startTimer() {
    stopTimer();
    var started = new Date(S.attempt.started_at).getTime();
    var limit = Number(S.exam.duration_min) * 60;
    function tick() {
      S.seconds = Math.max(0, limit - Math.floor((Date.now() - started) / 1000));
      var el = $('pdfx-clock');
      if (el) el.textContent = fmtTime(S.seconds);
      if (S.seconds <= 0) { stopTimer(); submit(true); }
    }
    tick(); S.timer = setInterval(tick, 1000);
  }
  async function loadExams() {
    S.loading = true;
    S.message = '';
    render();
    try {
      var r = await sb().from('pdf_exams').select('id,title,subject,grade,duration_min,question_count,marks_per_question,negative_marks,option_count,exam_code,starts_at,ends_at,is_published,review_mode').eq('is_published', true).order('created_at', { ascending: false });
      if (r.error) { S.message = r.error.message; S.exams = []; }
      else S.exams = r.data || [];
    } catch (err) {
      S.message = (err && err.message) || String(err);
      S.exams = [];
    } finally {
      S.loading = false;
    }
    render();
  }
  function page() {
    if (S.attempt && !S.result) return examPage();
    if (S.result) return resultPage();
    return listPage();
  }
  function listPage() {
    if (S.loading) {
      return '<div class="space-y-5"><div><h1 class="text-2xl font-extrabold text-slate-900">PDF MCQ Exams</h1><p class="text-sm text-slate-500 mt-1">Published question papers assigned to your exam year.</p></div>' +
        '<div class="' + card + ' p-10 text-center text-slate-400">Loading…</div></div>';
    }
    var cards = S.exams.map(function (e) {
      var now = Date.now(), upcoming = e.starts_at && now < new Date(e.starts_at).getTime();
      var closed = e.ends_at && now > new Date(e.ends_at).getTime();
      var status = upcoming ? 'Not started' : closed ? 'Closed' : 'Available';
      var disabled = upcoming || closed;
      return '<article class="' + card + ' p-5 flex flex-col gap-4">' +
        '<div class="flex items-start justify-between gap-3"><div><h2 class="font-extrabold text-slate-900 text-lg">' + esc(e.title) + '</h2><p class="text-sm text-slate-500 mt-1">' + esc([e.subject, e.grade].filter(Boolean).join(' · ')) + '</p></div>' +
        '<span class="text-xs font-bold px-3 py-1 rounded-full ' + (disabled ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700') + '">' + status + '</span></div>' +
        '<div class="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center"><div><b class="block text-slate-900">' + e.duration_min + '</b><small class="text-slate-500">Minutes</small></div><div><b class="block text-slate-900">' + e.question_count + '</b><small class="text-slate-500">Questions</small></div><div><b class="block text-slate-900">' + (Number(e.question_count) * Number(e.marks_per_question)) + '</b><small class="text-slate-500">Total marks</small></div></div>' +
        '<button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="pdfxStudent.start(\'' + e.id + '\')" class="w-full rounded-xl px-4 py-3 text-sm font-bold ' + (disabled ? 'bg-slate-200 text-slate-500' : blue) + '">' + (disabled ? status : 'Start / Continue Exam') + '</button></article>';
    }).join('');
    return '<div class="space-y-5"><div><h1 class="text-2xl font-extrabold text-slate-900">PDF MCQ Exams</h1><p class="text-sm text-slate-500 mt-1">Published question papers assigned to your exam year.</p></div>' +
      (S.message ? '<div class="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 p-4 text-sm">' + esc(S.message) + '</div>' : '') +
      (cards ? '<div class="grid gap-4 md:grid-cols-2">' + cards + '</div>' : '<div class="' + card + ' p-10 text-center text-slate-500">No published PDF exams are available right now.</div>') + '</div>';
  }
  async function start(id) {
    if (S.busy) return; S.busy = true;
    try {
      var r = await sb().rpc('pdfx_start_exam', { p_exam: id });
      if (r.error) throw r.error;
      var data = r.data;
      if (data.submitted_at) {
        S.attempt = { id: data.attempt_id, started_at: data.started_at };
        S.exam = data.exam; S.answers = data.answers || {}; S.flagged = data.flagged || {};
        S.result = { score: data.score, correct_count: data.correct_count, wrong_count: data.wrong_count,
          skipped_count: data.skipped_count, percentage: data.percentage, auto_submitted: data.auto_submitted };
        await getReview(); render(); return;
      }
      S.attempt = { id: data.attempt_id, started_at: data.started_at };
      S.exam = data.exam; S.answers = data.answers || {}; S.flagged = data.flagged || {};
      var signed = await sb().storage.from('exam-pdfs').createSignedUrl(S.exam.pdf_path, 3600);
      if (signed.error) throw signed.error;
      S.pdfUrl = signed.data.signedUrl;
      S.result = null; S.review = null; S.page = 1; S.currentQ = 1;
      render(); await loadPdf(); startTimer();
    } catch (e) { toast(e.message || String(e), 'error'); }
    finally { S.busy = false; }
  }
  async function loadPdf() {
    try {
      if (!window.pdfjsLib) {
        await new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
          s.onload = resolve; s.onerror = reject; document.head.appendChild(s);
        });
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      S.pdf = await window.pdfjsLib.getDocument(S.pdfUrl).promise;
      var label = $('pdfx-pages'); if (label) label.textContent = '1 / ' + S.pdf.numPages;
      await renderPdfPage();
    } catch (e) {
      var host = $('pdfx-paper');
      if (host) host.innerHTML = '<div class="p-8 text-center text-rose-600 text-sm">PDF could not be displayed. ' + esc(e.message || e) + '</div>';
    }
  }
  async function renderPdfPage() {
    if (!S.pdf) return;
    var p = await S.pdf.getPage(S.page), scale = 1.25;
    var viewport = p.getViewport({ scale: scale });
    var canvas = $('pdfx-canvas'); if (!canvas) return;
    var ctx = canvas.getContext('2d');
    canvas.width = viewport.width; canvas.height = viewport.height;
    canvas.style.width = '100%'; canvas.style.height = 'auto';
    await p.render({ canvasContext: ctx, viewport: viewport }).promise;
    var label = $('pdfx-pages'); if (label) label.textContent = S.page + ' / ' + S.pdf.numPages;
  }
  function changePage(n) {
    if (!S.pdf) return;
    S.page = Math.min(S.pdf.numPages, Math.max(1, n)); renderPdfPage();
  }
  function navHtml() {
    if (!S.exam) return '';
    var q = Number(S.currentQ || 1), nums = '';
    for (var i = 1; i <= S.exam.question_count; i++) {
      var c = S.answers[String(i)] ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600';
      if (S.flagged[String(i)]) c = 'ring-2 ring-amber-400 ' + c;
      if (i === q) c = 'outline outline-2 outline-slate-900 ' + c;
      nums += '<button type="button" onclick="pdfxStudent.goQ(' + i + ')" class="w-9 h-9 rounded-lg text-xs font-bold ' + c + '">' + i + '</button>';
    }
    return nums;
  }
  function refreshNav() {
    var grid = $('pdfx-nav-grid');
    if (grid) grid.innerHTML = navHtml();
    var countEl = $('pdfx-answered-count');
    if (countEl && S.exam) countEl.textContent = Object.keys(S.answers).length + ' / ' + S.exam.question_count + ' answered';
  }
  function answer(q, choice) {
    if (S.busy || S.result) return;
    S.answers[String(q)] = choice; renderAnswerBar(); refreshNav();
    sb().rpc('pdfx_save_answer', { p_attempt: S.attempt.id, p_q_no: q, p_choice: choice })
      .then(function (r) { if (r.error) toast(r.error.message, 'error'); });
  }
  function flag(q) {
    var next = !S.flagged[String(q)]; S.flagged[String(q)] = next; renderAnswerBar(); refreshNav();
    sb().rpc('pdfx_toggle_flag', { p_attempt: S.attempt.id, p_q_no: q, p_flag: next })
      .then(function (r) { if (r.error) toast(r.error.message, 'error'); });
  }
  function renderAnswerBar() {
    var host = $('pdfx-answerbar'); if (!host) return;
    var q = Number(S.currentQ || host.getAttribute('data-q') || 1);
    host.setAttribute('data-q', String(q));
    var chosen = Number(S.answers[String(q)] || 0);
    var opts = '';
    for (var i = 1; i <= Number(S.exam.option_count); i++) opts += '<button type="button" onclick="pdfxStudent.answer(' + q + ',' + i + ')" class="w-10 h-10 rounded-xl border-2 text-sm font-extrabold ' + (chosen === i ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-200 text-slate-700') + '">' + LETTERS[i - 1] + '</button>';
    host.innerHTML = '<div class="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3"><div><div class="text-xs font-bold uppercase text-slate-500">Question ' + q + ' of ' + S.exam.question_count + '</div><div class="text-[11px] text-slate-500 mt-1">' + (chosen ? 'Answer saved: ' + LETTERS[chosen - 1] : 'Choose your answer') + '</div></div><div class="flex gap-2">' + opts + '</div>' +
      '<button type="button" onclick="pdfxStudent.flag(' + q + ')" class="rounded-xl border px-3 py-2 text-xs font-bold ' + (S.flagged[String(q)] ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-600') + '">⚑ Review</button></div>';
  }
  function examPage() {
    var q = Number(S.currentQ || 1), answered = Object.keys(S.answers).length;
    return '<div class="space-y-4 pb-32"><div class="' + card + ' p-4 flex flex-wrap items-center justify-between gap-3"><div><h1 class="font-extrabold text-slate-900">' + esc(S.exam.title) + '</h1><p class="text-xs text-slate-500 mt-1">' + esc(S.exam.subject || '') + ' · ' + S.exam.question_count + ' questions</p></div><div class="text-right"><div class="text-[10px] uppercase font-bold text-slate-500">Time remaining</div><div id="pdfx-clock" class="text-2xl font-extrabold text-blue-700 tabular-nums">--:--</div></div></div>' +
      '<div class="' + card + ' p-3 sm:p-4"><div class="flex items-center justify-between gap-2 mb-3"><div class="font-bold text-sm text-slate-700">Question paper</div><div class="flex items-center gap-2"><button type="button" onclick="pdfxStudent.changePage(' + (S.page - 1) + ')" class="border rounded-lg px-3 py-1.5 text-xs font-bold">Prev</button><span id="pdfx-pages" class="text-xs text-slate-500">Loading PDF…</span><button type="button" onclick="pdfxStudent.changePage(' + (S.page + 1) + ')" class="border rounded-lg px-3 py-1.5 text-xs font-bold">Next</button></div></div><div id="pdfx-paper" class="bg-slate-100 rounded-xl p-2 overflow-auto"><canvas id="pdfx-canvas" class="mx-auto bg-white shadow-sm"></canvas></div></div>' +
      '<div class="' + card + ' p-4"><div class="flex items-center justify-between mb-3"><h2 class="font-extrabold text-slate-900">Question navigator</h2><span id="pdfx-answered-count" class="text-xs text-slate-500">' + answered + ' / ' + S.exam.question_count + ' answered</span></div><div id="pdfx-nav-grid" class="grid grid-cols-5 sm:grid-cols-10 gap-2">' + navHtml() + '</div></div>' +
      '<div id="pdfx-answerbar" data-q="' + q + '" class="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 shadow-lg px-3 sm:px-6 py-3"><div class="max-w-6xl mx-auto"></div></div>' +
      '<div class="flex justify-end"><button type="button" onclick="pdfxStudent.submit(false)" class="rounded-xl px-6 py-3 font-bold text-sm ' + blue + '">Submit Exam</button></div></div>';
  }
  function goQ(q) { S.currentQ = q; renderAnswerBar(); refreshNav(); }
  async function performSubmit(auto) {
    if (S.busy || !S.attempt) return;
    S.busy = true;
    try {
      var r = await sb().rpc('pdfx_submit_exam', { p_attempt: S.attempt.id, p_auto: !!auto });
      if (r.error) throw r.error;
      S.result = r.data; stopTimer(); await getReview(); render();
    } catch (e) { toast(e.message || String(e), 'error'); }
    finally { S.busy = false; }
  }
  function submit(auto) {
    if (S.busy || !S.attempt) return;
    if (!auto && Object.keys(S.answers).length < Number(S.exam.question_count)) {
      toast('Please answer every question before submitting.', 'error'); return;
    }
    if (!auto) {
      if (typeof window.showConfirmDialog === 'function') {
        window.showConfirmDialog({
          title: 'Submit Exam?',
          message: 'Are you sure you want to submit this exam?',
          confirmText: 'Submit Exam',
          onConfirm: function () { performSubmit(false); }
        });
        return;
      }
      if (!confirm('Are you sure you want to submit this exam?')) return;
    }
    performSubmit(!!auto);
  }
  async function getReview() {
    try {
      var r = await sb().rpc('pdfx_get_review', { p_attempt: S.attempt.id });
      if (!r.error) S.review = r.data;
    } catch (_) {}
  }
  function resultPage() {
    var r = S.result || {};
    var review = S.review ? '<div class="' + card + ' p-5"><h2 class="font-extrabold mb-3">Answer review</h2><div class="grid grid-cols-4 sm:grid-cols-8 gap-2">' +
      Object.keys(S.review.correct_answers || {}).sort(function (a,b) { return Number(a)-Number(b); }).map(function (q) {
        var your = S.review.answers[q], correct = S.review.correct_answers[q];
        return '<div class="rounded-xl p-2 text-center ' + (Number(your) === Number(correct) ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700') + '"><div class="text-[10px] font-bold">Q' + q + '</div><b>' + (your ? LETTERS[Number(your)-1] : '—') + ' / ' + LETTERS[Number(correct)-1] + '</b></div>';
      }).join('') + '</div></div>' : '<p class="text-sm text-slate-500">Answer review is not available yet or is disabled for this exam.</p>';
    return '<div class="max-w-3xl mx-auto space-y-5"><div class="' + card + ' p-7 text-center"><div class="text-4xl mb-2">✓</div><h1 class="text-2xl font-extrabold text-slate-900">Exam submitted</h1><p class="text-sm text-slate-500 mt-1">' + (r.auto_submitted ? 'Your time ended and the exam was submitted automatically.' : 'Your answers have been submitted successfully.') + '</p><div class="text-4xl font-extrabold text-blue-700 mt-5">' + esc(r.score) + '</div><div class="text-xs text-slate-500">Score</div><div class="grid grid-cols-3 gap-3 mt-6"><div class="bg-emerald-50 rounded-xl p-3"><b class="text-xl text-emerald-700">' + (r.correct_count || 0) + '</b><div class="text-xs text-slate-500">Correct</div></div><div class="bg-rose-50 rounded-xl p-3"><b class="text-xl text-rose-700">' + (r.wrong_count || 0) + '</b><div class="text-xs text-slate-500">Wrong</div></div><div class="bg-slate-100 rounded-xl p-3"><b class="text-xl text-slate-700">' + (r.skipped_count || 0) + '</b><div class="text-xs text-slate-500">Skipped</div></div></div><div class="text-sm font-bold mt-4">' + esc(r.percentage) + '%</div></div>' + review + '<button type="button" onclick="pdfxStudent.back()" class="rounded-xl px-5 py-3 font-bold text-sm ' + blue + '">Back to exams</button></div>';
  }
  function render() {
    var root = $('app'), st = getState();
    if (!root || !isStudent() || !st || st.activeRoute !== 'pdf-exams') return;
    root.innerHTML = renderAppShell(page());
    if (window.lucide) lucide.createIcons();
    if (S.attempt && !S.result) renderAnswerBar();
  }
  function back() {
    stopTimer(); S.attempt = null; S.exam = null; S.result = null; S.review = null; S.pdf = null; S.pdfUrl = '';
    var st = getState();
    if (st) st.activeRoute = 'pdf-exams';
    loadExams();
  }

  var oldGetNav = window.getNavItems;
  window.getNavItems = function () {
    var items = oldGetNav ? oldGetNav() : [];
    if (isStudent() && !items.some(function (x) { return x.id === 'pdf-exams'; }))
      items.push({ id: 'pdf-exams', label: 'PDF MCQ Exams', icon: 'clipboard-check' });
    return items;
  };
  var oldNavigate = window.navigate;
  window.navigate = function (route) {
    if (isStudent() && route === 'pdf-exams') {
      var st = getState();
      st.activeRoute = route;
      st.mobileSidebarOpen = false;
      stopTimer(); S.attempt = null; S.result = null; S.exam = null;
      loadExams();
      return;
    }
    return oldNavigate.apply(this, arguments);
  };
  var oldRender = window.render;
  window.render = function () {
    var st = getState();
    if (isStudent() && st && st.activeRoute === 'pdf-exams') { render(); return; }
    return oldRender.apply(this, arguments);
  };

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && S.attempt && !S.result) {
      sb().rpc('pdfx_record_tab_switch', { p_attempt: S.attempt.id }).then(function (r) {
        if (r.error) return;
        toast('Please stay on the exam page. Tab switch recorded.', 'warning');
      });
    }
  });

  window.pdfxStudent = { start: start, answer: answer, flag: flag, goQ: goQ, changePage: changePage, submit: submit, back: back };
})();

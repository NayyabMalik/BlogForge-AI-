/**
 * BlogForge AI v2 — app.js
 * 6-node pipeline: Router → Research → Planner → Workers → Merge → Finalise
 * Author: Nayyab Malik
 */

// ── State ──────────────────────────────────────────────────────────────────
const state = {
  running:     false,
  rawMarkdown: '',
  plan:        null,
  evidence:    [],
  startTime:   0,
};

// ── Init ───────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('topicInput').value =
    'The evolution of agentic AI from 2024 to 2026';
});

// ── UI helpers ─────────────────────────────────────────────────────────────
function ts() {
  return new Date().toTimeString().slice(0, 8);
}

function log(msg, type = '') {
  document.getElementById('terminal').classList.add('visible');
  const body = document.getElementById('terminalBody');
  const line = document.createElement('div');
  line.className = 'log-line';
  line.innerHTML = `<span class="log-ts">[${ts()}]</span><span class="log-msg ${type}">${msg}</span>`;
  body.appendChild(line);
  body.scrollTop = body.scrollHeight;
}

function setNode(id, status) {
  const el = document.getElementById('node-' + id);
  if (el) el.className = 'pipe-dot ' + status;
}

function activateConnector(n) {
  const el = document.getElementById('conn-' + n);
  if (el) el.classList.add('active');
}

function setProgress(pct, label = '') {
  document.getElementById('progressBar').style.width = pct + '%';
  if (label) document.getElementById('progressLabel').textContent = label;
}

function setPipelineStatus(txt, cls = '') {
  const el = document.getElementById('pipelineStatus');
  el.textContent = txt;
  el.className   = 'pipeline-status-badge ' + cls;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Reset ──────────────────────────────────────────────────────────────────
function resetUI() {
  ['resultSection', 'planDisplay', 'evidenceSection'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('visible');
  });
  document.getElementById('terminal').classList.remove('visible');
  document.getElementById('terminalBody').innerHTML = '';
  document.getElementById('workerDots').style.display = 'none';
  document.getElementById('progressWrap').classList.add('visible');

  const nodes = ['router', 'research', 'orchestrator', 'workers', 'merge', 'finalise'];
  nodes.forEach(n => setNode(n, 'waiting'));
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById('conn-' + i);
    if (el) el.classList.remove('active');
  }
  setProgress(0, 'Starting…');
  setPipelineStatus('running…', 'running');
}

// ── API call ───────────────────────────────────────────────────────────────
async function apiCall(endpoint, body) {
  const res = await fetch(endpoint, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ── Main pipeline ──────────────────────────────────────────────────────────
async function runPipeline() {
  const topic = document.getElementById('topicInput').value.trim();
  if (!topic) {
    const inp = document.getElementById('topicInput');
    inp.style.borderColor = 'var(--danger)';
    inp.focus();
    setTimeout(() => inp.style.borderColor = '', 2000);
    return;
  }
  if (state.running) return;

  state.running   = true;
  state.startTime = Date.now();
  state.evidence  = [];
  state.plan      = null;

  const btn = document.getElementById('generateBtn');
  btn.disabled = true;
  btn.querySelector('.btn-inner').innerHTML = `<div class="spinner"></div><span>Generating…</span>`;

  resetUI();

  const opts = {
    mode_override: document.getElementById('modeSelect').value,
    blog_kind:     document.getElementById('blogKind').value,
  };

  try {
    // ── 1. ROUTER ──────────────────────────────────────────────────────────
    log('Pipeline starting…', 'info');
    log(`Topic: "${topic}"`, '');
    setNode('router', 'running');
    setProgress(5, 'Router: analysing topic…');

    const routerData = await apiCall('/api/router', { topic, ...opts });
    log(`Router → mode=${routerData.mode} | research=${routerData.need_research}`, 'success');
    log(`Reason: ${routerData.reason}`, '');

    setNode('router', 'done');
    activateConnector(1);
    setProgress(15, 'Research: fetching sources…');

    // ── 2. RESEARCH ────────────────────────────────────────────────────────
    let evidence = [];
    setNode('research', 'running');
    await sleep(200);

    if (routerData.need_research && routerData.queries?.length) {
      log(`Research: running ${routerData.queries.length} queries…`, 'info');
      const resData = await apiCall('/api/research', { topic, queries: routerData.queries });
      evidence = resData.evidence || [];
      state.evidence = evidence;
      log(`Research: ${evidence.length} sources collected`, 'success');
      renderEvidence(evidence);
    } else {
      log('Research: closed-book mode — no external search needed', '');
    }

    setNode('research', 'done');
    activateConnector(2);
    setProgress(28, 'Planner: building blog structure…');

    // ── 3. ORCHESTRATOR ────────────────────────────────────────────────────
    log('Planner: generating blog outline…', 'info');
    setNode('orchestrator', 'running');

    const orchData = await apiCall('/api/orchestrate', {
      topic,
      mode:      routerData.mode,
      evidence:  evidence.map(e => ({ title: e.title, url: e.url })),
      blog_kind: opts.blog_kind,
    });
    const plan = orchData.plan;
    state.plan = plan;

    log(`Plan: "${plan.blog_title}"`, 'success');
    log(`${plan.tasks?.length} sections | ${plan.audience} | ${plan.tone}`, '');
    renderPlan(plan);

    setNode('orchestrator', 'done');
    activateConnector(3);
    setProgress(38, `Workers: writing ${plan.tasks.length} sections in parallel…`);

    // ── 4. WORKERS ─────────────────────────────────────────────────────────
    log(`Workers: fanning out to ${plan.tasks.length} parallel agents…`, 'info');
    setNode('workers', 'running');
    setupWorkerDots(plan.tasks);

    const evidenceFmt = evidence.map(e => `- ${e.title} | ${e.url}`).join('\n');

    const sectionPromises = plan.tasks.map(async (task, i) => {
      await sleep(i * 120);
      activateWorker(task.id);
      log(`Worker §${task.id}: "${task.title}"`, 'info');

      const res = await apiCall('/api/write_section', {
        task,
        plan: {
          blog_title: plan.blog_title,
          audience:   plan.audience,
          tone:       plan.tone,
          blog_kind:  plan.blog_kind,
          constraint: plan.constraint,
        },
        mode:     routerData.mode,
        evidence: evidenceFmt,
      });

      completeWorker(task.id);
      const si = document.getElementById(`section-item-${task.id}`);
      if (si) { si.classList.remove('active'); si.classList.add('done'); }
      log(`Worker §${task.id} ✓`, 'success');

      setProgress(
        38 + (i + 1) / plan.tasks.length * 32,
        `Workers: ${i + 1}/${plan.tasks.length} sections done…`
      );
      return { id: task.id, md: res.section_md };
    });

    const sectionResults = await Promise.all(sectionPromises);
    sectionResults.sort((a, b) => a.id - b.id);

    setNode('workers', 'done');
    activateConnector(4);
    setProgress(74, 'Merge: assembling sections…');

    // ── 5. MERGE ───────────────────────────────────────────────────────────
    log('Merge: joining sections into document…', 'info');
    setNode('merge', 'running');

    const mergeData = await apiCall('/api/merge', {
      blog_title:      plan.blog_title,
      section_results: sectionResults,
    });
    const mergedMd = mergeData.merged_md;

    setNode('merge', 'done');
    activateConnector(5);
    setProgress(86, 'Finalise: saving document…');

    // ── 6. FINALISE ────────────────────────────────────────────────────────
    log('Finalise: saving .md file…', 'info');
    setNode('finalise', 'running');

    const finalData = await apiCall('/api/finalise', {
      merged_md:  mergedMd,
      blog_title: plan.blog_title,
    });

    const finalMd     = finalData.final_markdown;
    state.rawMarkdown = finalMd;

    setNode('finalise', 'done');
    setProgress(100, 'Complete!');
    setPipelineStatus('✓ complete', 'done');

    const elapsed = ((Date.now() - state.startTime) / 1000).toFixed(1);
    log(`✓ Done! ${countWords(finalMd)} words · ${plan.tasks.length} sections · ${elapsed}s`, 'success');
    if (finalData.saved_to) log(`Saved → ${finalData.saved_to}`, 'info');

    showResult(finalMd, plan);

  } catch (err) {
    log(`✗ Error: ${err.message}`, 'error');
    setPipelineStatus('✗ error', 'error');
    ['router','research','orchestrator','workers','merge','finalise'].forEach(n => {
      const el = document.getElementById('node-' + n);
      if (el && el.classList.contains('running')) setNode(n, 'error');
    });
    console.error(err);
  } finally {
    state.running = false;
    btn.disabled  = false;
    btn.querySelector('.btn-inner').innerHTML = `<span>✦</span><span>Generate Blog</span>`;
  }
}

// ── Worker dots ────────────────────────────────────────────────────────────
function setupWorkerDots(tasks) {
  const grid = document.getElementById('workerGrid');
  grid.innerHTML = '';
  tasks.forEach(t => {
    const d = document.createElement('div');
    d.className   = 'worker-mini';
    d.id          = `worker-${t.id}`;
    d.textContent = `§${t.id}`;
    grid.appendChild(d);
  });
  document.getElementById('workerDots').style.display = 'block';
}

function activateWorker(id) {
  document.getElementById(`worker-${id}`)?.classList.add('active');
}

function completeWorker(id) {
  const el = document.getElementById(`worker-${id}`);
  if (el) { el.classList.remove('active'); el.classList.add('done'); }
}

// ── Evidence render ────────────────────────────────────────────────────────
function renderEvidence(evidence) {
  if (!evidence.length) return;
  const grid = document.getElementById('evidenceGrid');
  grid.innerHTML = '';
  evidence.forEach(ev => {
    const c = document.createElement('div');
    c.className = 'evidence-card';
    c.innerHTML = `
      <div class="ev-title">${ev.title || 'Untitled'}</div>
      <div class="ev-url">${ev.url || ''}</div>
      <div class="ev-snippet">${(ev.snippet || '').substring(0, 120)}…</div>
      <div class="ev-date">${ev.published_at || ev.source || ''}</div>`;
    grid.appendChild(c);
  });
  document.getElementById('evidenceSection').classList.add('visible');
}

// ── Plan render ────────────────────────────────────────────────────────────
function renderPlan(plan) {
  document.getElementById('planMeta').innerHTML = `
    <div class="meta-chip"><div class="meta-chip-label">Type</div><div class="meta-chip-value">${plan.blog_kind || '—'}</div></div>
    <div class="meta-chip"><div class="meta-chip-label">Audience</div><div class="meta-chip-value">${plan.audience || '—'}</div></div>
    <div class="meta-chip"><div class="meta-chip-label">Tone</div><div class="meta-chip-value">${plan.tone || '—'}</div></div>`;

  const list = document.getElementById('sectionsList');
  list.innerHTML = '';
  (plan.tasks || []).forEach(t => {
    const item = document.createElement('div');
    item.className = 'section-item active';
    item.id = `section-item-${t.id}`;
    const tags = [
      ...(t.tags || []).slice(0, 2).map(tg => `<span class="tag">${tg}</span>`),
      t.require_code      ? `<span class="tag code">💻 code</span>`          : '',
      t.require_citations ? `<span class="tag research">📎 citations</span>` : '',
      t.require_research  ? `<span class="tag research">🔍 research</span>`  : '',
    ].filter(Boolean).join('');
    item.innerHTML = `
      <div class="section-num">${t.id}</div>
      <div class="section-info">
        <div class="section-title-txt">${t.title}</div>
        <div class="section-goal">${t.goal}</div>
        <div class="section-tags">${tags}</div>
      </div>
      <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--muted);flex-shrink:0">~${t.target_words}w</div>`;
    list.appendChild(item);
  });

  document.getElementById('planDisplay').classList.add('visible');
}

// ── Final result display ───────────────────────────────────────────────────
function showResult(md, plan) {
  document.getElementById('outputRendered').innerHTML = renderMarkdown(md);
  document.getElementById('outputRaw').textContent    = md;
  document.getElementById('resultSection').classList.add('visible');

  const elapsed  = ((Date.now() - state.startTime) / 1000).toFixed(1);
  const words    = countWords(md);
  const sections = plan?.tasks?.length || 0;
  const sources  = state.evidence.length;

  const statsRow = document.getElementById('statsRow');
  statsRow.innerHTML = '';
  [
    { num: words.toLocaleString(), label: 'Words'    },
    { num: sections,               label: 'Sections' },
    { num: sources,                label: 'Sources'  },
    { num: elapsed + 's',          label: 'Time'     },
  ].forEach((s, i) => {
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.style.animationDelay = (i * 0.1) + 's';
    card.innerHTML = `<div class="stat-num">${s.num}</div><div class="stat-label">${s.label}</div>`;
    statsRow.appendChild(card);
    setTimeout(() => card.classList.add('visible'), i * 100);
  });

  document.getElementById('resultSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── Tab / Copy / Download ──────────────────────────────────────────────────
function switchTab(tab, btn) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('outputRendered').classList.toggle('hidden', tab !== 'rendered');
  document.getElementById('outputRaw').classList.toggle('visible', tab === 'raw');
}

function copyResult() {
  navigator.clipboard.writeText(state.rawMarkdown).then(() => {
    const btn = document.getElementById('copyBtn');
    btn.textContent = '✓ Copied!';
    btn.classList.add('copied');
    setTimeout(() => { btn.innerHTML = '📋 Copy'; btn.classList.remove('copied'); }, 2000);
  });
}

function downloadResult() {
  if (!state.rawMarkdown) return;
  const title    = state.plan?.blog_title || 'blog';
  const slug     = title.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
  const filename = slug + '.md';
  const blob     = new Blob([state.rawMarkdown], { type: 'text/markdown;charset=utf-8' });
  const url      = URL.createObjectURL(blob);
  const a        = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);

  const btn = document.getElementById('downloadBtn');
  btn.textContent = '✓ Saved!';
  btn.classList.add('copied');
  setTimeout(() => { btn.innerHTML = '⬇️ Download .md'; btn.classList.remove('copied'); }, 2000);
}

// ── Markdown renderer ──────────────────────────────────────────────────────
function renderMarkdown(md) {
  let html = md
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) =>
      `<pre><code class="lang-${lang}">${code.trim()}</code></pre>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm,  '<h2>$1</h2>')
    .replace(/^# (.+)$/gm,   '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g,     '<em>$1</em>')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g,  '<a href="$2" target="_blank">$1</a>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)+/g, m => `<ul>${m}</ul>`)
    .replace(/\n\n+/g, '</p><p>');
  return '<p>' + html + '</p>';
}

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
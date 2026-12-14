'use strict';

(function () {
  const byId = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };
  const clear = (node) => {
    while (node.firstChild) node.removeChild(node.firstChild);
  };
  const formatOne = (value) => Number(value).toFixed(1);
  const formatExpected = (caseItem) => `${Number(caseItem.expected_answer)} ${caseItem.unit}`;

  const app = {
    guide: null,
    cases: [],
    quiz: [],
    answers: new Map(),
    activeCase: 0,
    stage: 0,
    maxStage: 0,
    reactSegments: [],
    cotSegments: [],
    playing: false,
    timer: null,
    caseButtons: []
  };

  const categoryLabels = {
    paper_result_grounding: '论文表格题 · 需要外部数值',
    date_arithmetic: '日期算术 · 项目补充样例'
  };

  const quizState = {
    answers: new Map()
  };

  async function loadJson(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`数据加载失败：${path}`);
    return response.json();
  }

  function hideDataError() {
    const node = byId('dataError');
    if (node) node.hidden = true;
  }

  function showDataError() {
    const node = byId('dataError');
    if (node) {
      node.textContent = '页面数据加载失败。请通过本地静态服务器打开（在 interactive_guide 目录运行 python -m http.server 8000），或访问已部署的 HTTPS 地址。';
      node.hidden = false;
    }
    const disclaimer = byId('labDisclaimer');
    if (disclaimer) {
      disclaimer.textContent = '交互数据未加载；请先通过本地静态服务器或部署后的 HTTPS 地址打开本页。';
    }
  }

  function renderHero(guide) {
    const meta = guide.meta || {};
    const summary = document.querySelector('.hero-summary');
    if (summary && meta.summary) summary.textContent = meta.summary;
    const authors = byId('heroAuthors');
    if (authors && Array.isArray(meta.authors)) authors.textContent = meta.authors.join(' · ');
    const note = byId('heroNote');
    if (note) note.textContent = `${meta.disclaimer || ''} ${meta.usage || ''}`.trim();
    const pageTitle = document.querySelector('title');
    if (pageTitle && meta.title) {
      pageTitle.textContent = `${meta.shortTitle || 'ReAct'} 交互式论文导读｜${meta.title}`;
    }
  }

  function renderReadingNav(items) {
    const container = byId('readingNav');
    if (!container) return;
    clear(container);
    (items || []).forEach((item) => {
      const link = make('a', 'reading-card');
      link.href = item.href;
      link.append(
        make('span', 'reading-no', item.kicker),
        make('strong', 'reading-title', item.title),
        make('span', 'reading-text', item.text)
      );
      container.append(link);
    });
  }

  function renderStats(stats) {
    const container = byId('stats');
    if (!container) return;
    clear(container);
    (stats || []).forEach((item) => {
      const card = make('article', 'stat-card');
      card.append(
        make('span', 'stat-value', item.value),
        make('span', 'stat-label', item.label),
        make('span', 'stat-detail', item.detail)
      );
      container.append(card);
    });
  }

  function renderProject(project) {
    const container = byId('projectStrip');
    if (!container) return;
    clear(container);
    const copy = make('div', 'lab-project-copy');
    copy.append(
      make('p', 'kicker', 'PROJECT SNAPSHOT'),
      make('strong', '', project.title),
      make('p', '', project.note)
    );
    const stats = make('div', 'project-stats');
    (project.stats || []).forEach((item) => {
      const stat = make('div', 'project-stat');
      stat.append(make('strong', '', item.value), make('span', '', item.label));
      stats.append(stat);
    });
    const tools = make('div', 'project-tools');
    (project.tools || []).forEach((tool) => tools.append(make('span', '', tool)));
    container.append(copy, stats, tools);
  }

  function renderPromptTable(rows) {
    const tbody = byId('promptTableBody');
    if (!tbody) return;
    clear(tbody);
    (rows || []).forEach((row) => {
      const tr = make('tr', row.highlight ? 'is-highlight' : row.muted ? 'is-muted' : '');
      const th = make('th', '', row.method);
      th.scope = 'row';
      tr.append(th, make('td', '', formatOne(row.hotpotqa)), make('td', '', formatOne(row.fever)));
      tbody.append(tr);
    });
  }

  function renderDecisionTable(rows) {
    const tbody = byId('decisionTableBody');
    if (!tbody) return;
    clear(tbody);
    (rows || []).forEach((row) => {
      const tr = make('tr');
      const th = make('th', '', row.task);
      th.scope = 'row';
      tr.append(
        th,
        make('td', '', row.metric),
        make('td', '', row.react),
        make('td', '', row.act),
        make('td', '', row.other)
      );
      tbody.append(tr);
    });
    const notesContainer = byId('decisionNotes');
    if (notesContainer) {
      clear(notesContainer);
      (rows || []).forEach((row) => {
        const note = make('div', 'decision-note');
        note.append(make('strong', '', row.task), make('span', '', row.note));
        notesContainer.append(note);
      });
    }
  }

  function renderTraps(traps) {
    const list = byId('readingTrapList');
    if (!list) return;
    clear(list);
    (traps || []).forEach((item) => list.append(make('li', '', item)));
  }

  function renderBarChart(rows) {
    const container = byId('barChart');
    if (!container) return;
    clear(container);
    (rows || []).forEach((item) => {
      const group = make('div', 'bar-group');
      const head = make('div', 'bar-group-head');
      head.append(make('strong', '', item.task), make('span', '', item.metric));
      group.append(head);
      const max = Number(item.max) || 100;
      [
        ['ReAct', item.react, 'bar-fill-react'],
        ['Act', item.act, 'bar-fill-baseline']
      ].forEach(([label, value, className]) => {
        const row = make('div', 'bar-row');
        const track = make('div', 'bar-track');
        const fill = make('div', `bar-fill ${className}`);
        fill.style.width = `${Math.max(0, Math.min(100, (Number(value) / max) * 100))}%`;
        track.append(fill);
        row.append(make('span', '', label), track, make('strong', '', `${value}%`));
        group.append(row);
      });
      container.append(group);
    });
  }

  function renderCombos(combos) {
    const container = byId('comboGrid');
    if (!container) return;
    clear(container);
    (combos || []).forEach((item) => {
      const card = make('article', 'combo-card');
      card.append(
        make('div', 'combo-task', item.task),
        make('div', 'combo-direction', item.direction),
        make('div', 'combo-value', item.value),
        make('p', 'combo-other', item.other),
        make('p', 'combo-note', item.note)
      );
      container.append(card);
    });
  }

  function renderLimits(items) {
    const container = byId('limitsGrid');
    if (!container) return;
    clear(container);
    (items || []).forEach((item) => {
      const card = make('article', 'limit-card');
      card.append(
        make('span', 'limit-metric', item.metric),
        make('h3', '', item.title),
        make('p', '', item.body)
      );
      container.append(card);
    });
  }

  function renderProjectLimits(items) {
    const list = byId('projectLimitations');
    if (!list) return;
    clear(list);
    (items || []).forEach((item) => list.append(make('li', '', item)));
  }

  function renderSpread(spread) {
    const flow = byId('spreadFlow');
    if (flow) {
      clear(flow);
      (spread.flow || []).forEach((step) => flow.append(make('li', '', step)));
    }
    const modes = byId('spreadModes');
    if (modes) {
      clear(modes);
      (spread.modes || []).forEach((item) => {
        const card = make('article', 'spread-mode');
        card.append(make('span', 'spread-index', item.index), make('h3', '', item.title), make('p', '', item.body));
        const chips = make('div', 'check-chips');
        (item.checks || []).forEach((check) => chips.append(make('span', 'check-chip', check)));
        card.append(chips);
        modes.append(card);
      });
    }
    const principles = byId('spreadPrinciples');
    if (principles) {
      clear(principles);
      (spread.principles || []).forEach((item) => {
        const card = make('article', 'principle-card');
        card.append(make('h3', '', item.title), make('p', '', item.body));
        principles.append(card);
      });
    }
    const challenges = byId('spreadChallenges');
    if (challenges) {
      clear(challenges);
      (spread.challenges || []).forEach((item) => {
        const card = make('article', 'challenge-card');
        card.append(make('span', 'challenge-tag', item.tag), make('h3', '', item.title), make('p', '', item.body));
        challenges.append(card);
      });
    }
    const metrics = byId('metricChips');
    if (metrics) {
      clear(metrics);
      (spread.metrics || []).forEach((item) => metrics.append(make('span', 'metric-chip', item)));
    }
  }

  function updateQuizScore() {
    const score = byId('quizScore');
    if (!score) return;
    const total = app.quiz.length;
    const answered = quizState.answers.size;
    const correct = Array.from(quizState.answers.values()).filter(Boolean).length;
    score.textContent = `已答 ${answered} / ${total} · 答对 ${correct}`;
  }

  function renderQuiz() {
    const list = byId('quizList');
    if (!list) return;
    clear(list);
    quizState.answers = new Map();
    const total = app.quiz.length;
    app.quiz.forEach((item, quizIndex) => {
      const isLastOdd = total % 2 === 1 && quizIndex === total - 1;
      const card = make('article', `quiz-card${isLastOdd ? ' is-wide' : ''}`);
      card.dataset.quizIndex = String(quizIndex);
      const question = make('h3', 'quiz-question', item.question);
      question.id = `quiz-question-${quizIndex}`;
      const options = make('div', 'quiz-options');
      options.setAttribute('role', 'group');
      options.setAttribute('aria-labelledby', question.id);
      const buttons = [];
      item.options.forEach((optionLabel, optionIndex) => {
        const button = make('button', 'quiz-option', `${String.fromCharCode(65 + optionIndex)}. ${optionLabel}`);
        button.type = 'button';
        button.addEventListener('click', () => {
          if (quizState.answers.has(quizIndex)) return;
          const correct = optionIndex === item.answerIndex;
          quizState.answers.set(quizIndex, correct);
          buttons.forEach((candidate, index) => {
            candidate.disabled = true;
            if (index === item.answerIndex) candidate.classList.add('is-correct');
          });
          if (!correct) button.classList.add('is-wrong');
          feedback.hidden = false;
          feedback.textContent = correct ? '回答正确。' : '回答不正确。';
          feedback.classList.toggle('is-correct', correct);
          feedback.classList.toggle('is-wrong', !correct);
          explain.hidden = false;
          updateQuizScore();
        });
        buttons.push(button);
        options.append(button);
      });
      const feedback = make('p', 'quiz-feedback');
      feedback.hidden = true;
      feedback.setAttribute('role', 'status');
      feedback.setAttribute('aria-live', 'polite');
      const explain = make('p', 'quiz-explain', item.explanation);
      explain.hidden = true;
      card.append(
        make('div', 'quiz-number', `Q${quizIndex + 1} / ${total}`),
        question,
        options,
        feedback,
        explain
      );
      list.append(card);
    });
    updateQuizScore();
  }

  function renderReferences(references, meta) {
    const container = byId('referenceGrid');
    if (container) {
      clear(container);
      (references || []).forEach((item) => {
        const card = make('article', 'reference-card');
        card.append(
          make('span', 'ref-label', item.label),
          make('h3', '', item.title),
          make('p', '', item.detail)
        );
        if (item.url) {
          const link = make('a', '', item.url);
          link.href = item.url;
          link.target = '_blank';
          link.rel = 'noreferrer';
          card.append(link);
        }
        container.append(card);
      });
    }
    const note = byId('sourceNote');
    if (note && meta && meta.sourceNote) note.textContent = meta.sourceNote;
  }

  function renderFooter(guide) {
    const meta = guide.meta || {};
    const metaNode = byId('footerMeta');
    if (metaNode) metaNode.textContent = `${meta.assignment || ''} · ${meta.venue || ''} · 页面生成 ${meta.generatedAt || ''}`;
    const usage = byId('footerUsage');
    if (usage) usage.textContent = `用途：${meta.usage || ''}`;
    const disclaimer = byId('footerDisclaimer');
    if (disclaimer) {
      disclaimer.textContent = `声明：${meta.disclaimer || ''} 数据来源：${meta.sourceNote || ''}`;
    }
    const labDisclaimer = byId('labDisclaimer');
    if (labDisclaimer) {
      labDisclaimer.textContent = `真实性边界：${meta.disclaimer || ''} 本页的 ReAct 5/5 与 CoT 4/5 来自五次样例的受控规则演示；CoT 在 ALFWorld 中把 BUTLER 的 37 写成了 Act，因此得到 34。`;
    }
  }

  function segmentTrace(method) {
    const segments = [];
    const trace = Array.isArray(method.trace) ? method.trace : [];
    trace.forEach((step) => {
      if (step.thought) segments.push({ kind: 'thought', label: 'Thought', text: step.thought });
      if (step.action) segments.push({ kind: 'action', label: 'Action', text: `${step.action}[${step.action_input || ''}]` });
      if (step.observation) segments.push({ kind: 'observation', label: 'Observation', text: step.observation });
    });
    if (method.final_answer) segments.push({ kind: 'final', label: 'Final Answer', text: method.final_answer });
    return segments;
  }

  function createCaseTabs() {
    const container = byId('caseTabs');
    clear(container);
    app.caseButtons = [];
    app.cases.forEach((item, index) => {
      const button = make('button', 'case-tab');
      button.type = 'button';
      button.dataset.caseIndex = String(index);
      button.setAttribute('aria-pressed', index === app.activeCase ? 'true' : 'false');
      button.append(
        make('span', 'case-tab-no', String(index + 1).padStart(2, '0')),
        (() => {
          const body = make('span', 'case-tab-body');
          body.append(make('strong', '', item.shortTitle), make('small', '', item.tagline));
          return body;
        })()
      );
      button.addEventListener('click', () => selectCase(index));
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        const nextIndex = (index + direction + app.cases.length) % app.cases.length;
        selectCase(nextIndex);
        if (app.caseButtons[nextIndex]) app.caseButtons[nextIndex].focus();
      });
      app.caseButtons.push(button);
      container.append(button);
    });
  }

  function selectCase(index) {
    stopAuto();
    app.activeCase = index;
    app.stage = 0;
    const item = app.cases[index];
    app.reactSegments = segmentTrace(item.methods.react);
    app.cotSegments = segmentTrace(item.methods.cot);
    app.maxStage = Math.max(app.reactSegments.length, app.cotSegments.length);
    app.caseButtons.forEach((button, buttonIndex) => {
      button.setAttribute('aria-pressed', buttonIndex === index ? 'true' : 'false');
    });
    const caseKicker = byId('caseKicker');
    if (caseKicker) caseKicker.textContent = `CASE ${index + 1} / ${app.cases.length}`;
    const caseCategory = byId('caseCategory');
    if (caseCategory) caseCategory.textContent = categoryLabels[item.category] || item.category;
    const caseQuestion = byId('caseQuestion');
    if (caseQuestion) caseQuestion.textContent = item.question;
    updateLab();
  }

  function renderTrace(container, segments, stage, emptyText) {
    clear(container);
    if (stage === 0) {
      const empty = make('li', 'trace-empty', emptyText);
      container.append(empty);
      return;
    }
    const count = Math.min(stage, segments.length);
    for (let index = 0; index < count; index += 1) {
      const segment = segments[index];
      const item = make('li', `trace-item is-${segment.kind}`);
      item.append(make('span', 'step-label', segment.label));
      if (segment.kind === 'observation') {
        item.append(make('pre', 'trace-pre', segment.text));
      } else {
        item.append(make('p', 'trace-text', segment.text));
      }
      container.append(item);
    }
    const scroll = container.closest('.trace-scroll');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  function methodState(segments, stage) {
    if (stage === 0) return '未开始';
    if (stage >= segments.length) return '轨迹结束';
    return '进行中';
  }

  function renderSummary() {
    const container = byId('caseSummary');
    if (!container) return;
    if (app.stage < app.maxStage) {
      container.hidden = true;
      clear(container);
      return;
    }
    const item = app.cases[app.activeCase];
    const react = item.methods.react;
    const cot = item.methods.cot;
    container.hidden = false;
    clear(container);
    container.append(make('h3', '', '结果与来源'));
    const top = make('div', 'summary-top');
    top.append(
      make('span', 'summary-badge is-neutral', `预期答案：${formatExpected(item)}`),
      make('span', `summary-badge${react.correct ? '' : ' is-wrong'}`, `ReAct：${react.correct ? '正确' : '错误'}`),
      make('span', `summary-badge${cot.correct ? '' : ' is-wrong'}`, `CoT（规则模拟）：${cot.correct ? '正确' : '错误'}`)
    );
    container.append(top);
    const grid = make('div', 'summary-grid');
    const cells = [
      ['ReAct 终答', react.final_answer],
      ['CoT 终答', cot.final_answer],
      ['ReAct 轨迹', `${react.steps} 模型步 · ${react.tool_calls} 次工具调用 · ${react.estimated_tokens} token 估算`],
      ['CoT 轨迹', `${cot.steps} 模型步 · ${cot.tool_calls} 次工具调用 · ${cot.estimated_tokens} token 估算`]
    ];
    cells.forEach(([label, value]) => {
      const cell = make('div', 'summary-cell');
      cell.append(make('span', '', label), make('strong', '', value));
      grid.append(cell);
    });
    container.append(grid);
    container.append(
      make('p', 'summary-source', `依据：${item.source}`),
      make('p', 'summary-why', `设计意图：${item.why}`)
    );
  }

  function updateAutoButton() {
    const button = byId('autoPlay');
    if (!button) return;
    button.setAttribute('aria-pressed', app.playing ? 'true' : 'false');
    button.textContent = app.playing ? '暂停' : '自动播放';
  }

  function stopAuto() {
    if (app.timer) {
      window.clearInterval(app.timer);
      app.timer = null;
    }
    app.playing = false;
    updateAutoButton();
  }

  function updateLab() {
    const reactTrace = byId('reactTrace');
    const cotTrace = byId('cotTrace');
    if (!reactTrace || !cotTrace) return;
    const reactCount = Math.min(app.stage, app.reactSegments.length);
    const cotCount = Math.min(app.stage, app.cotSegments.length);
    renderTrace(reactTrace, app.reactSegments, app.stage, '点击“下一步”，从第一个 Thought 开始。');
    renderTrace(cotTrace, app.cotSegments, app.stage, 'CoT 只做一次内部推理；它仍然会按段序展开。');
    const reactState = byId('reactState');
    if (reactState) reactState.textContent = methodState(app.reactSegments, app.stage);
    const cotState = byId('cotState');
    if (cotState) cotState.textContent = methodState(app.cotSegments, app.stage);
    const progress = byId('progressText');
    if (progress) progress.textContent = `ReAct ${reactCount} / ${app.reactSegments.length} · CoT ${cotCount} / ${app.cotSegments.length}`;
    const next = byId('nextStep');
    const prev = byId('prevStep');
    const reset = byId('resetStep');
    const auto = byId('autoPlay');
    if (next) next.disabled = app.stage >= app.maxStage;
    if (prev) prev.disabled = app.stage === 0;
    if (reset) reset.disabled = app.stage === 0;
    if (auto) auto.disabled = app.maxStage === 0;
    const status = byId('loopStatus');
    if (status) status.textContent = `Case ${app.activeCase + 1}，${app.stage} / ${app.maxStage} 段${app.playing ? '，自动播放中' : ''}。`;
    renderSummary();
    updateAutoButton();
  }

  function startAuto() {
    if (app.stage >= app.maxStage) {
      app.stage = 0;
      updateLab();
    }
    if (app.playing) return;
    app.playing = true;
    updateAutoButton();
    app.timer = window.setInterval(() => {
      if (app.stage >= app.maxStage) {
        stopAuto();
        updateLab();
        return;
      }
      app.stage += 1;
      updateLab();
      if (app.stage >= app.maxStage) {
        stopAuto();
        updateLab();
      }
    }, 1200);
    updateLab();
  }

  function initLab(casesData) {
    app.cases = Array.isArray(casesData.cases) ? casesData.cases : [];
    if (!app.cases.length) throw new Error('没有可用的交互样例');
    createCaseTabs();
    selectCase(0);
    const next = byId('nextStep');
    const prev = byId('prevStep');
    const reset = byId('resetStep');
    const auto = byId('autoPlay');
    if (next) {
      next.addEventListener('click', () => {
        stopAuto();
        if (app.stage < app.maxStage) {
          app.stage += 1;
          updateLab();
        }
      });
    }
    if (prev) {
      prev.addEventListener('click', () => {
        stopAuto();
        if (app.stage > 0) {
          app.stage -= 1;
          updateLab();
        }
      });
    }
    if (reset) {
      reset.addEventListener('click', () => {
        stopAuto();
        app.stage = 0;
        updateLab();
      });
    }
    if (auto) {
      auto.addEventListener('click', () => {
        if (app.playing) {
          stopAuto();
          updateLab();
        } else {
          startAuto();
        }
      });
    }
  }

  function initGuide(guide) {
    app.guide = guide;
    app.quiz = Array.isArray(guide.quiz) ? guide.quiz : [];
    renderHero(guide);
    renderReadingNav(guide.readingNav);
    renderStats(guide.stats);
    renderProject(guide.project);
    renderPromptTable(guide.paper.promptRows);
    renderTraps(guide.paper.readingTraps);
    renderBarChart(guide.paper.bars);
    renderDecisionTable(guide.paper.decisionRows);
    renderCombos(guide.paper.combos);
    renderLimits(guide.limitations);
    renderProjectLimits(guide.projectLimitations);
    renderSpread(guide.spread);
    renderReferences(guide.references, guide.meta);
    renderFooter(guide);
    renderQuiz();
    primaryScroll();
  }

  function primaryScroll() {
    const header = byId('siteHeader');
    if (!header) return;
    const update = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', update, { passive: true });
    update();
  }

  async function boot() {
    try {
      const [guide, cases] = await Promise.all([
        loadJson('data/guide.json'),
        loadJson('data/cases.json')
      ]);
      initGuide(guide);
      initLab(cases);
      hideDataError();
    } catch (error) {
      showDataError();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const resetQuiz = byId('resetQuiz');
    if (resetQuiz) {
      resetQuiz.addEventListener('click', () => {
        quizState.answers = new Map();
        renderQuiz();
      });
    }
    boot();
  });
})();

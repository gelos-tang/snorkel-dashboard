/* Shared trend imports and advisory schedule review. Product plans change only in the schedule dialog. */
(() => {
  const state = { revision: 0, records: {}, updatedAt: '' };
  const manager = {
    viewYear: 2027,
    viewPreset: false,
    getCategoryMonthly,
    getCategoryPartial,
    sourceForProduct,
    detailForProduct,
    decorateGantt,
  };
  window.TrendManager = manager;
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const key = (scope, id, year) => `${scope}:${id}:${year}`;
  const dateText = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let previewRecords = null;
  let previewFingerprint = '';
  let summaryOpen = false;
  let expandedCategory = '';
  let historyOpen = false;
  let busy = false;
  let mappedHeaders = '';
  let importMode = 'table';

  function recordFor(scope, id, year) { return state.records[key(scope, id, year)] || state.records[key(scope, id, year - 1)] || null; }
  function monthlyValues(record) {
    if (!record) return null;
    const buckets = Array.from({ length: 12 }, () => []);
    record.points.forEach(point => buckets[Number(point.date.slice(5, 7)) - 1].push(point.value));
    return buckets.map(b => b.length ? (record.metric === 'sales' ? b.reduce((a, v) => a + v, 0) : b.reduce((a, v) => a + v, 0) / b.length) : null);
  }
  function monthlyFrom(current, prior = null) {
    if (!current && !prior) return null;
    const sameMetric = current && prior && current.metric === prior.metric;
    const currentValues = monthlyValues(current);
    const priorValues = sameMetric || !current ? monthlyValues(prior) : null;
    const values = Array.from({ length: 12 }, (_, i) => currentValues?.[i] ?? priorValues?.[i] ?? null);
    if (values.some(v => v === null)) return null;
    const top = Math.max(...values.filter(v => v !== null));
    if (!Number.isFinite(top) || top <= 0) return null;
    return values.map(v => v === null ? 0 : Math.round(v / top * 100));
  }
  function cycleRecord(category) { return state.records[`cycle:${category.id}`]; }
  function cycleValues(category) {
    const cycle = cycleRecord(category);
    if (cycle) return cycle.values.slice();
    const legacy = Object.values(state.records).filter(r => r.scope === 'category' && r.id === category.id).sort((a, b) => a.year - b.year);
    let values = category.trend.slice();
    for (const record of legacy) {
      const monthly = monthlyValues(record);
      if (monthly.every(v => v !== null)) {
        if (record.metric === 'index') values = monthly.slice();
        else {
          const top = Math.max(...monthly);
          if (top > 0) values = monthly.map(v => Math.round(v / top * 100));
        }
      } else if (record.metric === 'index') values = values.map((v, i) => monthly[i] ?? v);
    }
    return values;
  }
  function getCategoryMonthly(category, year = manager.viewYear) {
    if (manager.viewPreset) return null;
    if (cycleRecord(category)) return cycleValues(category);
    if (Object.values(state.records).some(r => r.scope === 'category' && r.id === category.id)) return cycleValues(category);
    return null;
  }
  function getCategoryPartial(category, year = manager.viewYear) {
    return null;
  }
  function sourceForProduct(product) {
    if (manager.viewPreset) return '预设类目趋势';
    if (state.records[`cycle:${product.catId}`]) return '已导入年度循环趋势';
    return Object.values(state.records).some(r => r.scope === 'category' && r.id === product.catId) ? '历史导入趋势 · 年度循环参考' : '预设类目趋势';
  }
  function groups() {
    return categories.map(category => {
      const related = products.filter(p => p.catId === category.id);
      const recordCount = Object.values(state.records).filter(r => (r.scope === 'category' || r.scope === 'cycle') && r.id === category.id).length;
      return { category, related, recordCount };
    }).filter(g => g.recordCount);
  }
  function renderSummary() {
    const box = $('trend-summary');
    const list = groups();
    if (!list.length) { box.classList.remove('show'); box.innerHTML = ''; return; }
    box.classList.add('show');
    box.innerHTML = `<div class="trend-summary-head"><strong>类目趋势已更新 · ${list.length} 类目</strong><span>关联产品共用类目趋势；排期需人工核验 <button type="button" id="trend-summary-toggle">${summaryOpen ? '收起' : '查看影响'}</button></span></div>` + (summaryOpen ? `<div class="trend-groups">${list.map(g => `<div class="trend-group"><strong><span style="color:${g.category.color}">●</span> ${safe(g.category.name)}</strong><small>${g.related.length} 款关联产品 · 排期保持原样</small><button type="button" data-trend-group="${g.category.id}">${expandedCategory === g.category.id ? '收起' : '查看'}</button>${expandedCategory === g.category.id ? `<div class="trend-group-details">类目趋势同步显示在相关产品详情中。请按需进入“调整排期”核验。</div>` : ''}</div>`).join('')}</div>` : '');
    $('trend-summary-toggle').onclick = () => { summaryOpen = !summaryOpen; renderSummary(); };
    box.querySelectorAll('[data-trend-group]').forEach(button => button.onclick = () => { expandedCategory = expandedCategory === button.dataset.trendGroup ? '' : button.dataset.trendGroup; renderSummary(); });
  }
  function renderHistory() {
    const box = $('trend-history');
    box.classList.toggle('show', historyOpen);
    if (!historyOpen) return;
    const records = Object.values(state.records).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    box.innerHTML = `<h3 style="margin:0 0 6px;font-weight:500;">趋势导入记录</h3>` + (records.length ? records.map(record => {
      const name = record.scope === 'category' || record.scope === 'cycle' ? categories.find(c => c.id === record.id)?.name : products.find(p => String(p.id) === record.id)?.name;
      const versions = [record, ...(record.history || [])];
      return `<details class="trend-history-item"><summary>${safe(name || record.id)} · ${record.scope === 'cycle' ? '年度循环' : record.year + ' 年'} · 当前第 ${record.version} 版${record.scope === 'product' ? ' · 历史产品数据（已停用）' : ''}</summary>${versions.map(v => `<p>第 ${v.version} 版 · ${safe(v.source)} · ${safe(new Date(v.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }))}（中国时间）· ${v.values ? '12 个月参考指数' : v.points.length + ' 个数据点'} · ${safe(v.metric)}</p>`).join('')}</details>`;
    }).join('') : '<p style="color:var(--tx3);">尚无已保存趋势数据。</p>');
  }
  function decorateGantt() {
    // 类目趋势只提供参考，不自动生成单品改期提示。
  }
  function detailForProduct(product) {
    const cycle = state.records[`cycle:${product.catId}`];
    if (cycle && !manager.viewPreset) return `年度循环类目趋势：${safe(cycle.source)} · 版本 ${cycle.version}；各年同月共用参考值，排期仍需单独核验。`;
    if (Object.values(state.records).some(r => r.scope === 'category' && r.id === product.catId) && !manager.viewPreset) return '历史年度数据已折算为循环参考；请在运营动作中核对并保存新的年度版本。';
    return '当前展示预设类目趋势；产品排期单独维护。';
  }

  function parseDelimited(text) {
    const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
    const delimiter = ['\t', ',', ';'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [], row = [];
    let field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
      else if (ch === delimiter && !quoted) { row.push(field.trim()); field = ''; }
      else if ((ch === '\n' || ch === '\r') && !quoted) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field.trim()); field = '';
        if (row.some(Boolean)) rows.push(row.splice(0)); else row.length = 0;
      } else field += ch;
    }
    if (quoted) throw new Error('CSV 引号未闭合');
    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  function selectedYear() {
    const year = Number($('import-year').value);
    if (!Number.isInteger(year) || year < 2024 || year > 2035) throw new Error('请选择 2024—2035 年的数据年份');
    return year;
  }
  function parseDate(value, year) {
    const raw = value.trim();
    if (/^\d{5}(?:\.0+)?$/.test(raw)) {
      const date = new Date(Date.UTC(1899, 11, 30) + Number(raw) * 86400000);
      const result = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
      if (date.getUTCFullYear() !== year) throw new Error(`Excel 日期“${raw}”与所选年份不符`);
      return result;
    }
    let y = year, m, d = 1;
    let match = /^(20\d{2})[-\/年.](\d{1,2})(?:[-\/月.](\d{1,2}))?/.exec(raw);
    if (match) { y = Number(match[1]); m = Number(match[2]); if (match[3]) d = Number(match[3]); }
    else if ((match = /^(\d{1,2})月?$/.exec(raw))) m = Number(match[1]);
    else if ((match = /^(\d{1,2})\/(\d{1,2})\/(20\d{2})$/.exec(raw))) { m = Number(match[1]); d = Number(match[2]); y = Number(match[3]); }
    else throw new Error(`无法识别日期“${raw}”`);
    const date = new Date(y, m - 1, d);
    if (y !== year || date.getFullYear() !== y || date.getMonth() + 1 !== m || date.getDate() !== d) throw new Error(`日期“${raw}”与所选年份不符或无效`);
    return dateText(date);
  }
  function entityFor(label) {
    const value = label.trim();
    const category = categories.find(c => c.name === value || c.id === value);
    if (category) return { scope: 'category', id: category.id };
    throw new Error(`无法匹配类目“${value}”；趋势数据只能按看板类目导入`);
  }
  function buildRecords(rows) {
    const year = selectedYear();
    const source = $('import-source').value.trim();
    if (!source) throw new Error('请填写来源与版本，便于日后核对');
    if (/[<>&]/.test(source)) throw new Error('来源说明不能包含 <、>、& 符号');
    const metric = $('import-metric').value;
    const legacy = rows.every(row => row.length >= 13 && categories.some(c => c.name === row[0] || c.id === row[0]));
    const wideMonths = legacy ? [] : rows[0].map((header, index) => ({ index, month: Number((/^(\d{1,2})月$/.exec(header) || /^20\d{2}[-\/](\d{1,2})$/.exec(header) || [])[1]) })).filter(item => item.month >= 1 && item.month <= 12);
    const wide = wideMonths.length === 12 && new Set(wideMonths.map(item => item.month)).size === 12;
    const grouped = new Map();
    if (legacy) {
      $('import-mapping').classList.remove('show');
      $('import-mapping').dataset.available = 'false';
      for (const row of rows) {
        const entity = entityFor(row[0]);
        const points = row.slice(1, 13).map((raw, index) => ({ date: `${year}-${String(index + 1).padStart(2, '0')}-01`, value: Number(raw) }));
        if (row.slice(1, 13).some(raw => raw === '') || points.some(point => !Number.isFinite(point.value) || point.value < 0)) throw new Error(`“${row[0]}”存在空白或无效数值`);
        const itemKey = key(entity.scope, entity.id, year);
        if (grouped.has(itemKey)) throw new Error(`“${row[0]}”重复`);
        grouped.set(itemKey, { ...entity, year, metric, source, points });
      }
    } else if (wide) {
      $('import-mapping').classList.remove('show');
      $('import-mapping').dataset.available = 'false';
      rows.slice(1).forEach((row, index) => {
        const entity = entityFor(row[0] || '');
        const points = wideMonths.map(item => ({ date: `${year}-${String(item.month).padStart(2, '0')}-01`, value: Number(row[item.index]) }));
        if (wideMonths.some(item => !row[item.index]) || points.some(point => !Number.isFinite(point.value) || point.value < 0)) throw new Error(`第 ${index + 2} 行存在空白或无效数值`);
        const itemKey = key(entity.scope, entity.id, year);
        if (grouped.has(itemKey)) throw new Error(`第 ${index + 2} 行类目重复`);
        grouped.set(itemKey, { ...entity, year, metric, source, points });
      });
    } else {
      if (rows.length < 3) throw new Error('表格至少要有表头和两行数据');
      const headers = rows[0];
      if (mappedHeaders !== JSON.stringify(headers)) setMappings(headers);
      $('import-mapping').classList.add('show');
      $('import-mapping').dataset.available = 'true';
      const [entityCol, dateCol, valueCol] = ['import-entity-column', 'import-date-column', 'import-value-column'].map(id => Number($(id).value));
      if (new Set([entityCol, dateCol, valueCol]).size !== 3) throw new Error('类目、日期和数值必须选择不同列');
      rows.slice(1).forEach((row, index) => {
        try {
          const entity = entityFor(row[entityCol] || '');
          const date = parseDate(row[dateCol] || '', year);
          const value = Number(row[valueCol]);
          if (!Number.isFinite(value) || value < 0 || value > 1e9) throw new Error('数值必须为非负数字');
          const itemKey = key(entity.scope, entity.id, year);
          if (!grouped.has(itemKey)) grouped.set(itemKey, { ...entity, year, metric, source, points: [] });
          if (grouped.get(itemKey).points.some(point => point.date === date)) throw new Error('同一对象的日期重复');
          grouped.get(itemKey).points.push({ date, value });
        } catch (error) { throw new Error(`第 ${index + 2} 行：${error.message}`); }
      });
    }
    const records = [...grouped.values()];
    if (!records.length || records.length > 40 || records.some(r => r.points.length < 2)) throw new Error('每个类目至少需要两个不同日期的数据点，单次最多 40 组');
    if (metric === 'index' && records.some(r => r.points.some(point => point.value > 100))) throw new Error('参考指数只能填写 0–100');
    if (records.some(r => !r.points.some(point => point.value > 0))) throw new Error('每组数据不能全部为 0');
    return records;
  }
  function buildCycleRecords(rows) {
    const source = $('import-source').value.trim();
    if (!source || source.length > 120 || /[<>&]/.test(source)) throw new Error('请填写有效的来源与版本');
    const header = rows[0] || [];
    const monthColumns = Array.from({ length: 12 }, (_, i) => header.findIndex(cell => cell === `${i + 1}月` || cell === String(i + 1)));
    if (header[0] !== '类目' || monthColumns.some(i => i < 1) || new Set(monthColumns).size !== 12) throw new Error('表头需要“类目、1月…12月”；请下载新版模板');
    const records = rows.slice(1).map((row, rowIndex) => {
      const entity = entityFor(row[0] || '');
      const category = categories.find(c => c.id === entity.id);
      const values = cycleValues(category);
      let entered = 0;
      monthColumns.forEach((column, month) => {
        const raw = (row[column] || '').trim();
        if (raw === '') return;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error(`第 ${rowIndex + 2} 行 ${month + 1} 月需为 0–100`);
        values[month] = value; entered++;
      });
      if (!entered || !values.some(v => v > 0)) throw new Error(`第 ${rowIndex + 2} 行没有有效更新`);
      return { scope: 'cycle', id: entity.id, metric: 'index', source, values };
    });
    if (!records.length || records.length > 40 || new Set(records.map(r => r.id)).size !== records.length) throw new Error('请填写 1–40 个不重复类目');
    return records;
  }
  function setMappings(headers) {
    mappedHeaders = JSON.stringify(headers);
    const find = pattern => Math.max(0, headers.findIndex(h => pattern.test(h)));
    const guesses = [find(/类目|分类|category|name/i), find(/日期|月份|周|date|month|week/i), find(/数值|流量|搜索|销量|订单|traffic|search|sales|value/i)];
    ['import-entity-column', 'import-date-column', 'import-value-column'].forEach((id, index) => {
      $(id).innerHTML = headers.map((header, i) => `<option value="${i}">${safe(header || `第 ${i + 1} 列`)}</option>`).join('');
      $(id).value = String(guesses[index]);
    });
  }
  function manualEntity() {
    const id = $('import-manual-entity').value;
    return { scope: 'category', id, name: categories.find(c => c.id === id)?.name };
  }
  function populateManualEntities() {
    const list = categories.map(c => [c.id, c.name]);
    $('import-manual-entity').innerHTML = list.map(([id, name]) => `<option value="${safe(id)}">${safe(name)}</option>`).join('');
    invalidatePreview();
  }
  function buildManualInputs() {
    $('import-manual-months').innerHTML = Array.from({ length: 12 }, (_, i) => `<label>${i + 1}月<input type="number" min="0" max="100" step="any" data-month="${i + 1}" placeholder="—"></label>`).join('');
    $('import-manual-months').addEventListener('input', invalidatePreview);
  }
  function buildCycleManual() {
    const source = $('import-source').value.trim();
    if (!source || source.length > 120 || /[<>&]/.test(source)) throw new Error('请填写有效的来源与版本');
    const entity = manualEntity(), category = categories.find(c => c.id === entity.id);
    if (!category) throw new Error('请选择类目');
    const values = cycleValues(category);
    let entered = 0;
    [...$('import-manual-months').querySelectorAll('input')].forEach((input, month) => {
      const raw = input.value.trim();
      if (raw === '') return;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error(`${month + 1}月需为 0–100`);
      values[month] = value; entered++;
    });
    if (!entered || !values.some(v => v > 0)) throw new Error('至少填写一个月份，全年不能全部为 0');
    return [{ scope: 'cycle', id: entity.id, metric: 'index', source, values }];
  }
  function buildManualRecord() {
    const year = selectedYear(), source = $('import-source').value.trim(), metric = $('import-metric').value;
    if (!source) throw new Error('请填写来源与版本，便于日后核对');
    if (/[<>&]/.test(source)) throw new Error('来源说明不能包含 <、>、& 符号');
    const entity = manualEntity();
    if (!entity.name) throw new Error('请选择类目');
    const inputs = [...$('import-manual-months').querySelectorAll('input')];
    const entered = inputs.flatMap((input, index) => {
      const raw = input.value.trim();
      return raw === '' ? [] : [{ date: `${year}-${String(index + 1).padStart(2, '0')}-01`, value: Number(raw) }];
    });
    if (!entered.length) throw new Error('请至少填写一个月份；空白月份不会覆盖原数据');
    const limit = metric === 'index' ? 100 : 1e9;
    if (entered.some(point => !Number.isFinite(point.value) || point.value < 0 || point.value > limit)) throw new Error(`月份数值须为 0 到 ${metric === 'index' ? '100' : '10 亿'} 之间的数字`);
    const previous = state.records[key(entity.scope, entity.id, year)];
    if (previous && previous.metric !== metric) throw new Error('现有记录的数据口径不同；请先选择相同口径，避免混合流量、搜索量或销量');
    if (previous?.points.some(point => !/^-\d{2}-01$/.test(point.date.slice(4)))) throw new Error('现有记录含周/日数据，不能直接用月值覆盖；请使用同口径表格导入');
    const replacements = new Map(entered.map(point => [point.date, point]));
    const points = [...(previous?.points || []).filter(point => !replacements.has(point.date)), ...entered].sort((a, b) => a.date.localeCompare(b.date));
    if (!points.some(point => point.value > 0)) throw new Error('保存后的全年数值不能全部为 0');
    return [{ scope: entity.scope, id: entity.id, year, metric, source, points }];
  }
  function currentManualValues() {
    const entity = manualEntity(), category = categories.find(c => c.id === entity.id);
    const values = cycleValues(category);
    $('import-manual-months').querySelectorAll('input').forEach((input, i) => { input.value = values[i]; });
    invalidatePreview();
    showImportStatus('已填入当前年度参考值；修改月份后检查数据。');
  }
  function importFingerprint() {
    return [importMode, $('import-csv').value.trim(), $('import-source').value, $('import-manual-entity').value,
      ...[...$('import-manual-months').querySelectorAll('input')].map(input => input.value)].join('\u0001');
  }
  function setImportMode(mode) {
    importMode = mode;
    $('import-mode-table').classList.toggle('active', mode === 'table');
    $('import-mode-manual').classList.toggle('active', mode === 'manual');
    $('import-table-area').classList.toggle('show', mode === 'table');
    $('import-manual-area').classList.toggle('show', mode === 'manual');
    $('import-mapping').classList.remove('show');
    invalidatePreview();
    showImportStatus(mode === 'table' ? '选择表格或粘贴类目数据，再点“检查数据”。' : '只填写需要更新的月份；跨年共用同一条类目曲线。');
  }
  function renderImportPreview(records) {
    const panel = $('import-trend-preview');
    if (!records?.length) { panel.classList.remove('show'); return; }
    const record = records[0], entity = categories.find(c => c.id === record.id);
    const current = state.records[key(record.scope, record.id, record.year)];
    const indexMode = record.metric === 'index';
    const oldRaw = current?.metric === record.metric ? monthlyValues(current) : Array(12).fill(null);
    const newRaw = monthlyValues(record);
    const oldValues = indexMode ? entity.trend.map((preset, i) => oldRaw[i] ?? preset) : oldRaw;
    const newValues = indexMode ? entity.trend.map((preset, i) => newRaw[i] ?? preset) : newRaw;
    const rawMax = Math.max(0, ...oldValues.filter(v => v !== null), ...newValues.filter(v => v !== null));
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, rawMax)));
    const axisMax = rawMax >= 10 && rawMax <= 100 ? 100 : Math.max(magnitude, Math.ceil(rawMax / magnitude) * magnitude);
    const axisLabel = value => Number(value.toFixed(2)).toLocaleString('zh-CN');
    const W = 800, H = 180, left = 32, step = 67, top = 12, height = 126;
    const xy = (v, i) => `${left + i * step},${(top + height - v * height / axisMax).toFixed(1)}`;
    const path = values => values.map((v, i) => v === null ? null : `${i && values[i - 1] !== null ? 'L' : 'M'}${xy(v, i)}`).filter(Boolean).join(' ');
    let svg = [0, axisMax / 2, axisMax].map(v => `<line x1="${left}" x2="${W - 18}" y1="${top + height - v * height / axisMax}" y2="${top + height - v * height / axisMax}" stroke="#E6E4DC"/><text x="26" y="${top + height - v * height / axisMax + 4}" text-anchor="end" fill="#888780" font-size="10">${axisLabel(v)}</text>`).join('');
    svg += `<path d="${path(oldValues)}" fill="none" stroke="#1D9E75" stroke-width="2" opacity=".5"/><path d="${path(newValues)}" fill="none" stroke="#185FA5" stroke-width="2.5"/>`;
    svg += newValues.map((value, i) => value === null ? '' : `<circle cx="${left + i * step}" cy="${top + height - value * height / axisMax}" r="3" fill="#185FA5"><title>${i + 1}月：${axisLabel(value)}</title></circle>`).join('');
    svg += Array.from({ length: 12 }, (_, i) => `<text x="${left + i * step}" y="165" text-anchor="middle" fill="#888780" font-size="10">${i + 1}月</text>`).join('');
    $('import-preview-svg').innerHTML = svg;
    $('import-preview-title').textContent = `${entity?.name || record.id} · ${record.year} 年候选原始数据`;
    $('import-preview-note').textContent = `${current?.metric === record.metric ? '淡绿：当前已导入值；' : '暂无同口径旧值；'}蓝色：本次候选值。${record.metric === 'index' ? '参考指数按 0–100 直接覆盖填写月份，空白月沿用类目预设值。' : '此处纵轴显示原始数值；完整数据才换算为正式 0–100 趋势。'}${records.length > 1 ? `表格共 ${records.length} 组，图中展示首组。` : record.points.length < 12 && record.metric !== 'index' ? '未填写月份保留原值，仍缺数据的月份不补零。' : ''}`;
    panel.classList.add('show');
  }
  function renderCycleImportPreview(records) {
    const record = records[0], category = categories.find(c => c.id === record.id);
    const oldValues = cycleValues(category), values = record.values;
    const W = 800, left = 32, step = 67, top = 12, height = 126;
    const xy = (value, i) => `${left + i * step},${(top + height - value * height / 100).toFixed(1)}`;
    const path = series => series.map((v, i) => `${i ? 'L' : 'M'}${xy(v, i)}`).join(' ');
    let svg = [0, 50, 100].map(v => `<line x1="${left}" x2="${W - 18}" y1="${top + height - v * height / 100}" y2="${top + height - v * height / 100}" stroke="#E6E4DC"/><text x="26" y="${top + height - v * height / 100 + 4}" text-anchor="end" fill="#888780" font-size="10">${v}</text>`).join('');
    svg += `<path d="${path(oldValues)}" fill="none" stroke="#1D9E75" stroke-width="2" stroke-dasharray="5 4"/><path d="${path(values)}" fill="none" stroke="#185FA5" stroke-width="2.5"/>`;
    svg += values.map((v, i) => `<circle cx="${left + i * step}" cy="${top + height - v * height / 100}" r="3" fill="#185FA5"><title>${i + 1}月：${v}/100</title></circle><text x="${left + i * step}" y="165" text-anchor="middle" fill="#888780" font-size="10">${i + 1}月</text>`).join('');
    $('import-preview-svg').innerHTML = svg;
    $('import-preview-title').textContent = `${category.name} · 年度循环候选趋势`;
    $('import-preview-note').textContent = `虚线：当前参考；蓝线：候选值。各年同月同步引用；${records.length > 1 ? `表格共 ${records.length} 个类目，图中展示首组。` : '正式排期不自动改变。'}`;
    $('import-trend-preview').classList.add('show');
  }
  function invalidatePreview() {
    previewRecords = null;
    $('import-confirm').disabled = true;
    $('import-trend-preview').classList.remove('show');
    if (importMode === 'manual' && $('import-area').style.display !== 'none') {
      try { renderCycleImportPreview(buildCycleManual()); } catch (_) {}
    }
  }
  function showImportStatus(message, error = false) { const node = $('import-status'); node.textContent = message; node.classList.toggle('error', error); }
  function previewImport() {
    invalidatePreview();
    try {
      let records;
      if (importMode === 'manual') records = buildCycleManual();
      else {
        const text = $('import-csv').value.trim();
        if (!text) throw new Error('请粘贴或选择 XLSX／CSV／TSV 数据');
        records = buildCycleRecords(parseDelimited(text));
      }
      previewRecords = records;
      previewFingerprint = importFingerprint();
      $('import-confirm').disabled = false;
      renderCycleImportPreview(records);
      const categoriesCount = records.filter(r => r.scope === 'category').length;
      const enteredCount = importMode === 'manual' ? [...$('import-manual-months').querySelectorAll('input')].filter(input => input.value.trim() !== '').length : 0;
      showImportStatus(`检查通过：${categoriesCount} 个类目${importMode === 'manual' ? `，本次填写 ${enteredCount} 个月；空白月保留原值` : '，每类目形成 12 个月循环参考'}。确认后生成新版本，历史版本留档；产品详情同步读取，正式排期不自动改变。`);
    } catch (error) { showImportStatus(error.message, true); }
  }
  async function saveImport() {
    if (!previewRecords || busy) return;
    const currentFingerprint = importFingerprint();
    if (currentFingerprint !== previewFingerprint) { invalidatePreview(); return showImportStatus('数据或映射已改变，请重新检查', true); }
    busy = true;
    $('import-confirm').disabled = true;
    showImportStatus('正在保存…');
    try {
      const response = await fetch('/api/trends', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRevision: state.revision, records: previewRecords }) });
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 409 ? '其他同事已更新趋势，请重新打开导入面板并检查最新数据' : result.error || '保存失败');
      Object.assign(state, result);
      previewRecords = null;
      $('import-area').style.display = 'none';
      manager.viewPreset = false;
      $('reset-trend-btn').textContent = '查看预设曲线';
      renderSummary(); renderHistory(); renderOps(); renderGantt();
    } catch (error) { showImportStatus(error.message, true); if (previewRecords) $('import-confirm').disabled = false; }
    finally { busy = false; }
  }
  async function load() {
    try {
      const response = await fetch('/api/trends', { cache: 'no-store' });
      if (!response.ok) throw new Error('趋势服务未就绪');
      const latest = await response.json();
      if (latest.revision === state.revision && latest.updatedAt === state.updatedAt) return;
      Object.assign(state, latest);
      renderSummary(); renderHistory(); renderOps(); renderGantt();
    } catch (error) {
      if ($('import-area').style.display !== 'none') showImportStatus('趋势服务不可用，请通过局域网服务器打开看板', true);
    }
  }
  buildManualInputs();
  populateManualEntities();
  $('import-btn').onclick = () => { $('import-area').style.display = ''; showImportStatus(importMode === 'table' ? '选择表格或粘贴数据，再点“检查数据”。' : '只填写需要更新的月份，再点“检查数据”。'); };
  $('import-cancel').onclick = () => { $('import-area').style.display = 'none'; };
  $('import-mode-table').onclick = () => setImportMode('table');
  $('import-mode-manual').onclick = () => setImportMode('manual');
  $('import-manual-entity').onchange = invalidatePreview;
  $('import-manual-current').onclick = currentManualValues;
  $('import-preview').onclick = previewImport;
  $('import-confirm').onclick = saveImport;
  $('trend-history-btn').onclick = () => { historyOpen = !historyOpen; renderHistory(); };
  $('import-template-csv').onclick = () => {
    const entity = categories.find(c => selectedCats.has(c.id))?.name || categories[0].name;
    const text = '\uFEFF类目,' + Array.from({ length: 12 }, (_, i) => `${i + 1}月`).join(',') + '\r\n' + entity + Array(12).fill('').map(() => ',').join('') + '\r\n';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    link.download = '年度循环趋势导入模板.csv';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    showImportStatus('已生成 CSV 模板；只填写需要更新的月份。');
  };
  $('import-template-xlsx').onclick = async () => {
    try {
      const entity = categories.find(c => selectedCats.has(c.id))?.name || categories[0].name;
      await window.TrendWorkbook.downloadTemplate(entity);
      showImportStatus('已生成 Excel 模板；只填写需要更新的月份。');
    } catch (error) { showImportStatus(error.message, true); }
  };
  $('import-file').onchange = async () => {
    const file = $('import-file').files[0];
    if (!file) return;
    try {
      const isXlsx = /\.xlsx$/i.test(file.name);
      if (file.size > (isXlsx ? 5 : 1) * 1024 * 1024) throw new Error('文件过大，请拆分后导入');
      if (isXlsx) {
        const rows = await window.TrendWorkbook.rowsFromXlsx(file);
        $('import-csv').value = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
      } else $('import-csv').value = await file.text();
      invalidatePreview(); showImportStatus(`已读取 ${file.name}；请填写来源并检查 12 个月数据。`);
    } catch (error) { invalidatePreview(); showImportStatus(error.message, true); }
  };
  $('import-csv').addEventListener('input', invalidatePreview);
  $('import-source').addEventListener('input', invalidatePreview);
  $('reset-trend-btn').onclick = () => { manager.viewPreset = !manager.viewPreset; $('reset-trend-btn').textContent = manager.viewPreset ? '查看已导入曲线' : '查看预设曲线'; renderOps(); renderGantt(); };
  load();
  setInterval(load, 30000);
})();

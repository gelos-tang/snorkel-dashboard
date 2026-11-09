/* Shared trend imports and advisory schedule review. Product plans change only in the schedule dialog. */
(() => {
  const state = { revision: 0, records: {}, updatedAt: '' };
  const manager = {
    viewYear: 2027,
    viewPreset: false,
    getCategoryMonthly,
    getProductMonthly,
    sourceForProduct,
    detailForProduct,
    decorateGantt,
  };
  window.TrendManager = manager;
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const key = (scope, id, year) => `${scope}:${id}:${year}`;
  const dateText = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayDiff = (a, b) => Math.round((b - a) / 86400000);
  let previewRecords = null;
  let previewFingerprint = '';
  let summaryOpen = false;
  let expandedCategory = '';
  let historyOpen = false;
  let busy = false;
  let mappedHeaders = '';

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
  function getCategoryMonthly(category, year = manager.viewYear) {
    if (manager.viewPreset) return null;
    return monthlyFrom(state.records[key('category', category.id, year)], state.records[key('category', category.id, year - 1)]);
  }
  function getProductMonthly(product, year = product.calc.launch.getFullYear()) {
    if (manager.viewPreset) return null;
    return monthlyFrom(state.records[key('product', product.id, year)], state.records[key('product', product.id, year - 1)]);
  }
  function sourceForProduct(product) {
    const year = product.calc.launch.getFullYear();
    const own = recordFor('product', product.id, year);
    const category = recordFor('category', product.catId, year);
    const record = own || category;
    if (!record || manager.viewPreset) return '预设趋势';
    const level = own ? '产品级' : '类目级';
    return `${level}已导入趋势${record.year === year ? '' : '（上年参考）'}`;
  }
  function riseDate(record, targetYear) {
    if (!record || record.points.length < 26) return null;
    const points = record.points;
    const spacing = dayDiff(new Date(points[0].date), new Date(points[1].date));
    if (spacing < 5 || spacing > 10 || dayDiff(new Date(points[0].date), new Date(points.at(-1).date)) < 180) return null;
    const values = points.map(p => p.value);
    const top = Math.max(...values);
    if (top <= 0) return null;
    const smooth = values.map((_, i) => values.slice(Math.max(0, i - 1), Math.min(values.length, i + 2)).reduce((a, v) => a + v, 0) / (Math.min(values.length, i + 2) - Math.max(0, i - 1)));
    for (let i = 3; i < smooth.length - 1; i++) {
      if (smooth[i] >= top * .4 && smooth[i] - smooth[i - 2] >= top * .12 && smooth[i + 1] >= smooth[i] * .9) {
        const source = new Date(points[i].date + 'T12:00:00');
        return new Date(targetYear, source.getMonth(), source.getDate());
      }
    }
    return null;
  }
  function suggestionFor(product) {
    const year = product.calc.launch.getFullYear();
    const record = recordFor('product', product.id, year);
    const rise = riseDate(record, year);
    if (!rise) return null;
    const target = subDays(rise, 14);
    const days = dayDiff(target, product.calc.launch);
    if (days < 14) return null;
    const draft = calcBackward(product, { ...getScheduleOptions(product), targetLaunch: dateText(target) });
    return { product, record, rise, target, days, feasible: draft.scheduleStart >= WORK_TODAY && target > TODAY };
  }
  function groups() {
    return categories.map(category => {
      const related = products.filter(p => p.catId === category.id);
      const recordCount = Object.values(state.records).filter(r => (r.scope === 'category' && r.id === category.id) || (r.scope === 'product' && related.some(p => String(p.id) === r.id))).length;
      const suggestions = related.map(suggestionFor).filter(Boolean);
      return { category, related, recordCount, suggestions };
    }).filter(g => g.recordCount);
  }
  function renderSummary() {
    const box = $('trend-summary');
    const list = groups();
    if (!list.length) { box.classList.remove('show'); box.innerHTML = ''; return; }
    const actionable = list.reduce((n, g) => n + g.suggestions.length, 0);
    box.classList.add('show');
    box.innerHTML = `<div class="trend-summary-head"><strong>趋势数据已更新 · ${list.length} 类目${actionable ? ` · ${actionable} 款待核验` : ''}</strong><span>按类目汇总；产品计划待人工确认 <button type="button" id="trend-summary-toggle">${summaryOpen ? '收起' : '查看影响'}</button></span></div>` + (summaryOpen ? `<div class="trend-groups">${list.map(g => `<div class="trend-group"><strong><span style="color:${g.category.color}">●</span> ${safe(g.category.name)}</strong><small>${g.related.length} 款关联 · ${g.suggestions.length ? `${g.suggestions.length} 款需核验` : '暂无可确定的单品改期建议'}</small><button type="button" data-trend-group="${g.category.id}">${expandedCategory === g.category.id ? '收起' : '查看'}</button>${expandedCategory === g.category.id ? `<div class="trend-group-details">${g.suggestions.length ? g.suggestions.map(s => `<div><button type="button" data-trend-product="${s.product.id}">${safe(s.product.name)}</button> · 建议上架提前 ${s.days} 天 · ${s.feasible ? '待确认' : '需检查已执行阶段'}</div>`).join('') : '已导入趋势会显示在图表中；缺少足够的产品级周数据，不自动给每款产品改期。'}</div>` : ''}</div>`).join('')}</div>` : '');
    $('trend-summary-toggle').onclick = () => { summaryOpen = !summaryOpen; renderSummary(); };
    box.querySelectorAll('[data-trend-group]').forEach(button => button.onclick = () => { expandedCategory = expandedCategory === button.dataset.trendGroup ? '' : button.dataset.trendGroup; renderSummary(); });
    box.querySelectorAll('[data-trend-product]').forEach(button => button.onclick = () => { focusedProductId = Number(button.dataset.trendProduct); ganttZoomModes[focusedProductId] = 'all'; renderGantt(); document.querySelector(`#lanes .lane[data-pid="${focusedProductId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  }
  function renderHistory() {
    const box = $('trend-history');
    box.classList.toggle('show', historyOpen);
    if (!historyOpen) return;
    const records = Object.values(state.records).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    box.innerHTML = `<h3 style="margin:0 0 6px;font-weight:500;">趋势导入记录</h3>` + (records.length ? records.map(record => {
      const name = record.scope === 'category' ? categories.find(c => c.id === record.id)?.name : products.find(p => String(p.id) === record.id)?.name;
      const versions = [record, ...(record.history || [])];
      return `<details class="trend-history-item"><summary>${safe(name || record.id)} · ${record.year} 年 · 当前第 ${record.version} 版</summary>${versions.map(v => `<p>第 ${v.version} 版 · ${safe(v.source)} · ${safe(new Date(v.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }))}（中国时间）· ${v.points.length} 个数据点 · ${safe(v.metric)}</p>`).join('')}</details>`;
    }).join('') : '<p style="color:var(--tx3);">尚无已保存趋势数据。</p>');
  }
  function decorateGantt() {
    for (const product of products) {
      const suggestion = suggestionFor(product);
      if (!suggestion) continue;
      const row = document.querySelector(`#lanes .lane[data-pid="${product.id}"]`);
      const label = row?.querySelector('.pname');
      if (!label) continue;
      const dot = document.createElement('span');
      dot.className = 'trend-review-dot';
      dot.title = '趋势排期建议待核验';
      label.after(dot);
    }
  }
  function detailForProduct(product) {
    const year = product.calc.launch.getFullYear();
    const own = recordFor('product', product.id, year);
    const category = recordFor('category', product.catId, year);
    const suggestion = suggestionFor(product);
    if (suggestion) {
      const label = suggestion.feasible ? '可带入调整弹窗预览' : '原工期倒推已涉及过去日期，请先核实进度与加急方案';
      return `<div class="trend-review-note">产品级趋势起势约 ${fmtFull(suggestion.rise)}；建议上架 ${fmtFull(suggestion.target)}，比现计划提前 ${suggestion.days} 天。${label}。来源：${safe(suggestion.record.source)} · 版本 ${suggestion.record.version}。<button type="button" class="trend-open-suggestion" data-pid="${product.id}">调整排期</button></div>`;
    }
    if (own) return `产品级数据：${safe(own.source)} · 版本 ${own.version}；目前没有足够证据改变上架日，原排期保持。`;
    if (category) return `类目级数据：${safe(category.source)} · 版本 ${category.version}；仅供参考，缺少产品级需求验证，不据此自动改期。`;
    return '暂无该产品独立流量数据。';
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
    const product = products.find(p => p.name === value || String(p.id) === value);
    if (product) return { scope: 'product', id: String(product.id) };
    const category = categories.find(c => c.name === value || c.id === value);
    if (category) return { scope: 'category', id: category.id };
    throw new Error(`无法匹配产品或类目“${value}”；请使用看板中的名称或产品 ID`);
  }
  function buildRecords(rows) {
    const year = selectedYear();
    const source = $('import-source').value.trim() || $('import-file').files[0]?.name || '手工导入';
    const metric = $('import-metric').value;
    const legacy = rows.every(row => row.length >= 13 && categories.some(c => c.name === row[0] || c.id === row[0]));
    const wideMonths = legacy ? [] : rows[0].map((header, index) => ({ index, month: Number((/^(\d{1,2})月$/.exec(header) || /^20\d{2}[-\/](\d{1,2})$/.exec(header) || [])[1]) })).filter(item => item.month >= 1 && item.month <= 12);
    const wide = wideMonths.length === 12 && new Set(wideMonths.map(item => item.month)).size === 12;
    const grouped = new Map();
    if (legacy) {
      $('import-mapping').classList.remove('show');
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
      rows.slice(1).forEach((row, index) => {
        const entity = entityFor(row[0] || '');
        const points = wideMonths.map(item => ({ date: `${year}-${String(item.month).padStart(2, '0')}-01`, value: Number(row[item.index]) }));
        if (wideMonths.some(item => !row[item.index]) || points.some(point => !Number.isFinite(point.value) || point.value < 0)) throw new Error(`第 ${index + 2} 行存在空白或无效数值`);
        const itemKey = key(entity.scope, entity.id, year);
        if (grouped.has(itemKey)) throw new Error(`第 ${index + 2} 行产品或类目重复`);
        grouped.set(itemKey, { ...entity, year, metric, source, points });
      });
    } else {
      if (rows.length < 3) throw new Error('表格至少要有表头和两行数据');
      const headers = rows[0];
      if (mappedHeaders !== JSON.stringify(headers)) setMappings(headers);
      $('import-mapping').classList.add('show');
      const [entityCol, dateCol, valueCol] = ['import-entity-column', 'import-date-column', 'import-value-column'].map(id => Number($(id).value));
      if (new Set([entityCol, dateCol, valueCol]).size !== 3) throw new Error('产品／类目、日期和数值必须选择不同列');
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
    if (!records.length || records.length > 40 || records.some(r => r.points.length < 2)) throw new Error('每个产品或类目至少需要两个不同日期的数据点，单次最多 40 组');
    return records;
  }
  function setMappings(headers) {
    mappedHeaders = JSON.stringify(headers);
    const find = pattern => Math.max(0, headers.findIndex(h => pattern.test(h)));
    const guesses = [find(/产品|商品|类目|分类|product|category|name|sku/i), find(/日期|月份|周|date|month|week/i), find(/流量|搜索|销量|订单|traffic|search|sales|value/i)];
    ['import-entity-column', 'import-date-column', 'import-value-column'].forEach((id, index) => {
      $(id).innerHTML = headers.map((header, i) => `<option value="${i}">${safe(header || `第 ${i + 1} 列`)}</option>`).join('');
      $(id).value = String(guesses[index]);
    });
  }
  function invalidatePreview() { previewRecords = null; $('import-confirm').disabled = true; }
  function showImportStatus(message, error = false) { const node = $('import-status'); node.textContent = message; node.classList.toggle('error', error); }
  function previewImport() {
    invalidatePreview();
    try {
      const text = $('import-csv').value.trim();
      if (!text) throw new Error('请粘贴或选择 CSV／TSV 数据');
      const rows = parseDelimited(text);
      const records = buildRecords(rows);
      previewRecords = records;
      previewFingerprint = [text, $('import-year').value, $('import-metric').value, $('import-source').value, ...['import-entity-column', 'import-date-column', 'import-value-column'].map(id => $(id).value)].join('\u0001');
      $('import-confirm').disabled = false;
      const categoriesCount = records.filter(r => r.scope === 'category').length;
      const productsCount = records.filter(r => r.scope === 'product').length;
      showImportStatus(`检查通过：${categoriesCount} 组类目、${productsCount} 组产品，共 ${records.reduce((n, r) => n + r.points.length, 0)} 条日期记录。确认后覆盖同对象同年份的上一版，旧版保留在历史记录中。`);
    } catch (error) { showImportStatus(error.message, true); }
  }
  async function saveImport() {
    if (!previewRecords || busy) return;
    const currentFingerprint = [$('import-csv').value.trim(), $('import-year').value, $('import-metric').value, $('import-source').value, ...['import-entity-column', 'import-date-column', 'import-value-column'].map(id => $(id).value)].join('\u0001');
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
    } catch (error) { showImportStatus(error.message, true); }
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
  $('import-btn').onclick = () => { $('import-area').style.display = ''; showImportStatus('先粘贴或选择文件，再点“检查数据”。'); };
  $('import-cancel').onclick = () => { $('import-area').style.display = 'none'; };
  $('import-preview').onclick = previewImport;
  $('import-confirm').onclick = saveImport;
  $('trend-history-btn').onclick = () => { historyOpen = !historyOpen; renderHistory(); };
  $('import-file').onchange = async () => {
    const file = $('import-file').files[0];
    if (!file) return;
    if (file.size > 1024 * 1024) return showImportStatus('文件超过 1 MB，请分批导入', true);
    $('import-csv').value = await file.text();
    invalidatePreview(); showImportStatus(`已读取 ${file.name}；请检查列映射。`);
  };
  $('import-csv').addEventListener('input', invalidatePreview);
  ['import-year', 'import-metric', 'import-source', 'import-entity-column', 'import-date-column', 'import-value-column'].forEach(id => $(id).addEventListener('change', invalidatePreview));
  $('trend-view-year').onchange = () => { manager.viewYear = Number($('trend-view-year').value); renderOps(); };
  $('reset-trend-btn').onclick = () => { manager.viewPreset = !manager.viewPreset; $('reset-trend-btn').textContent = manager.viewPreset ? '查看已导入曲线' : '查看预设曲线'; renderOps(); renderGantt(); };
  document.getElementById('view-gantt').addEventListener('click', event => {
    const button = event.target.closest('.trend-open-suggestion');
    if (!button) return;
    const product = products.find(p => p.id === Number(button.dataset.pid));
    const suggestion = product && suggestionFor(product);
    if (!suggestion) return;
    openScheduleModal(product);
    if (suggestion.feasible) {
      scheduleFields.launch.value = dateText(suggestion.target);
      scheduleFields.launch.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  load();
  setInterval(load, 30000);
})();

function createCategoryFilter(root, groups, onSelection) {
  const pickerGroups = groups.map(group => {
    const optionsByName = new Map();
    group.children.forEach(child => {
      let option = optionsByName.get(child.name);
      if (!option) {
        option = {...child, codes:[]};
        optionsByName.set(child.name, option);
      }
      option.codes.push(child.code);
    });
    return {...group, codes:group.children.map(child=>child.code), options:[...optionsByName.values()]};
  });
  const allCodes = pickerGroups.flatMap(group => group.codes);
  const selection = new Set(allCodes);
  let view = 'gantt';
  let scheduleDetails = false;
  let majorOnly = true;
  let activeCode = groups[0]?.code;
  const majorList = root.querySelector('#category-majors');
  const minorList = root.querySelector('#category-minors');
  const minorTitle = root.querySelector('#category-minor-title');
  const search = root.querySelector('#category-search');
  const trigger = root.querySelector('#category-trigger');
  const panel = root.querySelector('#category-panel');
  const status = root.querySelector('#category-status');
  const allBox = root.querySelector('#category-all');
  const detailToggle = root.querySelector('#category-detail-toggle');
  const triggerLabel = trigger.querySelector('.category-trigger-label');

  function el(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function updateSelection(codes, checked) {
    codes.forEach(code => {
      if (checked) selection.add(code);
      else selection.delete(code);
    });
    renderLists();
    onSelection(new Set(selection));
  }

  function includeCode(code, major) {
    const codes=major?pickerGroups.find(group=>group.code===code)?.codes:[code];
    if(!codes?.length||codes.some(code=>selection.has(code)))return;
    updateSelection(codes,true);
  }

  function checkbox(id, name, codes, browseGroup) {
    const field = el('input');
    field.type = 'checkbox';
    field.id = id;
    field.setAttribute('aria-label', name);
    const hasAny = codes.some(code => selection.has(code));
    field.checked = view==='ops'?hasAny:codes.every(code => selection.has(code));
    field.indeterminate = !field.checked && hasAny;
    field.addEventListener('change', () => {
      if (browseGroup) activeCode = browseGroup;
      updateSelection(codes, field.checked);
    });
    return field;
  }

  function renderLists(resetScroll = false) {
    const focusedId = panel.contains(document.activeElement) ? document.activeElement.id : '';
    const majorScroll = resetScroll ? 0 : majorList.scrollTop;
    const minorScroll = resetScroll ? 0 : minorList.scrollTop;
    const query = search.value.trim().toLowerCase();
    const matches = item => item.name.toLowerCase().includes(query) || item.code.toLowerCase().includes(query);
    const visible = majorOnly
      ? pickerGroups.filter(group => group.name.toLowerCase().includes(query))
      : pickerGroups.map(group => ({
        ...group,
        visibleOptions: matches(group) ? group.options : group.options.filter(option =>
          matches(option) || option.codes.some(code => code.toLowerCase().includes(query))
        ),
      })).filter(group => group.visibleOptions.length);
    if (!majorOnly && !visible.some(group => group.code === activeCode)) activeCode = visible[0]?.code;
    majorList.replaceChildren();
    minorList.replaceChildren();
    minorTitle.textContent = '小类';

    visible.forEach(group => {
      if (majorOnly) {
        const row = el('label', 'category-item');
        row.append(checkbox('major-check-' + group.code, '选择大类 ' + group.name, group.codes, group.code), el('span', 'category-name', group.name));
        majorList.append(row);
        return;
      }
      const active = group.code === activeCode;
      const row = el('div', 'category-item' + (active ? ' is-current' : ''));
      const field = checkbox('major-check-' + group.code, '选择大类 ' + group.name, group.codes, group.code);
      const browse = el('button', 'category-browse');
      browse.id = 'major-browse-' + group.code;
      browse.type = 'button';
      browse.setAttribute('aria-controls', 'category-minors');
      browse.setAttribute('aria-pressed', String(active));
      browse.addEventListener('click', () => {
        activeCode = group.code;
        minorList.scrollTop = 0;
        renderLists();
      });
      const arrow = el('span', 'category-browse-icon', '›');
      arrow.setAttribute('aria-hidden', 'true');
      browse.append(el('span', 'category-name', group.name), arrow);
      row.append(field, browse);
      majorList.append(row);
      if (!active) return;
      minorTitle.textContent = '小类 · ' + group.name;
      group.visibleOptions.forEach(option => {
        const item = el('div', 'category-item');
        const field = checkbox('minor-' + option.code, option.name, option.codes);
        const label = el('label');
        label.htmlFor = field.id;
        label.append(el('span', 'category-name', option.name));
        item.append(field, label);
        minorList.append(item);
      });
    });
    if (!visible.length) {
      majorList.append(el('div', 'category-no-results', '未找到匹配类目'));
      if (!majorOnly) minorList.append(el('div', 'category-no-results', '可按大类或小类名称搜索'));
    }
    majorList.scrollTop = majorScroll;
    minorList.scrollTop = minorScroll;
    if (focusedId && focusedId !== search.id) document.getElementById(focusedId)?.focus({preventScroll:true});

    const isSelected = option => option.codes.some(code => selection.has(code));
    const selectedGroups = pickerGroups.filter(group => group.options.some(isSelected));
    const matched = selectedGroups.flatMap(group => group.options.filter(isSelected));
    const minorCount = matched.filter(child => !child.pending).length;
    const pendingCount = matched.length - minorCount;
    const incomplete = selectedGroups.some(group=>group.codes.some(code=>!selection.has(code)));
    const singleGroup = selectedGroups.length===1?selectedGroups[0]:null;
    allBox.checked = view==='ops'?selectedGroups.length===pickerGroups.length:selection.size===allCodes.length;
    allBox.indeterminate = selection.size > 0 && !allBox.checked;
    let label = '请选择大类';
    if (allBox.checked) label = '全部大类';
    else if (view!=='ops'&&incomplete&&singleGroup&&matched.length===1) label = singleGroup.name+' / '+matched[0].name;
    else if (singleGroup) label = singleGroup.name+(view!=='ops'&&incomplete?' / 已细筛':'');
    else if (selectedGroups.length>1) label = '已选 '+selectedGroups.length+' 个大类'+(view!=='ops'&&incomplete?' · 含小类细筛':'');
    triggerLabel.textContent = label;
    trigger.title = label;
    const showMinorCount=view!=='ops'&&(!majorOnly||incomplete);
    status.textContent = '已选 '+selectedGroups.length+' 个大类'+(showMinorCount?' · '+minorCount+' 个小类'+(pendingCount?' · 含待确认':''):'');
  }

  function setOpen(open, focusSearch = false) {
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open && focusSearch) search.focus({preventScroll:true});
  }

  function applyView(){
    const scheduleView=view==='gantt'||view==='cal';
    majorOnly=view==='ops'||(scheduleView&&!scheduleDetails);
    root.classList.toggle('category-major-only',majorOnly);
    minorTitle.closest('.category-column').hidden=majorOnly;
    detailToggle.hidden=!scheduleView;
    detailToggle.setAttribute('aria-expanded',String(scheduleView&&scheduleDetails));
    detailToggle.textContent=scheduleDetails?'收起小类':'按小类细筛';
    search.value='';
    search.placeholder=majorOnly?'搜索大类':'搜索大类或小类';
    search.setAttribute('aria-label',search.placeholder);
    panel.setAttribute('aria-label',majorOnly?'大类筛选':'大小类筛选');
    renderLists(true);
  }

  detailToggle.addEventListener('click',()=>{
    scheduleDetails=!scheduleDetails;
    if(scheduleDetails){
      const selected=pickerGroups.filter(group=>group.codes.some(code=>selection.has(code)));
      if(selected.length===1)activeCode=selected[0].code;
    }
    applyView();
  });
  trigger.addEventListener('click', () => setOpen(panel.hidden, true));
  search.addEventListener('input', () => renderLists(true));
  root.querySelector('#category-clear').addEventListener('click', () => updateSelection(allCodes, false));
  root.querySelector('#category-done').addEventListener('click', () => {
    setOpen(false);
    trigger.focus();
  });
  allBox.addEventListener('change', () => updateSelection(allCodes, allBox.checked));
  document.addEventListener('pointerdown', event => {
    if (!panel.hidden && !root.querySelector('.category-picker').contains(event.target)) setOpen(false);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      trigger.focus();
    }
  });
  applyView();
  return {
    setView(nextView){
      if(view===nextView)return;
      view=nextView;
      setOpen(false);
      applyView();
    },
    includeCode,
    open: () => setOpen(true),
  };
}

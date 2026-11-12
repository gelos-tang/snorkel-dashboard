/* Offline XLSX first-sheet import and template generation. JSZip is bundled locally. */
(() => {
  const xml = text => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Excel 文件结构无法识别');
    return doc;
  };
  const esc = value => String(value).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
  const columnIndex = ref => [...ref.match(/^[A-Z]+/i)?.[0].toUpperCase() || ''].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  async function rowsFromXlsx(file) {
    if (!window.JSZip) throw new Error('本地 Excel 解析组件未加载，请刷新页面');
    if (file.size > 5 * 1024 * 1024) throw new Error('XLSX 文件超过 5 MB，请拆分后导入');
    const zip = await JSZip.loadAsync(file);
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const workbook = zip.file('xl/workbook.xml'), rels = zip.file('xl/_rels/workbook.xml.rels');
    if (workbook && rels) {
      const first = xml(await workbook.async('string')).getElementsByTagName('sheet')[0];
      const relId = first?.getAttribute('r:id');
      const relation = [...xml(await rels.async('string')).getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === relId);
      const target = relation?.getAttribute('Target');
      if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    }
    const sheet = zip.file(sheetPath);
    if (!sheet) throw new Error('未找到第一个工作表；请检查 Excel 文件');
    const sheetText = await sheet.async('string');
    if (sheetText.length > 2 * 1024 * 1024) throw new Error('工作表数据过大，请拆分后导入');
    const stringsFile = zip.file('xl/sharedStrings.xml');
    const strings = stringsFile ? [...xml(await stringsFile.async('string')).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const doc = xml(sheetText);
    const rows = [...doc.getElementsByTagName('sheetData')[0]?.getElementsByTagName('row') || []];
    if (rows.length > 10000) throw new Error('工作表超过 10000 行，请拆分后导入');
    return rows.map(row => {
      const cells = [];
      for (const cell of row.getElementsByTagName('c')) {
        const index = columnIndex(cell.getAttribute('r') || '');
        if (index < 0 || index > 50) continue;
        const type = cell.getAttribute('t');
        const raw = cell.getElementsByTagName('v')[0]?.textContent ?? '';
        cells[index] = type === 's' ? (strings[Number(raw)] ?? '') : type === 'inlineStr' ? [...cell.getElementsByTagName('t')].map(t => t.textContent).join('') : raw;
      }
      return Array.from({ length: cells.length }, (_, i) => String(cells[i] ?? '').trim());
    }).filter(row => row.some(Boolean));
  }
  async function downloadTemplate(entity, year) {
    if (!window.JSZip) throw new Error('本地 Excel 组件未加载，请刷新页面');
    const zip = new JSZip();
    const cell = (ref, value) => `<c r="${ref}" t="inlineStr"><is><t>${esc(value)}</t></is></c>`;
    const rows = [`<row r="1">${cell('A1','类目')}${cell('B1','日期')}${cell('C1','数值')}</row>`];
    for (let month = 1; month <= 12; month++) {
      const row = month + 1;
      rows.push(`<row r="${row}">${cell(`A${row}`,entity)}${cell(`B${row}`,`${year}-${String(month).padStart(2,'0')}`)}</row>`);
    }
    zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    zip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="趋势数据" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
    zip.file('xl/worksheets/sheet1.xml',`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join('')}</sheetData></worksheet>`);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `趋势导入模板_${year}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  window.TrendWorkbook = { rowsFromXlsx, downloadTemplate };
})();

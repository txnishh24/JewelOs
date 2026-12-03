// renderSettingsPlan() removed with the Plan settings tab. It rendered a tier
// badge and a locked/unlocked feature list; there is one product at one price,
// and whether a shop can work is decided by paidUntil, not by tier.

// ── PDF REPORT EXPORT ─────────────────────────────────────────────────
function showPdfReport(){
  if(!canSeeProfit()){ toast('Only the owner can open the business report (it carries profit and stock value)'); return; }
  var now   = new Date();
  var year  = now.getFullYear();
  var month = now.getMonth();
  var mName = ['January','February','March','April','May','June','July','August','September','October','November','December'][month];
  var thisM = calcMonthProfit(year,month);
  var allT  = calcAllTimeProfit();
  var _pv = function(v){ return shopHasNoCosts() ? NO_COST_MSG : v; };   // R33: no product has a cost: say so, not Rs 0
  var shopName = escHtml(SAAS.shop?SAAS.shop.name:'My Shop'); // HTML-only in this report
  var pending  = S.sales.reduce(function(s,x){return s+calcSaleTotals(x).bal;},0);
  var girviTot = (S.girvi||[]).filter(function(g){return !g._deleted && g.status!=='closed';}).reduce(function(s,g){return s+girviOutstanding(g);},0);

  var html =
    '<div style="font-family:Arial,sans-serif;color:#111;max-width:580px;margin:0 auto;">'+
    // Header
    '<div style="text-align:center;border-bottom:2px solid var(--gold);padding-bottom:16px;margin-bottom:20px;">'+
      '<div style="font-size:24px;font-weight:800;color:var(--gold);">'+shopName+'</div>'+
      '<div style="font-size:13px;color:#666;margin-top:4px;">Monthly Business Report — '+mName+' '+year+'</div>'+
      '<div style="font-size:11px;color:#999;">Generated: '+now.toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})+'</div>'+
    '</div>'+
    // P&L
    '<div style="margin-bottom:20px;">'+
      '<h3 style="font-size:14px;font-weight:700;color:#333;border-bottom:1px solid #eee;padding-bottom:6px;margin-bottom:10px;">P&L Summary — '+mName+'</h3>'+
      pdfRow('Total Revenue',      fmt(thisM.revenue),'var(--gold)',true)+
      (mixedCostNote(thisM) ? pdfRow(mixedCostNote(thisM), '(−) '+fmt(Math.round(thisM.noCostRev)), 'var(--warning)', false) : '')+   // R34 C
      pdfRow('Metal Cost',         _pv(fmt(thisM.cost)),   'var(--danger)',false)+
      pdfRow(mixedCostNote(thisM) ? 'GST (costed sales)' : 'GST Collected', fmt(thisM.gst-(thisM.noCostGst||0)), '#666', false)+
      '<div style="border-top:2px solid #eee;margin:8px 0;"></div>'+
      pdfRow('Gross Profit',       _pv(fmt(thisM.profit)), 'var(--gold)',true)+
      pdfRow('Operating Expenses', '(−) '+fmt(thisM.expenses.total), 'var(--danger)',false)+
      '<div style="border-top:2px solid #eee;margin:8px 0;"></div>'+
      pdfRow('Net Profit',         _pv(fmt(thisM.netProfit)), thisM.netProfit>=0?'var(--success)':'var(--danger)',true)+
      pdfRow('Gross margin',       _pv(thisM.margin.toFixed(1)+'%'), 'var(--success)',false)+
      pdfRow('Bills This Month',   thisM.count+' invoices','#666',false)+
    '</div>'+
    // Capital
    '<div style="margin-bottom:20px;">'+
      '<h3 style="font-size:14px;font-weight:700;color:#333;border-bottom:1px solid #eee;padding-bottom:6px;margin-bottom:10px;">Capital Status</h3>'+
      pdfRow('Stock Value',        fmt(stockGV()+stockSV()), 'var(--gold)',false)+
      pdfRow('Credit Outstanding', fmt(pending),  'var(--danger)',false)+
      pdfRow('Girvi Exposure',     fmt(girviTot), 'var(--warning)',false)+
      '<div style="border-top:2px solid #eee;margin:8px 0;"></div>'+
      pdfRow('Total Capital Stuck',fmt(pending+girviTot),'var(--danger)',true)+
    '</div>'+
    // All-time
    '<div style="margin-bottom:20px;">'+
      '<h3 style="font-size:14px;font-weight:700;color:#333;border-bottom:1px solid #eee;padding-bottom:6px;margin-bottom:10px;">All-Time Summary</h3>'+
      pdfRow('Total Revenue',  fmt(allT.revenue), 'var(--gold)',false)+
      (mixedCostNote(allT) ? pdfRow(mixedCostNote(allT), '(−) '+fmt(Math.round(allT.noCostRev)), 'var(--warning)', false) : '')+   // R34 C
      pdfRow('Gross Profit',   _pv(fmt(allT.profit)),  'var(--gold)',false)+
      pdfRow('Operating Expenses', '(−) '+fmt(allT.expenses.total), 'var(--danger)',false)+
      pdfRow('Net Profit',     _pv(fmt(allT.netProfit)), allT.netProfit>=0?'var(--success)':'var(--danger)',true)+
      pdfRow('Gross margin',   _pv(allT.margin.toFixed(1)+'%'),'var(--success)',false)+
      pdfRow('Total Sales',    S.sales.length+' invoices','#666',false)+
    '</div>'+
    // Top customers
    '<div style="margin-bottom:20px;">'+
      '<h3 style="font-size:14px;font-weight:700;color:#333;border-bottom:1px solid #eee;padding-bottom:6px;margin-bottom:10px;">Top 5 Customers (All Time)</h3>'+
      (function(){
        var cm = buildCustMap ? buildCustMap() : {};
        var custs = Object.values(cm).map(function(c){
          return {name:c.name,rev:c.sales.reduce(function(s,x){return s+(calcSaleTotals(x).grand-calcRefundAdj(x).amount);},0),count:c.sales.length}; // H2: net of refunds
        }).sort(function(a,b){return b.rev-a.rev;}).slice(0,5);
        return custs.map(function(c,i){
          // c.name is free-typed by staff and reaches this via innerHTML
          // (below) then document.write in printPdfPreview's new window --
          // that window is same-origin (window.open('','_blank')) with full
          // localStorage access, so an unescaped name is a stored-XSS path
          // straight to the session token (9 Oct critical remediation).
          return pdfRow((i+1)+'. '+escHtml(c.name), fmt(c.rev)+' ('+plural(c.count,'order')+')','#333',false);
        }).join('');
      }())+
    '</div>'+
    '<div style="text-align:center;font-size:11px;color:#999;border-top:1px solid #eee;padding-top:12px;">'+
      'Generated by JewelOS &bull; jewelos.app &bull; '+shopName+
    '</div>'+
    '</div>';

  var body = document.getElementById('pdf-preview-body');
  if(body) body.innerHTML = html;
  document.getElementById('pdf-preview-modal').style.display='block';
}

function pdfRow(label, val, color, bold){
  return '<div style="display:flex;justify-content:space-between;padding:5px 0;font-size:12px;'+(bold?'font-weight:700;':'')+'">'+'<span>'+label+'</span><span style="color:'+color+';">'+val+'</span></div>';
}

function printPdfPreview(){
  var body = document.getElementById('pdf-preview-body');
  if(!body) return;
  var w = window.open('','_blank');
  w.document.write('<html><head><title>'+escHtml((SAAS.shop?SAAS.shop.name:'JewelOS')+' Report')+'</title>'+
    '<style>body{font-family:Arial,sans-serif;margin:20px;}@media print{.no-print{display:none;}}</style>'+
    '</head><body>'+body.innerHTML+'</body></html>');
  w.document.close();
  w.focus();
  setTimeout(function(){w.print();},500);
  saasActivityLog('export','PDF report printed');
}

// ── CSV EXPORT ────────────────────────────────────────────────────────
function exportCSV(){
  var _showP = canSeeProfit();   // R26: no Profit column for a manager or staff
  var rows = [['Invoice','Date','Customer','Phone','Items','Weight(g)','Total','Paid','Balance','GST'].concat(_showP ? ['Profit'] : [])];
  S.sales.forEach(function(s){
    var t=calcSaleTotals(s); var p=calcSaleProfit(s);
    var wt=(s.items||[]).reduce(function(a,i){return a+i.weight*(i.qty||1);},0);
    rows.push([
      s.invNo, s.date, s.customer, s.phone||'',
      (s.items||[]).map(function(i){return i.name;}).join('; '),
      wt.toFixed(2), Math.round(t.grand), Math.round(t.adv),
      Math.round(t.bal), Math.round(t.gstAmt)
    ].concat(_showP ? [p.costMissing ? 'cost missing' : Math.round(p.profit)] : []));
  });
  var csv = rows.map(function(r){return r.map(csvCell).join(',');}).join('\n');
  var blob = new Blob([csv],{type:'text/csv'});
  var url  = URL.createObjectURL(blob);
  var a    = document.createElement('a');
  a.href   = url;
  a.download= ((SAAS.shop?SAAS.shop.name:'JewelOS').replace(/\s+/g,'-'))+'-sales-'+dbDayKey(new Date())+'.csv';
  a.click();
  URL.revokeObjectURL(url);
  saasActivityLog('export','Sales CSV exported ('+S.sales.length+' rows)');
  toast('\u2713 CSV downloaded!');
}

// ── EXPORT EVERYTHING TO ONE EXCEL FILE (one sheet per topic) ───────────────
// Built here with no library: an .xlsx is a zip of small XML files, and a zip with no compression is easy to write.
// Works offline. Text cells are stored as plain text, so a name that starts with = or + can never run as a formula.
var _crcTable = null;
function xlCrc32(bytes){
  if(!_crcTable){ _crcTable = []; for(var n = 0; n < 256; n++){ var c = n; for(var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); _crcTable[n] = c >>> 0; } }
  var crc = 0xFFFFFFFF;
  for(var i = 0; i < bytes.length; i++) crc = _crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
// files: [{name, text}]  ->  Uint8Array of a stored (uncompressed) zip
function xlZip(files){
  var enc = new TextEncoder(), parts = [], central = [], offset = 0;
  function u16(v){ return [v & 255, (v >>> 8) & 255]; }
  function u32(v){ return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  files.forEach(function(f){
    var name = enc.encode(f.name), data = enc.encode(f.text), crc = xlCrc32(data);
    var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
    parts.push(new Uint8Array(local), name, data);
    central.push({ name:name, crc:crc, size:data.length, offset:offset });
    offset += local.length + name.length + data.length;
  });
  var cdStart = offset, cdSize = 0;
  central.forEach(function(c){
    var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c.crc), u32(c.size), u32(c.size), u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
    parts.push(new Uint8Array(h), c.name); cdSize += h.length + c.name.length;
  });
  parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(cdStart), u16(0))));
  var total = 0; parts.forEach(function(p){ total += p.length; });
  var out = new Uint8Array(total), pos = 0;
  parts.forEach(function(p){ out.set(p, pos); pos += p.length; });
  return out;
}
function xlEsc(v){ return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function xlColName(i){ var s = ''; i++; while(i > 0){ var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
// rows[0] is the header. Numbers stay numbers (sortable, summable); everything else is text.
function xlSheetXml(rows){
  var widths = [], xml = '';
  rows.forEach(function(r, ri){
    xml += '<row r="' + (ri + 1) + '">';
    r.forEach(function(v, ci){
      var ref = xlColName(ci) + (ri + 1), len;
      if(v === null || v === undefined || v === ''){ len = 0; }
      else if(typeof v === 'number' && isFinite(v)){ xml += '<c r="' + ref + '"' + (ri === 0 ? ' s="1"' : '') + '><v>' + v + '</v></c>'; len = String(v).length; }
      else { var t = xlEsc(v); xml += '<c r="' + ref + '" t="inlineStr"' + (ri === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + t + '</t></is></c>'; len = t.length; }
      widths[ci] = Math.max(widths[ci] || 8, Math.min(len + 2, 42));
    });
    xml += '</row>';
  });
  var cols = '<cols>' + widths.map(function(w, i){ return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    cols + '<sheetData>' + xml + '</sheetData></worksheet>';
}
// sheets: [{name, rows}]  ->  Uint8Array (.xlsx)
function xlWorkbookBytes(sheets){
  var names = sheets.map(function(s){ return String(s.name).replace(/[\\\/\?\*\[\]:]/g, '-').slice(0, 31); });
  var files = [
    { name:'[Content_Types].xml', text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function(s, i){ return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' },
    { name:'_rels/.rels', text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name:'xl/workbook.xml', text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map(function(n, i){ return '<sheet name="' + xlEsc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' },
    { name:'xl/_rels/workbook.xml.rels', text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function(s, i){ return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name:'xl/styles.xml', text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3E7C9"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' }
  ];
  sheets.forEach(function(s, i){ files.push({ name:'xl/worksheets/sheet' + (i + 1) + '.xml', text:xlSheetXml(s.rows) }); });
  return xlZip(files);
}

// What goes in the workbook. Owner only: it carries profit, cost, supplier and loan figures.
function exportSheetsData(){
  var money = function(n){ return Math.round((parseFloat(n) || 0) * 100) / 100; };
  var day = function(v){ return v ? String(v).slice(0, 10) : ''; };
  var sheets = [];
  function failed(topic, e){ sheets.push({ name:topic + ' (failed)', rows:[['This part could not be exported'], [String(e && e.message || e)]] }); }
  try{
  // Sales + their lines
  var sales = [['Invoice', 'Date', 'Customer', 'Phone', 'Bill type', 'Items', 'Weight (g)', 'Subtotal', 'Discount', 'GST', 'Total', 'Paid', 'Balance', 'Payment mode', 'Profit']];
  var lines = [['Invoice', 'Date', 'Customer', 'Item', 'Metal', 'Purity', 'Qty', 'Weight (g)', 'Rate / g', 'Making', 'Stone', 'HUID']];
  (S.sales || []).forEach(function(s){
    var t = calcSaleTotals(s), p = calcSaleProfit(s);
    var wt = (s.items || []).reduce(function(a, i){ return a + (parseFloat(i.weight) || 0) * (parseInt(i.qty) || 1); }, 0);
    sales.push([s.invNo, day(s.date), s.customer, s.phone || '', s.billType || '', (s.items || []).map(function(i){ return i.name; }).join('; '), money(wt), money(t.sub), money(t.disc), money(t.gstAmt), money(t.grand), money(t.adv), money(t.bal), salePayModes(s), p.costMissing ? 'cost missing' : money(p.profit)]);
    (s.items || []).forEach(function(i){ lines.push([s.invNo, day(s.date), s.customer, i.name, i.metal || '', i.purity || '', parseInt(i.qty) || 1, money(i.weight), money(getItemRate(i)), money(i.making), money(i.diamond || i.stoneCharges), i.huid || '']); });
  });
  sheets.push({ name:'Sales', rows:sales }, { name:'Sale items', rows:lines });
  }catch(e){ failed('Sales', e); }
  try{
  // Customers
  var cust = [['Name', 'Phone', 'Address', 'GSTIN', 'Email', 'Bills', 'Total bought', 'Paid', 'Balance due', 'Girvi loans', 'Girvi outstanding']];
  (S.customers || []).forEach(function(c){
    var f = calcCustomerFinancials(c.name, c.phone);
    cust.push([c.name, c.phone || '', c.addr || '', c.gstin || '', c.email || '', f.salesCount, money(f.totalPurchased), money(f.totalPaid), money(f.totalCredit), f.girviCount, money(f.girviExposure)]);
  });
  sheets.push({ name:'Customers', rows:cust });
  }catch(e){ failed('Customers', e); }
  try{
  // Stock
  var stock = [['SKU', 'Name', 'Category', 'Metal', 'Purity', 'Gross (g)', 'Net (g)', 'Stone (g)', 'Qty', 'HUID', 'Status', 'Cost rate', 'Making rate', 'Market value']];
  (S.products || []).forEach(function(p){
    stock.push([p.sku || '', p.name || '', p.cat || '', p.metal || '', p.purity || '', money(p.weight), money(p.netWeight), money(p.stoneWt), p.qty == null ? 1 : p.qty, p.huid || '', p.status || '', money(p.costRate), money(p.mcRate), money(mktVal(p))]);
  });
  sheets.push({ name:'Stock', rows:stock });
  }catch(e){ failed('Stock', e); }
  try{
  // Purchases, supplier payments, supplier totals
  var pur = [['Bill no', 'Date', 'Supplier', 'Supplier invoice', 'Total', 'Paid', 'Pending', 'Status']];
  var spay = [['Bill no', 'Supplier', 'Date', 'Type', 'Mode', 'Amount', 'Reference']];
  var sup = {};
  (S.purchases || []).forEach(function(b){
    var b0 = b; b = Object.assign({}, b0); pbRecalc(b);   // worked out on a copy: an export must not change the shop's data
    pur.push([b.billNo || '', day(b.date), b.supplier || '', b.supplierInvoiceNo || '', money(b.totalAmount), money(b.totalPaid), money(b.pendingAmount), b.paymentStatus || '']);
    if((parseFloat(b.amountPaid) || 0) > 0) spay.push([b.billNo || '', b.supplier || '', day(b.date), 'At billing', '', money(b.amountPaid), '']);
    (b.supplierPayments || []).forEach(function(p){ spay.push([b.billNo || '', b.supplier || '', day(p.date), p.type === 'reversal' ? 'Reversal' : 'Payment', p.mode || '', money(p.type === 'reversal' ? -p.amount : p.amount), p.ref || '']); });
    var k = pbSupplierKey(b); sup[k] = sup[k] || { bills:0, total:0, paid:0, pending:0 };
    sup[k].bills++; sup[k].total += b.totalAmount || 0; sup[k].paid += b.totalPaid || 0; sup[k].pending += b.pendingAmount || 0;
  });
  var supRows = [['Supplier', 'Bills', 'Total bought', 'Paid', 'Pending']];
  Object.keys(sup).forEach(function(k){ supRows.push([k, sup[k].bills, money(sup[k].total), money(sup[k].paid), money(sup[k].pending)]); });
  sheets.push({ name:'Purchases', rows:pur }, { name:'Supplier payments', rows:spay }, { name:'Suppliers', rows:supRows });
  }catch(e){ failed('Purchases', e); }
  try{
  // Orders
  var ord = [['Order no', 'Created', 'Customer', 'Phone', 'Status', 'Delivery', 'Quote', 'Advance', 'Balance', 'Items']];
  (S.orders || []).forEach(function(o){
    var adv = ordAdvance(o);
    ord.push([o.ordNo || '', day(o.createdAt), o.customer || '', o.phone || '', o.status || '', day(o.delivery), money(o.quote), money(adv), money(Math.max(0, (parseFloat(o.quote) || 0) - adv)), (o.items || []).map(function(i){ return i.desc; }).join('; ')]);
  });
  sheets.push({ name:'Orders', rows:ord });
  }catch(e){ failed('Orders', e); }
  try{
  // Girvi + its payments
  var gv = [['Loan no', 'Customer', 'Phone', 'Start', 'Principal', 'Rate', 'Per', 'Status', 'Outstanding', 'Interest still due', 'Interest paid', 'Financier', 'Financier rate']];
  var gp = [['Loan no', 'Customer', 'Date', 'Type', 'Mode', 'Amount', 'Interest part', 'Principal part']];
  (S.girvi || []).forEach(function(g){
    if(g._deleted) return;
    var ls = girviLedgerState(g);
    gv.push([g.grvNo || '', g.customer || '', g.phone || '', day(g.startDate), money(g.principal), parseFloat(g.interestRate) || 0, g.rateType || '', g.status || '', money(ls.outstanding), money(ls.interestAccrued), money(ls.totalInterestPaid), g.financerName || '', g.financerName ? (finRateText(g.financerRate, g.financerRateType)) : '']);
    ls.payments.forEach(function(p){ gp.push([g.grvNo || '', g.customer || '', day(p.date || p.ts), p.type || 'payment', p.mode || '', money(p.amount), money(p.interestPortion), money(p.principalPortion)]); });
  });
  sheets.push({ name:'Girvi', rows:gv }, { name:'Girvi payments', rows:gp });
  }catch(e){ failed('Girvi', e); }
  try{
  // Financiers
  var fin = [['Financier', 'Phone', 'Usual rate', 'Active loans', 'Principal with them', 'Interest owed', 'Paid to them', 'Still to pay']];
  finList().forEach(function(f){ var s = finStats(f); fin.push([f.name, f.phone || '', finRateText(f.rate, f.rateType), s.active, money(s.principalOut), money(s.accrued), money(s.paid), money(s.due)]); });
  sheets.push({ name:'Financiers', rows:fin });
  }catch(e){ failed('Financiers', e); }
  try{
  // Day Book (credits = money in, debits = money out) and money accounts
  var db = [['Date', 'Credit / Debit', 'Amount', 'What for', 'Category', 'Account', 'Person', 'Entered by', 'Voided']];
  var accName = function(id){ return id ? dbAccountName(id) : 'Cash'; };
  ((S.dayBook && S.dayBook.entries) || []).slice().sort(function(a, b){ return String(a.date).localeCompare(String(b.date)); }).forEach(function(e){
    db.push([e.date, e.dir === 'in' ? 'Credit' : 'Debit', money(e.amount), e.note || '', (DB_CATS[e.cat] ? DB_CATS[e.cat].label : e.cat) || '', accName(e.acct), e.party ? (e.party.name || e.party.phone || '') : '', e.by || '', e.voided ? 'Yes' : '']);
  });
  var acc = [['Account', 'Opening balance', 'Balance now']];
  ((S.dayBook && S.dayBook.accounts) || []).forEach(function(a){ acc.push([a.name, money(a.opening), money(dbAccountBalance(a.id))]); });
  sheets.push({ name:'Day Book', rows:db }, { name:'Money accounts', rows:acc });
  }catch(e){ failed('Day Book', e); }
  return sheets;
}
var _xlExportBusy = false;
function exportAllExcel(){
  if(!ownerGate()) return;
  if(_xlExportBusy) return;
  _xlExportBusy = true;
  var btn = document.getElementById('xl-export-btn');
  if(btn){ btn.disabled = true; btn.textContent = 'Preparing your workbook...'; }
  // a short pause so the button change paints before the (synchronous) build starts on a big shop
  setTimeout(function(){
    try{
      var sheets = exportSheetsData(), bytes = xlWorkbookBytes(sheets);
      var blob = new Blob([bytes], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = ((SAAS.shop ? SAAS.shop.name : 'JewelOS').replace(/\s+/g, '-')) + '-all-data-' + dbDayKey(new Date()) + '.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 3000);
      var rowsTotal = sheets.reduce(function(n, s){ return n + s.rows.length - 1; }, 0);
      saasActivityLog('export', 'Excel export: ' + sheets.length + ' sheets, ' + rowsTotal + ' rows');
      toast('Excel file ready: ' + sheets.length + ' sheets, ' + rowsTotal + ' rows');
    }catch(e){
      toast('Could not build the Excel file. Use Export CSV for sales.');
    }
    _xlExportBusy = false;
    if(btn){ btn.disabled = false; btn.textContent = 'Export everything (Excel)'; }
  }, 60);
}

// ── ONBOARDING WIZARD — REMOVED 17 Sep ────────────────────────────────
// A modal wizard used to open over the dashboard 1.2s after a new shop's
// first boot. It rendered empty and could not be closed: its only renderer
// call was renderWizardStep(), which belongs to the GIRVI form below and
// writes into gf-* elements, so #wizard-progress and #wizard-steps were
// never filled and no dismiss control was ever drawn. Because the name
// resolved to a real function, scope.js could not see it was the wrong one.
// Removed rather than finished: renderOnboarding() in 06-inventory-stock.js
// already covers the same ground (rates, first product, first sale) plus a
// change-your-default-PIN nudge, tracks completion from S rather than from
// clicking Next, and sits inline on the dashboard instead of covering it —
// which is what this modal was doing to it.
// checkUpgradeNudge() removed. It told a shop it was on Free and should
// upgrade to Basic for unlimited products — none of which is true any more.
// The upgrade-nudge layer that used to wrap renderDash is gone with the nudges.

// ─── END GROWTH LAYER v11 ───


// ══════════════════════════════════════════════════════════════════════
// ─── GIRVI ENGINE v12 — Daily Collection Assistant ───────────────────
// Premium rebuild: wizard form, smart list, hinglish WA messages,
// live interest preview, LTV, penalty, renewal, risk intelligence
// ══════════════════════════════════════════════════════════════════════

// ── WIZARD STATE ──────────────────────────────────────────────────────
var GF_STEP        = 1;
var GF_MAX_STEPS   = 5;
var GF_EDIT_ID     = null;
var GF_ITEM_TYPE   = 'Ring';
var GF_ITEMS          = [];
var _gfSuggestedLoan  = 0; // suggested 70% LTV loan amount
var GF_STEP_LABELS = ['Customer Details','Items Pledged','Ornament Photos','Loan Terms','Review & Create'];
var GF_ITEM_TYPES  = [
  {icon:'💍',label:'Ring'},{icon:'⛓',label:'Chain'},{icon:'🔘',label:'Bangle'},
  {icon:'📿',label:'Necklace'},{icon:'✨',label:'Earring'},{icon:'⌚',label:'Watch'},
  {icon:'🏅',label:'Coin'},{icon:'🎁',label:'Set'},{icon:'📦',label:'Other'}
];

function gfGetRate(metal, purity){
  if(!S.rates) return 0;
  if(metal==='silver') return S.rates.sil||95;
  if(purity==='24K') return S.rates.g24||7800;
  if(purity==='22K') return S.rates.g22||7200;
  if(purity==='18K') return S.rates.g18||5900;
  if(purity==='14K') return S.rates.g14||4600;
  return S.rates.g22||7200;
}

function gfItemMktVal(item){
  var wt = girviItemWt(item);
  if(!wt) return 0;
  return gfGetRate(item.metal||'gold', item.purity||'22K') * wt * (parseInt(item.qty)||1);
}

function gfRenderItemCard(idx){
  var item = GF_ITEMS[idx];
  if(!item) return '';
  var mktVal = gfItemMktVal(item);
  var purities = item.metal==='silver' ? ['999','925','800','Other'] : ['24K','22K','20K','18K','14K','Other'];
  var purOpts  = purities.map(function(p){ return '<option'+(p===item.purity?' selected':'')+'>'+p+'</option>'; }).join('');
  var metOpts  = [['gold','Gold'],['silver','Silver'],['diamond','Diamond'],['other','Other']].map(function(m){
    return '<option value="'+m[0]+'"'+(m[0]===item.metal?' selected':'')+'>'+m[1]+'</option>';
  }).join('');
  var typePills = GF_ITEM_TYPES.map(function(t){
    var act = t.label===(item.type||'Ring');
    return '<button data-idx="'+idx+'" data-type="'+t.label+'" onclick="gfSetItemType(parseInt(this.dataset.idx),this.dataset.type)" '+
      'style="padding:5px 10px;border-radius:100px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit;'+
      'border:1px solid '+(act?'var(--gold)':'var(--border)')+';background:'+(act?'rgba(179,146,87,.15)':'transparent')+';'+
      'color:'+(act?'var(--gold-dark)':'var(--text2)')+';">'+t.icon+' '+t.label+'</button>';
  }).join('');
  return '<div id="gf-item-card-'+idx+'" style="background:var(--card1);border:1.5px solid rgba(179,146,87,.22);border-radius:13px;padding:12px;margin-bottom:10px;">'+
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;">'+
      '<span style="font-size:var(--text-xs);font-weight:700;color:var(--gold-dark);text-transform:uppercase;letter-spacing:.07em;">Item '+(idx+1)+'</span>'+
      (GF_ITEMS.length>1?'<button onclick="gfRemoveItem('+idx+')" style="padding:2px 10px;border-radius:var(--radius-pill);border:1px solid rgba(168,49,42,.3);background:var(--danger-soft);color:var(--danger);font-size:11px;font-weight:600;cursor:pointer;font-family:inherit;">&#10005; Remove</button>':'')+
    '</div>'+
    '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:9px;">'+typePills+'</div>'+
    '<div style="margin-bottom:8px;">'+
      '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Description</div>'+
      '<input type="text" placeholder="e.g. Ladies 22K gold chain with pendant" value="'+escHtml(item.desc||'')+'" '+
        'data-idx="'+idx+'" oninput="GF_ITEMS[parseInt(this.dataset.idx)].desc=this.value;" '+
        'style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:13px;font-family:inherit;outline:none;">'+
    '</div>'+
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">'+
      '<div>'+
        '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Metal</div>'+
        '<select data-idx="'+idx+'" onchange="gfSetItemMetal(parseInt(this.dataset.idx),this.value)" style="width:100%;padding:9px 10px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:13px;font-family:inherit;outline:none;">'+metOpts+'</select>'+
      '</div>'+
      '<div>'+
        '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Purity</div>'+
        '<select data-idx="'+idx+'" onchange="GF_ITEMS[parseInt(this.dataset.idx)].purity=this.value;gfUpdateSummary();" style="width:100%;padding:9px 10px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:13px;font-family:inherit;outline:none;">'+purOpts+'</select>'+
      '</div>'+
    '</div>'+
    '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">'+
      '<div>'+
        '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Gross Wt (g)</div>'+
        '<input type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal" value="'+(item.grossWt||'')+'" '+
          'data-idx="'+idx+'" oninput="GF_ITEMS[parseInt(this.dataset.idx)].grossWt=parseFloat(this.value)||0;gfUpdateSummary();" '+
          'style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:15px;font-family:inherit;font-weight:700;outline:none;">'+
      '</div>'+
      '<div>'+
        '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Net Wt (g)</div>'+
        '<input type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal" value="'+(item.netWt||'')+'" '+
          'data-idx="'+idx+'" oninput="GF_ITEMS[parseInt(this.dataset.idx)].netWt=parseFloat(this.value)||0;" '+
          'style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:14px;font-family:inherit;font-weight:600;outline:none;">'+
      '</div>'+
      '<div>'+
        '<div style="font-size:var(--text-xs);color:var(--gold-dark);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Pieces</div>'+
        '<input type="number" min="1" value="'+(item.qty||1)+'" '+
          'data-idx="'+idx+'" oninput="GF_ITEMS[parseInt(this.dataset.idx)].qty=parseInt(this.value)||1;gfUpdateSummary();" '+
          'style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:9px;border:1.5px solid rgba(179,146,87,.3);background:var(--bg);color:var(--ink);font-size:15px;font-family:inherit;font-weight:700;outline:none;">'+
      '</div>'+
    '</div>'+
    (mktVal>0?'<div style="margin-top:8px;padding:6px 10px;background:rgba(179,146,87,.07);border-radius:8px;display:flex;justify-content:space-between;align-items:center;">'+
      '<span style="font-size:11px;color:var(--text3);">Market value</span>'+
      '<span style="font-size:13px;font-weight:700;color:var(--gold-dark);">&#8377;'+Math.round(mktVal).toLocaleString('en-IN')+'</span></div>':'')+
  '</div>';
}

function gfRenderItems(){
  var el = document.getElementById('gf-items-list');
  if(!el) return;
  if(!GF_ITEMS.length) GF_ITEMS = [{type:'Ring',metal:'gold',purity:'22K',grossWt:0,netWt:0,qty:1,desc:''}];
  el.innerHTML = GF_ITEMS.map(function(_,i){ return gfRenderItemCard(i); }).join('');
  gfUpdateSummary();
}

function gfAddItem(){
  GF_ITEMS.push({type:'Ring',metal:'gold',purity:'22K',grossWt:0,netWt:0,qty:1,desc:''});
  gfRenderItems();
  setTimeout(function(){
    var list=document.getElementById('gf-items-list');
    if(list&&list.lastElementChild) list.lastElementChild.scrollIntoView({behavior:'smooth',block:'center'});
  },80);
}

function gfRemoveItem(idx){
  if(GF_ITEMS.length<=1){toast('At least one item required');return;}
  GF_ITEMS.splice(idx,1);
  gfRenderItems();
}

function gfSetItemType(idx,type){
  if(!GF_ITEMS[idx]) return;
  GF_ITEMS[idx].type=type;
  gfRenderItems();
}

function gfSetItemMetal(idx,metal){
  if(!GF_ITEMS[idx]) return;
  GF_ITEMS[idx].metal=metal;
  GF_ITEMS[idx].purity=metal==='silver'?'999':'22K';
  gfRenderItems();
}

function gfUpdateSummary(){
  var totalWt=0,totalMkt=0;
  GF_ITEMS.forEach(function(item){
    totalWt  +=(parseFloat(item.grossWt)||0)*(parseInt(item.qty)||1);
    totalMkt +=gfItemMktVal(item);
  });
  var suggested=Math.round(totalMkt*0.70/100)*100;
  _gfSuggestedLoan=suggested;
  var el=document.getElementById('gf-items-summary');
  if(el) el.style.display=totalMkt>0?'':'none';
  var ti=document.getElementById('gf-total-items');   if(ti) ti.textContent=GF_ITEMS.length;
  var tw=document.getElementById('gf-total-weight');  if(tw) tw.textContent=totalWt.toFixed(2)+'g';
  var tm=document.getElementById('gf-total-mktval');  if(tm) tm.textContent='\u20b9'+Math.round(totalMkt).toLocaleString('en-IN');
  var sl=document.getElementById('gf-suggested-loan');if(sl) sl.textContent='\u20b9'+suggested.toLocaleString('en-IN');
  if(GF_STEP===4) girviAutoCalc();
}

function gfUseSuggestedLoan(){
  var el=document.getElementById('gf-principal');
  if(el&&_gfSuggestedLoan>0){
    el.value=_gfSuggestedLoan;
    girviAutoCalc();
    toast('\u2705 Loan set to \u20b9'+_gfSuggestedLoan.toLocaleString('en-IN')+' (70% LTV)');
    GF_STEP=4; renderWizardStep();
  }
}

// Optional day-by-day statement: at each payment, how much principal and interest stood due that day,
// what the payment cleared, and what was left. Read-only view over girviLedgerState (the interest engine is untouched).
function girviStatementHtml(g){
  var st = girviLedgerState(g);
  if(!st.payments.length) return '';
  function m(n){ return '\u20b9'+Math.round(n||0).toLocaleString('en-IN'); }
  function cell(t){ return '<td style="padding:5px 6px;text-align:right;white-space:nowrap;">'+t+'</td>'; }
  var rows = '<tr style="background:var(--card2);"><td style="padding:5px 6px;">'+fmtDate(g.startDate)+'</td><td style="padding:5px 6px;">Loan given</td>'+
    cell(m(g.principal))+cell('-')+cell('-')+cell('-')+cell('-')+cell(m(g.principal))+cell('-')+'</tr>';
  st.payments.forEach(function(p){
    var isUp = (p.type === 'topup' || p.type === 'refund' || p.type === 'penalty');
    rows += '<tr style="border-top:1px solid var(--border);"><td style="padding:5px 6px;">'+fmtDate(p.date||p.ts)+'</td>'+
      '<td style="padding:5px 6px;">'+escHtml(girviPayLabel(p))+'</td>'+
      cell(m(p.principalBefore))+cell(m(p.interestBefore))+
      cell((isUp?'+':'-')+m(p.amount))+
      cell(isUp ? '-' : m(p.interestPortion))+cell(isUp ? '-' : m(p.principalPortion))+
      cell('<b>'+m(p.principalAfter)+'</b>')+cell(m(p.interestAfter))+'</tr>';
  });
  rows += '<tr style="border-top:2px solid var(--border2);"><td style="padding:5px 6px;">Today</td><td style="padding:5px 6px;">Still owed</td>'+
    cell('-')+cell('-')+cell('-')+cell('-')+cell('-')+cell('<b>'+m(st.principal)+'</b>')+cell('<b>'+m(st.interestAccrued)+'</b>')+'</tr>';
  return '<details style="margin-bottom:14px;"><summary style="font-size:12px;font-weight:700;color:var(--gold-dark);cursor:pointer;padding:6px 0;">Day-by-day statement (principal and interest at each payment)</summary>'+
    '<div style="overflow-x:auto;margin-top:8px;"><table style="border-collapse:collapse;font-size:11px;min-width:560px;width:100%;">'+
    '<thead><tr style="text-align:right;color:var(--text3);"><th style="padding:5px 6px;text-align:left;">Date</th><th style="padding:5px 6px;text-align:left;">Event</th><th>Principal then</th><th>Interest then</th><th>Amount</th><th>Interest cleared</th><th>Principal cleared</th><th>Principal left</th><th>Interest left</th></tr></thead>'+
    '<tbody>'+rows+'</tbody></table></div></details>';
}

// ── FINANCIERS (owner only) ───────────────────────────────────────────────
// A financier is someone the shop borrows from, at a lower rate, against a customer's pledged item.
// The list lives in S.girviCfg.financiers (saved and backed up with the Girvi settings). A loan points at
// its financier with g.financerId; the old g.financerName / financerRate / financerRateType fields stay
// and still drive girviMargin(). The profile below is a live view of those loans, never a copy, so it
// cannot drift when the customer pays.
function finUid(){ return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }
function finList(){
  if(!S.girviCfg) S.girviCfg = {};
  if(!Array.isArray(S.girviCfg.financiers)) S.girviCfg.financiers = [];
  return S.girviCfg.financiers;
}
function finById(id){ return finList().filter(function(f){ return f.id === id; })[0] || null; }
// Finds a financier by name (any case) or creates one. Returns its id, or null for a blank name.
function finEnsure(name, rate, rateType){
  name = String(name || '').trim();
  if(!name) return null;
  var low = name.toLowerCase();
  var f = finList().filter(function(x){ return String(x.name).toLowerCase() === low; })[0];
  if(!f){
    f = { id:finUid(), name:name, phone:'', rate:parseFloat(rate) || 0, rateType:rateType === 'yearly' ? 'yearly' : 'monthly', payments:[], created:new Date().toISOString() };
    finList().push(f);
  }
  return f.id;
}
function girviFinancierId(g){
  if(g.financerId) return g.financerId;
  var n = String(g.financerName || '').trim().toLowerCase();
  if(!n) return null;
  var f = finList().filter(function(x){ return String(x.name).toLowerCase() === n; })[0];
  return f ? f.id : null;
}
function finLoans(f){
  return (S.girvi || []).filter(function(g){ return !g._deleted && girviHasFinancer(g) && girviFinancierId(g) === f.id; });
}
function finRateText(rate, rateType){ return (parseFloat(rate) || 0) + '% ' + (rateType === 'yearly' ? 'per year' : 'per month'); }
// Everything the profile shows, worked out from the loans each time.
function finStats(f){
  var s = { active:0, closed:0, principalOut:0, monthly:0, accrued:0, earned:0, margin:0, paid:0, due:0 };
  finLoans(f).forEach(function(g){
    var ls = girviLedgerState(g);
    var earned = ls.totalInterestPaid + ls.interestAccrued;   // what the customer has paid plus still owes in interest
    var fin = girviFinancerInterestAccrued(g);
    var p = parseFloat(g.principal) || 0;
    if(g.status === 'closed') s.closed++;
    else { s.active++; s.principalOut += p; s.monthly += p * girviFinancerDailyRate(g) * 30; }
    s.accrued += fin; s.earned += earned; s.margin += earned - fin;
  });
  // A payment whose Day Book entry was voided no longer counts as paid.
  s.paid = (f.payments || []).reduce(function(a, x){
    var en = x.entryId ? (((S.dayBook || {}).entries) || []).filter(function(e){ return e.id === x.entryId; })[0] : null;
    return (en && en.voided) ? a : a + (parseFloat(x.amount) || 0);
  }, 0);
  s.due = s.accrued - s.paid;
  return s;
}
function finOverlay(){
  var ov = document.getElementById('fin-modal');
  if(!ov){ ov = document.createElement('div'); ov.id = 'fin-modal'; ov.className = 'modal-overlay'; document.body.appendChild(ov); }
  return ov;
}
function closeFinModal(){ var ov = document.getElementById('fin-modal'); if(ov) ov.classList.remove('open'); }
function finShell(title, body){
  var ov = finOverlay();
  ov.innerHTML = '<div class="gl-wrap"><div class="gl-header"><h2>' + escHtml(title) + '</h2>' +
    '<button class="ge-close" onclick="closeFinModal()">&#10005;</button></div><div class="gl-body">' + body + '</div></div>';
  ov.classList.add('open');
}
function finTile(label, val, color){
  return '<div style="flex:1;min-width:110px;background:var(--card2);border-radius:10px;padding:8px 10px;"><div style="font-size:11px;color:var(--text3);">' + label +
    '</div><div style="font-weight:800;color:' + (color || 'var(--ink)') + ';">' + val + '</div></div>';
}

function openFinanciersModal(){
  if(!isOwner()){ toast('Only the owner can open Financiers'); return; }
  var rows = finList().map(function(f){
    var s = finStats(f);
    return '<div class="card" style="cursor:pointer;margin-bottom:8px;" data-id="' + escHtml(f.id) + '" onclick="openFinancierProfile(this.dataset.id)">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;"><b>' + escHtml(f.name) + '</b><span style="font-size:12px;color:var(--text3);">' + s.active + ' active loan(s)</span></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:12px;">' +
        '<span>With them: <b>' + fmt(s.principalOut) + '</b></span><span>Monthly interest: <b>' + fmt(s.monthly) + '</b></span><span>Still to pay: <b>' + fmt(s.due) + '</b></span></div></div>';
  }).join('');
  finShell('Financiers',
    (rows || '<div style="color:var(--text3);font-size:13px;margin-bottom:12px;">No financiers yet. Add one here, or choose one when you create a loan.</div>') +
    '<div class="card-title" style="margin-top:12px;">Add a financier</div>' +
    '<div class="ge-fg" style="margin-bottom:8px;"><label>Name</label><input id="fin-new-name" placeholder="e.g. DM Saab"/></div>' +
    '<div class="ge-fg" style="margin-bottom:8px;"><label>Phone (optional)</label><input id="fin-new-phone" inputmode="tel"/></div>' +
    '<div style="display:flex;gap:8px;margin-bottom:12px;"><div class="ge-fg" style="flex:1;"><label>Usual rate (%)</label><input id="fin-new-rate" type="number" step="0.1" inputmode="decimal"/></div>' +
    '<div class="ge-fg" style="flex:1;"><label>Per</label><select id="fin-new-rt"><option value="monthly">month</option><option value="yearly">year</option></select></div></div>' +
    '<button class="btn btn-gold" style="width:100%;" onclick="submitNewFinancier()">Add financier</button>');
}
function submitNewFinancier(){
  if(!isOwner()) return;
  var name = (document.getElementById('fin-new-name').value || '').trim();
  if(!name){ toast('Enter the financier name'); return; }
  if(finList().some(function(f){ return String(f.name).toLowerCase() === name.toLowerCase(); })){ toast('That financier already exists'); return; }
  var id = finEnsure(name, document.getElementById('fin-new-rate').value, document.getElementById('fin-new-rt').value);
  finById(id).phone = (document.getElementById('fin-new-phone').value || '').trim();
  saveToCloud(function(err){ if(err){ toast('Could not save, try again'); return; } toast('Financier added'); openFinancierProfile(id); });
}

function openFinancierProfile(id){
  if(!isOwner()) return;
  var f = finById(id); if(!f){ toast('Financier not found'); return; }
  var s = finStats(f), loans = finLoans(f);
  var loanRows = loans.map(function(g){
    var ls = girviLedgerState(g), fin = girviFinancerInterestAccrued(g), earned = ls.totalInterestPaid + ls.interestAccrued;
    var days = girviFinancerDays(g);
    var item = g.item ? ([g.item.type, g.item.purity, (parseFloat(g.item.weight) || 0) ? (g.item.weight + 'g') : ''].filter(function(x){ return x; }).join(' ')) : '';
    return '<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:12px;' + (g.status === 'closed' ? 'opacity:.65;' : '') + '">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;"><b>' + escHtml(g.grvNo || '') + ' &bull; ' + escHtml(g.customer || '') + '</b><span>' + (g.status === 'closed' ? 'Closed' : 'Active') + '</span></div>' +
      (item ? '<div style="color:var(--text3);">' + escHtml(item) + '</div>' : '') +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">' +
        '<span>Loan <b>' + fmt(g.principal) + '</b></span><span>Customer rate <b>' + escHtml(String(g.interestRate)) + '%</b></span>' +
        '<span>Financier rate <b>' + escHtml(finRateText(g.financerRate, g.financerRateType)) + '</b></span><span>' + days + ' days since ' + escHtml(fmtDate(g.startDate)) + '</span></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:2px;"><span>We owe <b>' + fmt(fin) + '</b></span><span>Customer interest <b>' + fmt(earned) + '</b></span>' +
        '<span style="color:' + (earned - fin >= 0 ? 'var(--success)' : 'var(--danger)') + ';">Margin <b>' + fmt(earned - fin) + '</b></span></div></div>';
  }).join('');
  var payRows = (f.payments || []).slice().reverse().map(function(p){
    return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid var(--border);"><span>' + escHtml(fmtDate(p.date)) + (p.note ? ' &bull; ' + escHtml(p.note) : '') + '</span><b>' + fmt(p.amount) + '</b></div>';
  }).join('');
  finShell(f.name,
    '<div style="font-size:12px;color:var(--text3);margin-bottom:8px;">' + (f.phone ? escHtml(f.phone) + ' &bull; ' : '') + 'Usual rate ' + escHtml(finRateText(f.rate, f.rateType)) + '. Figures are worked out from the loans each time. Top-ups after a loan was placed are not counted here.</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
      finTile('Girvi with them', s.active + ' loan(s)') + finTile('Principal with them', fmt(s.principalOut)) +
      finTile('Interest we pay each month', fmt(s.monthly), 'var(--danger)') + finTile('Interest owed so far', fmt(s.accrued)) +
      finTile('Paid to them', fmt(s.paid), 'var(--success)') + finTile('Still to pay', fmt(s.due), s.due > 0 ? 'var(--danger)' : 'var(--success)') +
      finTile('Our margin so far', fmt(s.margin), s.margin >= 0 ? 'var(--success)' : 'var(--danger)') + '</div>' +
    '<div class="card-title">Loans placed (' + loans.length + ')</div>' + (loanRows || '<div style="font-size:12px;color:var(--text3);">No loans placed with this financier yet.</div>') +
    '<div class="card-title" style="margin-top:14px;">Payments to ' + escHtml(f.name) + '</div>' + (payRows || '<div style="font-size:12px;color:var(--text3);">None recorded.</div>') +
    '<div style="display:flex;gap:8px;margin-top:10px;"><input id="fin-pay-amt" type="number" inputmode="decimal" placeholder="Amount" style="flex:1;min-width:0;"/>' +
      '<input id="fin-pay-note" placeholder="Note (optional)" style="flex:1;min-width:0;"/></div>' +
    '<button class="btn btn-gold" style="width:100%;margin-top:8px;" data-id="' + escHtml(f.id) + '" onclick="finAddPayment(this.dataset.id)">Record payment (also goes to Day Book as a debit)</button>' +
    '<button class="btn" style="width:100%;margin-top:8px;" onclick="openFinanciersModal()">All financiers</button>');
}

// Money paid to the financier: posted to the Day Book as a debit first (so a closed day refuses it), then noted on the profile.
var _finPayBusy = false;
function finAddPayment(id){
  if(!isOwner() || _finPayBusy) return;
  var f = finById(id); if(!f) return;
  var amt = parseFloat(document.getElementById('fin-pay-amt').value);
  var note = (document.getElementById('fin-pay-note').value || '').trim();
  if(!(amt > 0)){ toast('Enter an amount'); return; }
  var day = dbDayKey(new Date());
  _finPayBusy = true;   // one tap = one Day Book debit
  dbAddEntry(day, 'out', amt, 'otherOut', 'Paid to financier ' + f.name + (note ? ': ' + note : ''), function(err, entry){
    if(err){ _finPayBusy = false; toast('Could not save: ' + dbErrText(err)); return; }
    f.payments = f.payments || [];
    f.payments.push({ id:finUid(), date:day, amount:amt, note:note, entryId:entry ? entry.id : '', ts:new Date().toISOString() });
    saveToCloud(function(err2){
      _finPayBusy = false;
      // The Day Book debit is already in. Keep the payment on the profile and do NOT ask to enter it again (that would debit twice).
      if(err2){ toast('Payment is in the Day Book and will finish saving with your next save. Do not enter it again.'); openFinancierProfile(id); return; }
      toast('Payment recorded');
      openFinancierProfile(id);
    });
  }, null, null, null, true);   // notExpense: a loan repayment is not a shop cost in P&L (audit DB-3)
}

// Form on "create loan": pick an existing financier (rate filled in) or type a new name.
function gfFinPopulate(){
  var sel = document.getElementById('gf-financer-pick'), block = document.getElementById('gf-financer-block');
  if(block) block.style.display = (GF_EDIT_ID || !isOwner()) ? 'none' : '';
  if(!sel) return;
  sel.innerHTML = '<option value="">None</option>' + finList().map(function(f){ return '<option value="' + escHtml(f.id) + '">' + escHtml(f.name) + '</option>'; }).join('') + '<option value="__new">+ New financier</option>';
  sel.value = '';
  gfFinPick();
}
function gfFinPick(){
  var sel = document.getElementById('gf-financer-pick'), nameEl = document.getElementById('gf-financer-name');
  if(!sel || !nameEl) return;
  var f = finById(sel.value);
  if(f){
    nameEl.value = f.name; nameEl.style.display = 'none';
    document.getElementById('gf-financer-rate').value = f.rate || '';
    document.getElementById('gf-financer-ratetype').value = f.rateType === 'yearly' ? 'yearly' : 'monthly';
  } else {
    nameEl.style.display = (sel.value === '__new') ? '' : 'none';
    if(sel.value === '') nameEl.value = '';
  }
}

// Card button: has a financier already -> open that profile; none yet -> place this loan with one.
function girviFinancierBtn(gid){
  if(!isOwner()){ toast('Only the owner can use Financiers'); return; }
  var g = (S.girvi || []).filter(function(x){ return x.id === gid; })[0]; if(!g) return;
  var fid = girviHasFinancer(g) ? girviFinancierId(g) : null;
  if(fid) { openFinancierProfile(fid); return; }
  if(girviHasFinancer(g)){ var nid = finEnsure(g.financerName, g.financerRate, g.financerRateType); saveToCloud(function(){}); openFinancierProfile(nid); return; }
  var opts = finList().map(function(f){ return '<option value="' + escHtml(f.id) + '">' + escHtml(f.name) + '</option>'; }).join('');
  finShell('Place ' + (g.grvNo || 'loan') + ' with a financier',
    '<div style="font-size:12px;color:var(--text3);margin-bottom:10px;">Use this when you need cash: ' + escHtml(g.customer || '') + '\'s item goes to a financier at a lower rate. Once placed it cannot be changed here.</div>' +
    '<div class="ge-fg" style="margin-bottom:8px;"><label>Financier</label><select id="pf-pick" onchange="pfPick()"><option value="">Choose...</option>' + opts + '<option value="__new">+ New financier</option></select></div>' +
    '<div class="ge-fg" id="pf-name-wrap" style="margin-bottom:8px;display:none;"><label>New financier name</label><input id="pf-name"/></div>' +
    '<div style="display:flex;gap:8px;margin-bottom:12px;"><div class="ge-fg" style="flex:1;"><label>Rate for this loan (%)</label><input id="pf-rate" type="number" step="0.1" inputmode="decimal"/></div>' +
    '<div class="ge-fg" style="flex:1;"><label>Per</label><select id="pf-rt"><option value="monthly">month</option><option value="yearly">year</option></select></div></div>' +
    '<button class="btn btn-gold" style="width:100%;" data-id="' + escHtml(g.id) + '" onclick="submitPlaceFinancier(this.dataset.id)">Place with financier</button>');
}
function pfPick(){
  var v = document.getElementById('pf-pick').value, f = finById(v);
  document.getElementById('pf-name-wrap').style.display = (v === '__new') ? '' : 'none';
  if(f){ document.getElementById('pf-rate').value = f.rate || ''; document.getElementById('pf-rt').value = f.rateType === 'yearly' ? 'yearly' : 'monthly'; }
}
function submitPlaceFinancier(gid){
  if(!isOwner()) return;
  var g = (S.girvi || []).filter(function(x){ return x.id === gid; })[0]; if(!g) return;
  if(g.status === 'closed'){ toast('This loan is closed'); return; }
  if(girviHasFinancer(g)){ toast('This loan already has a financier'); return; }
  var pick = document.getElementById('pf-pick').value;
  var rate = parseFloat(document.getElementById('pf-rate').value), rt = document.getElementById('pf-rt').value;
  var name = pick === '__new' ? (document.getElementById('pf-name').value || '').trim() : (finById(pick) ? finById(pick).name : '');
  if(!name){ toast('Choose a financier'); return; }
  if(!(rate > 0)){ toast('Enter the financier rate'); return; }
  if(_girviLocked(g.id)){ toast('Already saving, please wait'); return; }
  var snap = _girviSnapshot(g.id), cfgSnap = JSON.stringify(S.girviCfg || {});
  _girviLock(g.id);
  g.financerId = finEnsure(name, rate, rt);
  g.financerName = name; g.financerRate = rate; g.financerRateType = rt === 'yearly' ? 'yearly' : 'monthly';
  if(typeof auditLog === 'function') auditLog('update', 'girvi', g.id, 'Placed with financier ' + name + ' at ' + finRateText(rate, rt));
  _girviCommit(g.id, { snapshot:snap, restore:function(){ S.girviCfg = JSON.parse(cfgSnap); } }, function(err){
    if(err) return;
    renderGirvi(); toast('Placed with ' + name); openFinancierProfile(g.financerId);
  });
}


// ── FULL-SCREEN PHOTO VIEWER (zoom: buttons, mouse wheel, double-tap, two-finger pinch) ──
var _pvList = [], _pvIdx = 0, _pvZoom = 1, _pvPinch = 0;
function openPhotoViewer(i){
  if(!_pvList.length) return;
  _pvIdx = i; _pvZoom = 1;
  var ov = document.getElementById('photo-viewer');
  if(!ov){
    ov = document.createElement('div'); ov.id = 'photo-viewer';
    ov.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:3000;background:#000;display:flex;flex-direction:column;';
    ov.innerHTML = '<div style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:10px 12px;color:#fff;">'+
        '<span id="pv-count" style="font-size:13px;"></span>'+
        '<span><button type="button" class="btn btn-sm" onclick="pvStep(-1)">‹</button> <button type="button" class="btn btn-sm" onclick="pvStep(1)">›</button> '+
        '<button type="button" class="btn btn-sm" onclick="pvSetZoom(_pvZoom-0.5)">−</button> <button type="button" class="btn btn-sm" onclick="pvSetZoom(_pvZoom+0.5)">+</button> '+
        '<button type="button" class="btn btn-sm" onclick="closePhotoViewer()">✕ Close</button></span></div>'+
      '<div id="pv-scroll" style="flex:1;overflow:auto;-webkit-overflow-scrolling:touch;text-align:center;"><img id="pv-img" alt="Ornament photo" style="max-width:none;display:block;margin:0 auto;"></div>';
    document.body.appendChild(ov);
    var sc = document.getElementById('pv-scroll');
    sc.addEventListener('wheel', function(e){ e.preventDefault(); pvSetZoom(_pvZoom + (e.deltaY < 0 ? 0.25 : -0.25)); }, {passive:false});
    sc.addEventListener('dblclick', function(){ pvSetZoom(_pvZoom > 1 ? 1 : 2.5); });
    sc.addEventListener('touchstart', function(e){ if(e.touches.length === 2) _pvPinch = pvDist(e); });
    sc.addEventListener('touchmove', function(e){
      if(e.touches.length === 2 && _pvPinch){ e.preventDefault(); var d = pvDist(e); pvSetZoom(_pvZoom * d / _pvPinch); _pvPinch = d; }
    }, {passive:false});
    sc.addEventListener('touchend', function(){ _pvPinch = 0; });
  }
  ov.style.display = 'flex';
  pvShow();
}
function pvDist(e){ var dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY; return Math.sqrt(dx*dx + dy*dy); }
function pvShow(){
  var img = document.getElementById('pv-img'); if(!img) return;
  img.src = _pvList[_pvIdx] || '';
  document.getElementById('pv-count').textContent = (_pvIdx+1)+' / '+_pvList.length;
  pvSetZoom(1);
}
function pvSetZoom(z){
  _pvZoom = Math.max(1, Math.min(6, z));
  var img = document.getElementById('pv-img'); if(img) img.style.width = (_pvZoom * 100) + '%';
}
function pvStep(d){ if(!_pvList.length) return; _pvIdx = (_pvIdx + d + _pvList.length) % _pvList.length; pvShow(); }
function closePhotoViewer(){ var ov = document.getElementById('photo-viewer'); if(ov) ov.style.display = 'none'; }

// ── ORNAMENT PHOTOS (wizard step 3) ──────────────────────────────────
// Photographed as the pledge is taken in, then stored on the customer's
// profile so the shop has a record of exactly what came through the door.
//
// STORAGE NOTE: this shop's entire dataset — sales, stock, orders, loans,
// customers — lives in ONE Supabase row, and saveToCloud() already warns at
// 2.5MB against a practical ceiling of about 3MB. Images are therefore
// resized hard before storing, capped per loan, and refused outright when
// the row is close to full: a photo must never be the reason a shop stops
// being able to save its takings. See the report note about moving these to
// Supabase Storage, which is the real fix.
var GF_PHOTOS        = [];       // {id, dataUrl, ts} held until the loan is saved
var GF_MAX_PHOTOS    = 3;
var GF_PHOTO_EDGE    = 512;      // longest edge in px
var GF_PHOTO_QUALITY = 0.55;
var GF_PHOTO_BUDGET  = 2200000;  // stay below saveToCloud's 2.5MB warning

// A phone photo is 2-5MB; at 512px / JPEG 0.55 this lands around 25-50KB.
function gfCompressPhoto(file, cb){
  var reader = new FileReader();
  reader.onload = function(e){
    var img = new Image();
    img.onload = function(){
      var scale = Math.min(1, GF_PHOTO_EDGE / Math.max(img.width, img.height));
      var w = Math.max(1, Math.round(img.width  * scale));
      var h = Math.max(1, Math.round(img.height * scale));
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      try{
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        cb(c.toDataURL('image/jpeg', GF_PHOTO_QUALITY));
      }catch(err){ cb(null); }
    };
    img.onerror = function(){ cb(null); };
    img.src = e.target.result;
  };
  reader.onerror = function(){ cb(null); };
  reader.readAsDataURL(file);
}

// Roughly how many bytes of the shared row are already spoken for.
function gfBlobBytes(){
  try{
    return JSON.stringify({p:S.products, s:S.sales, g:S.girvi||[],
                           o:S.orders||[], c:S.customers||[]}).length;
  }catch(e){ return GF_PHOTO_BUDGET; }   // unmeasurable: assume full, refuse
}

function gfAddPhotos(input){
  var file = input && input.files && input.files[0];
  input.value = '';                       // so the same file can be re-picked
  if(!file) return;
  if(GF_PHOTOS.length >= GF_MAX_PHOTOS){
    toast('⚠ Up to '+GF_MAX_PHOTOS+' photos per loan');
    return;
  }
  if(!/^image\//.test(file.type)){ toast('⚠ That is not an image'); return; }
  gfCompressPhoto(file, function(dataUrl){
    if(!dataUrl){ toast('⚠ Could not read that photo'); return; }
    if(gfBlobBytes() + dataUrl.length > GF_PHOTO_BUDGET){
      toast('⚠ Storage almost full — photo not added. Your other data is unaffected.');
      return;
    }
    GF_PHOTOS.push({
      id: (typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():Date.now().toString(36),
      dataUrl: dataUrl,
      ts: new Date().toISOString()
    });
    gfRenderPhotos();
  });
}

function gfRemovePhoto(id){
  GF_PHOTOS = GF_PHOTOS.filter(function(p){ return p.id !== id; });
  gfRenderPhotos();
}

function gfRenderPhotos(){
  var grid = document.getElementById('gf-photo-grid');
  if(!grid) return;
  grid.innerHTML = GF_PHOTOS.map(function(p){
    return '<div style="position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;border:1px solid var(--border2);">'+
      '<img src="'+escHtml(p.dataUrl)+'" style="width:100%;height:100%;object-fit:cover;display:block;">'+
      '<button type="button" onclick="gfRemovePhoto(\''+jsAttrEsc(p.id)+'\')" title="Remove" '+
        'style="position:absolute;top:4px;right:4px;width:22px;height:22px;border-radius:50%;border:none;background:rgba(0,0,0,.6);color:#fff;font-size:12px;line-height:1;cursor:pointer;">✕</button>'+
    '</div>';
  }).join('');
  var note = document.getElementById('gf-photo-note');
  if(note){
    var kb = Math.round(GF_PHOTOS.reduce(function(s,p){ return s + p.dataUrl.length; }, 0) / 1024);
    note.innerHTML = GF_PHOTOS.length
      ? GF_PHOTOS.length+' of '+GF_MAX_PHOTOS+' photos · about '+kb+'KB. Saved to the customer\'s profile when you create the loan.'
      : 'Optional — you can create the loan without photos.';
  }
}

function openGirviForm(editId, prefill){
  if(!editId && needRatesFirst()) return; // collateral is valued at these rates
  GF_STEP = 1; GF_EDIT_ID = editId || null;
  GF_PHOTOS = [];   // never carry photos over from a previous loan
  var modal = document.getElementById('girvi-modal');
  var title = document.getElementById('girvi-modal-title');

  // Reset all fields
  ['gf-cust','gf-phone','gf-addr',
   'gf-principal','gf-duration','gf-notes','gf-financer-name','gf-financer-rate'].forEach(function(id){
    var el=document.getElementById(id); if(el) el.value='';
  });
  var rate=document.getElementById('gf-rate'); if(rate) rate.value=2;
  var rt=document.getElementById('gf-ratetype'); if(rt) rt.value='monthly';
  var cp=document.getElementById('gf-compound'); if(cp) cp.checked=false;
  var frt=document.getElementById('gf-financer-ratetype'); if(frt) frt.value='monthly';
  gfFinPopulate();   // financer list; hidden when editing (a financer is chosen when the loan is made)
  var risk=document.getElementById('gf-risk'); if(risk) risk.value='medium';
  // gf-metal / gf-purity removed — now managed per-item in GF_ITEMS array
  document.getElementById('gf-start').value = dbDayKey(new Date());
  var dm=document.getElementById('gf-disburse-mode'); if(dm) dm.value='Cash';
  // Disbursement mode is asked once, at creation, and never back-filled onto
  // an existing loan on edit -- see the Day Book HANDOFF entry, 20 Sep 2026.
  var dmRow=document.getElementById('gf-disburse-mode-row'); if(dmRow) dmRow.style.display = editId ? 'none' : '';
  var sb=document.getElementById('gf-save-btn'); if(sb) sb.removeAttribute('data-edit');

  if(editId){
    var g=(S.girvi||[]).find(function(x){return x.id===editId;});
    if(!g) return;
    if(g.status==='closed'){toast('Closed entries cannot be edited');return;}
    title.innerHTML = svgIcon('edit')+' Edit '+escHtml(g.grvNo);
    document.getElementById('gf-cust').value      = g.customer||'';
    document.getElementById('gf-phone').value     = g.phone||'';
    document.getElementById('gf-risk').value      = g.risk||'medium';
    document.getElementById('gf-addr').value      = g.address||'';
    // Load items array (multi-item) or wrap legacy single item
    GF_ITEMS = Array.isArray(g.items)&&g.items.length ? g.items.map(function(it){ return {
        type:it.type||'Ring',metal:it.metal||'gold',purity:it.purity||'22K',
        grossWt:parseFloat(it.weight||it.grossWt)||0,netWt:parseFloat(it.netWt)||0,
        qty:parseInt(it.qty)||1,desc:it.desc||''
      };}) : g.item ? [{type:g.item.type||'Ring',metal:g.item.metal||'gold',
        purity:g.item.purity||'22K',grossWt:parseFloat(g.item.weight)||0,
        netWt:parseFloat(g.item.netWt)||0,qty:parseInt(g.item.qty)||1,desc:g.item.desc||''}]
      : [{type:'Ring',metal:'gold',purity:'22K',grossWt:0,netWt:0,qty:1,desc:''}];
    document.getElementById('gf-principal').value = g.principal||'';
    document.getElementById('gf-rate').value      = g.interestRate||2;
    document.getElementById('gf-ratetype').value  = g.rateType||'monthly';
    document.getElementById('gf-compound').checked= !!g.compound;
    document.getElementById('gf-financer-name').value = g.financerName||'';
    document.getElementById('gf-financer-rate').value = g.financerRate||'';
    document.getElementById('gf-financer-ratetype').value = g.financerRateType||'monthly';
    document.getElementById('gf-start').value     = g.startDate||'';
    document.getElementById('gf-duration').value  = g.duration||'';
    document.getElementById('gf-notes').value     = g.notes||'';
    GF_ITEM_TYPE = (GF_ITEMS[0]&&GF_ITEMS[0].type) || 'Ring'; // kept for legacy compat only
  } else {
    title.innerHTML = prefill ? (svgIcon('gem')+' New Loan — '+escHtml(prefill.name||'')) : (svgIcon('gem')+' New Girvi Entry');
    GF_ITEM_TYPE = 'Ring'; // legacy
    GF_ITEMS = [{type:'Ring',metal:'gold',purity:'22K',grossWt:0,netWt:0,qty:1,desc:''}];
    if(prefill){
      var cEl=document.getElementById('gf-cust'); if(cEl) cEl.value = prefill.name||'';
      var pEl=document.getElementById('gf-phone'); if(pEl) pEl.value = prefill.phone||'';
    }
  }

  renderWizardStep();
  modal.style.display='block';
  setTimeout(function(){
    // If customer is pre-filled, jump focus straight to loan amount instead
    // of the name field — the useful field to fill next.
    var el=document.getElementById(prefill ? 'gf-principal' : 'gf-cust'); if(el) el.focus();
  },150);
}

// Opens the Girvi wizard pre-filled for adding another loan to an existing
// customer account. Looks the customer up by ID rather than accepting raw
// name/phone strings directly, so this is safe to wire to onclick="..."
// even for names containing apostrophes or quotes (D'Souza, O'Brien, etc.)
// which would otherwise break the attribute string. Phone-based matching
// (linkGirviToCustomer) then links the new loan to the same account
// automatically at save time.
function addGirviLoanForCustomer(custId){
  var c = (S.customers||[]).find(function(x){ return x.id===custId; });
  if(!c){ toast('\u26a0 Customer not found'); return; }
  openGirviForm(null, { name:c.name||'', phone:c.phone||'' });
}

function closeGirviModal(){
  document.getElementById('girvi-modal').style.display='none';
}

function renderWizardStep(){
  // Update step dots
  var nav = document.getElementById('gf-step-nav');
  if(nav){
    nav.innerHTML = '';
    for(var i=1;i<=GF_MAX_STEPS;i++){
      var d=document.createElement('div');
      d.className='gf-step-dot'+(i<GF_STEP?' done':i===GF_STEP?' active':'');
      nav.appendChild(d);
    }
  }
  // Step label
  var lbl=document.getElementById('gf-step-label');
  if(lbl) lbl.textContent='Step '+GF_STEP+' of '+GF_MAX_STEPS+' — '+GF_STEP_LABELS[GF_STEP-1];

  // Show/hide steps
  for(var s=1;s<=GF_MAX_STEPS;s++){
    var el=document.getElementById('gf-step-'+s);
    if(el) el.className='gf-wizard'+(s===GF_STEP?' active':'');
  }

  // Back button
  var bb=document.getElementById('gf-back-btn');
  if(bb) bb.style.display = GF_STEP>1?'':'none';

  // Next/Save button
  var nb=document.getElementById('gf-next-btn');
  if(nb){
    if(GF_STEP===GF_MAX_STEPS){
      nb.innerHTML=svgIcon('gem')+' '+(GF_EDIT_ID?'Update':'Create')+' Girvi';
      nb.style.background='linear-gradient(135deg,var(--gold-dark),var(--gold))';
    } else {
      nb.textContent='Next →';
      nb.style.background='var(--gold)';
    }
  }

  // Auto-update preview on step 3/4
  if(GF_STEP===2) gfRenderItems();
  if(GF_STEP===3) gfRenderPhotos();
  if(GF_STEP===4||GF_STEP===5) girviAutoCalc();
  if(GF_STEP===5) updateGirviDueDate();
}

function girviWizardNext(){
  // Validate current step
  if(GF_STEP===1){
    var cust=(document.getElementById('gf-cust').value||'').trim();
    var phone=(document.getElementById('gf-phone').value||'').trim();
    if(!cust){toast('\u26a0 Customer name required');document.getElementById('gf-cust').focus();return;}
    if(!phone){toast('\u26a0 Phone number required');document.getElementById('gf-phone').focus();return;}
    if(normPhone(phone).length<10){toast('\u26a0 Enter a valid 10-digit phone number');document.getElementById('gf-phone').focus();return;}
  }
  if(GF_STEP===2){
    var hasWt=GF_ITEMS.some(function(it){return (parseFloat(it.grossWt)||0)>0;});
    if(!hasWt){toast('\u26a0 Enter weight for at least one item');return;}
    // QA 30 Sep: 10 g gross / 12 g net was accepted on step 2.
    if(GF_ITEMS.some(function(it){ var n=parseFloat(it.netWt)||0; return n>0 && n>(parseFloat(it.grossWt)||0); })){toast('Net weight cannot be more than gross weight');return;}
  }
  if(GF_STEP===4){
    var principal=parseFloat(document.getElementById('gf-principal').value);
    var rate=parseFloat(document.getElementById('gf-rate').value);
    if(!principal||principal<=0){toast('\u26a0 Enter loan amount');document.getElementById('gf-principal').focus();return;}
    if(!rate||rate<=0){toast('\u26a0 Enter interest rate');document.getElementById('gf-rate').focus();return;}
    var _gfStart=document.getElementById('gf-start').value;
    if(!_gfStart){toast('\u26a0 Enter start date');document.getElementById('gf-start').focus();return;}
    if(new Date(_gfStart).getTime() > Date.now()+86400000){toast('\u26a0 Start date cannot be in the future');document.getElementById('gf-start').focus();return;}
    var _gfDur=parseInt(document.getElementById('gf-duration').value);
    if(_gfDur && _gfDur<0){toast('\u26a0 Duration cannot be negative');document.getElementById('gf-duration').focus();return;}
  }
  if(GF_STEP===GF_MAX_STEPS){
    saveGirviEntry();
    return;
  }
  GF_STEP++;
  renderWizardStep();
}

function girviWizardBack(){
  if(GF_STEP>1){ GF_STEP--; renderWizardStep(); }
}

// selectItemType removed — replaced by gfSetItemType() in multi-item builder

function setGirviAmount(amt){
  var el=document.getElementById('gf-principal');
  if(el){ el.value=amt; girviAutoCalc(); }
}

function girviAutoCalc(){
  var p   = parseFloat(document.getElementById('gf-principal').value)||0;
  var r   = parseFloat(document.getElementById('gf-rate').value)||0;
  var rt  = document.getElementById('gf-ratetype').value;
  var cp  = document.getElementById('gf-compound').checked;
  var dur = parseInt(document.getElementById('gf-duration').value)||0;
  var rm  = rt==='yearly'?r/12:r;

  var prev3  = document.getElementById('gf-preview');
  var prevF  = document.getElementById('gf-final-preview');
  if(!p||!r){ if(prev3) prev3.style.display='none'; if(prevF) prevF.style.display='none'; return; }

  var m1   = p*rm/100;
  var m3   = cp?p*(Math.pow(1+rm/100,3)-1):p*rm/100*3;
  var m6   = cp?p*(Math.pow(1+rm/100,6)-1):p*rm/100*6;
  var mDur = dur?(cp?p*(Math.pow(1+rm/100,dur)-1):p*rm/100*dur):0;
  var payable = p + (dur?mDur:m6);

  var rowsHtml =
    '<div class="girvi-preview-row"><span>Principal</span><span style="font-weight:700;">\u20b9'+Math.round(p).toLocaleString('en-IN')+'</span></div>'+
    '<div class="girvi-preview-row"><span>Interest per month</span><span>\u20b9'+Math.round(m1).toLocaleString('en-IN')+'</span></div>'+
    (dur?'<div class="girvi-preview-row"><span>Interest for '+dur+' months</span><span style="color:var(--warning);">\u20b9'+Math.round(mDur).toLocaleString('en-IN')+'</span></div>':
         '<div class="girvi-preview-row"><span>Interest @ 6 months</span><span style="color:var(--warning);">\u20b9'+Math.round(m6).toLocaleString('en-IN')+'</span></div>');

  var totalHtml = '\u20b9'+Math.round(payable).toLocaleString('en-IN');

  var pr=document.getElementById('gf-preview-rows'); if(pr) pr.innerHTML=rowsHtml;
  var pt=document.getElementById('gf-preview-total'); if(pt) pt.textContent=totalHtml;
  if(prev3) prev3.style.display='';

  // Final preview (step 4)
  if(prevF){
    var start = (document.getElementById('gf-start').value)||dbDayKey(new Date());
    var dueStr='';
    if(dur){var d=new Date(start);d.setMonth(d.getMonth()+dur);dueStr=fmtDate(dbDayKey(d));}
    var cust=(document.getElementById('gf-cust').value||'').trim();
    var _tw=GF_ITEMS.reduce(function(s,it){return s+(parseFloat(it.grossWt)||0)*(parseInt(it.qty)||1);},0);
    var _tm=GF_ITEMS.reduce(function(s,it){return s+gfItemMktVal(it);},0);
    var fr=document.getElementById('gf-final-rows');
    var _irows=GF_ITEMS.filter(function(it){return (parseFloat(it.grossWt)||0)>0;}).map(function(it,i){
      return '<div class="girvi-preview-row"><span>Item '+(i+1)+' ('+escHtml(it.type||'Item')+')</span><span>'+
        (it.desc?escHtml(it.desc)+' · ':'')+escHtml(it.purity)+' '+escHtml(it.metal)+' · '+escHtml(String(it.grossWt))+'g'+(it.qty>1?' \xd7'+it.qty:'')+
        (gfItemMktVal(it)>0?' · \u20b9'+Math.round(gfItemMktVal(it)).toLocaleString('en-IN'):'')+
      '</span></div>';
    }).join('');
    if(fr) fr.innerHTML=
      '<div class="girvi-preview-row"><span>Customer</span><span style="font-weight:700;">'+escHtml(cust)+'</span></div>'+
      _irows+
      (_tm>0?'<div class="girvi-preview-row"><span>Total Mkt Value</span><span style="color:var(--gold-dark);font-weight:700;">\u20b9'+Math.round(_tm).toLocaleString('en-IN')+'</span></div>':'')+
      '<div class="girvi-preview-row"><span>Loan Amount</span><span style="font-weight:700;">\u20b9'+Math.round(p).toLocaleString('en-IN')+'</span></div>'+
      '<div class="girvi-preview-row"><span>Rate</span><span>'+r+'% '+(rt==='yearly'?'per year':'per month')+(cp?' (compound)':'')+' </span></div>'+
      // QA 30 Sep: with no duration the total below is priced at 6 months, but
      // it said "Total Payable" next to "No fixed term" -- say what it is.
      (dur?'<div class="girvi-preview-row"><span>Due Date</span><span style="color:var(--gold);font-weight:700;">'+dueStr+'</span></div>':
           '<div class="girvi-preview-row"><span>Due Date</span><span>No fixed term</span></div>')+
      '<div class="girvi-preview-row" style="border-top:1px solid rgba(179,146,87,.2);margin-top:6px;padding-top:6px;font-weight:700;"><span>'+(dur?'Total Payable':'Payable if repaid at 6 months')+'</span><span style="color:var(--gold);">\u20b9'+Math.round(payable).toLocaleString('en-IN')+'</span></div>';
    prevF.style.display='';
  }
}

function updateGirviDueDate(){
  var start = document.getElementById('gf-start').value;
  var dur   = parseInt(document.getElementById('gf-duration').value)||0;
  var el    = document.getElementById('gf-duedate-display');
  if(!el) return;
  if(start && dur){
    var d = new Date(start);
    d.setMonth(d.getMonth()+dur);
    el.textContent = fmtDate(dbDayKey(d));
  } else {
    el.textContent = dur?'Set start date':'No fixed term';
  }
}

// ── SAVE ENTRY (replaces old) ──────────────────────────────────────────
// Loan-to-value warning (QA 30 Sep: a Rs 5,00,000 loan on Rs 1,05,400 of gold went
// through all 5 steps; the card showed "LTV 474%" only afterwards). Tanish,
// 30 Sep: warn above 75% -- the RBI cap for gold loans. A warning the
// jeweller can confirm, not a block. Skipped when there is no market value
// (rates not set).
var GIRVI_LTV_WARN = 0.75;
function saveGirviEntry(_ltvConfirmed){
  // Creating a NEW loan is blocked read-only; editing an existing one is not,
  // and taking a repayment (submitGirviPayment) is deliberately never blocked.
  if(!GF_EDIT_ID && !subGuard('creating a new girvi loan')) return;
  var cust      = (document.getElementById('gf-cust').value||'').trim();
  var phone     = (document.getElementById('gf-phone').value||'').trim();
  var principal = parseFloat(document.getElementById('gf-principal').value);
  var rate      = parseFloat(document.getElementById('gf-rate').value);
  if(!cust)         {toast('\u26a0 Customer name required');return;}
  if(!phone)        {toast('\u26a0 Phone required');return;}
  if(!principal||principal<=0){toast('\u26a0 Loan amount required');return;}
  if(!rate||rate<=0){toast('\u26a0 Interest rate required');return;}

  var _si=GF_ITEMS.filter(function(it){return (parseFloat(it.grossWt)||0)>0;});
  if(!_si.length){toast('\u26a0 At least one item with weight required');return;}
  var _mkt = _si.reduce(function(s,it){ return s + gfItemMktVal(it); }, 0);
  if(!_ltvConfirmed && _mkt > 0 && principal > _mkt * GIRVI_LTV_WARN){
    safeConfirm('Loan is '+Math.round(principal/_mkt*100)+'% of the gold value',
      'Loan \u20b9'+Math.round(principal).toLocaleString('en-IN')+' against gold worth \u20b9'+Math.round(_mkt).toLocaleString('en-IN')+
      ' at the current rate. The usual limit is '+Math.round(GIRVI_LTV_WARN*100)+'%. Continue anyway?',
      function(){ saveGirviEntry(true); }, 'warn');
    return;
  }

  if(GF_EDIT_ID){
    // ── EDIT PATH: update the existing record only. No new record is created. ──
    var idx=(S.girvi||[]).findIndex(function(x){return x.id===GF_EDIT_ID;});
    if(idx===-1){toast('Not found');return;}
    var g=S.girvi[idx];
    if(_girviLocked(g.id)){toast('Already saving, please wait');return;}
    // F4: snapshot the loan and the customer list (linkGirviToCustomer can
    // change or create a customer) so a failed save undoes both.
    var _gSnap=_girviSnapshot(g.id), _custSnap=JSON.stringify(S.customers||[]);
    _girviLock(g.id);
    if(!g.ledger)g.ledger=[];
    g.ledger.push({type:'edit',note:'Entry edited',ts:new Date().toISOString()});
    g.customer=cust; g.phone=phone; g.risk=document.getElementById('gf-risk').value;
    g.address=(document.getElementById('gf-addr').value||'').trim();
    g.items=_si.map(function(it){return {type:it.type,metal:it.metal,purity:it.purity,
      weight:parseFloat(it.grossWt)||0,netWt:parseFloat(it.netWt)||0,qty:parseInt(it.qty)||1,desc:it.desc};});
    g.item=g.items[0]; // legacy compat
    g.principal=principal; g.interestRate=rate; g.rateType=document.getElementById('gf-ratetype').value;
    g.compound=document.getElementById('gf-compound').checked;
    g.financerName=(document.getElementById('gf-financer-name').value||'').trim();
    g.financerRate=parseFloat(document.getElementById('gf-financer-rate').value)||0;
    g.financerRateType=document.getElementById('gf-financer-ratetype').value;
    g.startDate=document.getElementById('gf-start').value;
    g.duration=parseInt(document.getElementById('gf-duration').value)||0;
    g.notes=(document.getElementById('gf-notes').value||'').trim();
    g.status=girviComputeStatus(g);
    linkGirviToCustomer(g);
    // F4: the wizard stays open until the cloud has it; a failed save rolls
    // back and says "tap to retry" instead of pretending to be saved.
    _girviCommit(g.id, {snapshot:_gSnap, failMsg:SAVE_RETRY_MSG,
      restore:function(){ S.customers=JSON.parse(_custSnap); }}, function(err){
      renderGirvi();renderDash();
      if(err) return;
      closeGirviModal();
      if(typeof saasActivityLog==='function') saasActivityLog('girvi','Girvi updated: '+(g.grvNo||'')+' \u20b9'+principal);
      toast('\u2705 Girvi updated!');
    });
    return;
  }

  // F4: one new loan at a time -- the wizard now stays open on a failed save,
  // so a quick second tap must not start a second loan.
  if(_girviLocked('__new')){toast('Already saving, please wait');return;}
  _girviLock('__new');

  // ── CREATE PATH: build a brand-new record and push it. ──────────────────
  var _finIdsBefore = finList().map(function(f){ return f.id; });   // a financier typed into this form is only kept if the loan is saved
  var _grvFormData = {
    id:(typeof crypto.randomUUID==='function')?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2)),
    createdAt:new Date().toISOString(),
    customer:cust, phone:phone, risk:document.getElementById('gf-risk').value,
    address:(document.getElementById('gf-addr').value||'').trim(),
    items:_si.map(function(it){return {type:it.type,metal:it.metal,purity:it.purity,
      weight:parseFloat(it.grossWt)||0,netWt:parseFloat(it.netWt)||0,qty:parseInt(it.qty)||1,desc:it.desc};}),
    item:(function(){ var fi=_si[0];
      return {type:fi.type,metal:fi.metal,purity:fi.purity,weight:parseFloat(fi.grossWt)||0,netWt:parseFloat(fi.netWt)||0,qty:parseInt(fi.qty)||1,desc:fi.desc}; })(),
    principal:principal,interestRate:rate,rateType:document.getElementById('gf-ratetype').value,
    compound:document.getElementById('gf-compound').checked,
    financerId:finEnsure(document.getElementById('gf-financer-name').value, document.getElementById('gf-financer-rate').value, document.getElementById('gf-financer-ratetype').value),
    financerName:(document.getElementById('gf-financer-name').value||'').trim(),
    financerRate:parseFloat(document.getElementById('gf-financer-rate').value)||0,
    financerRateType:document.getElementById('gf-financer-ratetype').value,
    startDate:document.getElementById('gf-start').value,
    // New, optional. Read by the Day Book to post the disbursement as a cash
    // line. Never back-filled on an existing loan by the edit path above --
    // an absent value means "not recorded", not "assumed Cash".
    disburseMode:(document.getElementById('gf-disburse-mode')||{value:'Cash'}).value,
    duration:parseInt(document.getElementById('gf-duration').value)||0,
    notes:(document.getElementById('gf-notes').value||'').trim(),
    status:'active',payments:[],
    ledger:[{type:'created',note:'Girvi created \u20b9'+principal,ts:new Date().toISOString()}]
  };
  getNextGrvNo(function(grvNo){
    // getNextGrvNo() advances S.nextGirviId to (number used)+1 itself on
    // the atomic-counter path, but NOT on the local-fallback path (where
    // grvNo is just built from the current S.nextGirviId) — so the
    // forward-sync below is still required for that case. Read the
    // number back out of grvNo rather than trusting S.nextGirviId
    // directly, since which of those two paths ran isn't known here.
    var usedNum = parseInt(grvNo.slice(4),10)||S.nextGirviId;
    _grvFormData.grvNo = grvNo;
    _grvFormData._seq  = usedNum;
    if(usedNum>=S.nextGirviId) S.nextGirviId=usedNum+1;
    if(!S.girvi) S.girvi=[];
    var _custSnap=JSON.stringify(S.customers||[]); // F4: undo the customer link + photos on failure
    S.girvi.push(_grvFormData);
    var _gCust = linkGirviToCustomer(_grvFormData);
    // Ornament photos from step 3 live on the customer's profile, each tagged
    // with the loan it was taken for. Stored once, on the customer only — the
    // loan keeps a count, not a second copy of the image data.
    if(_gCust && GF_PHOTOS.length){
      if(!Array.isArray(_gCust.ornamentPhotos)) _gCust.ornamentPhotos = [];
      GF_PHOTOS.forEach(function(p){
        _gCust.ornamentPhotos.push({id:p.id, dataUrl:p.dataUrl, ts:p.ts,
                                    girviId:_grvFormData.id, grvNo:grvNo});
      });
      _grvFormData.photoCount = GF_PHOTOS.length;
    }
    // F4: was "Saved locally -- will retry": nothing retried, and the next
    // refresh deleted the loan and its photos. Now a failed save removes the
    // loan and the customer changes, keeps the wizard (and GF_PHOTOS) as
    // typed, and asks for a retry. A retry gets a fresh GRV number (a gap).
    _girviCommit('__new', {snapshot:null, newIds:[_grvFormData.id], failMsg:SAVE_RETRY_MSG,
      restore:function(){ S.customers=JSON.parse(_custSnap); S.girviCfg.financiers = finList().filter(function(f){ return _finIdsBefore.indexOf(f.id) !== -1; }); }}, function(err){
      renderGirvi();renderDash();
      if(err) return;
      GF_PHOTOS = [];
      closeGirviModal();
      if(typeof saasActivityLog==='function') saasActivityLog('girvi','Girvi created: '+grvNo+' \u20b9'+principal);
      toast('\u2705 Girvi created! '+grvNo);
    });
  });
}

// ── CONTROL PANEL RENDERER ────────────────────────────────────────────
// Dead since the "Girvi Portfolio" card (#girvi-cp) was removed from index.html (UI/UX audit, 15 Oct) — still called, now a no-op (el is always null below).
function renderGirviCP(){
  var girvi     = (S.girvi||[]).filter(function(g){return !g._deleted;});
  var active    = girvi.filter(function(g){return g.status==='active';});
  var overdue   = girvi.filter(function(g){return g.status==='overdue'||g.status==='atrisk';});
  var defaulted = girvi.filter(function(g){return g.status==='defaulted';});
  var totalOut  = active.concat(overdue).reduce(function(s,g){return s+girviOutstanding(g);},0);
  var totalInt  = girvi.filter(function(g){return g.status!=='defaulted';}).reduce(function(s,g){return s+girviInterestAccrued(g);},0);
  var el = document.getElementById('girvi-cp');
  if(!el) return;
  el.innerHTML=
    '<div class="girvi-cp-title">'+svgIcon('gem')+' Girvi Portfolio</div>'+
    '<div class="girvi-kpi-row">'+
      '<div class="girvi-kpi"><div class="girvi-kpi-val">'+active.length+'</div><div class="girvi-kpi-lbl">Active</div></div>'+
      '<div class="girvi-kpi"><div class="girvi-kpi-val">\u20b9'+kFmt(totalOut)+'</div><div class="girvi-kpi-lbl">Lent Out</div></div>'+
      '<div class="girvi-kpi"><div class="girvi-kpi-val success">\u20b9'+kFmt(totalInt)+'</div><div class="girvi-kpi-lbl">Interest</div></div>'+
      '<div class="girvi-kpi"><div class="girvi-kpi-val '+(overdue.length+defaulted.length>0?'danger':'success')+'">'+(overdue.length+defaulted.length)+'</div><div class="girvi-kpi-lbl">Overdue</div></div>'+
    '</div>';
}

function kFmt(n){
  if(n>=100000) return (n/100000).toFixed(1)+'L';
  if(n>=1000)   return Math.round(n/1000)+'K';
  return Math.round(n).toString();
}

// ── TODAY'S ACTIONS ───────────────────────────────────────────────────
function renderGirviTodayActions(){
  var el = document.getElementById('girvi-today-actions');
  if(!el) return;
  var girvi = (S.girvi||[]).filter(function(g){return !g._deleted;});
  var now   = new Date();
  var today = dbDayKey(now);
  var actions = [];

  girvi.forEach(function(g){
    if(g.status==='closed') return;
    var outstanding = girviOutstandingWithPenalty(g).amount;
    var daysObj     = girviDaysInfo(g);

    var type='', urgency='blue';
    if(daysObj.overdue > 0){
      type = '\ud83d\udd34 '+daysObj.overdue+'d overdue';
      urgency = 'red';
    } else if(daysObj.dueDate && daysObj.daysLeft <= 7){
      type = '\u23f0 Due in '+daysObj.daysLeft+'d';
      urgency = daysObj.daysLeft<=3?'red':'amber';
    } else if(g.status==='defaulted'){
      type = '\u274c Defaulted';
      urgency = 'red';
    } else {
      return; // active and not near due — skip from today's list
    }

    actions.push({g:g, type:type, urgency:urgency, outstanding:outstanding, daysObj:daysObj});
  });

  // Sort: overdue first, then by amount desc
  actions.sort(function(a,b){
    var aOv=a.daysObj.overdue>0?0:1, bOv=b.daysObj.overdue>0?0:1;
    return aOv!==bOv ? aOv-bOv : b.outstanding-a.outstanding;
  });

  if(!actions.length){
    el.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding:10px 0;font-size:13px;color:var(--text3);">'+
      '<span style="font-size:22px;">\u2705</span>'+
      '<span>All clear! No overdue loans or urgent follow-ups today.</span>'+
    '</div>';
    return;
  }

  el.innerHTML = actions.slice(0,8).map(function(a){
    var g = a.g;
    return '<div class="girvi-action '+a.urgency+'" onclick="openGirviDetail(\''+jsAttrEsc(g.id)+'\')">'+
      '<div class="girvi-action-icon">'+(a.urgency==='red'?'\ud83d\udd34':a.urgency==='amber'?'\u26a0\ufe0f':'\ud83d\udfe6')+'</div>'+
      '<div class="girvi-action-body">'+
        '<div class="girvi-action-name">'+escHtml(g.customer)+'</div>'+
        '<div class="girvi-action-sub">'+escHtml(g.grvNo)+' &bull; '+a.type+' &bull; '+escHtml(g.item.desc||g.item.metal||'')+'</div>'+
        '<div class="girvi-action-btns" onclick="event.stopPropagation();">'+
          '<button class="girvi-action-btn gab-call" onclick="callCustomer(\''+jsAttrEsc(g.phone)+'\')">'+svgIcon('phone')+' Call</button>'+
          '<button class="girvi-action-btn gab-wa"   onclick="girviWhatsApp(\''+jsAttrEsc(g.id)+'\')">'+svgIcon('chat')+' WA</button>'+
          '<button class="girvi-action-btn gab-pay"  onclick="openGirviPayment(\''+jsAttrEsc(g.id)+'\')">₹ Pay</button>'+
        '</div>'+
      '</div>'+
      '<div class="girvi-action-right">'+
        '<div class="girvi-action-amt" style="color:'+(a.urgency==='red'?'var(--danger)':'var(--warning)')+'">\u20b9'+kFmt(Math.round(a.outstanding))+'</div>'+
        '<div class="girvi-action-days">outstanding</div>'+
      '</div>'+
    '</div>';
  }).join('');
}

// ── GIRVI CARD LIST ────────────────────────────────────────────────────
function renderGirvi(){
  var girvi  = (S.girvi||[]).filter(function(g){return !g._deleted;});
  var search = ((document.getElementById('girvi-search')||{}).value||'').toLowerCase().trim();
  var filter = ((document.getElementById('girvi-filter-status')||{}).value)||'all';

  var _bycustBtn = document.getElementById('girvi-chip-bycust');
  if(_bycustBtn) _bycustBtn.classList.toggle('active', GIRVI_VIEW_MODE==='customer');

  // Refresh statuses
  girvi.forEach(function(g){
    if(g.status!=='closed'&&g.status!=='defaulted') g.status=girviComputeStatus(g);
  });

  renderGirviCP();
  girviCfgRender();
  renderGirviTodayActions();

  var list = girvi.filter(function(g){
    var ms = !search||(g.customer||'').toLowerCase().includes(search)||
      (g.phone||'').includes(search)||(g.grvNo||'').toLowerCase().includes(search)||
      ((g.item&&g.item.desc)||'').toLowerCase().includes(search);
    return ms && (filter==='all'||g.status===filter);
  });

  var ord={atrisk:0,defaulted:1,overdue:2,active:3,closed:4};
  list.sort(function(a,b){
    var d=(ord[a.status]||3)-(ord[b.status]||3);
    return d!==0?d:new Date(b.createdAt)-new Date(a.createdAt);
  });

  var listEl = document.getElementById('girvi-list');
  if(!listEl) return;

  if(!list.length){
    listEl.innerHTML='<div style="text-align:center;padding:3rem 1rem;color:var(--text3);">'+
      (search||filter!=='all'
        ?'<div style="font-size:28px;margin-bottom:8px;">🔍</div><div>No results found</div>'
        :'<div style="font-size:40px;margin-bottom:10px;">🪙</div>'+
         '<div style="font-size:15px;font-weight:700;margin-bottom:6px;">No Girvi loans yet</div>'+
         '<div style="font-size:13px;margin-bottom:14px;">Tap + New Girvi to start tracking loans</div>'+
         '<button class="btn btn-gold" onclick="openGirviForm()" style="padding:12px 24px;font-size:14px;">+ New Girvi</button>')+
    '</div>';
    return;
  }

  // NOTE: this function is intentionally simple (flat list, no grouping).
  // It is overridden by js/08-girvi-viewmode.js at load time (search
  // "FULL renderGirvi OVERRIDE"), which adds the exec dashboard, chip
  // filters, and delegates to renderGirviByCustomer() when the user has
  // "By Customer" view active. This copy only exists as an unused
  // pre-override fallback baseline and never actually runs in the app —
  // kept simple on purpose so it doesn't drift from what's really live.

  // Virtual scroll: render 25 at a time to keep DOM lean
  var GIRVI_PAGE = 25;
  var _gPage = parseInt(listEl.dataset.page||0);
  var pageItems = list.slice(0, (_gPage+1)*GIRVI_PAGE);
  var hasMore = list.length > pageItems.length;

  listEl.innerHTML = pageItems.map(function(g){ return girviLoanCardHTML(g); }).join('');

  // Load More button for virtual scroll
  if(hasMore){
    listEl.innerHTML += '<div style="text-align:center;padding:12px 0;">' +
      '<button onclick="(function(){var el=document.getElementById(\'girvi-list\');el.dataset.page=(parseInt(el.dataset.page||0)+1);renderGirvi();})()" ' +
      'class="btn btn-gold" style="padding:10px 28px;font-size:13px;">' +
      '⬇ Load more (' + (list.length - pageItems.length) + ' remaining)' +
      '</button></div>';
  }

  // Show total count
  var countEl = document.getElementById('girvi-count-label');
  if(countEl) countEl.textContent = 'Showing ' + pageItems.length + ' of ' + list.length;
}

function girviLoanCardHTML(g){
    var outstanding = girviOutstanding(g);
    var interest    = girviInterestAccrued(g);
    var penalty     = girviOutstandingWithPenalty(g).penalty;
    var daysInfo    = girviDaysInfo(g);
    var status      = g.status;
    var ltv         = girviLTV(g);
    var ltvL        = girviLTVLabel(ltv);

    // Outstanding color
    var outColor = status==='closed'?'green':status==='defaulted'?'red':
      daysInfo.overdue>0?'red':daysInfo.daysLeft<=7&&daysInfo.daysLeft>=0?'amber':'normal';

    // Days badge
    var daysBadge='', daysBadgeClass='days-na';
    if(status==='closed'){
      daysBadge='Released'; daysBadgeClass='days-safe';
    } else if(status==='defaulted'){
      daysBadge='Defaulted'; daysBadgeClass='days-overdue';
    } else if(daysInfo.overdue>0){
      daysBadge=daysInfo.overdue+'d overdue'; daysBadgeClass='days-overdue';
    } else if(daysInfo.daysLeft>=0){
      daysBadge=daysInfo.daysLeft===0?'Due today!':daysInfo.daysLeft+'d left';
      daysBadgeClass=daysInfo.daysLeft<=3?'days-overdue':daysInfo.daysLeft<=7?'days-soon':'days-safe';
    } else {
      daysBadge='No term set'; daysBadgeClass='days-na';
    }

    var canAct = status!=='closed';

    return '<div class="girvi-card status-'+escHtml(status)+'" onclick="openGirviDetail(\''+jsAttrEsc(g.id)+'\')">'+
      '<div class="girvi-card-top">'+
        '<div class="girvi-card-meta">'+
          '<div>'+
            '<span class="girvi-card-id">'+escHtml(g.grvNo)+'</span>'+
            ' <span class="girvi-card-days '+daysBadgeClass+'">'+daysBadge+'</span>'+
            ' '+girviRiskBadge(g.risk)+
          '</div>'+
          '<div class="girvi-card-date">'+fmtDate(g.startDate)+'</div>'+
        '</div>'+
        '<div class="girvi-card-body">'+
          '<div class="girvi-card-left">'+
            '<div class="girvi-card-name">'+escHtml(g.customer)+'</div>'+
            '<div class="girvi-card-phone">\uD83D\uDCDE '+escHtml(g.phone)+'</div>'+
            (function(){
              var _ci=Array.isArray(g.items)&&g.items.length?g.items:(g.item?[g.item]:[]);
              var _cw=_ci.reduce(function(s,it){return s+(parseFloat(it.weight||it.grossWt)||0)*(parseInt(it.qty)||1);},0);
              if(_ci.length===1){var it=_ci[0];
                return '<div class="girvi-card-item">'+escHtml(it.desc||it.type||'Item')+
                  ' &bull; '+escHtml(it.purity||'')+' '+escHtml(it.metal||'')+(_cw?' &bull; '+_cw+'g':'')+' &bull; Mkt: &#8377;'+
                  Math.round(getRate(it.metal||'gold',it.purity||'22K')*_cw).toLocaleString('en-IN')+'</div>';
              }
              return '<div class="girvi-card-item"><span style="background:rgba(179,146,87,.15);color:var(--gold-dark);font-weight:700;font-size:var(--text-xs);padding:1px 6px;border-radius:8px;margin-right:4px;">'+_ci.length+' items</span>'+
                _cw.toFixed(2)+'g &bull; '+_ci.map(function(it){return escHtml(it.type||'Item');}).join(', ')+'</div>';
            })()+
          '</div>'+
          '<div class="girvi-card-right">'+
            '<div class="girvi-card-outstanding '+outColor+'">\u20b9'+Math.round(outstanding).toLocaleString('en-IN')+'</div>'+
            '<div class="girvi-card-principal">₹'+Math.round(g.principal).toLocaleString('en-IN')+' @ '+escHtml(String(g.interestRate))+'%'+(g.rateType==='yearly'?'/yr':'/mo')+'</div>'+
            (interest>0?'<div class="girvi-card-interest">+\u20b9'+Math.round(interest).toLocaleString('en-IN')+' interest</div>':'')+
            (penalty>0?'<div style="font-size:var(--text-xs);color:var(--danger);font-weight:700;">+\u20b9'+Math.round(penalty).toLocaleString('en-IN')+' penalty</div>':'')+
            '<div style="font-size:var(--text-xs);color:'+ltvL.color+';margin-top:2px;">'+ltvL.icon+' LTV '+(ltv*100).toFixed(0)+'%</div>'+
          '</div>'+
        '</div>'+
      '</div>'+
      (canAct?
        '<div class="girvi-card-actions" onclick="event.stopPropagation();">'+
          '<button class="gca call-btn" onclick="callCustomer(\''+jsAttrEsc(g.phone)+'\')">'+
            '<span class="gca-icon">\uD83D\uDCDE</span>Call'+
          '</button>'+
          '<button class="gca wa-btn" onclick="girviWhatsApp(\''+jsAttrEsc(g.id)+'\')">'+
            '<span class="gca-icon">\uD83D\uDCAC</span>WhatsApp'+
          '</button>'+
          '<button class="gca pay-btn" onclick="openGirviPayment(\''+jsAttrEsc(g.id)+'\')">'+
            '<span class="gca-icon">₹</span>Pay'+
          '</button>'+
          '<button class="gca" onclick="openGirviDetail(\''+jsAttrEsc(g.id)+'\')">'+
            '<span class="gca-icon">\uD83D\uDCCB</span>Details'+
          '</button>'+
        '</div>'
      :'<div style="text-align:center;font-size:11px;color:var(--text3);padding:8px;border-top:0.5px solid var(--border);">\uD83D\uDD12 Closed '+(g.closedAt?fmtDate(g.closedAt):'')+'</div>')+
    '</div>';
}

// Reset girvi page on filter/search change
function resetGirviPage(){
  var el = document.getElementById('girvi-list');
  if(el) el.dataset.page = '0';
  renderGirvi();
}

// ── DAYS HELPER ───────────────────────────────────────────────────────
function girviDaysInfo(g){
  var duration = parseInt(g.duration)||0;
  if(!duration) return {overdue:0, daysLeft:-1, dueDate:null};
  var dueDate = new Date(g.startDate);
  dueDate.setMonth(dueDate.getMonth()+duration);
  var diff = Math.ceil((dueDate-Date.now())/86400000);
  return {
    overdue:   diff<0 ? Math.abs(diff) : 0,
    daysLeft:  diff>=0 ? diff : -1,
    dueDate:   dueDate
  };
}

// ── DIRECT CALL ────────────────────────────────────────────────────────
function callCustomer(phone){
  if(!phone){toast('\u26a0 No phone number');return;}
  window.location.href = 'tel:'+phone.replace(/\D/g,'');
}

// ── WHATSAPP — HINGLISH TEMPLATES ─────────────────────────────────────
function girviWhatsApp(gid){
  var g = (S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g){toast('Not found');return;}
  var shopName  = (SAAS&&SAAS.shop&&SAAS.shop.name)||'hamari dukaan';
  var outstanding = girviOutstandingWithPenalty(g).amount;
  var daysInfo    = girviDaysInfo(g);
  var msg;

  var _waItems = Array.isArray(g.items)&&g.items.length ? g.items : (g.item?[g.item]:[]);
  var _waItemDesc = _waItems.length===1 ? (_waItems[0].desc||_waItems[0].type||'Item') : _waItems.length+' items';
  if(daysInfo.overdue>0){
    // Overdue — urgent tone
    msg = 'नमस्ते '+g.customer+' ji 🙏\n\n'+
      'Aapka *'+shopName+'* mein girvi loan overdue ho gaya hai.\n\n'+
      'Girvi No: *'+g.grvNo+'*\n'+
      'Item: '+_waItemDesc+'\n'+
      'Loan Amount: ₹'+Math.round(g.principal).toLocaleString('en-IN')+'\n'+
      '*Total Payable: ₹'+Math.round(outstanding).toLocaleString('en-IN')+'*\n'+
      '('+daysInfo.overdue+' din overdue)\n\n'+
      'Kripya *aaj hi* shop par aayen ya payment karein, warna penalty badhti rahegi.\n\n'+
      '_'+shopName+'_';
  } else if(daysInfo.daysLeft>=0 && daysInfo.daysLeft<=7){
    // Due soon
    msg = 'Namaste '+g.customer+' ji 🙏\n\n'+
      '*'+shopName+'* se yaad dila rahe hain —\n\n'+
      'Aapka girvi loan *'+daysInfo.daysLeft+' din mein due* hai.\n\n'+
      'Girvi No: *'+g.grvNo+'*\n'+
      'Item: '+_waItemDesc+'\n'+
      '*Outstanding: ₹'+Math.round(outstanding).toLocaleString('en-IN')+'*\n'+
      (daysInfo.dueDate?'Due Date: '+fmtDate(dbDayKey(daysInfo.dueDate))+'\n':'')+
      '\nSamay par payment karein. Koi bhi sahayta ke liye hum available hain.\n\n'+
      '_'+shopName+'_';
  } else {
    // General reminder
    msg = 'Namaste '+g.customer+' ji 🙏\n\n'+
      '*'+shopName+'* mein aapka girvi loan active hai.\n\n'+
      'Girvi No: *'+g.grvNo+'*\n'+
      'Item: '+_waItemDesc+'\n'+
      'Principal: ₹'+Math.round(g.principal).toLocaleString('en-IN')+'\n'+
      '*Outstanding: ₹'+Math.round(outstanding).toLocaleString('en-IN')+'*\n\n'+
      'Kisi bhi payment ya query ke liye shop par aayen.\n\n'+
      '_'+shopName+'_';
  }

  if(typeof saasActivityLog==='function') saasActivityLog('whatsapp','Girvi reminder sent to '+g.customer);
  var phone = g.phone.replace(/\D/g,'');
  if(phone.length===10) phone='91'+phone;
  window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank');
}

// ── PREMIUM DETAIL VIEW — Features 2, 3, 7, 11 ─────────────────────────
function openGirviDetail(gid){
  var g = (S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g) return;
  var outstanding   = girviOutstanding(g);
  var penObj        = girviOutstandingWithPenalty(g);
  var interest      = girviInterestAccrued(g);
  var penalty       = penObj.penalty;
  var totalPaid     = girviTotalPaid(g);
  var _daysElapsed  = girviDaysSince(g.startDate);
  var ymd           = girviExactDuration(g.startDate);
  var status        = g.status;
  var ltv           = girviLTV(g);
  var ltvL          = girviLTVLabel(ltv);
  var daysInfo      = girviDaysInfo(g);
  var _allIt = Array.isArray(g.items)&&g.items.length ? g.items : (g.item?[g.item]:[]);
  var mktVal   = _allIt.reduce(function(s,it){ return s+getRate(it.metal||'gold',it.purity||'22K')*(parseFloat(it.weight||it.grossWt)||0)*(parseInt(it.qty)||1);},0);
  var canAct        = status!=='closed';

  // ── Feature 2: Editable final amount ──────────────────────────────────
  var calcTotal     = penObj.amount; // system-calculated, never overwritten
  var displayAmt    = (g.adjustedAmount!=null) ? g.adjustedAmount : calcTotal;
  var adjDiff       = (g.adjustedAmount!=null) ? (g.adjustedAmount - calcTotal) : 0;
  var adjHtml = canAct ?
    '<div style="background:var(--card2);border:1px solid var(--border2);border-radius:12px;padding:13px;margin-bottom:14px;">'+
      '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:10px;">'+svgIcon('edit')+' Payable Amount</div>'+
      '<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">'+
        '<div style="flex:1;">'+
          '<div style="font-size:var(--text-xs);color:var(--text3);margin-bottom:3px;">System Calculated</div>'+
          '<div style="font-size:16px;font-weight:800;color:var(--text2);">₹'+Math.round(calcTotal).toLocaleString('en-IN')+'</div>'+
        '</div>'+
        '<div style="font-size:18px;color:var(--text3);">→</div>'+
        '<div style="flex:1;">'+
          '<div style="font-size:var(--text-xs);color:var(--text3);margin-bottom:3px;">Owner Adjusted</div>'+
          '<input id="gd-adj-amount" type="number" step="100" value="'+(g.adjustedAmount!=null?Math.round(g.adjustedAmount):'')+'"'+
            ' placeholder="'+Math.round(calcTotal)+'"'+
            ' oninput="gdPreviewAdj('+Math.round(calcTotal)+')"'+
            ' style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:9px;border:1.5px solid var(--gold);background:rgba(179,146,87,.05);color:var(--text1);font-size:15px;font-weight:800;font-family:inherit;">'+
        '</div>'+
      '</div>'+
      (adjDiff!==0?'<div id="gd-adj-diff" style="font-size:12px;color:'+(adjDiff<0?'var(--success)':'var(--warning)')+';font-weight:600;margin-bottom:8px;">'+
        (adjDiff<0?'🟢 Discount/Waiver: ₹'+Math.round(Math.abs(adjDiff)).toLocaleString('en-IN'):'🟡 Extra Charge: ₹'+Math.round(adjDiff).toLocaleString('en-IN'))+
      '</div>':'<div id="gd-adj-diff" style="font-size:12px;color:var(--text3);margin-bottom:8px;"></div>')+
      '<select id="gd-adj-reason" style="width:100%;padding:8px 10px;border-radius:9px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;margin-bottom:8px;">'+
        '<option value="">-- Select Reason --</option>'+
        '<option value="Round Off">Round Off</option>'+
        '<option value="Discount">Discount</option>'+
        '<option value="Relationship Customer">Relationship Customer</option>'+
        '<option value="Special Case">Special Case</option>'+
        '<option value="Manual Correction">Manual Correction</option>'+
        '<option value="Other">Other</option>'+
      '</select>'+
      '<div style="display:flex;gap:7px;">'+
        '<button onclick="gdSaveAdjAmount(\''+jsAttrEsc(gid)+'\')" style="flex:1;padding:9px;border-radius:9px;border:none;background:var(--gold);color:#1a1200;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;">'+svgIcon('save')+' Set Amount</button>'+
        (g.adjustedAmount!=null?'<button onclick="gdResetAdjAmount(\''+jsAttrEsc(gid)+'\')" style="padding:9px 13px;border-radius:9px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:12px;cursor:pointer;font-family:inherit;">↺ Reset</button>':'')+
      '</div>'+
      (g.amountAdjLog&&g.amountAdjLog.length?
        '<div style="margin-top:8px;font-size:11px;color:var(--text3);">Last adjustment: '+
        fmtDate(g.amountAdjLog[g.amountAdjLog.length-1].ts)+' by '+
        escHtml(g.amountAdjLog[g.amountAdjLog.length-1].user)+' — '+
        escHtml(g.amountAdjLog[g.amountAdjLog.length-1].reason||'No reason')+
        '</div>':'')+
    '</div>'
  : '';

  // ── Feature 3: Enhanced duration display ──────────────────────────────
  var durationStr = '';
  if(ymd.years>0) durationStr += ymd.years+' yr'+(ymd.years>1?'s':'')+' ';
  if(ymd.months>0) durationStr += ymd.months+' mo ';
  if(ymd.days>0 || (!ymd.years&&!ymd.months)) durationStr += ymd.days+' day'+(ymd.days!==1?'s':'');

  // ── Feature 7: Notes ──────────────────────────────────────────────────
  var notesRows = (g.notesList||[]).slice().reverse().map(function(n){
    return '<div style="padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.025);margin-bottom:6px;">'+
      '<div style="font-size:13px;color:var(--text1);">'+escHtml(n.text)+'</div>'+
      '<div style="font-size:var(--text-xs);color:var(--text3);margin-top:3px;">'+fmtDate(n.ts)+' '+fmtTime(n.ts)+(n.user?' · '+escHtml(n.user):'')+'</div>'+
    '</div>';
  }).join('');
  var notesHtml = canAct ?
    '<div style="margin-bottom:14px;">'+
      '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:8px;">'+svgIcon('doc')+' Notes</div>'+
      notesRows+
      '<div style="display:flex;gap:7px;margin-top:6px;">'+
        '<input id="gd-note-input" type="text" placeholder="Add a note…" style="flex:1;padding:9px 11px;border-radius:9px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;" onkeydown="if(event.key===\'Enter\')gdAddNote(\''+jsAttrEsc(gid)+'\')">'+
        '<button onclick="gdAddNote(\''+jsAttrEsc(gid)+'\')" style="padding:9px 14px;border-radius:9px;border:none;background:var(--gold);color:#1a1200;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;">+</button>'+
      '</div>'+
    '</div>'
  : (notesRows ? '<div style="margin-bottom:14px;"><div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:8px;">'+svgIcon('doc')+' Notes</div>'+notesRows+'</div>' : '');

  // ── Feature 11: Full audit timeline ───────────────────────────────────
  var allEvents = [];
  // girviEventDate (08-girvi-viewmode.js) gives a payment its real date, not
  // the moment it was typed in; runs at render time, after 08 has loaded.
  (g.ledger||[]).forEach(function(l){ if(girviLedgerIsPayment(l)) return; allEvents.push({ts:girviEventDate(g,l),type:l.type,note:l.note,user:l.user||''}); });
  (g.payments||[]).forEach(function(p){ var dt=/^(penalty|refund|topup|waiver)$/.test(p.type); allEvents.push({ts:p.date||p.ts,type:dt?p.type:'payment',note:girviPayLabel(p)+' ₹'+Math.round(p.amount).toLocaleString('en-IN')+(dt?'':' via '+(p.mode||'Cash')),user:p.user||''}); });
  (g.notesList||[]).forEach(function(n){ allEvents.push({ts:n.ts,type:'note',note:'Note: '+n.text,user:n.user||''}); });
  (g.amountAdjLog||[]).forEach(function(a){ allEvents.push({ts:a.ts,type:'adjustment',note:'Amount adjusted to ₹'+Math.round(a.newAmount).toLocaleString('en-IN')+' ('+a.reason+')',user:a.user||''}); });
  allEvents.sort(function(a,b){ return new Date(b.ts)-new Date(a.ts); });
  var icons={created:'🟢',payment:'💸',closed:'🔒',defaulted:'🔴',edit:'✏️',renewal:'🔄',waiver:'💚',penalty:'⚠️',note:'📝',adjustment:'🔧'};
  var timelineRows = allEvents.slice(0,12).map(function(l){
    return '<div class="gd-tl-item">'+
      '<div class="gd-tl-dot" style="background:'+(l.type==='payment'?'var(--success)':l.type==='closed'?'var(--text3)':l.type==='defaulted'?'var(--danger)':l.type==='note'?'var(--info)':l.type==='adjustment'?'var(--warning)':'var(--gold)')+'"></div>'+
      '<div class="gd-tl-text">'+(icons[l.type]||'📋')+' '+escHtml(l.note||'')+(l.user?' <span style="color:var(--text3);font-size:var(--text-xs);">· '+escHtml(l.user)+'</span>':'')+'</div>'+
      '<div class="gd-tl-date">'+fmtDate(l.ts)+(girviIsDateOnly(l.ts)?'':' '+fmtTime(l.ts))+'</div>'+
    '</div>';
  }).join('');

  // Payment rows — same ledger math the receipt uses, so every payment
  // shows where the money went (interest vs principal) and what the
  // balance was right after, not just a bare amount and date.
  var _ledger = girviLedgerState(g);
  var _runBal = g.principal;
  var payRowsData = _ledger.payments.map(function(p){
    _runBal = _runBal - (p.principalPortion||0);
    return {p:p, balAfter:Math.max(0,_runBal)};
  }).reverse();
  var payRows = payRowsData.map(function(row){
    var p=row.p;
    var isAdj = p.type==='penalty'||p.type==='refund'||p.type==='topup';
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:0.5px solid var(--border);font-size:12px;">'+
      '<div>'+
        '<div style="font-weight:700;font-size:13px;">\u20b9'+Math.round(p.amount).toLocaleString('en-IN')+' <span style="font-weight:400;color:var(--text3);font-size:11px;">'+escHtml(p.mode||(isAdj?p.type:'Cash'))+'</span></div>'+
        (isAdj?'':'<div style="font-size:11px;color:var(--text3);">Interest \u20b9'+Math.round(p.interestPortion||0).toLocaleString('en-IN')+' \u2022 Principal \u20b9'+Math.round(p.principalPortion||0).toLocaleString('en-IN')+'</div>')+
      '</div>'+
      '<div style="text-align:right;">'+
        '<div style="font-size:11px;color:var(--text3);">'+fmtDate(p.date)+'</div>'+
        '<div style="font-size:11px;font-weight:600;">Bal \u20b9'+Math.round(row.balAfter).toLocaleString('en-IN')+'</div>'+
      '</div>'+
    '</div>';
  }).join('');

  // Due status banner
  var statusBanner='';
  if(status!=='closed'){
    if(daysInfo.overdue>0){
      statusBanner='<div style="background:var(--danger-soft);border:1px solid rgba(168,49,42,.3);border-radius:10px;padding:10px 14px;margin-bottom:14px;display:flex;align-items:center;gap:10px;">'+
        '<span style="font-size:22px;">🚨</span>'+
        '<div><div style="font-weight:700;color:var(--danger);font-size:14px;">'+daysInfo.overdue+' Din Overdue!</div>'+
        '<div style="font-size:12px;color:var(--text3);">Penalty: +₹'+Math.round(penalty).toLocaleString('en-IN')+' added</div></div>'+
      '</div>';
    } else if(daysInfo.daysLeft>=0&&daysInfo.daysLeft<=7){
      statusBanner='<div style="background:var(--warning-soft);border:1px solid rgba(138,78,12,.3);border-radius:10px;padding:10px 14px;margin-bottom:14px;display:flex;align-items:center;gap:10px;">'+
        '<span style="font-size:22px;">⏰</span>'+
        '<div><div style="font-weight:700;color:var(--warning);font-size:14px;">'+(daysInfo.daysLeft===0?'Due today!':daysInfo.daysLeft+' Din Mein Due')+'</div>'+
        '<div style="font-size:12px;color:var(--text3);">Due: '+fmtDate(dbDayKey(daysInfo.dueDate))+'</div></div>'+
      '</div>';
    }
  }

  var html = statusBanner+
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">'+
      '<div style="background:var(--card2);border-radius:11px;padding:11px 13px;">'+
        '<div style="font-size:var(--text-xs);color:var(--text3);font-weight:700;text-transform:uppercase;margin-bottom:5px;">'+svgIcon('user')+' Customer</div>'+
        '<div style="font-size:15px;font-weight:700;">'+escHtml(g.customer)+'</div>'+
        '<div style="font-size:12px;color:var(--text3);">'+svgIcon('phone')+' '+escHtml(g.phone)+'</div>'+
        (g.address?'<div style="font-size:11px;color:var(--text3);margin-top:2px;">'+escHtml(g.address)+'</div>':'')+
      '</div>'+
      (function(){
        var _its=_allIt;
        var _twD=_its.reduce(function(s,it){return s+(parseFloat(it.weight||it.grossWt)||0)*(parseInt(it.qty)||1);},0);
        if(_its.length===1){
          var it=_its[0];
          return '<div style="background:var(--card2);border-radius:11px;padding:11px 13px;">'+
            '<div style="font-size:var(--text-xs);color:var(--text3);font-weight:700;text-transform:uppercase;margin-bottom:5px;">'+svgIcon('gem')+' Item Pledged</div>'+
            '<div style="font-size:14px;font-weight:700;">'+escHtml(it.type||'Item')+(it.qty>1?' ×'+it.qty:'')+'</div>'+
            '<div style="font-size:12px;color:var(--text3);">'+escHtml(it.purity||'')+' '+escHtml(it.metal||'')+(it.weight||it.grossWt?' · '+escHtml(String(it.weight||it.grossWt))+'g':'')+'</div>'+
            (it.desc?'<div style="font-size:11px;color:var(--text3);margin-top:2px;">'+escHtml(it.desc)+'</div>':'')+
            (mktVal>0?'<div style="font-size:12px;color:var(--gold);font-weight:600;margin-top:4px;">Mkt: ₹'+Math.round(mktVal).toLocaleString('en-IN')+'</div>':'')+
          '</div>';
        }
        return '<div style="background:var(--card2);border-radius:11px;padding:11px 13px;">'+
          '<div style="font-size:var(--text-xs);color:var(--text3);font-weight:700;text-transform:uppercase;margin-bottom:6px;">'+svgIcon('gem')+' '+_its.length+' Items · '+_twD.toFixed(2)+'g</div>'+
          _its.map(function(it){
            return '<div style="font-size:12px;padding:3px 0;border-bottom:0.5px solid rgba(179,146,87,.1);">'+
              '<span style="font-weight:700;">'+escHtml(it.type||'Item')+(it.qty>1?' ×'+it.qty:'')+'</span>'+
              '<span style="color:var(--text3);"> '+escHtml(it.purity||'')+' '+escHtml(it.metal||'')+((it.weight||it.grossWt)?' '+escHtml(String(it.weight||it.grossWt))+'g':'')+'</span>'+
            '</div>';
          }).join('')+
        '</div>';
      })()+
    '</div>'+
    // ── Feature 3: Full duration & interest breakdown ──────────────────
    '<div style="background:linear-gradient(135deg,rgba(179,146,87,.06),rgba(179,146,87,.02));border:0.5px solid rgba(179,146,87,.2);border-radius:12px;padding:14px;margin-bottom:14px;">'+
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">'+
        '<div style="text-align:center;">'+
          '<div style="font-size:18px;font-weight:800;color:var(--gold);">₹'+Math.round(_ledger.principal).toLocaleString('en-IN')+'</div>'+
          '<div style="font-size:var(--text-xs);color:var(--text3);text-transform:uppercase;">Loan Balance</div>'+
        '</div>'+
        '<div style="text-align:center;">'+
          '<div style="font-size:18px;font-weight:800;color:var(--warning);">₹'+Math.round(interest).toLocaleString('en-IN')+'</div>'+
          '<div style="font-size:var(--text-xs);color:var(--text3);text-transform:uppercase;">Interest</div>'+
        '</div>'+
        '<div style="text-align:center;">'+
          '<div style="font-size:18px;font-weight:800;color:'+(status==='closed'?'var(--success)':penalty>0?'var(--danger)':'var(--gold)')+';">₹'+Math.round(displayAmt).toLocaleString('en-IN')+(g.adjustedAmount!=null?'*':'')+'</div>'+
          '<div style="font-size:var(--text-xs);color:var(--text3);text-transform:uppercase;">'+(status==='closed'?'Closed':'Payable')+(g.adjustedAmount!=null?' (adj)':'')+'</div>'+
        '</div>'+
      '</div>'+
      '<div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--text2);margin-bottom:6px;">'+
        '<div>\ud83d\udcc5 Started <strong>'+fmtDate(g.startDate)+'</strong></div>'+
        '<div>\u23f1 <strong>'+durationStr+'</strong> ago ('+_daysElapsed+' days)</div>'+
        '<div>\ud83d\udcc8 <strong>'+escHtml(String(g.interestRate))+'% '+(g.rateType==='yearly'?'p.a.':'p.m.')+(g.compound?' compound':' simple')+'</strong></div>'+
        '<div>\ud83d\udcb3 Paid so far <strong>\u20b9'+Math.round(totalPaid).toLocaleString('en-IN')+'</strong></div>'+
      '</div>'+
      (penalty>0?'<div style="font-size:12px;color:var(--danger);font-weight:600;">\u26a0 Penalty for late payment: +\u20b9'+Math.round(penalty).toLocaleString('en-IN')+'</div>':'')+
      (g.adjustedAmount!=null?'<div style="font-size:11px;color:var(--text3);margin-top:4px;">* Adjusted amount. System calc: \u20b9'+Math.round(calcTotal).toLocaleString('en-IN')+'</div>':'')+
    '</div>'+
    // ── Customer vs Financer margin — only shown when this loan has
    // financer details attached (see girviMargin() in 04-orders-detail.js,
    // fully additive, doesn't touch the customer-side interest engine) ──
    (girviHasFinancer(g) ? (function(){
      var m = girviMargin(g);
      var marginColor = m.margin>=0 ? 'var(--success)' : 'var(--danger)';
      return '<div style="background:var(--card2);border:1px solid var(--border2);border-radius:12px;padding:12px 14px;margin-bottom:14px;">'+
        '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:10px;">\ud83e\udd1d Financer: '+escHtml(g.financerName)+' ('+escHtml(String(g.financerRate))+'% '+(g.financerRateType==='yearly'?'p.a.':'p.m.')+')</div>'+
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">'+
          '<div style="flex:1;min-width:100px;"><div style="font-size:var(--text-xs);color:var(--text3);">Customer gives us</div><div style="font-weight:800;color:var(--gold);">\u20b9'+Math.round(m.customerInterest).toLocaleString('en-IN')+'</div></div>'+
          '<div style="flex:1;min-width:100px;"><div style="font-size:var(--text-xs);color:var(--text3);">We pay financer</div><div style="font-weight:800;color:var(--text2);">\u20b9'+Math.round(m.financerInterest).toLocaleString('en-IN')+'</div></div>'+
          '<div style="flex:1;min-width:100px;"><div style="font-size:var(--text-xs);color:var(--text3);">Our margin</div><div style="font-weight:800;color:'+marginColor+';">\u20b9'+Math.round(m.margin).toLocaleString('en-IN')+'</div></div>'+
        '</div>'+
      '</div>';
    })() : '')+
    // ── Adjustable final amount — tucked away; most loans never need this ──
    (canAct?
      '<details style="margin-bottom:14px;">'+
        '<summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--text3);padding:2px 0;">\u270f\ufe0f Adjust payable amount (discount / waiver / correction)</summary>'+
        '<div style="margin-top:8px;">'+adjHtml+'</div>'+
      '</details>'
    :'')+
    // Payment history
    (payRows?
      '<div style="margin-bottom:14px;">'+
        '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px;">'+svgIcon('cash')+' Payment History — Paid: ₹'+Math.round(totalPaid).toLocaleString('en-IN')+'</div>'+
        payRows+
      '</div>'
    :'<div style="font-size:12px;color:var(--text3);margin-bottom:12px;">No payments yet.</div>')+
    girviStatementHtml(g)+
    // ── Feature 7: Notes ──────────────────────────────────────────────
    notesHtml+
    // ── Feature 11: Audit trail ────────────────────────────────────────
    // Ornament photos taken when the pledge came in. They live on the
    // customer's profile, so they are looked up rather than stored twice.
    (function(){
      var c = (S.customers||[]).find(function(x){ return x.id===g.customerId; });
      var pics = (c && c.ornamentPhotos || []).filter(function(p){ return p.girviId===g.id; });
      if(!pics.length) return '';
      // Photos stay hidden until asked for ("View photos of the ornament"); tapping one opens the zoomable full-screen viewer.
      _pvList = [];
      return '<details style="margin-bottom:14px;">'+
        '<summary style="font-size:12px;font-weight:700;color:var(--gold-dark);cursor:pointer;padding:6px 0;">'+svgIcon('camera')+' View photos of the ornament ('+pics.length+')</summary>'+
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;">'+
          pics.map(function(p){
            // store-proxy accepts arbitrary JSON, so dataUrl can't be trusted
            // verbatim in href -- a real ornament photo is always a data:image/
            // URI (produced client-side by gfCompressPhoto's canvas re-encode);
            // anything else (e.g. javascript:...) is refused outright, same
            // scheme-whitelist pattern as the product photo link (02-ui-
            // inactivity-modals.js). img src is harmless either way, but kept
            // consistent with the href it sits inside the same <a> as.
            var safeDataUrl=(p.dataUrl&&p.dataUrl.indexOf('data:image/')===0)?p.dataUrl:'';
            if(!safeDataUrl) return '';
            _pvList.push(safeDataUrl);
            return '<button type="button" onclick="openPhotoViewer('+(_pvList.length-1)+')" style="display:block;padding:0;cursor:zoom-in;background:none;aspect-ratio:1;border-radius:10px;overflow:hidden;border:1px solid var(--border2);">'+
              '<img src="'+escHtml(safeDataUrl)+'" style="width:100%;height:100%;object-fit:cover;display:block;">'+
            '</button>';
          }).join('')+
        '</div>'+
      '</details>';
    }())+
    '<div style="margin-bottom:14px;">'+
      '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:8px;">'+svgIcon('clipboard')+' Audit Trail</div>'+
      '<div class="gd-timeline">'+timelineRows+'</div>'+
    '</div>'+
    // Actions — Add Payment is the one thing a jeweller does constantly
    // (collecting interest), so it alone stays in a sticky bar; everything
    // else collapses under "More actions" (UI/UX audit, 15 Oct). Ledger /
    // Timeline / Receipt used to be bolted on by an override in
    // 08-girvi-viewmode.js that re-opened this modal and appended a second
    // action block — which is where the duplicate Edit, WhatsApp and Renew
    // buttons came from. Merged in here so each action appears exactly once.
    (canAct?
      '<div class="gd-sticky-pay">'+
        '<button onclick="openGirviPayment(\''+jsAttrEsc(gid)+'\')" style="width:100%;padding:13px;min-height:44px;border-radius:11px;border:none;background:var(--gold);color:#1a1200;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;">'+svgIcon('cash')+' Add Payment</button>'+
      '</div>'+
      '<details>'+
        '<summary style="cursor:pointer;list-style:none;text-align:center;font-size:12px;font-weight:700;color:var(--text3);padding:8px 0;">More actions <span class="detail-arrow" style="font-weight:400;">&#9662;</span></summary>'+
        '<div style="margin-top:4px;">'+
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;">'+
            '<button onclick="girviWhatsApp(\''+jsAttrEsc(gid)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid #25d36640;background:#25d36622;color:#25d366;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">'+svgIcon('chat')+' WhatsApp</button>'+
            '<button onclick="callCustomer(\''+jsAttrEsc(g.phone)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid var(--border);background:var(--card2);color:var(--success);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">'+svgIcon('phone')+' Call</button>'+
            '<button onclick="openGirviEditModal(\''+jsAttrEsc(gid)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('edit')+' Edit</button>'+
          '</div>'+
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:7px;">'+
            '<button onclick="openGirviRenewalModal(\''+jsAttrEsc(gid)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid rgba(26,74,138,.3);background:var(--info-soft);color:var(--info);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('refresh')+' Renew</button>'+
            '<button onclick="openGirviLedger(\''+jsAttrEsc(gid)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid rgba(28,96,64,.3);background:rgba(28,96,64,.08);color:var(--success);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('book')+' Ledger</button>'+
            '<button onclick="openGirviTimeline(\''+jsAttrEsc(gid)+'\')" style="padding:10px 4px;border-radius:10px;border:1px solid rgba(138,78,12,.3);background:rgba(138,78,12,.08);color:var(--warning);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('clipboard')+' Timeline</button>'+
          '</div>'+
          '<div style="margin-top:7px;">'+
            '<button onclick="openGirviReceiptModal(\''+jsAttrEsc(gid)+'\',\'creation\')" style="width:100%;padding:10px 4px;border-radius:10px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('doc')+' Receipt</button>'+
          '</div>'+
          '<div style="margin-top:7px;">'+
            '<button onclick="closeGirviManual(\''+jsAttrEsc(gid)+'\')" style="width:100%;padding:10px 4px;border-radius:10px;border:1px solid rgba(28,96,64,.3);background:var(--success-soft);color:var(--success);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">'+svgIcon('unlock')+' Release Item</button>'+
          '</div>'+
          // Mark Default is a high-consequence, rare action (declares the loan
          // defaulted) — kept apart from Release Item and styled as a plain
          // secondary link so it can't be mistapped as the matching other half
          // of a button pair (UI/UX audit, 15 Oct).
          '<div style="text-align:center;margin-top:10px;">'+
            '<button onclick="markGirviDefault(\''+jsAttrEsc(gid)+'\')" style="padding:10px 12px;min-height:var(--tap);border:none;background:none;color:var(--danger);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;text-decoration:underline;">'+svgIcon('alert')+' Mark as Defaulted</button>'+
          '</div>'+
        '</div>'+
      '</details>'
    :'<div style="text-align:center;padding:10px;font-size:13px;color:var(--text3);">🔒 This loan is '+status+'. No further actions.</div>');

  document.getElementById('gd-title').innerHTML=svgIcon('gem')+' '+escHtml(g.grvNo)+' &nbsp;'+girviStatusBadge(status);
  document.getElementById('gd-body').innerHTML=html;
  document.getElementById('girvi-detail-modal').style.display='block';
}

// ── Feature 2: Adj amount helpers ──────────────────────────────────────
function gdPreviewAdj(calcTotal){
  var inp=document.getElementById('gd-adj-amount');
  var el=document.getElementById('gd-adj-diff');
  if(!inp||!el) return;
  var val=parseFloat(inp.value);
  if(!val||isNaN(val)){el.textContent='';return;}
  var diff=val-calcTotal;
  el.innerHTML=diff<0?'🟢 Discount/Waiver: ₹'+Math.round(Math.abs(diff)).toLocaleString('en-IN'):
               diff>0?'🟡 Extra Charge: ₹'+Math.round(diff).toLocaleString('en-IN'):'✅ Same as calculated';
  el.style.color=diff<0?'var(--success)':diff>0?'var(--warning)':'var(--text3)';
}
function gdSaveAdjAmount(gid){
  var g=(S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g){toast('Not found');return;}
  var inp=document.getElementById('gd-adj-amount');
  var reason=(document.getElementById('gd-adj-reason')||{}).value||'';
  if(!inp){return;}
  var val=parseFloat(inp.value);
  if(!val||val<0){toast('⚠ Enter a valid amount');return;}
  if(!reason){toast('⚠ Please select a reason for adjustment');return;}
  var oldVal=g.adjustedAmount;
  var calcTotal=girviOutstandingWithPenalty(g).amount;
  g.adjustedAmount=val;
  if(!g.amountAdjLog) g.amountAdjLog=[];
  var currentUser=(typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'User'):'User';
  if(!g.amountAdjLog)g.amountAdjLog=[];
  g.amountAdjLog.push({
    oldAmount: oldVal!=null?oldVal:calcTotal,
    newAmount: val,
    calcAmount: calcTotal,
    diff: val-calcTotal,
    reason: reason,
    user: currentUser,
    ts: new Date().toISOString()
  });
  if(!g.ledger)g.ledger=[];
  g.ledger.push({type:'adjustment',note:'Amount adjusted to ₹'+Math.round(val).toLocaleString('en-IN')+' ('+reason+')',ts:new Date().toISOString(),user:currentUser});
  if(typeof auditLog==='function') auditLog('update','girvi',g.id,'Amount adjusted: ₹'+Math.round(val)+' reason: '+reason);
  saveToCloud(function(err){
    openGirviDetail(gid);
    toast(err?'⚠ Saved locally':'✅ Amount adjusted to ₹'+Math.round(val).toLocaleString('en-IN'));
  });
}
function gdResetAdjAmount(gid){
  var g=(S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g) return;
  var currentUser=(typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'User'):'User';
  if(!g.ledger)g.ledger=[];
  g.ledger.push({type:'adjustment',note:'Adjusted amount reset to system-calculated',ts:new Date().toISOString(),user:currentUser});
  delete g.adjustedAmount;
  saveToCloud(function(err){
    openGirviDetail(gid);
    toast(err?'⚠ Saved locally':'↺ Reset to system-calculated amount');
  });
}
// ── Feature 7: Add note ──────────────────────────────────────────────────
function gdAddNote(gid){
  var g=(S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g) return;
  var inp=document.getElementById('gd-note-input');
  if(!inp) return;
  var text=inp.value.trim();
  if(!text){toast('⚠ Note cannot be empty');return;}
  if(!g.notesList) g.notesList=[];
  var currentUser=(typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'User'):'User';
  if(!g.notesList)g.notesList=[];
  g.notesList.push({text:text,ts:new Date().toISOString(),user:currentUser});
  if(!g.ledger)g.ledger=[];
  g.ledger.push({type:'note',note:'Note: '+text,ts:new Date().toISOString(),user:currentUser});
  inp.value='';
  saveToCloud(function(err){
    openGirviDetail(gid);
    toast(err?'⚠ Saved locally':'📝 Note added!');
  });
}
function closeGirviDetail(){
  document.getElementById('girvi-detail-modal').style.display='none';
}

// ── PAYMENT MODAL (enhanced) ──────────────────────────────────────────
function openGirviPayment(gid){
  _currentPayGid = gid;
  var g = (S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g){toast('Not found');return;}
  if(g.status==='closed'){toast('Already closed');return;}
  var outstanding = girviOutstandingWithPenalty(g).amount;
  var monthly     = girviMonthlyInterest(g);
  var interest    = girviInterestAccrued(g);

  var html=
    // Big outstanding number
    '<div style="text-align:center;padding:14px 0 10px;">'+
      '<div style="font-size:11px;color:var(--text3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">Total Outstanding</div>'+
      '<div style="font-size:clamp(22px,7vw,32px);font-weight:800;color:var(--danger);">\u20b9'+Math.round(outstanding).toLocaleString('en-IN')+'</div>'+
      '<div style="font-size:12px;color:var(--text3);margin-top:3px;">'+
        '\u20b9'+Math.round(girviLedgerState(g).principal).toLocaleString('en-IN')+' principal + '+
        '\u20b9'+Math.round(interest).toLocaleString('en-IN')+' interest'+
      '</div>'+
    '</div>'+
    // Quick payment buttons
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">'+
      '<div style="font-size:11px;color:var(--text3);width:100%;font-weight:600;text-transform:uppercase;letter-spacing:.06em;">Quick amounts:</div>'+
      // QA 1 Oct P1-9: offered a month's interest even when none was due, which
      // silently became advance interest. Offer what is actually due.
      (Math.round(interest)>0?'<button onclick="setPayAmt('+Math.round(interest)+')" style="padding:5px 11px;border-radius:100px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">Interest due \u20b9'+Math.round(interest).toLocaleString('en-IN')+'</button>':'')+
      '<button onclick="setPayAmt('+Math.round(outstanding/2)+')" style="padding:5px 11px;border-radius:100px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;">Half \u20b9'+Math.round(outstanding/2).toLocaleString('en-IN')+'</button>'+
      '<button onclick="setPayAmt('+Math.round(outstanding)+')" style="padding:5px 11px;border-radius:100px;border:1px solid var(--gold);background:rgba(179,146,87,.1);color:var(--gold);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">Full \u20b9'+Math.round(outstanding).toLocaleString('en-IN')+'</button>'+
    '</div>'+
    // Amount input
    '<div style="position:relative;margin-bottom:9px;">'+
      '<span style="position:absolute;left:13px;top:50%;transform:translateY(-50%);color:var(--text3);font-size:16px;font-weight:700;">\u20b9</span>'+
      '<input id="pay-amount" type="number" step="100" placeholder="Enter amount" inputmode="numeric"'+
        ' oninput="updatePayBalance('+Math.round(outstanding)+')"'+
        ' style="width:100%;box-sizing:border-box;padding:14px 14px 14px 30px;border-radius:11px;border:1.5px solid var(--border);background:var(--card2);color:var(--text1);font-size:20px;font-family:inherit;font-weight:800;">'+
    '</div>'+
    '<div id="pay-balance-preview" style="font-size:12px;color:var(--text3);text-align:center;margin-bottom:12px;"></div>'+
    // Mode + Date
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:9px;">'+
      '<select id="pay-mode" style="padding:10px;border-radius:11px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;">'+
        '<option value="cash">💵 Cash</option><option value="upi">📱 UPI</option>'+
        '<option value="bank">🏦 Bank Transfer</option><option value="cheque">📝 Cheque</option>'+
      '</select>'+
      '<input id="pay-date" type="date" style="padding:10px;border-radius:11px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;">'+
    '</div>'+
    '<select id="pay-type" style="width:100%;padding:9px 12px;border-radius:11px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;margin-bottom:9px;">'+
      '<option value="general">💳 General Payment</option>'+
      '<option value="interest">📅 Interest Only (Item Stays Pledged)</option>'+
      '<option value="partial">🔢 Partial Principal Repayment</option>'+
      '<option value="full">🔓 Full Redemption (Close Girvi)</option>'+
    '</select>'+
    '<input id="pay-ref" type="text" placeholder="Reference / note (optional)"'+
      ' style="width:100%;box-sizing:border-box;padding:9px 12px;border-radius:11px;border:1px solid var(--border);background:var(--card2);color:var(--text1);font-size:13px;font-family:inherit;margin-bottom:12px;">'+
    '<div style="display:flex;gap:8px;">'+
      '<button onclick="closeGirviDetail()" style="flex:1;padding:12px;border-radius:11px;border:1px solid var(--border);background:var(--card2);color:var(--text2);font-size:14px;font-weight:600;cursor:pointer;font-family:inherit;">Cancel</button>'+
      '<button onclick="submitGirviPayment(\''+jsAttrEsc(gid)+'\')" style="flex:2;padding:12px;border-radius:11px;border:none;background:var(--gold);color:#1a1200;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;">\ud83d\udcb8 Record Payment</button>'+
    '</div>';

  document.getElementById('gd-title').innerHTML='\ud83d\udcb8 Payment — '+escHtml(g.grvNo);
  document.getElementById('gd-body').innerHTML=html;
  document.getElementById('pay-date').value=dbDayKey(new Date());
  document.getElementById('girvi-detail-modal').style.display='block';
  setTimeout(function(){var el=document.getElementById('pay-amount');if(el)el.focus();},120);
}

function setPayAmt(amt){
  var el=document.getElementById('pay-amount');
  if(el){el.value=amt;updatePayBalance(null);}
}

function updatePayBalance(outstanding){
  var amt = parseFloat(document.getElementById('pay-amount').value)||0;
  var el  = document.getElementById('pay-balance-preview');
  if(!el||!amt) return;
  if(outstanding===null){
    var g = _currentPayGid ? (S.girvi||[]).find(function(x){return x.id===_currentPayGid;}) : null;
    outstanding = g ? girviOutstandingWithPenalty(g).amount : 0;
  }
  var remaining = Math.max(0, outstanding-amt);
  el.innerHTML = remaining<=0
    ? '<span style="color:var(--success);font-weight:700;">\u2713 Full payment — loan will be CLOSED</span>'
    : 'Balance after payment: <strong>\u20b9'+Math.round(remaining).toLocaleString('en-IN')+'</strong>';
}

// DELIBERATELY NOT SUBSCRIPTION-GATED. If a customer walks in to repay a pawn
// loan and collect his gold, blocking it hurts him, not the shop that owes us
// money. Tanish chose to lose that leverage; flagged in HANDOFF as unsettled,
// so do not "fix" this omission without checking there first.
function submitGirviPayment(gid){
  if(_girviLocked(gid)){ toast('Payment already being recorded — please wait'); return; }
  var g = (S.girvi||[]).find(function(x){return x.id===gid;});
  if(!g) return;
  var amount = parseFloat(document.getElementById('pay-amount').value);
  var mode   = document.getElementById('pay-mode').value;
  var date   = document.getElementById('pay-date').value;
  var ref    = (document.getElementById('pay-ref').value||'').trim();
  var payTypeEl = document.getElementById('pay-type');
  var payType = payTypeEl ? payTypeEl.value : 'general';
  var currentUser=(typeof SAAS!=='undefined'&&SAAS.user)?(SAAS.user.name||SAAS.user.email||'User'):'User';
  if(!amount||amount<=0){toast('⚠ Enter valid amount');return;}
  if(!date){toast('⚠ Enter payment date');return;}
  var outstanding = girviOutstandingWithPenalty(g).amount;
  var interest    = girviInterestAccrued(g);

  // Determine auto payment type if not set
  if(!payTypeEl){
    if(Math.abs(amount - interest) < 2) payType='interest';
    else if(amount >= outstanding - 0.5) payType='full';
    else if(amount < outstanding) payType='partial';
  }

  function doSubmit(writeOff){
    var _snap = _girviSnapshot(gid);
    _girviLock(gid);
    var pid = (typeof crypto.randomUUID==='function')?crypto.randomUUID():Date.now().toString(36);
    var payNote = '₹'+Math.round(amount).toLocaleString('en-IN')+' via '+mode+
      (payType==='interest'?' (Interest Only)':payType==='full'?' (Full Redemption)':payType==='partial'?' (Partial)':'')+
      (ref?' ('+ref+')':'');
    if(!g.payments)g.payments=[];
    g.payments.push({id:pid,amount:amount,mode:mode,date:date,ref:ref,type:payType,ts:new Date().toISOString(),user:currentUser});
    if(!g.ledger)g.ledger=[];
    g.ledger.push({type:'payment',note:payNote,ts:new Date().toISOString(),date:date,user:currentUser});
    if(writeOff > 0.5){
      // Audit G1: Full Redemption for less than is owed. The owner approved the
      // difference; it is recorded as a waiver so the loan history shows it.
      g.payments.push({id:pid+'-wo',amount:Math.round(writeOff),mode:'Waiver',date:date,ref:'Write-off at redemption',ts:new Date().toISOString(),type:'waiver',user:currentUser});
      g.ledger.push({type:'waiver',note:'\u20b9'+Math.round(writeOff).toLocaleString('en-IN')+' written off at redemption (approved by '+currentUser+')',ts:new Date().toISOString(),user:currentUser});
    }
    var newOut = girviOutstanding(g);
    var _successMsg;
    if(payType==='interest'){
      // Interest-only: reset the effective start date so interest re-accrues from today
      g.interestResetDate = date;
      g._lastInterestPaidDate = date;
      if(!g.ledger)g.ledger=[];
      g.ledger.push({type:'payment',note:'Interest reset — accrual restarts from '+date,ts:new Date().toISOString(),user:currentUser});
      g.status = girviComputeStatus(g);
      _successMsg = '✅ Interest paid ₹'+Math.round(amount).toLocaleString('en-IN')+'. Item still pledged.';
    } else if(newOut<=0.5 || payType==='full'){
      g.status='closed'; g.closedAt=new Date().toISOString();
      if(!g.ledger)g.ledger=[];
      g.ledger.push({type:'closed',note:'Fully redeemed & closed',ts:new Date().toISOString(),user:currentUser});
      _successMsg = '✅ Payment recorded. Girvi CLOSED — item released!';
    } else {
      g.status=girviComputeStatus(g);
      _successMsg = '✅ Payment ₹'+Math.round(amount).toLocaleString('en-IN')+' recorded. Balance: ₹'+Math.round(newOut).toLocaleString('en-IN');
    }
    if(typeof saasActivityLog==='function') saasActivityLog('girvi','Payment ₹'+Math.round(amount)+' for '+g.grvNo);
    closeGirviDetail();
    // Foundation audit B2: was a bare saveToCloud() with no rollback and
    // no per-loan lock — a failed/conflicted save could leave this loan
    // showing paid/closed here while the cloud still had it open. Now
    // snapshotted and reverted on failure, matching the sale flow.
    _girviCommit(gid, {snapshot:_snap}, function(err){
      if(!err){ renderGirvi(); renderDash(); toast(_successMsg); }
    });
  }

  // Audit G1: "Full Redemption" closes the loan and releases the gold, so the
  // amount must cover what is owed. Work out what would still be owed after this
  // payment without touching the loan. Short by more than a rupee: staff and
  // managers are refused; the owner must approve a recorded write-off.
  if(payType==='full'){
    var _trial = Object.assign({}, g, {payments:(g.payments||[]).concat([{id:'trial',amount:amount,mode:mode,date:date,type:'full'}])});
    var _short = girviOutstanding(_trial);
    if(_short > 1){
      var _shortTxt = '\u20b9'+Math.round(_short).toLocaleString('en-IN');
      if(!isOwner()){
        toast('\u26a0 Full Redemption is short by '+_shortTxt+'. Collect the full amount, or ask the owner to approve a write-off.');
        return;
      }
      safeConfirm(
        'Write off '+_shortTxt+'?',
        'You entered \u20b9'+Math.round(amount).toLocaleString('en-IN')+' but \u20b9'+Math.round(amount+_short).toLocaleString('en-IN')+' is owed. Closing now releases the item and writes off '+_shortTxt+'. This is recorded on the loan under your name.',
        function(){ doSubmit(_short); }, true
      );
      return;
    }
  }

  // QA 1 Oct P1-9: the ledger keeps an Interest Only payment above what is due
  // as advance interest (used up as interest accrues), never as principal. Say so.
  if(payType==='interest' && amount > interest+1){
    safeConfirm(
      'More than the interest due?',
      'Only \u20b9'+Math.round(interest).toLocaleString('en-IN')+' interest is due now. The extra \u20b9'+Math.round(amount-interest).toLocaleString('en-IN')+' will count as advance interest. To reduce the loan instead, choose Partial Principal Repayment.',
      doSubmit, true
    );
    return;
  }
  if(amount > outstanding+1 && payType!=='full'){
    safeConfirm(
      'Payment exceeds outstanding?',
      'Amount ₹'+Math.round(amount).toLocaleString('en-IN')+' exceeds outstanding ₹'+Math.round(outstanding).toLocaleString('en-IN')+'. Continue?',
      doSubmit, true
    );
    return;
  }
  doSubmit();
}

// ═══ END GIRVI ENGINE v12 ═══


// ═══════════════════════════════════════════════════════════════════════
// ─── GIRVI MODULE v20 — Enterprise Pawn Management Engine ────────────
// Edit · Ledger · Timeline · Documents · Renewal · Overdue · Dashboard
// Zero regression. Fully backward compatible with v19 data structures.
// ═══════════════════════════════════════════════════════════════════════

// ── MODULE STATE ───────────────────────────────────────────────────────
var _geEditId = null;
var _glGirviId = null;
var _glEntryType = 'payment';
var _grnGirviId = null;
var _grnPendingGrvNo = null; // atomic girvi number pre-fetched when the renewal modal opens
var GE_ITEMS = [];
var _girviChips = {};
var GIRVI_VIEW_MODE = (function(){
  // 'list' | 'customer'. Default is 'list' (dashboard-style, not grouped by customer).
  // Last choice is remembered across sessions.
  try{
    var saved = localStorage.getItem('jewelos_girvi_view_mode');
    if(saved==='customer'||saved==='list') return saved;
  }catch(e){}
  return 'list';
})();

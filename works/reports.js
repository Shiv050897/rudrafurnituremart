// RUDRA WORKS — 10 Auto-Generated Reports + Excel (.xlsx) & PDF Exports
import { toXLSX, saveFile } from '../app/export.js';
import { getLang, money, esc, fmtDate } from './i18n.js';

const PDF_LIB_URL = 'https://esm.sh/pdf-lib@1.17.1';

export const REPORT_DEFS = [
  { id: 'daily_cash', hi: '1. दैनिक कैश रिपोर्ट', en: '1. Daily Cash Report' },
  { id: 'monthly_pl', hi: '2. मासिक आय-व्यय रिपोर्ट', en: '2. Monthly Income & Expense' },
  { id: 'attendance', hi: '3. कारीगर हाजिरी रिपोर्ट', en: '3. Carpenter Attendance Report' },
  { id: 'wages', hi: '4. कारीगर मजदूरी रिपोर्ट', en: '4. Carpenter Wage Report' },
  { id: 'raw_material', hi: '5. कच्चा माल ख़रीद रिपोर्ट', en: '5. Material Purchase Report' },
  { id: 'cust_dues', hi: '6. ग्राहक बकाया रिपोर्ट', en: '6. Customer Outstanding Report' },
  { id: 'supp_dues', hi: '7. सप्लायर बकाया रिपोर्ट', en: '7. Supplier Outstanding Report' },
  { id: 'project_profit', hi: '8. प्रोजेक्ट लाभ रिपोर्ट', en: '8. Project Profitability Report' },
  { id: 'home_vs_biz', hi: '9. घर बनाम दुकान खर्च', en: '9. Household vs Business Expenses' },
  { id: 'payment_hist', hi: '10. भुगतान इतिहास', en: '10. Payment History' },
];

export function filterLedgers(ledgers, f) {
  return (ledgers || []).filter((l) => {
    if (f.from && l.entry_date < f.from) return false;
    if (f.to && l.entry_date > f.to) return false;
    if (f.worker && String(l.worker_id || '') !== f.worker && String(l.submitted_by_name || '').toLowerCase() !== f.worker.toLowerCase()) return false;
    if (f.category && l.category_code !== f.category) return false;
    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = `${l.rw_code} ${l.party_name || ''} ${l.description || ''} ${l.category_code || ''} ${l.submitted_by_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildReportData(reportId, state, filters) {
  const ledgers = filterLedgers(state.ledgers || [], filters);
  const hi = getLang() === 'hi';

  if (reportId === 'daily_cash') {
    const byDay = new Map();
    for (const l of ledgers) {
      if (l.ledger_name !== 'cash_inflow' && l.ledger_name !== 'cash_outflow') continue;
      if (!byDay.has(l.entry_date)) byDay.set(l.entry_date, { date: l.entry_date, cashIn: 0, upiIn: 0, cashOut: 0, upiOut: 0 });
      const d = byDay.get(l.entry_date);
      const amt = Number(l.amount) || 0;
      const isCash = l.payment_mode === 'cash';
      if (l.ledger_name === 'cash_inflow') { if (isCash) d.cashIn += amt; else d.upiIn += amt; }
      else { if (isCash) d.cashOut += amt; else d.upiOut += amt; }
    }
    const rows = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date)).map((d) => ({
      Date: fmtDate(d.date),
      'Cash In': Math.round(d.cashIn),
      'UPI/Bank In': Math.round(d.upiIn),
      'Total In': Math.round(d.cashIn + d.upiIn),
      'Cash Out': Math.round(d.cashOut),
      'UPI/Bank Out': Math.round(d.upiOut),
      'Total Out': Math.round(d.cashOut + d.upiOut),
      'Net Movement': Math.round((d.cashIn + d.upiIn) - (d.cashOut + d.upiOut)),
    }));
    const totIn = rows.reduce((s, r) => s + r['Total In'], 0);
    const totOut = rows.reduce((s, r) => s + r['Total Out'], 0);
    return {
      title: hi ? 'दैनिक कैश रिपोर्ट' : 'Daily Cash Report',
      summary: `${hi ? 'कुल आया' : 'Total In'}: ${money(totIn)} · ${hi ? 'कुल गया' : 'Total Out'}: ${money(totOut)} · ${hi ? 'नेट' : 'Net'}: ${money(totIn - totOut)}`,
      columns: ['Date', 'Cash In', 'UPI/Bank In', 'Total In', 'Cash Out', 'UPI/Bank Out', 'Total Out', 'Net Movement'],
      numCols: new Set(['Cash In', 'UPI/Bank In', 'Total In', 'Cash Out', 'UPI/Bank Out', 'Total Out', 'Net Movement']),
      rows,
    };
  }

  if (reportId === 'monthly_pl') {
    const byMonth = new Map();
    for (const l of ledgers) {
      const ym = String(l.entry_date || '').slice(0, 7);
      if (!ym) continue;
      if (!byMonth.has(ym)) byMonth.set(ym, { ym, sales: 0, recovery: 0, bizExp: 0, homeExp: 0, duesPaid: 0 });
      const m = byMonth.get(ym);
      const amt = Number(l.amount) || 0;
      if (l.ledger_name === 'cash_inflow') {
        if (l.is_new_revenue) m.sales += amt;
        else m.recovery += amt;
      } else if (l.ledger_name === 'cash_outflow') {
        if (l.is_household) m.homeExp += amt;
        else if (l.is_fresh_expense) m.bizExp += amt;
        else m.duesPaid += amt;
      }
    }
    const rows = [...byMonth.values()].sort((a, b) => b.ym.localeCompare(a.ym)).map((m) => ({
      Month: m.ym,
      'Sales / Income': Math.round(m.sales),
      'Old Recovery': Math.round(m.recovery),
      'Business Expense': Math.round(m.bizExp),
      'Dues Settled': Math.round(m.duesPaid),
      'Home Expense (Sep)': Math.round(m.homeExp),
      'Biz Operating Net': Math.round(m.sales - m.bizExp),
    }));
    return {
      title: hi ? 'मासिक आय और व्यय रिपोर्ट' : 'Monthly Income & Expense Report',
      summary: hi ? 'केवल मैनेजर द्वारा मंज़ूर एंट्री · घर का खर्च व पुराना बकाया अलग दिखाया गया है' : 'Approved entries only · Household expenses & recoveries separated cleanly',
      columns: ['Month', 'Sales / Income', 'Old Recovery', 'Business Expense', 'Dues Settled', 'Home Expense (Sep)', 'Biz Operating Net'],
      numCols: new Set(['Sales / Income', 'Old Recovery', 'Business Expense', 'Dues Settled', 'Home Expense (Sep)', 'Biz Operating Net']),
      rows,
    };
  }

  if (reportId === 'attendance') {
    const rows = ledgers
      .filter((l) => l.ledger_name === 'carpenter_attendance')
      .map((l) => ({
        Date: fmtDate(l.entry_date),
        'Entry ID': l.rw_code,
        Worker: l.party_name || '—',
        Status: l.metadata?.attendance_status || l.category_code || 'present',
        'Overtime (hrs)': Number(l.metadata?.overtime_hours || 0),
        'Overtime Pay': Math.round(Number(l.metadata?.overtime_pay || 0)),
      }));
    return {
      title: hi ? 'कारीगर हाजिरी रिपोर्ट' : 'Carpenter Attendance Report',
      summary: `${rows.length} ${hi ? 'मंज़ूर हाजिरी रिकॉर्ड' : 'approved attendance records'}`,
      columns: ['Date', 'Entry ID', 'Worker', 'Status', 'Overtime (hrs)', 'Overtime Pay'],
      numCols: new Set(['Overtime (hrs)', 'Overtime Pay']),
      rows,
    };
  }

  if (reportId === 'wages') {
    const byW = new Map();
    for (const l of ledgers) {
      if (l.ledger_name !== 'carpenter_wages') continue;
      const key = l.party_name || l.worker_id || 'Worker';
      if (!byW.has(key)) byW.set(key, { worker: key, days: 0, earned: 0, paid: 0 });
      const w = byW.get(key);
      if (l.category_code === 'daily_wages') w.days += 1;
      w.earned += Number(l.metadata?.wage_earned ?? l.amount ?? 0);
      w.paid += Number(l.metadata?.paid_today ?? 0);
    }
    const rows = [...byW.values()].map((w) => ({
      Worker: w.worker,
      'Days Logged': w.days,
      'Total Earned': Math.round(w.earned),
      'Total Paid': Math.round(w.paid),
      'Balance Payable': Math.round(w.earned - w.paid),
    }));
    const totBal = rows.reduce((s, r) => s + r['Balance Payable'], 0);
    return {
      title: hi ? 'कारीगर मजदूरी रिपोर्ट' : 'Carpenter Wage Report',
      summary: `${hi ? 'कुल बाक़ी मजदूरी' : 'Total Wage Payable'}: ${money(totBal)}`,
      columns: ['Worker', 'Days Logged', 'Total Earned', 'Total Paid', 'Balance Payable'],
      numCols: new Set(['Days Logged', 'Total Earned', 'Total Paid', 'Balance Payable']),
      rows,
    };
  }

  if (reportId === 'raw_material') {
    const rows = ledgers
      .filter((l) => l.ledger_name === 'raw_material')
      .map((l) => ({
        Date: fmtDate(l.entry_date),
        'Entry ID': l.rw_code,
        Item: l.metadata?.sub_item_label || l.sub_item_code || 'Raw Material',
        Description: l.description || '—',
        Vendor: l.party_name || '—',
        Mode: String(l.payment_mode || 'cash').toUpperCase(),
        Amount: Math.round(Number(l.amount) || 0),
      }));
    const tot = rows.reduce((s, r) => s + r.Amount, 0);
    return {
      title: hi ? 'कच्चा माल ख़रीद रिपोर्ट' : 'Raw Material Purchase Report',
      summary: `${hi ? 'कुल कच्चा माल खर्च' : 'Total Raw Material Spend'}: ${money(tot)}`,
      columns: ['Date', 'Entry ID', 'Item', 'Description', 'Vendor', 'Mode', 'Amount'],
      numCols: new Set(['Amount']),
      rows,
    };
  }

  if (reportId === 'cust_dues') {
    const rows = (state.customers || []).map((c) => ({
      Customer: c.name,
      Phone: c.phone || '—',
      Orders: (c.orders || []).length,
      'Outstanding Due': Math.round(Number(c.outstanding) || 0),
    }));
    const tot = rows.reduce((s, r) => s + r['Outstanding Due'], 0);
    return {
      title: hi ? 'ग्राहक बकाया रिपोर्ट' : 'Customer Outstanding Report',
      summary: `${hi ? 'कुल ग्राहक बकाया' : 'Total Customer Receivables'}: ${money(tot)}`,
      columns: ['Customer', 'Phone', 'Orders', 'Outstanding Due'],
      numCols: new Set(['Orders', 'Outstanding Due']),
      rows,
    };
  }

  if (reportId === 'supp_dues') {
    const rows = (state.creditors || []).map((c) => ({
      'Supplier / Party': c.name,
      Type: c.creditor_type || 'supplier',
      Phone: c.phone || '—',
      'Total Due': Math.round(Number(c.opening_due) || 0),
      'Paid So Far': Math.round(Number(c.paid_total) || 0),
      'Remaining Due': Math.round(Number(c.remaining_due) || 0),
    }));
    const tot = rows.reduce((s, r) => s + r['Remaining Due'], 0);
    return {
      title: hi ? 'सप्लायर बकाया रिपोर्ट' : 'Supplier Outstanding Report',
      summary: `${hi ? 'कुल देनदारी' : 'Total Supplier Payables'}: ${money(tot)}`,
      columns: ['Supplier / Party', 'Type', 'Phone', 'Total Due', 'Paid So Far', 'Remaining Due'],
      numCols: new Set(['Total Due', 'Paid So Far', 'Remaining Due']),
      rows,
    };
  }

  if (reportId === 'project_profit') {
    const expByProj = new Map();
    for (const l of ledgers) {
      if (l.ledger_name !== 'project_expenses') continue;
      const key = l.project_id || l.metadata?.customer_project_label || 'General Site';
      expByProj.set(key, (expByProj.get(key) || 0) + (Number(l.amount) || 0));
    }
    const rows = (state.projects || []).map((p) => {
      const exp = Math.round(expByProj.get(p.id) || 0);
      const val = Math.round(Number(p.approved_order_value) || 0);
      return {
        'Project Code': p.project_code,
        Customer: p.customer_name || '—',
        Project: p.project_name || '—',
        'Order Value': val,
        'Tracked Expense': exp,
        'Est. Margin': val - exp,
      };
    });
    // Include unlinked site expenses too
    for (const [k, v] of expByProj.entries()) {
      if (!(state.projects || []).some((p) => p.id === k)) {
        rows.push({
          'Project Code': 'SITE',
          Customer: k,
          Project: 'Site / Custom Expense',
          'Order Value': 0,
          'Tracked Expense': Math.round(v),
          'Est. Margin': -Math.round(v),
        });
      }
    }
    return {
      title: hi ? 'प्रोजेक्ट लाभ रिपोर्ट' : 'Project-wise Profitability Report',
      summary: `${rows.length} ${hi ? 'प्रोजेक्ट रिकॉर्ड' : 'project records'}`,
      columns: ['Project Code', 'Customer', 'Project', 'Order Value', 'Tracked Expense', 'Est. Margin'],
      numCols: new Set(['Order Value', 'Tracked Expense', 'Est. Margin']),
      rows,
    };
  }

  if (reportId === 'home_vs_biz') {
    let bizTotal = 0;
    let homeTotal = 0;
    let rawTotal = 0;
    let wageTotal = 0;
    for (const l of ledgers) {
      const amt = Number(l.amount) || 0;
      if (l.ledger_name === 'home_expenses') homeTotal += amt;
      else if (l.ledger_name === 'raw_material') { rawTotal += amt; bizTotal += amt; }
      else if (l.ledger_name === 'operating_expenses') bizTotal += amt;
      else if (l.ledger_name === 'cash_outflow' && l.category_code === 'daily_wages') { wageTotal += amt; bizTotal += amt; }
    }
    const grand = bizTotal + homeTotal || 1;
    const rows = [
      { Category: 'Raw Material (Business)', Amount: Math.round(rawTotal), 'Share %': `${Math.round((rawTotal / grand) * 100)}%` },
      { Category: 'Carpenter Wages Paid (Business)', Amount: Math.round(wageTotal), 'Share %': `${Math.round((wageTotal / grand) * 100)}%` },
      { Category: 'Other Operating Expenses (Business)', Amount: Math.round(Math.max(0, bizTotal - rawTotal - wageTotal)), 'Share %': `${Math.round((Math.max(0, bizTotal - rawTotal - wageTotal) / grand) * 100)}%` },
      { Category: 'TOTAL BUSINESS EXPENSES', Amount: Math.round(bizTotal), 'Share %': `${Math.round((bizTotal / grand) * 100)}%` },
      { Category: 'HOME / HOUSEHOLD EXPENSES (Separate)', Amount: Math.round(homeTotal), 'Share %': `${Math.round((homeTotal / grand) * 100)}%` },
    ];
    return {
      title: hi ? 'घर बनाम दुकान खर्च रिपोर्ट' : 'Household vs Business Expenses Report',
      summary: `${hi ? 'दुकान खर्च' : 'Business'}: ${money(bizTotal)} · ${hi ? 'घर खर्च' : 'Household'}: ${money(homeTotal)}`,
      columns: ['Category', 'Amount', 'Share %'],
      numCols: new Set(['Amount']),
      rows,
    };
  }

  // payment_hist
  const rows = ledgers
    .filter((l) => l.ledger_name === 'cash_inflow' || l.ledger_name === 'cash_outflow')
    .sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)))
    .map((l) => ({
      Date: fmtDate(l.entry_date),
      'Entry ID': l.rw_code,
      Direction: l.ledger_name === 'cash_inflow' ? 'MONEY IN' : 'MONEY OUT',
      Party: l.party_name || '—',
      Category: l.category_code || '—',
      Mode: String(l.payment_mode || 'cash').toUpperCase(),
      Amount: Math.round(Number(l.amount) || 0),
    }));
  return {
    title: hi ? 'भुगतान इतिहास' : 'Payment History',
    summary: `${rows.length} ${hi ? 'मंज़ूर लेनदेन' : 'approved transactions'}`,
    columns: ['Date', 'Entry ID', 'Direction', 'Party', 'Category', 'Mode', 'Amount'],
    numCols: new Set(['Amount']),
    rows,
  };
}

export function exportReportXLSX(reportId, state, filters) {
  const rep = buildReportData(reportId, state, filters);
  const bytes = toXLSX([{ name: reportId.slice(0, 28), rows: rep.rows }]);
  const today = new Date().toISOString().slice(0, 10);
  saveFile(`RUDRA-WORKS-${reportId}-${today}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export function exportAllReportsXLSX(state, filters) {
  const sheets = REPORT_DEFS.map((d) => {
    const rep = buildReportData(d.id, state, filters);
    return { name: d.en.replace(/^\d+\.\s*/, '').slice(0, 28), rows: rep.rows };
  });
  const bytes = toXLSX(sheets);
  const today = new Date().toISOString().slice(0, 10);
  saveFile(`RUDRA-WORKS-ALL-10-REPORTS-${today}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export async function exportReportPDF(reportId, state, filters) {
  const rep = buildReportData(reportId, state, filters);
  const { PDFDocument, StandardFonts, rgb } = await import(PDF_LIB_URL);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const ascii = (s) => String(s ?? '').replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim() || '-';
  const W = 595;
  const H = 842;
  let page = pdf.addPage([W, H]);
  let y = H - 44;

  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: H - 72, width: W, height: 72, color: rgb(0.23, 0.14, 0.08) });
    page.drawText('RUDRA WORKS - Rudra Furniture Mart', { x: 32, y: H - 34, size: 15, font: bold, color: rgb(1, 0.96, 0.89) });
    page.drawText(`${ascii(rep.title)}  |  Generated: ${new Date().toISOString().slice(0, 10)}`, { x: 32, y: H - 54, size: 10, font, color: rgb(0.91, 0.81, 0.65) });
    y = H - 96;
  };
  drawHeader();

  page.drawText(ascii(rep.summary), { x: 32, y, size: 10, font: bold, color: rgb(0.18, 0.12, 0.08) });
  y -= 20;

  const cols = rep.columns;
  const colW = (W - 64) / Math.max(cols.length, 1);

  const drawTableHead = () => {
    page.drawRectangle({ x: 32, y: y - 4, width: W - 64, height: 18, color: rgb(0.94, 0.91, 0.86) });
    cols.forEach((c, i) => {
      page.drawText(ascii(c).slice(0, 16), { x: 36 + i * colW, y: y + 1, size: 8.5, font: bold, color: rgb(0.2, 0.13, 0.09) });
    });
    y -= 20;
  };
  drawTableHead();

  for (const row of rep.rows) {
    if (y < 48) {
      page = pdf.addPage([W, H]);
      drawHeader();
      drawTableHead();
    }
    cols.forEach((c, i) => {
      const val = rep.numCols.has(c) && typeof row[c] === 'number' ? `Rs.${row[c]}` : ascii(row[c]);
      page.drawText(val.slice(0, 18), { x: 36 + i * colW, y, size: 8, font, color: rgb(0.15, 0.12, 0.1) });
    });
    y -= 15;
  }

  if (!rep.rows.length) {
    page.drawText('No approved records in selected filter range.', { x: 36, y, size: 10, font, color: rgb(0.45, 0.38, 0.32) });
  }

  const bytes = await pdf.save();
  const today = new Date().toISOString().slice(0, 10);
  saveFile(`RUDRA-WORKS-${reportId}-${today}.pdf`, bytes, 'application/pdf');
}

export function renderReportTableHTML(rep) {
  if (!rep.rows.length) {
    return `<div class="rw-empty">${getLang() === 'hi' ? 'चयनित फ़िल्टर में कोई मंज़ूर डेटा नहीं है।' : 'No approved records match the selected filters.'}</div>`;
  }
  return `
    <div class="rw-table-wrap">
      <table class="rw-table">
        <thead>
          <tr>${rep.columns.map((c) => `<th class="${rep.numCols.has(c) ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rep.rows.map((r) => `<tr>${rep.columns.map((c) => {
            const isN = rep.numCols.has(c);
            const v = r[c];
            const disp = isN && typeof v === 'number' && !c.includes('Days') && !c.includes('Orders') && !c.includes('hrs')
              ? money(v)
              : esc(v);
            return `<td class="${isN ? 'num' : ''}">${disp}</td>`;
          }).join('')}</tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

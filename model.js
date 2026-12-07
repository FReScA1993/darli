(function (root, factory) {
  "use strict";
  const model = factory();
  if (typeof module === "object" && module.exports) module.exports = model;
  if (root) root.DarliModel = model;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const DATE = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
  const MAX_CENTS = 9999999999;
  const BACKUP_LIMIT = 12 * 1024 * 1024;
  const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
  function fail(message) { throw new Error(message); }
  function list(value, fn, limit = 15000) {
    if (!Array.isArray(value) || value.length > limit) fail("القائمة الموجودة في الملف غير صالحة.");
    return value.map(fn);
  }
  function text(value, limit, required = false) {
    if (typeof value !== "string" || value.length > limit || (required && !value.trim())) fail("فيه خانة كتابة غير صالحة.");
    return value;
  }
  function id(value) { return text(value, 120, true); }
  function money(value) {
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CENTS) fail("فيه مبلغ غير صالح.");
    return value;
  }
  function cents(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail("فيه سعر غير صالح.");
    const scaled = value * 100;
    return money(Math.round(scaled + Math.max(1, scaled) * Number.EPSILON));
  }
  function assertUnique(rows, getter = entry => entry.id) {
    const ids = new Set();
    for (const row of rows) {
      const key = getter(row);
      if (ids.has(key)) fail("فيه بنود مكررة في الملف.");
      ids.add(key);
    }
    return rows;
  }
  function dayValid(value) {
    if (!DATE.test(value)) return false;
    const check = new Date(value + "T12:00:00Z");
    return Number.isFinite(check.valueOf()) && check.toISOString().slice(0, 10) === value;
  }
  function when(value) {
    if (typeof value !== "string" || value.length > 40 || !(dayValid(value) || (value.includes("T") && dayValid(value.slice(0, 10)) && Number.isFinite(Date.parse(value))))) {
      fail("التاريخ غير صالح.");
    }
    return value;
  }
  function dateKey(value = new Date()) {
    if (typeof value === "string" && DATE.test(value)) {
      if (!dayValid(value)) fail("التاريخ غير صالح.");
      return value;
    }
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.valueOf())) fail("التاريخ غير صالح.");
    return String(date.getFullYear()).padStart(4, "0") + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  }
  function monthKey(value = new Date()) { return dateKey(value).slice(0, 7); }
  function line(value) {
    if (!record(value) || typeof value.qty !== "number" || !Number.isFinite(value.qty) || value.qty <= 0 || value.qty > 100000) fail("فيه كمية غير صالحة.");
    return {
      id: id(value.id),
      itemId: value.itemId === null || value.itemId === undefined ? null : id(value.itemId),
      name: text(value.name, 180, true),
      qty: value.qty,
      price: value.price === null || value.price === undefined ? null : cents(value.price) / 100,
      note: text(value.note ?? "", 1200),
      ...(value.addToCatalog === true && value.itemId == null ? {addToCatalog: true} : {})
    };
  }
  function item(value) {
    if (!record(value)) fail("فيه صنف غير صالح.");
    return {
      id: id(value.id), name: text(value.name, 180, true),
      note: text(value.note ?? "", 1200), category: text(value.category ?? "", 120)
    };
  }
  function numericDate(value) {
    return DATE.test(value) ? Date.parse(value + "T12:00:00") : Date.parse(value);
  }
  function lineAmount(price, qty) {
    const [mantissa, exponent = "0"] = String(qty).toLowerCase().split("e");
    const [whole, fraction = ""] = mantissa.split(".");
    const precision = fraction.length - Number(exponent);
    let numerator = BigInt(cents(price)) * BigInt(whole + fraction);
    if (precision <= 0) return Number(numerator * (10n ** BigInt(-precision)));
    const denominator = 10n ** BigInt(precision);
    return Number((2n * numerator + denominator) / (2n * denominator));
  }
  function total(lines) {
    if (!Array.isArray(lines)) fail("بنود الجولة غير صالحة.");
    return lines.reduce((sum, l) => {
      if (!record(l) || typeof l.qty !== "number" || !Number.isFinite(l.qty) || l.qty <= 0 || l.qty > 100000) fail("فيه كمية غير صالحة.");
      return l.price == null ? sum : money(sum + lineAmount(l.price, l.qty));
    }, 0);
  }
  function receipt(value) {
    if (!record(value)) fail("فيه فاتورة غير صالحة.");
    const lines = assertUnique(list(value.lines, line));
    if (!lines.length) fail("فيه فاتورة من غير بنود.");
    total(lines);
    return {id: id(value.id), shop: text(value.shop ?? "", 160), date: when(value.date), lines, totalCents: money(value.totalCents)};
  }
  function draft(value) {
    if (value === null) return null;
    if (!record(value)) fail("الجولة المحفوظة غير صالحة.");
    const lines = assertUnique(list(value.lines, line));
    total(lines);
    return {id: id(value.id), shop: text(value.shop ?? "", 160), start: when(value.start), lines};
  }
  function monthMap(value, map) {
    if (!record(value)) fail("بيانات الشهور غير صالحة.");
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (!MONTH.test(key)) fail("فيه شهر غير صالح.");
      out[key] = map(entry);
    }
    return out;
  }
  function validate(value) {
    if (!record(value) || value.schema !== 1) fail("ده مش ملف نسخة احتياطية متوافق مع دارلي.");
    const receipts = assertUnique(list(value.receipts, receipt));
    const open = draft(value.draft);
    if (open && receipts.some(r => r.id === open.id)) fail("الجولة المفتوحة مسجلة كفاتورة بالفعل.");
    return {
      schema: 1,
      items: assertUnique(list(value.items, item)),
      draft: open, receipts,
      budget: monthMap(value.budget, money),
      manual: monthMap(value.manual, m => assertUnique(list(m, id), x => x))
    };
  }
  function blank() { return {schema: 1, items: [], draft: null, receipts: [], budget: {}, manual: {}}; }
  function parseBackup(raw) {
    if (typeof raw !== "string" || raw.length > BACKUP_LIMIT) fail("الملف كبير أو مش ملف نصّي صالح.");
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\uFEFF/, "")); }
    catch (_) { fail("الملف مش JSON صالح للقراءة."); }
    return validate(parsed);
  }
  function exportBackup(state) {
    const serialized = JSON.stringify(validate(state), null, 2) + "\n";
    if (serialized.length > BACKUP_LIMIT) fail("النسخة أكبر من الحد المسموح.");
    return serialized;
  }
  function complete(state, opts = {}) {
    if (!state || !state.draft || !Array.isArray(state.draft.lines) || !state.draft.lines.length) fail("اختار صنف واحد على الأقل قبل إنهاء الجولة.");
    const open = draft(state.draft);
    if (state.receipts.some(r => r.id === open.id)) fail("الجولة دي اتحفظت من قبل.");
    const rawTotal = opts.totalOverride;
    const override = rawTotal == null || (typeof rawTotal === "string" && !rawTotal.trim()) ? null : rawTotal;
    if (override !== null && typeof override !== "number" && !(typeof override === "string" && /^\d+(?:\.\d+)?$/.test(override.trim()))) {
      fail("اكتب إجمالي الفاتورة كرقم صالح.");
    }
    if (override === null && open.lines.some(l => l.price === null)) fail("كمّل الأسعار أو اكتب إجمالي الفاتورة.");
    const catalog = [...state.items];
    const ids = new Set(catalog.map(x => x.id));
    const closedLines = open.lines.map(l => {
      if (!l.addToCatalog) return l;
      let itemId = l.id, suffix = 0;
      while (ids.has(itemId)) itemId = l.id.slice(0, 105) + "-new-" + ++suffix;
      ids.add(itemId);
      catalog.push({id:itemId,name:l.name,category:"منوّعات",note:l.note});
      const {addToCatalog, ...clean} = l;
      return {...clean,itemId};
    });
    const result = receipt({
      id: open.id,
      shop: (opts.shop ?? open.shop).trim(),
      date: opts.date ?? new Date().toISOString(),
      lines: closedLines,
      totalCents: override === null ? total(open.lines) : cents(Number(override))
    });
    return {...state, items: catalog, draft: null, receipts: [...state.receipts, result]};
  }
  function reviseReceipt(state, receiptId, changes) {
    const at = state.receipts.findIndex(r => r.id === receiptId);
    if (at < 0) fail("الفاتورة دي مش موجودة.");
    const lines = assertUnique(list(changes.lines, line));
    if (!lines.length) fail("سيبي صنف واحد على الأقل، أو احذفي الفاتورة كلها.");
    const input = changes.totalOverride;
    const hasTotal = input != null && String(input).trim() !== "";
    if (hasTotal && !(typeof input === "number" || /^\d+(?:\.\d+)?$/.test(String(input).trim()))) fail("اكتبي إجمالي الفاتورة كرقم صالح.");
    if (!hasTotal && lines.some(l=>l.price===null)) fail("كمّلي الأسعار أو اكتبي إجمالي الإيصال.");
    const updated = receipt({id:receiptId, shop:changes.shop, date:changes.date, lines, totalCents:hasTotal?cents(Number(input)):total(lines)});
    const receipts = state.receipts.slice();receipts[at]=updated;
    return {...state,receipts};
  }
  function deleteReceipt(state, receiptId) {
    if (!state.receipts.some(r=>r.id===receiptId)) fail("الفاتورة دي مش موجودة.");
    return {...state, receipts:state.receipts.filter(r=>r.id!==receiptId)};
  }
  function monthly(state, key) {
    if (!MONTH.test(key)) fail("الشهر غير صالح.");
    const bought = new Set(state.manual[key] || []);
    let count = 0, totalCents = 0;
    for (const r of state.receipts) {
      if (monthKey(r.date) !== key) continue;
      count++;
      totalCents += r.totalCents;
      for (const l of r.lines) if (l.itemId !== null && l.itemId !== undefined) bought.add(l.itemId);
    }
    return {count, totalCents, boughtIds: [...bought]};
  }
  function recentPrice(state, itemId, shop) {
    if (!itemId) return null;
    const cleanShop = v => String(v ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
    const target = cleanShop(shop);
    if (!target) return null;
    let newest = -Infinity, price = null;
    for (const r of state.receipts) {
      if (cleanShop(r.shop) !== target) continue;
      const stamp = numericDate(r.date);
      const l = r.lines.find(entry => entry.itemId === itemId && entry.price != null);
      if (l && Number.isFinite(stamp) && stamp >= newest) {
        price = l.price;
        newest = stamp;
      }
    }
    return price;
  }
  return Object.freeze({blank, parseBackup, exportBackup, total, complete, reviseReceipt, deleteReceipt, monthly, recentPrice, monthKey, dateKey});
});

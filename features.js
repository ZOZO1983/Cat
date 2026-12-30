// 費用紀錄選單 + 價格追蹤趨勢圖（放在 auth.js 後面載入）
(() => {
  const NEW = "__new__";
  const NONE = "未分類";
  const $ = id => document.getElementById(id);
  const uniq = list => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const option = (value, text = value) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`;

  const brandOf = p => p.brand || NONE;
  const productOf = p => p.product || p.itemName || "";
  const sizeOf = p => (p.size ? `${p.size}${p.unit || ""}` : "");
  const itemOf = p => [productOf(p), sizeOf(p)].filter(Boolean).join(" ");
  const tracked = () => state.purchaseLogs.filter(p => p.category !== "醫療");

  // ---------- 費用紀錄：品牌 / 品項 / 容量選單 ----------
  const nameWrap = $("buyItemName").parentElement;
  const box = document.createElement("div");
  box.className = "row";
  box.innerHTML = `
    <div><label for="pBrand">品牌</label><select id="pBrand"></select>
      <input id="pBrandNew" placeholder="輸入新品牌" style="margin-top:6px;"></div>
    <div><label for="pProduct">品項</label><select id="pProduct"></select>
      <input id="pProductNew" placeholder="輸入新品項" style="margin-top:6px;"></div>
    <div><label for="pSize">容量（單位）</label><select id="pSize"></select>
      <div id="pSizeNew" style="display:flex;gap:6px;margin-top:6px;">
        <input id="pSizeNum" type="number" min="0" step="any" placeholder="例如：400">
        <select id="pUnit">${["g", "kg", "ml", "L", "顆", "片", "支", "包", "罐"].map(u => option(u)).join("")}</select>
      </div></div>`;
  nameWrap.parentElement.after(box);

  function fill(id, values, emptyText) {
    const select = $(id);
    const previous = select.value;
    select.innerHTML = (emptyText ? option("", emptyText) : "") +
      values.map(v => option(v)).join("") + option(NEW, "＋ 新增");
    if ([...select.options].some(o => o.value === previous)) select.value = previous;
  }

  function refreshForm() {
    const logs = tracked().filter(p => p.category === $("buyCategory").value);
    fill("pBrand", uniq(logs.map(brandOf)));
    const byBrand = logs.filter(p => brandOf(p) === $("pBrand").value);
    fill("pProduct", uniq(byBrand.map(productOf)));
    const byProduct = byBrand.filter(p => productOf(p) === $("pProduct").value);
    fill("pSize", uniq(byProduct.map(sizeOf)), "不填");

    const medical = $("buyCategory").value === "醫療";
    nameWrap.style.display = medical ? "" : "none";
    box.style.display = medical ? "none" : "";
    $("pBrandNew").style.display = $("pBrand").value === NEW ? "" : "none";
    $("pProductNew").style.display = $("pProduct").value === NEW ? "" : "none";
    $("pSizeNew").style.display = $("pSize").value === NEW ? "flex" : "none";
  }

  ["pBrand", "pProduct", "pSize", "buyCategory"].forEach(id => $(id).addEventListener("change", refreshForm));

  const originalAdd = addPurchaseLog;
  addPurchaseLog = () => {
    if ($("buyCategory").value === "醫療") return originalAdd();

    const pick = id => ($(id).value === NEW ? $(id + "New").value.trim() : $(id).value);
    const brand = pick("pBrand") || NONE;
    const product = pick("pProduct");
    if (!product) return alert("請選擇或輸入品項");

    let size = "", unit = "";
    if ($("pSize").value === NEW) {
      size = $("pSizeNum").value;
      unit = size ? $("pUnit").value : "";
    } else if ($("pSize").value) {
      const match = tracked().find(p => sizeOf(p) === $("pSize").value);
      size = match.size;
      unit = match.unit;
    }

    $("buyItemName").value = [brand === NONE ? "" : brand, product, size + unit].filter(Boolean).join(" ");
    const before = state.purchaseLogs.length;
    originalAdd();
    if (state.purchaseLogs.length === before) return;

    Object.assign(state.purchaseLogs[0], { brand, product, size, unit });
    ["pBrandNew", "pProductNew", "pSizeNum"].forEach(id => ($(id).value = ""));
    saveState();
    renderAll();
    $("tCategory").value = state.purchaseLogs[0].category;
    renderPriceTracker();
    $("tBrand").value = brand;
    renderPriceTracker();
    $("tItem").value = itemOf(state.purchaseLogs[0]);
    renderPriceTracker();
  };

  // ---------- 價格追蹤：選單 + 趨勢圖 + 明細 ----------
  const card = $("priceTrackerBody").closest("section");
  card.innerHTML = `
    <h2>📈 價格追蹤</h2>
    <div class="row">
      <div><label for="tCategory">分類</label><select id="tCategory"></select></div>
      <div><label for="tBrand">品牌</label><select id="tBrand"></select></div>
      <div><label for="tItem">項目</label><select id="tItem"></select></div>
    </div>
    <div class="muted" id="tSummary"></div>
    <div id="tChart"></div>
    <div class="detail-box scroll-box" id="priceDetailBox"></div>`;

  function keep(id, values) {
    const select = $(id);
    const previous = select.value;
    select.innerHTML = values.map(v => option(v)).join("");
    if (values.includes(previous)) select.value = previous;
  }

  function chart(list) {
    const W = 360, H = 180, PAD = 34;
    const prices = list.map(getPurchaseUnitPrice);
    const min = Math.min(...prices), max = Math.max(...prices);
    const x = i => list.length === 1 ? W / 2 : PAD + i * (W - 2 * PAD) / (list.length - 1);
    const y = v => max === min ? H / 2 : H - PAD - (v - min) / (max - min) * (H - 2 * PAD);
    const label = (px, py, text) =>
      `<text x="${px}" y="${py}" text-anchor="middle" font-size="10" fill="var(--text)">${escapeHtml(text)}</text>`;
    const points = prices.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    const dots = prices.map((v, i) =>
      `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="var(--primary)"><title>${escapeHtml(list[i].date)}：${formatCurrency(v)}</title></circle>` +
      (list.length <= 8 ? label(x(i), y(v) - 9, String(Math.round(v * 10) / 10)) : "")).join("");
    const last = list.length - 1;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;" role="img" aria-label="單價趨勢圖">
      <polyline points="${points}" fill="none" stroke="var(--primary)" stroke-width="2"/>${dots}
      ${label(x(0), H - 8, list[0].date || "")}${last ? label(x(last), H - 8, list[last].date || "") : ""}
    </svg>`;
  }

  renderPriceTracker = () => {
    keep("tCategory", uniq(tracked().map(p => p.category)));
    const logs = tracked().filter(p => p.category === $("tCategory").value);
    keep("tBrand", uniq(logs.map(brandOf)));
    const byBrand = logs.filter(p => brandOf(p) === $("tBrand").value);
    keep("tItem", uniq(byBrand.map(itemOf)));
    const list = byBrand.filter(p => itemOf(p) === $("tItem").value)
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));

    if (!list.length) {
      $("tSummary").textContent = "";
      $("tChart").innerHTML = "";
      $("priceDetailBox").innerHTML = `<div class="muted">尚無價格追蹤資料</div>`;
      return;
    }

    const prices = list.map(getPurchaseUnitPrice);
    const average = prices.reduce((a, b) => a + b, 0) / prices.length;
    $("tSummary").textContent =
      `最新 ${formatCurrency(prices.at(-1))}｜最低 ${formatCurrency(Math.min(...prices))}｜最高 ${formatCurrency(Math.max(...prices))}｜平均 ${formatCurrency(average)}`;
    $("tChart").innerHTML = chart(list);
    $("priceDetailBox").innerHTML = `<strong>歷次單個價格與通路明細</strong>` + [...list].reverse().map(r => `
      <div style="padding:6px 0;border-top:1px dashed var(--border);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div><strong>${escapeHtml(r.date || "")}</strong> · 通路：${escapeHtml(r.channel || "-")} · 數量：${Number(r.qtyNum) || 1}（總額 ${formatCurrency(getPurchaseTotal(r))}）
          ${r.note ? `<span class="muted">（${escapeHtml(r.note)}）</span>` : ""}</div>
        <strong>單價 ${formatCurrency(getPurchaseUnitPrice(r))}</strong>
      </div>`).join("");
  };

  ["tCategory", "tBrand", "tItem"].forEach(id => $(id).addEventListener("change", () => renderPriceTracker()));

  const originalRenderAll = renderAll;
  renderAll = () => { originalRenderAll(); refreshForm(); };
  renderAll();
})();

// ---------- 通路名稱改成選單 ----------
(() => {
  const NEW = "__new__";
  const presetSelect = document.getElementById("buyChannelSelect");
  const input = document.getElementById("buyChannel");
  const presets = [...presetSelect.options].map(o => o.value).filter(Boolean);
  presetSelect.parentElement.style.display = "none";

  const select = document.createElement("select");
  select.id = "pChannel";
  input.before(select);
  input.placeholder = "輸入新通路";
  input.style.marginTop = "6px";

  function refresh() {
    const current = select.value === NEW ? NEW : input.value.trim();
    const used = state.purchaseLogs.map(p => p.channel).filter(c => c && c !== "未註明通路");
    const channels = [...new Set([...presets, ...used])];
    select.innerHTML = `<option value="">未註明通路</option>` +
      channels.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("") +
      `<option value="${NEW}">＋ 新增</option>`;
    select.value = channels.includes(current) || current === NEW ? current : "";
    input.style.display = select.value === NEW ? "" : "none";
  }

  select.addEventListener("change", () => {
    input.value = select.value === NEW ? "" : select.value;
    input.style.display = select.value === NEW ? "" : "none";
  });

  const originalAdd = addPurchaseLog;
  addPurchaseLog = () => {
    const before = state.purchaseLogs.length;
    originalAdd();
    if (state.purchaseLogs.length === before) return;
    if (select.value === NEW) select.value = "";
    refresh();
  };

  const originalRenderAll = renderAll;
  renderAll = () => { originalRenderAll(); refresh(); };
  refresh();
})();

// ---------- 費用明細編輯 ----------
(() => {
  const dialog = document.createElement("dialog");
  dialog.className = "card";
  dialog.style.cssText = "width:min(420px,92vw);max-height:90vh;overflow:auto;color:var(--text);";
  const field = (label, name, attrs = "") => `<div><label>${label}</label><input name="${name}" ${attrs}></div>`;
  const categories = [...document.getElementById("buyCategory").options].map(o => `<option>${o.value}</option>`).join("");
  dialog.innerHTML = `
    <form style="display:grid;gap:8px;">
      <h2 style="margin:0;">編輯費用紀錄</h2>
      ${field("日期", "date", 'type="date" required')}
      <div><label>分類</label><select name="category">${categories}</select></div>
      ${field("品牌（醫療可不填）", "brand", 'list="eBrands"')}
      ${field("品項 / 醫療項目名稱", "product", "required")}
      ${field("容量", "size", 'type="number" min="0" step="any"')}
      ${field("單位", "unit")}
      ${field("通路", "channel", 'list="eChannels"')}
      ${field("總金額 (元)", "totalPrice", 'type="number" min="0" step="any" required')}
      ${field("數量", "qtyNum", 'type="number" min="0.01" step="any" required')}
      <div><label>適用對象</label><select name="targetId"></select></div>
      ${field("備註", "note")}
      <datalist id="eBrands"></datalist><datalist id="eChannels"></datalist>
      <button type="submit">儲存修改</button>
      <button type="button" class="secondary" data-cancel>取消</button>
    </form>`;
  document.body.appendChild(dialog);
  const form = dialog.querySelector("form");
  const el = name => form.elements[name];
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();

  const list = key => [...new Set(state.purchaseLogs.map(p => p[key]).filter(Boolean))]
    .map(v => `<option value="${escapeHtml(v)}"></option>`).join("");
  let editingId = "";

  function open(id) {
    const record = state.purchaseLogs.find(p => p.id === id);
    if (!record) return;
    editingId = id;
    dialog.querySelector("#eBrands").innerHTML = list("brand");
    dialog.querySelector("#eChannels").innerHTML = list("channel");
    el("targetId").innerHTML = `<option value="ALL_CATS">四貓共用</option>` +
      state.cats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
    ["date", "category", "size", "unit", "channel", "note"].forEach(k => (el(k).value = record[k] ?? ""));
    el("brand").value = record.brand === "未分類" ? "" : record.brand || "";
    el("product").value = record.product || record.itemName;
    el("totalPrice").value = getPurchaseTotal(record);
    el("qtyNum").value = record.qtyNum || 1;
    el("targetId").value = record.targetId || "ALL_CATS";
    dialog.showModal();
  }

  form.onsubmit = event => {
    event.preventDefault();
    const record = state.purchaseLogs.find(p => p.id === editingId);
    dialog.close();
    if (!record) return alert("這筆紀錄已被刪除");

    const value = name => el(name).value.trim();
    const medical = value("category") === "醫療";
    const brand = medical ? "" : value("brand");
    const size = medical ? "" : value("size");
    const unit = size ? value("unit") : "";
    const product = value("product");
    const totalPrice = Number(value("totalPrice"));
    const qtyNum = Number(value("qtyNum"));
    const cat = state.cats.find(c => c.id === value("targetId"));

    // 用新 ID 取代舊紀錄，避免同步時被雲端舊資料蓋回
    state.purchaseLogs.unshift({
      ...record,
      id: "buy_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      date: value("date"), category: value("category"),
      brand: brand || "未分類", product, size, unit,
      itemName: [brand, product, size + unit].filter(Boolean).join(" "),
      channel: value("channel") || "未註明通路",
      totalPrice, qtyNum, qty: `${qtyNum}`, unitPrice: totalPrice / qtyNum,
      targetId: value("targetId"), targetLabel: cat ? cat.name : "四貓共用",
      note: value("note")
    });
    deletePurchaseLog(editingId);
  };

  const originalRender = renderPurchaseLogs;
  renderPurchaseLogs = () => {
    originalRender();
    document.querySelectorAll("#purchaseLogBody button.danger").forEach(remove => {
      const id = remove.getAttribute("onclick").split("'")[1];
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "secondary";
      edit.textContent = "編輯";
      edit.style.cssText = "padding:4px 8px;font-size:0.8rem;margin-bottom:4px;";
      edit.onclick = () => open(id);
      remove.before(edit);
    });
  };
  renderPurchaseLogs();
})();

// ---------- 花費統計：依貓咪篩選 ----------
(() => {
  const select = document.createElement("select");
  select.id = "statsCat";
  select.style.cssText = "width:auto;font-size:0.85rem;padding:5px 10px;";
  select.setAttribute("aria-label", "統計對象");
  document.getElementById("statsGranularity").before(select);

  const originalStats = renderSpendingStats;
  const originalPeriods = getAvailablePeriods;
  let allLogs = null;

  // 年月選單仍列出全部紀錄的期間，切換貓咪時不會跳掉
  getAvailablePeriods = granularity => {
    const current = state.purchaseLogs;
    if (allLogs) state.purchaseLogs = allLogs;
    const periods = originalPeriods(granularity);
    state.purchaseLogs = current;
    return periods;
  };

  renderSpendingStats = () => {
    const previous = select.value || "ALL";
    select.innerHTML = `<option value="ALL">全部四貓</option>` +
      state.cats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
    select.value = state.cats.some(c => c.id === previous) ? previous : "ALL";

    allLogs = state.purchaseLogs;
    try {
      if (select.value !== "ALL") {
        // 個別貓咪：自己的費用全額 + 共用費用均分
        state.purchaseLogs = allLogs.flatMap(p => {
          if (p.targetId === select.value) return [p];
          if (p.targetId && p.targetId !== "ALL_CATS") return [];
          return [{ ...p, totalPrice: getPurchaseTotal(p) / state.cats.length }];
        });
      }
      originalStats();
    } finally {
      state.purchaseLogs = allLogs;
      allLogs = null;
    }
  };

  select.addEventListener("change", () => renderSpendingStats());
  renderSpendingStats();
})();

// ---------- 餵食與照護紀錄編輯 ----------
(() => {
  const dialog = document.createElement("dialog");
  dialog.className = "card";
  dialog.style.cssText = "width:min(420px,92vw);max-height:90vh;overflow:auto;color:var(--text);";
  document.body.appendChild(dialog);

  const input = (label, name, value, attrs = "") =>
    `<div><label>${label}</label><input name="${name}" value="${escapeHtml(value ?? "")}" ${attrs}></div>`;
  const catSelect = current => `<div><label>貓咪</label><select name="catId">${state.cats.map(c =>
    `<option value="${c.id}" ${c.id === current ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select></div>`;

  function show(title, fields, save) {
    dialog.innerHTML = `<form style="display:grid;gap:8px;">
      <h2 style="margin:0;">${title}</h2>${fields}
      <button type="submit">儲存修改</button>
      <button type="button" class="secondary" data-cancel>取消</button></form>`;
    const form = dialog.querySelector("form");
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    form.onsubmit = event => {
      event.preventDefault();
      dialog.close();
      save(Object.fromEntries(new FormData(form)));
    };
    dialog.showModal();
    return form;
  }

  // 用新 ID 取代舊紀錄，避免同步時被雲端舊資料蓋回
  function replace(key, oldId, prefix, changes, remove) {
    const old = state[key].find(x => x.id === oldId);
    if (!old) return alert("這筆紀錄已被刪除");
    const cat = state.cats.find(c => c.id === changes.catId);
    state[key].unshift({
      ...old, ...changes,
      catName: cat ? cat.name : old.catName,
      id: prefix + Date.now() + "_" + Math.random().toString(36).slice(2, 6)
    });
    remove(oldId);
  }

  function editFeed(id) {
    const log = state.feedLogs.find(x => x.id === id);
    if (!log) return;
    const form = show("編輯餵食紀錄",
      input("日期", "date", log.date, 'type="date" required') +
      input("時間", "time", log.time, 'type="time"') +
      catSelect(log.catId) +
      input("食物", "foodName", log.foodName, "required") +
      input("用量 (g)", "grams", log.grams, 'type="number" min="0" step="any" required') +
      input("熱量 (kcal)", "kcal", log.kcal, 'type="number" min="0" step="any" required') +
      input("備註", "note", log.note),
      v => replace("feedLogs", id, "feed_", { ...v, grams: Number(v.grams), kcal: Number(v.kcal) }, deleteFeedLog));
    // 改用量時，依原本的熱量比例重算
    const rate = Number(log.grams) > 0 ? Number(log.kcal) / Number(log.grams) : 0;
    form.elements.grams.oninput = () => {
      if (rate) form.elements.kcal.value = (Number(form.elements.grams.value) * rate).toFixed(1);
    };
  }

  function editCare(id) {
    const log = state.careLogs.find(x => x.id === id);
    if (!log) return;
    show(`編輯${careTypeLabel(log.type)}紀錄`,
      input("日期", "date", log.date, 'type="date" required') +
      catSelect(log.catId) +
      input("內容", "summary", log.summary, "required"),
      v => replace("careLogs", id, "care_", v, deleteCareLog));
  }

  function addButtons(bodyId, edit) {
    document.querySelectorAll(`#${bodyId} button.danger`).forEach(remove => {
      const id = remove.getAttribute("onclick").split("'")[1];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = "編輯";
      button.style.cssText = "padding:4px 8px;font-size:0.8rem;margin-bottom:4px;";
      button.onclick = () => edit(id);
      remove.before(button);
    });
  }

  // 同時依日期新到舊排序，避免同步後順序跑掉
  const newestFirst = (a, b) =>
    `${b.date} ${b.time || ""}`.localeCompare(`${a.date} ${a.time || ""}`) || (b.createdAt || 0) - (a.createdAt || 0);

  const originalFeed = renderFeedLogs;
  renderFeedLogs = () => {
    state.feedLogs.sort(newestFirst);
    originalFeed();
    addButtons("feedLogBody", editFeed);
  };
  const originalCare = renderCareLogs;
  renderCareLogs = () => {
    state.careLogs.sort(newestFirst);
    originalCare();
    addButtons("careLogBody", editCare);
  };
  renderFeedLogs();
  renderCareLogs();
})();

// ---------- 飼料與罐頭編輯（直接在表格內修改） ----------
(() => {
  const originalFoodTable = renderFoodTable;

  function edit(row, food) {
    const input = (name, value, attrs = "") =>
      `<input name="${name}" value="${escapeHtml(value)}" ${attrs} style="margin-bottom:4px;">`;
    row.innerHTML = `
      <td>${input("brand", food.brand, 'placeholder="品牌"')}${input("name", food.name, 'placeholder="品名"')}</td>
      <td><select name="type">${["罐頭", "飼料", "副食/零食"].map(t =>
        `<option ${t === food.type ? "selected" : ""}>${t}</option>`).join("")}</select></td>
      <td>${input("kcal", food.kcalPer100g, 'type="number" min="1" step="any"')}</td>
      <td><button type="button">儲存</button> <button type="button" class="secondary">取消</button></td>`;
    const [save, cancel] = row.querySelectorAll("button");
    const value = name => row.querySelector(`[name=${name}]`).value.trim();
    cancel.onclick = () => renderFoodTable();
    save.onclick = () => {
      const name = value("name");
      const kcal = Number(value("kcal"));
      if (!name || !(kcal > 0)) return alert("請填寫品名和熱量");
      // 用新 ID 取代舊資料，避免同步時被雲端舊資料蓋回
      const index = state.foods.findIndex(f => f.id === food.id);
      if (index < 0) return alert("這筆資料已被刪除");
      state.foods.splice(index, 0, {
        id: "food_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        brand: value("brand"), name, type: value("type"), kcalPer100g: kcal
      });
      deleteFoodItem(food.id);
    };
  }

  renderFoodTable = () => {
    originalFoodTable();
    document.querySelectorAll("#foodTableBody button.danger").forEach(remove => {
      const id = remove.getAttribute("onclick").split("'")[1];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = "編輯";
      button.style.cssText = "padding:4px 8px;font-size:0.8rem;margin-bottom:4px;";
      button.onclick = () => edit(button.closest("tr"), state.foods.find(f => f.id === id));
      remove.before(button);
    });
  };
  renderFoodTable();
})();

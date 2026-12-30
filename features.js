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
    const logs = tracked();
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
    $("tBrand").value = brand;
    renderPriceTracker();
    $("tItem").value = itemOf(state.purchaseLogs[0]);
    renderPriceTracker();
  };

  // ---------- 價格追蹤：選單 + 趨勢圖 + 明細 ----------
  const card = $("priceTrackerBody").closest("section");
  card.innerHTML = `
    <h2>📈 價格追蹤（單個價格）</h2>
    <div class="row">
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
    const logs = tracked();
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

  ["tBrand", "tItem"].forEach(id => $(id).addEventListener("change", () => renderPriceTracker()));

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

// 刪除同步修正 + Supabase Auth 登入
(() => {
  // ---------- 1. 刪除的紀錄不再復活 ----------
  const deleted = new Set(loadLocalRawState()?.deletedIds || []);
  const remember = data => (data?.deletedIds || []).forEach(id => deleted.add(id));
  const withDeleted = data => ({ ...data, deletedIds: [...deleted] });

  const originalNormalize = normalizeState;
  normalizeState = parsed => { remember(parsed); return originalNormalize(parsed); };

  const originalMerge = mergeListById;
  mergeListById = (base, incoming) =>
    originalMerge(base, incoming).filter(item => !deleted.has(item.id));

  writeLocalCache = next =>
    localStorage.setItem(STORAGE_KEY, JSON.stringify(withDeleted(next)));

  const track = original => id => { deleted.add(id); original(id); };
  deleteFeedLog = track(deleteFeedLog);
  deleteCareLog = track(deleteCareLog);
  deletePurchaseLog = track(deletePurchaseLog);
  deleteCareCatalogItem = track(deleteCareCatalogItem);
  deleteFoodItem = track(deleteFoodItem);

  // ---------- 2. 登入 ----------
  const sb = supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim());

  fetchCloudPayload = async () => {
    const { data, error } = await sb.from(SUPABASE_TABLE)
      .select("payload").eq("room_id", ROOM_ID);
    if (error) throw error;
    if (!data.length) throw new Error("讀不到資料：請確認已登入且帳號有權限");
    remember(data[0].payload);
    return data[0].payload;
  };

  patchCloudPayload = async next => {
    const { data, error } = await sb.from(SUPABASE_TABLE)
      .update({ payload: withDeleted(next), updated_at: new Date().toISOString() })
      .eq("room_id", ROOM_ID).select("room_id");
    if (error) throw error;
    if (!data.length) throw new Error("沒有寫入權限");
  };

  const gate = document.createElement("div");
  gate.style.cssText = "position:fixed;inset:0;z-index:100;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:16px;";
  gate.innerHTML = `
    <form class="card" style="width:100%;max-width:340px;display:grid;gap:10px;">
      <h2 style="margin:0;">🐱 登入貓咪日常紀錄</h2>
      <input type="email" name="email" placeholder="Email" autocomplete="username" required>
      <input type="password" name="password" placeholder="密碼" autocomplete="current-password" required>
      <button type="submit">登入</button>
      <div class="muted" role="alert"></div>
    </form>`;
  document.body.appendChild(gate);

  const form = gate.querySelector("form");
  form.onsubmit = async e => {
    e.preventDefault();
    const message = form.querySelector("[role=alert]");
    message.textContent = "登入中...";
    const { error } = await sb.auth.signInWithPassword({
      email: form.email.value.trim(),
      password: form.password.value
    });
    message.textContent = error ? `登入失敗：${error.message}` : "";
  };

  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "secondary";
  logout.textContent = "登出";
  logout.onclick = () => sb.auth.signOut();
  document.querySelector("header .toolbar").appendChild(logout);

  let signedIn = false;
  sb.auth.onAuthStateChange((event, session) => {
    gate.style.display = session ? "none" : "flex";
    if (session && !signedIn) {
      form.reset();
      setTimeout(() => syncWithCloud(true), 0);
    }
    signedIn = !!session;
  });
})();

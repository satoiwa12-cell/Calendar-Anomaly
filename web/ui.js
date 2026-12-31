export function renderBundle(container, bundle) {
  const meta = container.querySelector("#meta");
  const list = container.querySelector("#events");
  meta.textContent = `as_of: ${bundle.as_of_date} | mode: ${bundle.mode}`;
  list.innerHTML = "";

  const layers = bundle.layers || {};
  const entries = [
    ...(layers.l1_base || []).map((x) => ({ layer: "L1", ...x })),
    ...(layers.l2_calendar || []).map((x) => ({ layer: "L2", ...x })),
    ...(layers.l3_overlays || []).map((x) => ({ layer: "L3", ...x })),
  ];

  if (entries.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "表示対象のイベントはありません（SSOTのレイヤが空か、期限切れ／無効化されています）。";
    list.appendChild(li);
    return;
  }

  for (const ev of entries) {
    const li = document.createElement("li");
    li.textContent = `[${ev.layer}] ${ev.date || ""} ${ev.title || ev.id}`;
    list.appendChild(li);
  }
}

export function renderError(container, err) {
  const meta = container.querySelector("#meta");
  meta.textContent = `Failed to load bundle: ${err instanceof Error ? err.message : String(err)}`;
}

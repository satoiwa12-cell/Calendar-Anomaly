import { renderBundle, renderError } from "./ui.js";

async function boot() {
  try {
    const res = await fetch("./state.bundle.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const bundle = await res.json();
    renderBundle(document.getElementById("app"), bundle);
  } catch (err) {
    renderError(document.getElementById("app"), err);
  }
}

boot();


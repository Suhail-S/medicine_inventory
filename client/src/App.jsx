import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import { S, C, todayKey } from "./theme.js";
import Nav from "./components/Nav.jsx";
import Inventory from "./components/Inventory.jsx";
import PhotoAdd from "./components/PhotoAdd.jsx";
import Expiring from "./components/Expiring.jsx";
import ProductSheet from "./components/ProductSheet.jsx";
import ProductForm from "./components/ProductForm.jsx";
import Sheet from "./components/Sheet.jsx";

const SCREEN_KEY = "meds:screen";
const readScreen = () => {
  try {
    const s = localStorage.getItem(SCREEN_KEY);
    return ["inventory", "expiring"].includes(s) ? s : "inventory";
  } catch {
    return "inventory";
  }
};

export default function App() {
  const [screen, setScreenState] = useState(readScreen);
  const [catalog, setCatalog] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ q: "", category: "", status: "" });
  const [expiring, setExpiring] = useState(null);
  const [sheet, setSheet] = useState(null); // {type:"product", id, mode, prefill} | {type:"new", scan} | {type:"pick", scan}
  const [error, setError] = useState(null);
  const [toast, setToastState] = useState(null);
  const toastTimer = useRef(null);
  const today = todayKey();
  const soonDays = catalog?.soonDays ?? 90;

  const setScreen = (s) => {
    setScreenState(s);
    try {
      localStorage.setItem(SCREEN_KEY, s);
    } catch {
      /* ignore */
    }
  };

  const showToast = useCallback((text, action) => {
    clearTimeout(toastTimer.current);
    setToastState({ text, action });
    toastTimer.current = setTimeout(() => setToastState(null), action ? 6000 : 3000);
  }, []);

  const loadProducts = useCallback(async () => {
    const qs = new URLSearchParams({ today, soonDays: String(soonDays) });
    if (filters.q) qs.set("q", filters.q);
    if (filters.category) qs.set("category", filters.category);
    if (filters.status) qs.set("status", filters.status);
    if (filters.q || filters.status === "instock") qs.set("all", "1");
    else qs.set("all", "1"); // show out-of-stock medicines too (dimmed) so they can be restocked
    try {
      setProducts(await api.get(`/api/products?${qs}`));
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, today, soonDays]);

  const loadExpiring = useCallback(async () => {
    try {
      setExpiring(await api.get(`/api/expiring?today=${today}&soonDays=${soonDays}`));
    } catch (e) {
      setError(e.message);
    }
  }, [today, soonDays]);

  const refresh = useCallback(() => {
    loadProducts();
    loadExpiring();
  }, [loadProducts, loadExpiring]);

  useEffect(() => {
    api.get("/api/catalog").then(setCatalog).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    // several phones in the house: pick up each other's changes while the app is open
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 30000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(timer);
    };
  }, [refresh]);

  const counts = useMemo(
    () => ({
      products: expiring?.counts?.products ?? products.filter((p) => p.qty > 0).length,
      units: expiring?.counts?.units ?? 0,
      expired: expiring?.counts?.expired ?? 0,
      soon: expiring?.counts?.soon ?? 0,
    }),
    [expiring, products]
  );

  /** Result of the guided photo capture. */
  const handlePhotos = async (r) => {
    if (r.product) {
      const unit = r.unit || r.gs1 || null;
      if (unit?.expiry) {
        // Known medicine and the new pack's date was read: add the pack right away, keep the old ones.
        try {
          const res = await api.post(`/api/products/${r.product.id}/units`, { expiry: unit.expiry, expiryPrecision: unit.expiryPrecision, lot: unit.lot || null, serial: unit.serial || null, count: 1, today });
          const newId = res.ids[0];
          refresh();
          showToast(`Added 1 pack of ${r.product.name} · ${unit.expiry.slice(0, 7)}${r.linked?.length ? " · barcode linked" : ""}`, {
            label: "Undo",
            run: async () => {
              await api.del(`/api/units/${newId}`);
              refresh();
            },
          });
          setSheet({ type: "product", id: r.product.id });
        } catch (e) {
          setError(e.message);
          setSheet({ type: "product", id: r.product.id, mode: "addPack", prefill: unit });
        }
      } else {
        // recognised, but no expiry could be read from the photos: ask for it
        showToast(`Recognised ${r.product.name} — enter the new pack's expiry`);
        refresh();
        setSheet({ type: "product", id: r.product.id, mode: "addPack", prefill: null });
      }
    } else {
      setSheet({ type: "new", scan: { code: r.code, codes: r.codes, gs1: r.gs1, lookup: null, vision: r.vision, unit: r.unit, thumb: r.thumb || null } });
    }
  };

  const removeUnit = async (u, reason) => {
    try {
      const r = await api.post(`/api/units/${u.id}/remove`, { reason, today });
      refresh();
      const label = catalog?.reasons?.find((x) => x.key === reason)?.label || reason;
      showToast(`${label}: ${r.product.name}`, {
        label: "Undo",
        run: async () => {
          await api.post(`/api/units/${u.id}/restore`, { today });
          refresh();
        },
      });
    } catch (e) {
      setError(e.message);
    }
  };

  const openProduct = (idOrProduct) => setSheet({ type: "product", id: typeof idOrProduct === "number" ? idOrProduct : idOrProduct.id });

  return (
    <div style={S.app}>
      {error && (
        <div style={{ ...S.card, borderColor: C.red, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span style={{ color: C.red, fontSize: 13.5 }}>{error}</span>
          <button style={S.btnGhost} onClick={refresh} type="button">
            Retry
          </button>
        </div>
      )}

      {screen === "inventory" && (
        <Inventory
          products={products}
          loading={loading}
          catalog={catalog}
          filters={filters}
          setFilters={setFilters}
          counts={counts}
          onOpen={openProduct}
          onAdd={() => setSheet({ type: "add" })}
        />
      )}
      {screen === "expiring" && <Expiring data={expiring} soonDays={soonDays} onRemove={removeUnit} onOpen={openProduct} catalog={catalog} />}

      {sheet?.type === "add" && (
        <Sheet title="Add a medicine" onClose={() => setSheet(null)}>
          <button style={{ ...S.btnPrimary, width: "100%", marginBottom: 10, padding: "16px" }} type="button" onClick={() => setSheet({ type: "photos" })}>
            📷 Scan the box with the camera
            <div style={{ fontWeight: 500, fontSize: 12.5, opacity: 0.8, marginTop: 2 }}>Front, back, expiry date and barcode(s) — details are filled in for you</div>
          </button>
          <button style={{ ...S.btn, width: "100%", padding: "16px" }} type="button" onClick={() => setSheet({ type: "new", scan: null })}>
            ✍️ Type it in manually
          </button>
        </Sheet>
      )}
      {sheet?.type === "photos" && (
        <Sheet title="Scan the box" onClose={() => setSheet(null)}>
          <PhotoAdd onResult={handlePhotos} />
        </Sheet>
      )}
      {sheet?.type === "product" && (
        <ProductSheet
          key={`${sheet.id}-${sheet.mode || ""}`}
          id={sheet.id}
          catalog={catalog}
          today={today}
          mode={sheet.mode}
          prefill={sheet.prefill}
          onClose={() => setSheet(null)}
          onChanged={refresh}
          toast={showToast}
        />
      )}
      {sheet?.type === "new" && (
        <Sheet title={sheet.scan ? "New medicine" : "Add medicine"} onClose={() => setSheet(null)}>
          {sheet.scan && products.length > 0 && (
            <button style={{ ...S.btnGhost, marginBottom: 12, width: "100%" }} onClick={() => setSheet({ type: "pick", scan: sheet.scan })} type="button">
              This barcode belongs to a medicine I already have…
            </button>
          )}
          <ProductForm
            catalog={catalog}
            scan={sheet.scan}
            onCancel={() => setSheet(null)}
            onExisting={(p, unitBody) => {
              refresh();
              showToast(`Adding to ${p.name}`);
              setSheet({ type: "product", id: p.id, mode: "addPack", prefill: unitBody?.expiry ? unitBody : sheet.scan?.unit || null });
            }}
            onSaved={(d) => {
              refresh();
              showToast(`Added ${d.name}`);
              setSheet({ type: "product", id: d.id });
            }}
          />
        </Sheet>
      )}
      {sheet?.type === "pick" && (
        <PickProduct
          products={products}
          onBack={() => setSheet({ type: "new", scan: sheet.scan })}
          onPick={async (p) => {
            try {
              if (sheet.scan.code?.display) {
                await api.post(`/api/products/${p.id}/barcodes`, { display: sheet.scan.code.display, kind: sheet.scan.code.kind });
                showToast(`Barcode linked to ${p.name}`);
              }
              refresh();
              setSheet({ type: "product", id: p.id, mode: "addPack", prefill: sheet.scan.unit || sheet.scan.gs1 || null });
            } catch (e) {
              setError(e.message);
            }
          }}
        />
      )}

      {toast && (
        <div style={S.toast}>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              style={{ background: "none", border: "none", color: C.accent, fontWeight: 800, padding: 0 }}
              onClick={async () => {
                setToastState(null);
                try {
                  await toast.action.run();
                } catch (e) {
                  setError(e.message);
                }
              }}
              type="button"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}

      <Nav screen={screen} onChange={setScreen} badge={counts.expired} />
    </div>
  );
}

function PickProduct({ products, onPick, onBack }) {
  const [q, setQ] = useState("");
  const list = products.filter((p) => !q || `${p.name} ${p.brand} ${p.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Which medicine?" onClose={onBack}>
      <input style={{ ...S.textInput, marginBottom: 10 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" autoFocus />
      {list.map((p) => (
        <button key={p.id} style={{ ...S.row, width: "100%", background: "none", border: "none", borderBottom: `1px solid ${C.border}`, color: C.text, textAlign: "left" }} onClick={() => onPick(p)} type="button">
          <span style={{ fontWeight: 700 }}>{p.name}</span>
          <span style={{ color: C.muted, fontSize: 12.5 }}>{[p.strength, p.brand].filter(Boolean).join(" · ")}</span>
        </button>
      ))}
      <button style={{ ...S.btnGhost, marginTop: 12 }} onClick={onBack} type="button">
        ← Back to new medicine
      </button>
    </Sheet>
  );
}

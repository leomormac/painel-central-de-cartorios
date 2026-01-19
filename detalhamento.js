// ✅ Use /exec (não /dev)
const API_URL = "https://script.googleusercontent.com/macros/echo?user_content_key=COLE_AQUI_A_URL_FINAL";


const COLS = {
  NUCLEO: "NÚCLEO",
  MUNICIPIO: "MUNICIPIO",
  MUNICIPIO2: "MUNICÍPIO",
  TERRITORIO: "TERRITÓRIOS",
  TERRITORIO2: "TERRITORIOS",
  STATUS: "STATUS",
  ANO: "ANO",
  MES: "MÊS DA SENTENÇA",

  UN_TOTAL: "QUANTIDADE UNIDADES TOTAL",
  UN_SENT: "QUANTIDADE DE UNIDADES EM SENTENÇA REGULARIZAR",
  EMITIDOS: "TOTAL DE REGISTROS EMITIDOS"
};

let RAW = [];
let HEADERS = [];

const fmt = (n) => (Number(n) || 0).toLocaleString("pt-BR");

function norm(s){
  return String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

function getVal(row, ...keys){
  for (const k of keys) {
    if (k && row && Object.prototype.hasOwnProperty.call(row, k)) return row[k];
  }
  return "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function uniqSorted(arr){
  const set = new Map();
  arr.forEach(v => {
    const s = String(v ?? "").trim();
    if (!s) return;
    set.set(norm(s), s);
  });
  return [...set.values()].sort((a,b)=> a.localeCompare(b, "pt-BR"));
}

function fillSelect(id, values, labelAll){
  const sel = document.getElementById(id);
  if (!sel) return;
  sel.innerHTML = `<option value="">${labelAll}</option>` + values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
}

function computeKPIs(rows){
  const totalLinhas = rows.length;
  const somaUnTotal = rows.reduce((s,r)=> s + (Number(getVal(r, COLS.UN_TOTAL)) || 0), 0);
  const somaUnSent  = rows.reduce((s,r)=> s + (Number(getVal(r, COLS.UN_SENT)) || 0), 0);
  const somaEmit    = rows.reduce((s,r)=> s + (Number(getVal(r, COLS.EMITIDOS)) || 0), 0);

  document.getElementById("kpi_registros").textContent = fmt(totalLinhas);
  document.getElementById("kpi_un_total").textContent = fmt(somaUnTotal);
  document.getElementById("kpi_un_sent").textContent  = fmt(somaUnSent);
  document.getElementById("kpi_emitidos").textContent = fmt(somaEmit);
}

function renderTable(rows){
  const thead = document.getElementById("det-thead");
  const tbody = document.getElementById("det-tbody");
  if (!thead || !tbody) return;

  if (!HEADERS.length && rows.length) {
    HEADERS = Object.keys(rows[0]);
  }

  // Cabeçalho
  thead.innerHTML = `<tr>${HEADERS.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr>`;

  // Corpo (limite visual simples: 1500 linhas pra não travar)
  const limited = rows.slice(0, 1500);

  tbody.innerHTML = limited.map(r => `
    <tr>
      ${HEADERS.map(h => `<td>${escapeHtml(r[h])}</td>`).join("")}
    </tr>
  `).join("");

  if (rows.length > limited.length) {
    tbody.innerHTML += `<tr><td colspan="${HEADERS.length}" class="sub">Mostrando ${limited.length} de ${rows.length} linhas (use filtros para reduzir).</td></tr>`;
  }
}

function applyLocalFilters(){
  const fNucleo = document.getElementById("fNucleo")?.value || "";
  const fMunicipio = document.getElementById("fMunicipio")?.value || "";
  const fTerritorio = document.getElementById("fTerritorio")?.value || "";
  const fStatus = document.getElementById("fStatus")?.value || "";
  const fAno = document.getElementById("fAno")?.value || "";
  const fMes = document.getElementById("fMes")?.value || "";
  const q = (document.getElementById("qBusca")?.value || "").trim();
  const sort = document.getElementById("sortSelectDet")?.value || "";

  let rows = [...RAW];

  if (fNucleo) {
    const key = norm(fNucleo);
    rows = rows.filter(r => norm(getVal(r, COLS.NUCLEO)) === key);
  }

  if (fMunicipio) {
    const key = norm(fMunicipio);
    rows = rows.filter(r => norm(getVal(r, COLS.MUNICIPIO, COLS.MUNICIPIO2)) === key);
  }

  if (fTerritorio) {
    const key = norm(fTerritorio);
    rows = rows.filter(r => norm(getVal(r, COLS.TERRITORIO, COLS.TERRITORIO2)) === key);
  }

  if (fStatus) {
    const key = norm(fStatus);
    rows = rows.filter(r => norm(getVal(r, COLS.STATUS)) === key);
  }

  if (fAno) {
    rows = rows.filter(r => String(getVal(r, COLS.ANO)).trim() === String(fAno).trim());
  }

  if (fMes) {
    const key = norm(fMes);
    rows = rows.filter(r => norm(getVal(r, COLS.MES)) === key);
  }

  if (q) {
    const k = norm(q);
    rows = rows.filter(r => norm(JSON.stringify(r)).includes(k));
  }

  if (sort) {
    const [col, dir] = sort.split("|");
    const mult = (dir === "desc") ? -1 : 1;

    rows.sort((a,b) => {
      const av = a[col];
      const bv = b[col];

      const an = Number(av);
      const bn = Number(bv);

      if (Number.isFinite(an) && Number.isFinite(bn)) return (an - bn) * mult;
      return String(av ?? "").localeCompare(String(bv ?? ""), "pt-BR") * mult;
    });
  }

  computeKPIs(rows);
  renderTable(rows);
}

async function loadDetalhamento(){
  const pill = document.getElementById("statusPillDet");
  const upd  = document.getElementById("updatedDet");

  try {
    if (pill) pill.textContent = "● Atualizando…";

    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error("Falha ao buscar API Detalhamento");

    const data = await res.json();

    RAW = data.rows || [];
    HEADERS = data.headers || (RAW[0] ? Object.keys(RAW[0]) : []);

    // popular filtros a partir dos dados
    fillSelect("fNucleo", uniqSorted(RAW.map(r => getVal(r, COLS.NUCLEO))), "Todos os núcleos");
    fillSelect("fMunicipio", uniqSorted(RAW.map(r => getVal(r, COLS.MUNICIPIO, COLS.MUNICIPIO2))), "Todos os municípios");
    fillSelect("fTerritorio", uniqSorted(RAW.map(r => getVal(r, COLS.TERRITORIO, COLS.TERRITORIO2))), "Todos os territórios");
    fillSelect("fStatus", uniqSorted(RAW.map(r => getVal(r, COLS.STATUS))), "Todos os status");
    fillSelect("fAno", uniqSorted(RAW.map(r => getVal(r, COLS.ANO))), "Todos os anos");
    fillSelect("fMes", uniqSorted(RAW.map(r => getVal(r, COLS.MES))), "Todos os meses");

    if (upd) upd.textContent = "Atualizado: " + new Date(data.updatedAt || Date.now()).toLocaleString("pt-BR");
    if (pill) pill.textContent = "● Online";

    applyLocalFilters();

  } catch (err) {
    console.error(err);
    if (pill) pill.textContent = "● Erro";
    if (upd) upd.textContent = "Erro ao carregar dados.";
    RAW = [];
    HEADERS = [];
    renderTable([]);
  }
}

window.addEventListener("load", () => {
  document.getElementById("btnVoltar")?.addEventListener("click", () => {
    window.location.href = "./index.html";
  });

  document.getElementById("refreshBtnDet")?.addEventListener("click", loadDetalhamento);

  // filtros
  ["fNucleo","fMunicipio","fTerritorio","fStatus","fAno","fMes"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", applyLocalFilters);
  });

  document.getElementById("qBusca")?.addEventListener("input", () => {
    // debounce simples
    clearTimeout(window.__qT);
    window.__qT = setTimeout(applyLocalFilters, 180);
  });

  document.getElementById("sortSelectDet")?.addEventListener("change", applyLocalFilters);

  document.getElementById("btnLimparFiltros")?.addEventListener("click", () => {
    ["fNucleo","fMunicipio","fTerritorio","fStatus","fAno","fMes"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    const q = document.getElementById("qBusca");
    if (q) q.value = "";
    const s = document.getElementById("sortSelectDet");
    if (s) s.value = "";
    applyLocalFilters();
  });

  loadDetalhamento();
});

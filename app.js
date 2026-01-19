// 🔥 COLE AQUI A URL DO SEU WEB APP (Apps Script)
const API_URL = "https://script.google.com/macros/s/AKfycbzJdfRl-p322WNc5-Nfzkh029e5iaxZSd4TQajVWyuUaeRUaVMQeVLTqDoNRi87qf-mDw/exec";

// Nomes dos cabeçalhos
const COL_MUNICIPIO = "MUNICÍPIO";
const COL_UNIDADES  = "UNIDADES TRABALHADAS POR MUNICÍPIO";
const COL_SENT      = "SENTENCIADOS POR MUNICÍPIO";

// GeoJSON
const GEO_NAME_FIELD = "NM_MUN";
const GEOJSON_URL = "PI_Municipios_2024_simplified.geojson";

// Helpers
const fmt = (n) => (Number(n)||0).toLocaleString("pt-BR");
const fmtPct = (n) => `${(Number(n)||0).toFixed(1).replace(".", ",")}%`;

let allRows = [];
let chart;

let map, geoLayer;
let selectedLayer = null;
let legendControl = null;

// ======================
// NORMALIZA TEXTO
// ======================
function norm(s){
  return String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

function getGeoMunName(feature){
  return String(feature?.properties?.[GEO_NAME_FIELD] || "").trim();
}

function findRowByMunicipioName(nome){
  const key = norm(nome);
  return allRows.find(r => norm(r.municipio) === key) || null;
}

// ======================
// LOAD DATA
// ======================
async function loadData(){
  const res = await fetch(API_URL, { cache: "no-store" });
  if(!res.ok) throw new Error("Falha ao buscar API");
  const data = await res.json();

  document.getElementById("updated").textContent =
    "Atualizado: " + new Date(data.updatedAt).toLocaleString("pt-BR");

  document.getElementById("kpi_unidades").textContent = fmt(data.kpis.totalUnidades);
  document.getElementById("kpi_sentenciados").textContent = fmt(data.kpis.totalSent);
  document.getElementById("kpi_municipios").textContent = fmt(data.kpis.qtdMunicipios);
  document.getElementById("kpi_munsent").textContent = fmt(data.kpis.qtdMunSent);

  document.getElementById("kpi_municipios_small").textContent = fmt(data.kpis.qtdMunicipios);
  document.getElementById("kpi_munsent_small").textContent = fmt(data.kpis.qtdMunSent);

  const pct = data.kpis.qtdMunicipios
    ? (data.kpis.qtdMunSent / data.kpis.qtdMunicipios) * 100
    : 0;

  document.getElementById("progressBar").style.width = pct.toFixed(1) + "%";
  document.getElementById("progressTxt").textContent = fmtPct(pct);

  allRows = (data.rows || []).map(r => ({
    municipio: String(r[COL_MUNICIPIO] ?? "").trim(),
    unidades: Number(r[COL_UNIDADES] ?? 0) || 0,
    sent: Number(r[COL_SENT] ?? 0) || 0
  })).filter(r => r.municipio);

  updateMapStyles();
  render();
}

/// ======================
// FILTROS (Multiselect + Busca exata ENTER)
// ======================
let selectedMunicipios = new Set(); // guarda norm(municipio)
let exactQuery = "";                // busca exata (ENTER)


function getFilteredSortedRows(){
  const sortEl = document.getElementById("sortSelect");
  const sort = sortEl?.value || "sent_desc";

  let rows = [...allRows];

  // 1) MULTISELECT: se tiver seleção, filtra por ela
  if (selectedMunicipios.size > 0) {
    rows = rows.filter(r => selectedMunicipios.has(norm(r.municipio)));
  }

  // 2) BUSCA EXATA (1 por vez): só aplica quando o usuário deu ENTER
  if (exactQuery) {
    rows = rows.filter(r => norm(r.municipio) === exactQuery);
  }

  // ordenação
  rows.sort((a,b)=>{
    if(sort === "sent_desc") return b.sent - a.sent;
    if(sort === "sent_asc")  return a.sent - b.sent;
    if(sort === "un_desc")   return b.unidades - a.unidades;
    if(sort === "un_asc")    return a.unidades - b.unidades;
    if(sort === "az")        return a.municipio.localeCompare(b.municipio, "pt-BR");
    return 0;
  });

  return rows;
}


// ======================
// RENDER
// ======================
function render(){
  const rows = getFilteredSortedRows();

  // tabela
  const tbody = document.getElementById("tbody");
  if (tbody) {
    tbody.innerHTML = rows.map(r => {
      const pct = r.unidades ? (r.sent / r.unidades) * 100 : 0;
      return `
        <tr>
          <td>${r.municipio}</td>
          <td class="num">${fmt(r.unidades)}</td>
          <td class="num">${fmt(r.sent)}</td>
          <td class="num">${fmtPct(pct)}</td>
        </tr>
      `;
    }).join("");
  }

  // gráfico top 10
 // gráfico top 10 (ESTILO "PROGRESSO": Unidades como fundo + Sentenças cobrindo)
const metricEl = document.getElementById("metricSelect");
const metric = metricEl?.value || "sent";

const top = [...rows].sort((a,b)=> (b[metric] - a[metric])).slice(0,10);

const labels   = top.map(x => x.municipio);
const sentVals = top.map(x => Number(x.sent) || 0);
const uniVals  = top.map(x => Number(x.unidades) || 0);

const ctx = document.getElementById("chart");
if (ctx && window.Chart) {
  if (chart) chart.destroy();

  chart = new Chart(ctx, {
    data: {
      labels,
      datasets: [
        // ✅ BARRA FUNDO: Unidades (full)
        {
          type: "bar",
          label: "Unidades",
          data: uniVals,
          backgroundColor: "rgba(45, 212, 190, 0.5)", // fundo mais leve
          borderWidth: 0,
          borderRadius: 18,
          borderSkipped: false,

          // sobreposição
          stack: "overlay",
          order: 2,
          categoryPercentage: 0.9,
          barPercentage: 1.0
        },

        // ✅ BARRA "PROGRESSO": Sentenças cobrindo
        {
          type: "bar",
          label: "Sentenças",
          data: sentVals,
          backgroundColor: "rgb(0, 102, 255)", // preenchimento
          borderWidth: 0,
          borderRadius: 18,
          borderSkipped: false,

          // sobreposição (mesma stack)
          stack: "overlay",
          order: 3,
          categoryPercentage: 0.9,
          barPercentage: 0.72 // menor pra aparecer por cima como preenchimento
        },

        // ✅ LINHA: Sentenças (mais fina)
        {
          type: "line",
          label: "",
          data: sentVals,
          borderColor: "#e11d48",
          tension: 0.35,
          borderWidth: 2,          // 👈 mais fina
          pointRadius: 7,
          pointHoverRadius: 8,
          pointBackgroundColor: "#ff0026",
          pointBorderWidth: 0,
          fill: false,
          order: 1
        },

        // ✅ LINHA: Unidades (mais fina)
        {
          type: "line",
          label: "",
          data: uniVals,
          borderColor: "#ef4444",
          tension: 0.35,
          borderWidth: 2,          // 👈 mais fina
          pointRadius: 7,
          pointHoverRadius: 8,
          pointBackgroundColor: "#ff0026",
          pointBorderWidth: 0,
          fill: false,
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top",
          labels: {
            usePointStyle: true,
            boxWidth: 10,
            padding: 18,
            filter: (item) => item.text === "Sentenças" || item.text === "Unidades"
          }
        },
        tooltip: { mode: "index", intersect: false }
      },
      interaction: { mode: "index", intersect: false },
      scales: {
        x: {
          // ❌ NÃO empilha, senão soma (não é o que você quer)
          stacked: false,
          grid: { display: false }
        },
        y: {
          stacked: false,
          beginAtZero: true,
          grid: { color: "rgba(0,0,0,0.12)" }
        }
      }
    }
  });
}



  // 🔥 ZOOM NO MAPA CONFORME FILTROS
  zoomToSelectedMunicipios();
}

// ======================
// MAPA
// ======================
function initMap(){
  map = L.map("map",{ attributionControl:false })
    .setView([-6.5,-42.5],6);

  L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    { maxZoom:18 }
  ).addTo(map);

  addMapLegend();

  fetch(GEOJSON_URL)
    .then(r=>r.json())
    .then(geojson=>{
      geoLayer = L.geoJSON(geojson,{
        style: styleMunicipios,
        onEachFeature: onEachMunicipio
      }).addTo(map);

      map.fitBounds(geoLayer.getBounds(),{ padding:[12,12] });
      updateMapStyles();
    });
}

function getLayerByNome(nome){
  if (!geoLayer) return null;
  const target = norm(nome);
  let found = null;

  geoLayer.eachLayer(layer => {
    const n = getGeoMunName(layer.feature);
    if (norm(n) === target) found = layer;
  });

  return found;
}

function zoomToSelectedMunicipios(){
  if (!map || !geoLayer) return;

  // se tiver busca exata ativa, ela manda
  if (exactQuery) {
    zoomToMunicipioIfExactMatch(exactQuery);
    return;
  }

  const keys = [...selectedMunicipios]; // já estão normalizados
  if (keys.length === 0) return;

  // 1 selecionado => zoom nele
 if (keys.length === 1) {
  const layer = getLayerByNome(keys[0]);
  if (layer) {
    selectLayer(layer);

    // 🔥 zoom bem mais perto (quanto maior o maxZoom, mais perto)
    map.fitBounds(layer.getBounds(), {
      maxZoom: 12,
      padding: [10, 10],
      animate: true,
      duration: 0.8
    });
  }
  return;
}


  // 2+ selecionados => zoom para pegar todos
  const group = [];
  keys.forEach(k => {
    const layer = getLayerByNome(k);
    if (layer) group.push(layer);
  });

  if (group.length > 0) {
    const bounds = group.reduce((b, lyr) => b.extend(lyr.getBounds()), group[0].getBounds());
    map.fitBounds(bounds, { padding: [18,18], animate: true });
  }
}


function styleMunicipios(feature){
  const nome = getGeoMunName(feature);
  const row = findRowByMunicipioName(nome);

  // fora da tabela: transparente com contorno preto
  if (!row) {
    return {
      fillColor: "#e5e7eb",
      fillOpacity: 0,
      color: "#000000",
      weight: 1.2
    };
  }

  const mode = document.getElementById("colorMode")?.value || "status";
  const metric = document.getElementById("colorMetric")?.value || "sent";

  // 1) Status (verde/vermelho)
  if (mode === "status") {
    const temSentenca = (row.sent || 0) >= 1;
    return {
      fillColor: temSentenca ? "#008d36" : "rgb(154, 255, 208)",
      fillOpacity: 0.75,
      color: "#000000",
      weight: 1.4
    };
  }

  // 2) Escala (menor → maior)
  const val = metric === "unidades" ? (row.unidades || 0) : (row.sent || 0);
  const color = getScaleColor(val);

  return {
    fillColor: color,
    fillOpacity: 0.80,
    color: "#000000",
    weight: 1.4
  };
}


function getScaleStats(){
  const metric = document.getElementById("colorMetric")?.value || "sent";
  const values = allRows.map(r => metric === "unidades" ? (r.unidades||0) : (r.sent||0));
  values.sort((a,b)=>a-b);

  const min = values.length ? values[0] : 0;
  const max = values.length ? values[values.length-1] : 0;

  const step = (max - min) / 5 || 1;
  const bins = [min+step, min+2*step, min+3*step, min+4*step, max];

  return { min, max, bins };
}

function getScaleColor(v){
  const { bins } = getScaleStats();
  const colors = ["#dbeafe", "#70b1fc", "#1a7ffa", "#2563eb", "#1e3a8a"];

  if (v <= bins[0]) return colors[0];
  if (v <= bins[1]) return colors[1];
  if (v <= bins[2]) return colors[2];
  if (v <= bins[3]) return colors[3];
  return colors[4];
}


function onEachMunicipio(feature, layer){
  const nome = getGeoMunName(feature);
  layer.bindTooltip(nome,{ sticky:true });

  layer.on("click",()=>{
    exactQuery = norm(nome);
    document.getElementById("search").value = nome;
    render();
    map.fitBounds(layer.getBounds(),{ maxZoom:9, padding:[18,18] });
  });
}

function updateMapStyles(){
  if (geoLayer) geoLayer.setStyle(styleMunicipios);
}

// ======================
// LEGENDA
// ======================
function addMapLegend(){
  if (!map || !window.L) return;

  if (legendControl) legendControl.remove();
  legendControl = L.control({ position: "bottomright" });

  legendControl.onAdd = function(){
    const div = L.DomUtil.create("div", "map-legend");

    const mode = document.getElementById("colorMode")?.value || "status";
    const metric = document.getElementById("colorMetric")?.value || "sent";

    if (mode === "status") {
      div.innerHTML = `
  <div class="legend-title">Legenda</div>

  <div class="legend-item">
    <span class="legend-swatch" style="background:#008d36;border:1.4px solid #000"></span>
    <span>Com sentenciados</span>
  </div>

  <div class="legend-item">
    <span class="legend-swatch" style="background:rgb(154, 255, 208);border:1.4px solid #000"></span>
    <span>Sem sentenciados</span>
  </div>

  <div class="legend-item">
    <span class="legend-swatch" style="background:#e5e7eb;border:1.4px solid #000"></span>
    <span>Não aderiram ao programa</span>
  </div>
`;

    } else {
      const { min, max } = getScaleStats();
      const title = metric === "unidades" ? "Unidades (escala)" : "Sentenciados (escala)";
      const sw = (c) => `<span class="legend-swatch" style="background:${c};border:1.4px solid #000"></span>`;

      div.innerHTML = `
        <div class="legend-title">${title}</div>

        <div class="legend-item">${sw("#dbeafe")} <span>Menor</span></div>
        <div class="legend-item">${sw("#93c5fd")} <span></span></div>
        <div class="legend-item">${sw("#60a5fa")} <span></span></div>
        <div class="legend-item">${sw("#2563eb")} <span></span></div>
        <div class="legend-item">${sw("#1e3a8a")} <span>Maior</span></div>

        <div class="legend-item" style="margin-top:8px;opacity:.9">
          <span>${fmt(min)} → ${fmt(max)}</span>
        </div>
      `;
    }

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    return div;
  };

  legendControl.addTo(map);
}


function openMs(open){
  const root = document.getElementById("msMunicipios");
  if (!root) return;
  root.classList.toggle("open", open);
}

function renderMsList(){
  const list = document.getElementById("msList");
  const q = (document.getElementById("msQuery")?.value || "").trim();
  if (!list) return;

  const qn = norm(q);

  const items = [...allRows]
    .map(r => r.municipio)
    .filter((v, i, arr) => arr.findIndex(x => norm(x) === norm(v)) === i)
    .sort((a,b)=> a.localeCompare(b, "pt-BR"))
    .filter(nome => !qn || norm(nome).includes(qn));

  list.innerHTML = items.map(nome => {
    const key = norm(nome);
    const checked = selectedMunicipios.has(key) ? "checked" : "";
    return `
      <label class="ms-item">
        <input type="checkbox" data-key="${key}" ${checked} />
        <span>${nome}</span>
      </label>
    `;
  }).join("");

  list.querySelectorAll("input[type=checkbox]").forEach(cb=>{
    cb.addEventListener("change", () => {
      const key = cb.dataset.key;
      if (cb.checked) selectedMunicipios.add(key);
      else selectedMunicipios.delete(key);
      renderMsTags();
      render();
    });
  });
}

function renderMsTags(){
  const btnText = document.getElementById("msBtnText");
  if (!btnText) return;

  const count = selectedMunicipios.size;

  if (count === 0) {
    btnText.textContent = "Selecionar municípios…";
    return;
  }

  btnText.textContent = `${count} selecionado(s)`;
}


function clearMulti(){
  selectedMunicipios.clear();
  renderMsList();
  renderMsTags();
  render();
}


// ======================
// START
// ======================
window.addEventListener("load", () => {
  initMap();

  // ===== MODAL RELATÓRIOS =====
  const modal = document.getElementById("modalRelatorios");
  const btnRel = document.getElementById("btnRelatorios");
  const btnClose = document.getElementById("closeRelatorios");

  btnRel?.addEventListener("click", () => modal?.classList.add("show"));
  btnClose?.addEventListener("click", () => modal?.classList.remove("show"));
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.remove("show");
  });

  // ===== TABELA/GRÁFICO =====
  document.getElementById("sortSelect")?.addEventListener("change", render);
  document.getElementById("metricSelect")?.addEventListener("change", render);

  // ===== MULTISELECT (se já estiver funcionando, mantém) =====
  document.getElementById("msBtn")?.addEventListener("click", () => {
    const root = document.getElementById("msMunicipios");
    openMs(!(root?.classList.contains("open")));
    renderMsList();
  });
  document.getElementById("msQuery")?.addEventListener("input", renderMsList);
  document.getElementById("msClear")?.addEventListener("click", () => {
    clearMulti();
    const q = document.getElementById("msQuery");
    if (q) q.value = "";
    openMs(false);
  });
  document.addEventListener("click", (e) => {
    const root = document.getElementById("msMunicipios");
    if (!root) return;
    if (!root.contains(e.target)) openMs(false);
  });

  // ===== CORES DO MAPA =====
  document.getElementById("colorMode")?.addEventListener("change", () => {
    updateMapStyles();
    addMapLegend();
  });
  document.getElementById("colorMetric")?.addEventListener("change", () => {
    updateMapStyles();
    addMapLegend();
  });
  document.getElementById("clearColorsBtn")?.addEventListener("click", () => {
    const m = document.getElementById("colorMode");
    const met = document.getElementById("colorMetric");
    if (m) m.value = "status";
    if (met) met.value = "sent";
    updateMapStyles();
    addMapLegend();
  });

  // ===== BOTÃO ATUALIZAR =====
  document.getElementById("refreshBtn")?.addEventListener("click", () => {
    const pill = document.getElementById("statusPill");
    if (pill) pill.textContent = "● Atualizando…";
    loadData()
      .then(() => { if (pill) pill.textContent = "● Online"; })
      .catch(() => { if (pill) pill.textContent = "● Erro"; });
  });

  // ✅ CHAMA OS DADOS NO LOAD (isso que tava “sumindo”)
  loadData()
    .then(() => {
      // depois que carrega dados, aplica legenda certa no modo atual
      updateMapStyles();
      addMapLegend();
    })
    .catch(err => {
      console.error(err);
      const pill = document.getElementById("statusPill");
      const upd = document.getElementById("updated");
      if (pill) pill.textContent = "● Erro";
      if (upd) upd.textContent = "Não foi possível carregar os dados.";
    });
});

async function gerarRelatorioPDF() {
  try {
    if (!window.html2canvas || !window.jspdf) {
      alert("Bibliotecas do PDF não carregaram (html2canvas / jsPDF).");
      return;
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");

    // Elementos que vão pro PDF (na ordem)
    const blocks = [
      { id: "pdf-kpis",  title: "Indicadores" },
      { id: "pdf-mapa",  title: "Mapa" },
      { id: "pdf-top10", title: "Top 10" },
      { id: "pdf-tabela",title: "Tabela" },
    ];

    // Cabeçalho
    const now = new Date();
    const dataHora = now.toLocaleString("pt-BR");

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text("DREG - Central de Cartórios | Relatório", 14, 16);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(`Gerado em: ${dataHora}`, 14, 22);

    let y = 28;

    for (let i = 0; i < blocks.length; i++) {
      const { id, title } = blocks[i];
      const el = document.getElementById(id);

      if (!el) {
        console.warn(`[PDF] Não achei o elemento #${id}`);
        continue;
      }

      // título do bloco
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(title, 14, y);
      y += 4;

      // renderiza o bloco como imagem
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        scrollX: 0,
        scrollY: -window.scrollY
      });

      const imgData = canvas.toDataURL("image/png");

      // Calcula tamanho pra caber no A4
      const pageWidth = 210;         // mm
      const margin = 14;             // mm
      const usableWidth = pageWidth - margin * 2;

      const imgWidth = usableWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      // quebra de página se não couber
      if (y + imgHeight > 287) { // ~altura útil A4
        pdf.addPage();
        y = 16;
      }

      pdf.addImage(imgData, "PNG", margin, y, imgWidth, imgHeight);
      y += imgHeight + 8;
    }

    pdf.save(`Relatorio_DREG_${now.toISOString().slice(0,10)}.pdf`);
  } catch (err) {
    console.error(err);
    alert("Erro ao gerar PDF. Veja o console (F12).");
  }
}

document.getElementById("btnPdf")
  ?.addEventListener("click", gerarRelatorioPDF);



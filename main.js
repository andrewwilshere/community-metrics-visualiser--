// Metrics configuration is built dynamically from CSV headers.
// Each metric: { id, label, field, color }
let metricsConfig = [];

// Palette used to assign colors to metrics (cycled when needed)
// Chosen to be slightly darker for better contrast on white.
const METRIC_COLORS = [
  "rgba(79, 70, 229, 0.95)", // indigo
  "rgba(6, 148, 162, 0.95)", // teal
  "rgba(37, 99, 235, 0.95)", // blue
  "rgba(217, 119, 6, 0.95)", // amber
  "rgba(185, 28, 28, 0.95)", // red
  "rgba(190, 24, 93, 0.95)", // pink
  "rgba(4, 120, 87, 0.95)", // emerald
  "rgba(180, 83, 9, 0.95)", // orange
];

let parsedRows = []; // full dataset from CSV
let activeDateKeys = new Set(); // which dates are currently enabled
let activeMetricIds = new Set(); // which metrics (columns) are enabled
let metricsChart = null;
let currentChartType = "bar"; // "bar" (columns), "line", or "table"

function $(id) {
  return document.getElementById(id);
}

// Normalize header names so we can match even if there are extra spaces,
// different casing, or separators like spaces/underscores/dashes.
function normalizeHeaderName(name) {
  if (!name && name !== 0) return "";
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[\s_\-]+/g, ""); // "Page Views" -> "pageviews"
}

function showStatus(message, isError = false) {
  const chip = $("statusChip");
  if (!chip) return;
  chip.textContent = message;
  chip.classList.toggle("error", !!isError);
  chip.style.display = message ? "inline-flex" : "none";
}

function updateMeta() {
  const metaDates = $("metaDates");
  const metaMetrics = $("metaMetrics");
  if (metaDates) {
    metaDates.textContent = `${activeDateKeys.size} date${
      activeDateKeys.size === 1 ? "" : "s"
    } selected`;
  }
  if (metaMetrics) {
    const visibleCount = activeMetricIds.size;
    metaMetrics.textContent = `${visibleCount} metric${
      visibleCount === 1 ? "" : "s"
    } visible`;
  }
}

function syncEmptyState() {
  const emptyState = $("chartEmptyState");
  const canvas = $("metricsChart");
  const chartToolbar = $("chartToolbar");
  if (!emptyState) return;
  
  if (currentChartType === "thumbnails") {
    emptyState.style.display = "none";
    return;
  }
  
  const hasRows = activeDateKeys.size > 0;
  const hasMetrics = activeMetricIds.size > 0;
  const showEmpty = !(hasRows && hasMetrics && parsedRows.length > 0);
  emptyState.style.display = showEmpty ? "flex" : "none";
  if (canvas && currentChartType !== "table") {
    canvas.style.display = showEmpty ? "none" : "block";
  }
  if (chartToolbar) {
    chartToolbar.style.display = (parsedRows.length > 0 && hasMetrics) ? "flex" : "none";
  }
}

function buildTable() {
  const wrapper = $("metricsTableWrapper");
  const table = $("metricsTable");
  if (!wrapper || !table) return;

  const filteredRows = parsedRows.filter((row) => activeDateKeys.has(row.DateKey));
  const activeMetrics = metricsConfig.filter((m) => activeMetricIds.has(m.id));

  if (!filteredRows.length || !activeMetrics.length) {
    table.innerHTML = "";
    return;
  }

  let html = "<thead><tr><th>Date</th>";
  activeMetrics.forEach((m) => {
    html += `<th>${m.label}</th>`;
  });
  html += "</tr></thead><tbody>";

  filteredRows.forEach((row) => {
    html += `<tr><td>${row.DateDisplay}</td>`;
    activeMetrics.forEach((m) => {
      const raw = row[m.field];
      let val = 0;
      if (typeof raw === "string") {
        val = parseFloat(raw.replace(/,/g, "")) || 0;
      } else if (typeof raw === "number" && Number.isFinite(raw)) {
        val = raw;
      }
      html += `<td>${val.toLocaleString()}</td>`;
    });
    html += "</tr>";
  });
  html += "</tbody>";
  table.innerHTML = html;
}

function buildChartData() {
  // Filter rows by active date keys
  const filteredRows = parsedRows.filter((row) =>
    activeDateKeys.has(row.DateKey)
  );

  const labels = filteredRows.map((row) => row.DateDisplay);

  const datasets = metricsConfig.filter((m) => activeMetricIds.has(m.id)).map(
    (metric) => ({
      label: metric.label,
      data: filteredRows.map((row) => {
        const raw = row[metric.field];

        // Parse numeric value; handle "26,546" style numbers too.
        if (typeof raw === "string") {
          // Remove thousands separators like "26,546" -> "26546"
          const cleaned = raw.replace(/,/g, "");
          const num = parseFloat(cleaned);
          return Number.isFinite(num) ? num : 0;
        }

        const num =
          typeof raw === "number" && Number.isFinite(raw)
            ? raw
            : parseFloat(raw || "0");
        return Number.isFinite(num) ? num : 0;
      }),
      backgroundColor: metric.color,
      borderColor: metric.color,
      borderWidth: 1,
      borderRadius: 3,
      maxBarThickness: 32,
    })
  );

  return { labels, datasets };
}

function createOrUpdateChart(forceRebuild = false) {
  const ctx = $("metricsChart");
  const tableWrapper = $("metricsTableWrapper");
  if (!ctx) return;

  // Handle table view
  if (currentChartType === "table") {
    ctx.style.display = "none";
    if (tableWrapper) tableWrapper.style.display = "block";
    buildTable();
    updateMeta();
    syncEmptyState();
    return;
  } else {
    ctx.style.display = "block";
    if (tableWrapper) tableWrapper.style.display = "none";
  }

  const { labels, datasets } = buildChartData();

  if (metricsChart && !forceRebuild) {
    metricsChart.data.labels = labels;
    metricsChart.data.datasets = datasets;
    metricsChart.update();
  } else {
    if (metricsChart && forceRebuild) {
      metricsChart.destroy();
    }
    metricsChart = new Chart(ctx, {
      type: currentChartType,
      data: {
        labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          intersect: false,
          mode: "index",
        },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              color: "#222222",
              font: {
                size: 11,
              },
              usePointStyle: true,
              padding: 12,
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const label = ctx.dataset.label || "";
                const value = ctx.parsed.y;
                return `${label}: ${value.toLocaleString()}`;
              },
            },
          },
        },
        scales: {
          x: {
            stacked: false,
            ticks: {
              color: "#222222",
              maxRotation: 45,
              minRotation: 0,
            },
            grid: {
              display: false,
            },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: "#222222",
              callback: (v) => v.toLocaleString(),
            },
            grid: {
              color: "#aaaaaa",
            },
          },
        },
      },
    });
  }

  updateMeta();
  syncEmptyState();
}

function clearDateToggles() {
  const list = $("dateToggleList");
  if (!list) return;
  list.innerHTML = "";
}

function buildDateToggles() {
  const list = $("dateToggleList");
  if (!list) return;

  clearDateToggles();

  if (!parsedRows.length) {
    list.innerHTML =
      '<div class="row-toggle-empty">Upload a CSV to see available time periods.</div>';
    return;
  }

  const frag = document.createDocumentFragment();

  parsedRows.forEach((row) => {
    const item = document.createElement("label");
    item.className = "row-toggle-item";
    item.dataset.active = activeDateKeys.has(row.DateKey) ? "true" : "false";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = activeDateKeys.has(row.DateKey);

    const dateSpan = document.createElement("span");
    dateSpan.className = "date";
    dateSpan.textContent = row.DateDisplay;

    const countSpan = document.createElement("span");
    countSpan.className = "count";
    countSpan.textContent = ""; // could show e.g. total visits here if desired

    item.appendChild(checkbox);
    item.appendChild(dateSpan);
    item.appendChild(countSpan);

    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        activeDateKeys.add(row.DateKey);
      } else {
        activeDateKeys.delete(row.DateKey);
      }
      item.dataset.active = checkbox.checked ? "true" : "false";
      createOrUpdateChart();
    });

    frag.appendChild(item);
  });

  list.appendChild(frag);
}

function buildMetricToggles() {
  const group = $("metricToggleGroup");
  if (!group) return;

  group.innerHTML = "";

  metricsConfig.forEach((metric) => {
    const label = document.createElement("label");
    label.className = "toggle-chip";
    label.dataset.active = activeMetricIds.has(metric.id) ? "true" : "false";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = activeMetricIds.has(metric.id);

    const indicator = document.createElement("span");
    indicator.className = "toggle-chip-indicator";
    indicator.style.borderColor = metric.color;
    indicator.style.backgroundColor = metric.color;

    const text = document.createElement("span");
    text.className = "toggle-chip-label";
    text.textContent = metric.label;

    label.appendChild(input);
    label.appendChild(indicator);
    label.appendChild(text);

    input.addEventListener("change", () => {
      if (input.checked) {
        activeMetricIds.add(metric.id);
      } else {
        activeMetricIds.delete(metric.id);
      }
      label.dataset.active = input.checked ? "true" : "false";
      createOrUpdateChart();
    });

    group.appendChild(label);
  });
}

function normalizeDateString(raw) {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (!trimmed) return "";
  // Try to parse as Date, but if that fails, just return the raw string
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return trimmed;
}

function parseCsvContent(content) {
  return new Promise((resolve, reject) => {
    Papa.parse(content, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      complete: (results) => {
        if (results.errors && results.errors.length) {
          console.warn("CSV parse errors:", results.errors);
        }
        const rows = results.data || [];
        const fields = (results.meta && results.meta.fields) || [];
        resolve({ rows, fields });
      },
      error: (err) => reject(err),
    });
  });
}

async function handleCsvFile(file) {
  if (!file) return;
  showStatus("Parsing CSV…");

  $("fileMeta").innerHTML = `Current file: <strong>${file.name}</strong>`;
  
  const uploadLabel = document.querySelector(".file-input-label");
  const fileInput = $("csvFileInput");
  if (uploadLabel && fileInput) {
    uploadLabel.innerHTML = `Upload a different CSV<input type="file" id="csvFileInput" accept=".csv,text/csv" />`;
    $("csvFileInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) handleCsvFile(file);
    });
  }

  try {
    const text = await file.text();
    const { rows, fields } = await parseCsvContent(text);
    if (!rows.length) {
      showStatus("No rows found in CSV", true);
      parsedRows = [];
      activeDateKeys.clear();
      clearDateToggles();
      createOrUpdateChart();
      return;
    }

    // Normalize and enrich rows
    parsedRows = rows
      .map((row) => {
        // Find a date-like column (prefer columns literally named "Date")
        let rawDate =
          row.Date ?? row.date ?? row.DATE ?? row.date_local ?? undefined;
        if (!rawDate && fields && fields.length) {
          const dateField = fields.find((f) =>
            /date/i.test(String(f).trim())
          );
          if (dateField && dateField in row) {
            rawDate = row[dateField];
          }
        }
        const normalized = normalizeDateString(rawDate);
        if (!normalized) return null;
        return {
          ...row,
          DateKey: normalized,
          DateDisplay: normalized,
        };
      })
      .filter(Boolean);

    if (!parsedRows.length) {
      showStatus("No valid Date values found in CSV", true);
      activeDateKeys.clear();
      clearDateToggles();
      createOrUpdateChart();
      return;
    }

    // Build dynamic metrics based on CSV headers (all non-date columns)
    metricsConfig = [];
    if (fields && fields.length) {
      const dateFieldNames = new Set(
        fields.filter((f) => /date/i.test(String(f).trim()))
      );
      const numericSample = parsedRows[0] || {};

      fields.forEach((fieldName, index) => {
        if (!fieldName) return;
        if (dateFieldNames.has(fieldName)) return;

        // Only treat as metric if first row value looks numeric-ish
        const sampleValue = numericSample[fieldName];
        const isNumericSample =
          typeof sampleValue === "number" ||
          (typeof sampleValue === "string" &&
            sampleValue.trim() !== "" &&
            !Number.isNaN(
              parseFloat(sampleValue.replace(/,/g, ""))
            ));
        if (!isNumericSample) return;

        const id = normalizeHeaderName(fieldName) || `metric_${index}`;
        const color =
          METRIC_COLORS[metricsConfig.length % METRIC_COLORS.length];

        metricsConfig.push({
          id,
          label: String(fieldName).trim(),
          field: fieldName,
          color,
        });
      });
    }

    // Initialize active sets: all dates and only the first metric by default
    activeDateKeys = new Set(parsedRows.map((r) => r.DateKey));
    if (metricsConfig.length > 0) {
      activeMetricIds = new Set([metricsConfig[0].id]);
    } else {
      activeMetricIds = new Set();
    }

    buildDateToggles();
    buildMetricToggles(); // ensures metric toggles exist based on current CSV
    createOrUpdateChart();
    
    const chartToolbar = $("chartToolbar");
    if (chartToolbar) chartToolbar.style.display = "flex";
    
    const metricsSection = $("metricsSidebarSection");
    const timePeriodsSection = $("timePeriodsSidebarSection");
    const noCsvMessage = $("noCsvMessage");
    if (metricsSection) metricsSection.style.display = "block";
    if (timePeriodsSection) timePeriodsSection.style.display = "block";
    if (noCsvMessage) noCsvMessage.style.display = "none";
    
    showStatus("", false);
  } catch (err) {
    console.error("Error handling CSV file:", err);
    showStatus("Failed to parse CSV file", true);
  }
}

function wireGlobalButtons() {
  const clearAllMetricsButton = $("clearAllMetricsButton");
  if (clearAllMetricsButton) {
    clearAllMetricsButton.addEventListener("click", () => {
      activeMetricIds.clear();
      buildMetricToggles();
      createOrUpdateChart();
    });
  }

  const selectAllDatesButton = $("selectAllDatesButton");
  if (selectAllDatesButton) {
    selectAllDatesButton.addEventListener("click", () => {
      activeDateKeys = new Set(parsedRows.map((r) => r.DateKey));
      buildDateToggles();
      createOrUpdateChart();
    });
  }

  const clearAllDatesButton = $("clearAllDatesButton");
  if (clearAllDatesButton) {
    clearAllDatesButton.addEventListener("click", () => {
      activeDateKeys.clear();
      buildDateToggles();
      createOrUpdateChart();
    });
  }
}

let thumbnailCharts = [];

function buildThumbnails() {
  const wrapper = $("thumbnailsWrapper");
  if (!wrapper) return;

  // Destroy existing thumbnail charts
  thumbnailCharts.forEach((c) => c.destroy());
  thumbnailCharts = [];
  wrapper.innerHTML = "";

  const filteredRows = parsedRows.filter((row) => activeDateKeys.has(row.DateKey));
  if (!filteredRows.length || !metricsConfig.length) return;

  const labels = filteredRows.map((row) => row.DateDisplay);

  metricsConfig.forEach((metric) => {
    const card = document.createElement("div");
    card.className = "thumbnail-card";

    const label = document.createElement("div");
    label.className = "thumbnail-label";
    label.textContent = metric.label;
    card.appendChild(label);

    const chartContainer = document.createElement("div");
    chartContainer.className = "thumbnail-chart";
    const canvas = document.createElement("canvas");
    chartContainer.appendChild(canvas);
    card.appendChild(chartContainer);

    wrapper.appendChild(card);

    const data = filteredRows.map((row) => {
      const raw = row[metric.field];
      if (typeof raw === "string") {
        return parseFloat(raw.replace(/,/g, "")) || 0;
      }
      return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    });

    const chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: metric.color,
          borderRadius: 2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true } },
        scales: {
          x: { display: false },
          y: { display: false, beginAtZero: true },
        },
      },
    });
    thumbnailCharts.push(chart);
  });
}

function syncViewMode() {
  const canvas = $("metricsChart");
  const tableWrapper = $("metricsTableWrapper");
  const thumbnailsWrapper = $("thumbnailsWrapper");
  if (!canvas || !tableWrapper || !thumbnailsWrapper) return;

  canvas.style.display = "none";
  tableWrapper.style.display = "none";
  thumbnailsWrapper.style.display = "none";

  if (currentChartType === "table") {
    tableWrapper.style.display = "block";
    buildTable();
  } else if (currentChartType === "thumbnails") {
    thumbnailsWrapper.style.display = "grid";
    buildThumbnails();
  } else {
    canvas.style.display = "block";
  }
}

function wireChartTypeToggle() {
  const btnColumns = $("chartTypeColumns");
  const btnLines = $("chartTypeLines");
  const btnTable = $("chartTypeTable");
  const btnThumbnails = $("chartTypeThumbnails");
  if (!btnColumns || !btnLines) return;

  const setActive = (type) => {
    currentChartType = type;
    btnColumns.dataset.active = type === "bar" ? "true" : "false";
    btnLines.dataset.active = type === "line" ? "true" : "false";
    if (btnTable) btnTable.dataset.active = type === "table" ? "true" : "false";
    if (btnThumbnails) btnThumbnails.dataset.active = type === "thumbnails" ? "true" : "false";
    
    const metricsSection = $("metricsSidebarSection");
    const timePeriodsSection = $("timePeriodsSidebarSection");
    const thumbnailsMessage = $("thumbnailsMessage");
    const exportBtn = $("exportPngButton");
    const isThumbnails = type === "thumbnails";
    
    if (metricsSection) metricsSection.style.display = isThumbnails ? "none" : "block";
    if (timePeriodsSection) timePeriodsSection.style.display = isThumbnails ? "none" : "block";
    if (thumbnailsMessage) thumbnailsMessage.style.display = isThumbnails ? "block" : "none";
    if (exportBtn) exportBtn.style.visibility = (type === "table" || type === "thumbnails") ? "hidden" : "visible";
    
    syncViewMode();
    if (type === "bar" || type === "line") {
      createOrUpdateChart(true);
    }
    updateMeta();
    syncEmptyState();
  };

  btnColumns.addEventListener("click", () => setActive("bar"));
  btnLines.addEventListener("click", () => setActive("line"));
  if (btnTable) btnTable.addEventListener("click", () => setActive("table"));
  if (btnThumbnails) btnThumbnails.addEventListener("click", () => setActive("thumbnails"));
}

function wireExportButton() {
  const exportBtn = $("exportPngButton");
  const canvas = $("metricsChart");
  if (!exportBtn || !canvas) return;

  exportBtn.addEventListener("click", () => {
    if (!metricsChart) {
      // Nothing to export yet
      return;
    }

    // Create an offscreen canvas with a solid white background so the PNG
    // is not transparent when viewed elsewhere.
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) return;

    // Fill background with white.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    // Draw the existing chart canvas on top.
    ctx.drawImage(canvas, 0, 0);

    const dataUrl = exportCanvas.toDataURL("image/png");
    const link = document.createElement("a");
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    link.href = dataUrl;
    link.download = `community-metrics-${timestamp}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

function initFileInput() {
  const input = $("csvFileInput");
  if (!input) return;
  input.addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    handleCsvFile(file);
  });
}

function init() {
  initFileInput();
  wireGlobalButtons();
  wireChartTypeToggle();
  wireExportButton();
  buildMetricToggles();
  updateMeta();
  syncEmptyState();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}



<script>
  import { onMount } from "svelte";
  import Chart from "chart.js/auto";

  const BACKEND_URL = "";

  let stats = {
    cpu: 0,
    mem: 0,
    memUsed: 0,
    memTotal: 0,
    disk: 0,
    diskUsed: 0,
    diskTotal: 0,
  };

  let cpuCanvas, memCanvas, diskCanvas;
  let cpuChart, memChart, diskChart;

  let selectedRange = "all";
  let copyButtonText = "URLをコピー";

  function createOrUpdateChart(
    chartInstance,
    canvasEl,
    labels,
    dataset,
    yAxisOptions
  ) {
    if (!canvasEl) return chartInstance;

    const chartData = {
      labels,
      datasets: [dataset],
    };

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false,
      },
      scales: {
        y: yAxisOptions,
      },
      plugins: {
        legend: {
          display: false,
        },
      },
    };

    if (chartInstance) {
      chartInstance.data = chartData;
      chartInstance.options = chartOptions;
      chartInstance.update();
    } else {
      chartInstance = new Chart(canvasEl, {
        type: "line",
        data: chartData,
        options: chartOptions,
      });
    }
    return chartInstance;
  }

  function renderAllCharts(history) {
    if (!history) return;

    if (history.length === 0) {
      const emptyData = { labels: [], datasets: [{ data: [] }] };
      if (cpuChart) {
        cpuChart.data = emptyData;
        cpuChart.update();
      }
      if (memChart) {
        memChart.data = emptyData;
        memChart.update();
      }
      if (diskChart) {
        diskChart.data = emptyData;
        diskChart.update();
      }
      console.log("グラフをクリア: データがありません。");
      return;
    }

    const labels = history.map((d) => new Date(d.timestamp).toLocaleString());

    cpuChart = createOrUpdateChart(
      cpuChart,
      cpuCanvas,
      labels,
      {
        label: "CPU Usage (%)",
        data: history.map((d) => d.cpu_usage),
        borderColor: "rgb(255, 99, 132)",
        backgroundColor: "rgba(255, 99, 132, 0.1)",
        tension: 0.1,
        pointRadius: 2,
      },
      { min: 0, max: 100, title: { display: true, text: "Usage (%)" } }
    );

    memChart = createOrUpdateChart(
      memChart,
      memCanvas,
      labels,
      {
        label: "Memory Usage (%)",
        data: history.map((d) => d.mem_usage),
        borderColor: "rgb(54, 162, 235)",
        backgroundColor: "rgba(54, 162, 235, 0.1)",
        tension: 0.1,
        pointRadius: 2,
      },
      { min: 0, max: 100, title: { display: true, text: "Usage (%)" } }
    );

    diskChart = createOrUpdateChart(
      diskChart,
      diskCanvas,
      labels,
      {
        label: "Disk Usage (%)",
        data: history.map((d) => d.disk_usage),
        borderColor: "rgb(75, 192, 192)",
        backgroundColor: "rgba(75, 192, 192, 0.1)",
        tension: 0.1,
        pointRadius: 2,
      },
      { min: 0, max: 100, title: { display: true, text: "Usage (%)" } }
    );
  }

  async function fetchHistory(range) {
    try {
      const res = await fetch(`${BACKEND_URL}/api/history?range=${range}`);
      if (!res.ok) {
        throw new Error(`Failed to fetch history: ${res.statusText}`);
      }
      const historyData = await res.json();
      renderAllCharts(historyData);
    } catch (e) {
      console.error(e);
    }
  }

  $: if (selectedRange && typeof window !== "undefined") {
    fetchHistory(selectedRange);
  }

  async function copyURL() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyButtonText = "コピーしました！";
      setTimeout(() => {
        copyButtonText = "URLをコピー";
      }, 2000);
    } catch (err) {
      console.error("Failed to copy URL: ", err);
      copyButtonText = "コピーに失敗";
    }
  }

  function handleRangeChange(event) {
    const newRange = event.target.value;
    if (newRange === "all") {
      history.pushState(
        "",
        document.title,
        window.location.pathname + window.location.search
      );
    } else {
      location.hash = newRange;
    }
  }

  onMount(() => {
    const eventSource = new EventSource(`${BACKEND_URL}/api/events`);
    eventSource.onmessage = (event) => {
      try {
        stats = JSON.parse(event.data);
      } catch (e) {
        console.error("Failed to parse SSE data:", e);
      }
    };
    eventSource.onerror = (err) => {
      console.error("EventSource failed:", err);
      eventSource.close();
    };

    function syncStateWithURL() {
      const hash = window.location.hash.substring(1);
      const validRanges = ["hour", "day", "week", "month"];
      if (validRanges.includes(hash)) {
        selectedRange = hash;
      } else {
        selectedRange = "all";
      }
    }

    window.addEventListener("hashchange", syncStateWithURL);

    syncStateWithURL();

    return () => {
      console.log("Cleaning up component...");
      eventSource.close();
      window.removeEventListener("hashchange", syncStateWithURL);
      if (cpuChart) cpuChart.destroy();
      if (memChart) memChart.destroy();
      if (diskChart) diskChart.destroy();
    };
  });
</script>

<main>
  <h1>Server Status</h1>

  <section class="realtime-stats">
    <div class="stat-card">
      <h2>CPU Usage</h2>
      <p class="large-text">{stats.cpu}<span class="unit">%</span></p>
    </div>
    <div class="stat-card">
      <h2>Memory Usage</h2>
      <p class="large-text">{stats.mem}<span class="unit">%</span></p>
      <span>({stats.memUsed} GB / {stats.memTotal} GB)</span>
    </div>
    <div class="stat-card">
      <h2>Disk Usage</h2>
      <p class="large-text">{stats.disk}<span class="unit">%</span></p>
      <span>({stats.diskUsed} GB / {stats.diskTotal} GB)</span>
    </div>
  </section>

  <section class="controls">
    <div class="select-wrapper">
      <label for="range-select">表示期間:</label>
      <select
        id="range-select"
        bind:value={selectedRange}
        on:change={handleRangeChange}
      >
        <option value="hour">Hour</option>
        <option value="day">Day</option>
        <option value="week">Week</option>
        <option value="month">Month</option>
        <option value="all">All</option>
      </select>
    </div>
    <button on:click={copyURL} class="copy-button">{copyButtonText}</button>
  </section>

  <section class="charts-grid">
    <div class="chart-container">
      <h2>CPU Usage</h2>
      <div class="chart-wrapper">
        <canvas bind:this={cpuCanvas}></canvas>
      </div>
    </div>
    <div class="chart-container">
      <h2>Memory Usage</h2>
      <div class="chart-wrapper">
        <canvas bind:this={memCanvas}></canvas>
      </div>
    </div>
    <div class="chart-container">
      <h2>Disk Usage</h2>
      <div class="chart-wrapper">
        <canvas bind:this={diskCanvas}></canvas>
      </div>
    </div>
  </section>
</main>

<style>
  main {
    max-width: 1200px;
    margin: 0 auto;
    padding: 2rem;
    font-family: sans-serif;
    color: #333;
  }
  h1,
  h2 {
    text-align: center;
    color: #1a2a3a;
  }
  .realtime-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 1.5rem;
    margin: 2rem 0;
  }
  .stat-card {
    background-color: #ffffff;
    padding: 1.5rem;
    border-radius: 8px;
    text-align: center;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  }
  .large-text {
    font-size: 2.8rem;
    font-weight: bold;
    margin: 0.5rem 0;
    color: #007bff;
    display: flex;
    justify-content: center;
    align-items: baseline;
    gap: 0.25rem;
  }
  .unit {
    font-size: 1.2rem;
    font-weight: normal;
    color: #6c757d;
  }
  .controls {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 1.5rem;
    margin-bottom: 2rem;
    flex-wrap: wrap;
  }
  .select-wrapper {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .controls label {
    font-size: 0.9rem;
    color: #555;
  }
  .controls select,
  .controls button {
    padding: 0.5rem 1rem;
    border: 1px solid #ddd;
    background-color: #f8f9fa;
    color: #333;
    cursor: pointer;
    border-radius: 5px;
    font-size: 1rem;
    transition: background-color 0.2s;
  }
  .controls select:hover,
  .controls button:hover {
    background-color: #e9ecef;
  }
  .copy-button {
    background-color: #28a745;
    color: white;
    border-color: #28a745;
  }
  .copy-button:hover {
    background-color: #218838;
  }
  .charts-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2rem;
    width: 90%;
    margin: 0 auto;
  }
  .chart-container {
    background-color: #ffffff;
    padding: 1.5rem;
    border-radius: 8px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  }
  .chart-wrapper {
    position: relative;
    height: 300px;
  }

  @media (max-width: 600px) {
    main {
      padding: 1rem;
    }
    .large-text {
      font-size: 2.5rem;
    }
    .charts-grid {
      width: 100%;
      gap: 1.5rem;
    }
    .chart-container {
      padding: 1rem;
    }
    .chart-wrapper {
      height: 250px;
    }
  }
</style>

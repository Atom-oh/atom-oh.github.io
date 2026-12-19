const el = id => document.getElementById(id);
const docsReport = createDocsReport(el);
const pageTraffic = {};
const docsScope = el("doc-scope").textContent;
let readingSite;
const sites = [
  ["home", "대문", "www.atomai.click"],
  ["tech-blog", "기술 블로그", "blog.atomai.click"],
  ["kubernetes-docs", "Kubernetes Docs", "docs.atomai.click"],
  ["aws-ec2-benchmark", "EC2 Benchmark", "benchmark.aws.atomai.click"],
  ["llm-benchmark", "LLM Benchmark", "inferplane.github.io"],
  ["reactive-presentation", "Presentation", "presentation.atomai.click"],
  ["oh-my-cloud-skills", "Cloud Skills", "skills.atomai.click"],
];
const names = {direct:"직접 또는 미확인", search:"검색", internal:"내부", portal:"www.atomai.click", other:"기타", github:"GitHub", linkedin:"LinkedIn"};
const unit = (value, suffix = "") => {
  if (value == null) return "–";
  return (suffix === "초" ? value.toFixed(1) : value.toLocaleString()) + suffix;
};
let gaTraffic = {};
let gaLoading = false;
let activity = {};
let selected = sites.find(([id]) => id === new URLSearchParams(location.search).get("site"))?.[0] || "home";

function renderSites() {
  const records = new Map((activity.sites || []).map(row => [row.site_id, row]));
  const max = Math.max(1, ...Array.from(records.values(), row => row.views));
  el("sites").replaceChildren();
  for (const [id, label, host] of sites) {
    const ga = gaTraffic[host];
    const rum = records.get(id);
    const row = el("sites").insertRow();
    const button = document.createElement("button");
    button.textContent = label;
    button.title = host + (id === "llm-benchmark" ? "/llm-benchmark/" : "");
    button.setAttribute("aria-pressed", String(selected === id));
    button.onclick = () => {
      selected = id;
      if (id === "tech-blog" || id === "kubernetes-docs") showPages(id === "tech-blog" ? "blog" : "docs");
      const url = new URL(location.href);
      url.searchParams.set("site", id);
      history.replaceState(null, "", url);
      renderSites();
      el("sites").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    };
    row.insertCell().append(button);
    for (const value of [gaLoading ? "조회 중…" : unit(ga?.views), gaLoading ? "조회 중…" : unit(ga?.users), unit(rum?.views),
      unit(id === "home" ? null : rum?.portal), unit(rum?.seconds, "초"),
      unit(rum?.depth, "%"), unit(rum?.lcp, "ms"), unit(rum?.errors)]) {
      const cell = row.insertCell();
      cell.className = "num";
      cell.textContent = value;
    }
    if (rum) {
      const meter = document.createElement("div");
      meter.className = "meter";
      const bar = document.createElement("i");
      bar.style.width = (100 * rum.views / max) + "%";
      meter.append(bar);
      row.cells[3].append(meter);
    }
    if (id === selected) {
      el("detail-title").textContent = label + " · 유입 경로";
      el("sample").textContent = rum ? `체류 시간과 도달 깊이는 화면 체류가 기록된 ${unit(rum.measured)}건 기준입니다.` +
        (rum.qa || rum.automated ? " 이 사이트의 RUM 조회와 체류 지표는 " + [rum.qa && `운영자 검증(QA) ${unit(rum.qa)}회`,
          rum.automated && `봇 의심 ${unit(rum.automated)}회`].filter(Boolean).join("와 ") + "를 뺀 값입니다." : "")
        : "이 사이트의 RUM 측정값이 없습니다.";
    }
  }
  const channels = (activity.channels || []).filter(c => c.site_id === selected);
  fillTable("channels", channels.map(c => [names[c.source], c.device === "mobile" ? "모바일" : "데스크톱", c.views, unit(c.seconds, "초")]), 2);
  el("site-detail").hidden = !activity.sites?.length;
}
function fillTable(id, rows, numericStart) {
  const body = el(id);
  body.replaceChildren();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((value, index) => {
      const cell = row.insertCell();
      if (index >= numericStart) cell.className = "num";
      cell.textContent = value;
    });
  }
}

function showPages(name) {
  if (readingSite === name) return;
  readingSite = name;
  const blog = name === "blog";
  for (const link of el("blog-report").querySelectorAll("a")) {
    link.setAttribute("aria-current", String(link.hash === "#" + name + "-report"));
  }
  el("doc-column").textContent = blog ? "글 제목" : "문서 경로";
  el("doc-query").placeholder = blog ? "글 제목 또는 경로 검색" : "경로 검색 (예: /ko/, istio)";
  el("doc-query").setAttribute("aria-label", el("doc-query").placeholder);
  el("doc-scope").textContent = blog
    ? "2026년 12월 15일부터 행동을 수집하고, 같은 글 목차 이동·다른 글 이동·호기심연구소 영상 클릭·YouTube 캠페인 유입은 2026년 12월 19일부터 구분합니다. 그 전에는 목차·글 이동이 내부 링크에, 영상 클릭이 외부 링크에 포함됩니다. GA4는 같은 글의 기본 주소와 index.html 주소를 합산합니다. 글 제목을 선택하면 아래에서 원문과 상세 통계를 볼 수 있습니다."
    : docsScope;
  docsReport.reset();
  docsReport.update("ga", pageTraffic[name]);
  docsReport.update("rum", blog ? activity.articles : activity.documents);
  renderCampaigns();
}

// YouTube campaign landings and Curious Lab video clicks, counted in page views.
function renderCampaigns() {
  const campaigns = activity.campaigns || [];
  const videos = activity.videos || [];
  const parts = campaigns.map(c => `${campaignName(c)} 유입 ${unit(c.views)}회(사람 추정 ${unit(c.human)}회)`)
    .concat(videos.map(v => `호기심연구소 ${v.label || v.video} 영상 클릭 ${unit(v.views)}회`));
  el("doc-campaigns").hidden = readingSite !== "blog" || !parts.length;
  el("doc-campaigns-text").textContent = "최근 28일 RUM 조회 기준이며 운영자 검증(QA)과 봇 의심 조회는 뺐습니다. " + parts.join(", ") + ".";
}

function syncPages() {
  if (location.hash === "#blog-report") showPages("blog");
  if (location.hash === "#docs-report") showPages("docs");
}
window.addEventListener("hashchange", syncPages);
for (const link of document.querySelectorAll('a[href="#blog-report"], a[href="#docs-report"]')) {
  link.addEventListener("click", () => showPages(link.hash === "#blog-report" ? "blog" : "docs"));
}

function renderRum(data) {
  docsReport.update("rum", readingSite === "blog" ? data.articles : data.documents);
  activity = data;
  renderCampaigns();
  el("rum").hidden = !data.views;
  renderSites();
  if (!data.views) {
    el("rum-status").textContent = "아직 수집된 대문 조회가 없습니다.";
    return;
  }
  for (const key of ["views", "clicked", "contacted"]) el(key).textContent = data[key].toLocaleString();
  el("seconds").textContent = unit(data.seconds, "초");
  fillTable("projects", data.projects.map(p =>
    [p.project, p.impressions, p.clicks, unit(p.ctr, "%"), p.site ?? 0, p.github ?? 0]), 1);
  fillTable("sources", data.sources.map(s =>
    [names[s.source], s.device === "mobile" ? "모바일" : "데스크톱", s.views, s.clicks]), 2);
  el("quality").textContent = `체류 측정 ${data.measured}건 · 평균 도달 깊이 ${unit(data.depth, "%")} · 로드 p75 ${unit(data.load_ms, "ms")} · LCP p75 ${unit(data.lcp, "ms")} · 오류 발생 조회 ${data.errors}건`;
}

const metrics = {views:"조회수", users:"활성 사용자", sessions:"세션"};
let metric = "views";
let daily = [];
let dayIndex = 27;

function drawTrend() {
  const plot = el("plot");
  plot.replaceChildren();
  if (!daily.length) return;
  const max = Math.max(...daily.map(day => day[metric] || 0), 4);
  const magnitude = 10 ** Math.floor(Math.log10(max / 4));
  const step = Math.ceil(max / 4 / magnitude) * magnitude;
  for (let i = 0; i <= 4; i++) {
    const line = document.createElement("div");
    line.className = "gridline";
    line.style.bottom = (25 * i) + "%";
    const label = document.createElement("span");
    label.textContent = unit(step * i);
    line.append(label);
    plot.append(line);
  }
  function highlight(index) {
    dayIndex = index;
    const day = daily[index];
    el("trend-value").textContent = day.label + " · " + metrics[metric] + " " + unit(day[metric]) +
      (index === 27 ? " (오늘 집계 중)" : "");
    plot.querySelectorAll("button").forEach((button, i) => button.setAttribute("aria-pressed", String(index === i)));
  }
  daily.forEach((day, i) => {
    const button = document.createElement("button");
    button.className = "day";
    button.setAttribute("aria-label", day.label + " " + metrics[metric] + " " + unit(day[metric]));
    const bar = document.createElement("i");
    bar.style.height = (100 * (day[metric] || 0) / (step * 4)) + "%";
    button.append(bar);
    if ((i % 4 === 0 && i < 27) || i === 27) {
      const label = document.createElement("small");
      label.textContent = day.label;
      button.append(label);
    }
    button.onclick = button.onfocus = button.onmouseenter = () => highlight(i);
    plot.append(button);
  });
  highlight(dayIndex);
}

for (const button of el("metrics").querySelectorAll("button")) {
  button.onclick = () => {
    metric = button.dataset.key;
    for (const other of el("metrics").querySelectorAll("button")) {
      other.setAttribute("aria-pressed", String(button === other));
    }
    drawTrend();
  };
}

function drawDevices(devices) {
  const colors = ["#63ddca", "#9395ff", "#ffbd72", "#db90bb"];
  const labels = {desktop:"데스크톱", mobile:"모바일", tablet:"태블릿"};
  const total = devices.reduce((sum, row) => sum + row.users, 0);
  let offset = 0;
  const stops = [];
  el("legend").replaceChildren();
  el("share").replaceChildren();
  el("ring").style.background = "";
  if (!total) return;
  devices.forEach(({device, users}, i) => {
    const color = colors[i % colors.length];
    const pct = 100 * users / total;
    stops.push(color + " " + offset + "% " + (offset + pct) + "%");
    offset += pct;
    const item = document.createElement("div");
    item.className = "device-row";
    const dot = document.createElement("i");
    dot.style.background = color;
    const label = document.createElement("span");
    label.textContent = labels[device] || device;
    const percent = pct.toFixed(1) + "%";
    item.append(dot, label, unit(users, "명") + " · " + percent);
    el("legend").append(item);
    if (!i) {
      const caption = document.createElement("small");
      caption.textContent = label.textContent;
      el("share").append(percent, caption);
    }
  });
  el("ring").style.background = "conic-gradient(" + stops.join(",") + ")";
}

function renderOverview(data, updated) {
  gaTraffic = {...data.siteTraffic, "www.atomai.click": data.homepage};
  gaLoading = false;
  renderSites();
  const totals = data.totals;
  el("stat-visitors").textContent = unit(totals.visitors);
  el("stat-pageviews").textContent = unit(totals.pageviews);
  el("stat-bounce").textContent = unit(totals.bounceRate, "%");
  const seconds = totals.avgSessionSeconds;
  el("stat-session").textContent = (seconds >= 60 ? Math.floor(seconds / 60) + "분 " : "") + seconds % 60 + "초";
  const end = Date.parse(updated.slice(0,10) + "T00:00:00Z");
  const rows = new Map(data.daily.map(row => [row.date, row]));
  daily = Array.from({length:28}, (_, i) => {
    const date = new Date(end - (27-i) * 86400000).toISOString().slice(0,10);
    return {...rows.get(date.replaceAll("-", "")), label:date.slice(5).replace("-", "/")};
  });
  el("period").textContent = daily[0].label + " – " + daily[27].label + " · 최근 28일 · 한국 시간";
  drawTrend();
  drawDevices(data.byDevice);
  fillTable("page-log-body", data.topPages.map(row => [row.site, row.path, unit(row.views)]), 2);
}

const reports = {overview:"GA4", rum:"RUM", docs:"Docs 경로", blog:"기술 블로그"};
const states = {};
async function loadReport(name) {
  try {
    const url = "https://stats-api.atomai.click/api/public/" + name;
    const request = () => fetch(url, {credentials:"omit", signal:AbortSignal.timeout(30000)});
    let response = await request();
    if ([502, 503, 504].includes(response.status)) {
      const delay = Math.min(20, Number(response.headers.get("Retry-After")) || 20);
      await new Promise(resolve => setTimeout(resolve, delay * 1000));
      response = await request();
    }
    if (!response.ok) throw new Error();
    const {data, updated, stale} = await response.json();
    if (name === "overview") renderOverview(data, updated);
    if (name === "rum") renderRum(data);
    if (name === "docs" || name === "blog") {
      pageTraffic[name] = data;
      if (readingSite === name) docsReport.update("ga", data);
    }
    states[name] = (stale ? updated.slice(5,16).replace("T"," ") + " (이전 집계)" : updated.slice(11,16));
  } catch {
    states[name] = "조회 실패";
    if (name === "overview") {
      gaLoading = false;
      if (!daily.length) el("trend-value").textContent = "GA4를 불러오지 못했습니다.";
      renderSites();
    } else if (name === "rum") {
      activity.documents = activity.articles = activity.campaigns = activity.videos = null;
      docsReport.update("rum", null);
      renderCampaigns();
    } else {
      pageTraffic[name] = null;
      if (readingSite === name) docsReport.update("ga", null);
    }
  }
  el("status").textContent = "갱신 · " + Object.entries(reports).map(([key,label]) => label + " " + states[key]).join("   ·   ");
}

async function refreshDashboard() {
  el("refresh-btn").disabled = true;
  el("status").textContent = "통계를 불러오는 중…";
  for (const key of Object.keys(reports)) states[key] = "조회 중";
  gaLoading = !daily.length;
  renderSites();
  await Promise.all(Object.keys(reports).map(loadReport));
  el("refresh-btn").disabled = false;
}

el("refresh-btn").onclick = refreshDashboard;
syncPages();
if (!readingSite) showPages(selected === "tech-blog" ? "blog" : "docs");
refreshDashboard();

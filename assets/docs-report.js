// Readable names for the allowlisted YouTube campaign values.
const campaignNames = {
  youtube: "YouTube", video: "영상", shorts: "쇼츠",
  curious_aurora: "호기심연구소 Aurora", curious_llm: "호기심연구소 LLM", curious_s3: "호기심연구소 S3",
};
function campaignName(c) {
  return [c.utm_campaign, c.utm_source, c.utm_medium].filter(Boolean).map(value => campaignNames[value] || value).join(" ");
}

function createDocsReport(el) {
  const pageSize = 8;
  const metrics = ["views", "human", "bot", "unknown"];
  const actions = {
    internal_link: "내부 링크", outbound: "외부 링크", code_copy: "코드 복사 버튼",
    copied: "복사 이벤트", searches: "검색 열기", scroll_input: "스크롤 입력", buttons: "기타 버튼",
  };
  // Blog-only link classes, collected from 2026-12-19.
  const blogActions = {toc: "같은 글 목차·섹션 이동", article_link: "다른 글로 이동", youtube: "호기심연구소 영상"};
  const format = value => value == null ? "–" : value.toLocaleString("ko-KR");
  const label = path => path || "경로 미수집";
  const sources = {};
  let paths = [];
  let titles = new Map();
  let offset = 0;
  let selected;

  function detail(row) {
    el("doc-detail").hidden = !row;
    if (!row) return;
    const heading = el("doc-path");
    heading.textContent = label(row.path);
    if (row.title) {
      const link = document.createElement("a");
      link.href = "https://blog.atomai.click" + row.path;
      link.textContent = row.title + " ↗";
      link.target = "_blank";
      link.rel = "noopener";
      heading.replaceChildren(link);
    }
    const info = [];
    if (row.sessions) {
      const rate = (row.engaged / row.sessions * 100).toFixed(1);
      info.push(`GA4 세션 ${format(row.sessions)}건 · 참여율 ${rate}% · 총 참여 시간 ${format(row.duration)}초`);
    }
    if (row.human) {
      info.push(`사람 추정 조회 ${format(row.human)}회 중 오류 ${format(row.errors)}회`);
      if (row.measured) info.push(`체류 측정 ${format(row.measured)}건 · 평균 ${row.seconds}초 · 평균 도달 깊이 ${row.depth}%`);
    }
    if (row.qa) info.push(`운영자 검증(QA) 조회 ${format(row.qa)}회 제외`);
    if (row.referred) info.push(`다른 글에서 이 글로 향한 클릭 ${format(row.referred)}회`);
    for (const c of row.campaigns || []) info.push(`${campaignName(c)} 유입 ${format(c.views)}회`);
    el("doc-metrics").textContent = info.join(" / ");
    el("doc-actions").replaceChildren();
    const targets = el("doc-targets");
    targets.replaceChildren();
    for (const target of row.targets || []) {
      const item = document.createElement("li");
      const name = target.action === "youtube"
        ? `영상: 호기심연구소 ${target.label || target.target}`
        : "다른 글: " + (titles.get(target.target) || target.target);
      item.textContent = `${name} · ${format(target.views)}회`;
      targets.append(item);
    }
    el("doc-targets-box").hidden = !targets.children.length;
    if (row.human) {
      for (const [key, name] of Object.entries(row.targets ? {...actions, ...blogActions} : actions)) {
        const item = document.createElement("div");
        const count = document.createElement("b");
        count.textContent = format(row[key]);
        const meter = document.createElement("div");
        meter.className = "meter";
        const bar = document.createElement("i");
        bar.style.width = (100 * row[key] / row.human) + "%";
        meter.append(bar);
        item.append(count, name, meter);
        el("doc-actions").append(item);
      }
    }
    el("doc-caption").textContent = row.human
      ? "사람 추정 조회에서 행동별로 한 번씩 셉니다. 한 조회에 여러 행동이 포함될 수 있습니다." +
        (row.targets?.length ? " 이동 대상은 대상별로 조회당 한 번씩 셉니다." : "")
      : "이 경로에서 사람으로 추정할 수 있는 입력 기록이 없습니다.";
  }

  function render() {
    const query = el("doc-query").value.trim().toLowerCase();
    const filter = el("doc-filter").value;
    const sort = el("doc-sort").value;
    const matches = paths.filter(row => {
      const text = label(row.path) + " " + (row.title || "");
      return text.toLowerCase().includes(query) && (!filter || row[filter]);
    });
    matches.sort((a,b) => (b[sort] || 0) - (a[sort] || 0) || (b.ga || 0) - (a.ga || 0) ||
      label(a.path).localeCompare(label(b.path)));
    if (offset >= matches.length) offset = 0;
    const page = matches.slice(offset, offset + pageSize);
    if (!page.some(row => row.path === selected)) selected = page[0]?.path;
    const body = el("doc-rows");
    body.replaceChildren();
    for (const row of page) {
      const tr = body.insertRow();
      const button = document.createElement("button");
      button.className = "doc-link";
      button.textContent = row.title || label(row.path).replace(/^\/kubernetes-docs\//, "/");
      button.setAttribute("aria-pressed", String(row.path === selected));
      button.onclick = () => {
        selected = row.path;
        for (const other of body.querySelectorAll("button")) {
          other.setAttribute("aria-pressed", String(button === other));
        }
        detail(row);
      };
      tr.insertCell().append(button);
      for (const key of ["ga", "engaged", ...metrics]) {
        const cell = tr.insertCell();
        cell.className = "num";
        cell.textContent = format(row[key]);
      }
    }
    detail(page.find(row => row.path === selected));
    el("doc-prev").disabled = offset === 0;
    el("doc-next").disabled = offset + pageSize >= matches.length;
    el("doc-count").textContent = matches.length
      ? `${format(matches.length)}개 항목 중 ${offset+1}–${offset+page.length} · 항목을 선택하면 아래에 상세 통계가 표시됩니다.`
      : "표시할 항목이 없습니다.";
  }

  function update(source, data) {
    sources[source] = data;
    const merged = new Map();
    const status = [];
    for (const [key, title] of [["ga", "GA4"], ["rum", "RUM"]]) {
      if (sources[key] === undefined) status.push(title + " 조회 중…");
      if (sources[key] === null) status.push(title + " 조회 실패");
      for (const row of sources[key] || []) {
        merged.set(row.path, {...merged.get(row.path), ...row});
      }
    }
    el("doc-status").textContent = status.join(" · ");
    for (const key of metrics) {
      el("doc-" + key).textContent = format(sources.rum?.reduce((sum,row) => sum + row[key], 0));
    }
    paths = [...merged.values()];
    titles = new Map(paths.filter(row => row.title).map(row => [row.path, row.title]));
    const rows = sources.rum || [];
    const qa = rows.reduce((sum, row) => sum + (row.qa || 0), 0);
    el("doc-excluded").hidden = !qa;
    el("doc-excluded").textContent = `운영자 검증(QA) 조회 ${format(qa)}회는 사람 추정·봇 의심·판단 보류와 체류·행동 지표에 넣지 않고 RUM 조회 합계에만 포함합니다.`;
    render();
  }

  for (const id of ["doc-query", "doc-filter", "doc-sort"]) {
    el(id).oninput = () => { offset = 0; selected = undefined; render(); };
  }
  el("doc-prev").onclick = () => { offset -= pageSize; render(); };
  el("doc-next").onclick = () => { offset += pageSize; render(); };
  return {
    update,
    reset() {
      offset = 0;
      selected = undefined;
      el("doc-query").value = "";
      el("doc-filter").value = "";
      sources.ga = undefined;
      update("rum", undefined);
    },
  };
}

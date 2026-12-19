(() => {
  const host = location.hostname;
  const home = host === "www.atomai.click";
  const benchmark = host === "benchmark.aws.atomai.click";
  const kubernetes = host === "docs.atomai.click";
  const blog = host === "blog.atomai.click";
  const docs = ["docs.atomai.click", "skills.atomai.click"].includes(host);
  function inScope() {
    if (home) return ["/", "/index.html"].includes(location.pathname);
    if (host === "inferplane.github.io") return location.pathname.startsWith("/llm-benchmark/");
    return blog || docs || benchmark || host === "presentation.atomai.click";
  }

  function enabled() {
    return (
      location.origin === "https://" + host && inScope() &&
      navigator.doNotTrack !== "1" &&
      window.doNotTrack !== "1" &&
      !navigator.globalPrivacyControl &&
      !window["ga-disable-G-GWVLEW5JLL"]
    );
  }

  if (!enabled() || !crypto.randomUUID || !window.fetch || window.__atomRum || window.top !== window) return;
  window.__atomRum = true;
  let view_id = crypto.randomUUID();

  // Blog-only campaign values. Anything outside these lists, and the URL itself, is never sent.
  const campaign = {
    utm_source: ["youtube"],
    utm_medium: ["video", "shorts"],
    utm_campaign: ["curious_aurora", "curious_llm", "curious_s3"],
  };
  const videos = ["iqz_XZL9Qv8", "Rdt55Q13cl4", "S-9aSyWGRqg", "F8EOwz0s9sI"];
  // ?atom_qa=1 marks this tab as verification traffic; ?atom_qa=0 clears it.
  let qa = false;
  if (blog) {
    try {
      const flag = new URLSearchParams(location.search).get("atom_qa");
      if (flag === "1") sessionStorage.setItem("atom_qa", "1");
      if (flag === "0") sessionStorage.removeItem("atom_qa");
      qa = sessionStorage.getItem("atom_qa") === "1";
    } catch {}
  }

  function send(event, fields = {}) {
    if (!enabled()) return;
    fetch("https://stats-api.atomai.click/api/rum", {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ event, view_id, ...fields }),
    }).catch(() => {});
  }

  function source() {
    if (!document.referrer) return "direct";
    const referrer = new URL(document.referrer);
    const host = referrer.hostname;
    if (host === "www.atomai.click") return "portal";
    if (host === location.hostname || /(^|\.)atomai\.click$/.test(host)) return "internal";
    if (/(^|\.)github\.com$/.test(host)) return "github";
    if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host)) return "linkedin";
    if (/(^|\.)(google\.(com|co\.kr|[a-z]{2})|bing\.com|naver\.com|daum\.net|duckduckgo\.com|yahoo\.com)$/.test(host))
      return "search";
    return "other";
  }

  const actions = new Set();
  function pageView(source) {
    actions.clear();
    const fields = {};
    if (kubernetes || blog) {
      // Only public document slugs. Exclude query, fragment and encoded input.
      const path = blog ? location.pathname.replace(/index\.html$/, "") : location.pathname;
      const valid = blog ? /^\/(?:[a-z0-9-]+\/)?$/ : /^\/kubernetes-docs\/(?:[a-zA-Z0-9_-]+\/)*(?:[a-zA-Z0-9_-]+(?:\.html)?)?$/;
      if (path.length <= 256 && valid.test(path)) {
        fields.path = path;
      }
      fields.automated = navigator.webdriver === true;
    }
    if (blog) {
      if (qa) fields.qa = true;
      const params = new URLSearchParams(location.search);
      for (const [key, allowed] of Object.entries(campaign)) {
        if (allowed.includes(params.get(key))) fields[key] = params.get(key);
      }
    }
    send("page_view", {
      ...fields,
      source,
      device: matchMedia("(max-width: 768px)").matches ? "mobile" : "desktop",
    });
  }
  pageView(source());

  if (kubernetes || blog) {
    // At most one signal per action type (and destination) per view, including long documents.
    function record(event, action, target) {
      const key = target ? action + " " + target : action;
      if (!event.isTrusted || document.hidden || actions.has(key) || actions.size >= 30) return;
      actions.add(key);
      send("action", target ? { action, target } : { action });
    }
    const article = url => url.pathname.replace(/index\.html$/, "");
    function videoId(link) {
      if (link.hostname === "youtu.be") return link.pathname.slice(1).replace(/\/$/, "");
      if (!/^(www\.|m\.)?youtube\.com$/.test(link.hostname)) return;
      if (link.pathname === "/watch") return new URLSearchParams(link.search).get("v");
      return /^\/shorts\/([^/]+)\/?$/.exec(link.pathname)?.[1];
    }
    // Same-page section jumps, other articles and Curious Lab videos; everything else keeps its old class.
    function blogLink(link) {
      if (link.origin !== location.origin) {
        const video = videoId(link);
        return videos.includes(video) ? ["youtube", video] : undefined;
      }
      const path = article(link);
      if (path === article(location)) return link.hash && !link.matches(".skip-link") ? ["toc"] : undefined;
      if (/^\/(?!tags\/)[a-z0-9-]+\/$/.test(path)) return ["article_link", path];
    }
    function click(event) {
      if (event.type === "auxclick" && event.button !== 1) return;
      const target = event.target;
      const link = target.closest("a[href]");
      const kind = blog && link && blogLink(link);
      if (target.closest(".DocSearch-Button, .VPNavBarSearch")) record(event, "search");
      else if (target.closest("button.copy")) record(event, "code_copy");
      else if (kind) record(event, ...kind);
      else if (link) record(event, link.origin === location.origin ? "internal_link" : "outbound");
      else if (target.closest("button, [role=button]")) record(event, "button");
    }
    document.addEventListener("click", click, true);
    document.addEventListener("auxclick", click, true);
    document.addEventListener("copy", event => record(event, "copy"), true);
    document.addEventListener("keydown", event => {
      if (kubernetes && event.key === "k" && (event.ctrlKey || event.metaKey)) record(event, "search");
      else if (["PageUp", "PageDown", "ArrowDown", "ArrowUp", " "].includes(event.key)) record(event, "scroll_input");
    }, true);
    for (const name of ["wheel", "touchmove"]) {
      document.addEventListener(name, event => record(event, "scroll_input"), {capture: true, passive: true});
    }
  }

  // Count failures without collecting exception text, resource URLs or stacks.
  let errors = 0;
  function reportError() {
    if (errors++ < 5) send("error");
  }
  window.addEventListener("error", reportError, true);
  window.addEventListener("unhandledrejection", reportError);

  const validSlug = /^[a-z0-9-]{1,64}$/;
  function trackClick(event) {
    if (event.type === "auxclick" && event.button !== 1) return;
    const link = event.target.closest("a[href]");
    if (!link) return;

    let destination = "site";
    if (link.hostname === "github.com") destination = "github";
    if (/(^|\.)linkedin\.com$/.test(link.hostname)) destination = "linkedin";
    if (link.protocol === "mailto:") destination = "email";

    const project = link.closest("[data-project]")?.dataset.project;
    if (project && validSlug.test(project)) {
      send("project_click", { project, destination });
    } else if (destination !== "site") {
      send("contact_click", { destination });
    }
  }
  if (home) {
    document.addEventListener("click", trackClick, true);
    document.addEventListener("auxclick", trackClick, true);
  }

  let impressions;
  const seen = new Set();
  if (home && window.IntersectionObserver) {
    impressions = new IntersectionObserver((entries) => {
      if (document.hidden) return;
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.1) continue;
        const project = entry.target.dataset.project;
        if (validSlug.test(project) && !seen.has(project)) {
          seen.add(project);
          send("project_view", { project });
        }
        impressions.unobserve(entry.target);
      }
    }, { threshold: 0.1 });
  }

  let lcp;
  let paints;
  if (window.PerformanceObserver?.supportedEntryTypes?.includes("largest-contentful-paint")) {
    paints = new PerformanceObserver((list) => {
      lcp = list.getEntries().at(-1).startTime;
    });
    paints.observe({ type: "largest-contentful-paint", buffered: true });
  }

  let reported = false;
  function reportPerformance() {
    if (reported) return;
    const navigation = performance.getEntriesByType("navigation")[0];
    if (!navigation?.loadEventEnd) return;
    reported = true;
    paints?.disconnect();
    send("performance", {
      load_ms: Math.round(navigation.loadEventEnd),
      lcp_ms: lcp === undefined ? undefined : Math.round(lcp),
    });
  }
  window.addEventListener("load", () => setTimeout(reportPerformance, 2000));

  // Each visible interval contributes only its own time, including BFCache returns.
  let visibleSince;
  let depth = 0;
  function updateDepth() {
    if (visibleSince === undefined) return;
    const percent = (scrollY + innerHeight) / document.documentElement.scrollHeight;
    depth = Math.max(depth, Math.min(100, Math.round(percent * 100)));
  }
  function resume() {
    if (document.hidden || visibleSince !== undefined) return;
    visibleSince = performance.now();
    updateDepth();
    if (!home) return;
    for (const card of document.querySelectorAll('article[data-project], a[data-project="tech-blog"]')) {
      if (!seen.has(card.dataset.project)) impressions?.observe(card);
    }
  }
  function pause() {
    if (visibleSince === undefined) return;
    updateDepth();
    const active_ms = Math.round(performance.now() - visibleSince);
    visibleSince = undefined;
    impressions?.disconnect();
    reportPerformance();
    send("engagement", { active_ms, depth });
  }
  window.addEventListener("scroll", updateDepth, { passive: true });
  window.addEventListener("resize", updateDepth);
  window.addEventListener("pageshow", resume);
  window.addEventListener("pagehide", pause);
  document.addEventListener("visibilitychange", () => document.hidden ? pause() : resume());
  resume();

  // New view per route for single-page navigation.
  if (docs || benchmark) {
    const route = () => benchmark ? location.hash || "#overview" : location.pathname;
    let previous = route();
    function navigate() {
      if (benchmark && !/^#(overview|sysbench|geekbench|passmark|stress-ng|iperf3|redis|valkey|nginx|web(\/[a-z0-9-]+)?|elasticsearch|clickhouse|postgres|mysql|kafka)$/.test(route())) return;
      if (previous === route()) return;
      previous = route();
      pause();
      reported = true;
      paints?.disconnect();
      view_id = crypto.randomUUID();
      depth = 0;
      errors = 0;
      pageView("internal");
      requestAnimationFrame(resume);
    }
    if (benchmark) {
      window.addEventListener("hashchange", navigate);
    } else {
      for (const method of ["pushState", "replaceState"]) {
        const original = history[method];
        history[method] = function (...args) {
          const result = original.apply(this, args);
          queueMicrotask(navigate);
          return result;
        };
      }
      window.addEventListener("popstate", navigate);
    }
  }
})();

(() => {
  const nav = document.querySelector("header nav");
  const home = nav?.querySelector('a[href="./"]');
  if (!nav || !home || nav.querySelector('a[href="blog.html"]')) return;

  const file = location.pathname.split("/").pop() || "index.html";
  const blogPages = new Set([
    "blog.html", "blog-weldability.html", "blog-high-strength-steel.html",
    "blog-qualification.html", "blog-testing-inspection.html",
    "heat-input.html", "welding-parameters-bead-shape.html", "carbon-equivalent-preheat.html",
    "t8-5-cooling-time.html", "hydrogen-cracking.html", "s960-welding.html",
    "q690qe-grade.html", "yield-ratio-structural-steel.html", "transverse-bend-test.html",
    "z-quality-lamellar-tearing.html", "strength-matching.html", "wps-pqr.html",
    "high-strength-welding-processes.html", "welding-consumable-classifications.html",
    "wps-essential-variables.html", "ctod-eca.html", "weld-hardness.html",
    "ndt-acceptance.html", "hong-kong-weld-inspection.html",
    "lifecycle-article.html"
  ]);

  home.textContent = "Home";
  if (file === "index.html") home.setAttribute("aria-current", "page");
  else home.removeAttribute("aria-current");

  const blog = document.createElement("a");
  blog.href = "blog.html";
  blog.textContent = "Blog";
  if (blogPages.has(file)) blog.setAttribute("aria-current", "page");
  home.insertAdjacentElement("afterend", blog);

  const main = document.querySelector("main");
  const current = new URL(location.href);
  const fullBlogList = file === "blog.html" && current.searchParams.get("view") === "all";
  if (!main || file === "index.html" || fullBlogList) return;

  const pageKey = url => [
    url.pathname.replace(/\/index\.html$/, "/"),
    url.searchParams.get("view"),
    url.searchParams.get("topic")
  ].join("|");
  const previous = document.referrer ? new URL(document.referrer) : null;
  const fromAnotherPage = previous &&
    (previous.protocol === "https:" || previous.protocol === "http:") &&
    previous.origin === current.origin &&
    pageKey(previous) !== pageKey(current);

  let parentPath = "./";
  let parentLabel = ["Back to home", "返回首页"];
  if (file === "knowledge-base.html") {
    parentPath = "toolkit.html";
    parentLabel = ["Back to Toolkit", "返回工具箱"];
  } else if (blogPages.has(file) && file !== "blog.html") {
    parentPath = main.querySelector(".back[href]")?.getAttribute("href") || "blog.html";
    parentLabel = ["Back to Blog", "返回博客"];
  }

  const parent = new URL(parentPath, current);
  const destination = new URL(fromAnotherPage ? previous : parent);
  const labels = fromAnotherPage && pageKey(destination) !== pageKey(parent)
    ? ["Back to previous page", "返回上一页"]
    : parentLabel;
  const row = document.createElement("div");
  row.className = main.classList.contains("wrap") ? "page-return" : "wrap page-return";
  row.setAttribute("data-i18n-ignore", "");

  const back = document.createElement("a");
  back.className = "home-action page-return-link";
  const updateBackLink = () => {
    const chinese = document.documentElement.lang.startsWith("zh");
    back.textContent = "← " + labels[chinese ? 1 : 0];
    if (!fromAnotherPage || !previous.searchParams.has("lang")) {
      destination.searchParams.set("lang", chinese ? "zh" : "en");
    }
    back.href = destination.href;
  };
  updateBackLink();
  row.append(back);
  main.prepend(row);
  new MutationObserver(updateBackLink).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"]
  });

  if (fromAnotherPage) {
    let movedWithinPage = false;
    window.addEventListener("hashchange", () => { movedWithinPage = true; }, { once: true });
    back.addEventListener("click", event => {
      if (movedWithinPage || history.length <= 1 || event.defaultPrevented ||
          event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.back();
    });
  }
})();

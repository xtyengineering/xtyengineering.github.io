(() => {
  const showAll = new URLSearchParams(location.search).get("view") === "all";
  document.documentElement.classList.add(showAll ? "blog-list-view" : "blog-preview-view");

  if (showAll) {
    const scrollToStage = () => {
      const stage = /^#(stage-0[1-7])-(en|zh)$/.exec(location.hash)?.[1];
      if (!stage) return;
      const id = `${stage}-${document.documentElement.lang.startsWith("zh") ? "zh" : "en"}`;
      if (location.hash !== `#${id}`) history.replaceState(history.state, "", `#${id}`);
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
    };
    requestAnimationFrame(scrollToStage);
    document.addEventListener("click", event => {
      if (event.target.closest(".lang-switch [data-lang]")) scrollToStage();
    });
    return;
  }

  for (const stage of document.querySelectorAll(".lifecycle-stage")) {
    const grid = stage.querySelector(".question-grid");
    if (grid.querySelectorAll(".question-card").length <= 3) continue;
    const zh = stage.id.endsWith("-zh");
    const more = document.createElement("a");
    more.className = "home-action blog-more";
    more.href = `blog.html?view=all&lang=${zh ? "zh" : "en"}#${stage.id}`;
    more.textContent = zh ? "阅读更多 →" : "Read more →";
    more.setAttribute("aria-label", `${zh ? "阅读更多：" : "Read more: "}${stage.querySelector("h2").textContent}`);
    grid.append(more);
  }
})();

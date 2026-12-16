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
})();

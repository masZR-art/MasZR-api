"use strict";
const one = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const paths = {
  menu: "M3 6h18M3 12h18M3 18h18",
  external: "M6 18 18 6M7 6h11v11",
  arrow: "M3 12h17m-7-7 7 7-7 7",
  back: "M21 12H4m7-7-7 7 7 7",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M20 4l-1.5 1.5M4 20l1.5-1.5M20 20l-1.5-1.5",
  moon: "M21 14A9.5 9.5 0 0 1 10 3 9.5 9.5 0 1 0 21 14Z",
  rocket:
    "M8 11C11 5 16 3 21 3c0 5-2 10-8 13Zm0 0H3l3-4 6-1M13 16v5l4-3 1-6M8 16q-4-1-5 5 6-1 5-5Zm9-8a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z",
  key: "M10 11a6 6 0 1 1 4 4L8 21H3v-5l7-5Zm7-4h.1",
  layers: "m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  desktop: "M2 5q0-2 2-2h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2ZM12 17v4M7 21h10",
  box: "m12 2 9 5v10l-9 5-9-5V7Zm0 20V12L3 7m9 5 9-5M8 5l9 5",
  chat: "M5 3h14q2 0 2 2v11q0 2-2 2H9l-6 4V5q0-2 2-2ZM8 9h8M8 13h5",
  wave: "M2 12h4l3-9 5 18 3-9h5",
  chart: "M3 3v18h18M8 16v-5m5 5V5m5 11V8",
  photo:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm-2 14 6-6 6 6 3-3 3 3M16 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3l-1 1v1m0 3h.1",
  home: "M2 11 12 2l10 9m-18-1v11h6v-7h4v7h6V10",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1",
  close: "M5 5l14 14M19 5 5 19",
  copy: "M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM3 16V5q0-2 2-2h10",
  check: "m4 12 5 5 11-11",
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
}
all("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
const themeButton = one("#theme");
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.innerHTML = icon(theme === "dark" ? "sun" : "moon");
}
let preference;
try {
  preference = localStorage.getItem("docs-theme");
} catch {}
setTheme(preference === "light" ? "light" : "dark");
themeButton.onclick = () => {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  try {
    localStorage.setItem("docs-theme", document.documentElement.dataset.theme);
  } catch {}
};

const groups = {
  free: ["deepseek-v4.1-flash", "hy4.1-flash", "hy4flash-free", "kimi-k3.2-flash"],
  default: ["glm-5.3-flash", "minimax-m3.1-flash", "minimax-m4", "step-5"],
  premium: ["glm-5.4", "kimi-k3.1-pro", "qwen4-max"],
};
for (const [group, models] of Object.entries(groups)) {
  const list = document.createElement("dl");
  list.innerHTML =
    "<dt>" +
    group +
    "</dt><dd>" +
    models
      .map(
        (name) =>
          "<div><code>" +
          name +
          '</code><button aria-label="复制 ' +
          name +
          '" data-copy="' +
          name +
          '"></button></div>',
      )
      .join("") +
    "</dd>";
  one("#catalog").append(list);
}
all("[data-copy]").forEach((button) => {
  button.innerHTML = icon("copy");
});
let toastTimer;
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy]");
  if (!button) return;
  const toast = one("#toast");
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    toast.textContent = "已复制到剪贴板";
    button.innerHTML = icon("check");
    setTimeout(() => {
      button.innerHTML = icon("copy");
    }, 1600);
  } catch {
    toast.textContent = "无法访问剪贴板，请选中文本复制";
  }
  clearTimeout(toastTimer);
  toast.classList.add("visible");
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 1900);
});

const api = "https://ai.maszr.space/v1";
const endpoint = api + "/chat/completions";
const question = "请用一句话解释什么是 API。";
const model = "deepseek-v4.1-flash";
const body = { model, messages: [{ role: "user", content: question }] };
const auth = "Authorization: Bearer $MASZR_API_KEY";
const newline = " " + String.fromCharCode(92) + "\n  ";
function curl(payload) {
  return [
    "curl -sS " + (payload.stream ? "-N " : "") + endpoint,
    '-H "' + auth + '"',
    '-H "Content-Type: application/json"',
    "-d '" + JSON.stringify(payload, null, 2) + "'",
  ].join(newline);
}
const py = `import json, os, urllib.request

body = {
    "model": "${model}",
    "messages": [{"role": "user", "content": "${question}"}]
}
req = urllib.request.Request(
    "${endpoint}",
    data=json.dumps(body).encode(),
    headers={
        "Authorization": "Bearer " + os.environ["MASZR_API_KEY"],
        "Content-Type": "application/json",
    },
)
with urllib.request.urlopen(req, timeout=90) as response:
    print(json.load(response)["choices"][0]["message"]["content"])`;
const examples = {
  codexInstall: {
    Windows: "npm.cmd install -g @openai/codex\ncodex.cmd --version",
    "macOS / Linux": "npm install -g @openai/codex\ncodex --version",
  },
  codexConfig: {
    "TOML": "model_provider = \"maszr\"\nmodel = \"deepseek-v4.1-flash\"\nweb_search = \"disabled\"\n\n[model_providers.maszr]\nname = \"MasZR AI\"\nbase_url = \"https://ai.maszr.space/v1\"\nmodel_catalog_url = \"https://ai.maszr.space/v1/models?format=codex\"\nwire_api = \"responses\"\nenv_key = \"MASZR_API_KEY\"\nsupports_websockets = false\n"
  },
  codexRun: {
    "Windows": "codex.cmd --profile maszr",
    "macOS / Linux": "codex --profile maszr"
  },
  desktopKey: {
    "Windows": "$maszrSecret = Read-Host \"MasZR API Key\" -AsSecureString\n[Environment]::SetEnvironmentVariable(\"MASZR_API_KEY\", [Net.NetworkCredential]::new(\"\", $maszrSecret).Password, \"User\")\nRemove-Variable maszrSecret",
    "macOS": "read -rs \"maszrKey?MasZR API Key: \"\necho\nlaunchctl setenv MASZR_API_KEY \"$maszrKey\"\nunset maszrKey"
  },
  desktopCatalog: {
    "TOML": "model_catalog_url = \"https://ai.maszr.space/v1/models?format=codex\"\nsupports_websockets = false"
  },
  claudeInstall: {
    Windows: "winget install Anthropic.ClaudeCode",
    "macOS / Linux": "curl -fsSL https://claude.ai/install.sh | bash",
  },
  claudeConfig: {
    "JSON": "{\n  \"env\": {\n    \"ANTHROPIC_BASE_URL\": \"https://ai.maszr.space\",\n    \"CLAUDE_CODE_MAX_CONTEXT_TOKENS\": \"65536\",\n    \"ANTHROPIC_MODEL\": \"deepseek-v4.1-flash\",\n    \"ANTHROPIC_DEFAULT_HAIKU_MODEL\": \"deepseek-v4.1-flash\",\n    \"ANTHROPIC_DEFAULT_SONNET_MODEL\": \"deepseek-v4.1-flash\",\n    \"ANTHROPIC_DEFAULT_OPUS_MODEL\": \"deepseek-v4.1-flash\"\n  }\n}\n"
  },
  claudeRun: {
    "Windows": "$env:ANTHROPIC_API_KEY = $env:MASZR_API_KEY\nclaude --bare --settings \"$HOME\\MasZR-Claude\\settings.json\"",
    "macOS / Linux": "ANTHROPIC_API_KEY=\"$MASZR_API_KEY\" claude --bare --settings \"$HOME/MasZR-Claude/settings.json\""
  },
  quick: {
    cURL: curl(body),
    PowerShell: `$headers = @{Authorization = "Bearer $env:MASZR_API_KEY"}
$body = @{
    model = "${model}"
    messages = @(@{role = "user"; content = "${question}"})
} | ConvertTo-Json -Depth 5
$params = @{
    Uri = "${endpoint}"
    Method = "POST"
    Headers = $headers
    ContentType = "application/json; charset=utf-8"
    Body = [Text.Encoding]::UTF8.GetBytes($body)
}
$result = Invoke-RestMethod @params
$result.choices[0].message.content`,
    Python: py,
    "Node.js (ESM)": `const response = await fetch("${endpoint}", {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + process.env.MASZR_API_KEY,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(${JSON.stringify(body, null, 2).replaceAll("\n", "\n  ")})
})
if (!response.ok) throw new Error("HTTP " + response.status)
const result = await response.json()
console.log(result.choices[0].message.content)`,
  },
  env: {
    Bash: 'read -rs -p "API Key: " MASZR_API_KEY\necho\nexport MASZR_API_KEY',
    Zsh: 'read -rs "MASZR_API_KEY?API Key: "\necho\nexport MASZR_API_KEY',
    PowerShell: `$secret = Read-Host "API Key" -AsSecureString
$env:MASZR_API_KEY = [Net.NetworkCredential]::new("", $secret).Password
Remove-Variable secret`,
  },
  answer: {
    JSON: JSON.stringify(
      {
        choices: [
          { message: { role: "assistant", content: "API 是让不同程序按约定交换信息的接口。" } },
        ],
      },
      null,
      2,
    ),
  },
  url: { URL: endpoint },
  list: {
    cURL: "curl -sS " + api + "/models" + newline + '-H "' + auth + '"',
    PowerShell: `$headers = @{Authorization = "Bearer $env:MASZR_API_KEY"}
(Invoke-RestMethod "${api}/models" -Headers $headers).data.id`,
  },
  modelResult: {
    JSON: JSON.stringify({ object: "list", data: [{ id: model, object: "model" }] }, null, 2),
  },
  chat: {
    cURL: curl({
      model,
      messages: [
        ...body.messages,
        { role: "assistant", content: "API 是让不同程序按约定交换信息的接口。" },
        { role: "user", content: "再举一个生活中的例子。" },
      ],
    }),
  },
  stream: { cURL: curl({ ...body, stream: true }) },
  sse: {
    SSE: 'data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: {"choices":[{"delta":{"content":"！"}}]}\n\ndata: [DONE]',
  },
};
function highlight(pre, code) {
  pre.replaceChildren();
  for (const token of code.split(
    /("[^"\n]*?"|'[^'\n]*'|\b(?:curl|import|const|await|true|false|export|with|as|print|if|throw|new)\b)/g,
  )) {
    if (/^["']/.test(token) || /^[a-z]+$/.test(token)) {
      const span = document.createElement("span");
      span.className = /^["']/.test(token) ? "string" : "keyword";
      span.textContent = token;
      pre.append(span);
    } else pre.append(token);
  }
}
for (const container of all(".sample")) {
  const example = examples[container.dataset.example];
  container.innerHTML =
    '<div class="tabs"><button aria-label="复制代码" data-copy="">' +
    icon("copy") +
    '</button></div><pre tabindex="0"></pre>';
  const tabs = one(".tabs", container);
  const copy = one("button", tabs);
  for (const [label, code] of Object.entries(example)) {
    const tab = document.createElement("button");
    tab.textContent = label;
    tab.onclick = () => {
      for (const node of all("button:not([data-copy])", tabs))
        node.setAttribute("aria-pressed", node === tab);
      highlight(one("pre", container), code);
      copy.dataset.copy = code;
    };
    tabs.insertBefore(tab, copy);
  }
  tabs.firstChild.click();
}
for (const box of all(".installer")) {
  for (const row of all(".package", box)) {
    const files = all('a[href*="/releases/download/"]', row).map((a) =>
      new URL(a.href).pathname.split("/").pop(),
    );
    if (files.length) {
      const hint = document.createElement("small");
      hint.textContent = "安装包文件名　" + files.join("　/　");
      row.append(hint);
    }
  }
  const switches = all(".systems button", box);
  const packages = all(".package", box);
  switches.forEach((button, i) => {
    button.onclick = () => {
      switches.forEach((other, j) => other.setAttribute("aria-pressed", String(i === j)));
      packages.forEach((row, j) => (row.hidden = i !== j));
    };
  });
  const system = navigator.platform;
  if (/mac/i.test(system)) switches[1].click();
  else if (/linux/i.test(system) && !/android/i.test(navigator.userAgent)) switches[2].click();
}

const menu = one("#menu");
const shade = one("#shade");
function openMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  one("#chapters").classList.toggle("open", open);
  shade.hidden = !open;
}
menu.onclick = () => openMenu(shade.hidden);
window.matchMedia("(max-width: 830px)").addEventListener("change", () => openMenu(false));
shade.onclick = () => openMenu(false);
one("#chapters").onclick = () => openMenu(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") openMenu(false);
});
const links = all("#chapters nav a");
const pages = links.map((link) => {
  const article = one(link.hash);
  const headings = all("h2", article);
  headings.forEach((h, i) => {
    if (!h.id) h.id = article.id + "-" + (i + 1);
  });
  let before = link.previousElementSibling;
  while (before.tagName !== "H3") before = before.previousElementSibling;
  return { article, link, headings, group: before.textContent };
});
let current;
function updateOutline() {
  const active =
    current.headings.filter((h) => h.getBoundingClientRect().top < 140).at(-1) ||
    current.headings[0];
  all("#outline a").forEach((link, i) =>
    link.classList.toggle("active", current.headings[i] === active),
  );
}
function route() {
  const [key, part] = location.hash.slice(1).split("/");
  const aliases = {
    cc: "ccswitch",
    "cc-switch": "ccswitch",
    toolcopit: "cockpit",
    "cockpit-tools": "cockpit",
    "claude-code": "claude",
    "cherry-studio": "cherry",
  };
  current = pages.find((page) => page.article.id === (aliases[key] || key)) || pages[0];
  for (const page of pages) {
    page.article.hidden = page !== current;
    if (page === current) page.link.setAttribute("aria-current", "page");
    else page.link.removeAttribute("aria-current");
  }
  const { article, link, headings, group } = current;
  document.title = link.textContent + " · MasZR AI 开发文档";
  one(".crumb").textContent = group + "   /   " + link.textContent;
  all("header nav a").forEach((a) =>
    a.classList.toggle("active", a.textContent === (group === "API 参考" ? group : "使用指南")),
  );
  const outline = one("#outline nav");
  outline.replaceChildren();
  for (const h of headings) {
    const a = document.createElement("a");
    a.href = "#" + article.id + "/" + h.id;
    a.textContent = h.textContent;
    outline.append(a);
  }
  const paging = one("#paging");
  paging.replaceChildren();
  const index = pages.indexOf(current);
  for (const diff of [-1, 1]) {
    const other = pages[index + diff];
    if (!other) continue;
    const a = document.createElement("a");
    a.href = other.link.hash;
    a.innerHTML =
      diff < 0 ? icon("back") + other.link.textContent : other.link.textContent + icon("arrow");
    if (diff > 0) a.className = "next";
    paging.append(a);
  }
  if (window.innerWidth > 830) {
    const sidebar = one("#chapters");
    const pos = link.getBoundingClientRect();
    if (pos.top < 85 || pos.bottom > innerHeight - 30)
      sidebar.scrollTop += pos.top - innerHeight / 2;
  }
  one("main").focus({ preventScroll: true });
  const target = headings.find((h) => h.id === part);
  if (target) target.scrollIntoView();
  else window.scrollTo(0, 0);
  updateOutline();
}
one(".skip").onclick = (event) => {
  event.preventDefault();
  one("main").focus();
};
window.addEventListener("hashchange", route);
window.addEventListener("scroll", updateOutline, { passive: true });
route();

const dialog = one("dialog");
const input = one("input", dialog);
const results = one("#results");
function search() {
  const normalize = (value) =>
    value.toLowerCase().replace(/[-\s]/g, "").replaceAll("toolcopit", "cockpittools");
  const q = normalize(input.value.trim());
  results.replaceChildren();
  const priority = ({ link, article }) => {
    if (!q) return 0;
    if (normalize(link.textContent).includes(q)) return 2;
    return Number(all("a[download]", article).some((a) => normalize(a.download).includes(q)));
  };
  const ranked = [...pages].sort((a, b) => priority(b) - priority(a));
  for (const { article, link, headings, group } of ranked) {
    if (!normalize(article.textContent).includes(q) && !normalize(link.textContent).includes(q))
      continue;
    const h =
      q &&
      !normalize(link.textContent).includes(q) &&
      headings.find((h) => {
        for (let el = h; el && (el === h || el.tagName !== "H2"); el = el.nextElementSibling) {
          if (normalize(el.textContent).includes(q)) return true;
        }
        return false;
      });
    const match = document.createElement("a");
    match.href = link.hash + (h ? "/" + h.id : "");
    match.textContent = group + "  /  " + link.textContent + (h ? "  /  " + h.textContent : "");
    match.onclick = () => {
      dialog.close();
      if (location.hash === match.hash) route();
    };
    results.append(match);
  }
  if (!results.children.length) results.textContent = "没有匹配的内容，试试“分组”或“401”。";
}
function showSearch() {
  openMenu(false);
  input.value = "";
  search();
  dialog.showModal();
  input.focus();
}
one("#search").onclick = showSearch;
one(".query button").onclick = () => dialog.close();
input.oninput = search;
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    showSearch();
  }
});
dialog.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    e.preventDefault();
    dialog.close();
    return;
  }
  if (e.key === "Enter" && document.activeElement === input) results.firstElementChild?.click();
  if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  const choices = [input, ...all("a", results)];
  choices[
    (choices.indexOf(document.activeElement) + (e.key === "ArrowUp" ? -1 : 1) + choices.length) %
      choices.length
  ].focus();
};

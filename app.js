const STORAGE_KEY = "vitafold-prototype-v1";

const defaultState = {
  profile: {
    name: "林知夏",
    role: "产品经理 / B2B SaaS",
    email: "lin.zhixia@email.com",
    phone: "+86 138 0000 2468",
    location: "上海 · 可远程"
  },
  theme: "forest",
  template: "standard",
  sections: [
    {
      id: "summary",
      title: "个人简介",
      kind: "text",
      priority: "high",
      visible: true,
      content: "7 年企业软件产品经验，专注复杂工作流与数据产品。擅长从客户研究、产品策略到落地增长的完整闭环，曾服务 2,000+ 家中大型企业。"
    },
    {
      id: "experience",
      title: "工作经历",
      kind: "entries",
      priority: "high",
      visible: true,
      entries: [
        {
          role: "高级产品经理 · 云杉协作",
          meta: "2022.06 — 至今 · 上海",
          subtitle: "企业协作与流程平台 · 120 人团队",
          bullets: [
            "主导审批与知识协作产品线，重构 4 个高频流程；关键任务完成率提升 28%。",
            "基于 36 次客户访谈建立需求分层机制，推动 3 项企业版能力落地，续费率提升 9 个百分点。"
          ]
        },
        {
          role: "产品经理 · 轻舟科技",
          meta: "2019.07 — 2022.05 · 杭州",
          subtitle: "面向中小团队的项目管理 SaaS",
          bullets: [
            "负责从 0 到 1 的项目复盘与报表模块，首年覆盖 800+ 付费团队。",
            "与设计、研发建立双周验证节奏，将需求交付周期缩短 24%。"
          ]
        }
      ]
    },
    {
      id: "projects",
      title: "项目经历",
      kind: "entries",
      priority: "normal",
      visible: true,
      entries: [
        {
          role: "智能工作流搭建器",
          meta: "2024.02 — 2024.09",
          subtitle: "产品负责人 · 云杉协作",
          bullets: [
            "将 12 类常用审批场景抽象为可配置节点，客户自助搭建比例达到 63%。"
          ]
        }
      ]
    },
    {
      id: "education",
      title: "教育经历",
      kind: "entries",
      priority: "normal",
      visible: true,
      entries: [
        {
          role: "浙江大学 · 工业设计",
          meta: "2015 — 2019",
          subtitle: "工学学士"
        }
      ]
    },
    {
      id: "skills",
      title: "技能",
      kind: "skills",
      priority: "normal",
      visible: true,
      items: ["产品策略", "用户研究", "B 端 SaaS", "SQL", "数据分析", "Figma", "敏捷协作"]
    },
    {
      id: "certificates",
      title: "证书与奖项",
      kind: "text",
      priority: "low",
      visible: true,
      content: "PMP 项目管理专业人士认证 · 2021\n云杉协作年度客户价值奖 · 2023"
    }
  ]
};

const moduleList = document.querySelector("#module-list");
const resumeContent = document.querySelector("#resume-content");
const resumeSheet = document.querySelector("#resume-sheet");
const fitSummary = document.querySelector("#fit-summary");
const fitTitle = document.querySelector("#fit-title");
const fitDescription = document.querySelector("#fit-description");
const fitMeter = document.querySelector("#fit-meter-fill");
const pageStatus = document.querySelector("#page-status");
const exportButton = document.querySelector("#export-button");
const saveStatus = document.querySelector("#save-status");
const templateDescription = document.querySelector("#template-description");

let state = readSavedState();
let saveTimer;
let draggedSectionId = null;

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(defaultState));
}

function readSavedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.sections) || !saved.profile) return cloneDefaultState();
    return {
      ...cloneDefaultState(),
      ...saved,
      profile: { ...defaultState.profile, ...saved.profile },
      sections: saved.sections
    };
  } catch {
    return cloneDefaultState();
  }
}

function findSection(id) {
  return state.sections.find((section) => section.id === id);
}

function editable(node, attributes = {}) {
  node.contentEditable = "true";
  node.spellcheck = false;
  Object.entries(attributes).forEach(([key, value]) => {
    node.dataset[key] = String(value);
  });
  return node;
}

function makeButton(label, title, className, onClick, disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function renderModuleControls() {
  moduleList.replaceChildren();
  document.querySelector("#module-count").textContent = String(state.sections.filter((section) => section.visible).length);

  state.sections.forEach((section, index) => {
    const row = document.createElement("li");
    row.className = `module-row${section.visible ? "" : " is-hidden"}`;
    row.dataset.sectionId = section.id;
    row.draggable = true;

    const handle = document.createElement("span");
    handle.className = "drag-handle";
    handle.textContent = "⠿";
    handle.title = "拖动调整模块顺序";
    handle.setAttribute("aria-hidden", "true");
    row.append(handle);

    const copy = document.createElement("div");
    copy.className = "module-copy";
    const title = document.createElement("div");
    title.className = "module-title";
    title.textContent = section.title;
    const meta = document.createElement("div");
    meta.className = "module-meta";
    const priority = document.createElement("label");
    priority.textContent = "优先级";
    priority.htmlFor = `priority-${section.id}`;
    const select = document.createElement("select");
    select.className = "priority-select";
    select.id = `priority-${section.id}`;
    select.setAttribute("aria-label", `${section.title}优先级`);
    [["high", "高"], ["normal", "中"], ["low", "低"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = section.priority === value;
      select.append(option);
    });
    select.addEventListener("change", () => {
      section.priority = select.value;
      scheduleSave();
    });
    meta.append(priority, select);
    copy.append(title, meta);
    row.append(copy);

    const actions = document.createElement("div");
    actions.className = "module-actions";
    const toggleLabel = document.createElement("label");
    toggleLabel.className = "switch";
    toggleLabel.title = section.visible ? "隐藏模块" : "显示模块";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = section.visible;
    checkbox.setAttribute("aria-label", `${section.visible ? "隐藏" : "显示"}${section.title}`);
    const track = document.createElement("span");
    track.className = "switch-track";
    toggleLabel.append(checkbox, track);
    checkbox.addEventListener("change", () => {
      section.visible = checkbox.checked;
      render();
      scheduleSave();
    });
    actions.append(toggleLabel);
    row.append(actions);

    const moveActions = document.createElement("div");
    moveActions.className = "module-actions move-actions";
    moveActions.append(
      makeButton("↑", `向上移动${section.title}`, "move-button", () => moveSection(index, -1), index === 0),
      makeButton("↓", `向下移动${section.title}`, "move-button", () => moveSection(index, 1), index === state.sections.length - 1)
    );
    row.append(moveActions);
    row.style.gridTemplateColumns = "25px minmax(0, 1fr) 30px 25px";
    moduleList.append(row);
  });
}

function createSectionHeading(section) {
  const wrapper = document.createElement("div");
  wrapper.className = "resume-section-heading";
  const heading = document.createElement("h3");
  heading.textContent = section.title;
  editable(heading, { sectionId: section.id, field: "title" });
  wrapper.append(heading);
  return wrapper;
}

function createEntry(section, entry, entryIndex) {
  const entryNode = document.createElement("div");
  entryNode.className = "resume-entry";
  const top = document.createElement("div");
  top.className = "resume-entry-top";
  const role = document.createElement("strong");
  role.className = "resume-entry-title";
  role.textContent = entry.role || "经历标题";
  editable(role, { sectionId: section.id, field: "role", entryIndex });
  const meta = document.createElement("span");
  meta.className = "resume-entry-meta";
  meta.textContent = entry.meta || "时间 · 地点";
  editable(meta, { sectionId: section.id, field: "meta", entryIndex });
  top.append(role, meta);
  entryNode.append(top);

  if (entry.subtitle) {
    const subtitle = document.createElement("p");
    subtitle.className = "resume-entry-subtitle";
    subtitle.textContent = entry.subtitle;
    editable(subtitle, { sectionId: section.id, field: "subtitle", entryIndex });
    entryNode.append(subtitle);
  }

  if (Array.isArray(entry.bullets) && entry.bullets.length) {
    const list = document.createElement("ul");
    list.className = "resume-bullets";
    entry.bullets.forEach((text, lineIndex) => {
      const item = document.createElement("li");
      item.textContent = text;
      editable(item, { sectionId: section.id, field: "bullet", entryIndex, lineIndex });
      list.append(item);
    });
    entryNode.append(list);
  }
  return entryNode;
}

function renderResumeSections() {
  resumeContent.replaceChildren();
  state.sections.filter((section) => section.visible).forEach((section) => {
    const sectionNode = document.createElement("section");
    sectionNode.className = "resume-section";
    sectionNode.dataset.sectionId = section.id;
    sectionNode.append(createSectionHeading(section));

    if (section.kind === "entries") {
      (section.entries || []).forEach((entry, index) => sectionNode.append(createEntry(section, entry, index)));
      if (!section.entries || section.entries.length === 0) {
        const empty = document.createElement("p");
        empty.className = "resume-copy";
        empty.textContent = "点击此处添加与岗位相关的内容。";
        sectionNode.append(empty);
      }
    } else if (section.kind === "skills") {
      const skills = document.createElement("div");
      skills.className = "resume-skills";
      (section.items || []).forEach((item, index) => {
        const chip = document.createElement("span");
        chip.className = "skill-chip";
        chip.textContent = item;
        editable(chip, { sectionId: section.id, field: "skill", lineIndex: index });
        skills.append(chip);
      });
      sectionNode.append(skills);
    } else {
      const copy = document.createElement("p");
      copy.className = "resume-copy";
      copy.textContent = section.content || "点击此处补充内容。";
      editable(copy, { sectionId: section.id, field: "content" });
      sectionNode.append(copy);
    }
    resumeContent.append(sectionNode);
  });
}

function updateProfileView() {
  document.querySelectorAll("[data-profile-field]").forEach((node) => {
    const field = node.dataset.profileField;
    const value = state.profile[field] || "";
    if (node.textContent !== value) node.textContent = value;
  });
}

function updateTemplateControls() {
  resumeSheet.dataset.template = state.template;
  document.querySelectorAll("[data-template-choice]").forEach((button) => {
    const selected = button.dataset.templateChoice === state.template;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  templateDescription.textContent = state.template === "ats"
    ? "简洁单栏结构，减少装饰元素，便于解析。"
    : "清晰的信息层级与留白，适合快速浏览。";
}

function updateThemeControls() {
  resumeSheet.dataset.theme = state.theme;
  document.querySelectorAll("[data-theme-choice]").forEach((button) => {
    const selected = button.dataset.themeChoice === state.theme;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function render() {
  renderModuleControls();
  renderResumeSections();
  updateProfileView();
  updateTemplateControls();
  updateThemeControls();
  measurePage();
}

function moveSection(index, offset) {
  const targetIndex = index + offset;
  if (targetIndex < 0 || targetIndex >= state.sections.length) return;
  const [section] = state.sections.splice(index, 1);
  state.sections.splice(targetIndex, 0, section);
  render();
  scheduleSave();
}

function reorderSection(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return;
  const sourceIndex = state.sections.findIndex((section) => section.id === sourceId);
  const targetIndex = state.sections.findIndex((section) => section.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return;
  const [section] = state.sections.splice(sourceIndex, 1);
  state.sections.splice(targetIndex, 0, section);
  render();
  scheduleSave();
}

function addSection() {
  const section = {
    id: `custom-${Date.now()}`,
    title: "补充信息",
    kind: "text",
    priority: "low",
    visible: true,
    content: "点击此处编辑，补充与目标岗位相关的信息。"
  };
  state.sections.push(section);
  render();
  scheduleSave();
  const heading = resumeContent.querySelector(`[data-section-id="${section.id}"] h3`);
  if (heading) heading.focus();
}

function measurePage() {
  const available = resumeContent.clientHeight;
  const ready = available > 0;
  const lastSection = resumeContent.lastElementChild;
  const contentTop = resumeContent.getBoundingClientRect().top;
  const lastBottom = lastSection ? lastSection.getBoundingClientRect().bottom : contentTop;
  const bottomMargin = lastSection ? Number.parseFloat(getComputedStyle(lastSection).marginBottom) || 0 : 0;
  const used = Math.max(0, lastBottom - contentTop + bottomMargin);
  const overflow = !ready || used > available + 2;
  const percent = ready ? Math.round((used / available) * 100) : 0;
  const status = !ready ? "checking" : overflow ? "overflow" : "ready";

  fitSummary.dataset.state = status;
  document.querySelector("#fit-icon").textContent = !ready ? "…" : overflow ? "!" : "✓";
  fitTitle.textContent = !ready ? "正在检查页面" : overflow ? "内容超出一页" : "适配一页";
  fitDescription.textContent = !ready
    ? "页面尚未完成测量，请稍后再试。"
    : overflow
      ? "请隐藏低优先级模块或精简描述。导出已暂停，避免生成第二页。"
      : `当前内容约占可用版面的 ${Math.min(percent, 100)}%，字号保持可读。`;
  fitMeter.style.width = `${Math.min(percent, 100)}%`;
  pageStatus.dataset.state = status;
  pageStatus.textContent = !ready ? "检查中" : overflow ? "需要取舍" : "一页范围内";
  exportButton.disabled = !ready || overflow;
  exportButton.title = !ready
    ? "页面尚未完成测量"
    : overflow
      ? "内容超出一页，请先调整模块或文字"
      : "打印或保存为 PDF";
}

function scheduleSave() {
  saveStatus.textContent = "保存中";
  saveStatus.classList.add("saving");
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      saveStatus.textContent = "已保存";
    } catch {
      saveStatus.textContent = "仅本次有效";
    }
    saveStatus.classList.remove("saving");
  }, 250);
}

function updateEditedValue(target) {
  const profileField = target.dataset.profileField;
  if (profileField) {
    state.profile[profileField] = target.innerText.trim();
    return;
  }

  const section = findSection(target.dataset.sectionId);
  if (!section) return;
  const value = target.innerText.trim();
  const entryIndex = Number(target.dataset.entryIndex);
  const lineIndex = Number(target.dataset.lineIndex);

  switch (target.dataset.field) {
    case "title":
      section.title = value || "未命名模块";
      renderModuleControls();
      break;
    case "content":
      section.content = target.innerText.trimEnd();
      break;
    case "role":
    case "meta":
    case "subtitle":
      if (section.entries?.[entryIndex]) section.entries[entryIndex][target.dataset.field] = value;
      break;
    case "bullet":
      if (section.entries?.[entryIndex]?.bullets) section.entries[entryIndex].bullets[lineIndex] = value;
      break;
    case "skill":
      if (section.items) section.items[lineIndex] = value;
      break;
  }
}

moduleList.addEventListener("dragstart", (event) => {
  if (!event.target.closest(".drag-handle")) {
    event.preventDefault();
    return;
  }
  const row = event.target.closest(".module-row");
  draggedSectionId = row?.dataset.sectionId || null;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedSectionId || "");
  }
  row?.classList.add("dragging");
});

moduleList.addEventListener("dragend", () => {
  draggedSectionId = null;
  moduleList.querySelectorAll(".dragging, .drag-over").forEach((node) => node.classList.remove("dragging", "drag-over"));
});

moduleList.addEventListener("dragover", (event) => {
  const row = event.target.closest(".module-row");
  if (!row || !draggedSectionId) return;
  event.preventDefault();
  row.classList.add("drag-over");
});

moduleList.addEventListener("dragleave", (event) => {
  event.target.closest(".module-row")?.classList.remove("drag-over");
});

moduleList.addEventListener("drop", (event) => {
  const row = event.target.closest(".module-row");
  if (!row) return;
  event.preventDefault();
  row.classList.remove("drag-over");
  const sourceId = event.dataTransfer?.getData("text/plain") || draggedSectionId;
  reorderSection(sourceId, row.dataset.sectionId);
});

resumeContent.addEventListener("input", (event) => {
  const target = event.target.closest('[contenteditable="true"]');
  if (!target) return;
  updateEditedValue(target);
  scheduleSave();
  measurePage();
});

document.querySelectorAll("[data-profile-field]").forEach((node) => {
  node.addEventListener("input", () => {
    updateEditedValue(node);
    scheduleSave();
    measurePage();
  });
});

document.querySelector("#add-section-button").addEventListener("click", addSection);

document.querySelectorAll("[data-template-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    state.template = button.dataset.templateChoice;
    updateTemplateControls();
    scheduleSave();
  });
});

document.querySelectorAll("[data-theme-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    state.theme = button.dataset.themeChoice;
    updateThemeControls();
    scheduleSave();
  });
});

exportButton.addEventListener("click", () => {
  if (!exportButton.disabled) window.print();
});

document.querySelector("#reset-button").addEventListener("click", () => {
  if (!window.confirm("恢复演示简历？本地修改将被清除。")) return;
  state = cloneDefaultState();
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Storage may be unavailable. */ }
  saveStatus.textContent = "演示内容";
  render();
});

window.addEventListener("resize", measurePage);
window.addEventListener("beforeprint", measurePage);

render();

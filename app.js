import { films as originalFilms } from "./films.js";
import { featuredFilms } from "./featured.js?v=8";
import { importedFilms } from "./imda.js";
import { posterFor } from "./posters.js";
import { readFilmId, selectFilms, urlForFilm } from "./search.js?v=4";
import { verdicts } from "./verdicts.js?v=17";

const verdictLabels = {
  yes: "有刀子",
  no: "没有明显刀子",
  pending: "待核对",
  unresolved: "资料不足",
};

const chineseFilms = [
  ...featuredFilms.filter((film) => film.region === "chinese"),
  ...originalFilms.filter((film) => film.id === "hachiko-china").map((film) => ({ ...film, region: "chinese" })),
];
const internationalFilms = [
  ...featuredFilms.filter((film) => film.region === "international"),
  ...originalFilms.filter((film) => film.id !== "hachiko-china").map((film) => ({ ...film, region: "international" })),
];
const films = [];
for (let i = 0; i < Math.max(chineseFilms.length, internationalFilms.length); i++) {
  if (chineseFilms[i]) films.push(chineseFilms[i]);
  if (internationalFilms[i]) films.push(internationalFilms[i]);
}
films.push(...importedFilms.map((film) => {
  const reviewedTitle = verdicts.get(film.id)?.reviewedTitle;
  if (!reviewedTitle || reviewedTitle === film.title) return film;
  return {
    ...film,
    title: reviewedTitle,
    original: film.original || film.title,
    aliases: [film.title, ...film.aliases],
  };
}));
const filmsWithVerdicts = new Set([...verdicts].filter(([, record]) =>
  record.status === "yes" || record.status === "no"
).map(([id]) => id));
const unresolvedCount = verdicts.size - filmsWithVerdicts.size;
films.sort((a, b) => Number(filmsWithVerdicts.has(b.id)) - Number(filmsWithVerdicts.has(a.id)));

const byId = (id) => document.getElementById(id);
const search = byId("title-search");
const hero = search.closest(".hero");
const clear = byId("clear-search");
const filterList = byId("filters");
const filterLeaf = byId("filter-leaf");
const collectionList = byId("collections");
const grid = byId("film-grid");
const empty = byId("empty-state");
const more = byId("load-more");
const dialog = byId("film-dialog");
const copyButton = byId("copy-link");
const shareAddress = byId("share-address");
const copyStatus = byId("copy-status");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const filmMap = new Map(films.map((film) => [film.id, film]));
const pageSize = 24;
let selectedFilter = "";
let selectedCollection = "";
let activeFilm = null;
let limit = pageSize;
let filterFlip;
let copyTimer;
let copyAttempt = 0;

function filmSubtitle(film) {
  const date = film.year ? String(film.year) : `${film.editionDate.slice(0, 4)} 年分级`;
  return [film.original, date].filter(Boolean).join(" · ");
}

function element(name, className, value) {
  const node = document.createElement(name);
  node.className = className;
  node.textContent = value;
  return node;
}

function verdictFor(film) {
  return verdicts.get(film.id)?.status ?? "pending";
}

function renderPoster(film, frame, credit) {
  const artwork = posterFor(film.id);
  const fallback = element("span", "title-card", "");
  const shade = Array.from(film.id).reduce((total, char) => total + char.codePointAt(0), 0) % 4;
  fallback.dataset.tone = String(shade);
  fallback.setAttribute("aria-hidden", "true");
  fallback.append(element("span", "cover-title", film.title));
  if (film.year) {
    fallback.append(element("span", "cover-year", String(film.year)));
  }
  frame.classList.remove("poster-loaded");
  frame.replaceChildren(fallback);
  if (credit) credit.textContent = "影片字卡";
  if (!artwork) {
    return;
  }

  function showCredit(label, imageLoaded) {
    if (!credit) return;
    const source = element("a", "poster-source", label);
    source.href = artwork.source;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.setAttribute("aria-label", "在 MoviePosterDB 查看海报来源");
    credit.replaceChildren(...(imageLoaded ? [source] : ["影片字卡 · ", source]));
  }
  const image = document.createElement("img");
  image.alt = credit ? `《${film.title}》电影海报` : "";
  image.decoding = "async";
  image.referrerPolicy = "origin";
  image.hidden = true;
  image.addEventListener("load", () => {
    if (!frame.contains(image)) return;
    frame.classList.add("poster-loaded");
    image.hidden = false;
    fallback.hidden = true;
    showCredit("MoviePosterDB", true);
  }, { once: true });
  image.addEventListener("error", () => {
    if (!frame.contains(image)) return;
    image.remove();
    showCredit("查看海报来源", false);
  }, { once: true });
  frame.append(image);
  image.src = artwork.image;
}

// The selected leaf flips between positions, adapted from UI Moments (MIT).
function setVerdictFilter(next) {
  if (next === selectedFilter) return;
  const buttons = [...filterList.querySelectorAll("button")];
  const previousIndex = buttons.findIndex((button) => button.dataset.filter === selectedFilter);
  const nextIndex = buttons.findIndex((button) => button.dataset.filter === next);
  filterFlip?.cancel();
  const width = filterLeaf.getBoundingClientRect().width;
  selectedFilter = next;
  filterLeaf.style.setProperty("--filter-index", nextIndex);
  if (reduceMotion.matches || !filterLeaf.animate) return;

  const from = previousIndex * width;
  const to = nextIndex * width;
  const tilt = to > from ? -80 : 80;
  filterFlip = filterLeaf.animate([
    { transform: `translateX(${from}px)`, filter: "brightness(1)" },
    { transform: `translate3d(${(from + to) / 2}px, 0, 12px) rotateY(${tilt}deg) scaleY(1.06)`, filter: "brightness(.91)" },
    { transform: `translateX(${to}px)`, filter: "brightness(1)" },
  ], { duration: 300, easing: "cubic-bezier(.45,.05,.25,1)" });
}

function resetCopyFeedback() {
  clearTimeout(copyTimer);
  delete copyButton.dataset.copied;
  copyStatus.textContent = "";
  copyStatus.classList.add("sr-only");
}

function searchResults(resetLimit = true) {
  if (resetLimit) limit = pageSize;
  const collection = films.filter((film) =>
    (!selectedCollection || film.region === selectedCollection) &&
    (!selectedFilter || verdictFor(film) === selectedFilter)
  );
  const shown = selectFilms(collection, search.value);
  const visible = shown.slice(0, limit);
  hero.toggleAttribute("data-searching", Boolean(search.value.trim()));
  clear.hidden = !search.value;
  const count = shown.length > visible.length ? `显示 ${visible.length} / ${shown.length} 部` : `显示 ${shown.length} 部`;
  const unresolved = unresolvedCount ? ` · ${unresolvedCount} 部资料不足` : "";
  byId("result-count").textContent = `${count} · 已有结论 ${filmsWithVerdicts.size} / ${films.length} 部${unresolved}`;
  empty.hidden = shown.length !== 0;
  more.hidden = shown.length <= visible.length;
  for (const filter of filterList.querySelectorAll("button")) {
    filter.setAttribute("aria-pressed", String(filter.dataset.filter === selectedFilter));
  }
  for (const button of collectionList.children) {
    button.setAttribute("aria-pressed", String(button.dataset.collection === selectedCollection));
  }
  grid.replaceChildren(...visible.map((film) => {
    const card = element("button", "film-card", "");
    card.type = "button";
    const status = verdictFor(film);
    const verdict = element("span", "verdict", verdictLabels[status]);
    verdict.dataset.status = status;
    card.append(
      element("span", "film-title", film.title),
      element("span", "film-original", filmSubtitle(film)),
      verdict,
    );
    card.addEventListener("click", () => showFilm(film, true));
    return card;
  }));
}

function renderVerdictEvidence(film) {
  const panel = byId("verdict-sources");
  const record = verdicts.get(film.id);
  const note = byId("film-verdict-note");
  note.textContent = record?.verificationNote ?? "";
  note.hidden = !note.textContent;
  const reviews = record?.reviews ?? [];
  const links = [
    ...reviews.map((id, index) => [
      reviews.length === 1 ? "豆瓣影评" : `豆瓣影评 ${index + 1}`,
      `https://movie.douban.com/review/${id}/`,
    ]),
    ...(record?.sources ?? []),
  ];
  panel.open = false;
  panel.hidden = links.length === 0;
  byId("verdict-source-links").replaceChildren(...links.map(([label, url]) => {
    const item = document.createElement("li");
    const link = element("a", "verdict-source-link", label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
    return item;
  }));
}

function showFilm(film, updateAddress) {
  activeFilm = film;
  byId("film-title").textContent = film.title;
  byId("film-meta").textContent = filmSubtitle(film);
  renderPoster(film, byId("poster-frame"), byId("poster-credit"));
  const status = verdictFor(film);
  const verdict = byId("film-verdict");
  verdict.textContent = verdictLabels[status];
  verdict.dataset.status = status;
  renderVerdictEvidence(film);
  shareAddress.hidden = true;
  copyAttempt++;
  resetCopyFeedback();
  if (updateAddress) {
    history.pushState({ film: film.id }, "", urlForFilm(location.href, film.id));
  }
  if (!dialog.open) {
    dialog.showModal();
  }
}

for (const [id, label] of [["", "全部电影"], ["chinese", "华语热门"], ["international", "海外热门"]]) {
  const button = element("button", "collection", label);
  button.type = "button";
  button.dataset.collection = id;
  button.addEventListener("click", () => {
    selectedCollection = id;
    searchResults();
  });
  collectionList.append(button);
}

for (const [id, label] of [["", "全部"], ["yes", verdictLabels.yes], ["no", verdictLabels.no]]) {
  const filter = element("button", "filter", label);
  filter.type = "button";
  filter.dataset.filter = id;
  filter.addEventListener("click", () => {
    setVerdictFilter(id);
    searchResults();
  });
  filterList.append(filter);
}

for (const id of ["interstellar", "ne-zha-2", "zootopia-2"]) {
  const film = filmMap.get(id);
  const button = element("button", "spotlight-card", "");
  button.type = "button";
  button.setAttribute("aria-label", `从热门海报打开《${film.title}》`);
  const frame = element("span", "poster-frame", "");
  frame.setAttribute("aria-hidden", "true");
  renderPoster(film, frame);
  button.append(frame);
  button.addEventListener("click", () => showFilm(film, true));
  byId("spotlight").append(button);
}

search.addEventListener("input", () => searchResults());
clear.addEventListener("click", () => {
  search.value = "";
  searchResults();
  search.focus();
});
for (const example of document.querySelectorAll("button[data-example]")) {
  example.addEventListener("click", () => {
    search.value = example.dataset.example;
    setVerdictFilter("");
    selectedCollection = "";
    searchResults();
    search.focus();
  });
}
byId("reset-search").addEventListener("click", () => {
  search.value = "";
  setVerdictFilter("");
  selectedCollection = "";
  searchResults();
  search.focus();
});
more.addEventListener("click", () => {
  const firstNew = limit;
  limit += pageSize;
  searchResults(false);
  grid.children[firstNew]?.focus();
});

copyButton.addEventListener("click", async () => {
  if (!activeFilm) {
    return;
  }
  const attempt = ++copyAttempt;
  const address = urlForFilm(location.href, activeFilm.id);
  shareAddress.hidden = true;
  resetCopyFeedback();
  try {
    await navigator.clipboard.writeText(address);
    if (!dialog.open || attempt !== copyAttempt) return;
    copyButton.dataset.copied = "";
    copyStatus.textContent = "已复制链接";
    copyTimer = setTimeout(resetCopyFeedback, 1800);
  } catch {
    if (!dialog.open || attempt !== copyAttempt) return;
    shareAddress.value = address;
    shareAddress.hidden = false;
    shareAddress.select();
    copyStatus.classList.remove("sr-only");
    copyStatus.textContent = "请选择并复制下方链接";
  }
});

dialog.addEventListener("close", () => {
  if (dialog.open) {
    return;
  }
  if (activeFilm && readFilmId(location.href) === activeFilm.id) {
    history.replaceState(null, "", urlForFilm(location.href, ""));
  }
  activeFilm = null;
});

function openLinkedFilm() {
  const film = filmMap.get(readFilmId(location.href));
  if (film) {
    showFilm(film, false);
  } else if (dialog.open) {
    dialog.close();
  }
}
window.addEventListener("popstate", openLinkedFilm);

searchResults();
openLinkedFilm();

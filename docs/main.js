// Visualizing Historic Olympic Trends (D3 v7)
// Part 1: who goes to the Games. Part 2: how widely the medals spread, and who wins them.
// Part 3: body types by sport.

const SEASON_COLOR = { Summer: "#d9822b", Winter: "#2b7bb9" };
const PALETTE = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#17becf", "#8c564b", "#e377c2"];
// Years with no Games, drawn as shaded bands so lines don't pretend there was data there.
const NO_GAMES = [
  { from: 1914, to: 1918, label: "WWI: no 1916 Games" },
  { from: 1938, to: 1946, label: "WWII: no 1940 or 1944 Games" },
];
const CITY = { Athina: "Athens", Moskva: "Moscow", Roma: "Rome", "Sankt Moritz": "St. Moritz",
  Antwerpen: "Antwerp", Torino: "Turin" };
const cityOf = g => CITY[g.city] ?? g.city;
const MEASURES = {
  athletes: { label: "Athletes", axis: "Athletes per Games", fmt: d3.format(",") },
  womenShare: { label: "Women's share", axis: "Share of athletes who are women", fmt: d3.format(".0%") },
  countries: { label: "Countries", axis: "Countries sending athletes", fmt: d3.format(",") },
};
const fmtInt = d3.format(",");
const fmtPct = d3.format(".0%");

const W = 940, H = 380, M = { t: 24, r: 130, b: 34, l: 56 };
const tooltip = d3.select("#tooltip");

function showTip(event, html) {
  tooltip.attr("hidden", null).html(html);
  const node = tooltip.node(), pad = 14;
  let x = event.clientX + pad, y = event.clientY + pad;
  // Keep the tooltip on screen near the right and bottom edges.
  if (x + node.offsetWidth > window.innerWidth - 8) x = event.clientX - node.offsetWidth - pad;
  if (y + node.offsetHeight > window.innerHeight - 8) y = event.clientY - node.offsetHeight - pad;
  tooltip.style("left", `${x}px`).style("top", `${y}px`);
}
const hideTip = () => tooltip.attr("hidden", true);

// Toggle buttons in a group: mark the clicked one as on and call back with its data value.
function segButtons(selector, key, onPick) {
  const buttons = d3.selectAll(selector);
  buttons.on("click", function () { onPick(this.dataset[key]); });
  return value => buttons.classed("on", function () { return this.dataset[key] === String(value); });
}

// Split a year-sorted series into runs, so a line never bridges a war gap or a skipped Games
// (e.g. a boycott). `allYears` is every Games year for that season.
function segments(rows, allYears) {
  const out = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    const skipped = prev && allYears.some(y => y > prev.Year && y < r.Year);
    const war = prev && NO_GAMES.some(g => g.from > prev.Year && g.to < r.Year);
    if (!prev || skipped || war) out.push([]);
    out.at(-1).push(r);
  });
  return out;
}

function frame(selector, { h = H, m = M } = {}) {
  const svg = d3.select(selector).append("svg").attr("viewBox", `0 0 ${W} ${h}`);
  const x = d3.scaleLinear().domain([1894, 2018]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().range([h - m.b, m.t]);
  const bands = svg.append("g");
  NO_GAMES.forEach(g => {
    bands.append("rect").attr("class", "gap-band").attr("x", x(g.from)).attr("width", x(g.to) - x(g.from))
      .attr("y", m.t).attr("height", h - m.b - m.t);
    bands.append("text").attr("class", "gap-label").attr("x", (x(g.from) + x(g.to)) / 2).attr("y", h - m.b - 6)
      .attr("text-anchor", "middle").text(g.label.split(":")[0]);
  });
  const grid = svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(12));
  const yAxis = svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`);
  const yLabel = svg.append("text").attr("class", "axis-label").attr("x", m.l).attr("y", m.t - 10);
  const plot = svg.append("g");
  const ann = svg.append("g").attr("class", "annotations");
  return { svg, x, y, grid, yAxis, yLabel, plot, ann, h, m };
}

function drawY(f, fmt, tickValues, dur = 400) {
  const axis = d3.axisLeft(f.y).tickFormat(fmt);
  const grid = d3.axisLeft(f.y).tickSize(-(W - f.m.l - f.m.r)).tickFormat("");
  if (tickValues) { axis.tickValues(tickValues); grid.tickValues(tickValues); } else { axis.ticks(6); grid.ticks(6); }
  f.yAxis.transition().duration(dur).call(axis);
  f.grid.transition().duration(dur).call(grid);
}

// Annotations: a short leader line from a data point to a block of text.
// Each note is { key, X, Y (data units), lines, dx, dy (px offset of the text), anchor }.
// A note with dy < 0 sits above its point (text ends at the offset); otherwise below it.
function annotate(f, notes, delay = 350) {
  const LH = 14;
  f.ann.selectAll("g.ann").data(notes, d => d.key).join(enter => {
    const g = enter.append("g").attr("class", "ann");
    g.append("line"); g.append("text");
    return g;
  }).each(function (d) {
    const g = d3.select(this);
    const px = f.x(d.X), py = f.y(d.Y), tx = px + d.dx, ty = py + d.dy;
    const above = d.dy < 0, top = above ? ty - (d.lines.length - 1) * LH : ty + 11;
    g.select("line").attr("x1", px).attr("y1", py + (above ? -6 : 6)).attr("x2", tx).attr("y2", above ? ty + 4 : ty);
    g.select("text").attr("text-anchor", d.anchor ?? "start").selectAll("tspan").data(d.lines).join("tspan")
      .attr("x", tx).attr("y", (l, i) => top + i * LH).attr("font-weight", (l, i) => i ? null : 600).text(l => l);
  });
  f.ann.interrupt().attr("opacity", 0).transition().delay(delay).duration(250).attr("opacity", 1);
}

Promise.all([d3.json("data/games.json"), d3.json("data/medals.json"), d3.json("data/bodies.json")])
  .then(([games, medals, bodies]) => {
    growthChart(games);
    spreadChart(games);
    medalChart(medals, games);
    bodyChart(bodies);
  }).catch(err => {
    console.error(err);
    d3.selectAll(".chart").append("p").attr("class", "note").text("The data failed to load. Try reloading the page.");
  });

// ---------------- Part 1. Who goes to the Games ----------------
// Notes are placed on Summer Games (offsets in px from the point).
const GROWTH_NOTES = {
  athletes: [
    { year: 1904, lines: ["St. Louis 1904", "few Europeans made the trip"], dx: 8, dy: -46 },
    { year: 1980, lines: ["Moscow 1980", "US-led boycott"], dx: -6, dy: 44, anchor: "end" },
    { year: 1984, lines: ["Los Angeles 1984", "Soviet-led boycott"], dx: -44, dy: -64, anchor: "end" },
    { year: 2016, lines: ["Rio 2016", "11,179 athletes"], dx: -16, dy: 36, anchor: "end" },
  ],
  womenShare: [
    { year: 1900, lines: ["Paris 1900", "the first 23 women"], dx: 10, dy: -40 },
    { year: 1976, lines: ["1 in 5 by 1976"], dx: -10, dy: -40, anchor: "end" },
    { year: 2016, lines: ["Rio 2016", "45% women"], dx: -8, dy: 92, anchor: "end" },
  ],
  countries: [
    { year: 1976, lines: ["Montreal 1976", "African boycott"], dx: -40, dy: -50, anchor: "end" },
    { year: 1980, lines: ["Moscow 1980", "US-led boycott"], dx: 14, dy: 92 },
    { year: 1984, lines: ["Los Angeles 1984", "140 came anyway"], dx: -60, dy: -48, anchor: "end" },
    { year: 2016, lines: ["Rio 2016", "207 countries"], dx: -16, dy: 34, anchor: "end" },
  ],
};

function growthChart(games) {
  const f = frame("#growth-chart");
  const state = { measure: "athletes", seasons: new Set(["Summer", "Winter"]) };
  const line = d3.line().x(d => f.x(d.Year)).y(d => f.y(d[state.measure]));

  const markMeasure = segButtons("#growth [data-m]", "m", m => { state.measure = m; update(); });
  d3.selectAll("#growth [data-season]").on("change", function () {
    this.checked ? state.seasons.add(this.dataset.season) : state.seasons.delete(this.dataset.season);
    update();
  });

  function update() {
    markMeasure(state.measure);
    const m = MEASURES[state.measure];
    const shown = games.filter(g => state.seasons.has(g.Season));
    f.y.domain([0, d3.max(shown, d => d[state.measure]) || 1]).nice();
    if (state.measure === "womenShare") f.y.domain([0, 0.5]);
    drawY(f, m.fmt);
    f.yLabel.text(m.axis);
    f.plot.selectAll(".empty").remove();
    if (!shown.length) {
      f.plot.append("text").attr("class", "empty").attr("x", (M.l + W - M.r) / 2).attr("y", H / 2)
        .attr("text-anchor", "middle").text("Pick Summer, Winter, or both.");
    }

    const bySeason = d3.groups(shown, d => d.Season);
    const segs = bySeason.flatMap(([s, rows]) => segments(rows, rows.map(r => r.Year)).map((seg, i) => ({ key: `${s}-${i}`, s, seg })));
    f.plot.selectAll("path.series").data(segs, d => d.key).join("path").attr("class", "series")
      .attr("stroke", d => SEASON_COLOR[d.s]).transition().duration(400).attr("d", d => line(d.seg));

    f.plot.selectAll("circle.dot").data(shown, d => `${d.Season}${d.Year}`).join("circle").attr("class", "dot")
      .attr("r", 4.5).attr("fill", d => SEASON_COLOR[d.Season]).attr("cx", d => f.x(d.Year))
      .on("mousemove", (event, d) => showTip(event, `
        <div class="dim">${cityOf(d)} ${d.Year} · ${d.Season}</div>
        <b>${m.fmt(d[state.measure])}</b> ${state.measure === "womenShare" ? "women" : m.label.toLowerCase()}
        <div class="dim">${[
          state.measure !== "athletes" && `${fmtInt(d.athletes)} athletes`,
          state.measure !== "countries" && `${d.countries} countries`,
          state.measure !== "womenShare" && `${fmtPct(d.womenShare)} women`,
        ].filter(Boolean).join(" · ")}</div>`))
      .on("mouseleave", hideTip)
      .transition().duration(400).attr("cy", d => f.y(d[state.measure]));

    const ends = bySeason.map(([s, rows]) => ({ s, d: rows.at(-1) }));
    f.plot.selectAll("text.end-label").data(ends, d => d.s).join("text").attr("class", "end-label")
      .attr("fill", d => SEASON_COLOR[d.s]).attr("x", d => f.x(d.d.Year) + 9).attr("dy", "0.32em").text(d => d.s)
      .transition().duration(400).attr("y", d => f.y(d.d[state.measure]));

    const summer = new Map(games.filter(g => g.Season === "Summer").map(g => [g.Year, g]));
    const notes = state.seasons.has("Summer") ? GROWTH_NOTES[state.measure].map(n => ({
      ...n, key: `${state.measure}-${n.year}`, X: n.year, Y: summer.get(n.year)[state.measure],
    })) : [];
    annotate(f, notes);
  }
  update();
}

// ---------------- Part 2a. How widely the medals spread ----------------
function spreadChart(games) {
  const f = frame("#spread-chart", { h: 330 });
  const state = { measure: "nations", season: "Summer" };
  const markMeasure = segButtons("#spread [data-sm]", "sm", v => { state.measure = v; update(); });
  const markSeason = segButtons("#spread [data-ss]", "ss", v => { state.season = v; update(); });

  const hover = f.svg.append("line").attr("class", "hover-line").attr("y1", f.m.t).attr("y2", f.h - f.m.b).attr("opacity", 0);
  f.svg.append("rect").attr("x", f.m.l).attr("y", f.m.t).attr("width", W - f.m.l - f.m.r).attr("height", f.h - f.m.t - f.m.b)
    .attr("fill", "transparent")
    .on("mousemove", event => {
      const rows = games.filter(g => g.Season === state.season);
      const [mx] = d3.pointer(event, f.svg.node());
      const g = rows.reduce((a, b) => Math.abs(f.x(b.Year) - mx) < Math.abs(f.x(a.Year) - mx) ? b : a);
      hover.attr("x1", f.x(g.Year)).attr("x2", f.x(g.Year)).attr("opacity", 1);
      showTip(event, `<div class="dim">${cityOf(g)} ${g.Year} · ${g.Season}</div>
        <div><b>${g.medalNations}</b> of ${g.countries} countries won a medal</div>
        <div><b>${g.countries - g.medalNations}</b> went home with nothing</div>
        <div class="dim">Top 10 took ${fmtPct(g.top10Share)} of ${fmtInt(g.medalsAwarded)} medals</div>`);
    })
    .on("mouseleave", () => { hover.attr("opacity", 0); hideTip(); });

  const area = d3.area().x(d => f.x(d.Year)).y0(d => f.y(d.medalNations)).y1(d => f.y(d.countries));
  function update() {
    markMeasure(state.measure); markSeason(state.season);
    const rows = games.filter(g => g.Season === state.season);
    const years = rows.map(r => r.Year);
    const segs = segments(rows, years);
    const color = SEASON_COLOR[state.season];
    const nations = state.measure === "nations";
    // Series to draw as lines: [key, value accessor, label]
    const series = nations
      ? [["countries", d => d.countries, "competed"], ["medalNations", d => d.medalNations, "won a medal"]]
      : [["top10Share", d => d.top10Share, "top 10's share"]];
    f.y.domain(nations ? [0, d3.max(rows, d => d.countries)] : [0, 1]).nice();
    drawY(f, nations ? fmtInt : fmtPct);
    f.yLabel.text(nations ? "Countries per Games" : "Share of all medals won by the 10 biggest winners");

    f.plot.selectAll("path.gap-area").data(nations ? segs : [], (d, i) => i).join("path").attr("class", "gap-area")
      .attr("fill", color).transition().duration(400).attr("d", area);
    const lines = series.flatMap(([key, acc, label]) => segs.map((seg, i) => ({ key: `${key}-${i}`, seg, acc, label, main: key !== "countries" })));
    f.plot.selectAll("path.series").data(lines, d => d.key).join("path").attr("class", "series")
      .attr("stroke", color).attr("stroke-dasharray", d => d.main ? null : "4 3")
      .transition().duration(400).attr("d", d => d3.line().x(r => f.x(r.Year)).y(r => f.y(d.acc(r)))(d.seg));
    const dots = series.flatMap(([key, acc]) => rows.map(r => ({ key: `${key}${r.Year}`, r, acc, main: key !== "countries" })));
    f.plot.selectAll("circle.dot").data(dots, d => d.key).join("circle").attr("class", "dot")
      .attr("r", d => d.main ? 3.8 : 2.6).attr("fill", d => d.main ? color : "#fff").attr("stroke", d => d.main ? "#fff" : color)
      .attr("pointer-events", "none").attr("cx", d => f.x(d.r.Year))
      .transition().duration(400).attr("cy", d => f.y(d.acc(d.r)));
    const last = rows.at(-1);
    f.plot.selectAll("text.end-label").data(series, d => d[0]).join("text").attr("class", "end-label")
      .attr("fill", color).attr("x", f.x(last.Year) + 9).attr("dy", "0.32em").text(d => d[2])
      .transition().duration(400).attr("y", d => f.y(d[1](last)));

    // Notes are built from the data, so they read correctly for either season.
    const first = rows[0];
    const peak = rows.filter(r => r.Year <= 1988).reduce((a, b) => b.top10Share < a.top10Share ? b : a);
    annotate(f, nations ? [
      { key: "n-first", X: first.Year, Y: first.medalNations, dx: 12, dy: -58,
        lines: [`${cityOf(first)} ${first.Year}`, `${first.medalNations} of ${first.countries} countries won a medal`] },
      { key: "n-last", X: last.Year, Y: (last.countries + last.medalNations) / 2, dx: -14, dy: -4, anchor: "end",
        lines: [`${cityOf(last)} ${last.Year}`, `${last.countries - last.medalNations} of ${last.countries} countries`, "won nothing"] },
    ] : [
      { key: "t-peak", X: peak.Year, Y: peak.top10Share, dx: -10, dy: 40, anchor: "end",
        lines: [`${first.Year} to 1988`, `the top 10 always took ${fmtPct(Math.floor(peak.top10Share * 100) / 100)} or more`] },
      { key: "t-last", X: last.Year, Y: last.top10Share, dx: -14, dy: 40, anchor: "end",
        lines: [`${cityOf(last)} ${last.Year}`, `still ${fmtPct(last.top10Share)}`] },
    ]);
  }
  update();
}

// ---------------- Part 2b. Who wins the medals ----------------
const MEDAL_EVENTS = {
  Summer: [
    { year: 1980, label: "1980: US-led boycott" },
    { year: 1984, label: "1984: Soviet-led boycott" },
    { year: 1992, label: "1992: USSR breaks up" },
    { year: 2008, label: "2008: Beijing hosts" },
  ],
  Winter: [{ year: 1992, label: "1992: USSR breaks up" }],
};
const MEDAL_PRESETS = {
  coldwar: {
    selected: ["USA", "URS", "GDR", "FRG"], mode: "count", season: "Summer",
    caption: "The US and the Soviet Union traded first place for 36 years, and each boycott handed the other a record: " +
      "195 Soviet medals in 1980, 173 American medals in 1984. East Germany out-won West Germany at every Games both " +
      "attended from 1972 on, often by more than double.",
  },
  oldpowers: {
    selected: ["GBR", "FRA", "SWE", "USA"], mode: "share", season: "Summer",
    caption: "Early hosts swept their own Games: Britain took 45% of the medals in London 1908, France 35% in Paris 1900, " +
      "the US 82% in St. Louis 1904. Since 1960 neither Britain nor France has topped 7%, and Sweden fell from 21% in 1912 to about 1%.",
  },
  china: {
    selected: ["CHN", "USA", "GBR", "FRA"], mode: "change", season: "Summer", base: 1988, pinned: true,
    caption: "Measured against Seoul 1988, China's medal count more than tripled by its home Games in Beijing (+257%), " +
      "while the number of medals awarded grew only 30% (the grey dashed line). Britain nearly tripled by 2016. " +
      "Click the chart to unlock the base, then hover to move it.",
  },
};

function medalChart(medals, games) {
  const f = frame("#medal-chart", { h: 430, m: { ...M, t: 74 } });
  const byNoc = new Map(medals.countries.map(c => [c.noc, c]));
  const nameToNoc = new Map(medals.countries.map(c => [`${c.name} (${c.noc})`, c.noc]));
  const rows = d3.group(medals.rows, d => d.Season, d => d.NOC);
  const awardedAt = new Map(games.map(g => [`${g.Season}${g.Year}`, g.medalsAwarded]));
  const awarded = year => awardedAt.get(`${state.season}${year}`);
  const state = { season: "Summer", mode: "count", base: 1988, pinned: false, selected: ["USA", "URS", "CHN", "GBR"], preset: null };
  const colorOf = new Map();
  const pickColor = noc => {
    if (!colorOf.has(noc)) colorOf.set(noc, PALETTE.find(c => ![...colorOf.values()].includes(c)) ?? "#555");
    return colorOf.get(noc);
  };
  state.selected.forEach(pickColor);

  d3.select("#country-list").selectAll("option").data(medals.countries).join("option")
    .attr("value", d => `${d.name} (${d.noc})`);

  d3.select("#add-country").on("submit", event => {
    event.preventDefault();
    const input = d3.select("#country-input");
    const q = input.property("value").trim().toLowerCase();
    if (!q) return;
    const noc = nameToNoc.get(input.property("value").trim())
      ?? medals.countries.find(c => c.noc.toLowerCase() === q || c.name.toLowerCase() === q)?.noc
      ?? medals.countries.find(c => c.name.toLowerCase().startsWith(q))?.noc;
    if (noc && !state.selected.includes(noc)) {
      if (state.selected.length >= PALETTE.length) { colorOf.delete(state.selected.shift()); }
      state.selected.push(noc); pickColor(noc);
    }
    input.property("value", "");
    state.preset = null;
    update();
  });
  const markSeason = segButtons("#medals [data-ms]", "ms", v => { state.season = v; state.preset = null; snapBase(); update(); });
  const markMode = segButtons("#medals [data-mm]", "mm", v => { state.mode = v; state.preset = null; update(); });
  const markPreset = segButtons("#medals [data-preset]", "preset", key => {
    const p = MEDAL_PRESETS[key];
    colorOf.clear();
    Object.assign(state, { selected: [...p.selected], mode: p.mode, season: p.season, preset: key,
      base: p.base ?? state.base, pinned: p.pinned ?? false });
    state.selected.forEach(pickColor);
    snapBase();
    update();
  });

  const seasonYears = s => games.filter(g => g.Season === s).map(g => g.Year);
  const nearestYear = (years, target) => years.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  const snapBase = () => { state.base = nearestYear(seasonYears(state.season), state.base); };

  // One point per Games the country competed in (0 if it won nothing). Games it skipped,
  // such as boycotts or years it competed under another code, are gaps, not zeros.
  function series(noc) {
    const won = new Map((rows.get(state.season)?.get(noc) ?? []).map(r => [r.Year, r]));
    if (!won.size) return [];
    return (medals.competed[state.season][noc] ?? [])
      .map(y => won.get(y) ?? { Year: y, NOC: noc, Gold: 0, Silver: 0, Bronze: 0, total: 0 });
  }
  const competedIn = (noc, year) => (medals.competed[state.season][noc] ?? []).includes(year);

  // The value plotted for one country at one Games, in the current mode.
  function value(r, c) {
    if (state.mode === "count") return r.total;
    if (state.mode === "share") return r.total / awarded(r.Year);
    return c.baseTotal ? r.total / c.baseTotal : null;
  }
  const fmtChange = r => Math.abs(r - 1) < 1e-9 ? "0%" : d3.format("+,.0%")(r - 1);
  const fmtValue = v => state.mode === "count" ? fmtInt(v) : state.mode === "share" ? d3.format(".1%")(v) : fmtChange(v);

  const line = d3.line().x(d => f.x(d.Year)).y(d => f.y(d.v));
  const eventG = f.svg.append("g").attr("class", "events");
  const baseLine = f.svg.append("g").attr("class", "base-marker").attr("opacity", 0);
  baseLine.append("line").attr("y1", f.m.t).attr("y2", f.h - f.m.b);
  baseLine.append("text").attr("y", f.h - f.m.b - 6).attr("text-anchor", "middle");
  const zeroLine = f.svg.append("line").attr("class", "zero-line").attr("x1", f.m.l).attr("x2", W - f.m.r).attr("opacity", 0);
  const hover = f.svg.append("line").attr("class", "hover-line").attr("y1", f.m.t).attr("y2", f.h - f.m.b).attr("opacity", 0);
  f.svg.append("rect").attr("x", f.m.l).attr("y", f.m.t).attr("width", W - f.m.l - f.m.r).attr("height", f.h - f.m.t - f.m.b)
    .attr("class", "hit")
    .attr("fill", "transparent")
    .on("mousemove", function (event) { hoverAt(event); })
    .on("click", function (event) {
      if (state.mode !== "change") return;
      state.pinned = !state.pinned;
      state.preset = null;
      update(0);
      hoverAt(event);
    })
    .on("mouseleave", () => { hover.attr("opacity", 0); hideTip(); });

  let current = [];
  function hoverAt(event) {
    const years = seasonYears(state.season);
    const [mx] = d3.pointer(event, f.svg.node());
    const year = nearestYear(years, f.x.invert(mx));
    const g = games.find(d => d.Year === year && d.Season === state.season);
    if (state.mode === "change" && !state.pinned) {
      hover.attr("opacity", 0);
      if (year !== state.base) { state.base = year; update(0); }
      showTip(event, `<div class="dim">Base Games</div><b>${cityOf(g)} ${year}</b>
        <div class="dim">Every line is measured against this Games. Click to lock it.</div>`);
      return;
    }
    hover.attr("x1", f.x(year)).attr("x2", f.x(year)).attr("opacity", 1);
    const rowsAt = current.map(c => ({ c, r: c.values.find(v => v.Year === year) }));
    const lines = rowsAt.filter(d => d.r).sort((a, b) => b.r.total - a.r.total)
      .map(({ c, r }) => {
        const v = value(r, c);
        const main = state.mode === "count" ? fmtInt(r.total) : v == null ? "–" : fmtValue(v);
        const extra = state.mode === "count" ? `(${r.Gold} G · ${r.Silver} S · ${r.Bronze} B)` : `(${r.total} medals)`;
        return `<div><span style="color:${c.color}">●</span> ${c.name}: <b>${main}</b> <span class="dim">${extra}</span></div>`;
      })
      .concat(rowsAt.filter(d => !d.r && !competedIn(d.c.noc, year) && d.c.values.length)
        .map(({ c }) => `<div class="dim"><span style="color:${c.color}">●</span> ${c.name}: did not compete</div>`))
      .join("");
    const head = state.mode === "change" ? `${cityOf(g)} ${year} vs. ${state.base}` : `${cityOf(g)} ${year}`;
    const foot = state.mode === "change"
      ? `<div class="dim">All medals awarded: ${fmtChange(awarded(year) / awarded(state.base))}. Click to unlock the base.</div>`
      : state.mode === "share" ? `<div class="dim">${fmtInt(g.medalsAwarded)} medals awarded</div>` : "";
    showTip(event, `<div class="dim">${head}</div>${lines || '<div class="dim">None of these countries competed.</div>'}${foot}`);
  }

  function updateNote() {
    const text = {
      count: "Medals per Games (gold + silver + bronze). Team medals count once. Click a name to remove it.",
      share: "Each country's medals as a share of all medals awarded at that Games, so 1920 and 2016 compare fairly.",
      change: state.pinned
        ? `Change in medals since ${state.base}, locked. Click the chart to unlock it, then hover to move the base Games.`
        : "Hover to move the base Games, click to lock it. Above the grey dashed line, a country grew faster than the Games did.",
    }[state.mode];
    d3.select("#medal-note").text(text);
  }

  function update(dur = 400) {
    markSeason(state.season); markMode(state.mode); markPreset(state.preset);
    updateNote();
    d3.select("#medal-caption").text(state.preset ? MEDAL_PRESETS[state.preset].caption : "");
    const years = seasonYears(state.season);
    current = state.selected.map(noc => {
      const values = series(noc);
      const baseTotal = values.find(v => v.Year === state.base)?.total ?? 0;
      return { noc, name: byNoc.get(noc).name, color: pickColor(noc), values, baseTotal };
    });
    // Points to plot: in "change" mode a log scale cannot show zero, so Games with no medals become gaps.
    current.forEach(c => {
      c.pts = c.values.map(r => ({ ...r, v: value(r, c) }))
        .filter(p => p.v != null && (state.mode !== "change" || p.v > 0));
    });
    const ref = state.mode === "change"
      ? years.map(y => ({ Year: y, v: awarded(y) / awarded(state.base) })) : [];
    const all = current.flatMap(c => c.pts);

    if (state.mode === "change") {
      const vals = all.map(d => d.v).concat(ref.map(d => d.v), [1]);
      const lo = d3.min(vals) / 1.15, hi = d3.max(vals) * 1.15;
      f.y = d3.scaleLog().domain([lo, hi]).range([f.h - f.m.b, f.m.t]);
      let ticks = [0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 20, 50].filter(t => t >= lo && t <= hi);
      if (ticks.length < 4) ticks = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4].filter(t => t >= lo && t <= hi);
      drawY(f, fmtChange, ticks, dur);
      f.yLabel.text(`Change in ${state.season} medals since ${state.base} (log scale)`);
    } else {
      f.y = d3.scaleLinear().domain([0, d3.max(all, d => d.v) || 10]).range([f.h - f.m.b, f.m.t]).nice();
      drawY(f, state.mode === "share" ? fmtPct : d3.format("d"), null, dur);
      f.yLabel.text(state.mode === "share" ? `Share of all ${state.season} medals awarded` : `${state.season} medals per Games (gold + silver + bronze)`);
    }

    // Base marker and 0% line for change mode.
    const change = state.mode === "change";
    baseLine.attr("opacity", change ? 1 : 0).classed("pinned", state.pinned)
      .call(g => g.select("line").attr("x1", f.x(state.base)).attr("x2", f.x(state.base)))
      .call(g => g.select("text").attr("x", f.x(state.base)).text(`${state.pinned ? "locked: " : ""}${state.base}`));
    zeroLine.attr("opacity", change ? 1 : 0).attr("y1", change ? f.y(1) : 0).attr("y2", change ? f.y(1) : 0);

    const segs = current.flatMap(c => segments(c.pts, years).map((seg, i) => ({ key: `${c.noc}-${i}`, color: c.color, seg })));
    const refSegs = segments(ref, years).map((seg, i) => ({ key: `ref-${i}`, color: "#9a9aa0", seg, ref: true }));
    f.plot.selectAll("path.series").data(refSegs.concat(segs), d => d.key).join("path").attr("class", "series")
      .classed("ref-line", d => !!d.ref).attr("stroke", d => d.color)
      .transition().duration(dur).attr("d", d => line(d.seg));
    f.plot.selectAll("circle.dot").data(all, d => `${d.NOC}${d.Year}`).join("circle").attr("class", "dot")
      .attr("r", 3.5).attr("fill", d => colorOf.get(d.NOC)).attr("cx", d => f.x(d.Year))
      .attr("pointer-events", "none")
      .transition().duration(dur).attr("cy", d => f.y(d.v));

    // End labels, nudged apart so they don't overlap.
    const ends = current.filter(c => c.pts.length).map(c => ({ key: c.noc, color: c.color, text: c.noc, d: c.pts.at(-1) }))
      .concat(ref.length ? [{ key: "ref", color: "#7a7a80", text: "All medals", d: ref.at(-1) }] : [])
      .map(e => ({ ...e, y: f.y(e.d.v) })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 14) e.y = ends[i - 1].y + 14; });
    f.plot.selectAll("text.end-label").data(ends, d => d.key).join("text").attr("class", "end-label")
      .attr("fill", d => d.color).attr("x", d => f.x(d.d.Year) + 8).attr("dy", "0.32em").text(d => d.text)
      .transition().duration(dur).attr("y", d => d.y);

    f.plot.selectAll(".empty").remove();
    if (current.every(c => !c.pts.length)) {
      const msg = !state.selected.length ? "Add a country to start."
        : change ? `None of these countries won a medal in ${state.base}. Pick another base Games.`
        : `None of these countries won a ${state.season} medal.`;
      f.plot.append("text").attr("class", "empty").attr("x", (f.m.l + W - f.m.r) / 2).attr("y", f.h / 2).attr("text-anchor", "middle").text(msg);
    }

    // Story events: a dotted line at the year and a label in the margin above the plot.
    const ev = MEDAL_EVENTS[state.season];
    eventG.selectAll("g.event").data(ev, d => d.label).join(enter => {
      const g = enter.append("g").attr("class", "event");
      g.append("line"); g.append("text");
      return g;
    }).each(function (d, i) {
      const g = d3.select(this), x = f.x(d.year), ty = 16 + (i % 3) * 15;
      g.select("line").attr("x1", x).attr("x2", x).attr("y1", ty + 4).attr("y2", f.h - f.m.b);
      g.select("text").attr("x", x + 4).attr("y", ty).text(d.label);
    });

    d3.select("#chips").selectAll("button.chip").data(current, d => d.noc).join(enter => {
      const b = enter.append("button").attr("class", "chip");
      b.append("i"); b.append("span");
      return b;
    }).attr("title", "Remove").attr("aria-label", d => `Remove ${d.name}`)
      .on("click", (event, d) => { state.selected = state.selected.filter(n => n !== d.noc); colorOf.delete(d.noc); state.preset = null; update(); })
      .call(b => b.select("i").style("background", d => d.color))
      .call(b => b.select("span").text(d => !d.values.length ? `${d.name} (none)`
        : change && !d.baseTotal ? `${d.name} (no medals in ${state.base})` : d.name));
  }
  update();
}

// ---------------- Part 3. Body types by sport ----------------
function bodyChart(bodies) {
  const BW = 600, BH = 470, BM = { t: 14, r: 14, b: 44, l: 52 };
  const sports = bodies.sports;
  const sportIx = new Map(sports.map((s, i) => [s.name, i]));
  const SEX = ["women", "men"];
  const state = { sex: 1, sport: sportIx.get("Basketball"), medalOnly: false };

  const wrap = d3.select("#body-chart").classed("layered", true);
  const canvas = wrap.append("canvas").attr("width", BW * 2).attr("height", BH * 2).node();
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const svg = wrap.append("svg").attr("viewBox", `0 0 ${BW} ${BH}`);
  const x = d3.scaleLinear().domain([135, 226]).range([BM.l, BW - BM.r]);
  const y = d3.scaleLinear().domain([25, 175]).range([BH - BM.b, BM.t]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${BH - BM.b})`).call(d3.axisBottom(x).ticks(9));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${BM.l},0)`).call(d3.axisLeft(y).ticks(7));
  svg.append("text").attr("class", "axis-label").attr("x", BW - BM.r).attr("y", BH - 8).attr("text-anchor", "end").text("Height (cm) →");
  svg.append("text").attr("class", "axis-label").attr("x", BM.l + 6).attr("y", BM.t + 12).text("↑ Weight (kg)");
  const centroidG = svg.append("g");

  // Expand the (height, weight) cells into one dot per athlete, jittered within the 1 cm / 1 kg
  // rounding so the grid doesn't show. A fixed seed keeps the picture identical on every load.
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const dots = [[], []];
  bodies.cells.forEach(([s, sex, med, h, w, n]) => {
    for (let k = 0; k < n; k++) dots[sex].push({ s, med, px: x(h + rand()), py: y(w + rand()) });
  });

  function centroids() {
    const acc = new Map();
    bodies.cells.forEach(([s, sex, med, h, w, n]) => {
      if (sex !== state.sex || (state.medalOnly && !med)) return;
      const a = acc.get(s) ?? { s, n: 0, h: 0, w: 0 };
      a.n += n; a.h += h * n; a.w += w * n;
      acc.set(s, a);
    });
    return [...acc.values()].filter(a => a.n >= 20).map(a => ({ ...a, h: a.h / a.n, w: a.w / a.n }));
  }

  function draw() {
    ctx.clearRect(0, 0, BW, BH);
    ctx.save();
    ctx.beginPath(); ctx.rect(BM.l, BM.t, BW - BM.l - BM.r, BH - BM.t - BM.b); ctx.clip();
    ctx.strokeStyle = "#ececef"; ctx.lineWidth = 1;
    ctx.beginPath();
    x.ticks(9).forEach(t => { ctx.moveTo(x(t), BM.t); ctx.lineTo(x(t), BH - BM.b); });
    y.ticks(7).forEach(t => { ctx.moveTo(BM.l, y(t)); ctx.lineTo(BW - BM.r, y(t)); });
    ctx.stroke();
    ctx.fillStyle = "rgba(105,105,115,0.10)";
    for (const d of dots[state.sex]) ctx.fillRect(d.px - 0.9, d.py - 0.9, 1.8, 1.8);
    const color = SEASON_COLOR[sports[state.sport].season];
    ctx.fillStyle = d3.color(color).copy({ opacity: 0.5 }).formatRgb();
    for (const d of dots[state.sex]) {
      if (d.s === state.sport && (!state.medalOnly || d.med)) ctx.fillRect(d.px - 1.3, d.py - 1.3, 2.6, 2.6);
    }
    ctx.restore();
  }

  const select = d3.select("#sport-select").on("change", function () { state.sport = +this.value; update(); });
  const markSex = segButtons("#bodies [data-sex]", "sex", v => { state.sex = +v; update(); });
  d3.select("#medal-only").on("change", function () { state.medalOnly = this.checked; update(); });
  const markPreset = segButtons("#bodies [data-bp]", "bp", v => {
    const [name, sex] = v.split("|");
    Object.assign(state, { sport: sportIx.get(name), sex: +sex, medalOnly: false });
    d3.select("#medal-only").property("checked", false);
    update();
  });

  function update() {
    markSex(state.sex);
    markPreset(`${sports[state.sport].name}|${state.sex}`);
    const cs = centroids();
    const available = new Set(bodies.cells.filter(c => c[1] === state.sex).map(c => c[0]));
    // Some sports only exist for one sex (e.g. softball); fall back to the biggest sport.
    if (!available.has(state.sport)) state.sport = d3.greatest(cs, c => c.n)?.s ?? state.sport;
    select.selectAll("option").data(sports.map((s, i) => ({ ...s, i })).filter(s => available.has(s.i)), d => d.i)
      .join("option").attr("value", d => d.i).text(d => d.name);
    select.property("value", state.sport);
    draw();

    const sel = cs.find(c => c.s === state.sport);
    const label = new Set([state.sport,
      d3.least(cs, c => c.h)?.s, d3.greatest(cs, c => c.h)?.s, d3.greatest(cs, c => c.w)?.s]);
    const ordered = [...cs].sort((a, b) => (a.s === state.sport) - (b.s === state.sport));
    centroidG.selectAll("g.centroid").data(ordered, d => d.s).join(enter => {
      const g = enter.append("g").attr("class", "centroid");
      g.append("circle"); g.append("text");
      return g;
    }).order()
      .classed("on", d => d.s === state.sport)
      .attr("transform", d => `translate(${x(d.h)},${y(d.w)})`)
      .on("mousemove", (event, d) => showTip(event, `<div class="dim">${sports[d.s].name}, ${SEX[state.sex]}</div>
        <b>${d.h.toFixed(0)} cm · ${d.w.toFixed(0)} kg</b>
        <div class="dim">average of ${fmtInt(d.n)} ${state.medalOnly ? "medalists" : "athletes"} since 1960</div>`))
      .on("mouseleave", hideTip)
      .on("click", (event, d) => { state.sport = d.s; update(); })
      .call(g => g.select("circle").attr("r", d => d.s === state.sport ? 7 : 4.2)
        .attr("fill", d => d.s === state.sport ? SEASON_COLOR[sports[d.s].season] : "#fff"))
      .call(g => g.select("text").attr("x", 9).attr("dy", "0.32em")
        .text(d => label.has(d.s) ? sports[d.s].name : ""));

    trend(sel);
  }

  // Side panel: the selected sport's average height at each Games, against all sports.
  const TW = 340, TH = 250, TM = { t: 14, r: 70, b: 28, l: 40 };
  const tsvg = d3.select("#trend-chart").append("svg").attr("viewBox", `0 0 ${TW} ${TH}`);
  const tx = d3.scaleLinear().range([TM.l, TW - TM.r]);
  const ty = d3.scaleLinear().range([TH - TM.b, TM.t]);
  const txAxis = tsvg.append("g").attr("class", "axis").attr("transform", `translate(0,${TH - TM.b})`);
  const tyAxis = tsvg.append("g").attr("class", "axis").attr("transform", `translate(${TM.l},0)`);
  const tplot = tsvg.append("g");
  const allTrend = (sex, season) => d3.rollups(bodies.trend.filter(r => r[1] === sex && sports[r[0]].season === season), v => d3.sum(v, r => r[3] * r[4]) / d3.sum(v, r => r[4]), r => r[2])
    .map(([Year, h]) => ({ Year, h })).sort((a, b) => a.Year - b.Year);

  function trend(sel) {
    const sport = sports[state.sport];
    const color = SEASON_COLOR[sport.season];
    const pts = bodies.trend.filter(r => r[0] === state.sport && r[1] === state.sex).map(r => ({ Year: r[2], h: r[3], n: r[4] }));
    const span = d3.extent(pts, d => d.Year);
    const base = allTrend(state.sex, sport.season).filter(d => d.Year >= span[0] && d.Year <= span[1]);
    d3.select("#trend-title").text(`${sport.name}, ${SEX[state.sex]}: average height`);
    tx.domain(span[0] === span[1] ? [span[0] - 4, span[1] + 4] : span);
    ty.domain([d3.min(pts.concat(base), d => d.h) - 2, d3.max(pts.concat(base), d => d.h) + 2]).nice();
    txAxis.call(d3.axisBottom(tx).ticks(5).tickFormat(d3.format("d")));
    tyAxis.call(d3.axisLeft(ty).ticks(5));
    const ln = d3.line().x(d => tx(d.Year)).y(d => ty(d.h));
    tplot.selectAll("path.t-all").data([base]).join("path").attr("class", "t-all series").attr("stroke", "#a0a0a6").attr("d", ln);
    tplot.selectAll("path.t-sport").data([pts]).join("path").attr("class", "t-sport series").attr("stroke", color).attr("d", ln);
    tplot.selectAll("circle.dot").data(pts, d => d.Year).join("circle").attr("class", "dot").attr("r", 3)
      .attr("fill", color).attr("cx", d => tx(d.Year)).attr("cy", d => ty(d.h))
      .on("mousemove", (event, d) => showTip(event, `<div class="dim">${d.Year} · ${sport.name}, ${SEX[state.sex]}</div>
        <b>${d.h.toFixed(1)} cm</b><div class="dim">average of ${d.n} measured athletes</div>`))
      .on("mouseleave", hideTip);
    const first = pts[0], last = pts.at(-1);
    const labels = [
      { key: "s", text: `${last.h.toFixed(0)} cm`, y: ty(last.h), color },
      ...(base.length ? [{ key: "a", text: "all sports", y: ty(base.at(-1).h), color: "#8a8a90" }] : []),
    ].sort((a, b) => a.y - b.y);
    if (labels.length === 2 && labels[1].y - labels[0].y < 13) labels[1].y = labels[0].y + 13;
    tplot.selectAll("text.end-label").data(labels, d => d.key).join("text").attr("class", "end-label")
      .attr("x", TW - TM.r + 5).attr("y", d => d.y).attr("dy", "0.32em").attr("fill", d => d.color).text(d => d.text);
    tplot.selectAll("text.start-label").data([first]).join("text").attr("class", "start-label end-label")
      .attr("x", tx(first.Year) + 4).attr("y", ty(first.h) + (last.h >= first.h ? 16 : -9)).attr("fill", color).text(`${first.h.toFixed(0)} cm`);

    const avgH = d3.sum(base, d => d.h) / (base.length || 1);
    const diff = last.h - first.h;
    d3.select("#body-readout").html(sel
      ? `Since 1960: <b>${fmtInt(sel.n)}</b> ${state.medalOnly ? "medalists" : "athletes"}, averaging <b>${sel.h.toFixed(0)} cm</b> and <b>${sel.w.toFixed(0)} kg</b>.
         From ${first.Year} to ${last.Year} the average ${diff >= 0 ? "rose" : "fell"} by <b>${Math.abs(diff).toFixed(1)} cm</b>.
         The grey line is the average across all ${sport.season.toLowerCase()} sports (${avgH.toFixed(0)} cm over the same years).`
      : "Too few measured athletes to show this sport's average.");
  }

  update();
}

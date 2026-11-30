"""Aggregate the 120-years-of-Olympic-history data into small JSON files for the D3 page.

Input:  raw/athlete_events.csv, raw/noc_regions.csv
        (Kaggle "120 years of Olympic history: athletes and results", mirrored at
        github.com/rgriff23/Olympic_history by the dataset's author)
Output: docs/data/games.json    one row per Games: athletes, women's share, medal-winning countries
        docs/data/medals.json   medals per country per Games (team medals counted once)
        docs/data/bodies.json   athlete heights and weights by sport (1960-2016), and mean height per Games
"""
import json
import pandas as pd

ev = pd.read_csv("raw/athlete_events.csv")
noc = pd.read_csv("raw/noc_regions.csv", lineterminator="\r")

# Countries that no longer exist keep their own code (as in the data); give them readable names.
names = {r.NOC: (r.notes if isinstance(r.notes, str) else r.region) for r in noc.itertuples()}
names.update({"URS": "Soviet Union", "GDR": "East Germany", "FRG": "West Germany",
              "EUN": "Unified Team (1992)", "TCH": "Czechoslovakia", "GER": "Germany",
              "RUS": "Russia", "GBR": "Great Britain", "USA": "United States", "KOR": "South Korea",
              "CHN": "China"})

# The 1906 Intercalated Games are not recognised by the IOC; drop them like most medal tables do.
ev = ev[ev.Games != "1906 Summer"]

# ---- one row per Games ----
# An athlete can enter several events at one Games, so count each person once per Games.
people = ev.drop_duplicates(["ID", "Games"])
games = (people.groupby(["Year", "Season"])
         .agg(athletes=("ID", "size"), women=("Sex", lambda s: int((s == "F").sum())),
              countries=("NOC", "nunique"), city=("City", "first"))
         .reset_index())
games["womenShare"] = (games.women / games.athletes).round(4)

# ---- medals per country per Games ----
# A team gold is one row per player; count it once per (Games, event, country, medal).
medal_rows = ev.dropna(subset=["Medal"]).drop_duplicates(["Games", "Event", "NOC", "Medal"])
medals = (medal_rows.groupby(["Year", "Season", "NOC", "Medal"]).size()
          .unstack("Medal", fill_value=0).reset_index())
for m in ["Gold", "Silver", "Bronze"]:
    medals[m] = medals.get(m, 0)
medals["total"] = medals.Gold + medals.Silver + medals.Bronze

# How spread out the medals are at each Games: how many countries won any medal, how many medals
# were awarded, and what share the ten biggest winners took.
spread = (medals.groupby(["Year", "Season"])
          .apply(lambda g: pd.Series({
              "medalNations": int((g.total > 0).sum()),
              "medalsAwarded": int(g.total.sum()),
              "top10Share": round(g.total.nlargest(10).sum() / g.total.sum(), 4)}), include_groups=False)
          .reset_index())
games = games.merge(spread, on=["Year", "Season"], how="left")
for c in ["medalNations", "medalsAwarded"]:
    games[c] = games[c].astype(int)
totals = medals.groupby("NOC").total.sum().sort_values(ascending=False)

# Which Games each country sent athletes to, so the page can tell "won 0" from "did not compete".
competed = {season: {n: sorted(int(y) for y in g.Year.unique()) for n, g in grp.groupby("NOC")}
            for season, grp in people.groupby("Season")}

out = "docs/data/"
json.dump(games.to_dict("records"), open(out + "games.json", "w"))
json.dump({
    "countries": [{"noc": n, "name": names.get(n, n), "total": int(t)} for n, t in totals.items()],
    "competed": competed,
    "rows": medals[["Year", "Season", "NOC", "Gold", "Silver", "Bronze", "total"]].to_dict("records"),
}, open(out + "medals.json", "w"))

# ---- body types ----
# One row per athlete per sport (latest Games they entered it), keeping only measured athletes.
# Heights and weights are sparse before 1960, so the scatter plot uses 1960-2016 only.
measured = (ev.dropna(subset=["Height", "Weight"]).sort_values("Year")
            .assign(medal=lambda d: d.Medal.notna())
            .groupby(["ID", "Sport"], as_index=False)
            .agg(Sex=("Sex", "last"), Height=("Height", "last"), Weight=("Weight", "last"),
                 Year=("Year", "last"), Season=("Season", "last"), medal=("medal", "max")))
modern = measured[measured.Year >= 1960].copy()
modern["w"] = modern.Weight.round().astype(int)
modern["h"] = modern.Height.round().astype(int)
# Sports with too few measured athletes make noisy averages; keep those with at least 100 of a sex.
size = modern.groupby(["Sport", "Sex"]).size()
keep = size[size >= 100].reset_index()[["Sport", "Sex"]]
modern = modern.merge(keep, on=["Sport", "Sex"])
sports = sorted(modern.Sport.unique())
sport_ix = {s: i for i, s in enumerate(sports)}
# Many athletes share the same rounded height and weight, so store each (sport, sex, medal, h, w) once with a count.
cells = (modern.groupby(["Sport", "Sex", "medal", "h", "w"]).size().reset_index(name="n"))
season = modern.groupby("Sport").Season.agg(lambda s: s.mode()[0]).to_dict()

# Mean height per Games for each sport and sex (all years), where at least 10 athletes were measured.
people_h = ev.dropna(subset=["Height"]).drop_duplicates(["ID", "Games", "Sport"])
trend = (people_h.groupby(["Sport", "Sex", "Year"]).Height.agg(["mean", "size"]).reset_index())
trend = trend[(trend["size"] >= 10) & trend.Sport.isin(sports)]

json.dump({
    "sports": [{"name": s, "season": season[s]} for s in sports],
    # columns: sport index, sex (0 = women, 1 = men), medalist (0/1), height cm, weight kg, athletes
    "cells": [[sport_ix[r.Sport], int(r.Sex == "M"), int(r.medal), int(r.h), int(r.w), int(r.n)]
              for r in cells.itertuples()],
    "trend": [[sport_ix[r.Sport], int(r.Sex == "M"), int(r.Year), round(r[4], 1), int(r[5])]
              for r in trend.itertuples()],
}, open(out + "bodies.json", "w"), separators=(",", ":"))

print(games.tail(3).to_string())
print("top 10:", [(n, int(t)) for n, t in totals.head(10).items()])
print("rows: games", len(games), "medal rows", len(medals))
print("bodies: athletes", len(modern), "cells", len(cells), "sports", len(sports), "trend rows", len(trend))

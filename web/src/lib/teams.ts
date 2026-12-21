/** The league's 32 clubs by division, as aligned in config/leagues/nhl-2026-27.toml.
 * Kept here so the footer and search can list every team before any data loads. */
export const DIVISIONS = [
  {
    name: "Atlantic",
    conference: "Eastern",
    teams: [
      ["BOS", "Boston Bruins"],
      ["BUF", "Buffalo Sabres"],
      ["DET", "Detroit Red Wings"],
      ["FLA", "Florida Panthers"],
      ["MTL", "Montreal Canadiens"],
      ["OTT", "Ottawa Senators"],
      ["TBL", "Tampa Bay Lightning"],
      ["TOR", "Toronto Maple Leafs"],
    ],
  },
  {
    name: "Metropolitan",
    conference: "Eastern",
    teams: [
      ["CAR", "Carolina Hurricanes"],
      ["CBJ", "Columbus Blue Jackets"],
      ["NJD", "New Jersey Devils"],
      ["NYI", "New York Islanders"],
      ["NYR", "New York Rangers"],
      ["PHI", "Philadelphia Flyers"],
      ["PIT", "Pittsburgh Penguins"],
      ["WSH", "Washington Capitals"],
    ],
  },
  {
    name: "Central",
    conference: "Western",
    teams: [
      ["CHI", "Chicago Blackhawks"],
      ["COL", "Colorado Avalanche"],
      ["DAL", "Dallas Stars"],
      ["MIN", "Minnesota Wild"],
      ["NSH", "Nashville Predators"],
      ["STL", "St. Louis Blues"],
      ["UTA", "Utah Mammoth"],
      ["WPG", "Winnipeg Jets"],
    ],
  },
  {
    name: "Pacific",
    conference: "Western",
    teams: [
      ["ANA", "Anaheim Ducks"],
      ["CGY", "Calgary Flames"],
      ["EDM", "Edmonton Oilers"],
      ["LAK", "Los Angeles Kings"],
      ["SEA", "Seattle Kraken"],
      ["SJS", "San Jose Sharks"],
      ["VAN", "Vancouver Canucks"],
      ["VGK", "Vegas Golden Knights"],
    ],
  },
] as const;

export const TEAMS = DIVISIONS.flatMap((d) =>
  d.teams.map(([abbrev, name]) => ({ abbrev, name, division: d.name })),
);

/** Primary colors, matching the api's. Kept here so a team's header is painted
 * on the first frame instead of changing color when the data arrives. */
export const TEAM_COLOR: Record<string, string> = {
  ANA: "#fc4c02",
  BOS: "#ffb81c",
  BUF: "#003087",
  CAR: "#ce1126",
  CBJ: "#002654",
  CGY: "#c8102e",
  CHI: "#cf0a2c",
  COL: "#6f263d",
  DAL: "#006847",
  DET: "#ce1126",
  EDM: "#041e42",
  FLA: "#041e42",
  LAK: "#111111",
  MIN: "#154734",
  MTL: "#af1e2d",
  NJD: "#ce1126",
  NSH: "#ffb81c",
  NYI: "#00539b",
  NYR: "#0038a8",
  OTT: "#c52032",
  PHI: "#f74902",
  PIT: "#fcb514",
  SEA: "#001628",
  SJS: "#006d75",
  STL: "#002f87",
  TBL: "#002868",
  TOR: "#00205b",
  UTA: "#6cace4",
  VAN: "#00205b",
  VGK: "#b4975a",
  WPG: "#041e42",
  WSH: "#c8102e",
};

// Reads team lists and match schedules from The Blue Alliance.
//
// This key is visible to anyone who opens the site, so use a read-only key made
// for this site alone. Get one at https://www.thebluealliance.com/account
// While it is empty, team lookups are off and the site contacts no other server.
const TBA_KEY = "";

const tba = {
  event: null,
  teams: null,
  schedule: null,

  async load(eventCode) {
    this.event = eventCode;
    this.teams = null;
    this.schedule = null;
    if (!TBA_KEY || !/^\d{4}[a-z0-9]+$/.test(eventCode)) return;

    const get = async (what) => {
      try {
        const res = await fetch(`https://www.thebluealliance.com/api/v3/event/${eventCode}/${what}/simple`, {
          headers: { "X-TBA-Auth-Key": TBA_KEY },
        });
        if (!res.ok) return null;
        const list = await res.json();
        return Array.isArray(list) ? list : null;
      } catch {
        return null; // Offline is normal at events. The form works without lookups.
      }
    };
    const [teams, schedule] = await Promise.all([get("teams"), get("matches")]);
    if (this.event !== eventCode) return; // A newer request replaced this one.
    this.teams = teams;
    this.schedule = schedule;
  },

  // undefined: no team list loaded. null: list loaded, team not in it.
  teamName(number) {
    if (!this.teams || !this.teams.length) return undefined;
    const team = this.teams.find((t) => t.key === `frc${number}`);
    return team ? team.nickname : null;
  },

  // robot is a position code such as "r1" or "b3".
  teamAt(level, match, robot) {
    if (!this.schedule || !match || !/^[rb][1-3]$/.test(robot)) return null;
    // Playoffs are double elimination: semifinal N is "sfNm1", final N is "f1mN".
    const id = level === "sf" ? `sf${match}m1` : level === "f" ? `f1m${match}` : `${level}${match}`;
    const found = this.schedule.find((m) => m.key === `${this.event}_${id}`);
    const side = robot[0] === "r" ? "red" : "blue";
    const key = found?.alliances?.[side]?.team_keys?.[Number(robot[1]) - 1];
    return key ? key.replace("frc", "") : null;
  },
};

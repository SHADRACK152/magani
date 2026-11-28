/**
 * Magani — 5-Table Synthetic Healthcare Dataset Ingestion & Macro Scorecard Engine
 * Star schema: fact_health_performance & workforce join directly to country (country_id),
 * date (date_id), and health_system (system_id). No secondary filter path from
 * health_system.country_id -> country.country_id is used.
 */

export const SYNTHETIC_FOOTER_LABEL =
  "Synthetic Case Study Data • Simulated 32-country / 212-region dataset (2018 Q1–2024 Q4); not real-world evidence.";

export interface CountryRow {
  country_id: number;
  iso3: string;
  country_name: string;
  who_region: string;
  income_group: string;
  is_oecd_member: boolean;
  is_eu_member: boolean;
  healthcare_model: string;
  population_millions: number;
}

export interface DateRow {
  date_id: number;
  quarter_start_date: string;
  quarter_end_date: string;
  year: number;
  quarter: number;
  year_quarter: string;
  uk_fiscal_year: string;
  pandemic_phase: string;
  is_acute_pandemic: boolean;
}

export interface HealthSystemRow {
  system_id: number;
  country_id: number; // kept on record, never used as secondary filter path
  system_code: string;
  system_name: string;
  area_type: string;
  population_thousands: number;
  hospitals_count: number;
}

export interface FactPerfRow {
  perf_id: number;
  system_id: number;
  country_id: number;
  date_id: number;
  beds_per_1000: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  excess_mortality_per_100k: number;
  mortality_per_1000: number;
  readmission_30d_pct: number;
  avg_length_of_stay_days: number;
  cardiovascular_prevalence_pct: number;
  diabetes_prevalence_pct: number;
  cancer_incidence_per_100k: number;
  respiratory_illness_pct: number;
  health_spend_per_capita_usd: number;
}

export interface WorkforceRow {
  workforce_id: number;
  system_id: number;
  country_id: number;
  date_id: number; // points to Q4 of survey_year (annual snapshot)
  survey_year: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  international_recruit_pct: number;
}

export interface PhaseSummary {
  phase: string;
  avgIcuPct: number;
  avgEd4hrPct: number;
  avgRespiratoryPct: number;
  avgElectiveWaitWeeks: number;
  rowCount: number;
}

export interface KenyaNigeriaRegionBridge {
  systemId: number;
  iso3: "KEN" | "NGA";
  countryName: string;
  systemCode: string;
  systemName: string;
  areaType: string;
  populationThousands: number;
  hospitalsCount: number;
  latestBedsPer1000: number;
  latestIcuPct: number;
  latestAlosDays: number;
  latestBurnout: number;
  latestVacancyPct: number;
}

export interface MacroScorecardAnalytics {
  source: "bundled" | "uploaded" | "cached";
  loadedAt: string;
  counts: {
    countries: number;
    quarters: number;
    systems: number;
    factPerf: number;
    workforce: number;
  };
  phaseComparisons: PhaseSummary[];
  lowestEdQuarter: { yearQuarter: string; ed4hrPct: number } | null;
  elective2019vs2021: { country: string; iso3: string; wait2019: number; wait2021: number; delta: number }[];
  nordicGermanyPost2021: { country: string; iso3: string; avgWaitPost2021: number }[];
  ukVsEuWaits: { ukAvgWait: number; euAvgWait: number };
  ukVsEuSpendOverall: { ukSpend: number; euSpend: number };
  ukVsEuSpendByYear: { year: number; ukSpend: number; euSpend: number }[];
  workforcePeakBurnout: { year: number; avgBurnout: number } | null;
  vacancyBurnoutCorrelation: number;
  ukVsEuVacancy: { ukVacancy: number; euVacancy: number };
  post2022BurnoutChange: { ukDelta: number; otherHighIncomeDelta: number };
  whoCardioDiabetes: { whoRegion: string; cardioPct: number; diabetesPct: number }[];
  cancerHighVsLowIncome: { highIncomeRate: number; lowIncomeRate: number };
  kenyaNigeriaRegions: KenyaNigeriaRegionBridge[];
}

function parseBoolStrict(val: string | undefined): boolean {
  const clean = (val ?? "").trim().toUpperCase();
  if (clean === "TRUE") return true;
  if (clean === "FALSE") return false;
  return false;
}

function parseCsvRows(rawText: string): Record<string, string>[] {
  const cleanText = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleanText) return [];
  const lines = cleanText.split(/\r?\n/);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        result.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitLine(lines[0]);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = splitLine(lines[i]);
    const rec: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      rec[headers[j]] = cols[j] ?? "";
    }
    rows.push(rec);
  }
  return rows;
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const meanX = avg(xs);
  const meanY = avg(ys);
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  return denom === 0 ? 0 : round2(num / denom);
}

export function computeMacroScorecard(
  csvTexts: {
    country: string;
    date: string;
    health_system: string;
    fact_health_performance: string;
    workforce: string;
  },
  source: "bundled" | "uploaded" | "cached" = "bundled"
): MacroScorecardAnalytics {
  const countries: CountryRow[] = parseCsvRows(csvTexts.country).map((r) => ({
    country_id: Number(r.country_id),
    iso3: r.iso3,
    country_name: r.country_name,
    who_region: r.who_region,
    income_group: r.income_group,
    is_oecd_member: parseBoolStrict(r.is_oecd_member),
    is_eu_member: parseBoolStrict(r.is_eu_member),
    healthcare_model: r.healthcare_model,
    population_millions: Number(r.population_millions) || 0,
  }));

  const dates: DateRow[] = parseCsvRows(csvTexts.date).map((r) => ({
    date_id: Number(r.date_id),
    quarter_start_date: r.quarter_start_date,
    quarter_end_date: r.quarter_end_date,
    year: Number(r.year),
    quarter: Number(r.quarter),
    year_quarter: r.year_quarter,
    uk_fiscal_year: r.uk_fiscal_year,
    pandemic_phase: r.pandemic_phase,
    is_acute_pandemic: parseBoolStrict(r.is_acute_pandemic),
  }));

  const systems: HealthSystemRow[] = parseCsvRows(csvTexts.health_system).map((r) => ({
    system_id: Number(r.system_id),
    country_id: Number(r.country_id),
    system_code: r.system_code,
    system_name: r.system_name,
    area_type: r.area_type,
    population_thousands: Number(r.population_thousands) || 0,
    hospitals_count: Number(r.hospitals_count) || 0,
  }));

  const facts: FactPerfRow[] = parseCsvRows(csvTexts.fact_health_performance).map((r) => ({
    perf_id: Number(r.perf_id),
    system_id: Number(r.system_id),
    country_id: Number(r.country_id),
    date_id: Number(r.date_id),
    beds_per_1000: Number(r.beds_per_1000) || 0,
    icu_occupancy_pct: Number(r.icu_occupancy_pct) || 0,
    ed_4hr_pct: Number(r.ed_4hr_pct) || 0,
    elective_wait_weeks: Number(r.elective_wait_weeks) || 0,
    excess_mortality_per_100k: Number(r.excess_mortality_per_100k) || 0,
    mortality_per_1000: Number(r.mortality_per_1000) || 0,
    readmission_30d_pct: Number(r.readmission_30d_pct) || 0,
    avg_length_of_stay_days: Number(r.avg_length_of_stay_days) || 0,
    cardiovascular_prevalence_pct: Number(r.cardiovascular_prevalence_pct) || 0,
    diabetes_prevalence_pct: Number(r.diabetes_prevalence_pct) || 0,
    cancer_incidence_per_100k: Number(r.cancer_incidence_per_100k) || 0,
    respiratory_illness_pct: Number(r.respiratory_illness_pct) || 0,
    health_spend_per_capita_usd: Number(r.health_spend_per_capita_usd) || 0,
  }));

  const workforces: WorkforceRow[] = parseCsvRows(csvTexts.workforce).map((r) => ({
    workforce_id: Number(r.workforce_id),
    system_id: Number(r.system_id),
    country_id: Number(r.country_id),
    date_id: Number(r.date_id),
    survey_year: Number(r.survey_year),
    doctors_per_1000: Number(r.doctors_per_1000) || 0,
    nurses_per_1000: Number(r.nurses_per_1000) || 0,
    vacancy_rate_pct: Number(r.vacancy_rate_pct) || 0,
    burnout_index: Number(r.burnout_index) || 0,
    international_recruit_pct: Number(r.international_recruit_pct) || 0,
  }));

  // Star-schema lookup maps (fact/workforce -> country_id, date_id, system_id)
  const countryById = new Map(countries.map((c) => [c.country_id, c]));
  const dateById = new Map(dates.map((d) => [d.date_id, d]));
  const systemById = new Map(systems.map((s) => [s.system_id, s]));

  // 1. Pandemic Phase Comparisons
  const phaseOrder = ["Pre-Pandemic", "Acute Pandemic", "Recovery", "Post-Pandemic"];
  const phaseGroups = new Map<string, FactPerfRow[]>();
  for (const f of facts) {
    const d = dateById.get(f.date_id);
    if (!d) continue;
    const list = phaseGroups.get(d.pandemic_phase) ?? [];
    list.push(f);
    phaseGroups.set(d.pandemic_phase, list);
  }
  const phaseComparisons: PhaseSummary[] = Array.from(phaseGroups.entries())
    .sort((a, b) => {
      const ia = phaseOrder.indexOf(a[0]);
      const ib = phaseOrder.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([phase, list]) => ({
      phase,
      avgIcuPct: round1(avg(list.map((r) => r.icu_occupancy_pct))),
      avgEd4hrPct: round1(avg(list.map((r) => r.ed_4hr_pct))),
      avgRespiratoryPct: round1(avg(list.map((r) => r.respiratory_illness_pct))),
      avgElectiveWaitWeeks: round1(avg(list.map((r) => r.elective_wait_weeks))),
      rowCount: list.length,
    }));

  // Lowest ED 4hr quarter
  const edByQuarter = new Map<string, number[]>();
  for (const f of facts) {
    const d = dateById.get(f.date_id);
    if (!d) continue;
    const arr = edByQuarter.get(d.year_quarter) ?? [];
    arr.push(f.ed_4hr_pct);
    edByQuarter.set(d.year_quarter, arr);
  }
  let lowestEdQuarter: { yearQuarter: string; ed4hrPct: number } | null = null;
  for (const [yq, vals] of edByQuarter.entries()) {
    const m = round1(avg(vals));
    if (!lowestEdQuarter || m < lowestEdQuarter.ed4hrPct) {
      lowestEdQuarter = { yearQuarter: yq, ed4hrPct: m };
    }
  }

  // 2. Elective backlog: 2019 vs 2021 by country
  const waitByCountryYear = new Map<string, number[]>();
  for (const f of facts) {
    const c = countryById.get(f.country_id);
    const d = dateById.get(f.date_id);
    if (!c || !d) continue;
    const k = `${c.iso3}|${d.year}`;
    const arr = waitByCountryYear.get(k) ?? [];
    arr.push(f.elective_wait_weeks);
    waitByCountryYear.set(k, arr);
  }
  const elective2019vs2021 = countries
    .map((c) => {
      const w19 = round1(avg(waitByCountryYear.get(`${c.iso3}|2019`) ?? []));
      const w21 = round1(avg(waitByCountryYear.get(`${c.iso3}|2021`) ?? []));
      return {
        country: c.country_name,
        iso3: c.iso3,
        wait2019: w19,
        wait2021: w21,
        delta: round1(w21 - w19),
      };
    })
    .sort((a, b) => b.delta - a.delta);

  // Post-2021 waits for SWE, NOR, DNK, FIN, DEU
  const focusIso3 = ["SWE", "NOR", "DNK", "FIN", "DEU"];
  const nordicGermanyPost2021 = focusIso3
    .map((iso3) => {
      const c = countries.find((x) => x.iso3 === iso3);
      const vals = facts
        .filter((f) => {
          const fc = countryById.get(f.country_id);
          const fd = dateById.get(f.date_id);
          return fc?.iso3 === iso3 && fd && fd.year >= 2022;
        })
        .map((f) => f.elective_wait_weeks);
      return {
        country: c?.country_name ?? iso3,
        iso3,
        avgWaitPost2021: round1(avg(vals)),
      };
    })
    .filter((r) => r.avgWaitPost2021 > 0);

  // UK vs EU member waits & spending
  const ukFacts = facts.filter((f) => countryById.get(f.country_id)?.iso3 === "GBR");
  const euFacts = facts.filter((f) => countryById.get(f.country_id)?.is_eu_member === true);

  const ukVsEuWaits = {
    ukAvgWait: round1(avg(ukFacts.map((f) => f.elective_wait_weeks))),
    euAvgWait: round1(avg(euFacts.map((f) => f.elective_wait_weeks))),
  };

  const ukVsEuSpendOverall = {
    ukSpend: Math.round(avg(ukFacts.map((f) => f.health_spend_per_capita_usd))),
    euSpend: Math.round(avg(euFacts.map((f) => f.health_spend_per_capita_usd))),
  };

  const years = [...new Set(dates.map((d) => d.year))].sort((a, b) => a - b);
  const ukVsEuSpendByYear = years.map((year) => {
    const ukY = ukFacts.filter((f) => dateById.get(f.date_id)?.year === year);
    const euY = euFacts.filter((f) => dateById.get(f.date_id)?.year === year);
    return {
      year,
      ukSpend: Math.round(avg(ukY.map((f) => f.health_spend_per_capita_usd))),
      euSpend: Math.round(avg(euY.map((f) => f.health_spend_per_capita_usd))),
    };
  });

  // 3. Workforce strain (annual Q4 snapshots)
  const burnoutByYear = new Map<number, number[]>();
  for (const w of workforces) {
    const arr = burnoutByYear.get(w.survey_year) ?? [];
    arr.push(w.burnout_index);
    burnoutByYear.set(w.survey_year, arr);
  }
  let workforcePeakBurnout: { year: number; avgBurnout: number } | null = null;
  for (const [yr, vals] of burnoutByYear.entries()) {
    const m = round2(avg(vals));
    if (!workforcePeakBurnout || m > workforcePeakBurnout.avgBurnout) {
      workforcePeakBurnout = { year: yr, avgBurnout: m };
    }
  }

  const vacancyBurnoutCorrelation = pearsonCorrelation(
    workforces.map((w) => w.vacancy_rate_pct),
    workforces.map((w) => w.burnout_index)
  );

  const ukWorkforce = workforces.filter((w) => countryById.get(w.country_id)?.iso3 === "GBR");
  const euWorkforce = workforces.filter((w) => countryById.get(w.country_id)?.is_eu_member === true);
  const ukVsEuVacancy = {
    ukVacancy: round1(avg(ukWorkforce.map((w) => w.vacancy_rate_pct))),
    euVacancy: round1(avg(euWorkforce.map((w) => w.vacancy_rate_pct))),
  };

  const uk22 = avg(ukWorkforce.filter((w) => w.survey_year === 2022).map((w) => w.burnout_index));
  const ukPost22 = avg(ukWorkforce.filter((w) => w.survey_year > 2022).map((w) => w.burnout_index));
  const otherHi = workforces.filter((w) => {
    const c = countryById.get(w.country_id);
    return c && c.iso3 !== "GBR" && c.income_group.toLowerCase().includes("high");
  });
  const otherHi22 = avg(otherHi.filter((w) => w.survey_year === 2022).map((w) => w.burnout_index));
  const otherHiPost22 = avg(otherHi.filter((w) => w.survey_year > 2022).map((w) => w.burnout_index));
  const post2022BurnoutChange = {
    ukDelta: round2(ukPost22 - uk22),
    otherHighIncomeDelta: round2(otherHiPost22 - otherHi22),
  };

  // 4. Long-running disease trends by WHO region
  const whoGroups = new Map<string, FactPerfRow[]>();
  for (const f of facts) {
    const c = countryById.get(f.country_id);
    if (!c) continue;
    const arr = whoGroups.get(c.who_region) ?? [];
    arr.push(f);
    whoGroups.set(c.who_region, arr);
  }
  const whoCardioDiabetes = Array.from(whoGroups.entries()).map(([whoRegion, list]) => ({
    whoRegion,
    cardioPct: round1(avg(list.map((f) => f.cardiovascular_prevalence_pct))),
    diabetesPct: round1(avg(list.map((f) => f.diabetes_prevalence_pct))),
  }));

  const hiFacts = facts.filter((f) => countryById.get(f.country_id)?.income_group.toLowerCase().includes("high"));
  const liFacts = facts.filter((f) => countryById.get(f.country_id)?.income_group.toLowerCase().includes("low"));
  const cancerHighVsLowIncome = {
    highIncomeRate: round1(avg(hiFacts.map((f) => f.cancer_incidence_per_100k))),
    lowIncomeRate: round1(avg(liFacts.map((f) => f.cancer_incidence_per_100k))),
  };

  // 5. Operational Bridge to Kenya (KEN, 4 regions) & Nigeria (NGA, 4 regions)
  const latestDateId = dates.reduce((max, d) => (d.date_id > max ? d.date_id : max), 0);
  const kenNgaFacts = facts.filter((f) => {
    const c = countryById.get(f.country_id);
    return c && (c.iso3 === "KEN" || c.iso3 === "NGA");
  });
  const kenNgaSystemIds = [...new Set(kenNgaFacts.map((f) => f.system_id))];
  const kenyaNigeriaRegions: KenyaNigeriaRegionBridge[] = kenNgaSystemIds
    .map((sysId) => {
      const sysFacts = kenNgaFacts.filter((f) => f.system_id === sysId);
      const latestFact =
        sysFacts.find((f) => f.date_id === latestDateId) ?? sysFacts[sysFacts.length - 1];
      const sysWork = workforces.filter((w) => w.system_id === sysId);
      const latestWork = sysWork[sysWork.length - 1];
      const sys = systemById.get(sysId);
      const c = latestFact ? countryById.get(latestFact.country_id) : undefined;
      if (!sys || !c) return null;
      return {
        systemId: sysId,
        iso3: c.iso3 as "KEN" | "NGA",
        countryName: c.country_name,
        systemCode: sys.system_code,
        systemName: sys.system_name,
        areaType: sys.area_type,
        populationThousands: sys.population_thousands,
        hospitalsCount: sys.hospitals_count,
        latestBedsPer1000: round1(latestFact?.beds_per_1000 ?? 0),
        latestIcuPct: round1(latestFact?.icu_occupancy_pct ?? 0),
        latestAlosDays: round1(latestFact?.avg_length_of_stay_days ?? 0),
        latestBurnout: round2(latestWork?.burnout_index ?? 0),
        latestVacancyPct: round1(latestWork?.vacancy_rate_pct ?? 0),
      };
    })
    .filter((x): x is KenyaNigeriaRegionBridge => x !== null)
    .sort((a, b) => a.iso3.localeCompare(b.iso3) || a.systemCode.localeCompare(b.systemCode));

  return {
    source,
    loadedAt: new Date().toISOString(),
    counts: {
      countries: countries.length,
      quarters: dates.length,
      systems: systems.length,
      factPerf: facts.length,
      workforce: workforces.length,
    },
    phaseComparisons,
    lowestEdQuarter,
    elective2019vs2021,
    nordicGermanyPost2021,
    ukVsEuWaits,
    ukVsEuSpendOverall,
    ukVsEuSpendByYear,
    workforcePeakBurnout,
    vacancyBurnoutCorrelation,
    ukVsEuVacancy,
    post2022BurnoutChange,
    whoCardioDiabetes,
    cancerHighVsLowIncome,
    kenyaNigeriaRegions,
  };
}

const CACHE_KEY = "magani-synthetic-scorecard-v1";

export function loadCachedScorecard(): MacroScorecardAnalytics | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return { ...(JSON.parse(raw) as MacroScorecardAnalytics), source: "cached" };
  } catch {
    return null;
  }
}

export function saveCachedScorecard(data: MacroScorecardAnalytics): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export async function fetchBundledSyntheticDataset(): Promise<MacroScorecardAnalytics> {
  const base = "/data/synthetic";
  const [country, date, health_system, fact_health_performance, workforce] = await Promise.all([
    fetch(`${base}/country.csv`).then((r) => {
      if (!r.ok) throw new Error("country.csv failed");
      return r.text();
    }),
    fetch(`${base}/date.csv`).then((r) => {
      if (!r.ok) throw new Error("date.csv failed");
      return r.text();
    }),
    fetch(`${base}/health_system.csv`).then((r) => {
      if (!r.ok) throw new Error("health_system.csv failed");
      return r.text();
    }),
    fetch(`${base}/fact_health_performance.csv`).then((r) => {
      if (!r.ok) throw new Error("fact_health_performance.csv failed");
      return r.text();
    }),
    fetch(`${base}/workforce.csv`).then((r) => {
      if (!r.ok) throw new Error("workforce.csv failed");
      return r.text();
    }),
  ]);

  const parsed = computeMacroScorecard(
    { country, date, health_system, fact_health_performance, workforce },
    "bundled"
  );
  saveCachedScorecard(parsed);
  return parsed;
}

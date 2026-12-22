# Sources: One step count's journey (3.1 Data · 4.4 Health)

Checked December 2026 (facts re-checked against the sources on 22 Dec 2026). All people, towns and numbers in the chapter are made up (Bellwater, 1,200 demo residents). The model is `health.js`, and `tools/test-health.mjs` prints every number the chapter shows.

## Facts the chapter states

| Claim in the chapter | Source |
|---|---|
| Phones count steps automatically with a motion sensor, with no typing needed (passive collection). | Apple Support pages on the Health app (support.apple.com/104997 and support.apple.com/108779) |
| CIHI usually suppresses results whose numerator or denominator is 1 to 4 (the small-group rule): "Typically, for non-risk-adjusted indicators, results based on numerators and/or denominators between 1 and 4 are suppressed." Other rules exist (for example, unstable results with a denominator of 1 to 49). | CIHI, *Information on Data Quality, Suppression and Other Interpretation Notes*, 2026 (cihi.ca/sites/default/files/document/data-quality-suppression-interpretation-meth-notes-en.pdf; read 22 Dec 2026). The older `…-for-yhs-…` address now returns 404. |
| A few everyday facts can single a person out. Sweeney estimated that 87% of the US population was likely unique by ZIP code, gender and full date of birth (1990 census). Golle re-checked and found about 61% (1990) and 63% (2000); he could not explain the gap. Either way, most people. | L. Sweeney, "Simple Demographics Often Identify People Uniquely", Carnegie Mellon, 2000 (dataprivacylab.org/projects/identifiability/paper1.pdf); P. Golle, "Revisiting the Uniqueness of Simple Demographics in the US Population", WPES 2006 (crypto.stanford.edu/~pgolle/papers/census.pdf) |
| Wrist-worn trackers are the least accurate step counters, and all trackers are worst at slow walking. | Systematic review, *JMIR* 2022 (jmir.org/2022/1/e30791); *JMIR mHealth and uHealth* 2018 (mhealth.jmir.org/2018/8/e10527) |
| Nova Scotia's One Person One Record moves hospitals onto one shared electronic health record: first at IWK Health (Saturday 6 December 2025), then Nova Scotia Health's Central Zone (Saturday 9 May 2026), province-wide expected by the end of 2026. | Province of Nova Scotia news releases, 4 Dec 2025 (news.novascotia.ca/en/2025/12/04/one-person-one-record-launch-iwk) and 7 May 2026 (news.novascotia.ca/en/2026/05/07/one-person-one-record-launch-across-central-health-zone); CBC Nova Scotia (cbc.ca/news/canada/nova-scotia/electronic-medical-records-health-care-opor-oracle-cerner-9.7421251) |

## How the simulation works (so it can be checked)

- **Sensor (stage 1):** a made-up 50 Hz accelerometer signal per walk. A peak detector counts a step when the signal rises above a threshold, with at least 0.3 s between steps. That is the same idea real counters use, simplified. "Stage 2: update" raises the threshold from 0.6 to 1.2 m/s², so small wrist swings at slow speed are missed. The detection rates are measured by running the detector, not typed in.
- **Sync (stage 3):** 46% of one neighbourhood's records stop syncing in August, so the cloud keeps their summer numbers.
- **Small groups (stage 5):** splitting by neighbourhood, age band and device makes 40 groups. One holds a single person. Hiding groups of 1–4 follows the usual CIHI rule above.
- **Decision (stage 7):** the lowest neighbourhood average gets the walking program. The rule never changes. Only the data reaching it does.

## Not claimed

- No real device's exact algorithm or thresholds are shown. The numbers are for teaching the cause and effect.
- The case-study images are illustrations made for this chapter, not photos (see `/CREDITS.md`).
- The quiz and written questions are original practice material, not IB-issued.

# Sources: Who chose your feed? (3.2 Algorithms)

Checked 16 December 2026. Bayview Regional, its app and all 12 posts are made up. Every number in the chapter comes from `feed.js` and is printed by `tools/test-feed.mjs`, including 200-run medians.

| Claim in the chapter | Source |
|---|---|
| TikTok's For You feed ranks videos using user interactions, video information and device/account settings (the last with lower weight). Finishing a longer video counts as a strong signal. TikTok names the filter-bubble risk, adds videos outside a user's interests on purpose to learn what wider audiences like, and mentions "engagement bias". | TikTok Newsroom, "How TikTok recommends videos #ForYou", 18 June 2020. The live page fails its security certificate (Dec 2026), so it was read from the Internet Archive copy: web.archive.org/web/20250101075314/https://newsroom.tiktok.com/en-us/how-tiktok-recommends-videos-for-you |
| On 6 February 2026 the European Commission preliminarily found TikTok in breach of the Digital Services Act for addictive design, including infinite scroll, autoplay, push notifications and its highly personalised recommender system. | European Commission press release, 6 Feb 2026: digital-strategy.ec.europa.eu/en/news/commission-preliminarily-finds-tiktoks-addictive-design-breach-digital-services-act (verified live) |
| YouTube creators' ad-revenue share depends on views of their content. | YouTube Help, "YouTube partner earnings overview" (support.google.com/youtube/answer/72902), Source Y in the teacher's case file. Re-checked 22 Dec 2026: the page says earnings are a share of advertising revenue from viewers watching your video, from ads shown on the video, with no guarantee of payment. |

## How the model works (so it can be checked)
- Filter: posts older than 10 days are dropped (a conditional).
- Score: smoothed completion rate (finishes + 1) / (views + 2), like share, and freshness, weighted by the chosen objective (variables).
- Sort: insertion sort, highest score first, ties by post ID (a loop). The 3D scene replays its real comparisons.
- Attention by slot (1.0, 0.6, 0.35, then 0.04) is a teaching assumption that captures "people mostly look at the top". It is not a measured figure for any app.
- The feedback loop: each day's views, finishes and likes are added to each post's history, which tomorrow's score reads.

## Added for the apply task (22 Dec 2026)
- The 12-day-old Yearbook post is the one the filter drops in the scene.
- "Feed rules" editor: three weights (finished, likes, newness) in steps of 0.25 plus an optional test slot (slot 3 given to the least-seen post). That is 248 settings; `test-feed.mjs` checks how many meet each goal (A 22, B 204, C 4; A and B together 16) and that Goal A is impossible without the test slot.
- Robotics vs Science: identical hidden appeal, different start slots (3 and 8); 7 days later 163 vs 68 views (seed 7). Over 200 random seeds the median ratio is 2.35, which the chapter rounds to "about 2.4" for this example only.

## Not claimed
- No real platform's weights or code are shown. The model teaches the cause and effect, not TikTok's or YouTube's actual system.
- Quiz and written questions are original practice material, not IB-issued.

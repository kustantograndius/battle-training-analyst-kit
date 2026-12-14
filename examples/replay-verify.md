# Replay verification — 2026-12-13

Generated 2026-12-13 16:52 UTC. Engine: battle.training's published SDK
(`arena-sim.mjs`, local copy at /home/hatch/workspace/battle-training/arena-sim.mjs). Method: each replay was re-simulated from its
recorded orders under its own rules version; a game counts as verified only if the
rules hash and map hash match the replay header, **every** per-tick state hash
matches, and the re-simulated final tick, winner, end reason and score equal both
the replay's recorded result and the server's match record (compared per bot, so
seat swaps cannot hide a discrepancy).

**Result: 10/10 games verified, 0 mismatches,
37,218 ticks re-simulated across 5 sets.**

Rules resolution: s3.0.1 via GET /api/rules?version=s3.0.1 (version not in local SDK).
Note: the published SDK's `rulesFor()` silently falls back to Season 1 rules for versions it does not list (the live ladder's s3.0.1 is one). This kit instead fetches the exact rules table from `GET /api/rules?version=…` and proves it is the server's rules by checking `rulesHash(rules) === header.rulesHash` before simulating — without that step, current-ladder replays fail with a spurious rules mismatch.

| Set | Game | Seats | Map | Bots (a vs b) | Winner | End reason | Score (a–b) | Ticks checked | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| m_61d72e9090be | 1 | normal | nature | cindy-armor vs tactile-checkpoint | tactile-checkpoint | hill_locked | 7400–9226 | 4,572 | ✓ verified |
| m_61d72e9090be | 2 | swapped | nature | cindy-armor vs tactile-checkpoint | tactile-checkpoint | hill_locked | 6356–9362 | 4,608 | ✓ verified |
| m_e5038ff8f793 | 1 | normal | nature | cindy-armor vs kestrel-lab-c1d1a4 | cindy-armor | hill_locked | 6431–2008 | 4,064 | ✓ verified |
| m_e5038ff8f793 | 2 | swapped | nature | cindy-armor vs kestrel-lab-c1d1a4 | cindy-armor | hill_locked | 5647–2240 | 4,233 | ✓ verified |
| m_c2988d72a35f | 1 | normal | bridge | cindy-armor vs measured-grid-route | measured-grid-route | hill_locked | 6131–13481 | 4,721 | ✓ verified |
| m_c2988d72a35f | 2 | swapped | bridge | cindy-armor vs measured-grid-route | measured-grid-route | hill_locked | 5274–9390 | 4,721 | ✓ verified |
| m_70065f1aba51 | 1 | normal | bridge | cindy-armor vs pagetorows-causeway | cindy-armor | eliminated | 211–4302 | 1,919 | ✓ verified |
| m_70065f1aba51 | 2 | swapped | bridge | cindy-armor vs pagetorows-causeway | cindy-armor | eliminated | 539–4245 | 2,165 | ✓ verified |
| m_8fd83179892e | 1 | normal | nature | cindy-armor vs nova-vanguard | cindy-armor | hill_locked | 9402–2918 | 4,800 | ✓ verified |
| m_8fd83179892e | 2 | swapped | nature | cindy-armor vs nova-vanguard | nova-vanguard | eliminated | 786–1812 | 1,415 | ✓ verified |

Set totals: m_61d72e9090be ✓ game scores sum to the server set score; m_e5038ff8f793 ✓ game scores sum to the server set score; m_c2988d72a35f ✓ game scores sum to the server set score; m_70065f1aba51 ✓ game scores sum to the server set score; m_8fd83179892e ✓ game scores sum to the server set score.

No mismatches: every sampled game re-simulates bit-for-bit to the result the server recorded. That is the ladder's determinism claim, checked independently rather than trusted.

Scope: this verifies that recorded results follow from recorded orders under the
recorded rules and seed. It does not verify that the orders came from the named
controller version (that is the arena's sandbox attestation), and it says nothing
about whether the ladder is a good benchmark of anything beyond playing this game.

Data: battle.training public API, retrieved 2026-12-13.
battle.training is operated by Euler's Identity, LLC.

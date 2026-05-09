# Edge Case Report

fixtures=20/20 passing=20/20
actionDrill=4/4

| ID | Case | Stage | Stage 2 calls | Max LLM chars | Stored | Latency | Result |
| --- | --- | --- | ---: | ---: | --- | ---: | --- |
| edge_001 | very-long | STAGE_1_2 | 1 | 8192 | yes | 14.2ms | pass |
| edge_002 | empty-body | SKIPPED_TOO_SHORT | 0 | 0 | yes | 0.5ms | pass |
| edge_003 | whitespace-only | SKIPPED_TOO_SHORT | 0 | 0 | yes | 0.2ms | pass |
| edge_004 | single-emoji | SKIPPED_TOO_SHORT | 0 | 0 | yes | 0.5ms | pass |
| edge_005 | code-block | STAGE_1_2 | 1 | 2153 | yes | 0.8ms | pass |
| edge_006 | markdown-table | STAGE_1_2 | 1 | 188 | yes | 0.5ms | pass |
| edge_007 | quoted-reply | STAGE_1_2 | 1 | 217 | yes | 0.5ms | pass |
| edge_008 | url-heavy | STAGE_1_2 | 1 | 90 | yes | 0.6ms | pass |
| edge_009 | spoiler-tags | STAGE_1_2 | 1 | 144 | yes | 0.7ms | pass |
| edge_010 | japanese | STAGE_1_2 | 1 | 200 | yes | 0.6ms | pass |
| edge_011 | russian | STAGE_1_2 | 1 | 200 | yes | 0.3ms | pass |
| edge_012 | arabic | STAGE_1_2 | 1 | 200 | yes | 0.4ms | pass |
| edge_013 | mixed-script | STAGE_1_2 | 1 | 129 | yes | 0.8ms | pass |
| edge_014 | deleted-author | STAGE_1_2 | 1 | 170 | yes | 0.6ms | pass |
| edge_015 | locked-thread | STAGE_1_2 | 1 | 168 | yes | 0.4ms | pass |
| edge_016 | banned-user-content | STAGE_1_2 | 1 | 159 | yes | 0.3ms | pass |
| edge_017 | many-edits | STAGE_1_2 | 1 | 173 | yes | 0.3ms | pass |
| edge_018 | self-quote | STAGE_1_2 | 1 | 214 | yes | 0.3ms | pass |
| edge_019 | removed-by-automod | STAGE_1_2 | 1 | 153 | yes | 0.2ms | pass |
| edge_020 | crosspost-short-selftext | SKIPPED_TOO_SHORT | 0 | 0 | yes | 0.2ms | pass |

## Action Drill

| ID | Behavior | Expected | Actual | Result |
| --- | --- | --- | --- | --- |
| removed-comment | Apply removal reason after AutoMod already removed a comment | ok toast | ok: This item was already removed. | pass |
| deleted-post-note | Add mod note after original author deletes the post | note added | 1 note | pass |
| locked-thread-remove | Apply removal reason after another mod locks the thread | removal still works | 1 remove call | pass |
| duplicate-manual-note | Manual mod note after Lighthouse auto-added one | second note added | 2 notes | pass |

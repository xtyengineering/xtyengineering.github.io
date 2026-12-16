# AI knowledge base baseline

Recorded on 2026-11-24 from the published site at
`knowledge-base.html?lang=zh`.

Baseline tag: `baseline-keyword-v1` (`31386b1`)

| Query | Result |
| --- | --- |
| `WPS和WPQR有什么区别？` | Matched the WPS/WPQR knowledge card. |
| `施工前的焊接参数文件和试验记录分别负责什么？` | Returned “not covered” although the meaning is equivalent. |

The historical `retrieve()` function scored substring matches against a
hand-written keyword list. This was the control case for the semantic RAG MVP.

## Private access

The Worker requires the `KB_ACCESS_PASSWORD` secret and the `KB_ATTEMPTS` rate-limit binding for access and search. Set or rotate the password with `wrangler secret put KB_ACCESS_PASSWORD` from `ai-rag/worker`. The administration endpoint retains its separate `ADMIN_TOKEN`.

Keep `ai-rag/corpus.json` as a local input to the validation, seed and embedding scripts. It is ignored by Git. Previously published revisions can still contain older corpus snapshots.


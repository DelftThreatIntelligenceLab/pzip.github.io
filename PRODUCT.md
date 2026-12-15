# PRODUCT.md — pzip

> Durable product truth for the pzip.eu site. Derived from the project README
> (`../pzip/README.md`). Assumptions are labelled `[assumption]`.

## What it is
pzip is a compression tool and library (libpzip, Rust, with C/C++ and Go
bindings in progress) for classic PCAP network captures. It reorders and indexes
flows **before** handing them to standard codecs (zstd or xz), so the same codecs
compress captures smaller and faster than they manage on their own — and the
flow index stays inside the archive, so you can search it and decompress only
the flows you need.

## The unique mechanism (one sentence)
By restructuring a capture into flow-grouped, header/payload-separated,
delta-predicted, deduplicated streams before compression, pzip exposes the
structure that general-purpose codecs cannot see when a PCAP is one long
interleaved byte stream.

## Why it beats gzip / xz on their own
- **gzip/xz view:** a PCAP is thousands of conversations interleaved — each
  packet a timestamp, a few dozen header bytes, then payload — so a codec only
  catches repetitions that happen to sit close together.
- **pzip restructures first:**
  1. Group packets by flow (bidirectional 5-tuple); flow ids compress to under a
     bit per packet.
  2. Split headers from payloads into separate streams; lay headers out field by
     field, grouped by length/layout.
  3. Predict each changing header field from earlier packets of the same flow and
     store the difference — steady flows turn into long runs of zeros.
  4. Deduplicate payload chunks that recur across blocks into a shared store.
  5. Hand the restructured streams to the same codec (zstd default, xz for
     `--profile archive`).
- Lossless: the decoder undoes every transform byte-for-byte.
- Fast + searchable: ~16 MiB blocks compressed independently (all cores); a flow
  index + address filter let `search` skip archives without reading packet data.

## Headline proof (one thread, best-of-3, format v7 — from README)
| dataset | gzip -9 | xz -9 | pzip | pzip --profile archive |
|---|--:|--:|--:|--:|
| FIRST 2015 (4.38 GB) ratio | 1.22× | 1.31× | 1.36× | **1.37×** |
| FIRST 2015 compress | 46 MB/s | 3.5 MB/s | **190 MB/s** | 7.9 MB/s |
| honeypot tap (300 MB) ratio | 37.6× | 84.1× | 273× | **313×** |
| honeypot tap decompress | 477 MB/s | 800 MB/s | **1,816 MB/s** | 1,264 MB/s |
| synthetic telescope ratio | 2.24× | 2.63× | 3.37× | **3.65×** |

The honeypot tap is the clearest story: `xz -9` compresses it 84×; the same xz,
after pzip restructures the capture, 313×.

## Audience & scene
Network analysts, security researchers, and infrastructure engineers who store
and search large PCAP corpora. They read the project on a laptop, likely from a
GitHub link or a security/research context. Technical, skeptical, value proof
over adjectives.

## Primary action
Understand *why* pzip works, then go to the GitHub repository. `[assumption]`
Repo URL placeholder: `https://github.com/` — **user to confirm the real URL.**

## Constraints / must-not
- No invented benchmark numbers or claims beyond the README table.
- `.eu` domain → no third-party calls (fonts self-hosted; no analytics/CDN).
- Lossless and "uses standard codecs" are core honesty points — never imply a
  new codec.

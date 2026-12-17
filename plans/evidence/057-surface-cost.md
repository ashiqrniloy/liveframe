# Surface cost: `<Surface>` and `/dom` beside hand-written React

- Generated: 2026-12-16T20:51:51.792Z; load average at start 37.49, 40.45, 29.59
- Machine: linux 7.3.5-2-cachyos; AMD Ryzen 9 PRO 7940HS w/ Radeon 780M Graphics; 16 logical CPUs
- Bun 1.4.5; Playwright 1.64.1; Chromium 156.0.8078.4; React 19.3.1, production build.
- Runs: realistic 5 warm-up + 6 measured rounds, 8 updates each; cap 1 warm-up + 4 measured rounds, 8 updates each. Medians.

| Size | Variant | Elements | Mount ms (style and layout) | Commit ms | One-row update ms | With focus ms | Heap B/node |
|---|---|---:|---:|---:|---:|---:|---:|
| realistic (675 nodes) | hand | 963 | 32.20 | 11.30 | 1.20 | 1.10 | 952 |
| realistic (675 nodes) | surface | 963 | 63.20 | 48.10 | 2.80 | 6.30 | 2848 |
| realistic (675 nodes) | dom | 963 | 58.60 | 43.50 | 2.20 | 3.80 | 1394 |
| cap (4994 nodes) | hand | 7133 | 100.20 | 36.60 | 1.80 | 1.70 | 826 |
| cap (4994 nodes) | surface | 7133 | 229.60 | 184.20 | 5.40 | 18.00 | 2563 |
| cap (4994 nodes) | dom | 7133 | 253.90 | 206.60 | 5.60 | 18.00 | 1288 |

| Size | Variant | Mount ratio | Update ratio | Focused update ratio | Heap ratio |
|---|---|---:|---:|---:|---:|
| realistic | surface | 1.96× | 2.33× | 5.73× | 2.99× |
| realistic | dom | 1.82× | 1.83× | 3.45× | 1.47× |
| cap | surface | 2.29× | 3.00× | 10.59× | 3.10× |
| cap | dom | 2.53× | 3.11× | 10.59× | 1.56× |

| `validateTree` | Nodes | Chromium wall µs/node | Bun CPU µs/node | Chromium ÷ Bun |
|---|---:|---:|---:|---:|
| agentHome | 679 | 3.777 | 3.019 | 1.25× |
| cap | 4994 | 2.395 | 2.342 | 1.02× |

Stage time 71.7 s; load average at end 30.39, 38.19, 29.62.

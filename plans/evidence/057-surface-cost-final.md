# Surface cost: `<Surface>` and `/dom` beside hand-written React

- Generated: 2026-12-20T14:09:36.800Z; load average at start 3.03, 4.65, 7.76
- Machine: linux 7.3.5-2-cachyos; AMD Ryzen 9 PRO 7940HS w/ Radeon 780M Graphics; 16 logical CPUs
- Bun 1.4.5; Playwright 1.64.1; Chromium 156.0.8078.4; React 19.3.1, production build.
- Runs: realistic 5 warm-up + 6 measured rounds, 8 updates each; cap 1 warm-up + 4 measured rounds, 8 updates each. Medians.

| Size | Variant | Elements | Mount ms (style and layout) | Commit ms | One-row update ms | With focus ms | Heap B/node |
|---|---|---:|---:|---:|---:|---:|---:|
| realistic (675 nodes) | hand | 963 | 5.60 | 2.10 | 0.30 | 0.30 | 940 |
| realistic (675 nodes) | surface | 963 | 9.90 | 5.10 | 0.70 | 0.80 | 2415 |
| realistic (675 nodes) | dom | 963 | 8.20 | 4.00 | 0.60 | 0.70 | 1304 |
| cap (4994 nodes) | hand | 7133 | 49.70 | 15.80 | 1.20 | 1.20 | 825 |
| cap (4994 nodes) | surface | 7133 | 84.00 | 42.50 | 1.70 | 1.80 | 2142 |
| cap (4994 nodes) | dom | 7133 | 71.70 | 30.80 | 1.60 | 1.80 | 1177 |

| Size | Variant | Mount ratio | Update ratio | Focused update ratio | Heap ratio |
|---|---|---:|---:|---:|---:|
| realistic | surface | 1.77× | 2.33× | 2.67× | 2.57× |
| realistic | dom | 1.46× | 2.00× | 2.33× | 1.39× |
| cap | surface | 1.69× | 1.42× | 1.50× | 2.60× |
| cap | dom | 1.44× | 1.33× | 1.50× | 1.43× |

The cost table of `docs/model.md` § Performance, copied from here:

| Row | Hand-written React | `<Surface>` | `/dom` |
|---|---:|---:|---:|
| Mount, style and layout included, 675 nodes | 5.6 ms | 9.9 ms (1.8×) | 8.2 ms (1.5×) |
| One-row update, 675 nodes | 0.3 ms | 0.7 ms (2.3×) | 0.6 ms (2.0×) |
| One-row update with focus inside, 675 nodes | 0.3 ms | 0.8 ms (2.7×) | 0.7 ms (2.3×) |
| Heap per node, 675 nodes | 940 B | 2,415 B (2.6×) | 1,304 B (1.4×) |
| Mount, style and layout included, 4,994 nodes | 49.7 ms | 84.0 ms (1.7×) | 71.7 ms (1.4×) |
| One-row update, 4,994 nodes | 1.2 ms | 1.7 ms (1.4×) | 1.6 ms (1.3×) |
| One-row update with focus inside, 4,994 nodes | 1.2 ms | 1.8 ms (1.5×) | 1.8 ms (1.5×) |
| Heap per node, 4,994 nodes | 825 B | 2,142 B (2.6×) | 1,177 B (1.4×) |

| `validateTree` | Nodes | Chromium wall µs/node | Bun CPU µs/node | Chromium ÷ Bun |
|---|---:|---:|---:|---:|
| agentHome | 679 | 1.425 | 1.189 | 1.20× |
| cap | 4994 | 1.215 | 1.143 | 1.06× |

Stage time 33.9 s; load average at end 2.72, 4.4, 7.56.

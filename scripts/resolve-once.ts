// Runs one pass of the market resolution policy (resolve due markets, void provably unresolvable ones).
import { resolveDue } from '@exodus-arena/core/worker';
await resolveDue();

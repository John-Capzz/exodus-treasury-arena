import { indexOnce, events } from '@exodus-arena/core/indexer';
console.log('indexed', await indexOnce());
for (const e of events()) console.log(e.ledger, e.contract.slice(0, 6), e.name, JSON.stringify(e.topics).slice(0, 80), JSON.stringify(e.data).slice(0, 120));

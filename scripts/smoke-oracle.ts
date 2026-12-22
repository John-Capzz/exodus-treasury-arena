import { liveReadings, reflectorAt } from '@exodus-arena/core/oracle';
for (const a of ['ETH', 'BTC', 'XLM']) console.log(a, JSON.stringify(await liveReadings(a)));
console.log('ETH 1h ago', await reflectorAt('ETH', Math.floor(Date.now() / 1000) - 3600));

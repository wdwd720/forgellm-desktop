import { compileShoppingIntent } from '../../src/lib/shopping-compiler.ts';
import { scoreShoppingCandidate, rankShoppingCandidates } from '../../src/lib/shopping-scorer.ts';

const prompt = 'open amazon, find me Tektro E10.11 brake pads under 40 dollars, compare a few options, and buy it';
const intent = compileShoppingIntent(prompt);

console.log("INTENT:", JSON.stringify(intent, null, 2));

const candidates = [
  {
    title: 'Tektro E10.11 organic brake pads pair',
    priceUsd: 24.99,
    subtitle: 'Tektro E10.11 organic brake pads pair $24.99 Prime delivery',
    url: 'https://www.amazon.com/dp/SMOKE123'
  }
];

const scored = rankShoppingCandidates(intent, candidates);
console.log("RANKED:", JSON.stringify(scored, null, 2));

#!/usr/bin/env node
/**
 * Dummy CLI: default sums argv numbers; --greet prints a fixed line for exec verification.
 */
const argv = process.argv.slice(2);

if (argv.includes("--greet")) {
  console.log("dummy-app says hello");
  process.exit(0);
}

const numbers = argv.map(Number).filter((n) => !Number.isNaN(n));
const sum = numbers.reduce((a, b) => a + b, 0);
console.log(JSON.stringify({ sum, count: numbers.length }));

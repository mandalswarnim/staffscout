// Loaded before every test file: most tests exercise sources that are off until their owners agree
// (lib/licensed.ts), so they run with them on. tests/licensed.test.ts covers them off.
process.env.LICENSED_SOURCES ??= "adzuna,reed,skiddle,ticketmaster";

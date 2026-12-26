/** Test results shown on the site. They come from ml/layout/report.json, ml/reader/report.json and docs/AI.md. */
export const REAL_HOMES = 16988;
/** How often the arrangement model prefers a real home to the same home with two rooms swapped. */
export const SWAP_TEST = 0.9396;
export const MODEL_MB = 0.7;
export const STORY_TEST = { stories: 18, first: [{ name: 'English', right: 38, total: 40 }, { name: 'Sinhala', right: 34, total: 38 }, { name: 'Tamil', right: 34, total: 37 }] };
export const READER = {
  homes: 800,
  rows: [
    { name: 'Rooms found with the right type, neat drawings', value: 0.957 },
    { name: 'Rooms found with the right type, messy photo-style drawings', value: 0.914 },
    { name: 'Whole home with no mistake, neat drawings', value: 0.685 },
    { name: 'Whole home with no mistake, messy photo-style drawings', value: 0.555 },
  ],
};

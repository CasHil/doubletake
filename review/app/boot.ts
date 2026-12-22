const PATIENCE_MS = 8000;
let bootProblem = 'its script did not load';

addEventListener('error', (event) => { bootProblem = event.message || bootProblem; });

setTimeout(() => {
  const loading = document.querySelector('.loading');
  if (loading && !document.documentElement.dataset['started']) loading.textContent = `The app did not start: ${bootProblem}. Reopen it to try again.`;
}, PATIENCE_MS);

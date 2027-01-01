// Runs before the page is drawn, so that it never flashes in the wrong colours. The choice is made in src/utils/theme.js.
(function () {
  var choice = null;
  try { choice = localStorage.getItem('yaarido_theme'); } catch (e) { /* private window: the theme of the device */ }
  if (choice === 'dark' || (choice !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
})();

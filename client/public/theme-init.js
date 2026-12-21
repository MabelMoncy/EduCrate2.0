(function () {
  try {
    var saved = localStorage.getItem('educrate-theme');
    var theme = saved === 'dark' ? 'dark' : 'light';
    var root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0B0E17' : '#FCFBFF');
    }
  } catch (_e) {
    // Fallback to light mode silently if storage is unavailable
  }
})();


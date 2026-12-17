// Sets the colour theme before the page paints, so there is no flash. Kept as a file so the
// Content-Security-Policy can forbid inline scripts.
try {
  var t = localStorage.getItem('jugbaht:theme');
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
} catch (e) {}

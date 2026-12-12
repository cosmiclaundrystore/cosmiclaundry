// Tailwind runs only on CSS files that import it (the admin's app/admin/ui.css); the shop's CSS passes through unchanged.
export default { plugins: { '@tailwindcss/postcss': {} } };

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Redesign tokens (constellations). Use these for all new styling.
        'night': '#0C0D11',   // page background
        'panel': '#14161C',   // inputs, raised surfaces
        'card': '#2A2D38',    // player / filled cards
        'ink': '#F1F1EE',     // main text, stars, lines
        'soft': '#C3C5CD',    // secondary text, list entries
        'muted': '#AEB0B8',   // captions, org lines, placeholders
        'dim': '#8B8F9C',     // idle star icons, inactive topics
        'edge': '#7B7F8D',    // input borders, link underlines
        'line': '#3F424E',    // section rules / dividers
        'bg': '#000000',
        'white': '#ffffff',
        'pink': 'var(--pink)',
        'hot-pink': '#ff3399',
        'text-gray': '#b0b0b0',
        'dark-gray': '#0a0a0a',
      },
      fontFamily: {
        'grotesk': ['"Schibsted Grotesk"', 'system-ui', 'sans-serif'],
        'megisha': ['Megisha', 'cursive'],
        'display': ['"Space Grotesk"', 'sans-serif'],
        'body': ['"Space Grotesk"', 'sans-serif'],
        'sans': ['"Schibsted Grotesk"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}


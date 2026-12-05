// PostCSS only autoprefixes. There is no Tailwind here: every rule in this app
// is a hand-written class in src/css/, and the utility framework was dead
// weight (0 utility class names in the source, but preflight + --tw-*
// variables in every build). If utilities are ever wanted, add the plugin back
// together with the @tailwind directives, not one without the other.
export default {
  plugins: { autoprefixer: {} },
};
